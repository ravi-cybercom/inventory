-- Inventory POS: starting data, row rules, grants
insert into public.roles(name, description, permissions, created_at) values
 ('Admin','Full access to everything','{*}', now()),
 ('Manager','Runs the store: stock, sales, staff and reports','{dashboard.view,pos.use,products.view,products.manage,stock.view,stock.manage,sales.view,sales.manage,sales.refund,sales.discount,purchases.view,purchases.manage,promo.view,promo.manage,people.view,people.manage,finance.view,hr.view,hr.manage,reports.view,activity.view}', now() + interval '1 ms'),
 ('Supervisor','Approves refunds and discounts','{dashboard.view,pos.use,products.view,stock.view,sales.view,sales.manage,sales.refund,sales.discount,promo.view,people.view,people.manage,reports.view}', now() + interval '2 ms'),
 ('Cashier','Sells at the counter and takes payments','{pos.use}', now() + interval '3 ms'),
 ('Salesman','Makes quotations and sales','{products.view,sales.view,sales.manage,people.view,people.manage}', now() + interval '4 ms'),
 ('Store keeper','Receives purchases and looks after stock','{products.view,products.manage,stock.view,stock.manage,purchases.view,purchases.manage,people.view}', now() + interval '5 ms'),
 ('Accountant','Expenses, payments and financial reports','{dashboard.view,sales.view,purchases.view,people.view,finance.view,finance.manage,reports.view}', now() + interval '6 ms'),
 ('HR','Employees, attendance, leave and salaries','{hr.view,hr.manage}', now() + interval '7 ms'),
 ('Delivery staff','Sees and updates the deliveries given to them','{delivery.view}', now() + interval '8 ms'),
 ('Auditor','Can look at everything but change nothing','{dashboard.view,products.view,stock.view,sales.view,purchases.view,promo.view,people.view,finance.view,reports.view,activity.view}', now() + interval '9 ms');

insert into public.accounts(code, name, type, money_kind, system_key) values
 ('1001','Cash','asset','cash',null), ('1002','Bank','asset','bank',null), ('1003','UPI','asset','upi',null), ('1004','Card','asset','card',null),
 ('1010','Customer dues','asset',null,'receivable'), ('1020','Stock','asset',null,'inventory'),
 ('2001','Supplier dues','liability',null,'payable'), ('2002','Tax payable','liability',null,'tax'), ('2003','Gift card balances','liability',null,'gift_cards'), ('2004','Payroll deductions due','liability',null,'payroll_due'),
 ('3001','Owner''s capital','equity',null,'capital'),
 ('4001','Sales','income',null,'sales'), ('4002','Sales returns','income',null,'sales_returns'), ('4003','Stock gains and losses','income',null,'stock_adjust'),
 ('4004','Rounding','income',null,'rounding'), ('4010','Other income','income',null,null), ('4011','Interest','income',null,null),
 ('5001','Cost of goods sold','expense',null,'cogs'), ('5002','Salaries','expense',null,'salaries'),
 ('5003','Loyalty rewards','expense',null,'loyalty'), ('5010','Rent','expense',null,null), ('5011','Electricity and utilities','expense',null,null), ('5012','Transport','expense',null,null), ('5013','Marketing','expense',null,null), ('5014','Office supplies','expense',null,null), ('5015','Other expenses','expense',null,null);
create trigger account_insert before insert on public.accounts for each row execute function app.on_account_insert();

insert into public.warehouses(name) values ('Main warehouse');
insert into public.settings(id, default_warehouse_id) select 1, id from public.warehouses;
insert into public.stores(name, warehouse_id) select 'Main store', id from public.warehouses;
insert into public.taxes(name, rate) values ('No tax', 0), ('GST 5%', 5), ('GST 18%', 18), ('GST 40%', 40);
insert into public.units(name, short_name, allow_decimal) values ('Piece','pc',false), ('Box','box',false), ('Pack','pack',false), ('Dozen','dz',false), ('Kilogram','kg',true), ('Gram','g',true), ('Litre','L',true), ('Metre','m',true);
insert into public.attributes(name, options) values ('Size','{S,M,L,XL}'), ('Colour','{Black,White,Blue,Red}');
insert into public.warranties(name, duration, period, description) values ('6 months',6,'months','Repair or replacement for faults'), ('1 year',1,'years','Repair or replacement for faults');
insert into public.leave_types(name, days_per_year, paid) values ('Casual leave',12,true), ('Sick leave',7,true), ('Unpaid leave',0,false);
insert into public.shifts(name, starts_at, ends_at) values ('General','09:00','18:00');

