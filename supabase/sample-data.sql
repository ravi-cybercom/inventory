-- Optional: fills an EMPTY site with made-up products, people and sales, so you can look around.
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
  update public.settings set tax_number = coalesce(tax_number, '24AAAAA0000A1Z5') where id = 1;
  update public.customers set state_code = case when city in ('Pune', 'Mumbai') then '27' else '24' end where id = any(cust); update public.customers set tax_number = '24BBBBB1111B1Z4' where id = cust[4];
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
  insert into public.blog_categories(name) values ('News'); insert into public.blog_posts(title, slug, category_id, status, published_on, excerpt, body) select 'We are open on Sundays','open-on-sundays', id, 'published', app.today(), 'New opening hours.', E'From this month the shop is open every Sunday.\n\nCome and say hello.' from public.blog_categories;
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
  perform public.save_mail(jsonb_build_object('to_ids', jsonb_build_array(adm), 'subject', 'Stock count on Friday', 'body', E'Please close the back shelves by 6 PM.\n\nThe count starts right after.', 'send', true));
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
  insert into public.blog_posts(title, slug, category_id, tags, status, published_on, excerpt, body) select 'How to pick a headset', 'how-to-pick-a-headset', id, '{Audio,Tips}', 'published', app.today() - 12, 'Three things to look at before you buy.', E'Try it on for a few minutes. A light headset is easier to wear all day.\n\nAsk how long the battery lasts, and how long it takes to charge.\n\nThink about where you use it. For calls, the microphone matters most.' from public.blog_categories where name = 'News';
  insert into public.blog_comments(post_id, name, body, status) select id, 'Tara', 'Very useful, thank you.', 'approved' from public.blog_posts where slug = 'how-to-pick-a-headset'; insert into public.blog_comments(post_id, name, body, status) select id, 'Kunal', 'Is the shop open on public holidays too?', 'pending' from public.blog_posts where slug = 'open-on-sundays';
  insert into public.notes(user_id, title, body, category, colour, pinned) values (adm, 'Festive window', E'Lights from the back room\nNew headsets in front\nPrice cards in both languages', 'Store', 'orange', true), (adm, 'Ask at the next supplier visit', E'Better price for 100 cables?\nCan they deliver on Mondays?', 'Work', 'blue', false), (adm, 'Idea', 'A small discount for people who bring their own bag.', 'Ideas', 'green', false);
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
