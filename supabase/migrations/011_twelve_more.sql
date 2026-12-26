-- Inventory POS: day-end cash count, GST invoices, credit limits, sales made without internet, buying suggestions, batches,
-- stock counts, combo packs, prices for wholesale and VIP customers, and "tell me when it is back" in the online shop.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- new details ----------
alter table public.settings add column state_code text check (state_code ~ '^\d\d$'), add column reorder_days int not null default 30 check (reorder_days between 1 and 365);
alter table public.customers add column state_code text check (state_code ~ '^\d\d$'), add column credit_limit numeric(14,2) check (credit_limit >= 0), add column reminded_at timestamptz;
alter table public.products add column is_combo boolean not null default false, add column hsn_code text check (hsn_code ~ '^\d{4,8}$'), add column wholesale_price numeric(14,2) check (wholesale_price >= 0), add column vip_price numeric(14,2) check (vip_price >= 0);
alter table public.sales add column place_of_supply text, add column inter_state boolean not null default false, add column offline boolean not null default false;
alter table public.sale_items add column hsn_code text;
grant select (hsn_code) on public.sale_items to authenticated;
alter table public.sale_return_items add column net numeric(14,2) not null default 0, add column tax numeric(14,2) not null default 0;
update public.sale_return_items x set tax = round(x.total * i.tax_rate / (100 + i.tax_rate), 2), net = x.total - round(x.total * i.tax_rate / (100 + i.tax_rate), 2) from public.sale_items i where i.id = x.sale_item_id;
alter table public.purchase_items add column batch_no text, add column expiry_date date;
alter table public.accounts disable trigger account_insert;
insert into public.accounts(code, name, type, system_key) values ('4006', 'Cash short or over', 'income', 'cash_diff');
alter table public.accounts enable trigger account_insert;

