import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKey, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Loader2, Search, X } from 'lucide-react'
import { Link } from 'react-router'
import { words } from '../lib/format'
import { t, tr } from '../lib/i18n'
import { useAuth } from '../lib/auth'
import { useAll, type ListArgs, type Row } from '../lib/api'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'plain' | 'quiet' | 'danger'; busy?: boolean; small?: boolean }
export const btn = (kind: BtnProps['kind'] = 'plain', small = false) => cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed', small ? 'h-8 px-2.5 text-xs' : 'h-10 px-4',
  kind === 'main' && 'bg-brand text-brand-ink hover:opacity-90', kind === 'plain' && 'border border-line bg-card hover:bg-soft', kind === 'quiet' && 'hover:bg-soft text-dim hover:text-ink', kind === 'danger' && 'bg-bad text-card hover:opacity-90')
export function Button({ kind, busy, small, children, className, disabled, type = 'button', ...p }: BtnProps) {
  return <button type={type} {...p} disabled={disabled || busy} className={cx(btn(kind, small), className)}>{busy && <Loader2 size={16} className="animate-spin" />}{tr(children)}</button>
}
/** Not shown to someone who cannot open the page it leads to */
export const LinkButton = ({ to, kind, small, children, label }: { to: string; kind?: BtnProps['kind']; small?: boolean; children: ReactNode; label?: string }) => useAuth()?.opens(to) === false ? null : <Link to={to} aria-label={label} title={label} className={btn(kind, small)}>{tr(children)}</Link>
/** A link in a text or a list. Someone who cannot open the page sees the words only, or nothing when `gone` is set. */
export const Go = ({ to, children, className, gone, title }: { to: string; children: ReactNode; className?: string; gone?: boolean; title?: string }) => useAuth()?.opens(to) !== false ? <Link to={to} title={title} className={className}>{tr(children)}</Link> : gone ? null : <span title={title} className={cx(className, 'no-underline! text-inherit!')}>{tr(children)}</span>

