import { createClient } from '@supabase/supabase-js'

/** The test shop: the whole site, with the real database code, inside this browser. It is used until a Supabase project is connected. */
const server = () => import('./server')
type Bind = { kind: string; event: string; table?: string; filter?: string; f: (p: any) => void }
export function demoClient() {
  const c = createClient('https://test-shop.invalid', 'test-shop', { auth: { storageKey: 'test-shop', detectSessionInUrl: false }, global: { fetch: async (a, b) => (await server()).answer(a, b) } })
  const token = async () => (await c.auth.getSession()).data.session?.access_token ?? '', urls = new Map<string, string>()
  const bucket = (b: string) => ({
    upload: async (path: string, f: File) => { try { urls.set(`${b}/${path}`, await (await server()).store.put(b, path, f, await token())); return { data: { path }, error: null } } catch (e) { return { data: null, error: e } } },
    getPublicUrl: (path: string) => ({ data: { publicUrl: urls.get(`${b}/${path}`) ?? '' } }),
    createSignedUrl: async (path: string) => { const u = await (await server()).store.get(b, path, await token()); return u ? { data: { signedUrl: u }, error: null } : { data: null, error: new Error('This file is no longer there.') } },
    remove: async (paths: string[]) => { try { await (await server()).store.drop(b, paths, await token()); return { data: [], error: null } } catch (e) { return { data: null, error: e } } },
  })
  Object.defineProperty(c, 'storage', { value: { from: bucket } })
  // Messages and calls travel between the tabs of this browser
  c.channel = ((name: string) => {
    const binds: Bind[] = [], air = new BroadcastChannel(`test-shop:${name}`); let off: undefined | (() => void), shut = false
    air.onmessage = e => { for (const b of binds) if (b.kind === 'broadcast' && b.event === e.data.event) b.f(e.data) }
    const ch: any = {
      on(kind: string, o: any, f: any) { binds.push({ kind, event: o.event, table: o.table, filter: o.filter, f }); return ch },
      subscribe(f?: (s: string) => void) { if (binds.some(b => b.kind !== 'broadcast')) void server().then(s => s.listen(m => { for (const b of binds) { const [k, v] = b.filter?.split('=eq.') ?? []; if (b.kind !== 'broadcast' && b.table === m.table && (!k || String(m.new[k]) === v)) b.f(m) } })).then(x => { off = x as any; if (shut) off?.() }); setTimeout(() => f?.('SUBSCRIBED')); return ch },
      send: async (m: any) => { if (!shut) air.postMessage(m); return 'ok' }, shut() { shut = true; air.close(); off?.() },
    }
    return ch
  }) as any
  c.removeChannel = (async (ch: any) => { ch.shut(); return 'ok' }) as any
  c.auth.signInWithOAuth = (async () => ({ data: {}, error: new Error('Google sign-in works after you connect Supabase.') })) as any
  return c
}
export const resetDemo = async () => (await server()).reset()
export const keptDemo = async () => (await server()).kept()
