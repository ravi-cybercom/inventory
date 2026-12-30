import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Minus, PauseCircle, ShoppingCart, Plus, ScanBarcode, Tag, Trash2, UserPlus, Inbox, Printer } from 'lucide-react'
import { rpc, save, useAction, useAll, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useLook } from '../lib/look'
import { date, money, moneyIn, qty as q3, stamp, today } from '../lib/format'
import { t as tt } from '../lib/i18n'
import { priceCart, r2, r3, taxRows, withTax, type CartLine } from '../lib/pricing'
import { Button, Card, Empty, ErrorBox, Field, Modal, Pick, SearchBox, Spinner, Thumb, cx, useDebounced, useSay } from '../components/ui'
import { PayModal, useMoneyAccounts, usePoints } from '../components/Payment'
import { beep } from '../components/Extra'
import { ReceiptPaper } from '../components/Invoice'
import { isOffline, keepSale, useOffline } from '../lib/offline'
import { FormModal } from '../components/Resource'
import { Camera } from '../components/Camera'
import { mayAdd, QuickProduct } from '../components/QuickProduct'
import { customerFields } from './defs'

export const toLine = (p: Row): CartLine => ({ product_id: p.id, name: p.name, sku: p.sku, qty: 1, unit_price: Number(p.sell_price), list_price: Number(p.sell_price), discount_pct: Number(p.auto_discount), hsn_code: p.hsn_code, auto_discount: Number(p.auto_discount), tax_rate: Number(p.tax_rate), tax_inclusive: p.tax_inclusive, stock: Number(p.stock), unit: p.unit, allow_decimal: p.allow_decimal, image_url: p.image_url })
export const lineOut = (l: CartLine) => ({ product_id: l.product_id, qty: l.qty, unit_price: l.unit_price, discount_pct: l.discount_pct })

export function CustomerPick({ value, onChange, id, empty = 'Walk-in customer' }: { value: string; onChange: (v: string) => void; id?: string; empty?: string }) {
  const [add, setAdd] = useState(false); const { can } = useAuth()
  return <div className="flex gap-2"><Pick id={id} label="Customer" from="customers" args={{ filters: [['active', 'eq', true]], order: 'name', columns: 'id,name,phone' }} text={c => c.phone ? `${c.name} (${c.phone})` : c.name} empty={empty} value={value} onChange={onChange} />
    {can('pos.use', 'people.manage') && <Button aria-label="Add new customer" className="px-3!" onClick={() => setAdd(true)}><UserPlus size={18} /></Button>}
    {add && <FormModal title="Add customer" fields={customerFields.slice(0, 4)} initial={{}} isNew onClose={() => setAdd(false)} onSave={async v => { const id = crypto.randomUUID(); await save('customers', { ...v, id }); onChange(id) }} />}</div>
}

/** On a phone the keyboard would cover the products, so the search box only takes the cursor where there is a mouse */
const mouse = typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches
interface Draft { lines: CartLine[]; customer: string; discount: string; coupon: string; note: string; held?: string; delivery?: boolean; address?: string; shipping?: string }
const blank: Draft = { lines: [], customer: '', discount: '', coupon: '', note: '' }

