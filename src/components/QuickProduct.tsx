import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { one, rpc, useAction, useAll, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money, qty } from '../lib/format'
import { isGst } from '../lib/gst'
import { t } from '../lib/i18n'
import { withTax } from '../lib/pricing'
import { safeGet, safeSet } from './Layout'
import { Button, ErrorBox, Field, Modal, Pick, useSay } from './ui'

/** Where a new product goes: on a bill, or on an order to a supplier */
export interface QuickFor { warehouse?: string; customer?: string; buying?: boolean; /** An offer needs no stock yet */ quote?: boolean }
/** Who may add a product from a bill. Without this right the search only says that nothing was found. */
export const mayAdd = (can: (...p: string[]) => boolean) => can('products.manage', 'products.add')
const last = (): Row => { try { return JSON.parse(safeGet('quick-product') ?? '{}') ?? {} } catch { return {} } }
/** What was searched for is a barcode when it is only digits, else it is the name */
export const guess = (text: string): Row => { const s = text.trim(); return /^\d{6,14}$/.test(s) ? { barcode: s } : { name: s ? s[0].toUpperCase() + s.slice(1) : '' } }

/** The few things a product needs to be on a bill. The rest can wait: whoever looks after the products is told about it. */
export function QuickProduct({ start, warehouse = '', customer = '', buying, quote, onAdd, onClose }: QuickFor & { start: string; onAdd: (p: Row) => void; onClose: () => void }) {
  const { can, settings } = useAuth(), say = useSay(), qc = useQueryClient(), boss = can('products.manage'), stocked = !buying && !quote && !settings.allow_negative_stock, gst = isGst(settings)
  const taxes = useAll('taxes', { filters: [['active', 'eq', true]], order: 'rate' }), units = useAll('units', { order: 'name' })
  const [v, setV] = useState<Row>(() => ({ name: '', barcode: '', sell_price: '', cost_price: '', tax_id: '', tax_inclusive: false, unit_id: '', category_id: '', hsn_code: '', opening_stock: buying || quote ? '' : '1', ...last(), ...guess(start) })), [more, setMore] = useState(false), [bad, setBad] = useState('')
  const set = (x: Row) => setV(o => ({ ...o, ...x })), rate = Number(taxes.data?.find(x => x.id === v.tax_id)?.rate ?? 0), unit = units.data?.find(u => u.id === v.unit_id), pays = withTax({ tax_inclusive: v.tax_inclusive, tax_rate: rate }, v.sell_price)
  // most things are sold by the piece; a tax or unit that is gone since last time is not chosen again
  useEffect(() => { if (units.data) setV(o => units.data!.some(u => u.id === o.unit_id) ? o : { ...o, unit_id: units.data!.find(u => u.gst_code === 'PCS')?.id ?? '' }) }, [units.data])
  useEffect(() => { if (taxes.data) setV(o => !o.tax_id || taxes.data!.some(x => x.id === o.tax_id) ? o : { ...o, tax_id: '' }) }, [taxes.data])
  const act = useAction(async () => {
    const id = await rpc<string>('quick_product', { p: { ...v, buying: !!buying, warehouse_id: warehouse } })
    if (buying) { const p = await one('v_products', id); return { ...p, name: p.full_name } as Row }
    const args = { p_warehouse: warehouse, p_customer: customer || null }, rows = await rpc<Row[]>('counter_products', args); qc.setQueryData(['rpc', 'counter_products', args], rows)
    const p = rows.find(x => x.id === id); if (!p) throw new Error('The product is saved, but it cannot be sold here yet. Look at it under Products.'); return p
  }, { done: p => { safeSet('quick-product', JSON.stringify({ tax_id: v.tax_id, tax_inclusive: v.tax_inclusive, unit_id: v.unit_id })); say.ok(`${p.name} is added`); onAdd(p); onClose() } })
  const go = () => {
    setBad(''); act.reset()
    if (!v.name.trim()) return setBad('Enter the name of the product.')
    if (!buying && !(Number(v.sell_price) > 0)) return setBad('Enter the selling price.')
    if (gst && !v.tax_id) return setBad('Choose the tax. There is "No tax" for goods without it.')
    if (stocked && !(Number(v.opening_stock) > 0)) return setBad('Enter how many you have. Without stock it cannot be on the bill.')
    act.mutate()
  }
  const num = (k: string, label: string, p: { required?: boolean; hint?: string } = {}) => <Field label={label} {...p}>{id => <input id={id} type="number" inputMode="decimal" min={0} step="any" className="field" value={v[k]} onChange={e => set({ [k]: e.target.value })} />}</Field>
  const code = <Field label="Barcode">{id => <input id={id} className="field" value={v.barcode} onChange={e => set({ barcode: e.target.value })} onKeyDown={e => e.key === 'Enter' && e.preventDefault()} />}</Field>
  return <Modal title="New product" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" form="quick-product" busy={act.isPending}>{buying ? 'Add to the order' : quote ? 'Add to the quotation' : 'Add to the bill'}</Button></>}>
    <form id="quick-product" noValidate className="space-y-3" onSubmit={e => { e.preventDefault(); e.stopPropagation(); go() }}><ErrorBox error={bad || act.error} />
      <Field label="Product name" required>{id => <input id={id} className="field" value={v.name} onChange={e => set({ name: e.target.value })} />}</Field>
      <div className="grid grid-cols-2 gap-3">
        {buying ? num('cost_price', 'Cost without tax') : num('sell_price', 'Selling price', { required: true })}
        <Field label="Tax" required={gst}>{id => <Pick id={id} from="taxes" args={{ filters: [['active', 'eq', true]], order: 'rate' }} value={v.tax_id} onChange={x => set({ tax_id: x })} />}</Field>
        {buying ? num('sell_price', 'Selling price', { hint: 'It can be sold once it has one.' }) : num('opening_stock', unit?.short_name ? `${t('In stock now')} (${unit.short_name})` : 'In stock now', { required: stocked, hint: quote ? undefined : 'Count what goes on this bill too.' })}
        {(v.barcode || more) && code}</div>
      <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={!!v.tax_inclusive} onChange={e => set({ tax_inclusive: e.target.checked })} />{t('Selling price includes tax')}</label>
      {Number(v.sell_price) > 0 && rate > 0 && <p className="rounded-lg bg-soft px-3 py-2">The customer pays <b className="font-semibold">{money(pays)}</b>, with {qty(rate)}% tax in it.</p>}
      {more ? <div className="grid grid-cols-2 gap-3"><Field label="Unit">{id => <Pick id={id} from="units" value={v.unit_id} onChange={x => set({ unit_id: x })} />}</Field>
        <Field label="HSN code" hint="4 to 8 digits, for GST bills.">{id => <input id={id} className="field" inputMode="numeric" value={v.hsn_code} onChange={e => set({ hsn_code: e.target.value })} />}</Field>
        <Field label="Category">{id => <Pick id={id} from="v_categories" args={{ filters: [['active', 'eq', true]], order: 'name' }} text={c => c.parent_name ? `${c.parent_name} / ${c.name}` : c.name} value={v.category_id} onChange={x => set({ category_id: x })} />}</Field>
        {boss && !buying && num('cost_price', 'Cost price')}</div>
        : <button type="button" className="text-brand font-medium" onClick={() => setMore(true)}>{t('More details')}</button>}
    </form></Modal>
}
