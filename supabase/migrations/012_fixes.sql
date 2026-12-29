-- Inventory POS: every product at the counter, a backup of everything that can be put back, and faster figures.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- the counter ----------
-- One answer instead of one row per product, because Supabase hands out no more than 1000 rows at a time.
create function public.counter_products(p_warehouse uuid, p_customer uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.name, x.id), '[]') from public.pos_catalog(p_warehouse, p_customer) x;
$$;

-- ---------- speed ----------
create or replace function public.report(p_name text, p_from date, p_to date, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- every month in one pass over the books
    select jsonb_agg(x) into r from (select to_char(m,'YYYY-MM') as month,
      coalesce(-sum(b.net) filter (where b.system_key = 'sales'), 0) sales, coalesce(sum(b.net) filter (where b.system_key = 'sales_returns'), 0) returns, coalesce(sum(b.net) filter (where b.system_key = 'cogs'), 0) cost,
      coalesce(-sum(b.net) filter (where b.type = 'income' and coalesce(b.system_key,'') not in ('sales','sales_returns')), 0) other_income,
      coalesce(sum(b.net) filter (where b.type = 'expense' and coalesce(b.system_key,'') <> 'cogs'), 0) expenses, coalesce(-sum(b.net), 0) profit
      from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') m
      left join (select date_trunc('month', e.entry_date::timestamp) mo, a.type, a.system_key, sum(l.debit - l.credit) net from public.journal_lines l join public.journal_entries e on e.id = l.entry_id join public.accounts a on a.id = l.account_id
        where a.type in ('income','expense') and e.entry_date >= date_trunc('month', p_from)::date and e.entry_date < (date_trunc('month', p_to) + interval '1 month')::date group by 1, 2, 3) b on b.mo = m
      group by m order by m) x;
  else raise exception 'Unknown report.';
  end case;
  return coalesce(r, '[]');
end $function$;
-- Compiling these long questions took far longer than answering them.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_language g on g.oid = p.prolang where p.pronamespace = 'public'::regnamespace and p.provolatile = 's' and g.lanname = 'plpgsql' loop execute format('alter function %s set jit = off', f); end loop;
end $$;

-- ---------- backup ----------
create function app.key_of(t text) returns text language sql stable set search_path = '' as $$
  select string_agg(quote_ident(a.attname), ', ' order by k.n) from pg_catalog.pg_constraint c cross join unnest(c.conkey) with ordinality k(att, n) join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.att
  where c.contype = 'p' and c.conrelid = format('public.%I', t)::regclass;
$$;
-- What people write to each other and to themselves is theirs: it is not in the file and a restore leaves it alone.
create function app.private_tables() returns text[] language sql immutable set search_path = '' as $$ select array['profiles','chat_messages','chat_reads','mails','mail_boxes','notes','todos','calls'] $$;
create function app.backup_tables() returns text[] language sql stable set search_path = '' as $$
  select array_agg(c.relname::text order by c.relname) from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (app.private_tables());
$$;

create function public.backup_start() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t text; n bigint; o jsonb := '[]';
begin
  perform app.need('*');
  foreach t in array app.backup_tables() loop execute format('select count(*) from public.%I', t) into n; o := o || jsonb_build_object('name', t, 'rows', n); end loop;
  return jsonb_build_object('at', now(), 'tables', o, 'counters', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from app.counters c),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'email', email, 'role_id', role_id, 'store_id', store_id, 'status', status) order by created_at), '[]') from public.profiles));
end $$;
create function public.backup_rows(p_table text, p_page int, p_at timestamptz) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; dated boolean;
begin
  perform app.need('*');
  if p_table <> all (app.backup_tables()) or p_page < 0 then raise exception 'There is no such list.'; end if;
  dated := exists (select 1 from pg_catalog.pg_attribute where attrelid = format('public.%I', p_table)::regclass and attname = 'created_at' and not attisdropped);
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from (select * from public.%I %s order by %s limit 1000 offset %s) x', p_table, case when dated then 'where created_at <= $1' else '' end, app.key_of(p_table), p_page * 1000) into r using p_at;
  return r;
end $$;

-- ---------- restore ----------
create table app.restore_parts (token uuid not null, by_ uuid not null, tbl text not null, n int not null, rows jsonb not null, created_at timestamptz not null default now(), primary key (token, tbl, n));
create table app.restore_people (token uuid not null, old_id uuid not null, new_id uuid, p jsonb not null, primary key (token, old_id));
alter table app.restore_parts enable row level security; alter table app.restore_people enable row level security;