create table public.combo_items (combo_id uuid not null references public.products(id) on delete cascade, product_id uuid not null references public.products(id), qty numeric(14,3) not null check (qty > 0), primary key (combo_id, product_id), check (combo_id <> product_id));
create index on public.combo_items(product_id);
-- what left the shelf for a combo line, so a return puts the same things back even after the combo has changed
create table public.sale_item_parts (sale_item_id uuid not null references public.sale_items(id) on delete cascade, product_id uuid not null references public.products(id), qty numeric(14,3) not null check (qty > 0), primary key (sale_item_id, product_id));
create index on public.sale_item_parts(product_id);
create table public.stock_batches (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, warehouse_id uuid not null references public.warehouses(id), batch_no text, expiry_date date, qty numeric(14,3) not null default 0 check (qty >= 0), purchase_id uuid references public.purchases(id) on delete set null, created_at timestamptz not null default now(), unique nulls not distinct (product_id, warehouse_id, batch_no, expiry_date));
create index on public.stock_batches(expiry_date) where qty > 0;
create index on public.stock_batches(warehouse_id); create index on public.stock_batches(purchase_id);
create table public.batch_moves (id bigint generated always as identity primary key, batch_id uuid not null references public.stock_batches(id) on delete cascade, qty numeric(14,3) not null, ref_type text, ref_id uuid, created_at timestamptz not null default now());
create index on public.batch_moves(batch_id); create index on public.batch_moves(ref_id);
create table public.stock_counts (id uuid primary key default gen_random_uuid(), number text not null unique, client_id uuid unique, warehouse_id uuid not null references public.warehouses(id), lines jsonb not null, counted int not null, changed int not null, value numeric(14,2) not null default 0, note text, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create index on public.stock_counts(warehouse_id);
create table public.cash_sessions (id uuid primary key default gen_random_uuid(), number text not null unique, account_id uuid not null references public.accounts(id), opening numeric(14,2) not null check (opening >= 0), opened_by uuid references public.profiles(id) on delete set null, opened_at timestamptz not null default now(), counted numeric(14,2) check (counted >= 0), expected numeric(14,2), difference numeric(14,2), parts jsonb not null default '{}', notes_count jsonb not null default '{}', closed_by uuid references public.profiles(id) on delete set null, closed_at timestamptz, note text, created_at timestamptz not null default now());
create unique index cash_sessions_open_uq on public.cash_sessions(account_id) where closed_at is null;
create index on public.cash_sessions(opened_by);
create table public.offline_sales (id uuid primary key, sale jsonb not null, total numeric(14,2) not null default 0, sold_at timestamptz not null default now(), reason text not null, status text not null default 'waiting' check (status in ('waiting','recorded','dropped')), sale_id uuid references public.sales(id) on delete set null, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create table public.stock_alerts (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, name text not null, phone text not null, status text not null default 'waiting' check (status in ('waiting','told')), told_at timestamptz, created_at timestamptz not null default now());
create unique index stock_alerts_uq on public.stock_alerts(product_id, phone) where status = 'waiting';

insert into public.message_templates(name, about, channel, body) values ('Dues reminder', 'customer', 'whatsapp', E'Hello {customer},\nThis is a gentle reminder that {due} is due at {shop}. The oldest bill is from {since}.\nPlease pay when it suits you. Thank you.') on conflict do nothing;

-- ---------- GST: which state a sale belongs to ----------
create function app.state_of(p_tax_number text, p_state text) returns text language sql immutable set search_path = '' as $$
  select case when upper(btrim(p_tax_number)) ~ '^\d\d[A-Z0-9]{13}$' then left(btrim(p_tax_number), 2) else p_state end;
$$;
create function app.on_sale_gst() returns trigger language plpgsql security definer set search_path = '' as $$
declare shop text := (select app.state_of(tax_number, state_code) from public.settings where id = 1);
begin
  new.place_of_supply := coalesce((select app.state_of(tax_number, state_code) from public.customers where id = new.customer_id), shop);
  new.inter_state := shop is not null and new.place_of_supply <> shop;
  return new;
end $$;
create trigger gst before insert on public.sales for each row execute function app.on_sale_gst();
create function app.on_sale_item_hsn() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.hsn_code := (select hsn_code from public.products where id = new.product_id); return new; end $$;
create trigger hsn before insert on public.sale_items for each row execute function app.on_sale_item_hsn();
create function app.on_return_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare i public.sale_items;
begin
  select * into i from public.sale_items where id = new.sale_item_id; -- its returned_qty already has this return in it
  new.net := round(i.net * i.returned_qty / i.qty, 2) - round(i.net * (i.returned_qty - new.qty) / i.qty, 2); new.tax := new.total - new.net;
  return new;
end $$;
create trigger split_tax before insert on public.sale_return_items for each row execute function app.on_return_item();

-- ---------- combo packs and prices per group ----------
create function app.combo_stock(p uuid, p_wh uuid default null) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(n), 0) from (select (select greatest(min(floor(coalesce(l.qty, 0) / c.qty)), 0) from public.combo_items c left join public.stock_levels l on l.product_id = c.product_id and l.warehouse_id = w.id where c.combo_id = p) n from public.warehouses w where w.id = p_wh or (p_wh is null and w.active)) q;
$$;
create function app.on_hand(p uuid, p_wh uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case when (select is_combo from public.products where id = p) then app.combo_stock(p, p_wh) else coalesce((select qty from public.stock_levels where product_id = p and warehouse_id = p_wh), 0) end;
$$;
create function app.unit_cost(p uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case when x.is_combo then (select coalesce(sum(round(c.qty * z.cost_price, 4)), 0) from public.combo_items c join public.products z on z.id = c.product_id where c.combo_id = x.id) else x.cost_price end from public.products x where x.id = p;
$$;
-- the price before discounts for this customer: their group's price where there is one
create function app.list_price(p uuid, p_customer uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(case (select customer_group from public.customers where id = p_customer) when 'Wholesale' then x.wholesale_price when 'VIP' then x.vip_price end, x.sell_price) from public.products x where x.id = p;
$$;

-- ---------- batches: goods that expire first are sold first ----------
-- Batches say which part of the stock has which date. stock_levels stays the truth for how much there is.
create function app.sync_expiry(p uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d date := (select min(expiry_date) from public.stock_batches where product_id = p and qty > 0);
begin
  perform set_config('app.batching', 'on', true);
  update public.products set expiry_date = d where id = p and expiry_date is distinct from d;
  perform set_config('app.batching', '', true);
end $$;
create function app.into_batch(p_product uuid, p_wh uuid, p_no text, p_date date, p_qty numeric, p_ref_type text, p_ref uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b uuid;
begin
  insert into public.stock_batches(product_id, warehouse_id, batch_no, expiry_date, qty, purchase_id) values (p_product, p_wh, nullif(btrim(p_no), ''), p_date, p_qty, case when p_ref_type = 'purchase' then p_ref end)
    on conflict (product_id, warehouse_id, batch_no, expiry_date) do update set qty = public.stock_batches.qty + excluded.qty, purchase_id = coalesce(excluded.purchase_id, public.stock_batches.purchase_id) returning id into b;
  insert into public.batch_moves(batch_id, qty, ref_type, ref_id) values (b, p_qty, p_ref_type, p_ref);
end $$;
create function app.move_batches(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_after numeric) returns void language plpgsql security definer set search_path = '' as $$
declare left_ numeric := abs(p_qty); took numeric; loose numeric; b record; arriving jsonb := nullif(current_setting('app.batch', true), '')::jsonb; want uuid := nullif(current_setting('app.batch_id', true), '')::uuid; d date := app.today();
begin
  if arriving is null and not exists (select 1 from public.stock_batches where product_id = p_product) and not (p_qty > 0 and p_kind = 'adjustment' and exists (select 1 from public.products where id = p_product and expiry_date is not null)) then return; end if;
  if p_qty > 0 then
    if arriving is not null then
      if nullif(btrim(arriving->>'batch_no'), '') is not null or nullif(arriving->>'expiry_date', '') is not null then perform app.into_batch(p_product, p_wh, arriving->>'batch_no', nullif(arriving->>'expiry_date', '')::date, p_qty, p_ref_type, p_ref); end if;
    elsif p_kind in ('sale return', 'void', 'transfer in', 'transfer cancelled') then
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
-- a new expiry date typed on the product goes to its stock
create function app.on_expiry_typed() returns trigger language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce(current_setting('app.batching', true), '') = 'on' or new.expiry_date is not distinct from old.expiry_date then return null; end if;
  select count(distinct coalesce(expiry_date, '-infinity')) into n from public.stock_batches where product_id = new.id and qty > 0;
  if n = 0 and new.expiry_date is not null then
    insert into public.stock_batches(product_id, warehouse_id, expiry_date, qty) select new.id, warehouse_id, new.expiry_date, qty from public.stock_levels where product_id = new.id and qty > 0
      on conflict (product_id, warehouse_id, batch_no, expiry_date) do update set qty = excluded.qty;
  elsif n = 1 and not exists (select 1 from public.stock_batches x join public.stock_batches y on y.product_id = x.product_id and y.warehouse_id = x.warehouse_id and y.batch_no is not distinct from x.batch_no and y.id <> x.id and y.expiry_date is not distinct from new.expiry_date where x.product_id = new.id and x.qty > 0) then
    update public.stock_batches set expiry_date = new.expiry_date where product_id = new.id and qty > 0;
  elsif n > 0 then perform app.sync_expiry(new.id); end if;
  return null;
end $$;
create trigger expiry_typed after update of expiry_date on public.products for each row execute function app.on_expiry_typed();
insert into public.stock_batches(product_id, warehouse_id, expiry_date, qty) select p.id, l.warehouse_id, p.expiry_date, l.qty from public.products p join public.stock_levels l on l.product_id = p.id where p.expiry_date is not null and l.qty > 0;

-- ---------- the functions below are earlier ones that now know about all this ----------

create or replace function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; act text := lower(tg_op);
begin
  if coalesce(current_setting('app.batching', true), '') = 'on' then return null; end if; -- the date of the next batch, not something a person changed
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return null; end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, label)
  values ((select id from public.profiles where id = auth.uid()), act, tg_table_name, r->>'id', coalesce(r->>'number', r->>'full_name', r->>'name', r->>'code', r->>'company_name'));
  return null;
end $$;
create or replace function app.move_stock(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_no text, p_cost numeric) returns void language plpgsql security definer set search_path = '' as $$
declare q numeric; nm text; w text;
begin
  if p_qty = 0 then return; end if;
  if (select is_combo from public.products where id = p_product) then raise exception '% is a combo pack. Change the stock of the items inside it.', (select name from public.products where id = p_product); end if;
  insert into public.stock_levels(product_id, warehouse_id, qty) values (p_product, p_wh, p_qty)
  on conflict (product_id, warehouse_id) do update set qty = public.stock_levels.qty + excluded.qty
  returning qty into q;
  if q < 0 and p_qty < 0 and not (select allow_negative_stock from public.settings where id = 1) and coalesce(current_setting('app.allow_short', true), '') <> 'on' then
    select name into nm from public.products where id = p_product;
    select name into w from public.warehouses where id = p_wh;
    raise exception 'Not enough stock of % in % (only % left).', nm, w, trim_scale(q - p_qty) using errcode = 'P0001';
  end if;
  insert into public.stock_movements(product_id, warehouse_id, qty, kind, ref_type, ref_id, ref_no, unit_cost, created_by)
  values (p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, p_no, p_cost, auth.uid());
  perform app.move_batches(p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, q);
end $$;
create or replace function app.price_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_list numeric; v_gross numeric; v_disc numeric; v_net numeric;
  s_gross numeric := 0; s_disc numeric := 0; s_net numeric := 0; s_tax numeric := 0; s_total numeric := 0;
  man numeric := coalesce((p->>'discount')::numeric, 0);
  cp public.coupons; cp_amt numeric := 0; eligible numeric := 0; cust uuid := nullif(p->>'customer_id','')::uuid;
  run numeric := 0; prev numeric := 0; erun numeric := 0; eprev numeric := 0; v numeric; share numeric; base numeric; tx numeric; rate numeric;
  out_lines jsonb := '[]'; agreed numeric := nullif(current_setting('app.agreed', true), '')::numeric; can_edit boolean := agreed is not null or app.has_perm('sales.discount'); rnd numeric := (select round_to from public.settings where id = 1); off_ numeric := 0;
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one product.'; end if;
  if man < 0 then raise exception 'Discount cannot be negative.'; end if;
  if man > 0 and not can_edit then raise exception 'You do not have permission to give discounts.' using errcode='42501'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    select x.*, coalesce(t.rate, 0) as rate, coalesce(u.allow_decimal, false) as dec into pr
    from public.products x left join public.taxes t on t.id = x.tax_id left join public.units u on u.id = x.unit_id
    where x.id = (i->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    if pr.status <> 'active' then raise exception '% is not for sale right now.', pr.name; end if;
    v_qty := round((i->>'qty')::numeric, 3);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity of % must be more than zero.', pr.name; end if;
    if not pr.dec and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', pr.name; end if;
    v_list := app.list_price(pr.id, cust);
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, v_list), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> v_list or v_pct > v_auto) and not can_edit then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name || coalesce(' - ' || pr.variant_label, ''), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', app.unit_cost(pr.id)));
  end loop;
  if man > s_net then raise exception 'The discount is more than the order.'; end if;

  if nullif(btrim(p->>'coupon_code'), '') is not null then
    select * into cp from public.coupons where code = upper(btrim(p->>'coupon_code'));
    if not found or not cp.active then raise exception 'That coupon code is not valid.'; end if;
    if cp.starts_on > app.today() then raise exception 'That coupon has not started yet.'; end if;
    if cp.ends_on < app.today() then raise exception 'That coupon has expired.'; end if;
    if cp.usage_limit is not null and (select count(*) from public.coupon_uses where coupon_id = cp.id) >= cp.usage_limit then raise exception 'That coupon has been used up.'; end if;
    if cp.once_per_customer then
      if cust is null then raise exception 'Choose a customer to use this coupon.'; end if;
      if exists (select 1 from public.coupon_uses where coupon_id = cp.id and customer_id = cust) then raise exception 'This customer has already used that coupon.'; end if;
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
drop function public.pos_catalog(uuid, uuid);
create function public.pos_catalog(p_warehouse uuid, p_customer uuid DEFAULT NULL::uuid) returns TABLE(id uuid, name text, sku text, barcode text, category_id uuid, category text, brand text, unit text, allow_decimal boolean, sell_price numeric, tax_rate numeric, tax_inclusive boolean, auto_discount numeric, image_url text, stock numeric, expiry_date date, hsn_code text, is_combo boolean) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need('pos.use','sales.manage');
  return query select p.id, p.name || coalesce(' - ' || p.variant_label, ''), p.sku, p.barcode, coalesce(c.parent_id, c.id), coalesce(pc.name, c.name), b.name, u.short_name, coalesce(u.allow_decimal,false),
    app.list_price(p.id, p_customer), coalesce(t.rate,0), p.tax_inclusive, app.auto_discount(p.id, p_customer), p.image_url, case when p.is_combo then app.combo_stock(p.id, p_warehouse) else coalesce(s.qty,0) end, p.expiry_date, p.hsn_code, p.is_combo
  from public.products p
  left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id
  left join public.brands b on b.id = p.brand_id left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id
  left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = p_warehouse
  where p.status = 'active' and not (coalesce(s.qty, 0) = 0 and exists (select 1 from public.products x where x.parent_id = p.id and x.status = 'active') and not exists (select 1 from public.stock_levels z where z.product_id = p.id and z.qty <> 0)) order by 2;
end $$;
create or replace function public.create_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; s public.sales; l jsonb; pay_row jsonb; wh uuid := (p->>'warehouse_id')::uuid; cust uuid := nullif(p->>'customer_id','')::uuid;
  d date := coalesce(nullif(p->>'sale_date','')::date, app.today()); cogs numeric := 0; net numeric := 0; cid uuid := nullif(p->>'client_id','')::uuid; part record; line uuid; lim numeric; owes numeric; off boolean := coalesce(current_setting('app.offline', true), '') = 'on'; ids uuid[]; ship numeric := round(coalesce(nullif(p->>'shipping','')::numeric, 0), 2);
begin
  perform app.need('pos.use','sales.manage');
  if d <> app.today() and not off then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if ship < 0 then raise exception 'The delivery charge cannot be negative.'; end if;
  if cid is not null then
    select * into s from public.sales where client_id = cid;
    if found then return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid); end if;
  end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if nullif(btrim(p->>'coupon_code'),'') is not null then perform 1 from public.coupons where code = upper(btrim(p->>'coupon_code')) for update; end if;
  -- lock products in one order so two tills never wait on each other
  select array_agg(x) into ids from (select (x->>'product_id')::uuid x from jsonb_array_elements(p->'items') x union select c.product_id from public.combo_items c where c.combo_id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x)) q;
  perform 1 from public.products where id = any(ids) order by id for no key update;
  perform 1 from public.stock_levels where warehouse_id = wh and product_id = any(ids) order by product_id for update;
  c := app.price_cart(p);
  insert into public.sales(number, client_id, source, customer_id, warehouse_id, store_id, sale_date, due_date, gross, item_discount, order_discount, coupon_id, coupon_code, coupon_discount, tax, round_off, shipping, total, custom, delivery_status, delivery_address, delivery_staff_id, note, created_by)
  values (app.next_no('INV'), cid, case when p->>'source' in ('invoice','online') then p->>'source' else 'pos' end, cust, wh, coalesce((select store_id from public.profiles where id = auth.uid()), (select id from public.stores where is_default and active)), d, nullif(p->>'due_date','')::date,
    (c->>'gross')::numeric, (c->>'item_discount')::numeric, (c->>'discount')::numeric, (c->>'coupon_id')::uuid, c->>'coupon_code', (c->>'coupon_discount')::numeric, (c->>'tax')::numeric, (c->>'round_off')::numeric, ship, (c->>'total')::numeric + ship, coalesce(p->'custom', '{}'),
    case when coalesce((p->>'delivery')::boolean, false) then 'pending' else 'none' end, nullif(p->>'delivery_address',''), nullif(p->>'delivery_staff_id','')::uuid, nullif(p->>'note',''), auth.uid())
  returning * into s;
  if off then update public.sales set offline = true where id = s.id; end if;
  for l in select * from jsonb_array_elements(c->'lines') loop
    insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price)
    values ((select (d + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date from public.products x join public.warranties w on w.id = x.warranty_id where x.id = (l->>'product_id')::uuid), s.id, (l->>'product_id')::uuid, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric, (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, (l->>'cost')::numeric) returning id into line;
    -- a combo pack takes its own items off the shelf
    insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, product_id, qty * (l->>'qty')::numeric from public.combo_items where combo_id = (l->>'product_id')::uuid;
    for part in select x.product_id, x.qty, z.cost_price from public.sale_item_parts x join public.products z on z.id = x.product_id where x.sale_item_id = line union all select (l->>'product_id')::uuid, (l->>'qty')::numeric, (l->>'cost')::numeric where not exists (select 1 from public.products where id = (l->>'product_id')::uuid and is_combo) order by 1 loop
      perform app.move_stock(part.product_id, wh, -part.qty, 'sale', 'sale', s.id, s.number, part.cost_price);
      cogs := cogs + round(part.qty * part.cost_price, 2);
    end loop;
    net := net + (l->>'net')::numeric;
  end loop;
  if s.coupon_id is not null then insert into public.coupon_uses(coupon_id, sale_id, customer_id) values (s.coupon_id, s.id, cust); end if;
  perform app.post(d, 'sale', 'sale', s.id, 'Sale ' || s.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('receivable'), 'd', s.total), jsonb_build_object('a', app.acct('sales'), 'c', net), jsonb_build_object('a', app.acct('tax'), 'c', s.tax), jsonb_build_object('a', app.acct('rounding'), 'c', s.round_off), jsonb_build_object('a', app.acct('delivery'), 'c', s.shipping),
    jsonb_build_object('a', app.acct('cogs'), 'd', cogs), jsonb_build_object('a', app.acct('inventory'), 'c', cogs)));
  for pay_row in select * from jsonb_array_elements(coalesce(p->'payments','[]')) loop
    perform app.pay(s.id, null, pay_row || jsonb_build_object('paid_on', d));
  end loop;
  select * into s from public.sales where id = s.id;
  if cust is null and s.paid < s.total then raise exception 'Choose a customer to sell on credit, or take the full amount.'; end if;
  if s.paid < s.total then
    select credit_limit into lim from public.customers where id = cust for update;
    if lim is not null then
      select coalesce(sum(total - returned - paid), 0) into owes from public.sales where customer_id = cust and status <> 'void' and id <> s.id;
      if owes + s.total - s.paid > lim then raise exception 'This customer can owe at most %, and already owes %. Take at least % now, or raise the limit.', lim, owes, least(owes + s.total - s.paid - lim, s.total - s.paid) + s.paid; end if;
    end if;
  end if;
  perform app.earn(s.id);
  if nullif(p->>'held_id','') is not null then delete from public.held_orders where id = (p->>'held_id')::uuid; end if;
  if nullif(p->>'quotation_id','') is not null then
    update public.quotations set status = 'converted', sale_id = s.id where id = (p->>'quotation_id')::uuid and status <> 'converted';
    if not found then raise exception 'This quotation has already been turned into a sale.'; end if;
  end if;
  if nullif(p->>'online_order_id','') is not null then
    update public.online_orders set status = 'accepted', sale_id = s.id where id = (p->>'online_order_id')::uuid and status = 'new';
    if not found then raise exception 'This online order has already been handled.'; end if;
  end if;
  return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid);
