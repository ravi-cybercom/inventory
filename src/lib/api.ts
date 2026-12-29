import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { heard } from './offline'
import { supabase } from './supabase'

export type Row = Record<string, any>
export type Filter = [col: string, op: 'eq' | 'neq' | 'gte' | 'lte' | 'gt' | 'lt' | 'in' | 'is' | 'contains' | 'notnull', value: any]
export interface ListArgs { search?: string; filters?: Filter[]; order?: string; asc?: boolean; page?: number; size?: number; columns?: string; tie?: boolean }

/** Turns a database error into something a shop worker can act on. */
export function explain(e: any): string {
  const m: string = e?.message ?? String(e)
  if (e?.code === '22P02' || e?.code === '22007' || e?.code === '22008') return /numeric|integer/.test(m) ? 'Please enter a number.' : /date|time/.test(m) ? 'Please pick a date.' : /uuid/.test(m) ? 'Please choose from the list.' : 'One of the values is not right. Please check the form.'
  if (e?.code === '22003') return 'That number is too large.'
  if (e?.code === '23505') {
    const f = /Key \(([^)]+)\)/.exec(e.details ?? '')?.[1]
    return f && !f.includes('(') ? `Another record already uses this ${f.replace(/_/g, ' ')}.` : 'A record like this already exists.'
  }
  if (e?.code === '23503') return m.includes('delete') || m.includes('update or delete') ? 'This is used by other records, so it cannot be deleted. Switch it off instead.' : 'A linked record no longer exists.'
  if (e?.code === '23502') return `Please fill in ${/column "([^"]+)"/.exec(m)?.[1]?.replace(/_id$/, '').replace(/_/g, ' ') ?? 'the required fields'}.`
  if (e?.code === '23514') return 'One of the values is not allowed. Please check the form.'
  if (e?.code === '42501' && !m.startsWith('You')) return 'You do not have permission to do this.'
  if (lostNet(e)) return 'Could not reach the server. Check your internet connection and try again.'
  return m
}
/** The call never reached the server */
const lostNet = (e: any) => !e?.code && /failed to fetch|load failed|networkerror|network request|fetch failed/i.test(`${e?.message ?? e}`)
const fail = (e: any): never => { if (lostNet(e)) heard(false); throw Object.assign(new Error(explain(e)), { code: e?.code }) }

export async function list(view: string, a: ListArgs = {}): Promise<{ rows: Row[]; count: number }> {
  const size = a.size ?? 15, page = a.page ?? 0
  let q = supabase.from(view).select(a.columns ?? '*', { count: 'exact' })
  if (a.search?.trim()) q = q.ilike('search', `%${a.search.trim().toLowerCase().replace(/[%_\\]/g, '\\$&')}%`)
  for (const [c, op, v] of a.filters ?? []) {
    if (op === 'in') q = q.in(c, v)
    else if (op === 'is') q = q.is(c, v)
    else if (op === 'notnull') q = q.not(c, 'is', null)
    else if (op === 'contains') q = q.contains(c, v)
    else q = (q as any)[op](c, v)
  }
  if (a.order) q = q.order(a.order, { ascending: a.asc ?? true, nullsFirst: false })
  // rows with the same value keep one order, so none is shown twice or skipped between pages
  if (a.tie && a.order !== 'id') q = q.order('id')
  const { data, error, count } = await q.range(page * size, page * size + size - 1)
  if (error) { if (error.code === 'PGRST103') return { rows: [], count: count ?? 0 }; fail(error) }
  heard(true)
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 }
}
/** Reads every matching row, in steps, for exports and pickers. */
export async function listAll(view: string, a: ListArgs = {}): Promise<Row[]> {
  const out: Row[] = []
  for (let page = 0; page < 50; page++) {
    const r = await list(view, { ...a, page, size: 1000 })
    out.push(...r.rows)
    if (r.rows.length < 1000) break
  }
  return out
}
export async function one(view: string, id: string, columns?: string): Promise<Row> {
  const { rows } = await list(view, { filters: [['id', 'eq', id]], size: 1, columns })
  if (!rows[0]) throw new Error('This record no longer exists, or you do not have access to it.')
  return rows[0]
}
export async function rpc<T = any>(fn: string, args: Row = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) fail(error)
  heard(true)
  return data as T
}
export async function save(table: string, values: Row, id?: string): Promise<void> {
  const { error, count } = id
    ? await supabase.from(table).update(values, { count: 'exact' }).eq('id', id)
    : await supabase.from(table).insert(values, { count: 'exact' })
  if (error) fail(error)
  if (id && count === 0) throw new Error('Nothing was changed. You may not have permission, or the record is gone.')
}
export async function remove(table: string, id: string): Promise<void> {
  const { error, count } = await supabase.from(table).delete({ count: 'exact' }).eq('id', id)
  if (error) fail(error)
  if (count === 0) throw new Error('Nothing was deleted. You may not have permission, or the record is gone.')
}

