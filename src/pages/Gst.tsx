import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Download, FileJson, Printer } from 'lucide-react'
import { useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { download, toCsv } from '../lib/csv'
import { date, money, month, qty, today } from '../lib/format'
import { isGst, stateName } from '../lib/gst'
import { Button, Card, Empty, ErrorBox, LinkButton, Page, Select, Spinner, Stat, Table, Tabs, type Col } from '../components/ui'

const m = (key: string, label: string): Col => ({ key, label, num: true, render: r => money(r[key]), total: rows => money(rows.reduce((a, r) => a + Number(r[key]), 0)) }), split = [m('taxable', 'Taxable value'), m('cgst', 'CGST'), m('sgst', 'SGST'), m('igst', 'IGST')], rate: Col = { key: 'rate', label: 'Rate', num: true, render: r => `${qty(r.rate)}%` }, place: Col = { key: 'place', label: 'State', render: r => stateName(r.place) || '-' }
const TABS: Record<string, { word: string; cols: Col[]; empty: string }> = {
  rates: { word: 'By rate', empty: 'Nothing was sold in this month.', cols: [rate, ...split, m('tax', 'Total tax')] },
  hsn: { word: 'By HSN code', empty: 'Nothing was sold in this month.', cols: [{ key: 'hsn', label: 'HSN code', render: r => r.hsn ?? <span className="text-bad">No code</span> }, rate, { key: 'qty', label: 'Quantity', num: true, render: r => qty(r.qty) }, ...split, m('total', 'With tax')] },
  b2b: { word: 'To businesses', empty: 'No sales to customers with a GSTIN.', cols: [{ key: 'number', label: 'Invoice' }, { key: 'day', label: 'Date', render: r => date(r.day) }, { key: 'customer', label: 'Customer' }, { key: 'gstin', label: 'GSTIN' }, place, rate, ...split, m('total', 'With tax')] },
  b2c: { word: 'To everyone else', empty: 'No sales to customers without a GSTIN.', cols: [place, rate, ...split, m('total', 'With tax')] },
  notes: { word: 'Returns', empty: 'Nothing came back in this month.', cols: [{ key: 'number', label: 'Credit note' }, { key: 'day', label: 'Date', render: r => date(r.day) }, { key: 'sale_number', label: 'Invoice' }, { key: 'customer', label: 'Customer' }, { key: 'gstin', label: 'GSTIN', render: r => r.gstin ?? '-' }, ...split, m('total', 'With tax')] },
}
const months = () => { let [y, mo] = today().split('-').map(Number); return Array.from({ length: 18 }, () => { const v = `${y}-${String(mo).padStart(2, '0')}`; if (--mo === 0) { mo = 12; y-- } return { value: v, label: month(v) } }) }
const lastDay = (v: string) => `${v}-${String(new Date(Date.UTC(Number(v.slice(0, 4)), Number(v.slice(5)), 0)).getUTCDate()).padStart(2, '0')}`
/** One month of GST, laid out the way an accountant fills in the return */
export function GstReport() {
  const { settings: s, can } = useAuth(), nav = useNavigate(); const [v, setV] = useState(today().slice(0, 7)), [tab, setTab] = useState('rates'); const q = useRpc<Row>('gst_report', { p_from: `${v}-01`, p_to: lastDay(v) }), d = q.data, T = TABS[tab], rows = (d?.[tab] ?? []) as Row[], pay = d ? Number(d.total.tax) - Number(d.total.paid) : 0
  const all = () => { const own = (r: Row) => ({ ...r, place: stateName(r.place) || r.place }); download(`gst-${v}.csv`, Object.values(TABS).map((t, i) => { const k = Object.keys(TABS)[i], body = toCsv((d![k] as Row[]).map(own), t.cols); return `${i ? '\r\n\r\n' : '\ufeff'}${t.word}\r\n${body.slice(1)}` }).join('')) }
  return <Page title="GST report" sub="For your accountant, one month at a time" actions={<><Select className="w-44!" label="Month" value={v} onChange={setV} options={months()} /><LinkButton to="/reports/gstr-1"><FileJson size={16} />GSTR-1 file</LinkButton><Button disabled={!d} onClick={all}><Download size={16} />Export</Button><Button onClick={() => window.print()}><Printer size={16} />Print</Button></>}>
    <div className="hidden print:block mb-4"><p className="text-lg font-semibold">{s.company_name}: GST report, {month(v)}</p>{s.tax_number && <p>{s.tax_label}: {s.tax_number}</p>}</div>
    {q.error ? <ErrorBox error={q.error} /> : !d ? <Spinner /> : <div className="space-y-4">
      {(!isGst(s) || d.no_hsn > 0) && <Card className="no-print"><ul className="space-y-2">{!isGst(s) && <li className="flex flex-wrap items-center justify-between gap-3"><span>Your GSTIN is not filled in yet, so bills do not show CGST and SGST.</span>{can('settings.manage') && <LinkButton small to="/settings/company">Add the GSTIN</LinkButton>}</li>}{d.no_hsn > 0 && <li className="flex flex-wrap items-center justify-between gap-3"><span>{d.no_hsn} {d.no_hsn === 1 ? 'product has' : 'products have'} no HSN code.</span>{can('products.manage') && <LinkButton small to="/products/import">Add codes with a file</LinkButton>}</li>}</ul></Card>}
      <div className="strip grid grid-cols-2 lg:grid-cols-4 gap-3"><Stat label="Taxable sales" value={money(d.total.taxable)} note="After returns" /><Stat label="Tax on sales" value={money(d.total.tax)} note={`CGST ${money(d.total.cgst)}, SGST ${money(d.total.sgst)}, IGST ${money(d.total.igst)}`} /><Stat label="Tax you paid on purchases" value={money(d.total.paid)} /><Stat label={pay >= 0 ? 'Left to pay' : 'Tax credit left'} value={money(Math.abs(pay))} /></div>
      <Card pad={false}><div className="no-print p-3 border-b border-line"><Tabs value={tab} onChange={setTab} tabs={Object.entries(TABS).map(([k, t]) => [k, t.word])} /></div>{!rows.length ? <Empty>{T.empty}</Empty> : <Table cols={T.cols} rows={rows.map((r, i) => ({ ...r, id: i, open: tab === 'b2b' ? r.id : r.sale_id }))} foot onRow={(tab === 'b2b' || tab === 'notes') && can('sales.view') ? r => nav(`/sales/${r.open}`) : undefined} />}</Card>
      <p className="text-dim">Counted by the date of the bill or return. Void bills are left out.{Number(d.delivery) > 0 && ` Delivery charges of ${money(d.delivery)} are not in here, because the app adds no tax to them. Ask your accountant about those.`}</p></div>}</Page>
}
