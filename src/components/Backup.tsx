import { useRef, useState } from 'react'
import { Archive, RotateCcw } from 'lucide-react'
import { rpc, useAction, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { SUPER } from '../lib/menus'
import { qty, stamp, today } from '../lib/format'
import { Button, Card, Modal, useSay } from './ui'

const PART = 1000
interface Kept { app: string; version: number; made: string; shop: string; counters: Row[]; people: Row[]; tables: Record<string, Row[]> }
const many = (n: number, one: string, more = `${one}s`) => `${qty(n)} ${n === 1 ? one : more}`

/** Reads every list of the shop and saves it as one file. The pieces are joined by the browser, so a big shop fits too. */
export async function saveBackup(shop: string, tell: (part: number) => void, name = `backup-${today()}`) {
  const b = await rpc<Row>('backup_start'), lists = b.tables as { name: string; rows: number }[], all = lists.reduce((a, t) => a + t.rows, 0) || 1; let done = 0
  const parts: BlobPart[] = [JSON.stringify({ app: 'shop-backup', version: 2, made: b.at, shop, counters: b.counters, people: b.people }).slice(0, -1), ',"tables":{']
  for (const [i, t] of lists.entries()) {
    parts.push(`${i ? ',' : ''}${JSON.stringify(t.name)}:[`)
    for (let page = 0; ; page++) { const rows = await rpc<Row[]>('backup_rows', { p_table: t.name, p_page: page, p_at: b.at }); if (rows.length) parts.push(page ? ',' : '', JSON.stringify(rows).slice(1, -1)); done += rows.length; tell(Math.min(1, done / all)); if (rows.length < PART) break }
    parts.push(']')
  }
  parts.push('}}'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/json' })); a.download = `${name}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export function readBackup(text: string): Kept {
  let k: any; try { k = JSON.parse(text) } catch { throw new Error('This file cannot be read as a backup.') }
  if (k?.app !== 'shop-backup') throw new Error(k?.made && k?.settings ? 'This file is from an older version of the site, which could not put a backup back. Save a new backup first.' : 'This is not a backup of this shop system.')
  if (k.version !== 2 || !k.tables) throw new Error('This backup comes from a newer version of the site. Update the site first.')
  return k
}
async function putBack(k: Kept, tell: (part: number) => void) {
  const token = crypto.randomUUID(), lists: [string, Row[]][] = [...Object.entries(k.tables), ['_counters', k.counters], ['_people', k.people]], all = lists.reduce((a, [, r]) => a + r.length, 0) || 1, parts: Record<string, number> = {}; let done = 0
  for (const [t, rows] of lists) { parts[t] = Math.max(1, Math.ceil(rows.length / PART)); for (let i = 0; i < parts[t]; i++) { const some = rows.slice(i * PART, (i + 1) * PART); await rpc('restore_part', { p_token: token, p_table: t, p_n: i, p_rows: some }); done += some.length; tell(done / all * 0.9) } }
  return rpc<Row>('restore_finish', { p_token: token, p_parts: parts })
}

export function Backup() {
  const { can, settings } = useAuth(), say = useSay(), pick = useRef<HTMLInputElement>(null); const [at, setAt] = useState<{ word: string; part: number } | null>(null), [file, setFile] = useState<Kept | null>(null), [result, setResult] = useState<Row | null>(null)
  const over = { failed: (e: unknown) => { setAt(null); say.bad(e) } }
  const save = useAction(async () => { setAt({ word: 'Saving', part: 0 }); await saveBackup(settings.company_name, part => setAt({ word: 'Saving', part })) }, { done: () => { setAt(null); say.ok('Backup saved to your downloads') }, ...over })
  const back = useAction(async (k: Kept) => {
    setFile(null); setAt({ word: 'Saving how the shop is now', part: 0 }); await saveBackup(settings.company_name, part => setAt({ word: 'Saving how the shop is now', part }), `before-restore-${today()}`)
    setAt({ word: 'Putting the backup back', part: 0 }); return putBack(k, part => setAt({ word: 'Putting the backup back', part }))
  }, { done: (r: Row) => { setAt(null); setResult(r) }, ...over })
  const open = async (f?: File) => { if (!f) return; try { setFile(readBackup(await f.text())) } catch (e) { say.bad(e) } finally { if (pick.current) pick.current.value = '' } }
  const n = (t: string) => file?.tables[t]?.length ?? 0
  return <Card title="Backup"><p className="text-dim mb-4">Saves the whole shop as one file on this device: products, stock, sales, online orders, customers, accounts, staff, users and settings. Pictures, uploaded files, passwords, and people's own chats, mails, notes and to-do lists are not in it. The file holds customer details, so keep it somewhere safe. Make it when nobody is selling.</p>
    {!can('*') ? <p>Only an admin with full access can save a backup.</p> : <div className="flex flex-wrap gap-2"><Button kind="main" disabled={!!at} onClick={() => save.mutate()}><Archive size={16} />Download a backup</Button>{can(SUPER) && <Button disabled={!!at} onClick={() => pick.current?.click()}><RotateCcw size={16} />Put a backup back</Button>}<input ref={pick} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Backup file" onChange={e => void open(e.target.files?.[0])} /></div>}
    {at && <div className="mt-4" role="status"><p className="mb-1.5">{at.word}, {Math.round(at.part * 100)}%. Keep this page open.</p><div className="h-2 rounded-full bg-soft overflow-hidden"><div className="h-full bg-brand transition-[width]" style={{ width: `${at.part * 100}%` }} /></div></div>}
    {file && <Modal title="Put this backup back?" onClose={() => setFile(null)} footer={<><Button onClick={() => setFile(null)}>Cancel</Button><Button kind="danger" onClick={() => back.mutate(file)}>Replace the shop</Button></>}><div className="space-y-3"><p><b className="font-semibold">{file.shop || 'Backup'}</b>, made {stamp(file.made)}</p><p>{many(n('products'), 'product')}, {many(n('sales'), 'sale')}, {many(n('customers'), 'customer')} and {many(file.people.length, 'user')}.</p>
      <p>Everything in the shop now is replaced by what is in this file. Sales and changes made after it are gone. A copy of how the shop is now is saved to your downloads first.</p><p className="text-dim">Ask everyone to stop working in the shop until this is done.</p></div></Modal>}
    {result && <Modal title="The backup is back" onClose={() => location.reload()} footer={<Button kind="main" onClick={() => location.reload()}>Open the shop</Button>}><div className="space-y-3"><p>{many(Number(result.rows), 'record')} put back.</p>{Number(result.left_out) > 0 && <p>{many(Number(result.left_out), 'record was', 'records were')} left out, because what they belong to is not in the file.</p>}{Number(result.invited) > 0 && <p>{many(Number(result.invited), 'person has', 'people have')} no sign-in here yet. They get their old role back when they sign up with the same email.</p>}</div></Modal>}</Card>
}
