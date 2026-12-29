-- Inventory POS: the GSTR-1 file for the GST portal.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- units as the GST portal calls them ----------
alter table public.units add column gst_code text check (gst_code ~ '^[A-Z]{3}$');
create function app.unit_code(p_name text, p_short text) returns text language sql immutable set search_path = '' as $$
  select max(c) from (values
    ('BAG','bag bags'), ('BAL','bale bales'), ('BDL','bundle bundles bdl'), ('BKL','buckle buckles'), ('BOX','box boxes'), ('BTL','bottle bottles btl'), ('BUN','bunch bunches'), ('CAN','can cans'),
    ('CBM','cubicmetre cubicmeter cubicmetres cubicmeters cbm m3'), ('CCM','cubiccentimetre cubiccentimeter ccm cc cm3'), ('CMS','centimetre centimeter centimetres centimeters cm cms'), ('CTN','carton cartons ctn'),
    ('DOZ','dozen dozens dz doz'), ('DRM','drum drums'), ('GMS','gram grams gramme grammes g gm gms gr'), ('GRS','gross'), ('KGS','kilogram kilograms kilo kilos kg kgs'), ('KLR','kilolitre kiloliter kilolitres kiloliters kl'),
    ('KME','kilometre kilometer kilometres kilometers km'), ('LTR','litre liter litres liters l lt ltr ltrs'), ('MLT','millilitre milliliter millilitres milliliters ml'), ('MTR','metre meter metres meters m mtr mtrs'),
    ('MTS','metricton metrictonne metrictons metrictonnes mt'), ('NOS','number numbers no nos each ea'), ('PAC','pack packs packet packets pac pkt pkts'), ('PCS','piece pieces pc pcs'), ('PRS','pair pairs pr prs'),
    ('QTL','quintal quintals qtl'), ('ROL','roll rolls'), ('SET','set sets'), ('SQF','squarefoot squarefeet sqft sqf'), ('SQM','squaremetre squaremeter squaremetres squaremeters sqm m2'), ('SQY','squareyard squareyards sqyd sqy'),
    ('TBS','tablet tablets tab tabs strip strips'), ('THD','thousand thousands'), ('TON','ton tons tonne tonnes'), ('TUB','tube tubes'), ('UNT','unit units'), ('YDS','yard yards yd yds')) v(c, w)
  where regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g') = any(string_to_array(w, ' ')) or regexp_replace(lower(p_short), '[^a-z0-9]', '', 'g') = any(string_to_array(w, ' '))
  having count(*) = 1;
$$;
create function app.on_unit() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.gst_code := coalesce(nullif(new.gst_code, ''), app.unit_code(new.name, new.short_name)); return new; end $$;
create trigger gst_code before insert or update on public.units for each row execute function app.on_unit();
update public.units set gst_code = null;

