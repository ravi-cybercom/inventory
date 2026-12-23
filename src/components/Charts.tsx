import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cx } from './ui'
import { t } from '../lib/i18n'

export interface Series { key: string; label: string; color: string }
const nice = (m: number) => { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m) + 1e-9); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= m)! }

/** How wide something is on the screen, so a chart can be drawn to fit a phone */
function useWidth(start: number) {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(start)
  useEffect(() => { const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return; const o = new ResizeObserver(() => { if (el.clientWidth) set(Math.max(260, el.clientWidth)) }); o.observe(el); return () => o.disconnect() }, [])
  return [ref, w] as const
}
/** Columns side by side on one axis, with a tooltip for the pointer and the keyboard, and a table for everyone else. Amounts below zero hang under the line. */
export function Columns({ data, series, x, format, full, label, height = 240 }: { data: Record<string, any>[]; series: Series[]; x: (r: Record<string, any>) => string; format: (v: number) => string; full: (v: number) => string; label: string; height?: number }) {
  const [on, setOn] = useState<number | null>(null), [box, W] = useWidth(760), tip = useRef<HTMLDivElement>(null)
  const all = data.flatMap(r => series.map(s => Number(r[s.key]) || 0)), top$ = Math.max(0, ...all), low$ = Math.min(0, ...all), u = nice((top$ - low$) / 4), hi = Math.max(u, Math.ceil(top$ / u - 1e-9) * u), lo = Math.floor(low$ / u + 1e-9) * u, ticks = Array.from({ length: Math.round((hi - lo) / u) + 1 }, (_, i) => lo + i * u)
  const L = W < 480 ? 46 : 58, B = 26, T = 10, H = height
  const step = (W - L) / Math.max(data.length, 1), bw = Math.max(1.5, Math.min(20, (step * 0.68 - 2 * (series.length - 1)) / series.length)), y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo)), zero = y(0)
  // The figures of one bar stand beside it, and never go past the edge of a narrow screen
  useLayoutEffect(() => { const e = tip.current, room = e?.parentElement?.clientWidth; if (!e || on === null || !room) return; const at = (L + step * (on + 0.5)) / W * room, w = e.offsetWidth; e.style.left = `${Math.max(0, Math.min(room - w, on >= data.length / 2 ? at - w - 8 : at + 8))}px` })
  const col = (px: number, v: number) => { const end = y(v), h = Math.abs(zero - end), r = Math.min(4, h, bw / 2), k = v < 0 ? -1 : 1; return h < 0.5 ? '' : `M${px},${zero}V${end + k * r}Q${px},${end} ${px + r},${end}H${px + bw - r}Q${px + bw},${end} ${px + bw},${end + k * r}V${zero}Z` }
  // when the names would touch, only every second, third... is written
  const long = Math.max(...data.map(r => x(r).length), 1) * 6.4 + 8, skip = Math.max(1, Math.ceil(long / step))
  return <figure>
    {series.length > 1 && <figcaption className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-dim">{series.map(s => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{t(s.label)}</span>)}</figcaption>}
    <div ref={box} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full block" role="img" aria-label={label} onMouseLeave={() => setOn(null)}>
        {ticks.map(v => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={v === 0 && lo < 0 ? 'var(--dim)' : 'var(--line)'} /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--dim)">{format(v)}</text></g>)}
        {data.map((r, i) => { const w = series.length * bw + (series.length - 1) * 2, x0 = L + step * i + (step - w) / 2
          return <g key={i} tabIndex={0} aria-label={`${x(r)}: ${series.map(s => `${s.label} ${full(Number(r[s.key]) || 0)}`).join(', ')}`} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
            <rect x={L + step * i} y={T} width={step} height={H - T - B} fill={on === i ? 'var(--soft)' : 'transparent'} />
            {series.map((s, k) => <path key={s.key} d={col(x0 + k * (bw + 2), Number(r[s.key]) || 0)} fill={s.color} />)}
            {i % skip === 0 && <text x={L + step * (i + 0.5)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--dim)">{x(r)}</text>}</g> })}
      </svg>
      {on !== null && data[on] && <div ref={tip} className="pointer-events-none absolute top-1 left-0 card shadow-lg px-3 py-2 z-10 whitespace-nowrap">
        <p className="font-semibold mb-1">{x(data[on])}</p>{series.map(s => <p key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: s.color }} /><span className="text-dim">{t(s.label)}</span><span className="ms-auto ps-3 tabular-nums">{full(Number(data[on][s.key]) || 0)}</span></p>)}</div>}
    </div>
    <details className="no-print mt-1 text-dim"><summary>{t('Show as a table')}</summary><div className="overflow-x-auto"><table className="tbl mt-1"><thead><tr><th>{t('Period')}</th>{series.map(s => <th key={s.key} className="num">{t(s.label)}</th>)}</tr></thead><tbody>{data.map((r, i) => <tr key={i}><td>{x(r)}</td>{series.map(s => <td key={s.key} className="num">{full(Number(r[s.key]) || 0)}</td>)}</tr>)}</tbody></table></div></details>
  </figure>
}
/** Ranked bars: one colour, the value written at the end */
export function Bars({ rows, format, empty = 'Nothing to show yet.' }: { rows: { name: string; value: number; note?: string }[]; format: (v: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  if (!rows.length) return <p className="text-dim py-4">{empty}</p>
  return <ul className="space-y-3">{rows.map((r, i) => <li key={i} title={`${r.name}: ${format(r.value)}`}><div className="flex justify-between gap-3 mb-1"><span className="truncate">{r.name}{r.note && <span className="text-dim"> · {r.note}</span>}</span><span className="tabular-nums font-medium">{format(r.value)}</span></div><div className="h-2"><div className={cx('h-2 rounded-e')} style={{ width: `${Math.max((r.value / max) * 100, 0.5)}%`, background: 'var(--s1)' }} /></div></li>)}</ul>
}
const HUE = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)']
/** Shares of one total. More than five parts fold into "Other". The legend carries every value, so colour is never the only clue. */
export function Donut({ rows, format, label, middle, small }: { rows: { name: string; value: number }[]; format: (v: number) => string; label: string; middle?: [string, string]; small?: boolean }) {
  const all = rows.filter(r => r.value > 0), parts = all.length > 5 ? [...all.slice(0, 4), { name: 'Other', value: all.slice(4).reduce((a, r) => a + r.value, 0) }] : all, total = parts.reduce((a, r) => a + r.value, 0), R = 42, C = 2 * Math.PI * R
  if (!total) return <p className="text-dim py-4">{t('Nothing to show yet.')}</p>
  let at = 0
  return <figure className={cx('flex flex-wrap items-center gap-5', small ? '' : 'justify-center')}><svg viewBox="0 0 110 110" className={small ? 'w-24 shrink-0' : 'w-40 shrink-0'} role="img" aria-label={`${label}: ${parts.map(p => `${p.name} ${Math.round(p.value / total * 100)}%`).join(', ')}`}>
    <circle cx="55" cy="55" r={R} fill="none" stroke="var(--soft)" strokeWidth="15" />{parts.map((p, i) => { const len = p.value / total * C, gap = parts.length > 1 ? Math.min(2, len / 2) : 0, off = at; at += len; return <circle key={p.name} cx="55" cy="55" r={R} fill="none" stroke={HUE[i]} strokeWidth="15" strokeDasharray={`${Math.max(len - gap, 0.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 55 55)"><title>{`${p.name}: ${format(p.value)}`}</title></circle> })}
    {middle && <><text x="55" y="54" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ink)">{middle[0]}</text><text x="55" y="67" textAnchor="middle" fontSize="8" fill="var(--dim)">{t(middle[1])}</text></>}</svg>
    <figcaption className="flex-1 min-w-40"><ul className="space-y-2">{parts.map((p, i) => <li key={p.name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm shrink-0" style={{ background: HUE[i] }} /><span className="truncate me-auto">{t(p.name)}</span><span className="text-dim tabular-nums">{Math.round(p.value / total * 100)}%</span><span className="font-medium tabular-nums">{format(p.value)}</span></li>)}</ul></figcaption></figure>
}
/** How far along one goal is */
export function Ring({ pct, size = 72 }: { pct: number; size?: number }) {
  const R = 40, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct))
  return <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`${Math.round(pct)}%`} className="shrink-0"><circle cx="50" cy="50" r={R} fill="none" stroke="var(--line)" strokeWidth="13" /><circle cx="50" cy="50" r={R} fill="none" stroke="var(--s1)" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${p / 100 * C} ${C}`} transform="rotate(-90 50 50)" /><text x="50" y="56" textAnchor="middle" fontSize="18" fontWeight="600" fill="var(--ink)">{Math.round(pct)}%</text></svg>
}
