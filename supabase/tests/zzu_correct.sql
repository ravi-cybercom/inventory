-- A saved bill is put right: it keeps its number, and stock, books, points, coupon and GST follow
reset role; update public.settings set tax_number = '24AAAAA0000A1Z5', state_code = '24', round_to = 0, loyalty_spend = 100, loyalty_value = 1, allow_negative_stock = false where id = 1;
set role authenticated; select t.login(t.g('admin'));
select t.s('k1', public.save_product(jsonb_build_object('name','Kettle','cost_price',100,'sell_price',200,'tax_id',(select id from public.taxes where rate=18),'unit_id',(select id from public.units where name='Piece'),'opening_stock',50)));
select t.s('k2', public.save_product(jsonb_build_object('name','Mug','cost_price',20,'sell_price',50,'tax_id',(select id from public.taxes where rate=18),'unit_id',(select id from public.units where name='Piece'),'opening_stock',50)));
insert into public.customers(name, phone) values ('Correct Asha', '9811111111'); insert into public.customers(name, phone, tax_number) values ('Correct Bina', '9822222222', '27AAAAA0000A1Z5');
select t.s('ca', id) from public.customers where name = 'Correct Asha'; select t.s('cb', id) from public.customers where name = 'Correct Bina';
reset role;
create function t.left_(x text) returns numeric language sql security definer as $$ select qty from public.stock_levels where product_id = t.g(x) and warehouse_id = t.g('wh') $$;
create function t.cost(x text) returns numeric language sql security definer as $$ select max(cost_price) from public.sale_items where sale_id = t.g(x) $$;
create function t.line(x text, q numeric, pr numeric) returns jsonb language sql as $$ select jsonb_build_object('product_id', t.g(x), 'qty', q, 'unit_price', pr, 'discount_pct', 0) $$;
create function t.sale(x text) returns public.v_sales language sql as $$ select * from public.v_sales where id = t.g(x) $$;
create function t.booked(x text, k text) returns numeric language sql security definer as $$ select coalesce(sum(l.debit - l.credit), 0) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.ref_type = 'sale' and e.ref_id = t.g(x) and l.account_id = app.acct(k) $$;
grant execute on all functions in schema t to authenticated; set role authenticated; select t.login(t.g('admin'));
select t.s('s1', (public.create_sale(jsonb_build_object('warehouse_id', t.g('wh'), 'customer_id', t.g('ca'), 'items', jsonb_build_array(t.line('k1', 3, 200), t.line('k2', 2, 50)), 'payments', jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'settle', true))))->>'id')::uuid);
select t.ok((t.sale('s1')).total = 826 and t.left_('k1') = 47 and t.left_('k2') = 48, 'a bill of 3 kettles and 2 mugs');

-- the price it would come to, without a change
select t.ok(public.correct_sale(jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'check', true, 'items', jsonb_build_array(t.line('k1', 2, 200)))) @> '{"total":472,"was":826,"back":354,"due":0}', 'it says what the bill would come to');
select t.ok((t.sale('s1')).total = 826 and (t.sale('s1')).corrections = 0 and t.left_('k1') = 47, 'and changes nothing');
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'items', jsonb_build_array(t.line('k1', 2, 200)), 'account_id', t.g('cash'))), 'what was wrong', 'it asks why');
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'reason', 'x', 'items', jsonb_build_array(t.line('k1', 2, 200)))), 'Choose the account', 'and where the money goes back');
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'reason', 'x', 'items', '[]'::jsonb)), 'at least one product', 'an empty bill is not a bill');
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'reason', 'x', 'items', jsonb_build_array(t.line('k1', 200, 200)), 'payments', '[]'::jsonb)), 'Not enough stock', 'it cannot sell more than there is');

-- fewer kettles, no mugs; the cost of a kettle went up in the meantime
reset role; update public.products set cost_price = 130 where id = t.g('k1'); set role authenticated; select t.login(t.g('admin'));
select t.ok(public.correct_sale(jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'reason', 'Typed 3, sold 2', 'items', jsonb_build_array(t.line('k1', 2, 200)), 'account_id', t.g('cash'))) @> '{"total":472,"paid":472,"due":0,"refunded":354}', 'the bill is right and the rest goes back');
select t.ok(t.left_('k1') = 48 and t.left_('k2') = 50, 'the goods are back on the shelf');
select t.ok(t.cost('s1') = 100 and t.booked('s1', 'cogs') = 200 and t.booked('s1', 'inventory') = -170, 'what stays keeps its cost, what comes back is worth what it costs today');
select t.ok(t.booked('s1', 'sales') = -400 and t.booked('s1', 'tax') = -72 and t.booked('s1', 'cogs') = 200 and t.booked('s1', 'receivable') = 0, 'the books show the bill as it is now');
select t.ok((select number from public.sales where id = t.g('s1')) = (select sale->>'number' from public.sale_versions where sale_id = t.g('s1')) and (select (sale->>'total')::numeric = 826 and jsonb_array_length(items) = 2 and new_total = 472 and reason = 'Typed 3, sold 2' and customer->>'name' = 'Correct Asha' and user_name = 'Asha Admin' from public.v_sale_versions where sale_id = t.g('s1')), 'the bill as it was is kept');
select t.ok((select not (items->0 ? 'cost_price') from public.sale_versions where sale_id = t.g('s1')), 'without what the goods cost');
select t.ok((select sum(points) from public.loyalty_entries where sale_id = t.g('s1')) = 4, 'points follow the new total');
select t.books();
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 0, 'reason', 'x', 'items', jsonb_build_array(t.line('k1', 1, 200)))), 'in the meantime', 'two people cannot correct the same bill over each other');

