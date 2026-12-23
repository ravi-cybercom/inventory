
-- The super admin, menus for roles and people, and order tracking (010). Runs last.
reset role; set role authenticated; select t.login(t.g('admin'));
select t.ok((public.my_access()->>'super')::boolean, 'the first person is the super admin');
select public.set_user(t.g('manager'), (select id from public.roles where name = 'Admin'), 'active', null);
select t.fails($$delete from public.roles where is_super$$, 'cannot be deleted', 'the super admin role stays');
select t.fails($$update public.roles set hidden_menus = '{/sales}' where is_super$$, 'always has full access', 'and never loses a menu');
select t.fails($$insert into public.roles(name, permissions, is_super) values ('Second', '{*}', true)$$, 'only one super admin', 'and there is one');
select public.set_role_menus((select id from public.roles where name = 'Admin'), '{/sales,/finance/accounts,/profile,/menus,/sales}');
select t.ok((select hidden_menus = '{/finance/accounts,/sales}' and permissions = '{*}' from public.roles where name = 'Admin'), 'menus are hidden from admins, except the ones that must stay');
-- an admin
select t.login(t.g('manager'));
select t.ok(public.my_access()->'hidden_menus' = '["/finance/accounts", "/sales"]' and not (public.my_access()->>'super')::boolean, 'an admin gets the hidden menus');
select t.fails($$select public.menu_people()$$, 'super admin', 'an admin cannot open the choices');
select t.fails($$select public.set_role_menus((select id from public.roles where name = 'Admin'), '{}')$$, 'super admin', 'or change them');
select t.fails($$select public.set_user_menus(auth.uid(), '{}', '{/sales}')$$, 'super admin', 'or change their own');
select t.fails($$update public.roles set hidden_menus = '{}' where name = 'Admin'$$, 'super admin', 'or go around the page');
select t.fails($$insert into public.roles(name, permissions) values ('Mine', '{*}')$$, 'super admin', 'or make a role with full access');
select t.fails($$select public.set_user(t.g('manager'), (select id from public.roles where name = 'Manager'), 'active')$$, 'your own role', 'or leave the role');
select t.fails($$select public.set_user(t.g('manager'), (select id from public.roles where is_super), 'active')$$, 'super admin', 'or become the super admin');
select t.fails($$select public.set_user(t.g('admin'), (select id from public.roles where name = 'Cashier'), 'active')$$, 'super admin', 'or take the super admin down');
select t.fails($$select public.invite_user('boss@example.com', '', (select id from public.roles where is_super))$$, 'super admin', 'or invite one');
select t.fails($$insert into public.menu_choices(id, shown) values (auth.uid(), '{/sales}')$$, 'denied', 'nobody writes the choices directly');
update public.roles set description = 'Sells at the counter' where name = 'Cashier'; select t.ok((select description from public.roles where name = 'Cashier') = 'Sells at the counter', 'an admin still shapes the ordinary roles');
-- one person differs from the role
select t.login(t.g('admin')); select public.set_user_menus(t.g('manager'), '{/pos}', '{/sales}');
select t.login(t.g('manager')); select t.ok(public.my_access()->'hidden_menus' = '["/finance/accounts", "/pos"]', 'a person can see more or less than the role');
select t.login(t.g('admin')); select public.set_user_menus(t.g('manager'), '{}', '{}'); select t.ok((select count(*) from public.menu_choices) = 0, 'and go back to the role');
select public.set_role_menus((select id from public.roles where name = 'Cashier'), '{/apps/mail}', '{products.view}');
select t.ok((select permissions @> '{pos.use,products.view}' and cardinality(permissions) = 2 from public.roles where name = 'Cashier'), 'showing a menu can also give the right to open it');
select t.fails($$select public.set_role_menus((select id from public.roles where name = 'Cashier'), '{}', '{*}')$$, 'Unknown permission', 'but never everything');
select t.fails(format('select public.set_user(%L, (select id from public.roles where name = ''Admin''), ''active'')', t.g('admin')), 'at least one active super admin', 'the last super admin stays');
-- a visitor follows an order
reset role; insert into public.online_orders(number, name, phone, address, items, total) values ('WEB-T1', 'Tara', '+91 98765 43210', 'Some street', '[{"name":"Lamp","qty":1,"total":250}]', 250);
set role anon; select t.login(null);
select t.ok(public.track_order('web-t1', '9876543210')->>'state' = 'new', 'a visitor sees where the order is');
select t.ok(public.track_order('WEB-T1', '9876543211') is null and public.track_order('WEB-T1', '') is null, 'only with the right phone number');
select t.fails('select public.menu_people()', 'permission denied', 'visitors cannot reach the menus');
reset role; delete from public.online_orders where number = 'WEB-T1';
