-- Galleries, delivery charges, unpaid bills, refund requests, visits and the new reports. Runs after flows.sql and more.sql.
set role authenticated; select t.login(t.g('admin'));
create temp table n(k text primary key, v numeric); grant all on n to anon;
-- delivery charge goes into the total, the ledger and stays when goods come back
select t.s('x1', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'customer_id',t.g('ravi'),'shipping',50,'delivery',true,'delivery_address','5 Garden Street','items',jsonb_build_array(jsonb_build_object('product_id',t.g('p2'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.ok((select total = 94 and shipping = 50 and paid = 94 and store_id = (select id from public.stores where is_default) from public.sales where id = t.g('x1')), 'the delivery charge is part of the total');
select t.ok((select -balance from public.v_accounts where system_key = 'delivery') = 50, 'and is its own income in the books'); select t.books();
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('warehouse_id',t.g('wh'),'shipping',-5,'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p2'),'qty',1)))), 'negative', 'no negative delivery charge');
select public.set_delivery(t.g('x1'), 'packed', t.g('manager'), '5 Garden Street', 'City Couriers', 'CC-77'); select public.set_delivery(t.g('x1'), 'shipped', t.g('manager'), '5 Garden Street', 'City Couriers', 'CC-77');
select t.ok((select array_agg(status order by created_at, status) @> '{pending,packed,shipped}' and count(*) = 3 from public.v_delivery_events where sale_id = t.g('x1')), 'each delivery step is kept with its time');
select t.ok((select tracking_no = 'CC-77' from public.v_sales where id = t.g('x1')), 'tracking number');
-- a cashier asks, a manager decides
select t.login(t.g('cashier'));
select t.s('x2', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p2'),'qty',2)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.fails(format('select public.request_refund(%L)', jsonb_build_object('sale_id',t.g('x2'),'items','[]'::jsonb)), 'Say why', 'a refund request needs a reason');
select public.request_refund(jsonb_build_object('sale_id',t.g('x2'),'reason','Torn bag','items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',1)) from public.sale_items where sale_id = t.g('x2'))));
select t.fails(format('select public.request_refund(%L)', jsonb_build_object('sale_id',t.g('x2'),'reason','Again','items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',1)) from public.sale_items where sale_id = t.g('x2')))), 'already waiting', 'one open request for each sale');
select t.fails(format('select public.request_refund(%L)', jsonb_build_object('sale_id',t.g('x1'),'reason','Not mine','items','[]'::jsonb)), 'not open', 'nobody asks for a refund on a sale they cannot see');
select t.fails(format('select public.decide_refund(%L, true, %L)', (select id from public.refund_requests), t.g('cash')), 'permission', 'a cashier cannot approve a refund');
select t.login(t.g('manager'));
select t.fails(format('select public.decide_refund(%L, true)', (select id from public.refund_requests where sale_id = t.g('x2'))), 'account', 'approving needs an account to pay from');
select public.decide_refund((select id from public.refund_requests where sale_id = t.g('x2')), true, t.g('cash'));
select t.ok((select status = 'approved' and return_id is not null and amount = 55 from public.refund_requests where sale_id = t.g('x2')), 'approved, and the return is made');
select t.ok((select returned = 55 and paid = 55 from public.sales where id = t.g('x2')), 'the money went back once');
select t.fails(format('select public.decide_refund(%L, false)', (select id from public.refund_requests where sale_id = t.g('x2'))), 'already', 'a request is decided once');
select t.login(t.g('admin')); select t.books();
-- a bill that is paid later
insert into n select 'cash', balance from public.v_accounts where id = t.g('cash');
select t.s('bill', public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Rent'),'amount',900,'paid',false,'entry_date',app.today() - 3,'payee','Landlord')));
select t.ok((select state = 'unpaid' and account_name is null from public.v_entries where id = t.g('bill')) and (select balance from public.v_accounts where id = t.g('cash')) = (select v from n where k = 'cash'), 'an unpaid bill leaves the cash alone');
select t.ok((select -balance from public.v_accounts where system_key = 'bills') = 900, 'and is owed in the books'); select t.books();
select t.fails($$select public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Rent'),'amount',5))$$, 'Choose an account', 'a paid expense needs an account');
select public.pay_entry(t.g('bill'), t.g('cash')); select t.fails(format('select public.pay_entry(%L, %L)', t.g('bill'), t.g('cash')), 'already', 'a bill is paid once');
select t.ok((select -balance from public.v_accounts where system_key = 'bills') = 0 and (select balance from public.v_accounts where id = t.g('cash')) = (select v - 900 from n where k = 'cash'), 'paying it clears the bill from cash');
select public.save_entry((select jsonb_build_object('id',id,'kind',kind,'category_id',category_id,'account_id',account_id,'amount',800,'entry_date',entry_date,'paid',true) from public.finance_entries where id = t.g('bill')));
select t.ok((select -balance from public.v_accounts where system_key = 'bills') = 0 and (select balance from public.v_accounts where id = t.g('cash')) = (select v - 800 from n where k = 'cash') and (select paid_on = app.today() from public.finance_entries where id = t.g('bill')), 'changing it keeps the day it was paid');
select public.delete_entry(t.g('bill')); select t.ok((select balance from public.v_accounts where id = t.g('cash')) = (select v from n where k = 'cash'), 'deleting it puts everything back');
select t.s('inc', public.save_entry(jsonb_build_object('kind','income','category_id',(select id from public.accounts where name='Interest'),'amount',70,'paid',false))); select t.ok((select balance from public.v_accounts where system_key = 'income_due') = 70, 'income still to come'); select public.pay_entry(t.g('inc'), t.g('bank')); select t.ok((select balance from public.v_accounts where system_key = 'income_due') = 0, 'and received'); select t.books();
-- pictures, days off, default store
select public.save_product((select to_jsonb(p) || '{"images":["https://x.test/a.png","javascript:alert(1)","https://x.test/b.png"]}' from public.products p where id = t.g('p2')));
select t.ok((select images = '{https://x.test/a.png,https://x.test/b.png}' from public.v_products where id = t.g('p2')), 'only web pictures are kept');
select public.save_product((select to_jsonb(p) - 'images' from public.products p where id = t.g('p2'))); select t.ok((select cardinality(images) = 2 from public.products where id = t.g('p2')), 'saving without pictures leaves them');
insert into public.stores(name, is_default) values ('Second store', true); select t.ok((select count(*) = 1 and min(name) = 'Second store' from public.stores where is_default), 'one usual store at a time');
insert into public.shifts(name, starts_at, ends_at, week_off) values ('Six days','09:00','18:00','{7}'); insert into public.employees(code, name, shift_id) select 'WO1','Off on Sunday', id from public.shifts where name = 'Six days';
insert into public.leaves(employee_id, leave_type_id, from_date, to_date) select e.id, l.id, '2026-11-02', '2026-11-08' from public.employees e, public.leave_types l where e.code = 'WO1' and l.name = 'Casual leave';
select public.decide_leave((select l.id from public.leaves l join public.employees e on e.id = l.employee_id where e.code = 'WO1'), 'approved'); select t.ok((select count(*) from public.attendance a join public.employees e on e.id = a.employee_id where e.code = 'WO1') = 6, 'a day off in the shift is not leave');
-- chat, follow, share, comments, notes
insert into public.chat_messages(body, recipient_id) values ('Stock is in', t.g('manager')), ('Please check', t.g('manager')); select t.login(t.g('manager'));
select t.ok((select (x->>'unread')::int = 2 and x->>'body' = 'Please check' from jsonb_array_elements(public.chat_list()) x where x->>'other_id' = t.g('admin')::text), 'two unread messages'); select public.read_chat(t.g('admin'), (select max(id) from public.chat_messages)); select t.ok((select (x->>'unread')::int = 0 from jsonb_array_elements(public.chat_list()) x where x->>'other_id' = t.g('admin')::text), 'read'); select t.ok((select count(*) from public.chat_reads) = 1, 'only your own reading is visible');
insert into public.feed_posts(body) values ('New stock #sale'); insert into public.feed_follows(follows_id) values (t.g('admin')); select t.login(t.g('admin')); insert into public.feed_posts(body, shared_id) select 'Look', id from public.feed_posts where body = 'New stock #sale'; select t.ok((select shares = 1 from public.v_feed where body = 'New stock #sale') and (select shared_body = 'New stock #sale' from public.v_feed where body = 'Look'), 'shared posts'); select t.ok((select count(*) from public.feed_follows) = 0, 'who you follow is yours alone');
insert into public.customer_notes(customer_id, body) values (t.g('ravi'), 'Prefers mornings'); select t.login(t.g('cashier')); select t.ok((select count(*) from public.customer_notes) = 0, 'a cashier does not see customer notes'); select t.fails(format('insert into public.customer_notes(customer_id, body) values (%L, ''x'')', t.g('ravi')), 'policy', 'or add them'); select t.ok((select count(*) from public.search_terms) = 0, 'or what visitors look for');
select t.fails('select public.dashboard_more(current_date, current_date, 2026)', 'permission', 'a cashier has no dashboard'); select t.fails($$select public.report_more('invoices', current_date, current_date)$$, 'permission', 'or reports');
-- visitors
reset role; update public.settings set shop_enabled = true; set role anon; select t.login(null);
select public.saw_product(t.g('p2')), public.saw_product(t.g('p2')), public.looked_for('  Basmati   RICE '), public.looked_for('call 9876543210'), public.looked_for('x'); select t.fails('select * from public.product_views', 'permission', 'visitors cannot read the counts');
select t.ok((select x->>'brand' is null and jsonb_array_length(x->'images') = 2 and x ? 'added' from jsonb_array_elements(public.shop_catalog()) x where x->>'id' = t.g('p2')::text), 'the shop shows the gallery'); select t.ok(jsonb_array_length(public.site_info()->'delivery_options') = 2, 'ways to deliver');
reset role; insert into public.delivery_options(name, price, free_from) values ('Express', 40, 500); update public.settings set shop_cod = true; set role anon;
select public.place_order(jsonb_build_object('name','Web Two','phone','9000000002','address','7 Lake Road','delivery_id',(select x->>'id' from jsonb_array_elements(public.site_info()->'delivery_options') x where x->>'name' = 'Express'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p2'),'qty',1))));
select t.fails(format('select public.place_order(%L)', jsonb_build_object('name','Web Two','phone','9000000002','address','7 Lake Road','delivery_id',gen_random_uuid(),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p2'),'qty',1)))), 'how you will get', 'a made up way to deliver');
set role authenticated; select t.login(t.g('admin'));
select t.ok((select shipping = 40 and delivery_name = 'Express' and total = (items->0->>'total')::numeric + 40 from public.online_orders where name = 'Web Two'), 'the visitor pays for delivery');
select t.ok((public.dashboard_more(app.today() - 6, app.today(), extract(year from app.today())::int)->>'views')::int = 2 and public.dashboard_more(app.today() - 6, app.today(), extract(year from app.today())::int)->'searches' = '[{"n": 1, "term": "basmati rice"}]', 'views and searches reach the dashboard');
select t.ok(jsonb_array_length(public.dashboard_more(app.today(), app.today(), 2024)->'year') = 12, 'any year'); select t.ok((select (x->>'views')::int = 2 from jsonb_array_elements(public.report_more('performance', app.today() - 6, app.today())) x where x->>'id' = t.g('p2')::text), 'product performance'); select t.ok(jsonb_array_length(public.report_more('invoices', app.today() - 60, app.today())) > 0 and public.report_more('leaders', app.today() - 60, app.today()) ? 'staff', 'invoice report and leaders');
select t.ok((select bool_and(jsonb_array_length(public.page_stats_more(p)) = 4) from unnest('{warehouses,stores,departments,shifts,refunds,transfers,accounts,money_transfers,payroll,country,state,city,discounts,adjustments}'::text[]) p), 'figures above the lists'); select t.books();
reset role;
