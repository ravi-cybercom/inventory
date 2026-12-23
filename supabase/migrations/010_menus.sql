-- Inventory POS: a super admin who decides which menus every role and person sees, order tracking for website visitors, and faster lists.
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
declare o public.online_orders; s public.sales; d text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
begin
  if not app.gate() then return null; end if;
  select * into o from public.online_orders where number = upper(btrim(p_number)) and length(d) >= 6 and right(regexp_replace(phone, '\D', '', 'g'), 10) = d;
  if not found then return null; end if;
  select * into s from public.sales where id = o.sale_id;
  return jsonb_build_object('number', o.number, 'placed', o.created_at, 'total', o.total, 'delivery', o.delivery_name,
    'state', case when o.status = 'rejected' or s.status = 'void' then 'cancelled' when s.id is null then 'new' when s.delivery_status in ('packed', 'shipped', 'delivered') then s.delivery_status else 'accepted' end,
    'ships', s.id is null or s.delivery_status <> 'none', 'courier', s.courier, 'tracking_no', s.tracking_no, 'paid', s.id is not null and s.total - s.returned - s.paid <= 0,
    'items', (select jsonb_agg(jsonb_build_object('name', x->>'name', 'qty', x->'qty', 'total', x->'total')) from jsonb_array_elements(o.items) x));
end $$;

-- "today" is the shop's day, not the one in London: right after midnight a post of today shows and a discount of today runs
alter table public.discounts alter column starts_on set default app.today();
alter table public.coupons alter column starts_on set default app.today();
drop policy "public" on public.blog_posts;
create policy "public" on public.blog_posts for select to anon using (status = 'published' and coalesce(published_on, app.today()) <= app.today());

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
grant execute on function app.today() to anon;