export function Page({ title, sub, actions, children, back }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode; back?: string }) {
  useEffect(() => { document.title = t(title) }, [title])
  return <div className="print-area p-4 md:p-6 max-w-[1500px] mx-auto">
    <div className="no-print flex flex-wrap items-center gap-2 sm:gap-3 mb-4">
      {back && <Link to={back} aria-label="Back" className={btn('plain')}><ChevronLeft size={18} /></Link>}
      <div className="me-auto min-w-0"><h1 className="text-xl font-semibold tracking-tight">{t(title)}</h1>{sub && <div className="text-dim">{tr(sub)}</div>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:gap-3 max-w-full">{actions}</div>}
    </div>{children}
  </div>
}
export const Card = ({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) =>
  <section className={cx('card', className)}>{title && <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-1"><h2 className="font-semibold text-base">{tr(title)}</h2>{actions}</header>}<div className={pad ? 'p-4' : ''}>{children}</div></section>
export const Stat = ({ label, value, note, tone, icon: I, tint = 'bg-brand-soft text-brand' }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'good' | 'bad'; icon?: any; tint?: string }) =>
  <div className="card p-3 sm:p-4 flex max-sm:flex-col sm:items-center gap-2 sm:gap-3.5">{I && <span className={cx('size-9 sm:size-11 rounded-xl sm:rounded-2xl grid place-items-center shrink-0', tint)}><I size={20} /></span>}<div className="min-w-0"><p className="text-dim sm:truncate max-sm:text-xs">{t(label)}</p><p className="text-base sm:text-xl font-semibold mt-0.5 sm:truncate max-sm:break-words">{value}</p>{note && <p className={cx('mt-1 text-xs', tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-dim')}>{note}</p>}</div></div>

const TONE: Record<string, string> = {}
for (const s of 'active completed paid received delivered approved present accepted converted yes done'.split(' ')) TONE[s] = 'bg-good-soft text-good'
for (const s of 'pending partial draft sent in_transit packed shipped late half_day leave upcoming low'.split(' ')) TONE[s] = 'bg-warn-soft text-warn'
for (const s of 'unpaid void cancelled expired blocked rejected declined absent returned out'.split(' ')) TONE[s] = 'bg-bad-soft text-bad'
export const Badge = ({ s }: { s?: string | null }) => s ? <span className={cx('inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONE[s] ?? 'bg-soft text-dim')}>{t(words(s))}</span> : <>-</>

export const Spinner = () => <div role="status" className="flex justify-center p-10 text-dim"><Loader2 className="animate-spin" /><span className="sr-only">Loading</span></div>
export const Empty = ({ children }: { children: ReactNode }) => <div className="p-10 text-center text-dim">{tr(children)}</div>
export const ErrorBox = ({ error }: { error: unknown }) => error ? <div role="alert" className="flex gap-2 rounded-lg bg-bad-soft text-bad px-3 py-2.5"><AlertTriangle size={18} className="shrink-0" /><span>{error instanceof Error ? error.message : String(error)}</span></div> : null

export function Field({ label, hint, required, children, wide, full }: { label: string; hint?: string; required?: boolean; children: (id: string) => ReactNode; wide?: boolean; /** The whole width on a phone, in a form with pairs */ full?: boolean }) {
  const id = useId()
  return <div className={wide ? 'wide sm:col-span-2' : full ? 'wide' : ''}><label htmlFor={id} className="block mb-1 font-medium">{t(label)}{required && <span className="text-bad"> *</span>}</label>{children(id)}{hint && <p className="mt-1 text-xs text-dim">{t(hint)}</p>}</div>
}
type Opt = { value: string; label: string }
const MOST = 200
/** Keeps a floating list next to its button: under it, or above it when there is no room */
export function useFloat(open: boolean, close: () => void) {
  const at = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null), [style, set] = useState<CSSProperties>({ visibility: 'hidden' }), shut = useRef(close); shut.current = close
  useLayoutEffect(() => {
    if (!open) return
    const put = () => { const r = at.current?.getBoundingClientRect(); if (!r) return; const under = innerHeight - r.bottom - 12, over = r.top - 12, up = under < 260 && over > under, w = Math.max(r.width, pop.current?.offsetWidth ?? 0), rtl = document.documentElement.dir === 'rtl'; set({ minWidth: r.width, maxHeight: Math.min(340, up ? over : under), left: Math.max(8, Math.min(rtl ? r.right - w : r.left, innerWidth - w - 8)), ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) }) }
    const out = (e: Event) => { const n = e.target as Node; if (!at.current?.contains(n) && !pop.current?.contains(n)) shut.current() }, move = (e: Event) => { if (!pop.current?.contains(e.target as Node)) put() }
    put(); addEventListener('resize', put); addEventListener('scroll', move, true); document.addEventListener('pointerdown', out, true)
    return () => { removeEventListener('resize', put); removeEventListener('scroll', move, true); document.removeEventListener('pointerdown', out, true) }
  }, [open])
  return { at, pop, style }
}
/** Our own dropdown list: works with the mouse, touch, the keyboard and a screen reader. Long lists can be searched. */
export function Select({ id, value, onChange, options, empty, disabled, label, className }: { id?: string; value: any; onChange: (v: string) => void; options: Opt[]; empty?: string; disabled?: boolean; label?: string; className?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [on, setOn] = useState(0); const uid = useId(), find = useRef<HTMLInputElement>(null), typed = useRef({ s: '', t: 0 })
  const cur = value === null || value === undefined ? '' : String(value); const all: Opt[] = [...(empty !== undefined ? [{ value: '', label: empty }] : []), ...options, ...(cur && !options.some(o => o.value === cur) ? [{ value: cur, label: empty === 'Loading...' ? 'Loading...' : 'Current choice' }] : [])]
  const long = all.length > 8, hit = q.trim() ? all.filter(o => t(o.label).toLowerCase().includes(q.trim().toLowerCase())) : all, shown = hit.slice(0, MOST), now = all.find(o => o.value === cur)
  const close = (back = true) => { setOpen(false); setQ(''); if (back) at.current?.focus() }; const { at, pop, style } = useFloat(open, () => close(false))
  const show = (first = '') => { if (disabled) return; setQ(first); setOn(first ? 0 : Math.max(0, all.findIndex(o => o.value === cur))); setOpen(true) }
  const choose = (o?: Opt) => { if (!o) return; close(); if (o.value !== cur) onChange(o.value) }
  useEffect(() => { if (open && long) find.current?.focus({ preventScroll: true }) }, [open, long])
  useEffect(() => { if (open) document.getElementById(`${uid}-${on}`)?.scrollIntoView?.({ block: 'nearest' }) }, [open, on, uid])
  const key = (e: ReactKey) => {
    const letter = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey, search = e.target === find.current
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() } else if (letter) { e.preventDefault(); show(long ? e.key : ''); if (!long) jump(e.key) } return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } else if (e.key === 'Tab') close()
    else if (e.key === 'Enter' || (e.key === ' ' && !search)) { e.preventDefault(); choose(shown[on]) }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) setOn((on + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length) }
    else if ((e.key === 'Home' || e.key === 'End') && !search) { e.preventDefault(); setOn(e.key === 'Home' ? 0 : shown.length - 1) }
    else if (letter && !search) { e.preventDefault(); jump(e.key) }
  }
  const jump = (k: string) => { const w = typed.current; w.s = Date.now() - w.t < 700 ? w.s + k.toLowerCase() : k.toLowerCase(); w.t = Date.now(); const i = shown.findIndex(o => t(o.label).toLowerCase().startsWith(w.s)); if (i >= 0) setOn(i) }
  return <><button ref={at} id={id} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${uid}-list` : undefined} aria-activedescendant={open && !long && shown[on] ? `${uid}-${on}` : undefined} aria-label={label ? t(label) : undefined} data-value={cur} disabled={disabled} onClick={() => open ? close() : show()} onKeyDown={key} className={cx('field pick flex items-center gap-2 text-start', open && 'is-open', className)}><span className={cx('truncate flex-1', (!now || (now.value === '' && empty !== undefined)) && 'text-dim')}>{t(now?.label ?? 'Choose')}</span><ChevronDown size={16} aria-hidden className={cx('shrink-0 text-dim transition-transform', open && 'rotate-180')} /></button>
    {open && createPortal(<div ref={pop} style={style} className="no-print pop fixed z-[70] flex flex-col max-w-[min(92vw,26rem)] rounded-xl border border-line bg-card text-ink shadow-xl overflow-hidden">
      {long && <div className="relative p-2 border-b border-line"><Search size={15} aria-hidden className="absolute start-4.5 top-4.5 text-dim" /><input ref={find} type="text" aria-label={t('Find in the list')} aria-controls={`${uid}-list`} aria-activedescendant={shown[on] ? `${uid}-${on}` : undefined} placeholder={t('Search')} autoComplete="off" className="field h-9! ps-8!" value={q} onChange={e => { setQ(e.target.value); setOn(0) }} onKeyDown={key} /></div>}
      <ul id={`${uid}-list`} role="listbox" aria-label={label ? t(label) : undefined} className="overflow-y-auto overscroll-contain p-1.5">{shown.map((o, i) => { const mine = o.value === cur; return <li key={o.value} id={`${uid}-${i}`} role="option" aria-selected={mine} data-value={o.value} onPointerDown={e => e.preventDefault()} onPointerMove={() => i !== on && setOn(i)} onClick={() => choose(o)} className={cx('flex items-center gap-3 rounded-lg px-3 py-2 cursor-pointer', i === on && 'bg-soft', mine ? 'text-brand font-medium' : o.value === '' && 'text-dim')}><span className="flex-1 break-words">{t(o.label)}</span>{mine && <Check size={16} aria-hidden className="shrink-0" />}</li> })}{!shown.length && <li className="px-3 py-4 text-center text-dim">{t('Nothing matches.')}</li>}{hit.length > MOST && <li className="px-3 py-2 text-xs text-dim">{t('Type to see more.')}</li>}</ul></div>, document.body)}</>
}
/** A select filled from a table */
export function Pick({ from, text = r => r.name, args, empty = 'Choose', ...p }: { from: string; text?: (r: Row) => string; args?: ListArgs; empty?: string; id?: string; value: any; onChange: (v: string) => void; disabled?: boolean; label?: string; className?: string }) {
  const q = useAll(from, args ?? { order: 'name' })
  return <Select {...p} empty={q.isPending ? 'Loading...' : empty} options={(q.data ?? []).map(r => ({ value: r.id, label: text(r) })).sort((a, b) => args?.order && args.order !== 'name' ? 0 : a.label.localeCompare(b.label, undefined, { numeric: true }))} />
}
export const SearchBox = ({ value, onChange, placeholder = 'Search', autoFocus, className = 'w-full sm:w-64' }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; className?: string }) =>
  <div className={cx('relative', className)}><Search size={16} className="absolute start-3 top-3 text-dim" /><input type="search" aria-label={placeholder} autoFocus={autoFocus} className="field ps-9" placeholder={t(placeholder)} value={value} onChange={e => onChange(e.target.value)} /></div>
export const Tabs = ({ value, onChange, tabs, className }: { value: string; onChange: (v: string) => void; tabs: [string, string][]; className?: string }) =>
  <div role="tablist" className={cx('flex gap-1 overflow-x-auto', className)}>{tabs.map(([v, l]) => <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)} className={cx('h-9 px-3 rounded-lg whitespace-nowrap font-medium', v === value ? 'bg-brand-soft text-brand' : 'text-dim hover:bg-soft')}>{t(l)}</button>)}</div>

export function useDebounced<T>(v: T, ms = 250) { const [d, set] = useState(v); useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t) }, [v, ms]); return d }

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), id = useId(), close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (!box.current?.contains(document.activeElement)) (box.current?.querySelector<HTMLElement>('input,[role=combobox],textarea') ?? box.current)?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (box.current?.querySelector('[aria-haspopup][aria-expanded=true]')) return; e.stopPropagation(); close.current() }
      if (e.key === 'Tab' && box.current) {
        const all = [...box.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')]
        if (!all.length) return
        const first = all[0], last = all[all.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    const el = box.current; el?.addEventListener('keydown', key)
    return () => { el?.removeEventListener('keydown', key); before?.focus?.() }
  }, [])
  return <div className="no-print fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={cx('bg-card rounded-t-2xl sm:rounded-2xl w-full max-h-[92vh] flex flex-col shadow-xl outline-none', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
      <header className="flex items-center justify-between px-5 pt-4 pb-2"><h2 id={id} className="text-lg font-semibold">{t(title)}</h2><Button kind="quiet" small aria-label="Close" onClick={onClose}><X size={18} /></Button></header>
      <div className="px-5 pb-4 overflow-y-auto">{children}</div>
      {footer && <footer className="flex justify-end gap-2 px-5 py-3 border-t border-line">{footer}</footer>}
    </div></div>
}

interface Say { ok: (t: string) => void; bad: (e: unknown) => void; ask: (q: { title: string; text?: ReactNode; yes?: string; danger?: boolean }) => Promise<boolean> }
const T = createContext<Say>(null!)
export const useSay = () => useContext(T)
export function Feedback({ children }: { children: ReactNode }) {
  const [msgs, set] = useState<{ id: number; t: string; bad: boolean }[]>([])
  const [q, setQ] = useState<{ title: string; text?: ReactNode; yes?: string; danger?: boolean; done: (v: boolean) => void } | null>(null)
  const push = useCallback((t: string, bad: boolean) => { const id = Date.now() + Math.random(); set(m => [...m.slice(-2), { id, t, bad }]); setTimeout(() => set(m => m.filter(x => x.id !== id)), bad ? 8000 : 3500) }, [])
  const api = useMemo<Say>(() => ({ ok: t => push(t, false), bad: e => push(e instanceof Error ? e.message : String(e), true), ask: x => new Promise(done => setQ({ ...x, done })) }), [push])
  const answer = (v: boolean) => { q?.done(v); setQ(null) }
  return <T.Provider value={api}>{children}
    {q && <Modal title={q.title} onClose={() => answer(false)} footer={<><Button onClick={() => answer(false)}>Cancel</Button><Button kind={q.danger ? 'danger' : 'main'} onClick={() => answer(true)}>{q.yes ?? 'Yes'}</Button></>}><div className="text-dim">{q.text}</div></Modal>}
    <div aria-live="polite" className="no-print fixed z-[60] top-[max(.75rem,env(safe-area-inset-top))] sm:top-auto sm:bottom-4 left-1/2 -translate-x-1/2 w-[min(92vw,28rem)] space-y-2">{msgs.map(m => <div key={m.id} role={m.bad ? 'alert' : 'status'} className={cx('flex items-start gap-2 rounded-lg px-4 py-3 shadow-lg border bg-card', m.bad ? 'text-bad' : 'text-ink')}>{m.bad ? <AlertTriangle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="shrink-0 text-good" />}<span className="me-auto">{m.t}</span><button aria-label="Dismiss" onClick={() => set(a => a.filter(x => x.id !== m.id))}><X size={16} /></button></div>)}</div>
  </T.Provider>
}

export const Switch = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => <span className={cx('relative inline-block w-11 h-6 rounded-full transition-colors shrink-0', on ? 'bg-brand' : 'bg-line')}><input type="checkbox" role="switch" className="absolute inset-0 opacity-0 cursor-pointer" checked={on} onChange={e => onChange(e.target.checked)} /><span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all pointer-events-none', on ? 'start-[22px]' : 'start-0.5')} /></span>

export const SIZES = [15, 25, 50, 100]
export const Pager = ({ page, size, count, onPage, onSize }: { page: number; size: number; count: number; onPage: (p: number) => void; onSize?: (n: number) => void }) => count > Math.min(size, 15) || page > 0 ?
  <div className="no-print flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 border-t border-line text-dim">{onSize && <span className="flex items-center gap-2">{t('Rows')}<Select className="w-20! h-8!" label="Rows on a page" value={String(size)} onChange={v => onSize(Number(v))} options={SIZES.map(n => ({ value: String(n), label: String(n) }))} /></span>}<span className="ms-auto">{count ? `${page * size + 1} to ${Math.min((page + 1) * size, count)} of ${count}` : 'No more records'}</span>
    <span className="flex gap-1"><Button small aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft size={16} /></Button><Button small aria-label="Next page" disabled={(page + 1) * size >= count} onClick={() => onPage(page + 1)}><ChevronRight size={16} /></Button></span></div> : null

export const Thumb = ({ src, name, size = 36, round }: { src?: string | null; name: string; size?: number; round?: boolean }) => src
  ? <img data-pic src={src} alt="" loading="lazy" style={{ width: size, height: size }} className={cx('object-cover bg-soft shrink-0', round ? 'rounded-full' : 'rounded-lg')} />
  : <span data-pic aria-hidden style={{ width: size, height: size, fontSize: Math.max(12, size * 0.4) }} className={cx('grid place-items-center font-semibold shrink-0 uppercase', round ? 'rounded-full' : 'rounded-lg', HUES[[...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length])}>{name.trim().slice(0, 1)}</span>
const HUES = ['bg-brand-soft text-brand', 'bg-good-soft text-good', 'bg-warn-soft text-warn', 'bg-bad-soft text-bad']

/** On a phone each row is one short entry. `phone` says where a column goes there; without it the table decides by itself:
 *  title: the name of the row, end: the figure at the right, sub: the line under the name, act: buttons that always show, more: only after a tap */
export interface Col { key: string; label: string; num?: boolean; render?: (r: Row) => ReactNode; sort?: string | false; total?: (rows: Row[]) => ReactNode; head?: ReactNode; csv?: (r: Row) => any; phone?: 'title' | 'end' | 'sub' | 'act' | 'more'; /** Rows whose buttons show without a tap */ act?: (r: Row) => boolean }
/** Numbers and dates that should never break over two lines */
const WHOLE = /^[A-Z]{2,4}-\d+$|^\d{1,2}[ /.-]\w{2,3}[ /.-]\d{2,4}$/
const STATE = /(^|_)(status|state|active)$/, CLEAR = /^(Total|Price|Amount|Value|Date|When|Placed|Ordered|Received|Joined|Code)$/, DAY = /^\d{1,2}[ /.-]\w{2,3}[ /.-]\d{2,4}$/, MONEY = /^-?[^\d\s-]{1,4}\s?[\d,]+\.\d\d$/, SUM = /^(Total|Net|Net sales|Balance|To pay|Due)$/
const PHONE = 'screen and (max-width: 639px)', isPhone = () => !!globalThis.matchMedia?.(PHONE).matches
/** True on a narrow screen */
export function usePhone() { const [on, set] = useState(isPhone); useEffect(() => { const m = globalThis.matchMedia?.(PHONE), f = () => set(m.matches); m?.addEventListener?.('change', f); return () => m?.removeEventListener?.('change', f) }, []); return on }
const isEmpty = (x: ReactNode) => x === '-' || x === null || x === undefined || x === '' || x === false
/** Where every column of a row goes on a phone. The line under the name takes two facts that are filled in, and the column the list is sorted by. */
function places(cols: Col[], shows: ReactNode[], r: Row, order?: string): Map<Col, string> {
  const at = new Map<Col, string>(), real = cols.filter(c => c.key[0] !== '_'), is = (p: string) => real.find(c => c.phone === p)
  const title = is('title') ?? real[0], badge = real.find(c => c !== title && !c.phone && STATE.test(c.key)), figures = real.filter(c => c.num && c !== title && !c.phone), sums = figures.filter(c => MONEY.test(String(shows[cols.indexOf(c)]))), end = is('end') ?? sums.find(c => SUM.test(c.label)) ?? sums[0] ?? figures[0]
  for (const c of cols) at.set(c, c.key === '_s' ? 'k-s' : c.key === '_a' ? c.phone === 'act' || c.act?.(r) ? 'k-a k-x' : 'k-a' : c === title ? 'k-t' : c === end ? 'k-e' : c === badge ? 'k-g' : c.phone === 'act' ? 'k-x' : 'k-h')
  const full = (c: Col) => !isEmpty(shows[cols.indexOf(c)]), rest = real.filter(c => at.get(c) === 'k-h' && full(c)), long = (c: Col) => { const x = shows[cols.indexOf(c)]; return (typeof x === 'string' ? x.length : 12) + ((c.num || DAY.test(String(x))) && !CLEAR.test(c.label) ? c.label.length + 1 : 0) }, room = badge ? 29 : 36
  let n = 0, len = 0; const take = (c: Col) => { at.set(c, 'k-b'); n++; len += long(c) }
  for (const c of rest) if (c.phone === 'sub' || (order && c.phone !== 'more' && (c.sort || c.key) === order)) take(c)
  for (const num of [false, true]) for (const c of rest) if (n < 2 && (!n || len + long(c) <= room) && at.get(c) === 'k-h' && !c.phone && !!c.num === num) take(c)
  return at
}
/** On a phone a table with many columns turns into one short entry for each row. A tap opens the rest of it. */
export function Table({ cols, rows, onRow, order, asc, onSort, foot, tools = true, picking }: { cols: Col[]; rows: Row[]; onRow?: (r: Row) => void; order?: string; asc?: boolean; onSort?: (k: string) => void; foot?: boolean; /** Shows how the list is sorted, on a phone */ tools?: boolean; /** Shows the boxes to choose rows with, on a phone */ picking?: boolean }) {
  const [open, setOpen] = useState<Set<unknown>>(new Set()), flip = (k: unknown) => setOpen(o => { const n = new Set(o); n.has(k) ? n.delete(k) : n.add(k); return n })
  const real = cols.filter(c => c.key[0] !== '_'), cards = real.length > 2 || (cols.length > 3 && real.length > 1), first = real[0]?.key, by = real.filter(c => c.sort !== false && c.label), cls = (c: Col) => c.key === first ? 'k-t' : c.key === '_s' ? 'k-s' : c.key === '_a' ? 'k-a' : ''
  return <div className="relative overflow-x-auto">{cards && tools && onSort && by.length > 1 && rows.length > 1 && <div className="sm:hidden no-print flex items-center gap-2 px-4 py-2.5 border-b border-line"><span className="text-dim shrink-0">{t('Sort by')}</span><Select label="Sort by" className="h-9!" value={by.find(c => (c.sort || c.key) === order)?.key ?? ''} empty={by.some(c => (c.sort || c.key) === order) ? undefined : order ? 'Newest first' : 'As listed'} onChange={k => { const c = by.find(x => x.key === k); if (c) onSort(c.sort || c.key) }} options={by.map(c => ({ value: c.key, label: c.label }))} /><Button small className="h-9 px-3!" aria-label={asc ? 'Lowest first. Turn around' : 'Highest first. Turn around'} disabled={!order || !by.some(c => (c.sort || c.key) === order)} onClick={() => order && onSort(order)}>{asc ? '↑' : '↓'}</Button></div>}<table className={cx('tbl', cards && 'cards short', picking && 'picking')}><thead><tr>{cols.map(c => {
    const k = c.sort === false ? '' : c.sort ?? c.key
    return <th key={c.key} scope="col" className={cx(c.num && 'num', c.key === '_s' && 'w-8', (c.key === '_s' || c.key === '_a') && 'no-print')} aria-sort={order === k && k ? (asc ? 'ascending' : 'descending') : undefined}>{onSort && k && c.label ? <button className="hover:text-ink" onClick={() => onSort(k)}>{t(c.label)}{order === k ? (asc ? ' ↑' : ' ↓') : ''}</button> : c.head ?? t(c.label)}</th>
  })}</tr></thead>
    <tbody>{rows.map((r, i) => {
      const id = r.id ?? i, shows = cols.map(c => c.render ? c.render(r) : r[c.key] ?? '-'), at = cards ? places(cols, shows, r, order) : null, on = open.has(id), subs = !!at && [...at.values()].includes('k-b')
      const rest = !!at && cols.some((c, j) => at.get(c) === 'k-h' ? !isEmpty(shows[j]) : at.get(c) === 'k-a' && !isEmpty(shows[j]))
      const press = onRow || rest ? (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('button,a,input,select')) return; if (onRow) onRow(r); else if (isPhone()) flip(id) } : undefined
      return <tr key={id} className={cx(onRow && 'hover:bg-soft cursor-pointer', at && !subs && 'one', on && 'open', rest && 'rest')} onClick={press}>{cols.map((c, j) => { const show = shows[j], p = at?.get(c), none = isEmpty(show); return <td key={c.key} data-l={t(c.label)} className={cx(c.num && 'num', p, p && p !== 'k-t' && none && 'k-0', p && (p === 'k-b' || p === 'k-e') && !CLEAR.test(c.label) && (c.num || (typeof show === 'string' && (DAY.test(show) || /^(Yes|No)$/.test(show)))) && 'k-l', c.key[0] === '_' && c.key !== '_m' && 'no-print', typeof show === 'string' && (WHOLE.test(show) ? 'whitespace-nowrap' : show.length < 17 && 'max-sm:whitespace-nowrap'))}>{j === (cols[0].key === '_s' ? 1 : 0) && onRow ? <button className="text-start font-medium hover:underline" onClick={() => onRow(r)}>{show}</button> : show}{p === 'k-t' && rest && <button type="button" className="k-m no-print" aria-expanded={on} aria-label={t(on ? 'Show less' : 'Show more')} onClick={() => flip(id)}><ChevronDown size={18} /></button>}</td> })}</tr>
    })}</tbody>
    {foot && <tfoot><tr className="font-semibold">{cols.map((c, i) => <td key={c.key} data-l={t(c.label)} className={cx(c.num && 'num', 'border-t border-line', cards && cls(c), cards && i > 0 && !c.total && 'k-0')}>{i === 0 ? t('Total') : c.total?.(rows)}</td>)}</tr></tfoot>}
  </table></div>
}
