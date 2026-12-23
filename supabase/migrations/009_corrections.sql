-- Inventory POS: corrections. Figures count what customers kept, online orders keep the agreed price, variants have their own price and stock,
-- leave skips holidays, night shifts can punch out, people can be invited, and one payment can settle several invoices.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- what was sold and kept: returned goods never count as sold ----------
create function app.sold_lines(f date, t date) returns table (product_id uuid, name text, sold numeric, returned numeric, kept numeric, revenue numeric, tax numeric, profit numeric, sale_date date) language sql stable security definer set search_path = '' as $$
  -- goods that came back and went on the shelf again cost nothing; goods that came back broken still do
  select i.product_id, i.name, i.qty, i.returned_qty, i.qty - i.returned_qty, i.net - round(i.net * i.returned_qty / i.qty, 2) + i.tax - round(i.tax * i.returned_qty / i.qty, 2), i.tax - round(i.tax * i.returned_qty / i.qty, 2),
    i.net - round(i.net * i.returned_qty / i.qty, 2) - round((i.qty - coalesce(b.q, 0)) * i.cost_price, 2), s.sale_date
  from public.sale_items i join public.sales s on s.id = i.sale_id left join (select x.sale_item_id, sum(x.qty) q from public.sale_return_items x join public.sale_returns r on r.id = x.return_id and r.restock group by 1) b on b.sale_item_id = i.id
  where s.status <> 'void' and s.sale_date between f and t;
$$;
create or replace function app.sales_totals(f date, t date) returns table (orders bigint, revenue numeric, returned numeric, tax numeric, profit numeric, items numeric) language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.sales where status <> 'void' and sale_date between f and t),
    (select coalesce(sum(total - s.returned),0) from public.sales s where status <> 'void' and sale_date between f and t),
    (select coalesce(sum(r.total),0) from public.sale_returns r where r.return_date between f and t),
    coalesce(sum(l.tax),0), coalesce(sum(l.profit),0), coalesce(sum(l.kept),0) from app.sold_lines(f, t) l;
