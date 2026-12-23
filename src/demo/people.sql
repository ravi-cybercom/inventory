-- Test shop only: more sign-ins, with work for each of them. Runs after sample-data.sql.
do $$
declare r record; u uuid; adm uuid := (select id from public.profiles order by created_at limit 1); e uuid; s uuid := (select id from public.stores where is_default);
begin
  for r in select * from (values
    ('00000000-0000-4000-a000-000000000002','Manoj Manager','manager@example.com','Manager'), ('00000000-0000-4000-a000-000000000003','Kavya Cashier','cashier@example.com','Cashier'),
    ('00000000-0000-4000-a000-000000000004','Suresh Store','stock@example.com','Store keeper'), ('00000000-0000-4000-a000-000000000005','Anita Accounts','accounts@example.com','Accountant'),
    ('00000000-0000-4000-a000-000000000006','Harish HR','hr@example.com','HR'), ('00000000-0000-4000-a000-000000000007','Dinesh Delivery','delivery@example.com','Delivery staff'),
    ('00000000-0000-4000-a000-000000000008','Neel New','new@example.com',null)) v(id, name, email, role)
  loop
    insert into auth.users(id, email, encrypted_password, raw_user_meta_data) values (r.id::uuid, r.email, 'demo1234', jsonb_build_object('full_name', r.name));
    if r.role is not null then update public.profiles set status = 'active', role_id = (select id from public.roles where name = r.role), store_id = s, phone = '90000001' || right(r.id, 2) where id = r.id::uuid; end if;
  end loop;
  -- staff records tied to the sign-ins, so clocking in, leave and payslips work for them
  update public.employees set user_id = '00000000-0000-4000-a000-000000000002' where code = 'EMP-002'; update public.employees set user_id = '00000000-0000-4000-a000-000000000003' where code = 'EMP-003';
  insert into public.employees(code, name, salary, join_date, department_id, designation_id, shift_id, user_id) select 'EMP-00' || v.n, v.name, v.pay, current_date - 100 * v.n, (select id from public.departments where name = 'Stores'), (select id from public.designations where name = 'Store keeper'), (select id from public.shifts limit 1), v.u::uuid from (values (4,'Suresh Store',20000,'00000000-0000-4000-a000-000000000004'), (5,'Dinesh Delivery',17000,'00000000-0000-4000-a000-000000000007')) v(n, name, pay, u);
  update public.employees set name = 'Manoj Manager' where code = 'EMP-002'; update public.employees set name = 'Kavya Cashier' where code = 'EMP-003';
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason) select e2.id, t.id, current_date + 3, current_date + 4, 'Family function' from public.employees e2, lateral (select id from public.leave_types order by name limit 1) t where e2.code = 'EMP-003';
  -- who sold what
  update public.sales set created_by = case when ('x' || left(md5(id::text), 2))::bit(8)::int % 10 < 5 then '00000000-0000-4000-a000-000000000003'::uuid when ('x' || left(md5(id::text), 2))::bit(8)::int % 10 < 8 then '00000000-0000-4000-a000-000000000002'::uuid else adm end;
  -- deliveries for the delivery sign-in
  update public.sales set delivery_status = 'pending', delivery_address = '12 Lake Road' where id in (select id from public.sales where customer_id is not null and status <> 'void' order by created_at desc limit 5);
  update public.sales set delivery_staff_id = '00000000-0000-4000-a000-000000000007', delivery_address = coalesce(delivery_address, '4 Hill Street') where delivery_status <> 'none';
  update public.sales set delivery_status = 'shipped' where id in (select id from public.sales where delivery_status = 'pending' order by created_at limit 2);
  insert into public.chat_messages(sender_id, recipient_id, body) values ('00000000-0000-4000-a000-000000000002', adm, 'Good morning. The new headsets are on the shelf.'), ('00000000-0000-4000-a000-000000000003', adm, 'Can I take Friday off? I have sent a leave request.'), ('00000000-0000-4000-a000-000000000004', null, 'The stock count starts at 6 PM on Friday.');
  update public.settings set shop_enabled = true, show_pricing = true, company_name = 'Test Shop', phone = '9000000000', address = '1 Main Street', loyalty_spend = 100 where id = 1;
  perform set_config('request.jwt.claim.sub', '', true);
  perform public.place_order(jsonb_build_object('name', 'Web Visitor', 'phone', '9000000099', 'address', '5 Garden Street', 'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1)) from (select id from public.products where status = 'active' order by name limit 2) q)));
end $$;
