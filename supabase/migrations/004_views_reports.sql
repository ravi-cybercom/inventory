-- Inventory POS: read views (they follow the reader's own permissions) and reports
create view public.v_categories with (security_invoker = on) as
  select c.*, p.name as parent_name, (select count(*) from public.products x where x.category_id = c.id)::int as products from public.categories c left join public.categories p on p.id = c.parent_id;
create view public.v_brands with (security_invoker = on) as
  select b.*, (select count(*) from public.products x where x.brand_id = b.id)::int as products from public.brands b;
create view public.v_products with (security_invoker = on) as
  select p.*, coalesce(c.name,'') as category_name, coalesce(pc.name,'') as parent_category_name, coalesce(b.name,'') as brand_name, u.short_name as unit, wa.name as warranty_name, wa.duration as warranty_duration, wa.period as warranty_period, t.name as tax_name, coalesce(t.rate,0) as tax_rate,
    coalesce(s.qty,0) as stock, coalesce(s.qty,0) <= p.min_qty as low_stock, p.name || coalesce(' - ' || p.variant_label,'') as full_name,
    lower(concat_ws(' ', p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags,' '))) as search
  from public.products p left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id left join public.brands b on b.id = p.brand_id
  left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id left join public.warranties wa on wa.id = p.warranty_id
  left join (select product_id, sum(qty) qty from public.stock_levels group by 1) s on s.product_id = p.id;
create view public.v_stock with (security_invoker = on) as
  select s.product_id || ':' || s.warehouse_id as id, s.product_id, s.warehouse_id, s.qty, w.name as warehouse_name, p.full_name as product_name, p.sku, p.category_name, p.unit, p.min_qty, p.cost_price, p.image_url, round(s.qty * p.cost_price,2) as value, p.search
  from public.stock_levels s join public.v_products p on p.id = s.product_id join public.warehouses w on w.id = s.warehouse_id;
create view public.v_stock_movements with (security_invoker = on) as
  select m.*, p.name || coalesce(' - ' || p.variant_label,'') as product_name, p.sku, w.name as warehouse_name, u.full_name as user_name, lower(p.name || ' ' || p.sku || ' ' || coalesce(m.ref_no,'')) as search
  from public.stock_movements m join public.products p on p.id = m.product_id join public.warehouses w on w.id = m.warehouse_id left join public.profiles u on u.id = m.created_by;
create view public.v_adjustments with (security_invoker = on) as
  select a.*, p.name || coalesce(' - ' || p.variant_label,'') as product_name, p.sku, w.name as warehouse_name, u.full_name as user_name, lower(a.number || ' ' || p.name || ' ' || p.sku || ' ' || a.reason) as search
  from public.stock_adjustments a join public.products p on p.id = a.product_id join public.warehouses w on w.id = a.warehouse_id left join public.profiles u on u.id = a.created_by;
create view public.v_transfers with (security_invoker = on) as
  select t.*, f.name as from_name, g.name as to_name, u.full_name as user_name, coalesce(i.items,0)::int as items, coalesce(i.units,0) as units, coalesce(i.value,0) as value, lower(t.number || ' ' || f.name || ' ' || g.name) as search
  from public.stock_transfers t join public.warehouses f on f.id = t.from_id join public.warehouses g on g.id = t.to_id left join public.profiles u on u.id = t.created_by
  left join (select transfer_id, count(*) items, sum(qty) units, round(sum(qty*unit_cost),2) value from public.stock_transfer_items group by 1) i on i.transfer_id = t.id;
create view public.v_transfer_items with (security_invoker = on) as
  select i.*, p.name || coalesce(' - ' || p.variant_label,'') as product_name, p.sku from public.stock_transfer_items i join public.products p on p.id = i.product_id;
