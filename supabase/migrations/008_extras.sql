-- Inventory POS: product galleries, delivery charges and tracking, refund requests, unpaid bills, shop interest, follow and share, and more reports.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- new columns ----------
alter table public.products add column images text[] not null default '{}';
alter table public.categories add column description text, add column image_url text;
alter table public.brands add column logo_url text;
alter table public.warehouses add column email text, add column city text;
alter table public.stores add column manager_id uuid references public.profiles(id) on delete set null, add column is_default boolean not null default false;
create unique index stores_default_uq on public.stores(is_default) where is_default;
update public.stores set is_default = true where id = (select id from public.stores where active order by created_at limit 1);
alter table public.departments add column head_id uuid references public.employees(id) on delete set null;
alter table public.shifts add column week_off int[] not null default '{}' check (week_off <@ '{1,2,3,4,5,6,7}'::int[]);
alter table public.employees add column photo_url text, add column bank_account text;
alter table public.locations add column phone_code text, add column currency text, add column postal_code text;
alter table public.accounts add column holder text, add column account_no text, add column branch text, add column bank_code text;
alter table public.sales add column shipping numeric(14,2) not null default 0 check (shipping >= 0), add column courier text, add column tracking_no text;
alter table public.online_orders add column shipping numeric(14,2) not null default 0, add column delivery_name text;
alter table public.finance_entries add column paid_on date, add column reference text, add column receipt_path text, alter column account_id drop not null;
update public.finance_entries set paid_on = entry_date;
alter table public.finance_entries add constraint finance_entries_paid check ((paid_on is null) = (account_id is null));
alter table public.feed_posts add column shared_id uuid references public.feed_posts(id) on delete set null;

-- the first store marked as the usual one is used for people who are not tied to a store
create function app.on_store_default() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_default then update public.stores set is_default = false where is_default and id <> new.id; end if;
  return new;
end $$;
create trigger store_default before insert or update of is_default on public.stores for each row when (new.is_default) execute function app.on_store_default();

alter table public.accounts disable trigger account_insert;
insert into public.accounts(code, name, type, system_key) values ('1011','Income still to come','asset','income_due'), ('2005','Bills to pay','liability','bills'), ('4005','Delivery charges','income','delivery');
alter table public.accounts enable trigger account_insert;

-- ---------- new tables ----------
create table public.delivery_events (id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.sales(id) on delete cascade, status text not null, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create index delivery_events_sale_idx on public.delivery_events(sale_id);
create table public.delivery_options (id uuid primary key default gen_random_uuid(), name text not null unique check (btrim(name) <> ''), description text, price numeric(12,2) not null default 0 check (price >= 0), free_from numeric(12,2) check (free_from >= 0), pickup boolean not null default false, position int not null default 0, active boolean not null default true, created_at timestamptz not null default now());
insert into public.delivery_options(name, description, price, pickup, position) values ('Home delivery','Brought to your address',0,false,1), ('Collect from the shop','Pick it up yourself',0,true,2);
create table public.refund_requests (id uuid primary key default gen_random_uuid(), number text not null unique, sale_id uuid not null references public.sales(id) on delete cascade, items jsonb not null, amount numeric(14,2) not null check (amount > 0), reason text not null, restock boolean not null default true, status text not null default 'requested' check (status in ('requested','approved','rejected')), return_id uuid references public.sale_returns(id) on delete set null, created_by uuid references public.profiles(id) on delete set null, decided_by uuid references public.profiles(id) on delete set null, decided_at timestamptz, created_at timestamptz not null default now());
create table public.product_views (product_id uuid references public.products(id) on delete cascade, day date, n int not null default 1, primary key (product_id, day));
create table public.search_terms (term text, day date, n int not null default 1, primary key (term, day));
create table public.chat_reads (user_id uuid default auth.uid() references public.profiles(id) on delete cascade, other_id uuid not null, read_id bigint not null default 0, primary key (user_id, other_id));
create table public.feed_follows (user_id uuid default auth.uid() references public.profiles(id) on delete cascade, follows_id uuid references public.profiles(id) on delete cascade, primary key (user_id, follows_id), check (user_id <> follows_id));
create table public.task_comments (id uuid primary key default gen_random_uuid(), task_id uuid not null references public.project_tasks(id) on delete cascade, author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, body text not null check (btrim(body) <> '' and length(body) <= 2000), created_at timestamptz not null default now());
create table public.customer_notes (id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.customers(id) on delete cascade, author_id uuid default auth.uid() references public.profiles(id) on delete set null, body text not null check (btrim(body) <> '' and length(body) <= 2000), created_at timestamptz not null default now());

create function app.on_delivery() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.delivery_status <> 'none' and (tg_op = 'INSERT' or new.delivery_status <> old.delivery_status) then
    insert into public.delivery_events(sale_id, status, created_by) values (new.id, new.delivery_status, (select id from public.profiles where id = auth.uid()));
  end if;
  return null;
end $$;
create trigger delivery_event after insert or update of delivery_status on public.sales for each row execute function app.on_delivery();
insert into public.delivery_events(sale_id, status, created_at) select id, delivery_status, created_at from public.sales where delivery_status <> 'none';

-- ---------- views, with the new columns ----------
drop view public.v_products cascade;
create view public.v_products with (security_invoker = on) as
  select p.*, coalesce(c.name,'') as category_name, coalesce(pc.name,'') as parent_category_name, coalesce(b.name,'') as brand_name, u.short_name as unit, wa.name as warranty_name, wa.duration as warranty_duration, wa.period as warranty_period, t.name as tax_name, coalesce(t.rate,0) as tax_rate,
    coalesce(s.qty,0) as stock, coalesce(s.qty,0) <= p.min_qty as low_stock, p.name || coalesce(' - ' || p.variant_label,'') as full_name,
    lower(concat_ws(' ', p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags,' '))) as search
  from public.products p left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id left join public.brands b on b.id = p.brand_id
  left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id left join public.warranties wa on wa.id = p.warranty_id
  left join (select product_id, sum(qty) qty from public.stock_levels group by 1) s on s.product_id = p.id;
