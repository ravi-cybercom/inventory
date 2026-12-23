import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Ban, FilePlus2, Printer, Receipt, Send, Truck, Undo2, Wallet } from 'lucide-react'
import { one, rpc, useAction, useAll, useOne, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, date, money, qty, stamp, today } from '../lib/format'
import { priceCart, r2, type CartLine } from '../lib/pricing'
import { Badge, Button, Card, Empty, ErrorBox, Field, LinkButton, Modal, Page, Pick, Select, Spinner, Table, useSay } from '../components/ui'
import { NumCell, ProductAdder, RemoveLine } from '../components/Lines'
import { MethodButtons, PayModal, usePoints } from '../components/Payment'
import { cleanCustom, CustomFields, customText } from '../components/Extra'
import { SendMessage } from '../components/SendMessage'
import { InvoicePaper, ReceiptPaper } from '../components/Invoice'
import { CustomerPick, lineOut, toLine } from './Pos'

const ITEM_COLS = 'id,sale_id,product_id,name,sku,qty,unit_price,discount_pct,discount,tax_rate,net,tax,total,returned_qty,warranty_until'

/** One editor for invoices and quotations: same lines, same sums. */
export function SaleForm({ kind }: { kind: 'invoice' | 'quotation' }) {
  const { id } = useParams(); const [params] = useSearchParams(); const fromQuote = params.get('quote') ?? undefined
  const { me, can, settings } = useAuth(); const nav = useNavigate(); const say = useSay(); const isQ = kind === 'quotation'
  const [h, setH] = useState<Row>({ warehouse_id: me?.warehouse_id ?? '', customer_id: '', sale_date: today(), due_date: Number(settings.invoice_due_days) > 0 ? addDays(today(), Number(settings.invoice_due_days)) : '', quote_date: today(), valid_until: addDays(today(), 15), discount: '', note: '', delivery: false, delivery_address: '', delivery_staff_id: '' })
  const [lines, setLines] = useState<CartLine[]>([]), [paying, setPaying] = useState(false), [clientId] = useState(() => crypto.randomUUID()), [loaded, setLoaded] = useState(false)
  const cat = useRpc<Row[]>('pos_catalog', { p_warehouse: h.warehouse_id, p_customer: h.customer_id || null }, !!h.warehouse_id, true)
  const src = useOne('v_quotations', id ?? fromQuote)
  useEffect(() => {
    if (loaded || !src.data || !cat.data) return
    const q = src.data; setLoaded(true)
    setH(o => ({ ...o, warehouse_id: q.warehouse_id, customer_id: q.customer_id ?? '', quote_date: q.quote_date, valid_until: q.valid_until ?? '', discount: Number(q.discount) || '', note: q.note ?? '' }))
    const found = (q.items as Row[]).map(i => { const p = cat.data!.find(x => x.id === i.product_id); return p ? { ...toLine(p), qty: Number(i.qty), unit_price: Number(i.unit_price), discount_pct: Number(i.discount_pct) } : null })
    setLines(found.filter(Boolean) as CartLine[]); if (found.some(x => !x)) say.bad('Some products on this quotation are no longer for sale and were left out.')
  }, [src.data, cat.data, loaded, say])
  // a customer's group can bring its own discount, so refresh the automatic ones when it changes
  useEffect(() => { if (cat.data && !cat.isPlaceholderData) setLines(ls => ls.map(l => { const p = cat.data!.find(x => x.id === l.product_id); return p ? { ...l, stock: Number(p.stock), auto_discount: Number(p.auto_discount), discount_pct: l.discount_pct === l.auto_discount ? Number(p.auto_discount) : l.discount_pct } : l })) }, [cat.data, cat.isPlaceholderData])
  const t = priceCart(lines, Number(h.discount) || 0, Number(settings.round_to) || 0); const points = usePoints(isQ ? null : h.customer_id); const set = (x: Row) => setH(o => ({ ...o, ...x })); const upd = (i: number, x: Partial<CartLine>) => setLines(l => l.map((y, j) => j === i ? { ...y, ...x } : y))
  const body = { ...h, items: lines.map(lineOut), discount: Number(h.discount) || 0 }
  const saveQ = useAction(() => rpc<string>('save_quotation', { p: { ...body, id } }), { done: q => { say.ok('Quotation saved'); nav(`/quotations/${q}`) }, failed: say.bad })
  const saveS = useAction(async (payments: Row[]) => rpc('create_sale', { p: { ...body, custom: cleanCustom('sale', h.custom), source: 'invoice', client_id: clientId, quotation_id: fromQuote, payments } }), { done: r => { say.ok(`Invoice ${r.number} is saved`); nav(`/sales/${r.id}`) } })
  if ((id || fromQuote) && src.error) return <Page title="Quotation"><ErrorBox error={src.error} /></Page>
  const canPrice = can('sales.discount')
  return <Page title={isQ ? (id ? `Edit ${src.data?.number ?? 'quotation'}` : 'New quotation') : 'New invoice'} back={isQ ? '/quotations' : '/sales'} sub={!isQ && fromQuote ? `From quotation ${src.data?.number ?? ''}` : undefined}>
    <div className="grid gap-4 xl:grid-cols-[1fr_340px] items-start"><div className="space-y-4">
      <Card><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field wide label="Customer" required={isQ ? false : undefined}>{x => <CustomerPick id={x} empty={isQ ? 'No customer' : 'Walk-in customer'} value={h.customer_id} onChange={v => set({ customer_id: v })} />}</Field>
        <Field label="Warehouse" required>{x => <Pick id={x} from="warehouses" args={{ filters: [['active', 'eq', true]], order: 'name' }} value={h.warehouse_id} onChange={v => set({ warehouse_id: v })} />}</Field>
        {isQ ? <><Field label="Date">{x => <input id={x} type="date" className="field" value={h.quote_date} onChange={e => set({ quote_date: e.target.value })} />}</Field><Field label="Valid until">{x => <input id={x} type="date" className="field" value={h.valid_until} onChange={e => set({ valid_until: e.target.value })} />}</Field></>
          : <><Field label="Sale date">{x => <input id={x} type="date" max={today()} disabled={!can('sales.manage')} className="field" value={h.sale_date} onChange={e => set({ sale_date: e.target.value })} />}</Field><Field label="Payment due by">{x => <input id={x} type="date" className="field" value={h.due_date} onChange={e => set({ due_date: e.target.value })} />}</Field></>}
      </div></Card>
      <Card title="Products"><ProductAdder local={cat.data ?? []} onAdd={p => setLines(l => l.some(x => x.product_id === p.id) ? l.map(x => x.product_id === p.id ? { ...x, qty: r2(x.qty + 1) } : x) : [...l, toLine(p)])} />
        {!lines.length ? <Empty>No products added yet.</Empty> : <div className="overflow-x-auto mt-3"><table className="tbl"><thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Discount %</th><th className="num">Tax</th><th className="num">Total</th><th /></tr></thead>
          <tbody>{lines.map((l, i) => <tr key={l.product_id}><td><p className="font-medium">{l.name}</p><p className={`text-xs ${!isQ && l.qty > (l.stock ?? 0) ? 'text-bad' : 'text-dim'}`}>{qty(l.stock)} {l.unit} in stock</p></td>
            <td className="num"><NumCell label={`Quantity of ${l.name}`} value={l.qty} step={l.allow_decimal ? '0.001' : '1'} onChange={v => upd(i, { qty: Number(v) })} /></td>
            <td className="num">{canPrice ? <NumCell label={`Price of ${l.name}`} value={l.unit_price} step="0.01" w="w-28!" onChange={v => upd(i, { unit_price: Number(v) })} /> : money(l.unit_price)}</td>
            <td className="num">{canPrice ? <NumCell label={`Discount on ${l.name}`} value={l.discount_pct} step="0.01" w="w-20!" onChange={v => upd(i, { discount_pct: Number(v) })} /> : qty(l.discount_pct)}</td>
            <td className="num">{money(t.lines[i].tax)}</td><td className="num font-medium">{money(t.lines[i].total)}</td><td><RemoveLine name={l.name} onClick={() => setLines(x => x.filter((_, j) => j !== i))} /></td></tr>)}</tbody></table></div>}</Card>
      <Card><div className="grid sm:grid-cols-2 gap-3"><Field label="Note" wide>{x => <textarea id={x} rows={2} className="field" value={h.note} onChange={e => set({ note: e.target.value })} />}</Field>
        {!isQ && <><CustomFields module="sale" value={h.custom} onChange={custom => set({ custom })} /><label className="flex items-center gap-2 font-medium sm:col-span-2"><input type="checkbox" className="size-4" checked={h.delivery} onChange={e => set({ delivery: e.target.checked })} />This order will be delivered</label>
          {h.delivery && <><Field label="Delivery address">{x => <textarea id={x} rows={2} className="field" value={h.delivery_address} onChange={e => set({ delivery_address: e.target.value })} />}</Field><Field label="Delivered by">{x => <Pick id={x} from="v_profiles" text={p => p.full_name} args={{ filters: [['status', 'eq', 'active']], order: 'full_name', columns: 'id,full_name' }} empty="Not decided" value={h.delivery_staff_id} onChange={v => set({ delivery_staff_id: v })} />}</Field></>}</>}</div></Card>
    </div>
      <Card title="Summary" className="xl:sticky xl:top-20"><dl className="space-y-1.5"><Line k="Subtotal" v={t.gross} />{t.item_discount > 0 && <Line k="Item discounts" v={-t.item_discount} />}{canPrice && <div className="flex justify-between items-center"><dt><label htmlFor="sf-d" className="text-dim">Extra discount</label></dt><dd><input id="sf-d" type="number" min={0} step="0.01" className="field w-28! text-end" value={h.discount} placeholder="0" onChange={e => set({ discount: e.target.value })} /></dd></div>}<Line k="Tax" v={t.tax} />{t.round_off !== 0 && <Line k="Rounding" v={t.round_off} />}<div className="flex justify-between text-lg font-semibold border-t border-line pt-2"><dt>Total</dt><dd>{money(t.total)}</dd></div></dl>
        <div className="mt-4 space-y-2">{isQ ? <Button kind="main" className="w-full" disabled={!lines.length || !h.warehouse_id} busy={saveQ.isPending} onClick={() => saveQ.mutate()}>Save quotation</Button> : <Button kind="main" className="w-full" disabled={!lines.length || !h.warehouse_id} onClick={() => { saveS.reset(); try { cleanCustom('sale', h.custom) } catch (e) { return say.bad(e) } t.total === 0 ? saveS.mutate([]) : setPaying(true) }}>Save and take payment</Button>}</div></Card>
    </div>
    {paying && <PayModal points={points} title="Payment" yes="Save invoice" total={t.total} allowDue={!!h.customer_id} busy={saveS.isPending} error={saveS.error} onClose={() => setPaying(false)} onPay={p => saveS.mutate(p)} />}
  </Page>
}
export const Line = ({ k, v }: { k: string; v: any }) => <div className="flex justify-between"><dt className="text-dim">{k}</dt><dd className="tabular-nums">{money(v)}</dd></div>

