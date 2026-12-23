-- End-to-end checks: every money or stock action must leave the ledger balanced and stock right.
create schema t;
create function t.login(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(u::text,''), false); end $$;
create function t.ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %', m; end if; raise notice 'ok - %', m; end $$;
create function t.fails(q text, like_ text, m text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ilike '%' || like_ || '%' then raise notice 'ok - %', m; return; end if;
    raise exception 'FAILED: % (wrong error: %)', m, sqlerrm;
  end;
  raise exception 'FAILED: % (no error)', m;
end $$;
create function t.books() returns void language plpgsql security definer as $$
declare a numeric; b numeric;
begin
  select sum(debit)-sum(credit) into a from public.journal_lines; perform t.ok(a = 0, 'ledger balances');
  select balance into a from public.v_accounts where system_key='inventory'; select coalesce(sum(value),0) into b from public.v_stock; perform t.ok(abs(a-b) < 0.10, format('stock in ledger %s = on shelf %s', a, b));
  select balance into a from public.v_accounts where system_key='receivable'; select coalesce(sum(total-returned-paid),0) into b from public.sales where status<>'void'; perform t.ok(a = b, format('customer dues %s = %s', a, b));
  select -balance into a from public.v_accounts where system_key='payable'; select coalesce(sum(total-returned-paid),0) into b from public.purchases where status='received'; perform t.ok(a = b, format('supplier dues %s = %s', a, b));
  select -balance into a from public.v_accounts where system_key='gift_cards'; select coalesce(sum(balance),0) into b from public.gift_cards; perform t.ok(a = b, format('gift cards %s = %s', a, b));
end $$;
create table t.v (k text primary key, id uuid);
create function t.g(x text) returns uuid language sql stable security definer as $$ select id from t.v where k = x $$;
create function t.s(x text, i uuid) returns void language sql security definer as $$ insert into t.v values (x, i) on conflict (k) do update set id = excluded.id $$;
grant usage on schema t to authenticated, anon; grant execute on all functions in schema t to authenticated, anon; grant select on t.v to authenticated;

insert into auth.users(email, raw_user_meta_data) values ('admin@example.com','{"full_name":"Asha Admin"}');
insert into auth.users(email) values ('cashier@example.com'), ('rider@example.com'), ('manager@example.com');
select t.s(split_part(email,'@',1), id) from auth.users;
select t.ok((select status from public.profiles where id = t.g('admin')) = 'active', 'first person is the admin');
select t.ok((select status from public.profiles where id = t.g('cashier')) = 'pending', 'later people wait for approval');

set role authenticated;
select t.login(t.g('cashier'));
select t.ok((select count(*) from public.settings) = 0, 'a waiting person sees nothing');
select t.fails($$select public.dashboard(current_date, current_date)$$, 'permission', 'a waiting person cannot open the dashboard');
select t.login(t.g('admin'));
select public.set_user(t.g('cashier'), (select id from public.roles where name='Cashier'), 'active', (select id from public.stores limit 1));
select public.set_user(t.g('rider'), (select id from public.roles where name='Delivery staff'), 'active', null);
select public.set_user(t.g('manager'), (select id from public.roles where name='Manager'), 'active', null);
select t.fails(format('select public.set_user(%L, null, ''blocked'')', t.g('admin')), 'at least one active super admin', 'the last admin cannot be removed');
select t.fails($$update public.roles set active = false where is_super$$, 'always has full access', 'the super admin role cannot be switched off');

-- products
select t.s('wh', id) from public.warehouses; select t.s('cash', id) from public.accounts where name='Cash'; select t.s('bank', id) from public.accounts where name='Bank';
insert into public.categories(name) values ('Audio'); insert into public.categories(name, parent_id) select 'Headphones', id from public.categories where name='Audio';
select t.fails($$insert into public.categories(name, parent_id) select 'Deep', id from public.categories where name='Headphones'$$, 'main category', 'categories stay two levels deep');
select t.s('p1', public.save_product(jsonb_build_object('name','Headset','sku','HS1','cost_price',100,'sell_price',199.99,'tax_id',(select id from public.taxes where rate=18),'unit_id',(select id from public.units where name='Piece'),'category_id',(select id from public.categories where name='Headphones'),'opening_stock',10,'min_qty',2,'tags','["New","new "]'::jsonb)));
select t.s('p2', public.save_product(jsonb_build_object('name','Rice','cost_price',40.5,'sell_price',55,'tax_inclusive',true,'tax_id',(select id from public.taxes where rate=5),'unit_id',(select id from public.units where name='Kilogram'),'opening_stock',20.5)));
select t.ok((select stock from public.v_products where id=t.g('p2')) = 20.5, 'opening stock');
select t.ok((select tags from public.products where id=t.g('p1')) = '{new}', 'tags are tidied');
select t.s('p3', public.save_product('{"name":"Shirt","sku":"SH","cost_price":200,"sell_price":500,"variants":["S","M"]}'));
select t.ok((select count(*) from public.products where parent_id = t.g('p3')) = 2, 'variants');
select t.books();

-- sale with card + cash split, whole-unit check, stock check
insert into public.customers(name, phone) values ('Ravi','999'); select t.s('ravi', id) from public.customers;
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1.5)))), 'whole units', 'whole units only');
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',11)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true)))), 'Not enough stock', 'cannot oversell');
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)))), 'Choose a customer', 'walk-in must pay in full');
select t.s('s1', (public.create_sale(jsonb_build_object('client_id','11111111-1111-1111-1111-111111111111','warehouse_id',t.g('wh'),'discount',10,'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',2),jsonb_build_object('product_id',t.g('p2'),'qty',1.25,'discount_pct',10)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('bank'),'amount',100),jsonb_build_object('account_id',t.g('cash'),'settle',true))))->>'id')::uuid);
select t.ok((public.create_sale(jsonb_build_object('client_id','11111111-1111-1111-1111-111111111111','warehouse_id',t.g('wh'),'items','[]'::jsonb))->>'id')::uuid = t.g('s1'), 'sending the same sale twice saves it once');
select t.ok((select total = (select sum(total) from public.sale_items where sale_id = s.id) and due = 0 from public.v_sales s where id=t.g('s1')), 'sale total is the sum of its lines and is paid');
select t.ok((select stock from public.v_products where id=t.g('p1')) = 8, 'stock went down');
select t.fails('select cost_price from public.sale_items', 'permission denied', 'item cost is hidden');
select t.books();

