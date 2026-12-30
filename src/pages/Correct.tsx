import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { rpc, useAction, useAll, useOne, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money, month, qty, today } from '../lib/format'
import { isGst } from '../lib/gst'
import { r2, r3, taxRows, type CartLine } from '../lib/pricing'
import { Button, Card, Empty, ErrorBox, Field, Modal, Page, Select, Spinner, cx, useDebounced, useSay } from '../components/ui'
import { DateInput } from '../components/DateInput'
import { cleanCustom, CustomFields } from '../components/Extra'
import { InvoicePaper } from '../components/Invoice'
import { NumCell, ProductAdder, RemoveLine } from '../components/Lines'
import { MethodButtons, PayModal, useMoneyAccounts, usePoints } from '../components/Payment'
import { CustomerPick, lineOut, toLine } from './Pos'
import { ITEM_COLS, Line } from './Sales'

const WHYS = ['Wrong quantity', 'Wrong price', 'Wrong product', 'Wrong customer', 'Wrong way of paying', 'Wrong date']
/** Puts a saved bill right. It keeps its number; the database works out the new amounts, so what is shown here is what will be saved. */
export function CorrectSale() {
  const { id } = useParams(), { can, settings } = useAuth(), nav = useNavigate(), say = useSay(); const sale = useOne('v_sales', id), items = useAll('sale_items', { filters: [['sale_id', 'eq', id]], order: 'name', columns: ITEM_COLS }), pays = useAll('v_payments', { filters: [['sale_id', 'eq', id], ['direction', 'eq', 'in'], ['voided', 'eq', false]], order: 'created_at' })
  const [h, setH] = useState<Row | null>(null), [lines, setLines] = useState<CartLine[]>([]), [how, setHow] = useState<Record<string, string>>({}), [why, setWhy] = useState(''), [back, setBack] = useState(''), [paying, setPaying] = useState(false), [bad, setBad] = useState('')
  const s = sale.data, set = (x: Row) => setH(o => ({ ...o, ...x })), upd = (i: number, x: Partial<CartLine>) => setLines(l => l.map((y, j) => j === i ? { ...y, ...x } : y))
  useEffect(() => { if (h || !s || !items.data) return; setH({ seen: s.corrections, customer_id: s.customer_id ?? '', sale_date: s.sale_date, due_date: s.due_date ?? '', discount: Number(s.order_discount) || '', coupon_code: s.coupon_code ?? '', shipping: Number(s.shipping) || '', note: s.note ?? '', custom: s.custom ?? {} }); setLines(items.data.map(i => ({ product_id: i.product_id, name: i.name, sku: i.sku, qty: Number(i.qty), unit_price: Number(i.unit_price), discount_pct: Number(i.discount_pct), tax_rate: Number(i.tax_rate), tax_inclusive: !!i.tax_inclusive }))) }, [h, s, items.data])
  const cat = useRpc<Row[]>('counter_products', { p_warehouse: s?.warehouse_id, p_customer: h?.customer_id || null }, !!s, true), was = (p: string) => (items.data ?? []).filter(i => i.product_id === p).reduce((a, i) => a + Number(i.qty), 0)
  const acc = useMoneyAccounts(), points = usePoints(h?.customer_id)
  const whole = !!h && lines.length > 0 && lines.every(l => l.qty > 0 && l.unit_price >= 0 && l.discount_pct >= 0 && l.discount_pct <= 100), body = { ...h, sale_id: id, items: lines.map(lineOut), discount: Number(h?.discount) || 0, shipping: Number(h?.shipping) || 0 }
  const ask = { sale_id: id, seen: h?.seen, customer_id: h?.customer_id, sale_date: h?.sale_date, coupon_code: h?.coupon_code, items: body.items, discount: body.discount, shipping: body.shipping, check: true }, now = JSON.stringify(ask), slow = useDebounced(now, 300)
  const saved = useRef<Row | null>(null) // once it is saved, nobody asks any more what it would come to
  const check = useQuery<Row>({ queryKey: ['rpc', 'correct_sale', slow], queryFn: () => saved.current ?? rpc('correct_sale', { p: JSON.parse(slow) }), enabled: whole && now === slow, placeholderData: keepPreviousData }), t = check.data, fresh = whole && now === slow && !!t && !check.isPlaceholderData && !check.error
  const act = useAction(async (payments: Row[]) => { const r = await rpc('correct_sale', { p: { ...body, custom: cleanCustom('sale', h!.custom), reason: why, account_id: back || null, methods: Object.entries(how).map(([k, account_id]) => ({ id: k, account_id })), payments } }); saved.current = t!; return r }, { done: r => { say.ok(`${r.number} is corrected`); nav(`/sales/${id}`) }, failed: () => setPaying(false) })
  if (sale.error) return <Page title="Correct a bill" back="/sales"><ErrorBox error={sale.error} /></Page>
  if (!s || !items.data || !h) return <Spinner />
  const home = `/sales/${id}`
  if (s.status === 'void') return <Page title={`Correct ${s.number}`} back={home}><Empty>This bill is void, so it cannot be corrected.</Empty></Page>
  const canPrice = can('sales.discount'), locked = Number(s.returned) > 0, more = t ? r2(Number(t.due) - Math.max(0, Number(s.due))) : 0, old = isGst(settings) && s.sale_date.slice(0, 7) < today().slice(0, 7)
  const go = () => { setBad(''); act.reset(); if (!why.trim()) return setBad('Say in a few words what was wrong.'); if (Number(t!.back) > 0 && !back) return setBad(`Choose where the ${money(t!.back)} is paid back from.`); try { cleanCustom('sale', h.custom) } catch (e: any) { return setBad(e.message) } if (Number(t!.due) > 0 && (more > 0 || !h.customer_id)) return setPaying(true); act.mutate([]) }
  return <Page title={`Correct ${s.number}`} back={home} sub="The bill keeps its number. Stock, dues and accounts follow, and the bill as it is now stays in its history.">
    <div className="grid gap-4 xl:grid-cols-[1fr_360px] items-start"><div className="space-y-4">
      {old && <p className="rounded-lg bg-warn-soft text-warn px-4 py-3">This bill is from {month(s.sale_date)}. If the GST return of that month is already filed, tell your accountant, because it holds the old amounts.</p>}
      {locked && <p className="rounded-lg bg-warn-soft text-warn px-4 py-3">Goods from this bill have come back, so its products and prices stay as they are. You can still correct the customer, the dates and the payments.</p>}
      <Card><div className="pairs grid sm:grid-cols-2 lg:grid-cols-4 gap-3"><Field wide label="Customer">{x => <CustomerPick id={x} value={h.customer_id} onChange={v => set({ customer_id: v })} />}</Field>
        <Field label="Sale date">{x => <DateInput id={x} max={today()} disabled={!can('sales.manage')} value={h.sale_date} onChange={v => v && set({ sale_date: v })} />}</Field><Field label="Payment due by">{x => <DateInput id={x} value={h.due_date} onChange={v => set({ due_date: v })} />}</Field></div></Card>
      <Card title="Products">{!locked && <ProductAdder local={cat.data ?? []} quick={{ warehouse: s.warehouse_id, customer: h.customer_id }} onAdd={p => setLines(l => l.some(x => x.product_id === p.id) ? l.map(x => x.product_id === p.id ? { ...x, qty: r3(x.qty + 1) } : x) : [...l, toLine(p)])} />}
        {!lines.length ? <Empty>Leave at least one product on the bill, or void it.</Empty> : <div className="overflow-x-auto mt-3"><table className="tbl cards"><thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Discount %</th><th className="num">Total</th><th /></tr></thead>
          <tbody>{lines.map((l, i) => { const p = cat.data?.find(x => x.id === l.product_id), had = was(l.product_id), left = r3(Number(p?.stock ?? 0) + had), one = items.data!.find(x => x.product_id === l.product_id), all = lines.filter(x => x.product_id === l.product_id).length === 1 ? t?.lines?.find((x: Row) => x.product_id === l.product_id) : undefined, changed = !one || l.qty !== had || l.unit_price !== Number(one.unit_price) || l.discount_pct !== Number(one.discount_pct)
            return <tr key={`${l.product_id}-${i}`}><td className="k-t"><p className="font-medium">{l.name}</p><p className={cx('text-xs', p && l.qty > left ? 'text-bad' : 'text-dim')}>{had ? changed ? `Was ${qty(had)} at ${money(one!.unit_price)}` : 'As it was' : 'Added'}{p && `, at most ${qty(left)} ${p.unit ?? ''}`}</p></td>
              <td className="num" data-l="Qty">{locked ? qty(l.qty) : <NumCell label={`Quantity of ${l.name}`} value={l.qty || ''} step={p?.allow_decimal ? '0.001' : '1'} onChange={v => upd(i, { qty: Number(v) })} />}</td>
              <td className="num" data-l="Price">{canPrice && !locked ? <NumCell label={`Price of ${l.name}`} value={l.unit_price} step="0.01" w="w-28!" onChange={v => upd(i, { unit_price: Number(v) })} /> : money(l.unit_price)}</td>
              <td className="num" data-l="Discount %">{canPrice && !locked ? <NumCell label={`Discount on ${l.name}`} value={l.discount_pct} step="0.01" w="w-20!" onChange={v => upd(i, { discount_pct: Number(v) })} /> : qty(l.discount_pct)}</td>
              <td className="num font-medium" data-l="Total">{all ? money(all.total) : '-'}</td><td className="k-a">{!locked && <RemoveLine name={l.name} onClick={() => setLines(x => x.filter((_, j) => j !== i))} />}</td></tr> })}</tbody></table></div>}</Card>
      {!!pays.data?.length && <Card title="Payments"><ul className="space-y-3">{pays.data.map(p => <li key={p.id} className="flex flex-wrap items-center gap-3"><span className="me-auto"><span className="font-medium">{money(p.amount)}</span><span className="text-dim">{p.reference && ` · ${p.reference}`}</span></span>{p.account_id ? <Select className="w-44!" label={`How ${money(p.amount)} was paid`} value={how[p.id] ?? p.account_id} onChange={v => setHow(o => { const n = { ...o }; if (v === p.account_id) delete n[p.id]; else n[p.id] = v; return n })} options={[...(acc.data ?? []).map(a => ({ value: a.id, label: a.name })), ...(acc.data?.some(a => a.id === p.account_id) ? [] : [{ value: p.account_id, label: p.method }])]} /> : <span className="text-dim">{p.method}</span>}</li>)}</ul></Card>}
      <Card><div className="grid sm:grid-cols-2 gap-3"><Field label="Note" wide>{x => <textarea id={x} rows={2} className="field" value={h.note} onChange={e => set({ note: e.target.value })} />}</Field><CustomFields module="sale" value={h.custom} onChange={custom => set({ custom })} /></div></Card></div>
      <Card title="Summary" className="xl:sticky xl:top-20"><div className="space-y-4"><ErrorBox error={bad || act.error || (whole && now === slow ? check.error : null)} />
        <dl className={cx('space-y-1.5', !fresh && 'opacity-60')}><Line k="Subtotal" v={t?.gross} />{Number(t?.item_discount) > 0 && <Line k="Item discounts" v={-t!.item_discount} />}
          {canPrice && !locked ? <div className="flex justify-between items-center"><dt><label htmlFor="cs-d" className="text-dim">Extra discount</label></dt><dd><input id="cs-d" type="number" min={0} step="0.01" className="field w-28! text-end" value={h.discount} placeholder="0" onChange={e => set({ discount: e.target.value })} /></dd></div> : Number(t?.discount) > 0 && <Line k="Extra discount" v={-t!.discount} />}
          {h.coupon_code && <div className="flex justify-between items-center"><dt className="text-dim">Coupon {h.coupon_code}{!locked && <Button small kind="quiet" onClick={() => set({ coupon_code: '' })}>Remove</Button>}</dt><dd className="tabular-nums">{money(-(t?.coupon_discount ?? 0))}</dd></div>}
          {t && taxRows(r2(t.gross - t.item_discount - t.discount - t.coupon_discount), Number(t.tax), r2(t.total - t.round_off - t.shipping)).map(([k, v]) => <Line key={k} k={k} v={v} />)}{Number(t?.round_off) !== 0 && t && <Line k="Rounding" v={t.round_off} />}
          <div className="flex justify-between items-center"><dt><label htmlFor="cs-s" className="text-dim">Delivery charge</label></dt><dd><input id="cs-s" type="number" min={0} step="0.01" className="field w-28! text-end" value={h.shipping} placeholder="0" onChange={e => set({ shipping: e.target.value })} /></dd></div>
          <div className="flex justify-between text-lg font-semibold border-t border-line pt-2"><dt>New total</dt><dd data-testid="new-total">{money(t?.total)}</dd></div><Line k="Total before" v={s.total} />{Number(s.returned) > 0 && <Line k="Returned" v={-s.returned} />}<Line k="Paid" v={s.paid} />{Number(t?.due) > 0 && <div className="flex justify-between font-medium"><dt>Still to pay</dt><dd>{money(t!.due)}</dd></div>}</dl>
        {Number(t?.back) > 0 && <div className="rounded-lg bg-soft p-3"><p className="font-medium mb-2">Give {money(t!.back)} back to the customer, from</p><MethodButtons value={back} onChange={setBack} /></div>}
        <Field label="What was wrong?" required hint="Stays in the history of the bill.">{x => <><input id={x} className="field" maxLength={500} value={why} onChange={e => setWhy(e.target.value)} /><div className="flex flex-wrap gap-1.5 mt-2">{WHYS.map(w => <button type="button" key={w} className={cx('rounded-full border px-2.5 py-1 text-xs', why === w ? 'border-brand bg-brand-soft text-brand' : 'border-line hover:bg-soft')} onClick={() => setWhy(w)}>{w}</button>)}</div></>}</Field>
        <Button kind="main" className="w-full" disabled={!fresh} busy={act.isPending} onClick={go}>Save the correction</Button></div></Card></div>
    {paying && t && <PayModal title="Left to pay" yes="Save the correction" points={points} total={Number(t.due)} allowDue={!!h.customer_id} busy={act.isPending} error={act.error} onClose={() => setPaying(false)} onPay={p => act.mutate(p)} />}
  </Page>
}

/** The bill the way it was before a correction */
export function OldBill({ v, onClose }: { v: Row; onClose: () => void }) { return <Modal wide title={`${v.sale.number} before the correction`} onClose={onClose} footer={<Button kind="main" onClick={onClose}>Close</Button>}><InvoicePaper plain sale={v.sale} items={v.items} customer={v.customer ?? undefined} /></Modal> }