create view public.v_sales with (security_invoker = on) as
  select s.*, coalesce(c.name,'Walk-in customer') as customer_name, c.phone as customer_phone, w.name as warehouse_name, u.full_name as user_name, d.full_name as delivery_staff, s.total - s.returned as final_total,
    case when s.status = 'void' then 0 else s.total - s.returned - s.paid end as due,
    case when s.status = 'void' then 'void' when s.returned >= s.total and s.total > 0 then 'returned' when s.total - s.returned - s.paid <= 0 then 'paid' when s.paid > 0 then 'partial' else 'unpaid' end as payment_status,
    lower(s.number || ' ' || coalesce(c.name,'walk-in') || ' ' || coalesce(c.phone,'')) as search
  from public.sales s left join public.customers c on c.id = s.customer_id join public.warehouses w on w.id = s.warehouse_id left join public.profiles u on u.id = s.created_by left join public.profiles d on d.id = s.delivery_staff_id;
create view public.v_sales_targets with (security_invoker = on) as
  select t.*, st.name as store_name, x.sold, round(100 * x.sold / t.amount, 1) as pct from public.sales_targets t join public.stores st on st.id = t.store_id cross join lateral (select coalesce(sum(s.total - s.returned), 0) as sold from public.sales s where s.store_id = t.store_id and s.status <> 'void' and s.sale_date >= t.month and s.sale_date < (t.month + interval '1 month')::date) x;
create view public.v_warranty_items with (security_invoker = on) as
  select i.id, i.sale_id, i.product_id, i.name, i.sku, i.qty - i.returned_qty as qty, i.warranty_until, s.number, s.sale_date, coalesce(c.name,'Walk-in customer') as customer_name, c.phone as customer_phone, case when i.warranty_until < app.today() then 'expired' else 'active' end as state, lower(concat_ws(' ', s.number, i.name, i.sku, c.name, c.phone)) as search
  from public.sale_items i join public.sales s on s.id = i.sale_id left join public.customers c on c.id = s.customer_id where i.warranty_until is not null and s.status <> 'void' and i.qty > i.returned_qty;
create view public.v_sale_returns with (security_invoker = on) as
  select r.*, s.number as sale_number, coalesce(c.name,'Walk-in customer') as customer_name, u.full_name as user_name, lower(r.number || ' ' || s.number || ' ' || coalesce(c.name,'')) as search
  from public.sale_returns r join public.sales s on s.id = r.sale_id left join public.customers c on c.id = s.customer_id left join public.profiles u on u.id = r.created_by;
create view public.v_quotations with (security_invoker = on) as
  select q.*, coalesce(c.name,'No customer') as customer_name, w.name as warehouse_name, u.full_name as user_name, s.number as sale_number, lower(q.number || ' ' || coalesce(c.name,'')) as search
  from public.quotations q left join public.customers c on c.id = q.customer_id join public.warehouses w on w.id = q.warehouse_id left join public.profiles u on u.id = q.created_by left join public.sales s on s.id = q.sale_id;
create view public.v_purchases with (security_invoker = on) as
  select b.*, s.name as supplier_name, w.name as warehouse_name, u.full_name as user_name, case when b.status = 'received' then b.total - b.returned - b.paid else 0 end as due, (select count(*) from public.purchase_items i where i.purchase_id = b.id)::int as items,
    case when b.status <> 'received' then '-' when b.total - b.returned - b.paid <= 0 then 'paid' when b.paid > 0 then 'partial' else 'unpaid' end as payment_status,
    lower(b.number || ' ' || s.name || ' ' || coalesce(b.supplier_ref,'')) as search
  from public.purchases b join public.suppliers s on s.id = b.supplier_id join public.warehouses w on w.id = b.warehouse_id left join public.profiles u on u.id = b.created_by;
create view public.v_purchase_returns with (security_invoker = on) as
  select r.*, b.number as purchase_number, s.name as supplier_name, u.full_name as user_name, lower(r.number || ' ' || b.number || ' ' || s.name) as search
  from public.purchase_returns r join public.purchases b on b.id = r.purchase_id join public.suppliers s on s.id = b.supplier_id left join public.profiles u on u.id = r.created_by;