-- coupon, credit sale, payment, return, refund
insert into public.coupons(name, code, kind, value, once_per_customer, product_ids) values ('Ten','SAVE10','percent',10,true,array[t.g('p1')]);
select t.s('s2', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'customer_id',t.g('ravi'),'coupon_code','save10','items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',3),jsonb_build_object('product_id',t.g('p2'),'qty',2)),'payments','[]'::jsonb,'delivery',true))->>'id')::uuid);
select t.ok((select coupon_discount from public.sales where id=t.g('s2')) = 60.00, 'coupon covers only its products');
select t.fails(format('select public.quote_cart(%L)', jsonb_build_object('customer_id',t.g('ravi'),'coupon_code','SAVE10','items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)))), 'already used', 'coupon once per customer');
select public.add_payment(jsonb_build_object('sale_id',t.g('s2'),'account_id',t.g('cash'),'amount',300));
select t.fails(format('select public.add_payment(%L)', jsonb_build_object('sale_id',t.g('s2'),'account_id',t.g('cash'),'amount',50000)), 'more than what is due', 'no overpayment');
select t.fails(format('select public.return_sale(%L)', jsonb_build_object('sale_id',t.g('s2'),'items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',qty)) from public.sale_items where sale_id=t.g('s2')))), 'Choose the account', 'refund needs an account');
select public.return_sale(jsonb_build_object('sale_id',t.g('s2'),'items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',1)) from public.sale_items where sale_id=t.g('s2'))));
select t.books();
select public.return_sale(jsonb_build_object('sale_id',t.g('s2'),'account_id',t.g('cash'),'items',(select jsonb_agg(jsonb_build_object('sale_item_id',id,'qty',qty-returned_qty)) from public.sale_items where sale_id=t.g('s2'))));
select t.ok((select returned = total and paid = 0 and payment_status='returned' from public.v_sales where id=t.g('s2')), 'full return refunds exactly what was paid');
select t.ok((select stock from public.v_products where id=t.g('p1')) = 8, 'returned goods are back on the shelf');
select t.books();

