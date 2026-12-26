import { PGliteWorker } from '@electric-sql/pglite/worker'
import QRCode from 'qrcode'
import type { Row } from '../lib/api'

/** Answers the site the way Supabase would, from a Postgres that runs inside the browser. Only used for the test shop. */
/** A new tab first reads the array types on its own. This remembers when that is done, because a tab that closes with two requests in line leaves the second one holding the database for good. */
class ShopDb extends PGliteWorker { started?: Promise<void>; begin = () => {}; begun = new Promise<void>(ok => { this.begin = ok }); override async _initArrayTypes(o?: { force?: boolean }) { this.started = super._initArrayTypes(o); this.begin(); return this.started } }
let db: Promise<ShopDb> | undefined
let moved = false; const left = new Set<() => void>()
export const open = () => db ??= (async () => { const d = new ShopDb(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'test-shop' })); d.onLeaderChange(() => { moved = true; left.forEach(f => f()) }); /* not waitReady: that also waits for the database, and for good when it cannot start */ await d.begun; return d })()
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
/** A tab that takes over says so before its database is open, and anything asked until then is lost without a word. So ask something small until it answers. */
const settled = async (d: PGliteWorker) => { while (moved) { moved = false; while (!moved && !await Promise.race([d._cleanupBlob().then(() => true, () => false), pause(250).then(() => false)])); } }

/** A job that was half done when its tab closed wants to tidy up after itself, and waits for an answer nobody gives. So stop waiting for it as soon as another tab takes over. */
const held = <T,>(d: PGliteWorker, f: (d: PGliteWorker) => Promise<T>) => new Promise<T>((ok, no) => { const gone = () => no(new Error('Leader changed')); left.add(gone); f(d).then(ok, no).finally(() => left.delete(gone)) })

/** One job at a time over all tabs. The browser gives the lock back when a tab is closed, so a closed tab can never leave the others waiting.
    When the tab that held the database closes, another one takes over and the job is done again there. */
const alone = <T,>(f: (d: PGliteWorker) => Promise<T>): Promise<T> => { const go = async () => { const d = await open(); await held(d, async () => d.started).catch(() => {}); for (let n = 0; ; n++) try { await settled(d); return await held(d, f) } catch (e: any) { if (n > 5 || !/^Leader changed/.test(e?.message)) throw e; await pause(100) } }; return navigator.locks ? navigator.locks.request('test-shop-work', go) as Promise<T> : go() }

class Fail extends Error { constructor(public status: number, public code: string, message: string) { super(message) } }
const id = (n: string) => `"${n.replace(/"/g, '')}"`
const b64 = (o: any) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
interface Who { sub: string; aal: string; session_id: string }
const who = (h: Headers): Who | null => { try { const p = (h.get('authorization') ?? '').split('.')[1]; const c = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))); return c.sub ? c : null } catch { return null } }
type Run = (q: string, a?: any[]) => Promise<{ rows: any[]; affectedRows?: number }>

/** One request is one transaction, with the rights of the person who asked */
const as = async <T,>(w: Who | null, fn: (q: Run) => Promise<T>): Promise<T> => alone(d => d.transaction(async tx => {
  await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.headers', '{}', true)", [w?.sub ?? '', w ? JSON.stringify({ ...w, role: 'authenticated' }) : ''])
  await tx.exec(`set local role ${w ? 'authenticated' : 'anon'}`)
  return fn((q, a) => tx.query(q, a))
}) as Promise<T>)
const root = async (q: string, a: any[] = []) => (await alone(d => d.query<any>(q, a))).rows

const OPS: Row = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }, SKIP = ['select', 'order', 'limit', 'offset', 'columns', 'on_conflict']
/** Turns the address into a where clause. Values go in as text and the column's own type reads them. */
function where(p: URLSearchParams, args: any[], types: Row) {
  const w: string[] = [], val = (k: string, x: any, list = '') => { args.push(x); return `$${args.length}::text::${types[k] ?? 'text'}${list}` }
  for (const [k, v0] of p) {
    if (SKIP.includes(k)) continue
    let v = v0, not = ''; if (v.startsWith('not.')) { not = 'not '; v = v.slice(4) }
    const i = v.indexOf('.'), op = v.slice(0, i), x = v.slice(i + 1)
    if (op === 'is') w.push(`${not}(${id(k)} is ${x === 'null' ? 'null' : x === 'true' ? 'true' : 'false'})`)
    else if (op === 'in') w.push(`${id(k)} = any(${val(k, `{${x.slice(1, -1)}}`, '[]')})`)
    else if (op === 'ilike') w.push(`${id(k)} ilike ${val(k, x)}`)
    else if (op === 'cs') w.push(`${id(k)} @> ${val(k, x)}`)
    else if (OPS[op]) w.push(`${not}(${id(k)} ${OPS[op]} ${val(k, x)})`)
    else throw new Fail(400, 'PGRST100', `Unknown filter ${op}`)
  }
  return w.length ? ` where ${w.join(' and ')}` : ''
}
const shapes = new Map<string, Promise<Row>>(), calls = new Map<string, Promise<Row | undefined>>()
const shape = (t: string) => { let s = shapes.get(t); if (!s) shapes.set(t, s = root("select attname n, format_type(atttypid, null) t from pg_attribute where attrelid = to_regclass('public.' || quote_ident($1)) and attnum > 0 and not attisdropped", [t]).then(r => Object.fromEntries(r.map(x => [x.n, x.t])))); return s }
interface Out { status: number; body?: any; range?: string }