create view public.v_customers with (security_invoker = on) as
  select c.*, coalesce(x.orders,0)::int as orders, coalesce(x.spent,0) as spent, coalesce(x.due,0) as due, coalesce((select sum(points) from public.loyalty_entries l where l.customer_id = c.id),0)::int as points, lower(concat_ws(' ', c.name, c.phone, c.email, c.city)) as search
  from public.customers c left join (select customer_id, count(*) orders, sum(total-returned) spent, sum(total-returned-paid) due from public.sales where status <> 'void' group by 1) x on x.customer_id = c.id;
create view public.v_suppliers with (security_invoker = on) as
  select c.*, coalesce(x.orders,0)::int as orders, coalesce(x.bought,0) as bought, coalesce(x.due,0) as due, lower(concat_ws(' ', c.name, c.contact_name, c.phone, c.email)) as search
  from public.suppliers c left join (select supplier_id, count(*) orders, sum(total-returned) bought, sum(total-returned-paid) due from public.purchases where status = 'received' group by 1) x on x.supplier_id = c.id;
create view public.v_coupons with (security_invoker = on) as
  select c.*, (select count(*) from public.coupon_uses u where u.coupon_id = c.id)::int as used, case when not c.active then 'inactive' when c.ends_on < app.today() then 'expired' else 'active' end as state, lower(c.name || ' ' || c.code) as search from public.coupons c;
create view public.v_gift_cards with (security_invoker = on) as
  select g.*, c.name as customer_name, case when not g.active then 'inactive' when g.expires_on < app.today() then 'expired' when g.balance = 0 then 'used' else 'active' end as state, lower(g.code || ' ' || coalesce(c.name,'')) as search
  from public.gift_cards g left join public.customers c on c.id = g.customer_id;
create view public.v_discounts with (security_invoker = on) as
  select d.*, coalesce(c.name, b.name, 'All products') as target, case when not d.active then 'inactive' when d.ends_on < app.today() then 'expired' when d.starts_on > app.today() then 'upcoming' else 'active' end as state
  from public.discounts d left join public.categories c on c.id = d.category_id and d.applies_to = 'category' left join public.brands b on b.id = d.brand_id and d.applies_to = 'brand';
create view public.v_accounts with (security_invoker = on) as
  select a.*, coalesce((select sum(l.debit - l.credit) from public.journal_lines l where l.account_id = a.id),0) as balance from public.accounts a;
create view public.v_account_lines with (security_invoker = on) as
  select l.id, l.account_id, e.entry_date, e.kind, e.memo, l.debit, l.credit, e.created_at, u.full_name as user_name from public.journal_lines l join public.journal_entries e on e.id = l.entry_id left join public.profiles u on u.id = e.created_by;
create view public.v_entries with (security_invoker = on) as
  select f.*, c.name as category_name, a.name as account_name, u.full_name as user_name, lower(concat_ws(' ', f.number, c.name, f.payee, f.note)) as search
  from public.finance_entries f join public.accounts c on c.id = f.category_id join public.accounts a on a.id = f.account_id left join public.profiles u on u.id = f.created_by;
create view public.v_money_transfers with (security_invoker = on) as
  select t.*, a.name as from_name, b.name as to_name, u.full_name as user_name from public.money_transfers t join public.accounts a on a.id = t.from_id join public.accounts b on b.id = t.to_id left join public.profiles u on u.id = t.created_by;
create view public.v_payments with (security_invoker = on) as
  select p.*, s.number as sale_number, b.number as purchase_number, u.full_name as user_name, coalesce(c.name, sp.name, 'Walk-in customer') as party
  from public.payments p left join public.sales s on s.id = p.sale_id left join public.customers c on c.id = s.customer_id left join public.purchases b on b.id = p.purchase_id left join public.suppliers sp on sp.id = b.supplier_id left join public.profiles u on u.id = p.created_by;
create view public.v_designations with (security_invoker = on) as select d.*, x.name as department_name from public.designations d left join public.departments x on x.id = d.department_id;
create view public.v_employees with (security_invoker = on) as
  select e.*, d.name as department_name, g.name as designation_name, s.name as shift_name, u.full_name as login_name, lower(concat_ws(' ', e.code, e.name, e.phone, e.email)) as search
  from public.employees e left join public.departments d on d.id = e.department_id left join public.designations g on g.id = e.designation_id left join public.shifts s on s.id = e.shift_id left join public.profiles u on u.id = e.user_id;