export const useList = (view: string, a: ListArgs = {}, enabled = true) =>
  useQuery({ queryKey: [view, 'list', a], queryFn: () => list(view, a), placeholderData: keepPreviousData, enabled })
export const useAll = (view: string, a: ListArgs = {}, enabled = true) =>
  useQuery({ queryKey: [view, 'all', a], queryFn: () => listAll(view, a), enabled })
export const useOne = (view: string, id?: string, columns?: string) =>
  useQuery({ queryKey: [view, 'one', id], queryFn: () => one(view, id!, columns), enabled: !!id })
export const useRpc = <T = any>(fn: string, args: Row = {}, enabled = true, keep = false) =>
  useQuery<T>({ queryKey: ['rpc', fn, args], queryFn: () => rpc<T>(fn, args), enabled, placeholderData: keep ? (keepPreviousData as any) : undefined })

/** Runs a change, then refreshes everything on screen: one sale touches stock, dues, accounts and reports. */
export function useAction<A = void, R = any>(fn: (a: A) => Promise<R>, opts: { done?: (r: R, a: A) => void; failed?: (e: Error) => void } = {}) {
  const qc = useQueryClient()
  return useMutation<R, Error, A>({
    mutationFn: fn,
    onSuccess: (r, a) => { opts.done?.(r, a); void qc.invalidateQueries() },
    onError: (e) => opts.failed?.(e),
  })
}
export async function uploadImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use a JPG, PNG or WebP picture.')
  if (file.size > 5 * 1024 * 1024) throw new Error('The picture is larger than 5 MB.')
  const path = `${crypto.randomUUID()}.${file.type.split('/')[1].replace('jpeg', 'jpg')}`
  const { error } = await supabase.storage.from('product-images').upload(path, file, { contentType: file.type, cacheControl: '31536000' })
  if (error) fail(error)
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
}
/** The bill behind an expense. Only people who may see the accounts can open it. */
export async function uploadReceipt(f: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.type)) throw new Error('Use a picture or a PDF.'); if (f.size > 5 * 1048576) throw new Error('The file is larger than 5 MB.')
  const path = `${crypto.randomUUID()}.${f.type.split('/')[1]}`; const { error } = await supabase.storage.from('receipts').upload(path, f, { contentType: f.type }); if (error) fail(error); return path
}
export async function openReceipt(path: string) { const w = window.open('', '_blank'); const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 120); if (error || !data) { w?.close(); throw new Error('The receipt could not be opened.') } if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl }
/** A picture that belongs to one person: their profile photo, or a photo in the team feed */
export async function uploadMine(f: File) { if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) throw new Error('Use a JPG, PNG or WebP picture.'); if (f.size > 2 * 1048576) throw new Error('The picture is larger than 2 MB.'); const uid = (await supabase.auth.getSession()).data.session!.user.id, path = `${uid}/${crypto.randomUUID()}`; const { error } = await supabase.storage.from('avatars').upload(path, f, { contentType: f.type }); if (error) fail(error); return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl }
