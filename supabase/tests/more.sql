-- Rounding, points, discount plans, numbering, mail, calls, reviews, clients, safety. Runs after flows.sql.
select t.login(t.g('admin')); set role authenticated;
-- numbering and rounding
update public.settings set round_to = 1, prefixes = '{"INV":"SAL"}', number_length = 6, number_separator = '/', loyalty_spend = 100, loyalty_value = 1;
insert into public.customers(id, name, phone) values ('00000000-0000-0000-0000-00000000c001','Point Person','9000000001');
insert into public.discount_plans(name, percent, customer_ids) values ('Regulars', 12.5, '{00000000-0000-0000-0000-00000000c001}');
select t.ok((select auto_discount from public.pos_catalog(t.g('wh'), '00000000-0000-0000-0000-00000000c001') where id = t.g('p1')) >= 12.5, 'a discount plan gives its customers the discount');
select t.ok((select auto_discount from public.pos_catalog(t.g('wh')) where id = t.g('p1')) < 12.5, 'and nobody else');
select public.adjust_stock(jsonb_build_object('product_id',t.g('p1'),'warehouse_id',t.g('wh'),'direction','addition','qty',50));
select t.s('r1', (public.create_sale(jsonb_build_object('customer_id','00000000-0000-0000-0000-00000000c001','warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',7,'unit_price',133.37)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true)),'custom','{"Gift message":"Hi"}'::jsonb))->>'id')::uuid);
select t.ok((select total = round(total) and round_off = total - gross + item_discount - tax from public.sales where id = t.g('r1')), 'the total is rounded and the difference is kept');
select t.ok((select number ~ '^SAL/[0-9]{6}$' from public.sales where id = t.g('r1')), 'numbers follow the settings');
select t.ok((select custom->>'Gift message' from public.sales where id = t.g('r1')) = 'Hi', 'extra fields are kept');
select t.ok((select points from public.v_customers where id = '00000000-0000-0000-0000-00000000c001') = (select floor(total/100) from public.sales where id = t.g('r1')), 'points are earned');
select t.fails($$select public.create_sale(jsonb_build_object('customer_id','00000000-0000-0000-0000-00000000c001','warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('points',true,'settle',true))))$$, 'does not have enough points', 'points cannot be overspent');
select t.s('r2', (public.create_sale(jsonb_build_object('customer_id','00000000-0000-0000-0000-00000000c001','warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('points',true,'amount',5),jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.ok((select sum(points) from public.loyalty_entries where note like 'Used%') = -5 and (select paid = total from public.sales where id = t.g('r2')), 'points pay part of a bill');
select public.void_sale(t.g('r2'), 'test'); select t.ok((select sum(points) from public.loyalty_entries where sale_id = t.g('r2')) = 0, 'a void gives points back and takes earned ones away');
select public.return_sale(jsonb_build_object('sale_id',t.g('r1'),'account_id',t.g('cash'),'items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',qty)) from public.sale_items where sale_id = t.g('r1'))));
select t.ok((select returned = total and paid = 0 from public.sales where id = t.g('r1')) and (select points from public.v_customers where id = '00000000-0000-0000-0000-00000000c001') = 0, 'a full return gives back every rupee and every point');
reset role; select t.books(); set role authenticated;
select t.fails($$update public.settings set prefixes = '{"INV":"sal-1"}'$$, 'prefix can have', 'odd prefixes are refused');
select t.fails($$update public.settings set prefixes = '{"EXP":"INC"}'$$, 'different prefixes', 'two kinds in one list cannot share a prefix');
select t.fails($$update public.settings set shop_enabled = true, shop_cod = false$$, 'one way to pay', 'the shop needs a way to pay');
update public.settings set round_to = 0, loyalty_spend = 0, prefixes = '{}', number_length = 5, number_separator = '-', shop_enabled = true;
-- warranty
select t.ok((select count(*) from public.warranties) = 2, 'warranties exist'); select public.save_product((select to_jsonb(p) - 'custom' || jsonb_build_object('warranty_id', (select id from public.warranties where name = '1 year')) from public.products p where id = t.g('p1')));
select t.s('w1', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.ok((select warranty_until = (app.today() + interval '1 year')::date and state = 'active' from public.v_warranty_items where sale_id = t.g('w1')), 'a sold item carries its warranty');
-- mail
select t.s('m1', public.save_mail(jsonb_build_object('subject','Draft','body','x'))); select t.ok((select count(*) from public.v_mail where place = 'draft') = 1, 'a draft is saved');
select t.fails(format('select public.save_mail(%L)', jsonb_build_object('id',t.g('m1'),'send',true)), 'Choose who', 'mail needs someone to go to');
select public.save_mail(jsonb_build_object('id',t.g('m1'),'subject','Stock count','body','Friday 6 PM','send',true,'to_ids',jsonb_build_array(t.g('cashier'))));
select t.ok((select string_agg(place, ',') from public.v_mail) = 'sent', 'the sender keeps it under sent');
select t.fails(format('select public.save_mail(%L)', jsonb_build_object('id',t.g('m1'),'subject','changed')), 'already been sent', 'sent mail cannot change');
select t.login(t.g('cashier')); select t.ok((select count(*) from public.v_mail where place = 'inbox' and not read and subject = 'Stock count') = 1, 'the other person gets it');
update public.mail_boxes set read = true, starred = true, trashed = true; select t.ok((select place from public.v_mail) = 'trash', 'and can bin it');
select t.login(t.g('manager')); select t.ok((select count(*) from public.v_mail) = 0 and (select count(*) from public.mails) = 0, 'nobody else can read it');
-- calls
select t.s('k1', public.start_call(t.g('cashier'), 'audio'));
select t.login(t.g('admin')); select t.ok((select count(*) from public.calls) = 0, 'other people do not see a call'); select t.fails(format('select public.set_call(%L, ''answered'')', t.g('k1')), 'over', 'or answer it');
select t.login(t.g('cashier')); select public.set_call(t.g('k1'), 'answered'); select public.set_call(t.g('k1'), 'ended'); select t.ok((select status = 'ended' and direction = 'in' from public.v_calls), 'a call is answered and ended');
select t.fails('select public.start_call(auth.uid(), ''audio'')', '', 'nobody calls themselves');
-- the client register is for admins
select t.ok((select count(*) from public.packages) = 0, 'staff do not see packages'); select t.fails('select public.client_dashboard()', 'permission', 'or the client dashboard'); select t.fails($$insert into public.companies(name) values ('x')$$, 'row-level security', 'or add companies');
select t.login(t.g('admin')); insert into public.packages(id, name, price_month, price_year) values ('00000000-0000-0000-0000-00000000a001','Starter',500,5000); insert into public.companies(id, name) values ('00000000-0000-0000-0000-00000000a002','Acme');
insert into public.subscriptions(id, company_id, package_id, amount, starts_on, ends_on) values ('00000000-0000-0000-0000-00000000a003','00000000-0000-0000-0000-00000000a002','00000000-0000-0000-0000-00000000a001',5000,app.today()-364,app.today());
select public.take_client_payment('{"subscription_id":"00000000-0000-0000-0000-00000000a003","amount":3000}'); select t.fails($$select public.take_client_payment('{"subscription_id":"00000000-0000-0000-0000-00000000a003","amount":3000}')$$, 'Only 2000', 'a client cannot be overcharged');
select public.renew_subscription('00000000-0000-0000-0000-00000000a003'); select t.ok((select starts_on = app.today()+1 and ends_on = (app.today()+1+interval '1 year')::date-1 and state = 'upcoming' from public.v_subscriptions where id <> '00000000-0000-0000-0000-00000000a003'), 'a renewal starts the day after');
select t.fails($$select public.renew_subscription('00000000-0000-0000-0000-00000000a003')$$, 'later subscription', 'and is made once'); select t.ok((public.client_dashboard()->>'earned')::numeric = 3000, 'the client dashboard adds up');
-- dashboard, prefs, limits
insert into public.sales_targets(store_id, month, amount) select id, date_trunc('month', app.today())::date, 1000 from public.stores limit 1; select t.ok(jsonb_array_length(public.sales_board()->'hours') = 24 and (public.sales_board()->'stores'->0->>'target')::numeric = 1000, 'the sales dashboard has hours and targets');
select public.save_my_prefs('{"low_stock":false}'); select t.ok((public.my_access()->'prefs'->>'low_stock') = 'false', 'my choices are kept'); select public.my_sessions(); select public.storage_used();
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', false); select t.fails($$insert into public.banned_ips(address) values ('203.0.113.0/24')$$, 'lock you out', 'nobody blocks themselves');
insert into public.banned_ips(address) values ('198.51.100.9'); select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.9"}', false); select t.ok((select count(*) from public.products) = 0, 'a blocked address sees nothing'); select set_config('request.headers', '', false); delete from public.banned_ips;
update public.settings set maintenance = true; select t.ok((select count(*) from public.products) > 0, 'maintenance lets the admin in'); select t.login(t.g('manager')); select t.ok((select count(*) from public.products) = 0, 'and nobody else'); select t.login(t.g('admin')); update public.settings set maintenance = false, signup_open = false;
reset role; select t.fails($$insert into auth.users(email) values ('late@example.com')$$, 'accounts are closed', 'sign-up can be closed'); update public.settings set signup_open = true;
insert into auth.mfa_factors(user_id, status) values (t.g('admin'), 'verified'); set role authenticated; select t.ok((select count(*) from public.products) = 0, 'two-step sign-in is asked for'); select set_config('request.jwt.claims', '{"aal":"aal2"}', false); select t.ok((select count(*) from public.products) > 0, 'and then lets them in'); reset role; delete from auth.mfa_factors; select set_config('request.jwt.claims', '', false);
-- visitors
select t.login(null); set role anon; select t.s('x', null) where false;
do $$ declare p uuid; begin select (public.shop_catalog()->0->>'id')::uuid into p; perform public.add_review(p, 'Web Visitor', 5, 'Good'); if jsonb_array_length(public.shop_reviews(p)) <> 0 then raise exception 'FAILED: unread review shown'; end if; end $$;
select t.fails('select * from public.product_reviews', 'permission denied', 'visitors only see approved reviews'); select t.fails('select * from public.companies', 'permission denied', 'or clients'); select t.ok(public.public_packages() = '[]', 'prices are hidden until switched on');
reset role; update public.product_reviews set status = 'approved'; set role anon; select t.ok((public.shop_reviews()->0->>'reviews')::int = 1, 'approved reviews show'); reset role; select t.books();

-- the figures above the lists
do $$ begin perform set_config('request.jwt.claim.sub', (select u.id::text from public.profiles u join public.roles r on r.id = u.role_id where r.permissions @> array['*'] and u.status = 'active' limit 1), false); end $$; set role authenticated;
do $$ declare n text; j jsonb; begin foreach n in array array['sales','purchases','orders','quotations','users','suppliers','deliveries','online','sale_returns','purchase_returns','coupons','gift_cards','stock','leaves','warranties','expense','income'] loop j := public.page_stats(n); if jsonb_array_length(j) <> 4 or exists (select 1 from jsonb_array_elements(j) x where x->>'value' is null) then raise exception 'FAILED: figures for %', n; end if; end loop; end $$;
select t.ok((public.page_stats('sales')->1->>'value')::numeric = (select sum(total - returned) from public.sales where status <> 'void' and sale_date >= date_trunc('month', app.today())::date), 'the month figure matches the sales');
select t.ok(jsonb_array_length(public.sales_by_day(14)) = 14, 'fourteen days'); reset role;