create view public.v_attendance with (security_invoker = on) as
  select a.*, e.name as employee_name, e.code as employee_code, s.name as shift_name,
    case when a.check_out is not null then greatest(round(extract(epoch from a.check_out - a.check_in)/60)::int - a.break_minutes, 0) end as worked_minutes, lower(e.name || ' ' || e.code) as search
  from public.attendance a join public.employees e on e.id = a.employee_id left join public.shifts s on s.id = e.shift_id;
create view public.v_leaves with (security_invoker = on) as
  select l.*, e.name as employee_name, t.name as type_name, t.paid, (l.to_date - l.from_date + 1) as days, lower(e.name || ' ' || t.name) as search from public.leaves l join public.employees e on e.id = l.employee_id join public.leave_types t on t.id = l.leave_type_id;
create view public.v_payroll with (security_invoker = on) as
  select p.*, e.name as employee_name, e.code as employee_code, e.join_date, d.name as department_name, g.name as designation_name, a.name as account_name, lower(e.name || ' ' || p.number) as search
  from public.payroll p join public.employees e on e.id = p.employee_id left join public.departments d on d.id = e.department_id left join public.designations g on g.id = e.designation_id left join public.accounts a on a.id = p.account_id;
create view public.v_profiles with (security_invoker = on) as
  select u.*, r.name as role_name, s.name as store_name, lower(u.full_name || ' ' || coalesce(u.email,'')) as search from public.profiles u left join public.roles r on r.id = u.role_id left join public.stores s on s.id = u.store_id;
create view public.v_roles with (security_invoker = on) as select r.*, (select count(*) from public.profiles p where p.role_id = r.id)::int as users from public.roles r;
create view public.v_stores with (security_invoker = on) as select s.*, w.name as warehouse_name from public.stores s left join public.warehouses w on w.id = s.warehouse_id;
create view public.v_activity with (security_invoker = on) as select a.*, coalesce(u.full_name,'System') as actor_name, lower(concat_ws(' ', a.entity, a.label, u.full_name)) as search from public.activity_log a left join public.profiles u on u.id = a.actor_id;
create view public.v_chat with (security_invoker = on) as select m.*, u.full_name as sender_name from public.chat_messages m join public.profiles u on u.id = m.sender_id;

-- ---------- dashboards and reports ----------
create function app.sales_totals(f date, t date) returns table (orders bigint, revenue numeric, returned numeric, tax numeric, profit numeric, items numeric) language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.sales where status <> 'void' and sale_date between f and t),
    (select coalesce(sum(total),0) from public.sales where status <> 'void' and sale_date between f and t),
    (select coalesce(sum(r.total),0) from public.sale_returns r where r.return_date between f and t),
    (select coalesce(sum(s.tax),0) from public.sales s where s.status <> 'void' and s.sale_date between f and t),
    (select coalesce(sum(i.net - round(i.qty * i.cost_price,2)),0) from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date between f and t),
    (select coalesce(sum(i.qty),0) from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date between f and t);
