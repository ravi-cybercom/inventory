-- Correcting a saved bill: it keeps its number, stock and accounts are put right, and the bill as it was is kept.
alter table public.sales add column corrections int not null default 0, add column corrected_at timestamptz;
alter table public.sale_items add column tax_inclusive boolean;
update public.sale_items i set tax_inclusive = p.tax_inclusive from public.products p where p.id = i.product_id;
grant select (tax_inclusive) on public.sale_items to authenticated;

/* the HSN code and the kind of price a product has now, unless the line brings its own */
create or replace function app.on_sale_item_hsn() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(new.hsn_code, p.hsn_code), coalesce(new.tax_inclusive, p.tax_inclusive) into new.hsn_code, new.tax_inclusive from public.products p where p.id = new.product_id;
  return new;
end $$;

/* the bill as it was before each correction */
create table public.sale_versions (
  id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.sales(id) on delete cascade, n int not null, sale jsonb not null, items jsonb not null, customer jsonb,
  new_total numeric(14,2) not null, reason text not null, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(), unique (sale_id, n));
create index sale_versions_created_by_idx on public.sale_versions(created_by);
alter table public.sale_versions enable row level security;
revoke all on public.sale_versions from anon, authenticated; grant select on public.sale_versions to authenticated;
create policy "read" on public.sale_versions for select to authenticated using ((select app.has_perm('sales.view')) or app.can_see_sale(sale_id));
create view public.v_sale_versions with (security_invoker = on) as select v.*, u.full_name as user_name from public.sale_versions v left join public.profiles u on u.id = v.created_by;
revoke all on public.v_sale_versions from anon, authenticated; grant select on public.v_sale_versions to authenticated;

create or replace view public.v_sales with (security_invoker = on) as
SELECT s.id,
    s.number,
    s.client_id,
    s.source,
    s.status,
    s.customer_id,
    s.warehouse_id,
    s.store_id,
    s.sale_date,
    s.due_date,
    s.gross,
    s.item_discount,
    s.order_discount,
    s.coupon_id,
    s.coupon_code,
    s.coupon_discount,
    s.tax,
    s.round_off,
    s.total,
    s.paid,
    s.returned,
    s.custom,
    s.delivery_status,
    s.delivery_address,
    s.delivery_staff_id,
    s.note,
    s.created_by,
    s.created_at,
    s.shipping,
    s.courier,
    s.tracking_no,
    COALESCE(c.name, 'Walk-in customer'::text) AS customer_name,
    c.phone AS customer_phone,
    w.name AS warehouse_name,
    u.full_name AS user_name,
    d.full_name AS delivery_staff,
    st.name AS store_name,
    (s.total - s.returned) AS final_total,
        CASE
            WHEN (s.status = 'void'::text) THEN (0)::numeric
            ELSE ((s.total - s.returned) - s.paid)
        END AS due,
        CASE
            WHEN (s.status = 'void'::text) THEN 'void'::text
            WHEN ((s.returned >= s.total) AND (s.total > (0)::numeric)) THEN 'returned'::text
            WHEN (((s.total - s.returned) - s.paid) <= (0)::numeric) THEN 'paid'::text
            WHEN (s.paid > (0)::numeric) THEN 'partial'::text
            ELSE 'unpaid'::text
        END AS payment_status,
    lower(((((s.number || ' '::text) || COALESCE(c.name, 'walk-in'::text)) || ' '::text) || COALESCE(c.phone, ''::text))) AS search,
    s.place_of_supply,
    s.inter_state,
    s.offline,
    c.tax_number AS customer_tax_number,
    s.corrections,
    s.corrected_at
   FROM (((((public.sales s
     LEFT JOIN public.customers c ON ((c.id = s.customer_id)))
     JOIN public.warehouses w ON ((w.id = s.warehouse_id)))
     LEFT JOIN public.profiles u ON ((u.id = s.created_by)))
     LEFT JOIN public.profiles d ON ((d.id = s.delivery_staff_id)))
     LEFT JOIN public.stores st ON ((st.id = s.store_id)));

