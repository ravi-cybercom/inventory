-- Inventory POS: add a missing product without leaving the bill.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

alter table public.products add column to_check boolean not null default false;
create index products_to_check_idx on public.products(id) where to_check;

-- A short form at the counter. The right "products.add" lets somebody use it who may not change products otherwise; it is off until an admin ticks it.
create function public.quick_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; r public.products; boss boolean := app.has_perm('products.manage'); buying boolean := coalesce((p->>'buying')::boolean, false); name_ text := btrim(p->>'name'); code text := nullif(btrim(p->>'barcode'), '');
  price numeric := round(coalesce(nullif(p->>'sell_price', '')::numeric, 0), 2); q numeric := coalesce(nullif(p->>'opening_stock', '')::numeric, 0); cost numeric := case when boss then coalesce(nullif(p->>'cost_price', '')::numeric, 0) else 0 end; wh uuid := nullif(p->>'warehouse_id', '')::uuid;
begin
  perform app.need('products.manage', 'products.add');
  if coalesce(name_, '') = '' then raise exception 'Enter a product name.'; end if;
  if price < 0 or cost < 0 then raise exception 'A price cannot be negative.'; end if;
  if price = 0 and not buying then raise exception 'Enter the selling price.'; end if;
  if q < 0 then raise exception 'The stock cannot be negative.'; end if;
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if q <> trunc(q) and not coalesce((select allow_decimal from public.units where id = nullif(p->>'unit_id', '')::uuid), false) then raise exception 'This unit is only sold in whole numbers. Check the stock or choose another unit.'; end if;
  if q > 0 and not buying and not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse first.'; end if;
  if code is not null then
    select * into r from public.products where barcode = code;
    if found then raise exception '% already has this barcode%', r.name, case when r.status = 'active' then '.' else ', but it is not for sale right now.' end; end if;
  end if;
  select * into r from public.products where lower(btrim(name)) = lower(name_) and parent_id is null order by status limit 1;
  if found then raise exception 'There is already a product called "%"%', r.name, case when r.status = 'active' then '.' else ', but it is not for sale right now.' end; end if;
  i := app.save_product(jsonb_build_object('name', name_, 'barcode', code, 'sell_price', price, 'cost_price', cost, 'tax_id', p->>'tax_id', 'tax_inclusive', coalesce((p->>'tax_inclusive')::boolean, false),
    'unit_id', p->>'unit_id', 'category_id', p->>'category_id', 'hsn_code', p->>'hsn_code') || case when q > 0 and not buying then jsonb_build_object('opening_stock', q, 'warehouse_id', wh) else '{}' end);
  update public.products set to_check = not boss or cost = 0 or price = 0 where id = i;
  return i;
end $$;

-- ---------- the same view and functions as before, with the new mark in them ----------
create or replace view public.v_products with (security_invoker = on) as
  SELECT p.id, p.name, p.sku, p.barcode, p.description, p.category_id, p.brand_id, p.unit_id, p.tax_id, p.tax_inclusive, CASE WHEN p.is_combo THEN app.unit_cost(p.id)::numeric(14,4) ELSE p.cost_price END AS cost_price, p.sell_price, p.discount_pct, p.min_qty, p.expiry_date, p.image_url, p.tags, p.status, p.parent_id, p.variant_label, p.warranty_id, p.custom, p.created_at, p.updated_at, p.images, COALESCE(c.name, ''::text) AS category_name, COALESCE(pc.name, ''::text) AS parent_category_name, COALESCE(b.name, ''::text) AS brand_name, u.short_name AS unit, wa.name AS warranty_name, wa.duration AS warranty_duration, wa.period AS warranty_period, t.name AS tax_name, COALESCE(t.rate, 0::numeric) AS tax_rate, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) END AS stock, COALESCE(s.qty, 0::numeric) <= p.min_qty AND NOT (k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric) AND NOT p.is_combo AS low_stock, p.name || COALESCE(' - '::text || p.variant_label, ''::text) AS full_name, lower(concat_ws(' '::text, p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags, ' '::text))) AS search, COALESCE(k.n, 0::bigint)::integer AS variants, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) + COALESCE(k.qty, 0::numeric) END AS family_stock, k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric AS is_heading, p.is_combo, p.hsn_code, p.wholesale_price, p.vip_price, p.to_check
  FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories pc ON pc.id = c.parent_id LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN units u ON u.id = p.unit_id LEFT JOIN taxes t ON t.id = p.tax_id LEFT JOIN warranties wa ON wa.id = p.warranty_id LEFT JOIN ( SELECT stock_levels.product_id, sum(stock_levels.qty) AS qty FROM stock_levels GROUP BY stock_levels.product_id) s ON s.product_id = p.id LEFT JOIN ( SELECT x.parent_id, count(DISTINCT x.id) AS n, sum(l.qty) AS qty FROM products x LEFT JOIN stock_levels l ON l.product_id = x.id WHERE x.parent_id IS NOT NULL AND x.status <> 'archived'::text GROUP BY x.parent_id) k ON k.parent_id = p.id;
create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; x jsonb; v text; r public.products; root uuid; own jsonb;
begin
  perform app.need('products.manage');
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if jsonb_typeof(p->'combo') = 'array' then p := (p - 'variants' - 'opening_stock' - 'expiry_date') || '{"min_qty": 0}'; end if;
  i := app.save_product(p);
  update public.products set to_check = false where id = i and to_check; -- somebody who knows the products has seen it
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
  if app.has_perm('products.manage') then
    select count(*) into n from public.products where to_check and status = 'active';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','new_product','count',n,'text', n || case when n = 1 then ' product was' else ' products were' end || ' added while billing. Check the cost and details','to','/products?tab=check')); end if;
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

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.quick_product(jsonb) from public, anon; grant execute on function public.quick_product(jsonb) to authenticated;