$$;
create function public.dashboard(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n int := p_to - p_from + 1; y date := date_trunc('month', p_to)::date - interval '11 months'; fin boolean := app.has_perm('finance.view');
begin
  perform app.need('dashboard.view');
  return jsonb_build_object(
    'now', (select to_jsonb(x) from app.sales_totals(p_from, p_to) x),
    'before', (select to_jsonb(x) from app.sales_totals(p_from - n, p_from - 1) x),
    'monthly', (select jsonb_agg(jsonb_build_object('month', to_char(m,'YYYY-MM'),
        'sales', (select coalesce(sum(total-returned),0) from public.sales where status <> 'void' and sale_date >= m::date and sale_date < (m + interval '1 month')::date),
        'purchases', (select coalesce(sum(total-returned),0) from public.purchases where status = 'received' and received_date >= m::date and received_date < (m + interval '1 month')::date)) order by m)
      from generate_series(y::timestamp, date_trunc('month', p_to::timestamp), interval '1 month') m),
    'top_products', (select coalesce(jsonb_agg(x),'[]') from (select i.product_id, max(i.name) as name, sum(i.qty - i.returned_qty) qty, sum(i.total) total, max(p.image_url) image_url from public.sale_items i join public.sales s on s.id = i.sale_id join public.products p on p.id = i.product_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 4 desc limit 5) x),
    'categories', (select coalesce(jsonb_agg(x),'[]') from (select coalesce(pc.name, c.name, 'No category') as name, sum(i.total) total from public.sale_items i join public.sales s on s.id = i.sale_id join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 2 desc limit 6) x),
    'recent', (select coalesce(jsonb_agg(x),'[]') from (select s.id, s.number, coalesce(c.name,'Walk-in customer') as customer, s.sale_date, s.total, s.total - s.returned - s.paid as due, s.status from public.sales s left join public.customers c on c.id = s.customer_id order by s.created_at desc limit 6) x),
    'low_stock', (select coalesce(jsonb_agg(x),'[]') from (select p.id, p.full_name as name, p.stock, p.min_qty, p.unit from public.v_products p where p.status = 'active' and p.low_stock and not exists (select 1 from public.products k where k.parent_id = p.id) order by p.stock limit 6) x),
    'purchases', (select coalesce(sum(total),0) from public.purchases where status = 'received' and received_date between p_from and p_to),
    'purchases_before', (select coalesce(sum(total),0) from public.purchases where status = 'received' and received_date between p_from - n and p_from - 1),
    'purchase_returns', (select coalesce(sum(total),0) from public.purchase_returns where return_date between p_from and p_to),
    'refunds', (select coalesce(sum(amount),0) from public.payments where direction = 'out' and sale_id is not null and not voided and paid_on between p_from and p_to),
    'expenses', case when fin then (select coalesce(sum(amount),0) from public.finance_entries where kind = 'expense' and entry_date between p_from and p_to) end,
    'expenses_before', case when fin then (select coalesce(sum(amount),0) from public.finance_entries where kind = 'expense' and entry_date between p_from - n and p_from - 1) end,
    'counts', jsonb_build_object('customers', (select count(*) from public.customers), 'suppliers', (select count(*) from public.suppliers), 'products', (select count(*) from public.products where status = 'active'), 'categories', (select count(*) from public.categories)),
    'buyers', (select jsonb_build_object('first', count(*) filter (where f >= p_from), 'returning', count(*) filter (where f < p_from)) from (select x.customer_id, (select min(z.sale_date) from public.sales z where z.customer_id = x.customer_id and z.status <> 'void') f from public.sales x where x.status <> 'void' and x.customer_id is not null and x.sale_date between p_from and p_to group by 1) y),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'sales', (select coalesce(sum(total-returned),0) from public.sales where status <> 'void' and sale_date = g::date), 'purchases', (select coalesce(sum(total-returned),0) from public.purchases where status = 'received' and received_date = g::date)) order by g),'[]') from generate_series(greatest(p_from, p_to - 30)::timestamp, p_to::timestamp, interval '1 day') g),
    'heat', (select coalesce(jsonb_agg(x),'[]') from (select extract(isodow from l)::int as dow, extract(hour from l)::int as hour, count(*) n from (select created_at at time zone (select timezone from public.settings where id = 1) l from public.sales where status <> 'void' and sale_date between p_from and p_to) q group by 1, 2) x),
    'top_customers', (select coalesce(jsonb_agg(x),'[]') from (select c.id, c.name, c.city, count(*) orders, sum(s.total-s.returned) total from public.sales s join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to group by c.id order by 5 desc limit 5) x),
    'receivable', (select coalesce(sum(total-returned-paid),0) from public.sales where status <> 'void'),
    'payable', (select coalesce(sum(total-returned-paid),0) from public.purchases where status = 'received'),
    'stock_value', (select coalesce(sum(value),0) from public.v_stock),
    'accounts', case when fin then (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'kind', money_kind, 'balance', balance) order by code),'[]') from public.v_accounts where money_kind is not null and active) end);