-- ---------- everything a GSTR-1 needs, for one month or three ----------
create function public.gst_return(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; shop text := (select app.state_of(tax_number, state_code) from public.settings where id = 1); year_ date := (date_trunc('year', p_to - interval '3 months') + interval '3 months')::date; -- the year starts in April
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with
  -- every bill of these days, and every older bill something came back from
  bill as materialized (
    select s.id, s.number, s.sale_date as day, coalesce(s.place_of_supply, shop) as place, s.inter_state as inter, s.shipping, s.status <> 'void' and s.sale_date between p_from and p_to as mine,
      c.id as customer_id, coalesce(c.name, 'Walk-in customer') as customer, nullif(upper(btrim(c.tax_number)), '') as tax_no, app.state_of(c.tax_number, null) is not null as b2b, x.sum_, greatest(s.total, x.sum_) as value
    from public.sales s left join public.customers c on c.id = s.customer_id cross join lateral (select coalesce(sum(i.net + i.tax), 0) as sum_ from public.sale_items i where i.sale_id = s.id) x
    where (s.sale_date between p_from and p_to and s.status <> 'void') or s.id in (select sale_id from public.sale_returns where return_date between p_from and p_to)),
  -- a bill to a person in another state is listed on its own above one lakh rupees (2.5 lakh before August 2024)
  b as materialized (select *, case when b2b then 'b2b' when inter and value > case when day < '2024-08-01' then 250000 else 100000 end then 'b2cl' else 'b2cs' end as part from bill),
  line as materialized (
    select b.part, b.id as doc, b.id as sale_id, b.number, b.day, b.value, null::text as of_number, b.place, b.inter, b.b2b, b.customer, b.customer_id, b.tax_no, i.product_id, i.hsn_code, i.tax_rate as rate, i.qty, i.net, i.tax
    from b join public.sale_items i on i.sale_id = b.id where b.mine
    union all
    select case b.part when 'b2b' then 'cdnr' when 'b2cl' then 'cdnur' else 'b2cs' end, t.id, b.id, t.number, t.return_date, greatest(t.total, t.net + t.tax), b.number, b.place, b.inter, b.b2b, b.customer, b.customer_id, b.tax_no, i.product_id, i.hsn_code, i.tax_rate, -y.qty, -y.net, -y.tax
    from public.sale_returns t join b on b.id = t.sale_id join public.sale_return_items y on y.return_id = t.id join public.sale_items i on i.id = y.sale_item_id where t.return_date between p_from and p_to),
  -- a code that was filled in after the sale counts too
  l as materialized (select line.*, coalesce(line.hsn_code, p.hsn_code) as hsn, p.name as product, u.id as unit_id, u.name as unit, u.gst_code from line join public.products p on p.id = line.product_id left join public.units u on u.id = p.unit_id),
  -- the numbers used: one row for every unbroken run
  used as (select 'sale' as kind, number, status = 'void' as cancelled from public.sales where sale_date between p_from and p_to union all select 'return', number, false from public.sale_returns where return_date between p_from and p_to),
  cut as (select kind, number, cancelled, regexp_replace(number, '\d+$', '') as pre, right(substring(number from '\d+$'), 18)::bigint as n from used),
  run as (select *, n - row_number() over (partition by kind, pre order by n) as grp from cut)
  select jsonb_build_object(
    'docs', coalesce((select jsonb_agg(to_jsonb(x) order by x.part, x.day, x.number, x.rate) from (select part, doc, sale_id, number, day, value, of_number, place, inter, customer, customer_id, tax_no as gstin, rate, abs(sum(net)) as taxable, abs(sum(tax)) as tax
      from l where part <> 'b2cs' and rate > 0 group by part, doc, sale_id, number, day, value, of_number, place, inter, customer, customer_id, tax_no, rate) x), '[]'),
    'small', coalesce((select jsonb_agg(to_jsonb(x) order by x.inter, x.place, x.rate) from (select place, inter, rate, sum(net) as taxable, sum(tax) as tax from l where part = 'b2cs' and rate > 0 group by place, inter, rate having sum(net) <> 0 or sum(tax) <> 0) x), '[]'),
    'nil', coalesce((select jsonb_agg(to_jsonb(x) order by x.b2b desc, x.inter desc) from (select b2b, inter, sum(net) as amount from l where rate = 0 group by b2b, inter having sum(net) <> 0) x), '[]'),
    'hsn', coalesce((select jsonb_agg(to_jsonb(x) order by x.b2b desc, x.hsn, x.rate, x.unit) from (select b2b, hsn, rate, case when hsn like '99%' then 'NA' else coalesce(gst_code, 'OTH') end as unit, case when hsn like '99%' then 0 else round(sum(qty), 2) end as qty,
      sum(net) as taxable, coalesce(sum(tax) filter (where inter), 0) as igst, coalesce(sum(tax) filter (where not inter), 0) as local_tax from l where hsn is not null group by b2b, hsn, rate, 4, hsn like '99%') x), '[]'),
    'numbers', coalesce((select jsonb_agg(to_jsonb(x) - 'pre' order by x.kind desc, x.pre, x.n) from (select kind, pre, min(n) as n, (array_agg(number order by n))[1] as first, (array_agg(number order by n desc))[1] as last, count(*) as total, count(*) filter (where cancelled) as cancelled from run group by kind, pre, grp) x), '[]'),
    'total', (select jsonb_build_object('taxable', coalesce(sum(net), 0), 'tax', coalesce(sum(tax), 0)) from l),
    'bills', (select count(*) from b where mine),
    'no_code', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (select product_id as id, product as name, sum(net) as taxable from l where hsn is null group by product_id, product) x), '[]'),
    'no_unit', coalesce((select jsonb_agg(distinct coalesce(unit, 'Products without a unit')) from l where gst_code is null and hsn not like '99%'), '[]'),
    'odd_tax_no', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (select distinct customer_id as id, customer as name, tax_no as number from l where tax_no is not null and not b2b) x), '[]'),
    'wrong_state', coalesce((select jsonb_agg(to_jsonb(x) order by x.number) from (select distinct sale_id as id, coalesce(of_number, number) as number from l where inter <> (place is distinct from shop)) x), '[]'),
    'delivery', (select coalesce(sum(shipping), 0) from b where mine),
    'last_year', (select coalesce(sum(i.net), 0) from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date >= (year_ - interval '1 year')::date and s.sale_date < year_),
    -- older bills that were touched in these days: their own return may have been sent already
    'older', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (
      select s.id, s.number, (v.sale->>'sale_date')::date as day, 'corrected' as what from public.sale_versions v join public.sales s on s.id = v.sale_id where (v.sale->>'sale_date')::date < p_from and app.local_day(v.created_at) between p_from and p_to
      union select s.id, s.number, s.sale_date, 'void' from public.journal_entries e join public.sales s on s.id = e.ref_id where e.ref_type = 'sale' and e.kind = 'void' and s.status = 'void' and e.entry_date between p_from and p_to and s.sale_date < p_from
      union select s.id, s.number, s.sale_date, 'added' from public.sales s where s.status <> 'void' and s.sale_date < p_from and app.local_day(s.created_at) between p_from and p_to) x), '[]')) into r;
  return r;
