-- More than 1000 products reach the counter, and a backup puts everything back exactly as it was
reset role; insert into public.products(name, sku, sell_price, tax_id, status) select 'Many ' || g, 'MANY-' || g, 100, (select id from public.taxes where rate = 18), 'active' from generate_series(1, 1100) g;
set role authenticated; select t.login(t.g('admin'));
select t.ok((select jsonb_array_length(public.counter_products((select id from public.warehouses where active limit 1)))) = (select count(*) from public.pos_catalog((select id from public.warehouses where active limit 1))), 'the counter gets every product in one answer');
select t.ok((select count(*) from jsonb_array_elements(public.report('annual', app.today() - 200, app.today())) x) between 7 and 8, 'the year has every month');
select t.ok((select sum((x->>'profit')::numeric) from jsonb_array_elements(public.report('annual', date_trunc('month', app.today())::date, app.today())) x) = (select -sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id join public.accounts a on a.id = l.account_id where a.type in ('income','expense') and e.entry_date >= date_trunc('month', app.today())::date and e.entry_date < (date_trunc('month', app.today()) + interval '1 month')::date), 'the year agrees with the books');
reset role;
select t.ok((select count(*) from unnest(app.backup_tables() || app.private_tables())) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'), 'the backup knows every table');

create function t.prints() returns jsonb language plpgsql security definer as $$ declare x text; h text; o jsonb := '{}'; begin
  foreach x in array app.backup_tables() || app.private_tables() || array['counters'] loop execute format('select md5(coalesce(string_agg(r, '','' order by r), '''')) from (select to_jsonb(z)::text r from %s z) q', case when x = 'counters' then 'app.counters' else format('public.%I', x) end) into h; o := o || jsonb_build_object(x, h); end loop; return o; end $$;
create table t.tok (id uuid default gen_random_uuid(), prints jsonb, parts jsonb, people jsonb, counters jsonb); insert into t.tok default values; grant all on t.tok to authenticated; grant execute on function t.prints() to authenticated;
update t.tok set prints = t.prints();
create function t.send() returns void language plpgsql as $$ declare b jsonb := public.backup_start(); x jsonb; r jsonb; n int; k uuid := (select id from t.tok); parts jsonb := '{}'; begin
  for x in select * from jsonb_array_elements(b->'tables') loop n := 0;
    loop r := public.backup_rows(x->>'name', n, (b->>'at')::timestamptz); perform public.restore_part(k, x->>'name', n, r); n := n + 1; exit when jsonb_array_length(r) < 1000; end loop; parts := parts || jsonb_build_object(x->>'name', n); end loop;
  perform public.restore_part(k, '_counters', 0, b->'counters'); perform public.restore_part(k, '_people', 0, b->'people'); update t.tok set parts = parts_, people = b->'people', counters = b->'counters' from (select parts || '{"_counters":1,"_people":1}' as parts_) z; end $$;

set role authenticated; select t.login(t.g('cashier'));
select t.fails($$select public.backup_start()$$, 'permission', 'a cashier cannot take a backup');
select t.fails($$select public.backup_rows('sales', 0, now())$$, 'permission', 'nor read one list of it');
select t.fails($$select public.restore_part(gen_random_uuid(), 'sales', 0, '[]')$$, 'super admin', 'nor send one back'); select t.login(t.g('manager')); select t.fails($$select public.restore_finish(gen_random_uuid(), '{}')$$, 'super admin', 'an admin who is not the super admin cannot put one back');
select t.login(t.g('admin')); select t.fails($$select public.backup_rows('chat_messages', 0, now())$$, 'no such list', 'private messages are not in it');
select t.send();
-- a lot goes wrong after the backup
reset role; update public.products set name = 'Broken', sell_price = 1; delete from public.testimonials; update public.settings set company_name = 'Somebody else'; insert into public.brands(name) values ('Made after the backup'); update app.counters set last_no = last_no + 50; insert into public.roles(name, permissions) values ('Made later', '{pos.use}');
update public.profiles set role_id = (select id from public.roles where name = 'Made later') where id = t.g('cashier');
set role authenticated; select t.fails(format('select public.restore_finish(%L, %L)', id, parts || '{"sales":99}'), 'Not all of the file', 'half a file changes nothing') from t.tok;
select t.ok((public.restore_finish(id, parts)->>'left_out')::int = 0, 'the backup is back') from t.tok;
reset role;
-- the log has one line more, and nothing else differs
delete from public.activity_log where action = 'restore';
do $$ declare a jsonb := (select prints from t.tok); b jsonb := t.prints(); d text; begin select string_agg(k, ', ') into d from jsonb_object_keys(a) k where a->>k <> b->>k; perform t.ok(d is null, 'every list is exactly as it was' || coalesce(': ' || d, '')); end $$;
select t.books();
select t.ok(not exists (select 1 from pg_trigger where tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace) and tgenabled = 'D') and not exists (select 1 from pg_constraint where not convalidated and connamespace = 'public'::regnamespace) and (select count(*) from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'f') = 3, 'all guards are on again');
select t.ok(not exists (select 1 from app.restore_parts) and not exists (select 1 from app.restore_people), 'nothing of the file stays behind');
-- the next number follows the last one, and the log still writes
insert into public.brands(name) values ('After the restore'); select t.ok(exists (select 1 from public.activity_log where label = 'After the restore'), 'the log goes on');
-- a new project: nobody but the admin has a sign-in there
set role authenticated; select t.send(); update t.tok set people = (select jsonb_agg(case when x->>'id' = t.g('admin')::text then x else x || jsonb_build_object('id', gen_random_uuid(), 'email', 'old-' || (x->>'email')) end) from jsonb_array_elements(people) x);
select public.restore_part(id, '_people', 0, people) from t.tok;
select t.ok((public.restore_finish(id, parts)->>'invited')::int > 0, 'people without a sign-in are invited') from t.tok;
reset role; select t.ok(exists (select 1 from public.invites where email = 'old-cashier@example.com') and (select r.is_super from public.profiles u join public.roles r on r.id = u.role_id where u.id = t.g('admin')) and not exists (select 1 from public.sales where created_by is not null and created_by <> t.g('admin')), 'the admin stays, others get their role when they sign up');
select t.books();
select t.ok((select statement from (select array_to_string(proconfig, ',') statement from pg_proc where proname = 'restore_finish') z) like '%statement_timeout=15min%', 'a big shop has time to come back');