-- another customer from another state, another day, and it was paid by UPI
select t.s('pay', id) from public.payments where sale_id = t.g('s1') and direction = 'in';
select public.correct_sale(jsonb_build_object('sale_id', t.g('s1'), 'seen', 1, 'reason', 'Wrong customer and day', 'customer_id', t.g('cb'), 'sale_date', app.today() - 2, 'items', jsonb_build_array(t.line('k1', 2, 200)), 'methods', jsonb_build_array(jsonb_build_object('id', t.g('pay'), 'account_id', t.g('bank')))));
select t.ok((t.sale('s1')).inter_state and (t.sale('s1')).place_of_supply = '27' and (t.sale('s1')).sale_date = app.today() - 2 and (t.sale('s1')).total = 472, 'the bill follows its customer and its day');
select t.ok((select account_id = t.g('bank') and method = 'Bank' and paid_on = app.today() - 2 from public.payments where id = t.g('pay')), 'the payment is where it really went');
select t.ok((select coalesce(sum(points), 0) from public.loyalty_entries where customer_id = t.g('ca')) = 0 and (select sum(points) from public.loyalty_entries where customer_id = t.g('cb')) = 4, 'points go to the right customer');
reset role; select t.ok((select -sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.ref_id = t.g('s1') and l.account_id = app.acct('sales') and e.entry_date = app.today() - 2) = 400 and (select sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.ref_id = t.g('s1') and l.account_id = app.acct('sales') and e.entry_date = app.today()) = 0, 'the sale counts on its own day');
set role authenticated; select t.login(t.g('admin')); select t.books();

-- more goods, paid later; then the rate and the name of the product change, and the bill keeps both
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 2, 'reason', 'x', 'customer_id', '', 'items', jsonb_build_array(t.line('k1', 4, 200)))), 'Choose a customer', 'a walk-in customer cannot owe');
reset role; update public.customers set credit_limit = 100 where id = t.g('cb'); update public.products set name = 'Kettle new', tax_id = (select id from public.taxes where rate = 5), hsn_code = '9999', status = 'draft' where id = t.g('k1'); set role authenticated; select t.login(t.g('admin'));
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 2, 'reason', 'x', 'items', jsonb_build_array(t.line('k1', 4, 200)))), 'can owe at most', 'the credit limit holds');
select t.ok(public.correct_sale(jsonb_build_object('sale_id', t.g('s1'), 'seen', 2, 'reason', 'Two more', 'shipping', 30, 'items', jsonb_build_array(t.line('k1', 4, 200)), 'payments', jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'amount', 402)))) @> '{"total":974,"due":100}', 'more goods and a delivery charge, partly paid now');
select t.ok((select tax_rate = 18 and name = 'Kettle' and t.cost('s1') = 115 and hsn_code = '9999' from public.sale_items where sale_id = t.g('s1')), 'the line keeps its name and tax, a missing code is filled in, and the added ones cost what they cost now'); select t.books();
select public.void_sale(t.g('s1'), 'test'); select t.ok(t.booked('s1', 'cogs') = 0 and t.booked('s1', 'sales') = 0 and t.booked('s1', 'receivable') = 0 and t.left_('k1') = 50, 'a corrected bill can still be voided'); select t.books();
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s1'), 'seen', 3, 'reason', 'x', 'items', jsonb_build_array(t.line('k1', 4, 200)))), 'void', 'a void bill stays void');

