import { useRef, useState } from 'react'
import { FileText, ImagePlus, X } from 'lucide-react'
import { openReceipt, uploadImage, uploadReceipt, useAll, type ListArgs, type Row } from '../lib/api'
import { date } from '../lib/format'
import { DateInput } from './DateInput'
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

/** Several pictures. The first one is the main picture. */
export function Gallery({ value, onChange, max = 8 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const file = useRef<HTMLInputElement>(null), say = useSay(); const [busy, set] = useState(false), [over, setOver] = useState(false)
  const go = async (fs: FileList | File[]) => { const list = [...fs].slice(0, max - value.length); if (!list.length) return; set(true); const got: string[] = []; try { for (const f of list) got.push(await uploadImage(f)) } catch (e) { say.bad(e) } finally { set(false); if (got.length) onChange([...value, ...got]) } }
  return <div onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void go(e.dataTransfer.files) }}><input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Product picture" onChange={e => { void go(e.target.files ?? []); e.target.value = '' }} />
    {value[0] && <div className="relative mb-2"><img src={value[0]} alt="" className="w-full rounded-lg aspect-square object-cover bg-soft" /><span className="absolute top-2 start-2 rounded-md bg-card px-2 py-0.5 text-xs font-medium">Main picture</span><Button small className="absolute top-2 end-2" aria-label="Remove picture" onClick={() => onChange(value.slice(1))}><X size={16} /></Button></div>}
    <ul className="grid grid-cols-3 gap-2">{value.slice(1).map((u, i) => <li key={u} className="relative group"><button type="button" title="Make this the main picture" aria-label={`Make picture ${i + 2} the main one`} className="block w-full" onClick={() => onChange([u, ...value.filter(x => x !== u)])}><img src={u} alt="" className="w-full rounded-lg aspect-square object-cover bg-soft" /></button><button type="button" aria-label={`Remove picture ${i + 2}`} className="absolute top-1 end-1 size-6 rounded-md bg-card grid place-items-center" onClick={() => onChange(value.filter(x => x !== u))}><X size={13} /></button></li>)}
      {value.length < max && <li className={value.length ? '' : 'col-span-3'}><button type="button" disabled={busy} onClick={() => file.current?.click()} className={cx('w-full aspect-square rounded-lg border-2 border-dashed', !value.length && 'max-sm:aspect-auto max-sm:h-28', 'grid place-items-center text-dim', over ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand')}><span className="grid justify-items-center gap-2 p-1 text-center"><ImagePlus size={20} />{busy ? 'Uploading...' : value.length ? 'Add' : 'Drop pictures or tap to choose'}</span></button></li>}</ul></div>
}
/** The bill or receipt of an expense: a picture or a PDF */
export function ReceiptField({ id, value, onChange }: { id?: string; value?: string | null; onChange: (path: string | null) => void }) {
  const file = useRef<HTMLInputElement>(null), say = useSay(); const [busy, set] = useState(false); const go = async (f?: File) => { if (!f) return; set(true); try { onChange(await uploadReceipt(f)) } catch (e) { say.bad(e) } finally { set(false) } }
  return <div className="flex flex-wrap items-center gap-2"><input ref={file} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => { void go(e.target.files?.[0]); e.target.value = '' }} />{value && <Button small onClick={() => openReceipt(value).catch(say.bad)}><FileText size={14} />Open</Button>}<Button id={id} small busy={busy} onClick={() => file.current?.click()}>{value ? 'Change file' : 'Choose a file'}</Button>{value && <Button small kind="quiet" onClick={() => onChange(null)}>Remove</Button>}</div>
}
export const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const DaysField = ({ id, value, onChange }: { id?: string; value: number[]; onChange: (v: number[]) => void }) => <div id={id} role="group" className="flex flex-wrap gap-1.5">{WEEK.map((d, i) => { const on = value.includes(i + 1); return <label key={d} className={cx('px-3 h-9 inline-flex items-center rounded-lg border cursor-pointer', on ? 'border-brand bg-brand-soft text-brand font-medium' : 'border-line')}><input type="checkbox" className="sr-only" aria-label={d} checked={on} onChange={() => onChange(on ? value.filter(x => x !== i + 1) : [...value, i + 1].sort())} />{d.slice(0, 3)}</label> })}</div>

// ---------- extra fields the shop adds itself ----------
export type Module = 'product' | 'customer' | 'supplier' | 'sale'
const known: Partial<Record<Module, Row[]>> = {}
const useDefs = (m: Module) => { const q = useAll('custom_fields', { filters: [['module', 'eq', m], ['active', 'eq', true]], order: 'created_at' }); if (q.data) known[m] = q.data; return q.data ?? [] }
export function CustomFields({ module: m, value, onChange }: { module: Module; value?: Row; onChange: (v: Row) => void }) {
  const defs = useDefs(m), v = value ?? {}; if (!defs.length) return null; const on = (k: string, x: any) => onChange({ ...v, [k]: x })
  return <>{defs.map(f => { const cur = v[f.name] ?? f.default_value ?? ''; return f.type === 'checkbox' ? <label key={f.id} className="flex items-center gap-2 h-10 sm:mt-6 font-medium"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={cur === true || cur === 'true'} onChange={e => on(f.name, e.target.checked)} />{f.name}</label>
    : <Field key={f.id} label={f.name} required={f.required}>{id => f.type === 'select' ? <Select id={id} value={cur} empty="Choose" onChange={x => on(f.name, x)} options={(f.options as string[]).map(o => ({ value: o, label: o }))} /> : f.type === 'date' ? <DateInput id={id} value={cur} onChange={x => on(f.name, x)} /> : <input id={id} className="field" type={f.type} step="any" value={cur} onChange={e => on(f.name, e.target.value)} />}</Field> })}</>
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
