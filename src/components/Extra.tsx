import { useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { uploadImage, useAll, type ListArgs, type Row } from '../lib/api'
import { date } from '../lib/format'
import { Button, Field, Select, cx, useSay } from './ui'

/** Chooses several records from a table */
export function MultiPick({ id, from, text = r => r.name, args, value, onChange }: { id?: string; from: string; text?: (r: Row) => string; args?: ListArgs; value: string[]; onChange: (v: string[]) => void }) {
  const q = useAll(from, args ?? { order: 'name' }), rows = q.data ?? []; const has = rows.filter(r => value.includes(r.id))
  return <div><Select id={id} value="" empty={q.isPending ? 'Loading...' : 'Add'} onChange={x => x && onChange([...value, x])} options={rows.filter(r => !value.includes(r.id)).map(r => ({ value: r.id, label: text(r) }))} />
    {has.length > 0 && <ul className="flex flex-wrap gap-1.5 mt-2">{has.map(r => <li key={r.id} className="rounded-full bg-brand-soft text-brand ps-3 pe-1 h-7 flex items-center gap-1 text-xs font-medium">{text(r)}<button type="button" aria-label={`Remove ${text(r)}`} className="size-5 grid place-items-center rounded-full hover:bg-card" onClick={() => onChange(value.filter(x => x !== r.id))}><X size={12} /></button></li>)}</ul>}</div>
}

export function ImageField({ id, value, onChange, round, upload = uploadImage }: { id?: string; value?: string | null; onChange: (url: string | null) => void; round?: boolean; upload?: (f: File) => Promise<string> }) {
  const file = useRef<HTMLInputElement>(null), say = useSay(); const [busy, set] = useState(false)
  const go = async (f?: File) => { if (!f) return; set(true); try { onChange(await upload(f)) } catch (e) { say.bad(e) } finally { set(false) } }
  return <div className="flex items-center gap-3" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void go(e.dataTransfer.files[0]) }}>
    <input ref={file} type="file" className="hidden" accept="image/jpeg,image/png,image/webp" onChange={e => { void go(e.target.files?.[0]); e.target.value = '' }} />
    {value ? <img src={value} alt="" className={cx('h-16 border border-line bg-soft', round ? 'w-16 rounded-full object-cover' : 'max-w-40 rounded-lg object-contain p-1')} /> : <span className={cx('size-16 grid place-items-center bg-soft text-dim border border-line', round ? 'rounded-full' : 'rounded-lg')}><ImagePlus size={20} /></span>}
    <Button id={id} small busy={busy} onClick={() => file.current?.click()}>{value ? 'Change picture' : 'Choose a picture'}</Button>{value && <Button small kind="quiet" onClick={() => onChange(null)}>Remove</Button>}</div>
}

// ---------- extra fields the shop adds itself ----------
export type Module = 'product' | 'customer' | 'supplier' | 'sale'
const known: Partial<Record<Module, Row[]>> = {}
const useDefs = (m: Module) => { const q = useAll('custom_fields', { filters: [['module', 'eq', m], ['active', 'eq', true]], order: 'created_at' }); if (q.data) known[m] = q.data; return q.data ?? [] }
export function CustomFields({ module: m, value, onChange }: { module: Module; value?: Row; onChange: (v: Row) => void }) {
  const defs = useDefs(m), v = value ?? {}; if (!defs.length) return null; const on = (k: string, x: any) => onChange({ ...v, [k]: x })
  return <>{defs.map(f => { const cur = v[f.name] ?? f.default_value ?? ''; return f.type === 'checkbox' ? <label key={f.id} className="flex items-center gap-2 h-10 sm:mt-6 font-medium"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={cur === true || cur === 'true'} onChange={e => on(f.name, e.target.checked)} />{f.name}</label>
    : <Field key={f.id} label={f.name} required={f.required}>{id => f.type === 'select' ? <Select id={id} value={cur} empty="Choose" onChange={x => on(f.name, x)} options={(f.options as string[]).map(o => ({ value: o, label: o }))} /> : <input id={id} className="field" type={f.type} step="any" value={cur} onChange={e => on(f.name, e.target.value)} />}</Field> })}</>
}
/** Fills in defaults, drops empty answers and says what is missing */
export function cleanCustom(m: Module, value?: Row): Row {
  const o: Row = { ...value }
  for (const f of known[m] ?? []) { let x = o[f.name] ?? f.default_value ?? ''; if (f.type === 'checkbox') x = x === true || x === 'true'; else if (f.type === 'number' && x !== '') x = Number(x); if (f.required && x === '') throw new Error(`Please fill in ${String(f.name).toLowerCase()}.`); if (x === '') delete o[f.name]; else o[f.name] = x }
  return o
}
export const customText = (x: any) => x === true ? 'Yes' : x === false ? 'No' : /^\d{4}-\d\d-\d\d$/.test(String(x)) ? date(x) : String(x)
export const CustomList = ({ value }: { value?: Row }) => { const all = Object.entries(value ?? {}); return all.length ? <>{all.map(([k, x]) => <div key={k}><dt className="text-dim">{k}</dt><dd className="font-medium">{customText(x)}</dd></div>)}</> : null }

/** A short tone, so the person at the counter hears that a scan worked */
let audio: AudioContext | undefined
export function beep(good = true) {
  try { audio ??= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime; o.frequency.value = good ? 1175 : 220; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + (good ? 0.12 : 0.35)); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4) } catch { /* no sound on this device */ }
}
