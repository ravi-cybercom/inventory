import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { rpc, useAction, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money, stamp } from '../lib/format'
import { r2 } from '../lib/pricing'
import { useQueue } from '../lib/offline'
import { Button, Card, Empty, ErrorBox, Field, LinkButton, Modal, Page, Spinner, useSay } from '../components/ui'
import { Resource } from '../components/Resource'

const NOTES = [500, 200, 100, 50, 20, 10, 5, 2, 1]
const PARTS: [string, string][] = [['sales', 'Cash sales'], ['refunds', 'Refunds'], ['expense', 'Expenses'], ['income', 'Other income'], ['other', 'Moved in or out']]
const Line = ({ k, v, strong, tone }: { k: string; v: any; strong?: boolean; tone?: string }) => <div className={`flex justify-between gap-4 ${strong ? 'font-semibold border-t border-line pt-1.5' : ''}`}><dt className={strong ? '' : 'text-dim'}>{k}</dt><dd className={`tabular-nums ${tone ?? ''}`}>{money(v)}</dd></div>
/** How the counted money compares: short, extra, or right */
const gap = (d: number) => d === 0 ? 'The cash is right' : d < 0 ? `${money(-d)} short` : `${money(d)} extra`
const tone = (d: number) => d === 0 ? 'text-good' : 'text-bad'
function Sums({ s }: { s: Row }) { return <dl className="space-y-1.5"><Line k="Cash at the start" v={s.opening} />{PARTS.filter(([k]) => Number(s.parts?.[k])).map(([k, l]) => <Line key={k} k={l} v={s.parts[k]} />)}<Line strong k="Should be in the drawer" v={s.expected} />{s.counted !== undefined && s.counted !== null && <><Line k="Counted" v={s.counted} /><p className={`rounded-lg bg-soft px-3 py-2 text-center text-lg font-semibold ${tone(Number(s.difference))}`}>{gap(Number(s.difference))}</p></>}</dl> }

