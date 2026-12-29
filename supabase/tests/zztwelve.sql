-- Day-end cash, GST, credit limits, offline sales, buying suggestions, batches, stock counts, combo packs, group prices and shop alerts (011).
reset role; set role authenticated; select t.login(t.g('admin'));
select public.set_user(t.g('cashier'), (select id from public.roles where name = 'Cashier'), 'active', null);
create function pg_temp.stock(p uuid) returns numeric language sql as $$ select stock from public.v_products where id = p $$;
create function pg_temp.sell(p uuid, q numeric, c uuid default null, paid boolean default true, more jsonb default '{}') returns uuid language sql as $$
  select (public.create_sale(jsonb_build_object('warehouse_id', t.g('wh'), 'customer_id', c, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', q)), 'payments', case when paid then jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'settle', true)) else '[]' end) || more)->>'id')::uuid $$;
update public.settings set tax_number = '24ABCDE1234F1Z5', allow_negative_stock = false, round_to = 0;

-- combo packs
select t.s('tea', public.save_product('{"name":"Tea box","cost_price":80,"sell_price":120,"opening_stock":10,"hsn_code":"0902"}'));
select t.s('mug', public.save_product('{"name":"Mug","cost_price":50.5,"sell_price":99,"opening_stock":7}'));
select t.s('gift', public.save_product(jsonb_build_object('name','Tea gift','sell_price',300,'hsn_code','0902','tax_id',(select id from public.taxes where rate=18),'combo',jsonb_build_array(jsonb_build_object('product_id',t.g('tea'),'qty',1),jsonb_build_object('product_id',t.g('mug'),'qty',2)))));
select t.ok((select stock = 3 and cost_price = 181 and is_combo and not low_stock from public.v_products where id = t.g('gift')), 'a combo pack has as much stock as its items allow, and costs what they cost');
select t.fails(format('select public.save_product(%L)', jsonb_build_object('name','Double','combo',jsonb_build_array(jsonb_build_object('product_id',t.g('gift'),'qty',1)))), 'inside another', 'no combo in a combo');
select t.fails($$select public.save_product('{"name":"Empty","combo":[]}')$$, 'Add the products', 'a combo needs items');
select t.fails(format('select public.save_product(%L)', jsonb_build_object('name','Half','combo',jsonb_build_array(jsonb_build_object('product_id',t.g('mug'),'qty',0.5)))), 'quantities', 'no half mugs in a combo');
select t.fails(format('select public.adjust_stock(%L)', jsonb_build_object('product_id',t.g('gift'),'warehouse_id',t.g('wh'),'direction','addition','qty',1)), 'combo pack', 'a combo has no stock of its own');
select t.s('cs', pg_temp.sell(t.g('gift'), 2));
select t.ok(pg_temp.stock(t.g('tea')) = 8 and pg_temp.stock(t.g('mug')) = 3 and pg_temp.stock(t.g('gift')) = 1, 'selling a combo takes its items');
select t.fails(format('select pg_temp.sell(%L, 2)', t.g('gift')), 'Not enough stock of Mug', 'a combo cannot be oversold');
select t.books();
-- the combo changes afterwards; the return still gives back what was sold
select public.save_product(jsonb_build_object('id',t.g('gift'),'name','Tea gift','sell_price',300,'hsn_code','0902','tax_id',(select id from public.taxes where rate=18),'combo',jsonb_build_array(jsonb_build_object('product_id',t.g('tea'),'qty',1))));
select public.return_sale(jsonb_build_object('sale_id', t.g('cs'), 'account_id', t.g('cash'), 'items', (select jsonb_agg(jsonb_build_object('sale_item_id', id, 'qty', 1)) from public.sale_items where sale_id = t.g('cs'))));
select t.ok(pg_temp.stock(t.g('tea')) = 9 and pg_temp.stock(t.g('mug')) = 5, 'a returned combo puts its items back');
select t.s('cs2', pg_temp.sell(t.g('gift'), 1)); select public.void_sale(t.g('cs2')); select t.ok(pg_temp.stock(t.g('tea')) = 9, 'a void combo puts its items back');
select t.books();

-- prices for groups
select public.save_product(jsonb_build_object('id',t.g('tea'),'name','Tea box','cost_price',80,'sell_price',120,'hsn_code','0902','wholesale_price',100,'vip_price',110));
insert into public.customers(name, phone, customer_group, credit_limit, state_code) values ('Bulk Buyer','98100', 'Wholesale', 250, '27'); select t.s('bulk', id) from public.customers where name = 'Bulk Buyer';
select t.login(t.g('cashier'));
select t.ok((select sell_price = 100 from public.pos_catalog(t.g('wh'), t.g('bulk')) where id = t.g('tea')) and (select sell_price = 120 from public.pos_catalog(t.g('wh')) where id = t.g('tea')), 'the counter shows the price of the group');
select t.s('ws', pg_temp.sell(t.g('tea'), 2, t.g('bulk'), false));
select t.ok((select total = 200 and inter_state and place_of_supply = '27' from public.sales where id = t.g('ws')), 'a cashier sells at the wholesale price, to another state');
select t.fails(format($$select pg_temp.sell(%L, 1, null, true, '{"items":[{"product_id":"%s","qty":1,"unit_price":100}]}')$$, t.g('tea'), t.g('tea')), 'permission', 'but not to a walk-in');

-- credit limit
select t.fails(format('select pg_temp.sell(%L, 1, %L, false)', t.g('tea'), t.g('bulk')), 'can owe at most 250.00, and already owes 200.00. Take at least 50.00', 'the credit limit holds');
select t.ok(pg_temp.sell(t.g('tea'), 1, t.g('bulk')) is not null, 'paying in full is always fine');
select t.fails('select public.credit_book()', 'permission', 'a cashier cannot open the credit book');
select t.login(t.g('admin'));
select t.ok((select x->>'due' = '200.00' and (x->>'credit_limit')::numeric = 250 from jsonb_array_elements(public.credit_book()) x where x->>'name' = 'Bulk Buyer'), 'the credit book lists what they owe');
select public.mark_reminded(t.g('bulk')); select t.ok((select reminded_at is not null from public.v_customers where id = t.g('bulk')), 'a reminder is remembered');

-- GST
select t.ok((select hsn_code = '0902' from public.sale_items where sale_id = t.g('ws')), 'the bill keeps the HSN code');
create temp table g as select public.gst_report(app.today(), app.today()) as r;
select t.ok((select (r->'total'->>'cgst')::numeric + (r->'total'->>'sgst')::numeric + (r->'total'->>'igst')::numeric = (r->'total'->>'tax')::numeric and abs((r->'total'->>'cgst')::numeric - (r->'total'->>'sgst')::numeric) <= 0.05 from g), 'CGST, SGST and IGST add up');
select t.ok((select (r->'total'->>'tax')::numeric = (select sum(tax) from public.sales where status <> 'void' and sale_date = app.today()) - (select coalesce(sum(r2.tax),0) from public.sale_returns r2 where return_date = app.today()) from g), 'and match the bills');
update public.customers set tax_number = '27ABCDE1234F1Z5', state_code = null where id = t.g('bulk');
select t.s('ig', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'customer_id',t.g('bulk'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('gift'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.ok((select (x->>'igst')::numeric = 54 and (x->>'cgst')::numeric = 0 from jsonb_array_elements(public.gst_report(app.today(), app.today())->'b2b') x where x->>'id' = t.g('ig')::text), 'a business in another state gets IGST');
select t.fails($$select public.save_product('{"name":"Bad code","hsn_code":"12"}')$$, '4 to 8 digits', 'HSN codes are checked');

-- batches: oldest first, and back where they came from
select t.s('milk', public.save_product(jsonb_build_object('name','Milk','cost_price',20,'sell_price',30,'opening_stock',4,'expiry_date',app.today() + 20)));
select t.ok((select count(*) = 1 and sum(qty) = 4 from public.v_batches where product_id = t.g('milk')), 'opening stock with a date is a batch');
insert into public.suppliers(name) values ('Dairy'); select t.s('dairy', id) from public.suppliers where name = 'Dairy';
select t.s('po', public.save_purchase(jsonb_build_object('supplier_id',t.g('dairy'),'warehouse_id',t.g('wh'),'status','received','items',jsonb_build_array(jsonb_build_object('product_id',t.g('milk'),'qty',5,'unit_cost',22,'batch_no','B7','expiry_date',app.today() + 5),jsonb_build_object('product_id',t.g('milk'),'qty',2,'unit_cost',22)))));
select t.ok((select expiry_date = app.today() + 5 from public.products where id = t.g('milk')), 'the product shows the nearest date');
select t.s('ms', pg_temp.sell(t.g('milk'), 6));
select t.ok((select sum(qty) = 3 and count(*) = 1 from public.v_batches where product_id = t.g('milk')) and (select expiry_date = app.today() + 20 from public.products where id = t.g('milk')), 'what expires first is sold first');
select public.return_sale(jsonb_build_object('sale_id', t.g('ms'), 'account_id', t.g('cash'), 'items', (select jsonb_agg(jsonb_build_object('sale_item_id', id, 'qty', 6)) from public.sale_items where sale_id = t.g('ms'))));
select t.ok((select string_agg(coalesce(batch_no,'-') || trim_scale(qty), ',' order by expiry_date) = 'B75,-4' from public.v_batches where product_id = t.g('milk')), 'a return goes back to its batch');
select t.fails(format('select public.throw_batch(id, 9) from public.v_batches where product_id = %L and batch_no = ''B7''', t.g('milk')), 'at most 5', 'no more than is there');
select public.throw_batch(id, 5) from public.v_batches where product_id = t.g('milk') and batch_no = 'B7';
select t.ok(pg_temp.stock(t.g('milk')) = 6 and not exists (select 1 from public.v_batches where batch_no = 'B7'), 'an expired batch is thrown away');
select t.fails(format('select public.save_batch(%L)', jsonb_build_object('product_id',t.g('milk'),'warehouse_id',t.g('wh'),'qty',3,'batch_no','X')), 'Only 2', 'only loose stock gets a new batch');
select public.save_batch(jsonb_build_object('product_id',t.g('milk'),'warehouse_id',t.g('wh'),'qty',2,'batch_no','X','expiry_date',app.today() - 1));
select t.s('ms2', pg_temp.sell(t.g('milk'), 4)); select t.ok((select batch_no = 'X' from public.v_batches where product_id = t.g('milk')), 'expired goods are sold last');
insert into public.warehouses(name) values ('Back room 11'); select t.s('back', id) from public.warehouses where name = 'Back room 11';
select t.s('tr', public.save_transfer(jsonb_build_object('from_id',t.g('wh'),'to_id',t.g('back'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('milk'),'qty',1)))));
select public.set_transfer_status(t.g('tr'), 'completed'); select t.ok((select count(*) = 2 from public.v_batches where product_id = t.g('milk') and batch_no = 'X' and qty = 1), 'a batch keeps its date when it moves');
select t.ok(not exists (select 1 from (select product_id, warehouse_id, sum(qty) q from public.stock_batches group by 1, 2) b join public.stock_levels l using (product_id, warehouse_id) where b.q > l.qty), 'batches never hold more than the stock');
select t.books();

-- counting the shelves
select t.s('cid', gen_random_uuid());
create temp table c as select public.finish_count(jsonb_build_object('client_id',t.g('cid'),'warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('mug'),'counted',4,'seen',6),jsonb_build_object('product_id',t.g('tea'),'counted',(select qty from public.stock_levels where product_id=t.g('tea') and warehouse_id=t.g('wh')))))) r;
select t.ok((select (r->>'changed')::int = 1 and (r->>'value')::numeric = -101 from c) and pg_temp.stock(t.g('mug')) = 3, 'only differences are fixed, and sales during the count stay');
select t.ok((select public.finish_count(jsonb_build_object('client_id',t.g('cid')))->>'number' = r->>'number' from c), 'a count is saved once');
select t.books();

-- what to buy, and what does not sell
select pg_temp.sell(t.g('tea'), 2);
select t.ok(exists (select 1 from jsonb_array_elements(public.reorder_list(60)) x where x->>'id' = t.g('tea')::text and (x->>'suggest')::numeric > 0), 'a fast seller is suggested');
select t.ok(not exists (select 1 from jsonb_array_elements(public.reorder_list(60)) x where x->>'id' = t.g('gift')::text), 'combo packs are not');
select t.ok(jsonb_array_length(public.slow_stock(0)) > 0 and not exists (select 1 from jsonb_array_elements(public.slow_stock(30)) x where x->>'id' = t.g('tea')::text), 'something sold today is not slow');

-- the cash drawer
select t.login(t.g('cashier'));
select t.s('till', public.open_till(t.g('cash'), 500));
select t.fails(format('select public.open_till(%L, 1)', t.g('cash')), 'already open', 'one drawer, one count');
select pg_temp.sell(t.g('mug'), 1);
select t.ok((select x->'open'->>'opening' = '500.00' and not x->'open' ? 'expected' from jsonb_array_elements(public.tills()) x where x->>'account_id' = t.g('cash')::text), 'the cashier counts without seeing the answer');
select t.fails($$select public.day_summary()$$, 'permission', 'a cashier has no day summary');
create temp table k as select public.close_till(t.g('till'), 590, '{"500":1,"10":9}') r;
select t.ok((select (r->>'expected')::numeric = 599 and (r->>'difference')::numeric = -9 from k), 'the shortage is found');
select t.fails(format('select public.close_till(%L, 1)', t.g('till')), 'already closed', 'closed is closed');
select t.ok((select count(*) = 1 from public.v_cash_sessions), 'and the cashier can look back at it');
select t.login(t.g('admin')); select t.ok((select -balance = -9 from public.v_accounts where system_key = 'cash_diff'), 'the shortage is in the books'); select t.books();
select t.ok((select (s->>'cash_diff')::numeric = -9 and (s->'now'->>'orders')::int > 0 and jsonb_array_length(s->'top') > 0 and (select sum((m->>'amount')::numeric) from jsonb_array_elements(s->'money') m) is not null from public.day_summary() s), 'the day on one page');

-- sales made without internet
select t.login(t.g('cashier')); select t.s('o1', gen_random_uuid()); select t.s('o2', gen_random_uuid()); select t.s('o3', gen_random_uuid());
create function pg_temp.off(k text, p uuid, q numeric, tot numeric, days int default 0) returns jsonb language sql as $$ select public.sync_sale(jsonb_build_object('client_id', t.g(k), 'warehouse_id', t.g('wh'), 'sold_at', now() - make_interval(days => days), 'total', tot, 'items', jsonb_build_array(jsonb_build_object('product_id', p, 'qty', q, 'unit_price', round(tot / q, 2), 'discount_pct', 0)), 'payments', jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'amount', tot)))) $$;
select t.ok(pg_temp.off('o1', t.g('mug'), 1, 99, 1)->>'id' is not null, 'a sale without internet arrives'); select t.ok((select offline and sale_date = app.today() - 1 from public.sales where client_id = t.g('o1')), 'a sale from yesterday is recorded on yesterday');
select t.ok(pg_temp.off('o1', t.g('mug'), 1, 99, 1)->>'id' = (select id::text from public.sales where client_id = t.g('o1')), 'sending it twice makes one sale');
select t.ok((pg_temp.off('o2', t.g('mug'), 5, 495)->>'waiting')::boolean and pg_temp.off('o2', t.g('mug'), 5, 495)->>'reason' ilike '%not enough stock%', 'a sale that no longer fits waits for a manager');
select t.ok(pg_temp.off('o3', t.g('mug'), 1, 1)->>'reason' ilike '%permission%', 'and so does a price that is not the shop''s');
select t.fails(format('select public.settle_offline_sale(%L, true)', t.g('o2')), 'permission', 'a cashier cannot approve it');
select t.login(t.g('admin')); select t.ok((select count(*) = 1 from jsonb_array_elements(public.notifications()) x where x->>'kind' = 'offline'), 'the manager hears about it');
select t.s('os', public.settle_offline_sale(t.g('o2'), true)); select public.settle_offline_sale(t.g('o3'), false);
select t.ok((select total = 495 and paid = 495 and created_by = t.g('cashier') from public.sales where id = t.g('os')) and not exists (select 1 from public.offline_sales where status = 'waiting'), 'and records it as it happened');
select public.adjust_stock(jsonb_build_object('product_id',t.g('mug'),'warehouse_id',t.g('wh'),'direction','addition','qty',30)); select t.books();

-- tell me when it is back
update public.settings set shop_enabled = true, shop_cod = true, default_warehouse_id = t.g('wh');
select t.s('soap', public.save_product('{"name":"Soap","cost_price":10,"sell_price":20}'));
reset role; set role anon; select t.login(null);
select public.ask_back_in_stock(t.g('soap'), 'Visitor', '9812345678'); select public.ask_back_in_stock(t.g('soap'), 'Visitor', '9812345678');
select t.fails(format('select public.ask_back_in_stock(%L, ''Visitor'', ''9812345678'')', t.g('mug')), 'in stock now', 'only for what is sold out');
select t.fails('select * from public.stock_alerts', 'permission', 'visitors cannot read the list');
select t.fails('select public.credit_book()', 'permission', 'or anything else');
reset role; set role authenticated; select t.login(t.g('admin'));
select t.ok((select count(*) = 1 and not bool_or(back) from public.v_stock_alerts), 'asked once');
select public.adjust_stock(jsonb_build_object('product_id',t.g('soap'),'warehouse_id',t.g('wh'),'direction','addition','qty',5));
select t.ok((select back from public.v_stock_alerts) and exists (select 1 from jsonb_array_elements(public.notifications()) x where x->>'kind' = 'back'), 'the shop hears when it is back');
select public.told_back_in_stock(id) from public.v_stock_alerts; select t.ok((select status = 'told' from public.v_stock_alerts), 'and marks who was told');
select t.books();
reset role;
