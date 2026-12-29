import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Database, FlaskConical, Loader2, RotateCcw } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { demo, supabase } from '../lib/supabase'
import { Button, ErrorBox, Select, Thumb, useSay } from '../components/ui'
import { PASSWORD, PEOPLE } from './people'
import { keptDemo, resetDemo } from './client'
import { forget } from '../lib/offline'

/** Waits until the test shop is made. That happens once in each browser. */
export function DemoGate({ children }: { children: ReactNode }) {
  const [state, set] = useState<'wait' | 'ok' | Error>(demo ? 'wait' : 'ok')
  useEffect(() => { if (demo) import('./server').then(s => s.open()).then(() => set('ok'), e => set(e instanceof Error ? e : new Error(String(e)))) }, [])
  if (state === 'ok') return <>{children}</>
  return <div className="min-h-screen grid place-items-center p-6 text-center"><div className="max-w-sm">{state === 'wait' ? <><Loader2 size={34} className="animate-spin text-brand mx-auto mb-4" /><h1 className="text-xl font-semibold">Getting the test shop ready</h1><p className="text-dim mt-1" role="status">Products, sales and people are being made in your browser. The first time takes a little longer.</p></> : <><h1 className="text-xl font-semibold mb-3">The test shop could not start</h1><ErrorBox error={state} /><p className="text-dim my-3">Close other tabs of this site and reload, or use a newer Chrome, Edge, Firefox or Safari.</p><Button kind="main" onClick={() => location.reload()}>Reload</Button></>}</div></div>
}
const useSwitch = () => { const qc = useQueryClient(), say = useSay(); return async (email: string) => { const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD }); if (error) return say.bad(new Error(`${email} has another password now. Start again with fresh data to undo that.`)); qc.clear(); location.hash = '#/' } }

/** The test people on the sign-in page: one press signs you in */
export function TestUsers() {
  const go = useSwitch(), [busy, set] = useState(''); if (!demo) return null
  return <section aria-label="Test users" className="mb-6"><p className="rounded-xl bg-brand-soft p-3 mb-3"><b className="font-semibold">This is a test shop.</b> Press a person to sign in. The password for all of them is <code className="font-semibold">{PASSWORD}</code>.</p>
    <ul className="grid gap-1.5">{PEOPLE.map(([role, name, email, sees]) => <li key={email}><button type="button" disabled={!!busy} onClick={() => { set(email); void go(email).finally(() => set('')) }} className="w-full flex items-center gap-3 rounded-xl border border-line p-2 text-start hover:border-brand hover:bg-soft disabled:opacity-60"><Thumb round name={name} /><span className="min-w-0 flex-1"><span className="block font-medium">{role}</span><span className="block text-xs text-dim truncate">{email} · {sees}</span></span>{busy === email && <Loader2 size={16} className="animate-spin" />}</button></li>)}</ul>
    <p className="text-dim mt-3"><Link className="text-brand" to="/connect">Connect Supabase</Link> when you are done testing.</p></section>
}
/** Reminds people that this is a test, lets them become someone else, and starts again */
export function DemoBar() {
  const { me } = useAuth(), go = useSwitch(), say = useSay(), [busy, set] = useState(false); if (!demo) return null
  const again = async () => { if (!await say.ask({ title: 'Start again with fresh test data?', text: 'Everything you added or changed in the test shop is removed.', yes: 'Start again', danger: true })) return; set(true); try { await resetDemo(); await forget(true); await supabase.auth.signInWithPassword({ email: 'admin@example.com', password: PASSWORD }); await keptDemo(); location.hash = '#/'; location.reload() } catch (e) { say.bad(e); set(false) } }
  return <div role="region" aria-label="Test shop" className="no-print flex items-center gap-2 sm:gap-3 px-4 md:px-6 py-1.5 bg-brand-soft text-ink"><FlaskConical size={16} className="text-brand shrink-0 max-sm:hidden" /><span className="me-auto min-w-0"><b className="font-semibold whitespace-nowrap">Test shop<span className="max-sm:hidden">.</span></b> <span className="hidden sm:inline">Your changes stay in this browser only.</span></span>
    {me && <Select className="w-32! sm:w-44! h-8!" label="Work as" value={PEOPLE.find(p => p[2] === me.email)?.[2]} onChange={e => e && void go(e)} options={PEOPLE.map(p => ({ value: p[2], label: p[0] }))} />}<Button small busy={busy} title="Fresh data" className="max-sm:w-9 max-sm:px-0!" onClick={() => void again()}>{!busy && <RotateCcw size={15} className="sm:hidden" />}<span className="max-sm:sr-only">Fresh data</span></Button><Link className="text-brand font-medium inline-flex items-center justify-center max-sm:h-8 max-sm:w-9 max-sm:rounded-lg max-sm:border max-sm:border-line max-sm:bg-card" title="Connect Supabase" to="/connect"><Database size={15} className="sm:hidden" /><span className="max-sm:sr-only">Connect Supabase</span></Link></div>
}