async function rest(method: string, url: URL, h: Headers, body: string): Promise<Out> {
  const [, , , name, fn] = url.pathname.split('/'), p = url.searchParams, w = who(h)
  if (name === 'rpc') {
    let f$ = calls.get(fn); if (!f$) calls.set(fn, f$ = root("select proargnames n, array(select format_type(t, null) from unnest(proargtypes) with ordinality u(t, o) order by o) t, proretset s, t.typname r from pg_proc p join pg_type t on t.oid = prorettype where pronamespace = 'public'::regnamespace and proname = $1", [fn]).then(r => r[0]))
    const f = await f$; if (!f) throw new Fail(404, 'PGRST202', `Could not find the function ${fn}`)
    const b = JSON.parse(body || '{}'), keys = Object.keys(b), type = (k: string) => f.t[f.n.indexOf(k)]
    const args = keys.map(k => b[k] === null || b[k] === undefined ? null : type(k).endsWith('[]') ? `{${b[k].map((x: any) => JSON.stringify(String(x))).join(',')}}` : typeof b[k] === 'object' ? JSON.stringify(b[k]) : String(b[k]))
    const call = `public.${id(fn)}(${keys.map((k, i) => `${id(k)} => $${i + 1}::text::${type(k)}`).join(', ')})`
    return as(w, async q => { const r = await q(f.s ? `select coalesce(json_agg(x),'[]')::text v from ${call} x` : f.r === 'void' ? `select ${call}` : `select to_json(${call})::text v`, args); return f.r === 'void' ? { status: 204 } : { status: 200, body: r.rows[0].v === null ? null : JSON.parse(r.rows[0].v) } })
  }
  const t = `public.${id(name)}`, types = await shape(name); if (!Object.keys(types).length) throw new Fail(404, 'PGRST205', `Could not find ${name}`)
  return as(w, async q => {
    if (method === 'GET' || method === 'HEAD') {
      const args: any[] = [], cond = where(p, args, types), cols = (p.get('select') ?? '*').split(',').map(x => x === '*' ? '*' : id(x)).join(','), lim = Number(p.get('limit') ?? 1000), off = Number(p.get('offset') ?? 0)
      const ord = p.get('order')?.split(',').map(x => { const [n, ...m] = x.split('.'); return `${id(n)} ${m.includes('desc') ? 'desc' : 'asc'} ${m.includes('nullslast') ? 'nulls last' : ''}` }).join(',')
      const n = (h.get('prefer') ?? '').includes('count=exact') ? Number((await q(`select count(*) n from ${t}${cond}`, args)).rows[0].n) : null
      if (n !== null && off > 0 && off >= n) return { status: 416, body: { code: 'PGRST103', message: 'Requested range not satisfiable' } }
      const rows = JSON.parse((await q(`select coalesce(json_agg(x),'[]')::text v from (select ${cols} from ${t}${cond}${ord ? ` order by ${ord}` : ''} limit ${lim} offset ${off}) x`, args)).rows[0].v)
      return { status: 200, body: rows, range: `${rows.length ? `${off}-${off + rows.length - 1}` : '*'}/${n ?? '*'}` }
    }
    if (method === 'POST') { const b: Row[] = [JSON.parse(body)].flat(), cols = [...new Set(b.flatMap(Object.keys))].map(id).join(','); const up = p.get('on_conflict'), set = cols.split(',').map(c => `${c} = excluded.${c}`).join(','); const r = await q(`insert into ${t} (${cols}) select ${cols} from json_populate_recordset(null::${t}, $1::text::json)${(h.get('prefer') ?? '').includes('merge-duplicates') && up ? ` on conflict (${up.split(',').map(id).join(',')}) do update set ${set}` : ''}`, [JSON.stringify(b)]); return { status: 201, range: `*/${r.affectedRows}` } }
    const args: any[] = []
    if (method === 'PATCH') { const cols = Object.keys(JSON.parse(body)).map(id); args.push(body); const cond = where(p, args, types), r = await q(`update ${t} set ${cols.map(k => `${k} = (select z.${k} from json_populate_record(null::${t}, $1::text::json) z)`).join(', ')}${cond}`, args); return { status: 204, range: `*/${r.affectedRows}` } }
    const cond = where(p, args, types); if (!cond) throw new Fail(400, '21000', 'DELETE requires a WHERE clause')
    return { status: 204, range: `*/${(await q(`delete from ${t}${cond}`, args)).affectedRows}` }
  })
}