$$;
create or replace function public.dashboard(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    'top_products', (select coalesce(jsonb_agg(x),'[]') from (select i.product_id, max(i.name) as name, sum(i.kept) qty, sum(i.revenue) total, max(p.image_url) image_url from app.sold_lines(p_from, p_to) i join public.products p on p.id = i.product_id group by 1 having sum(i.kept) > 0 order by 4 desc limit 5) x),
    'categories', (select coalesce(jsonb_agg(x),'[]') from (select coalesce(pc.name, c.name, 'No category') as name, sum(i.revenue) total from app.sold_lines(p_from, p_to) i join public.products p on p.id = i.product_id left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id group by 1 having sum(i.revenue) > 0 order by 2 desc limit 6) x),
    'recent', (select coalesce(jsonb_agg(x),'[]') from (select s.id, s.number, coalesce(c.name,'Walk-in customer') as customer, s.sale_date, s.total - s.returned as total, case when s.status = 'void' then 0 else s.total - s.returned - s.paid end as due, s.status from public.sales s left join public.customers c on c.id = s.customer_id order by s.created_at desc limit 6) x),
    'low_stock', (select coalesce(jsonb_agg(x),'[]') from (select p.id, p.full_name as name, p.stock, p.min_qty, p.unit from public.v_products p where p.status = 'active' and p.low_stock and not exists (select 1 from public.products k where k.parent_id = p.id) order by p.stock limit 6) x),
    'purchases', (select coalesce(sum(total - returned),0) from public.purchases where status = 'received' and received_date between p_from and p_to),
    'purchases_before', (select coalesce(sum(total - returned),0) from public.purchases where status = 'received' and received_date between p_from - n and p_from - 1),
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
-- one point per hour, day, week or month, whichever suits the period
create function public.dashboard_chart(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n int := p_to - p_from + 1; k text; tz text := (select timezone from public.settings where id = 1);
begin
  perform app.need('dashboard.view');
  k := case when n <= 1 then 'hour' when n <= 31 then 'day' when n <= 120 then 'week' else 'month' end;
  if k = 'hour' then
    return jsonb_build_object('step', k, 'points', (select jsonb_agg(jsonb_build_object('at', h, 'sales', coalesce(s.t, 0), 'purchases', coalesce(b.t, 0)) order by h) from generate_series(0, 23) h
      left join (select extract(hour from created_at at time zone tz)::int k, sum(total - returned) t from public.sales where status <> 'void' and sale_date = p_from group by 1) s on s.k = h
      left join (select extract(hour from created_at at time zone tz)::int k, sum(total - returned) t from public.purchases where status = 'received' and received_date = p_from group by 1) b on b.k = h));
  end if;
  return jsonb_build_object('step', k, 'points', (select jsonb_agg(jsonb_build_object('at', greatest(g::date, p_from),
      'sales', (select coalesce(sum(total - returned), 0) from public.sales where status <> 'void' and sale_date between greatest(g::date, p_from) and least((g + ('1 ' || k)::interval)::date - 1, p_to)),
      'purchases', (select coalesce(sum(total - returned), 0) from public.purchases where status = 'received' and received_date between greatest(g::date, p_from) and least((g + ('1 ' || k)::interval)::date - 1, p_to))) order by g)
    from generate_series(date_trunc(k, p_from::timestamp), p_to::timestamp, ('1 ' || k)::interval) g));
end $$;
create or replace function public.report(p_name text, p_from date, p_to date, p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, brand_name as brand, stock, unit, cost_price as cost, sell_price as price, round(stock*cost_price,2) as stock_value, round(stock*sell_price,2) as sale_value from public.v_products where status <> 'archived' or stock <> 0 order by 10 desc) x;
  when 'stock_history' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.sku, coalesce(sum(m.qty) filter (where app.local_day(m.created_at) < p_from),0) opening, coalesce(sum(m.qty) filter (where m.qty > 0 and app.local_day(m.created_at) >= p_from),0) added, coalesce(-sum(m.qty) filter (where m.qty < 0 and app.local_day(m.created_at) >= p_from),0) removed, sum(m.qty) closing from public.stock_movements m join public.v_products p on p.id = m.product_id where app.local_day(m.created_at) <= p_to group by p.id, p.full_name, p.sku order by 2) x;
  when 'low_stock' then
    select jsonb_agg(x) into r from (select id, full_name as name, sku, category_name as category, stock, min_qty, greatest(min_qty - stock, 0) as short_by from public.v_products p where status = 'active' and low_stock order by stock) x;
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
create or replace function public.report_more(p_name text, p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; k int := p_to - p_from + 1;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  case p_name
  when 'invoices' then
    select jsonb_agg(x) into r from (select id, number, customer_name as customer, store_name as store, sale_date as day, due_date, final_total as total, paid, due, case when due > 0 and due_date < app.today() then 'overdue' else payment_status end as status from public.v_sales where status <> 'void' and sale_date between p_from and p_to order by sale_date desc, created_at desc) x;
  when 'performance' then
    select jsonb_agg(x) into r from (select p.id, p.full_name as name, p.category_name as category, p.brand_name as brand, coalesce(s.sold, 0) sold, coalesce(s.revenue, 0) revenue, coalesce(s.returned, 0) returned, v.rating, coalesce(w.n, 0) views, s.last_sold from public.v_products p
      left join (select i.product_id, sum(i.sold) sold, sum(i.revenue) revenue, sum(i.returned) returned, max(i.sale_date) last_sold from app.sold_lines(p_from, p_to) i group by 1) s on s.product_id = p.id
      left join (select product_id, round(avg(rating), 1) rating from public.product_reviews where status = 'approved' group by 1) v on v.product_id = p.id
      left join (select product_id, sum(n) n from public.product_views where day between p_from and p_to group by 1) w on w.product_id = p.id
      where p.status = 'active' and not exists (select 1 from public.products c where c.parent_id = p.id) order by 6 desc, 2) x;
  when 'leaders' then
    r := jsonb_build_object('staff', (select coalesce(jsonb_agg(x), '[]') from (select u.id, coalesce(u.full_name, 'Removed user') as name, u.avatar_url as picture, r2.name as role, st.name as store, count(*) orders, sum(s.total - s.returned) revenue, max(e.sales_target) as target,
          (select sum(b.total - b.returned) from public.sales b where b.created_by = u.id and b.status <> 'void' and b.sale_date between p_from - k and p_from - 1) as before
        from public.sales s left join public.profiles u on u.id = s.created_by left join public.roles r2 on r2.id = u.role_id left join public.stores st on st.id = u.store_id left join public.employees e on e.user_id = u.id where s.status <> 'void' and s.sale_date between p_from and p_to group by u.id, r2.name, st.name order by 7 desc) x),
      'products', (select coalesce(jsonb_agg(x), '[]') from (select p.id, p.full_name as name, p.image_url, p.category_name as category, sum(i.kept) sold, sum(i.revenue) revenue from app.sold_lines(p_from, p_to) i join public.v_products p on p.id = i.product_id group by 1, 2, 3, 4 having sum(i.kept) > 0 order by 6 desc limit 6) x),
      'stores', (select coalesce(jsonb_agg(x), '[]') from (select coalesce(st.name, 'No store') as name, count(*) orders, sum(s.total - s.returned) revenue from public.sales s left join public.stores st on st.id = s.store_id where s.status <> 'void' and s.sale_date between p_from and p_to group by 1 order by 3 desc) x));
  else raise exception 'Unknown report.';
  end case;
  return coalesce(r, '[]');
end $$;
-- each notice opens the list with just those rows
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
create or replace function public.search_all(q text) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare k text := '%' || replace(replace(lower(btrim(q)),'\','\\'),'%','\%') || '%'; o jsonb := '[]';
begin
  if length(btrim(q)) < 2 then return o; end if;
  return coalesce((select jsonb_agg(x) from (
    (select 'Product' as type, full_name as title, sku as sub, '/products/' || id as "to" from public.v_products where search like k limit 6) union all
    (select 'Customer', name, coalesce(phone,''), '/people/customers/' || id from public.customers where lower(name || ' ' || coalesce(phone,'')) like k limit 4) union all
    (select 'Supplier', name, coalesce(phone,''), '/people/suppliers/' || id from public.suppliers where lower(name || ' ' || coalesce(phone,'')) like k limit 4) union all
    (select 'Sale', number, customer_name, '/sales/' || id from public.v_sales where search like k order by created_at desc limit 5) union all
    (select 'Quotation', number, customer_name, '/quotations/' || id from public.v_quotations where search like k order by created_at desc limit 4) union all
    (select 'Online order', number, name, '/online-orders?q=' || number from public.v_online_orders where search like k order by created_at desc limit 4) union all
    (select 'Employee', name, code, '/hr/employees?q=' || code from public.v_employees where search like k limit 4) union all
    (select 'Purchase', number, supplier_name, '/purchases/' || id from public.v_purchases where search like k order by created_at desc limit 5)) x), o);
end $$;

-- ---------- variants: the product above them is only a heading once they hold the stock ----------
create or replace view public.v_products with (security_invoker = on) as
  select p.*, coalesce(c.name,'') as category_name, coalesce(pc.name,'') as parent_category_name, coalesce(b.name,'') as brand_name, u.short_name as unit, wa.name as warranty_name, wa.duration as warranty_duration, wa.period as warranty_period, t.name as tax_name, coalesce(t.rate,0) as tax_rate,
    coalesce(s.qty,0) as stock, coalesce(s.qty,0) <= p.min_qty and not (k.n is not null and coalesce(s.qty,0) = 0) as low_stock, p.name || coalesce(' - ' || p.variant_label,'') as full_name,
    lower(concat_ws(' ', p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags,' '))) as search, coalesce(k.n, 0)::int as variants, coalesce(s.qty,0) + coalesce(k.qty,0) as family_stock, k.n is not null and coalesce(s.qty,0) = 0 as is_heading
  from public.products p left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id left join public.brands b on b.id = p.brand_id
  left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id left join public.warranties wa on wa.id = p.warranty_id
  left join (select product_id, sum(qty) qty from public.stock_levels group by 1) s on s.product_id = p.id
  left join (select x.parent_id, count(distinct x.id) n, sum(l.qty) qty from public.products x left join public.stock_levels l on l.product_id = x.id where x.parent_id is not null and x.status <> 'archived' group by 1) k on k.parent_id = p.id;
create or replace function public.pos_catalog(p_warehouse uuid, p_customer uuid default null) returns table (
  id uuid, name text, sku text, barcode text, category_id uuid, category text, brand text, unit text, allow_decimal boolean,
  sell_price numeric, tax_rate numeric, tax_inclusive boolean, auto_discount numeric, image_url text, stock numeric, expiry_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need('pos.use','sales.manage');
  return query select p.id, p.name || coalesce(' - ' || p.variant_label, ''), p.sku, p.barcode, coalesce(c.parent_id, c.id), coalesce(pc.name, c.name), b.name, u.short_name, coalesce(u.allow_decimal,false),
    p.sell_price, coalesce(t.rate,0), p.tax_inclusive, app.auto_discount(p.id, p_customer), p.image_url, coalesce(s.qty,0), p.expiry_date
  from public.products p
  left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id
  left join public.brands b on b.id = p.brand_id left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id
  left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = p_warehouse
  where p.status = 'active' and not (coalesce(s.qty, 0) = 0 and exists (select 1 from public.products x where x.parent_id = p.id and x.status = 'active') and not exists (select 1 from public.stock_levels z where z.product_id = p.id and z.qty <> 0)) order by 2;
end $$;
create or replace function app.shop_items(ids uuid[] default null) returns table (id uuid, name text, description text, image_url text, category text, unit text, price numeric, was numeric, in_stock boolean, available numeric, allow_decimal boolean) language sql stable security definer set search_path = '' as $$
  -- the price a visitor pays: after discount, with tax
  select p.id, p.full_name, p.description, p.image_url, coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,'')), p.unit,
    round(round(p.sell_price * (100 - app.auto_discount(p.id)) / 100, 2) * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2),
    round(p.sell_price * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2), coalesce(s.qty, 0) > 0, coalesce(s.qty, 0), coalesce(u.allow_decimal, false)
  from public.v_products p left join public.units u on u.id = p.unit_id left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = (select default_warehouse_id from public.settings where settings.id = 1)
  where p.status = 'active' and p.sell_price > 0 and not p.is_heading and (p.expiry_date is null or p.expiry_date >= app.today()) and (ids is null or p.id = any(ids));
$$;
create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; x jsonb; v text; r public.products; root uuid; own jsonb;
begin
  perform app.need('products.manage');
  i := app.save_product(p);
  select * into r from public.products where id = i; root := coalesce(r.parent_id, r.id);
  -- what every variant shares follows the product above it
  if r.parent_id is null then
    update public.products set name = r.name, category_id = r.category_id, brand_id = r.brand_id, unit_id = r.unit_id, tax_id = r.tax_id, tax_inclusive = r.tax_inclusive, warranty_id = r.warranty_id, description = r.description where parent_id = r.id;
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

-- ---------- online orders: the customer pays what the shop showed, from the store room the shop sells from ----------
create or replace function app.price_cart(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_gross numeric; v_disc numeric; v_net numeric;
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
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, pr.sell_price), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> pr.sell_price or v_pct > v_auto) and not can_edit then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name || coalesce(' - ' || pr.variant_label, ''), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', pr.cost_price));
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
    its := its || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'qty', q, 'price', pr.price, 'total', round(q * pr.price, 2)) || (select jsonb_build_object('unit_price', z.sell_price, 'discount_pct', app.auto_discount(z.id)) from public.products z where z.id = pr.id));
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
create function public.accept_online_order(p_id uuid, p_account uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.online_orders; r jsonb;
begin
  perform app.need('sales.manage');
  select * into o from public.online_orders where id = p_id for update;
  if not found or o.status <> 'new' then raise exception 'This online order has already been handled.'; end if;
  perform set_config('app.agreed', (o.total - o.shipping)::text, true);
  r := public.create_sale(jsonb_build_object('client_id', o.id, 'source', 'online', 'online_order_id', o.id, 'customer_id', public.online_customer(o.id), 'warehouse_id', (select default_warehouse_id from public.settings where id = 1), 'shipping', o.shipping,
    'delivery', not coalesce((select pickup from public.delivery_options where name = o.delivery_name limit 1), false), 'delivery_address', o.address, 'note', o.note,
    'items', (select jsonb_agg(jsonb_build_object('product_id', x->>'product_id', 'qty', x->'qty', 'discount_pct', coalesce(x->'discount_pct', '0'),
        'unit_price', coalesce((x->>'unit_price')::numeric, round((x->>'price')::numeric / case when z.tax_inclusive then 1 else 1 + coalesce(t.rate, 0) / 100 end, 2)))) from jsonb_array_elements(o.items) x left join public.products z on z.id = (x->>'product_id')::uuid left join public.taxes t on t.id = z.tax_id),
    'payments', case when p_account is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('account_id', p_account, 'settle', true, 'reference', o.pay_reference)) end));
  perform set_config('app.agreed', '', true);
  return r;
