import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useList, type Filter, type Row } from '../lib/api'
import { money, qty } from '../lib/format'
import { withTax } from '../lib/pricing'
import { useAuth } from '../lib/auth'
import { mayAdd, QuickProduct, type QuickFor } from './QuickProduct'
import { ErrorBox, Thumb, useDebounced } from './ui'

/** Search box that adds products to a document. `local` gives a ready list (the sales screen's); otherwise it searches the server. */
export function ProductAdder({ onAdd, local, note, single, quick }: { onAdd: (p: Row) => void; local?: Row[]; note?: (p: Row) => string; /** Leave combo packs out, because they have no stock of their own */ single?: boolean; /** Lets somebody add a product that is not there yet, without leaving the page */ quick?: QuickFor }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [fresh, setFresh] = useState<string | null>(null), { can } = useAuth(); const s = useDebounced(q, 200), make = !!quick && (quick.buying || !!quick.warehouse) && mayAdd(can)
  const res = useList('v_products', { search: s, filters: [['status', 'eq', 'active'], ['is_heading', 'eq', false], ...(single ? [['is_combo', 'eq', false] as Filter] : [])], order: 'full_name', size: 8 }, !local && open)
  const k = q.trim().toLowerCase()
  const rows = local ? local.filter(p => !k || `${p.name} ${p.sku} ${p.barcode ?? ''}`.toLowerCase().includes(k)).slice(0, 8) : (res.data?.rows ?? []).map(p => ({ ...p, name: p.full_name }))
  const add = (p: Row) => { onAdd(p); setQ(''); setOpen(false) }
  return <div className="relative" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <input aria-label="Add a product" className="field" placeholder="Add a product by name, SKU or barcode" value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const exact = rows.find((r: Row) => r.barcode?.toLowerCase() === k || r.sku?.toLowerCase() === k); if (exact ?? rows[0]) add(exact ?? rows[0]); else if (make && k && s === q && !res.isFetching) { setFresh(q); setOpen(false) } } if (e.key === 'Escape') setOpen(false) }} />
    {res.error && <ErrorBox error={res.error} />}
    {open && <ul className="absolute z-20 mt-1 w-full card shadow-lg max-h-72 overflow-y-auto">{!rows.length && <li className="px-3 py-3 text-dim">{res.isFetching ? 'Searching...' : 'No product found.'}</li>}{rows.map((p: Row) => <li key={p.id}><button type="button" className="flex w-full items-center gap-2 px-3 py-2 hover:bg-soft text-start" onClick={() => add(p)}><Thumb src={p.image_url} name={p.name} size={30} /><span className="me-auto min-w-0"><span className="block truncate">{p.name}</span><span className="text-xs text-dim">{p.sku}</span></span><span className="text-dim text-xs">{note ? note(p) : `${qty(p.stock)} in stock · ${money(withTax(p, p.sell_price))}`}</span></button></li>)}
      {make && k && <li className="border-t border-line sticky bottom-0 bg-card"><button type="button" className="flex w-full items-center gap-2 px-3 py-2.5 hover:bg-soft text-start text-brand font-medium" onClick={() => { setFresh(q); setOpen(false) }}><Plus size={16} className="shrink-0" /><span className="truncate">Add "{q.trim()}" as a new product</span></button></li>}</ul>}
    {fresh !== null && <QuickProduct {...quick} start={fresh} onAdd={add} onClose={() => setFresh(null)} />}
  </div>
}
export const RemoveLine = ({ name, onClick }: { name: string; onClick: () => void }) => <button type="button" className="p-2 text-dim hover:text-bad" aria-label={`Remove ${name}`} onClick={onClick}><Trash2 size={16} /></button>
export const NumCell = ({ label, value, onChange, step = 'any', w = 'w-24!' }: { label: string; value: any; onChange: (v: string) => void; step?: string; w?: string }) => <input aria-label={label} type="number" min={0} step={step} className={`field ${w} max-sm:w-full! text-end`} value={value} onChange={e => onChange(e.target.value)} />
