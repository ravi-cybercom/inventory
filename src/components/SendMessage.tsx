import { useEffect, useState } from 'react'
import { FileDown, FileText, Mail, MessageCircle, MessageSquareText, Send, Share2 } from 'lucide-react'
import { useAll, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { saveFile } from '../lib/csv'
import { Button, Empty, ErrorBox, Field, LinkButton, Modal, Select, cx } from './ui'

/** Phone in the form WhatsApp wants: country code first, digits only */
export const waPhone = (p: string, currency = 'INR') => { const d = p.replace(/\D/g, ''); if (p.trim().startsWith('+')) return d; if (d.startsWith('00')) return d.slice(2); const x = d.replace(/^0+/, ''); return x.length === 10 && currency === 'INR' ? `91${x}` : x }
export const fill = (t: string, v: Row) => t.replace(/\{(\w+)\}/g, (all, k) => v[k] === undefined || v[k] === null ? (k in v ? '' : all) : String(v[k]))
const WAYS = [['whatsapp', 'WhatsApp', MessageCircle], ['email', 'Mail', Mail], ['sms', 'Text message', MessageSquareText]] as const

/** A phone hands a file straight to WhatsApp. A computer cannot, so there the file is saved for the person to attach. */
const sharesFiles = (f: File) => { try { return !!globalThis.matchMedia?.('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [f] }) } catch { return false } }
/** An iPhone drops the file when words come with it */
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Shows the ready words, lets the person change them, then opens their own app to send. */
export function SendMessage({ about, values, phone, email, onClose, words, text, onSent, pdf }: { pdf?: () => Promise<File>; words?: string; text?: string; onSent?: () => void; about: 'sale' | 'quotation' | 'customer' | 'purchase'; values: Row; phone?: string | null; email?: string | null; onClose: () => void }) {
  const { settings: s, can } = useAuth(); const all = useAll('message_templates', { filters: [['about', 'eq', about], ['active', 'eq', true]], order: 'name' }); const [way, setWay] = useState<'whatsapp' | 'email' | 'sms'>(phone || !email ? 'whatsapp' : 'email'), [pick, setPick] = useState(''), [v, set] = useState({ to: '', subject: '', body: '' })
  const mine = (all.data ?? []).filter(t => t.channel === way), own = about === 'customer' /* nobody gets a birthday wish by accident */, t = mine.find(x => pick ? x.id === pick : x.name === words) ?? (own ? undefined : mine[0])
  useEffect(() => { const x = { shop: s.company_name, phone: s.phone ?? '', ...values }; set({ to: (way === 'email' ? email : phone) ?? '', subject: t ? fill(t.subject ?? '', x) : '', body: t ? fill(t.body, x).trim() : text ?? '' }) /* eslint-disable-next-line */ }, [t?.id, way])
  // The PDF is made as soon as this opens, because a phone only shares a file right after a press
  const [file, setFile] = useState<File | null>(null), [bad, setBad] = useState<unknown>(null), [withPdf, setWithPdf] = useState(!!pdf); useEffect(() => { let on = true; if (pdf) pdf().then(f => { if (on) setFile(f) }, () => { if (on) { setBad('The PDF could not be made. You can still send the words.'); setWithPdf(false) } }); return () => { on = false } /* eslint-disable-next-line */ }, [])
  const share = withPdf && !!file && sharesFiles(file), wait = withPdf && !file, app = WAYS.find(w => w[0] === way)![1]
  const shareIt = async () => { setBad(null); try { await navigator.share({ files: [file!], ...(!apple() && v.body.trim() && { text: v.body }) }); onSent?.(); onClose() } catch (e: any) { if (e?.name !== 'AbortError') setBad('This phone could not share the file. Press Download, then attach it in the chat.') } }
  const href = way === 'whatsapp' ? `https://wa.me/${waPhone(v.to, s.currency_code)}?text=${encodeURIComponent(v.body)}` : way === 'sms' ? `sms:${v.to.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(v.body)}` : `mailto:${v.to.trim()}?subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(v.body)}`
  const ok = v.body.trim() && (way === 'email' ? /\S+@\S+/.test(v.to) : v.to.replace(/\D/g, '').length >= 6)
  const go = <><Send size={16} />{withPdf ? `Save the PDF and open ${app}` : `Open ${app}`}</>
  return <Modal title="Send a message" onClose={onClose} footer={share ? <Button kind="main" onClick={shareIt}><Share2 size={16} />Share the PDF</Button> : ok && !wait ? <a className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-brand text-brand-ink font-medium" href={href} target={way === 'whatsapp' ? '_blank' : undefined} rel="noreferrer" onClick={() => { if (withPdf) saveFile(file!); onSent?.(); setTimeout(onClose, 300) }}>{go}</a> : <Button kind="main" disabled busy={wait}>{go}</Button>}>
    <div className="space-y-4"><ErrorBox error={bad} />{pdf && <div className="rounded-lg border border-line p-3 flex flex-wrap items-center gap-x-3 gap-y-2"><label className="flex items-center gap-2 font-medium me-auto"><input type="checkbox" checked={withPdf} onChange={e => setWithPdf(e.target.checked)} />Send the bill as a PDF</label>{file ? <Button small onClick={() => saveFile(file)}><FileDown size={14} />Download</Button> : withPdf && <span className="text-dim">Making the PDF</span>}{withPdf && file && <p className="w-full text-dim flex gap-2"><FileText size={16} className="shrink-0 mt-0.5" /><span>{share ? `${file.name} goes along. Your phone asks where to send it: choose WhatsApp, then ${values.customer && values.customer !== 'there' ? values.customer : 'the customer'}${phone ? ` (${phone})` : ''}.${apple() ? ' An iPhone sends the PDF without the words.' : ''}` : `The button below saves ${file.name} on this device and opens ${app}. Attach the file there, because a website cannot do that for you.`}</span></p>}</div>}
      {!share && <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Send by">{WAYS.map(([k, l, I]) => <button key={k} role="radio" aria-checked={way === k} onClick={() => { setWay(k); setPick('') }} className={cx('rounded-lg border py-2.5 grid justify-items-center gap-1', way === k ? 'border-brand bg-brand-soft text-brand font-medium' : 'border-line hover:bg-soft')}><I size={18} />{l}</button>)}</div>}
      {!(share && apple()) && <>{all.data && !mine.length && <Empty>No ready words for this yet. Write your own below{can('settings.manage') ? ', or add some in Message texts' : ''}.</Empty>}
      {mine.length > (own ? 0 : 1) && <Field label="Words">{id => <Select id={id} value={t?.id ?? ''} onChange={setPick} options={[...own && !words ? [{ value: '', label: 'My own words' }] : [], ...mine.map(x => ({ value: x.id, label: x.name }))]} />}</Field>}
      {!share && <Field label={way === 'email' ? 'Mail address' : 'Phone'}>{id => <input id={id} className="field" type={way === 'email' ? 'email' : 'tel'} value={v.to} onChange={e => set({ ...v, to: e.target.value })} />}</Field>}
      {way === 'email' && !share && <Field label="Subject">{id => <input id={id} className="field" value={v.subject} onChange={e => set({ ...v, subject: e.target.value })} />}</Field>}
      <Field label="Message">{id => <textarea id={id} rows={7} className="field" value={v.body} onChange={e => set({ ...v, body: e.target.value })} />}</Field></>}
      <div className="flex items-center justify-between gap-2"><p className="text-dim">Your own app opens with this ready. Nothing is sent until you press send there.</p>{can('settings.manage') && <LinkButton small to="/messages">Edit the ready words</LinkButton>}</div></div></Modal>
}
