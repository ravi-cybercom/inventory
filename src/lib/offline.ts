import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { Row } from './api'

/** Keeps the sales screen working without internet: what it needs to open, and the sales that still have to be sent. */
export interface WaitingSale { id: string; by: string; name: string; sale: Row; total: number; sold_at: string; problem?: string }

// ---------- a small store in the browser ----------
const memory = new Map<string, any>(), STORES = ['kept', 'sales'] as const
type Store = typeof STORES[number]
let base: Promise<IDBDatabase> | null = null
const NAME = (() => { const u = String((globalThis as any).SHOP?.url || import.meta.env.VITE_SUPABASE_URL || 'test-shop'); return `shop-offline:${u.replace(/^https?:\/\//, '').split('/')[0]}` })()
const db = () => base ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => STORES.forEach(s => r.result.createObjectStore(s)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')) })
const has = typeof indexedDB !== 'undefined'
async function put(s: Store, k: string, v: any) { if (!has) return void memory.set(`${s}/${k}`, v); const d = await db(); await new Promise<void>((ok, no) => { const t = d.transaction(s, 'readwrite'); v === undefined ? t.objectStore(s).delete(k) : t.objectStore(s).put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error) }) }
async function all<T>(s: Store): Promise<T[]> { if (!has) return [...memory].filter(([k, v]) => k.startsWith(`${s}/`) && v !== undefined).map(([, v]) => v); const d = await db(); return new Promise((ok, no) => { const r = d.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result as T[]); r.onerror = () => no(r.error) }) }
async function empty(s: Store) { if (!has) { for (const k of memory.keys()) if (k.startsWith(`${s}/`)) memory.delete(k); return } const d = await db(); await new Promise<void>((ok, no) => { const t = d.transaction(s, 'readwrite'); t.objectStore(s).clear(); t.oncomplete = () => ok(); t.onerror = () => no(t.error) }) }

// ---------- are we connected? ----------
let failed = false, off = false, queue: WaitingSale[] = []; const subs = new Set<() => void>(), tell = () => subs.forEach(f => f())
const look = () => { const now = failed || (typeof navigator !== 'undefined' && navigator.onLine === false); if (now !== off) { off = now; tell() } }
/** Every call to the server says how it went, so a dead connection shows even when the device says it is connected */
export const heard = (ok: boolean) => { if (failed === ok) { failed = !ok; look() } }
if (typeof addEventListener === 'function') { addEventListener('online', look); addEventListener('offline', look) } look()
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const isOffline = () => off
export const useOffline = () => useSyncExternalStore(sub, () => off, () => false)

// ---------- sales that still have to be sent ----------
export const useQueue = () => useSyncExternalStore(sub, () => queue, () => queue)
export const loadQueue = async () => { try { queue = (await all<WaitingSale>('sales')).sort((a, b) => a.sold_at.localeCompare(b.sold_at)); tell() } catch { /* private window */ } }
/** The sale counts as made only once this device has written it down */
export async function keepSale(s: WaitingSale) { try { await put('sales', s.id, s) } catch { throw new Error('This device cannot keep sales for later. Leave the private window, or free some space.') } await loadQueue(); if (!queue.some(x => x.id === s.id)) { queue = [...queue, s]; tell() } }
let sending = false
/** Sends what waits, oldest first. Safe to repeat: every sale has its own number, so the shop records it once. */
export async function sendSales(by: string, send: (p: Row) => Promise<{ waiting?: boolean }>): Promise<{ sent: number; check: number }> {
  const out = { sent: 0, check: 0 }; if (sending || off) return out; sending = true
  const work = async () => { await loadQueue(); for (const s of queue.filter(x => x.by === by)) {
    try { const r = await send({ ...s.sale, client_id: s.id, sold_at: s.sold_at, total: s.total }); await put('sales', s.id, undefined); r.waiting ? out.check++ : out.sent++ }
    catch (e: any) { if (off) break; await put('sales', s.id, { ...s, problem: e?.message ?? String(e) }) } } await loadQueue() }
  try { const l = (navigator as any).locks; await (l ? l.request('shop-send-sales', work) : work()) } finally { sending = false }
  return out
}

// ---------- what the sales screen needs to open again ----------
const KEEP = (k: readonly any[]) => k[0] === 'me' || (k[0] === 'settings' && k[1] === 'app') || (k[0] === 'rpc' && (k[1] === 'site_info' || (k[1] === 'counter_products' && !k[2]?.p_customer))) || (['accounts', 'warehouses', 'currencies'].includes(k[0]) && k[1] === 'all')
/** Remembers the last good answers on this device while there is internet */
const timers = new Map<string, any>()
export function remember(qc: QueryClient) {
  return qc.getQueryCache().subscribe(e => { if (e.type !== 'updated' || e.action.type !== 'success' || !KEEP(e.query.queryKey) || e.query.state.data == null) return; const h = e.query.queryHash; clearTimeout(timers.get(h)); timers.set(h, setTimeout(() => { void put('kept', h, { key: e.query.queryKey, data: e.query.state.data, at: e.query.state.dataUpdatedAt }).catch(() => {}) }, 400)) })
}
/** Puts those answers back for everything that has none */
export async function recall(qc: QueryClient) { try { for (const x of await all<{ key: any[]; data: any; at: number }>('kept')) if (qc.getQueryData(x.key) === undefined) qc.setQueryData(x.key, x.data, { updatedAt: x.at }) } catch { /* nothing kept */ } }
/** Signing out leaves nothing about the shop behind. Unsent sales stay, or the money would not add up. */
export const forget = async (sales = false) => { timers.forEach(clearTimeout); timers.clear(); try { await empty('kept'); if (sales) { await empty('sales'); await loadQueue() } } catch { /* nothing kept */ } }
