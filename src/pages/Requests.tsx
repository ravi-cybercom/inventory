import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { rpc, useAction, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money, qty, stamp } from '../lib/format'
import { Badge, Button, ErrorBox, Modal, Table, useSay } from '../components/ui'
import { MethodButtons } from '../components/Payment'
import { Resource } from '../components/Resource'

/** People at the counter ask for a refund here; someone with the right to refund decides. */
export function RefundRequests({ tabs }: { tabs?: ReactNode }) {
  const { can } = useAuth(), say = useSay(); const [open, set] = useState<Row | null>(null), [acc, setAcc] = useState('')
  const go = useAction((ok: boolean) => rpc('decide_refund', { p_id: open!.id, p_ok: ok, p_account: ok ? acc || null : null }), { done: (_, ok) => { set(null); setAcc(''); say.ok(ok ? 'Refunded, and the return is saved' : 'The request is turned down') } }); const mine = open?.status === 'requested' && can('sales.refund')
  return <>{tabs && <div className="px-4 md:px-6 pt-4 md:pt-6 -mb-2 max-w-[1500px] mx-auto no-print">{tabs}</div>}
    <Resource stats="refunds" title="Refund requests" single="request" sub="To ask for one, open the sale and choose Ask for a refund." view="v_refund_requests" search order="created_at" asc={false} noAdd onRow={r => { go.reset(); set(r) }} tabs={{ key: 'status', items: [['', 'All'], ['requested', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected']] }} empty="Nobody has asked for a refund."
      cols={[{ key: 'number', label: 'Request' }, { key: 'created_at', label: 'Asked', render: r => stamp(r.created_at) }, { key: 'sale_number', label: 'Sale', render: r => <Link className="text-brand" to={`/sales/${r.sale_id}`}>{r.sale_number}</Link> }, { key: 'customer_name', label: 'Customer' }, { key: 'reason', label: 'Reason', render: r => <span className="line-clamp-1 max-w-xs">{r.reason}</span> }, { key: 'amount', label: 'Amount', num: true, render: r => money(r.amount) }, { key: 'user_name', label: 'Asked by', render: r => r.user_name ?? '-' }, { key: 'status', label: 'Status', render: r => <Badge s={r.status === 'requested' ? 'pending' : r.status} /> }]} />
    {open && <Modal title={open.number} onClose={() => set(null)} footer={mine && <><Button busy={go.isPending} onClick={() => go.mutate(false)}>Turn down</Button><Button kind="main" disabled={!acc} busy={go.isPending} onClick={() => go.mutate(true)}>Refund {money(open.amount)}</Button></>}><div className="space-y-4"><ErrorBox error={go.error} /><p>{open.user_name ?? 'Someone'} asked to refund <Link className="text-brand" to={`/sales/${open.sale_id}`}>{open.sale_number}</Link> for {open.customer_name}: {open.reason}</p><Table rows={(open.items as Row[]).map(x => ({ ...x, id: x.sale_item_id }))} cols={[{ key: 'name', label: 'Item' }, { key: 'qty', label: 'Coming back', num: true, render: r => qty(r.qty) }]} /><p className="text-dim">{open.restock ? 'The items go back in stock.' : 'The items are damaged and do not go back in stock.'}</p>
      {mine ? <div><p className="font-medium mb-1">Refund from</p><MethodButtons value={acc} onChange={setAcc} /></div> : open.status !== 'requested' && <p>{open.status === 'approved' ? 'Approved' : 'Turned down'} by {open.decided_name ?? 'someone'}, {stamp(open.decided_at)}.</p>}</div></Modal>}</>
}