-- gift card, then void puts everything back
select t.s('gc', public.issue_gift_card(jsonb_build_object('amount',300,'account_id',t.g('cash'),'code','gift-1')));
select t.s('s3', (public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('gift_card_code','GIFT-1','settle',true))))->>'id')::uuid);
select t.ok((select balance from public.gift_cards) = 300 - 235.99, 'gift card is charged');
select t.books();
select public.void_sale(t.g('s3'), 'mistake');
select t.ok((select balance from public.gift_cards) = 300, 'void gives the gift card back');
select t.fails(format('select public.void_sale(%L)', t.g('s3')), 'already void', 'void only once');
select t.books();

-- purchase: average cost, landed shipping, payment, return
insert into public.suppliers(name) values ('Acme'); select t.s('acme', id) from public.suppliers;
select t.s('b1', public.save_purchase(jsonb_build_object('supplier_id',t.g('acme'),'warehouse_id',t.g('wh'),'discount',30,'shipping',50,'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',12,'unit_cost',130),jsonb_build_object('product_id',t.g('p2'),'qty',7.5,'unit_cost',41.3333)))));
select t.fails(format('select public.add_payment(%L)', jsonb_build_object('purchase_id',t.g('b1'),'account_id',t.g('bank'),'amount',5)), 'Receive the goods', 'pay after receiving');
select public.set_purchase_status(t.g('b1'), 'approved'); select t.books();
select public.set_purchase_status(t.g('b1'), 'received'); select t.books();
select t.ok((select cost_price between 117 and 121 from public.products where id=t.g('p1')), 'cost price is the average');
select t.fails(format('select public.set_purchase_status(%L,''received'')', t.g('b1')), 'closed', 'receive only once');
select public.add_payment(jsonb_build_object('purchase_id',t.g('b1'),'account_id',t.g('bank'),'settle',true));
select public.return_purchase(jsonb_build_object('purchase_id',t.g('b1'),'account_id',t.g('bank'),'items',(select jsonb_agg(jsonb_build_object('purchase_item_id',id,'qty',2)) from public.purchase_items)));
select t.ok((select due = 0 from public.v_purchases where id=t.g('b1')), 'supplier refund settles the return'); select t.books();
select public.save_product(to_jsonb(p) || '{"cost_price": 150}') from public.products p where id = t.g('p1'); select t.books();

