import { useEffect, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Clock } from 'lucide-react'
import { clock, is24 } from '../lib/format'
import { t } from '../lib/i18n'
import { cx, useFloat } from './ui'

const two = (n: number) => String(n).padStart(2, '0')
/** Our own time picker. The value is always "HH:MM"; it is shown the way the shop writes times. */
export function TimeInput({ id, value, onChange, label, className, disabled }: { id?: string; value?: string | null; onChange: (v: string) => void; label?: string; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false); const { at, pop, style } = useFloat(open, () => setOpen(false)); const cur = value ? value.slice(0, 5) : ''
  const [h, m] = (cur || '09:00').split(':').map(Number), full = is24(), pm = h >= 12
  const put = (hh: number, mm: number) => onChange(`${two((hh + 24) % 24)}:${two(mm)}`), move = (k: number) => { const all = (h * 60 + m + k + 1440) % 1440; put(Math.floor(all / 60), all % 60) }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); cur ? move((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 60 : 5)) : put(9, 0) }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); at.current?.focus() } else if (e.key === 'Tab') setOpen(false)
    else if ((e.key === 'Backspace' || e.key === 'Delete') && !open) onChange('')
  }
  useEffect(() => { if (open) pop.current?.querySelectorAll('[aria-pressed=true]').forEach(n => n.scrollIntoView?.({ block: 'center' })) }, [open, pop])
  const cell = (on: boolean) => cx('h-9 rounded-lg shrink-0 tabular-nums', on ? 'bg-brand text-brand-ink font-semibold' : 'hover:bg-soft')
  const hours = full ? Array.from({ length: 24 }, (_, i) => i) : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], mins = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b)
  return <><button ref={at} id={id} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={label ? `${t(label)}${cur ? `, ${clock(cur)}` : ''}` : undefined} data-value={cur} disabled={disabled} onClick={() => setOpen(!open)} onKeyDown={key} className={cx('field pick flex items-center gap-2 text-start', open && 'is-open', className)}><span className={cx('truncate flex-1', !cur && 'text-dim')}>{cur ? clock(cur) : t('Pick a time')}</span><Clock size={16} aria-hidden className="shrink-0 text-dim" /></button>
    {open && createPortal(<div ref={pop} role="dialog" aria-label={t('Pick a time')} style={{ ...style, minWidth: 0, maxHeight: undefined }} onPointerDown={e => e.preventDefault()} className="no-print pop fixed z-[70] w-60 rounded-xl border border-line bg-card text-ink shadow-xl p-3">
      <div className="flex gap-2 h-52"><div className="flex-1 flex flex-col gap-0.5 overflow-y-auto overscroll-contain" role="group" aria-label={t('Hour')}>{hours.map(x => { const real = full ? x : (x % 12) + (pm ? 12 : 0); return <button key={x} type="button" tabIndex={-1} aria-pressed={!!cur && real === h} onClick={() => put(real, m)} className={cell(!!cur && real === h)}>{full ? two(x) : x}</button> })}</div>
        <div className="flex-1 flex flex-col gap-0.5 overflow-y-auto overscroll-contain" role="group" aria-label={t('Minute')}>{mins.map(x => <button key={x} type="button" tabIndex={-1} aria-pressed={!!cur && x === m} onClick={() => put(h, x)} className={cell(!!cur && x === m)}>{two(x)}</button>)}</div>
        {!full && <div className="flex-1 flex flex-col gap-0.5">{['AM', 'PM'].map((x, i) => <button key={x} type="button" tabIndex={-1} aria-pressed={!!cur && pm === !!i} onClick={() => put((h % 12) + 12 * i, m)} className={cell(!!cur && pm === !!i)}>{x}</button>)}</div>}</div>
      <div className="flex justify-between mt-2 pt-2 border-t border-line"><button type="button" className="px-2 h-8 rounded-lg text-dim hover:bg-soft" onClick={() => { setOpen(false); onChange('') }}>{t('Clear')}</button><button type="button" className="px-3 h-8 rounded-lg text-brand font-medium hover:bg-soft" onClick={() => { if (!cur) put(h, m); setOpen(false); at.current?.focus() }}>{t('Done')}</button></div></div>, document.body)}</>
}
