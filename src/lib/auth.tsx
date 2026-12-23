import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { rpc, list, type Row } from './api'
import { setFormats } from './format'

export interface Me { id: string; full_name: string; email: string; phone?: string; status: string; role?: string; permissions: string[]; store_id?: string; warehouse_id?: string }
interface Ctx { session: Session | null; loading: boolean; recovering: boolean; endRecovery: () => void; me?: Me; settings: Row; error?: Error | null; can: (...p: string[]) => boolean; signOut: () => Promise<void>; reload: () => void }
const C = createContext<Ctx>(null!)
export const useAuth = () => useContext(C)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovering, setRecovering] = useState(false)
  const qc = useQueryClient()
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((ev, s) => { setSession(s); if (ev === 'PASSWORD_RECOVERY') setRecovering(true); if (ev === 'SIGNED_OUT') qc.clear() })
    return () => data.subscription.unsubscribe()
  }, [qc])
  const uid = session?.user.id
  const me = useQuery({ queryKey: ['me', uid], queryFn: () => rpc<Me | null>('my_access'), enabled: !!uid })
  const active = me.data?.status === 'active'
  const st = useQuery({ queryKey: ['settings', 'app', uid], queryFn: async () => (await list('settings', { size: 1 })).rows[0] ?? {}, enabled: active })
  setFormats(st.data?.currency_code, st.data?.timezone)
  const perms = me.data?.permissions ?? []
  return <C.Provider value={{
    session: session ?? null, recovering, endRecovery: () => setRecovering(false),
    loading: session === undefined || (!!uid && me.isPending) || (active && st.isPending),
    me: me.data ?? undefined, settings: st.data ?? {}, error: me.error ?? st.error,
    can: (...p) => perms.includes('*') || p.some(x => perms.includes(x)),
    signOut: async () => { await supabase.auth.signOut(); qc.clear() }, reload: () => void me.refetch(),
  }}>{children}</C.Provider>
}