-- ---------- row rules ----------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t.tablename); end loop;
  -- table, who can read, who can add/change/delete directly ('-' = only through the functions)
  for t in select * from (values
    ('settings','@','settings.manage'), ('warehouses','@','settings.manage'), ('stores','@','settings.manage'), ('taxes','@','settings.manage'),
    ('units','@','products.manage'), ('brands','@','products.manage'), ('categories','@','products.manage'), ('attributes','@','products.manage'), ('warranties','@','products.manage'), ('currencies','@','settings.manage'), ('custom_fields','@','settings.manage'), ('banned_ips','settings.manage','settings.manage'), ('sales_targets','dashboard.view reports.view settings.manage','settings.manage'), ('discount_plans','promo.view','promo.manage'), ('loyalty_entries','people.view pos.use sales.view','-'),
    ('products','products.view stock.view sales.manage purchases.view','-'), ('stock_levels','products.view stock.view purchases.view','-'), ('stock_movements','stock.view','-'),
    ('stock_adjustments','stock.view','-'), ('stock_transfers','stock.view','-'), ('stock_transfer_items','stock.view','-'),
    ('discounts','promo.view','promo.manage'), ('coupons','promo.view','promo.manage'), ('coupon_uses','promo.view','-'), ('gift_cards','promo.view','-'),
    ('customers','people.view pos.use sales.view delivery.view','people.manage'), ('suppliers','people.view purchases.view','people.manage'),
    ('quotations','sales.view','-'), ('sale_returns','sales.view','-'), ('sale_return_items','sales.view','-'),
    ('purchases','purchases.view finance.view','-'), ('purchase_items','purchases.view finance.view','-'), ('purchase_returns','purchases.view','-'), ('purchase_return_items','purchases.view','-'),
    ('journal_entries','finance.view','-'), ('journal_lines','finance.view','-'), ('finance_entries','finance.view','-'), ('money_transfers','finance.view','-'),
    ('departments','@','hr.manage'), ('designations','@','hr.manage'), ('shifts','@','hr.manage'), ('leave_types','@','hr.manage'), ('holidays','@','hr.manage'),
    ('activity_log','activity.view','-')) as x(tab, rd, wr)
  loop
    execute format('create policy "read" on public.%I for select to authenticated using (%s)', t.tab,
      case when t.rd = '@' then '(select app.is_active())' else (select string_agg(format('(select app.has_perm(%L))', p), ' or ') from unnest(string_to_array(t.rd, ' ')) p) end);
    if t.wr <> '-' then
      execute format('create policy "add" on public.%I for insert to authenticated with check ((select app.has_perm(%L)))', t.tab, t.wr);
      execute format('create policy "change" on public.%I for update to authenticated using ((select app.has_perm(%L))) with check ((select app.has_perm(%L)))', t.tab, t.wr, t.wr);
      execute format('create policy "remove" on public.%I for delete to authenticated using ((select app.has_perm(%L)))', t.tab, t.wr);
    end if;
  end loop;
end $$;
create policy "add at counter" on public.customers for insert to authenticated with check ((select app.has_perm('pos.use')));

create policy "read" on public.accounts for select to authenticated using ((select app.has_perm('finance.view')) or (money_kind is not null and (select app.is_active())));
create policy "add" on public.accounts for insert to authenticated with check ((select app.has_perm('finance.manage')));
create policy "change" on public.accounts for update to authenticated using ((select app.has_perm('finance.manage'))) with check ((select app.has_perm('finance.manage')));
create policy "remove" on public.accounts for delete to authenticated using ((select app.has_perm('finance.manage')));

-- people who only use the counter see their own sales; delivery staff see what is given to them
create function app.can_see_sale(s uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_perm('sales.view') or exists (select 1 from public.sales x where x.id = s and app.is_active() and ((x.created_by = auth.uid()) or x.delivery_staff_id = auth.uid()));
$$;
create policy "read" on public.sales for select to authenticated using ((select app.has_perm('sales.view')) or ((select app.is_active()) and (created_by = (select auth.uid()) or delivery_staff_id = (select auth.uid()))));
create policy "read" on public.sale_items for select to authenticated using ((select app.has_perm('sales.view')) or app.can_see_sale(sale_id));
create policy "read" on public.payments for select to authenticated using ((select app.has_perm('finance.view')) or (sale_id is not null and app.can_see_sale(sale_id)) or (purchase_id is not null and (select app.has_perm('purchases.view'))));
create policy "own" on public.held_orders for all to authenticated using (created_by = (select auth.uid()) and (select app.has_perm('pos.use'))) with check (created_by = (select auth.uid()) and (select app.has_perm('pos.use')));

create policy "read" on public.roles for select to authenticated using ((select app.is_active()));
create policy "admin adds" on public.roles for insert to authenticated with check ((select app.has_perm('*')));
create policy "admin changes" on public.roles for update to authenticated using ((select app.has_perm('*'))) with check ((select app.has_perm('*')));
create policy "admin removes" on public.roles for delete to authenticated using ((select app.has_perm('*')));
create policy "read" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select app.is_active()));

