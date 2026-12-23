import { useState } from 'react'
import { cx } from './ui'
import { t } from '../lib/i18n'

export interface Series { key: string; label: string; color: string }
const nice = (m: number) => { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= m)! }

/** Columns side by side on one axis, with a tooltip for the pointer and the keyboard, and a table for everyone else. */
export function Columns({ data, series, x, format, full, label, height = 240 }: { data: Record<string, any>[]; series: Series[]; x: (r: Record<string, any>) => string; format: (v: number) => string; full: (v: number) => string; label: string; height?: number }) {
  const [on, setOn] = useState<number | null>(null)
  const max = nice(Math.max(0, ...data.flatMap(r => series.map(s => Number(r[s.key]) || 0)))), W = 760, L = 58, B = 26, T = 10, H = height
  const step = (W - L) / Math.max(data.length, 1), bw = Math.min(20, (step * 0.64 - 2 * (series.length - 1)) / series.length), y = (v: number) => T + (H - T - B) * (1 - Math.max(v, 0) / max)
  const col = (px: number, v: number) => { const top = y(v), h = H - B - top, r = Math.min(4, h, bw / 2); return h <= 0 ? '' : `M${px},${H - B}V${top + r}Q${px},${top} ${px + r},${top}H${px + bw - r}Q${px + bw},${top} ${px + bw},${top + r}V${H - B}Z` }
  return <figure>
    {series.length > 1 && <figcaption className="flex gap-4 mb-2 text-dim">{series.map(s => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{t(s.label)}</span>)}</figcaption>}
    <div className="overflow-x-auto"><div className="relative min-w-[540px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} onMouseLeave={() => setOn(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map(f => <g key={f}><line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" /><text x={L - 8} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--dim)">{format(max * f)}</text></g>)}
        {data.map((r, i) => { const w = series.length * bw + (series.length - 1) * 2, x0 = L + step * i + (step - w) / 2
          return <g key={i} tabIndex={0} aria-label={`${x(r)}: ${series.map(s => `${s.label} ${full(Number(r[s.key]) || 0)}`).join(', ')}`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
            <rect x={L + step * i} y={T} width={step} height={H - T - B} fill={on === i ? 'var(--soft)' : 'transparent'} />
            {series.map((s, k) => <path key={s.key} d={col(x0 + k * (bw + 2), Number(r[s.key]) || 0)} fill={s.color} />)}
            <text x={L + step * (i + 0.5)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--dim)">{x(r)}</text></g> })}
      </svg>
      {on !== null && data[on] && <div className="pointer-events-none absolute top-1 card shadow-lg px-3 py-2 z-10 whitespace-nowrap" style={{ left: `${((L + step * (on + 0.5)) / W) * 100}%`, transform: on > data.length / 2 ? 'translateX(-105%)' : 'translateX(5%)' }}>
        <p className="font-semibold mb-1">{x(data[on])}</p>{series.map(s => <p key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: s.color }} /><span className="text-dim">{s.label}</span><span className="ms-auto ps-3 tabular-nums">{full(Number(data[on][s.key]) || 0)}</span></p>)}</div>}
    </div></div>
    <details className="no-print mt-1 text-dim"><summary>{t('Show as a table')}</summary><div className="overflow-x-auto"><table className="tbl mt-1"><thead><tr><th>Period</th>{series.map(s => <th key={s.key} className="num">{s.label}</th>)}</tr></thead><tbody>{data.map((r, i) => <tr key={i}><td>{x(r)}</td>{series.map(s => <td key={s.key} className="num">{full(Number(r[s.key]) || 0)}</td>)}</tr>)}</tbody></table></div></details>
  </figure>
}
/** Ranked bars: one colour, the value written at the end */
export function Bars({ rows, format, empty = 'Nothing to show yet.' }: { rows: { name: string; value: number; note?: string }[]; format: (v: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  if (!rows.length) return <p className="text-dim py-4">{empty}</p>
  return <ul className="space-y-3">{rows.map((r, i) => <li key={i} title={`${r.name}: ${format(r.value)}`}><div className="flex justify-between gap-3 mb-1"><span className="truncate">{r.name}{r.note && <span className="text-dim"> · {r.note}</span>}</span><span className="tabular-nums font-medium">{format(r.value)}</span></div><div className="h-2"><div className={cx('h-2 rounded-e')} style={{ width: `${Math.max((r.value / max) * 100, 0.5)}%`, background: 'var(--s1)' }} /></div></li>)}</ul>
}
