import { Children, useSyncExternalStore, type ReactNode } from 'react'
import { look, setLook } from './look'
export const LANGS: [string, string][] = [['en', 'English'], ['hi', 'हिन्दी'], ['ar', 'العربية'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch']]
let dict: Record<string, string> | null = null, cur = 'en'; const subs = new Set<() => void>()
/** Menus, headings, buttons and labels. Anything without a translation stays in English. */
export const t = (s: string) => dict?.[s] ?? s
export const tr = (x: ReactNode): ReactNode => !dict ? x : typeof x === 'string' ? t(x) : Array.isArray(x) ? Children.map(x, y => typeof y === 'string' ? t(y) : y) : x
export async function loadLang(code = look().lang || 'en') {
  let d: Record<string, string> | null = null; const i = LANGS.findIndex(l => l[0] === code) - 1
  if (i >= 0) { const { WORDS } = await import('./words'); d = {}; for (const line of WORDS.trim().split('\n')) { const [en, ...x] = line.split('|'); if (x[i]) d[en] = x[i] } }
  dict = d; cur = i >= 0 ? code : 'en'; document.documentElement.lang = cur; document.documentElement.dir = cur === 'ar' ? 'rtl' : 'ltr'; subs.forEach(f => f())
}
export const useLang = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => cur)
export const chooseLang = (code: string) => { setLook({ lang: code }); return loadLang(code) }