end $$;

-- ---------- one payment for several invoices, oldest first ----------
create function public.pay_dues(p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare rest numeric := round((p->>'amount')::numeric, 2); x record; n int := 0; cu uuid := nullif(p->>'customer_id','')::uuid; su uuid := nullif(p->>'supplier_id','')::uuid; owed numeric;
begin
  if cu is not null then perform app.need('sales.manage'); else perform app.need('purchases.manage','finance.manage'); end if;
  if rest is null or rest <= 0 then raise exception 'Enter an amount.'; end if;
  if cu is not null then perform 1 from public.sales where customer_id = cu for update; select sum(total - returned - paid) into owed from public.sales where customer_id = cu and status <> 'void' and total - returned - paid > 0;
  else perform 1 from public.purchases where supplier_id = su for update; select sum(total - returned - paid) into owed from public.purchases where supplier_id = su and status = 'received' and total - returned - paid > 0; end if;
  if rest > coalesce(owed, 0) then raise exception 'The amount is more than what is due (%).', coalesce(owed, 0); end if;
  for x in select id, total - returned - paid as due, coalesce(due_date, sale_date) d, created_at, true as sale from public.sales where customer_id = cu and status <> 'void' and total - returned - paid > 0
    union all select id, total - returned - paid, received_date, created_at, false from public.purchases where cu is null and supplier_id = su and status = 'received' and total - returned - paid > 0 order by 3, 4 loop
    exit when rest <= 0;
    perform app.pay(case when x.sale then x.id end, case when not x.sale then x.id end, jsonb_build_object('amount', least(rest, x.due), 'account_id', p->>'account_id', 'reference', p->>'reference', 'paid_on', p->>'paid_on'));
    rest := rest - least(rest, x.due); n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- quotations and purchase orders that never became anything can go ----------
create function public.delete_quotation(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('sales.manage');
  delete from public.quotations where id = p_id and status <> 'converted';
  if not found then raise exception 'This quotation became a sale, so it stays.'; end if;
end $$;
-- only the status changes, so the prices that were quoted stay
create function public.set_quotation_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('sales.manage');
  if p_status not in ('draft','sent','accepted','declined') then raise exception 'That status is not possible.'; end if;
  update public.quotations set status = p_status where id = p_id and status <> 'converted';
  if not found then raise exception 'This quotation can no longer be changed.'; end if;
end $$;
create function public.delete_purchase(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('purchases.manage');
  delete from public.purchases where id = p_id and status in ('draft','cancelled');
  if not found then raise exception 'Only draft and cancelled orders can be deleted. Cancel this order first.'; end if;
end $$;

-- ---------- inviting people: the link carries a code that only fits the invited address ----------
create table public.invites (id uuid primary key default gen_random_uuid(), email text not null unique check (email = lower(btrim(email)) and email like '%_@_%'), full_name text not null default '', role_id uuid not null references public.roles(id) on delete cascade, store_id uuid references public.stores(id) on delete set null, code text not null default replace(gen_random_uuid()::text, '-', ''), created_by uuid default auth.uid() references public.profiles(id) on delete set null, created_at timestamptz not null default now());
alter table public.invites enable row level security;
create policy "read" on public.invites for select to authenticated using ((select app.has_perm('users.manage')));
create policy "remove" on public.invites for delete to authenticated using ((select app.has_perm('users.manage')));
create view public.v_invites with (security_invoker = on) as select i.*, r.name as role_name, s.name as store_name, u.full_name as by_name from public.invites i join public.roles r on r.id = i.role_id left join public.stores s on s.id = i.store_id left join public.profiles u on u.id = i.created_by;
create function public.invite_user(p_email text, p_name text, p_role uuid, p_store uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(p_email)); c text;
begin
  perform app.need('users.manage');
  if e is null or e !~ '^[^@ ]+@[^@ ]+[.][^@ ]+$' then raise exception 'Enter an email address.'; end if;
  if exists (select 1 from public.profiles where lower(email) = e) then raise exception 'This person already has an account.'; end if;
  if not exists (select 1 from public.roles where id = p_role and active) then raise exception 'Choose a role first.'; end if;
  if not app.has_perm('*') and exists (select 1 from public.roles r, unnest(r.permissions) x where r.id = p_role and not app.has_perm(x)) then raise exception 'You cannot give a role more access than your own.' using errcode='42501'; end if;
  insert into public.invites(email, full_name, role_id, store_id) values (e, coalesce(btrim(p_name), ''), p_role, p_store)
  on conflict (email) do update set full_name = excluded.full_name, role_id = excluded.role_id, store_id = excluded.store_id, code = replace(gen_random_uuid()::text, '-', ''), created_by = auth.uid(), created_at = now() returning code into c;
  return c;
end $$;
create or replace function app.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare first_user boolean; v public.invites;
begin
  perform pg_advisory_xact_lock(727001);
  select not exists (select 1 from public.profiles) into first_user;
  -- the code comes from the invite link; it works for 14 days and only with the address that was invited
  select * into v from public.invites where email = lower(new.email) and code = new.raw_user_meta_data->>'invite' and created_at > now() - interval '14 days';
  if not first_user and v.id is null and not (select signup_open from public.settings where id = 1) then raise exception 'New accounts are closed. Ask an admin.'; end if;
  insert into public.profiles(id, full_name, email, role_id, store_id, status)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), nullif(v.full_name, ''), split_part(new.email, '@', 1)), new.email,
    case when first_user then (select id from public.roles where permissions @> array['*'] order by created_at limit 1) else v.role_id end, v.store_id,
    case when first_user or v.id is not null then 'active' else 'pending' end);
  if v.id is not null then delete from public.invites where id = v.id; end if;
  return new;