create policy "read" on public.employees for select to authenticated using ((select app.has_perm('hr.view')) or (user_id = (select auth.uid()) and (select app.is_active())));
create policy "add" on public.employees for insert to authenticated with check ((select app.has_perm('hr.manage')));
create policy "change" on public.employees for update to authenticated using ((select app.has_perm('hr.manage'))) with check ((select app.has_perm('hr.manage')));
create policy "remove" on public.employees for delete to authenticated using ((select app.has_perm('hr.manage')));
create function app.my_employee() returns uuid language sql stable security definer set search_path = '' as $$ select id from public.employees where user_id = auth.uid() and app.is_active() $$;
create policy "read" on public.attendance for select to authenticated using ((select app.has_perm('hr.view')) or employee_id = (select app.my_employee()));
create policy "add" on public.attendance for insert to authenticated with check ((select app.has_perm('hr.manage')));
create policy "change" on public.attendance for update to authenticated using ((select app.has_perm('hr.manage'))) with check ((select app.has_perm('hr.manage')));
create policy "remove" on public.attendance for delete to authenticated using ((select app.has_perm('hr.manage')));
create policy "read" on public.leaves for select to authenticated using ((select app.has_perm('hr.view')) or employee_id = (select app.my_employee()));
create policy "add" on public.leaves for insert to authenticated with check ((select app.has_perm('hr.manage')) and status = 'pending');
create policy "remove" on public.leaves for delete to authenticated using (status = 'pending' and ((select app.has_perm('hr.manage')) or employee_id = (select app.my_employee())));
create policy "read" on public.payroll for select to authenticated using ((select app.has_perm('hr.view')) or (status = 'paid' and employee_id = (select app.my_employee())));
create policy "remove" on public.payroll for delete to authenticated using (status = 'pending' and (select app.has_perm('hr.manage')));

create policy "own" on public.todos for all to authenticated using (user_id = (select auth.uid()) and (select app.is_active())) with check (user_id = (select auth.uid()) and (select app.is_active()));
create policy "own" on public.notes for all to authenticated using (user_id = (select auth.uid()) and (select app.is_active())) with check (user_id = (select auth.uid()) and (select app.is_active()));
create policy "read" on public.calendar_events for select to authenticated using ((select app.is_active()));
create policy "own add" on public.calendar_events for insert to authenticated with check (created_by = (select auth.uid()) and (select app.is_active()));
create policy "own change" on public.calendar_events for update to authenticated using (created_by = (select auth.uid()) and (select app.is_active())) with check (created_by = (select auth.uid()));
create policy "own remove" on public.calendar_events for delete to authenticated using (created_by = (select auth.uid()) and (select app.is_active()));
create policy "read" on public.chat_messages for select to authenticated using ((select app.is_active()) and (recipient_id is null or recipient_id = (select auth.uid()) or sender_id = (select auth.uid())));
create policy "send" on public.chat_messages for insert to authenticated with check (sender_id = (select auth.uid()) and (select app.is_active()));

-- ---------- grants: nothing for visitors who are not signed in ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
revoke all on all tables in schema app from public, anon, authenticated;
grant usage on schema public, app to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
-- what an item cost the shop is only shown inside reports
revoke select on public.sale_items from authenticated;
grant select (id, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, returned_qty, warranty_until) on public.sale_items to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.pos_catalog(uuid, uuid) from public;
grant execute on function app.has_perm(text), app.is_active(), app.can_see_sale(uuid), app.my_employee(), app.today() to authenticated;
grant all on all tables in schema public to service_role;

-- ---------- product pictures ----------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('product-images','product-images', true, 5242880, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
create policy "product pictures add" on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and (select app.has_perm('products.manage')));
create policy "product pictures remove" on storage.objects for delete to authenticated using (bucket_id = 'product-images' and (select app.has_perm('products.manage')));
create policy "product pictures list" on storage.objects for select to authenticated using (bucket_id = 'product-images' and (select app.is_active()));

-- live chat
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.chat_messages; end if;
end $$;
