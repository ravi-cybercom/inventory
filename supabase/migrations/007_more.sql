-- Inventory POS: team mail, calls, shop reviews, message templates, client register, dashboards and account safety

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
 ('Invoice','sale','email','Invoice {number} from {shop}', E'Hello {customer},\n\nThank you for shopping with us. Your invoice {number} of {date} is for {total}. Amount due: {due}.\n\n{shop}\n{phone}'),
 ('Invoice','sale','whatsapp',null, E'Hello {customer}, thank you for shopping at {shop}. Invoice {number}: {total}. Due: {due}.'),
 ('Invoice','sale','sms',null, '{shop}: invoice {number} of {date}, total {total}, due {due}. Thank you.'),
 ('Payment reminder','sale','whatsapp',null, E'Hello {customer}, a gentle reminder that {due} is due on invoice {number} of {date}. Thank you, {shop}.'),
 ('Payment reminder','sale','email','Payment reminder for {number}', E'Hello {customer},\n\nThis is a gentle reminder that {due} is due on invoice {number} of {date}.\n\nThank you,\n{shop}'),
 ('Out for delivery','sale','whatsapp',null, E'Hello {customer}, your order {number} from {shop} is on its way.'),
 ('Quotation','quotation','email','Quotation {number} from {shop}', E'Hello {customer},\n\nHere is our quotation {number} for {total}.\n\n{items}\n\n{shop}\n{phone}'),
 ('Quotation','quotation','whatsapp',null, E'Hello {customer}, our quotation {number} is for {total}.\n{items}\n{shop}'),
 ('Purchase order','purchase','email','Purchase order {number} from {shop}', E'Hello {customer},\n\nPlease supply the following:\n\n{items}\n\nOrder {number}, total {total}.\n\n{shop}\n{phone}'),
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
create table public.client_domains (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, domain text not null unique check (domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'), status text not null default 'pending' check (status in ('pending','approved','rejected')), expires_on date, created_at timestamptz not null default now());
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
