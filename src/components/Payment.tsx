import { useState } from 'react'
import { Banknote, CreditCard, Gift, Landmark, Plus, Smartphone, Star, X } from 'lucide-react'
import { useAll, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { r2 } from '../lib/pricing'
import { Button, ErrorBox, Field, Modal, cx } from './ui'

export const useMoneyAccounts = () => useAll('accounts', { filters: [['money_kind', 'notnull', true], ['active', 'eq', true]], order: 'code', columns: 'id,name,money_kind,code' })
const ICON: Record<string, any> = { cash: Banknote, bank: Landmark, card: CreditCard, upi: Smartphone, gift: Gift, points: Star }
/** What a customer can pay with points, when the shop uses them */
export function usePoints(customer?: string | null): { have: number; value: number } | undefined { const { settings: s } = useAuth(); const on = Number(s.loyalty_spend) > 0 && !!customer; const q = useAll('v_customers', { filters: [['id', 'eq', customer]], columns: 'id,points', order: 'id' }, on); return on && q.data?.[0] ? { have: Number(q.data[0].points), value: Number(s.loyalty_value) } : undefined }

export function MethodButtons({ value, onChange, gift, points }: { value: string; onChange: (id: string, kind: string) => void; gift?: boolean; points?: boolean }) {
  const acc = useMoneyAccounts()
  const all = [...(acc.data ?? []).map(a => ({ id: a.id as string, name: a.name as string, kind: a.money_kind as string })), ...(gift ? [{ id: 'gift', name: 'Gift card', kind: 'gift' }] : []), ...(points ? [{ id: 'points', name: 'Points', kind: 'points' }] : [])]
  return <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Payment method">{all.map(a => { const I = ICON[a.kind] ?? Landmark; return <button type="button" key={a.id} role="radio" aria-checked={value === a.id} onClick={() => onChange(a.id, a.kind)} className={cx('rounded-lg border px-2 py-2.5 flex flex-col items-center gap-1', value === a.id ? 'border-brand bg-brand-soft text-brand font-medium' : 'border-line hover:bg-soft')}><I size={18} />{a.name}</button> })}</div>
}

/** Collects one or more payments for an order. */
export function PayModal({ title, total, allowDue, busy, error, onClose, onPay, gift = true, points, yes = 'Complete sale' }: { points?: { have: number; value: number }; title: string; total: number; allowDue: boolean; busy: boolean; error: unknown; gift?: boolean; yes?: string; onClose: () => void; onPay: (p: Row[]) => void }) {
  const [done, setDone] = useState<{ row: Row; label: string; amount: number }[]>([])
  const [m, setM] = useState({ id: '', kind: '' }), [amt, setAmt] = useState(''), [code, setCode] = useState(''), [ref, setRef] = useState(''), [bad, setBad] = useState('')
  const { settings } = useAuth(); const acc = useMoneyAccounts(); const first = acc.data?.find(a => a.id === settings.pos_account_id) ?? acc.data?.[0]; const usedPts = done.filter(d => d.row.points).reduce((a, d) => a + d.amount, 0); const canPts = points ? Math.max(0, Math.floor(points.have) * points.value - usedPts) : 0; const cur = m.id ? m : { id: first?.id ?? '', kind: first?.money_kind ?? '' }
  const left = r2(total - done.reduce((a, b) => a + b.amount, 0)); const entered = amt === '' ? (cur.kind === 'points' ? Math.min(left, r2(canPts)) : left) : Number(amt)
  const change = cur.kind === 'cash' && entered > left ? r2(entered - left) : 0
  const make = (): { row: Row; label: string; amount: number } | null => {
    if (!(entered > 0)) { setBad('Enter an amount.'); return null }
    if (entered > left && cur.kind !== 'cash') { setBad(`Only ${money(left)} is left to pay.`); return null }
    if (cur.kind === 'gift' && !code.trim()) { setBad('Enter the gift card number.'); return null }
    if (cur.kind === 'points' && entered > canPts) { setBad(`Their points cover ${money(canPts)}.`); return null }
    const amount = Math.min(entered, left); setBad('')
    return { amount, label: cur.kind === 'points' ? 'Points' : cur.kind === 'gift' ? `Gift card ${code.toUpperCase()}` : acc.data?.find(a => a.id === cur.id)?.name ?? '', row: { ...(cur.kind === 'points' ? { points: true } : cur.kind === 'gift' ? { gift_card_code: code.trim() } : { account_id: cur.id }), amount, settle: amount === left, reference: ref } }
  }
  const finish = () => { if (left <= 0) return onPay(done.map(d => d.row)); const x = make(); if (!x) return; if (x.amount < left && !allowDue) return setBad(`${money(r2(left - x.amount))} is still to pay. Add another payment, or choose a customer to sell on credit.`); onPay([...done, x].map(d => d.row)) }
  return <Modal title={title} onClose={onClose} footer={<>{allowDue && <Button disabled={busy} onClick={() => onPay(done.map(d => d.row))}>{done.length ? 'Keep the rest as due' : 'Pay later'}</Button>}<Button kind="main" busy={busy} disabled={!acc.data} onClick={finish}>{yes}</Button></>}>
    <div className="space-y-4"><ErrorBox error={bad || error} />
      <div className="flex justify-between items-baseline"><span className="text-dim">{done.length ? 'Left to pay' : 'To pay'}</span><span className="text-3xl font-semibold tabular-nums">{money(left)}</span></div>
      {done.map((d, i) => <div key={i} className="flex items-center gap-2 rounded-lg bg-soft px-3 py-2"><span className="me-auto">{d.label}</span><span className="tabular-nums">{money(d.amount)}</span><button aria-label={`Remove ${d.label}`} onClick={() => setDone(done.filter((_, j) => j !== i).map(y => ({ ...y, row: { ...y.row, settle: false } })))}><X size={16} /></button></div>)}
      {left > 0 && <><MethodButtons gift={gift} points={canPts > 0} value={cur.id} onChange={(id, kind) => { setM({ id, kind }); setBad('') }} />
        {cur.kind === 'points' && points && <p className="text-dim">{points.have} points, worth {money(points.have * points.value)}.</p>}
        {cur.kind === 'gift' && <Field label="Gift card number" required>{id => <input id={id} className="field uppercase" value={code} onChange={e => setCode(e.target.value)} />}</Field>}
        <div className="grid grid-cols-2 gap-3"><Field label={cur.kind === 'cash' ? 'Cash received' : 'Amount'}>{id => <input id={id} type="number" inputMode="decimal" min={0} step="0.01" className="field" placeholder={String(left)} value={amt} onChange={e => setAmt(e.target.value)} onKeyDown={e => e.key === 'Enter' && finish()} />}</Field>
          <Field label="Reference">{id => <input id={id} className="field" placeholder="Optional" value={ref} onChange={e => setRef(e.target.value)} />}</Field></div>
        {change > 0 && <p className="flex justify-between rounded-lg bg-good-soft text-good px-3 py-2 font-medium"><span>Change to give</span><span>{money(change)}</span></p>}
        {entered > 0 && entered < left && <Button small onClick={() => { const x = make(); if (x) { setDone([...done, x]); setAmt(''); setCode(''); setRef('') } }}><Plus size={14} />Add this and split the rest</Button>}</>}
    </div></Modal>
}
