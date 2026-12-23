-- Inventory POS: team apps, website content and online orders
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
