import type { Row } from './api'

/** Indian states and union territories with the number that starts their GSTINs */
export const STATES: [string, string][] = ([['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh']] as [string, string][]).sort((a, b) => a[1].localeCompare(b[1]))
export const stateName = (code?: string | null) => STATES.find(s => s[0] === code)?.[1] ?? ''
/** The shop writes GST invoices once it has an Indian tax number */
export const isGst = (s: Row) => s.currency_code === 'INR' && /^\d\d[A-Z0-9]{13}$/i.test(String(s.tax_number ?? '').trim())
const half = (x: number) => Math.round(Number((x * 50).toPrecision(14))) / 100
/** The tax of one sale as it goes on the bill: IGST to another state, else half CGST and half SGST */
export function taxSplit(tax: number, interState: boolean): [string, number][] { if (interState) return [['IGST', tax]]; const c = half(tax); return [['CGST', c], ['SGST', Math.round((tax - c) * 100) / 100]] }
/** What a GST bill lists under its items: one row for every rate */
export function taxTable(items: Row[], interState: boolean) {
  const m = new Map<string, { hsn: string; rate: number; taxable: number; tax: number }>()
  for (const i of items) { const k = `${i.hsn_code ?? ''}|${Number(i.tax_rate)}`, o = m.get(k) ?? { hsn: i.hsn_code ?? '', rate: Number(i.tax_rate), taxable: 0, tax: 0 }; o.taxable = Math.round((o.taxable + Number(i.net)) * 100) / 100; o.tax = Math.round((o.tax + Number(i.tax)) * 100) / 100; m.set(k, o) }
  return [...m.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate).map(r => ({ ...r, parts: taxSplit(r.tax, interState) }))
}