create view public.v_stock with (security_invoker = on) as
  select s.product_id || ':' || s.warehouse_id as id, s.product_id, s.warehouse_id, s.qty, w.name as warehouse_name, p.full_name as product_name, p.sku, p.category_name, p.unit, p.min_qty, p.cost_price, p.image_url, round(s.qty * p.cost_price,2) as value, p.brand_name, p.search
  from public.stock_levels s join public.v_products p on p.id = s.product_id join public.warehouses w on w.id = s.warehouse_id;
create view public.v_product_reviews with (security_invoker = on) as select r.*, p.full_name as product_name, lower(r.name || ' ' || r.body || ' ' || p.full_name) as search from public.product_reviews r join public.v_products p on p.id = r.product_id;
drop view public.v_categories;
create view public.v_categories with (security_invoker = on) as
  select c.*, p.name as parent_name, (select count(*) from public.products x where x.category_id = c.id)::int as products from public.categories c left join public.categories p on p.id = c.parent_id;
drop view public.v_brands;
create view public.v_brands with (security_invoker = on) as
  select b.*, (select count(*) from public.products x where x.brand_id = b.id)::int as products from public.brands b;
drop view public.v_stores;
create view public.v_stores with (security_invoker = on) as select s.*, w.name as warehouse_name, m.full_name as manager_name from public.stores s left join public.warehouses w on w.id = s.warehouse_id left join public.profiles m on m.id = s.manager_id;
create view public.v_warehouses with (security_invoker = on) as select w.*, coalesce(x.products, 0)::int as products, coalesce(x.units, 0) as units, coalesce(x.value, 0) as value from public.warehouses w left join (select warehouse_id, count(*) filter (where qty <> 0) products, sum(qty) units, sum(value) as value from public.v_stock group by 1) x on x.warehouse_id = w.id;
create view public.v_departments with (security_invoker = on) as select d.*, h.name as head_name, (select count(*) from public.employees e where e.department_id = d.id and e.status = 'active')::int as members from public.departments d left join public.employees h on h.id = d.head_id;
create view public.v_shifts with (security_invoker = on) as select s.*, (select count(*) from public.employees e where e.shift_id = s.id and e.status = 'active')::int as members from public.shifts s;
drop view public.v_employees;
create view public.v_employees with (security_invoker = on) as
  select e.*, d.name as department_name, g.name as designation_name, s.name as shift_name, u.full_name as login_name, lower(concat_ws(' ', e.code, e.name, e.phone, e.email)) as search
  from public.employees e left join public.departments d on d.id = e.department_id left join public.designations g on g.id = e.designation_id left join public.shifts s on s.id = e.shift_id left join public.profiles u on u.id = e.user_id;
drop view public.v_sales;
create view public.v_sales with (security_invoker = on) as
  select s.*, coalesce(c.name,'Walk-in customer') as customer_name, c.phone as customer_phone, w.name as warehouse_name, u.full_name as user_name, d.full_name as delivery_staff, st.name as store_name, s.total - s.returned as final_total,
    case when s.status = 'void' then 0 else s.total - s.returned - s.paid end as due,
    case when s.status = 'void' then 'void' when s.returned >= s.total and s.total > 0 then 'returned' when s.total - s.returned - s.paid <= 0 then 'paid' when s.paid > 0 then 'partial' else 'unpaid' end as payment_status,
    lower(s.number || ' ' || coalesce(c.name,'walk-in') || ' ' || coalesce(c.phone,'')) as search
  from public.sales s left join public.customers c on c.id = s.customer_id join public.warehouses w on w.id = s.warehouse_id left join public.profiles u on u.id = s.created_by left join public.profiles d on d.id = s.delivery_staff_id left join public.stores st on st.id = s.store_id;
create view public.v_sale_lines with (security_invoker = on) as
  select i.id, i.product_id, i.sale_id, i.qty, i.returned_qty, i.total, s.number, s.sale_date, s.customer_name, s.created_at from public.sale_items i join public.v_sales s on s.id = i.sale_id where s.status <> 'void';
drop view public.v_accounts;
create view public.v_accounts with (security_invoker = on) as
  select a.*, coalesce((select sum(l.debit - l.credit) from public.journal_lines l where l.account_id = a.id),0) as balance from public.accounts a;
drop view public.v_entries;
create view public.v_entries with (security_invoker = on) as
  select f.*, c.name as category_name, a.name as account_name, case when f.paid_on is null then 'unpaid' else 'paid' end as state, u.full_name as user_name, lower(concat_ws(' ', f.number, c.name, f.payee, f.note)) as search
  from public.finance_entries f join public.accounts c on c.id = f.category_id left join public.accounts a on a.id = f.account_id left join public.profiles u on u.id = f.created_by;