end $$;

-- ---------- leave: days off and holidays are not used up ----------
create function app.is_day_off(p_employee uuid, p_day date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.holidays h where p_day between h.from_date and h.to_date) or exists (select 1 from public.employees e join public.shifts s on s.id = e.shift_id where e.id = p_employee and extract(isodow from p_day)::int = any(s.week_off));
$$;
create function app.leave_days(p_employee uuid, p_from date, p_to date) returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g where not app.is_day_off(p_employee, g::date);
$$;
-- days of this kind left in a year, null when the kind has no limit
create function app.leave_left(p_employee uuid, p_type uuid, p_year int, p_except uuid default null) returns int language sql stable security definer set search_path = '' as $$
  select t.days_per_year - (select coalesce(sum(app.leave_days(l.employee_id, greatest(l.from_date, make_date(p_year, 1, 1)), least(l.to_date, make_date(p_year, 12, 31)))), 0)::int from public.leaves l where l.employee_id = p_employee and l.leave_type_id = p_type and l.status in ('approved','pending') and l.id is distinct from p_except and l.from_date <= make_date(p_year, 12, 31) and l.to_date >= make_date(p_year, 1, 1))
  from public.leave_types t where t.id = p_type and t.days_per_year > 0;
$$;
alter table public.leaves drop constraint leaves_status_check, add constraint leaves_status_check check (status in ('pending','approved','rejected','cancelled'));
create or replace view public.v_leaves with (security_invoker = on) as
  select l.*, e.name as employee_name, t.name as type_name, t.paid, app.leave_days(l.employee_id, l.from_date, l.to_date) as days, lower(e.name || ' ' || t.name) as search, app.leave_left(l.employee_id, l.leave_type_id, extract(year from l.from_date)::int, l.id) as days_left
  from public.leaves l join public.employees e on e.id = l.employee_id join public.leave_types t on t.id = l.leave_type_id;
