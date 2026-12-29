import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Info } from 'lucide-react'
import { useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { download } from '../lib/csv'
import { date, money, month, qty, today } from '../lib/format'
import { gstr1, type Problem } from '../lib/gstr1'
import { Button, Card, Empty, ErrorBox, Go, LinkButton, Page, Select, Spinner, Table, Tabs, type Col } from '../components/ui'
import { safeGet, safeSet } from '../components/Layout'

const pad = (n: number) => String(n).padStart(2, '0'), end = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`, short = (y: number, m: number) => month(`${y}-${pad(m)}`).slice(0, 3)
/** The months, or the quarters of three months, that can be filed. The first one is the one that is still going. */
export function periods(every: 1 | 3, now = today()) {
  let [y, m] = now.split('-').map(Number); if (every === 3) m = Math.ceil(m / 3) * 3
  return Array.from({ length: every === 3 ? 8 : 18 }, () => { const from = `${y}-${pad(m - every + 1)}-01`, to = end(y, m), label = every === 3 ? `${short(y, m - 2)} to ${short(y, m)} ${y}` : month(`${y}-${pad(m)}`); m -= every; if (m < 1) { m += 12; y-- } return { value: `${from}_${to}`, label } })
}
const total = (k: string) => (rows: Row[]) => money(rows.reduce((a, r) => a + Number(r[k]), 0)), sum = (key: string, label: string): Col => ({ key, label, num: true, render: r => money(r[key]), total: total(key) })
const TABLES: Col[] = [{ key: 'name', label: 'What' }, { key: 'table', label: 'Table on the portal' }, { key: 'count', label: 'Papers', num: true, render: r => r.count ?? '-' }, sum('taxable', 'Taxable value'), sum('igst', 'IGST'), sum('cgst', 'CGST'), sum('sgst', 'SGST')]
const CODES: Col[] = [{ key: 'hsn_sc', label: 'HSN code' }, { key: 'who', label: 'Sold to' }, { key: 'uqc', label: 'Unit' }, { key: 'qty', label: 'Quantity', num: true, render: r => qty(r.qty) }, { key: 'rt', label: 'Rate', num: true, render: r => `${qty(r.rt)}%` }, sum('txval', 'Taxable value'), sum('iamt', 'IGST'), sum('camt', 'CGST'), sum('samt', 'SGST')]
const NUMBERS: Col[] = [{ key: 'what', label: 'Paper' }, { key: 'from', label: 'First number' }, { key: 'to', label: 'Last number' }, { key: 'totnum', label: 'Made', num: true }, { key: 'cancel', label: 'Void', num: true }, { key: 'net_issue', label: 'Left', num: true }]
const STEPS = ['Sign in on the GST portal and open Returns Dashboard.', 'Choose the year and the period, and press Prepare Offline under GSTR-1.', 'Upload the file you downloaded here. The portal takes some minutes to read it.', 'Open GSTR-1 there, compare it with the figures on this page, and file it.']

function Point({ p, bad }: { p: Problem; bad?: boolean }) {
  const [all, setAll] = useState(false), names = p.names ?? [], I = bad ? AlertTriangle : Info
  return <li className="flex gap-3"><I size={18} className={`shrink-0 mt-0.5 ${bad ? 'text-bad' : 'text-warn'}`} /><div className="min-w-0 space-y-1.5"><p>{p.text}</p>
    {names.length > 0 && <ul className="flex flex-wrap gap-x-4 gap-y-1">{names.slice(0, all ? undefined : 8).map((n, i) => <li key={i}>{n.to ? <Go to={n.to} className="text-brand hover:underline">{n.text}</Go> : n.text}</li>)}{names.length > 8 && !all && <li><button className="text-brand hover:underline" onClick={() => setAll(true)}>Show {names.length - 8} more</button></li>}</ul>}
    {p.to && <LinkButton small to={p.to}>{p.link}</LinkButton>}</div></li>
}
/** The sales return of a month or three, as the file that the GST portal takes */
export function Gstr1File() {
  const { settings: s } = useAuth(), [every, setEvery] = useState<1 | 3>(safeGet('gstr1-every') === '3' ? 3 : 1), list = useMemo(() => periods(every), [every]), [picked, setPicked] = useState(''), v = picked || list[1].value, [from, to] = v.split('_'), [tab, setTab] = useState('tables')
  const q = useRpc<Row>('gst_return', { p_from: from, p_to: to }), f = useMemo(() => q.data && gstr1(q.data, s.tax_number ?? '', to), [q.data, s.tax_number, to])
  const look: Problem[] = f ? [...(to >= today() ? [{ text: `These days are not over yet. Download the file again after ${date(to)}.` }] : []), ...f.look] : []
  const rows = !f ? [] : tab === 'tables' ? f.tables.filter(t => t.count || t.taxable || t.igst || t.cgst) : tab === 'codes' ? [...f.hsn.b2b.map(r => ({ ...r, who: 'Businesses' })), ...f.hsn.b2c.map(r => ({ ...r, who: 'Everyone else' }))] : f.issued.flatMap(x => x.docs.map(r => ({ ...r, what: x.doc_num === 1 ? 'Bills' : 'Credit notes' })))
  return <Page title="GSTR-1 file" back="/reports/gst" sub="Your sales, ready to upload on the GST portal" actions={<><Select className="w-40!" label="How often you file" value={String(every)} onChange={x => { setEvery(x === '3' ? 3 : 1); setPicked(''); safeSet('gstr1-every', x) }} options={[{ value: '1', label: 'Every month' }, { value: '3', label: 'Every 3 months' }]} /><Select className="w-48!" label="Period" value={v} onChange={setPicked} options={list} /><Button kind="main" disabled={!f || f.empty || f.stop.length > 0} onClick={() => f && download(f.name, f.text, 'application/json')}><Download size={16} />Download the file</Button></>}>
    {q.error ? <ErrorBox error={q.error} /> : !f ? <Spinner /> : f.empty ? <Card><Empty>Nothing was sold in these days. You can file a nil return on the GST portal.</Empty></Card> : <div className="space-y-4">
      {f.stop.length > 0 && <Card title="Correct this first"><ul className="space-y-4">{f.stop.map((p, i) => <Point key={i} p={p} bad />)}</ul></Card>}
      {look.length > 0 ? <Card title="Look at this before you file"><ul className="space-y-4">{look.map((p, i) => <Point key={i} p={p} />)}</ul></Card> : !f.stop.length && <Card><p className="flex gap-3"><CheckCircle2 size={18} className="text-good shrink-0 mt-0.5" />Nothing is missing. The file is ready.</p></Card>}
      <Card pad={false}><div className="p-3 border-b border-line"><Tabs value={tab} onChange={setTab} tabs={[['tables', 'In the file'], ['codes', 'HSN codes, table 12'], ['numbers', 'Bill numbers, table 13']]} /></div>{rows.length ? <Table cols={tab === 'tables' ? TABLES : tab === 'codes' ? CODES : NUMBERS} rows={rows.map((r, i) => ({ ...r, id: i }))} foot={tab !== 'numbers'} /> : <Empty>Nothing to show here.</Empty>}</Card>
      <Card title="How to upload it"><ol className="list-decimal ps-5 space-y-1.5">{STEPS.map(x => <li key={x}>{x}</li>)}</ol><p className="text-dim mt-3">Counted by the date of the bill or credit note. The file has no advances, exports, debit notes or amendments of an earlier return. Let your accountant check the first one.</p></Card></div>}</Page>
}