create or replace function app.price_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_list numeric; v_gross numeric; v_disc numeric; v_net numeric;
  s_gross numeric := 0; s_disc numeric := 0; s_net numeric := 0; s_tax numeric := 0; s_total numeric := 0;
  man numeric := coalesce((p->>'discount')::numeric, 0);
  cp public.coupons; cp_amt numeric := 0; eligible numeric := 0; cust uuid := nullif(p->>'customer_id','')::uuid;
  run numeric := 0; prev numeric := 0; erun numeric := 0; eprev numeric := 0; v numeric; share numeric; base numeric; tx numeric; rate numeric;
  out_lines jsonb := '[]'; agreed numeric := nullif(current_setting('app.agreed', true), '')::numeric; can_edit boolean := agreed is not null or app.has_perm('sales.discount'); rnd numeric := (select round_to from public.settings where id = 1); off_ numeric := 0;
  fix public.sales; was public.sale_items; same_cp boolean := false; -- fix: the bill that is being corrected
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one product.'; end if;
  select * into fix from public.sales where id = nullif(current_setting('app.fixing', true), '')::uuid;
  if man < 0 then raise exception 'Discount cannot be negative.'; end if;
  if man > coalesce(fix.order_discount, 0) and not can_edit then raise exception 'You do not have permission to give discounts.' using errcode='42501'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    select x.*, coalesce(t.rate, 0) as rate, coalesce(u.allow_decimal, false) as dec into pr
    from public.products x left join public.taxes t on t.id = x.tax_id left join public.units u on u.id = x.unit_id
    where x.id = (i->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    -- what is on the bill already keeps its name and tax, also when the product has changed since
    was := null; if fix.id is not null then select * into was from public.sale_items where sale_id = fix.id and product_id = pr.id limit 1; end if;
    if was.id is not null then pr.rate := was.tax_rate; pr.tax_inclusive := coalesce(was.tax_inclusive, pr.tax_inclusive); end if;
    if pr.status <> 'active' and was.id is null then raise exception '% is not for sale right now.', pr.name; end if;
    v_qty := round((i->>'qty')::numeric, 3);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity of % must be more than zero.', pr.name; end if;
    if not pr.dec and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', pr.name; end if;
    v_list := app.list_price(pr.id, cust);
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, v_list), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> v_list or v_pct > v_auto) and not can_edit and not (was.id is not null and v_price = was.unit_price and v_pct <= was.discount_pct) then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', coalesce(was.name, pr.name || coalesce(' - ' || pr.variant_label, '')), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', app.unit_cost(pr.id)));
  end loop;
  if man > s_net then raise exception 'The discount is more than the order.'; end if;

  if nullif(btrim(p->>'coupon_code'), '') is not null then
    select * into cp from public.coupons where code = upper(btrim(p->>'coupon_code'));
    same_cp := cp.id is not null and cp.id is not distinct from fix.coupon_id; -- it was good when the bill was made
    if cp.id is null or not (cp.active or same_cp) then raise exception 'That coupon code is not valid.'; end if;
    if cp.starts_on > app.today() and not same_cp then raise exception 'That coupon has not started yet.'; end if;
    if cp.ends_on < app.today() and not same_cp then raise exception 'That coupon has expired.'; end if;
    if cp.usage_limit is not null and not same_cp and (select count(*) from public.coupon_uses where coupon_id = cp.id) >= cp.usage_limit then raise exception 'That coupon has been used up.'; end if;
    if cp.once_per_customer then
      if cust is null then raise exception 'Choose a customer to use this coupon.'; end if;
      if exists (select 1 from public.coupon_uses where coupon_id = cp.id and customer_id = cust and sale_id is distinct from fix.id) then raise exception 'This customer has already used that coupon.'; end if;
    end if;
    if s_net < cp.min_total then raise exception 'That coupon needs an order of at least %.', cp.min_total; end if;
    for ln in select * from jsonb_array_elements(lines) loop
      if cardinality(cp.product_ids) = 0 or (ln->>'product_id')::uuid = any(cp.product_ids) then eligible := eligible + (ln->>'after')::numeric; end if;
    end loop;
    if eligible = 0 then raise exception 'That coupon does not cover these products.'; end if;
    cp_amt := case when cp.kind = 'percent' then round(eligible * cp.value / 100, 2) else least(cp.value, eligible) end;
    cp_amt := least(cp_amt, floor(eligible * (1 - man / s_net) * 100) / 100);
  end if;

  -- the manual discount is spread over every line, the coupon only over the products it covers
  for ln in select * from jsonb_array_elements(lines) loop
    v_net := (ln->>'after')::numeric; rate := (ln->>'rate')::numeric;
    run := run + v_net;
    share := case when s_net = 0 then 0 else round(man * run / s_net, 2) - prev end;
    prev := prev + share;
    if cp_amt > 0 and (cardinality(cp.product_ids) = 0 or (ln->>'product_id')::uuid = any(cp.product_ids)) then
      erun := erun + v_net;
      v := round(cp_amt * erun / eligible, 2) - eprev;
      eprev := eprev + v; share := share + v;
    end if;
    base := v_net - share;
    if (ln->>'incl')::boolean then
      tx := round(base * rate / (100 + rate), 2);
      out_lines := out_lines || jsonb_build_array(ln || jsonb_build_object('net', base - tx, 'tax', tx, 'total', base));
      s_tax := s_tax + tx; s_total := s_total + base;
    else
      tx := round(base * rate / 100, 2);
      out_lines := out_lines || jsonb_build_array(ln || jsonb_build_object('net', base, 'tax', tx, 'total', base + tx));
      s_tax := s_tax + tx; s_total := s_total + base + tx;
    end if;
  end loop;
  if agreed is not null then off_ := agreed - s_total; s_total := agreed;
  elsif rnd > 0 then off_ := round(s_total / rnd) * rnd - s_total; s_total := s_total + off_; end if;
  return jsonb_build_object('lines', out_lines, 'round_off', off_, 'gross', s_gross, 'item_discount', s_disc, 'discount', man, 'coupon_id', cp.id,
    'coupon_code', cp.code, 'coupon_discount', cp_amt, 'tax', s_tax, 'total', s_total);