create function app.on_leave() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.to_date < new.from_date then raise exception 'The last day is before the first day.'; end if;
  if new.to_date - new.from_date > 366 then raise exception 'Leave can be a year at most.'; end if;
  if exists (select 1 from public.leaves where employee_id = new.employee_id and id <> new.id and status in ('pending','approved') and from_date <= new.to_date and to_date >= new.from_date) then raise exception 'There is already leave on some of these days.'; end if;
  if app.leave_days(new.employee_id, new.from_date, new.to_date) = 0 then raise exception 'These are all days off already.'; end if;
  return new;
end $$;
create trigger leave_check before insert on public.leaves for each row execute function app.on_leave();
create or replace function public.request_leave(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; l uuid; f date := nullif(p->>'from_date','')::date; t date := nullif(p->>'to_date','')::date; k uuid := nullif(p->>'leave_type_id','')::uuid; n int;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select id into e from public.employees where user_id = auth.uid();
  if e is null then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  if f is null or t is null then raise exception 'Choose the days.'; end if;
  if not exists (select 1 from public.leave_types where id = k and active) then raise exception 'Choose the kind of leave.'; end if;
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason) values (e, k, f, t, nullif(p->>'reason','')) returning id into l;
  n := app.leave_left(e, k, extract(year from f)::int);
  if n < 0 then raise exception 'That is % more than the leave you have left this year.', case when n = -1 then '1 day' else -n || ' days' end; end if;
  return l;