end $$;
create or replace function public.void_sale(p_id uuid, p_reason text DEFAULT NULL::text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; it public.sale_items; e record; j uuid; c numeric; adj numeric := 0; part record; worth numeric := 0;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = p_id for update;
  if not found or s.status = 'void' then raise exception 'This sale is already void.'; end if;
  if s.returned > 0 then raise exception 'This sale has returns, so it cannot be voided.'; end if;
  for it in select * from public.sale_items where sale_id = s.id loop
    for part in select x.product_id, x.qty from public.sale_item_parts x where x.sale_item_id = it.id union all select it.product_id, it.qty where not exists (select 1 from public.sale_item_parts x where x.sale_item_id = it.id) loop
      select cost_price into c from public.products where id = part.product_id;
      perform app.move_stock(part.product_id, s.warehouse_id, part.qty, 'void', 'sale', s.id, s.number, c);
      worth := worth + round(part.qty * c, 2);
    end loop;
  end loop;
  for e in select * from public.journal_entries where ref_type = 'sale' and ref_id = s.id order by created_at loop
    insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by) values (app.today(), 'void', 'sale', s.id, 'Void ' || s.number, auth.uid()) returning id into j;
    insert into public.journal_lines(entry_id, account_id, debit, credit) select j, account_id, credit, debit from public.journal_lines where entry_id = e.id;
  end loop;
  -- the goods come back at what they cost today; the difference with what the sale booked is a gain or loss
  adj := worth - coalesce((select sum(l.credit - l.debit) from public.journal_lines l join public.journal_entries x on x.id = l.entry_id where x.ref_type = 'sale' and x.ref_id = s.id and x.kind = 'sale' and l.account_id = app.acct('inventory')), 0);
  perform app.post(app.today(), 'void', 'sale', s.id, 'Void cost ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', adj), jsonb_build_object('a', app.acct('stock_adjust'), 'c', adj)));
  update public.gift_cards g set balance = g.balance + x.amt from (select gift_card_id, sum(amount) amt from public.payments where sale_id = s.id and gift_card_id is not null and not voided group by 1) x where g.id = x.gift_card_id;
  update public.payments set voided = true where sale_id = s.id;
  delete from public.coupon_uses where sale_id = s.id;
  update public.sales set status = 'void', paid = 0, note = concat_ws(' | ', note, 'Void: ' || nullif(p_reason,'')) where id = s.id;
  perform app.earn(s.id);
  insert into public.loyalty_entries(customer_id, sale_id, points, note) select s.customer_id, s.id, x, 'Given back, ' || s.number || ' void' from (select -coalesce(sum(points), 0) x from public.loyalty_entries where sale_id = s.id and note like 'Used%') q where x > 0;
end $$;
create or replace function public.return_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales; r public.sale_returns; x jsonb; it public.sale_items; q numeric; n numeric; t numeric; sn numeric := 0; st numeric := 0; cogs numeric := 0; back numeric; ro numeric := 0; part record;
  d date := app.today(); rs boolean := coalesce((p->>'restock')::boolean, true);
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
  insert into public.sale_returns(number, sale_id, return_date, restock, reason, created_by) values (app.next_no('SR'), s.id, d, rs, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric, 3); continue when q is null or q = 0;
    select * into it from public.sale_items where id = (x->>'sale_item_id')::uuid and sale_id = s.id for update;
    if not found then raise exception 'That item is not on this sale.'; end if;
    if q < 0 or it.returned_qty + q > it.qty then raise exception 'You can return at most % of %.', trim_scale(it.qty - it.returned_qty), it.name; end if;
    n := round(it.net * (it.returned_qty + q) / it.qty, 2) - round(it.net * it.returned_qty / it.qty, 2);
    t := round(it.tax * (it.returned_qty + q) / it.qty, 2) - round(it.tax * it.returned_qty / it.qty, 2);
    update public.sale_items set returned_qty = returned_qty + q where id = it.id;
    insert into public.sale_return_items(return_id, sale_item_id, product_id, name, qty, total) values (r.id, it.id, it.product_id, it.name, q, n + t);
    if rs then
      -- goods come back at today's average cost, so the shelf value stays right
      for part in select x.product_id, round(x.qty * q / it.qty, 3) as qty from public.sale_item_parts x where x.sale_item_id = it.id union all select it.product_id, q where not exists (select 1 from public.sale_item_parts x where x.sale_item_id = it.id) loop
        select cost_price into it.cost_price from public.products where id = part.product_id;
        perform app.move_stock(part.product_id, s.warehouse_id, part.qty, 'sale return', 'sale', s.id, r.number, it.cost_price);
        cogs := cogs + round(part.qty * it.cost_price, 2);
      end loop;
    end if;
    sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.sale_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  -- the last item back also takes back the rounding
  if s.round_off <> 0 and not exists (select 1 from public.sale_items where sale_id = s.id and returned_qty < qty) then ro := s.round_off; end if;
  update public.sales set returned = returned + sn + st + ro where id = s.id returning * into s;
  perform app.post(d, 'sale return', 'sale', s.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('sales_returns'), 'd', sn), jsonb_build_object('a', app.acct('tax'), 'd', st), jsonb_build_object('a', app.acct('rounding'), 'd', ro), jsonb_build_object('a', app.acct('receivable'), 'c', sn + st + ro),
    jsonb_build_object('a', app.acct('inventory'), 'd', cogs), jsonb_build_object('a', app.acct('cogs'), 'c', cogs)));
  back := greatest(s.paid - (s.total - s.returned), 0);
  perform app.refund(s.id, null, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.sale_returns set net = sn, tax = st, total = sn + st + ro, refunded = back where id = r.id;
  perform app.earn(s.id);
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st + ro, 'refunded', back);
end $$;
create or replace function public.set_purchase_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.purchases; i public.purchase_items; q numeric; c numeric; nc numeric; diff numeric := 0; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = p_id for update;
  if not found or b.status in ('received','cancelled') then raise exception 'This order is closed.'; end if;
  if p_status not in ('draft','sent','approved','received','cancelled') then raise exception 'That status is not possible.'; end if;
  if p_status = 'received' then
    perform set_config('app.costing', 'on', true);
    for i in select * from public.purchase_items where purchase_id = b.id order by product_id loop
      select cost_price into c from public.products where id = i.product_id for update;
      select greatest(coalesce(sum(qty),0),0) into q from public.stock_levels where product_id = i.product_id;
      nc := round((q * c + i.landed) / (q + i.qty), 4);
      perform set_config('app.batch', jsonb_build_object('batch_no', i.batch_no, 'expiry_date', i.expiry_date)::text, true);
      perform app.move_stock(i.product_id, b.warehouse_id, i.qty, 'purchase', 'purchase', b.id, b.number, round(i.landed / i.qty, 4));
      perform set_config('app.batch', '', true);
      update public.products set cost_price = nc where id = i.product_id;
      -- the average is kept to 4 decimals; book the rounding so stock value and ledger agree
      diff := diff + (round((q + i.qty) * nc, 2) - round(q * c, 2) - i.landed);
    end loop;
    perform set_config('app.costing', 'off', true);
    perform app.post(d, 'purchase', 'purchase', b.id, 'Purchase ' || b.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('inventory'), 'd', b.net + b.shipping + diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff),
      jsonb_build_object('a', app.acct('tax'), 'd', b.tax), jsonb_build_object('a', app.acct('payable'), 'c', b.total)));
    update public.purchases set received_date = d where id = b.id;
  end if;
  update public.purchases set status = p_status where id = b.id;
end $$;
create or replace function public.save_purchase(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.purchases; x jsonb; pr record; g numeric; tot numeric := 0; run numeric := 0; pd numeric := 0; ps numeric := 0; sd numeric; ss numeric; net_ numeric; tx numeric; sn numeric := 0; st numeric := 0; it public.purchase_items;
  disc numeric := coalesce(nullif(p->>'discount','')::numeric,0); ship numeric := coalesce(nullif(p->>'shipping','')::numeric,0); want text := coalesce(nullif(p->>'status',''),'draft');
begin
  perform app.need('purchases.manage');
  if nullif(p->>'supplier_id','') is null then raise exception 'Choose a supplier.'; end if;
  if nullif(p->>'warehouse_id','') is null then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.purchases(number, supplier_id, warehouse_id, order_date, created_by) values (app.next_no('PO'), (p->>'supplier_id')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'order_date','')::date, app.today()), auth.uid()) returning * into b;
  else
    select * into b from public.purchases where id = (p->>'id')::uuid for update;
    if not found or b.status in ('received','cancelled') then raise exception 'This order can no longer be changed.'; end if;
    delete from public.purchase_items where purchase_id = b.id;
  end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    select z.id, z.name || coalesce(' - ' || z.variant_label,'') as name, coalesce(t.rate,0) rate, z.is_combo into pr from public.products z left join public.taxes t on t.id = z.tax_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    if pr.is_combo then raise exception '% is a combo pack. Order the items inside it.', pr.name; end if;
    g := round((x->>'qty')::numeric * (x->>'unit_cost')::numeric, 2);
    insert into public.purchase_items(purchase_id, product_id, name, qty, unit_cost, tax_rate, net, batch_no, expiry_date) values (b.id, pr.id, pr.name, round((x->>'qty')::numeric,3), (x->>'unit_cost')::numeric, coalesce(nullif(x->>'tax_rate','')::numeric, pr.rate), g, nullif(btrim(x->>'batch_no'),''), nullif(x->>'expiry_date','')::date);
    tot := tot + g;
  end loop;
  if disc > tot then raise exception 'The discount is more than the order.'; end if;
  for it in select * from public.purchase_items where purchase_id = b.id order by id loop
    run := run + it.net;
    sd := case when tot = 0 then 0 else round(disc * run / tot, 2) - pd end; pd := pd + sd;
    ss := case when tot = 0 then 0 else round(ship * run / tot, 2) - ps end; ps := ps + ss;
    net_ := it.net - sd; tx := round(net_ * it.tax_rate / 100, 2);
    update public.purchase_items set net = net_, tax = tx, landed = net_ + ss where id = it.id;
    sn := sn + net_; st := st + tx;
  end loop;
  if tot = 0 then ship := 0; end if;
  update public.purchases set supplier_id = (p->>'supplier_id')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, order_date = coalesce(nullif(p->>'order_date','')::date, order_date), expected_date = nullif(p->>'expected_date','')::date, supplier_ref = nullif(p->>'supplier_ref',''),
    discount = disc, shipping = ship, net = sn, tax = st, total = sn + st + ship, note = nullif(p->>'note','') where id = b.id;
  if want <> b.status then perform public.set_purchase_status(b.id, want); end if;
  if want = 'received' and jsonb_typeof(p->'payment') = 'object' then perform app.pay(null, b.id, p->'payment'); end if;
  return b.id;
