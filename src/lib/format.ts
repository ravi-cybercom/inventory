let currency = 'INR', locale = 'en-IN', tz = 'Asia/Kolkata'
export function setFormats(c?: string, zone?: string) {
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
export const date = (v?: string | null) => v ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(v.slice(0, 10) + 'T00:00:00Z')) : '-'
export const time = (v?: string | null) => v ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(v)) : '-'
export const stamp = (v?: string | null) => v ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(v)) : '-'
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