end $$;
create or replace function public.decide_leave(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leaves;
begin
  perform app.need('hr.manage');
  if p_status not in ('approved','rejected') then raise exception 'That status is not possible.'; end if;
  update public.leaves set status = p_status where id = p_id and status = 'pending' returning * into l;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_status = 'approved' then
    insert into public.attendance(employee_id, day, status) select l.employee_id, g::date, 'leave' from generate_series(l.from_date::timestamp, l.to_date::timestamp, interval '1 day') g where not app.is_day_off(l.employee_id, g::date)
    on conflict (employee_id, day) do update set status = 'leave' where public.attendance.status = 'absent' and public.attendance.check_in is null;
  end if;
end $$;
create function public.cancel_leave(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leaves;
begin
  select * into l from public.leaves where id = p_id for update;
  if not found or l.status not in ('pending','approved') then raise exception 'This leave can no longer be cancelled.'; end if;
  if not app.has_perm('hr.manage') and (l.employee_id is distinct from app.my_employee() or (l.status = 'approved' and l.from_date <= app.today())) then raise exception 'Ask HR to cancel this leave.' using errcode='42501'; end if;
  update public.leaves set status = 'cancelled' where id = p_id;
  if l.status = 'approved' then delete from public.attendance where employee_id = l.employee_id and day between l.from_date and l.to_date and status = 'leave' and check_in is null; end if;
end $$;
create function public.my_leave() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'paid', t.paid, 'per_year', t.days_per_year, 'left', app.leave_left(app.my_employee(), t.id, extract(year from app.today())::int)) order by t.name), '[]') from public.leave_types t where t.active and app.my_employee() is not null;
$$;

