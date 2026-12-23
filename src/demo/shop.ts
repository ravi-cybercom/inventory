import shim from '../../scripts/local-shim.sql?raw'
import sample from '../../supabase/sample-data.sql?raw'
import people from './people.sql?raw'
import pictures from './pictures.json'
const parts = import.meta.glob<string>('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true })
interface Db { exec: (q: string) => Promise<any>; query: <T>(q: string, a?: any[]) => Promise<{ rows: T[] }> }

/** The same database files that go into Supabase, plus a few stand-ins for what Supabase itself brings. */
const all = [shim, ...Object.keys(parts).sort().map(k => parts[k])]
const more = `
create table storage.kept (key text primary key, kind text, body text);
create table auth.demo_factors (id uuid primary key, user_id uuid, secret text, name text);
create function public.demo_tell() returns trigger language plpgsql security definer as $$ begin perform pg_notify('shop', json_build_object('table', tg_table_name, 'new', case when tg_table_name = 'calls' then row_to_json(new) else '{}'::json end)::text); return null; end $$;
create trigger tell after insert on public.chat_messages for each row execute function public.demo_tell();
create trigger tell after insert on public.mail_boxes for each row execute function public.demo_tell();
create trigger tell after insert on public.calls for each row execute function public.demo_tell();
insert into auth.users(id, email, encrypted_password, raw_user_meta_data) values ('00000000-0000-4000-a000-000000000001', 'admin@example.com', 'demo1234', '{"full_name":"Asha Admin"}');`
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
export const VERSION = hash([...all, more, sample, people, JSON.stringify(pictures)].join())

/** Makes the test shop from nothing, with sales up to today. */
export async function fill(db: Db) {
  // Pictures stay in the browser as data, so the test shop also accepts those as picture addresses
  const sql = all.map(x => x.replaceAll("'^https?://[^ \"<>]+$'", () => "'^(https?://[^ \"<>]+|data:image/[a-z+]+;base64,[A-Za-z0-9+/=]+)$'"))
  await db.exec(['begin', ...sql, more, sample, people, ...Object.entries(pictures).map(([n, p]) => `update public.products set image_url = '${p[0]}', images = '{${p.slice(1).map(x => `"${x}"`).join(',')}}' where name = '${n}'`), `comment on schema public is '${VERSION}'`, FILES, 'commit'].join(';\n'))
}
export async function ready(db: Db) {
  const r = await db.query<{ v: string | null }>("select obj_description('public'::regnamespace) v")
  if (r.rows[0]?.v !== VERSION) await wipe(db).then(() => fill(db))
  // Not part of VERSION, so a test shop that is already filled gets this without starting again
  await db.exec(FILES)
}
const FILES = 'grant usage on schema storage to anon, authenticated; grant select on storage.objects to anon; grant select, insert, update, delete on storage.objects to authenticated'
export async function wipe(db: Db) { await db.exec('rollback; reset role; drop schema if exists public, app, auth, storage cascade; create schema public; grant usage on schema public to public;') }