drop view public.v_locations;
create view public.v_locations with (security_invoker = on) as select l.*, p.name as parent_name, g.name as country_name, (select count(*) from public.locations x where x.parent_id = l.id)::int as children, (select count(*) from public.locations x join public.locations y on y.id = x.parent_id where y.parent_id = l.id)::int as grandchildren, lower(l.name || ' ' || coalesce(l.code,'') || ' ' || coalesce(l.postal_code,'')) as search from public.locations l left join public.locations p on p.id = l.parent_id left join public.locations g on g.id = p.parent_id;
drop view public.v_online_orders;
create view public.v_online_orders with (security_invoker = on) as select o.*, s.number as sale_number, lower(o.number || ' ' || o.name || ' ' || o.phone) as search from public.online_orders o left join public.sales s on s.id = o.sale_id;
drop view public.v_project_tasks;
create view public.v_project_tasks with (security_invoker = on) as select t.*, p.name as project_name, (select count(*) from public.task_comments c where c.task_id = t.id)::int as comments, lower(t.title || ' ' || coalesce(t.tag,'')) as search from public.project_tasks t join public.projects p on p.id = t.project_id;
drop view public.v_feed;
create view public.v_feed with (security_invoker = on) as select p.*, u.full_name as author_name, u.avatar_url as author_picture, (select count(*) from public.feed_likes l where l.post_id = p.id)::int as likes, exists (select 1 from public.feed_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked, (select count(*) from public.feed_comments c where c.post_id = p.id)::int as comments, (select count(*) from public.feed_posts z where z.shared_id = p.id)::int as shares,
  exists (select 1 from public.feed_follows f where f.user_id = auth.uid() and f.follows_id = p.author_id) as following, o.body as shared_body, o.photo_url as shared_photo, ou.full_name as shared_author, o.created_at as shared_at
  from public.feed_posts p join public.profiles u on u.id = p.author_id left join public.feed_posts o on o.id = p.shared_id left join public.profiles ou on ou.id = o.author_id;
create view public.v_task_comments with (security_invoker = on) as select c.*, u.full_name as author_name from public.task_comments c join public.profiles u on u.id = c.author_id;
create view public.v_customer_notes with (security_invoker = on) as select c.*, coalesce(u.full_name, 'Removed user') as author_name from public.customer_notes c left join public.profiles u on u.id = c.author_id;
create view public.v_delivery_events with (security_invoker = on) as select e.*, u.full_name as user_name from public.delivery_events e left join public.profiles u on u.id = e.created_by;
create view public.v_refund_requests with (security_invoker = on) as
  select r.*, s.number as sale_number, coalesce(c.name, 'Walk-in customer') as customer_name, u.full_name as user_name, d.full_name as decided_name, lower(r.number || ' ' || s.number || ' ' || coalesce(c.name, '')) as search
  from public.refund_requests r join public.sales s on s.id = r.sale_id left join public.customers c on c.id = s.customer_id left join public.profiles u on u.id = r.created_by left join public.profiles d on d.id = r.decided_by;

-- ---------- functions that changed ----------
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
create or replace function public.create_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; s public.sales; l jsonb; pay_row jsonb; wh uuid := (p->>'warehouse_id')::uuid; cust uuid := nullif(p->>'customer_id','')::uuid;
  d date := coalesce(nullif(p->>'sale_date','')::date, app.today()); cogs numeric := 0; net numeric := 0; cid uuid := nullif(p->>'client_id','')::uuid; ship numeric := round(coalesce(nullif(p->>'shipping','')::numeric, 0), 2);
begin
  perform app.need('pos.use','sales.manage');
  if d <> app.today() then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if ship < 0 then raise exception 'The delivery charge cannot be negative.'; end if;
  if cid is not null then
    select * into s from public.sales where client_id = cid;
    if found then return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid); end if;
  end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if nullif(btrim(p->>'coupon_code'),'') is not null then perform 1 from public.coupons where code = upper(btrim(p->>'coupon_code')) for update; end if;
  -- lock products in one order so two tills never wait on each other
  perform 1 from public.products where id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x) order by id for share;
  perform 1 from public.stock_levels where warehouse_id = wh and product_id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x) order by product_id for update;
  c := app.price_cart(p);
  insert into public.sales(number, client_id, source, customer_id, warehouse_id, store_id, sale_date, due_date, gross, item_discount, order_discount, coupon_id, coupon_code, coupon_discount, tax, round_off, shipping, total, custom, delivery_status, delivery_address, delivery_staff_id, note, created_by)
  values (app.next_no('INV'), cid, case when p->>'source' in ('invoice','online') then p->>'source' else 'pos' end, cust, wh, coalesce((select store_id from public.profiles where id = auth.uid()), (select id from public.stores where is_default and active)), d, nullif(p->>'due_date','')::date,
    (c->>'gross')::numeric, (c->>'item_discount')::numeric, (c->>'discount')::numeric, (c->>'coupon_id')::uuid, c->>'coupon_code', (c->>'coupon_discount')::numeric, (c->>'tax')::numeric, (c->>'round_off')::numeric, ship, (c->>'total')::numeric + ship, coalesce(p->'custom', '{}'),
    case when coalesce((p->>'delivery')::boolean, false) then 'pending' else 'none' end, nullif(p->>'delivery_address',''), nullif(p->>'delivery_staff_id','')::uuid, nullif(p->>'note',''), auth.uid())
  returning * into s;
  for l in select * from jsonb_array_elements(c->'lines') loop
    insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price)
    values ((select (d + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date from public.products x join public.warranties w on w.id = x.warranty_id where x.id = (l->>'product_id')::uuid), s.id, (l->>'product_id')::uuid, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric, (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, (l->>'cost')::numeric);
    perform app.move_stock((l->>'product_id')::uuid, wh, -(l->>'qty')::numeric, 'sale', 'sale', s.id, s.number, (l->>'cost')::numeric);
    cogs := cogs + round((l->>'qty')::numeric * (l->>'cost')::numeric, 2); net := net + (l->>'net')::numeric;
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
drop function public.set_delivery(uuid, text, uuid, text);
create function public.set_delivery(p_id uuid, p_status text, p_staff uuid default null, p_address text default null, p_courier text default null, p_tracking text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sales where id = p_id and delivery_staff_id = auth.uid()) then perform app.need('sales.manage'); end if;
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  if app.has_perm('sales.manage') then
    update public.sales set delivery_status = p_status, delivery_staff_id = p_staff, delivery_address = nullif(btrim(p_address),''), courier = left(nullif(btrim(p_courier),''), 80), tracking_no = left(nullif(btrim(p_tracking),''), 80) where id = p_id and status <> 'void';
  else update public.sales set delivery_status = p_status where id = p_id and status <> 'void'; end if;
end $$;

-- Bills and income can be saved before the money moves. Until then they sit under "Bills to pay" or "Income still to come".
create function app.post_entry(e public.finance_entries) returns void language plpgsql security definer set search_path = '' as $$
declare wait uuid := app.acct(case when e.kind = 'expense' then 'bills' else 'income_due' end); other uuid; t text := e.number || coalesce(' ' || e.payee, '');
begin
  delete from public.journal_entries where ref_type = 'finance_entry' and ref_id = e.id;
  other := case when e.paid_on = e.entry_date then e.account_id else wait end;
  perform app.post(e.entry_date, e.kind, 'finance_entry', e.id, t, case when e.kind = 'expense'
    then jsonb_build_array(jsonb_build_object('a', e.category_id, 'd', e.amount), jsonb_build_object('a', other, 'c', e.amount))
    else jsonb_build_array(jsonb_build_object('a', other, 'd', e.amount), jsonb_build_object('a', e.category_id, 'c', e.amount)) end);
  if e.paid_on <> e.entry_date then
    perform app.post(e.paid_on, e.kind, 'finance_entry', e.id, t || ', paid', case when e.kind = 'expense'
      then jsonb_build_array(jsonb_build_object('a', wait, 'd', e.amount), jsonb_build_object('a', e.account_id, 'c', e.amount))
      else jsonb_build_array(jsonb_build_object('a', e.account_id, 'd', e.amount), jsonb_build_object('a', wait, 'c', e.amount)) end);
  end if;
end $$;
create or replace function public.save_entry(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.finance_entries; k text := p->>'kind'; amt numeric := round((p->>'amount')::numeric,2); d date := coalesce(nullif(p->>'entry_date','')::date, app.today()); paid boolean := coalesce((p->>'paid')::boolean, true); acc uuid := nullif(p->>'account_id','')::uuid; i uuid := nullif(p->>'id','')::uuid;
begin
  perform app.need('finance.manage');
  if k not in ('expense','income') then raise exception 'Unknown kind.'; end if;
  if not exists (select 1 from public.accounts where id = nullif(p->>'category_id','')::uuid and type = k) then raise exception 'Choose a category.'; end if;
  if not paid then acc := null; elsif not exists (select 1 from public.accounts where id = acc and money_kind is not null) then raise exception 'Choose an account.'; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if i is null then
    insert into public.finance_entries(number, kind, category_id, account_id, amount, entry_date, paid_on, payee, note, reference, receipt_path, created_by) values (app.next_no(case when k='expense' then 'EXP' else 'INC' end), k, (p->>'category_id')::uuid, acc, amt, d, case when paid then d end, nullif(p->>'payee',''), nullif(p->>'note',''), nullif(p->>'reference',''), nullif(p->>'receipt_path',''), auth.uid()) returning * into e;
  else
    update public.finance_entries f set category_id = (p->>'category_id')::uuid, account_id = acc, amount = amt, entry_date = d, paid_on = case when paid then case when f.paid_on is null or f.paid_on = f.entry_date then d else greatest(f.paid_on, d) end end, payee = nullif(p->>'payee',''), note = nullif(p->>'note',''), reference = nullif(p->>'reference',''), receipt_path = nullif(p->>'receipt_path','') where f.id = i and f.kind = k returning * into e;
    if not found then raise exception 'This entry no longer exists.'; end if;
  end if;
  perform app.post_entry(e);
  return e.id;
end $$;
create function public.pay_entry(p_id uuid, p_account uuid, p_date date default null) returns void language plpgsql security definer set search_path = '' as $$
declare e public.finance_entries;
begin
  perform app.need('finance.manage');
  if not exists (select 1 from public.accounts where id = p_account and money_kind is not null and active) then raise exception 'Choose an account.'; end if;
  update public.finance_entries set account_id = p_account, paid_on = greatest(coalesce(p_date, app.today()), entry_date) where id = p_id and paid_on is null returning * into e;
  if not found then raise exception 'This is already marked as paid.'; end if;
  perform app.post_entry(e);
end $$;
-- days a shift has off are not counted as leave
create or replace function public.decide_leave(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leaves;
begin
  perform app.need('hr.manage');
  if p_status not in ('approved','rejected') then raise exception 'That status is not possible.'; end if;
  update public.leaves set status = p_status where id = p_id and status = 'pending' returning * into l;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_status = 'approved' then
    insert into public.attendance(employee_id, day, status) select l.employee_id, g::date, 'leave' from generate_series(l.from_date, l.to_date, interval '1 day') g
    where not exists (select 1 from public.employees e join public.shifts s on s.id = e.shift_id where e.id = l.employee_id and extract(isodow from g)::int = any(s.week_off)) on conflict (employee_id, day) do nothing;
  end if;
end $$;
create or replace function public.site_info() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company_name', company_name, 'phone', phone, 'email', email, 'address', address, 'currency_code', currency_code, 'timezone', timezone, 'shop_enabled', shop_enabled, 'logo_url', logo_url, 'date_format', date_format, 'time_format', time_format, 'language', language, 'language_switch', language_switch, 'google_sign_in', google_sign_in, 'signup_open', signup_open, 'maintenance', maintenance, 'maintenance_message', maintenance_message, 'coming_soon', coming_soon, 'coming_soon_text', coming_soon_text, 'coming_soon_date', coming_soon_date, 'cookie_notice', cookie_notice, 'cookie_text', cookie_text, 'show_pricing', show_pricing, 'shop_cod', shop_cod, 'shop_upi', shop_upi, 'upi_id', case when shop_upi then upi_id end) || jsonb_build_object('delivery_options', case when shop_enabled then (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'description', o.description, 'price', o.price, 'free_from', o.free_from, 'pickup', o.pickup) order by o.position, o.name), '[]') from public.delivery_options o where o.active) else '[]' end) from public.settings where id = 1;
$$;
create or replace function public.shop_catalog() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select shop_enabled from public.settings where id = 1) then raise exception 'The online shop is closed.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) - 'available' || jsonb_build_object('brand', b.name, 'images', to_jsonb(p.images), 'tags', to_jsonb(p.tags), 'added', p.created_at) order by x.name) from app.shop_items() x join public.products p on p.id = x.id left join public.brands b on b.id = p.brand_id), '[]');
end $$;
create or replace function public.place_order(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare i jsonb; pr record; q numeric; its jsonb := '[]'; tot numeric := 0; n text; o public.delivery_options; ship numeric := 0;
begin
  if not (select shop_enabled from public.settings where id = 1) then raise exception 'The online shop is closed.'; end if;
  if length(btrim(coalesce(p->>'name',''))) not between 2 and 100 or length(btrim(coalesce(p->>'phone',''))) not between 6 and 25 or length(btrim(coalesce(p->>'address',''))) not between 5 and 500 or length(coalesce(p->>'note','')) > 500 or length(coalesce(p->>'email','')) > 200 then raise exception 'Please fill in your name, phone and address.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Add at least one product.'; end if;
  -- slows down junk orders
  if (select count(*) from public.online_orders where phone = btrim(p->>'phone') and created_at > now() - interval '1 hour') >= 5 or (select count(*) from public.online_orders where created_at > now() - interval '10 minutes') >= 100 then raise exception 'Too many orders just now. Please try again later.'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    q := round((i->>'qty')::numeric, 3);
    select * into pr from app.shop_items(array[(i->>'product_id')::uuid]);
    if not found then raise exception 'A product in your cart is no longer for sale.'; end if;
    if q is null or q <= 0 or (not pr.allow_decimal and q <> trunc(q)) then raise exception 'Check the quantity of %.', pr.name; end if;
    if q > pr.available then raise exception 'Not enough stock of %.', pr.name; end if;
    its := its || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'qty', q, 'price', pr.price, 'total', round(q * pr.price, 2)));
    tot := tot + round(q * pr.price, 2);
  end loop;
  if not exists (select 1 from public.settings where id = 1 and case when p->>'pay_by' = 'upi' then shop_upi else shop_cod end) then raise exception 'Choose how you will pay.'; end if;
  if nullif(p->>'delivery_id','') is not null then
    select * into o from public.delivery_options where id = (p->>'delivery_id')::uuid and active;
    if not found then raise exception 'Choose how you will get your order.'; end if;
    ship := case when o.free_from is not null and tot >= o.free_from then 0 else o.price end;
  end if;
  n := app.next_no('WEB');
  insert into public.online_orders(shipping, delivery_name, pay_by, pay_reference, number, name, phone, email, address, note, items, total) values (ship, o.name, case when p->>'pay_by' = 'upi' then 'upi' else 'delivery' end, left(nullif(btrim(p->>'pay_reference'),''), 60), n, btrim(p->>'name'), btrim(p->>'phone'), nullif(btrim(p->>'email'),''), btrim(p->>'address'), nullif(btrim(p->>'note'),''), its, tot + ship);
  return n;
end $$;

-- ---------- refund requests: anyone who sells can ask, someone with permission decides ----------
create function public.request_refund(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare s public.sales; x jsonb; it public.sale_items; q numeric; its jsonb := '[]'; amt numeric := 0; n text;
begin
  perform app.need('pos.use','sales.manage','sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid;
  if not found or s.status = 'void' or not app.can_see_sale(s.id) then raise exception 'This sale is not open.'; end if;
  if nullif(btrim(p->>'reason'),'') is null then raise exception 'Say why the money should go back.'; end if;
  if exists (select 1 from public.refund_requests where sale_id = s.id and status = 'requested') then raise exception 'A refund for this sale is already waiting for a decision.'; end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric, 3); continue when q is null or q = 0;
    select * into it from public.sale_items where id = (x->>'sale_item_id')::uuid and sale_id = s.id;
    if not found then raise exception 'That item is not on this sale.'; end if;
    if q < 0 or it.returned_qty + q > it.qty then raise exception 'You can return at most % of %.', trim_scale(it.qty - it.returned_qty), it.name; end if;
    its := its || jsonb_build_array(jsonb_build_object('sale_item_id', it.id, 'name', it.name, 'qty', q)); amt := amt + round((it.net + it.tax) * q / it.qty, 2);
  end loop;
  if amt <= 0 then raise exception 'Choose at least one item to return.'; end if;
  n := app.next_no('RR');
  insert into public.refund_requests(number, sale_id, items, amount, reason, restock, created_by) values (n, s.id, its, amt, left(btrim(p->>'reason'), 500), coalesce((p->>'restock')::boolean, true), auth.uid());
  return n;
end $$;
create function public.decide_refund(p_id uuid, p_ok boolean, p_account uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.refund_requests; x jsonb;
begin
  perform app.need('sales.refund');
  select * into r from public.refund_requests where id = p_id and status = 'requested' for update;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_ok then x := public.return_sale(jsonb_build_object('sale_id', r.sale_id, 'items', r.items, 'reason', r.reason, 'restock', r.restock, 'account_id', p_account)); end if;
  update public.refund_requests set status = case when p_ok then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), return_id = (x->>'id')::uuid where id = p_id;
end $$;

-- ---------- what visitors look at and look for ----------
create function public.saw_product(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.settings where id = 1 and shop_enabled) and exists (select 1 from public.products where id = p_id and status = 'active') then
    insert into public.product_views(product_id, day) values (p_id, app.today()) on conflict (product_id, day) do update set n = least(public.product_views.n + 1, 1000000);
  end if;
end $$;
create function public.looked_for(p_term text) returns void language plpgsql security definer set search_path = '' as $$
declare t text := lower(btrim(regexp_replace(coalesce(p_term, ''), '\s+', ' ', 'g')));
begin
  if length(t) not between 2 and 40 or t ~ '[<>@/]' or t ~ '\d{5}' then return; end if;
  if not exists (select 1 from public.search_terms where term = t and day = app.today()) and (select count(*) from public.search_terms where day = app.today()) >= 2000 then return; end if;
  insert into public.search_terms(term, day) values (t, app.today()) on conflict (term, day) do update set n = least(public.search_terms.n + 1, 1000000);
end $$;

-- ---------- chat: who wrote last, and what is unread ----------
create function public.chat_list() returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() id where app.is_active()),
  m as (select c.*, case when c.recipient_id is null then '00000000-0000-0000-0000-000000000000'::uuid when c.sender_id = me.id then c.recipient_id else c.sender_id end other from public.chat_messages c, me where c.recipient_id is null or me.id in (c.sender_id, c.recipient_id)),
  l as (select distinct on (other) * from m order by other, id desc)
  select coalesce(jsonb_agg(jsonb_build_object('other_id', case when l.recipient_id is null then null else l.other end, 'name', case when l.recipient_id is null then 'Everyone' else u.full_name end, 'picture', case when l.recipient_id is not null then u.avatar_url end, 'body', l.body, 'at', l.created_at, 'mine', l.sender_id = me.id, 'last_id', l.id,
    'unread', (select count(*) from m x where x.other = l.other and x.sender_id <> me.id and x.id > coalesce((select read_id from public.chat_reads r where r.user_id = me.id and r.other_id = l.other), 0))) order by l.id desc), '[]')
  from l cross join me left join public.profiles u on u.id = l.other;
$$;
create function public.read_chat(p_other uuid, p_last bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() then return; end if;
  insert into public.chat_reads(user_id, other_id, read_id) values (auth.uid(), coalesce(p_other, '00000000-0000-0000-0000-000000000000'), p_last) on conflict (user_id, other_id) do update set read_id = greatest(public.chat_reads.read_id, excluded.read_id);
end $$;

-- ---------- the rest of the dashboard ----------
create function public.dashboard_more(p_from date, p_to date, p_year int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k int := p_to - p_from + 1; fin boolean := app.has_perm('finance.view');
begin
  perform app.need('dashboard.view');
  return jsonb_build_object(
    'views', (select coalesce(sum(n), 0) from public.product_views where day between p_from and p_to), 'views_before', (select coalesce(sum(n), 0) from public.product_views where day between p_from - k and p_from - 1),
    'years', (select coalesce(jsonb_agg(y order by y desc), '[]') from (select distinct extract(year from sale_date)::int y from public.sales union select extract(year from app.today())::int) q),
    'year', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
        'paid', (select count(*) from public.sales where status <> 'void' and total - returned - paid <= 0 and sale_date >= m::date and sale_date < (m + interval '1 month')::date),
        'waiting', (select count(*) from public.sales where status <> 'void' and total - returned - paid > 0 and sale_date >= m::date and sale_date < (m + interval '1 month')::date),
        'revenue', (select coalesce(sum(total - returned), 0) from public.sales where status <> 'void' and sale_date >= m::date and sale_date < (m + interval '1 month')::date),
        'expense', case when fin then (select coalesce(sum(amount), 0) from public.finance_entries where kind = 'expense' and entry_date >= m::date and entry_date < (m + interval '1 month')::date) end) order by m)
      from generate_series(make_date(p_year, 1, 1)::timestamp, make_date(p_year, 12, 1)::timestamp, interval '1 month') m),
    'searches', (select coalesce(jsonb_agg(x), '[]') from (select term, sum(n) n from public.search_terms where day between p_from and p_to group by 1 order by 2 desc, 1 limit 5) x),
    'tags', (select coalesce(jsonb_agg(x), '[]') from (select t as tag, count(distinct p.id) products, coalesce(sum(i.qty), 0) sold from public.products p cross join unnest(p.tags) t left join (select i.product_id, i.qty - i.returned_qty qty from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date between p_from and p_to) i on i.product_id = p.id where p.status = 'active' group by 1 order by 3 desc, 2 desc, 1 limit 12) x),
    'products_before', (select coalesce(jsonb_object_agg(product_id, qty), '{}') from (select i.product_id, sum(i.qty - i.returned_qty) qty from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date between p_from - k and p_from - 1 group by 1) x),
    'quotations', case when app.has_perm('sales.view') then (select coalesce(jsonb_agg(x), '[]') from (select id, number, customer_name as name, quote_date as day, total, status from public.v_quotations order by created_at desc limit 5) x) end,
    'purchases', case when app.has_perm('purchases.view') then (select coalesce(jsonb_agg(x), '[]') from (select id, number, supplier_name as name, order_date as day, total, case when status = 'received' then payment_status else status end as status from public.v_purchases order by created_at desc limit 5) x) end,
    'expenses', case when fin then (select coalesce(jsonb_agg(x), '[]') from (select id, number, category_name as name, entry_date as day, amount as total, state as status from public.v_entries where kind = 'expense' order by created_at desc limit 5) x) end,
    'invoices', case when app.has_perm('sales.view') then (select coalesce(jsonb_agg(x), '[]') from (select id, number, customer_name as name, sale_date as day, total, payment_status as status from public.v_sales where due > 0 order by due_date nulls last, created_at desc limit 5) x) end);
end $$;

-- ---------- two more reports and the leaderboard ----------
create function public.report_more(p_name text, p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; k int := p_to - p_from + 1;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  case p_name
  when 'invoices' then
    select jsonb_agg(x) into r from (select id, number, customer_name as customer, store_name as store, sale_date as day, due_date, final_total as total, paid, due, case when due > 0 and due_date < app.today() then 'overdue' else payment_status end as status from public.v_sales where status <> 'void' and sale_date between p_from and p_to order by sale_date desc, created_at desc) x;
  when 'performance' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.category_name as category, p.brand_name as brand, coalesce(s.sold, 0) sold, coalesce(s.revenue, 0) revenue, coalesce(s.returned, 0) returned, v.rating, coalesce(w.n, 0) views, s.last_sold from public.v_products p
      left join (select i.product_id, sum(i.qty) sold, sum(i.total) revenue, sum(i.returned_qty) returned, max(z.sale_date) last_sold from public.sale_items i join public.sales z on z.id = i.sale_id where z.status <> 'void' and z.sale_date between p_from and p_to group by 1) s on s.product_id = p.id
      left join (select product_id, round(avg(rating), 1) rating from public.product_reviews where status = 'approved' group by 1) v on v.product_id = p.id
      left join (select product_id, sum(n) n from public.product_views where day between p_from and p_to group by 1) w on w.product_id = p.id
      where p.status = 'active' and not exists (select 1 from public.products c where c.parent_id = p.id) order by 6 desc, 2) x;
  when 'leaders' then
    r := jsonb_build_object('staff', (select coalesce(jsonb_agg(x), '[]') from (select u.id, coalesce(u.full_name, 'Removed user') as name, u.avatar_url as picture, r2.name as role, st.name as store, count(*) orders, sum(s.total - s.returned) revenue, max(e.sales_target) as target,
          (select sum(b.total - b.returned) from public.sales b where b.created_by = u.id and b.status <> 'void' and b.sale_date between p_from - k and p_from - 1) as before
        from public.sales s left join public.profiles u on u.id = s.created_by left join public.roles r2 on r2.id = u.role_id left join public.stores st on st.id = u.store_id left join public.employees e on e.user_id = u.id where s.status <> 'void' and s.sale_date between p_from and p_to group by u.id, r2.name, st.name order by 7 desc) x),
      'products', (select coalesce(jsonb_agg(x), '[]') from (select p.id, p.full_name as name, p.image_url, p.category_name as category, sum(i.qty - i.returned_qty) sold, sum(i.total) revenue from public.sale_items i join public.sales s on s.id = i.sale_id join public.v_products p on p.id = i.product_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1, 2, 3, 4 order by 6 desc limit 6) x),
      'stores', (select coalesce(jsonb_agg(x), '[]') from (select coalesce(st.name, 'No store') as name, count(*) orders, sum(s.total - s.returned) revenue from public.sales s left join public.stores st on st.id = s.store_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 3 desc) x));
  else raise exception 'Unknown report.';
  end case;
  return coalesce(r, '[]');
end $$;

-- ---------- figures above more of the lists ----------
create function app.fig(l text, k text, v numeric) returns jsonb language sql immutable set search_path = '' as $$ select jsonb_build_object('label', l, 'kind', k, 'value', coalesce(v, 0)) $$;
create function public.page_stats_more(p_page text) returns jsonb language plpgsql stable set search_path = '' as $$
declare d date := app.today(); m date := date_trunc('month', app.today())::date;
begin
  return case p_page
    when 'warehouses' then jsonb_build_array(app.fig('Warehouses','n',(select count(*) from public.warehouses)), app.fig('Products in stock','n',(select count(distinct product_id) from public.stock_levels where qty <> 0)), app.fig('Worth at cost','money',(select sum(value) from public.v_stock)), app.fig('Switched off','n',(select count(*) from public.warehouses where not active)))
    when 'stores' then jsonb_build_array(app.fig('Stores','n',(select count(*) from public.stores)), app.fig('Open','n',(select count(*) from public.stores where active)), app.fig('Sold this month','money',(select sum(final_total) from public.v_sales where status <> 'void' and sale_date >= m)), app.fig('Without a manager','n',(select count(*) from public.stores where active and manager_id is null)))
    when 'departments' then jsonb_build_array(app.fig('Departments','n',(select count(*) from public.departments)), app.fig('Active','n',(select count(*) from public.departments where active)), app.fig('People','n',(select sum(members) from public.v_departments)), app.fig('Largest team','n',(select max(members) from public.v_departments)))
    when 'shifts' then jsonb_build_array(app.fig('Shifts','n',(select count(*) from public.shifts)), app.fig('Active','n',(select count(*) from public.shifts where active)), app.fig('People on a shift','n',(select sum(members) from public.v_shifts)), app.fig('Without a shift','n',(select count(*) from public.employees where status = 'active' and shift_id is null)))
    when 'refunds' then jsonb_build_array(app.fig('Refunded this month','money',(select sum(refunded) from public.v_sale_returns where return_date >= m)), app.fig('Asked for','n',(select count(*) from public.v_refund_requests where status = 'requested')), app.fig('Approved','n',(select count(*) from public.v_refund_requests where status = 'approved')), app.fig('Rejected','n',(select count(*) from public.v_refund_requests where status = 'rejected')))
    when 'transfers' then jsonb_build_array(app.fig('Transfers this month','n',(select count(*) from public.v_transfers where transfer_date >= m)), app.fig('On the way','n',(select count(*) from public.v_transfers where status = 'in_transit')), app.fig('Units moved this month','n',(select sum(units) from public.v_transfers where transfer_date >= m)), app.fig('Worth moved this month','money',(select sum(value) from public.v_transfers where transfer_date >= m)))
    when 'accounts' then jsonb_build_array(app.fig('In hand','money',(select sum(balance) from public.v_accounts where money_kind is not null)), app.fig('Cash','money',(select sum(balance) from public.v_accounts where money_kind = 'cash')), app.fig('Banks','money',(select sum(balance) from public.v_accounts where money_kind = 'bank')), app.fig('Accounts','n',(select count(*) from public.v_accounts where money_kind is not null)))
    when 'money_transfers' then jsonb_build_array(app.fig('Moved this month','money',(select sum(amount) from public.v_money_transfers where transfer_date >= m)), app.fig('Transfers this month','n',(select count(*) from public.v_money_transfers where transfer_date >= m)), app.fig('Moved this year','money',(select sum(amount) from public.v_money_transfers where transfer_date >= date_trunc('year', d)::date)), app.fig('Transfers in all','n',(select count(*) from public.v_money_transfers)))
    when 'payroll' then jsonb_build_array(app.fig('Salaries this month','money',(select sum(net) from public.v_payroll where month = m)), app.fig('Paid','money',(select sum(net) from public.v_payroll where month = m and status = 'paid')), app.fig('Still to pay','money',(select sum(net) from public.v_payroll where status = 'pending')), app.fig('Average','money',(select round(avg(net), 2) from public.v_payroll where month = m)))
    when 'country' then jsonb_build_array(app.fig('Countries','n',(select count(*) from public.locations where kind = 'country')), app.fig('Active','n',(select count(*) from public.locations where kind = 'country' and active)), app.fig('States','n',(select count(*) from public.locations where kind = 'state')), app.fig('Cities','n',(select count(*) from public.locations where kind = 'city')))
    when 'state' then jsonb_build_array(app.fig('States','n',(select count(*) from public.locations where kind = 'state')), app.fig('Active','n',(select count(*) from public.locations where kind = 'state' and active)), app.fig('Countries covered','n',(select count(distinct parent_id) from public.locations where kind = 'state')), app.fig('Cities','n',(select count(*) from public.locations where kind = 'city')))
    when 'city' then jsonb_build_array(app.fig('Cities','n',(select count(*) from public.locations where kind = 'city')), app.fig('Active','n',(select count(*) from public.locations where kind = 'city' and active)), app.fig('Switched off','n',(select count(*) from public.locations where kind = 'city' and not active)), app.fig('States covered','n',(select count(distinct parent_id) from public.locations where kind = 'city')))
    when 'discounts' then jsonb_build_array(app.fig('Running now','n',(select count(*) from public.v_discounts where state = 'active')), app.fig('Starting later','n',(select count(*) from public.v_discounts where state = 'upcoming')), app.fig('Ended','n',(select count(*) from public.v_discounts where state = 'expired')), app.fig('Given this month','money',(select sum(item_discount + order_discount + coupon_discount) from public.sales where status <> 'void' and sale_date >= m)))
    when 'adjustments' then jsonb_build_array(app.fig('This month','n',(select count(*) from public.v_adjustments where adjust_date >= m)), app.fig('Units added','n',(select sum(qty) from public.v_adjustments where adjust_date >= m and direction = 'addition')), app.fig('Units taken off','n',(select sum(qty) from public.v_adjustments where adjust_date >= m and direction <> 'addition')), app.fig('In all','n',(select count(*) from public.v_adjustments)))
    else '[]'::jsonb end;
end $$;

-- ---------- row rules and grants ----------
do $$
declare t text;
begin
  foreach t in array array['delivery_events','delivery_options','refund_requests','product_views','search_terms','chat_reads','feed_follows','task_comments','customer_notes'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t); execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['v_products','v_stock','v_product_reviews','v_categories','v_brands','v_stores','v_warehouses','v_departments','v_shifts','v_employees','v_sales','v_sale_lines','v_accounts','v_entries','v_locations','v_online_orders','v_project_tasks','v_feed','v_task_comments','v_customer_notes','v_delivery_events','v_refund_requests'] loop
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated, service_role', t);
  end loop;
end $$;
create policy "read" on public.delivery_events for select to authenticated using (app.can_see_sale(sale_id));
create policy "read" on public.delivery_options for select to authenticated using ((select app.is_active()));
create policy "add" on public.delivery_options for insert to authenticated with check ((select app.has_perm('settings.manage')));
create policy "change" on public.delivery_options for update to authenticated using ((select app.has_perm('settings.manage'))) with check ((select app.has_perm('settings.manage')));
create policy "remove" on public.delivery_options for delete to authenticated using ((select app.has_perm('settings.manage')));
create policy "read" on public.refund_requests for select to authenticated using ((select app.has_perm('sales.view')) or (created_by = (select auth.uid()) and (select app.is_active())));
create policy "read" on public.product_views for select to authenticated using ((select app.has_perm('products.view')) or (select app.has_perm('reports.view')));
create policy "read" on public.search_terms for select to authenticated using ((select app.has_perm('reports.view')));
create policy "own" on public.chat_reads for select to authenticated using (user_id = (select auth.uid()));
create policy "own" on public.feed_follows for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select app.is_active()));
create policy "read" on public.task_comments for select to authenticated using ((select app.is_active()));
create policy "own add" on public.task_comments for insert to authenticated with check (author_id = (select auth.uid()) and (select app.is_active()));
create policy "own remove" on public.task_comments for delete to authenticated using (author_id = (select auth.uid()) and (select app.is_active()));
create policy "read" on public.customer_notes for select to authenticated using ((select app.has_perm('people.view')));
create policy "own add" on public.customer_notes for insert to authenticated with check (author_id = (select auth.uid()) and (select app.has_perm('people.view')));
create policy "own remove" on public.customer_notes for delete to authenticated using ((author_id = (select auth.uid()) and (select app.has_perm('people.view'))) or (select app.has_perm('people.manage')));
revoke execute on all functions in schema app from public, anon;
grant execute on function app.fig(text, text, numeric) to authenticated;
do $$ declare f text; begin
  foreach f in array array['saw_product(uuid)','looked_for(text)'] loop execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f); end loop;
  foreach f in array array['set_delivery(uuid,text,uuid,text,text,text)','pay_entry(uuid,uuid,date)','request_refund(jsonb)','decide_refund(uuid,boolean,uuid)','chat_list()','read_chat(uuid,bigint)','dashboard_more(date,date,int)','report_more(text,date,date)','page_stats_more(text)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
do $$ declare t text; begin foreach t in array array['refund_requests','delivery_options'] loop execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t); end loop; end $$;

-- bills and receipts: only people who see the accounts
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('receipts','receipts', false, 5242880, '{image/jpeg,image/png,image/webp,application/pdf}') on conflict (id) do nothing;
create policy "receipts read" on storage.objects for select to authenticated using (bucket_id = 'receipts' and (select app.has_perm('finance.view')));
create policy "receipts add" on storage.objects for insert to authenticated with check (bucket_id = 'receipts' and (select app.has_perm('finance.manage')));
create policy "receipts remove" on storage.objects for delete to authenticated using (bucket_id = 'receipts' and (select app.has_perm('finance.manage')));