end $$;
create or replace function app.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p->>'id','')::uuid; r public.products; q numeric := coalesce(nullif(p->>'opening_stock','')::numeric, 0); sku_ text := nullif(btrim(p->>'sku'),'');
begin
  if nullif(btrim(p->>'name'),'') is null then raise exception 'Enter a product name.'; end if;
  if i is null then
    insert into public.products(name, sku) values (btrim(p->>'name'), coalesce(sku_, app.next_no('SKU'))) returning id into i;
  end if;
  update public.products set name = btrim(p->>'name'), sku = coalesce(sku_, sku), barcode = nullif(btrim(p->>'barcode'),''), description = nullif(p->>'description',''),
    category_id = nullif(p->>'category_id','')::uuid, brand_id = nullif(p->>'brand_id','')::uuid, unit_id = nullif(p->>'unit_id','')::uuid, tax_id = nullif(p->>'tax_id','')::uuid,
    tax_inclusive = coalesce((p->>'tax_inclusive')::boolean, false), cost_price = coalesce(nullif(p->>'cost_price','')::numeric, 0), sell_price = coalesce(nullif(p->>'sell_price','')::numeric, 0),
    discount_pct = coalesce(nullif(p->>'discount_pct','')::numeric, 0), min_qty = coalesce(nullif(p->>'min_qty','')::numeric, 0), expiry_date = nullif(p->>'expiry_date','')::date, image_url = nullif(p->>'image_url',''),
    tags = coalesce((select array_agg(distinct lower(btrim(t))) from jsonb_array_elements_text(coalesce(p->'tags','[]')) t where btrim(t) <> ''), '{}'), status = coalesce(nullif(p->>'status',''),'active'),
    hsn_code = case when p ? 'hsn_code' then nullif(btrim(p->>'hsn_code'),'') else hsn_code end, wholesale_price = case when p ? 'wholesale_price' then nullif(p->>'wholesale_price','')::numeric else wholesale_price end, vip_price = case when p ? 'vip_price' then nullif(p->>'vip_price','')::numeric else vip_price end,
    parent_id = coalesce(nullif(p->>'parent_id','')::uuid, parent_id), variant_label = coalesce(nullif(p->>'variant_label',''), variant_label),
    warranty_id = nullif(p->>'warranty_id','')::uuid, custom = coalesce(p->'custom', custom),
    images = case when p ? 'images' then coalesce((select array_agg(x) from (select x from jsonb_array_elements_text(p->'images') x where x ~ '^https?://[^ "<>]+$' limit 12) q), '{}') else images end
  where id = i returning * into r;
  if not found then raise exception 'This product no longer exists.'; end if;
  if q > 0 and nullif(p->>'id','') is null then
    perform app.adjust(i, coalesce(nullif(p->>'warehouse_id','')::uuid, (select default_warehouse_id from public.settings where id = 1)), 'addition', q, 'Opening stock', app.today(), null);
  end if;
  return i;
end $$;
create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; x jsonb; v text; r public.products; root uuid; own jsonb;
begin
  perform app.need('products.manage');
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if jsonb_typeof(p->'combo') = 'array' then p := (p - 'variants' - 'opening_stock' - 'expiry_date') || '{"min_qty": 0}'; end if;
  i := app.save_product(p);
  -- a combo pack: other products sold together at one price
  if jsonb_typeof(p->'combo') = 'array' then
    if jsonb_array_length(p->'combo') = 0 then raise exception 'Add the products that are in the combo pack.'; end if;
    if exists (select 1 from public.stock_levels where product_id = i and qty <> 0) or exists (select 1 from public.products where parent_id = i or (id = i and parent_id is not null)) then raise exception 'A product with stock or variants cannot become a combo pack.'; end if;
    if exists (select 1 from public.combo_items where product_id = i) or exists (select 1 from public.products z join jsonb_array_elements(p->'combo') y on z.id = (y->>'product_id')::uuid where z.is_combo or z.id = i) then raise exception 'A combo pack cannot be inside another combo pack.'; end if;
    if exists (select 1 from jsonb_array_elements(p->'combo') y join public.products z on z.id = (y->>'product_id')::uuid left join public.units u on u.id = z.unit_id where coalesce((y->>'qty')::numeric, 0) <= 0 or (not coalesce(u.allow_decimal, false) and (y->>'qty')::numeric <> trunc((y->>'qty')::numeric))) then raise exception 'Check the quantities in the combo pack.'; end if;
    delete from public.combo_items where combo_id = i;
    insert into public.combo_items(combo_id, product_id, qty) select i, (y->>'product_id')::uuid, sum((y->>'qty')::numeric) from jsonb_array_elements(p->'combo') y group by 2;
    update public.products set is_combo = true, cost_price = app.unit_cost(i) where id = i;
    return i;
  end if;
  select * into r from public.products where id = i; root := coalesce(r.parent_id, r.id);
  -- what every variant shares follows the product above it
  if r.parent_id is null then
    update public.products set name = r.name, category_id = r.category_id, brand_id = r.brand_id, unit_id = r.unit_id, tax_id = r.tax_id, tax_inclusive = r.tax_inclusive, warranty_id = r.warranty_id, hsn_code = r.hsn_code, description = r.description where parent_id = r.id;
  end if;
  -- each variant is its own product, with its own code, price and stock
  if jsonb_typeof(p->'variants') = 'array' then
    for x in select * from jsonb_array_elements(p->'variants') loop
      own := case when jsonb_typeof(x) = 'object' then x else jsonb_build_object('label', x #>> '{}') end; v := btrim(own->>'label');
      if nullif(v, '') is null or exists (select 1 from public.products where parent_id = root and lower(variant_label) = lower(v)) then continue; end if;
      perform app.save_product((p - 'id' - 'barcode' - 'variants' - 'opening_stock') || jsonb_strip_nulls(jsonb_build_object('sell_price', nullif(own->>'sell_price',''), 'cost_price', nullif(own->>'cost_price',''), 'opening_stock', nullif(own->>'opening_stock',''), 'barcode', nullif(btrim(own->>'barcode'),'')))
        || jsonb_build_object('name', r.name, 'sku', (select coalesce(z.sku, r.sku) from public.products z where z.id = root) || '-' || coalesce(nullif(upper(regexp_replace(v, '[^A-Za-z0-9]+', '', 'g')), ''), substr(md5(v), 1, 5)), 'parent_id', root, 'variant_label', v));
    end loop;
  end if;
  return i;
end $$;
create or replace function public.import_products(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; added int := 0; changed int := 0; errs jsonb := '[]'; cat uuid; sub uuid; br uuid; un uuid; tx uuid; ex uuid; m text;
begin
  perform app.need('products.manage');
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      cat := null; sub := null; br := null; un := null; tx := null; ex := null;
      if nullif(btrim(r->>'category'),'') is not null then
        select id into cat from public.categories where lower(name) = lower(btrim(r->>'category')) and parent_id is null;
        if cat is null then insert into public.categories(name) values (btrim(r->>'category')) returning id into cat; end if;
        if nullif(btrim(r->>'sub_category'),'') is not null then
          select id into sub from public.categories where lower(name) = lower(btrim(r->>'sub_category')) and parent_id = cat;
          if sub is null then insert into public.categories(name, parent_id) values (btrim(r->>'sub_category'), cat) returning id into sub; end if;
        end if;
      end if;
      if nullif(btrim(r->>'brand'),'') is not null then
        select id into br from public.brands where lower(name) = lower(btrim(r->>'brand'));
        if br is null then insert into public.brands(name) values (btrim(r->>'brand')) returning id into br; end if;
      end if;
      if nullif(btrim(r->>'unit'),'') is not null then
        select id into un from public.units where lower(name) = lower(btrim(r->>'unit')) or lower(short_name) = lower(btrim(r->>'unit')) limit 1;
        if un is null then raise exception 'Unit "%" does not exist', r->>'unit'; end if;
      end if;
      if nullif(btrim(r->>'tax_rate'),'') is not null then
        select id into tx from public.taxes where rate = (r->>'tax_rate')::numeric and active order by created_at limit 1;
        if tx is null then raise exception 'There is no tax with rate %', r->>'tax_rate'; end if;
      end if;
      if nullif(btrim(r->>'hsn_code'),'') !~ '^\d{4,8}$' then raise exception 'HSN code "%" needs 4 to 8 digits', r->>'hsn_code'; end if;
      select id into ex from public.products where sku = nullif(btrim(r->>'sku'),'');
      if ex is null then
        perform app.save_product(r || jsonb_build_object('category_id', coalesce(sub, cat), 'brand_id', br, 'unit_id', un, 'tax_id', tx, 'tags', '[]'::jsonb));
        added := added + 1;
      else
        update public.products set name = coalesce(nullif(btrim(r->>'name'),''), name), barcode = coalesce(nullif(btrim(r->>'barcode'),''), barcode), category_id = coalesce(sub, cat, category_id), brand_id = coalesce(br, brand_id), unit_id = coalesce(un, unit_id), tax_id = coalesce(tx, tax_id),
          cost_price = coalesce(nullif(r->>'cost_price','')::numeric, cost_price), sell_price = coalesce(nullif(r->>'sell_price','')::numeric, sell_price), min_qty = coalesce(nullif(r->>'min_qty','')::numeric, min_qty), hsn_code = coalesce(nullif(btrim(r->>'hsn_code'),''), hsn_code), wholesale_price = coalesce(nullif(r->>'wholesale_price','')::numeric, wholesale_price), vip_price = coalesce(nullif(r->>'vip_price','')::numeric, vip_price), expiry_date = coalesce(nullif(r->>'expiry_date','')::date, expiry_date) where id = ex;
        changed := changed + 1;
      end if;
    exception when others then
      get stacked diagnostics m = message_text;
      errs := errs || jsonb_build_array(jsonb_build_object('row', n, 'name', r->>'name', 'error', m));
    end;
  end loop;
  return jsonb_build_object('added', added, 'updated', changed, 'errors', errs);
end $$;
create or replace function app.shop_items(ids uuid[] DEFAULT NULL::uuid[]) returns TABLE(id uuid, name text, description text, image_url text, category text, unit text, price numeric, was numeric, in_stock boolean, available numeric, allow_decimal boolean) language sql stable security definer set search_path = '' as $$
  -- the price a visitor pays: after discount, with tax
  select p.id, p.full_name, p.description, p.image_url, coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,'')), p.unit,
    round(round(p.sell_price * (100 - app.auto_discount(p.id)) / 100, 2) * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2),
    round(p.sell_price * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2), q.n > 0, q.n, coalesce(u.allow_decimal, false)
  from public.v_products p left join public.units u on u.id = p.unit_id cross join lateral (select app.on_hand(p.id, (select default_warehouse_id from public.settings where settings.id = 1)) as n) q
  where p.status = 'active' and p.sell_price > 0 and not p.is_heading and (p.expiry_date is null or p.expiry_date >= app.today()) and (ids is null or p.id = any(ids));
