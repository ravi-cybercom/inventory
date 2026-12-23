import { useSyncExternalStore } from 'react'
/** How this person likes the app to look. Kept in this browser. */
export interface Look { mode: 'light' | 'dark' | 'system'; accent: string; nav: 'full' | 'icons' | 'top'; pos: 'shop' | 'grid' | 'list' | 'left' | 'tiles' | 'quick'; boxed: boolean; lang: string }
export const ACCENTS: Record<string, [string, string, string]> = { Blue: ['#1d5fd1', '#5a97f2', '#e6effc'], Teal: ['#0b7468', '#3fbfae', '#def4f0'], Violet: ['#6b45c6', '#a78bf0', '#efe9fb'], Rose: ['#b8315c', '#f07fa3', '#fbe7ed'], Forest: ['#2f6b34', '#79c47f', '#e5f3e6'], Slate: ['#3d4a5c', '#a3b2c7', '#e8ecf1'] }
const def: Look = { mode: 'system', accent: 'Blue', nav: 'full', pos: 'shop', boxed: false, lang: '' }
let cur: Look = def; const subs = new Set<() => void>()
try { cur = { ...def, ...JSON.parse(localStorage.getItem('look') ?? '{}') } } catch { /* first visit */ }
export const isDark = () => cur.mode === 'dark' || (cur.mode === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches)
export function apply() {
  const el = document.documentElement, dark = isDark(), a = ACCENTS[cur.accent] ?? ACCENTS.Blue
  if (dark) el.dataset.theme = 'dark'; else delete el.dataset.theme
  el.style.setProperty('--brand', dark ? a[1] : a[0]); el.style.setProperty('--brand-soft', dark ? `color-mix(in oklab, ${a[0]} 38%, #191e26)` : a[2])
}
export function setLook(x: Partial<Look>) { cur = { ...cur, ...x }; try { localStorage.setItem('look', JSON.stringify(cur)); localStorage.setItem('theme', isDark() ? 'dark' : 'light') } catch { /* private window */ } apply(); subs.forEach(f => f()) }
export const look = () => cur
export const useLook = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => cur)
globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', apply)
