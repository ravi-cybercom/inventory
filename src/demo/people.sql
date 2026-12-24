-- Test shop only: more sign-ins, with work for each of them. Runs after sample-data.sql.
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
  perform public.save_mail(jsonb_build_object('to_ids', jsonb_build_array('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000003'), 'subject', 'Festive sale next week', 'body', E'The sale runs for four days. Please read the price list before it starts.\n\nAsk me if anything is unclear.', 'send', true));
  update public.settings set shop_enabled = true, show_pricing = true, company_name = 'Test Shop', phone = '9000000000', address = '1 Main Street', loyalty_spend = 100 where id = 1;
  -- the activity page: only what people did, spread over the last days
  delete from public.activity_log where actor_id is null or id not in (select id from public.activity_log where actor_id is not null order by id desc limit 60);
  update public.activity_log a set created_at = now() - make_interval(mins => 47 * z.n::int) from (select id, row_number() over (order by id desc) n from public.activity_log) z where z.id = a.id;
  perform set_config('request.jwt.claim.sub', '', true);
  perform public.place_order(jsonb_build_object('name', 'Web Visitor', 'phone', '9000000099', 'address', '5 Garden Street', 'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from (select id from public.products where status = 'active' order by name limit 2) q)));
end $$;