-- adjustments and transfers
select public.adjust_stock(jsonb_build_object('product_id',t.g('p1'),'warehouse_id',t.g('wh'),'direction','subtraction','qty',1,'reason','Damaged')); select t.books();
insert into public.warehouses(name) values ('North'); select t.s('north', id) from public.warehouses where name='North';
select t.s('tr', public.save_transfer(jsonb_build_object('from_id',t.g('wh'),'to_id',t.g('north'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',4)))));
select public.set_transfer_status(t.g('tr'),'in_transit');
select t.ok((select sum(qty) from public.stock_levels where product_id=t.g('p1')) = 13, 'goods on the way have left the shelf');
select public.set_transfer_status(t.g('tr'),'completed'); select t.ok((select qty from public.stock_levels where warehouse_id=t.g('north')) = 4, 'transfer arrives'); select t.books();

-- finance
select t.s('ex', public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Rent'),'account_id',t.g('bank'),'amount',1000)));
select public.save_entry(jsonb_build_object('id',t.g('ex'),'kind','expense','category_id',(select id from public.accounts where name='Rent'),'account_id',t.g('cash'),'amount',900));
select public.transfer_money(jsonb_build_object('from_id',t.g('cash'),'to_id',t.g('bank'),'amount',50));
select public.set_opening_balance(t.g('bank'), 5000); select public.set_opening_balance(t.g('bank'), 6000);
insert into public.accounts(code,name,type,money_kind,system_key) values ('','Second bank','asset','bank','sales');
select t.ok((select system_key is null and code <> '' from public.accounts where name='Second bank'), 'a new account cannot pose as a system account');
select t.fails($$delete from public.accounts where system_key='sales'$$, 'needed by the system', 'system accounts stay'); select t.books();

-- HR
insert into public.employees(code,name,salary,user_id,shift_id) values ('E1','Meena',30000,t.g('cashier'),(select id from public.shifts limit 1)); select t.s('emp', id) from public.employees;
insert into public.attendance(employee_id,day,status) values (t.g('emp'), date_trunc('month', current_date)::date - 1, 'absent');
select t.ok(public.generate_payroll((date_trunc('month', current_date) - interval '1 month')::date) = 1, 'payroll run'); select t.ok(public.generate_payroll((date_trunc('month', current_date) - interval '1 month')::date) = 0, 'payroll never doubles');
select t.ok((select net < 30000 and unpaid_days = 1 from public.payroll), 'absent day is not paid');
select public.save_payroll(jsonb_build_object('id',id,'basic',30000,'allowances','[{"label":"HRA","amount":2000}]'::jsonb,'deductions',deductions || '[{"label":"Tax","amount":500}]')) from public.payroll;
select public.pay_payroll(id, t.g('bank')) from public.payroll; select t.fails('select public.pay_payroll((select id from public.payroll), t.g(''bank''))', 'already paid', 'salary is paid once'); select t.books();

-- quotation to sale
select t.s('q', public.save_quotation(jsonb_build_object('warehouse_id',t.g('wh'),'customer_id',t.g('ravi'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)))));
select public.create_sale(jsonb_build_object('source','invoice','quotation_id',t.g('q'),'warehouse_id',t.g('wh'),'customer_id',t.g('ravi'),'items',(select items from public.quotations)));
select t.ok((select status='converted' and sale_number is not null from public.v_quotations), 'quotation becomes a sale');
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('quotation_id',t.g('q'),'warehouse_id',t.g('wh'),'customer_id',t.g('ravi'),'items',(select items from public.quotations))), 'already been turned', 'only once'); select t.books();

-- import
select t.ok(public.import_products('[{"name":"Cable","sku":"CB","category":"Audio","brand":"Boat","unit":"pc","tax_rate":"18","cost_price":"50","sell_price":"99","opening_stock":"5"},{"name":"Bad","unit":"nope"},{"name":"Headset 2","sku":"HS1"}]') @> '{"added":1,"updated":1}', 'csv import adds, updates and reports bad rows'); select t.books();

-- reports all run; trial balance and balance sheet balance
do $$ declare n text; r jsonb; begin
  foreach n in array array['sales','products','sold_stock','categories','staff','stores','payments','purchases','inventory','stock_history','low_stock','expiry','customers','customer_due','suppliers','supplier_due','tax','expense','income','attendance','trial_balance','profit_loss','balance_sheet','cash_flow','annual'] loop
    r := public.report(n, date_trunc('year', current_date)::date, current_date); perform t.ok(jsonb_typeof(r) = 'array', 'report ' || n || ': ' || jsonb_array_length(r) || ' rows');
  end loop;
  r := public.report('trial_balance', current_date, current_date); perform t.ok((select sum((x->>'debit')::numeric) = sum((x->>'credit')::numeric) from jsonb_array_elements(r) x), 'trial balance agrees');
  r := public.report('balance_sheet', current_date, current_date); perform t.ok((select sum(case when x->>'type'='asset' then (x->>'amount')::numeric else -(x->>'amount')::numeric end) = 0 from jsonb_array_elements(r) x), 'balance sheet agrees');
  r := public.report('account_statement', current_date, current_date, t.g('bank')); perform t.ok((r->-1->>'balance')::numeric = (select balance from public.v_accounts where id = t.g('bank')), 'statement ends on the balance');
  perform public.dashboard(current_date - 29, current_date); perform public.notifications(); perform public.search_all('head');
end $$;

-- group discount, online shop, website, account removal
update public.customers set customer_group = 'VIP';
insert into public.discounts(name, percent, customer_group) values ('VIP plan', 20, 'VIP');
select t.ok((select auto_discount from public.pos_catalog(t.g('wh'), t.g('ravi')) limit 1) = 20 and (select auto_discount from public.pos_catalog(t.g('wh')) limit 1) = 0, 'a group discount only reaches that group');
select t.ok((public.quote_cart(jsonb_build_object('customer_id',t.g('ravi'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1))))->>'item_discount')::numeric = 40.00, 'and is used at checkout');
reset role; set role anon; select t.fails('select public.shop_catalog()', 'closed', 'the shop starts closed'); reset role; set role authenticated;
update public.settings set shop_enabled = true;
insert into public.cms_pages(title, slug, status, body) values ('About','about','published','Hello'), ('Secret','secret','draft','x');
reset role; set role anon;
select t.ok((select count(*) from public.cms_pages) = 1, 'visitors only see published pages');
select t.ok(jsonb_array_length(public.shop_catalog()) > 0 and not (public.shop_catalog()->0) ? 'available', 'visitors see the shop');
select t.fails($$select public.place_order('{"name":"A","phone":"1","address":"x","items":[]}')$$, 'fill in your name', 'orders are checked');
select public.place_order(jsonb_build_object('name','Web Buyer','phone','9000000001','address','12 Lake Road','items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1,'price',1))));
select t.fails('select * from public.online_orders', 'permission denied', 'visitors cannot read orders');
reset role; set role authenticated;
select t.ok((select total from public.online_orders) = 235.99, 'the shop price comes from the database');
select public.create_sale(jsonb_build_object('source','online','online_order_id',(select id from public.online_orders),'warehouse_id',t.g('wh'),'customer_id',public.online_customer((select id from public.online_orders)),'delivery',true,'items',(select items from public.online_orders)));
select t.ok((select status = 'accepted' and sale_number is not null and total = (select total from public.sales where source='online') from public.v_online_orders), 'online order becomes a sale at the same price'); select t.books();
insert into public.projects(name) values ('Opening'); insert into public.project_tasks(project_id, title) select id, 'Paint' from public.projects;

-- cashier limits
select t.login(t.g('cashier'));
select t.ok((select count(*) from public.products) = 0 and (select count(*) from public.pos_catalog(t.g('wh'))) > 0, 'cashier sees the counter list, not product costs');
select t.ok((select count(*) from public.sales) = 0, 'cashier does not see others'' sales');
select t.fails(format('select public.create_sale(%L)', jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1,'unit_price',1)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true)))), 'permission to change prices', 'cashier cannot change prices');
select public.create_sale(jsonb_build_object('warehouse_id',t.g('wh'),'items',jsonb_build_array(jsonb_build_object('product_id',t.g('p1'),'qty',1)),'payments',jsonb_build_array(jsonb_build_object('account_id',t.g('cash'),'settle',true))));
select t.ok((select count(*) from public.v_sales) = 1, 'cashier sees their own sale');
select t.fails(format('select public.void_sale((select id from public.sales limit 1))'), 'permission', 'cashier cannot void');
select t.fails($$select public.report('sales', current_date, current_date)$$, 'permission', 'cashier cannot open reports');
select t.fails($$insert into public.sales(number, warehouse_id, sale_date) values ('X', t.g('wh'), current_date)$$, 'row-level security', 'nobody writes sales directly');
update public.profiles set role_id = (select id from public.roles where name='Admin') where id = t.g('cashier');
select t.ok((public.my_access()->>'role') = 'Cashier', 'nobody can promote themselves');
select t.fails('select app.adjust(null,null,null,null,null,null,null)', 'permission denied', 'internal functions are closed');
select public.punch('in'); select public.punch('break_start'); select public.punch('break_end'); select public.punch('out');
select t.fails($$select public.punch('in')$$, 'already punched in', 'one punch in a day');
select public.request_leave(jsonb_build_object('leave_type_id',(select id from public.leave_types limit 1),'from_date',current_date+1,'to_date',current_date+2));
-- manager limits, delivery staff
select t.login(t.g('manager'));
select t.fails($$select public.report('trial_balance', current_date, current_date) from (select public.set_user(t.g('cashier'), (select id from public.roles where name='Admin'), 'active')) x$$, 'permission', 'manager cannot hand out admin');
select public.decide_leave((select id from public.leaves), 'approved'); select t.ok((select count(*) from public.attendance where status='leave') = 2, 'approved leave fills attendance');
select t.login(t.g('admin')); select public.set_delivery(t.g('s2'), 'packed', t.g('rider'), 'Street 1');
select t.login(t.g('rider')); select t.ok((select count(*) from public.v_sales) = 1, 'delivery staff see their delivery'); select public.set_delivery(t.g('s2'), 'delivered');
select t.ok((select delivery_status from public.sales) = 'delivered', 'delivery staff update it');
select public.request_account_delete('leaving'); select t.login(t.g('admin')); select public.decide_account_delete((select id from public.delete_requests), true);
select t.ok((select count(*) from public.profiles where full_name like 'rider%') = 0 and (select count(*) from public.sales) > 3, 'removing a person keeps the records');
select t.login(null); reset role; set role anon;
select t.fails('select * from public.products', 'permission denied', 'visitors see nothing'); select t.fails('select public.notifications()', 'permission denied', 'visitors call nothing');
reset role; select t.books();