function Drawer({ t, onDone }: { t: Row; onDone: (r: Row) => void }) {
  const say = useSay(), { settings } = useAuth(), waiting = useQueue().length; const [cash, setCash] = useState(t.last === null ? '' : String(Number(t.last))), [n, setN] = useState<Record<string, string>>({}), [sum, setSum] = useState(''), [note, setNote] = useState('')
  const inr = settings.currency_code === 'INR', byNote = r2(NOTES.reduce((a, k) => a + k * (Number(n[k]) || 0), 0)), counted = sum !== '' ? Number(sum) : byNote, typed = sum !== '' || NOTES.some(k => n[k])
  const open = useAction(() => { if (cash === '') throw new Error('Enter how much cash is in the drawer.'); return rpc('open_till', { p_account: t.account_id, p_amount: Number(cash) }) }, { done: () => say.ok('The cash drawer is open') })
  const close = useAction(() => rpc<Row>('close_till', { p_id: t.open.id, p_counted: counted, p_notes: Object.fromEntries(Object.entries(n).filter(([, v]) => Number(v))), p_note: note }), { done: onDone })
  const ask = async () => { if (await say.ask({ title: `Close with ${money(counted)}?`, text: waiting ? `${waiting} ${waiting === 1 ? 'sale' : 'sales'} made without internet did not reach the shop yet, so that cash would look like extra. It is better to wait until they are sent.` : 'After this the count can no longer be changed.', yes: 'Close the drawer', danger: waiting > 0 })) close.mutate() }
  return <Card title={t.name} actions={<span className={`inline-flex items-center gap-1.5 font-medium ${t.open ? 'text-good' : 'text-dim'}`}>{t.open ? <LockOpen size={15} /> : <Lock size={15} />}{t.open ? 'Open' : 'Closed'}</span>}>
    {!t.open ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); open.mutate() }}><ErrorBox error={open.error} /><Field label="Cash in the drawer now" hint={t.last !== null ? `The last count was ${money(t.last)}.` : 'The change you start the day with.'}>{id => <input id={id} type="number" min={0} step="0.01" inputMode="decimal" className="field" value={cash} onChange={e => setCash(e.target.value)} />}</Field><Button kind="main" type="submit" className="w-full" busy={open.isPending}>Open the drawer</Button></form>
      : <div className="space-y-4"><p className="text-dim">Opened with {money(t.open.opening)} by {t.open.opened_name ?? 'removed user'}, {stamp(t.open.opened_at)}.</p>{t.open.expected !== undefined && <Sums s={t.open} />}
        {!t.open.mine ? <p className="rounded-lg bg-soft p-3">{t.open.opened_name ?? 'Someone else'} opened this drawer and closes it.</p> : <><ErrorBox error={close.error} />
          {inr && <div><p className="font-medium mb-2">Count the notes and coins</p><ul className="grid grid-cols-3 gap-2">{NOTES.map(k => <li key={k}><label className="flex items-center gap-2 rounded-lg border border-line ps-3 overflow-hidden focus-within:border-brand"><span className="w-10 text-dim tabular-nums">₹{k}</span><input aria-label={`How many of ₹${k}`} type="number" min={0} step={1} inputMode="numeric" className="w-full h-10 bg-transparent text-end pe-3 outline-none" placeholder="0" value={n[k] ?? ''} onChange={e => { setN({ ...n, [k]: e.target.value }); setSum('') }} /></label></li>)}</ul></div>}
          <div className="grid sm:grid-cols-2 gap-3"><Field label={inr ? 'Or type the total' : 'Cash counted'}>{id => <input id={id} type="number" min={0} step="0.01" inputMode="decimal" className="field" placeholder={byNote ? String(byNote) : '0'} value={sum} onChange={e => setSum(e.target.value)} />}</Field><Field label="Note">{id => <input id={id} className="field" value={note} maxLength={200} onChange={e => setNote(e.target.value)} />}</Field></div>
          <Button kind="main" className="w-full" disabled={!typed || !(counted >= 0)} busy={close.isPending} onClick={() => void ask()}>Close with {money(counted)}</Button></>}</div>}</Card>
}
export function Till() {
  // the result is kept here, because the drawer starts afresh once it is closed
  const q = useRpc<Row[]>('tills'), [done, setDone] = useState<Row | null>(null)
  return <Page title="Cash drawer" sub="Count the cash when you start and when you stop" actions={<LinkButton to="/cash/history">Earlier counts</LinkButton>}>{done && <Modal title={`Cash count ${done.number}`} onClose={() => setDone(null)} footer={<Button kind="main" onClick={() => setDone(null)}>Done</Button>}><Sums s={done} /></Modal>}{q.error ? <ErrorBox error={q.error} /> : q.isPending ? <Spinner /> : !q.data!.length ? <Card><Empty>There is no cash account yet. Add one under Bank accounts.</Empty></Card> : <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3 items-start">{q.data!.map(t => <Drawer key={`${t.account_id}${t.open?.id ?? ''}`} t={t} onDone={setDone} />)}</div>}</Page>
}
export function TillHistory() {
  const [open, set] = useState<Row | null>(null)
  return <><Resource title="Cash counts" single="cash count" sub="What the drawer should have had, and what was counted" view="v_cash_sessions" search order="closed_at" asc={false} noAdd empty="No cash has been counted yet." actions={<LinkButton kind="main" to="/cash">Cash drawer</LinkButton>} onRow={set} cols={[{ key: 'number', label: 'Number' }, { key: 'closed_at', label: 'Closed', render: r => stamp(r.closed_at) }, { key: 'account_name', label: 'Drawer' }, { key: 'closed_name', label: 'By', render: r => r.closed_name ?? '-' }, { key: 'expected', label: 'Should be', num: true, render: r => money(r.expected) }, { key: 'counted', label: 'Counted', num: true, render: r => money(r.counted) }, { key: 'difference', label: 'Difference', num: true, render: r => <span className={`font-medium ${tone(Number(r.difference))}`}>{Number(r.difference) === 0 ? 'Right' : gap(Number(r.difference))}</span>, csv: r => r.difference }]} />
    {open && <Modal title={`Cash count ${open.number}`} onClose={() => set(null)}><Sums s={open} /><p className="text-dim mt-4">Opened by {open.opened_name ?? 'removed user'}, {stamp(open.opened_at)}. Closed by {open.closed_name ?? 'removed user'}, {stamp(open.closed_at)}.</p>{Object.keys(open.notes_count ?? {}).length > 0 && <p className="mt-2">{Object.entries(open.notes_count).sort((a, b) => Number(b[0]) - Number(a[0])).map(([k, v]) => `₹${k} × ${v}`).join(', ')}</p>}{open.note && <p className="mt-2">{open.note}</p>}</Modal>}</>
}
