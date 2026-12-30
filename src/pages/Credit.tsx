import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Download, MessageCircle } from 'lucide-react'
import { rpc, useAction, useRpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { download, toCsv } from '../lib/csv'
import { ago, date, money } from '../lib/format'
import { Button, Card, Empty, ErrorBox, LinkButton, Page, SearchBox, Spinner, Stat, Table, Tabs, type Col } from '../components/ui'
import { SendMessage } from '../components/SendMessage'

const LATE: Record<string, (r: Row) => boolean> = { '': () => true, now: r => r.late === 0, a: r => r.late > 0 && r.late <= 30, b: r => r.late > 30 && r.late <= 60, c: r => r.late > 60, over: r => r.credit_limit !== null && Number(r.due) > Number(r.credit_limit) }
const sum = (rows: Row[], k = 'due') => rows.reduce((a, r) => a + Number(r[k]), 0)
/** Who owes money, how late it is, and a reminder one press away */
export function CreditBook() {
  const { can } = useAuth(), nav = useNavigate(), q = useRpc<Row[]>('credit_book'); const [tab, setTab] = useState(''), [find, setFind] = useState(''), [to, setTo] = useState<Row | null>(null); const told = useAction((id: string) => rpc('mark_reminded', { p_customer: id }))
  const all = q.data ?? [], rows = all.filter(LATE[tab]).filter(r => !find.trim() || `${r.name} ${r.phone ?? ''} ${r.city ?? ''}`.toLowerCase().includes(find.trim().toLowerCase())), late = all.filter(r => r.late > 0)
  const cols: Col[] = [{ key: 'name', label: 'Customer', render: r => <><span className="font-medium">{r.name}</span><span className="block text-xs text-dim">{[r.phone, r.city].filter(Boolean).join(' · ')}</span></> }, { key: 'due', label: 'Owes', num: true, render: r => <b className="font-semibold">{money(r.due)}</b> }, { key: 'credit_limit', label: 'Limit', num: true, render: r => r.credit_limit === null ? <span className="text-dim">No limit</span> : <span className={Number(r.due) > Number(r.credit_limit) ? 'text-bad font-medium' : ''}>{money(r.credit_limit)}</span> }, { key: 'bills', label: 'Bills', num: true }, { key: 'since', label: 'Oldest bill', render: r => date(r.since) }, { key: 'late', label: 'Late by', num: true, render: r => r.late > 0 ? <span className={r.late > 30 ? 'text-bad font-medium' : 'text-warn font-medium'}>{r.late} {r.late === 1 ? 'day' : 'days'}</span> : <span className="text-dim">Not late</span> }, { key: 'reminded_at', label: 'Reminded', render: r => r.reminded_at ? ago(r.reminded_at) : '-' },
    { key: '_a', label: '', sort: false, phone: 'act', render: r => <span className="flex justify-end gap-2" onClick={e => e.stopPropagation()}><Button small onClick={() => setTo(r)}><MessageCircle size={14} />Remind</Button>{can('sales.manage') && can('people.view') && <LinkButton small to={`/people/customers/${r.id}?do=pay`}>Take payment</LinkButton>}</span> }]
  return <Page title="Credit book" sub="Customers who still have to pay" actions={<Button disabled={!rows.length} onClick={() => download('credit-book.csv', toCsv(rows, cols.filter(c => c.label)))}><Download size={16} />Export</Button>}>{q.error ? <ErrorBox error={q.error} /> : q.isPending ? <Spinner /> : <><div className="strip grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4"><Stat label="Owed to you" value={money(sum(all))} /><Stat label="Customers" value={all.length} /><Stat label="Already late" value={money(sum(late, 'overdue'))} tone={late.length ? 'bad' : undefined} /><Stat label="Over their limit" value={all.filter(LATE.over).length} /></div>
    <Card pad={false}><div className="p-3 border-b border-line flex flex-wrap items-center gap-3 justify-between"><Tabs value={tab} onChange={setTab} tabs={[['', 'All'], ['now', 'Not late'], ['a', '1 to 30 days'], ['b', '31 to 60 days'], ['c', 'Over 60 days'], ['over', 'Over the limit']]} /><SearchBox value={find} onChange={setFind} placeholder="Find a customer" /></div>{!rows.length ? <Empty>{all.length ? 'Nobody in this group.' : 'Nobody owes you money.'}</Empty> : <Table cols={cols} rows={rows} onRow={can('people.view') ? r => nav(`/people/customers/${r.id}`) : undefined} />}</Card></>}
    {to && <SendMessage about="customer" words="Dues reminder" phone={to.phone} email={to.email} values={{ customer: to.name, due: money(to.due), since: date(to.since), days: to.late }} onSent={() => told.mutate(to.id)} onClose={() => setTo(null)} />}</Page>
}