$$;
create or replace function public.notifications() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o jsonb := '[]'; n bigint; d date := app.today();
begin
  if not app.is_active() then return o; end if;
  if app.has_perm('products.view') or app.has_perm('stock.view') then
    select count(*) into n from public.v_products p where status = 'active' and low_stock;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','low_stock','count',n,'text', n || case when n = 1 then ' product is' else ' products are' end || ' low on stock','to','/products/low-stock')); end if;
    select count(*) into n from public.v_products where status = 'active' and expiry_date <= d + 30 and stock > 0;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','expiry','count',n,'text', n || case when n = 1 then ' product has' else ' products have' end || ' expired or will within 30 days','to','/products/expired?tab=soon')); end if;
  end if;
  if app.has_perm('sales.view') then
    select count(*) into n from public.sales where status <> 'void' and total - returned - paid > 0 and due_date < d;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','due','count',n,'text', n || case when n = 1 then ' invoice is' else ' invoices are' end || ' past the due date','to','/sales?tab=late')); end if;
  end if;
  if app.has_perm('users.manage') then
    select count(*) into n from public.profiles where status = 'pending';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','users','count',n,'text', n || case when n = 1 then ' person is' else ' people are' end || ' waiting for access','to','/users?tab=pending')); end if;
  end if;
  if app.has_perm('sales.manage') then
    select count(*) into n from public.online_orders where status = 'new';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','online','count',n,'text', n || ' new online ' || case when n = 1 then 'order' else 'orders' end,'to','/online-orders?tab=new')); end if;
  end if;
  if app.has_perm('sales.manage') then
    select count(*) into n from public.v_stock_alerts where status = 'waiting' and back;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','back','count',n,'text', n || case when n = 1 then ' visitor waits' else ' visitors wait' end || ' for a product that is back','to','/stock-alerts?tab=back')); end if;
    select count(*) into n from public.offline_sales where status = 'waiting';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','offline','count',n,'text', n || case when n = 1 then ' sale' else ' sales' end || ' made without internet to check','to','/sales/offline?tab=waiting')); end if;
  end if;
  if app.has_perm('hr.manage') then
    select count(*) into n from public.leaves where status = 'pending';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','leave','count',n,'text', n || ' leave ' || case when n = 1 then 'request' else 'requests' end || ' to decide','to','/hr/leaves?tab=pending')); end if;
  end if;
  if app.has_perm('sales.refund') then
    select count(*) into n from public.refund_requests where status = 'requested';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','refund','count',n,'text', n || ' refund ' || case when n = 1 then 'request' else 'requests' end || ' to decide','to','/refunds/requests')); end if;
  end if;
  return o;