export default function Pos() {
  useEffect(() => { document.title = tt('Point of sale') }, [])
  const { me, can, settings } = useAuth(); const look = useLook(); const lay = look.pos === 'shop' ? settings.pos_layout ?? 'grid' : look.pos; const fresh0 = { ...blank, customer: settings.pos_customer_id ?? '' }; const say = useSay(); const nav = useNavigate(); const [params, setParams] = useSearchParams()
  useMoneyAccounts() // ready before the first payment, also when the internet goes away
  const storeKey = `pos-draft-${me?.id}`, off = useOffline(), qc = useQueryClient(), [slip, setSlip] = useState<{ sale: Row; items: Row[] } | null>(null)
  const [d$, setD] = useState<Draft>(() => { try { return { ...fresh0, ...JSON.parse(sessionStorage.getItem(storeKey) ?? '{}') } } catch { return fresh0 } })
  // without internet only plain sales work: no customer, coupon, extra discount or delivery. They come back with the connection.
  const d = useMemo<Draft>(() => off ? { ...d$, customer: '', coupon: '', discount: '', delivery: false } : d$, [d$, off])
  const [wh, setWh] = useState(me?.warehouse_id ?? ''); const cat = useRpc<Row[]>('counter_products', { p_warehouse: wh, p_customer: d.customer || null }, !!wh, true)
  useEffect(() => { try { sessionStorage.setItem(storeKey, JSON.stringify(d$)) } catch { /* private window */ } }, [d$, storeKey])
  const [group, setGroup] = useState(''), [find, setFind] = useState(''), [paying, setPaying] = useState(false), [showHeld, setShowHeld] = useState(false), [code, setCode] = useState(d.coupon), [editing, setEditing] = useState<number | null>(null), [missing, setMissing] = useState<string | null>(null), make = mayAdd(can) && !off && !!wh
  const [sheet, setSheet] = useState(false), count = d.lines.reduce((a, l) => a + Number(l.qty), 0); const clientId = useRef(crypto.randomUUID()); const held = useAll('held_orders', { order: 'created_at', asc: false })
  const discount = Number(d.discount) || 0; const local = useMemo(() => priceCart(d.lines, discount, Number(settings.round_to) || 0), [d.lines, discount, settings.round_to]); const points = usePoints(d.customer); const other = useAll('currencies', { filters: [['id', 'eq', settings.second_currency]], order: 'code' }, !!settings.second_currency).data?.[0]
  const cartArgs = { items: d.lines.map(lineOut), discount, customer_id: d.customer, coupon_code: d.coupon }
  const slow = useDebounced(JSON.stringify(cartArgs), 200)
  const quote = useRpc('quote_cart', { p: JSON.parse(slow) }, !!d.coupon && d.lines.length > 0)
  const fresh = slow === JSON.stringify(cartArgs); const t: { gross: number; item_discount: number; tax: number; total: number; coupon_discount: number; round_off: number } = d.coupon && fresh && quote.data ? quote.data : local
  const ship = d.delivery ? Math.max(0, Number(d.shipping) || 0) : 0, due = r2(t.total + ship)
  const products = cat.data ?? []
  const groups = useMemo(() => [...new Map(products.filter(p => p.category_id).map(p => [p.category_id as string, p.category as string])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [products])
  const seen = products.filter(p => (!group || p.category_id === group) && (!find.trim() || `${p.name} ${p.sku} ${p.barcode ?? ''}`.toLowerCase().includes(find.trim().toLowerCase())))

  // a customer's group can bring its own price and discount, so refresh the automatic ones when it changes
  useEffect(() => { if (!cat.data || cat.isPlaceholderData) return; setD(o => { let ch = false; const lines = o.lines.map(l => { const p = cat.data!.find(x => x.id === l.product_id); if (!p) return l; const a = Number(p.auto_discount), price = Number(p.sell_price); if (a === l.auto_discount && Number(p.stock) === l.stock && price === l.list_price) return l; ch = true; return { ...l, stock: Number(p.stock), list_price: price, unit_price: l.unit_price === l.list_price || l.list_price === undefined ? price : l.unit_price, auto_discount: a, discount_pct: l.discount_pct === l.auto_discount ? a : l.discount_pct } }); return ch ? { ...o, lines } : o }) }, [cat.data, cat.isPlaceholderData])

  const late = (p: Row) => !!p.expiry_date && p.expiry_date < today()
  const add = async (p: Row) => {
    const has = d.lines.find(l => l.product_id === p.id)?.qty ?? 0
    if (!settings.allow_negative_stock && has + 1 > Number(p.stock)) { if (settings.pos_sound) beep(false); return say.bad(Number(p.stock) <= 0 ? `${p.name} is out of stock.` : `Only ${q3(p.stock)} of ${p.name} in stock.`) }
    if (late(p) && !has && !await say.ask({ title: `${p.name} has expired`, text: `It was good until ${date(p.expiry_date)}. Sell it anyway?`, yes: 'Sell anyway', danger: true })) return
    if (settings.pos_sound) beep()
    setD(o => ({ ...o, lines: o.lines.some(l => l.product_id === p.id) ? o.lines.map(l => l.product_id === p.id ? { ...l, qty: r3(l.qty + 1) } : l) : [...o.lines, toLine(p)] }))
  }
  const setLine = (i: number, x: Partial<CartLine>) => setD(o => ({ ...o, lines: o.lines.map((l, j) => j === i ? { ...l, ...x } : l) }))
  const scan = (text: string) => { const k = text.trim().toLowerCase(); if (!k) return false; const p = products.find(x => x.barcode?.toLowerCase() === k || x.sku.toLowerCase() === k); if (p) { void add(p); setFind(''); return true } return false }
  // A code read by the camera page arrives in the address
  const scanned = params.get('scan')
  useEffect(() => { if (scanned && cat.data) { if (!scan(scanned)) make ? setMissing(scanned) : say.bad(`No product has the code ${scanned}.`); setParams({}, { replace: true }) } /* eslint-disable-next-line */ }, [scanned, cat.data])
  const reset = () => { setD(fresh0); setCode(''); clientId.current = crypto.randomUUID() }
  /** Writes the sale down on this device, to send it later */
  const sellLater = async (payments: Row[]) => {
    const at = new Date().toISOString(), id = clientId.current, priced = local.lines, paid = payments.map(({ account_id, amount, reference }) => ({ account_id, amount, reference }))
    await keepSale({ id, by: me!.id, name: me!.full_name, total: due, sold_at: at, sale: { items: d.lines.map(lineOut), warehouse_id: wh, note: d.note, payments: paid } })
    qc.setQueryData<Row[]>(['rpc', 'counter_products', { p_warehouse: wh, p_customer: null }], o => o?.map(p => { const n = d.lines.find(l => l.product_id === p.id)?.qty; return n ? { ...p, stock: r3(Number(p.stock) - n) } : p }))
    return { later: true, sale: { number: `Bill ${id.slice(0, 6).toUpperCase()}`, created_at: at, customer_name: 'Walk-in customer', status: 'completed', gross: local.gross, item_discount: local.item_discount, order_discount: 0, coupon_discount: 0, tax: local.tax, round_off: local.round_off, shipping: 0, total: due, paid: due, due: 0, returned: 0 }, items: d.lines.map((l, i) => ({ ...l, id: i, discount: r2(r2(l.qty * l.unit_price) * l.discount_pct / 100), net: priced[i].net, tax: priced[i].tax, total: priced[i].total })) }
  }
  const sell = useAction(async (payments: Row[]): Promise<Row> => isOffline() ? sellLater(payments) : rpc('create_sale', { p: { ...cartArgs, client_id: clientId.current, warehouse_id: wh, note: d.note, delivery: !!d.delivery, delivery_address: d.delivery ? d.address : '', shipping: ship, held_id: d.held, payments } }), { done: r => { setPaying(false); setSheet(false); if (r.later) { setSlip(r as any); reset(); return } reset(); say.ok(`Sale ${r.number} is saved`); if (settings.pos_after !== 'stay') nav(`/sales/${r.id}?receipt=1${settings.pos_after === 'print' ? '&print=1' : ''}`) } })
  const hold = useAction(async () => { if (!d.held && (held.data?.length ?? 0) >= Number(settings.hold_limit ?? 100)) throw new Error(`You can hold ${settings.hold_limit} orders at a time. Finish one first.`); await save('held_orders', { label: `${d.lines.length} ${d.lines.length === 1 ? 'item' : 'items'}, ${money(due)}`, cart: { ...d, held: undefined } }); if (d.held) await rpcDropHeld(d.held) }, { done: () => { reset(); setSheet(false); say.ok('Order is on hold') }, failed: say.bad })
  const ready = d.lines.length > 0 && d.lines.every(l => l.qty > 0) && (!d.coupon || (fresh && !!quote.data)); const goPay = () => { if (!ready) return; sell.reset(); due === 0 ? sell.mutate([]) : setPaying(true) }
  // F keys, so a cashier can work without the mouse
  const keys = useRef<Record<string, () => void>>({}); keys.current = { F1: () => document.querySelector<HTMLInputElement>('#pos-find input')?.focus(), F2: () => document.getElementById('pos-customer')?.focus(), F4: () => { if (d.lines.length && !off && !hold.isPending) hold.mutate() }, F6: () => document.getElementById('pos-disc')?.focus(), F9: goPay }
  useEffect(() => { if (settings.pos_shortcuts === false) return; const k = (e: KeyboardEvent) => { const f = keys.current[e.key]; if (f && !document.querySelector('[role=dialog]')) { e.preventDefault(); f() } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [settings.pos_shortcuts])
  const left$ = (p: Row, out: boolean) => late(p) && !out ? 'Expired' : out ? 'Out of stock' : settings.pos_show_stock === false ? '' : `${q3(p.stock)} ${p.unit ?? ''}`; const quick = lay === 'quick', shown = quick && !find.trim() && !group ? [] : seen

  return <div className={cx('p-3 md:p-4 grid gap-4 items-start max-lg:pb-24', quick ? 'lg:grid-cols-[1fr_1.3fr]' : lay === 'left' ? 'lg:grid-cols-[380px_1fr]' : 'lg:grid-cols-[1fr_380px]')}>
    <section aria-label="Products" className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold me-auto">Point of sale</h1>
        <Pick className="w-44! max-sm:w-40!" label="Warehouse" from="warehouses" args={{ filters: [['active', 'eq', true]], order: 'name' }} empty="Warehouse" value={wh} onChange={v => { if (v !== wh) { setWh(v); if (d.lines.length) { reset(); say.ok('The order was cleared because the warehouse changed') } } }} />
        {make && <Button onClick={() => setMissing(seen.length ? '' : find)}><Plus size={16} />New product</Button>}
        <Button onClick={() => nav('/pos/scan')}><ScanBarcode size={16} />Camera scan</Button>
        {!off && <Button onClick={() => setShowHeld(true)}><Inbox size={16} />Held orders ({held.data?.length ?? 0})</Button>}</div>
      <form onSubmit={e => { e.preventDefault(); if (!scan(find)) { if (seen.length === 1) { void add(seen[0]); setFind('') } else if (!seen.length && find.trim()) make && cat.data ? setMissing(find) : say.bad('No product found.') } }}><div id="pos-find" className="[&>div]:w-full!"><SearchBox autoFocus={mouse} value={find} onChange={setFind} placeholder="Scan a barcode or search products" /></div></form>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Product categories">{[['', 'All'], ...groups].map(([id, name]) => <button key={id} aria-pressed={group === id} onClick={() => setGroup(id)} className={cx('h-10 px-4 rounded-lg border whitespace-nowrap font-medium', group === id ? 'bg-brand text-brand-ink border-brand' : 'bg-card border-line hover:bg-soft')}>{name}</button>)}</div>
      {!wh ? <Card><Empty>Choose a warehouse to start selling.</Empty></Card> : cat.isPending ? <Spinner /> : cat.error && !cat.data ? <ErrorBox error={off ? 'This warehouse was not opened on this device before, so its products are not here. Open the sales screen once with internet, and it works without it from then on.' : cat.error} /> : !seen.length ? <Card><Empty>{products.length ? 'No product matches.' : 'Add products first, then they show here.'}</Empty>{make && find.trim() && <div className="flex justify-center pb-6 px-4 -mt-4"><Button kind="main" className="max-w-full" onClick={() => setMissing(find)}><Plus size={16} className="shrink-0" /><span className="truncate">Add "{find.trim()}" as a new product</span></Button></div>}</Card>
        : quick && !shown.length ? <Card><Empty>Scan a barcode, or type a name to find a product.</Empty></Card>
        : lay === 'tiles' ? <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">{shown.slice(0, 200).map(p => { const out = Number(p.stock) <= 0 && !settings.allow_negative_stock; const n = d.lines.find(l => l.product_id === p.id)?.qty; return <li key={p.id}><button onClick={() => void add(p)} aria-label={`Add ${p.name}, ${money(withTax(p, p.sell_price))}`} className={cx('relative w-full h-28 rounded-2xl p-4 text-start flex flex-col justify-between border', tint(p.category_id ?? p.id), out && 'opacity-55')}><span className="font-semibold line-clamp-2">{p.name}</span><span className="flex justify-between items-baseline"><span className="text-base font-semibold">{money(withTax(p, p.sell_price))}</span><span className="text-xs opacity-80">{left$(p, out)}</span></span>{n ? <span className="absolute top-2 end-2 min-w-7 h-7 px-2 rounded-full bg-brand text-brand-ink grid place-items-center font-semibold">{q3(n)}</span> : null}</button></li> })}</ul>
        : lay === 'list' || quick ? <ul className="card divide-y divide-line">{shown.slice(0, 200).map(p => { const out = Number(p.stock) <= 0 && !settings.allow_negative_stock; return <li key={p.id}><button onClick={() => void add(p)} aria-label={`Add ${p.name}, ${money(withTax(p, p.sell_price))}`} className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-soft', out && 'opacity-55')}><Thumb src={p.image_url} name={p.name} /><span className="me-auto min-w-0"><span className="block font-medium truncate">{p.name}</span><span className="text-xs text-dim">{p.sku}</span></span><span className={cx('text-xs', out || late(p) ? 'text-bad' : 'text-dim')}>{left$(p, out)}</span><span className="font-semibold w-24 text-end">{money(withTax(p, p.sell_price))}</span></button></li> })}</ul>
        : <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{seen.slice(0, 200).map(p => { const out = Number(p.stock) <= 0 && !settings.allow_negative_stock; const n = d.lines.find(l => l.product_id === p.id)?.qty
          return <li key={p.id}><button onClick={() => void add(p)} aria-label={`Add ${p.name}, ${money(withTax(p, p.sell_price))}`} className={cx('card w-full h-full text-start overflow-hidden relative flex flex-col hover:border-brand', out && 'opacity-55')}>
            <div className={cx('aspect-[4/3] w-full shrink-0 grid place-items-center relative overflow-hidden', p.image_url ? 'bg-soft' : tint(p.category_id ?? p.id))}>{p.image_url ? <img src={p.image_url} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" /> : <span className="text-4xl font-semibold opacity-60 uppercase">{p.name.slice(0, 1)}</span>}</div>
            {n ? <span className="absolute top-2 end-2 min-w-7 h-7 px-2 rounded-full bg-brand text-brand-ink grid place-items-center font-semibold">{q3(n)}</span> : null}
            <div className="p-3 w-full"><p className="font-medium line-clamp-2">{p.name}</p><div className="flex justify-between items-baseline gap-2 mt-1"><span className="font-semibold">{money(withTax(p, p.sell_price))}</span><span className={cx('text-xs', out || late(p) ? 'text-bad' : 'text-dim')}>{left$(p, out)}</span></div>{Number(p.auto_discount) > 0 && <p className="text-xs text-good mt-0.5">{q3(p.auto_discount)}% off</p>}</div></button></li> })}</ul>}
      {seen.length > 200 && <p className="text-dim text-center">Showing the first 200. Search to narrow it down.</p>}
    </section>

    <aside aria-label="Order" className={cx(lay === 'left' && 'lg:order-first', 'card lg:sticky lg:top-20 flex flex-col lg:max-h-[calc(100vh-6rem)]', sheet ? 'max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:rounded-none max-lg:border-0 max-lg:overflow-y-auto max-lg:overscroll-contain' : 'max-lg:hidden')}>
      <div className="p-4 space-y-3 border-b border-line max-lg:sticky max-lg:top-0 max-lg:bg-card max-lg:z-10"><div className="flex items-center justify-between gap-2">{sheet && <Button small kind="quiet" className="lg:hidden -ms-2" aria-label="Back to the products" onClick={() => setSheet(false)}><ChevronLeft size={18} /></Button>}<h2 className="font-semibold text-base me-auto">Order</h2>{d.lines.length > 0 && <Button small kind="quiet" onClick={async () => { if (await say.ask({ title: 'Clear this order?', text: 'All items will be removed.', yes: 'Clear', danger: true })) reset() }}><Trash2 size={14} />Clear</Button>}</div>
        {off ? <p className="text-dim">Walk-in customer. Choosing one needs internet.</p> : <CustomerPick id="pos-customer" value={d.customer} onChange={customer => setD(o => ({ ...o, customer }))} />}</div>
      <ul aria-label="Order items" className="flex-1 lg:overflow-y-auto min-h-24 divide-y divide-line">{!d.lines.length && <li className="p-6 text-center text-dim">Tap a product to add it.</li>}
        {d.lines.map((l, i) => <li key={l.product_id} className="flex items-center gap-2 px-4 py-2.5"><Thumb src={l.image_url} name={l.name} /><button className="min-w-0 flex-1 text-start" onClick={() => setEditing(i)} aria-label={`Edit ${l.name}`}><span className="block truncate font-medium">{l.name}</span><span className="text-dim text-xs">{money(l.unit_price)}{!l.tax_inclusive && l.tax_rate > 0 && ` + ${q3(l.tax_rate)}% tax`}{l.discount_pct > 0 && ` · ${q3(l.discount_pct)}% off`}</span></button>
          <div className="flex items-center gap-1"><Button small className="w-8 px-0!" aria-label={`Less ${l.name}`} onClick={() => l.qty <= 1 ? setD(o => ({ ...o, lines: o.lines.filter((_, j) => j !== i) })) : setLine(i, { qty: r3(l.qty - 1) })}><Minus size={14} /></Button><span className="w-9 text-center tabular-nums">{q3(l.qty)}</span><Button small className="w-8 px-0!" aria-label={`More ${l.name}`} disabled={!settings.allow_negative_stock && l.stock !== undefined && l.qty + 1 > l.stock} onClick={() => setLine(i, { qty: r3(l.qty + 1) })}><Plus size={14} /></Button></div>
          <span className="w-20 text-end tabular-nums font-medium">{money(r2(r2(l.qty * l.unit_price) * (1 - l.discount_pct / 100)))}</span></li>)}</ul>
      <div className="p-4 border-t border-line space-y-3">
        {!off && <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setD(o => ({ ...o, coupon: code.trim().toUpperCase() })) }}><input aria-label="Coupon code" className="field uppercase" placeholder="Coupon code" value={code} onChange={e => setCode(e.target.value)} />{d.coupon ? <Button onClick={() => { setCode(''); setD(o => ({ ...o, coupon: '' })) }}>Remove</Button> : <Button type="submit" disabled={!code.trim()}><Tag size={14} />Apply</Button>}</form>}
        {d.coupon && quote.error && <ErrorBox error={quote.error} />}
        {!off && can('sales.discount') && <div className="flex items-center justify-between gap-3"><label htmlFor="pos-disc" className="text-dim">Extra discount</label><input id="pos-disc" type="number" min={0} step="0.01" className="field w-28! text-end" placeholder="0" value={d.discount} onChange={e => setD(o => ({ ...o, discount: e.target.value }))} /></div>}
        {!off && <div><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={!!d.delivery} onChange={e => setD(o => ({ ...o, delivery: e.target.checked }))} />Deliver this order</label>{d.delivery && <div className="grid grid-cols-[1fr_7rem] gap-2 mt-2"><input aria-label="Delivery address" className="field" placeholder="Address" value={d.address ?? ''} onChange={e => setD(o => ({ ...o, address: e.target.value }))} /><input aria-label="Delivery charge" type="number" min={0} step="0.01" className="field text-end" placeholder="Charge" value={d.shipping ?? ''} onChange={e => setD(o => ({ ...o, shipping: e.target.value }))} /></div>}</div>}
        <dl className="space-y-1">{([['Subtotal', t.gross], ['Item discounts', -t.item_discount], ['Extra discount', -local.discount], ['Coupon', -t.coupon_discount], ...taxRows(r2(t.gross - t.item_discount - local.discount - t.coupon_discount), t.tax, r2(t.total - t.round_off)), ['Rounding', t.round_off], ['Delivery', ship]] as [string, number][]).filter(([k, v]) => k === 'Subtotal' || v).map(([k, v]) => <div key={k} className="flex justify-between text-dim"><dt>{k}</dt><dd className="tabular-nums">{money(v)}</dd></div>)}<div className="flex justify-between text-lg font-semibold pt-1"><dt>Total</dt><dd className="tabular-nums" data-testid="pos-total">{money(due)}</dd></div>{other && due > 0 && <div className="flex justify-between text-dim"><dt>In {other.name}</dt><dd className="tabular-nums">{moneyIn(due / Number(other.rate), other.code)}</dd></div>}{points && <div className="flex justify-between text-dim"><dt>Points</dt><dd>{points.have}</dd></div>}</dl>
        <div className="grid grid-cols-[auto_1fr] gap-2"><Button disabled={!d.lines.length || off} busy={hold.isPending} onClick={() => hold.mutate()}><PauseCircle size={16} />Hold</Button><Button kind="main" disabled={!ready} onClick={goPay}>Take payment</Button></div>
        {settings.pos_shortcuts !== false && <p className="hidden lg:block text-xs text-dim text-center">F1 search, F2 customer, F4 hold, F6 discount, F9 pay</p>}
      </div>
    </aside>

    {!sheet && <div className="no-print lg:hidden fixed inset-x-0 bottom-0 z-30 bg-card border-t border-line p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"><Button kind="main" className="w-full h-12! justify-between!" disabled={!d.lines.length} onClick={() => setSheet(true)}><span className="inline-flex items-center gap-2"><ShoppingCart size={18} />{d.lines.length ? `View order (${q3(count)})` : 'No items yet'}</span><span className="tabular-nums text-base">{money(due)}</span></Button></div>}
    {slip && <Modal title="Sold without internet" onClose={() => setSlip(null)} footer={<><Button onClick={() => window.print()}><Printer size={16} />Print</Button><Button kind="main" onClick={() => setSlip(null)}>Next customer</Button></>}><p className="mb-4 no-print">The sale is kept on this device and sent when the internet is back. It gets its invoice number then.</p><ReceiptPaper sale={slip.sale} items={slip.items} /></Modal>}
    {paying && <PayModal gift={!off} points={off ? undefined : points} title="Payment" total={due} allowDue={!!d.customer} busy={sell.isPending} error={sell.error} onClose={() => setPaying(false)} onPay={p => sell.mutate(p)} />}
    {editing !== null && d.lines[editing] && <EditLine line={d.lines[editing]} full={can('sales.discount')} onClose={() => setEditing(null)} onSave={x => { setLine(editing, x); setEditing(null) }} onRemove={() => { setD(o => ({ ...o, lines: o.lines.filter((_, j) => j !== editing) })); setEditing(null) }} />}
    {missing !== null && <QuickProduct start={missing} warehouse={wh} customer={d.customer} onAdd={p => { setFind(''); void add(p) }} onClose={() => setMissing(null)} />}
    {showHeld && <Modal title="Held orders" onClose={() => setShowHeld(false)}>{!held.data?.length ? <Empty>No orders on hold.</Empty> : <ul className="divide-y divide-line">{held.data.map(h => <li key={h.id} className="flex items-center gap-2 py-3"><div className="me-auto"><p className="font-medium">{h.label}</p><p className="text-xs text-dim">{stamp(h.created_at)}</p></div>
      <Button small kind="danger" onClick={async () => { if (!await say.ask({ title: 'Delete this held order?', text: h.label, yes: 'Delete', danger: true })) return; try { await rpcDropHeld(h.id); await held.refetch() } catch (e) { say.bad(e) } }}>Delete</Button><Button small kind="main" onClick={() => { if (d.lines.length) return say.bad('Finish, hold or clear the current order first.'); const c = h.cart as Draft, gone = c.lines.filter(l => !products.some(p => p.id === l.product_id)); if (gone.length) say.bad(`No longer for sale, so left out: ${gone.map(l => l.name).join(', ')}.`); setD({ ...blank, ...c, lines: c.lines.filter(l => products.some(p => p.id === l.product_id)).map(l => ({ ...l, stock: Number(products.find(p => p.id === l.product_id)!.stock) })), held: h.id }); setCode(c.coupon ?? ''); setShowHeld(false); setSheet(true) }}>Open</Button></li>)}</ul>}</Modal>}
  </div>
}
const TINTS = ['bg-brand-soft text-brand border-brand/20', 'bg-good-soft text-good border-good/20', 'bg-warn-soft text-warn border-warn/20', 'bg-bad-soft text-bad border-bad/20', 'bg-soft text-ink border-line']
export const tint = (k: string) => TINTS[[...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]
async function rpcDropHeld(id: string) { const { remove } = await import('../lib/api'); await remove('held_orders', id) }

export function EditLine({ line, full, onClose, onSave, onRemove }: { line: CartLine; full: boolean; onClose: () => void; onSave: (x: Partial<CartLine>) => void; onRemove: () => void }) {
  const [q, setQ] = useState(String(line.qty)), [p, setP] = useState(String(line.unit_price)), [d, setD] = useState(String(line.discount_pct)), [bad, setBad] = useState('')
  const ok = () => { const n = Number(q); if (!(n > 0)) return setBad('Enter a quantity.'); if (!line.allow_decimal && !Number.isInteger(n)) return setBad('This is sold in whole units.'); if (!(Number(p) >= 0) || !(Number(d) >= 0 && Number(d) <= 100)) return setBad('Check the price and discount.'); onSave({ qty: n, unit_price: r2(Number(p)), discount_pct: r2(Number(d)) }) }
  return <Modal title={line.name} onClose={onClose} footer={<><Button className="me-auto" onClick={onRemove}><Trash2 size={15} />Remove</Button><Button kind="main" onClick={ok}>Update</Button></>}><form className="space-y-3" onSubmit={e => { e.preventDefault(); ok() }}><ErrorBox error={bad} />
    <Field label={`Quantity${line.unit ? ` (${line.unit})` : ''}`}>{id => <input id={id} type="number" step={line.allow_decimal ? '0.001' : '1'} className="field" value={q} onChange={e => setQ(e.target.value)} />}</Field>
    {full && <div className="grid grid-cols-2 gap-3"><Field label="Price">{id => <input id={id} type="number" step="0.01" className="field" value={p} onChange={e => setP(e.target.value)} />}</Field><Field label="Discount %">{id => <input id={id} type="number" step="0.01" className="field" value={d} onChange={e => setD(e.target.value)} />}</Field></div>}<button type="submit" className="sr-only">Update</button></form></Modal>
}

export function ScanPage() {
  const nav = useNavigate(), say = useSay(); const [code, setCode] = useState('')
  return <div className="p-4 max-w-xl mx-auto space-y-4"><h1 className="text-xl font-semibold">Scan a barcode</h1><Camera onCode={c => nav(`/pos?scan=${encodeURIComponent(c)}`)} otherwise="A USB or Bluetooth scanner works everywhere: click the search box on the sales screen and scan. You can also type the code below." />
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (code.trim()) nav(`/pos?scan=${encodeURIComponent(code.trim())}`); else say.bad('Type a barcode or SKU first.') }}><input aria-label="Barcode" className="field" placeholder="Type a barcode or SKU" value={code} onChange={e => setCode(e.target.value)} /><Button kind="main" type="submit">Add</Button></form><Button onClick={() => nav('/pos')}>Back to sales screen</Button></div>
}