const person = async (uid: string) => { const u = (await root('select id, email, raw_user_meta_data m, last_sign_in_at l from auth.users where id = $1', [uid]))[0]; if (!u) return null; const f = await root('select d.id, d.name, m.status from auth.demo_factors d join auth.mfa_factors m on m.id = d.id where d.user_id = $1', [uid]); return { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: u.m ?? {}, created_at: '2026-01-01T00:00:00Z', factors: f.map(x => ({ id: x.id, friendly_name: x.name, factor_type: 'totp', status: x.status, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' })) } }
const session = async (uid: string, aal = 'aal1', sid: string = crypto.randomUUID()) => { const exp = Math.floor(Date.now() / 1000) + 604800; await root('insert into auth.sessions(id, user_id, user_agent) values ($1, $2, $3) on conflict (id) do nothing', [sid, uid, navigator.userAgent]); return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, role: 'authenticated', aal, session_id: sid, exp, amr: [{ method: 'password', timestamp: exp }] })}.demo`, token_type: 'bearer', expires_in: 604800, expires_at: exp, refresh_token: `${uid}.${aal}.${sid}`, user: await person(uid) } }
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
/** The usual 6-digit code of an authenticator app */
async function totp(secret: string, step: number) { let bits = ''; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const raw = Uint8Array.from(bits.match(/.{8}/g)!.map(x => parseInt(x, 2))), msg = new DataView(new ArrayBuffer(8)); msg.setUint32(4, step); const h = new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']), msg.buffer)), o = h[19] & 15; return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0') }

async function auth(method: string, url: URL, h: Headers, body: string): Promise<Out> {
  const p = url.pathname.slice('/auth/v1/'.length), b = body ? JSON.parse(body) : {}, w = who(h), no = (code: string, msg: string): Out => ({ status: 400, body: { code, error_code: code, msg } })
  if (p === 'signup') { if ((await root('select 1 from auth.users where email = lower($1)', [b.email])).length) return no('user_already_exists', 'User already registered'); const u = await root('insert into auth.users(email, encrypted_password, raw_user_meta_data) values (lower($1), $2, $3::text::jsonb) returning id', [b.email, b.password, JSON.stringify(b.data ?? {})]); return { status: 200, body: await session(u[0].id) } }
  if (p === 'token') { if (url.searchParams.get('grant_type') === 'refresh_token') { const [u, a, s] = String(b.refresh_token).split('.'); return await person(u) ? { status: 200, body: await session(u, a, s) } : no('refresh_token_not_found', 'Sign in again.') } const u = (await root('update auth.users set last_sign_in_at = now() where email = lower($1) and encrypted_password = $2 returning id', [b.email, b.password]))[0]; return u ? { status: 200, body: await session(u.id) } : no('invalid_credentials', 'Invalid login credentials') }
  if (p === 'recover') return no('no_mail', 'The test shop sends no mail. Sign in with one of the test users.')
  if (p.startsWith('logout')) { if (w) await root('delete from auth.sessions where id = $1', [w.session_id]); return { status: 204 } }
  if (!w) return { status: 401, body: { msg: 'Sign in first.' } }
  if (p === 'user') { if (method === 'PUT') { if (b.password) await root('update auth.users set encrypted_password = $1 where id = $2', [b.password, w.sub]); if (b.email) await root('update auth.users set email = lower($1) where id = $2', [b.email, w.sub]) } const u = await person(w.sub); return u ? { status: 200, body: u } : { status: 401, body: { msg: 'no user' } } }
  const [, fid, act] = p.split('/')
  if (p === 'factors') { const f = crypto.randomUUID(), secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => B32[x & 31]).join(''), uri = `otpauth://totp/Test%20Shop?secret=${secret}&issuer=Test%20Shop`; await root("insert into auth.mfa_factors(id, user_id, status) values ($1, $2, 'unverified')", [f, w.sub]); await root('insert into auth.demo_factors values ($1, $2, $3, $4)', [f, w.sub, secret, b.friendly_name ?? 'App']); return { status: 200, body: { id: f, type: 'totp', friendly_name: b.friendly_name, totp: { secret, uri, qr_code: await QRCode.toString(uri, { type: 'svg' }) } } } }
  if (act === 'challenge') return { status: 200, body: { id: crypto.randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 } }
  if (act === 'verify') { const s = (await root('select secret from auth.demo_factors where id = $1 and user_id = $2', [fid, w.sub]))[0]?.secret, now = Math.floor(Date.now() / 30000); if (!s || !(await Promise.all([-1, 0, 1].map(k => totp(s, now + k)))).includes(String(b.code))) return no('mfa_verification_failed', 'Invalid TOTP code entered'); await root("update auth.mfa_factors set status = 'verified' where id = $1", [fid]); return { status: 200, body: await session(w.sub, 'aal2', w.session_id) } }
  if (method === 'DELETE') { await root('delete from auth.mfa_factors where id = $1 and user_id = $2', [fid, w.sub]); await root('delete from auth.demo_factors where id = $1', [fid]); return { status: 200, body: { id: fid } } }
  return { status: 204 }
}

/** The fetch that the Supabase client uses in the test shop */
export async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const q = new Request(input, init), url = new URL(q.url), body = await q.text(); let r: Out
  try { r = url.pathname.startsWith('/rest/v1/') ? await rest(q.method, url, q.headers, body) : url.pathname.startsWith('/auth/v1/') ? await auth(q.method, url, q.headers, body) : { status: 404, body: {} } }
  catch (e: any) { r = { status: e.status ?? (e.code === '42501' ? 403 : 400), body: { code: e.code ?? 'XX000', message: e.message, details: e.detail ?? null, hint: null } } }
  return new Response(r.body === undefined || r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.range ? { 'content-range': r.range } : {}) } })
}