end $$;

-- the GST report also counts a code that was filled in after the sale
create or replace function public.gst_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with l as (
    select 'sale' as kind, s.id as sale_id, i.tax_rate as rate, s.inter_state as inter, s.place_of_supply as place, app.state_of(c.tax_number, null) is not null as b2b, coalesce(i.hsn_code, p.hsn_code) as hsn, i.qty, i.net, i.tax from public.sale_items i join public.products p on p.id = i.product_id join public.sales s on s.id = i.sale_id left join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to
    union all select 'return', s.id, i.tax_rate, s.inter_state, s.place_of_supply, app.state_of(c.tax_number, null) is not null, coalesce(i.hsn_code, p.hsn_code), -x.qty, -x.net, -x.tax from public.sale_return_items x join public.sale_returns t on t.id = x.return_id join public.sales s on s.id = t.sale_id join public.sale_items i on i.id = x.sale_item_id join public.products p on p.id = i.product_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to),
  split as (select rate, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(tax) as tax from l group by rate),
  bought as (select coalesce(sum(tax), 0) as tax from (select tax from public.purchases where status = 'received' and received_date between p_from and p_to union all select -tax from public.purchase_returns where return_date between p_from and p_to) q)
  select jsonb_build_object(
    'rates', coalesce((select jsonb_agg(to_jsonb(x) order by rate) from split x), '[]'),
    'total', (select jsonb_build_object('taxable', coalesce(sum(taxable), 0), 'cgst', coalesce(sum(cgst), 0), 'sgst', coalesce(sum(sgst), 0), 'igst', coalesce(sum(igst), 0), 'tax', coalesce(sum(tax), 0), 'paid', (select tax from bought)) from split),
    'hsn', coalesce((select jsonb_agg(to_jsonb(x) order by x.hsn nulls first, x.rate) from (select hsn, rate, sum(qty) as qty, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(net + tax) as total from l group by hsn, rate) x), '[]'),
    'b2b', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select s.id, s.number, s.sale_date as day, c.name as customer, upper(btrim(c.tax_number)) as gstin, s.place_of_supply as place, l.rate, sum(l.net) as taxable, case when s.inter_state then 0 else round(sum(l.tax) / 2, 2) end as cgst, case when s.inter_state then 0 else sum(l.tax) - round(sum(l.tax) / 2, 2) end as sgst, case when s.inter_state then sum(l.tax) else 0 end as igst, sum(l.net + l.tax) as total from l join public.sales s on s.id = l.sale_id join public.customers c on c.id = s.customer_id where l.kind = 'sale' and l.b2b group by s.id, c.id, l.rate) x), '[]'),
    'b2c', coalesce((select jsonb_agg(to_jsonb(x) order by x.place nulls first, x.rate) from (select place, rate, sum(net) as taxable, case when inter then 0 else round(sum(tax) / 2, 2) end as cgst, case when inter then 0 else sum(tax) - round(sum(tax) / 2, 2) end as sgst, case when inter then sum(tax) else 0 end as igst, sum(net + tax) as total from l where not b2b group by place, rate, inter) x), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select t.id, t.number, t.return_date as day, s.id as sale_id, s.number as sale_number, coalesce(c.name, 'Walk-in customer') as customer, upper(btrim(c.tax_number)) as gstin, t.net as taxable, case when s.inter_state then 0 else round(t.tax / 2, 2) end as cgst, case when s.inter_state then 0 else t.tax - round(t.tax / 2, 2) end as sgst, case when s.inter_state then t.tax else 0 end as igst, t.total from public.sale_returns t join public.sales s on s.id = t.sale_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to) x), '[]'),
    'no_hsn', (select count(*) from public.products where status = 'active' and hsn_code is null and sell_price > 0),
    'delivery', (select coalesce(sum(shipping), 0) from public.sales where status <> 'void' and sale_date between p_from and p_to)) into r;
  return r;
end $$;

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.gst_return(date, date) from public, anon; grant execute on function public.gst_return(date, date) to authenticated;