end $$;

create or replace function app.move_batches(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_after numeric) returns void language plpgsql security definer set search_path = '' as $$
declare left_ numeric := abs(p_qty); took numeric; loose numeric; b record; arriving jsonb := nullif(current_setting('app.batch', true), '')::jsonb; want uuid := nullif(current_setting('app.batch_id', true), '')::uuid; d date := app.today();
begin
  if arriving is null and not exists (select 1 from public.stock_batches where product_id = p_product) and not (p_qty > 0 and p_kind = 'adjustment' and exists (select 1 from public.products where id = p_product and expiry_date is not null)) then return; end if;
  if p_qty > 0 then
    if arriving is not null then
      if nullif(btrim(arriving->>'batch_no'), '') is not null or nullif(arriving->>'expiry_date', '') is not null then perform app.into_batch(p_product, p_wh, arriving->>'batch_no', nullif(arriving->>'expiry_date', '')::date, p_qty, p_ref_type, p_ref); end if;
    elsif p_kind in ('sale return', 'void', 'correction', 'transfer in', 'transfer cancelled') then
      -- goods go back into the batches they were taken from
      for b in select x.batch_no, x.expiry_date, -sum(m.qty) as q from public.batch_moves m join public.stock_batches x on x.id = m.batch_id where m.ref_type = p_ref_type and m.ref_id = p_ref and x.product_id = p_product group by x.id having sum(m.qty) < 0 order by x.expiry_date desc nulls first loop
        exit when left_ <= 0; took := least(left_, b.q); left_ := left_ - took;
        perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, took, p_ref_type, p_ref);
      end loop;
    elsif p_kind = 'adjustment' then
      -- extra goods found on the shelf join the batch that is there, when there is only one
      select batch_no, expiry_date, count(*) over () n into b from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0 limit 1;
      if found and b.n = 1 and not exists (select 1 from public.stock_batches where product_id = p_product and warehouse_id = p_wh having sum(qty) < p_after - p_qty) then perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, p_qty, p_ref_type, p_ref);
      elsif not found and (select expiry_date from public.products where id = p_product) is not null then perform app.into_batch(p_product, p_wh, null, (select expiry_date from public.products where id = p_product), p_qty, p_ref_type, p_ref); end if;
    end if;
  else
    select greatest(p_after + left_ - coalesce(sum(qty), 0), 0) into loose from public.stock_batches where product_id = p_product and warehouse_id = p_wh;
    for b in select * from (
        select id, qty, case when id = want then 0 when p_kind = 'purchase return' and purchase_id = p_ref then 1 when expiry_date < d then 5 when expiry_date is not null then 2 else 3 end as turn, expiry_date, created_at from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0
        union all select null, loose, 4, null, now() where loose > 0) q order by turn, expiry_date, created_at loop
      exit when left_ <= 0; took := least(left_, b.qty); left_ := left_ - took; continue when b.id is null;
      update public.stock_batches set qty = qty - took where id = b.id;
      insert into public.batch_moves(batch_id, qty, ref_type, ref_id) values (b.id, -took, p_ref_type, p_ref);
    end loop;
  end if;
  perform app.sync_expiry(p_product);