-- ---------- attendance and pay ----------
create or replace function public.punch(p_action text) returns public.attendance language plpgsql security definer set search_path = '' as $$
declare e public.employees; a public.attendance; d date := app.today(); st time; late boolean := false; g int; tz text;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select * into e from public.employees where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  select * into a from public.attendance where employee_id = e.id and day = d for update;
  -- someone who works past midnight ends the day they began
  if p_action <> 'in' and a.check_in is null then select * into a from public.attendance where employee_id = e.id and day = d - 1 and check_in > now() - interval '18 hours' and check_out is null for update; end if;
  if p_action = 'in' then
    if a.check_in is not null then raise exception 'You have already punched in today.'; end if;
    select late_grace_minutes, timezone into g, tz from public.settings where id = 1;
    select starts_at into st from public.shifts where id = e.shift_id;
    if st is not null then late := (now() at time zone tz) > d + st + make_interval(mins => g); end if;
    insert into public.attendance(employee_id, day, status, check_in) values (e.id, d, case when late then 'late' else 'present' end, now())
    on conflict (employee_id, day) do update set check_in = now(), status = excluded.status returning * into a;
  elsif a.check_in is null then raise exception 'Punch in first.';
  elsif a.check_out is not null then raise exception 'You have already punched out today.';
  elsif p_action = 'break_start' then
    if a.break_started is not null then raise exception 'You are already on a break.'; end if;
    update public.attendance set break_started = now() where id = a.id returning * into a;
  elsif p_action = 'break_end' then
    if a.break_started is null then raise exception 'You are not on a break.'; end if;
    update public.attendance set break_minutes = break_minutes + round(extract(epoch from now() - break_started) / 60)::int, break_started = null where id = a.id returning * into a;
  elsif p_action = 'out' then
    update public.attendance set break_minutes = break_minutes + coalesce(round(extract(epoch from now() - break_started) / 60)::int, 0), break_started = null, check_out = now() where id = a.id returning * into a;
  else raise exception 'Unknown action.'; end if;
  return a;
end $$;
create or replace function public.generate_payroll(p_month date) returns int language plpgsql security definer set search_path = '' as $$
declare e public.employees; m date := date_trunc('month', p_month)::date; days int; un numeric; cut numeric; n int := 0;
begin
  perform app.need('hr.manage');
  days := extract(day from (m + interval '1 month' - interval '1 day'));
  for e in select * from public.employees x where status = 'active' and salary > 0 and (join_date is null or join_date < m + interval '1 month') and not exists (select 1 from public.payroll where employee_id = x.id and month = m) loop
    select coalesce(sum(case a.status when 'absent' then 1 when 'half_day' then 0.5
      when 'leave' then case when exists (select 1 from public.leaves l join public.leave_types t on t.id = l.leave_type_id where l.employee_id = e.id and l.status = 'approved' and a.day between l.from_date and l.to_date and not t.paid) then 1 else 0 end
      else 0 end), 0) into un from public.attendance a where a.employee_id = e.id and a.day >= m and a.day < m + interval '1 month';
    -- the days before someone started are not paid
    if e.join_date > m then un := un + (e.join_date - m); end if;
    cut := round(e.salary * un / days, 2);
    insert into public.payroll(number, employee_id, month, basic, deductions, gross, deducted, net, unpaid_days)
    values (app.next_no('PS'), e.id, m, e.salary, case when cut > 0 then jsonb_build_array(jsonb_build_object('label','Unpaid days','amount',cut)) else '[]' end, e.salary, cut, e.salary - cut, un);
    n := n + 1;
  end loop;
  return n;
