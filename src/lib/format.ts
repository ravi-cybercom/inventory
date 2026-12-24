let currency = 'INR', locale = 'en-IN', tz = 'Asia/Kolkata', shape = 'D MMM YYYY', h24 = false
export function setFormats(c?: string, zone?: string, dates?: string, clock?: string) {
  if (dates) shape = dates
  if (clock) h24 = clock === '24'
  if (c) { currency = c; locale = c === 'INR' ? 'en-IN' : navigator.language || 'en-US' }
  if (zone) tz = zone
}
const n = (v: any) => Number(v ?? 0) || 0
export const money = (v: any) => {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n(v)) } catch { return `${currency} ${n(v).toFixed(2)}` }
}
export const shortMoney = (v: any) => {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(n(v)) } catch { return String(n(v)) }
}
export const qty = (v: any) => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(n(v))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DATE_SHAPES = ['D MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMMM YYYY']
export const shapeDate = (iso: string, as = shape) => { const [y, m, d] = iso.slice(0, 10).split('-'); return as === 'DD/MM/YYYY' ? `${d}/${m}/${y}` : as === 'MM/DD/YYYY' ? `${m}/${d}/${y}` : as === 'YYYY-MM-DD' ? `${y}-${m}-${d}` : `${Number(d)} ${(as === 'D MMMM YYYY' ? MONTHS : MON)[Number(m) - 1]} ${y}` }
/** A day as it is, or the day in the shop's time zone when an exact moment is given */
export const date = (v?: string | null) => v ? shapeDate(v.length > 10 ? dayOf(v) : v) : '-'
export const time = (v?: string | null) => v ? new Intl.DateTimeFormat(h24 ? 'en-GB' : 'en-US', { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', timeZone: tz, ...(h24 ? { hourCycle: 'h23' as const } : {}) }).format(new Date(v)) : '-'
export const dayOf = (v: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v))
export const stamp = (v?: string | null) => v ? `${shapeDate(dayOf(v))}, ${time(v)}` : '-'
/** An amount in another currency at the rate the shop typed in */
export const moneyIn = (v: any, code: string) => { try { return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: code }).format(n(v)) } catch { return `${code} ${n(v).toFixed(2)}` } }
export const month = (v: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(v.slice(0, 7) + '-01T00:00:00Z'))
export const minutes = (m?: number | null) => m == null ? '-' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
export const addDays = (d: string, k: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10) }
/** "2026-12-23" + "09:05" in the shop's time zone, as an exact moment */
export function toMoment(day: string, hm: string): string {
  const guess = new Date(`${day}T${hm}:00Z`)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess).map(x => [x.type, x.value]))
  const shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)
  return new Date(guess.getTime() - (shown - guess.getTime())).toISOString()
}
export const clock24 = (v?: string | null) => v ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(v)) : ''
export const words = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
/** Amount in words with lakh and crore for rupees, thousand and million otherwise */
export function inWords(v: any): string {
  const whole = Math.floor(n(v)), part = Math.round((n(v) - whole) * 100)
  const below = (x: number): string => x < 20 ? ones[x] : x < 100 ? `${tens[Math.floor(x / 10)]} ${ones[x % 10]}`.trim() : `${ones[Math.floor(x / 100)]} Hundred ${below(x % 100)}`.trim()
  const steps: [number, string][] = currency === 'INR' ? [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']] : [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']]
  const say = (x: number): string => { for (const [s, w] of steps) if (x >= s) return `${say(Math.floor(x / s))} ${w} ${say(x % s)}`.trim(); return below(x) }
  const unit = currency === 'INR' ? 'Rupees' : currency
  return `${say(whole) || 'Zero'} ${unit}${part ? ` and ${below(part)} ${currency === 'INR' ? 'Paise' : 'cents'}` : ''} only`
}
/** A short "when" for lists: the time today, "Yesterday", or the date */
export const ago = (v?: string | null) => { if (!v) return '-'; const d = dayOf(v); return d === today() ? time(v) : d === addDays(today(), -1) ? 'Yesterday' : shapeDate(d) }
/** A clock time like "14:30" the way the shop writes times */
export const clock = (hm?: string | null) => { if (!hm) return '-'; const [h, m] = hm.split(':').map(Number); return h24 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
export const is24 = () => h24