end $$;
create or replace function public.report(p_name text, p_from date, p_to date, p_id uuid DEFAULT NULL::uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_name in ('trial_balance','balance_sheet','cash_flow','profit_loss','account_statement','annual') then perform app.need('finance.view'); else perform app.need('reports.view'); end if;
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  case p_name
  when 'sales' then
    select jsonb_agg(x) into r from (select sale_date as day, count(*) orders, sum(gross) gross, sum(item_discount+order_discount+coupon_discount) discount, sum(tax) tax, sum(total) total, sum(returned) returned, sum(total-returned) net, sum(paid) paid, sum(total-returned-paid) due from public.sales where status <> 'void' and sale_date between p_from and p_to group by 1 order by 1 desc) x;
  when 'products', 'sold_stock' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.sku, p.category_name as category, sum(i.sold) sold, sum(i.returned) returned, sum(i.revenue) revenue, sum(i.profit) profit, p.stock from app.sold_lines(p_from, p_to) i join public.v_products p on p.id = i.product_id group by p.id, p.full_name, p.sku, p.category_name, p.stock order by 7 desc) x;
  when 'categories' then
    select jsonb_agg(x) into r from (select coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,''), 'No category') as name, sum(i.kept) sold, sum(i.revenue) revenue, sum(i.profit) profit from app.sold_lines(p_from, p_to) i join public.v_products p on p.id = i.product_id group by 1 order by 3 desc) x;
  when 'staff' then
    select jsonb_agg(x) into r from (select u.id, coalesce(u.full_name,'Removed user') as name, r2.name as role, st.name as store, count(*) orders, sum(s.total-s.returned) revenue, round(avg(s.total-s.returned),2) average, max(e.sales_target) as target from public.sales s left join public.profiles u on u.id = s.created_by left join public.roles r2 on r2.id = u.role_id left join public.stores st on st.id = u.store_id left join public.employees e on e.user_id = u.id where s.status <> 'void' and s.sale_date between p_from and p_to group by u.id, u.full_name, r2.name, st.name order by 6 desc) x;
  when 'stores' then
    select jsonb_agg(x) into r from (select coalesce(st.name,'No store') as name, count(*) orders, sum(s.total-s.returned) revenue from public.sales s left join public.stores st on st.id = s.store_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 3 desc) x;
  when 'payments' then
    select jsonb_agg(x) into r from (select method as name, count(*) filter (where direction='in') received_count, coalesce(sum(amount) filter (where direction='in'),0) received, coalesce(sum(amount) filter (where direction='out'),0) paid_out from public.payments where not voided and paid_on between p_from and p_to group by 1 order by 3 desc) x;
  when 'purchases' then
    select jsonb_agg(x) into r from (select id, number, received_date as day, supplier_name as supplier, warehouse_name as warehouse, net, tax, total, returned, paid, due from public.v_purchases where status = 'received' and received_date between p_from and p_to order by received_date desc) x;
  when 'inventory' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, brand_name as brand, stock, unit, cost_price as cost, sell_price as price, round(stock*cost_price,2) as stock_value, round(stock*sell_price,2) as sale_value from public.v_products where (status <> 'archived' or stock <> 0) and not is_combo order by 10 desc) x;
  when 'stock_history' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.sku, coalesce(sum(m.qty) filter (where app.local_day(m.created_at) < p_from),0) opening, coalesce(sum(m.qty) filter (where m.qty > 0 and app.local_day(m.created_at) >= p_from),0) added, coalesce(-sum(m.qty) filter (where m.qty < 0 and app.local_day(m.created_at) >= p_from),0) removed, sum(m.qty) closing from public.stock_movements m join public.v_products p on p.id = m.product_id where app.local_day(m.created_at) <= p_to group by p.id, p.full_name, p.sku order by 2) x;
  when 'low_stock' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, stock, min_qty, greatest(min_qty - stock, 0) as short_by from public.v_products p where status = 'active' and low_stock order by stock) x;
  when 'expiry' then
    select jsonb_agg(x) into r from (select product_id as id, product_name || coalesce(' (' || batch_no || ')', '') as name, sku, expiry_date, qty as stock, value as stock_value from public.v_batches where expiry_date <= p_to order by expiry_date) x;
  when 'customers' then
    select jsonb_agg(x) into r from (select c.id, c.name, c.phone, count(*) orders, sum(s.total-s.returned) total, sum(s.paid) paid, sum(s.total-s.returned-s.paid) due from public.sales s join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to group by c.id order by 5 desc) x;
  when 'customer_due' then
    select jsonb_agg(x) into r from (select id, number, customer_name as customer, customer_phone as phone, sale_date as day, due_date, total, paid, due from public.v_sales where due > 0 and sale_date between p_from and p_to order by sale_date) x;
  when 'suppliers' then
    select jsonb_agg(x) into r from (select c.id, c.name, c.phone, count(*) orders, sum(s.total-s.returned) total, sum(s.paid) paid, sum(s.total-s.returned-s.paid) due from public.purchases s join public.suppliers c on c.id = s.supplier_id where s.status = 'received' and s.received_date between p_from and p_to group by c.id order by 5 desc) x;
  when 'supplier_due' then
    select jsonb_agg(x) into r from (select id, number, supplier_name as supplier, received_date as day, total, paid, due from public.v_purchases where due > 0 and received_date between p_from and p_to order by received_date) x;
  when 'tax' then
    select jsonb_agg(x) into r from (
      select 'Sales' as kind, i.tax_rate as rate, sum(i.net) taxable, sum(i.tax) tax from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 2
      union all select 'Sales returns', i.tax_rate, -sum(round(i.net*ri.qty/i.qty,2)), -sum(round(i.tax*ri.qty/i.qty,2)) from public.sale_return_items ri join public.sale_returns r3 on r3.id = ri.return_id join public.sale_items i on i.id = ri.sale_item_id where r3.return_date between p_from and p_to group by 2
      union all select 'Purchases', i.tax_rate, sum(i.net), sum(i.tax) from public.purchase_items i join public.purchases b on b.id = i.purchase_id where b.status = 'received' and b.received_date between p_from and p_to group by 2
      union all select 'Purchase returns', i.tax_rate, -sum(round(i.net*ri.qty/i.qty,2)), -sum(round(i.tax*ri.qty/i.qty,2)) from public.purchase_return_items ri join public.purchase_returns r3 on r3.id = ri.return_id join public.purchase_items i on i.id = ri.purchase_item_id where r3.return_date between p_from and p_to group by 2) x;
  when 'expense', 'income' then
    select jsonb_agg(x) into r from (select entry_date as day, number, category_name as category, account_name as account, payee, note, amount from public.v_entries where kind = p_name and entry_date between p_from and p_to order by entry_date desc) x;
  when 'attendance' then
    select jsonb_agg(x) into r from (select e.code, e.name, count(*) filter (where a.status = 'present') present, count(*) filter (where a.status = 'late') late, count(*) filter (where a.status = 'half_day') half_day, count(*) filter (where a.status = 'absent') absent, count(*) filter (where a.status = 'leave') on_leave, round(coalesce(sum(a.worked_minutes),0)/60.0,1) hours from public.employees e left join public.v_attendance a on a.employee_id = e.id and a.day between p_from and p_to where e.status = 'active' group by e.id order by e.name) x;
  when 'trial_balance' then
    select jsonb_agg(x) into r from (select code, name, type, greatest(net,0) debit, greatest(-net,0) credit from app.balances(null, p_to) where net <> 0 order by code) x;
  when 'profit_loss' then
    select jsonb_agg(x) into r from (select code, name, type, case when system_key in ('cogs','sales_returns') then system_key else type end as section, case when type = 'income' then -net else net end amount from app.balances(p_from, p_to) where type in ('income','expense') and net <> 0 order by code) x;
  when 'balance_sheet' then
    select jsonb_agg(x) into r from (
      select code, name, type, case when type = 'asset' then net else -net end amount from app.balances(null, p_to) where type in ('asset','liability','equity') and net <> 0
      union all select '3999', 'Profit so far', 'equity', -coalesce(sum(net),0) from app.balances(null, p_to) where type in ('income','expense') order by 1) x;
  when 'cash_flow' then
    select jsonb_agg(x) into r from (select e.kind as name, sum(l.debit) money_in, sum(l.credit) money_out, sum(l.debit-l.credit) net from public.journal_lines l join public.journal_entries e on e.id = l.entry_id join public.accounts a on a.id = l.account_id where a.money_kind is not null and e.kind <> 'transfer' and e.entry_date between p_from and p_to group by 1 order by 4 desc) x;
  when 'account_statement' then
    select jsonb_agg(x) into r from (
      select null::bigint id, p_from as day, 'Opening balance' as memo, '' as kind, 0::numeric as debit, 0::numeric as credit, coalesce((select sum(debit-credit) from public.v_account_lines where account_id = p_id and entry_date < p_from),0) as balance
      union all select id, entry_date, memo, kind, debit, credit, coalesce((select sum(debit-credit) from public.v_account_lines where account_id = p_id and entry_date < p_from),0) + sum(debit-credit) over (order by entry_date, id)
      from public.v_account_lines where account_id = p_id and entry_date between p_from and p_to order by day, id nulls first) x;
  when 'annual' then
    select jsonb_agg(x) into r from (select to_char(m,'YYYY-MM') as month,
      (select coalesce(-sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where system_key = 'sales') sales,
      (select coalesce(sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where system_key = 'sales_returns') returns,
      (select coalesce(sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where system_key = 'cogs') cost,
      (select coalesce(-sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where type = 'income' and coalesce(system_key,'') not in ('sales','sales_returns')) other_income,
      (select coalesce(sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where type = 'expense' and coalesce(system_key,'') <> 'cogs') expenses,
      (select coalesce(-sum(net),0) from app.balances(m::date, (m + interval '1 month' - interval '1 day')::date) where type in ('income','expense')) profit
      from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') m order by m) x;
  else raise exception 'Unknown report.';
  end case;
  return coalesce(r, '[]');
end $$;
-- ---------- lists that show the new details ----------
create or replace view public.v_products with (security_invoker = on) as
  SELECT p.id, p.name, p.sku, p.barcode, p.description, p.category_id, p.brand_id, p.unit_id, p.tax_id, p.tax_inclusive, CASE WHEN p.is_combo THEN app.unit_cost(p.id)::numeric(14,4) ELSE p.cost_price END AS cost_price, p.sell_price, p.discount_pct, p.min_qty, p.expiry_date, p.image_url, p.tags, p.status, p.parent_id, p.variant_label, p.warranty_id, p.custom, p.created_at, p.updated_at, p.images, COALESCE(c.name, ''::text) AS category_name, COALESCE(pc.name, ''::text) AS parent_category_name, COALESCE(b.name, ''::text) AS brand_name, u.short_name AS unit, wa.name AS warranty_name, wa.duration AS warranty_duration, wa.period AS warranty_period, t.name AS tax_name, COALESCE(t.rate, 0::numeric) AS tax_rate, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) END AS stock, COALESCE(s.qty, 0::numeric) <= p.min_qty AND NOT (k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric) AND NOT p.is_combo AS low_stock, p.name || COALESCE(' - '::text || p.variant_label, ''::text) AS full_name, lower(concat_ws(' '::text, p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags, ' '::text))) AS search, COALESCE(k.n, 0::bigint)::integer AS variants, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) + COALESCE(k.qty, 0::numeric) END AS family_stock, k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric AS is_heading, p.is_combo, p.hsn_code, p.wholesale_price, p.vip_price FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories pc ON pc.id = c.parent_id LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN units u ON u.id = p.unit_id LEFT JOIN taxes t ON t.id = p.tax_id LEFT JOIN warranties wa ON wa.id = p.warranty_id LEFT JOIN ( SELECT stock_levels.product_id, sum(stock_levels.qty) AS qty FROM stock_levels GROUP BY stock_levels.product_id) s ON s.product_id = p.id LEFT JOIN ( SELECT x.parent_id, count(DISTINCT x.id) AS n, sum(l.qty) AS qty FROM products x LEFT JOIN stock_levels l ON l.product_id = x.id WHERE x.parent_id IS NOT NULL AND x.status <> 'archived'::text GROUP BY x.parent_id) k ON k.parent_id = p.id;
create or replace view public.v_customers with (security_invoker = on) as
  SELECT c.id, c.name, c.phone, c.email, c.address, c.city, c.tax_number, c.notes, c.customer_group, c.birthday, c.custom, c.active, c.created_at, COALESCE(x.orders, 0::bigint)::integer AS orders, COALESCE(x.spent, 0::numeric) AS spent, COALESCE(x.due, 0::numeric) AS due, COALESCE(( SELECT sum(l.points) AS sum FROM loyalty_entries l WHERE l.customer_id = c.id), 0::bigint)::integer AS points, lower(concat_ws(' '::text, c.name, c.phone, c.email, c.city)) AS search, c.state_code, c.credit_limit, c.reminded_at FROM customers c LEFT JOIN ( SELECT sales.customer_id, count(*) AS orders, sum(sales.total - sales.returned) AS spent, sum(sales.total - sales.returned - sales.paid) AS due FROM sales WHERE sales.status <> 'void'::text GROUP BY sales.customer_id) x ON x.customer_id = c.id;
create or replace view public.v_sales with (security_invoker = on) as
  SELECT s.id, s.number, s.client_id, s.source, s.status, s.customer_id, s.warehouse_id, s.store_id, s.sale_date, s.due_date, s.gross, s.item_discount, s.order_discount, s.coupon_id, s.coupon_code, s.coupon_discount, s.tax, s.round_off, s.total, s.paid, s.returned, s.custom, s.delivery_status, s.delivery_address, s.delivery_staff_id, s.note, s.created_by, s.created_at, s.shipping, s.courier, s.tracking_no, COALESCE(c.name, 'Walk-in customer'::text) AS customer_name, c.phone AS customer_phone, w.name AS warehouse_name, u.full_name AS user_name, d.full_name AS delivery_staff, st.name AS store_name, s.total - s.returned AS final_total, CASE WHEN s.status = 'void'::text THEN 0::numeric ELSE s.total - s.returned - s.paid END AS due, CASE WHEN s.status = 'void'::text THEN 'void'::text WHEN s.returned >= s.total AND s.total > 0::numeric THEN 'returned'::text WHEN (s.total - s.returned - s.paid) <= 0::numeric THEN 'paid'::text WHEN s.paid > 0::numeric THEN 'partial'::text ELSE 'unpaid'::text END AS payment_status, lower((((s.number || ' '::text) || COALESCE(c.name, 'walk-in'::text)) || ' '::text) || COALESCE(c.phone, ''::text)) AS search, s.place_of_supply, s.inter_state, s.offline, c.tax_number AS customer_tax_number FROM sales s LEFT JOIN customers c ON c.id = s.customer_id JOIN warehouses w ON w.id = s.warehouse_id LEFT JOIN profiles u ON u.id = s.created_by LEFT JOIN profiles d ON d.id = s.delivery_staff_id LEFT JOIN stores st ON st.id = s.store_id;
-- ---------- views ----------
create view public.v_batches with (security_invoker = on) as
  select b.id, b.product_id, b.warehouse_id, b.batch_no, b.expiry_date, b.qty, b.purchase_id, b.created_at, p.full_name as product_name, p.sku, p.unit, p.image_url, p.category_name, w.name as warehouse_name, round(b.qty * p.cost_price, 2) as value, lower(concat_ws(' ', p.search, b.batch_no)) as search
  from public.stock_batches b join public.v_products p on p.id = b.product_id join public.warehouses w on w.id = b.warehouse_id where b.qty > 0;
create view public.v_combo_items with (security_invoker = on) as
  select c.combo_id, c.product_id, c.qty, p.full_name as name, p.sku, p.unit, p.image_url, p.stock, p.sell_price, p.cost_price from public.combo_items c join public.v_products p on p.id = c.product_id;
create view public.v_stock_counts with (security_invoker = on) as
  select c.*, w.name as warehouse_name, u.full_name as user_name, lower(c.number || ' ' || w.name) as search from public.stock_counts c join public.warehouses w on w.id = c.warehouse_id left join public.profiles u on u.id = c.created_by;
create view public.v_cash_sessions with (security_invoker = on) as
  select s.*, a.name as account_name, u.full_name as opened_name, x.full_name as closed_name, lower(s.number || ' ' || a.name || ' ' || coalesce(u.full_name, '')) as search from public.cash_sessions s join public.accounts a on a.id = s.account_id left join public.profiles u on u.id = s.opened_by left join public.profiles x on x.id = s.closed_by where s.closed_at is not null;
create view public.v_offline_sales with (security_invoker = on) as
  select o.*, u.full_name as user_name, s.number as sale_number, lower(coalesce(u.full_name, '') || ' ' || o.reason) as search from public.offline_sales o left join public.profiles u on u.id = o.created_by left join public.sales s on s.id = o.sale_id;
create view public.v_stock_alerts with (security_invoker = on) as
  select a.*, p.full_name as product_name, p.image_url, (p.status = 'active' and app.on_hand(p.id, (select default_warehouse_id from public.settings where id = 1)) > 0) as back, lower(a.name || ' ' || a.phone || ' ' || p.full_name) as search from public.stock_alerts a join public.v_products p on p.id = a.product_id;

-- ---------- cash count at the end of the day ----------
create function app.till_parts(s public.cash_sessions) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from (select case when e.kind in ('payment', 'void') then 'sales' when e.kind = 'refund' then 'refunds' when e.kind in ('expense', 'income') then e.kind else 'other' end k, sum(l.debit - l.credit) v
    from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where l.account_id = s.account_id and e.kind <> 'opening balance' and e.created_at >= s.opened_at and e.created_at <= coalesce(s.closed_at, now()) group by 1) q where v <> 0;
$$;
create function public.tills() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare fin boolean := app.has_perm('finance.view');
begin
  perform app.need('pos.use', 'finance.view');
  return coalesce((select jsonb_agg(jsonb_build_object('account_id', a.id, 'name', a.name, 'last', (select counted from public.cash_sessions where account_id = a.id and closed_at is not null order by closed_at desc limit 1),
    'open', (select jsonb_build_object('id', s.id, 'number', s.number, 'opening', s.opening, 'opened_at', s.opened_at, 'opened_name', (select full_name from public.profiles where id = s.opened_by), 'mine', s.opened_by = auth.uid() or app.has_perm('finance.manage'))
      -- a cashier counts without knowing what the answer should be
      || case when fin then jsonb_build_object('parts', app.till_parts(s), 'expected', s.opening + (select coalesce(sum(value::numeric), 0) from jsonb_each_text(app.till_parts(s)))) else '{}' end from public.cash_sessions s where s.account_id = a.id and s.closed_at is null)) order by a.code) from public.accounts a where a.money_kind = 'cash' and a.active), '[]');
end $$;
create function public.open_till(p_account uuid, p_amount numeric) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  perform app.need('pos.use', 'finance.manage');
  if not exists (select 1 from public.accounts where id = p_account and money_kind = 'cash' and active) then raise exception 'Choose a cash account.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Enter how much cash is in the drawer.'; end if;
  if exists (select 1 from public.cash_sessions where account_id = p_account and closed_at is null) then raise exception 'This cash drawer is already open.'; end if;
  insert into public.cash_sessions(number, account_id, opening, opened_by) values (app.next_no('CC'), p_account, round(p_amount, 2), auth.uid()) returning id into i;
  return i;
end $$;
create function public.close_till(p_id uuid, p_counted numeric, p_notes jsonb default '{}', p_note text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.cash_sessions; parts_ jsonb; want numeric; diff numeric;
begin
  perform app.need('pos.use', 'finance.manage');
  select * into s from public.cash_sessions where id = p_id for update;
  if not found or s.closed_at is not null then raise exception 'This cash drawer is already closed.'; end if;
  if s.opened_by is distinct from auth.uid() and not app.has_perm('finance.manage') then raise exception 'Only the person who opened the drawer can close it.' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Enter how much cash you counted.'; end if;
  parts_ := app.till_parts(s); want := s.opening + (select coalesce(sum(value::numeric), 0) from jsonb_each_text(parts_)); diff := round(p_counted, 2) - want;
  update public.cash_sessions set counted = round(p_counted, 2), expected = want, difference = diff, parts = parts_, notes_count = coalesce(p_notes, '{}'), note = nullif(btrim(p_note), ''), closed_by = auth.uid(), closed_at = now() where id = s.id;
  -- the books follow what is really in the drawer
  perform app.post(app.today(), 'cash count', 'cash_session', s.id, 'Cash count ' || s.number, jsonb_build_array(jsonb_build_object('a', s.account_id, 'd', diff), jsonb_build_object('a', app.acct('cash_diff'), 'c', diff)));
  return jsonb_build_object('number', s.number, 'opening', s.opening, 'parts', parts_, 'expected', want, 'counted', round(p_counted, 2), 'difference', diff);
end $$;

-- ---------- credit book ----------
create function public.credit_book() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today();
begin
  perform app.need('sales.view');
  return coalesce((select jsonb_agg(x order by x.late desc, x.due desc) from (
    select c.id, c.name, c.phone, c.email, c.city, c.customer_group, c.credit_limit, c.reminded_at, sum(s.total - s.returned - s.paid) as due, count(*) as bills, min(s.sale_date) as since, greatest(d - min(coalesce(s.due_date, s.sale_date)), 0) as late,
      coalesce(sum(s.total - s.returned - s.paid) filter (where coalesce(s.due_date, s.sale_date) < d), 0) as overdue
    from public.sales s join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.total - s.returned - s.paid > 0 group by c.id) x), '[]');
end $$;
create function public.mark_reminded(p_customer uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need('sales.view'); update public.customers set reminded_at = now() where id = p_customer; end $$;

-- ---------- sales made without internet ----------
-- A sale that cannot be recorded as it happened waits for a manager, because the goods and the money have already changed hands.
create function public.sync_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid uuid := nullif(p->>'client_id', '')::uuid; at_ timestamptz := least(coalesce(nullif(p->>'sold_at', '')::timestamptz, now()), now()); r jsonb; o public.offline_sales; why text;
begin
  perform app.need('pos.use', 'sales.manage');
  if cid is null then raise exception 'This sale has no number of its own.'; end if;
  select * into o from public.offline_sales where id = cid;
  if found then return jsonb_build_object('id', o.sale_id, 'waiting', o.status = 'waiting', 'reason', o.reason); end if;
  begin
    if at_ < now() - interval '7 days' then raise exception 'It was made more than 7 days before it reached the shop.'; end if;
    perform set_config('app.offline', 'on', true);
    r := public.create_sale((p - 'customer_id' - 'coupon_code' - 'held_id' - 'quotation_id' - 'online_order_id' - 'due_date' - 'discount') || jsonb_build_object('source', 'pos', 'sale_date', app.local_day(at_)));
    perform set_config('app.offline', '', true);
    if (r->>'total')::numeric <> (p->>'total')::numeric then raise exception 'The price has changed: it was sold for %, and is now %.', p->>'total', r->>'total'; end if;
    update public.sales set created_at = at_ where id = (r->>'id')::uuid and offline;
    return r;
  exception when serialization_failure or deadlock_detected or lock_not_available or query_canceled then raise;
    when others then get stacked diagnostics why = message_text;
  end;
  perform set_config('app.offline', '', true);
  insert into public.offline_sales(id, sale, total, sold_at, reason, created_by) values (cid, p, coalesce((p->>'total')::numeric, 0), at_, why, auth.uid());
  return jsonb_build_object('id', null, 'waiting', true, 'reason', why);
end $$;
create function public.settle_offline_sale(p_id uuid, p_ok boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.offline_sales; r jsonb;
begin
  perform app.need('sales.manage');
  select * into o from public.offline_sales where id = p_id for update;
  if not found or o.status <> 'waiting' then raise exception 'This sale has already been handled.'; end if;
  if p_ok then
    perform set_config('app.agreed', o.total::text, true); perform set_config('app.offline', 'on', true); perform set_config('app.allow_short', 'on', true);
    r := public.create_sale((o.sale - 'customer_id' - 'coupon_code' - 'held_id' - 'quotation_id' - 'online_order_id' - 'due_date' - 'discount' - 'shipping') || jsonb_build_object('source', 'pos', 'sale_date', app.local_day(o.sold_at)));
    perform set_config('app.agreed', '', true); perform set_config('app.offline', '', true); perform set_config('app.allow_short', '', true);
    update public.sales set created_at = o.sold_at, created_by = coalesce(o.created_by, created_by) where id = (r->>'id')::uuid;
  end if;
  update public.offline_sales set status = case when p_ok then 'recorded' else 'dropped' end, sale_id = (r->>'id')::uuid where id = o.id;
  return (r->>'id')::uuid;
end $$;

-- ---------- what to buy, what does not sell, and counting the shelves ----------
create function public.reorder_list(p_days int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today(); cover int := coalesce(p_days, (select reorder_days from public.settings where id = 1));
begin
  perform app.need('purchases.view', 'stock.view');
  if cover not between 1 and 365 then raise exception 'Choose between 1 and 365 days.'; end if;
  return coalesce((select jsonb_agg(z order by z.days_left nulls last, z.name) from (
    select y.*, greatest(case when y.dec then round(y.want, 3) else ceil(y.want) end, 0) as suggest from (
      select p.id, p.full_name as name, p.sku, p.unit, p.image_url, p.stock, p.min_qty, coalesce(u.allow_decimal, false) as dec, round(coalesce(m.sold, 0) / m2.days, 3) as per_day, coalesce(i.n, 0) as coming, lead.days as lead_days,
        case when coalesce(m.sold, 0) > 0 then floor(greatest(p.stock, 0) * m2.days / m.sold)::int end as days_left, b.supplier_id, b.supplier_name, coalesce(b.unit_cost, p.cost_price) as unit_cost,
        greatest(coalesce(m.sold, 0) / m2.days * (lead.days + cover), 0) + p.min_qty - greatest(p.stock, 0) - coalesce(i.n, 0) as want
      from public.v_products p left join public.units u on u.id = p.unit_id
      -- what left the shelf in the last 60 days, also inside combo packs
      left join lateral (select greatest(-sum(v.qty), 0) as sold from public.stock_movements v join public.sales s on s.id = v.ref_id where v.product_id = p.id and v.ref_type = 'sale' and s.status <> 'void' and s.sale_date > d - 60) m on true
      left join lateral (select greatest(least(60, d - (select min(s.sale_date) from public.stock_movements v join public.sales s on s.id = v.ref_id where v.product_id = p.id and v.ref_type = 'sale' and s.sale_date > d - 60) + 1), 14)::numeric as days) m2 on true
      left join lateral (select sum(q.qty) as n from public.purchase_items q join public.purchases o on o.id = q.purchase_id where q.product_id = p.id and o.status in ('sent', 'approved')) i on true
      left join lateral (select o.supplier_id, sp.name as supplier_name, q.unit_cost from public.purchase_items q join public.purchases o on o.id = q.purchase_id join public.suppliers sp on sp.id = o.supplier_id where q.product_id = p.id and o.status = 'received' order by o.received_date desc, o.created_at desc limit 1) b on true
      left join lateral (select coalesce((select greatest(round(avg(o.received_date - o.order_date)), 1)::int from public.purchases o where o.supplier_id = b.supplier_id and o.status = 'received' and o.received_date >= o.order_date), 7) as days) lead on true
      where p.status = 'active' and not p.is_heading and not p.is_combo) y
    where y.want > 0 and (y.stock <= y.min_qty or y.days_left <= y.lead_days + 7)) z where z.suggest > 0 and (z.per_day > 0 or z.min_qty > 0)), '[]');
end $$;
create function public.slow_stock(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today();
begin
  perform app.need('reports.view', 'stock.view');
  return coalesce((select jsonb_agg(x order by x.value desc) from (
    select p.id, p.full_name as name, p.sku, p.unit, p.image_url, p.category_name as category, p.stock, round(p.stock * p.cost_price, 2) as value, p.sell_price as price, l.last_sold, d - coalesce(l.last_sold, l.arrived, app.local_day(p.created_at)) as idle
    from public.v_products p left join lateral (select max(s.sale_date) filter (where v.ref_type = 'sale') as last_sold, min(app.local_day(v.created_at)) as arrived from public.stock_movements v left join public.sales s on s.id = v.ref_id and s.status <> 'void' where v.product_id = p.id) l on true
    where p.stock > 0 and p.status <> 'archived' and not p.is_combo) x where x.idle >= p_days), '[]');
end $$;
create function public.finish_count(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare wh uuid := nullif(p->>'warehouse_id', '')::uuid; cid uuid := nullif(p->>'client_id', '')::uuid; c public.stock_counts; x jsonb; pr record; diff numeric; got numeric; had numeric; lines_ jsonb := '[]'; n int := 0; ch int := 0; val numeric := 0;
begin
  perform app.need('stock.manage');
  select * into c from public.stock_counts where client_id = cid;
  if found then return jsonb_build_object('id', c.id, 'number', c.number, 'changed', c.changed, 'value', c.value); end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'), 0) = 0 then raise exception 'Count at least one product.'; end if;
  insert into public.stock_counts(number, client_id, warehouse_id, lines, counted, changed, note, created_by) values (app.next_no('CNT'), cid, wh, '[]', 0, 0, nullif(btrim(p->>'note'), ''), auth.uid()) returning * into c;
  for x in select * from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    select z.id, z.name || coalesce(' - ' || z.variant_label, '') as name, z.cost_price, z.is_combo, coalesce(u.allow_decimal, false) as dec into pr from public.products z left join public.units u on u.id = z.unit_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this count no longer exists.'; end if;
    if pr.is_combo then raise exception '% is a combo pack. Count the items inside it.', pr.name; end if;
    got := round((x->>'counted')::numeric, 3); if got is null or got < 0 then raise exception 'Enter what you counted of %.', pr.name; end if;
    if not pr.dec and got <> trunc(got) then raise exception '% is counted in whole units.', pr.name; end if;
    -- what the app showed when this shelf was counted, so sales made since then stay sales
    had := coalesce((x->>'seen')::numeric, (select qty from public.stock_levels where product_id = pr.id and warehouse_id = wh), 0); diff := got - had; n := n + 1;
    if diff <> 0 then perform app.adjust(pr.id, wh, case when diff > 0 then 'addition' else 'subtraction' end, abs(diff), 'Stock count', app.today(), c.number); ch := ch + 1; val := val + round(diff * pr.cost_price, 2); end if;
    lines_ := lines_ || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'seen', had, 'counted', got, 'value', round(diff * pr.cost_price, 2)));
  end loop;
  update public.stock_counts set lines = lines_, counted = n, changed = ch, value = val where id = c.id;
  return jsonb_build_object('id', c.id, 'number', c.number, 'changed', ch, 'value', val);
end $$;
create function public.save_batch(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.stock_batches; q numeric := round(nullif(p->>'qty', '')::numeric, 3); no_ text := nullif(btrim(p->>'batch_no'), ''); d date := nullif(p->>'expiry_date', '')::date; loose numeric;
begin
  perform app.need('stock.manage');
  if no_ is null and d is null then raise exception 'Enter a batch number or an expiry date.'; end if;
  if nullif(p->>'id', '') is not null then
    select * into b from public.stock_batches where id = (p->>'id')::uuid for update;
    if not found then raise exception 'This batch no longer exists.'; end if;
    if exists (select 1 from public.stock_batches where product_id = b.product_id and warehouse_id = b.warehouse_id and batch_no is not distinct from no_ and expiry_date is not distinct from d and id <> b.id) then raise exception 'There is already a batch with this number and date.'; end if;
    update public.stock_batches set batch_no = no_, expiry_date = d where id = b.id;
  else
    perform 1 from public.stock_levels where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid for update;
    select coalesce((select qty from public.stock_levels where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid), 0) - coalesce(sum(qty), 0) into loose from public.stock_batches where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid;
    if q is null or q <= 0 or q > loose then raise exception 'Only % of the stock here has no batch yet.', trim_scale(greatest(loose, 0)); end if;
    perform app.into_batch((p->>'product_id')::uuid, (p->>'warehouse_id')::uuid, no_, d, q, 'batch', null);
    select * into b from public.stock_batches where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid and batch_no is not distinct from no_ and expiry_date is not distinct from d;
  end if;
  perform app.sync_expiry(b.product_id);
  return b.id;
end $$;
create function public.throw_batch(p_id uuid, p_qty numeric, p_reason text default 'Expired') returns void language plpgsql security definer set search_path = '' as $$
declare b public.stock_batches;
begin
  perform app.need('stock.manage');
  select * into b from public.stock_batches where id = p_id for update;
  if not found or p_qty is null or p_qty <= 0 or p_qty > b.qty then raise exception 'You can take out at most %.', trim_scale(coalesce(b.qty, 0)); end if;
  perform set_config('app.batch_id', b.id::text, true);
  perform app.adjust(b.product_id, b.warehouse_id, 'subtraction', round(p_qty, 3), coalesce(nullif(btrim(p_reason), ''), 'Expired'), app.today(), concat_ws(' ', 'Batch', b.batch_no, b.expiry_date));
  perform set_config('app.batch_id', '', true);
end $$;
create function public.set_purchase_batches(p_id uuid, p_items jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb;
begin
  perform app.need('purchases.manage');
  if not exists (select 1 from public.purchases where id = p_id and status not in ('received', 'cancelled')) then raise exception 'This order can no longer be changed.'; end if;
  for x in select * from jsonb_array_elements(p_items) loop update public.purchase_items set batch_no = nullif(btrim(x->>'batch_no'), ''), expiry_date = nullif(x->>'expiry_date', '')::date where id = (x->>'id')::uuid and purchase_id = p_id; end loop;
end $$;

-- ---------- GST report ----------
create function public.gst_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with l as (
    select 'sale' as kind, s.id as sale_id, i.tax_rate as rate, s.inter_state as inter, s.place_of_supply as place, app.state_of(c.tax_number, null) is not null as b2b, i.hsn_code as hsn, i.qty, i.net, i.tax from public.sale_items i join public.sales s on s.id = i.sale_id left join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to
    union all select 'return', s.id, i.tax_rate, s.inter_state, s.place_of_supply, app.state_of(c.tax_number, null) is not null, i.hsn_code, -x.qty, -x.net, -x.tax from public.sale_return_items x join public.sale_returns t on t.id = x.return_id join public.sales s on s.id = t.sale_id join public.sale_items i on i.id = x.sale_item_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to),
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

-- ---------- one page about one day ----------
create function public.day_summary(p_day date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_day, app.today()); fin boolean := app.has_perm('finance.view');
begin
  perform app.need('reports.view');
  return jsonb_build_object('day', d, 'now', (select to_jsonb(x) from app.sales_totals(d, d) x), 'before', (select to_jsonb(x) from app.sales_totals(d - 7, d - 7) x),
    'money', (select coalesce(jsonb_agg(x order by x.amount desc), '[]') from (select method as name, sum(case when direction = 'in' then amount else -amount end) as amount from public.payments where not voided and sale_id is not null and paid_on = d group by 1 having sum(case when direction = 'in' then amount else -amount end) <> 0) x),
    'credit_given', (select coalesce(sum(greatest(s.total - s.returned - coalesce((select sum(case when y.direction = 'in' then y.amount else -y.amount end) from public.payments y where y.sale_id = s.id and not y.voided and y.paid_on = d), 0), 0)), 0) from public.sales s where s.status <> 'void' and s.sale_date = d),
    'old_dues_paid', (select coalesce(sum(y.amount), 0) from public.payments y join public.sales s on s.id = y.sale_id where not y.voided and y.direction = 'in' and y.paid_on = d and s.sale_date < d),
    'dues', (select coalesce(sum(total - returned - paid), 0) from public.sales where status <> 'void'),
    'expenses', case when fin then (select coalesce(sum(amount), 0) from public.finance_entries where kind = 'expense' and entry_date = d) end,
    'cash', case when fin then (select coalesce(sum(balance), 0) from public.v_accounts where money_kind = 'cash' and active) end,
    'cash_diff', case when fin then (select sum(difference) from public.cash_sessions where app.local_day(closed_at) = d) end,
    'top', (select coalesce(jsonb_agg(x), '[]') from (select product_id as id, max(name) as name, sum(kept) as qty, sum(revenue) as total from app.sold_lines(d, d) group by 1 having sum(kept) > 0 order by 4 desc limit 5) x),
    'low', (select jsonb_build_object('count', count(*), 'names', coalesce(jsonb_agg(full_name order by stock, full_name) filter (where n <= 5), '[]')) from (select full_name, stock, row_number() over (order by stock, full_name) n from public.v_products where status = 'active' and low_stock and not is_heading) q),
    'expiring', (select count(*) from public.stock_batches where qty > 0 and expiry_date <= app.today() + 30),
    'web', (select count(*) from public.online_orders where status = 'new'));
end $$;

-- ---------- online shop: tell me when it is back ----------
create function public.ask_back_in_stock(p_product uuid, p_name text, p_phone text) returns void language plpgsql security definer set search_path = '' as $$
declare ph text := btrim(coalesce(p_phone, '')); pr record;
begin
  if not (select shop_enabled from public.settings where id = 1) then raise exception 'The online shop is closed.'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or ph !~ '^[0-9+() -]{6,25}$' then raise exception 'Please fill in your name and phone.'; end if;
  select * into pr from app.shop_items(array[p_product]);
  if not found then raise exception 'This product is not in the shop any more.'; end if;
  if pr.in_stock then raise exception 'Good news: this is in stock now.'; end if;
  if (select count(*) from public.stock_alerts where phone = ph and created_at > now() - interval '1 day') >= 20 or (select count(*) from public.stock_alerts where created_at > now() - interval '10 minutes') >= 100 then raise exception 'Too many requests just now. Please try again later.'; end if;
  insert into public.stock_alerts(product_id, name, phone) values (p_product, btrim(p_name), ph) on conflict (product_id, phone) where status = 'waiting' do nothing;
end $$;
create function public.told_back_in_stock(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need('sales.manage'); update public.stock_alerts set status = 'told', told_at = now() where id = p_id and status = 'waiting'; end $$;

-- ---------- who may see and do what ----------
do $$ declare t text; begin
  foreach t in array array['combo_items','sale_item_parts','stock_batches','batch_moves','stock_counts','cash_sessions','offline_sales','stock_alerts'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); end loop;
  foreach t in array array['v_batches','v_combo_items','v_stock_counts','v_cash_sessions','v_offline_sales','v_stock_alerts'] loop execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); end loop;
  foreach t in array array['stock_counts','cash_sessions','offline_sales'] loop execute format('create trigger audit after insert or update on public.%I for each row execute function app.audit()', t); end loop;
end $$;
create policy "read" on public.combo_items for select to authenticated using ((select app.has_perm('products.view')) or (select app.has_perm('stock.view')) or (select app.has_perm('sales.manage')) or (select app.has_perm('purchases.view')));
create policy "read" on public.sale_item_parts for select to authenticated using ((select app.has_perm('sales.view')));
create policy "read" on public.stock_batches for select to authenticated using ((select app.has_perm('products.view')) or (select app.has_perm('stock.view')) or (select app.has_perm('purchases.view')));
create policy "read" on public.batch_moves for select to authenticated using ((select app.has_perm('stock.view')));
create policy "read" on public.stock_counts for select to authenticated using ((select app.has_perm('stock.view')));
create policy "read" on public.cash_sessions for select to authenticated using ((select app.has_perm('finance.view')) or (closed_at is not null and opened_by = (select auth.uid()) and (select app.is_active())));
create policy "read" on public.offline_sales for select to authenticated using ((select app.has_perm('sales.view')) or (created_by = (select auth.uid()) and (select app.is_active())));
create policy "read" on public.stock_alerts for select to authenticated using ((select app.has_perm('sales.view')) or (select app.has_perm('sales.manage')));
create policy "remove" on public.stock_alerts for delete to authenticated using ((select app.has_perm('sales.manage')));
grant delete on public.stock_alerts to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.combo_stock(uuid, uuid), app.on_hand(uuid, uuid), app.unit_cost(uuid) to authenticated;
do $$ declare f text; begin
  foreach f in array array['pos_catalog(uuid,uuid)','tills()','open_till(uuid,numeric)','close_till(uuid,numeric,jsonb,text)','credit_book()','mark_reminded(uuid)','sync_sale(jsonb)','settle_offline_sale(uuid,boolean)','reorder_list(int)','slow_stock(int)','finish_count(jsonb)','save_batch(jsonb)','throw_batch(uuid,numeric,text)','set_purchase_batches(uuid,jsonb)','gst_report(date,date)','day_summary(date)','ask_back_in_stock(uuid,text,text)','told_back_in_stock(uuid)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
grant execute on function public.ask_back_in_stock(uuid, text, text) to anon;