function Head({ title, no, lines }: { title: string; no: string; lines: [string, string][] }) {
  const { settings: s } = useAuth()
  return <div className="flex flex-wrap justify-between gap-6 mb-6"><div>{s.logo_url && <img src={s.logo_url} alt="" className="max-h-14 max-w-44 object-contain mb-2" />}<p className="text-xl font-semibold">{s.legal_name || s.company_name}</p><p className="text-dim whitespace-pre-line">{s.address}</p><p className="text-dim">{[s.phone, s.email].filter(Boolean).join(' · ')}</p>{s.tax_number && <p className="text-dim">{s.tax_label}: {s.tax_number}</p>}</div>
    <div className="sm:text-end"><p className="text-xl font-semibold">{title}</p><p className="font-medium">{no}</p>{lines.map(([k, v]) => <p key={k} className="text-dim">{k}: {v}</p>)}</div></div>
}
export { Head as DocHead }

export function SaleDetail() {
  const { id } = useParams(); const [params, setParams] = useSearchParams(); const { can } = useAuth(); const say = useSay()
  const sale = useOne('v_sales', id); const items = useAll('sale_items', { filters: [['sale_id', 'eq', id]], order: 'name', columns: ITEM_COLS }); const pays = useAll('v_payments', { filters: [['sale_id', 'eq', id]], order: 'created_at' }); const cust = useOne('customers', sale.data?.customer_id ?? undefined)
  const [mode, setMode] = useState<'' | 'pay' | 'return' | 'deliver' | 'send'>(''); const points = usePoints(sale.data?.customer_id); const receipt = params.get('receipt') === '1'
  const pay = useAction((p: Row[]) => (async () => { for (const x of p) await rpc('add_payment', { p: { ...x, sale_id: id } }) })(), { done: () => { setMode(''); say.ok('Payment saved') } })
  const voidIt = useAction(() => rpc('void_sale', { p_id: id, p_reason: 'Voided' }), { done: () => say.ok('The sale is void and the stock is back'), failed: say.bad })
  const wantPrint = params.get('print') === '1' && !!sale.data && !!items.data; useEffect(() => { if (!wantPrint) return; setParams({ receipt: '1' }, { replace: true }); const t = setTimeout(() => window.print(), 500); return () => clearTimeout(t) }, [wantPrint, setParams])
  if (sale.error) return <Page title="Sale" back="/sales"><ErrorBox error={sale.error} /></Page>
  if (!sale.data || !items.data) return <Spinner />
  const s = sale.data, rows = items.data, open = s.status !== 'void'
  return <Page title={s.number} back={can('sales.view') ? '/sales' : '/pos'} sub={`${stamp(s.created_at)} by ${s.user_name ?? 'removed user'}`} actions={<>
    <Button onClick={() => setParams(receipt ? {} : { receipt: '1' })}><Receipt size={16} />{receipt ? 'Full invoice' : 'Receipt'}</Button><Button kind="main" onClick={() => window.print()}><Printer size={16} />Print</Button>{open && <Button onClick={() => setMode('send')}><Send size={16} />Send</Button>}
    {open && Number(s.due) > 0 && can('sales.manage', 'pos.use') && <Button onClick={() => { pay.reset(); setMode('pay') }}><Wallet size={16} />Take payment</Button>}
    {open && can('sales.refund') && rows.some(r => Number(r.returned_qty) < Number(r.qty)) && <Button onClick={() => setMode('return')}><Undo2 size={16} />Return</Button>}
    {open && can('sales.manage') && <Button onClick={() => setMode('deliver')}><Truck size={16} />Delivery</Button>}
    {open && can('sales.refund') && Number(s.returned) === 0 && <Button busy={voidIt.isPending} onClick={async () => { if (await say.ask({ title: `Void ${s.number}?`, text: `The stock goes back and ${money(s.paid)} of payments is reversed. This cannot be undone.`, yes: 'Void sale', danger: true })) voidIt.mutate() }}><Ban size={16} />Void</Button>}</>}>
    <div className={receipt ? '' : 'grid gap-4 xl:grid-cols-[1fr_320px] items-start'}>
      {receipt ? <ReceiptPaper sale={s} items={rows} /> : <InvoicePaper sale={s} items={rows} customer={cust.data} />}
      {!receipt && <div className="no-print space-y-4"><Card title="Status"><div className="space-y-2"><p className="flex justify-between"><span className="text-dim">Payment</span><Badge s={s.payment_status} /></p><p className="flex justify-between"><span className="text-dim">Delivery</span>{s.delivery_status === 'none' ? 'Not needed' : <Badge s={s.delivery_status} />}</p>{s.delivery_staff && <p className="flex justify-between"><span className="text-dim">Delivered by</span>{s.delivery_staff}</p>}<p className="flex justify-between"><span className="text-dim">Warehouse</span>{s.warehouse_name}</p>{Object.entries(s.custom ?? {}).map(([k, x]) => <p key={k} className="flex justify-between gap-3"><span className="text-dim">{k}</span>{customText(x)}</p>)}{s.note && <p className="text-dim">{s.note}</p>}</div></Card>
        <Card title="Payments">{!pays.data?.length ? <p className="text-dim">No payments yet.</p> : <ul className="divide-y divide-line">{pays.data.map(p => <li key={p.id} className="py-2 flex justify-between"><span>{p.direction === 'out' ? 'Refund, ' : ''}{p.method}<span className="block text-xs text-dim">{date(p.paid_on)}{p.reference && ` · ${p.reference}`}</span></span><span className={p.voided ? 'line-through text-dim' : ''}>{p.direction === 'out' ? '-' : ''}{money(p.amount)}</span></li>)}</ul>}</Card></div>}
    </div>
    {mode === 'pay' && <PayModal title={`Payment for ${s.number}`} yes="Save payment" points={points} total={Number(s.due)} allowDue={false} busy={pay.isPending} error={pay.error} onClose={() => setMode('')} onPay={p => pay.mutate(p)} />}
    {mode === 'return' && <ReturnModal kind="sale" doc={s} items={rows} onClose={() => setMode('')} />}
    {mode === 'send' && <SendMessage about="sale" phone={cust.data?.phone} email={cust.data?.email} values={{ customer: s.customer_id ? s.customer_name : 'there', number: s.number, date: date(s.sale_date), total: money(s.final_total), due: money(s.due), items: rows.map(r => `${qty(r.qty)} x ${r.name}`).join('\n') }} onClose={() => setMode('')} />}
    {mode === 'deliver' && <DeliveryModal sale={s} onClose={() => setMode('')} />}
  </Page>
}