end $$;

create function public.notifications() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o jsonb := '[]'; n bigint; d date := app.today();
begin
  if not app.is_active() then return o; end if;
  if app.has_perm('products.view') or app.has_perm('stock.view') then
    select count(*) into n from public.v_products p where status = 'active' and low_stock and not exists (select 1 from public.products k where k.parent_id = p.id);
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','low_stock','count',n,'text', n || case when n = 1 then ' product is' else ' products are' end || ' low on stock','to','/products/low-stock')); end if;
    select count(*) into n from public.v_products where status = 'active' and expiry_date <= d + 30 and stock > 0;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','expiry','count',n,'text', n || case when n = 1 then ' product has' else ' products have' end || ' expired or will within 30 days','to','/products/expired')); end if;
  end if;
  if app.has_perm('sales.view') then
    select count(*) into n from public.sales where status <> 'void' and total - returned - paid > 0 and due_date < d;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','due','count',n,'text', n || case when n = 1 then ' invoice is' else ' invoices are' end || ' past the due date','to','/sales')); end if;
  end if;
  if app.has_perm('users.manage') then
    select count(*) into n from public.profiles where status = 'pending';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','users','count',n,'text', n || case when n = 1 then ' person is' else ' people are' end || ' waiting for access','to','/users')); end if;
  end if;
  if app.has_perm('sales.manage') then
    select count(*) into n from public.online_orders where status = 'new';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','online','count',n,'text', n || ' new online ' || case when n = 1 then 'order' else 'orders' end,'to','/online-orders')); end if;
  end if;
  if app.has_perm('hr.manage') then
    select count(*) into n from public.leaves where status = 'pending';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','leave','count',n,'text', n || ' leave ' || case when n = 1 then 'request' else 'requests' end || ' to decide','to','/hr/leaves')); end if;
  end if;
  return o;
end $$;