-- a coupon that has ended keeps its promise; goods that came back lock the products only
reset role; update public.products set status = 'active' where id = t.g('k1'); insert into public.coupons(name, code, kind, value, usage_limit, once_per_customer, starts_on) values ('Fix', 'FIXME10', 'percent', 10, 1, true, app.today() - 9); set role authenticated; select t.login(t.g('admin'));
select t.s('s2', (public.create_sale(jsonb_build_object('warehouse_id', t.g('wh'), 'customer_id', t.g('ca'), 'coupon_code', 'FIXME10', 'items', jsonb_build_array(t.line('k2', 4, 50)), 'payments', jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'settle', true))))->>'id')::uuid);
reset role; update public.coupons set active = false, ends_on = app.today() - 1 where code = 'FIXME10'; set role authenticated; select t.login(t.g('admin'));
select t.ok(public.correct_sale(jsonb_build_object('sale_id', t.g('s2'), 'seen', 0, 'reason', 'One mug less', 'coupon_code', 'FIXME10', 'items', jsonb_build_array(t.line('k2', 3, 50)), 'account_id', t.g('cash'))) @> '{"total":159.3}', 'the coupon still counts');
select t.ok((select count(*) from public.coupon_uses where sale_id = t.g('s2')) = 1, 'and is used once');
select public.return_sale(jsonb_build_object('sale_id', t.g('s2'), 'account_id', t.g('cash'), 'items', (select jsonb_agg(jsonb_build_object('sale_item_id', id, 'qty', 1)) from public.sale_items where sale_id = t.g('s2'))));
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s2'), 'seen', 1, 'reason', 'x', 'coupon_code', 'FIXME10', 'items', jsonb_build_array(t.line('k2', 2, 50)))), 'have come back', 'returned goods lock the products');
select t.ok(public.correct_sale(jsonb_build_object('sale_id', t.g('s2'), 'seen', 1, 'reason', 'For Bina', 'customer_id', t.g('cb'), 'coupon_code', 'FIXME10', 'items', jsonb_build_array(t.line('k2', 3, 50)))) @> '{"total":159.3,"due":0,"refunded":0}', 'but not the customer');
select t.ok((select customer_id from public.coupon_uses where sale_id = t.g('s2')) = t.g('cb') and (t.sale('s2')).returned > 0, 'the coupon moves along'); select t.books();

-- a combo pack, and a batch
select t.s('k3', public.save_product(jsonb_build_object('name','Tea set','sell_price',300,'tax_id',(select id from public.taxes where rate=18),'unit_id',(select id from public.units where name='Piece'),'combo',jsonb_build_array(jsonb_build_object('product_id',t.g('k1'),'qty',1),jsonb_build_object('product_id',t.g('k2'),'qty',2)))));
select t.ok((select count(*) from public.combo_items where combo_id = t.g('k3')) = 2, 'a combo pack');
select t.s('s3', (public.create_sale(jsonb_build_object('warehouse_id', t.g('wh'), 'customer_id', t.g('ca'), 'items', jsonb_build_array(t.line('k3', 2, 300))))->>'id')::uuid);
reset role; create table t.n as select t.left_('k1') a, t.left_('k2') b; delete from public.combo_items where combo_id = t.g('k3') and product_id = t.g('k2'); set role authenticated; select t.login(t.g('admin'));
select public.correct_sale(jsonb_build_object('sale_id', t.g('s3'), 'seen', 0, 'reason', 'One pack', 'items', jsonb_build_array(t.line('k3', 1, 300), t.line('k2', 1, 50))));
reset role; select t.ok(t.left_('k1') = a + 1 and t.left_('k2') = b + 2 - 1, 'a pack gives back what was in it on that day') from t.n; select t.ok((select count(*) from public.sale_item_parts x join public.sale_items i on i.id = x.sale_item_id where i.sale_id = t.g('s3')) = 2, 'and stays the pack it was'); drop table t.n; set role authenticated; select t.login(t.g('admin')); select t.books();

-- a drawer that was counted keeps its cash
reset role; insert into public.cash_sessions(number, account_id, opening, opened_by, opened_at, counted, closed_at) values ('CD-T', t.g('cash'), 0, t.g('admin'), now() - interval '1 hour', 0, now() + interval '1 second'); set role authenticated; select t.login(t.g('admin'));
select t.s('s4', (public.create_sale(jsonb_build_object('warehouse_id', t.g('wh'), 'items', jsonb_build_array(t.line('k2', 1, 50)), 'payments', jsonb_build_array(jsonb_build_object('account_id', t.g('cash'), 'settle', true))))->>'id')::uuid); select t.s('pay', id) from public.payments where sale_id = t.g('s4');
select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s4'), 'seen', 0, 'reason', 'x', 'items', jsonb_build_array(t.line('k2', 1, 50)), 'methods', jsonb_build_array(jsonb_build_object('id', t.g('pay'), 'account_id', t.g('bank'))))), 'counted and closed', 'cash of a counted drawer stays');
reset role; delete from public.cash_sessions where number = 'CD-T'; set role authenticated;

-- who may
select t.login(t.g('cashier')); select t.fails(format('select public.correct_sale(%L)', jsonb_build_object('sale_id', t.g('s4'), 'seen', 0, 'check', true, 'items', jsonb_build_array(t.line('k2', 1, 50)))), 'permission', 'a cashier cannot correct a bill');
select t.ok((select count(*) from public.sale_versions) = 0, 'nor read old versions of others'); select t.fails($$insert into public.sale_versions(sale_id, n, sale, items, new_total, reason) select id, 9, '{}', '[]', 1, 'x' from public.sales limit 1$$, 'permission', 'nobody writes a version by hand');
select t.login(t.g('admin')); reset role; select t.ok(coalesce(current_setting('app.fixing', true), '') = '', 'the next sale is an ordinary one');