create function public.restore_part(p_token uuid, p_table text, p_n int, p_rows jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need_super();
  if p_table <> all (app.backup_tables() || array['_counters','_people']) then return; end if; -- a list this version no longer has
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'This is not a backup of this shop system.'; end if;
  delete from app.restore_parts where created_at < now() - interval '1 day';
  insert into app.restore_parts(token, by_, tbl, n, rows) values (p_token, auth.uid(), p_table, p_n, p_rows) on conflict (token, tbl, n) do update set rows = excluded.rows;
end $$;

/* Puts a backup back in one go: either all of it is there afterwards, or nothing changed.
   People keep the sign-in they have. Someone in the file who has no sign-in here is invited with the role they had. */
create function public.restore_finish(p_token uuid, p_parts jsonb) returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '15min' set jit = off as $$
declare
  me uuid := auth.uid(); list text[] := app.backup_tables(); t text; keys text[]; cols text; vals text; conds text; a record; c record; refs jsonb := '[]'; x jsonb;
  had bigint; put bigint; total bigint := 0; lost bigint := 0; invited int := 0; seq text; super uuid;
begin
  perform app.need_super();
  if exists (select 1 from app.restore_parts where token = p_token and by_ <> me) then raise exception 'Choose the file again.'; end if;
  for t in select jsonb_object_keys(p_parts) loop
    if t = any (list || array['_counters','_people']) and (select count(*) from app.restore_parts where token = p_token and tbl = t) <> (p_parts->>t)::int then raise exception 'Not all of the file arrived. Try again.'; end if;
  end loop;
  foreach t in array array['settings','accounts','roles','_people'] loop
    if not exists (select 1 from app.restore_parts where token = p_token and tbl = t and jsonb_array_length(rows) > 0) then raise exception 'This is not a full backup of this shop system.'; end if;
  end loop;
  select (r->>'id')::uuid into super from app.restore_parts q cross join jsonb_array_elements(q.rows) r where q.token = p_token and q.tbl = 'roles' and (r->>'is_super')::boolean limit 1;
  if super is null then raise exception 'This is not a full backup of this shop system.'; end if;

  -- who is who: the same sign-in, or else the same email
  insert into app.restore_people(token, old_id, new_id, p) select p_token, (r->>'id')::uuid, coalesce(s.id, e.id), r from app.restore_parts q cross join jsonb_array_elements(q.rows) r
    left join public.profiles s on s.id = (r->>'id')::uuid left join public.profiles e on s.id is null and lower(e.email) = lower(r->>'email') where q.token = p_token and q.tbl = '_people' on conflict do nothing;

  -- the links between the lists let go for a moment, so the order of the lists does not matter
  for c in select f.conrelid::regclass::text tbl, f.conname, pg_catalog.pg_get_constraintdef(f.oid) def, k.attname col, o.relname::text to_,
      k.attnotnull or exists (select 1 from pg_catalog.pg_constraint h where h.contype = 'c' and h.conrelid = f.conrelid and cardinality(h.conkey) > 1 and k.attnum = any (h.conkey)) must
    from pg_catalog.pg_constraint f join pg_catalog.pg_class w on w.oid = f.conrelid join pg_catalog.pg_class o on o.oid = f.confrelid join pg_catalog.pg_attribute k on k.attrelid = f.conrelid and k.attnum = f.conkey[1]
    where f.contype = 'f' and o.relnamespace = 'public'::regnamespace and (o.relname = any (list) or (o.relname = 'profiles' and w.relnamespace = 'public'::regnamespace and w.relname = any (list))) loop
    refs := refs || jsonb_build_object('tbl', c.tbl, 'name', c.conname, 'def', c.def, 'col', c.col, 'must', c.must, 'to', c.to_); execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
  create temp table was_role on commit drop as select u.id, r.name from public.profiles u join public.roles r on r.id = u.role_id;
  foreach t in array list || array['profiles'] loop execute format('alter table public.%I disable trigger user', t); end loop;
  execute 'truncate ' || (select string_agg(format('public.%I', l), ', ') from unnest(list) l) || ', app.counters';

  foreach t in array list loop
    select array_agg(k) into keys from (select jsonb_object_keys(rows->0) k from app.restore_parts where token = p_token and tbl = t and jsonb_array_length(rows) > 0 order by n limit 500) q; continue when keys is null;
    cols := ''; vals := ''; conds := '';
    for a in select k.attname col, k.attnotnull must, exists (select 1 from jsonb_array_elements(refs) z where z->>'tbl' = format('public.%I', t)::regclass::text and z->>'col' = k.attname and z->>'to' = 'profiles') person
      from pg_catalog.pg_attribute k where k.attrelid = format('public.%I', t)::regclass and k.attnum > 0 and not k.attisdropped and k.attgenerated = '' and k.attname = any (keys) order by k.attnum loop
      cols := cols || format(', %I', a.col);
      if a.person then
        vals := vals || format(', (select m.new_id from app.restore_people m where m.token = $1 and m.old_id = x.%I)', a.col);
        if a.must then conds := conds || format(' and exists (select 1 from app.restore_people m where m.token = $1 and m.old_id = x.%I and m.new_id is not null)', a.col); end if;
      else vals := vals || format(', x.%I', a.col); end if;
    end loop;
    select coalesce(sum(jsonb_array_length(rows)), 0) into had from app.restore_parts where token = p_token and tbl = t;
    execute format('insert into public.%I (%s) overriding system value select %s from app.restore_parts q cross join lateral jsonb_populate_recordset(null::public.%I, q.rows) x where q.token = $1 and q.tbl = $2%s on conflict do nothing', t, substr(cols, 3), substr(vals, 3), t, conds) using p_token, t;
    get diagnostics put = row_count; total := total + put; lost := lost + had - put;
    for a in select attname from pg_catalog.pg_attribute where attrelid = format('public.%I', t)::regclass and attidentity <> '' loop
      seq := pg_catalog.pg_get_serial_sequence(format('public.%I', t), a.attname); execute format('select pg_catalog.setval(%L, coalesce(max(%I), 0) + 1, false) from public.%I', seq, a.attname, t);
    end loop;
  end loop;
  insert into app.counters select z.* from app.restore_parts q cross join lateral jsonb_populate_recordset(null::app.counters, q.rows) z where q.token = p_token and q.tbl = '_counters' on conflict do nothing;

  -- roles and stores as they were in the file; people it does not know keep a role of the same name, or wait for one
  update public.profiles u set role_id = (m.p->>'role_id')::uuid, store_id = (m.p->>'store_id')::uuid from app.restore_people m where m.token = p_token and m.new_id = u.id;
  update public.profiles u set role_id = (select r.id from public.roles r where r.name = (select w.name from pg_temp.was_role w where w.id = u.id)) where not exists (select 1 from public.roles r where r.id = u.role_id);
  update public.profiles set status = 'pending' where role_id is null and status = 'active';
  update public.profiles set store_id = null where store_id is not null and not exists (select 1 from public.stores s where s.id = store_id);
  update public.profiles set role_id = super, status = 'active' where id = me;
  insert into public.invites(email, full_name, role_id, store_id, created_by) select lower(btrim(m.p->>'email')), coalesce(nullif(m.p->>'name', ''), m.p->>'email'), r.id, s.id, me from app.restore_people m join public.roles r on r.id = (m.p->>'role_id')::uuid left join public.stores s on s.id = (m.p->>'store_id')::uuid
    where m.token = p_token and m.new_id is null and m.p->>'status' = 'active' and m.p->>'email' like '%_@_%' on conflict (email) do nothing;
  get diagnostics invited = row_count;

  -- a line whose other half is missing goes, or loses the link when it can stand without
  loop had := 0;
    for x in select * from jsonb_array_elements(refs) loop
      execute format(case when (x->>'must')::boolean then 'delete from %1$s w where %2$I is not null and not exists (select 1 from public.%3$I o where o.id = w.%2$I)' else 'update %1$s w set %2$I = null where %2$I is not null and not exists (select 1 from public.%3$I o where o.id = w.%2$I)' end, x->>'tbl', x->>'col', x->>'to');
      get diagnostics put = row_count; if (x->>'must')::boolean then had := had + put; end if;
    end loop; exit when had = 0; lost := lost + had; total := total - had;
  end loop;
  for x in select * from jsonb_array_elements(refs) loop execute format('alter table %s add constraint %I %s', x->>'tbl', x->>'name', x->>'def'); end loop;
  foreach t in array list || array['profiles'] loop execute format('alter table public.%I enable trigger user', t); end loop;
  insert into public.activity_log(actor_id, action, entity, label) values (me, 'restore', 'settings', 'Backup put back');
  delete from app.restore_parts where token = p_token; delete from app.restore_people where token = p_token;
  return jsonb_build_object('rows', total, 'left_out', lost, 'invited', invited);
end $$;

revoke execute on all functions in schema app from public, anon;
do $$ declare f text; begin
  foreach f in array array['counter_products(uuid,uuid)','backup_start()','backup_rows(text,int,timestamptz)','restore_part(uuid,text,int,jsonb)','restore_finish(uuid,jsonb)'] loop execute format('revoke execute on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
