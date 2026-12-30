import { DateInput } from './DateInput'
import { TimeInput } from './TimeInput'
import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { AlertTriangle, Ban, Boxes, Check, ClipboardList, Clock, Download, HandCoins, Package, PackageCheck, Pencil, Plus, Printer, Receipt, ShoppingCart, SlidersHorizontal, Trash2, TrendingUp, Truck, UserCheck, Users, Wallet } from 'lucide-react'
import { money, qty } from '../lib/format'
import { listAll, remove, save, useAction, useList, useRpc, type Filter, type ListArgs, type Row } from '../lib/api'
import { download, toCsv } from '../lib/csv'
import { useAuth } from '../lib/auth'
import { t, useLang } from '../lib/i18n'
import { cleanCustom, CustomFields, DaysField, ImageField, ReceiptField, MultiPick, type Module } from './Extra'
import { Button, Card, Empty, ErrorBox, Field, Modal, Page, Pager, Pick, SearchBox, Select, SIZES, Spinner, Stat, Table, Tabs, cx, useDebounced, usePhone, useSay, type Col } from './ui'

export interface FieldDef {
  key: string; label: string; type?: 'text' | 'textarea' | 'number' | 'date' | 'month' | 'time' | 'email' | 'tel' | 'switch' | 'select' | 'pick' | 'tags' | 'products' | 'many' | 'image' | 'receipt' | 'days' | 'custom'
  options?: [string, string][]; from?: string; text?: (r: Row) => string; args?: ListArgs; empty?: string
  required?: boolean; hint?: string; wide?: boolean; show?: (v: Row, isNew: boolean) => boolean; min?: number; max?: number; step?: string; upper?: boolean; fallback?: any; module?: Module; upload?: (f: File) => Promise<string>
}
/** Changes the form's text values into what the database expects */
export function clean(fields: FieldDef[], v: Row, isNew: boolean): Row {
  const o: Row = {}
  for (const f of fields) {
    const shown = !f.show || f.show(v, isNew)
    let x = shown ? v[f.key] : null
    if (f.type === 'tags') x = (Array.isArray(x) ? x : String(x ?? '').split(',')).map((s: string) => s.trim()).filter(Boolean)
    else if (f.type === 'products' || f.type === 'many' || f.type === 'days') x = x ?? []
    else if (f.type === 'custom') x = cleanCustom(f.module!, x)
    else if (f.type === 'switch') x = !!x
    else { if (typeof x === 'string') x = f.upper ? x.trim().toUpperCase() : x.trim(); if (x === '' || x === undefined) x = f.fallback ?? null; if (f.type === 'number' && x !== null) x = Number(x) }
    if (!shown && !isNew && !(f.key in v)) continue
    if (shown && f.required && (x === null || (Array.isArray(x) && !x.length))) throw new Error(`Please fill in: ${f.label}.`)
    o[f.key] = x
  }
  return o
}
/** Fields that are short enough to stand two in a line on a phone */
const HALF = ['number', 'date', 'month', 'time', 'tel', 'select']
export function FormFields({ fields, v, set, isNew }: { fields: FieldDef[]; v: Row; set: (v: Row) => void; isNew: boolean }) {
  return <div className="pairs grid sm:grid-cols-2 gap-x-3 sm:gap-x-4 gap-y-3">{fields.filter(f => !f.show || f.show(v, isNew)).map(f => {
    const on = (x: any) => set({ ...v, [f.key]: x })
    if (f.type === 'switch') return <label key={f.key} className="flex items-center gap-2 h-10 sm:mt-6 font-medium"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={!!v[f.key]} onChange={e => on(e.target.checked)} />{t(f.label)}</label>
    if (f.type === 'custom') return <CustomFields key={f.key} module={f.module!} value={v[f.key]} onChange={on} />
    return <Field key={f.key} label={f.label} hint={f.hint} required={f.required} wide={f.wide || f.type === 'textarea'} full={!HALF.includes(f.type ?? '') || (f.hint?.length ?? 0) > 40}>{id =>
      f.type === 'month' ? <DateInput id={id} kind="month" value={String(v[f.key] ?? '').slice(0, 7)} onChange={d$ => on(d$ ? `${d$}-01` : '')} /> : f.type === 'date' ? <DateInput id={id} value={v[f.key]} onChange={on} /> : f.type === 'time' ? <TimeInput id={id} value={v[f.key]} onChange={on} /> : f.type === 'textarea' ? <textarea id={id} rows={3} className="field" value={v[f.key] ?? ''} onChange={e => on(e.target.value)} />
        : f.type === 'select' ? <Select id={id} value={v[f.key]} onChange={on} empty={f.empty} options={(f.options ?? []).map(([value, label]) => ({ value, label }))} />
          : f.type === 'pick' ? <Pick id={id} from={f.from!} text={f.text} args={f.args} empty={f.empty} value={v[f.key]} onChange={on} />
            : f.type === 'image' ? <ImageField id={id} value={v[f.key]} onChange={on} upload={f.upload} /> : f.type === 'many' ? <MultiPick id={id} from={f.from!} text={f.text} args={f.args} value={v[f.key] ?? []} onChange={on} />
            : f.type === 'receipt' ? <ReceiptField id={id} value={v[f.key]} onChange={on} /> : f.type === 'days' ? <DaysField id={id} value={v[f.key] ?? []} onChange={on} />
            : f.type === 'products' ? <MultiProducts id={id} value={v[f.key] ?? []} onChange={on} />
              : <input id={id} className="field" type={f.type === 'tags' ? 'text' : f.type ?? 'text'} min={f.min} max={f.max} step={f.type === 'number' ? f.step ?? 'any' : undefined} inputMode={f.type === 'number' ? 'decimal' : undefined}
                value={f.type === 'tags' && Array.isArray(v[f.key]) ? v[f.key].join(', ') : v[f.key] ?? ''} onChange={e => on(e.target.value)} />}</Field>
  })}</div>
}
function MultiProducts({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState(''); const s = useDebounced(q)
  const found = useList('v_products', { search: s, filters: [['status', 'eq', 'active']], order: 'full_name', size: 8, columns: 'id,full_name' })
  const chosen = useList('v_products', { filters: [['id', 'in', value]], size: 200, columns: 'id,full_name' }, value.length > 0)
  return <div><input id={id} className="field" placeholder="Search products to add" value={q} onChange={e => setQ(e.target.value)} />
    <div className="mt-1 max-h-40 overflow-y-auto border border-line rounded-lg">{(found.data?.rows ?? []).map(p => <label key={p.id} className="flex gap-2 px-3 py-1.5 hover:bg-soft"><input type="checkbox" checked={value.includes(p.id)} onChange={e => onChange(e.target.checked ? [...value, p.id] : value.filter(x => x !== p.id))} />{p.full_name}</label>)}</div>
    {value.length > 0 && <p className="mt-1 text-xs text-dim">Chosen: {(chosen.data?.rows ?? []).map(p => p.full_name).join(', ')}</p>}</div>
}

export function FormModal({ title, fields, initial, isNew, onSave, onClose, extra }: { title: string; fields: FieldDef[]; initial: Row; isNew: boolean; onSave: (v: Row) => Promise<any>; onClose: () => void; extra?: ReactNode }) {
  const [v, set] = useState<Row>(initial); const say = useSay()
  const act = useAction(async () => onSave(clean(fields, v, isNew)), { done: () => { say.ok('Saved'); onClose() } })
  return <Modal title={title} onClose={onClose} wide={fields.length > 8} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" form="resource-form" busy={act.isPending}>Save</Button></>}>
    <form id="resource-form" noValidate onSubmit={e => { e.preventDefault(); act.mutate() }} className="space-y-3"><ErrorBox error={act.error} /><FormFields fields={fields} v={v} set={set} isNew={isNew} />{extra}</form></Modal>
}

/** Four figures above a list. The database works them out from the same rows the person may see. */
const TINTS = ['bg-brand-soft text-brand', 'bg-good-soft text-good', 'bg-warn-soft text-warn', 'bg-bad-soft text-bad'], ICONS: Record<string, any[]> = { sales: [ShoppingCart, TrendingUp, Receipt, HandCoins], purchases: [PackageCheck, ClipboardList, HandCoins, Receipt], orders: [ClipboardList, Clock, Wallet, AlertTriangle], users: [Users, UserCheck, Clock, Ban], deliveries: [Package, PackageCheck, Truck, Check], stock: [Boxes, Wallet, AlertTriangle, Ban] }
const MORE = ['warehouses', 'stores', 'departments', 'shifts', 'refunds', 'transfers', 'accounts', 'money_transfers', 'payroll', 'country', 'state', 'city', 'discounts', 'adjustments']
export function PageStats({ page, of }: { page: string; of?: { fn: string; args: Row } }) {
  const q = useRpc<Row[]>(of?.fn ?? (MORE.includes(page) ? 'page_stats_more' : 'page_stats'), of?.args ?? { p_page: page }); const I = ICONS[page] ?? [ClipboardList, Check, Wallet, Clock]
  return <div className="strip no-print grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">{(q.data ?? Array.from({ length: 4 }, () => ({ label: '\u00a0' }) as Row)).map((s, i) => { const c = Number(s.was) > 0 ? (Number(s.value) / Number(s.was) - 1) * 100 : null; return <Stat key={i} icon={I[i]} tint={TINTS[i]} label={s.label} value={s.value === undefined ? '\u00a0' : s.kind === 'money' ? money(s.value) : qty(s.value)} note={c === null ? undefined : `${c >= 0 ? '+' : ''}${c.toFixed(0)}% ${s.label === 'Sold today' ? 'on yesterday' : 'on this point last month'}`} /> })}</div>
}
export interface ResourceDef {
  title: string; sub?: string; single: string; view: string; table?: string; cols: Col[]; fields?: FieldDef[]; perm?: string | string[]
  search?: boolean | string; order?: string; asc?: boolean; filters?: Filter[]; defaults?: Row
  tabs?: { key: string; items: [string, string][]; with?: Record<string, Filter[]> }; pickers?: { key: string; label: string; from?: string; options?: [string, string][]; text?: (r: Row) => string; args?: ListArgs }[]; dateKey?: string
  onSave?: (v: Row, id?: string) => Promise<any>; onDelete?: ((r: Row) => Promise<any>) | false; canEdit?: (r: Row) => boolean; canDelete?: (r: Row) => boolean
  rowActions?: (r: Row) => ReactNode; actions?: ReactNode; onRow?: (r: Row) => void; top?: ReactNode; stats?: string; statsOf?: { fn: string; args: Row }; toForm?: (r: Row) => Row; addLabel?: string; noAdd?: boolean; /** Rows whose buttons show on a phone without a tap, because pressing them is what the list is for */ act?: (r: Row) => boolean; empty?: string; fixed?: Row
}
export function Resource(d: ResourceDef) {
  const { can } = useAuth(); const lang = useLang(); const say = useSay(); const phone = usePhone(), [tools, setTools] = useState(false), [picking, setPicking] = useState(false); const [params, setParams] = useSearchParams(); const start = params.get('q') ?? ''
  const wantTab = d.tabs?.items.some(x => x[0] === params.get('tab')) ? params.get('tab')! : null
  const [q, setQ] = useState(start), [page, setPage] = useState(0), [tab, setTab] = useState(wantTab ?? d.tabs?.items[0][0] ?? ''), [size, setSize0] = useState(() => { const n = Number(localStorage.getItem('rows')); return SIZES.includes(n) ? n : 15 }), [printing, setPrinting] = useState<Row[] | null>(null)
  const setSize = (n: number) => { try { localStorage.setItem('rows', String(n)) } catch { /* private window */ } setSize0(n); setPage(0) }, [pick, setPick] = useState<Row>({}), [range, setRange] = useState<{ f: string; t: string }>({ f: '', t: '' })
  const [sort, setSort] = useState({ k: d.order ?? 'created_at', asc: d.asc ?? !!d.order }); const [edit, setEdit] = useState<Row | null>(null), [exporting, setExporting] = useState(false)
  useEffect(() => { setQ(start); setPage(0) }, [start]); useEffect(() => { if (wantTab !== null) { setTab(wantTab); setPage(0) } }, [wantTab])
  const s = useDebounced(q)
  const manage = !d.perm || can(...[d.perm].flat())
  const filters: Filter[] = [...(d.filters ?? [])]
  if (tab && d.tabs) filters.push(...d.tabs.with?.[tab] ?? [[d.tabs.key, 'eq', tab] as Filter])
  for (const p of d.pickers ?? []) if (pick[p.key]) filters.push([p.key, 'eq', pick[p.key]])
  if (d.dateKey && range.f) filters.push([d.dateKey, 'gte', range.f]); if (d.dateKey && range.t) filters.push([d.dateKey, 'lte', range.t])
  // Views have a search column; small tables are searched by name
  const byName = d.search === 'name' && s.trim()
  const args: ListArgs = { search: d.search === true ? s : '', filters, order: sort.k, asc: sort.asc, tie: true }
  const res = useList(d.view, byName ? { ...args, page: 0, size: 1000 } : { ...args, page, size })
  const all = res.data?.rows ?? []; const match = (rs: Row[]) => byName ? rs.filter(r => JSON.stringify([r.name, r.code]).toLowerCase().includes(s.trim().toLowerCase())) : rs; const rows = printing ?? match(all)
  // after the last row of a page is deleted, go back to the page that still has some
  const total = res.data?.count; useEffect(() => { if (!byName && total !== undefined && page > 0 && page * size >= total) setPage(Math.max(0, Math.ceil(total / size) - 1)) }, [total, page, size, byName])
  // printing takes every row that matches, not only the page on the screen
  useEffect(() => { if (!printing) return; const done = () => setPrinting(null); addEventListener('afterprint', done); addEventListener('pointerdown', done); const w = setTimeout(() => window.print(), 80); return () => { clearTimeout(w); removeEventListener('afterprint', done); removeEventListener('pointerdown', done) } }, [printing])
  const print = useAction(async () => match(await listAll(d.view, args)), { failed: say.bad })
  const del = useAction(async (r: Row) => d.onDelete ? d.onDelete(r) : remove(d.table!, r.id), { done: (x) => say.ok(typeof x === 'string' && x === 'archived' ? 'It has history, so it was archived instead of deleted' : 'Deleted'), failed: say.bad })
  const hasForm = !!d.fields && manage
  // "Add new" in the top bar opens the form straight away
  const adding = params.get('add') === '1'; useEffect(() => { if (!adding) return; if (hasForm && !d.noAdd) setEdit({ ...d.defaults }); if (hasForm && !d.noAdd) setParams({}, { replace: true }) /* eslint-disable-next-line */ }, [adding, hasForm])
  const canDel = manage && d.onDelete !== false && (!!d.table || !!d.onDelete)
  const [picked, setPicked] = useState<Set<string>>(new Set()); const free = canDel ? rows.filter(r => !d.canDelete || d.canDelete(r)) : []; const chosen = free.filter(r => picked.has(r.id))
  const delMany = useAction(async (rs: Row[]) => { let bad = 0, why = ''; for (const r of rs) try { await (d.onDelete ? d.onDelete(r) : remove(d.table!, r.id)) } catch (e) { bad++; why = (e as Error).message } return { bad, why, n: rs.length } }, { done: x => { setPicked(new Set()); x.bad ? say.bad(`${x.n - x.bad} deleted, ${x.bad} not. ${x.why}`) : say.ok(`${x.n} deleted`) }, failed: say.bad })
  const flip = (ids: string[], on: boolean) => setPicked(o => { const n = new Set(o); ids.forEach(i => on ? n.add(i) : n.delete(i)); return n })
  const cols: Col[] = [...(free.length ? [{ key: '_s', label: '', sort: false as const, head: <input type="checkbox" className="size-4 accent-[var(--brand)]" aria-label="Choose every row" checked={chosen.length === free.length} onChange={e => flip(free.map(r => r.id), e.target.checked)} />, render: (r: Row) => free.includes(r) ? <input type="checkbox" className="size-4 accent-[var(--brand)]" aria-label={`Choose ${r.name ?? r.title ?? r.number ?? d.single}`} checked={picked.has(r.id)} onChange={e => flip([r.id], e.target.checked)} /> : null }] : []), ...d.cols, ...(d.rowActions || hasForm || canDel ? [{ key: '_a', label: '', num: true, sort: false as const, act: d.act, render: (r: Row) => { const own = d.rowActions?.(r); return !own && !(hasForm && (!d.canEdit || d.canEdit(r))) && !(canDel && (!d.canDelete || d.canDelete(r))) ? null : <span className="inline-flex gap-1 items-center">{own}
    {hasForm && (!d.canEdit || d.canEdit(r)) && <Button small kind="quiet" aria-label={`Edit ${r.name ?? r.title ?? r.number ?? d.single}`} onClick={() => setEdit(d.toForm ? d.toForm(r) : r)}><Pencil size={15} /></Button>}
    {canDel && (!d.canDelete || d.canDelete(r)) && <Button small kind="quiet" aria-label={`Delete ${r.name ?? r.title ?? r.number ?? d.single}`} onClick={async () => { if (await say.ask({ title: `Delete this ${d.single}?`, text: r.name ?? r.title ?? r.number ?? r.code, yes: 'Delete', danger: true })) del.mutate(r) }}><Trash2 size={15} /></Button>}</span> } }] : [])]
  const exportCsv = async () => { setExporting(true); try { const data = match(await listAll(d.view, args)); download(`${d.title.toLowerCase().replace(/\W+/g, '-')}.csv`, toCsv(data.map(r => Object.fromEntries(d.cols.map(c => [c.key, c.csv ? c.csv(r) : r[c.key]]))), d.cols)) } catch (e) { say.bad(e) } finally { setExporting(false) } }
  const files = <><Button onClick={exportCsv} busy={exporting} title="Export this list" className="max-sm:px-3!"><Download size={16} /><span className="max-sm:sr-only">{t('Export')}</span></Button><Button aria-label="Print this list" title="Print this list" className="px-3!" busy={print.isPending} onClick={() => print.mutate(undefined, { onSuccess: setPrinting })}><Printer size={16} /></Button></>, show = !phone || tools, narrowed = Object.values(pick).filter(Boolean).length + (range.f ? 1 : 0) + (range.t ? 1 : 0)
  return <Page title={d.title} sub={d.sub} actions={<>{d.actions}{!phone && files}{hasForm && !d.noAdd && <Button kind="main" onClick={() => setEdit({ ...d.defaults })}><Plus size={16} />{lang === 'en' ? d.addLabel ?? `Add ${d.single}` : t('Add')}</Button>}</>}>
    <div className="max-sm:flex max-sm:flex-col">
    {d.stats && <PageStats page={d.stats} of={d.statsOf} />}{d.top}
    <Card pad={false} className="print-area">
      {(phone || d.search || d.tabs || d.pickers || d.dateKey) && <div className="no-print flex flex-wrap items-center gap-2 p-3 border-b border-line">
        {phone && <Button className={cx('order-2 px-3!', !d.search && 'ms-auto')} aria-expanded={tools} aria-label={`${t('Filter and sort')}${narrowed ? ` (${narrowed})` : ''}`} onClick={() => setTools(!tools)}><SlidersHorizontal size={16} />{narrowed > 0 && <span className="rounded-full bg-brand text-brand-ink px-1.5 text-xs">{narrowed}</span>}</Button>}
        {d.tabs && <Tabs className={phone ? d.search ? 'order-3 w-full' : 'order-1 min-w-0 flex-1' : ''} value={tab} onChange={v => { setTab(v); setPage(0) }} tabs={d.tabs.items} />}<span className="me-auto max-sm:hidden" />
        {d.dateKey && show && <span className="flex items-center gap-1.5 max-sm:w-full max-sm:order-4"><DateInput label="From date" className="sm:w-36!" value={range.f} onChange={d$ => { setRange({ ...range, f: d$ }); setPage(0) }} /><span className="text-dim">to</span><DateInput label="To date" className="sm:w-36!" value={range.t} onChange={d$ => { setRange({ ...range, t: d$ }); setPage(0) }} /></span>}
        {show && d.pickers?.map(p => p.from ? <Pick key={p.key} className="w-44! max-sm:w-auto! max-sm:flex-1 max-sm:order-4" label={p.label} from={p.from} text={p.text} args={p.args} empty={p.label} value={pick[p.key]} onChange={v => { setPick({ ...pick, [p.key]: v }); setPage(0) }} /> : <Select key={p.key} className="w-44! max-sm:w-auto! max-sm:flex-1 max-sm:order-4" label={p.label} empty={p.label} value={pick[p.key]} options={(p.options ?? []).map(([value, label]) => ({ value, label }))} onChange={v => { setPick({ ...pick, [p.key]: v }); setPage(0) }} />)}
        {d.search && <SearchBox className="max-sm:order-1 max-sm:flex-1 max-sm:min-w-0 sm:w-64" value={q} onChange={v => { setQ(v); setPage(0) }} placeholder={lang === 'en' ? `Search ${d.title.toLowerCase()}` : 'Search'} />}
        {phone && tools && <span className="order-5 w-full flex flex-wrap gap-2">{free.length > 0 && <Button aria-pressed={picking} onClick={() => { setPicking(!picking); setPicked(new Set()) }}><Check size={16} />Choose several</Button>}{files}</span>}
      </div>}
      {chosen.length > 0 && <div className="no-print flex items-center gap-3 px-4 py-2 bg-brand-soft"><span className="me-auto font-medium">{chosen.length} chosen</span><Button small onClick={() => setPicked(new Set())}>Clear</Button><Button small kind="danger" busy={delMany.isPending} onClick={async () => { if (await say.ask({ title: `Delete ${chosen.length} ${chosen.length === 1 ? d.single : d.title.toLowerCase()}?`, text: chosen.slice(0, 5).map(r => r.name ?? r.title ?? r.number ?? r.code).filter(Boolean).join(', ') + (chosen.length > 5 ? '...' : ''), yes: 'Delete', danger: true })) delMany.mutate(chosen) }}><Trash2 size={14} />Delete</Button></div>}
      {res.isPending ? <Spinner /> : res.error ? <div className="p-4"><ErrorBox error={res.error} /></div> : rows.length === 0 ? <Empty>{s || Object.values(pick).some(Boolean) || range.f || range.t ? 'Nothing matches your search.' : d.empty ?? `No ${d.title.toLowerCase()} yet.`}</Empty>
        : <div className={cx(res.isPlaceholderData && 'opacity-60')}><Table cols={cols} rows={rows} onRow={d.onRow} order={sort.k} asc={sort.asc} tools={!phone || tools} picking={picking || chosen.length > 0} onSort={k => { setSort(o => ({ k, asc: o.k === k ? !o.asc : true })); setPage(0) }} /></div>}
      {!byName && !printing && res.data && <Pager page={page} size={size} count={res.data.count} onPage={setPage} onSize={setSize} />}
    </Card>
    </div>
    {edit && d.fields && <FormModal key={edit.id ?? 'new'} title={edit.id ? `Edit ${d.single}` : d.addLabel ?? `Add ${d.single}`} fields={d.fields} initial={edit} isNew={!edit.id} onClose={() => setEdit(null)}
      onSave={v => { const x = { ...(edit.id ? {} : d.fixed), ...v }; return d.onSave ? d.onSave(x, edit.id) : save(d.table!, x, edit.id) }} />}
  </Page>
}
