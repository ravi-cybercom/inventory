var e=`-- Optional: fills an EMPTY site with made-up products, people and sales, so you can look around.
-- Run it after you have created your admin account. All names here are invented.
do $$
declare
  adm uuid; wh uuid; wh2 uuid; cash uuid; bank uuid; upi uuid; card uuid; g5 uuid; g18 uuid; pc uuid; kg uuid;
  c uuid; sc uuid; b uuid; r record; ids uuid[] := '{}'; cust uuid[] := '{}'; sup uuid[] := '{}'; i int; k int; n int; d date; its jsonb; pay jsonb; who uuid; pid uuid; s jsonb; one uuid; e uuid;
begin
  select u.id into adm from public.profiles u join public.roles r2 on r2.id = u.role_id where r2.permissions @> array['*'] and u.status = 'active' order by u.created_at limit 1;
  if adm is null then raise exception 'Create your admin account on the site first, then run this again.'; end if;
  if exists (select 1 from public.products) then raise exception 'This site already has products, so sample data was not added.'; end if;
  perform set_config('request.jwt.claim.sub', adm::text, true); perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  select default_warehouse_id into wh from public.settings; insert into public.warehouses(name, address) values ('North store room','Plot 8, Ring Road') returning id into wh2;
  select id into cash from public.accounts where name='Cash'; select id into bank from public.accounts where name='Bank'; select id into upi from public.accounts where name='UPI'; select id into card from public.accounts where name='Card';
  select id into g5 from public.taxes where rate=5; select id into g18 from public.taxes where rate=18; select id into pc from public.units where name='Piece'; select id into kg from public.units where name='Kilogram';
  update public.profiles set store_id = (select id from public.stores order by created_at limit 1) where id = adm;
  perform public.set_opening_balance(bank, 600000); perform public.set_opening_balance(cash, 15000);
  for r in select * from (values
    ('Audio','Headphones','Sonora','Wireless headset',1450,2499,18,24),('Audio','Speakers','Sonora','Pocket speaker',900,1699,18,30),('Audio','Headphones','Tuneo','Wired earphones',180,399,18,80),
    ('Computers','Keyboards','Keyline','Slim keyboard',750,1299,18,26),('Computers','Mice','Keyline','Quiet mouse',320,649,18,45),('Computers','Storage','Datakey','USB drive 64 GB',290,549,18,60),('Computers','Monitors','Viewa','Monitor 24 inch',7900,10999,18,9),
    ('Phones','Chargers','Voltix','Fast charger 30 W',480,899,18,50),('Phones','Cables','Voltix','USB-C cable 1 m',90,249,18,120),('Phones','Cases','Shello','Clear phone case',70,299,18,90),
    ('Clothing','Shirts','Weave Co','Cotton shirt blue',420,999,5,32),('Clothing','T-shirts','Weave Co','Plain T-shirt white',160,399,5,70),('Clothing','Jackets','Weave Co','Rain jacket',980,1899,5,14),
    ('Grocery','Staples','Farmday','Basmati rice',78,115,5,140),('Grocery','Staples','Farmday','Toor dal',118,160,5,90),('Grocery','Snacks','Crispo','Roasted peanuts',42,75,5,60),('Grocery','Drinks','Leafy','Green tea 100 g',85,149,5,48),
    ('Home','Kitchen','Homely','Steel bottle 1 L',260,549,18,40),('Home','Kitchen','Homely','Lunch box',210,449,18,35),('Home','Lighting','Glowly','LED bulb 9 W',55,120,18,150)) v(cat,sub,brand,name,cost,price,tax,stock)
  loop
    select id into c from public.categories where name = r.cat and parent_id is null; if c is null then insert into public.categories(name) values (r.cat) returning id into c; end if;
    select id into sc from public.categories where name = r.sub and parent_id = c; if sc is null then insert into public.categories(name, parent_id) values (r.sub, c) returning id into sc; end if;
    select id into b from public.brands where name = r.brand; if b is null then insert into public.brands(name) values (r.brand) returning id into b; end if;
    pid := public.save_product(jsonb_build_object('name', r.name, 'category_id', sc, 'brand_id', b, 'unit_id', case when r.sub = 'Staples' then kg else pc end, 'tax_id', case when r.tax = 5 then g5 else g18 end, 'tax_inclusive', r.cat = 'Grocery', 'cost_price', r.cost, 'sell_price', r.price, 'min_qty', greatest(5, r.stock / 6), 'opening_stock', case when r.name in ('Rain jacket', 'Monitor 24 inch', 'Toor dal') then r.stock else r.stock * 4 end, 'warehouse_id', wh, 'tags', jsonb_build_array(lower(r.cat)), 'expiry_date', case when r.cat = 'Grocery' then (app.today() + 40 + (r.stock % 50) * 5)::text end, 'description', r.name || ' by ' || r.brand || '.'));
    ids := ids || pid;
  end loop;
  for r in select * from (values ('Anil Deshmukh','9000000011','Surat','Retail'),('Bhavna Trivedi','9000000012','Vadodara','VIP'),('Chetan Rao','9000000013','Surat','Retail'),('Divya Nair','9000000014','Ahmedabad','Wholesale'),('Eshan Kulkarni','9000000015','Pune','Retail'),('Farida Shaikh','9000000016','Mumbai','VIP')) v(n,p,c,g) loop
    insert into public.customers(name, phone, city, customer_group, address) values (r.n, r.p, r.c, r.g, r.c) returning id into one; cust := cust || one; end loop;
  for r in select * from (values ('Brightway Traders','Mr Gupta','9000000021','Mumbai'),('Lakeside Wholesale','Ms Iyer','9000000022','Ahmedabad'),('Summit Supplies','Mr Das','9000000023','Surat')) v(n,cn,p,c) loop
    insert into public.suppliers(name, contact_name, phone, city) values (r.n, r.cn, r.p, r.c) returning id into one; sup := sup || one; end loop;
  -- GST: the shop is in Gujarat, two customers are in Maharashtra, and one buys for a business
  update public.settings set tax_number = coalesce(tax_number, '24AAAAA0000A1Z8') where id = 1;
  update public.customers set state_code = case when city in ('Pune', 'Mumbai') then '27' else '24' end where id = any(cust); update public.customers set tax_number = '24BBBBB1111B1ZT' where id = cust[4];
  update public.products p set hsn_code = v.h from (values ('Headphones','8518'),('Speakers','8518'),('Keyboards','8471'),('Mice','8471'),('Storage','8523'),('Monitors','8528'),('Chargers','8504'),('Cables','8544'),('Cases','3926'),('Shirts','6205'),('T-shirts','6109'),('Jackets','6201'),('Snacks','2008'),('Drinks','0902'),('Kitchen','7323'),('Lighting','8539')) v(s, h) join public.categories x on x.name = v.s and x.parent_id is not null where p.category_id = x.id;
  update public.products set hsn_code = case name when 'Basmati rice' then '1006' else '0713' end where name in ('Basmati rice', 'Toor dal');
  update public.products set wholesale_price = round(sell_price * 0.9), vip_price = round(sell_price * 0.95) where name in ('Cotton shirt blue', 'Plain T-shirt white', 'Basmati rice', 'Toor dal');
  for i in 1..9 loop
    its := '[]'; for k in 1..3 loop select id, cost_price into r from public.products where id = ids[1 + ((i * 3 + k * 5) % 20)]; its := its || jsonb_build_array(jsonb_build_object('product_id', r.id, 'qty', 5 + (i * k) % 8, 'unit_cost', r.cost_price)); end loop;
    pid := public.save_purchase(jsonb_build_object('supplier_id', sup[1 + i % 3], 'warehouse_id', wh, 'items', its, 'status', case when i = 9 then 'sent' when i = 8 then 'approved' else 'received' end, 'order_date', app.today() - (100 - i * 10), 'expected_date', case when i > 7 then app.today() + 5 end, 'supplier_ref', 'BILL-' || (400 + i)));
    if i <= 7 and i <> 6 then perform public.add_payment(jsonb_build_object('purchase_id', pid, 'account_id', bank, 'settle', true)); end if;
  end loop;
  -- the goods came in over the past months, not all today
  update public.purchases set created_at = (order_date + time '11:00') at time zone 'Asia/Kolkata'; update public.purchases set received_date = order_date + 2 where status = 'received';
  update public.payments x set paid_on = b.received_date + 5 from public.purchases b where b.id = x.purchase_id;
  update public.journal_entries j set entry_date = b.received_date from public.purchases b where j.ref_type = 'purchase' and j.ref_id = b.id;
  update public.products set warranty_id = (select id from public.warranties where name = '1 year') where id = any(ids[1:7]); update public.products set warranty_id = (select id from public.warranties where name = '6 months') where id = ids[8];
  insert into public.stores(name, phone, address, warehouse_id) values ('Market Road branch', '9000000041', '14 Market Road', wh2);
  for i in 0..380 loop
    d := app.today() - ((380 - i) * 0.47)::int; its := '[]'; n := 1 + floor(random() * 3)::int;
    for k in 1..n loop
      select p.id, l.qty into r from public.products p join public.stock_levels l on l.product_id = p.id and l.warehouse_id = wh where p.id = ids[1 + floor(random() * 20)::int];
      if r.qty > 4 and not its @> jsonb_build_array(jsonb_build_object('product_id', r.id)) then its := its || jsonb_build_array(jsonb_build_object('product_id', r.id, 'qty', 1 + floor(random() * 2)::int)); end if;
    end loop;
    continue when its = '[]';
    who := case when random() < 0.55 then cust[1 + floor(random() * 6)::int] end;
    pay := case when who is not null and random() < 0.12 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('account_id', (array[cash, upi, upi, card])[1 + floor(random() * 4)::int], 'settle', true)) end;
    s := public.create_sale(jsonb_build_object('warehouse_id', wh, 'customer_id', who, 'items', its, 'payments', pay, 'sale_date', d, 'source', case when random() < 0.2 then 'invoice' else 'pos' end, 'due_date', case when pay = '[]' then (d + 15)::text end, 'delivery', random() < 0.08));
    update public.sales set created_at = least(d + make_interval(hours => 4 + floor(random() * 10)::int, mins => floor(random() * 60)::int), now() - interval '1 minute') where id = (s->>'id')::uuid;
  end loop;
  -- a busy yesterday and today, for the sales dashboard
  for i in 1..16 loop
    d := app.today() - (i <= 8)::int; select p.id into r from public.products p join public.stock_levels l on l.product_id = p.id and l.warehouse_id = wh where l.qty > 6 order by md5(p.id::text || i) limit 1; continue when not found;
    s := public.create_sale(jsonb_build_object('warehouse_id', wh, 'items', jsonb_build_array(jsonb_build_object('product_id', r.id, 'qty', 1 + i % 2)), 'payments', jsonb_build_array(jsonb_build_object('account_id', case when i % 3 = 0 then cash else upi end, 'settle', true)), 'sale_date', d, 'source', case when i % 5 = 0 then 'invoice' else 'pos' end));
    update public.sales set created_at = least((d + make_interval(hours => 9 + (i * 5) % 11, mins => i * 3)) at time zone 'Asia/Kolkata', now() - make_interval(mins => i)), store_id = case when i % 4 = 0 then (select id from public.stores where name = 'Market Road branch') else store_id end where id = (s->>'id')::uuid;
  end loop;
  -- within a day, a later number is a later sale
  update public.sales s set created_at = y.at from (select id, row_number() over (partition by sale_date order by number) n, sale_date from public.sales) x join (select created_at as at, row_number() over (partition by sale_date order by created_at) n, sale_date from public.sales) y using (sale_date, n) where s.id = x.id;
  for r in select id, sale_id from public.sale_items where qty = 1 order by id limit 3 loop perform public.return_sale(jsonb_build_object('sale_id', r.sale_id, 'account_id', cash, 'reason', 'Changed mind', 'items', jsonb_build_array(jsonb_build_object('sale_item_id', r.id, 'qty', 1)))); end loop;
  for i in 0..4 loop
    d := (date_trunc('month', app.today()) - make_interval(months => i))::date;
    perform public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Rent'),'account_id',bank,'amount',12000,'entry_date',d,'payee','Shop owner'));
    perform public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Electricity and utilities'),'account_id',upi,'amount',1800 + i * 130,'entry_date',least(d + 6, app.today()),'payee','Power company'));
  end loop;
  perform public.save_entry(jsonb_build_object('kind','income','category_id',(select id from public.accounts where name='Interest'),'account_id',bank,'amount',640,'note','Savings interest'));
  perform public.transfer_money(jsonb_build_object('from_id',cash,'to_id',bank,'amount',5000,'note','Cash put in the bank'));
  perform public.adjust_stock(jsonb_build_object('product_id',ids[20],'warehouse_id',wh,'direction','subtraction','qty',3,'reason','Damaged'));
  perform public.save_transfer(jsonb_build_object('from_id',wh,'to_id',wh2,'status','in_transit','items',jsonb_build_array(jsonb_build_object('product_id',ids[14],'qty',10))));
  perform public.save_quotation(jsonb_build_object('warehouse_id',wh,'customer_id',cust[4],'status','sent','valid_until',app.today() + 10,'items',jsonb_build_array(jsonb_build_object('product_id',ids[7],'qty',2))));
  insert into public.coupons(name, code, kind, value, min_total) values ('Welcome offer','WELCOME10','percent',10,500), ('Festive','FEST100','fixed',100,1000);
  insert into public.discounts(name, percent, applies_to, category_id) select 'Snack week', 5, 'category', id from public.categories where name = 'Snacks';
  perform public.issue_gift_card(jsonb_build_object('amount',1000,'account_id',cash,'customer_id',cust[2]));
  insert into public.departments(name) values ('Sales'), ('Stores'), ('Accounts'); insert into public.designations(name, department_id) select 'Sales executive', id from public.departments where name='Sales'; insert into public.designations(name, department_id) select 'Store keeper', id from public.departments where name='Stores';
  i := 0; for r in select * from (values ('Gopal Mistry',9500),('Hetal Joshi',12000),('Imran Qureshi',9000)) v(n,s) loop i := i + 1;
    insert into public.employees(code, name, salary, join_date, department_id, designation_id, shift_id, user_id) select 'EMP-00' || i, r.n, r.s, app.today() - 200 * i, (select id from public.departments where name='Sales'), (select id from public.designations where name='Sales executive'), (select id from public.shifts limit 1), case when i = 1 then adm end returning id into e;
    insert into public.attendance(employee_id, day, status, check_in, check_out, break_minutes) select e, g::date, case when extract(day from g)::int % 9 = i then 'late' else 'present' end, g + interval '3 hours 35 minutes', g + interval '12 hours 40 minutes', 45 from generate_series(app.today() - 20, app.today() - 1, interval '1 day') g where extract(isodow from g) < 7;
  end loop;
  -- pay for the last months: all paid but this one
  for i in reverse 3..0 loop
    d := (date_trunc('month', app.today()) - make_interval(months => i))::date; perform public.generate_payroll(d); continue when i = 0;
    for r in select id from public.payroll where month = d and status = 'pending' loop
      perform public.pay_payroll(r.id, bank); update public.payroll set paid_on = d + 27 where id = r.id; update public.journal_entries set entry_date = d + 27 where ref_type = 'payroll' and ref_id = r.id;
    end loop;
  end loop;
  -- who is in today
  insert into public.attendance(employee_id, day, status, check_in) select id, app.today(), case when code = 'EMP-003' then 'late' else 'present' end, greatest(app.today()::timestamp at time zone 'Asia/Kolkata', least(now() - interval '20 minutes', (app.today() + case when code = 'EMP-003' then time '10:25' else time '09:05' end) at time zone 'Asia/Kolkata')) from public.employees where code in ('EMP-002', 'EMP-003');
  insert into public.holidays(name, from_date, to_date) values ('Republic Day', make_date(extract(year from app.today())::int + 1, 1, 26), make_date(extract(year from app.today())::int + 1, 1, 26));
  insert into public.faqs(question, answer) values ('Do you deliver?','Yes, within the city.'), ('Can I return something?','Yes, within 7 days with the bill.');
  insert into public.cms_pages(title, slug, status, body) values ('About us','about-us','published','We are a small shop that sells a bit of everything.');
  insert into public.blog_categories(name) values ('News'); insert into public.blog_posts(title, slug, category_id, status, published_on, excerpt, body) select 'We are open on Sundays','open-on-sundays', id, 'published', app.today(), 'New opening hours.', E'From this month the shop is open every Sunday.\\n\\nCome and say hello.' from public.blog_categories;
  insert into public.projects(name) values ('Shop floor refresh'); insert into public.project_tasks(project_id, title, tag, stage, progress, due_date, assignees) select id, t, g, st, p, app.today() + 7, array[adm] from public.projects, (values ('Repaint the counter','Design','doing',40), ('Count the back shelves','Stock','todo',0), ('New price labels','Stock','review',90)) v(t,g,st,p);
  insert into public.contacts(name, company, phone, label) values ('Jignesh Soni','City Electricals','9000000031','Service');
  insert into public.sales_targets(store_id, month, amount) select id, date_trunc('month', app.today())::date, case when name = 'Market Road branch' then 20000 else 60000 end from public.stores;
  insert into public.discount_plans(name, percent, customer_ids) values ('Regulars', 5, cust[2:3]);
  insert into public.currencies(code, name, rate) values ('USD', 'US dollar', 90) on conflict (code) do nothing;
  insert into public.product_reviews(product_id, name, rating, body, status) values (ids[1], 'Nisha', 5, 'Clear sound and the battery lasts for days.', 'approved'), (ids[1], 'Rohan', 4, 'Good for calls.', 'approved'), (ids[4], 'Tara', 5, 'Quiet keys, fits my small desk.', 'approved'), (ids[18], 'Dev', 4, 'Keeps tea hot until evening.', 'approved'), (ids[6], 'Jaya', 3, 'Works, but a bit slow.', 'pending');
  insert into public.packages(name, price_month, price_year, user_limit, product_limit, store_limit, features, popular) values ('Starter', 499, 4990, 2, 500, 1, '{Sales counter,Stock,Basic reports}', false), ('Growth', 999, 9990, 10, 5000, 3, '{Everything in Starter,Purchases and accounts,Staff and payroll}', true), ('Business', 1999, 19990, null, null, null, '{Everything in Growth,Online shop,Help by phone}', false);
  insert into public.companies(name, contact_name, email, phone) values ('Greenleaf Stores', 'Ms Patil', 'greenleaf@example.com', '9000000051'), ('Metro Hardware', 'Mr Khan', 'metro@example.com', '9000000052'), ('Little Bookshop', 'Ms Roy', 'books@example.com', '9000000053');
  insert into public.subscriptions(company_id, package_id, cycle, amount, starts_on, ends_on) select c.id, p.id, 'year', p.price_year, app.today() - v.ago, app.today() - v.ago + 364 from (values ('Greenleaf Stores', 'Growth', 120), ('Metro Hardware', 'Business', 350), ('Little Bookshop', 'Starter', 40)) v(co, pk, ago) join public.companies c on c.name = v.co join public.packages p on p.name = v.pk;
  perform public.take_client_payment(jsonb_build_object('subscription_id', x.id, 'amount', case when y.name = 'Metro Hardware' then 10000 else x.amount end, 'paid_on', x.starts_on + 2)) from public.subscriptions x join public.companies y on y.id = x.company_id;
  insert into public.client_domains(company_id, domain, status, expires_on) select id, 'shop.greenleaf.example', 'approved', app.today() + 200 from public.companies where name = 'Greenleaf Stores';
  insert into public.feed_posts(author_id, body, feeling) values (adm, 'New headsets are on the front shelf. Please show them to customers. #NewStock #Audio', null), (adm, 'Thank you all for a great weekend at the counter! #TeamWork', '🎉 Celebrating');
  insert into public.todos(user_id, title, due_date, priority, tag) values (adm, 'Call Lakeside Wholesale about the delivery', app.today(), 'high', 'Work'), (adm, 'Print new shelf labels', app.today() + 2, 'normal', 'Store'), (adm, 'Renew the shop insurance', app.today() + 9, 'high', 'Urgent');
  insert into public.calendar_events(title, starts_on, ends_on, colour, created_by) values ('Stock count', app.today() + 1, app.today() + 1, 'orange', adm), ('Supplier visit', app.today() + 4, app.today() + 4, 'blue', adm);
  perform public.save_mail(jsonb_build_object('to_ids', jsonb_build_array(adm), 'subject', 'Stock count on Friday', 'body', E'Please close the back shelves by 6 PM.\\n\\nThe count starts right after.', 'send', true));
  perform public.save_mail(jsonb_build_object('to_ids', '[]'::jsonb, 'subject', 'New price list', 'body', 'Draft'));
  -- interest in the online shop
  insert into public.product_views(product_id, day, n) select ids[a.a], app.today() - g, 1 + (a.a * 7 + g * 3) % 9 from generate_series(1, 20) a, generate_series(0, 59) g where (a.a + g) % 3 > 0;
  insert into public.search_terms(term, day, n) select v.t, app.today() - g, greatest(1, v.w - g % 4) from (values ('headset', 9), ('rice', 7), ('shirt', 6), ('charger', 5), ('usb', 4), ('tea', 3)) v(t, w), generate_series(0, 29) g;
  update public.categories set description = 'Everything in ' || lower(name) where parent_id is null;
  update public.warehouses set email = 'store@example.com', city = 'Surat', contact_name = coalesce(contact_name, 'Mr Solanki'), phone = coalesce(phone, '9000000061') where id = wh; update public.warehouses set city = 'Surat', contact_name = 'Ms Vora', phone = '9000000062' where id = wh2;
  update public.stores set manager_id = adm where is_default;
  update public.accounts set holder = 'My Shop', account_no = '000011112222', branch = 'Ring Road', bank_code = 'TEST0000001' where id = bank;
  perform public.save_entry(jsonb_build_object('kind','expense','category_id',(select id from public.accounts where name='Marketing' and type='expense'),'amount',2400,'entry_date',app.today() - 3,'payee','Print House','reference','PH-118','paid',false));
  perform public.save_entry(jsonb_build_object('kind','income','category_id',(select id from public.accounts where name='Interest'),'amount',310,'entry_date',app.today() - 1,'payee','Bank','paid',false));
  update public.departments set head_id = (select id from public.employees where code = 'EMP-002') where name = 'Sales'; update public.shifts set week_off = '{7}';
  -- one order on its way with a courier, one refund that waits for a decision
  select id into one from public.sales where customer_id is not null and status <> 'void' and returned = 0 order by created_at desc limit 1; perform public.set_delivery(one, 'packed', null, '18 Station Road'); perform public.set_delivery(one, 'shipped', null, '18 Station Road', 'Swift Couriers', 'SW123456');
  select i.id, i.sale_id into r from public.sale_items i join public.sales z on z.id = i.sale_id where z.status <> 'void' and z.returned = 0 and z.id <> one order by z.created_at desc, i.id limit 1; perform public.request_refund(jsonb_build_object('sale_id', r.sale_id, 'reason', 'The box was open', 'items', jsonb_build_array(jsonb_build_object('sale_item_id', r.id, 'qty', 1))));
  insert into public.delivery_options(name, description, price, free_from, position) values ('Same day', 'Order before 2 PM', 60, 2000, 3) on conflict (name) do nothing;
  insert into public.locations(kind, name, code, phone_code, currency) values ('country', 'India', 'IN', '+91', 'INR') returning id into e;
  insert into public.locations(kind, parent_id, name, code) values ('state', e, 'Gujarat', 'GJ') returning id into one; insert into public.locations(kind, parent_id, name, postal_code) values ('city', one, 'Surat', '395001'), ('city', one, 'Vadodara', '390001'), ('city', one, 'Ahmedabad', '380001');
  insert into public.locations(kind, parent_id, name, code) values ('state', e, 'Maharashtra', 'MH') returning id into one; insert into public.locations(kind, parent_id, name, postal_code) values ('city', one, 'Pune', '411001'), ('city', one, 'Mumbai', '400001');
  insert into public.customer_notes(customer_id, author_id, body) values (cust[2], adm, 'Prefers a call before delivery.'), (cust[2], adm, 'Asked about bulk prices for tea.');
  insert into public.task_comments(task_id, author_id, body) select id, adm, 'The paint arrives on Thursday.' from public.project_tasks where title = 'Repaint the counter';
  insert into public.feed_posts(author_id, body, shared_id) select adm, 'Worth reading again.', id from public.feed_posts where body like 'New headsets%' limit 1;
  -- something on every page: sizes of one product, goods near their date, goods sent back, extra fields, notes and more
  insert into public.attributes(name, options) values ('Size', '{S,M,L,XL}'), ('Colour', '{Blue,White,Black}') on conflict (name) do nothing;
  select id into c from public.categories where name = 'Clothing' and parent_id is null; select id into sc from public.categories where name = 'Shirts' and parent_id = c; select id into b from public.brands where name = 'Weave Co';
  perform public.save_product(jsonb_build_object('name', 'Linen kurta', 'category_id', sc, 'brand_id', b, 'unit_id', pc, 'tax_id', g5, 'cost_price', 520, 'sell_price', 1199, 'min_qty', 4, 'warehouse_id', wh, 'tags', '["clothing","festive"]'::jsonb, 'description', 'Soft linen kurta in three sizes.', 'variants', jsonb_build_array(jsonb_build_object('label', 'M', 'opening_stock', 12), jsonb_build_object('label', 'L', 'opening_stock', 9), jsonb_build_object('label', 'XL', 'opening_stock', 3, 'sell_price', 1299))));
  select id into sc from public.categories where name = 'Snacks' and parent_id is not null; select id into b from public.brands where name = 'Crispo';
  for r in select * from (values ('Banana chips', 38, 70, 22, 12), ('Masala makhana', 95, 160, 14, 20), ('Salted almonds 200 g', 170, 260, 6, -4)) v(name, cost, price, stock, days) loop
    perform public.save_product(jsonb_build_object('name', r.name, 'category_id', sc, 'brand_id', b, 'unit_id', pc, 'tax_id', g5, 'tax_inclusive', true, 'cost_price', r.cost, 'sell_price', r.price, 'min_qty', 5, 'opening_stock', r.stock, 'warehouse_id', wh, 'tags', '["grocery"]'::jsonb, 'expiry_date', (app.today() + r.days)::text, 'description', r.name || ' by Crispo.')); end loop;
  for r in select x.id, x.purchase_id from public.purchase_items x join public.purchases z on z.id = x.purchase_id join public.stock_levels l on l.product_id = x.product_id and l.warehouse_id = z.warehouse_id where z.status = 'received' and z.paid > 0 and l.qty > 4 order by z.order_date desc, x.id limit 2 loop
    perform public.return_purchase(jsonb_build_object('purchase_id', r.purchase_id, 'account_id', bank, 'reason', 'Came damaged', 'items', jsonb_build_array(jsonb_build_object('purchase_item_id', r.id, 'qty', 1)))); end loop;
  insert into public.custom_fields(module, name, type, options) values ('customer', 'How they found us', 'select', '{Walked past,A friend,Online}'), ('product', 'Shelf', 'text', '{}'), ('supplier', 'Order day', 'text', '{}');
  insert into public.testimonials(name, role, rating, body) values ('Nisha', 'Regular customer', 5, 'Friendly people, and they always know what is in stock.'), ('Imtiaz', 'Office manager', 5, 'We order our office supplies here. Everything comes on time.'), ('Rupal', 'Neighbour', 4, 'Good prices, and open on Sundays now.');
  update public.blog_posts set tags = '{Opening hours}' where slug = 'open-on-sundays';
  insert into public.blog_posts(title, slug, category_id, tags, status, published_on, excerpt, body) select 'How to pick a headset', 'how-to-pick-a-headset', id, '{Audio,Tips}', 'published', app.today() - 12, 'Three things to look at before you buy.', E'Try it on for a few minutes. A light headset is easier to wear all day.\\n\\nAsk how long the battery lasts, and how long it takes to charge.\\n\\nThink about where you use it. For calls, the microphone matters most.' from public.blog_categories where name = 'News';
  insert into public.blog_comments(post_id, name, body, status) select id, 'Tara', 'Very useful, thank you.', 'approved' from public.blog_posts where slug = 'how-to-pick-a-headset'; insert into public.blog_comments(post_id, name, body, status) select id, 'Kunal', 'Is the shop open on public holidays too?', 'pending' from public.blog_posts where slug = 'open-on-sundays';
  insert into public.notes(user_id, title, body, category, colour, pinned) values (adm, 'Festive window', E'Lights from the back room\\nNew headsets in front\\nPrice cards in both languages', 'Store', 'orange', true), (adm, 'Ask at the next supplier visit', E'Better price for 100 cables?\\nCan they deliver on Mondays?', 'Work', 'blue', false), (adm, 'Idea', 'A small discount for people who bring their own bag.', 'Ideas', 'green', false);
  insert into public.files(name, is_folder, owner_id) values ('Price lists', true, adm), ('Shop photos', true, adm), ('Supplier papers', true, adm);
  insert into public.banned_ips(address, reason) values ('203.0.113.45', 'Many wrong passwords');
  insert into public.delete_requests(name, email, reason) values ('Former helper', 'former@example.com', 'I no longer work here.');
  insert into public.calendar_events(title, starts_on, ends_on, colour, note, created_by) values ('Festive sale', app.today() + 6, app.today() + 9, 'red', 'Discounts are set up. Put the price cards out the evening before.', adm), ('Team lunch', app.today() - 2, app.today() - 2, 'green', null, adm);
  insert into public.product_views(product_id, day, n) select id, app.today() - g, 2 from public.v_products p, generate_series(0, 6) g where p.name in ('Linen kurta', 'Banana chips', 'Masala makhana') and not p.is_heading and p.status = 'active';
  -- combo packs, batches, a stock count, the cash drawer and people waiting for a product
  select id into sc from public.categories where name = 'Chargers' and parent_id is not null;
  pid := public.save_product(jsonb_build_object('name', 'Phone starter pack', 'category_id', sc, 'unit_id', pc, 'tax_id', g18, 'sell_price', 1249, 'hsn_code', '8504', 'description', 'A fast charger, a cable and a clear case for less than one by one.', 'combo', jsonb_build_array(jsonb_build_object('product_id', ids[8], 'qty', 1), jsonb_build_object('product_id', ids[9], 'qty', 1), jsonb_build_object('product_id', ids[10], 'qty', 1))));
  perform public.create_sale(jsonb_build_object('warehouse_id', wh, 'source', 'pos', 'items', jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', 1)), 'payments', jsonb_build_array(jsonb_build_object('account_id', upi, 'settle', true))));
  perform public.save_purchase(jsonb_build_object('supplier_id', sup[2], 'warehouse_id', wh, 'status', 'received', 'order_date', app.today() - 3, 'supplier_ref', 'BILL-420', 'items', jsonb_build_array(jsonb_build_object('product_id', ids[17], 'qty', 12, 'unit_cost', 85, 'batch_no', 'GT-1042', 'expiry_date', app.today() + 40), jsonb_build_object('product_id', (select id from public.products where name = 'Banana chips'), 'qty', 20, 'unit_cost', 38, 'batch_no', 'BC-77', 'expiry_date', app.today() + 75))));
  select id into sc from public.categories where name = 'Lighting' and parent_id is not null;
  pid := public.save_product(jsonb_build_object('name', 'Desk lamp', 'category_id', sc, 'unit_id', pc, 'tax_id', g18, 'cost_price', 640, 'sell_price', 1149, 'min_qty', 2, 'opening_stock', 11, 'warehouse_id', wh, 'hsn_code', '9405', 'description', 'A lamp with a bendable arm.')); update public.stock_movements set created_at = now() - interval '105 days' where product_id = pid;
  pid := public.save_product(jsonb_build_object('name', 'Table fan', 'category_id', sc, 'unit_id', pc, 'tax_id', g18, 'cost_price', 890, 'sell_price', 1499, 'min_qty', 2, 'hsn_code', '8414', 'description', 'A small quiet fan for a desk.'));
  insert into public.stock_alerts(product_id, name, phone, created_at) values (pid, 'Kunal', '9000000071', now() - interval '2 days'), (pid, 'Tara', '9000000072', now() - interval '5 hours'), (ids[1], 'Imtiaz', '9000000073', now() - interval '4 days');
  perform public.finish_count(jsonb_build_object('warehouse_id', wh, 'note', 'Front shelf', 'items', (select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'counted', l.qty - case when l.product_id = ids[10] then 1 else 0 end)) from public.stock_levels l where l.warehouse_id = wh and l.product_id in (ids[5], ids[9], ids[10]))));
  -- the books were written over the past months, not all today
  update public.journal_entries set created_at = least(now(), (entry_date + time '12:00') at time zone 'Asia/Kolkata');
  one := public.open_till(cash, 2000); update public.cash_sessions set opened_at = now() + interval '1 second' where id = one;
  perform public.close_till(one, 1980, '{}', 'Gave change for a 20 rupee note');
  update public.cash_sessions set opened_at = (app.today() - 1 + time '09:00') at time zone 'Asia/Kolkata', closed_at = (app.today() - 1 + time '20:30') at time zone 'Asia/Kolkata' where id = one; update public.cash_sessions x set parts = app.till_parts(x) where id = one;
  update public.cash_sessions x set expected = opening + (select coalesce(sum(value::numeric), 0) from jsonb_each_text(x.parts)) where id = one; update public.cash_sessions set counted = expected + difference where id = one;
  update public.customers set credit_limit = 25000 where id = cust[4]; update public.customers set credit_limit = 5000 where id = cust[1];
  -- the list of products shows the newest first
  update public.products p set created_at = now() - make_interval(hours => 30 * z.n::int) from (select id, row_number() over (order by sku desc) n from public.products) z where z.id = p.id;
end $$;
`,t=`-- Test shop only: more sign-ins, with work for each of them. Runs after sample-data.sql.
do $$
declare r record; u uuid; adm uuid := (select id from public.profiles order by created_at limit 1); e uuid; s uuid := (select id from public.stores where is_default);
begin
  for r in select * from (values
    ('00000000-0000-4000-a000-000000000002','Manoj Manager','manager@example.com','Manager'), ('00000000-0000-4000-a000-000000000003','Kavya Cashier','cashier@example.com','Cashier'),
    ('00000000-0000-4000-a000-000000000004','Suresh Store','stock@example.com','Store keeper'), ('00000000-0000-4000-a000-000000000005','Anita Accounts','accounts@example.com','Accountant'),
    ('00000000-0000-4000-a000-000000000006','Harish HR','hr@example.com','HR'), ('00000000-0000-4000-a000-000000000007','Dinesh Delivery','delivery@example.com','Delivery staff'),
    ('00000000-0000-4000-a000-000000000008','Neel New','new@example.com',null), ('00000000-0000-4000-a000-000000000009','Sunita Super','superadmin@example.com','Super admin')) v(id, name, email, role)
  loop
    insert into auth.users(id, email, encrypted_password, raw_user_meta_data) values (r.id::uuid, r.email, 'demo1234', jsonb_build_object('full_name', r.name));
    if r.role is not null then update public.profiles set status = 'active', role_id = (select id from public.roles where name = r.role), store_id = s, phone = '90000001' || right(r.id, 2) where id = r.id::uuid; end if;
  end loop;
  -- the first person became the super admin; now that there is another one, Asha is an ordinary admin
  update public.profiles set role_id = (select id from public.roles where name = 'Admin') where id = adm;
  -- staff records tied to the sign-ins, so clocking in, leave and payslips work for them
  update public.employees set user_id = '00000000-0000-4000-a000-000000000002' where code = 'EMP-002'; update public.employees set user_id = '00000000-0000-4000-a000-000000000003' where code = 'EMP-003';
  insert into public.employees(code, name, salary, join_date, department_id, designation_id, shift_id, user_id) select 'EMP-00' || v.n, v.name, v.pay, app.today() - 100 * v.n, (select id from public.departments where name = 'Stores'), (select id from public.designations where name = 'Store keeper'), (select id from public.shifts limit 1), v.u::uuid from (values (4,'Suresh Store',8500,'00000000-0000-4000-a000-000000000004'), (5,'Dinesh Delivery',8000,'00000000-0000-4000-a000-000000000007')) v(n, name, pay, u);
  insert into public.attendance(employee_id, day, status, check_in, check_out, break_minutes) select id, g::date, 'present', (g::date + time '09:02') at time zone 'Asia/Kolkata', (g::date + time '18:10') at time zone 'Asia/Kolkata', 40 from public.employees, generate_series(app.today() - 20, app.today() - 1, interval '1 day') g where code in ('EMP-004', 'EMP-005') and extract(isodow from g) < 7;
  insert into public.attendance(employee_id, day, status) select id, app.today(), 'absent' from public.employees where code = 'EMP-004';
  update public.employees set name = 'Manoj Manager' where code = 'EMP-002'; update public.employees set name = 'Kavya Cashier' where code = 'EMP-003';
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason) select e2.id, t.id, app.today() + 3, app.today() + 4, 'Family function' from public.employees e2, lateral (select id from public.leave_types order by name limit 1) t where e2.code = 'EMP-003';
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason, status) select e2.id, t.id, app.today() - 12, app.today() - 11, 'Not well', 'approved' from public.employees e2, lateral (select id from public.leave_types order by name desc limit 1) t where e2.code = 'EMP-002';
  perform public.generate_payroll(date_trunc('month', app.today())::date);
  -- who sold what
  update public.sales set created_by = case when ('x' || left(md5(id::text), 2))::bit(8)::int % 10 < 5 then '00000000-0000-4000-a000-000000000003'::uuid when ('x' || left(md5(id::text), 2))::bit(8)::int % 10 < 8 then '00000000-0000-4000-a000-000000000002'::uuid else adm end;
  -- deliveries for the delivery sign-in
  update public.sales set delivery_status = 'pending', delivery_address = '12 Lake Road' where id in (select id from public.sales where customer_id is not null and status <> 'void' order by created_at desc limit 5);
  update public.sales set delivery_staff_id = '00000000-0000-4000-a000-000000000007', delivery_address = coalesce(delivery_address, '4 Hill Street') where delivery_status <> 'none';
  update public.sales set delivery_status = 'shipped' where id in (select id from public.sales where delivery_status = 'pending' order by created_at limit 2);
  insert into public.chat_messages(sender_id, recipient_id, body) values ('00000000-0000-4000-a000-000000000002', adm, 'Good morning. The new headsets are on the shelf.'), ('00000000-0000-4000-a000-000000000003', adm, 'Can I take Friday off? I have sent a leave request.'), ('00000000-0000-4000-a000-000000000004', null, 'The stock count starts at 6 PM on Friday.'), (adm, '00000000-0000-4000-a000-000000000002', 'Thank you. Please put the price cards next to them.'), ('00000000-0000-4000-a000-000000000005', adm, 'The supplier bills for this month are entered.');
  insert into public.calls(caller_id, callee_id, kind, status, started_at, answered_at, ended_at) values ('00000000-0000-4000-a000-000000000002', adm, 'audio', 'ended', now() - interval '26 hours', now() - interval '26 hours' + interval '8 seconds', now() - interval '26 hours' + interval '3 minutes'), ('00000000-0000-4000-a000-000000000004', adm, 'audio', 'missed', now() - interval '5 hours', null, null), (adm, '00000000-0000-4000-a000-000000000005', 'video', 'ended', now() - interval '3 hours', now() - interval '3 hours' + interval '6 seconds', now() - interval '3 hours' + interval '7 minutes');
  perform public.save_mail(jsonb_build_object('to_ids', jsonb_build_array('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000003'), 'subject', 'Festive sale next week', 'body', E'The sale runs for four days. Please read the price list before it starts.\\n\\nAsk me if anything is unclear.', 'send', true));
  update public.settings set shop_enabled = true, show_pricing = true, company_name = 'Test Shop', phone = '9000000000', address = '1 Main Street', loyalty_spend = 100 where id = 1;
  -- the activity page: only what people did, spread over the last days
  delete from public.activity_log where actor_id is null or id not in (select id from public.activity_log where actor_id is not null order by id desc limit 60);
  update public.activity_log a set created_at = now() - make_interval(mins => 47 * z.n::int) from (select id, row_number() over (order by id desc) n from public.activity_log) z where z.id = a.id;
  perform set_config('request.jwt.claim.sub', '', true);
  perform public.place_order(jsonb_build_object('name', 'Web Visitor', 'phone', '9000000099', 'address', '5 Garden Street', 'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from (select id from public.products where status = 'active' order by name limit 2) q)));
end $$;
`,n={"Wireless headset":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTMgMTRoM2EyIDIgMCAwIDEgMiAydjNhMiAyIDAgMCAxLTIgMkg1YTIgMiAwIDAgMS0yLTJ2LTdhOSA5IDAgMCAxIDE4IDB2N2EyIDIgMCAwIDEtMiAyaC0xYTIgMiAwIDAgMS0yLTJ2LTNhMiAyIDAgMCAxIDItMmgzIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0ibTcgNyAxMCAxMC01IDVWMmw1IDVMNyAxNyI+PC9wYXRoPjxsaW5lIHgxPSIxOCIgeDI9IjIxIiB5MT0iMTIiIHkyPSIxMiI+PC9saW5lPjxsaW5lIHgxPSIzIiB4Mj0iNiIgeTE9IjEyIiB5Mj0iMTIiPjwvbGluZT48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTMgMTFoM2EyIDIgMCAwIDEgMiAydjNhMiAyIDAgMCAxLTIgMkg1YTIgMiAwIDAgMS0yLTJ6bTAgMGE5IDkgMCAxIDEgMTggMG0wIDB2NWEyIDIgMCAwIDEtMiAyaC0xYTIgMiAwIDAgMS0yLTJ2LTNhMiAyIDAgMCAxIDItMnoiPjwvcGF0aD48cGF0aCBkPSJNMjEgMTZ2MmE0IDQgMCAwIDEtNCA0aC01Ij48L3BhdGg+PC9zdmc+PC9zdmc+`],"Pocket speaker":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHJlY3Qgd2lkdGg9IjE2IiBoZWlnaHQ9IjIwIiB4PSI0IiB5PSIyIiByeD0iMiI+PC9yZWN0PjxwYXRoIGQ9Ik0xMiA2aC4wMSI+PC9wYXRoPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTQiIHI9IjQiPjwvY2lyY2xlPjxwYXRoIGQ9Ik0xMiAxNGguMDEiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTExIDQuNzAyYS43MDUuNzA1IDAgMCAwLTEuMjAzLS40OThMNi40MTMgNy41ODdBMS40IDEuNCAwIDAgMSA1LjQxNiA4SDNhMSAxIDAgMCAwLTEgMXY2YTEgMSAwIDAgMCAxIDFoMi40MTZhMS40IDEuNCAwIDAgMSAuOTk3LjQxM2wzLjM4MyAzLjM4NEEuNzA1LjcwNSAwIDAgMCAxMSAxOS4yOTh6Ij48L3BhdGg+PHBhdGggZD0iTTE2IDlhNSA1IDAgMCAxIDAgNiI+PC9wYXRoPjxwYXRoIGQ9Ik0xOS4zNjQgMTguMzY0YTkgOSAwIDAgMCAwLTEyLjcyOCI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIxIDE2VjNhMSAxIDAgMCAwLTEuMjgtLjk2bC0xMCAyLjkxN2ExIDEgMCAwIDAtLjcyLjk2VjE5Ij48L3BhdGg+PGNpcmNsZSBjeD0iMTgiIGN5PSIxNiIgcj0iMyI+PC9jaXJjbGU+PGNpcmNsZSBjeD0iNiIgY3k9IjE5IiByPSIzIj48L2NpcmNsZT48L3N2Zz48L3N2Zz4=`],"Wired earphones":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTYgOC41YTYuNSA2LjUgMCAxIDEgMTMgMGMwIDYtNiA2LTYgMTBhMy41IDMuNSAwIDEgMS03IDAiPjwvcGF0aD48cGF0aCBkPSJNMTUgOC41YTIuNSAyLjUgMCAwIDAtNSAwdjFhMiAyIDAgMSAxIDAgNCI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0ibTE5IDYtNS4yLTMuOWEuNS41IDAgMCAwLS44LjRWMTgiPjwvcGF0aD48Y2lyY2xlIGN4PSI5IiBjeT0iMTgiIHI9IjQiPjwvY2lyY2xlPjwvc3ZnPjwvc3ZnPg==`],"Slim keyboard":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEwIDhoLjAxIj48L3BhdGg+PHBhdGggZD0iTTEyIDEyaC4wMSI+PC9wYXRoPjxwYXRoIGQ9Ik0xNCA4aC4wMSI+PC9wYXRoPjxwYXRoIGQ9Ik0xNiAxMmguMDEiPjwvcGF0aD48cGF0aCBkPSJNMTggOGguMDEiPjwvcGF0aD48cGF0aCBkPSJNNiA4aC4wMSI+PC9wYXRoPjxwYXRoIGQ9Ik03IDE2aDEwIj48L3BhdGg+PHBhdGggZD0iTTggMTJoLjAxIj48L3BhdGg+PHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjE2IiB4PSIyIiB5PSI0IiByeD0iMiI+PC9yZWN0Pjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE1IDZ2MTJhMyAzIDAgMSAwIDMtM0g2YTMgMyAwIDEgMCAzIDNWNmEzIDMgMCAxIDAtMyAzaDEyYTMgMyAwIDEgMC0zLTMiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Quiet mouse":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHJlY3QgeD0iNSIgeT0iMiIgd2lkdGg9IjE0IiBoZWlnaHQ9IjIwIiByeD0iNyI+PC9yZWN0PjxwYXRoIGQ9Ik0xMiA2djQiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEzLjk3IDE1Ljc2YTMgMyAwIDAgMSAxLjgtMS44bDUuNzEtMi4wOGExIDEgMCAwIDAtLjEtMS44bC0xNy03YTEgMSAwIDAgMC0xLjMgMS4zbDcgMTdhMSAxIDAgMCAwIDEuODYtLjA0eiI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`],"USB drive 64 GB":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PGNpcmNsZSBjeD0iMTAiIGN5PSI3IiByPSIxIj48L2NpcmNsZT48Y2lyY2xlIGN4PSI0IiBjeT0iMjAiIHI9IjEiPjwvY2lyY2xlPjxwYXRoIGQ9Ik00LjcgMTkuMyAxOSA1Ij48L3BhdGg+PHBhdGggZD0ibTIxIDMtMyAxIDIgMloiPjwvcGF0aD48cGF0aCBkPSJNOS4yNiA3LjY4IDUgMTJsMiA1Ij48L3BhdGg+PHBhdGggZD0ibTEwIDE0IDUgMiAzLjUtMy41Ij48L3BhdGg+PHBhdGggZD0ibTE4IDEyIDEtMSAxIDEtMSAxWiI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEwIDE2aC4wMSI+PC9wYXRoPjxwYXRoIGQ9Ik0yLjIxMiAxMS41NzdhMiAyIDAgMCAwLS4yMTIuODk2VjE4YTIgMiAwIDAgMCAyIDJoMTZhMiAyIDAgMCAwIDItMnYtNS41MjdhMiAyIDAgMCAwLS4yMTItLjg5NkwxOC41NSA1LjExQTIgMiAwIDAgMCAxNi43NiA0SDcuMjRhMiAyIDAgMCAwLTEuNzkgMS4xMXoiPjwvcGF0aD48cGF0aCBkPSJNMjEuOTQ2IDEyLjAxM0gyLjA1NCI+PC9wYXRoPjxwYXRoIGQ9Ik02IDE2aC4wMSI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`],"Monitor 24 inch":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjE0IiB4PSIyIiB5PSIzIiByeD0iMiI+PC9yZWN0PjxsaW5lIHgxPSI4IiB4Mj0iMTYiIHkxPSIyMSIgeTI9IjIxIj48L2xpbmU+PGxpbmUgeDE9IjEyIiB4Mj0iMTIiIHkxPSIxNyIgeTI9IjIxIj48L2xpbmU+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE1LjAzMyA5LjQ0YS42NDcuNjQ3IDAgMCAxIDAgMS4xMmwtNC4wNjUgMi4zNTJhLjY0NS42NDUgMCAwIDEtLjk2OC0uNTZWNy42NDhhLjY0NS42NDUgMCAwIDEgLjk2Ny0uNTZ6Ij48L3BhdGg+PHBhdGggZD0iTTEyIDE3djQiPjwvcGF0aD48cGF0aCBkPSJNOCAyMWg4Ij48L3BhdGg+PHJlY3QgeD0iMiIgeT0iMyIgd2lkdGg9IjIwIiBoZWlnaHQ9IjE0IiByeD0iMiI+PC9yZWN0Pjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0ibTE3IDItNSA1LTUtNSI+PC9wYXRoPjxyZWN0IHdpZHRoPSIyMCIgaGVpZ2h0PSIxNSIgeD0iMiIgeT0iNyIgcng9IjIiPjwvcmVjdD48L3N2Zz48L3N2Zz4=`],"Fast charger 30 W":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTYuMyAyMC4zYTIuNCAyLjQgMCAwIDAgMy40IDBMMTIgMThsLTYtNi0yLjMgMi4zYTIuNCAyLjQgMCAwIDAgMCAzLjRaIj48L3BhdGg+PHBhdGggZD0ibTIgMjIgMy0zIj48L3BhdGg+PHBhdGggZD0iTTcuNSAxMy41IDEwIDExIj48L3BhdGg+PHBhdGggZD0iTTEwLjUgMTYuNSAxMyAxNCI+PC9wYXRoPjxwYXRoIGQ9Im0xOCAzLTQgNGg2bC00IDQiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0ibTExIDctMyA1aDRsLTMgNSI+PC9wYXRoPjxwYXRoIGQ9Ik0xNC44NTYgNkgxNmEyIDIgMCAwIDEgMiAydjhhMiAyIDAgMCAxLTIgMmgtMi45MzUiPjwvcGF0aD48cGF0aCBkPSJNMjIgMTR2LTQiPjwvcGF0aD48cGF0aCBkPSJNNS4xNCAxOEg0YTIgMiAwIDAgMS0yLTJWOGEyIDIgMCAwIDEgMi0yaDIuOTM2Ij48L3BhdGg+PC9zdmc+PC9zdmc+`],"USB-C cable 1 m":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE3IDE5YTEgMSAwIDAgMS0xLTF2LTJhMiAyIDAgMCAxIDItMmgyYTIgMiAwIDAgMSAyIDJ2MmExIDEgMCAwIDEtMSAxeiI+PC9wYXRoPjxwYXRoIGQ9Ik0xNyAyMXYtMiI+PC9wYXRoPjxwYXRoIGQ9Ik0xOSAxNFY2LjVhMSAxIDAgMCAwLTcgMHYxMWExIDEgMCAwIDEtNyAwVjEwIj48L3BhdGg+PHBhdGggZD0iTTIxIDIxdi0yIj48L3BhdGg+PHBhdGggZD0iTTMgNVYzIj48L3BhdGg+PHBhdGggZD0iTTQgMTBhMiAyIDAgMCAxLTItMlY2YTEgMSAwIDAgMSAxLTFoNGExIDEgMCAwIDEgMSAxdjJhMiAyIDAgMCAxLTIgMnoiPjwvcGF0aD48cGF0aCBkPSJNNyA1VjMiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Clear phone case":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHJlY3QgeD0iNiIgeT0iMiIgd2lkdGg9IjEyIiBoZWlnaHQ9IjIwIiByeD0iMiIgcnk9IjIiPjwvcmVjdD48cGF0aCBkPSJNMTIgMThoLjAxIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIwIDEzYzAgNS0zLjUgNy41LTcuNjYgOC45NWExIDEgMCAwIDEtLjY3LS4wMUM3LjUgMjAuNSA0IDE4IDQgMTNWNmExIDEgMCAwIDEgMS0xYzIgMCA0LjUtMS4yIDYuMjQtMi43MmExLjE3IDEuMTcgMCAwIDEgMS41MiAwQzE0LjUxIDMuODEgMTcgNSAxOSA1YTEgMSAwIDAgMSAxIDF6Ij48L3BhdGg+PHBhdGggZD0ibTkgMTIgMiAyIDQtNCI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`],"Cotton shirt blue":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIwLjM4IDMuNDYgMTYgMmE0IDQgMCAwIDEtOCAwTDMuNjIgMy40NmEyIDIgMCAwIDAtMS4zNCAyLjIzbC41OCAzLjQ3YTEgMSAwIDAgMCAuOTkuODRINnYxMGMwIDEuMS45IDIgMiAyaDhhMiAyIDAgMCAwIDItMlYxMGgyLjE1YTEgMSAwIDAgMCAuOTktLjg0bC41OC0zLjQ3YTIgMiAwIDAgMC0xLjM0LTIuMjMiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PGNpcmNsZSBjeD0iNiIgY3k9IjYiIHI9IjMiPjwvY2lyY2xlPjxwYXRoIGQ9Ik04LjEyIDguMTIgMTIgMTIiPjwvcGF0aD48cGF0aCBkPSJNMjAgNCA4LjEyIDE1Ljg4Ij48L3BhdGg+PGNpcmNsZSBjeD0iNiIgY3k9IjE4IiByPSIzIj48L2NpcmNsZT48cGF0aCBkPSJNMTQuOCAxNC44IDIwIDIwIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIxLjMgMTUuM2EyLjQgMi40IDAgMCAxIDAgMy40bC0yLjYgMi42YTIuNCAyLjQgMCAwIDEtMy40IDBMMi43IDguN2EyLjQxIDIuNDEgMCAwIDEgMC0zLjRsMi42LTIuNmEyLjQxIDIuNDEgMCAwIDEgMy40IDBaIj48L3BhdGg+PHBhdGggZD0ibTE0LjUgMTIuNSAyLTIiPjwvcGF0aD48cGF0aCBkPSJtMTEuNSA5LjUgMi0yIj48L3BhdGg+PHBhdGggZD0ibTguNSA2LjUgMi0yIj48L3BhdGg+PHBhdGggZD0ibTE3LjUgMTUuNSAyLTIiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Plain T-shirt white":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIwLjM4IDMuNDYgMTYgMmE0IDQgMCAwIDEtOCAwTDMuNjIgMy40NmEyIDIgMCAwIDAtMS4zNCAyLjIzbC41OCAzLjQ3YTEgMSAwIDAgMCAuOTkuODRINnYxMGMwIDEuMS45IDIgMiAyaDhhMiAyIDAgMCAwIDItMlYxMGgyLjE1YTEgMSAwIDAgMCAuOTktLjg0bC41OC0zLjQ3YTIgMiAwIDAgMC0xLjM0LTIuMjMiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Rain jacket":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTQgMTQuODk5QTcgNyAwIDEgMSAxNS43MSA4aDEuNzlhNC41IDQuNSAwIDAgMSAyLjUgOC4yNDIiPjwvcGF0aD48cGF0aCBkPSJNMTYgMTR2NiI+PC9wYXRoPjxwYXRoIGQ9Ik04IDE0djYiPjwvcGF0aD48cGF0aCBkPSJNMTIgMTZ2NiI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEyIDEzdjdhMiAyIDAgMCAwIDQgMCI+PC9wYXRoPjxwYXRoIGQ9Ik0xMiAydjIiPjwvcGF0aD48cGF0aCBkPSJNMjAuOTkyIDEzYTEgMSAwIDAgMCAuOTctMS4yNzQgMTAuMjg0IDEwLjI4NCAwIDAgMC0xOS45MjMgMEExIDEgMCAwIDAgMyAxM3oiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Basmati rice":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIgMjIgMTYgOCI+PC9wYXRoPjxwYXRoIGQ9Ik0zLjQ3IDEyLjUzIDUgMTFsMS41MyAxLjUzYTMuNSAzLjUgMCAwIDEgMCA0Ljk0TDUgMTlsLTEuNTMtMS41M2EzLjUgMy41IDAgMCAxIDAtNC45NCI+PC9wYXRoPjxwYXRoIGQ9Ik03LjQ3IDguNTMgOSA3bDEuNTMgMS41M2EzLjUgMy41IDAgMCAxIDAgNC45NEw5IDE1bC0xLjUzLTEuNTNhMy41IDMuNSAwIDAgMSAwLTQuOTQiPjwvcGF0aD48cGF0aCBkPSJNMTEuNDcgNC41MyAxMyAzbDEuNTMgMS41M2EzLjUgMy41IDAgMCAxIDAgNC45NEwxMyAxMWwtMS41My0xLjUzYTMuNSAzLjUgMCAwIDEgMC00Ljk0Ij48L3BhdGg+PHBhdGggZD0iTTIwIDJoMnYyYTQgNCAwIDAgMS00IDRoLTJWNmE0IDQgMCAwIDEgNC00Ij48L3BhdGg+PHBhdGggZD0iTTExLjQ3IDE3LjQ3IDEzIDE5bC0xLjUzIDEuNTNhMy41IDMuNSAwIDAgMS00Ljk0IDBMNSAxOWwxLjUzLTEuNTNhMy41IDMuNSAwIDAgMSA0Ljk0IDAiPjwvcGF0aD48cGF0aCBkPSJNMTUuNDcgMTMuNDcgMTcgMTVsLTEuNTMgMS41M2EzLjUgMy41IDAgMCAxLTQuOTQgMEw5IDE1bDEuNTMtMS41M2EzLjUgMy41IDAgMCAxIDQuOTQgMCI+PC9wYXRoPjxwYXRoIGQ9Ik0xOS40NyA5LjQ3IDIxIDExbC0xLjUzIDEuNTNhMy41IDMuNSAwIDAgMS00Ljk0IDBMMTMgMTFsMS41My0xLjUzYTMuNSAzLjUgMCAwIDEgNC45NCAwIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIgMTJoMjAiPjwvcGF0aD48cGF0aCBkPSJNMjAgMTJ2OGEyIDIgMCAwIDEtMiAySDZhMiAyIDAgMCAxLTItMnYtOCI+PC9wYXRoPjxwYXRoIGQ9Im00IDggMTYtNCI+PC9wYXRoPjxwYXRoIGQ9Im04Ljg2IDYuNzgtLjQ1LTEuODFhMiAyIDAgMCAxIDEuNDUtMi40M2wxLjk0LS40OGEyIDIgMCAwIDEgMi40MyAxLjQ2bC40NSAxLjgiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Toor dal":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEwLjE2NSA2LjU5OEM5Ljk1NCA3LjQ3OCA5LjY0IDguMzYgOSA5cy0xLjUyMS45NTQtMi40MDIgMS4xNjVBNiA2IDAgMCAwIDggMjJjNy43MzIgMCAxNC02LjI2OCAxNC0xNGE2IDYgMCAwIDAtMTEuODM1LTEuNDAyIj48L3BhdGg+PHBhdGggZD0iTTUuMzQxIDEwLjYyYTQgNCAwIDEgMCA1LjI3OS01LjI4Ij48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTExLjI0OCAzYy4yNzMuMS44MDguNTMuNzQ3IDEuMzYtLjA1LjgzLS45MzggMS4yLS45ODkgMi4wMi0uMDYuNzguMzMzIDEuMjQuNzI3IDEuNjIiPjwvcGF0aD48cGF0aCBkPSJNMTYuMjUyIDNjLjI2OC4xLjc5NC41My43NDUgMS4zNi0uMDYuODMtLjkyMyAxLjItLjk5MyAyLjAyLS4wNS43OC4zMzggMS4yNC43MjUgMS42MiI+PC9wYXRoPjxwYXRoIGQ9Ik0xOS41IDEyIDIyIDYiPjwvcGF0aD48cGF0aCBkPSJNNCAxMmExIDEgMCAwIDAtLjk5IDEuMTMzQTkgOSAwIDAgMCAxMiAyMWE5IDkgMCAwIDAgOC45OS03Ljg2N0ExIDEgMCAwIDAgMjAgMTJ6Ij48L3BhdGg+PHBhdGggZD0iTTYuMjUyIDNjLjI2OC4xLjc5NC41My43NDUgMS4zNi0uMDYuODMtLjkyMyAxLjItLjk5MyAyLjAyLS4wNS43OC4zMzggMS4yNC43MzUgMS42MiI+PC9wYXRoPjxwYXRoIGQ9Ik03IDIxaDEwIj48L3BhdGg+PC9zdmc+PC9zdmc+`],"Roasted peanuts":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE2Ljg0NyA1Ljg0NyAyMCA5YTcuMjMgNy4yMyAwIDAgMSAxLjU1MSA3LjUxNkMyMS4yNDEgMTcuMzUyIDIxIDE3LjkzMiAyMSAxOXYxYTEgMSAwIDAgMS0xIDFoLTFjLTEuMDY5IDAtMS42NDguMjQyLTIuNDg1LjU1MkE3LjIgNy4yIDAgMCAxIDkuMDAyIDIwbC0zLjE1NS0zLjE1MyI+PC9wYXRoPjxwYXRoIGQ9Ik0xOC4yMSA1LjQzYy0xLjcxLjY5LTUuMDcgMS4wNy02LjcxIDEuMDcuNDYgMS4zOC45MSAyLjc0LjYxIDQuODhhLjg4Ljg4IDAgMCAxLS43My43NGMtMS43OC4yOC0zLjU0LS4xNy00Ljg4LS42MiAwIDEuNjQtLjM4IDUtMS4wNyA2LjcxLS4yMS41Mi0uODIuNTUtMS4xNy4xMkExMCAxMCAwIDAgMSAxOC4zMyA0LjI2Yy40My4zNS40Ljk3LS4xMiAxLjE3Ij48L3BhdGg+PHBhdGggZD0iTTQuOTMgNC45MyAzIDNhLjcuNyAwIDAgMSAwLTEiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Green tea 100 g":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTExIDIwYTEwIDEwIDAgMCAwIDEwLTEwIDI1LjkgMjUuOSAwIDAgMC0xLjA0LTcuMjgxIDEgMSAwIDAgMC0xLjc1NS0uMzI1QzE1LjgzMyA1LjUgMTMgNS41IDkuOCA2LjFBNyA3IDAgMCAwIDExIDIwIj48L3BhdGg+PHBhdGggZD0iTTIgMjFhNSA1IDAgMCAxIDIuOTExLTQuNTQ0QzcuNjEzIDE1LjIxMiA4LjM1MSAxNS4yNCAxMSAxMyI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEwIDJ2MiI+PC9wYXRoPjxwYXRoIGQ9Ik0xNCAydjIiPjwvcGF0aD48cGF0aCBkPSJNMTYgOGExIDEgMCAwIDEgMSAxdjhhNCA0IDAgMCAxLTQgNEg3YTQgNCAwIDAgMS00LTRWOWExIDEgMCAwIDEgMS0xaDE0YTQgNCAwIDEgMSAwIDhoLTEiPjwvcGF0aD48cGF0aCBkPSJNNiAydjIiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Steel bottle 1 L":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTggMmg4Ij48L3BhdGg+PHBhdGggZD0iTTkgMnYyLjc4OWE0IDQgMCAwIDEtLjY3MiAyLjIxOWwtLjY1Ni45ODRBNCA0IDAgMCAwIDcgMTAuMjEyVjIwYTIgMiAwIDAgMCAyIDJoNmEyIDIgMCAwIDAgMi0ydi05Ljc4OWE0IDQgMCAwIDAtLjY3Mi0yLjIxOWwtLjY1Ni0uOTg0QTQgNCAwIDAgMSAxNSA0Ljc4OFYyIj48L3BhdGg+PHBhdGggZD0iTTcgMTVhNi40NyA2LjQ3IDAgMCAxIDUgMCA2LjQ3IDYuNDcgMCAwIDAgNSAwIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTUuMTE2IDQuMTA0QTEgMSAwIDAgMSA2LjExIDNoMTEuNzhhMSAxIDAgMCAxIC45OTQgMS4xMDVMMTcuMTkgMjAuMjFBMiAyIDAgMCAxIDE1LjIgMjJIOC44YTIgMiAwIDAgMS0yLTEuNzl6Ij48L3BhdGg+PHBhdGggZD0iTTYgMTJhNSA1IDAgMCAxIDYgMCA1IDUgMCAwIDAgNiAwIj48L3BhdGg+PC9zdmc+PC9zdmc+`],"Lunch box":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTMgMnY3YzAgMS4xLjkgMiAyIDJoNGEyIDIgMCAwIDAgMi0yVjIiPjwvcGF0aD48cGF0aCBkPSJNNyAydjIwIj48L3BhdGg+PHBhdGggZD0iTTIxIDE1VjJhNSA1IDAgMCAwLTUgNXY2YzAgMS4xLjkgMiAyIDJ6bTAgMHY3Ij48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0ibTIuMzcgMTEuMjIzIDguMzcyLTYuNzc3YTIgMiAwIDAgMSAyLjUxNiAwbDguMzcxIDYuNzc3Ij48L3BhdGg+PHBhdGggZD0iTTIxIDE1YTEgMSAwIDAgMSAxIDF2MmExIDEgMCAwIDEtMSAxaC01LjI1Ij48L3BhdGg+PHBhdGggZD0iTTMgMTVhMSAxIDAgMCAwLTEgMXYyYTEgMSAwIDAgMCAxIDFoOSI+PC9wYXRoPjxwYXRoIGQ9Im02LjY3IDE1IDYuMTMgNC42YTIgMiAwIDAgMCAyLjgtLjRsMy4xNS00LjIiPjwvcGF0aD48cmVjdCB3aWR0aD0iMjAiIGhlaWdodD0iNCIgeD0iMiIgeT0iMTEiIHJ4PSIxIj48L3JlY3Q+PC9zdmc+PC9zdmc+`],"LED bulb 9 W":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE1IDE0Yy4yLTEgLjctMS43IDEuNS0yLjUgMS0uOSAxLjUtMi4yIDEuNS0zLjVBNiA2IDAgMCAwIDYgOGMwIDEgLjIgMi4yIDEuNSAzLjUuNy43IDEuMyAxLjUgMS41IDIuNSI+PC9wYXRoPjxwYXRoIGQ9Ik05IDE4aDYiPjwvcGF0aD48cGF0aCBkPSJNMTAgMjJoNCI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEwLjI5MyAyLjI5M2ExIDEgMCAwIDEgMS40MTQgMGwyLjUgMi41IDUuOTk0IDEuMjI3YTEgMSAwIDAgMSAuNTA2IDEuNjg3bC03IDdhMSAxIDAgMCAxLTEuNjg3LS41MDZsLTEuMjI3LTUuOTk0LTIuNS0yLjVhMSAxIDAgMCAxIDAtMS40MTR6Ij48L3BhdGg+PHBhdGggZD0ibTE0LjIwNyA0Ljc5My0zLjQxNCAzLjQxNCI+PC9wYXRoPjxwYXRoIGQ9Ik0zIDIwYTIgMiAwIDAgMSAyLTJoNGEyIDIgMCAwIDEgMiAydjFhMSAxIDAgMCAxLTEgMUg0YTEgMSAwIDAgMS0xLTF6Ij48L3BhdGg+PHBhdGggZD0ibTkuMDg2IDYuNS00Ljc5MyA0Ljc5M2ExIDEgMCAwIDAtLjE4IDEuMTdMNyAxOCI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`],"Linen kurta":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmMGQ2Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZlMGFiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYTY1ZjAwIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNhNjVmMDAiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTIwLjM4IDMuNDYgMTYgMmE0IDQgMCAwIDEtOCAwTDMuNjIgMy40NmEyIDIgMCAwIDAtMS4zNCAyLjIzbC41OCAzLjQ3YTEgMSAwIDAgMCAuOTkuODRINnYxMGMwIDEuMS45IDIgMiAyaDhhMiAyIDAgMCAwIDItMlYxMGgyLjE1YTEgMSAwIDAgMCAuOTktLjg0bC41OC0zLjQ3YTIgMiAwIDAgMC0xLjM0LTIuMjMiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEyIDVhMyAzIDAgMSAxIDMgM20tMy0zYTMgMyAwIDEgMC0zIDNtMy0zdjFNOSA4YTMgMyAwIDEgMCAzIDNNOSA4aDFtNSAwYTMgMyAwIDEgMS0zIDNtMy0zaC0xbS0yIDN2LTEiPjwvcGF0aD48Y2lyY2xlIGN4PSIxMiIgY3k9IjgiIHI9IjIiPjwvY2lyY2xlPjxwYXRoIGQ9Ik0xMiAxMHYxMiI+PC9wYXRoPjxwYXRoIGQ9Ik0xMiAyMmM0LjIgMCA3LTEuNjY3IDctNS00LjIgMC03IDEuNjY3LTcgNSI+PC9wYXRoPjxwYXRoIGQ9Ik0xMiAyMmMtNC4yIDAtNy0xLjY2Ny03LTUgNC4yIDAgNyAxLjY2NyA3IDUiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Banana chips":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNGVjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjOWQ5Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjMzMTVmIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMzMxNWYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTQgMTNjMy41LTIgOC0yIDEwIDJhNS41IDUuNSAwIDAgMSA4IDUiPjwvcGF0aD48cGF0aCBkPSJNNS4xNSAxNy44OWM1LjUyLTEuNTIgOC42NS02Ljg5IDctMTJDMTEuNTUgNCAxMS41IDIgMTMgMmMzLjIyIDAgNSA1LjUgNSA4IDAgNi41LTQuMiAxMi0xMC40OSAxMkM1LjExIDIyIDIgMjIgMiAyMGMwLTEuNSAxLjE0LTEuNTUgMy4xNS0yLjExIj48L3BhdGg+PC9zdmc+PC9zdmc+`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTExIDE3aC4wMSI+PC9wYXRoPjxwYXRoIGQ9Ik0xMS40OTYgMmMuMzI0LS4wMTYuNTU4LjI5Mi41MjkuNjE1YTQgNCAwIDAgMCA0LjIzNSA0LjM2OC43MTMuNzEzIDAgMCAxIC43NTguNzU3IDQgNCAwIDAgMCA0LjM2NiA0LjIzN2MuMzIzLS4wMy42My4yMDQuNjE0LjUyN2ExMCAxMCAwIDAgMS0yLjkxNSA2LjU2NkExIDEgMCAxIDEgNC45MyA0LjkxOCAxMCAxMCAwIDAgMSAxMS40OTYgMiI+PC9wYXRoPjxwYXRoIGQ9Ik0xMiAxMmguMDEiPjwvcGF0aD48cGF0aCBkPSJNMTYgMTZoLjAxIj48L3BhdGg+PHBhdGggZD0iTTE2IDNoLjAxIj48L3BhdGg+PHBhdGggZD0iTTIxIDRoLjAxIj48L3BhdGg+PHBhdGggZD0iTTIxIDhoLjAxIj48L3BhdGg+PHBhdGggZD0iTTcgMTRoLjAxIj48L3BhdGg+PHBhdGggZD0iTTkgOGguMDEiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`],"Masala makhana":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZGZmMWZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYmZlMmZmIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMWE1ZjllIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTVmOWUiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE4IDhhMiAyIDAgMCAwIDAtNCAyIDIgMCAwIDAtNCAwIDIgMiAwIDAgMC00IDAgMiAyIDAgMCAwLTQgMCAyIDIgMCAwIDAgMCA0Ij48L3BhdGg+PHBhdGggZD0iTTEwIDIyIDkgOCI+PC9wYXRoPjxwYXRoIGQ9Im0xNCAyMiAxLTE0Ij48L3BhdGg+PHBhdGggZD0iTTIwIDhjLjUgMCAuOS40LjggMWwtMi42IDEyYy0uMS41LS43IDEtMS4yIDFIN2MtLjYgMC0xLjEtLjQtMS4yLTFMMy4yIDljLS4xLS42LjMtMSAuOC0xWiI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZTRlM2ZkIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYzljNmZiIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjNGE0N2M2IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YTQ3YzYiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTEyIDNxMSA0IDQgNi41dDMgNS41YTEgMSAwIDAgMS0xNCAwIDUgNSAwIDAgMSAxLTMgMSAxIDAgMCAwIDUgMGMwLTItMS41LTMtMS41LTVxMC0yIDIuNS00Ij48L3BhdGg+PC9zdmc+PC9zdmc+`],"Salted almonds 200 g":[`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZlNmRhIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZmZjZmI4Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjYjA0YTFiIiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNiMDRhMWIiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTE2Ljg0NyA1Ljg0NyAyMCA5YTcuMjMgNy4yMyAwIDAgMSAxLjU1MSA3LjUxNkMyMS4yNDEgMTcuMzUyIDIxIDE3LjkzMiAyMSAxOXYxYTEgMSAwIDAgMS0xIDFoLTFjLTEuMDY5IDAtMS42NDguMjQyLTIuNDg1LjU1MkE3LjIgNy4yIDAgMCAxIDkuMDAyIDIwbC0zLjE1NS0zLjE1MyI+PC9wYXRoPjxwYXRoIGQ9Ik0xOC4yMSA1LjQzYy0xLjcxLjY5LTUuMDcgMS4wNy02LjcxIDEuMDcuNDYgMS4zOC45MSAyLjc0LjYxIDQuODhhLjg4Ljg4IDAgMCAxLS43My43NGMtMS43OC4yOC0zLjU0LS4xNy00Ljg4LS42MiAwIDEuNjQtLjM4IDUtMS4wNyA2LjcxLS4yMS41Mi0uODIuNTUtMS4xNy4xMkExMCAxMCAwIDAgMSAxOC4zMyA0LjI2Yy40My4zNS40Ljk3LS4xMiAxLjE3Ij48L3BhdGg+PHBhdGggZD0iTTQuOTMgNC45MyAzIDNhLjcuNyAwIDAgMSAwLTEiPjwvcGF0aD48L3N2Zz48L3N2Zz4=`,`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgNDAwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwIiB5MT0iMCIgeDI9IjEiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjZDlmN2VjIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjYjNlY2Q2Ii8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSI0MDAiIGZpbGw9InVybCgjZykiLz48Y2lyY2xlIGN4PSIyMDAiIGN5PSIyMDAiIHI9IjE0MiIgZmlsbD0iI2ZmZiIgZmlsbC1vcGFjaXR5PSIuNTUiLz48ZWxsaXBzZSBjeD0iMjAwIiBjeT0iMzMyIiByeD0iOTIiIHJ5PSI5IiBmaWxsPSIjMGY3YTU4IiBmaWxsLW9wYWNpdHk9Ii4xMiIvPjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjIwIiBoZWlnaHQ9IjIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwZjdhNTgiIHN0cm9rZS13aWR0aD0iMS4xIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHg9IjkwIiB5PSI5MCI+PHBhdGggZD0iTTExIDIxLjczYTIgMiAwIDAgMCAyIDBsNy00QTIgMiAwIDAgMCAyMSAxNlY4YTIgMiAwIDAgMC0xLTEuNzNsLTctNGEyIDIgMCAwIDAtMiAwbC03IDRBMiAyIDAgMCAwIDMgOHY4YTIgMiAwIDAgMCAxIDEuNzN6Ij48L3BhdGg+PHBhdGggZD0iTTEyIDIyVjEyIj48L3BhdGg+PHBvbHlsaW5lIHBvaW50cz0iMy4yOSA3IDEyIDEyIDIwLjcxIDciPjwvcG9seWxpbmU+PHBhdGggZD0ibTcuNSA0LjI3IDkgNS4xNSI+PC9wYXRoPjwvc3ZnPjwvc3ZnPg==`]},r=Object.assign({"../../supabase/migrations/001_schema.sql":`-- Inventory POS: tables
create schema if not exists app;

-- ---------- access ----------
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  permissions text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text, email text, address text,
  warehouse_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role_id uuid references public.roles(id),
  store_id uuid references public.stores(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  avatar_url text,
  prefs jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------- settings and master data ----------
create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  contact_name text, phone text, address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.stores add constraint stores_warehouse_fk foreign key (warehouse_id) references public.warehouses(id);

create table public.settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'My Store',
  legal_name text, address text, phone text, email text,
  tax_label text not null default 'GSTIN',
  tax_number text,
  currency_code text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  invoice_footer text default 'Thank you for your purchase.',
  default_warehouse_id uuid references public.warehouses(id) on delete set null,
  allow_negative_stock boolean not null default false,
  shop_enabled boolean not null default false,
  late_grace_minutes int not null default 10 check (late_grace_minutes >= 0),
  logo_url text, website text,
  -- how things are written
  date_format text not null default 'D MMM YYYY' check (date_format in ('D MMM YYYY','DD/MM/YYYY','MM/DD/YYYY','YYYY-MM-DD','D MMMM YYYY')),
  time_format text not null default '12' check (time_format in ('12','24')),
  week_start int not null default 1 check (week_start in (0,1,6)),
  language text not null default 'en', language_switch boolean not null default true,
  second_currency uuid,
  -- document numbers, for example {"INV":"SAL"}
  prefixes jsonb not null default '{}', number_length int not null default 5 check (number_length between 3 and 8), number_separator text not null default '-' check (number_separator in ('-','/','')),
  -- parts of the menu that are switched off, for example {"hr":false}
  modules jsonb not null default '{}',
  -- invoices and receipts
  invoice_template text not null default 'classic' check (invoice_template in ('classic','modern','compact')),
  invoice_due_days int not null default 0 check (invoice_due_days between 0 and 365), invoice_terms text,
  show_tax boolean not null default true, show_payment_qr boolean not null default true, upi_id text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$'),
  receipt_size text not null default '80mm' check (receipt_size in ('58mm','80mm','A4')), receipt_copies int not null default 1 check (receipt_copies between 1 and 5), receipt_font text not null default 'normal' check (receipt_font in ('small','normal','large')), receipt_barcode boolean not null default false,
  -- the sales counter
  pos_layout text not null default 'grid' check (pos_layout in ('grid','list','left','tiles','quick')), pos_show_stock boolean not null default true, pos_sound boolean not null default true, pos_shortcuts boolean not null default true,
  pos_after text not null default 'receipt' check (pos_after in ('receipt','print','stay')), hold_limit int not null default 20 check (hold_limit between 1 and 100), pos_customer_id uuid, pos_account_id uuid,
  round_to numeric(6,2) not null default 0 check (round_to in (0, 0.05, 0.10, 0.50, 1, 5, 10)),
  loyalty_spend numeric(12,2) not null default 0 check (loyalty_spend >= 0), loyalty_value numeric(12,2) not null default 1 check (loyalty_value > 0),
  -- access
  idle_minutes int not null default 0 check (idle_minutes in (0,5,15,30,60,240)), signup_open boolean not null default true, google_sign_in boolean not null default false,
  maintenance boolean not null default false, maintenance_message text,
  -- the public website
  coming_soon boolean not null default false, coming_soon_text text, coming_soon_date date, cookie_notice boolean not null default false, cookie_text text, show_pricing boolean not null default false,
  shop_cod boolean not null default true, shop_upi boolean not null default false,
  updated_at timestamptz not null default now()
);
create table app.counters (prefix text primary key, last_no bigint not null default 0);

create table public.taxes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  rate numeric(6,3) not null check (rate >= 0 and rate <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  short_name text not null,
  allow_decimal boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  parent_id uuid references public.categories(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create unique index categories_name_uq on public.categories (lower(name), coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table public.attributes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  options text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.warranties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  duration int not null check (duration > 0),
  period text not null default 'months' check (period in ('days','months','years')),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  sku text not null unique,
  barcode text unique,
  description text,
  category_id uuid references public.categories(id) on delete restrict,
  brand_id uuid references public.brands(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  tax_id uuid references public.taxes(id) on delete restrict,
  tax_inclusive boolean not null default false,
  cost_price numeric(14,4) not null default 0 check (cost_price >= 0),
  sell_price numeric(14,2) not null default 0 check (sell_price >= 0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  min_qty numeric(14,3) not null default 0 check (min_qty >= 0),
  expiry_date date,
  image_url text,
  tags text[] not null default '{}',
  status text not null default 'active' check (status in ('active','draft','archived')),
  parent_id uuid references public.products(id) on delete set null,
  variant_label text,
  warranty_id uuid references public.warranties(id) on delete set null,
  custom jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products(category_id);
create index products_brand_idx on public.products(brand_id);
create index products_parent_idx on public.products(parent_id);

-- ---------- people ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  phone text, email text, address text, city text, tax_number text, notes text,
  customer_group text not null default 'Retail' check (customer_group in ('Retail','Wholesale','VIP')),
  birthday date,
  custom jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  contact_name text, phone text, email text, address text, city text, tax_number text, notes text,
  custom jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- double-entry ledger ----------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  type text not null check (type in ('asset','liability','equity','income','expense')),
  money_kind text check (money_kind in ('cash','bank','card','upi')),
  system_key text unique,
  reference text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (money_kind is null or type = 'asset')
);
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  kind text not null,
  ref_type text, ref_id uuid,
  memo text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index journal_ref_idx on public.journal_entries(ref_type, ref_id);
create index journal_date_idx on public.journal_entries(entry_date);
create table public.journal_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  account_id uuid not null references public.accounts(id),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  check (debit = 0 or credit = 0)
);
create index journal_lines_account_idx on public.journal_lines(account_id);
create index journal_lines_entry_idx on public.journal_lines(entry_id);

-- ---------- stock ----------
create table public.stock_levels (
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  qty numeric(14,3) not null default 0,
  primary key (product_id, warehouse_id)
);
create table public.stock_movements (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  qty numeric(14,3) not null check (qty <> 0),
  kind text not null,
  ref_type text, ref_id uuid, ref_no text,
  unit_cost numeric(14,4) not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_mov_product_idx on public.stock_movements(product_id, created_at desc);
create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  product_id uuid not null references public.products(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  direction text not null check (direction in ('addition','subtraction')),
  qty numeric(14,3) not null check (qty > 0),
  reason text not null,
  adjust_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  from_id uuid not null references public.warehouses(id) on delete restrict,
  to_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','in_transit','completed','cancelled')),
  transfer_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null default 0
);

-- ---------- promotions ----------
create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  applies_to text not null default 'all' check (applies_to in ('all','category','brand')),
  category_id uuid references public.categories(id) on delete cascade,
  brand_id uuid references public.brands(id) on delete cascade,
  customer_group text check (customer_group in ('Retail','Wholesale','VIP')),
  starts_on date not null default current_date,
  ends_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (applies_to <> 'category' or category_id is not null),
  check (applies_to <> 'brand' or brand_id is not null)
);
-- customers who always get the same percentage off
create table public.discount_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  customer_ids uuid[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique check (code = upper(btrim(code)) and code <> ''),
  kind text not null default 'percent' check (kind in ('percent','fixed')),
  value numeric(14,2) not null check (value > 0),
  min_total numeric(14,2) not null default 0,
  usage_limit int check (usage_limit > 0),
  once_per_customer boolean not null default false,
  product_ids uuid[] not null default '{}',
  starts_on date not null default current_date,
  ends_on date,
  active boolean not null default true,
  description text,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);
create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  balance numeric(14,2) not null check (balance >= 0),
  issued_on date not null,
  expires_on date,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- sales ----------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  client_id uuid unique,
  source text not null default 'pos' check (source in ('pos','invoice','online')),
  status text not null default 'completed' check (status in ('completed','void')),
  customer_id uuid references public.customers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  store_id uuid references public.stores(id) on delete set null,
  sale_date date not null,
  due_date date,
  gross numeric(14,2) not null default 0,
  item_discount numeric(14,2) not null default 0,
  order_discount numeric(14,2) not null default 0,
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text,
  coupon_discount numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  round_off numeric(6,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid numeric(14,2) not null default 0,
  returned numeric(14,2) not null default 0,
  custom jsonb not null default '{}',
  delivery_status text not null default 'none' check (delivery_status in ('none','pending','packed','shipped','delivered')),
  delivery_address text,
  delivery_staff_id uuid references public.profiles(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index sales_date_idx on public.sales(sale_date);
create index sales_customer_idx on public.sales(customer_id);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  sku text,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  discount_pct numeric(5,2) not null default 0,
  discount numeric(14,2) not null default 0,
  tax_rate numeric(6,3) not null default 0,
  net numeric(14,2) not null,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null,
  cost_price numeric(14,4) not null default 0,
  warranty_until date,
  returned_qty numeric(14,3) not null default 0
);
create index sale_items_sale_idx on public.sale_items(sale_id);
create index sale_items_product_idx on public.sale_items(product_id);
create table public.coupon_uses (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  sale_id uuid not null unique references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null
);
create table public.held_orders (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  cart jsonb not null,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  customer_id uuid references public.customers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined','converted')),
  quote_date date not null,
  valid_until date,
  items jsonb not null default '[]',
  discount numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  note text,
  sale_id uuid references public.sales(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  sale_id uuid not null references public.sales(id) on delete restrict,
  return_date date not null,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  refunded numeric(14,2) not null default 0,
  restock boolean not null default true,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sale_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  total numeric(14,2) not null
);

-- ---------- purchases ----------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','sent','approved','received','cancelled')),
  order_date date not null,
  expected_date date,
  received_date date,
  supplier_ref text,
  discount numeric(14,2) not null default 0 check (discount >= 0),
  shipping numeric(14,2) not null default 0 check (shipping >= 0),
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid numeric(14,2) not null default 0,
  returned numeric(14,2) not null default 0,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null check (unit_cost >= 0),
  tax_rate numeric(6,3) not null default 0,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  landed numeric(14,2) not null default 0,
  returned_qty numeric(14,3) not null default 0
);
create index purchase_items_idx on public.purchase_items(purchase_id);
create table public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  return_date date not null,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  refunded numeric(14,2) not null default 0,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.purchase_returns(id) on delete cascade,
  purchase_item_id uuid not null references public.purchase_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  total numeric(14,2) not null
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('in','out')),
  sale_id uuid references public.sales(id) on delete restrict,
  purchase_id uuid references public.purchases(id) on delete restrict,
  account_id uuid references public.accounts(id) on delete restrict,
  gift_card_id uuid references public.gift_cards(id) on delete restrict,
  points int check (points > 0),
  method text not null,
  amount numeric(14,2) not null check (amount > 0),
  reference text,
  paid_on date not null,
  voided boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((sale_id is null) <> (purchase_id is null)),
  check (num_nonnulls(account_id, gift_card_id, points) = 1)
);
create index payments_sale_idx on public.payments(sale_id);
create index payments_purchase_idx on public.payments(purchase_id);

-- ---------- finance entries ----------
create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  kind text not null check (kind in ('expense','income')),
  category_id uuid not null references public.accounts(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  entry_date date not null,
  payee text,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.money_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  from_id uuid not null references public.accounts(id) on delete restrict,
  to_id uuid not null references public.accounts(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  transfer_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);

-- ---------- HR ----------
create table public.departments (id uuid primary key default gen_random_uuid(), name text not null unique, description text, active boolean not null default true, created_at timestamptz not null default now());
create table public.designations (id uuid primary key default gen_random_uuid(), name text not null unique, department_id uuid references public.departments(id) on delete set null, active boolean not null default true, created_at timestamptz not null default now());
create table public.shifts (id uuid primary key default gen_random_uuid(), name text not null unique, starts_at time not null, ends_at time not null, active boolean not null default true, created_at timestamptz not null default now());
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (btrim(name) <> ''),
  phone text, email text, address text,
  department_id uuid references public.departments(id) on delete set null,
  designation_id uuid references public.designations(id) on delete set null,
  shift_id uuid references public.shifts(id) on delete set null,
  user_id uuid unique references public.profiles(id) on delete set null,
  birth_date date,
  gender text check (gender in ('female','male','other')),
  join_date date,
  salary numeric(14,2) not null default 0 check (salary >= 0),
  sales_target numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now()
);
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  day date not null,
  status text not null default 'present' check (status in ('present','late','half_day','absent','leave')),
  check_in timestamptz, check_out timestamptz,
  break_started timestamptz,
  break_minutes int not null default 0 check (break_minutes >= 0),
  note text,
  unique (employee_id, day),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create table public.leave_types (id uuid primary key default gen_random_uuid(), name text not null unique, days_per_year int not null default 0, paid boolean not null default true, active boolean not null default true, created_at timestamptz not null default now());
create table public.leaves (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete restrict,
  from_date date not null, to_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create table public.holidays (id uuid primary key default gen_random_uuid(), name text not null, from_date date not null, to_date date not null, note text, created_at timestamptz not null default now(), check (to_date >= from_date));
create table public.payroll (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  employee_id uuid not null references public.employees(id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  basic numeric(14,2) not null default 0,
  allowances jsonb not null default '[]',
  deductions jsonb not null default '[]',
  gross numeric(14,2) not null default 0,
  deducted numeric(14,2) not null default 0,
  net numeric(14,2) not null default 0,
  unpaid_days numeric(6,1) not null default 0,
  status text not null default 'pending' check (status in ('pending','paid')),
  account_id uuid references public.accounts(id),
  paid_on date,
  created_at timestamptz not null default now(),
  unique (employee_id, month)
);

-- ---------- team tools ----------
create table public.todos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, title text not null, due_date date, priority text not null default 'normal' check (priority in ('low','normal','high')), tag text not null default 'Work', trashed boolean not null default false, done boolean not null default false, created_at timestamptz not null default now());
create table public.notes (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, title text not null, body text, category text not null default 'Personal', colour text not null default 'blue', pinned boolean not null default false, starred boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.calendar_events (id uuid primary key default gen_random_uuid(), title text not null, starts_on date not null, ends_on date not null, colour text not null default 'blue', note text, created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), check (ends_on >= starts_on));
create table public.chat_messages (id bigint generated always as identity primary key, sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, recipient_id uuid references public.profiles(id) on delete cascade, body text not null check (btrim(body) <> '' and length(body) <= 4000), created_at timestamptz not null default now());
create index chat_idx on public.chat_messages(created_at desc);
create table public.activity_log (id bigint generated always as identity primary key, actor_id uuid references public.profiles(id) on delete set null, action text not null, entity text not null, entity_id text, label text, created_at timestamptz not null default now());
create index activity_idx on public.activity_log(created_at desc);

-- ---------- loyalty points, sales targets, extra fields ----------
create table public.loyalty_entries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete cascade,
  points int not null check (points <> 0),
  note text not null,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index loyalty_customer_idx on public.loyalty_entries(customer_id);
create table public.sales_targets (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (store_id, month)
);
create table public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('product','customer','supplier','sale')),
  name text not null check (btrim(name) <> ''),
  type text not null default 'text' check (type in ('text','number','date','select','checkbox')),
  options text[] not null default '{}',
  required boolean not null default false,
  default_value text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (module, name),
  check (type <> 'select' or cardinality(options) > 0)
);
create table public.currencies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{3}$'),
  name text not null,
  rate numeric(18,6) not null check (rate > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.banned_ips (
  id uuid primary key default gen_random_uuid(),
  address cidr not null unique,
  reason text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
`,"../../supabase/migrations/002_core.sql":`-- Inventory POS: helpers, permissions, ledger and stock posting (not callable from the browser)

-- the address a request came from, as Supabase's own edge reports it
create function app.my_ip() returns inet language plpgsql stable set search_path = '' as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return nullif(btrim(coalesce(h->>'cf-connecting-ip', split_part(coalesce(h->>'x-forwarded-for',''), ',', 1))), '')::inet;
exception when others then return null;
end $$;
-- blocked addresses get nothing, and people who turned on two-step sign-in must have used it
create function app.gate() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.banned_ips where address >>= app.my_ip())
    and (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'aal', 'aal1') = 'aal2' or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'));
$$;
create function app.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.status = 'active' and r.active
      and (r.permissions @> array['*'] or r.permissions @> array[p])
      and (r.permissions @> array['*'] or not (select maintenance from public.settings where id = 1))
  ) and app.gate();
$$;
create function app.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id
                 where u.id = auth.uid() and u.status = 'active' and r.active and (r.permissions @> array['*'] or not (select maintenance from public.settings where id = 1))) and app.gate();
$$;
create function app.need(variadic p text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare x text;
begin
  foreach x in array p loop if app.has_perm(x) then return; end if; end loop;
  raise exception 'You do not have permission to do this.' using errcode = '42501';
end $$;
create function app.today() returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.settings where id = 1), 'UTC'))::date;
$$;
create function app.local_day(ts timestamptz) returns date language sql stable security definer set search_path = '' as $$
  select (ts at time zone coalesce((select timezone from public.settings where id = 1), 'UTC'))::date;
$$;
create function app.next_no(p text) returns text language plpgsql security definer set search_path = '' as $$
declare n bigint; s public.settings;
begin
  select * into s from public.settings where id = 1;
  insert into app.counters(prefix, last_no) values (p, 1)
  on conflict (prefix) do update set last_no = app.counters.last_no + 1 returning last_no into n;
  return coalesce(nullif(s.prefixes->>p, ''), p) || s.number_separator || lpad(n::text, greatest(s.number_length, length(n::text)), '0');
end $$;
create function app.acct(k text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare a uuid;
begin
  select id into a from public.accounts where system_key = k;
  if a is null then raise exception 'Ledger account % is missing', k; end if;
  return a;
end $$;

-- Posts one balanced entry. Lines: [{"a": account id, "d": debit, "c": credit}]. Negative amounts switch side.
create function app.post(p_date date, p_kind text, p_ref_type text, p_ref uuid, p_memo text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e uuid; l jsonb; v numeric; tot numeric := 0; any_line boolean := false;
begin
  insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by)
  values (p_date, p_kind, p_ref_type, p_ref, p_memo, auth.uid()) returning id into e;
  for l in select * from jsonb_array_elements(p_lines) loop
    v := round(coalesce((l->>'d')::numeric, 0) - coalesce((l->>'c')::numeric, 0), 2);
    tot := tot + v;
    if v <> 0 then
      any_line := true;
      insert into public.journal_lines(entry_id, account_id, debit, credit)
      values (e, (l->>'a')::uuid, greatest(v, 0), greatest(-v, 0));
    end if;
  end loop;
  if tot <> 0 then raise exception 'Ledger entry does not balance (%)', tot; end if;
  if not any_line then delete from public.journal_entries where id = e; return null; end if;
  return e;
end $$;

-- Every stock change goes through here.
create function app.move_stock(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_no text, p_cost numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare q numeric; nm text; w text;
begin
  if p_qty = 0 then return; end if;
  insert into public.stock_levels(product_id, warehouse_id, qty) values (p_product, p_wh, p_qty)
  on conflict (product_id, warehouse_id) do update set qty = public.stock_levels.qty + excluded.qty
  returning qty into q;
  if q < 0 and p_qty < 0 and not (select allow_negative_stock from public.settings where id = 1) then
    select name into nm from public.products where id = p_product;
    select name into w from public.warehouses where id = p_wh;
    raise exception 'Not enough stock of % in % (only % left).', nm, w, trim_scale(q - p_qty) using errcode = 'P0001';
  end if;
  insert into public.stock_movements(product_id, warehouse_id, qty, kind, ref_type, ref_id, ref_no, unit_cost, created_by)
  values (p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, p_no, p_cost, auth.uid());
end $$;

create function app.auto_discount(p_product uuid, p_customer uuid default null) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(p.discount_pct, coalesce((select max(percent) from public.discount_plans where active and p_customer = any(customer_ids)), 0), coalesce((
    select max(d.percent) from public.discounts d
    where d.active and (d.customer_group is null or d.customer_group = (select customer_group from public.customers where id = p_customer)) and d.starts_on <= app.today() and (d.ends_on is null or d.ends_on >= app.today())
      and (d.applies_to = 'all'
        or (d.applies_to = 'brand' and d.brand_id = p.brand_id)
        or (d.applies_to = 'category' and (d.category_id = p.category_id
             or d.category_id = (select c.parent_id from public.categories c where c.id = p.category_id))))), 0))
  from public.products p where p.id = p_product;
$$;

-- One place that prices a cart. The browser shows the same sums but these are the ones saved.
create function app.price_cart(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_gross numeric; v_disc numeric; v_net numeric;
  s_gross numeric := 0; s_disc numeric := 0; s_net numeric := 0; s_tax numeric := 0; s_total numeric := 0;
  man numeric := coalesce((p->>'discount')::numeric, 0);
  cp public.coupons; cp_amt numeric := 0; eligible numeric := 0; cust uuid := nullif(p->>'customer_id','')::uuid;
  run numeric := 0; prev numeric := 0; erun numeric := 0; eprev numeric := 0; v numeric; share numeric; base numeric; tx numeric; rate numeric;
  out_lines jsonb := '[]'; can_edit boolean := app.has_perm('sales.discount'); rnd numeric := (select round_to from public.settings where id = 1); off_ numeric := 0;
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
  if rnd > 0 then off_ := round(s_total / rnd) * rnd - s_total; s_total := s_total + off_; end if;
  return jsonb_build_object('lines', out_lines, 'round_off', off_, 'gross', s_gross, 'item_discount', s_disc, 'discount', man, 'coupon_id', cp.id,
    'coupon_code', cp.code, 'coupon_discount', cp_amt, 'tax', s_tax, 'total', s_total);
end $$;

-- Takes a payment for a sale or pays a supplier. Caller checks permission.
create function app.pay(p_sale uuid, p_purchase uuid, p jsonb) returns numeric
language plpgsql security definer set search_path = '' as $$
declare s public.sales; b public.purchases; a public.accounts; g public.gift_cards; due numeric; amt numeric; d date := coalesce(nullif(p->>'paid_on','')::date, app.today()); pid uuid; gcode text := nullif(upper(btrim(p->>'gift_card_code')),''); pts int; lv numeric;
begin
  if p_sale is not null then
    select * into s from public.sales where id = p_sale for update;
    if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
    due := s.total - s.returned - s.paid;
  else
    select * into b from public.purchases where id = p_purchase for update;
    if not found or b.status <> 'received' then raise exception 'Receive the goods before you record a payment.'; end if;
    due := b.total - b.returned - b.paid;
  end if;
  amt := case when coalesce((p->>'settle')::boolean, false) then due else round((p->>'amount')::numeric, 2) end;
  if due <= 0 then return 0; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if amt > due then raise exception 'The amount is more than what is due (%).', due; end if;
  if gcode is not null then
    if p_sale is null then raise exception 'Gift cards cannot pay a supplier.'; end if;
    select * into g from public.gift_cards where upper(code) = gcode for update;
    if not found or not g.active then raise exception 'That gift card is not valid.'; end if;
    if g.expires_on < app.today() then raise exception 'That gift card has expired.'; end if;
    if g.balance < amt then raise exception 'That gift card only has % left.', g.balance; end if;
    update public.gift_cards set balance = balance - amt where id = g.id;
    insert into public.payments(direction, sale_id, gift_card_id, method, amount, reference, paid_on, created_by)
    values ('in', p_sale, g.id, 'Gift card', amt, g.code, d, auth.uid()) returning id into pid;
    perform app.post(d, 'payment', 'sale', p_sale, 'Gift card payment ' || s.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('gift_cards'), 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
  elsif coalesce((p->>'points')::boolean, false) then
    if p_sale is null or s.customer_id is null then raise exception 'Points belong to a customer. Choose one first.'; end if;
    select loyalty_value into lv from public.settings where id = 1 and loyalty_spend > 0;
    if not found then raise exception 'Loyalty points are switched off.'; end if;
    perform 1 from public.customers where id = s.customer_id for update;
    pts := ceil(amt / lv);
    if pts > (select coalesce(sum(points), 0) from public.loyalty_entries where customer_id = s.customer_id) then raise exception 'This customer does not have enough points.'; end if;
    insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, p_sale, -pts, 'Used on ' || s.number);
    insert into public.payments(direction, sale_id, points, method, amount, paid_on, created_by) values ('in', p_sale, pts, 'Points', amt, d, auth.uid()) returning id into pid;
    perform app.post(d, 'payment', 'sale', p_sale, 'Paid with points ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('loyalty'), 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
  else
    select * into a from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null and active;
    if not found then raise exception 'Choose how it is paid.'; end if;
    insert into public.payments(direction, sale_id, purchase_id, account_id, method, amount, reference, paid_on, created_by)
    values (case when p_sale is null then 'out' else 'in' end, p_sale, p_purchase, a.id, a.name, amt, nullif(p->>'reference',''), d, auth.uid()) returning id into pid;
    if p_sale is not null then
      perform app.post(d, 'payment', 'sale', p_sale, 'Payment for ' || s.number, jsonb_build_array(jsonb_build_object('a', a.id, 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
    else
      perform app.post(d, 'payment', 'purchase', p_purchase, 'Payment for ' || b.number, jsonb_build_array(jsonb_build_object('a', app.acct('payable'), 'd', amt), jsonb_build_object('a', a.id, 'c', amt)));
    end if;
  end if;
  if p_sale is not null then update public.sales set paid = paid + amt where id = p_sale;
  else update public.purchases set paid = paid + amt where id = p_purchase; end if;
  return amt;
end $$;

-- Gives money back to a customer (sale) or records money back from a supplier (purchase).
create function app.refund(p_sale uuid, p_purchase uuid, p_account uuid, p_amt numeric, p_date date, p_no text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.accounts;
begin
  if p_amt <= 0 then return; end if;
  select * into a from public.accounts where id = p_account and money_kind is not null and active;
  if not found then raise exception 'Choose the account for the refund of %.', p_amt; end if;
  insert into public.payments(direction, sale_id, purchase_id, account_id, method, amount, reference, paid_on, created_by)
  values (case when p_sale is null then 'in' else 'out' end, p_sale, p_purchase, a.id, a.name, p_amt, p_no, p_date, auth.uid());
  if p_sale is not null then
    update public.sales set paid = paid - p_amt where id = p_sale;
    perform app.post(p_date, 'refund', 'sale', p_sale, 'Refund ' || p_no, jsonb_build_array(jsonb_build_object('a', app.acct('receivable'), 'd', p_amt), jsonb_build_object('a', a.id, 'c', p_amt)));
  else
    update public.purchases set paid = paid - p_amt where id = p_purchase;
    perform app.post(p_date, 'refund', 'purchase', p_purchase, 'Supplier refund ' || p_no, jsonb_build_array(jsonb_build_object('a', a.id, 'd', p_amt), jsonb_build_object('a', app.acct('payable'), 'c', p_amt)));
  end if;
end $$;

-- ---------- triggers ----------
create function app.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare first_user boolean;
begin
  perform pg_advisory_xact_lock(727001);
  select not exists (select 1 from public.profiles) into first_user;
  if not first_user and not (select signup_open from public.settings where id = 1) then raise exception 'New accounts are closed. Ask an admin.'; end if;
  insert into public.profiles(id, full_name, email, role_id, status)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), new.email,
    case when first_user then (select id from public.roles where permissions @> array['*'] order by created_at limit 1) end,
    case when first_user then 'active' else 'pending' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.on_new_user();

-- Editing a product's cost revalues what is on the shelf, so the ledger and stock value agree.
create function app.on_product_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare q numeric; diff numeric;
begin
  new.updated_at := now();
  if new.cost_price <> old.cost_price and coalesce(current_setting('app.costing', true), '') <> 'on' then
    select coalesce(sum(qty), 0) into q from public.stock_levels where product_id = new.id;
    diff := round(q * new.cost_price, 2) - round(q * old.cost_price, 2);
    if diff <> 0 then
      perform app.post(app.today(), 'revaluation', 'product', new.id, 'Cost change: ' || new.name, jsonb_build_array(
        jsonb_build_object('a', app.acct('inventory'), 'd', diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff)));
    end if;
  end if;
  return new;
end $$;
create trigger product_change before update on public.products for each row execute function app.on_product_change();

create function app.on_category_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and (exists (select 1 from public.categories where id = new.parent_id and parent_id is not null)
     or exists (select 1 from public.categories where parent_id = new.id)) then
    raise exception 'A sub category must sit directly under a main category.';
  end if;
  return new;
end $$;
create trigger category_change before insert or update on public.categories for each row execute function app.on_category_change();

create function app.on_account_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.system_key is not null then raise exception 'This account is needed by the system and cannot be deleted.'; end if;
    return old;
  end if;
  if old.system_key is distinct from new.system_key or old.type <> new.type then raise exception 'The type of an account cannot be changed.'; end if;
  if old.system_key is not null and not new.active then raise exception 'This account is needed by the system.'; end if;
  return new;
end $$;
create trigger account_change before update or delete on public.accounts for each row execute function app.on_account_change();
create function app.on_account_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare base int;
begin
  new.system_key := null;
  if nullif(btrim(new.code), '') is null then
    base := case new.type when 'asset' then 1100 when 'liability' then 2100 when 'equity' then 3100 when 'income' then 4100 else 5100 end;
    select greatest(base, coalesce(max(code::int), 0) + 1)::text into new.code from public.accounts where code ~ '^[0-9]{4}$' and code::int between base and base + 899;
  end if;
  return new;
end $$;

create function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; act text := lower(tg_op);
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return null; end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, label)
  values ((select id from public.profiles where id = auth.uid()), act, tg_table_name, r->>'id', coalesce(r->>'number', r->>'full_name', r->>'name', r->>'code', r->>'company_name'));
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['products','categories','brands','customers','suppliers','warehouses','stores','sales','sale_returns','quotations','purchases','purchase_returns','stock_adjustments','stock_transfers','coupons','gift_cards','discounts','finance_entries','money_transfers','accounts','employees','leaves','payroll','roles','settings','taxes','warranties','discount_plans','sales_targets','custom_fields','currencies','banned_ips'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
create trigger audit after insert or delete or update of full_name, email, phone, role_id, store_id, status on public.profiles for each row execute function app.audit();

create function app.on_settings() returns trigger language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  for v in select value from jsonb_each_text(new.prefixes) loop if v <> '' and v !~ '^[A-Z0-9]{1,6}$' then raise exception 'A prefix can have up to 6 capital letters and numbers.'; end if; end loop;
  if exists (select 1 from (select coalesce(nullif(new.prefixes->>k, ''), k) x from unnest(array['EXP','INC']) k) q group by x having count(*) > 1) then raise exception 'Expenses and income need different prefixes.'; end if;
  if (new.show_payment_qr or new.shop_upi) and new.shop_upi and new.upi_id is null then raise exception 'Enter your UPI ID to take UPI in the online shop.'; end if;
  if new.shop_enabled and not (new.shop_cod or new.shop_upi) then raise exception 'Choose at least one way to pay in the online shop.'; end if;
  return new;
end $$;
create trigger settings_check before insert or update on public.settings for each row execute function app.on_settings();
create function app.on_ban() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.address >>= app.my_ip() then raise exception 'That is the address you are using now. Blocking it would lock you out.'; end if;
  return new;
end $$;
create trigger ban_check before insert or update on public.banned_ips for each row execute function app.on_ban();
`,"../../supabase/migrations/003_api.sql":`-- Inventory POS: actions the browser can call. Each one checks permission itself.

-- ---------- sales ----------
create function public.pos_catalog(p_warehouse uuid, p_customer uuid default null) returns table (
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
  where p.status = 'active' order by 2;
end $$;

create function public.quote_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('pos.use','sales.manage');
  r := app.price_cart(p);
  return jsonb_set(r, '{lines}', (select jsonb_agg(x - 'cost') from jsonb_array_elements(r->'lines') x));
end $$;

-- brings the points earned on a sale in line with what the customer kept
create function app.earn(p_sale uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; per numeric := (select loyalty_spend from public.settings where id = 1); want int; have int;
begin
  select * into s from public.sales where id = p_sale;
  if s.customer_id is null then return; end if;
  select coalesce(sum(points), 0) into have from public.loyalty_entries where sale_id = p_sale and note like 'Earned%';
  if per = 0 and have = 0 then return; end if;
  want := case when s.status = 'void' then 0 when per = 0 then have else floor(greatest(s.total - s.returned, 0) / per) end;
  if want <> have then insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, p_sale, want - have, 'Earned on ' || s.number); end if;
end $$;
create function public.create_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; s public.sales; l jsonb; pay_row jsonb; wh uuid := (p->>'warehouse_id')::uuid; cust uuid := nullif(p->>'customer_id','')::uuid;
  d date := coalesce(nullif(p->>'sale_date','')::date, app.today()); cogs numeric := 0; net numeric := 0; cid uuid := nullif(p->>'client_id','')::uuid;
begin
  perform app.need('pos.use','sales.manage');
  if d <> app.today() then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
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
  insert into public.sales(number, client_id, source, customer_id, warehouse_id, store_id, sale_date, due_date, gross, item_discount, order_discount, coupon_id, coupon_code, coupon_discount, tax, round_off, total, custom, delivery_status, delivery_address, delivery_staff_id, note, created_by)
  values (app.next_no('INV'), cid, case when p->>'source' in ('invoice','online') then p->>'source' else 'pos' end, cust, wh, (select store_id from public.profiles where id = auth.uid()), d, nullif(p->>'due_date','')::date,
    (c->>'gross')::numeric, (c->>'item_discount')::numeric, (c->>'discount')::numeric, (c->>'coupon_id')::uuid, c->>'coupon_code', (c->>'coupon_discount')::numeric, (c->>'tax')::numeric, (c->>'round_off')::numeric, (c->>'total')::numeric, coalesce(p->'custom', '{}'),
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
    jsonb_build_object('a', app.acct('receivable'), 'd', s.total), jsonb_build_object('a', app.acct('sales'), 'c', net), jsonb_build_object('a', app.acct('tax'), 'c', s.tax), jsonb_build_object('a', app.acct('rounding'), 'c', s.round_off),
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

create function public.add_payment(p jsonb) returns numeric language plpgsql security definer set search_path = '' as $$
begin
  if nullif(p->>'sale_id','') is not null then perform app.need('sales.manage','pos.use'); return app.pay((p->>'sale_id')::uuid, null, p);
  else perform app.need('purchases.manage','finance.manage'); return app.pay(null, (p->>'purchase_id')::uuid, p); end if;
end $$;

create function public.return_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales; r public.sale_returns; x jsonb; it public.sale_items; q numeric; n numeric; t numeric; sn numeric := 0; st numeric := 0; cogs numeric := 0; back numeric; ro numeric := 0;
  d date := app.today(); rs boolean := coalesce((p->>'restock')::boolean, true);
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
  insert into public.sale_returns(number, sale_id, return_date, restock, reason, created_by) values (app.next_no('SR'), s.id, d, rs, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric, 3); continue when q is null or q = 0;
    select * into it from public.sale_items where id = (x->>'sale_item_id')::uuid and sale_id = s.id for update;
    if not found then raise exception 'That item is not on this sale.'; end if;
    if q < 0 or it.returned_qty + q > it.qty then raise exception 'You can return at most % of %.', trim_scale(it.qty - it.returned_qty), it.name; end if;
    n := round(it.net * (it.returned_qty + q) / it.qty, 2) - round(it.net * it.returned_qty / it.qty, 2);
    t := round(it.tax * (it.returned_qty + q) / it.qty, 2) - round(it.tax * it.returned_qty / it.qty, 2);
    update public.sale_items set returned_qty = returned_qty + q where id = it.id;
    insert into public.sale_return_items(return_id, sale_item_id, product_id, name, qty, total) values (r.id, it.id, it.product_id, it.name, q, n + t);
    if rs then
      -- goods come back at today's average cost, so the shelf value stays right
      select cost_price into it.cost_price from public.products where id = it.product_id;
      perform app.move_stock(it.product_id, s.warehouse_id, q, 'sale return', 'sale', s.id, r.number, it.cost_price);
      cogs := cogs + round(q * it.cost_price, 2);
    end if;
    sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.sale_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  -- the last item back also takes back the rounding
  if s.round_off <> 0 and not exists (select 1 from public.sale_items where sale_id = s.id and returned_qty < qty) then ro := s.round_off; end if;
  update public.sales set returned = returned + sn + st + ro where id = s.id returning * into s;
  perform app.post(d, 'sale return', 'sale', s.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('sales_returns'), 'd', sn), jsonb_build_object('a', app.acct('tax'), 'd', st), jsonb_build_object('a', app.acct('rounding'), 'd', ro), jsonb_build_object('a', app.acct('receivable'), 'c', sn + st + ro),
    jsonb_build_object('a', app.acct('inventory'), 'd', cogs), jsonb_build_object('a', app.acct('cogs'), 'c', cogs)));
  back := greatest(s.paid - (s.total - s.returned), 0);
  perform app.refund(s.id, null, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.sale_returns set net = sn, tax = st, total = sn + st + ro, refunded = back where id = r.id;
  perform app.earn(s.id);
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st + ro, 'refunded', back);
end $$;

create function public.void_sale(p_id uuid, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; it public.sale_items; e record; j uuid; c numeric; adj numeric := 0;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = p_id for update;
  if not found or s.status = 'void' then raise exception 'This sale is already void.'; end if;
  if s.returned > 0 then raise exception 'This sale has returns, so it cannot be voided.'; end if;
  for it in select * from public.sale_items where sale_id = s.id loop
    select cost_price into c from public.products where id = it.product_id;
    perform app.move_stock(it.product_id, s.warehouse_id, it.qty, 'void', 'sale', s.id, s.number, c);
    adj := adj + round(it.qty * c, 2) - round(it.qty * it.cost_price, 2);
  end loop;
  for e in select * from public.journal_entries where ref_type = 'sale' and ref_id = s.id order by created_at loop
    insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by) values (app.today(), 'void', 'sale', s.id, 'Void ' || s.number, auth.uid()) returning id into j;
    insert into public.journal_lines(entry_id, account_id, debit, credit) select j, account_id, credit, debit from public.journal_lines where entry_id = e.id;
  end loop;
  perform app.post(app.today(), 'void', 'sale', s.id, 'Void cost ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', adj), jsonb_build_object('a', app.acct('stock_adjust'), 'c', adj)));
  update public.gift_cards g set balance = g.balance + x.amt from (select gift_card_id, sum(amount) amt from public.payments where sale_id = s.id and gift_card_id is not null and not voided group by 1) x where g.id = x.gift_card_id;
  update public.payments set voided = true where sale_id = s.id;
  delete from public.coupon_uses where sale_id = s.id;
  update public.sales set status = 'void', paid = 0, note = concat_ws(' | ', note, 'Void: ' || nullif(p_reason,'')) where id = s.id;
  perform app.earn(s.id);
  insert into public.loyalty_entries(customer_id, sale_id, points, note) select s.customer_id, s.id, x, 'Given back, ' || s.number || ' void' from (select -coalesce(sum(points), 0) x from public.loyalty_entries where sale_id = s.id and note like 'Used%') q where x > 0;
end $$;

create function public.set_delivery(p_id uuid, p_status text, p_staff uuid default null, p_address text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sales where id = p_id and delivery_staff_id = auth.uid()) then perform app.need('sales.manage'); end if;
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  if app.has_perm('sales.manage') then
    update public.sales set delivery_status = p_status, delivery_staff_id = p_staff, delivery_address = nullif(p_address,'') where id = p_id and status <> 'void';
  else update public.sales set delivery_status = p_status where id = p_id and status <> 'void'; end if;
end $$;

create function public.save_quotation(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c jsonb; q uuid := nullif(p->>'id','')::uuid; its jsonb;
begin
  perform app.need('sales.manage');
  c := app.price_cart(p - 'coupon_code');
  select jsonb_agg(jsonb_build_object('product_id', l->>'product_id', 'name', l->>'name', 'sku', l->>'sku', 'qty', (l->>'qty')::numeric, 'unit_price', (l->>'unit_price')::numeric, 'discount_pct', (l->>'discount_pct')::numeric, 'tax', (l->>'tax')::numeric, 'total', (l->>'total')::numeric)) into its from jsonb_array_elements(c->'lines') l;
  if q is null then
    insert into public.quotations(number, customer_id, warehouse_id, status, quote_date, valid_until, items, discount, tax, total, note, created_by)
    values (app.next_no('QT'), nullif(p->>'customer_id','')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'status',''),'draft'), coalesce(nullif(p->>'quote_date','')::date, app.today()), nullif(p->>'valid_until','')::date, its, (c->>'discount')::numeric, (c->>'tax')::numeric, (c->>'total')::numeric, nullif(p->>'note',''), auth.uid()) returning id into q;
  else
    update public.quotations set customer_id = nullif(p->>'customer_id','')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, status = coalesce(nullif(p->>'status',''), status), quote_date = coalesce(nullif(p->>'quote_date','')::date, quote_date), valid_until = nullif(p->>'valid_until','')::date,
      items = its, discount = (c->>'discount')::numeric, tax = (c->>'tax')::numeric, total = (c->>'total')::numeric, note = nullif(p->>'note','') where id = q and quotations.status <> 'converted';
    if not found then raise exception 'This quotation can no longer be changed.'; end if;
  end if;
  return q;
end $$;

create function public.issue_gift_card(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid; a public.accounts; amt numeric := round((p->>'amount')::numeric, 2); d date := app.today(); cd text;
begin
  perform app.need('promo.manage');
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  select * into a from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null and active;
  if not found then raise exception 'Choose how the gift card is paid for.'; end if;
  cd := upper(coalesce(nullif(btrim(p->>'code'),''), 'GC-' || substr(replace(gen_random_uuid()::text,'-',''),1,12)));
  insert into public.gift_cards(code, customer_id, amount, balance, issued_on, expires_on, created_by) values (cd, nullif(p->>'customer_id','')::uuid, amt, amt, d, nullif(p->>'expires_on','')::date, auth.uid()) returning id into g;
  perform app.post(d, 'gift card', 'gift_card', g, 'Gift card ' || cd, jsonb_build_array(jsonb_build_object('a', a.id, 'd', amt), jsonb_build_object('a', app.acct('gift_cards'), 'c', amt)));
  return g;
end $$;

-- ---------- products and stock ----------
create function app.adjust(p_product uuid, p_wh uuid, p_dir text, p_qty numeric, p_reason text, p_date date, p_note text) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.stock_adjustments; c numeric; v numeric;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than zero.'; end if;
  insert into public.stock_adjustments(number, product_id, warehouse_id, direction, qty, reason, adjust_date, note, created_by) values (app.next_no('ADJ'), p_product, p_wh, p_dir, p_qty, p_reason, p_date, p_note, auth.uid()) returning * into a;
  select cost_price into c from public.products where id = p_product;
  v := round(p_qty * c, 2) * case when p_dir = 'addition' then 1 else -1 end;
  perform app.move_stock(p_product, p_wh, case when p_dir = 'addition' then p_qty else -p_qty end, 'adjustment', 'adjustment', a.id, a.number, c);
  perform app.post(p_date, 'stock adjustment', 'adjustment', a.id, a.number || ' ' || p_reason, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', v), jsonb_build_object('a', app.acct(case when p_reason = 'Opening stock' then 'capital' else 'stock_adjust' end), 'c', v)));
  return a.id;
end $$;
create function public.adjust_stock(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r text := coalesce(nullif(p->>'reason',''),'Stock count');
begin
  perform app.need('stock.manage');
  return app.adjust((p->>'product_id')::uuid, (p->>'warehouse_id')::uuid, p->>'direction', round((p->>'qty')::numeric,3), r, coalesce(nullif(p->>'adjust_date','')::date, app.today()), nullif(p->>'note',''));
end $$;

create function app.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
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
    warranty_id = nullif(p->>'warranty_id','')::uuid, custom = coalesce(p->'custom', custom)
  where id = i returning * into r;
  if not found then raise exception 'This product no longer exists.'; end if;
  if q > 0 and nullif(p->>'id','') is null then
    perform app.adjust(i, coalesce(nullif(p->>'warehouse_id','')::uuid, (select default_warehouse_id from public.settings where id = 1)), 'addition', q, 'Opening stock', app.today(), null);
  end if;
  return i;
end $$;
create function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; v text; base text; root uuid;
begin
  perform app.need('products.manage');
  i := app.save_product(p);
  -- each variant is its own product, with its own code, price and stock
  if jsonb_typeof(p->'variants') = 'array' and jsonb_array_length(p->'variants') > 0 then
    select sku, coalesce(parent_id, id) into base, root from public.products where id = i;
    for v in select btrim(x) from jsonb_array_elements_text(p->'variants') x where btrim(x) <> '' loop
      if not exists (select 1 from public.products where parent_id = root and lower(variant_label) = lower(v)) then
        perform app.save_product((p - 'id' - 'barcode' - 'variants' - 'opening_stock') || jsonb_build_object('sku', base || '-' || upper(regexp_replace(v, '[^A-Za-z0-9]+', '', 'g')), 'parent_id', root, 'variant_label', v));
      end if;
    end loop;
  end if;
  return i;
end $$;
create function public.delete_product(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('products.manage');
  begin
    delete from public.products where id = p_id;
    return 'deleted';
  exception when foreign_key_violation then
    update public.products set status = 'archived' where id = p_id;
    return 'archived';
  end;
end $$;
create function public.import_products(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; added int := 0; changed int := 0; errs jsonb := '[]'; cat uuid; sub uuid; br uuid; un uuid; tx uuid; ex uuid; m text;
begin
  perform app.need('products.manage');
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      cat := null; sub := null; br := null; un := null; tx := null; ex := null;
      if nullif(btrim(r->>'category'),'') is not null then
        select id into cat from public.categories where lower(name) = lower(btrim(r->>'category')) and parent_id is null;
        if cat is null then insert into public.categories(name) values (btrim(r->>'category')) returning id into cat; end if;
        if nullif(btrim(r->>'sub_category'),'') is not null then
          select id into sub from public.categories where lower(name) = lower(btrim(r->>'sub_category')) and parent_id = cat;
          if sub is null then insert into public.categories(name, parent_id) values (btrim(r->>'sub_category'), cat) returning id into sub; end if;
        end if;
      end if;
      if nullif(btrim(r->>'brand'),'') is not null then
        select id into br from public.brands where lower(name) = lower(btrim(r->>'brand'));
        if br is null then insert into public.brands(name) values (btrim(r->>'brand')) returning id into br; end if;
      end if;
      if nullif(btrim(r->>'unit'),'') is not null then
        select id into un from public.units where lower(name) = lower(btrim(r->>'unit')) or lower(short_name) = lower(btrim(r->>'unit')) limit 1;
        if un is null then raise exception 'Unit "%" does not exist', r->>'unit'; end if;
      end if;
      if nullif(btrim(r->>'tax_rate'),'') is not null then
        select id into tx from public.taxes where rate = (r->>'tax_rate')::numeric and active order by created_at limit 1;
        if tx is null then raise exception 'There is no tax with rate %', r->>'tax_rate'; end if;
      end if;
      select id into ex from public.products where sku = nullif(btrim(r->>'sku'),'');
      if ex is null then
        perform app.save_product(r || jsonb_build_object('category_id', coalesce(sub, cat), 'brand_id', br, 'unit_id', un, 'tax_id', tx, 'tags', '[]'::jsonb));
        added := added + 1;
      else
        update public.products set name = coalesce(nullif(btrim(r->>'name'),''), name), barcode = coalesce(nullif(btrim(r->>'barcode'),''), barcode), category_id = coalesce(sub, cat, category_id), brand_id = coalesce(br, brand_id), unit_id = coalesce(un, unit_id), tax_id = coalesce(tx, tax_id),
          cost_price = coalesce(nullif(r->>'cost_price','')::numeric, cost_price), sell_price = coalesce(nullif(r->>'sell_price','')::numeric, sell_price), min_qty = coalesce(nullif(r->>'min_qty','')::numeric, min_qty), expiry_date = coalesce(nullif(r->>'expiry_date','')::date, expiry_date) where id = ex;
        changed := changed + 1;
      end if;
    exception when others then
      get stacked diagnostics m = message_text;
      errs := errs || jsonb_build_array(jsonb_build_object('row', n, 'name', r->>'name', 'error', m));
    end;
  end loop;
  return jsonb_build_object('added', added, 'updated', changed, 'errors', errs);
end $$;

create function public.save_transfer(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare t uuid; x jsonb;
begin
  perform app.need('stock.manage');
  if p->>'from_id' = p->>'to_id' then raise exception 'Choose two different warehouses.'; end if;
  insert into public.stock_transfers(number, from_id, to_id, transfer_date, note, created_by) values (app.next_no('TRF'), (p->>'from_id')::uuid, (p->>'to_id')::uuid, coalesce(nullif(p->>'transfer_date','')::date, app.today()), nullif(p->>'note',''), auth.uid()) returning id into t;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    insert into public.stock_transfer_items(transfer_id, product_id, qty, unit_cost) select t, id, round((x->>'qty')::numeric,3), cost_price from public.products where id = (x->>'product_id')::uuid;
  end loop;
  if coalesce(p->>'status','pending') <> 'pending' then perform public.set_transfer_status(t, p->>'status'); end if;
  return t;
end $$;
create function public.set_transfer_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.stock_transfers; i public.stock_transfer_items;
begin
  perform app.need('stock.manage');
  select * into t from public.stock_transfers where id = p_id for update;
  if not found or t.status in ('completed','cancelled') then raise exception 'This transfer is closed.'; end if;
  if p_status not in ('in_transit','completed','cancelled') or p_status = t.status then raise exception 'That status is not possible.'; end if;
  for i in select * from public.stock_transfer_items where transfer_id = t.id order by product_id loop
    if t.status = 'pending' and p_status in ('in_transit','completed') then perform app.move_stock(i.product_id, t.from_id, -i.qty, 'transfer out', 'transfer', t.id, t.number, i.unit_cost); end if;
    if p_status = 'completed' then perform app.move_stock(i.product_id, t.to_id, i.qty, 'transfer in', 'transfer', t.id, t.number, i.unit_cost); end if;
    if t.status = 'in_transit' and p_status = 'cancelled' then perform app.move_stock(i.product_id, t.from_id, i.qty, 'transfer cancelled', 'transfer', t.id, t.number, i.unit_cost); end if;
  end loop;
  update public.stock_transfers set status = p_status where id = t.id;
end $$;

-- ---------- purchases ----------
create function public.save_purchase(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.purchases; x jsonb; pr record; g numeric; tot numeric := 0; run numeric := 0; pd numeric := 0; ps numeric := 0; sd numeric; ss numeric; net_ numeric; tx numeric; sn numeric := 0; st numeric := 0; it public.purchase_items;
  disc numeric := coalesce(nullif(p->>'discount','')::numeric,0); ship numeric := coalesce(nullif(p->>'shipping','')::numeric,0); want text := coalesce(nullif(p->>'status',''),'draft');
begin
  perform app.need('purchases.manage');
  if nullif(p->>'supplier_id','') is null then raise exception 'Choose a supplier.'; end if;
  if nullif(p->>'warehouse_id','') is null then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.purchases(number, supplier_id, warehouse_id, order_date, created_by) values (app.next_no('PO'), (p->>'supplier_id')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'order_date','')::date, app.today()), auth.uid()) returning * into b;
  else
    select * into b from public.purchases where id = (p->>'id')::uuid for update;
    if not found or b.status in ('received','cancelled') then raise exception 'This order can no longer be changed.'; end if;
    delete from public.purchase_items where purchase_id = b.id;
  end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    select z.id, z.name || coalesce(' - ' || z.variant_label,'') as name, coalesce(t.rate,0) rate into pr from public.products z left join public.taxes t on t.id = z.tax_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    g := round((x->>'qty')::numeric * (x->>'unit_cost')::numeric, 2);
    insert into public.purchase_items(purchase_id, product_id, name, qty, unit_cost, tax_rate, net) values (b.id, pr.id, pr.name, round((x->>'qty')::numeric,3), (x->>'unit_cost')::numeric, coalesce(nullif(x->>'tax_rate','')::numeric, pr.rate), g);
    tot := tot + g;
  end loop;
  if disc > tot then raise exception 'The discount is more than the order.'; end if;
  for it in select * from public.purchase_items where purchase_id = b.id order by id loop
    run := run + it.net;
    sd := case when tot = 0 then 0 else round(disc * run / tot, 2) - pd end; pd := pd + sd;
    ss := case when tot = 0 then 0 else round(ship * run / tot, 2) - ps end; ps := ps + ss;
    net_ := it.net - sd; tx := round(net_ * it.tax_rate / 100, 2);
    update public.purchase_items set net = net_, tax = tx, landed = net_ + ss where id = it.id;
    sn := sn + net_; st := st + tx;
  end loop;
  if tot = 0 then ship := 0; end if;
  update public.purchases set supplier_id = (p->>'supplier_id')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, order_date = coalesce(nullif(p->>'order_date','')::date, order_date), expected_date = nullif(p->>'expected_date','')::date, supplier_ref = nullif(p->>'supplier_ref',''),
    discount = disc, shipping = ship, net = sn, tax = st, total = sn + st + ship, note = nullif(p->>'note','') where id = b.id;
  if want <> b.status then perform public.set_purchase_status(b.id, want); end if;
  if want = 'received' and jsonb_typeof(p->'payment') = 'object' then perform app.pay(null, b.id, p->'payment'); end if;
  return b.id;
end $$;
create function public.set_purchase_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.purchases; i public.purchase_items; q numeric; c numeric; nc numeric; diff numeric := 0; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = p_id for update;
  if not found or b.status in ('received','cancelled') then raise exception 'This order is closed.'; end if;
  if p_status not in ('draft','sent','approved','received','cancelled') then raise exception 'That status is not possible.'; end if;
  if p_status = 'received' then
    perform set_config('app.costing', 'on', true);
    for i in select * from public.purchase_items where purchase_id = b.id order by product_id loop
      select cost_price into c from public.products where id = i.product_id for update;
      select greatest(coalesce(sum(qty),0),0) into q from public.stock_levels where product_id = i.product_id;
      nc := round((q * c + i.landed) / (q + i.qty), 4);
      perform app.move_stock(i.product_id, b.warehouse_id, i.qty, 'purchase', 'purchase', b.id, b.number, round(i.landed / i.qty, 4));
      update public.products set cost_price = nc where id = i.product_id;
      -- the average is kept to 4 decimals; book the rounding so stock value and ledger agree
      diff := diff + (round((q + i.qty) * nc, 2) - round(q * c, 2) - i.landed);
    end loop;
    perform set_config('app.costing', 'off', true);
    perform app.post(d, 'purchase', 'purchase', b.id, 'Purchase ' || b.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('inventory'), 'd', b.net + b.shipping + diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff),
      jsonb_build_object('a', app.acct('tax'), 'd', b.tax), jsonb_build_object('a', app.acct('payable'), 'c', b.total)));
    update public.purchases set received_date = d where id = b.id;
  end if;
  update public.purchases set status = p_status where id = b.id;
end $$;
create function public.return_purchase(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.purchases; r public.purchase_returns; x jsonb; i public.purchase_items; q numeric; n numeric; t numeric; c numeric; sn numeric := 0; st numeric := 0; val numeric := 0; back numeric; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = (p->>'purchase_id')::uuid for update;
  if not found or b.status <> 'received' then raise exception 'Only received purchases can be returned.'; end if;
  insert into public.purchase_returns(number, purchase_id, return_date, reason, created_by) values (app.next_no('PR'), b.id, d, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric,3); continue when q is null or q = 0;
    select * into i from public.purchase_items where id = (x->>'purchase_item_id')::uuid and purchase_id = b.id for update;
    if not found then raise exception 'That item is not on this purchase.'; end if;
    if q < 0 or i.returned_qty + q > i.qty then raise exception 'You can return at most % of %.', trim_scale(i.qty - i.returned_qty), i.name; end if;
    n := round(i.net * (i.returned_qty + q) / i.qty, 2) - round(i.net * i.returned_qty / i.qty, 2);
    t := round(i.tax * (i.returned_qty + q) / i.qty, 2) - round(i.tax * i.returned_qty / i.qty, 2);
    select cost_price into c from public.products where id = i.product_id;
    update public.purchase_items set returned_qty = returned_qty + q where id = i.id;
    insert into public.purchase_return_items(return_id, purchase_item_id, product_id, name, qty, total) values (r.id, i.id, i.product_id, i.name, q, n + t);
    perform app.move_stock(i.product_id, b.warehouse_id, -q, 'purchase return', 'purchase', b.id, r.number, c);
    val := val + round(q * c, 2); sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.purchase_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  update public.purchases set returned = returned + sn + st where id = b.id returning * into b;
  perform app.post(d, 'purchase return', 'purchase', b.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('payable'), 'd', sn + st), jsonb_build_object('a', app.acct('inventory'), 'c', val), jsonb_build_object('a', app.acct('tax'), 'c', st), jsonb_build_object('a', app.acct('stock_adjust'), 'c', sn - val)));
  back := greatest(b.paid - (b.total - b.returned), 0);
  perform app.refund(null, b.id, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.purchase_returns set net = sn, tax = st, total = sn + st, refunded = back where id = r.id;
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st, 'refunded', back);
end $$;

-- ---------- finance ----------
create function public.save_entry(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.finance_entries; k text := p->>'kind'; amt numeric := round((p->>'amount')::numeric,2);
begin
  perform app.need('finance.manage');
  if k not in ('expense','income') then raise exception 'Unknown kind.'; end if;
  if not exists (select 1 from public.accounts where id = nullif(p->>'category_id','')::uuid and type = k) then raise exception 'Choose a category.'; end if;
  if not exists (select 1 from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null) then raise exception 'Choose an account.'; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.finance_entries(number, kind, category_id, account_id, amount, entry_date, payee, note, created_by) values (app.next_no(case when k='expense' then 'EXP' else 'INC' end), k, (p->>'category_id')::uuid, (p->>'account_id')::uuid, amt, coalesce(nullif(p->>'entry_date','')::date, app.today()), nullif(p->>'payee',''), nullif(p->>'note',''), auth.uid()) returning * into e;
  else
    update public.finance_entries set category_id = (p->>'category_id')::uuid, account_id = (p->>'account_id')::uuid, amount = amt, entry_date = coalesce(nullif(p->>'entry_date','')::date, entry_date), payee = nullif(p->>'payee',''), note = nullif(p->>'note','') where id = (p->>'id')::uuid and kind = k returning * into e;
    if not found then raise exception 'This entry no longer exists.'; end if;
    delete from public.journal_entries where ref_type = 'finance_entry' and ref_id = e.id;
  end if;
  perform app.post(e.entry_date, k, 'finance_entry', e.id, e.number || coalesce(' ' || e.payee,''), case when k = 'expense'
    then jsonb_build_array(jsonb_build_object('a', e.category_id, 'd', amt), jsonb_build_object('a', e.account_id, 'c', amt))
    else jsonb_build_array(jsonb_build_object('a', e.account_id, 'd', amt), jsonb_build_object('a', e.category_id, 'c', amt)) end);
  return e.id;
end $$;
create function public.delete_entry(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  delete from public.journal_entries where ref_type = 'finance_entry' and ref_id = p_id;
  delete from public.finance_entries where id = p_id;
end $$;
create function public.transfer_money(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.money_transfers; amt numeric := round((p->>'amount')::numeric,2);
begin
  perform app.need('finance.manage');
  if p->>'from_id' = p->>'to_id' then raise exception 'Choose two different accounts.'; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if (select count(*) from public.accounts where id in ((p->>'from_id')::uuid, (p->>'to_id')::uuid) and money_kind is not null) <> 2 then raise exception 'Choose two money accounts.'; end if;
  insert into public.money_transfers(number, from_id, to_id, amount, transfer_date, note, created_by) values (app.next_no('MT'), (p->>'from_id')::uuid, (p->>'to_id')::uuid, amt, coalesce(nullif(p->>'transfer_date','')::date, app.today()), nullif(p->>'note',''), auth.uid()) returning * into t;
  perform app.post(t.transfer_date, 'transfer', 'money_transfer', t.id, t.number, jsonb_build_array(jsonb_build_object('a', t.to_id, 'd', amt), jsonb_build_object('a', t.from_id, 'c', amt)));
  return t.id;
end $$;
create function public.delete_money_transfer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  delete from public.journal_entries where ref_type = 'money_transfer' and ref_id = p_id;
  delete from public.money_transfers where id = p_id;
end $$;
create function public.set_opening_balance(p_account uuid, p_amount numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  if not exists (select 1 from public.accounts where id = p_account and money_kind is not null) then raise exception 'Choose a money account.'; end if;
  delete from public.journal_entries where ref_type = 'opening' and ref_id = p_account;
  perform app.post(app.today(), 'opening balance', 'opening', p_account, 'Opening balance', jsonb_build_array(jsonb_build_object('a', p_account, 'd', p_amount), jsonb_build_object('a', app.acct('capital'), 'c', p_amount)));
end $$;

-- ---------- HR ----------
create function public.punch(p_action text) returns public.attendance language plpgsql security definer set search_path = '' as $$
declare e public.employees; a public.attendance; d date := app.today(); st time; late boolean := false; g int; tz text;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select * into e from public.employees where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  select * into a from public.attendance where employee_id = e.id and day = d for update;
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
create function public.request_leave(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; l uuid;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select id into e from public.employees where user_id = auth.uid();
  if e is null then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason) values (e, (p->>'leave_type_id')::uuid, (p->>'from_date')::date, (p->>'to_date')::date, nullif(p->>'reason','')) returning id into l;
  return l;
end $$;
create function public.decide_leave(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leaves;
begin
  perform app.need('hr.manage');
  if p_status not in ('approved','rejected') then raise exception 'That status is not possible.'; end if;
  update public.leaves set status = p_status where id = p_id and status = 'pending' returning * into l;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_status = 'approved' then
    insert into public.attendance(employee_id, day, status) select l.employee_id, g::date, 'leave' from generate_series(l.from_date, l.to_date, interval '1 day') g on conflict (employee_id, day) do nothing;
  end if;
end $$;
create function public.generate_payroll(p_month date) returns int language plpgsql security definer set search_path = '' as $$
declare e public.employees; m date := date_trunc('month', p_month)::date; days int; un numeric; cut numeric; n int := 0;
begin
  perform app.need('hr.manage');
  days := extract(day from (m + interval '1 month' - interval '1 day'));
  for e in select * from public.employees x where status = 'active' and salary > 0 and (join_date is null or join_date < m + interval '1 month') and not exists (select 1 from public.payroll where employee_id = x.id and month = m) loop
    select coalesce(sum(case a.status when 'absent' then 1 when 'half_day' then 0.5
      when 'leave' then case when exists (select 1 from public.leaves l join public.leave_types t on t.id = l.leave_type_id where l.employee_id = e.id and l.status = 'approved' and a.day between l.from_date and l.to_date and not t.paid) then 1 else 0 end
      else 0 end), 0) into un from public.attendance a where a.employee_id = e.id and a.day >= m and a.day < m + interval '1 month';
    cut := round(e.salary * un / days, 2);
    insert into public.payroll(number, employee_id, month, basic, deductions, gross, deducted, net, unpaid_days)
    values (app.next_no('PS'), e.id, m, e.salary, case when cut > 0 then jsonb_build_array(jsonb_build_object('label','Unpaid days','amount',cut)) else '[]' end, e.salary, cut, e.salary - cut, un);
    n := n + 1;
  end loop;
  return n;
end $$;
create function public.save_payroll(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare g numeric; d numeric; b numeric := round((p->>'basic')::numeric,2);
begin
  perform app.need('hr.manage');
  select b + coalesce(sum(round((x->>'amount')::numeric,2)),0) into g from jsonb_array_elements(p->'allowances') x;
  select coalesce(sum(round((x->>'amount')::numeric,2)),0) into d from jsonb_array_elements(p->'deductions') x;
  if d > g then raise exception 'Deductions are more than the salary.'; end if;
  update public.payroll set basic = b, allowances = p->'allowances', deductions = p->'deductions', gross = g, deducted = d, net = g - d where id = (p->>'id')::uuid and status = 'pending';
  if not found then raise exception 'This salary is already paid.'; end if;
end $$;
create function public.pay_payroll(p_id uuid, p_account uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.payroll; a uuid; unp numeric;
begin
  perform app.need('hr.manage');
  select id into a from public.accounts where id = p_account and money_kind is not null and active;
  if a is null then raise exception 'Choose the account to pay from.'; end if;
  update public.payroll set status = 'paid', account_id = a, paid_on = app.today() where id = p_id and status = 'pending' returning * into r;
  if not found then raise exception 'This salary is already paid.'; end if;
  -- unpaid days were never earned; other deductions are owed onward (tax, fund)
  select coalesce(sum((x->>'amount')::numeric),0) into unp from jsonb_array_elements(r.deductions) x where x->>'label' = 'Unpaid days';
  perform app.post(app.today(), 'salary', 'payroll', r.id, 'Salary ' || r.number, jsonb_build_array(jsonb_build_object('a', app.acct('salaries'), 'd', r.gross - unp), jsonb_build_object('a', a, 'c', r.net), jsonb_build_object('a', app.acct('payroll_due'), 'c', r.deducted - unp)));
end $$;

-- ---------- users ----------
create function public.my_access() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'phone', u.phone, 'status', u.status, 'role', r.name, 'permissions', case when u.status = 'active' and r.active then r.permissions else '{}' end, 'store_id', u.store_id, 'avatar_url', u.avatar_url, 'prefs', u.prefs,
    'warehouse_id', coalesce((select warehouse_id from public.stores where id = u.store_id), (select default_warehouse_id from public.settings where id = 1)))
  from public.profiles u left join public.roles r on r.id = u.role_id where u.id = auth.uid();
$$;
create function public.update_my_profile(p_name text, p_phone text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(p_name),'') is null then raise exception 'Enter your name.'; end if;
  update public.profiles set full_name = btrim(p_name), phone = nullif(p_phone,'') where id = auth.uid();
end $$;
create function public.set_user(p_id uuid, p_role uuid, p_status text, p_store uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare is_admin boolean := app.has_perm('*'); was_admin boolean; to_admin boolean;
begin
  perform app.need('users.manage');
  perform pg_advisory_xact_lock(727001);
  select coalesce(r.permissions @> array['*'], false) into was_admin from public.profiles u left join public.roles r on r.id = u.role_id where u.id = p_id;
  if not found then raise exception 'This user no longer exists.'; end if;
  select coalesce((select permissions @> array['*'] from public.roles where id = p_role), false) into to_admin;
  if (was_admin or to_admin) and not is_admin then raise exception 'Only an admin can do this.' using errcode='42501'; end if;
  if not is_admin and exists (select 1 from public.roles r, unnest(r.permissions) x where r.id = p_role and not app.has_perm(x)) then raise exception 'You cannot give a role more access than your own.' using errcode='42501'; end if;
  if p_status = 'active' and p_role is null then raise exception 'Choose a role first.'; end if;
  update public.profiles set role_id = p_role, status = p_status, store_id = p_store where id = p_id;
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.permissions @> array['*']) then raise exception 'There must always be at least one active admin.'; end if;
end $$;
create function app.on_role_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.permissions @> array['*'])
     and exists (select 1 from public.profiles) then raise exception 'There must always be at least one active admin.'; end if;
  return null;
end $$;
create trigger role_change after update or delete on public.roles for each row execute function app.on_role_change();
create function public.set_gift_card(p_id uuid, p_active boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('promo.manage');
  update public.gift_cards set active = p_active where id = p_id;
end $$;
`,"../../supabase/migrations/004_views_reports.sql":`-- Inventory POS: read views (they follow the reader's own permissions) and reports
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
declare k text := '%' || replace(replace(lower(btrim(q)),'\\','\\\\'),'%','\\%') || '%'; o jsonb := '[]';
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
`,"../../supabase/migrations/005_security_seed.sql":`-- Inventory POS: starting data, row rules, grants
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
`,"../../supabase/migrations/006_apps_website.sql":`-- Inventory POS: team apps, website content and online orders
create table public.projects (id uuid primary key default gen_random_uuid(), name text not null, description text, status text not null default 'active' check (status in ('active','done')), created_by uuid default auth.uid() references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create table public.project_tasks (id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, title text not null check (btrim(title) <> ''), tag text, stage text not null default 'todo' check (stage in ('todo','doing','review','done')), progress int not null default 0 check (progress between 0 and 100), due_date date, assignees uuid[] not null default '{}', position numeric not null default extract(epoch from now()), created_at timestamptz not null default now());
create table public.contacts (id uuid primary key default gen_random_uuid(), name text not null, company text, phone text, email text, label text not null default 'Other', notes text, favourite boolean not null default false, created_at timestamptz not null default now());
create table public.feed_posts (id uuid primary key default gen_random_uuid(), author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, body text not null check (btrim(body) <> '' and length(body) <= 5000), photo_url text check (photo_url ~ '^https?://[^ "<>]+$'), feeling text check (length(feeling) <= 40), place text check (length(place) <= 80), created_at timestamptz not null default now());
create table public.feed_likes (post_id uuid references public.feed_posts(id) on delete cascade, user_id uuid default auth.uid() references public.profiles(id) on delete cascade, primary key (post_id, user_id));
create table public.feed_comments (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.feed_posts(id) on delete cascade, author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, body text not null check (btrim(body) <> '' and length(body) <= 2000), created_at timestamptz not null default now());
create table public.files (id uuid primary key default gen_random_uuid(), name text not null check (btrim(name) <> ''), folder_id uuid references public.files(id) on delete restrict, is_folder boolean not null default false, path text unique, size bigint not null default 0, mime text, starred boolean not null default false, owner_id uuid default auth.uid() references public.profiles(id) on delete set null, created_at timestamptz not null default now(), check (is_folder or path is not null));

create table public.cms_pages (id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), body text, status text not null default 'draft' check (status in ('draft','published')), updated_at timestamptz not null default now(), created_at timestamptz not null default now());
create table public.blog_categories (id uuid primary key default gen_random_uuid(), name text not null unique, active boolean not null default true, created_at timestamptz not null default now());
create table public.blog_posts (id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), category_id uuid references public.blog_categories(id) on delete set null, tags text[] not null default '{}', excerpt text, body text, cover_url text, status text not null default 'draft' check (status in ('draft','published')), published_on date, created_at timestamptz not null default now());
create table public.blog_comments (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.blog_posts(id) on delete cascade, name text not null check (btrim(name) <> '' and length(name) <= 80), body text not null check (btrim(body) <> '' and length(body) <= 2000), status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz not null default now());
create table public.testimonials (id uuid primary key default gen_random_uuid(), name text not null, role text, rating int not null default 5 check (rating between 1 and 5), body text not null, active boolean not null default true, created_at timestamptz not null default now());
create table public.faqs (id uuid primary key default gen_random_uuid(), question text not null, answer text not null, category text not null default 'General', position int not null default 0, active boolean not null default true, created_at timestamptz not null default now());
create table public.locations (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('country','state','city')), name text not null, code text, parent_id uuid references public.locations(id) on delete restrict, active boolean not null default true, created_at timestamptz not null default now(), check ((kind = 'country') = (parent_id is null)));

create table public.online_orders (id uuid primary key default gen_random_uuid(), number text not null unique, name text not null, phone text not null, email text, address text not null, note text, items jsonb not null, total numeric(14,2) not null, pay_by text not null default 'delivery' check (pay_by in ('delivery','upi')), pay_reference text, status text not null default 'new' check (status in ('new','accepted','rejected')), sale_id uuid references public.sales(id) on delete set null, created_at timestamptz not null default now());
create table public.delete_requests (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete set null, name text, email text, reason text, status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz not null default now());

create view public.v_project_tasks with (security_invoker = on) as select t.*, p.name as project_name, lower(t.title || ' ' || coalesce(t.tag,'')) as search from public.project_tasks t join public.projects p on p.id = t.project_id;
create view public.v_projects with (security_invoker = on) as select p.*, (select count(*) from public.project_tasks t where t.project_id = p.id)::int as tasks, (select count(*) from public.project_tasks t where t.project_id = p.id and t.stage = 'done')::int as done from public.projects p;
create view public.v_contacts with (security_invoker = on) as select c.*, lower(concat_ws(' ', c.name, c.company, c.phone, c.email)) as search from public.contacts c;
create view public.v_feed with (security_invoker = on) as select p.*, u.full_name as author_name, (select count(*) from public.feed_likes l where l.post_id = p.id)::int as likes, exists (select 1 from public.feed_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked, (select count(*) from public.feed_comments c where c.post_id = p.id)::int as comments from public.feed_posts p join public.profiles u on u.id = p.author_id;
create view public.v_feed_comments with (security_invoker = on) as select c.*, u.full_name as author_name from public.feed_comments c join public.profiles u on u.id = c.author_id;
create view public.v_files with (security_invoker = on) as select f.*, u.full_name as owner_name, lower(f.name) as search from public.files f left join public.profiles u on u.id = f.owner_id;
create view public.v_blog_posts with (security_invoker = on) as select b.*, c.name as category_name, lower(b.title || ' ' || array_to_string(b.tags,' ')) as search from public.blog_posts b left join public.blog_categories c on c.id = b.category_id;
create view public.v_blog_comments with (security_invoker = on) as select c.*, b.title as post_title, b.slug from public.blog_comments c join public.blog_posts b on b.id = c.post_id;
create view public.v_locations with (security_invoker = on) as select l.*, p.name as parent_name, lower(l.name) as search from public.locations l left join public.locations p on p.id = l.parent_id;
create view public.v_online_orders with (security_invoker = on) as select o.*, s.number as sale_number, lower(o.number || ' ' || o.name || ' ' || o.phone) as search from public.online_orders o left join public.sales s on s.id = o.sale_id;

create function app.on_location() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if new.parent_id is not null then
    select kind into k from public.locations where id = new.parent_id;
    if (new.kind = 'state' and k <> 'country') or (new.kind = 'city' and k <> 'state') then raise exception 'A state belongs to a country, and a city belongs to a state.'; end if;
  end if;
  return new;
end $$;
create trigger location_check before insert or update on public.locations for each row execute function app.on_location();

-- ---------- public shop ----------
create function public.site_info() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company_name', company_name, 'phone', phone, 'email', email, 'address', address, 'currency_code', currency_code, 'timezone', timezone, 'shop_enabled', shop_enabled, 'logo_url', logo_url, 'date_format', date_format, 'time_format', time_format, 'language', language, 'language_switch', language_switch, 'google_sign_in', google_sign_in, 'signup_open', signup_open, 'maintenance', maintenance, 'maintenance_message', maintenance_message, 'coming_soon', coming_soon, 'coming_soon_text', coming_soon_text, 'coming_soon_date', coming_soon_date, 'cookie_notice', cookie_notice, 'cookie_text', cookie_text, 'show_pricing', show_pricing, 'shop_cod', shop_cod, 'shop_upi', shop_upi, 'upi_id', case when shop_upi then upi_id end) from public.settings where id = 1;
$$;
create function app.shop_items(ids uuid[] default null) returns table (id uuid, name text, description text, image_url text, category text, unit text, price numeric, was numeric, in_stock boolean, available numeric, allow_decimal boolean) language sql stable security definer set search_path = '' as $$
  -- the price a visitor pays: after discount, with tax
  select p.id, p.full_name, p.description, p.image_url, coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,'')), p.unit,
    round(round(p.sell_price * (100 - app.auto_discount(p.id)) / 100, 2) * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2),
    round(p.sell_price * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2), coalesce(s.qty, 0) > 0, coalesce(s.qty, 0), coalesce(u.allow_decimal, false)
  from public.v_products p left join public.units u on u.id = p.unit_id left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = (select default_warehouse_id from public.settings where settings.id = 1)
  where p.status = 'active' and p.sell_price > 0 and (ids is null or p.id = any(ids));
$$;
create function public.shop_catalog() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select shop_enabled from public.settings where id = 1) then raise exception 'The online shop is closed.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) - 'available' order by x.name) from app.shop_items() x), '[]');
end $$;
create function public.place_order(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare i jsonb; pr record; q numeric; its jsonb := '[]'; tot numeric := 0; n text;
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
  n := app.next_no('WEB');
  insert into public.online_orders(pay_by, pay_reference, number, name, phone, email, address, note, items, total) values (case when p->>'pay_by' = 'upi' then 'upi' else 'delivery' end, left(nullif(btrim(p->>'pay_reference'),''), 60), n, btrim(p->>'name'), btrim(p->>'phone'), nullif(btrim(p->>'email'),''), btrim(p->>'address'), nullif(btrim(p->>'note'),''), its, tot);
  return n;
end $$;
create function public.reject_online_order(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('sales.manage');
  update public.online_orders set status = 'rejected' where id = p_id and status = 'new';
  if not found then raise exception 'This online order has already been handled.'; end if;
end $$;
-- finds or adds the customer behind an online order, so it can be turned into a sale
create function public.online_customer(p_id uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.online_orders; c uuid;
begin
  perform app.need('sales.manage');
  select * into o from public.online_orders where id = p_id;
  if not found then raise exception 'This order no longer exists.'; end if;
  select id into c from public.customers where phone = o.phone order by created_at limit 1;
  if c is null then insert into public.customers(name, phone, email, address) values (o.name, o.phone, o.email, o.address) returning id into c; end if;
  return c;
end $$;
create function public.add_blog_comment(p_post uuid, p_name text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.blog_posts where id = p_post and status = 'published') then raise exception 'This post is not open.'; end if;
  if (select count(*) from public.blog_comments where created_at > now() - interval '10 minutes') >= 50 then raise exception 'Too many comments just now. Please try again later.'; end if;
  insert into public.blog_comments(post_id, name, body) values (p_post, p_name, p_body);
end $$;

-- ---------- account removal ----------
create function public.request_account_delete(p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.delete_requests where user_id = auth.uid() and status = 'pending') then raise exception 'You have already asked for this.'; end if;
  insert into public.delete_requests(user_id, name, email, reason) select id, full_name, email, nullif(btrim(p_reason),'') from public.profiles where id = auth.uid();
end $$;
create function public.decide_account_delete(p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path = '' as $$
declare r public.delete_requests;
begin
  perform app.need('users.manage'); perform pg_advisory_xact_lock(727001);
  select * into r from public.delete_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_approve then
    if r.user_id = auth.uid() then raise exception 'Another admin has to approve your own request.'; end if;
    if not app.has_perm('*') and exists (select 1 from public.profiles u join public.roles x on x.id = u.role_id where u.id = r.user_id and x.permissions @> array['*']) then raise exception 'Only an admin can do this.' using errcode='42501'; end if;
    update public.delete_requests set status = 'approved', name = null, email = null where id = p_id;
    delete from auth.users where id = r.user_id;
    if not exists (select 1 from public.profiles u join public.roles x on x.id = u.role_id where u.status = 'active' and x.active and x.permissions @> array['*']) then raise exception 'There must always be at least one active admin.'; end if;
  else update public.delete_requests set status = 'rejected' where id = p_id; end if;
end $$;

-- ---------- row rules ----------
do $$
declare t text;
begin
  foreach t in array array['projects','project_tasks','contacts','feed_posts','feed_likes','feed_comments','files','cms_pages','blog_categories','blog_posts','blog_comments','testimonials','faqs','locations','online_orders','delete_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['v_project_tasks','v_projects','v_contacts','v_feed','v_feed_comments','v_files','v_blog_posts','v_blog_comments','v_locations','v_online_orders'] loop
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); execute format('grant select on public.%I to service_role', t);
  end loop;
  foreach t in array array['projects','project_tasks','contacts'] loop
    execute format('create policy "team" on public.%I for all to authenticated using ((select app.is_active())) with check ((select app.is_active()))', t);
  end loop;
  foreach t in array array['cms_pages','blog_categories','blog_posts','blog_comments','testimonials','faqs','locations'] loop
    execute format('create policy "read" on public.%I for select to authenticated using ((select app.has_perm(''website.manage'')))', t);
    execute format('create policy "add" on public.%I for insert to authenticated with check ((select app.has_perm(''website.manage'')))', t);
    execute format('create policy "change" on public.%I for update to authenticated using ((select app.has_perm(''website.manage''))) with check ((select app.has_perm(''website.manage'')))', t);
    execute format('create policy "remove" on public.%I for delete to authenticated using ((select app.has_perm(''website.manage'')))', t);
  end loop;
end $$;
create policy "read" on public.feed_posts for select to authenticated using ((select app.is_active()));
create policy "own add" on public.feed_posts for insert to authenticated with check (author_id = (select auth.uid()) and (select app.is_active()));
create policy "own remove" on public.feed_posts for delete to authenticated using ((author_id = (select auth.uid()) and (select app.is_active())) or (select app.has_perm('users.manage')));
create policy "read" on public.feed_comments for select to authenticated using ((select app.is_active()));
create policy "own add" on public.feed_comments for insert to authenticated with check (author_id = (select auth.uid()) and (select app.is_active()));
create policy "own remove" on public.feed_comments for delete to authenticated using ((author_id = (select auth.uid()) and (select app.is_active())) or (select app.has_perm('users.manage')));
create policy "read" on public.feed_likes for select to authenticated using ((select app.is_active()));
create policy "own" on public.feed_likes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select app.is_active()));
create policy "read" on public.files for select to authenticated using ((select app.is_active()));
create policy "add" on public.files for insert to authenticated with check (owner_id = (select auth.uid()) and (select app.is_active()));
create policy "change" on public.files for update to authenticated using ((select app.is_active()) and (owner_id = (select auth.uid()) or (select app.has_perm('users.manage')))) with check ((select app.is_active()));
create policy "remove" on public.files for delete to authenticated using ((select app.is_active()) and (owner_id = (select auth.uid()) or (select app.has_perm('users.manage'))));
create policy "read" on public.online_orders for select to authenticated using ((select app.has_perm('sales.view')) or (select app.has_perm('sales.manage')));
create policy "read" on public.delete_requests for select to authenticated using ((select app.has_perm('users.manage')) or user_id = (select auth.uid()));

-- the public website: only published things, never drafts
grant usage on schema public to anon;
grant select on public.cms_pages, public.blog_posts, public.blog_comments, public.blog_categories, public.testimonials, public.faqs to anon;
create policy "public" on public.cms_pages for select to anon using (status = 'published');
create policy "public" on public.blog_posts for select to anon using (status = 'published' and coalesce(published_on, current_date) <= current_date);
create policy "public" on public.blog_comments for select to anon using (status = 'approved');
create policy "public" on public.blog_categories for select to anon using (active);
create policy "public" on public.testimonials for select to anon using (active);
create policy "public" on public.faqs for select to anon using (active);
revoke execute on all functions in schema app from public, anon;
do $$ declare f text; begin
  foreach f in array array['site_info()','shop_catalog()','place_order(jsonb)','add_blog_comment(uuid,text,text)'] loop execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f); end loop;
  foreach f in array array['reject_online_order(uuid)','online_customer(uuid)','request_account_delete(text)','decide_account_delete(uuid,boolean)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
update public.roles set permissions = permissions || '{website.manage}' where name = 'Manager';

insert into storage.buckets(id, name, public, file_size_limit) values ('team-files','team-files', false, 26214400) on conflict (id) do nothing;
create policy "team files read" on storage.objects for select to authenticated using (bucket_id = 'team-files' and (select app.is_active()));
create policy "team files add" on storage.objects for insert to authenticated with check (bucket_id = 'team-files' and (select app.is_active()));
create policy "team files remove" on storage.objects for delete to authenticated using (bucket_id = 'team-files' and exists (select 1 from public.files f where f.path = storage.objects.name and (f.owner_id = (select auth.uid()) or (select app.has_perm('users.manage')))));
create policy "website pictures add" on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and (select app.has_perm('website.manage')));
do $$ declare t text; begin foreach t in array array['cms_pages','blog_posts','projects','online_orders'] loop execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t); end loop; end $$;
`,"../../supabase/migrations/007_more.sql":`-- Inventory POS: team mail, calls, shop reviews, message templates, client register, dashboards and account safety

-- ---------- team mail ----------
create table public.mails (id uuid primary key default gen_random_uuid(), sender_id uuid references public.profiles(id) on delete set null, to_ids uuid[] not null default '{}', subject text not null default '', body text not null default '', reply_to uuid references public.mails(id) on delete set null, sent_at timestamptz, created_at timestamptz not null default now());
create table public.mail_boxes (mail_id uuid references public.mails(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, folder text not null check (folder in ('inbox','sent','draft','spam')), trashed boolean not null default false, read boolean not null default false, starred boolean not null default false, primary key (mail_id, user_id, folder));
create index mail_boxes_user_idx on public.mail_boxes(user_id, folder);
create view public.v_mail with (security_invoker = on) as
  select m.id || ':' || b.folder as id, m.id as mail_id, b.folder, case when b.trashed then 'trash' else b.folder end as place, b.trashed, b.read, b.starred, m.sender_id, u.full_name as sender_name, u.email as sender_email, m.to_ids,
    (select string_agg(x.full_name, ', ' order by x.full_name) from public.profiles x where x.id = any(m.to_ids)) as to_names, m.subject, m.body, m.reply_to, coalesce(m.sent_at, m.created_at) as at, lower(concat_ws(' ', m.subject, m.body, u.full_name)) as search
  from public.mail_boxes b join public.mails m on m.id = b.mail_id left join public.profiles u on u.id = m.sender_id where b.user_id = auth.uid();
create function public.save_mail(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p->>'id','')::uuid; me uuid := auth.uid(); send boolean := coalesce((p->>'send')::boolean, false); ids uuid[];
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode = '42501'; end if;
  select coalesce(array_agg(u.id), '{}') into ids from public.profiles u where u.status = 'active' and u.id in (select x::uuid from jsonb_array_elements_text(coalesce(p->'to_ids','[]')) x);
  if length(coalesce(p->>'subject','')) > 200 or length(coalesce(p->>'body','')) > 20000 then raise exception 'That message is too long.'; end if;
  if send and cardinality(ids) = 0 then raise exception 'Choose who gets this.'; end if;
  if send and btrim(coalesce(p->>'subject','')) = '' and btrim(coalesce(p->>'body','')) = '' then raise exception 'Write something first.'; end if;
  if i is null then insert into public.mails(sender_id, reply_to) values (me, nullif(p->>'reply_to','')::uuid) returning id into i;
  elsif not exists (select 1 from public.mails where id = i and sender_id = me and sent_at is null) then raise exception 'This message has already been sent.'; end if;
  update public.mails set to_ids = ids, subject = btrim(coalesce(p->>'subject','')), body = coalesce(p->>'body',''), sent_at = case when send then now() end where id = i;
  delete from public.mail_boxes where mail_id = i;
  insert into public.mail_boxes(mail_id, user_id, folder, read) values (i, me, case when send then 'sent' else 'draft' end, true);
  if send then insert into public.mail_boxes(mail_id, user_id, folder) select i, x, 'inbox' from unnest(ids) x; end if;
  return i;
end $$;

-- ---------- calls: the browser connects the two people directly, this keeps the ring and the history ----------
create table public.calls (id uuid primary key default gen_random_uuid(), caller_id uuid not null references public.profiles(id) on delete cascade, callee_id uuid not null references public.profiles(id) on delete cascade, kind text not null check (kind in ('audio','video')), status text not null default 'ringing' check (status in ('ringing','answered','declined','missed','ended')), started_at timestamptz not null default now(), answered_at timestamptz, ended_at timestamptz, check (caller_id <> callee_id));
create index calls_people_idx on public.calls(caller_id, callee_id);
create view public.v_calls with (security_invoker = on) as
  select c.*, a.full_name as caller_name, b.full_name as callee_name, case when c.caller_id = auth.uid() then b.full_name else a.full_name end as other_name, case when c.caller_id = auth.uid() then c.callee_id else c.caller_id end as other_id,
    case when c.caller_id = auth.uid() then 'out' else 'in' end as direction, case when c.answered_at is not null and c.ended_at is not null then extract(epoch from c.ended_at - c.answered_at)::int else 0 end as seconds,
    case when c.status = 'ringing' and c.started_at < now() - interval '1 minute' then 'missed' else c.status end as state
  from public.calls c join public.profiles a on a.id = c.caller_id join public.profiles b on b.id = c.callee_id;
create function public.start_call(p_to uuid, p_kind text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  if not app.is_active() or not exists (select 1 from public.profiles where id = p_to and status = 'active') then raise exception 'This person cannot be called.'; end if;
  update public.calls set status = 'missed', ended_at = now() where status = 'ringing' and caller_id = auth.uid();
  insert into public.calls(caller_id, callee_id, kind) values (auth.uid(), p_to, p_kind) returning id into i;
  return i;
end $$;
create function public.set_call(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_id and auth.uid() in (caller_id, callee_id) for update;
  if not found or not app.is_active() then raise exception 'This call is over.'; end if;
  if p_status = 'answered' and c.status = 'ringing' and c.callee_id = auth.uid() then update public.calls set status = 'answered', answered_at = now() where id = p_id;
  elsif p_status = 'declined' and c.status = 'ringing' and c.callee_id = auth.uid() then update public.calls set status = 'declined', ended_at = now() where id = p_id;
  elsif p_status = 'ended' and c.status = 'ringing' then update public.calls set status = 'missed', ended_at = now() where id = p_id;
  elsif p_status = 'ended' and c.status = 'answered' then update public.calls set status = 'ended', ended_at = now() where id = p_id;
  elsif p_status = 'answered' then raise exception 'This call is over.'; end if;
end $$;

-- ---------- messages to customers: the text is ready, the person sends it from their own mail, WhatsApp or phone ----------
create table public.message_templates (id uuid primary key default gen_random_uuid(), name text not null, about text not null default 'sale' check (about in ('sale','quotation','customer','purchase')), channel text not null check (channel in ('email','whatsapp','sms')), subject text, body text not null check (btrim(body) <> ''), active boolean not null default true, created_at timestamptz not null default now(), unique (name, channel));
insert into public.message_templates(name, about, channel, subject, body) values
 ('Invoice','sale','email','Invoice {number} from {shop}', E'Hello {customer},\\n\\nThank you for shopping with us. Your invoice {number} of {date} is for {total}. Amount due: {due}.\\n\\n{shop}\\n{phone}'),
 ('Invoice','sale','whatsapp',null, E'Hello {customer}, thank you for shopping at {shop}. Invoice {number}: {total}. Due: {due}.'),
 ('Invoice','sale','sms',null, '{shop}: invoice {number} of {date}, total {total}, due {due}. Thank you.'),
 ('Payment reminder','sale','whatsapp',null, E'Hello {customer}, a gentle reminder that {due} is due on invoice {number} of {date}. Thank you, {shop}.'),
 ('Payment reminder','sale','email','Payment reminder for {number}', E'Hello {customer},\\n\\nThis is a gentle reminder that {due} is due on invoice {number} of {date}.\\n\\nThank you,\\n{shop}'),
 ('Out for delivery','sale','whatsapp',null, E'Hello {customer}, your order {number} from {shop} is on its way.'),
 ('Quotation','quotation','email','Quotation {number} from {shop}', E'Hello {customer},\\n\\nHere is our quotation {number} for {total}.\\n\\n{items}\\n\\n{shop}\\n{phone}'),
 ('Quotation','quotation','whatsapp',null, E'Hello {customer}, our quotation {number} is for {total}.\\n{items}\\n{shop}'),
 ('Purchase order','purchase','email','Purchase order {number} from {shop}', E'Hello {customer},\\n\\nPlease supply the following:\\n\\n{items}\\n\\nOrder {number}, total {total}.\\n\\n{shop}\\n{phone}'),
 ('Birthday wish','customer','whatsapp',null, E'Happy birthday, {customer}! Best wishes from all of us at {shop}.');

-- ---------- shop reviews ----------
create table public.product_reviews (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, name text not null check (length(btrim(name)) between 2 and 80), rating int not null check (rating between 1 and 5), body text not null check (length(btrim(body)) between 2 and 2000), status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz not null default now());
create view public.v_product_reviews with (security_invoker = on) as select r.*, p.full_name as product_name, lower(r.name || ' ' || r.body || ' ' || p.full_name) as search from public.product_reviews r join public.v_products p on p.id = r.product_id;
create function public.add_review(p_product uuid, p_name text, p_rating int, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select shop_enabled from public.settings where id = 1) or not exists (select 1 from app.shop_items(array[p_product])) then raise exception 'This product is not in the shop.'; end if;
  if length(btrim(coalesce(p_name,''))) not between 2 and 80 or length(btrim(coalesce(p_body,''))) not between 2 and 2000 or p_rating is null or p_rating not between 1 and 5 then raise exception 'Fill in your name, a rating and a few words.'; end if;
  if (select count(*) from public.product_reviews where created_at > now() - interval '10 minutes') >= 50 then raise exception 'Too many reviews just now. Please try again later.'; end if;
  insert into public.product_reviews(product_id, name, rating, body) values (p_product, btrim(p_name), p_rating, btrim(p_body));
end $$;
create function public.shop_reviews(p_product uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not (select shop_enabled from public.settings where id = 1) then '[]'::jsonb
    when p_product is null then coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'rating', a, 'reviews', n)) from (select product_id, round(avg(rating), 1) a, count(*) n from public.product_reviews where status = 'approved' group by 1) q), '[]')
    else coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'rating', rating, 'body', body, 'created_at', created_at) order by created_at desc) from (select * from public.product_reviews where status = 'approved' and product_id = p_product order by created_at desc limit 100) q), '[]') end;
$$;

-- ---------- clients: companies you sell this software to ----------
create table public.packages (id uuid primary key default gen_random_uuid(), name text not null unique, price_month numeric(12,2) not null default 0 check (price_month >= 0), price_year numeric(12,2) not null default 0 check (price_year >= 0), user_limit int check (user_limit > 0), product_limit int check (product_limit > 0), store_limit int check (store_limit > 0), features text[] not null default '{}', popular boolean not null default false, active boolean not null default true, created_at timestamptz not null default now());
create table public.companies (id uuid primary key default gen_random_uuid(), name text not null unique, contact_name text, email text, phone text, address text, website text, status text not null default 'active' check (status in ('active','inactive')), note text, created_at timestamptz not null default now());
create table public.subscriptions (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete restrict, package_id uuid not null references public.packages(id) on delete restrict, cycle text not null default 'year' check (cycle in ('month','year')), amount numeric(12,2) not null check (amount >= 0), starts_on date not null, ends_on date not null, cancelled boolean not null default false, created_at timestamptz not null default now(), check (ends_on >= starts_on));
create table public.client_domains (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, domain text not null unique check (domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$'), status text not null default 'pending' check (status in ('pending','approved','rejected')), expires_on date, created_at timestamptz not null default now());
create table public.client_payments (id uuid primary key default gen_random_uuid(), number text not null unique, subscription_id uuid not null references public.subscriptions(id) on delete restrict, amount numeric(12,2) not null check (amount > 0), method text not null default 'Bank transfer', reference text, paid_on date not null, created_at timestamptz not null default now());
create view public.v_packages with (security_invoker = on) as select p.*, (select count(*) from public.subscriptions s where s.package_id = p.id and not s.cancelled and app.today() between s.starts_on and s.ends_on)::int as subscribers from public.packages p;
create view public.v_subscriptions with (security_invoker = on) as
  select s.*, c.name as company_name, c.email as company_email, p.name as package_name, coalesce((select sum(amount) from public.client_payments x where x.subscription_id = s.id), 0) as paid, s.amount - coalesce((select sum(amount) from public.client_payments x where x.subscription_id = s.id), 0) as due,
    case when s.cancelled then 'cancelled' when s.starts_on > app.today() then 'upcoming' when s.ends_on < app.today() then 'expired' else 'active' end as state, s.ends_on - app.today() as days_left, lower(c.name || ' ' || p.name) as search
  from public.subscriptions s join public.companies c on c.id = s.company_id join public.packages p on p.id = s.package_id;
create view public.v_companies with (security_invoker = on) as
  select c.*, x.package_name, x.ends_on, x.state as plan_state, lower(concat_ws(' ', c.name, c.contact_name, c.email, c.phone)) as search
  from public.companies c left join lateral (select * from public.v_subscriptions s where s.company_id = c.id and not s.cancelled order by s.ends_on desc limit 1) x on true;
create view public.v_client_domains with (security_invoker = on) as select d.*, c.name as company_name, lower(d.domain || ' ' || c.name) as search from public.client_domains d join public.companies c on c.id = d.company_id;
create view public.v_client_payments with (security_invoker = on) as select x.*, c.name as company_name, p.name as package_name, lower(x.number || ' ' || c.name || ' ' || coalesce(x.reference,'')) as search from public.client_payments x join public.subscriptions s on s.id = x.subscription_id join public.companies c on c.id = s.company_id join public.packages p on p.id = s.package_id;
create function public.take_client_payment(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; got numeric; amt numeric := round((p->>'amount')::numeric, 2); i uuid;
begin
  perform app.need('*');
  select * into s from public.subscriptions where id = (p->>'subscription_id')::uuid for update;
  if not found then raise exception 'Choose a subscription.'; end if;
  select coalesce(sum(amount), 0) into got from public.client_payments where subscription_id = s.id;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if amt > s.amount - got then raise exception 'Only % is due on this subscription.', s.amount - got; end if;
  insert into public.client_payments(number, subscription_id, amount, method, reference, paid_on) values (app.next_no('CP'), s.id, amt, coalesce(nullif(p->>'method',''),'Bank transfer'), nullif(p->>'reference',''), coalesce(nullif(p->>'paid_on','')::date, app.today())) returning id into i;
  return i;
end $$;
create function public.renew_subscription(p_id uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; f date; i uuid; pk public.packages;
begin
  perform app.need('*');
  select * into s from public.subscriptions where id = p_id for update;
  if not found then raise exception 'Choose a subscription.'; end if;
  if exists (select 1 from public.subscriptions where company_id = s.company_id and not cancelled and ends_on > s.ends_on) then raise exception 'This company already has a later subscription.'; end if;
  select * into pk from public.packages where id = s.package_id;
  f := greatest(s.ends_on + 1, app.today());
  insert into public.subscriptions(company_id, package_id, cycle, amount, starts_on, ends_on) values (s.company_id, s.package_id, s.cycle, case s.cycle when 'month' then pk.price_month else pk.price_year end, f, (f + case s.cycle when 'month' then interval '1 month' else interval '1 year' end)::date - 1) returning id into i;
  return i;
end $$;
create function public.client_dashboard() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today();
begin
  perform app.need('*');
  return jsonb_build_object('companies', (select count(*) from public.companies), 'active', (select count(*) from public.companies where status = 'active'),
    'subscribers', (select count(distinct company_id) from public.v_subscriptions where state = 'active'), 'earned', (select coalesce(sum(amount),0) from public.client_payments), 'this_month', (select coalesce(sum(amount),0) from public.client_payments where paid_on >= date_trunc('month', d)::date),
    'due', (select coalesce(sum(due),0) from public.v_subscriptions where not cancelled and due > 0),
    'monthly', (select jsonb_agg(jsonb_build_object('month', to_char(m,'YYYY-MM'), 'total', (select coalesce(sum(amount),0) from public.client_payments where paid_on >= m::date and paid_on < (m + interval '1 month')::date)) order by m) from generate_series(date_trunc('month', d::timestamp) - interval '11 months', date_trunc('month', d::timestamp), interval '1 month') m),
    'packages', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'subscribers', subscribers) order by subscribers desc), '[]') from public.v_packages where active),
    'ending', (select coalesce(jsonb_agg(x), '[]') from (select id, company_name, package_name, ends_on, days_left from public.v_subscriptions s where not cancelled and days_left between -30 and 30 and not exists (select 1 from public.subscriptions z where z.company_id = s.company_id and not z.cancelled and z.ends_on > s.ends_on) order by ends_on limit 8) x),
    'newest', (select coalesce(jsonb_agg(x), '[]') from (select id, name, package_name, created_at from public.v_companies order by created_at desc limit 6) x));
end $$;
create function public.public_packages() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select show_pricing from public.settings where id = 1) then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price_month', price_month, 'price_year', price_year, 'user_limit', user_limit, 'product_limit', product_limit, 'store_limit', store_limit, 'features', features, 'popular', popular) order by price_month, name) from public.packages where active), '[]') else '[]' end;
$$;

-- ---------- sales dashboard ----------
create function public.sales_board() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today(); tz text := (select timezone from public.settings where id = 1); w date := date_trunc('week', app.today())::date; m date := date_trunc('month', app.today())::date;
begin
  perform app.need('dashboard.view');
  return jsonb_build_object('today', (select to_jsonb(x) from app.sales_totals(d, d) x), 'yesterday', (select to_jsonb(x) from app.sales_totals(d - 1, d - 1) x),
    'hours', (select jsonb_agg(jsonb_build_object('hour', h, 'today', coalesce(a.t, 0), 'yesterday', coalesce(b.t, 0)) order by h) from generate_series(0, 23) h
      left join (select extract(hour from created_at at time zone tz)::int k, sum(total - returned) t from public.sales where status <> 'void' and sale_date = d group by 1) a on a.k = h
      left join (select extract(hour from created_at at time zone tz)::int k, sum(total - returned) t from public.sales where status <> 'void' and sale_date = d - 1 group by 1) b on b.k = h),
    'channels', (select coalesce(jsonb_agg(x), '[]') from (select source, sum(total - returned) total, count(*) orders from public.sales where status <> 'void' and sale_date >= m group by 1 order by 2 desc) x),
    'stores', (select coalesce(jsonb_agg(x), '[]') from (select s.id, s.name,
        coalesce((select sum(total - returned) from public.sales z where z.store_id = s.id and z.status <> 'void' and z.sale_date >= w), 0) as this_week,
        coalesce((select sum(total - returned) from public.sales z where z.store_id = s.id and z.status <> 'void' and z.sale_date >= w - 7 and z.sale_date < w), 0) as last_week,
        coalesce((select sum(total - returned) from public.sales z where z.store_id = s.id and z.status <> 'void' and z.sale_date >= m), 0) as this_month,
        (select amount from public.sales_targets t where t.store_id = s.id and t.month = m) as target
      from public.stores s where s.active order by s.name) x),
    'cashiers', (select coalesce(jsonb_agg(x), '[]') from (select u.full_name as name, st.name as store, count(*) orders, sum(s.total - s.returned) total from public.sales s join public.profiles u on u.id = s.created_by left join public.stores st on st.id = u.store_id where s.status <> 'void' and s.sale_date >= m group by u.id, st.name order by 4 desc limit 5) x));
end $$;

-- ---------- the figures above each list; reads the same views as the lists, so people only see their own share ----------
create function public.page_stats(p_page text) returns jsonb language plpgsql stable set search_path = '' as $$
declare d date := app.today(); m date := date_trunc('month', app.today())::date; pm date := (date_trunc('month', app.today()) - interval '1 month')::date; pd date := (app.today() - interval '1 month')::date;
begin
  return case p_page
    when 'sales' then jsonb_build_array(jsonb_build_object('label','Sold today','kind','money','value',(select coalesce(sum(final_total),0) from public.v_sales where status <> 'void' and sale_date = d),'was',(select coalesce(sum(final_total),0) from public.v_sales where status <> 'void' and sale_date = d - 1)),
      jsonb_build_object('label','Sold this month','kind','money','value',(select coalesce(sum(final_total),0) from public.v_sales where status <> 'void' and sale_date >= m),'was',(select coalesce(sum(final_total),0) from public.v_sales where status <> 'void' and sale_date >= pm and sale_date <= pd)),
      jsonb_build_object('label','Sales this month','kind','n','value',(select count(*) from public.v_sales where status <> 'void' and sale_date >= m),'was',(select count(*) from public.v_sales where status <> 'void' and sale_date >= pm and sale_date <= pd)),
      jsonb_build_object('label','Customers owe you','kind','money','value',(select coalesce(sum(due),0) from public.v_sales where status <> 'void' and due > 0),'was',(null)))
    when 'purchases' then jsonb_build_array(jsonb_build_object('label','Received this month','kind','n','value',(select count(*) from public.v_purchases where status = 'received' and received_date >= m),'was',(select count(*) from public.v_purchases where status = 'received' and received_date between pm and pd)),
      jsonb_build_object('label','Bought this month','kind','money','value',(select coalesce(sum(total - returned),0) from public.v_purchases where status = 'received' and received_date >= m),'was',(select coalesce(sum(total - returned),0) from public.v_purchases where status = 'received' and received_date between pm and pd)),
      jsonb_build_object('label','You owe suppliers','kind','money','value',(select coalesce(sum(due),0) from public.v_purchases where status = 'received' and due > 0),'was',(null)),
      jsonb_build_object('label','Bills to pay','kind','n','value',(select count(*) from public.v_purchases where status = 'received' and due > 0),'was',(null)))
    when 'orders' then jsonb_build_array(jsonb_build_object('label','Open orders','kind','n','value',(select count(*) from public.v_purchases where status in ('draft','sent','approved')),'was',(null)),
      jsonb_build_object('label','Waiting for approval','kind','n','value',(select count(*) from public.v_purchases where status = 'sent'),'was',(null)),
      jsonb_build_object('label','Open order value','kind','money','value',(select coalesce(sum(total),0) from public.v_purchases where status in ('draft','sent','approved')),'was',(null)),
      jsonb_build_object('label','Late','kind','n','value',(select count(*) from public.v_purchases where status in ('sent','approved') and expected_date < d),'was',(null)))
    when 'quotations' then jsonb_build_array(jsonb_build_object('label','Waiting for an answer','kind','n','value',(select count(*) from public.v_quotations where status = 'sent'),'was',(null)),
      jsonb_build_object('label','Worth','kind','money','value',(select coalesce(sum(total),0) from public.v_quotations where status in ('sent','accepted')),'was',(null)),
      jsonb_build_object('label','Turned into sales','kind','n','value',(select count(*) from public.v_quotations where status = 'converted'),'was',(null)),
      jsonb_build_object('label','Out of date','kind','n','value',(select count(*) from public.v_quotations where status in ('draft','sent') and valid_until < d),'was',(null)))
    when 'users' then jsonb_build_array(jsonb_build_object('label','Users','kind','n','value',(select count(*) from public.v_profiles),'was',(null)),
      jsonb_build_object('label','Active','kind','n','value',(select count(*) from public.v_profiles where status = 'active'),'was',(null)),
      jsonb_build_object('label','Waiting','kind','n','value',(select count(*) from public.v_profiles where status = 'pending'),'was',(null)),
      jsonb_build_object('label','Blocked','kind','n','value',(select count(*) from public.v_profiles where status = 'blocked'),'was',(null)))
    when 'suppliers' then jsonb_build_array(jsonb_build_object('label','Suppliers','kind','n','value',(select count(*) from public.v_suppliers),'was',(null)),
      jsonb_build_object('label','Active','kind','n','value',(select count(*) from public.v_suppliers where active),'was',(null)),
      jsonb_build_object('label','Bought in total','kind','money','value',(select coalesce(sum(bought),0) from public.v_suppliers),'was',(null)),
      jsonb_build_object('label','You owe','kind','money','value',(select coalesce(sum(due),0) from public.v_suppliers where due > 0),'was',(null)))
    when 'deliveries' then jsonb_build_array(jsonb_build_object('label','To pack','kind','n','value',(select count(*) from public.v_sales where status <> 'void' and delivery_status = 'pending'),'was',(null)),
      jsonb_build_object('label','Packed','kind','n','value',(select count(*) from public.v_sales where status <> 'void' and delivery_status = 'packed'),'was',(null)),
      jsonb_build_object('label','On the way','kind','n','value',(select count(*) from public.v_sales where status <> 'void' and delivery_status = 'shipped'),'was',(null)),
      jsonb_build_object('label','Delivered in 30 days','kind','n','value',(select count(*) from public.v_sales where status <> 'void' and delivery_status = 'delivered' and sale_date >= d - 30),'was',(null)))
    when 'online' then jsonb_build_array(jsonb_build_object('label','New','kind','n','value',(select count(*) from public.v_online_orders where status = 'new'),'was',(null)),
      jsonb_build_object('label','Accepted this month','kind','n','value',(select count(*) from public.v_online_orders where status = 'accepted' and created_at >= m),'was',(null)),
      jsonb_build_object('label','Worth this month','kind','money','value',(select coalesce(sum(total),0) from public.v_online_orders where status = 'accepted' and created_at >= m),'was',(null)),
      jsonb_build_object('label','Rejected','kind','n','value',(select count(*) from public.v_online_orders where status = 'rejected'),'was',(null)))
    when 'sale_returns' then jsonb_build_array(jsonb_build_object('label','Returns this month','kind','n','value',(select count(*) from public.v_sale_returns where return_date >= m),'was',(select count(*) from public.v_sale_returns where return_date between pm and pd)),
      jsonb_build_object('label','Worth this month','kind','money','value',(select coalesce(sum(total),0) from public.v_sale_returns where return_date >= m),'was',(select coalesce(sum(total),0) from public.v_sale_returns where return_date between pm and pd)),
      jsonb_build_object('label','Refunded this month','kind','money','value',(select coalesce(sum(refunded),0) from public.v_sale_returns where return_date >= m),'was',(null)),
      jsonb_build_object('label','Returns in all','kind','n','value',(select count(*) from public.v_sale_returns),'was',(null)))
    when 'purchase_returns' then jsonb_build_array(jsonb_build_object('label','Returns this month','kind','n','value',(select count(*) from public.v_purchase_returns where return_date >= m),'was',(null)),
      jsonb_build_object('label','Worth this month','kind','money','value',(select coalesce(sum(total),0) from public.v_purchase_returns where return_date >= m),'was',(null)),
      jsonb_build_object('label','Got back this month','kind','money','value',(select coalesce(sum(refunded),0) from public.v_purchase_returns where return_date >= m),'was',(null)),
      jsonb_build_object('label','Returns in all','kind','n','value',(select count(*) from public.v_purchase_returns),'was',(null)))
    when 'coupons' then jsonb_build_array(jsonb_build_object('label','Active','kind','n','value',(select count(*) from public.v_coupons where state = 'active'),'was',(null)),
      jsonb_build_object('label','Times used','kind','n','value',(select coalesce(sum(used),0) from public.v_coupons),'was',(null)),
      jsonb_build_object('label','Expired','kind','n','value',(select count(*) from public.v_coupons where state = 'expired'),'was',(null)),
      jsonb_build_object('label','Coupons','kind','n','value',(select count(*) from public.v_coupons),'was',(null)))
    when 'gift_cards' then jsonb_build_array(jsonb_build_object('label','Active','kind','n','value',(select count(*) from public.v_gift_cards where state = 'active'),'was',(null)),
      jsonb_build_object('label','Sold for','kind','money','value',(select coalesce(sum(amount),0) from public.v_gift_cards),'was',(null)),
      jsonb_build_object('label','Still to spend','kind','money','value',(select coalesce(sum(balance),0) from public.v_gift_cards where state = 'active'),'was',(null)),
      jsonb_build_object('label','Used up','kind','n','value',(select count(*) from public.v_gift_cards where state = 'used'),'was',(null)))
    when 'stock' then jsonb_build_array(jsonb_build_object('label','Quantity in stock','kind','n','value',(select coalesce(sum(qty),0) from public.v_stock),'was',(null)),
      jsonb_build_object('label','Worth at cost','kind','money','value',(select coalesce(sum(value),0) from public.v_stock),'was',(null)),
      jsonb_build_object('label','Low','kind','n','value',(select count(*) from public.v_stock where qty > 0 and qty <= min_qty),'was',(null)),
      jsonb_build_object('label','Out of stock','kind','n','value',(select count(*) from public.v_stock where qty <= 0),'was',(null)))
    when 'leaves' then jsonb_build_array(jsonb_build_object('label','Waiting','kind','n','value',(select count(*) from public.v_leaves where status = 'pending'),'was',(null)),
      jsonb_build_object('label','Away today','kind','n','value',(select count(*) from public.v_leaves where status = 'approved' and d between from_date and to_date),'was',(null)),
      jsonb_build_object('label','Approved this month','kind','n','value',(select count(*) from public.v_leaves where status = 'approved' and from_date >= m and from_date < m + interval '1 month'),'was',(null)),
      jsonb_build_object('label','Rejected','kind','n','value',(select count(*) from public.v_leaves where status = 'rejected'),'was',(null)))
    when 'warranties' then jsonb_build_array(jsonb_build_object('label','Covered','kind','n','value',(select count(*) from public.v_warranty_items where state = 'active'),'was',(null)),
      jsonb_build_object('label','Ends within 30 days','kind','n','value',(select count(*) from public.v_warranty_items where warranty_until between d and d + 30),'was',(null)),
      jsonb_build_object('label','Ended','kind','n','value',(select count(*) from public.v_warranty_items where state = 'expired'),'was',(null)),
      jsonb_build_object('label','Items in all','kind','n','value',(select count(*) from public.v_warranty_items),'was',(null)))
    when 'expense' then jsonb_build_array(jsonb_build_object('label','This month','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= m),'was',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date between pm and pd)),
      jsonb_build_object('label','Last month','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= pm and entry_date < m),'was',(null)),
      jsonb_build_object('label','This year','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= date_trunc('year', d)::date),'was',(null)),
      jsonb_build_object('label','Entries this month','kind','n','value',(select count(*) from public.v_entries where kind = p_page and entry_date >= m),'was',(null)))
    when 'income' then jsonb_build_array(jsonb_build_object('label','This month','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= m),'was',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date between pm and pd)),
      jsonb_build_object('label','Last month','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= pm and entry_date < m),'was',(null)),
      jsonb_build_object('label','This year','kind','money','value',(select coalesce(sum(amount),0) from public.v_entries where kind = p_page and entry_date >= date_trunc('year', d)::date),'was',(null)),
      jsonb_build_object('label','Entries this month','kind','n','value',(select count(*) from public.v_entries where kind = p_page and entry_date >= m),'was',(null)))
    else '[]'::jsonb end;
end $$;
create function public.sales_by_day(p_days int default 14) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', g::date, 'total', coalesce(t, 0), 'n', coalesce(n, 0)) order by g), '[]') from generate_series(app.today() - least(greatest(p_days, 1), 62) + 1, app.today(), interval '1 day') g left join (select sale_date, sum(final_total) t, count(*) n from public.v_sales where status <> 'void' group by 1) x on x.sale_date = g::date;
$$;
create function public.last_logins() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need('users.manage');
  return coalesce((select jsonb_object_agg(id, last_sign_in_at) from auth.users where last_sign_in_at is not null), '{}');
end $$;

-- ---------- my account ----------
create function public.save_my_prefs(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() or length(p::text) > 4000 or jsonb_typeof(p) <> 'object' then raise exception 'These choices could not be saved.'; end if;
  update public.profiles set prefs = p where id = auth.uid();
end $$;
create function public.set_my_picture(p_url text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() or (p_url is not null and p_url !~ '^https?://[^ "<>]+$') then raise exception 'That picture could not be saved.'; end if;
  update public.profiles set avatar_url = p_url where id = auth.uid();
end $$;
create function public.my_sessions() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'last_used', coalesce(refreshed_at at time zone 'UTC', created_at), 'device', user_agent, 'ip', host(ip), 'current', id::text = coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'session_id', '')) order by coalesce(refreshed_at at time zone 'UTC', created_at) desc), '[]') from auth.sessions where user_id = auth.uid() and app.is_active();
$$;
create function public.end_my_session(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$ begin delete from auth.sessions where id = p_id and user_id = auth.uid(); end $$;
create function public.storage_used() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_active() then return '[]'; end if;
  return coalesce((select jsonb_agg(x) from (select b.name as bucket, case when o.metadata->>'mimetype' like 'image/%' then 'Pictures' when o.metadata->>'mimetype' like 'video/%' then 'Videos' when o.metadata->>'mimetype' like 'audio/%' then 'Sound' when o.metadata->>'mimetype' ~ 'zip|tar|rar|7z' then 'Archives' else 'Documents' end as kind, count(*) files, coalesce(sum((o.metadata->>'size')::bigint), 0) bytes from storage.objects o join storage.buckets b on b.id = o.bucket_id where b.id in ('team-files','product-images') group by 1, 2) x), '[]');
end $$;

-- ---------- row rules ----------
do $$
declare t text;
begin
  foreach t in array array['mails','mail_boxes','calls','message_templates','product_reviews','packages','companies','subscriptions','client_domains','client_payments'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t); execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['v_mail','v_calls','v_product_reviews','v_packages','v_companies','v_subscriptions','v_client_domains','v_client_payments'] loop
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated, service_role', t);
  end loop;
  foreach t in array array['packages','companies','subscriptions','client_domains'] loop execute format('create policy "admin" on public.%I for all to authenticated using ((select app.has_perm(''*''))) with check ((select app.has_perm(''*'')))', t); execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t); end loop;
end $$;
create policy "read" on public.client_payments for select to authenticated using ((select app.has_perm('*')));
create policy "remove" on public.client_payments for delete to authenticated using ((select app.has_perm('*')));
create policy "own" on public.mail_boxes for select to authenticated using (user_id = (select auth.uid()) and (select app.is_active()));
create policy "own change" on public.mail_boxes for update to authenticated using (user_id = (select auth.uid()) and (select app.is_active())) with check (user_id = (select auth.uid()));
create policy "own remove" on public.mail_boxes for delete to authenticated using (user_id = (select auth.uid()) and (select app.is_active()));
create policy "mine" on public.mails for select to authenticated using (exists (select 1 from public.mail_boxes b where b.mail_id = mails.id and b.user_id = (select auth.uid())));
create policy "mine" on public.calls for select to authenticated using ((select app.is_active()) and (select auth.uid()) in (caller_id, callee_id));
create policy "read" on public.message_templates for select to authenticated using ((select app.is_active()));
create policy "add" on public.message_templates for insert to authenticated with check ((select app.has_perm('settings.manage')));
create policy "change" on public.message_templates for update to authenticated using ((select app.has_perm('settings.manage'))) with check ((select app.has_perm('settings.manage')));
create policy "remove" on public.message_templates for delete to authenticated using ((select app.has_perm('settings.manage')));
create policy "read" on public.product_reviews for select to authenticated using ((select app.has_perm('website.manage')));
create policy "change" on public.product_reviews for update to authenticated using ((select app.has_perm('website.manage'))) with check ((select app.has_perm('website.manage')));
create policy "remove" on public.product_reviews for delete to authenticated using ((select app.has_perm('website.manage')));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('avatars','avatars', true, 2097152, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
create policy "own picture add" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and name like (select auth.uid())::text || '/%' and (select app.is_active()));
create policy "own picture remove" on storage.objects for delete to authenticated using (bucket_id = 'avatars' and name like (select auth.uid())::text || '/%');
create policy "logo add" on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and (select app.has_perm('settings.manage')));

revoke execute on all functions in schema app from public, anon;
do $$ declare f text; begin
  foreach f in array array['add_review(uuid,text,int,text)','shop_reviews(uuid)','public_packages()'] loop execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f); end loop;
  foreach f in array array['save_mail(jsonb)','start_call(uuid,text)','set_call(uuid,text)','take_client_payment(jsonb)','renew_subscription(uuid)','client_dashboard()','sales_board()','save_my_prefs(jsonb)','set_my_picture(text)','my_sessions()','end_my_session(uuid)','storage_used()','page_stats(text)','sales_by_day(int)','last_logins()'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.calls; alter publication supabase_realtime add table public.mail_boxes; end if;
end $$;
`,"../../supabase/migrations/008_extras.sql":`-- Inventory POS: product galleries, delivery charges and tracking, refund requests, unpaid bills, shop interest, follow and share, and more reports.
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
declare t text := lower(btrim(regexp_replace(coalesce(p_term, ''), '\\s+', ' ', 'g')));
begin
  if length(t) not between 2 and 40 or t ~ '[<>@/]' or t ~ '\\d{5}' then return; end if;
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
`,"../../supabase/migrations/009_corrections.sql":`-- Inventory POS: corrections. Figures count what customers kept, online orders keep the agreed price, variants have their own price and stock,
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
declare k text := '%' || replace(replace(lower(btrim(q)),'\\','\\\\'),'%','\\%') || '%'; o jsonb := '[]';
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
`,"../../supabase/migrations/010_menus.sql":`-- Inventory POS: a super admin who decides which menus every role and person sees, order tracking for website visitors, and faster lists.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor. The oldest active admin becomes the super admin.

-- ---------- the super admin ----------
alter table public.roles add column is_super boolean not null default false, add column hidden_menus text[] not null default '{}';
create unique index roles_super_uq on public.roles(is_super) where is_super;
insert into public.roles(name, description, permissions, is_super, created_at) values ('Super admin', 'Full access, and decides which menus everyone else sees', '{*}', true, (select coalesce(min(created_at), now()) - interval '1 second' from public.roles))
  on conflict (name) do update set is_super = true, permissions = '{*}', active = true, description = excluded.description;
update public.profiles set role_id = (select id from public.roles where is_super)
  where id = (select u.id from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.permissions @> array['*'] order by u.created_at limit 1);

-- what one person sees differently from the rest of their role
create table public.menu_choices (id uuid primary key references public.profiles(id) on delete cascade, hidden text[] not null default '{}', shown text[] not null default '{}', updated_at timestamptz not null default now());
alter table public.menu_choices enable row level security;

create function app.is_super() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.id = auth.uid() and u.status = 'active' and r.active and r.is_super) and app.gate();
$$;
create function app.need_super() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_super() then raise exception 'Only a super admin can do this.' using errcode = '42501'; end if;
end $$;
create policy "read" on public.menu_choices for select to authenticated using ((select app.is_super()));

create or replace function app.on_role_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.is_super)
     and exists (select 1 from public.profiles) then raise exception 'There must always be at least one active super admin.'; end if;
  return null;
end $$;
-- An admin may shape the ordinary roles. Full access, the super admin role and hidden menus belong to the super admin.
create function app.on_role_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare super boolean := auth.uid() is null or app.is_super();
begin
  if tg_op = 'DELETE' then
    if old.is_super then raise exception 'The super admin role cannot be deleted.'; end if;
    if not super and old.permissions @> array['*'] then raise exception 'Only a super admin can do this.' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.is_super <> old.is_super then raise exception 'The super admin role cannot be changed.' using errcode = '42501'; end if;
  if tg_op = 'INSERT' and new.is_super then raise exception 'There is only one super admin role.' using errcode = '42501'; end if;
  if new.is_super and not (new.permissions @> array['*'] and new.active and new.hidden_menus = '{}') then raise exception 'The super admin always has full access.'; end if;
  if not super and (new.is_super or new.permissions @> array['*'] or (tg_op = 'UPDATE' and old.permissions @> array['*'])
      or (tg_op = 'INSERT' and new.hidden_menus <> '{}') or (tg_op = 'UPDATE' and new.hidden_menus <> old.hidden_menus)) then
    raise exception 'Only a super admin can do this.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger role_guard before insert or update or delete on public.roles for each row execute function app.on_role_guard();

-- the first person who signs up is the super admin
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
    case when first_user then (select id from public.roles where is_super) else v.role_id end, v.store_id,
    case when first_user or v.id is not null then 'active' else 'pending' end);
  if v.id is not null then delete from public.invites where id = v.id; end if;
  return new;
end $$;

create or replace function public.my_access() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'phone', u.phone, 'status', u.status, 'role', r.name, 'permissions', case when u.status = 'active' and r.active then r.permissions else '{}' end, 'store_id', u.store_id, 'avatar_url', u.avatar_url, 'prefs', u.prefs,
    'warehouse_id', coalesce((select warehouse_id from public.stores where id = u.store_id), (select default_warehouse_id from public.settings where id = 1)),
    'super', coalesce(u.status = 'active' and r.active and r.is_super, false),
    'hidden_menus', case when r.is_super then '[]'::jsonb else (select coalesce(jsonb_agg(distinct x), '[]') from unnest(coalesce(r.hidden_menus, '{}') || coalesce(m.hidden, '{}')) x where x <> all (coalesce(m.shown, '{}'))) end)
  from public.profiles u left join public.roles r on r.id = u.role_id left join public.menu_choices m on m.id = u.id where u.id = auth.uid();
$$;
create or replace function public.set_user(p_id uuid, p_role uuid, p_status text, p_store uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare is_admin boolean := app.has_perm('*'); was public.roles; to_ public.roles; had uuid;
begin
  perform app.need('users.manage');
  perform pg_advisory_xact_lock(727001);
  select role_id into had from public.profiles where id = p_id;
  if not found then raise exception 'This user no longer exists.'; end if;
  select * into was from public.roles where id = had; select * into to_ from public.roles where id = p_role;
  if (coalesce(was.is_super, false) or coalesce(to_.is_super, false)) and not app.is_super() then raise exception 'Only a super admin can do this.' using errcode='42501'; end if;
  if (coalesce(was.permissions @> array['*'], false) or coalesce(to_.permissions @> array['*'], false)) and not is_admin then raise exception 'Only an admin can do this.' using errcode='42501'; end if;
  -- otherwise someone could leave the role whose menus were limited for them
  if p_id = auth.uid() and p_role is distinct from had and not app.is_super() then raise exception 'You cannot change your own role.' using errcode='42501'; end if;
  if not is_admin and exists (select 1 from unnest(to_.permissions) x where not app.has_perm(x)) then raise exception 'You cannot give a role more access than your own.' using errcode='42501'; end if;
  if p_status = 'active' and p_role is null then raise exception 'Choose a role first.'; end if;
  update public.profiles set role_id = p_role, status = p_status, store_id = p_store where id = p_id;
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.is_super) then raise exception 'There must always be at least one active super admin.'; end if;
end $$;
create or replace function public.invite_user(p_email text, p_name text, p_role uuid, p_store uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(p_email)); c text;
begin
  perform app.need('users.manage');
  if e is null or e !~ '^[^@ ]+@[^@ ]+[.][^@ ]+$' then raise exception 'Enter an email address.'; end if;
  if exists (select 1 from public.profiles where lower(email) = e) then raise exception 'This person already has an account.'; end if;
  if not exists (select 1 from public.roles where id = p_role and active) then raise exception 'Choose a role first.'; end if;
  if exists (select 1 from public.roles where id = p_role and is_super) and not app.is_super() then raise exception 'Only a super admin can do this.' using errcode='42501'; end if;
  if not app.has_perm('*') and exists (select 1 from public.roles r, unnest(r.permissions) x where r.id = p_role and not app.has_perm(x)) then raise exception 'You cannot give a role more access than your own.' using errcode='42501'; end if;
  insert into public.invites(email, full_name, role_id, store_id) values (e, coalesce(btrim(p_name), ''), p_role, p_store)
  on conflict (email) do update set full_name = excluded.full_name, role_id = excluded.role_id, store_id = excluded.store_id, code = replace(gen_random_uuid()::text, '-', ''), created_by = auth.uid(), created_at = now() returning code into c;
  return c;
end $$;
create or replace function public.decide_account_delete(p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path = '' as $$
declare r public.delete_requests;
begin
  perform app.need('users.manage'); perform pg_advisory_xact_lock(727001);
  select * into r from public.delete_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_approve then
    if r.user_id = auth.uid() then raise exception 'Another admin has to approve your own request.'; end if;
    if not app.is_super() and exists (select 1 from public.profiles u join public.roles x on x.id = u.role_id where u.id = r.user_id and x.is_super) then raise exception 'Only a super admin can do this.' using errcode='42501'; end if;
    if not app.has_perm('*') and exists (select 1 from public.profiles u join public.roles x on x.id = u.role_id where u.id = r.user_id and x.permissions @> array['*']) then raise exception 'Only an admin can do this.' using errcode='42501'; end if;
    update public.delete_requests set status = 'approved', name = null, email = null where id = p_id;
    delete from auth.users where id = r.user_id;
    if not exists (select 1 from public.profiles u join public.roles x on x.id = u.role_id where u.status = 'active' and x.active and x.is_super) then raise exception 'There must always be at least one active super admin.'; end if;
  else update public.delete_requests set status = 'rejected' where id = p_id; end if;
end $$;
create or replace view public.v_profiles with (security_invoker = on) as
  select u.*, r.name as role_name, s.name as store_name, lower(u.full_name || ' ' || coalesce(u.email,'')) as search, coalesce(r.is_super, false) as is_super from public.profiles u left join public.roles r on r.id = u.role_id left join public.stores s on s.id = u.store_id;
drop view public.v_roles;
create view public.v_roles with (security_invoker = on) as select r.*, (select count(*) from public.profiles p where p.role_id = r.id)::int as users from public.roles r;

-- ---------- choosing menus ----------
-- A menu is known by the address it opens, like /products. The profile page and this page itself always stay.
create function app.clean_menus(p text[]) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct x order by x), '{}') from unnest(p) x where x ~ '^/[a-z0-9/_-]{0,60}$' and x not in ('/profile', '/menus');
$$;
create function public.menu_people() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need_super();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'email', u.email, 'avatar_url', u.avatar_url, 'role_id', u.role_id, 'hidden', coalesce(m.hidden, '{}'), 'shown', coalesce(m.shown, '{}')) order by u.full_name), '[]')
    from public.profiles u join public.roles r on r.id = u.role_id left join public.menu_choices m on m.id = u.id where u.status = 'active' and not r.is_super);
end $$;
create function public.set_role_menus(p_role uuid, p_hidden text[], p_grant text[] default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare r public.roles;
begin
  perform app.need_super();
  select * into r from public.roles where id = p_role for update;
  if not found then raise exception 'This role no longer exists.'; end if;
  if r.is_super then raise exception 'The super admin always sees every menu.'; end if;
  if exists (select 1 from unnest(p_grant) x where x !~ '^[a-z]+[.][a-z]+$') then raise exception 'Unknown permission.'; end if;
  update public.roles set hidden_menus = app.clean_menus(p_hidden),
    permissions = case when r.permissions @> array['*'] then r.permissions else r.permissions || array(select distinct x from unnest(p_grant) x where x <> all (r.permissions)) end where id = p_role;
end $$;
create function public.set_user_menus(p_user uuid, p_hidden text[], p_shown text[]) returns void language plpgsql security definer set search_path = '' as $$
declare h text[] := app.clean_menus(p_hidden); s text[] := app.clean_menus(p_shown);
begin
  perform app.need_super();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'This user no longer exists.'; end if;
  if exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.id = p_user and r.is_super) then raise exception 'The super admin always sees every menu.'; end if;
  if h = '{}' and s = '{}' then delete from public.menu_choices where id = p_user;
  else insert into public.menu_choices(id, hidden, shown) values (p_user, h, s) on conflict (id) do update set hidden = excluded.hidden, shown = excluded.shown, updated_at = now(); end if;
end $$;

-- ---------- a visitor follows their order with its number and their phone ----------
create function public.track_order(p_number text, p_phone text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.online_orders; s public.sales; d text := right(regexp_replace(coalesce(p_phone, ''), '\\D', '', 'g'), 10);
begin
  if not app.gate() then return null; end if;
  select * into o from public.online_orders where number = upper(btrim(p_number)) and length(d) >= 6 and right(regexp_replace(phone, '\\D', '', 'g'), 10) = d;
  if not found then return null; end if;
  select * into s from public.sales where id = o.sale_id;
  return jsonb_build_object('number', o.number, 'placed', o.created_at, 'total', o.total, 'delivery', o.delivery_name,
    'state', case when o.status = 'rejected' or s.status = 'void' then 'cancelled' when s.id is null then 'new' when s.delivery_status in ('packed', 'shipped', 'delivered') then s.delivery_status else 'accepted' end,
    'ships', s.id is null or s.delivery_status <> 'none', 'courier', s.courier, 'tracking_no', s.tracking_no, 'paid', s.id is not null and s.total - s.returned - s.paid <= 0,
    'items', (select jsonb_agg(jsonb_build_object('name', x->>'name', 'qty', x->'qty', 'total', x->'total')) from jsonb_array_elements(o.items) x));
end $$;

-- ---------- lists stay quick when there are many records ----------
do $$ declare x text; begin
  foreach x in array array['sales(created_at desc)','sales(created_by)','sales(store_id)','sales(warehouse_id)','sales(delivery_staff_id)','payments(paid_on)','payments(account_id)','purchases(supplier_id)','purchases(created_at desc)','purchases(received_date)','purchase_items(product_id)','purchase_returns(purchase_id)','purchase_return_items(return_id)',
    'quotations(customer_id)','quotations(created_at desc)','sale_returns(sale_id)','sale_returns(return_date)','sale_return_items(return_id)','sale_return_items(sale_item_id)','refund_requests(sale_id)','loyalty_entries(sale_id)','finance_entries(entry_date)','stock_movements(created_at desc)','stock_movements(warehouse_id)','stock_adjustments(product_id)','stock_adjustments(created_at desc)',
    'stock_levels(warehouse_id)','stock_transfer_items(transfer_id)','online_orders(created_at desc)','online_orders(sale_id)','chat_messages(recipient_id)','chat_messages(sender_id)','customer_notes(customer_id)','leaves(employee_id)','feed_comments(post_id)','project_tasks(project_id)','task_comments(task_id)','todos(user_id)','notes(user_id)','files(folder_id)','held_orders(created_by)','product_reviews(product_id)','blog_comments(post_id)','coupon_uses(coupon_id)','subscriptions(company_id)','profiles(role_id)']
  loop execute 'create index on public.' || x; end loop;
end $$;

-- ---------- grants ----------
revoke all on public.menu_choices, public.v_roles from anon, authenticated;
grant select on public.menu_choices, public.v_roles to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.is_super() to authenticated;
do $$ declare f text; begin
  foreach f in array array['menu_people()','set_role_menus(uuid,text[],text[])','set_user_menus(uuid,text[],text[])','track_order(text,text)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
grant execute on function public.track_order(text, text) to anon;
`,"../../supabase/migrations/011_twelve_more.sql":`-- Inventory POS: day-end cash count, GST invoices, credit limits, sales made without internet, buying suggestions, batches,
-- stock counts, combo packs, prices for wholesale and VIP customers, and "tell me when it is back" in the online shop.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- new details ----------
alter table public.settings add column state_code text check (state_code ~ '^\\d\\d$'), add column reorder_days int not null default 30 check (reorder_days between 1 and 365);
alter table public.customers add column state_code text check (state_code ~ '^\\d\\d$'), add column credit_limit numeric(14,2) check (credit_limit >= 0), add column reminded_at timestamptz;
alter table public.products add column is_combo boolean not null default false, add column hsn_code text check (hsn_code ~ '^\\d{4,8}$'), add column wholesale_price numeric(14,2) check (wholesale_price >= 0), add column vip_price numeric(14,2) check (vip_price >= 0);
alter table public.sales add column place_of_supply text, add column inter_state boolean not null default false, add column offline boolean not null default false;
alter table public.sale_items add column hsn_code text;
grant select (hsn_code) on public.sale_items to authenticated;
alter table public.sale_return_items add column net numeric(14,2) not null default 0, add column tax numeric(14,2) not null default 0;
update public.sale_return_items x set tax = round(x.total * i.tax_rate / (100 + i.tax_rate), 2), net = x.total - round(x.total * i.tax_rate / (100 + i.tax_rate), 2) from public.sale_items i where i.id = x.sale_item_id;
alter table public.purchase_items add column batch_no text, add column expiry_date date;
alter table public.accounts disable trigger account_insert;
insert into public.accounts(code, name, type, system_key) values ('4006', 'Cash short or over', 'income', 'cash_diff');
alter table public.accounts enable trigger account_insert;

create table public.combo_items (combo_id uuid not null references public.products(id) on delete cascade, product_id uuid not null references public.products(id), qty numeric(14,3) not null check (qty > 0), primary key (combo_id, product_id), check (combo_id <> product_id));
create index on public.combo_items(product_id);
-- what left the shelf for a combo line, so a return puts the same things back even after the combo has changed
create table public.sale_item_parts (sale_item_id uuid not null references public.sale_items(id) on delete cascade, product_id uuid not null references public.products(id), qty numeric(14,3) not null check (qty > 0), primary key (sale_item_id, product_id));
create index on public.sale_item_parts(product_id);
create table public.stock_batches (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, warehouse_id uuid not null references public.warehouses(id), batch_no text, expiry_date date, qty numeric(14,3) not null default 0 check (qty >= 0), purchase_id uuid references public.purchases(id) on delete set null, created_at timestamptz not null default now(), unique nulls not distinct (product_id, warehouse_id, batch_no, expiry_date));
create index on public.stock_batches(expiry_date) where qty > 0;
create index on public.stock_batches(warehouse_id); create index on public.stock_batches(purchase_id);
create table public.batch_moves (id bigint generated always as identity primary key, batch_id uuid not null references public.stock_batches(id) on delete cascade, qty numeric(14,3) not null, ref_type text, ref_id uuid, created_at timestamptz not null default now());
create index on public.batch_moves(batch_id); create index on public.batch_moves(ref_id);
create table public.stock_counts (id uuid primary key default gen_random_uuid(), number text not null unique, client_id uuid unique, warehouse_id uuid not null references public.warehouses(id), lines jsonb not null, counted int not null, changed int not null, value numeric(14,2) not null default 0, note text, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create index on public.stock_counts(warehouse_id);
create table public.cash_sessions (id uuid primary key default gen_random_uuid(), number text not null unique, account_id uuid not null references public.accounts(id), opening numeric(14,2) not null check (opening >= 0), opened_by uuid references public.profiles(id) on delete set null, opened_at timestamptz not null default now(), counted numeric(14,2) check (counted >= 0), expected numeric(14,2), difference numeric(14,2), parts jsonb not null default '{}', notes_count jsonb not null default '{}', closed_by uuid references public.profiles(id) on delete set null, closed_at timestamptz, note text, created_at timestamptz not null default now());
create unique index cash_sessions_open_uq on public.cash_sessions(account_id) where closed_at is null;
create index on public.cash_sessions(opened_by);
create table public.offline_sales (id uuid primary key, sale jsonb not null, total numeric(14,2) not null default 0, sold_at timestamptz not null default now(), reason text not null, status text not null default 'waiting' check (status in ('waiting','recorded','dropped')), sale_id uuid references public.sales(id) on delete set null, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create table public.stock_alerts (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, name text not null, phone text not null, status text not null default 'waiting' check (status in ('waiting','told')), told_at timestamptz, created_at timestamptz not null default now());
create unique index stock_alerts_uq on public.stock_alerts(product_id, phone) where status = 'waiting';

insert into public.message_templates(name, about, channel, body) values ('Dues reminder', 'customer', 'whatsapp', E'Hello {customer},\\nThis is a gentle reminder that {due} is due at {shop}. The oldest bill is from {since}.\\nPlease pay when it suits you. Thank you.') on conflict do nothing;

-- ---------- GST: which state a sale belongs to ----------
create function app.state_of(p_tax_number text, p_state text) returns text language sql immutable set search_path = '' as $$
  select case when upper(btrim(p_tax_number)) ~ '^\\d\\d[A-Z0-9]{13}$' then left(btrim(p_tax_number), 2) else p_state end;
$$;
create function app.on_sale_gst() returns trigger language plpgsql security definer set search_path = '' as $$
declare shop text := (select app.state_of(tax_number, state_code) from public.settings where id = 1);
begin
  new.place_of_supply := coalesce((select app.state_of(tax_number, state_code) from public.customers where id = new.customer_id), shop);
  new.inter_state := shop is not null and new.place_of_supply <> shop;
  return new;
end $$;
create trigger gst before insert on public.sales for each row execute function app.on_sale_gst();
create function app.on_sale_item_hsn() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.hsn_code := (select hsn_code from public.products where id = new.product_id); return new; end $$;
create trigger hsn before insert on public.sale_items for each row execute function app.on_sale_item_hsn();
create function app.on_return_item() returns trigger language plpgsql security definer set search_path = '' as $$
declare i public.sale_items;
begin
  select * into i from public.sale_items where id = new.sale_item_id; -- its returned_qty already has this return in it
  new.net := round(i.net * i.returned_qty / i.qty, 2) - round(i.net * (i.returned_qty - new.qty) / i.qty, 2); new.tax := new.total - new.net;
  return new;
end $$;
create trigger split_tax before insert on public.sale_return_items for each row execute function app.on_return_item();

-- ---------- combo packs and prices per group ----------
create function app.combo_stock(p uuid, p_wh uuid default null) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(n), 0) from (select (select greatest(min(floor(coalesce(l.qty, 0) / c.qty)), 0) from public.combo_items c left join public.stock_levels l on l.product_id = c.product_id and l.warehouse_id = w.id where c.combo_id = p) n from public.warehouses w where w.id = p_wh or (p_wh is null and w.active)) q;
$$;
create function app.on_hand(p uuid, p_wh uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case when (select is_combo from public.products where id = p) then app.combo_stock(p, p_wh) else coalesce((select qty from public.stock_levels where product_id = p and warehouse_id = p_wh), 0) end;
$$;
create function app.unit_cost(p uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select case when x.is_combo then (select coalesce(sum(round(c.qty * z.cost_price, 4)), 0) from public.combo_items c join public.products z on z.id = c.product_id where c.combo_id = x.id) else x.cost_price end from public.products x where x.id = p;
$$;
-- the price before discounts for this customer: their group's price where there is one
create function app.list_price(p uuid, p_customer uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(case (select customer_group from public.customers where id = p_customer) when 'Wholesale' then x.wholesale_price when 'VIP' then x.vip_price end, x.sell_price) from public.products x where x.id = p;
$$;

-- ---------- batches: goods that expire first are sold first ----------
-- Batches say which part of the stock has which date. stock_levels stays the truth for how much there is.
create function app.sync_expiry(p uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d date := (select min(expiry_date) from public.stock_batches where product_id = p and qty > 0);
begin
  perform set_config('app.batching', 'on', true);
  update public.products set expiry_date = d where id = p and expiry_date is distinct from d;
  perform set_config('app.batching', '', true);
end $$;
create function app.into_batch(p_product uuid, p_wh uuid, p_no text, p_date date, p_qty numeric, p_ref_type text, p_ref uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b uuid;
begin
  insert into public.stock_batches(product_id, warehouse_id, batch_no, expiry_date, qty, purchase_id) values (p_product, p_wh, nullif(btrim(p_no), ''), p_date, p_qty, case when p_ref_type = 'purchase' then p_ref end)
    on conflict (product_id, warehouse_id, batch_no, expiry_date) do update set qty = public.stock_batches.qty + excluded.qty, purchase_id = coalesce(excluded.purchase_id, public.stock_batches.purchase_id) returning id into b;
  insert into public.batch_moves(batch_id, qty, ref_type, ref_id) values (b, p_qty, p_ref_type, p_ref);
end $$;
create function app.move_batches(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_after numeric) returns void language plpgsql security definer set search_path = '' as $$
declare left_ numeric := abs(p_qty); took numeric; loose numeric; b record; arriving jsonb := nullif(current_setting('app.batch', true), '')::jsonb; want uuid := nullif(current_setting('app.batch_id', true), '')::uuid; d date := app.today();
begin
  if arriving is null and not exists (select 1 from public.stock_batches where product_id = p_product) and not (p_qty > 0 and p_kind = 'adjustment' and exists (select 1 from public.products where id = p_product and expiry_date is not null)) then return; end if;
  if p_qty > 0 then
    if arriving is not null then
      if nullif(btrim(arriving->>'batch_no'), '') is not null or nullif(arriving->>'expiry_date', '') is not null then perform app.into_batch(p_product, p_wh, arriving->>'batch_no', nullif(arriving->>'expiry_date', '')::date, p_qty, p_ref_type, p_ref); end if;
    elsif p_kind in ('sale return', 'void', 'transfer in', 'transfer cancelled') then
      -- goods go back into the batches they were taken from
      for b in select x.batch_no, x.expiry_date, -sum(m.qty) as q from public.batch_moves m join public.stock_batches x on x.id = m.batch_id where m.ref_type = p_ref_type and m.ref_id = p_ref and x.product_id = p_product group by x.id having sum(m.qty) < 0 order by x.expiry_date desc nulls first loop
        exit when left_ <= 0; took := least(left_, b.q); left_ := left_ - took;
        perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, took, p_ref_type, p_ref);
      end loop;
    elsif p_kind = 'adjustment' then
      -- extra goods found on the shelf join the batch that is there, when there is only one
      select batch_no, expiry_date, count(*) over () n into b from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0 limit 1;
      if found and b.n = 1 and not exists (select 1 from public.stock_batches where product_id = p_product and warehouse_id = p_wh having sum(qty) < p_after - p_qty) then perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, p_qty, p_ref_type, p_ref);
      elsif not found and (select expiry_date from public.products where id = p_product) is not null then perform app.into_batch(p_product, p_wh, null, (select expiry_date from public.products where id = p_product), p_qty, p_ref_type, p_ref); end if;
    end if;
  else
    select greatest(p_after + left_ - coalesce(sum(qty), 0), 0) into loose from public.stock_batches where product_id = p_product and warehouse_id = p_wh;
    for b in select * from (
        select id, qty, case when id = want then 0 when p_kind = 'purchase return' and purchase_id = p_ref then 1 when expiry_date < d then 5 when expiry_date is not null then 2 else 3 end as turn, expiry_date, created_at from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0
        union all select null, loose, 4, null, now() where loose > 0) q order by turn, expiry_date, created_at loop
      exit when left_ <= 0; took := least(left_, b.qty); left_ := left_ - took; continue when b.id is null;
      update public.stock_batches set qty = qty - took where id = b.id;
      insert into public.batch_moves(batch_id, qty, ref_type, ref_id) values (b.id, -took, p_ref_type, p_ref);
    end loop;
  end if;
  perform app.sync_expiry(p_product);
end $$;
-- a new expiry date typed on the product goes to its stock
create function app.on_expiry_typed() returns trigger language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce(current_setting('app.batching', true), '') = 'on' or new.expiry_date is not distinct from old.expiry_date then return null; end if;
  select count(distinct coalesce(expiry_date, '-infinity')) into n from public.stock_batches where product_id = new.id and qty > 0;
  if n = 0 and new.expiry_date is not null then
    insert into public.stock_batches(product_id, warehouse_id, expiry_date, qty) select new.id, warehouse_id, new.expiry_date, qty from public.stock_levels where product_id = new.id and qty > 0
      on conflict (product_id, warehouse_id, batch_no, expiry_date) do update set qty = excluded.qty;
  elsif n = 1 and not exists (select 1 from public.stock_batches x join public.stock_batches y on y.product_id = x.product_id and y.warehouse_id = x.warehouse_id and y.batch_no is not distinct from x.batch_no and y.id <> x.id and y.expiry_date is not distinct from new.expiry_date where x.product_id = new.id and x.qty > 0) then
    update public.stock_batches set expiry_date = new.expiry_date where product_id = new.id and qty > 0;
  elsif n > 0 then perform app.sync_expiry(new.id); end if;
  return null;
end $$;
create trigger expiry_typed after update of expiry_date on public.products for each row execute function app.on_expiry_typed();
insert into public.stock_batches(product_id, warehouse_id, expiry_date, qty) select p.id, l.warehouse_id, p.expiry_date, l.qty from public.products p join public.stock_levels l on l.product_id = p.id where p.expiry_date is not null and l.qty > 0;

-- ---------- the functions below are earlier ones that now know about all this ----------

create or replace function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; act text := lower(tg_op);
begin
  if coalesce(current_setting('app.batching', true), '') = 'on' then return null; end if; -- the date of the next batch, not something a person changed
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return null; end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, label)
  values ((select id from public.profiles where id = auth.uid()), act, tg_table_name, r->>'id', coalesce(r->>'number', r->>'full_name', r->>'name', r->>'code', r->>'company_name'));
  return null;
end $$;
create or replace function app.move_stock(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_no text, p_cost numeric) returns void language plpgsql security definer set search_path = '' as $$
declare q numeric; nm text; w text;
begin
  if p_qty = 0 then return; end if;
  if (select is_combo from public.products where id = p_product) then raise exception '% is a combo pack. Change the stock of the items inside it.', (select name from public.products where id = p_product); end if;
  insert into public.stock_levels(product_id, warehouse_id, qty) values (p_product, p_wh, p_qty)
  on conflict (product_id, warehouse_id) do update set qty = public.stock_levels.qty + excluded.qty
  returning qty into q;
  if q < 0 and p_qty < 0 and not (select allow_negative_stock from public.settings where id = 1) and coalesce(current_setting('app.allow_short', true), '') <> 'on' then
    select name into nm from public.products where id = p_product;
    select name into w from public.warehouses where id = p_wh;
    raise exception 'Not enough stock of % in % (only % left).', nm, w, trim_scale(q - p_qty) using errcode = 'P0001';
  end if;
  insert into public.stock_movements(product_id, warehouse_id, qty, kind, ref_type, ref_id, ref_no, unit_cost, created_by)
  values (p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, p_no, p_cost, auth.uid());
  perform app.move_batches(p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, q);
end $$;
create or replace function app.price_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_list numeric; v_gross numeric; v_disc numeric; v_net numeric;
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
    v_list := app.list_price(pr.id, cust);
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, v_list), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> v_list or v_pct > v_auto) and not can_edit then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name || coalesce(' - ' || pr.variant_label, ''), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', app.unit_cost(pr.id)));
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
drop function public.pos_catalog(uuid, uuid);
create function public.pos_catalog(p_warehouse uuid, p_customer uuid DEFAULT NULL::uuid) returns TABLE(id uuid, name text, sku text, barcode text, category_id uuid, category text, brand text, unit text, allow_decimal boolean, sell_price numeric, tax_rate numeric, tax_inclusive boolean, auto_discount numeric, image_url text, stock numeric, expiry_date date, hsn_code text, is_combo boolean) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need('pos.use','sales.manage');
  return query select p.id, p.name || coalesce(' - ' || p.variant_label, ''), p.sku, p.barcode, coalesce(c.parent_id, c.id), coalesce(pc.name, c.name), b.name, u.short_name, coalesce(u.allow_decimal,false),
    app.list_price(p.id, p_customer), coalesce(t.rate,0), p.tax_inclusive, app.auto_discount(p.id, p_customer), p.image_url, case when p.is_combo then app.combo_stock(p.id, p_warehouse) else coalesce(s.qty,0) end, p.expiry_date, p.hsn_code, p.is_combo
  from public.products p
  left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id
  left join public.brands b on b.id = p.brand_id left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id
  left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = p_warehouse
  where p.status = 'active' and not (coalesce(s.qty, 0) = 0 and exists (select 1 from public.products x where x.parent_id = p.id and x.status = 'active') and not exists (select 1 from public.stock_levels z where z.product_id = p.id and z.qty <> 0)) order by 2;
end $$;
create or replace function public.create_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; s public.sales; l jsonb; pay_row jsonb; wh uuid := (p->>'warehouse_id')::uuid; cust uuid := nullif(p->>'customer_id','')::uuid;
  d date := coalesce(nullif(p->>'sale_date','')::date, app.today()); cogs numeric := 0; net numeric := 0; cid uuid := nullif(p->>'client_id','')::uuid; part record; line uuid; lim numeric; owes numeric; off boolean := coalesce(current_setting('app.offline', true), '') = 'on'; ids uuid[]; ship numeric := round(coalesce(nullif(p->>'shipping','')::numeric, 0), 2);
begin
  perform app.need('pos.use','sales.manage');
  if d <> app.today() and not off then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if ship < 0 then raise exception 'The delivery charge cannot be negative.'; end if;
  if cid is not null then
    select * into s from public.sales where client_id = cid;
    if found then return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid); end if;
  end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if nullif(btrim(p->>'coupon_code'),'') is not null then perform 1 from public.coupons where code = upper(btrim(p->>'coupon_code')) for update; end if;
  -- lock products in one order so two tills never wait on each other
  select array_agg(x) into ids from (select (x->>'product_id')::uuid x from jsonb_array_elements(p->'items') x union select c.product_id from public.combo_items c where c.combo_id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x)) q;
  perform 1 from public.products where id = any(ids) order by id for no key update;
  perform 1 from public.stock_levels where warehouse_id = wh and product_id = any(ids) order by product_id for update;
  c := app.price_cart(p);
  insert into public.sales(number, client_id, source, customer_id, warehouse_id, store_id, sale_date, due_date, gross, item_discount, order_discount, coupon_id, coupon_code, coupon_discount, tax, round_off, shipping, total, custom, delivery_status, delivery_address, delivery_staff_id, note, created_by)
  values (app.next_no('INV'), cid, case when p->>'source' in ('invoice','online') then p->>'source' else 'pos' end, cust, wh, coalesce((select store_id from public.profiles where id = auth.uid()), (select id from public.stores where is_default and active)), d, nullif(p->>'due_date','')::date,
    (c->>'gross')::numeric, (c->>'item_discount')::numeric, (c->>'discount')::numeric, (c->>'coupon_id')::uuid, c->>'coupon_code', (c->>'coupon_discount')::numeric, (c->>'tax')::numeric, (c->>'round_off')::numeric, ship, (c->>'total')::numeric + ship, coalesce(p->'custom', '{}'),
    case when coalesce((p->>'delivery')::boolean, false) then 'pending' else 'none' end, nullif(p->>'delivery_address',''), nullif(p->>'delivery_staff_id','')::uuid, nullif(p->>'note',''), auth.uid())
  returning * into s;
  if off then update public.sales set offline = true where id = s.id; end if;
  for l in select * from jsonb_array_elements(c->'lines') loop
    insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price)
    values ((select (d + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date from public.products x join public.warranties w on w.id = x.warranty_id where x.id = (l->>'product_id')::uuid), s.id, (l->>'product_id')::uuid, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric, (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, (l->>'cost')::numeric) returning id into line;
    -- a combo pack takes its own items off the shelf
    insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, product_id, qty * (l->>'qty')::numeric from public.combo_items where combo_id = (l->>'product_id')::uuid;
    for part in select x.product_id, x.qty, z.cost_price from public.sale_item_parts x join public.products z on z.id = x.product_id where x.sale_item_id = line union all select (l->>'product_id')::uuid, (l->>'qty')::numeric, (l->>'cost')::numeric where not exists (select 1 from public.products where id = (l->>'product_id')::uuid and is_combo) order by 1 loop
      perform app.move_stock(part.product_id, wh, -part.qty, 'sale', 'sale', s.id, s.number, part.cost_price);
      cogs := cogs + round(part.qty * part.cost_price, 2);
    end loop;
    net := net + (l->>'net')::numeric;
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
  if s.paid < s.total then
    select credit_limit into lim from public.customers where id = cust for update;
    if lim is not null then
      select coalesce(sum(total - returned - paid), 0) into owes from public.sales where customer_id = cust and status <> 'void' and id <> s.id;
      if owes + s.total - s.paid > lim then raise exception 'This customer can owe at most %, and already owes %. Take at least % now, or raise the limit.', lim, owes, least(owes + s.total - s.paid - lim, s.total - s.paid) + s.paid; end if;
    end if;
  end if;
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
create or replace function public.void_sale(p_id uuid, p_reason text DEFAULT NULL::text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; it public.sale_items; e record; j uuid; c numeric; adj numeric := 0; part record; worth numeric := 0;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = p_id for update;
  if not found or s.status = 'void' then raise exception 'This sale is already void.'; end if;
  if s.returned > 0 then raise exception 'This sale has returns, so it cannot be voided.'; end if;
  for it in select * from public.sale_items where sale_id = s.id loop
    for part in select x.product_id, x.qty from public.sale_item_parts x where x.sale_item_id = it.id union all select it.product_id, it.qty where not exists (select 1 from public.sale_item_parts x where x.sale_item_id = it.id) loop
      select cost_price into c from public.products where id = part.product_id;
      perform app.move_stock(part.product_id, s.warehouse_id, part.qty, 'void', 'sale', s.id, s.number, c);
      worth := worth + round(part.qty * c, 2);
    end loop;
  end loop;
  for e in select * from public.journal_entries where ref_type = 'sale' and ref_id = s.id order by created_at loop
    insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by) values (app.today(), 'void', 'sale', s.id, 'Void ' || s.number, auth.uid()) returning id into j;
    insert into public.journal_lines(entry_id, account_id, debit, credit) select j, account_id, credit, debit from public.journal_lines where entry_id = e.id;
  end loop;
  -- the goods come back at what they cost today; the difference with what the sale booked is a gain or loss
  adj := worth - coalesce((select sum(l.credit - l.debit) from public.journal_lines l join public.journal_entries x on x.id = l.entry_id where x.ref_type = 'sale' and x.ref_id = s.id and x.kind = 'sale' and l.account_id = app.acct('inventory')), 0);
  perform app.post(app.today(), 'void', 'sale', s.id, 'Void cost ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', adj), jsonb_build_object('a', app.acct('stock_adjust'), 'c', adj)));
  update public.gift_cards g set balance = g.balance + x.amt from (select gift_card_id, sum(amount) amt from public.payments where sale_id = s.id and gift_card_id is not null and not voided group by 1) x where g.id = x.gift_card_id;
  update public.payments set voided = true where sale_id = s.id;
  delete from public.coupon_uses where sale_id = s.id;
  update public.sales set status = 'void', paid = 0, note = concat_ws(' | ', note, 'Void: ' || nullif(p_reason,'')) where id = s.id;
  perform app.earn(s.id);
  insert into public.loyalty_entries(customer_id, sale_id, points, note) select s.customer_id, s.id, x, 'Given back, ' || s.number || ' void' from (select -coalesce(sum(points), 0) x from public.loyalty_entries where sale_id = s.id and note like 'Used%') q where x > 0;
end $$;
create or replace function public.return_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales; r public.sale_returns; x jsonb; it public.sale_items; q numeric; n numeric; t numeric; sn numeric := 0; st numeric := 0; cogs numeric := 0; back numeric; ro numeric := 0; part record;
  d date := app.today(); rs boolean := coalesce((p->>'restock')::boolean, true);
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
  insert into public.sale_returns(number, sale_id, return_date, restock, reason, created_by) values (app.next_no('SR'), s.id, d, rs, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric, 3); continue when q is null or q = 0;
    select * into it from public.sale_items where id = (x->>'sale_item_id')::uuid and sale_id = s.id for update;
    if not found then raise exception 'That item is not on this sale.'; end if;
    if q < 0 or it.returned_qty + q > it.qty then raise exception 'You can return at most % of %.', trim_scale(it.qty - it.returned_qty), it.name; end if;
    n := round(it.net * (it.returned_qty + q) / it.qty, 2) - round(it.net * it.returned_qty / it.qty, 2);
    t := round(it.tax * (it.returned_qty + q) / it.qty, 2) - round(it.tax * it.returned_qty / it.qty, 2);
    update public.sale_items set returned_qty = returned_qty + q where id = it.id;
    insert into public.sale_return_items(return_id, sale_item_id, product_id, name, qty, total) values (r.id, it.id, it.product_id, it.name, q, n + t);
    if rs then
      -- goods come back at today's average cost, so the shelf value stays right
      for part in select x.product_id, round(x.qty * q / it.qty, 3) as qty from public.sale_item_parts x where x.sale_item_id = it.id union all select it.product_id, q where not exists (select 1 from public.sale_item_parts x where x.sale_item_id = it.id) loop
        select cost_price into it.cost_price from public.products where id = part.product_id;
        perform app.move_stock(part.product_id, s.warehouse_id, part.qty, 'sale return', 'sale', s.id, r.number, it.cost_price);
        cogs := cogs + round(part.qty * it.cost_price, 2);
      end loop;
    end if;
    sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.sale_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  -- the last item back also takes back the rounding
  if s.round_off <> 0 and not exists (select 1 from public.sale_items where sale_id = s.id and returned_qty < qty) then ro := s.round_off; end if;
  update public.sales set returned = returned + sn + st + ro where id = s.id returning * into s;
  perform app.post(d, 'sale return', 'sale', s.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('sales_returns'), 'd', sn), jsonb_build_object('a', app.acct('tax'), 'd', st), jsonb_build_object('a', app.acct('rounding'), 'd', ro), jsonb_build_object('a', app.acct('receivable'), 'c', sn + st + ro),
    jsonb_build_object('a', app.acct('inventory'), 'd', cogs), jsonb_build_object('a', app.acct('cogs'), 'c', cogs)));
  back := greatest(s.paid - (s.total - s.returned), 0);
  perform app.refund(s.id, null, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.sale_returns set net = sn, tax = st, total = sn + st + ro, refunded = back where id = r.id;
  perform app.earn(s.id);
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st + ro, 'refunded', back);
end $$;
create or replace function public.set_purchase_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.purchases; i public.purchase_items; q numeric; c numeric; nc numeric; diff numeric := 0; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = p_id for update;
  if not found or b.status in ('received','cancelled') then raise exception 'This order is closed.'; end if;
  if p_status not in ('draft','sent','approved','received','cancelled') then raise exception 'That status is not possible.'; end if;
  if p_status = 'received' then
    perform set_config('app.costing', 'on', true);
    for i in select * from public.purchase_items where purchase_id = b.id order by product_id loop
      select cost_price into c from public.products where id = i.product_id for update;
      select greatest(coalesce(sum(qty),0),0) into q from public.stock_levels where product_id = i.product_id;
      nc := round((q * c + i.landed) / (q + i.qty), 4);
      perform set_config('app.batch', jsonb_build_object('batch_no', i.batch_no, 'expiry_date', i.expiry_date)::text, true);
      perform app.move_stock(i.product_id, b.warehouse_id, i.qty, 'purchase', 'purchase', b.id, b.number, round(i.landed / i.qty, 4));
      perform set_config('app.batch', '', true);
      update public.products set cost_price = nc where id = i.product_id;
      -- the average is kept to 4 decimals; book the rounding so stock value and ledger agree
      diff := diff + (round((q + i.qty) * nc, 2) - round(q * c, 2) - i.landed);
    end loop;
    perform set_config('app.costing', 'off', true);
    perform app.post(d, 'purchase', 'purchase', b.id, 'Purchase ' || b.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('inventory'), 'd', b.net + b.shipping + diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff),
      jsonb_build_object('a', app.acct('tax'), 'd', b.tax), jsonb_build_object('a', app.acct('payable'), 'c', b.total)));
    update public.purchases set received_date = d where id = b.id;
  end if;
  update public.purchases set status = p_status where id = b.id;
end $$;
create or replace function public.save_purchase(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.purchases; x jsonb; pr record; g numeric; tot numeric := 0; run numeric := 0; pd numeric := 0; ps numeric := 0; sd numeric; ss numeric; net_ numeric; tx numeric; sn numeric := 0; st numeric := 0; it public.purchase_items;
  disc numeric := coalesce(nullif(p->>'discount','')::numeric,0); ship numeric := coalesce(nullif(p->>'shipping','')::numeric,0); want text := coalesce(nullif(p->>'status',''),'draft');
begin
  perform app.need('purchases.manage');
  if nullif(p->>'supplier_id','') is null then raise exception 'Choose a supplier.'; end if;
  if nullif(p->>'warehouse_id','') is null then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.purchases(number, supplier_id, warehouse_id, order_date, created_by) values (app.next_no('PO'), (p->>'supplier_id')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'order_date','')::date, app.today()), auth.uid()) returning * into b;
  else
    select * into b from public.purchases where id = (p->>'id')::uuid for update;
    if not found or b.status in ('received','cancelled') then raise exception 'This order can no longer be changed.'; end if;
    delete from public.purchase_items where purchase_id = b.id;
  end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    select z.id, z.name || coalesce(' - ' || z.variant_label,'') as name, coalesce(t.rate,0) rate, z.is_combo into pr from public.products z left join public.taxes t on t.id = z.tax_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    if pr.is_combo then raise exception '% is a combo pack. Order the items inside it.', pr.name; end if;
    g := round((x->>'qty')::numeric * (x->>'unit_cost')::numeric, 2);
    insert into public.purchase_items(purchase_id, product_id, name, qty, unit_cost, tax_rate, net, batch_no, expiry_date) values (b.id, pr.id, pr.name, round((x->>'qty')::numeric,3), (x->>'unit_cost')::numeric, coalesce(nullif(x->>'tax_rate','')::numeric, pr.rate), g, nullif(btrim(x->>'batch_no'),''), nullif(x->>'expiry_date','')::date);
    tot := tot + g;
  end loop;
  if disc > tot then raise exception 'The discount is more than the order.'; end if;
  for it in select * from public.purchase_items where purchase_id = b.id order by id loop
    run := run + it.net;
    sd := case when tot = 0 then 0 else round(disc * run / tot, 2) - pd end; pd := pd + sd;
    ss := case when tot = 0 then 0 else round(ship * run / tot, 2) - ps end; ps := ps + ss;
    net_ := it.net - sd; tx := round(net_ * it.tax_rate / 100, 2);
    update public.purchase_items set net = net_, tax = tx, landed = net_ + ss where id = it.id;
    sn := sn + net_; st := st + tx;
  end loop;
  if tot = 0 then ship := 0; end if;
  update public.purchases set supplier_id = (p->>'supplier_id')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, order_date = coalesce(nullif(p->>'order_date','')::date, order_date), expected_date = nullif(p->>'expected_date','')::date, supplier_ref = nullif(p->>'supplier_ref',''),
    discount = disc, shipping = ship, net = sn, tax = st, total = sn + st + ship, note = nullif(p->>'note','') where id = b.id;
  if want <> b.status then perform public.set_purchase_status(b.id, want); end if;
  if want = 'received' and jsonb_typeof(p->'payment') = 'object' then perform app.pay(null, b.id, p->'payment'); end if;
  return b.id;
end $$;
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
    hsn_code = case when p ? 'hsn_code' then nullif(btrim(p->>'hsn_code'),'') else hsn_code end, wholesale_price = case when p ? 'wholesale_price' then nullif(p->>'wholesale_price','')::numeric else wholesale_price end, vip_price = case when p ? 'vip_price' then nullif(p->>'vip_price','')::numeric else vip_price end,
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
create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; x jsonb; v text; r public.products; root uuid; own jsonb;
begin
  perform app.need('products.manage');
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if jsonb_typeof(p->'combo') = 'array' then p := (p - 'variants' - 'opening_stock' - 'expiry_date') || '{"min_qty": 0}'; end if;
  i := app.save_product(p);
  -- a combo pack: other products sold together at one price
  if jsonb_typeof(p->'combo') = 'array' then
    if jsonb_array_length(p->'combo') = 0 then raise exception 'Add the products that are in the combo pack.'; end if;
    if exists (select 1 from public.stock_levels where product_id = i and qty <> 0) or exists (select 1 from public.products where parent_id = i or (id = i and parent_id is not null)) then raise exception 'A product with stock or variants cannot become a combo pack.'; end if;
    if exists (select 1 from public.combo_items where product_id = i) or exists (select 1 from public.products z join jsonb_array_elements(p->'combo') y on z.id = (y->>'product_id')::uuid where z.is_combo or z.id = i) then raise exception 'A combo pack cannot be inside another combo pack.'; end if;
    if exists (select 1 from jsonb_array_elements(p->'combo') y join public.products z on z.id = (y->>'product_id')::uuid left join public.units u on u.id = z.unit_id where coalesce((y->>'qty')::numeric, 0) <= 0 or (not coalesce(u.allow_decimal, false) and (y->>'qty')::numeric <> trunc((y->>'qty')::numeric))) then raise exception 'Check the quantities in the combo pack.'; end if;
    delete from public.combo_items where combo_id = i;
    insert into public.combo_items(combo_id, product_id, qty) select i, (y->>'product_id')::uuid, sum((y->>'qty')::numeric) from jsonb_array_elements(p->'combo') y group by 2;
    update public.products set is_combo = true, cost_price = app.unit_cost(i) where id = i;
    return i;
  end if;
  select * into r from public.products where id = i; root := coalesce(r.parent_id, r.id);
  -- what every variant shares follows the product above it
  if r.parent_id is null then
    update public.products set name = r.name, category_id = r.category_id, brand_id = r.brand_id, unit_id = r.unit_id, tax_id = r.tax_id, tax_inclusive = r.tax_inclusive, warranty_id = r.warranty_id, hsn_code = r.hsn_code, description = r.description where parent_id = r.id;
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
create or replace function public.import_products(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; added int := 0; changed int := 0; errs jsonb := '[]'; cat uuid; sub uuid; br uuid; un uuid; tx uuid; ex uuid; m text;
begin
  perform app.need('products.manage');
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      cat := null; sub := null; br := null; un := null; tx := null; ex := null;
      if nullif(btrim(r->>'category'),'') is not null then
        select id into cat from public.categories where lower(name) = lower(btrim(r->>'category')) and parent_id is null;
        if cat is null then insert into public.categories(name) values (btrim(r->>'category')) returning id into cat; end if;
        if nullif(btrim(r->>'sub_category'),'') is not null then
          select id into sub from public.categories where lower(name) = lower(btrim(r->>'sub_category')) and parent_id = cat;
          if sub is null then insert into public.categories(name, parent_id) values (btrim(r->>'sub_category'), cat) returning id into sub; end if;
        end if;
      end if;
      if nullif(btrim(r->>'brand'),'') is not null then
        select id into br from public.brands where lower(name) = lower(btrim(r->>'brand'));
        if br is null then insert into public.brands(name) values (btrim(r->>'brand')) returning id into br; end if;
      end if;
      if nullif(btrim(r->>'unit'),'') is not null then
        select id into un from public.units where lower(name) = lower(btrim(r->>'unit')) or lower(short_name) = lower(btrim(r->>'unit')) limit 1;
        if un is null then raise exception 'Unit "%" does not exist', r->>'unit'; end if;
      end if;
      if nullif(btrim(r->>'tax_rate'),'') is not null then
        select id into tx from public.taxes where rate = (r->>'tax_rate')::numeric and active order by created_at limit 1;
        if tx is null then raise exception 'There is no tax with rate %', r->>'tax_rate'; end if;
      end if;
      if nullif(btrim(r->>'hsn_code'),'') !~ '^\\d{4,8}$' then raise exception 'HSN code "%" needs 4 to 8 digits', r->>'hsn_code'; end if;
      select id into ex from public.products where sku = nullif(btrim(r->>'sku'),'');
      if ex is null then
        perform app.save_product(r || jsonb_build_object('category_id', coalesce(sub, cat), 'brand_id', br, 'unit_id', un, 'tax_id', tx, 'tags', '[]'::jsonb));
        added := added + 1;
      else
        update public.products set name = coalesce(nullif(btrim(r->>'name'),''), name), barcode = coalesce(nullif(btrim(r->>'barcode'),''), barcode), category_id = coalesce(sub, cat, category_id), brand_id = coalesce(br, brand_id), unit_id = coalesce(un, unit_id), tax_id = coalesce(tx, tax_id),
          cost_price = coalesce(nullif(r->>'cost_price','')::numeric, cost_price), sell_price = coalesce(nullif(r->>'sell_price','')::numeric, sell_price), min_qty = coalesce(nullif(r->>'min_qty','')::numeric, min_qty), hsn_code = coalesce(nullif(btrim(r->>'hsn_code'),''), hsn_code), wholesale_price = coalesce(nullif(r->>'wholesale_price','')::numeric, wholesale_price), vip_price = coalesce(nullif(r->>'vip_price','')::numeric, vip_price), expiry_date = coalesce(nullif(r->>'expiry_date','')::date, expiry_date) where id = ex;
        changed := changed + 1;
      end if;
    exception when others then
      get stacked diagnostics m = message_text;
      errs := errs || jsonb_build_array(jsonb_build_object('row', n, 'name', r->>'name', 'error', m));
    end;
  end loop;
  return jsonb_build_object('added', added, 'updated', changed, 'errors', errs);
end $$;
create or replace function app.shop_items(ids uuid[] DEFAULT NULL::uuid[]) returns TABLE(id uuid, name text, description text, image_url text, category text, unit text, price numeric, was numeric, in_stock boolean, available numeric, allow_decimal boolean) language sql stable security definer set search_path = '' as $$
  -- the price a visitor pays: after discount, with tax
  select p.id, p.full_name, p.description, p.image_url, coalesce(nullif(p.parent_category_name,''), nullif(p.category_name,'')), p.unit,
    round(round(p.sell_price * (100 - app.auto_discount(p.id)) / 100, 2) * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2),
    round(p.sell_price * case when p.tax_inclusive then 1 else 1 + p.tax_rate / 100 end, 2), q.n > 0, q.n, coalesce(u.allow_decimal, false)
  from public.v_products p left join public.units u on u.id = p.unit_id cross join lateral (select app.on_hand(p.id, (select default_warehouse_id from public.settings where settings.id = 1)) as n) q
  where p.status = 'active' and p.sell_price > 0 and not p.is_heading and (p.expiry_date is null or p.expiry_date >= app.today()) and (ids is null or p.id = any(ids));
$$;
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
  if app.has_perm('sales.manage') then
    select count(*) into n from public.v_stock_alerts where status = 'waiting' and back;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','back','count',n,'text', n || case when n = 1 then ' visitor waits' else ' visitors wait' end || ' for a product that is back','to','/stock-alerts?tab=back')); end if;
    select count(*) into n from public.offline_sales where status = 'waiting';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','offline','count',n,'text', n || case when n = 1 then ' sale' else ' sales' end || ' made without internet to check','to','/sales/offline?tab=waiting')); end if;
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
create or replace function public.report(p_name text, p_from date, p_to date, p_id uuid DEFAULT NULL::uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
-- ---------- lists that show the new details ----------
create or replace view public.v_products with (security_invoker = on) as
  SELECT p.id, p.name, p.sku, p.barcode, p.description, p.category_id, p.brand_id, p.unit_id, p.tax_id, p.tax_inclusive, CASE WHEN p.is_combo THEN app.unit_cost(p.id)::numeric(14,4) ELSE p.cost_price END AS cost_price, p.sell_price, p.discount_pct, p.min_qty, p.expiry_date, p.image_url, p.tags, p.status, p.parent_id, p.variant_label, p.warranty_id, p.custom, p.created_at, p.updated_at, p.images, COALESCE(c.name, ''::text) AS category_name, COALESCE(pc.name, ''::text) AS parent_category_name, COALESCE(b.name, ''::text) AS brand_name, u.short_name AS unit, wa.name AS warranty_name, wa.duration AS warranty_duration, wa.period AS warranty_period, t.name AS tax_name, COALESCE(t.rate, 0::numeric) AS tax_rate, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) END AS stock, COALESCE(s.qty, 0::numeric) <= p.min_qty AND NOT (k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric) AND NOT p.is_combo AS low_stock, p.name || COALESCE(' - '::text || p.variant_label, ''::text) AS full_name, lower(concat_ws(' '::text, p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags, ' '::text))) AS search, COALESCE(k.n, 0::bigint)::integer AS variants, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) + COALESCE(k.qty, 0::numeric) END AS family_stock, k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric AS is_heading, p.is_combo, p.hsn_code, p.wholesale_price, p.vip_price FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories pc ON pc.id = c.parent_id LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN units u ON u.id = p.unit_id LEFT JOIN taxes t ON t.id = p.tax_id LEFT JOIN warranties wa ON wa.id = p.warranty_id LEFT JOIN ( SELECT stock_levels.product_id, sum(stock_levels.qty) AS qty FROM stock_levels GROUP BY stock_levels.product_id) s ON s.product_id = p.id LEFT JOIN ( SELECT x.parent_id, count(DISTINCT x.id) AS n, sum(l.qty) AS qty FROM products x LEFT JOIN stock_levels l ON l.product_id = x.id WHERE x.parent_id IS NOT NULL AND x.status <> 'archived'::text GROUP BY x.parent_id) k ON k.parent_id = p.id;
create or replace view public.v_customers with (security_invoker = on) as
  SELECT c.id, c.name, c.phone, c.email, c.address, c.city, c.tax_number, c.notes, c.customer_group, c.birthday, c.custom, c.active, c.created_at, COALESCE(x.orders, 0::bigint)::integer AS orders, COALESCE(x.spent, 0::numeric) AS spent, COALESCE(x.due, 0::numeric) AS due, COALESCE(( SELECT sum(l.points) AS sum FROM loyalty_entries l WHERE l.customer_id = c.id), 0::bigint)::integer AS points, lower(concat_ws(' '::text, c.name, c.phone, c.email, c.city)) AS search, c.state_code, c.credit_limit, c.reminded_at FROM customers c LEFT JOIN ( SELECT sales.customer_id, count(*) AS orders, sum(sales.total - sales.returned) AS spent, sum(sales.total - sales.returned - sales.paid) AS due FROM sales WHERE sales.status <> 'void'::text GROUP BY sales.customer_id) x ON x.customer_id = c.id;
create or replace view public.v_sales with (security_invoker = on) as
  SELECT s.id, s.number, s.client_id, s.source, s.status, s.customer_id, s.warehouse_id, s.store_id, s.sale_date, s.due_date, s.gross, s.item_discount, s.order_discount, s.coupon_id, s.coupon_code, s.coupon_discount, s.tax, s.round_off, s.total, s.paid, s.returned, s.custom, s.delivery_status, s.delivery_address, s.delivery_staff_id, s.note, s.created_by, s.created_at, s.shipping, s.courier, s.tracking_no, COALESCE(c.name, 'Walk-in customer'::text) AS customer_name, c.phone AS customer_phone, w.name AS warehouse_name, u.full_name AS user_name, d.full_name AS delivery_staff, st.name AS store_name, s.total - s.returned AS final_total, CASE WHEN s.status = 'void'::text THEN 0::numeric ELSE s.total - s.returned - s.paid END AS due, CASE WHEN s.status = 'void'::text THEN 'void'::text WHEN s.returned >= s.total AND s.total > 0::numeric THEN 'returned'::text WHEN (s.total - s.returned - s.paid) <= 0::numeric THEN 'paid'::text WHEN s.paid > 0::numeric THEN 'partial'::text ELSE 'unpaid'::text END AS payment_status, lower((((s.number || ' '::text) || COALESCE(c.name, 'walk-in'::text)) || ' '::text) || COALESCE(c.phone, ''::text)) AS search, s.place_of_supply, s.inter_state, s.offline, c.tax_number AS customer_tax_number FROM sales s LEFT JOIN customers c ON c.id = s.customer_id JOIN warehouses w ON w.id = s.warehouse_id LEFT JOIN profiles u ON u.id = s.created_by LEFT JOIN profiles d ON d.id = s.delivery_staff_id LEFT JOIN stores st ON st.id = s.store_id;
-- ---------- views ----------
create view public.v_batches with (security_invoker = on) as
  select b.id, b.product_id, b.warehouse_id, b.batch_no, b.expiry_date, b.qty, b.purchase_id, b.created_at, p.full_name as product_name, p.sku, p.unit, p.image_url, p.category_name, w.name as warehouse_name, round(b.qty * p.cost_price, 2) as value, lower(concat_ws(' ', p.search, b.batch_no)) as search
  from public.stock_batches b join public.v_products p on p.id = b.product_id join public.warehouses w on w.id = b.warehouse_id where b.qty > 0;
create view public.v_combo_items with (security_invoker = on) as
  select c.combo_id, c.product_id, c.qty, p.full_name as name, p.sku, p.unit, p.image_url, p.stock, p.sell_price, p.cost_price from public.combo_items c join public.v_products p on p.id = c.product_id;
create view public.v_stock_counts with (security_invoker = on) as
  select c.*, w.name as warehouse_name, u.full_name as user_name, lower(c.number || ' ' || w.name) as search from public.stock_counts c join public.warehouses w on w.id = c.warehouse_id left join public.profiles u on u.id = c.created_by;
create view public.v_cash_sessions with (security_invoker = on) as
  select s.*, a.name as account_name, u.full_name as opened_name, x.full_name as closed_name, lower(s.number || ' ' || a.name || ' ' || coalesce(u.full_name, '')) as search from public.cash_sessions s join public.accounts a on a.id = s.account_id left join public.profiles u on u.id = s.opened_by left join public.profiles x on x.id = s.closed_by where s.closed_at is not null;
create view public.v_offline_sales with (security_invoker = on) as
  select o.*, u.full_name as user_name, s.number as sale_number, lower(coalesce(u.full_name, '') || ' ' || o.reason) as search from public.offline_sales o left join public.profiles u on u.id = o.created_by left join public.sales s on s.id = o.sale_id;
create view public.v_stock_alerts with (security_invoker = on) as
  select a.*, p.full_name as product_name, p.image_url, (p.status = 'active' and app.on_hand(p.id, (select default_warehouse_id from public.settings where id = 1)) > 0) as back, lower(a.name || ' ' || a.phone || ' ' || p.full_name) as search from public.stock_alerts a join public.v_products p on p.id = a.product_id;

-- ---------- cash count at the end of the day ----------
create function app.till_parts(s public.cash_sessions) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from (select case when e.kind in ('payment', 'void') then 'sales' when e.kind = 'refund' then 'refunds' when e.kind in ('expense', 'income') then e.kind else 'other' end k, sum(l.debit - l.credit) v
    from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where l.account_id = s.account_id and e.kind <> 'opening balance' and e.created_at >= s.opened_at and e.created_at <= coalesce(s.closed_at, now()) group by 1) q where v <> 0;
$$;
create function public.tills() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare fin boolean := app.has_perm('finance.view');
begin
  perform app.need('pos.use', 'finance.view');
  return coalesce((select jsonb_agg(jsonb_build_object('account_id', a.id, 'name', a.name, 'last', (select counted from public.cash_sessions where account_id = a.id and closed_at is not null order by closed_at desc limit 1),
    'open', (select jsonb_build_object('id', s.id, 'number', s.number, 'opening', s.opening, 'opened_at', s.opened_at, 'opened_name', (select full_name from public.profiles where id = s.opened_by), 'mine', s.opened_by = auth.uid() or app.has_perm('finance.manage'))
      -- a cashier counts without knowing what the answer should be
      || case when fin then jsonb_build_object('parts', app.till_parts(s), 'expected', s.opening + (select coalesce(sum(value::numeric), 0) from jsonb_each_text(app.till_parts(s)))) else '{}' end from public.cash_sessions s where s.account_id = a.id and s.closed_at is null)) order by a.code) from public.accounts a where a.money_kind = 'cash' and a.active), '[]');
end $$;
create function public.open_till(p_account uuid, p_amount numeric) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  perform app.need('pos.use', 'finance.manage');
  if not exists (select 1 from public.accounts where id = p_account and money_kind = 'cash' and active) then raise exception 'Choose a cash account.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Enter how much cash is in the drawer.'; end if;
  if exists (select 1 from public.cash_sessions where account_id = p_account and closed_at is null) then raise exception 'This cash drawer is already open.'; end if;
  insert into public.cash_sessions(number, account_id, opening, opened_by) values (app.next_no('CC'), p_account, round(p_amount, 2), auth.uid()) returning id into i;
  return i;
end $$;
create function public.close_till(p_id uuid, p_counted numeric, p_notes jsonb default '{}', p_note text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.cash_sessions; parts_ jsonb; want numeric; diff numeric;
begin
  perform app.need('pos.use', 'finance.manage');
  select * into s from public.cash_sessions where id = p_id for update;
  if not found or s.closed_at is not null then raise exception 'This cash drawer is already closed.'; end if;
  if s.opened_by is distinct from auth.uid() and not app.has_perm('finance.manage') then raise exception 'Only the person who opened the drawer can close it.' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Enter how much cash you counted.'; end if;
  parts_ := app.till_parts(s); want := s.opening + (select coalesce(sum(value::numeric), 0) from jsonb_each_text(parts_)); diff := round(p_counted, 2) - want;
  update public.cash_sessions set counted = round(p_counted, 2), expected = want, difference = diff, parts = parts_, notes_count = coalesce(p_notes, '{}'), note = nullif(btrim(p_note), ''), closed_by = auth.uid(), closed_at = now() where id = s.id;
  -- the books follow what is really in the drawer
  perform app.post(app.today(), 'cash count', 'cash_session', s.id, 'Cash count ' || s.number, jsonb_build_array(jsonb_build_object('a', s.account_id, 'd', diff), jsonb_build_object('a', app.acct('cash_diff'), 'c', diff)));
  return jsonb_build_object('number', s.number, 'opening', s.opening, 'parts', parts_, 'expected', want, 'counted', round(p_counted, 2), 'difference', diff);
end $$;

-- ---------- credit book ----------
create function public.credit_book() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today();
begin
  perform app.need('sales.view');
  return coalesce((select jsonb_agg(x order by x.late desc, x.due desc) from (
    select c.id, c.name, c.phone, c.email, c.city, c.customer_group, c.credit_limit, c.reminded_at, sum(s.total - s.returned - s.paid) as due, count(*) as bills, min(s.sale_date) as since, greatest(d - min(coalesce(s.due_date, s.sale_date)), 0) as late,
      coalesce(sum(s.total - s.returned - s.paid) filter (where coalesce(s.due_date, s.sale_date) < d), 0) as overdue
    from public.sales s join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.total - s.returned - s.paid > 0 group by c.id) x), '[]');
end $$;
create function public.mark_reminded(p_customer uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need('sales.view'); update public.customers set reminded_at = now() where id = p_customer; end $$;

-- ---------- sales made without internet ----------
-- A sale that cannot be recorded as it happened waits for a manager, because the goods and the money have already changed hands.
create function public.sync_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid uuid := nullif(p->>'client_id', '')::uuid; at_ timestamptz := least(coalesce(nullif(p->>'sold_at', '')::timestamptz, now()), now()); r jsonb; o public.offline_sales; why text;
begin
  perform app.need('pos.use', 'sales.manage');
  if cid is null then raise exception 'This sale has no number of its own.'; end if;
  select * into o from public.offline_sales where id = cid;
  if found then return jsonb_build_object('id', o.sale_id, 'waiting', o.status = 'waiting', 'reason', o.reason); end if;
  begin
    if at_ < now() - interval '7 days' then raise exception 'It was made more than 7 days before it reached the shop.'; end if;
    perform set_config('app.offline', 'on', true);
    r := public.create_sale((p - 'customer_id' - 'coupon_code' - 'held_id' - 'quotation_id' - 'online_order_id' - 'due_date' - 'discount') || jsonb_build_object('source', 'pos', 'sale_date', app.local_day(at_)));
    perform set_config('app.offline', '', true);
    if (r->>'total')::numeric <> (p->>'total')::numeric then raise exception 'The price has changed: it was sold for %, and is now %.', p->>'total', r->>'total'; end if;
    update public.sales set created_at = at_ where id = (r->>'id')::uuid and offline;
    return r;
  exception when serialization_failure or deadlock_detected or lock_not_available or query_canceled then raise;
    when others then get stacked diagnostics why = message_text;
  end;
  perform set_config('app.offline', '', true);
  insert into public.offline_sales(id, sale, total, sold_at, reason, created_by) values (cid, p, coalesce((p->>'total')::numeric, 0), at_, why, auth.uid());
  return jsonb_build_object('id', null, 'waiting', true, 'reason', why);
end $$;
create function public.settle_offline_sale(p_id uuid, p_ok boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.offline_sales; r jsonb;
begin
  perform app.need('sales.manage');
  select * into o from public.offline_sales where id = p_id for update;
  if not found or o.status <> 'waiting' then raise exception 'This sale has already been handled.'; end if;
  if p_ok then
    perform set_config('app.agreed', o.total::text, true); perform set_config('app.offline', 'on', true); perform set_config('app.allow_short', 'on', true);
    r := public.create_sale((o.sale - 'customer_id' - 'coupon_code' - 'held_id' - 'quotation_id' - 'online_order_id' - 'due_date' - 'discount' - 'shipping') || jsonb_build_object('source', 'pos', 'sale_date', app.local_day(o.sold_at)));
    perform set_config('app.agreed', '', true); perform set_config('app.offline', '', true); perform set_config('app.allow_short', '', true);
    update public.sales set created_at = o.sold_at, created_by = coalesce(o.created_by, created_by) where id = (r->>'id')::uuid;
  end if;
  update public.offline_sales set status = case when p_ok then 'recorded' else 'dropped' end, sale_id = (r->>'id')::uuid where id = o.id;
  return (r->>'id')::uuid;
end $$;

-- ---------- what to buy, what does not sell, and counting the shelves ----------
create function public.reorder_list(p_days int default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today(); cover int := coalesce(p_days, (select reorder_days from public.settings where id = 1));
begin
  perform app.need('purchases.view', 'stock.view');
  if cover not between 1 and 365 then raise exception 'Choose between 1 and 365 days.'; end if;
  return coalesce((select jsonb_agg(z order by z.days_left nulls last, z.name) from (
    select y.*, greatest(case when y.dec then round(y.want, 3) else ceil(y.want) end, 0) as suggest from (
      select p.id, p.full_name as name, p.sku, p.unit, p.image_url, p.stock, p.min_qty, coalesce(u.allow_decimal, false) as dec, round(coalesce(m.sold, 0) / m2.days, 3) as per_day, coalesce(i.n, 0) as coming, lead.days as lead_days,
        case when coalesce(m.sold, 0) > 0 then floor(greatest(p.stock, 0) * m2.days / m.sold)::int end as days_left, b.supplier_id, b.supplier_name, coalesce(b.unit_cost, p.cost_price) as unit_cost,
        greatest(coalesce(m.sold, 0) / m2.days * (lead.days + cover), 0) + p.min_qty - greatest(p.stock, 0) - coalesce(i.n, 0) as want
      from public.v_products p left join public.units u on u.id = p.unit_id
      -- what left the shelf in the last 60 days, also inside combo packs
      left join lateral (select greatest(-sum(v.qty), 0) as sold from public.stock_movements v join public.sales s on s.id = v.ref_id where v.product_id = p.id and v.ref_type = 'sale' and s.status <> 'void' and s.sale_date > d - 60) m on true
      left join lateral (select greatest(least(60, d - (select min(s.sale_date) from public.stock_movements v join public.sales s on s.id = v.ref_id where v.product_id = p.id and v.ref_type = 'sale' and s.sale_date > d - 60) + 1), 14)::numeric as days) m2 on true
      left join lateral (select sum(q.qty) as n from public.purchase_items q join public.purchases o on o.id = q.purchase_id where q.product_id = p.id and o.status in ('sent', 'approved')) i on true
      left join lateral (select o.supplier_id, sp.name as supplier_name, q.unit_cost from public.purchase_items q join public.purchases o on o.id = q.purchase_id join public.suppliers sp on sp.id = o.supplier_id where q.product_id = p.id and o.status = 'received' order by o.received_date desc, o.created_at desc limit 1) b on true
      left join lateral (select coalesce((select greatest(round(avg(o.received_date - o.order_date)), 1)::int from public.purchases o where o.supplier_id = b.supplier_id and o.status = 'received' and o.received_date >= o.order_date), 7) as days) lead on true
      where p.status = 'active' and not p.is_heading and not p.is_combo) y
    where y.want > 0 and (y.stock <= y.min_qty or y.days_left <= y.lead_days + 7)) z where z.suggest > 0 and (z.per_day > 0 or z.min_qty > 0)), '[]');
end $$;
create function public.slow_stock(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := app.today();
begin
  perform app.need('reports.view', 'stock.view');
  return coalesce((select jsonb_agg(x order by x.value desc) from (
    select p.id, p.full_name as name, p.sku, p.unit, p.image_url, p.category_name as category, p.stock, round(p.stock * p.cost_price, 2) as value, p.sell_price as price, l.last_sold, d - coalesce(l.last_sold, l.arrived, app.local_day(p.created_at)) as idle
    from public.v_products p left join lateral (select max(s.sale_date) filter (where v.ref_type = 'sale') as last_sold, min(app.local_day(v.created_at)) as arrived from public.stock_movements v left join public.sales s on s.id = v.ref_id and s.status <> 'void' where v.product_id = p.id) l on true
    where p.stock > 0 and p.status <> 'archived' and not p.is_combo) x where x.idle >= p_days), '[]');
end $$;
create function public.finish_count(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare wh uuid := nullif(p->>'warehouse_id', '')::uuid; cid uuid := nullif(p->>'client_id', '')::uuid; c public.stock_counts; x jsonb; pr record; diff numeric; got numeric; had numeric; lines_ jsonb := '[]'; n int := 0; ch int := 0; val numeric := 0;
begin
  perform app.need('stock.manage');
  select * into c from public.stock_counts where client_id = cid;
  if found then return jsonb_build_object('id', c.id, 'number', c.number, 'changed', c.changed, 'value', c.value); end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'), 0) = 0 then raise exception 'Count at least one product.'; end if;
  insert into public.stock_counts(number, client_id, warehouse_id, lines, counted, changed, note, created_by) values (app.next_no('CNT'), cid, wh, '[]', 0, 0, nullif(btrim(p->>'note'), ''), auth.uid()) returning * into c;
  for x in select * from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    select z.id, z.name || coalesce(' - ' || z.variant_label, '') as name, z.cost_price, z.is_combo, coalesce(u.allow_decimal, false) as dec into pr from public.products z left join public.units u on u.id = z.unit_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this count no longer exists.'; end if;
    if pr.is_combo then raise exception '% is a combo pack. Count the items inside it.', pr.name; end if;
    got := round((x->>'counted')::numeric, 3); if got is null or got < 0 then raise exception 'Enter what you counted of %.', pr.name; end if;
    if not pr.dec and got <> trunc(got) then raise exception '% is counted in whole units.', pr.name; end if;
    -- what the app showed when this shelf was counted, so sales made since then stay sales
    had := coalesce((x->>'seen')::numeric, (select qty from public.stock_levels where product_id = pr.id and warehouse_id = wh), 0); diff := got - had; n := n + 1;
    if diff <> 0 then perform app.adjust(pr.id, wh, case when diff > 0 then 'addition' else 'subtraction' end, abs(diff), 'Stock count', app.today(), c.number); ch := ch + 1; val := val + round(diff * pr.cost_price, 2); end if;
    lines_ := lines_ || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'seen', had, 'counted', got, 'value', round(diff * pr.cost_price, 2)));
  end loop;
  update public.stock_counts set lines = lines_, counted = n, changed = ch, value = val where id = c.id;
  return jsonb_build_object('id', c.id, 'number', c.number, 'changed', ch, 'value', val);
end $$;
create function public.save_batch(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.stock_batches; q numeric := round(nullif(p->>'qty', '')::numeric, 3); no_ text := nullif(btrim(p->>'batch_no'), ''); d date := nullif(p->>'expiry_date', '')::date; loose numeric;
begin
  perform app.need('stock.manage');
  if no_ is null and d is null then raise exception 'Enter a batch number or an expiry date.'; end if;
  if nullif(p->>'id', '') is not null then
    select * into b from public.stock_batches where id = (p->>'id')::uuid for update;
    if not found then raise exception 'This batch no longer exists.'; end if;
    if exists (select 1 from public.stock_batches where product_id = b.product_id and warehouse_id = b.warehouse_id and batch_no is not distinct from no_ and expiry_date is not distinct from d and id <> b.id) then raise exception 'There is already a batch with this number and date.'; end if;
    update public.stock_batches set batch_no = no_, expiry_date = d where id = b.id;
  else
    perform 1 from public.stock_levels where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid for update;
    select coalesce((select qty from public.stock_levels where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid), 0) - coalesce(sum(qty), 0) into loose from public.stock_batches where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid;
    if q is null or q <= 0 or q > loose then raise exception 'Only % of the stock here has no batch yet.', trim_scale(greatest(loose, 0)); end if;
    perform app.into_batch((p->>'product_id')::uuid, (p->>'warehouse_id')::uuid, no_, d, q, 'batch', null);
    select * into b from public.stock_batches where product_id = (p->>'product_id')::uuid and warehouse_id = (p->>'warehouse_id')::uuid and batch_no is not distinct from no_ and expiry_date is not distinct from d;
  end if;
  perform app.sync_expiry(b.product_id);
  return b.id;
end $$;
create function public.throw_batch(p_id uuid, p_qty numeric, p_reason text default 'Expired') returns void language plpgsql security definer set search_path = '' as $$
declare b public.stock_batches;
begin
  perform app.need('stock.manage');
  select * into b from public.stock_batches where id = p_id for update;
  if not found or p_qty is null or p_qty <= 0 or p_qty > b.qty then raise exception 'You can take out at most %.', trim_scale(coalesce(b.qty, 0)); end if;
  perform set_config('app.batch_id', b.id::text, true);
  perform app.adjust(b.product_id, b.warehouse_id, 'subtraction', round(p_qty, 3), coalesce(nullif(btrim(p_reason), ''), 'Expired'), app.today(), concat_ws(' ', 'Batch', b.batch_no, b.expiry_date));
  perform set_config('app.batch_id', '', true);
end $$;
create function public.set_purchase_batches(p_id uuid, p_items jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb;
begin
  perform app.need('purchases.manage');
  if not exists (select 1 from public.purchases where id = p_id and status not in ('received', 'cancelled')) then raise exception 'This order can no longer be changed.'; end if;
  for x in select * from jsonb_array_elements(p_items) loop update public.purchase_items set batch_no = nullif(btrim(x->>'batch_no'), ''), expiry_date = nullif(x->>'expiry_date', '')::date where id = (x->>'id')::uuid and purchase_id = p_id; end loop;
end $$;

-- ---------- GST report ----------
create function public.gst_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with l as (
    select 'sale' as kind, s.id as sale_id, i.tax_rate as rate, s.inter_state as inter, s.place_of_supply as place, app.state_of(c.tax_number, null) is not null as b2b, i.hsn_code as hsn, i.qty, i.net, i.tax from public.sale_items i join public.sales s on s.id = i.sale_id left join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to
    union all select 'return', s.id, i.tax_rate, s.inter_state, s.place_of_supply, app.state_of(c.tax_number, null) is not null, i.hsn_code, -x.qty, -x.net, -x.tax from public.sale_return_items x join public.sale_returns t on t.id = x.return_id join public.sales s on s.id = t.sale_id join public.sale_items i on i.id = x.sale_item_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to),
  split as (select rate, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(tax) as tax from l group by rate),
  bought as (select coalesce(sum(tax), 0) as tax from (select tax from public.purchases where status = 'received' and received_date between p_from and p_to union all select -tax from public.purchase_returns where return_date between p_from and p_to) q)
  select jsonb_build_object(
    'rates', coalesce((select jsonb_agg(to_jsonb(x) order by rate) from split x), '[]'),
    'total', (select jsonb_build_object('taxable', coalesce(sum(taxable), 0), 'cgst', coalesce(sum(cgst), 0), 'sgst', coalesce(sum(sgst), 0), 'igst', coalesce(sum(igst), 0), 'tax', coalesce(sum(tax), 0), 'paid', (select tax from bought)) from split),
    'hsn', coalesce((select jsonb_agg(to_jsonb(x) order by x.hsn nulls first, x.rate) from (select hsn, rate, sum(qty) as qty, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(net + tax) as total from l group by hsn, rate) x), '[]'),
    'b2b', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select s.id, s.number, s.sale_date as day, c.name as customer, upper(btrim(c.tax_number)) as gstin, s.place_of_supply as place, l.rate, sum(l.net) as taxable, case when s.inter_state then 0 else round(sum(l.tax) / 2, 2) end as cgst, case when s.inter_state then 0 else sum(l.tax) - round(sum(l.tax) / 2, 2) end as sgst, case when s.inter_state then sum(l.tax) else 0 end as igst, sum(l.net + l.tax) as total from l join public.sales s on s.id = l.sale_id join public.customers c on c.id = s.customer_id where l.kind = 'sale' and l.b2b group by s.id, c.id, l.rate) x), '[]'),
    'b2c', coalesce((select jsonb_agg(to_jsonb(x) order by x.place nulls first, x.rate) from (select place, rate, sum(net) as taxable, case when inter then 0 else round(sum(tax) / 2, 2) end as cgst, case when inter then 0 else sum(tax) - round(sum(tax) / 2, 2) end as sgst, case when inter then sum(tax) else 0 end as igst, sum(net + tax) as total from l where not b2b group by place, rate, inter) x), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select t.id, t.number, t.return_date as day, s.id as sale_id, s.number as sale_number, coalesce(c.name, 'Walk-in customer') as customer, upper(btrim(c.tax_number)) as gstin, t.net as taxable, case when s.inter_state then 0 else round(t.tax / 2, 2) end as cgst, case when s.inter_state then 0 else t.tax - round(t.tax / 2, 2) end as sgst, case when s.inter_state then t.tax else 0 end as igst, t.total from public.sale_returns t join public.sales s on s.id = t.sale_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to) x), '[]'),
    'no_hsn', (select count(*) from public.products where status = 'active' and hsn_code is null and sell_price > 0),
    'delivery', (select coalesce(sum(shipping), 0) from public.sales where status <> 'void' and sale_date between p_from and p_to)) into r;
  return r;
end $$;

-- ---------- one page about one day ----------
create function public.day_summary(p_day date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_day, app.today()); fin boolean := app.has_perm('finance.view');
begin
  perform app.need('reports.view');
  return jsonb_build_object('day', d, 'now', (select to_jsonb(x) from app.sales_totals(d, d) x), 'before', (select to_jsonb(x) from app.sales_totals(d - 7, d - 7) x),
    'money', (select coalesce(jsonb_agg(x order by x.amount desc), '[]') from (select method as name, sum(case when direction = 'in' then amount else -amount end) as amount from public.payments where not voided and sale_id is not null and paid_on = d group by 1 having sum(case when direction = 'in' then amount else -amount end) <> 0) x),
    'credit_given', (select coalesce(sum(greatest(s.total - s.returned - coalesce((select sum(case when y.direction = 'in' then y.amount else -y.amount end) from public.payments y where y.sale_id = s.id and not y.voided and y.paid_on = d), 0), 0)), 0) from public.sales s where s.status <> 'void' and s.sale_date = d),
    'old_dues_paid', (select coalesce(sum(y.amount), 0) from public.payments y join public.sales s on s.id = y.sale_id where not y.voided and y.direction = 'in' and y.paid_on = d and s.sale_date < d),
    'dues', (select coalesce(sum(total - returned - paid), 0) from public.sales where status <> 'void'),
    'expenses', case when fin then (select coalesce(sum(amount), 0) from public.finance_entries where kind = 'expense' and entry_date = d) end,
    'cash', case when fin then (select coalesce(sum(balance), 0) from public.v_accounts where money_kind = 'cash' and active) end,
    'cash_diff', case when fin then (select sum(difference) from public.cash_sessions where app.local_day(closed_at) = d) end,
    'top', (select coalesce(jsonb_agg(x), '[]') from (select product_id as id, max(name) as name, sum(kept) as qty, sum(revenue) as total from app.sold_lines(d, d) group by 1 having sum(kept) > 0 order by 4 desc limit 5) x),
    'low', (select jsonb_build_object('count', count(*), 'names', coalesce(jsonb_agg(full_name order by stock, full_name) filter (where n <= 5), '[]')) from (select full_name, stock, row_number() over (order by stock, full_name) n from public.v_products where status = 'active' and low_stock and not is_heading) q),
    'expiring', (select count(*) from public.stock_batches where qty > 0 and expiry_date <= app.today() + 30),
    'web', (select count(*) from public.online_orders where status = 'new'));
end $$;

-- ---------- online shop: tell me when it is back ----------
create function public.ask_back_in_stock(p_product uuid, p_name text, p_phone text) returns void language plpgsql security definer set search_path = '' as $$
declare ph text := btrim(coalesce(p_phone, '')); pr record;
begin
  if not (select shop_enabled from public.settings where id = 1) then raise exception 'The online shop is closed.'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or ph !~ '^[0-9+() -]{6,25}$' then raise exception 'Please fill in your name and phone.'; end if;
  select * into pr from app.shop_items(array[p_product]);
  if not found then raise exception 'This product is not in the shop any more.'; end if;
  if pr.in_stock then raise exception 'Good news: this is in stock now.'; end if;
  if (select count(*) from public.stock_alerts where phone = ph and created_at > now() - interval '1 day') >= 20 or (select count(*) from public.stock_alerts where created_at > now() - interval '10 minutes') >= 100 then raise exception 'Too many requests just now. Please try again later.'; end if;
  insert into public.stock_alerts(product_id, name, phone) values (p_product, btrim(p_name), ph) on conflict (product_id, phone) where status = 'waiting' do nothing;
end $$;
create function public.told_back_in_stock(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.need('sales.manage'); update public.stock_alerts set status = 'told', told_at = now() where id = p_id and status = 'waiting'; end $$;

-- ---------- who may see and do what ----------
do $$ declare t text; begin
  foreach t in array array['combo_items','sale_item_parts','stock_batches','batch_moves','stock_counts','cash_sessions','offline_sales','stock_alerts'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); end loop;
  foreach t in array array['v_batches','v_combo_items','v_stock_counts','v_cash_sessions','v_offline_sales','v_stock_alerts'] loop execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t); end loop;
  foreach t in array array['stock_counts','cash_sessions','offline_sales'] loop execute format('create trigger audit after insert or update on public.%I for each row execute function app.audit()', t); end loop;
end $$;
create policy "read" on public.combo_items for select to authenticated using ((select app.has_perm('products.view')) or (select app.has_perm('stock.view')) or (select app.has_perm('sales.manage')) or (select app.has_perm('purchases.view')));
create policy "read" on public.sale_item_parts for select to authenticated using ((select app.has_perm('sales.view')));
create policy "read" on public.stock_batches for select to authenticated using ((select app.has_perm('products.view')) or (select app.has_perm('stock.view')) or (select app.has_perm('purchases.view')));
create policy "read" on public.batch_moves for select to authenticated using ((select app.has_perm('stock.view')));
create policy "read" on public.stock_counts for select to authenticated using ((select app.has_perm('stock.view')));
create policy "read" on public.cash_sessions for select to authenticated using ((select app.has_perm('finance.view')) or (closed_at is not null and opened_by = (select auth.uid()) and (select app.is_active())));
create policy "read" on public.offline_sales for select to authenticated using ((select app.has_perm('sales.view')) or (created_by = (select auth.uid()) and (select app.is_active())));
create policy "read" on public.stock_alerts for select to authenticated using ((select app.has_perm('sales.view')) or (select app.has_perm('sales.manage')));
create policy "remove" on public.stock_alerts for delete to authenticated using ((select app.has_perm('sales.manage')));
grant delete on public.stock_alerts to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on function app.combo_stock(uuid, uuid), app.on_hand(uuid, uuid), app.unit_cost(uuid) to authenticated;
do $$ declare f text; begin
  foreach f in array array['pos_catalog(uuid,uuid)','tills()','open_till(uuid,numeric)','close_till(uuid,numeric,jsonb,text)','credit_book()','mark_reminded(uuid)','sync_sale(jsonb)','settle_offline_sale(uuid,boolean)','reorder_list(int)','slow_stock(int)','finish_count(jsonb)','save_batch(jsonb)','throw_batch(uuid,numeric,text)','set_purchase_batches(uuid,jsonb)','gst_report(date,date)','day_summary(date)','ask_back_in_stock(uuid,text,text)','told_back_in_stock(uuid)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
grant execute on function public.ask_back_in_stock(uuid, text, text) to anon;
`,"../../supabase/migrations/012_fixes.sql":`-- Inventory POS: every product at the counter, a backup of everything that can be put back, and faster figures.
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
`,"../../supabase/migrations/013_correct_sale.sql":`-- Correcting a saved bill: it keeps its number, stock and accounts are put right, and the bill as it was is kept.
alter table public.sales add column corrections int not null default 0, add column corrected_at timestamptz;
alter table public.sale_items add column tax_inclusive boolean;
update public.sale_items i set tax_inclusive = p.tax_inclusive from public.products p where p.id = i.product_id;
grant select (tax_inclusive) on public.sale_items to authenticated;

/* the HSN code and the kind of price a product has now, unless the line brings its own */
create or replace function app.on_sale_item_hsn() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(new.hsn_code, p.hsn_code), coalesce(new.tax_inclusive, p.tax_inclusive) into new.hsn_code, new.tax_inclusive from public.products p where p.id = new.product_id;
  return new;
end $$;

/* the bill as it was before each correction */
create table public.sale_versions (
  id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.sales(id) on delete cascade, n int not null, sale jsonb not null, items jsonb not null, customer jsonb,
  new_total numeric(14,2) not null, reason text not null, created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(), unique (sale_id, n));
create index sale_versions_created_by_idx on public.sale_versions(created_by);
alter table public.sale_versions enable row level security;
revoke all on public.sale_versions from anon, authenticated; grant select on public.sale_versions to authenticated;
create policy "read" on public.sale_versions for select to authenticated using ((select app.has_perm('sales.view')) or app.can_see_sale(sale_id));
create view public.v_sale_versions with (security_invoker = on) as select v.*, u.full_name as user_name from public.sale_versions v left join public.profiles u on u.id = v.created_by;
revoke all on public.v_sale_versions from anon, authenticated; grant select on public.v_sale_versions to authenticated;

create or replace view public.v_sales with (security_invoker = on) as
SELECT s.id,
    s.number,
    s.client_id,
    s.source,
    s.status,
    s.customer_id,
    s.warehouse_id,
    s.store_id,
    s.sale_date,
    s.due_date,
    s.gross,
    s.item_discount,
    s.order_discount,
    s.coupon_id,
    s.coupon_code,
    s.coupon_discount,
    s.tax,
    s.round_off,
    s.total,
    s.paid,
    s.returned,
    s.custom,
    s.delivery_status,
    s.delivery_address,
    s.delivery_staff_id,
    s.note,
    s.created_by,
    s.created_at,
    s.shipping,
    s.courier,
    s.tracking_no,
    COALESCE(c.name, 'Walk-in customer'::text) AS customer_name,
    c.phone AS customer_phone,
    w.name AS warehouse_name,
    u.full_name AS user_name,
    d.full_name AS delivery_staff,
    st.name AS store_name,
    (s.total - s.returned) AS final_total,
        CASE
            WHEN (s.status = 'void'::text) THEN (0)::numeric
            ELSE ((s.total - s.returned) - s.paid)
        END AS due,
        CASE
            WHEN (s.status = 'void'::text) THEN 'void'::text
            WHEN ((s.returned >= s.total) AND (s.total > (0)::numeric)) THEN 'returned'::text
            WHEN (((s.total - s.returned) - s.paid) <= (0)::numeric) THEN 'paid'::text
            WHEN (s.paid > (0)::numeric) THEN 'partial'::text
            ELSE 'unpaid'::text
        END AS payment_status,
    lower(((((s.number || ' '::text) || COALESCE(c.name, 'walk-in'::text)) || ' '::text) || COALESCE(c.phone, ''::text))) AS search,
    s.place_of_supply,
    s.inter_state,
    s.offline,
    c.tax_number AS customer_tax_number,
    s.corrections,
    s.corrected_at
   FROM (((((public.sales s
     LEFT JOIN public.customers c ON ((c.id = s.customer_id)))
     JOIN public.warehouses w ON ((w.id = s.warehouse_id)))
     LEFT JOIN public.profiles u ON ((u.id = s.created_by)))
     LEFT JOIN public.profiles d ON ((d.id = s.delivery_staff_id)))
     LEFT JOIN public.stores st ON ((st.id = s.store_id)));

create or replace function app.price_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_list numeric; v_gross numeric; v_disc numeric; v_net numeric;
  s_gross numeric := 0; s_disc numeric := 0; s_net numeric := 0; s_tax numeric := 0; s_total numeric := 0;
  man numeric := coalesce((p->>'discount')::numeric, 0);
  cp public.coupons; cp_amt numeric := 0; eligible numeric := 0; cust uuid := nullif(p->>'customer_id','')::uuid;
  run numeric := 0; prev numeric := 0; erun numeric := 0; eprev numeric := 0; v numeric; share numeric; base numeric; tx numeric; rate numeric;
  out_lines jsonb := '[]'; agreed numeric := nullif(current_setting('app.agreed', true), '')::numeric; can_edit boolean := agreed is not null or app.has_perm('sales.discount'); rnd numeric := (select round_to from public.settings where id = 1); off_ numeric := 0;
  fix public.sales; was public.sale_items; same_cp boolean := false; -- fix: the bill that is being corrected
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one product.'; end if;
  select * into fix from public.sales where id = nullif(current_setting('app.fixing', true), '')::uuid;
  if man < 0 then raise exception 'Discount cannot be negative.'; end if;
  if man > coalesce(fix.order_discount, 0) and not can_edit then raise exception 'You do not have permission to give discounts.' using errcode='42501'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    select x.*, coalesce(t.rate, 0) as rate, coalesce(u.allow_decimal, false) as dec into pr
    from public.products x left join public.taxes t on t.id = x.tax_id left join public.units u on u.id = x.unit_id
    where x.id = (i->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    -- what is on the bill already keeps its name and tax, also when the product has changed since
    was := null; if fix.id is not null then select * into was from public.sale_items where sale_id = fix.id and product_id = pr.id limit 1; end if;
    if was.id is not null then pr.rate := was.tax_rate; pr.tax_inclusive := coalesce(was.tax_inclusive, pr.tax_inclusive); end if;
    if pr.status <> 'active' and was.id is null then raise exception '% is not for sale right now.', pr.name; end if;
    v_qty := round((i->>'qty')::numeric, 3);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity of % must be more than zero.', pr.name; end if;
    if not pr.dec and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', pr.name; end if;
    v_list := app.list_price(pr.id, cust);
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, v_list), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> v_list or v_pct > v_auto) and not can_edit and not (was.id is not null and v_price = was.unit_price and v_pct <= was.discount_pct) then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', coalesce(was.name, pr.name || coalesce(' - ' || pr.variant_label, '')), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', app.unit_cost(pr.id)));
  end loop;
  if man > s_net then raise exception 'The discount is more than the order.'; end if;

  if nullif(btrim(p->>'coupon_code'), '') is not null then
    select * into cp from public.coupons where code = upper(btrim(p->>'coupon_code'));
    same_cp := cp.id is not null and cp.id is not distinct from fix.coupon_id; -- it was good when the bill was made
    if cp.id is null or not (cp.active or same_cp) then raise exception 'That coupon code is not valid.'; end if;
    if cp.starts_on > app.today() and not same_cp then raise exception 'That coupon has not started yet.'; end if;
    if cp.ends_on < app.today() and not same_cp then raise exception 'That coupon has expired.'; end if;
    if cp.usage_limit is not null and not same_cp and (select count(*) from public.coupon_uses where coupon_id = cp.id) >= cp.usage_limit then raise exception 'That coupon has been used up.'; end if;
    if cp.once_per_customer then
      if cust is null then raise exception 'Choose a customer to use this coupon.'; end if;
      if exists (select 1 from public.coupon_uses where coupon_id = cp.id and customer_id = cust and sale_id is distinct from fix.id) then raise exception 'This customer has already used that coupon.'; end if;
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

create or replace function app.move_batches(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_after numeric) returns void language plpgsql security definer set search_path = '' as $$
declare left_ numeric := abs(p_qty); took numeric; loose numeric; b record; arriving jsonb := nullif(current_setting('app.batch', true), '')::jsonb; want uuid := nullif(current_setting('app.batch_id', true), '')::uuid; d date := app.today();
begin
  if arriving is null and not exists (select 1 from public.stock_batches where product_id = p_product) and not (p_qty > 0 and p_kind = 'adjustment' and exists (select 1 from public.products where id = p_product and expiry_date is not null)) then return; end if;
  if p_qty > 0 then
    if arriving is not null then
      if nullif(btrim(arriving->>'batch_no'), '') is not null or nullif(arriving->>'expiry_date', '') is not null then perform app.into_batch(p_product, p_wh, arriving->>'batch_no', nullif(arriving->>'expiry_date', '')::date, p_qty, p_ref_type, p_ref); end if;
    elsif p_kind in ('sale return', 'void', 'correction', 'transfer in', 'transfer cancelled') then
      -- goods go back into the batches they were taken from
      for b in select x.batch_no, x.expiry_date, -sum(m.qty) as q from public.batch_moves m join public.stock_batches x on x.id = m.batch_id where m.ref_type = p_ref_type and m.ref_id = p_ref and x.product_id = p_product group by x.id having sum(m.qty) < 0 order by x.expiry_date desc nulls first loop
        exit when left_ <= 0; took := least(left_, b.q); left_ := left_ - took;
        perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, took, p_ref_type, p_ref);
      end loop;
    elsif p_kind = 'adjustment' then
      -- extra goods found on the shelf join the batch that is there, when there is only one
      select batch_no, expiry_date, count(*) over () n into b from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0 limit 1;
      if found and b.n = 1 and not exists (select 1 from public.stock_batches where product_id = p_product and warehouse_id = p_wh having sum(qty) < p_after - p_qty) then perform app.into_batch(p_product, p_wh, b.batch_no, b.expiry_date, p_qty, p_ref_type, p_ref);
      elsif not found and (select expiry_date from public.products where id = p_product) is not null then perform app.into_batch(p_product, p_wh, null, (select expiry_date from public.products where id = p_product), p_qty, p_ref_type, p_ref); end if;
    end if;
  else
    select greatest(p_after + left_ - coalesce(sum(qty), 0), 0) into loose from public.stock_batches where product_id = p_product and warehouse_id = p_wh;
    for b in select * from (
        select id, qty, case when id = want then 0 when p_kind = 'purchase return' and purchase_id = p_ref then 1 when expiry_date < d then 5 when expiry_date is not null then 2 else 3 end as turn, expiry_date, created_at from public.stock_batches where product_id = p_product and warehouse_id = p_wh and qty > 0
        union all select null, loose, 4, null, now() where loose > 0) q order by turn, expiry_date, created_at loop
      exit when left_ <= 0; took := least(left_, b.qty); left_ := left_ - took; continue when b.id is null;
      update public.stock_batches set qty = qty - took where id = b.id;
      insert into public.batch_moves(batch_id, qty, ref_type, ref_id) values (b.id, -took, p_ref_type, p_ref);
    end loop;
  end if;
  perform app.sync_expiry(p_product);
end $$;

create function app.warranty_end(p_product uuid, p_from date) returns date language sql stable security definer set search_path = '' as $$
  select (p_from + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date
  from public.products x join public.warranties w on w.id = x.warranty_id where x.id = p_product;
$$;
/* what a bill itself has booked so far, account by account (its payments and returns are other entries) */
create function app.booked(p_sale uuid) returns table(account_id uuid, v numeric) language sql stable security definer set search_path = '' as $$
  select l.account_id, sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.ref_type = 'sale' and e.ref_id = p_sale and e.kind = 'sale' group by 1;
$$;
/* what a bill took off the shelf. A combo pack counts as the items inside it. */
create function app.taken(p_sale uuid) returns table(product_id uuid, q numeric) language sql stable security definer set search_path = '' as $$
  select x.product_id, sum(x.qty) from (select y.product_id, y.qty from public.sale_item_parts y join public.sale_items i on i.id = y.sale_item_id where i.sale_id = p_sale
    union all select i.product_id, i.qty from public.sale_items i where i.sale_id = p_sale and not exists (select 1 from public.sale_item_parts y where y.sale_item_id = i.id)) x group by 1;
$$;

/* Puts a saved bill right. With "check" it only says what the bill would come to. Money that was taken stays: what is too much goes back, what is missing can be paid now or stays due. */
create function public.correct_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.sales; c jsonb; l jsonb; x jsonb; pay public.payments; a public.accounts; pr public.products; r record; line uuid; dry boolean := coalesce((p->>'check')::boolean, false); why text := left(nullif(btrim(p->>'reason'), ''), 500);
  cust uuid; d date; ship numeric; same boolean; moved boolean; ids uuid[]; tot numeric; tax numeric; ro numeric; due numeric; back numeric; got numeric; kept numeric; cost numeric; worth numeric := 0; cogs numeric := 0; net numeric;
  was_taken jsonb; was_lines jsonb := '{}'; target jsonb; lim numeric; owes numeric; have int; old_acc uuid; new_acc uuid; new_day date; shop text; place text;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is void, so it cannot be corrected.'; end if;
  if (p->>'seen')::int is distinct from s.corrections then raise exception 'Somebody has corrected this bill in the meantime. Open it again to see how it is now.'; end if;
  cust := case when p ? 'customer_id' then nullif(p->>'customer_id', '')::uuid else s.customer_id end;
  d := coalesce(nullif(p->>'sale_date', '')::date, s.sale_date); moved := d <> s.sale_date;
  ship := case when p ? 'shipping' then round(coalesce(nullif(p->>'shipping', '')::numeric, 0), 2) else s.shipping end;
  if ship < 0 then raise exception 'The delivery charge cannot be negative.'; end if;
  if moved then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if cust is not null and not exists (select 1 from public.customers where id = cust) then raise exception 'This customer no longer exists.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Leave at least one product on the bill, or void it.'; end if;

  -- the same goods at the same price keep every amount, whatever the tax, rounding or coupon rules say today
  same := coalesce(nullif(p->>'discount', '')::numeric, 0) = s.order_discount and upper(coalesce(btrim(p->>'coupon_code'), '')) = upper(coalesce(s.coupon_code, ''))
    and (select jsonb_agg(z order by z) from (select jsonb_build_array(y->>'product_id', trim_scale((y->>'qty')::numeric), trim_scale((y->>'unit_price')::numeric), trim_scale((y->>'discount_pct')::numeric)) z from jsonb_array_elements(p->'items') y) q)
      is not distinct from (select jsonb_agg(z order by z) from (select jsonb_build_array(i.product_id::text, trim_scale(i.qty), trim_scale(i.unit_price), trim_scale(i.discount_pct)) z from public.sale_items i where i.sale_id = s.id) q);
  if same then
    c := jsonb_build_object('gross', s.gross, 'item_discount', s.item_discount, 'discount', s.order_discount, 'coupon_id', s.coupon_id, 'coupon_code', s.coupon_code, 'coupon_discount', s.coupon_discount, 'tax', s.tax, 'round_off', s.round_off, 'total', s.total - s.shipping,
      'lines', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'net', i.net, 'tax', i.tax, 'total', i.total)) from public.sale_items i where i.sale_id = s.id));
  else
    if s.returned > 0 then raise exception 'Goods from this bill have come back, so its products can no longer be changed. The customer, date and payments still can.'; end if;
    if exists (select 1 from public.refund_requests where sale_id = s.id and status = 'requested') then raise exception 'A refund for this bill is waiting for a decision. Decide that first.'; end if;
    if not dry then -- in one order, so two tills never wait on each other
      select array_agg(z) into ids from (select t.product_id z from app.taken(s.id) t union select (y->>'product_id')::uuid from jsonb_array_elements(p->'items') y union select k.product_id from public.combo_items k where k.combo_id in (select (y->>'product_id')::uuid from jsonb_array_elements(p->'items') y)) q;
      perform 1 from public.products where id = any(ids) order by id for no key update;
      perform 1 from public.stock_levels where warehouse_id = s.warehouse_id and product_id = any(ids) order by product_id for update;
      if s.coupon_id is not null or nullif(btrim(p->>'coupon_code'), '') is not null then perform 1 from public.coupons where id = s.coupon_id or code = upper(btrim(p->>'coupon_code')) order by id for update; end if;
    end if;
    perform set_config('app.fixing', s.id::text, true); c := app.price_cart(p || jsonb_build_object('customer_id', cust)); perform set_config('app.fixing', '', true);
  end if;
  tot := (c->>'total')::numeric + ship; tax := (c->>'tax')::numeric; ro := (c->>'round_off')::numeric; due := tot - s.returned - s.paid; back := greatest(-due, 0);
  if dry then return jsonb_build_object('gross', c->'gross', 'item_discount', c->'item_discount', 'discount', c->'discount', 'coupon_code', c->'coupon_code', 'coupon_discount', c->'coupon_discount', 'tax', tax, 'round_off', ro, 'shipping', ship, 'total', tot,
    'was', s.total, 'returned', s.returned, 'paid', s.paid, 'due', greatest(due, 0), 'back', back, 'lines', (select jsonb_agg(y - 'cost') from jsonb_array_elements(c->'lines') y)); end if;
  if why is null then raise exception 'Say in a few words what was wrong.'; end if;

  insert into public.sale_versions(sale_id, n, sale, items, customer, new_total, reason, created_by) values (s.id, s.corrections + 1, (select to_jsonb(v) - 'search' from public.v_sales v where v.id = s.id),
    (select jsonb_agg(to_jsonb(i) - 'cost_price' order by i.name) from public.sale_items i where i.sale_id = s.id), (select jsonb_build_object('name', k.name, 'address', k.address, 'phone', k.phone, 'tax_number', k.tax_number) from public.customers k where k.id = s.customer_id), tot, why, auth.uid());

  -- 1. the goods: only what differs moves
  if not same then
    select coalesce(jsonb_object_agg(t.product_id, t.q), '{}') into was_taken from app.taken(s.id) t;
    for r in select i.product_id, sum(i.qty) q, sum(i.qty * i.cost_price) / sum(i.qty) as cost_then, min(i.hsn_code) hsn, min(i.warranty_until) warranty from public.sale_items i where i.sale_id = s.id group by 1 loop
      was_lines := was_lines || jsonb_build_object(r.product_id::text, jsonb_build_object('qty', r.q, 'cost', r.cost_then, 'hsn', r.hsn, 'warranty', r.warranty, 'parts', (select coalesce(jsonb_agg(jsonb_build_object('id', q.product_id, 'per', q.per)), '[]') from
        (select y.product_id, sum(y.qty) / r.q per from public.sale_item_parts y join public.sale_items i on i.id = y.sale_item_id where i.sale_id = s.id and i.product_id = r.product_id group by 1) q)));
    end loop;
    delete from public.sale_items where sale_id = s.id;
    for l in select * from jsonb_array_elements(c->'lines') loop
      x := was_lines->(l->>'product_id'); select * into pr from public.products where id = (l->>'product_id')::uuid;
      -- what stays on the bill keeps its cost of that day, what is added costs what it costs now
      select sum((y->>'qty')::numeric) into got from jsonb_array_elements(c->'lines') y where y->>'product_id' = l->>'product_id'; kept := least(coalesce((x->>'qty')::numeric, 0), got);
      cost := round((kept * coalesce((x->>'cost')::numeric, 0) + (got - kept) * (l->>'cost')::numeric) / got, 4);
      insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price, hsn_code, tax_inclusive)
      values (case when x is null then app.warranty_end(pr.id, d) else (x->>'warranty')::date end, s.id, pr.id, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric,
        (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, cost, x->>'hsn', (l->>'incl')::boolean) returning id into line;
      cogs := cogs + round((l->>'qty')::numeric * cost, 2);
      if x is not null then insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, (y->>'id')::uuid, round((y->>'per')::numeric * (l->>'qty')::numeric, 3) from jsonb_array_elements(x->'parts') y;
      else insert into public.sale_item_parts(sale_item_id, product_id, qty) select line, k.product_id, k.qty * (l->>'qty')::numeric from public.combo_items k where k.combo_id = pr.id; end if;
    end loop;
    for r in select z.id, coalesce(t.q, 0) - coalesce((was_taken->>(z.id::text))::numeric, 0) as more, z.cost_price from public.products z left join app.taken(s.id) t on t.product_id = z.id where t.q is not null or was_taken ? z.id::text order by z.id loop
      continue when r.more = 0;
      perform app.move_stock(r.id, s.warehouse_id, -r.more, 'correction', 'sale', s.id, s.number, r.cost_price); worth := worth + sign(r.more) * round(abs(r.more) * r.cost_price, 2);
    end loop;
    delete from public.coupon_uses where sale_id = s.id;
    if (c->>'coupon_id') is not null then insert into public.coupon_uses(coupon_id, sale_id, customer_id) values ((c->>'coupon_id')::uuid, s.id, cust); end if;
  else
    cogs := coalesce((select b.v from app.booked(s.id) b where b.account_id = app.acct('cogs')), 0);
  end if;
  if moved then update public.sale_items set warranty_until = app.warranty_end(product_id, d) where sale_id = s.id and warranty_until is not null; end if;
  select sum(i.net) into net from public.sale_items i where i.sale_id = s.id;

  -- 2. the accounts: the bill counts on its own day, as it is now. Goods come back at what they cost today; that difference is a gain or loss on stock.
  select jsonb_object_agg(q.a, q.v) into target from (select t.a, sum(t.v) v from (values (app.acct('receivable'), tot), (app.acct('sales'), -net), (app.acct('tax'), -tax), (app.acct('rounding'), -ro), (app.acct('delivery'), -ship), (app.acct('cogs'), cogs),
    (app.acct('inventory'), coalesce((select b.v from app.booked(s.id) b where b.account_id = app.acct('inventory')), 0) - worth)) t(a, v) group by 1) q;
  select jsonb_agg(jsonb_build_object('a', q.a, 'd', q.v)) into x from (select z.a, sum(z.v) v from (select e.key::uuid a, e.value::numeric v from jsonb_each_text(target) e
    union all select app.acct('stock_adjust'), -(select sum(e.value::numeric) from jsonb_each_text(target) e)
    union all select b.account_id, -b.v from app.booked(s.id) b where not moved) z group by 1) q;
  if moved then perform app.post(s.sale_date, 'sale', 'sale', s.id, 'Moved to another day, ' || s.number, (select jsonb_agg(jsonb_build_object('a', b.account_id, 'd', -b.v)) from app.booked(s.id) b)); end if;
  perform app.post(d, 'sale', 'sale', s.id, 'Correction of ' || s.number, x);

  -- 3. the customer and the bill itself
  if cust is distinct from s.customer_id then
    if exists (select 1 from public.payments where sale_id = s.id and points is not null and not voided) then raise exception 'This bill was paid with the points of its customer, so the customer cannot be changed.'; end if;
    select coalesce(sum(points), 0) into have from public.loyalty_entries where sale_id = s.id and note like 'Earned%';
    if have <> 0 then insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, s.id, -have, 'Earned on ' || s.number || ' by mistake'); end if;
    update public.coupon_uses set customer_id = cust where sale_id = s.id;
  end if;
  shop := (select app.state_of(tax_number, state_code) from public.settings where id = 1); place := coalesce((select app.state_of(tax_number, state_code) from public.customers where id = cust), shop);
  update public.sales set customer_id = cust, sale_date = d, due_date = case when p ? 'due_date' then nullif(p->>'due_date', '')::date else due_date end, gross = (c->>'gross')::numeric, item_discount = (c->>'item_discount')::numeric, order_discount = (c->>'discount')::numeric,
    coupon_id = (c->>'coupon_id')::uuid, coupon_code = c->>'coupon_code', coupon_discount = (c->>'coupon_discount')::numeric, tax = (c->>'tax')::numeric, round_off = ro, shipping = ship, total = tot, place_of_supply = place, inter_state = shop is not null and place <> shop,
    note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else note end, custom = coalesce(p->'custom', custom), corrections = corrections + 1, corrected_at = now() where id = s.id;

  -- 4. the money: a payment can go to the account it really went to, and moves along when the day changes
  for pay in select * from public.payments where sale_id = s.id and not voided and direction = 'in' order by created_at, id loop
    new_acc := coalesce((select nullif(y->>'account_id', '')::uuid from jsonb_array_elements(coalesce(p->'methods', '[]')) y where (y->>'id')::uuid = pay.id limit 1), pay.account_id);
    new_day := case when moved and pay.paid_on = s.sale_date then d else pay.paid_on end;
    continue when new_acc is not distinct from pay.account_id and new_day = pay.paid_on;
    if new_acc is distinct from pay.account_id then
      if pay.account_id is null then raise exception 'What was paid with a gift card or points cannot be changed to another way of paying.'; end if;
      select * into a from public.accounts where id = new_acc and money_kind is not null and active; if not found then raise exception 'Choose how it is paid.'; end if;
      if exists (select 1 from public.cash_sessions z where z.account_id in (new_acc, pay.account_id) and z.closed_at is not null and pay.created_at between z.opened_at and z.closed_at) then raise exception 'The cash drawer was counted and closed after this payment, so cash can no longer be changed on it.'; end if;
      update public.payments set account_id = a.id, method = a.name where id = pay.id;
    end if;
    update public.payments set paid_on = new_day where id = pay.id;
    old_acc := coalesce(pay.account_id, case when pay.gift_card_id is not null then app.acct('gift_cards') else app.acct('loyalty') end); new_acc := coalesce(new_acc, old_acc);
    if new_day = pay.paid_on then perform app.post(new_day, 'payment', 'sale', s.id, 'Payment method corrected, ' || s.number, jsonb_build_array(jsonb_build_object('a', new_acc, 'd', pay.amount), jsonb_build_object('a', old_acc, 'c', pay.amount)));
    else
      perform app.post(pay.paid_on, 'payment', 'sale', s.id, 'Payment moved to another day, ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('receivable'), 'd', pay.amount), jsonb_build_object('a', old_acc, 'c', pay.amount)));
      perform app.post(new_day, 'payment', 'sale', s.id, 'Payment for ' || s.number, jsonb_build_array(jsonb_build_object('a', new_acc, 'd', pay.amount), jsonb_build_object('a', app.acct('receivable'), 'c', pay.amount)));
    end if;
  end loop;
  perform app.refund(s.id, null, nullif(p->>'account_id', '')::uuid, back, app.today(), s.number);
  for x in select * from jsonb_array_elements(coalesce(p->'payments', '[]')) loop perform app.pay(s.id, null, x || jsonb_build_object('paid_on', app.today())); end loop;
  select z.total - z.returned - z.paid into due from public.sales z where z.id = s.id;
  if due > 0 and cust is null then raise exception 'Choose a customer to leave % unpaid, or take the money now.', due; end if;
  if due > 0 and (cust is distinct from s.customer_id or due > s.total - s.returned - s.paid) then
    select credit_limit into lim from public.customers where id = cust for update;
    if lim is not null then
      select coalesce(sum(z.total - z.returned - z.paid), 0) into owes from public.sales z where z.customer_id = cust and z.status <> 'void' and z.id <> s.id;
      if owes + due > lim then raise exception 'This customer can owe at most %, and already owes %. Take at least % now, or raise the limit.', lim, owes, least(owes + due - lim, due); end if;
    end if;
  end if;
  perform app.earn(s.id);
  select * into s from public.sales where id = s.id;
  return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.returned - s.paid, 'refunded', back);
end $$;

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.correct_sale(jsonb) from public, anon; grant execute on function public.correct_sale(jsonb) to authenticated;
`,"../../supabase/migrations/014_gstr1.sql":`-- Inventory POS: the GSTR-1 file for the GST portal.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

-- ---------- units as the GST portal calls them ----------
alter table public.units add column gst_code text check (gst_code ~ '^[A-Z]{3}$');
create function app.unit_code(p_name text, p_short text) returns text language sql immutable set search_path = '' as $$
  select max(c) from (values
    ('BAG','bag bags'), ('BAL','bale bales'), ('BDL','bundle bundles bdl'), ('BKL','buckle buckles'), ('BOX','box boxes'), ('BTL','bottle bottles btl'), ('BUN','bunch bunches'), ('CAN','can cans'),
    ('CBM','cubicmetre cubicmeter cubicmetres cubicmeters cbm m3'), ('CCM','cubiccentimetre cubiccentimeter ccm cc cm3'), ('CMS','centimetre centimeter centimetres centimeters cm cms'), ('CTN','carton cartons ctn'),
    ('DOZ','dozen dozens dz doz'), ('DRM','drum drums'), ('GMS','gram grams gramme grammes g gm gms gr'), ('GRS','gross'), ('KGS','kilogram kilograms kilo kilos kg kgs'), ('KLR','kilolitre kiloliter kilolitres kiloliters kl'),
    ('KME','kilometre kilometer kilometres kilometers km'), ('LTR','litre liter litres liters l lt ltr ltrs'), ('MLT','millilitre milliliter millilitres milliliters ml'), ('MTR','metre meter metres meters m mtr mtrs'),
    ('MTS','metricton metrictonne metrictons metrictonnes mt'), ('NOS','number numbers no nos each ea'), ('PAC','pack packs packet packets pac pkt pkts'), ('PCS','piece pieces pc pcs'), ('PRS','pair pairs pr prs'),
    ('QTL','quintal quintals qtl'), ('ROL','roll rolls'), ('SET','set sets'), ('SQF','squarefoot squarefeet sqft sqf'), ('SQM','squaremetre squaremeter squaremetres squaremeters sqm m2'), ('SQY','squareyard squareyards sqyd sqy'),
    ('TBS','tablet tablets tab tabs strip strips'), ('THD','thousand thousands'), ('TON','ton tons tonne tonnes'), ('TUB','tube tubes'), ('UNT','unit units'), ('YDS','yard yards yd yds')) v(c, w)
  where regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g') = any(string_to_array(w, ' ')) or regexp_replace(lower(p_short), '[^a-z0-9]', '', 'g') = any(string_to_array(w, ' '))
  having count(*) = 1;
$$;
create function app.on_unit() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.gst_code := coalesce(nullif(new.gst_code, ''), app.unit_code(new.name, new.short_name)); return new; end $$;
create trigger gst_code before insert or update on public.units for each row execute function app.on_unit();
update public.units set gst_code = null;

-- ---------- everything a GSTR-1 needs, for one month or three ----------
create function public.gst_return(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; shop text := (select app.state_of(tax_number, state_code) from public.settings where id = 1); year_ date := (date_trunc('year', p_to - interval '3 months') + interval '3 months')::date; -- the year starts in April
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with
  -- every bill of these days, and every older bill something came back from
  bill as materialized (
    select s.id, s.number, s.sale_date as day, coalesce(s.place_of_supply, shop) as place, s.inter_state as inter, s.shipping, s.status <> 'void' and s.sale_date between p_from and p_to as mine,
      c.id as customer_id, coalesce(c.name, 'Walk-in customer') as customer, nullif(upper(btrim(c.tax_number)), '') as tax_no, app.state_of(c.tax_number, null) is not null as b2b, x.sum_, greatest(s.total, x.sum_) as value
    from public.sales s left join public.customers c on c.id = s.customer_id cross join lateral (select coalesce(sum(i.net + i.tax), 0) as sum_ from public.sale_items i where i.sale_id = s.id) x
    where (s.sale_date between p_from and p_to and s.status <> 'void') or s.id in (select sale_id from public.sale_returns where return_date between p_from and p_to)),
  -- a bill to a person in another state is listed on its own above one lakh rupees (2.5 lakh before August 2024)
  b as materialized (select *, case when b2b then 'b2b' when inter and value > case when day < '2024-08-01' then 250000 else 100000 end then 'b2cl' else 'b2cs' end as part from bill),
  line as materialized (
    select b.part, b.id as doc, b.id as sale_id, b.number, b.day, b.value, null::text as of_number, b.place, b.inter, b.b2b, b.customer, b.customer_id, b.tax_no, i.product_id, i.hsn_code, i.tax_rate as rate, i.qty, i.net, i.tax
    from b join public.sale_items i on i.sale_id = b.id where b.mine
    union all
    select case b.part when 'b2b' then 'cdnr' when 'b2cl' then 'cdnur' else 'b2cs' end, t.id, b.id, t.number, t.return_date, greatest(t.total, t.net + t.tax), b.number, b.place, b.inter, b.b2b, b.customer, b.customer_id, b.tax_no, i.product_id, i.hsn_code, i.tax_rate, -y.qty, -y.net, -y.tax
    from public.sale_returns t join b on b.id = t.sale_id join public.sale_return_items y on y.return_id = t.id join public.sale_items i on i.id = y.sale_item_id where t.return_date between p_from and p_to),
  -- a code that was filled in after the sale counts too
  l as materialized (select line.*, coalesce(line.hsn_code, p.hsn_code) as hsn, p.name as product, u.id as unit_id, u.name as unit, u.gst_code from line join public.products p on p.id = line.product_id left join public.units u on u.id = p.unit_id),
  -- the numbers used: one row for every unbroken run
  used as (select 'sale' as kind, number, status = 'void' as cancelled from public.sales where sale_date between p_from and p_to union all select 'return', number, false from public.sale_returns where return_date between p_from and p_to),
  cut as (select kind, number, cancelled, regexp_replace(number, '\\d+$', '') as pre, right(substring(number from '\\d+$'), 18)::bigint as n from used),
  run as (select *, n - row_number() over (partition by kind, pre order by n) as grp from cut)
  select jsonb_build_object(
    'docs', coalesce((select jsonb_agg(to_jsonb(x) order by x.part, x.day, x.number, x.rate) from (select part, doc, sale_id, number, day, value, of_number, place, inter, customer, customer_id, tax_no as gstin, rate, abs(sum(net)) as taxable, abs(sum(tax)) as tax
      from l where part <> 'b2cs' and rate > 0 group by part, doc, sale_id, number, day, value, of_number, place, inter, customer, customer_id, tax_no, rate) x), '[]'),
    'small', coalesce((select jsonb_agg(to_jsonb(x) order by x.inter, x.place, x.rate) from (select place, inter, rate, sum(net) as taxable, sum(tax) as tax from l where part = 'b2cs' and rate > 0 group by place, inter, rate having sum(net) <> 0 or sum(tax) <> 0) x), '[]'),
    'nil', coalesce((select jsonb_agg(to_jsonb(x) order by x.b2b desc, x.inter desc) from (select b2b, inter, sum(net) as amount from l where rate = 0 group by b2b, inter having sum(net) <> 0) x), '[]'),
    'hsn', coalesce((select jsonb_agg(to_jsonb(x) order by x.b2b desc, x.hsn, x.rate, x.unit) from (select b2b, hsn, rate, case when hsn like '99%' then 'NA' else coalesce(gst_code, 'OTH') end as unit, case when hsn like '99%' then 0 else round(sum(qty), 2) end as qty,
      sum(net) as taxable, coalesce(sum(tax) filter (where inter), 0) as igst, coalesce(sum(tax) filter (where not inter), 0) as local_tax from l where hsn is not null group by b2b, hsn, rate, 4, hsn like '99%') x), '[]'),
    'numbers', coalesce((select jsonb_agg(to_jsonb(x) - 'pre' order by x.kind desc, x.pre, x.n) from (select kind, pre, min(n) as n, (array_agg(number order by n))[1] as first, (array_agg(number order by n desc))[1] as last, count(*) as total, count(*) filter (where cancelled) as cancelled from run group by kind, pre, grp) x), '[]'),
    'total', (select jsonb_build_object('taxable', coalesce(sum(net), 0), 'tax', coalesce(sum(tax), 0)) from l),
    'bills', (select count(*) from b where mine),
    'no_code', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (select product_id as id, product as name, sum(net) as taxable from l where hsn is null group by product_id, product) x), '[]'),
    'no_unit', coalesce((select jsonb_agg(distinct coalesce(unit, 'Products without a unit')) from l where gst_code is null and hsn not like '99%'), '[]'),
    'odd_tax_no', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (select distinct customer_id as id, customer as name, tax_no as number from l where tax_no is not null and not b2b) x), '[]'),
    'wrong_state', coalesce((select jsonb_agg(to_jsonb(x) order by x.number) from (select distinct sale_id as id, coalesce(of_number, number) as number from l where inter <> (place is distinct from shop)) x), '[]'),
    'delivery', (select coalesce(sum(shipping), 0) from b where mine),
    'last_year', (select coalesce(sum(i.net), 0) from public.sale_items i join public.sales s on s.id = i.sale_id where s.status <> 'void' and s.sale_date >= (year_ - interval '1 year')::date and s.sale_date < year_),
    -- older bills that were touched in these days: their own return may have been sent already
    'older', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (
      select s.id, s.number, (v.sale->>'sale_date')::date as day, 'corrected' as what from public.sale_versions v join public.sales s on s.id = v.sale_id where (v.sale->>'sale_date')::date < p_from and app.local_day(v.created_at) between p_from and p_to
      union select s.id, s.number, s.sale_date, 'void' from public.journal_entries e join public.sales s on s.id = e.ref_id where e.ref_type = 'sale' and e.kind = 'void' and s.status = 'void' and e.entry_date between p_from and p_to and s.sale_date < p_from
      union select s.id, s.number, s.sale_date, 'added' from public.sales s where s.status <> 'void' and s.sale_date < p_from and app.local_day(s.created_at) between p_from and p_to) x), '[]')) into r;
  return r;
end $$;

-- the GST report also counts a code that was filled in after the sale
create or replace function public.gst_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('reports.view');
  if p_from > p_to then raise exception 'The start date is after the end date.'; end if;
  with l as (
    select 'sale' as kind, s.id as sale_id, i.tax_rate as rate, s.inter_state as inter, s.place_of_supply as place, app.state_of(c.tax_number, null) is not null as b2b, coalesce(i.hsn_code, p.hsn_code) as hsn, i.qty, i.net, i.tax from public.sale_items i join public.products p on p.id = i.product_id join public.sales s on s.id = i.sale_id left join public.customers c on c.id = s.customer_id where s.status <> 'void' and s.sale_date between p_from and p_to
    union all select 'return', s.id, i.tax_rate, s.inter_state, s.place_of_supply, app.state_of(c.tax_number, null) is not null, coalesce(i.hsn_code, p.hsn_code), -x.qty, -x.net, -x.tax from public.sale_return_items x join public.sale_returns t on t.id = x.return_id join public.sales s on s.id = t.sale_id join public.sale_items i on i.id = x.sale_item_id join public.products p on p.id = i.product_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to),
  split as (select rate, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(tax) as tax from l group by rate),
  bought as (select coalesce(sum(tax), 0) as tax from (select tax from public.purchases where status = 'received' and received_date between p_from and p_to union all select -tax from public.purchase_returns where return_date between p_from and p_to) q)
  select jsonb_build_object(
    'rates', coalesce((select jsonb_agg(to_jsonb(x) order by rate) from split x), '[]'),
    'total', (select jsonb_build_object('taxable', coalesce(sum(taxable), 0), 'cgst', coalesce(sum(cgst), 0), 'sgst', coalesce(sum(sgst), 0), 'igst', coalesce(sum(igst), 0), 'tax', coalesce(sum(tax), 0), 'paid', (select tax from bought)) from split),
    'hsn', coalesce((select jsonb_agg(to_jsonb(x) order by x.hsn nulls first, x.rate) from (select hsn, rate, sum(qty) as qty, sum(net) as taxable, round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as cgst, coalesce(sum(tax) filter (where not inter), 0) - round(coalesce(sum(tax) filter (where not inter), 0) / 2, 2) as sgst, coalesce(sum(tax) filter (where inter), 0) as igst, sum(net + tax) as total from l group by hsn, rate) x), '[]'),
    'b2b', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select s.id, s.number, s.sale_date as day, c.name as customer, upper(btrim(c.tax_number)) as gstin, s.place_of_supply as place, l.rate, sum(l.net) as taxable, case when s.inter_state then 0 else round(sum(l.tax) / 2, 2) end as cgst, case when s.inter_state then 0 else sum(l.tax) - round(sum(l.tax) / 2, 2) end as sgst, case when s.inter_state then sum(l.tax) else 0 end as igst, sum(l.net + l.tax) as total from l join public.sales s on s.id = l.sale_id join public.customers c on c.id = s.customer_id where l.kind = 'sale' and l.b2b group by s.id, c.id, l.rate) x), '[]'),
    'b2c', coalesce((select jsonb_agg(to_jsonb(x) order by x.place nulls first, x.rate) from (select place, rate, sum(net) as taxable, case when inter then 0 else round(sum(tax) / 2, 2) end as cgst, case when inter then 0 else sum(tax) - round(sum(tax) / 2, 2) end as sgst, case when inter then sum(tax) else 0 end as igst, sum(net + tax) as total from l where not b2b group by place, rate, inter) x), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(x) order by x.day, x.number) from (select t.id, t.number, t.return_date as day, s.id as sale_id, s.number as sale_number, coalesce(c.name, 'Walk-in customer') as customer, upper(btrim(c.tax_number)) as gstin, t.net as taxable, case when s.inter_state then 0 else round(t.tax / 2, 2) end as cgst, case when s.inter_state then 0 else t.tax - round(t.tax / 2, 2) end as sgst, case when s.inter_state then t.tax else 0 end as igst, t.total from public.sale_returns t join public.sales s on s.id = t.sale_id left join public.customers c on c.id = s.customer_id where t.return_date between p_from and p_to) x), '[]'),
    'no_hsn', (select count(*) from public.products where status = 'active' and hsn_code is null and sell_price > 0),
    'delivery', (select coalesce(sum(shipping), 0) from public.sales where status <> 'void' and sale_date between p_from and p_to)) into r;
  return r;
end $$;

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.gst_return(date, date) from public, anon; grant execute on function public.gst_return(date, date) to authenticated;
`,"../../supabase/migrations/015_quick_product.sql":`-- Inventory POS: add a missing product without leaving the bill.
-- Already installed an earlier copy? Run this one file once in the Supabase SQL Editor.

alter table public.products add column to_check boolean not null default false;
create index products_to_check_idx on public.products(id) where to_check;

-- A short form at the counter. The right "products.add" lets somebody use it who may not change products otherwise; it is off until an admin ticks it.
create function public.quick_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; r public.products; boss boolean := app.has_perm('products.manage'); buying boolean := coalesce((p->>'buying')::boolean, false); name_ text := btrim(p->>'name'); code text := nullif(btrim(p->>'barcode'), '');
  price numeric := round(coalesce(nullif(p->>'sell_price', '')::numeric, 0), 2); q numeric := coalesce(nullif(p->>'opening_stock', '')::numeric, 0); cost numeric := case when boss then coalesce(nullif(p->>'cost_price', '')::numeric, 0) else 0 end; wh uuid := nullif(p->>'warehouse_id', '')::uuid;
begin
  perform app.need('products.manage', 'products.add');
  if coalesce(name_, '') = '' then raise exception 'Enter a product name.'; end if;
  if price < 0 or cost < 0 then raise exception 'A price cannot be negative.'; end if;
  if price = 0 and not buying then raise exception 'Enter the selling price.'; end if;
  if q < 0 then raise exception 'The stock cannot be negative.'; end if;
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if q <> trunc(q) and not coalesce((select allow_decimal from public.units where id = nullif(p->>'unit_id', '')::uuid), false) then raise exception 'This unit is only sold in whole numbers. Check the stock or choose another unit.'; end if;
  if q > 0 and not buying and not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse first.'; end if;
  if code is not null then
    select * into r from public.products where barcode = code;
    if found then raise exception '% already has this barcode%', r.name, case when r.status = 'active' then '.' else ', but it is not for sale right now.' end; end if;
  end if;
  select * into r from public.products where lower(btrim(name)) = lower(name_) and parent_id is null order by status limit 1;
  if found then raise exception 'There is already a product called "%"%', r.name, case when r.status = 'active' then '.' else ', but it is not for sale right now.' end; end if;
  i := app.save_product(jsonb_build_object('name', name_, 'barcode', code, 'sell_price', price, 'cost_price', cost, 'tax_id', p->>'tax_id', 'tax_inclusive', coalesce((p->>'tax_inclusive')::boolean, false),
    'unit_id', p->>'unit_id', 'category_id', p->>'category_id', 'hsn_code', p->>'hsn_code') || case when q > 0 and not buying then jsonb_build_object('opening_stock', q, 'warehouse_id', wh) else '{}' end);
  update public.products set to_check = not boss or cost = 0 or price = 0 where id = i;
  return i;
end $$;

-- ---------- the same view and functions as before, with the new mark in them ----------
create or replace view public.v_products with (security_invoker = on) as
  SELECT p.id, p.name, p.sku, p.barcode, p.description, p.category_id, p.brand_id, p.unit_id, p.tax_id, p.tax_inclusive, CASE WHEN p.is_combo THEN app.unit_cost(p.id)::numeric(14,4) ELSE p.cost_price END AS cost_price, p.sell_price, p.discount_pct, p.min_qty, p.expiry_date, p.image_url, p.tags, p.status, p.parent_id, p.variant_label, p.warranty_id, p.custom, p.created_at, p.updated_at, p.images, COALESCE(c.name, ''::text) AS category_name, COALESCE(pc.name, ''::text) AS parent_category_name, COALESCE(b.name, ''::text) AS brand_name, u.short_name AS unit, wa.name AS warranty_name, wa.duration AS warranty_duration, wa.period AS warranty_period, t.name AS tax_name, COALESCE(t.rate, 0::numeric) AS tax_rate, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) END AS stock, COALESCE(s.qty, 0::numeric) <= p.min_qty AND NOT (k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric) AND NOT p.is_combo AS low_stock, p.name || COALESCE(' - '::text || p.variant_label, ''::text) AS full_name, lower(concat_ws(' '::text, p.name, p.variant_label, p.sku, p.barcode, array_to_string(p.tags, ' '::text))) AS search, COALESCE(k.n, 0::bigint)::integer AS variants, CASE WHEN p.is_combo THEN app.combo_stock(p.id) ELSE COALESCE(s.qty, 0::numeric) + COALESCE(k.qty, 0::numeric) END AS family_stock, k.n IS NOT NULL AND COALESCE(s.qty, 0::numeric) = 0::numeric AS is_heading, p.is_combo, p.hsn_code, p.wholesale_price, p.vip_price, p.to_check
  FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories pc ON pc.id = c.parent_id LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN units u ON u.id = p.unit_id LEFT JOIN taxes t ON t.id = p.tax_id LEFT JOIN warranties wa ON wa.id = p.warranty_id LEFT JOIN ( SELECT stock_levels.product_id, sum(stock_levels.qty) AS qty FROM stock_levels GROUP BY stock_levels.product_id) s ON s.product_id = p.id LEFT JOIN ( SELECT x.parent_id, count(DISTINCT x.id) AS n, sum(l.qty) AS qty FROM products x LEFT JOIN stock_levels l ON l.product_id = x.id WHERE x.parent_id IS NOT NULL AND x.status <> 'archived'::text GROUP BY x.parent_id) k ON k.parent_id = p.id;
create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; x jsonb; v text; r public.products; root uuid; own jsonb;
begin
  perform app.need('products.manage');
  if nullif(btrim(p->>'hsn_code'), '') !~ '^\\d{4,8}$' then raise exception 'An HSN code has 4 to 8 digits.'; end if;
  if jsonb_typeof(p->'combo') = 'array' then p := (p - 'variants' - 'opening_stock' - 'expiry_date') || '{"min_qty": 0}'; end if;
  i := app.save_product(p);
  update public.products set to_check = false where id = i and to_check; -- somebody who knows the products has seen it
  -- a combo pack: other products sold together at one price
  if jsonb_typeof(p->'combo') = 'array' then
    if jsonb_array_length(p->'combo') = 0 then raise exception 'Add the products that are in the combo pack.'; end if;
    if exists (select 1 from public.stock_levels where product_id = i and qty <> 0) or exists (select 1 from public.products where parent_id = i or (id = i and parent_id is not null)) then raise exception 'A product with stock or variants cannot become a combo pack.'; end if;
    if exists (select 1 from public.combo_items where product_id = i) or exists (select 1 from public.products z join jsonb_array_elements(p->'combo') y on z.id = (y->>'product_id')::uuid where z.is_combo or z.id = i) then raise exception 'A combo pack cannot be inside another combo pack.'; end if;
    if exists (select 1 from jsonb_array_elements(p->'combo') y join public.products z on z.id = (y->>'product_id')::uuid left join public.units u on u.id = z.unit_id where coalesce((y->>'qty')::numeric, 0) <= 0 or (not coalesce(u.allow_decimal, false) and (y->>'qty')::numeric <> trunc((y->>'qty')::numeric))) then raise exception 'Check the quantities in the combo pack.'; end if;
    delete from public.combo_items where combo_id = i;
    insert into public.combo_items(combo_id, product_id, qty) select i, (y->>'product_id')::uuid, sum((y->>'qty')::numeric) from jsonb_array_elements(p->'combo') y group by 2;
    update public.products set is_combo = true, cost_price = app.unit_cost(i) where id = i;
    return i;
  end if;
  select * into r from public.products where id = i; root := coalesce(r.parent_id, r.id);
  -- what every variant shares follows the product above it
  if r.parent_id is null then
    update public.products set name = r.name, category_id = r.category_id, brand_id = r.brand_id, unit_id = r.unit_id, tax_id = r.tax_id, tax_inclusive = r.tax_inclusive, warranty_id = r.warranty_id, hsn_code = r.hsn_code, description = r.description where parent_id = r.id;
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
  if app.has_perm('products.manage') then
    select count(*) into n from public.products where to_check and status = 'active';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','new_product','count',n,'text', n || case when n = 1 then ' product was' else ' products were' end || ' added while billing. Check the cost and details','to','/products?tab=check')); end if;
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
  if app.has_perm('sales.manage') then
    select count(*) into n from public.v_stock_alerts where status = 'waiting' and back;
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','back','count',n,'text', n || case when n = 1 then ' visitor waits' else ' visitors wait' end || ' for a product that is back','to','/stock-alerts?tab=back')); end if;
    select count(*) into n from public.offline_sales where status = 'waiting';
    if n > 0 then o := o || jsonb_build_array(jsonb_build_object('kind','offline','count',n,'text', n || case when n = 1 then ' sale' else ' sales' end || ' made without internet to check','to','/sales/offline?tab=waiting')); end if;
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

revoke execute on all functions in schema app from public, anon;
revoke execute on function public.quick_product(jsonb) from public, anon; grant execute on function public.quick_product(jsonb) to authenticated;
`}),i=[`-- Stand-in for the parts of Supabase the database needs, so tests run on plain Postgres.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, status text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, created_at timestamptz default now(), refreshed_at timestamp, user_agent text, ip inet, not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
alter table storage.objects enable row level security;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`,...Object.keys(r).sort().map(e=>r[e])],a=`
create table storage.kept (key text primary key, kind text, body text);
create table auth.demo_factors (id uuid primary key, user_id uuid, secret text, name text);
create function public.demo_tell() returns trigger language plpgsql security definer as $$ begin perform pg_notify('shop', json_build_object('table', tg_table_name, 'new', case when tg_table_name = 'calls' then row_to_json(new) else '{}'::json end)::text); return null; end $$;
create trigger tell after insert on public.chat_messages for each row execute function public.demo_tell();
create trigger tell after insert on public.mail_boxes for each row execute function public.demo_tell();
create trigger tell after insert on public.calls for each row execute function public.demo_tell();
insert into auth.users(id, email, encrypted_password, raw_user_meta_data) values ('00000000-0000-4000-a000-000000000001', 'admin@example.com', 'demo1234', '{"full_name":"Asha Admin"}');`,o=(e=>{let t=5381;for(let n=0;n<e.length;n++)t=(t*33^e.charCodeAt(n))>>>0;return t.toString(36)})([...i,a,e,t,JSON.stringify(n)].join());async function s(r){let s=i.map(e=>e.replaceAll(`'^https?://[^ "<>]+$'`,()=>`'^(https?://[^ "<>]+|data:image/[a-z+]+;base64,[A-Za-z0-9+/=]+)$'`));await r.exec([`begin`,...s,a,e,...Object.entries(n).map(([e,t])=>`update public.products set image_url = '${t[0]}', images = '{${t.slice(1).map(e=>`"${e}"`).join(`,`)}}' where name = '${e}'`),t,`comment on schema public is '${o}'`,c,`commit`].join(`;
`))}var c=`grant usage on schema storage to anon, authenticated; grant select on storage.objects to anon; grant select, insert, update, delete on storage.objects to authenticated`;async function l(e){await e.exec(`rollback; reset role; drop schema if exists public, app, auth, storage cascade; create schema public; grant usage on schema public to public;`)}export{s as fill,l as wipe};