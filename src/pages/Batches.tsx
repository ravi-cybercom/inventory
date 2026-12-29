import { useState } from 'react'
import { useNavigate } from 'react-router'
import { rpc, useAction, useAll, type Filter, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, date, money, qty, today } from '../lib/format'
import { r3 } from '../lib/pricing'
import { Button, Card, Empty, ErrorBox, Field, Modal, Pick, Table, useSay, type Col } from '../components/ui'
import { DateInput } from '../components/DateInput'
import { Resource } from '../components/Resource'
import { productCell } from './Products'

const DAY = 86400000
/** A date with how far away it is, red when it has passed */
export const Expiry = ({ d }: { d?: string | null }) => { if (!d) return <span className="text-dim">No date</span>; const n = Math.round((Date.parse(d) - Date.parse(today())) / DAY); return <span className={n < 0 ? 'text-bad font-medium' : n <= 30 ? 'text-warn font-medium' : ''}>{date(d)}<span className="block text-xs">{n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} ago` : n === 0 ? 'Today' : `In ${n} ${n === 1 ? 'day' : 'days'}`}</span></span> }
function ThrowModal({ b, onClose }: { b: Row; onClose: () => void }) {
  const say = useSay(); const [n, setN] = useState(String(Number(b.qty))), [why, setWhy] = useState('Expired'); const act = useAction(() => rpc('throw_batch', { p_id: b.id, p_qty: Number(n), p_reason: why }), { done: () => { say.ok('Taken out of the stock'); onClose() } })
  return <Modal title="Take this batch out of the stock" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="danger" busy={act.isPending} onClick={() => act.mutate()}>Take out</Button></>}><div className="space-y-3"><ErrorBox error={act.error} /><p><b className="font-semibold">{b.product_name}</b>{b.batch_no && `, batch ${b.batch_no}`}. There {Number(b.qty) === 1 ? 'is' : 'are'} {qty(b.qty)} {b.unit}, worth {money(b.value)}.</p><div className="grid grid-cols-2 gap-3"><Field label="Quantity">{id => <input id={id} type="number" min={0} max={Number(b.qty)} step="any" className="field" value={n} onChange={e => setN(e.target.value)} />}</Field><Field label="Reason">{id => <input id={id} className="field" value={why} onChange={e => setWhy(e.target.value)} />}</Field></div></div></Modal>
}
export function BatchModal({ b, onClose }: { b: Row; onClose: () => void }) {
  const say = useSay(); const [v, set] = useState<Row>({ batch_no: '', expiry_date: '', qty: '', warehouse_id: '', ...b }); const act = useAction(() => rpc('save_batch', { p: { id: b.id ?? '', product_id: b.product_id, warehouse_id: v.warehouse_id, batch_no: v.batch_no, expiry_date: v.expiry_date, qty: v.qty } }), { done: () => { say.ok('Batch saved'); onClose() } })
  return <Modal title={b.id ? 'Edit batch' : 'Add a batch'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="main" busy={act.isPending} onClick={() => act.mutate()}>Save</Button></>}><div className="space-y-3"><ErrorBox error={act.error} /><p className="font-medium">{b.product_name}</p><div className="grid sm:grid-cols-2 gap-3"><Field label="Batch number">{id => <input id={id} className="field" value={v.batch_no ?? ''} onChange={e => set({ ...v, batch_no: e.target.value })} />}</Field><Field label="Expiry date">{id => <DateInput id={id} value={v.expiry_date ?? ''} onChange={d => set({ ...v, expiry_date: d })} />}</Field>{!b.id && <><Field label="Warehouse">{id => <Pick id={id} from="warehouses" args={{ filters: [['active', 'eq', true]], order: 'name' }} value={v.warehouse_id} onChange={x => set({ ...v, warehouse_id: x })} />}</Field><Field label="How many of them">{id => <input id={id} type="number" min={0} step="any" className="field" value={v.qty} onChange={e => set({ ...v, qty: e.target.value })} />}</Field></>}</div></div></Modal>
}
const cols: Col[] = [{ key: 'product_name', label: 'Product', render: productCell, csv: r => r.product_name }, { key: 'batch_no', label: 'Batch', render: r => r.batch_no ?? '-' }, { key: 'expiry_date', label: 'Expires', render: r => <Expiry d={r.expiry_date} />, csv: r => r.expiry_date }, { key: 'warehouse_name', label: 'Warehouse' }, { key: 'qty', label: 'Quantity', num: true, render: r => `${qty(r.qty)} ${r.unit ?? ''}`, csv: r => r.qty }, { key: 'value', label: 'Value', num: true, render: r => money(r.value) }]
function useBatchTools() {
  const { can } = useAuth(), [out, setOut] = useState<Row | null>(null), [edit, setEdit] = useState<Row | null>(null), may = can('stock.manage')
  return { tools: (r: Row) => may && <><Button small onClick={() => setEdit(r)}>Edit</Button><Button small kind="danger" onClick={() => setOut(r)}>Take out</Button></>, modals: <>{out && <ThrowModal b={out} onClose={() => setOut(null)} />}{edit && <BatchModal b={edit} onClose={() => setEdit(null)} />}</> }
}
const by = (k: number): Filter[] => [['expiry_date', 'lte', addDays(today(), k)]]
export function Batches() { const nav = useNavigate(), t = useBatchTools(); return <><Resource title="Batches" single="batch" sub="What expires first is sold first" view="v_batches" search order="expiry_date" noAdd empty="No batches yet. They come in with the batch number or expiry date on a purchase." pickers={[{ key: 'warehouse_id', label: 'All warehouses', from: 'warehouses' }]} onRow={r => nav(`/products/${r.product_id}`)} cols={cols} rowActions={t.tools} />{t.modals}</> }
export function Expired() { const nav = useNavigate(), t = useBatchTools(); return <><Resource title="Expired products" single="batch" view="v_batches" search order="expiry_date" tabs={{ key: 'expiry_date', items: [['gone', 'Already expired'], ['soon', 'Within 30 days'], ['later', 'Within 90 days']], with: { gone: by(-1), soon: by(30), later: by(90) } }} noAdd empty="Nothing expires in this time." onRow={r => nav(`/products/${r.product_id}`)} cols={cols} rowActions={t.tools} />{t.modals}</> }

/** The batches of one product, and what has no date yet */
export function ProductBatches({ p, stock }: { p: Row; stock: Row[] }) {
  const { can } = useAuth(), t = useBatchTools(), q = useAll('v_batches', { filters: [['product_id', 'eq', p.id]], order: 'expiry_date' }), [add, setAdd] = useState<Row | null>(null); const rows = q.data ?? [], loose = stock.map((s): Row => ({ ...s, left: r3(Number(s.qty) - rows.filter(b => b.warehouse_id === s.warehouse_id).reduce((a, b) => a + Number(b.qty), 0)) })).filter(s => s.left > 0)
  if (!q.data || (!rows.length && !can('stock.manage'))) return null
  return <Card title="Batches and expiry" pad={false} actions={can('stock.manage') && loose.length > 0 && <Button small onClick={() => setAdd({ product_id: p.id, product_name: p.full_name, warehouse_id: loose[0].warehouse_id, qty: String(loose[0].left) })}>Add a batch</Button>}>{!rows.length ? <Empty>No batches. Add one if these goods expire or have a batch number.</Empty> : <Table rows={rows} cols={[...cols.slice(1, 5), { key: '_a', label: '', render: r => <span className="flex justify-end gap-2">{t.tools(r)}</span> }]} />}{rows.length > 0 && loose.map(s => <p key={s.warehouse_id} className="px-4 py-3 border-t border-line text-dim">{qty(s.left)} {p.unit} in {s.warehouse_name} {s.left === 1 ? 'has' : 'have'} no batch.</p>)}{t.modals}{add && <BatchModal b={add} onClose={() => setAdd(null)} />}</Card>
}