create function public.search_all(q text) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare k text := '%' || replace(replace(lower(btrim(q)),'\','\\'),'%','\%') || '%'; o jsonb := '[]';
begin
  if length(btrim(q)) < 2 then return o; end if;
  return coalesce((select jsonb_agg(x) from (
    (select 'Product' as type, full_name as title, sku as sub, '/products/' || id as "to" from public.v_products where search like k limit 6) union all
    (select 'Customer', name, coalesce(phone,''), '/people/customers?q=' || name from public.customers where lower(name || ' ' || coalesce(phone,'')) like k limit 4) union all
    (select 'Supplier', name, coalesce(phone,''), '/people/suppliers?q=' || name from public.suppliers where lower(name || ' ' || coalesce(phone,'')) like k limit 4) union all
    (select 'Sale', number, customer_name, '/sales/' || id from public.v_sales where search like k order by created_at desc limit 5) union all
    (select 'Purchase', number, supplier_name, '/purchases/' || id from public.v_purchases where search like k order by created_at desc limit 5)) x), o);
end $$;

-- Ledger balances by account for a period (p_from null = since the start)
create function app.balances(p_from date, p_to date) returns table (id uuid, code text, name text, type text, money_kind text, system_key text, net numeric) language sql stable security definer set search_path = '' as $$
  select a.id, a.code, a.name, a.type, a.money_kind, a.system_key, coalesce(sum(l.debit - l.credit),0)
  from public.accounts a left join (public.journal_lines l join public.journal_entries e on e.id = l.entry_id and e.entry_date <= p_to and (p_from is null or e.entry_date >= p_from)) on l.account_id = a.id
  group by a.id;
$$;

create function public.report(p_name text, p_from date, p_to date, p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_name in ('trial_balance','balance_sheet','cash_flow','profit_loss','account_statement','annual') then perform app.need('finance.view'); else perform app.need('reports.view'); end if;
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  case p_name
  when 'sales' then
    select jsonb_agg(x) into r from (select sale_date as day, count(*) orders, sum(gross) gross, sum(item_discount+order_discount+coupon_discount) discount, sum(tax) tax, sum(total) total, sum(returned) returned, sum(total-returned) net, sum(paid) paid, sum(total-returned-paid) due from public.sales where status <> 'void' and sale_date between p_from and p_to group by 1 order by 1 desc) x;
  when 'products', 'sold_stock' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.sku, p.category_name as category, sum(i.qty) sold, sum(i.returned_qty) returned, sum(i.total) revenue, sum(i.net - round(i.qty*i.cost_price,2)) profit, p.stock from public.sale_items i join public.sales s on s.id = i.sale_id join public.v_products p on p.id = i.product_id where s.status <> 'void' and s.sale_date between p_from and p_to group by p.id, p.full_name, p.sku, p.category_name, p.stock order by 7 desc) x;
  when 'categories' then
    select jsonb_agg(x) into r from (select coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,''), 'No category') as name, sum(i.qty) sold, sum(i.total) revenue, sum(i.net - round(i.qty*i.cost_price,2)) profit from public.sale_items i join public.sales s on s.id = i.sale_id join public.v_products p on p.id = i.product_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 3 desc) x;
  when 'staff' then
    select jsonb_agg(x) into r from (select u.id, coalesce(u.full_name,'Removed user') as name, r2.name as role, st.name as store, count(*) orders, sum(s.total-s.returned) revenue, round(avg(s.total),2) average, max(e.sales_target) as target from public.sales s left join public.profiles u on u.id = s.created_by left join public.roles r2 on r2.id = u.role_id left join public.stores st on st.id = u.store_id left join public.employees e on e.user_id = u.id where s.status <> 'void' and s.sale_date between p_from and p_to group by u.id, u.full_name, r2.name, st.name order by 6 desc) x;
  when 'stores' then
    select jsonb_agg(x) into r from (select coalesce(st.name,'No store') as name, count(*) orders, sum(s.total-s.returned) revenue from public.sales s left join public.stores st on st.id = s.store_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 3 desc) x;
  when 'payments' then
    select jsonb_agg(x) into r from (select method as name, count(*) filter (where direction='in') received_count, coalesce(sum(amount) filter (where direction='in'),0) received, coalesce(sum(amount) filter (where direction='out'),0) paid_out from public.payments where not voided and paid_on between p_from and p_to group by 1 order by 3 desc) x;
  when 'purchases' then
    select jsonb_agg(x) into r from (select id, number, received_date as day, supplier_name as supplier, warehouse_name as warehouse, net, tax, total, returned, paid, due from public.v_purchases where status = 'received' and received_date between p_from and p_to order by received_date desc) x;
  when 'inventory' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, brand_name as brand, stock, unit, cost_price as cost, sell_price as price, round(stock*cost_price,2) as stock_value, round(stock*sell_price,2) as sale_value from public.v_products where status <> 'archived' or stock <> 0 order by 10 desc) x;
  when 'stock_history' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.sku, coalesce(sum(m.qty) filter (where app.local_day(m.created_at) < p_from),0) opening, coalesce(sum(m.qty) filter (where m.qty > 0 and app.local_day(m.created_at) >= p_from),0) added, coalesce(-sum(m.qty) filter (where m.qty < 0 and app.local_day(m.created_at) >= p_from),0) removed, sum(m.qty) closing from public.stock_movements m join public.v_products p on p.id = m.product_id where app.local_day(m.created_at) <= p_to group by p.id, p.full_name, p.sku order by 2) x;
  when 'low_stock' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, stock, min_qty, greatest(min_qty - stock, 0) as short_by from public.v_products p where status = 'active' and low_stock and not exists (select 1 from public.products k where k.parent_id = p.id) order by stock) x;
  when 'expiry' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, expiry_date, stock, round(stock*cost_price,2) as stock_value from public.v_products where expiry_date is not null and expiry_date <= p_to and stock > 0 order by expiry_date) x;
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
