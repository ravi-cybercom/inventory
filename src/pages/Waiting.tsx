import { useState } from 'react'
import { useNavigate } from 'react-router'
import { MessageCircle } from 'lucide-react'
import { rpc, useAction, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ago, date, money, qty, stamp } from '../lib/format'
import { useAll } from '../lib/api'
import { Badge, Button, ErrorBox, Modal, Table, useSay } from '../components/ui'
import { Resource } from '../components/Resource'
import { SendMessage } from '../components/SendMessage'
import { productCell } from './Products'

/** People who asked in the online shop to hear when something is back */
export function StockAlerts() {
  const { can, settings } = useAuth(), [to, setTo] = useState<Row | null>(null); const told = useAction((id: string) => rpc('told_back_in_stock', { p_id: id }))
  return <><Resource title="Waiting for stock" single="request" act={r => r.status === 'waiting' && r.back} sub="Visitors of the online shop who want to know when a product is back" view="v_stock_alerts" table="stock_alerts" perm="sales.manage" noAdd search order="created_at" empty="Nobody is waiting." tabs={{ key: 'status', items: [['back', 'Back in stock'], ['waiting', 'Still waiting'], ['told', 'Told']], with: { back: [['status', 'eq', 'waiting'], ['back', 'eq', true]], waiting: [['status', 'eq', 'waiting'], ['back', 'eq', false]] } }} rowActions={r => r.status === 'waiting' && r.back && can('sales.manage') && <Button small kind="main" onClick={() => setTo(r)}><MessageCircle size={14} /><span className="max-sm:sr-only">Tell them</span></Button>} cols={[{ key: 'product_name', label: 'Product', render: productCell, csv: r => r.product_name }, { key: 'name', label: 'Name' }, { key: 'phone', label: 'Phone' }, { key: 'created_at', label: 'Asked', render: r => ago(r.created_at) }, { key: 'told_at', label: 'Told', render: r => r.told_at ? date(r.told_at) : '-' }]} />
    {to && <SendMessage about="customer" text={`Hello ${to.name},\nGood news: ${to.product_name} is back in stock at ${settings.company_name}. Shall we keep one for you?`} phone={to.phone} values={{ customer: to.name }} onSent={() => told.mutate(to.id)} onClose={() => setTo(null)} />}</>
}
/** Sales made without internet that no longer fitted when they arrived */
export function OfflineSales() {
  const { can } = useAuth(), say = useSay(), nav = useNavigate(), [open, set] = useState<Row | null>(null), names = useAll('v_products', { filters: [['id', 'in', (open?.sale.items ?? []).map((i: Row) => i.product_id)]], order: 'full_name', columns: 'id,full_name' }, !!open)
  const act = useAction((ok: boolean) => rpc<string | null>('settle_offline_sale', { p_id: open!.id, p_ok: ok }), { done: (_, ok) => { say.ok(ok ? 'The sale is recorded as it happened' : 'The sale is left out'); set(null) } })
  const drop = async () => { if (await say.ask({ title: 'Leave this sale out?', text: `The shop took ${money(open!.total)} for it, and that will not be in the books or the stock.`, yes: 'Leave out', danger: true })) act.mutate(false) }
  return <><Resource title="Sales without internet" single="sale" sub="These were made while the internet was away, and could not be recorded just like that" view="v_offline_sales" search order="sold_at" asc={false} noAdd empty="Nothing to check." tabs={{ key: 'status', items: [['waiting', 'To check'], ['recorded', 'Recorded'], ['dropped', 'Left out']] }} onRow={r => r.sale_id ? nav(`/sales/${r.sale_id}`) : set(r)} cols={[{ key: 'sold_at', label: 'Sold', render: r => stamp(r.sold_at) }, { key: 'user_name', label: 'By', render: r => r.user_name ?? '-' }, { key: 'total', label: 'Total', num: true, render: r => money(r.total) }, { key: 'reason', label: 'Why it waits' }, { key: 'status', label: 'Status', render: r => <Badge s={r.status} /> }]} />
    {open && <Modal title={`Sale of ${money(open.total)}`} onClose={() => set(null)} footer={open.status === 'waiting' && can('sales.manage') ? <><Button busy={act.isPending} onClick={() => void drop()}>Leave out</Button><Button kind="main" busy={act.isPending} onClick={() => act.mutate(true)}>Record it as it happened</Button></> : undefined}><div className="space-y-4"><ErrorBox error={act.error} /><p>{open.user_name ?? 'Someone'} sold this on {stamp(open.sold_at)}.</p><p className="rounded-lg bg-warn-soft text-warn p-3">{open.reason}</p><Table rows={(open.sale.items as Row[]).map((i, n) => ({ ...i, id: n, name: names.data?.find(p => p.id === i.product_id)?.full_name ?? 'Product' }))} cols={[{ key: 'name', label: 'Product' }, { key: 'qty', label: 'Qty', num: true, render: r => qty(r.qty) }, { key: 'unit_price', label: 'Price', num: true, render: r => money(r.unit_price) }]} />{open.status === 'waiting' && <p className="text-dim">Recording it keeps the price that was paid. If there was not enough stock, the stock goes below zero, so count those products afterwards.</p>}</div></Modal>}</>
}