export function ReturnModal({ kind, doc, items, onClose }: { kind: 'sale' | 'purchase'; doc: Row; items: Row[]; onClose: () => void }) {
  const say = useSay(); const [q, setQ] = useState<Record<string, string>>({}), [reason, setReason] = useState(''), [restock, setRestock] = useState(true), [acc, setAcc] = useState(''), [bad, setBad] = useState('')
  const part = (r: Row, v: number) => { const all = Number(r.qty), was = Number(r.returned_qty); const cut = (x: number) => r2(x * (was + v) / all) - r2(x * was / all); return r2(cut(Number(r.net)) + cut(Number(r.tax))) }
  const last = kind === 'sale' && items.every(r => r2(Number(r.returned_qty) + (Number(q[r.id]) || 0)) >= Number(r.qty)); const value = r2((last ? Number(doc.round_off ?? 0) : 0) + items.reduce((a, r) => a + (Number(q[r.id]) > 0 ? part(r, Math.min(Number(q[r.id]), Number(r.qty) - Number(r.returned_qty))) : 0), 0)); const back = Math.max(r2(Number(doc.paid) - (Number(doc.total) - Number(doc.returned) - value)), 0)
  const act = useAction(() => rpc(kind === 'sale' ? 'return_sale' : 'return_purchase', { p: { [`${kind}_id`]: doc.id, reason, restock, account_id: acc, items: items.map(r => ({ [`${kind}_item_id`]: r.id, qty: Number(q[r.id]) || 0 })) } }), { done: r => { say.ok(`Return ${r.number} is saved`); onClose() } })
  return <Modal wide title={`Return from ${doc.number}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="main" busy={act.isPending} onClick={() => { if (!value) return setBad('Enter how many are coming back.'); if (back > 0 && !acc) return setBad('Choose where the money is refunded.'); setBad(''); act.mutate() }}>Save return</Button></>}><div className="space-y-4"><ErrorBox error={bad || act.error} />
    <table className="tbl"><thead><tr><th>Item</th><th className="num">Can return</th><th className="num">Returning</th></tr></thead><tbody>{items.map(r => { const max = r2(Number(r.qty) - Number(r.returned_qty)); return <tr key={r.id}><td>{r.name}</td><td className="num">{qty(max)}</td><td className="num">{max > 0 ? <input aria-label={`Returning ${r.name}`} type="number" min={0} max={max} step="any" className="field w-24! text-end" value={q[r.id] ?? ''} placeholder="0" onChange={e => setQ({ ...q, [r.id]: e.target.value })} /> : '-'}</td></tr> })}</tbody></table>
    <Button small onClick={() => setQ(Object.fromEntries(items.map(r => [r.id, String(r2(Number(r.qty) - Number(r.returned_qty)))])))}>Return everything</Button>
    <div className="rounded-lg bg-soft p-3 space-y-1"><Line k="Value of the return" v={value} /><Line k={kind === 'sale' ? 'To refund to the customer' : 'To get back from the supplier'} v={back} /></div>
    {back > 0 && <div><p className="font-medium mb-1">{kind === 'sale' ? 'Refund from' : 'Money comes back to'}</p><MethodButtons value={acc} onChange={setAcc} /></div>}
    {kind === 'sale' && <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={restock} onChange={e => setRestock(e.target.checked)} />Put the items back in stock (leave off for damaged goods)</label>}
    <Field label="Reason">{id => <input id={id} className="field" value={reason} onChange={e => setReason(e.target.value)} />}</Field></div></Modal>
}
export function DeliveryModal({ sale, onClose }: { sale: Row; onClose: () => void }) {
  const say = useSay(); const { can } = useAuth(); const full = can('sales.manage'); const [v, set] = useState({ status: sale.delivery_status === 'none' ? 'pending' : sale.delivery_status, staff: sale.delivery_staff_id ?? '', address: sale.delivery_address ?? '' })
  const act = useAction(() => rpc('set_delivery', { p_id: sale.id, p_status: v.status, p_staff: v.staff || null, p_address: v.address }), { done: () => { say.ok('Delivery updated'); onClose() } })
  return <Modal title={`Delivery of ${sale.number}`} onClose={onClose} footer={<Button kind="main" busy={act.isPending} onClick={() => act.mutate()}>Save</Button>}><div className="space-y-3"><ErrorBox error={act.error} /><Field label="Status">{id => <Select id={id} value={v.status} onChange={status => set({ ...v, status })} options={[...(full ? [['none', 'No delivery']] : []), ['pending', 'Pending'], ['packed', 'Packed'], ['shipped', 'On the way'], ['delivered', 'Delivered']].map(([value, label]) => ({ value, label }))} />}</Field>
    {full && <><Field label="Delivered by">{id => <Pick id={id} from="v_profiles" text={p => p.full_name} args={{ filters: [['status', 'eq', 'active']], order: 'full_name', columns: 'id,full_name' }} empty="Not decided" value={v.staff} onChange={staff => set({ ...v, staff })} />}</Field><Field label="Address">{id => <textarea id={id} rows={3} className="field" value={v.address} onChange={e => set({ ...v, address: e.target.value })} />}</Field></>}{!full && <p className="text-dim whitespace-pre-line">{sale.delivery_address}</p>}</div></Modal>
}

export function QuotationDetail() {
  const { id } = useParams(); const { can, settings } = useAuth(); const say = useSay(); const q = useOne('v_quotations', id); const [send, setSend] = useState(false); const cust = useOne('customers', q.data?.customer_id ?? undefined)
  const setStatus = useAction(async (status: string) => { const c = await one('v_quotations', id!); await rpc('save_quotation', { p: { id, status, customer_id: c.customer_id, warehouse_id: c.warehouse_id, quote_date: c.quote_date, valid_until: c.valid_until, discount: c.discount, note: c.note, items: c.items } }) }, { done: () => say.ok('Updated'), failed: say.bad })
  if (q.error) return <Page title="Quotation" back="/quotations"><ErrorBox error={q.error} /></Page>
  if (!q.data) return <Spinner />
  const d = q.data, live = d.status !== 'converted'
  return <Page title={d.number} back="/quotations" sub={<Badge s={d.status} />} actions={<><Button onClick={() => window.print()}><Printer size={16} />Print</Button><Button onClick={() => setSend(true)}><Send size={16} />Send</Button>{live && can('sales.manage') && <><Select className="w-40!" label="Status" value={d.status} onChange={v => setStatus.mutate(v)} options={['draft', 'sent', 'accepted', 'declined'].map(v => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} /><LinkButton to={`/quotations/${id}/edit`}>Edit</LinkButton><LinkButton kind="main" to={`/sales/new?quote=${id}`}><FilePlus2 size={16} />Make invoice</LinkButton></>}{d.sale_id && <LinkButton to={`/sales/${d.sale_id}`}>Open {d.sale_number}</LinkButton>}</>}>
    <Card className="print-area max-w-4xl"><Head title="Quotation" no={d.number} lines={[['Date', date(d.quote_date)], ['Valid until', date(d.valid_until)]]} /><p className="mb-4"><span className="text-dim">For </span><span className="font-medium">{d.customer_name}</span></p>
      <Table rows={d.items} cols={[{ key: 'name', label: 'Item' }, { key: 'qty', label: 'Qty', num: true, render: r => qty(r.qty) }, { key: 'unit_price', label: 'Price', num: true, render: r => money(r.unit_price) }, { key: 'discount_pct', label: 'Discount', num: true, render: r => `${qty(r.discount_pct)}%` }, { key: 'tax', label: 'Tax', num: true, render: r => money(r.tax) }, { key: 'total', label: 'Total', num: true, render: r => money(r.total) }]} />
      <dl className="ms-auto max-w-xs mt-4 space-y-1">{Number(d.discount) > 0 && <Line k="Extra discount (already in the totals)" v={d.discount} />}<Line k="Tax" v={d.tax} /><div className="flex justify-between font-semibold text-base border-t border-line pt-1"><dt>Total</dt><dd>{money(d.total)}</dd></div></dl>{d.note && <p className="mt-6 text-dim whitespace-pre-line">{d.note}</p>}<p className="text-center text-dim mt-6">{settings.invoice_footer}</p></Card>{send && <SendMessage about="quotation" phone={cust.data?.phone} email={cust.data?.email} values={{ customer: d.customer_id ? d.customer_name : 'there', number: d.number, date: date(d.quote_date), total: money(d.total), items: (d.items as Row[]).map(r => `${qty(r.qty)} x ${r.name}, ${money(r.total)}`).join('\n') }} onClose={() => setSend(false)} />}</Page>
}