end $$;

create function app.warranty_end(p_product uuid, p_from date) returns date language sql stable security definer set search_path = '' as $$
  select (p_from + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date
  from public.products x join public.warranties w on w.id = x.warranty_id where x.id = p_product;
$$;
/* what a bill itself has booked so far, account by account (its payments and returns are other entries) */
create function app.booked(p_sale uuid) returns table(account_id uuid, v numeric) language sql stable security definer set search_path = '' as $$
  select l.account_id, sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.ref_type = 'sale' and e.ref_id = p_sale and e.kind = 'sale' group by 1;
$$;
/* what a bill took off the shelf. A combo pack counts as the items inside it. */
create function app.taken(p_sale uuid) returns table(product_id uuid, q numeric) language sql stable security definer set search_path = '' as $$
  select x.product_id, sum(x.qty) from (select y.product_id, y.qty from public.sale_item_parts y join public.sale_items i on i.id = y.sale_item_id where i.sale_id = p_sale
    union all select i.product_id, i.qty from public.sale_items i where i.sale_id = p_sale and not exists (select 1 from public.sale_item_parts y where y.sale_item_id = i.id)) x group by 1;
$$;

/* Puts a saved bill right. With "check" it only says what the bill would come to. Money that was taken stays: what is too much goes back, what is missing can be paid now or stays due. */
create function public.correct_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.sales; c jsonb; l jsonb; x jsonb; pay public.payments; a public.accounts; pr public.products; r record; line uuid; dry boolean := coalesce((p->>'check')::boolean, false); why text := left(nullif(btrim(p->>'reason'), ''), 500);
  cust uuid; d date; ship numeric; same boolean; moved boolean; ids uuid[]; tot numeric; tax numeric; ro numeric; due numeric; back numeric; got numeric; kept numeric; cost numeric; worth numeric := 0; cogs numeric := 0; net numeric;
  was_taken jsonb; was_lines jsonb := '{}'; target jsonb; lim numeric; owes numeric; have int; old_acc uuid; new_acc uuid; new_day date; shop text; place text;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is void, so it cannot be corrected.'; end if;
  if (p->>'seen')::int is distinct from s.corrections then raise exception 'Somebody has corrected this bill in the meantime. Open it again to see how it is now.'; end if;
  cust := case when p ? 'customer_id' then nullif(p->>'customer_id', '')::uuid else s.customer_id end;
  d := coalesce(nullif(p->>'sale_date', '')::date, s.sale_date); moved := d <> s.sale_date;
  ship := case when p ? 'shipping' then round(coalesce(nullif(p->>'shipping', '')::numeric, 0), 2) else s.shipping end;
  if ship < 0 then raise exception 'The delivery charge cannot be negative.'; end if;
  if moved then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if cust is not null and not exists (select 1 from public.customers where id = cust) then raise exception 'This customer no longer exists.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Leave at least one product on the bill, or void it.'; end if;

  -- the same goods at the same price keep every amount, whatever the tax, rounding or coupon rules say today
  same := coalesce(nullif(p->>'discount', '')::numeric, 0) = s.order_discount and upper(coalesce(btrim(p->>'coupon_code'), '')) = upper(coalesce(s.coupon_code, ''))
    and (select jsonb_agg(z order by z) from (select jsonb_build_array(y->>'product_id', trim_scale((y->>'qty')::numeric), trim_scale((y->>'unit_price')::numeric), trim_scale((y->>'discount_pct')::numeric)) z from jsonb_array_elements(p->'items') y) q)
      is not distinct from (select jsonb_agg(z order by z) from (select jsonb_build_array(i.product_id::text, trim_scale(i.qty), trim_scale(i.unit_price), trim_scale(i.discount_pct)) z from public.sale_items i where i.sale_id = s.id) q);
  if same then
    c := jsonb_build_object('gross', s.gross, 'item_discount', s.item_discount, 'discount', s.order_discount, 'coupon_id', s.coupon_id, 'coupon_code', s.coupon_code, 'coupon_discount', s.coupon_discount, 'tax', s.tax, 'round_off', s.round_off, 'total', s.total - s.shipping,
      'lines', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'net', i.net, 'tax', i.tax, 'total', i.total)) from public.sale_items i where i.sale_id = s.id));
  else
    if s.returned > 0 then raise exception 'Goods from this bill have come back, so its products can no longer be changed. The customer, date and payments still can.'; end if;
    if exists (select 1 from public.refund_requests where sale_id = s.id and status = 'requested') then raise exception 'A refund for this bill is waiting for a decision. Decide that first.'; end if;
    if not dry then -- in one order, so two tills never wait on each other
      select array_agg(z) into ids from (select t.product_id z from app.taken(s.id) t union select (y->>'product_id')::uuid from jsonb_array_elements(p->'items') y union select k.product_id from public.combo_items k where k.combo_id in (select (y->>'product_id')::uuid from jsonb_array_elements(p->'items') y)) q;
      perform 1 from public.products where id = any(ids) order by id for no key update;
      perform 1 from public.stock_levels where warehouse_id = s.warehouse_id and product_id = any(ids) order by product_id for update;
      if s.coupon_id is not null or nullif(btrim(p->>'coupon_code'), '') is not null then perform 1 from public.coupons where id = s.coupon_id or code = upper(btrim(p->>'coupon_code')) order by id for update; end if;
    end if;
    perform set_config('app.fixing', s.id::text, true); c := app.price_cart(p || jsonb_build_object('customer_id', cust)); perform set_config('app.fixing', '', true);
  end if;
  tot := (c->>'total')::numeric + ship; tax := (c->>'tax')::numeric; ro := (c->>'round_off')::numeric; due := tot - s.returned - s.paid; back := greatest(-due, 0);
  if dry then return jsonb_build_object('gross', c->'gross', 'item_discount', c->'item_discount', 'discount', c->'discount', 'coupon_code', c->'coupon_code', 'coupon_discount', c->'coupon_discount', 'tax', tax, 'round_off', ro, 'shipping', ship, 'total', tot,
    'was', s.total, 'returned', s.returned, 'paid', s.paid, 'due', greatest(due, 0), 'back', back, 'lines', (select jsonb_agg(y - 'cost') from jsonb_array_elements(c->'lines') y)); end if;
  if why is null then raise exception 'Say in a few words what was wrong.'; end if;

  insert into public.sale_versions(sale_id, n, sale, items, customer, new_total, reason, created_by) values (s.id, s.corrections + 1, (select to_jsonb(v) - 'search' from public.v_sales v where v.id = s.id),
    (select jsonb_agg(to_jsonb(i) - 'cost_price' order by i.name) from public.sale_items i where i.sale_id = s.id), (select jsonb_build_object('name', k.name, 'address', k.address, 'phone', k.phone, 'tax_number', k.tax_number) from public.customers k where k.id = s.customer_id), tot, why, auth.uid());

  -- 1. the goods: only what differs moves
  if not same then
    select coalesce(jsonb_object_agg(t.product_id, t.q), '{}') into was_taken from app.taken(s.id) t;
    for r in select i.product_id, sum(i.qty) q, sum(i.qty * i.cost_price) / sum(i.qty) as cost_then, min(i.hsn_code) hsn, min(i.warranty_until) warranty from public.sale_items i where i.sale_id = s.id group by 1 loop
      was_lines := was_lines || jsonb_build_object(r.product_id::text, jsonb_build_object('qty', r.q, 'cost', r.cost_then, 'hsn', r.hsn, 'warranty', r.warranty, 'parts', (select coalesce(jsonb_agg(jsonb_build_object('id', q.product_id, 'per', q.per)), '[]') from
        (select y.product_id, sum(y.qty) / r.q per from public.sale_item_parts y join public.sale_items i on i.id = y.sale_item_id where i.sale_id = s.id and i.product_id = r.product_id group by 1) q)));
    end loop;
    delete from public.sale_items where sale_id = s.id;
    for l in select * from jsonb_array_elements(c->'lines') loop
      x := was_lines->(l->>'product_id'); select * into pr from public.products where id = (l->>'product_id')::uuid;
      -- what stays on the bill keeps its cost of that day, what is added costs what it costs now
      select sum((y->>'qty')::numeric) into got from jsonb_array_elements(c->'lines') y where y->>'product_id' = l->>'product_id'; kept := least(coalesce((x->>'qty')::numeric, 0), got);
      cost := round((kept * coalesce((x->>'cost')::numeric, 0) + (got - kept) * (l->>'cost')::numeric) / got, 4);
      insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price, hsn_code, tax_inclusive)
      values (case when x is null then app.warranty_end(pr.id, d) else (x->>'warranty')::date end, s.id, pr.id, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric,
        (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, cost, x->>'hsn', (l->>'incl')::boolean) returning id into line;
      cogs := cogs + round((l->>'qty')::numeric * cost, 2);
      if x is not null then insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, (y->>'id')::uuid, round((y->>'per')::numeric * (l->>'qty')::numeric, 3) from jsonb_array_elements(x->'parts') y;
      else insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, k.product_id, k.qty * (l->>'qty')::numeric from public.combo_items k where k.combo_id = pr.id; end if;
    end loop;
    for r in select z.id, coalesce(t.q, 0) - coalesce((was_taken->>(z.id::text))::numeric, 0) as more, z.cost_price from public.products z left join app.taken(s.id) t on t.product_id = z.id where t.q is not null or was_taken ? z.id::text order by z.id loop
      continue when r.more = 0;
      perform app.move_stock(r.id, s.warehouse_id, -r.more, 'correction', 'sale', s.id, s.number, r.cost_price); worth := worth + sign(r.more) * round(abs(r.more) * r.cost_price, 2);
    end loop;
    delete from public.coupon_uses where sale_id = s.id;
    if (c->>'coupon_id') is not null then insert into public.coupon_uses(coupon_id, sale_id, customer_id) values ((c->>'coupon_id')::uuid, s.id, cust); end if;
  else
    cogs := coalesce((select b.v from app.booked(s.id) b where b.account_id = app.acct('cogs')), 0);
  end if;
  if moved then update public.sale_items set warranty_until = app.warranty_end(product_id, d) where sale_id = s.id and warranty_until is not null; end if;
  select sum(i.net) into net from public.sale_items i where i.sale_id = s.id;

  -- 2. the accounts: the bill counts on its own day, as it is now. Goods come back at what they cost today; that difference is a gain or loss on stock.
  select jsonb_object_agg(q.a, q.v) into target from (select t.a, sum(t.v) v from (values (app.acct('receivable'), tot), (app.acct('sales'), -net), (app.acct('tax'), -tax), (app.acct('rounding'), -ro), (app.acct('delivery'), -ship), (app.acct('cogs'), cogs),
    (app.acct('inventory'), coalesce((select b.v from app.booked(s.id) b where b.account_id = app.acct('inventory')), 0) - worth)) t(a, v) group by 1) q;
  select jsonb_agg(jsonb_build_object('a', q.a, 'd', q.v)) into x from (select z.a, sum(z.v) v from (select e.key::uuid a, e.value::numeric v from jsonb_each_text(target) e
    union all select app.acct('stock_adjust'), -(select sum(e.value::numeric) from jsonb_each_text(target) e)
    union all select b.account_id, -b.v from app.booked(s.id) b where not moved) z group by 1) q;
  if moved then perform app.post(s.sale_date, 'sale', 'sale', s.id, 'Moved to another day, ' || s.number, (select jsonb_agg(jsonb_build_object('a', b.account_id, 'd', -b.v)) from app.booked(s.id) b)); end if;
  perform app.post(d, 'sale', 'sale', s.id, 'Correction of ' || s.number, x);

  -- 3. the customer and the bill itself
  if cust is distinct from s.customer_id then
    if exists (select 1 from public.payments where sale_id = s.id and points is not null and not voided) then raise exception 'This bill was paid with the points of its customer, so the customer cannot be changed.'; end if;
    select coalesce(sum(points), 0) into have from public.loyalty_entries where sale_id = s.id and note like 'Earned%';
    if have <> 0 then insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, s.id, -have, 'Earned on ' || s.number || ' by mistake'); end if;
    update public.coupon_uses set customer_id = cust where sale_id = s.id;
  end if;
  shop := (select app.state_of(tax_number, state_code) from public.settings where id = 1); place := coalesce((select app.state_of(tax_number, state_code) from public.customers where id = cust), shop);
  update public.sales set customer_id = cust, sale_date = d, due_date = case when p ? 'due_date' then nullif(p->>'due_date', '')::date else due_date end, gross = (c->>'gross')::numeric, item_discount = (c->>'item_discount')::numeric, order_discount = (c->>'discount')::numeric,
    coupon_id = (c->>'coupon_id')::uuid, coupon_code = c->>'coupon_code', coupon_discount = (c->>'coupon_discount')::numeric, tax = (c->>'tax')::numeric, round_off = ro, shipping = ship, total = tot, place_of_supply = place, inter_state = shop is not null and place <> shop,
    note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else note end, custom = coalesce(p->'custom', custom), corrections = corrections + 1, corrected_at = now() where id = s.id;

  -- 4. the money: a payment can go to the account it really went to, and moves along when the day changes
  for pay in select * from public.payments where sale_id = s.id and not voided and direction = 'in' order by created_at, id loop
    new_acc := coalesce((select nullif(y->>'account_id', '')::uuid from jsonb_array_elements(coalesce(p->'methods', '[]')) y where (y->>'id')::uuid = pay.id limit 1), pay.account_id);
    new_day := case when moved and pay.paid_on = s.sale_date then d else pay.paid_on end;
    continue when new_acc is not distinct from pay.account_id and new_day = pay.paid_on;
    if new_acc is distinct from pay.account_id then
      if pay.account_id is null then raise exception 'What was paid with a gift card or points cannot be changed to another way of paying.'; end if;
      select * into a from public.accounts where id = new_acc and money_kind is not null and active; if not found then raise exception 'Choose how it is paid.'; end if;
      if exists (select 1 from public.cash_sessions z where z.account_id in (new_acc, pay.account_id) and z.closed_at is not null and pay.created_at between z.opened_at and z.closed_at) then raise exception 'The cash drawer was counted and closed after this payment, so cash can no longer be changed on it.'; end if;
      update public.payments set account_id = a.id, method = a.name where id = pay.id;
    end if;
    update public.payments set paid_on = new_day where id = pay.id;
    old_acc := coalesce(pay.account_id, case when pay.gift_card_id is not null then app.acct('gift_cards') else app.acct('loyalty') end); new_acc := coalesce(new_acc, old_acc);
    if new_day = pay.paid_on then perform app.post(new_day, 'payment', 'sale', s.id, 'Payment method corrected, ' || s.number, jsonb_build_array(jsonb_build_object('a', new_acc, 'd', pay.amount), jsonb_build_object('a', old_acc, 'c', pay.amount)));
    else
      perform app.post(pay.paid_on, 'payment', 'sale', s.id, 'Payment moved to another day, ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('receivable'), 'd', pay.amount), jsonb_build_object('a', old_acc, 'c', pay.amount)));
      perform app.post(new_day, 'payment', 'sale', s.id, 'Payment for ' || s.number, jsonb_build_array(jsonb_build_object('a', new_acc, 'd', pay.amount), jsonb_build_object('a', app.acct('receivable'), 'c', pay.amount)));
    end if;
  end loop;
  perform app.refund(s.id, null, nullif(p->>'account_id', '')::uuid, back, app.today(), s.number);
  for x in select * from jsonb_array_elements(coalesce(p->'payments', '[]')) loop perform app.pay(s.id, null, x || jsonb_build_object('paid_on', app.today())); end loop;
  select z.total - z.returned - z.paid into due from public.sales z where z.id = s.id;
  if due > 0 and cust is null then raise exception 'Choose a customer to leave % unpaid, or take the money now.', due; end if;
  if due > 0 and (cust is distinct from s.customer_id or due > s.total - s.returned - s.paid) then
    select credit_limit into lim from public.customers where id = cust for update;
    if lim is not null then
      select coalesce(sum(z.total - z.returned - z.paid), 0) into owes from public.sales z where z.customer_id = cust and z.status <> 'void' and z.id <> s.id;
      if owes + due > lim then raise exception 'This customer can owe at most %, and already owes %. Take at least % now, or raise the limit.', lim, owes, least(owes + due - lim, due); end if;
    end if;
  end if;
  perform app.earn(s.id);
  select * into s from public.sales where id = s.id;
  return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.returned - s.paid, 'refunded', back);
end $$;

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.correct_sale(jsonb) from public, anon; grant execute on function public.correct_sale(jsonb) to authenticated;