end $$;
create function public.payroll_stats(p_month date) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_array(app.fig('Salaries','money',(select sum(net) from public.v_payroll where month = date_trunc('month', p_month)::date)), app.fig('Paid','money',(select sum(net) from public.v_payroll where month = date_trunc('month', p_month)::date and status = 'paid')),
    app.fig('Still to pay','money',(select sum(net) from public.v_payroll where month = date_trunc('month', p_month)::date and status = 'pending')), app.fig('Average','money',(select round(avg(net), 2) from public.v_payroll where month = date_trunc('month', p_month)::date)));
$$;

-- ---------- a main category counts what is in its sub categories too, and a product with variants counts once ----------
create or replace view public.v_categories with (security_invoker = on) as
  select c.*, p.name as parent_name, (select count(*) from public.products x where x.parent_id is null and (x.category_id = c.id or x.category_id in (select s.id from public.categories s where s.parent_id = c.id)))::int as products from public.categories c left join public.categories p on p.id = c.parent_id;
create or replace view public.v_brands with (security_invoker = on) as
  select b.*, (select count(*) from public.products x where x.parent_id is null and x.brand_id = b.id)::int as products from public.brands b;

-- ---------- lists that can be narrowed to one person ----------
create or replace view public.v_sale_returns with (security_invoker = on) as
  select r.*, s.number as sale_number, coalesce(c.name,'Walk-in customer') as customer_name, u.full_name as user_name, lower(r.number || ' ' || s.number || ' ' || coalesce(c.name,'')) as search, s.customer_id
  from public.sale_returns r join public.sales s on s.id = r.sale_id left join public.customers c on c.id = s.customer_id left join public.profiles u on u.id = r.created_by;
create or replace view public.v_purchase_returns with (security_invoker = on) as
  select r.*, b.number as purchase_number, s.name as supplier_name, u.full_name as user_name, lower(r.number || ' ' || b.number || ' ' || s.name) as search, b.supplier_id
  from public.purchase_returns r join public.purchases b on b.id = r.purchase_id join public.suppliers s on s.id = b.supplier_id left join public.profiles u on u.id = r.created_by;
create or replace view public.v_payments with (security_invoker = on) as
  select p.*, s.number as sale_number, b.number as purchase_number, u.full_name as user_name, coalesce(c.name, sp.name, 'Walk-in customer') as party, s.customer_id, b.supplier_id
  from public.payments p left join public.sales s on s.id = p.sale_id left join public.customers c on c.id = s.customer_id left join public.purchases b on b.id = p.purchase_id left join public.suppliers sp on sp.id = b.supplier_id left join public.profiles u on u.id = p.created_by;
create or replace view public.v_chat with (security_invoker = on) as select m.*, u.full_name as sender_name, case when m.recipient_id is null then null when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end as other_id from public.chat_messages m join public.profiles u on u.id = m.sender_id;

-- ---------- grants ----------
revoke all on public.invites, public.v_invites from anon, authenticated;
grant select, delete on public.invites to authenticated;
grant select on public.v_invites to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.leave_days(uuid, date, date), app.leave_left(uuid, uuid, int, uuid) to authenticated;
do $$ declare f text; begin
  foreach f in array array['dashboard_chart(date,date)','accept_online_order(uuid,uuid)','pay_dues(jsonb)','delete_quotation(uuid)','set_quotation_status(uuid,text)','delete_purchase(uuid)','invite_user(text,text,uuid,uuid)','cancel_leave(uuid)','my_leave()','payroll_stats(date)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
create trigger audit after insert or update or delete on public.invites for each row execute function app.audit();

-- ---------- the shop's own day, also in the first hours after midnight ----------
alter table public.discounts alter column starts_on set default app.today();
alter table public.coupons alter column starts_on set default app.today();
create function public.shop_today() returns date language sql stable security definer set search_path = '' as 'select app.today()';
revoke all on function public.shop_today() from public; grant execute on function public.shop_today() to anon, authenticated;
drop policy "public" on public.blog_posts;
create policy "public" on public.blog_posts for select to anon using (status = 'published' and coalesce(published_on, public.shop_today()) <= public.shop_today());