const text = (f: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The file could not be read.')); r.readAsDataURL(f) })
/** Pictures are made smaller, because the browser keeps them itself */
async function small(f: Blob) { if (!f.type.startsWith('image/')) return text(f); const b = await (async () => createImageBitmap(f))().catch(() => null); if (!b) return text(f); const k = Math.min(1, 900 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82) }
export const store = {
  async put(bucket: string, path: string, f: Blob, token: string) {
    const lim = (await root('select file_size_limit l, allowed_mime_types m, public p from storage.buckets where id = $1', [bucket]))[0]
    if (lim?.l && f.size > Number(lim.l)) throw new Error('The file is too large.'); if (lim?.m && !lim.m.includes(f.type)) throw new Error('This kind of file is not allowed.')
    const body = lim?.p ? await small(f) : await text(f)
    await as(who(new Headers({ authorization: `Bearer ${token}` })), q => q('insert into storage.objects(bucket_id, name, metadata) values ($1, $2, $3::text::jsonb)', [bucket, path, JSON.stringify({ size: f.size, mimetype: f.type })]))
    await root('insert into storage.kept values ($1, $2, $3) on conflict (key) do update set body = excluded.body', [`${bucket}/${path}`, f.type, body]); return body
  },
  async get(bucket: string, path: string, token: string) { if (!(await as(who(new Headers({ authorization: `Bearer ${token}` })), q => q('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, path]))).rows.length) return null; const r = (await root('select body from storage.kept where key = $1', [`${bucket}/${path}`]))[0]; return r ? URL.createObjectURL(await (await fetch(r.body)).blob()) : null },
  async drop(bucket: string, paths: string[], token: string) { for (const p of paths) { const r = await as(who(new Headers({ authorization: `Bearer ${token}` })), q => q('delete from storage.objects where bucket_id = $1 and name = $2 returning id', [bucket, p])); if (r.rows.length) await root('delete from storage.kept where key = $1', [`${bucket}/${p}`]) } },
}
export const listen = async (f: (m: { table: string; new: Row }) => void) => { const off = await alone(d => d.listen('shop', x => f(JSON.parse(x)))); return () => alone(() => off()) }
export async function reset() { const { fill, wipe } = await import('./shop'); await alone(async d => { await wipe(d as any); await fill(d as any) }) }
/** Waits until everything is kept in the browser, for just before a reload */
export const kept = () => new Promise<void>(ok => { const air = new BroadcastChannel('test-shop-keep'), end = () => { clearTimeout(late); air.close(); ok() }, late = setTimeout(end, 8000); air.onmessage = e => { if (e.data === 'kept') end() }; air.postMessage('keep') })
