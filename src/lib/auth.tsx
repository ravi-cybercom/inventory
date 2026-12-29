import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { rpc, list, useRpc, type Row } from './api'
import { setFormats } from './format'
import { loadLang } from './i18n'
import { look } from './look'
import { forget, recall, remember, useOffline } from './offline'
import { isHidden, mayOpen, SUPER } from './menus'

export interface Me { id: string; full_name: string; email: string; phone?: string; status: string; role?: string; permissions: string[]; store_id?: string; warehouse_id?: string; avatar_url?: string; prefs?: Row; super?: boolean; hidden_menus?: string[] }
interface Ctx { session: Session | null; loading: boolean; recovering: boolean; endRecovery: () => void; me?: Me; settings: Row; info: Row; error?: Error | null; can: (...p: string[]) => boolean; sees: (path: string) => boolean; opens: (path: string) => boolean; signOut: () => Promise<void>; reload: () => void; needCode: boolean; closed: boolean; locked: boolean; lock: (on: boolean) => void }
const C = createContext<Ctx>(null!)
export const useAuth = () => useContext(C)
const NONE: string[] = [], EMPTY: Row = {}
/** A sign-in that ran out can only be renewed with internet. Until then the one on this device stays good for the sales screen; the server checks it again for everything it does. */
const onDevice = (): Session | null => { if (navigator.onLine !== false) return null; try { const s = JSON.parse(localStorage.getItem((supabase.auth as any).storageKey) ?? 'null'); return s?.access_token && s.user ? s : null } catch { return null } }
const kept = () => { try { return sessionStorage.getItem('locked') === '1' } catch { return false } }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovering, setRecovering] = useState(false), [locked, setLocked] = useState(kept)
  const qc = useQueryClient()
  const lock = useCallback((on: boolean) => { try { on ? sessionStorage.setItem('locked', '1') : sessionStorage.removeItem('locked') } catch { /* private window */ } setLocked(on) }, [])
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session ?? onDevice()))
    const { data } = supabase.auth.onAuthStateChange((ev, s) => { setSession(s ?? (ev === 'INITIAL_SESSION' ? onDevice() : null)); if (ev === 'PASSWORD_RECOVERY') setRecovering(true); if (ev === 'SIGNED_OUT') { qc.clear(); lock(false); void forget() } })
    return () => data.subscription.unsubscribe()
  }, [qc, lock])
  const off = useOffline(); useEffect(() => remember(qc), [qc]); useEffect(() => { if (off) void recall(qc) }, [off, qc])
  const uid = session?.user.id
  const info = useRpc<Row>('site_info')
  // Two-step sign-in: the database refuses everything until the code is given, so ask for it first
  const level = useQuery({ queryKey: ['level', uid, session?.access_token], placeholderData: (old: any, q: any) => q?.queryKey[1] === uid ? old : undefined, queryFn: async () => (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data ?? null, enabled: !!uid })
  const needCode = level.data?.nextLevel === 'aal2' && level.data.currentLevel !== 'aal2'
  const me = useQuery({ queryKey: ['me', uid], queryFn: () => rpc<Me | null>('my_access'), enabled: !!uid, refetchInterval: 60000 })
  const active = me.data?.status === 'active', perms = me.data?.permissions ?? NONE, hidden = me.data?.hidden_menus ?? NONE, isSuper = !!me.data?.super
  const closed = !!info.data?.maintenance && !perms.includes('*')
  const st = useQuery({ queryKey: ['settings', 'app', uid], queryFn: async () => (await list('settings', { size: 1 })).rows[0] ?? {}, enabled: active && !closed })
  const s = st.data ?? info.data ?? {}
  setFormats(s.currency_code, s.timezone, s.date_format, s.time_format)
  const first = info.data?.language; useEffect(() => { if (first && first !== 'en' && !look().lang) void loadLang(first) }, [first])
  // Locks the screen after a quiet while, when the shop wants that
  const quiet = Number(st.data?.idle_minutes ?? 0)
  useEffect(() => {
    if (!quiet || !uid || locked) return; let last = Date.now(); const on = () => { last = Date.now() }, ev = ['pointerdown', 'keydown', 'pointermove', 'touchstart'] as const
    ev.forEach(e => addEventListener(e, on, { passive: true })); const id = setInterval(() => { if (Date.now() - last > quiet * 60000) lock(true) }, 5000)
    return () => { clearInterval(id); ev.forEach(e => removeEventListener(e, on)) }
  }, [quiet, uid, locked, lock])
  const can = useCallback((...p: string[]) => p.some(x => x === SUPER ? isSuper : perms.includes('*') || perms.includes(x)), [perms, isSuper]), sees = useCallback((path: string) => !isHidden(path, hidden), [hidden]), opens = useCallback((path: string) => mayOpen(path, can, hidden), [can, hidden])
  const endRecovery = useCallback(() => setRecovering(false), []), signOut = useCallback(async () => { await supabase.auth.signOut(); qc.clear() }, [qc]), reload = useCallback(() => { void qc.invalidateQueries() }, [qc])
  const loading = session === undefined || (!!uid && (me.isPending || level.isPending || info.isPending)) || (active && !closed && st.isPending)
  const value = useMemo<Ctx>(() => ({ session: session ?? null, recovering, endRecovery, loading, me: me.data ?? undefined, settings: st.data ?? EMPTY, info: info.data ?? EMPTY, error: (me.data ? null : me.error) ?? (st.data ? null : st.error), needCode, closed, locked: locked && !!uid, lock, can, sees, opens, signOut, reload }),
    [session, recovering, endRecovery, loading, me.data, st.data, info.data, me.error, st.error, needCode, closed, locked, uid, lock, can, sees, opens, signOut, reload])
  return <C.Provider value={value}>{children}</C.Provider>
}
