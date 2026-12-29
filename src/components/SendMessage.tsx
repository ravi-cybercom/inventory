import { useEffect, useState } from 'react'
import { Mail, MessageCircle, MessageSquareText, Send } from 'lucide-react'
import { useAll, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Button, Empty, Field, LinkButton, Modal, Select, cx } from './ui'

/** Phone in the form WhatsApp wants: country code first, digits only */
export const waPhone = (p: string, currency = 'INR') => { const d = p.replace(/\D/g, ''); if (p.trim().startsWith('+')) return d; if (d.startsWith('00')) return d.slice(2); const x = d.replace(/^0+/, ''); return x.length === 10 && currency === 'INR' ? `91${x}` : x }
export const fill = (t: string, v: Row) => t.replace(/\{(\w+)\}/g, (all, k) => v[k] === undefined || v[k] === null ? (k in v ? '' : all) : String(v[k]))
const WAYS = [['whatsapp', 'WhatsApp', MessageCircle], ['email', 'Mail', Mail], ['sms', 'Text message', MessageSquareText]] as const

/** Shows the ready words, lets the person change them, then opens their own app to send. */
export function SendMessage({ about, values, phone, email, onClose, words, text, onSent }: { words?: string; text?: string; onSent?: () => void; about: 'sale' | 'quotation' | 'customer' | 'purchase'; values: Row; phone?: string | null; email?: string | null; onClose: () => void }) {
  const { settings: s, can } = useAuth(); const all = useAll('message_templates', { filters: [['about', 'eq', about], ['active', 'eq', true]], order: 'name' }); const [way, setWay] = useState<'whatsapp' | 'email' | 'sms'>(phone || !email ? 'whatsapp' : 'email'), [pick, setPick] = useState(''), [v, set] = useState({ to: '', subject: '', body: '' })
  const mine = (all.data ?? []).filter(t => t.channel === way), own = about === 'customer' /* nobody gets a birthday wish by accident */, t = mine.find(x => pick ? x.id === pick : x.name === words) ?? (own ? undefined : mine[0])
  useEffect(() => { const x = { shop: s.company_name, phone: s.phone ?? '', ...values }; set({ to: (way === 'email' ? email : phone) ?? '', subject: t ? fill(t.subject ?? '', x) : '', body: t ? fill(t.body, x).trim() : text ?? '' }) /* eslint-disable-next-line */ }, [t?.id, way])
  const href = way === 'whatsapp' ? `https://wa.me/${waPhone(v.to, s.currency_code)}?text=${encodeURIComponent(v.body)}` : way === 'sms' ? `sms:${v.to.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(v.body)}` : `mailto:${v.to.trim()}?subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(v.body)}`
  const ok = v.body.trim() && (way === 'email' ? /\S+@\S+/.test(v.to) : v.to.replace(/\D/g, '').length >= 6)
  return <Modal title="Send a message" onClose={onClose} footer={ok ? <a className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-brand text-brand-ink font-medium" href={href} target={way === 'whatsapp' ? '_blank' : undefined} rel="noreferrer" onClick={() => { onSent?.(); setTimeout(onClose, 300) }}><Send size={16} />Open {WAYS.find(w => w[0] === way)![1]}</a> : <Button kind="main" disabled><Send size={16} />Open {WAYS.find(w => w[0] === way)![1]}</Button>}>
    <div className="space-y-4"><div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Send by">{WAYS.map(([k, l, I]) => <button key={k} role="radio" aria-checked={way === k} onClick={() => { setWay(k); setPick('') }} className={cx('rounded-lg border py-2.5 grid justify-items-center gap-1', way === k ? 'border-brand bg-brand-soft text-brand font-medium' : 'border-line hover:bg-soft')}><I size={18} />{l}</button>)}</div>
      {all.data && !mine.length && <Empty>No ready words for this yet. Write your own below{can('settings.manage') ? ', or add some in Message texts' : ''}.</Empty>}
      {mine.length > (own ? 0 : 1) && <Field label="Words">{id => <Select id={id} value={t?.id ?? ''} onChange={setPick} options={[...own && !words ? [{ value: '', label: 'My own words' }] : [], ...mine.map(x => ({ value: x.id, label: x.name }))]} />}</Field>}
      <Field label={way === 'email' ? 'Mail address' : 'Phone'}>{id => <input id={id} className="field" type={way === 'email' ? 'email' : 'tel'} value={v.to} onChange={e => set({ ...v, to: e.target.value })} />}</Field>
      {way === 'email' && <Field label="Subject">{id => <input id={id} className="field" value={v.subject} onChange={e => set({ ...v, subject: e.target.value })} />}</Field>}
      <Field label="Message">{id => <textarea id={id} rows={7} className="field" value={v.body} onChange={e => set({ ...v, body: e.target.value })} />}</Field>
      <div className="flex items-center justify-between gap-2"><p className="text-dim">Your own app opens with this ready. Nothing is sent until you press send there.</p>{can('settings.manage') && <LinkButton small to="/messages">Edit the ready words</LinkButton>}</div></div></Modal>
}
