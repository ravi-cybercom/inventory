import type { Row } from './api'
import { date } from './format'

/** What the GST portal calls each unit */
export const UQC: [string, string][] = ([['BAG', 'Bags'], ['BAL', 'Bales'], ['BDL', 'Bundles'], ['BKL', 'Buckles'], ['BOU', 'Billion of units'], ['BOX', 'Boxes'], ['BTL', 'Bottles'], ['BUN', 'Bunches'], ['CAN', 'Cans'], ['CBM', 'Cubic metres'], ['CCM', 'Cubic centimetres'], ['CMS', 'Centimetres'], ['CTN', 'Cartons'], ['DOZ', 'Dozens'], ['DRM', 'Drums'], ['GGK', 'Great gross'], ['GMS', 'Grams'], ['GRS', 'Gross'], ['GYD', 'Gross yards'], ['KGS', 'Kilograms'], ['KLR', 'Kilolitres'], ['KME', 'Kilometres'], ['LTR', 'Litres'], ['MLT', 'Millilitres'], ['MTR', 'Metres'], ['MTS', 'Metric tons'], ['NOS', 'Numbers'], ['PAC', 'Packs'], ['PCS', 'Pieces'], ['PRS', 'Pairs'], ['QTL', 'Quintals'], ['ROL', 'Rolls'], ['SET', 'Sets'], ['SQF', 'Square feet'], ['SQM', 'Square metres'], ['SQY', 'Square yards'], ['TBS', 'Tablets'], ['TGM', 'Ten gross'], ['THD', 'Thousands'], ['TON', 'Tonnes'], ['TUB', 'Tubes'], ['UGS', 'US gallons'], ['UNT', 'Units'], ['YDS', 'Yards'], ['OTH', 'Other']] as [string, string][])
/** The rates that the portal knows */
const RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40], ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** The last character of a GSTIN is worked out from the 14 before it, so most typing mistakes show */
export function goodGstin(x?: string | null) {
  const s = String(x ?? '').trim().toUpperCase(); if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z][1-9A-JZ][0-9A-Z]$/.test(s)) return false
  let sum = 0; for (let i = 0; i < 14; i++) { const p = ABC.indexOf(s[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + p % 36 }
  return ABC[(36 - sum % 36) % 36] === s[14]
}
const r2 = (x: any) => { const v = Math.round(Number((Number(x) * 100).toPrecision(15))) / 100; return v === 0 ? 0 : v }, dmy = (d: string) => d.split('-').reverse().join('-')
/** The portal wants CGST and SGST to be the same amount, so an odd paisa goes to both */
const share = (tax: any, inter: boolean) => { if (inter) return { iamt: r2(tax) }; const h = Math.sign(Number(tax)) * r2(Math.abs(Number(tax)) / 2); return { camt: h, samt: h } }
const by = <T,>(rows: T[], key: (r: T) => string) => { const m = new Map<string, T[]>(); for (const r of rows) { const k = key(r); m.get(k)?.push(r) ?? m.set(k, [r]) } return [...m.entries()] }
export type Problem = { text: string; to?: string; link?: string; names?: { text: string; to?: string }[] }
export type Line = { table: string; name: string; count: number | null; taxable: number; igst: number; cgst: number; sgst: number }

/**
 * Turns the answer of gst_return into the file that the GST portal takes under "Prepare offline", laid out like the file of the portal's own offline tool 3.2.4.
 * `stop` holds what the portal would refuse, `look` what a person has to decide.
 */
export function gstr1(d: Row, shop: string, until: string) {
  const gstin = shop.trim().toUpperCase(), docs = d.docs as Row[], small = d.small as Row[], nil = d.nil as Row[], hsn = d.hsn as Row[], stop: Problem[] = [], look: Problem[] = [], bill = (r: Row) => ({ text: r.of_number ? `${r.number} (${r.of_number})` : r.number, to: `/sales/${r.sale_id ?? r.id}` }), part = (p: string) => docs.filter(r => r.part === p)
  const items = (rows: Row[]) => rows.map(r => ({ num: Math.round(Number(r.rate) * 100) + 1, itm_det: { txval: r2(r.taxable), rt: Number(r.rate), ...share(r.tax, r.inter), csamt: 0 } }))
  const invoice = (rows: Row[]) => ({ inum: rows[0].number, idt: dmy(rows[0].day), val: r2(rows[0].value) }), note = (rows: Row[]) => ({ nt_num: rows[0].number, nt_dt: dmy(rows[0].day), ntty: 'C', val: r2(rows[0].value) })
  const b2b = by(part('b2b'), r => r.gstin).map(([ctin, all]) => ({ ctin, inv: by(all, r => r.doc).map(([, rows]) => ({ ...invoice(rows), pos: rows[0].place, rchrg: 'N', inv_typ: 'R', itms: items(rows) })) }))
  const b2cl = by(part('b2cl'), r => r.place).map(([pos, all]) => ({ pos, inv: by(all, r => r.doc).map(([, rows]) => ({ ...invoice(rows), itms: items(rows) })) }))
  const b2cs = small.map(r => ({ sply_ty: r.inter ? 'INTER' : 'INTRA', typ: 'OE', pos: r.place, rt: Number(r.rate), txval: r2(r.taxable), ...share(r.tax, r.inter), csamt: 0 }))
  const cdnr = by(part('cdnr'), r => r.gstin).map(([ctin, all]) => ({ ctin, nt: by(all, r => r.doc).map(([, rows]) => ({ ...note(rows), pos: rows[0].place, rchrg: 'N', inv_typ: 'R', itms: items(rows) })) }))
  const cdnur = by(part('cdnur'), r => r.doc).map(([, rows]) => ({ ...note(rows), typ: 'B2CL', pos: rows[0].place, itms: items(rows) }))
  const nilRows = nil.map(r => ({ sply_ty: `${r.inter ? 'INTR' : 'INTRA'}B2${r.b2b ? 'B' : 'C'}`, expt_amt: 0, nil_amt: r2(r.amount), ngsup_amt: 0 }))
  const codes = (want: boolean) => hsn.filter(r => r.b2b === want).map(r => { const s = share(r.local_tax, false); return { hsn_sc: r.hsn as string, uqc: r.unit as string, qty: r2(r.qty), rt: Number(r.rate), txval: r2(r.taxable), iamt: r2(r.igst), camt: s.camt!, samt: s.samt!, csamt: 0 } }).filter(r => r.qty || r.txval || r.iamt || r.camt).map((r, i) => ({ num: i + 1, ...r }))
  const hb = codes(true), hc = codes(false), series = (kind: string) => (d.numbers as Row[]).filter(r => r.kind === kind).map((r, i) => ({ num: i + 1, from: r.first as string, to: r.last as string, totnum: Number(r.total), cancel: Number(r.cancelled), net_issue: Number(r.total) - Number(r.cancelled) }))
  const issued = [{ doc_num: 1, doc_typ: 'Invoices for outward supply', docs: series('sale') }, { doc_num: 5, doc_typ: 'Credit Note', docs: series('return') }].filter(x => x.docs.length)
  const json: Record<string, any> = { gstin, fp: until.slice(5, 7) + until.slice(0, 4), version: 'GST3.2.4', hash: 'hash', ...(b2b.length && { b2b }), ...(b2cl.length && { b2cl }), ...(b2cs.length && { b2cs }), ...(cdnr.length && { cdnr }), ...(cdnur.length && { cdnur }), ...(nilRows.length && { nil: { inv: nilRows } }), ...(issued.length && { doc_issue: { doc_det: issued } }), ...((hb.length || hc.length) && { hsn: { ...(hb.length && { hsn_b2b: hb }), ...(hc.length && { hsn_b2c: hc }) } }) }

  // what the portal refuses
  if (!goodGstin(gstin)) stop.push({ text: gstin ? `Your own GSTIN ${gstin} has a typing mistake in it.` : 'Your GSTIN is not filled in yet.', to: '/settings/company', link: gstin ? 'Correct it' : 'Add the GSTIN' })
  const wrong = by(docs.filter(r => r.gstin && !goodGstin(r.gstin) && (r.part === 'b2b' || r.part === 'cdnr')), r => r.customer_id)
  if (wrong.length) stop.push({ text: 'These customers have a GSTIN with a typing mistake in it. Correct it on the customer.', names: wrong.map(([k, [r]]) => ({ text: `${r.customer}: ${r.gstin}`, to: `/people/customers/${k}` })) })
  const odd = [...new Set([...docs, ...small, ...hsn].map(r => Number(r.rate)).filter(x => !RATES.includes(x)))]
  if (odd.length) stop.push({ text: `The portal does not know a tax rate of ${odd.map(x => `${x}%`).join(', ')}. Correct the bills and the tax of those products.`, to: '/sales', link: 'Open the bills', names: by(docs.filter(r => odd.includes(Number(r.rate))), r => r.doc).map(([, [r]]) => bill(r)) })
  const numbers = (d.numbers as Row[]).flatMap(r => [r.first, r.last]).filter(x => !/^(?=.*[1-9A-Za-z])[A-Za-z0-9/-]{1,16}$/.test(x)); if (numbers.length) stop.push({ text: `The portal takes numbers of up to 16 letters, digits, - and /. These do not fit: ${numbers.join(', ')}.` })
  if (d.wrong_state.length) stop.push({ text: 'These bills were made before your state was filled in, or with another one, so CGST, SGST and IGST do not fit. Open each one, press Correct and save it.', names: (d.wrong_state as Row[]).map(bill) })

  // what a person has to look at
  if (d.no_code.length) look.push({ text: `${d.no_code.length} ${d.no_code.length === 1 ? 'product has' : 'products have'} no HSN code, so ${d.no_code.length === 1 ? 'it is' : 'they are'} missing in table 12. Add the code and it is in the file, also for the bills that are already made.`, names: (d.no_code as Row[]).map(r => ({ text: r.name, to: `/products/${r.id}/edit` })) })
  const need = Number(d.last_year) > 5e7 ? 6 : 4, short = [...new Set(hsn.map(r => r.hsn as string).filter(x => x.length < need || x.length % 2))]
  if (short.length) look.push({ text: `HSN codes have 4, 6 or 8 digits${need === 6 ? ', and at least 6 when you sold for more than 5 crore last year' : ''}. Check these: ${short.join(', ')}.`, to: '/products', link: 'Open products' })
  if (d.no_unit.length) look.push({ text: `These units go in as "Other": ${d.no_unit.join(', ')}. Choose what the GST portal calls them.`, to: '/units', link: 'Open units' })
  if (d.odd_tax_no.length) look.push({ text: 'The tax number of these customers is not a GSTIN, so their bills count as sales to a person without one.', names: (d.odd_tax_no as Row[]).map(r => ({ text: `${r.name}: ${r.number}`, to: `/people/customers/${r.id}` })) })
  if (d.older.length) look.push({ text: 'These older bills were changed or added in these days. If that month was already filed, tell your accountant: it may need an amendment, which this file does not hold.', names: (d.older as Row[]).map(r => ({ text: `${r.number} of ${date(r.day)}, ${({ corrected: 'corrected', void: 'made void', added: 'added later' } as Record<string, string>)[r.what]}`, to: `/sales/${r.id}` })) })
  if (nilRows.length) look.push({ text: 'What you sold with 0% tax is in table 8 as nil rated. If some of it is exempt or outside GST, your accountant can move it on the portal.' })
  if (Number(d.delivery) > 0) look.push({ text: `Delivery charges of ₹${r2(d.delivery).toLocaleString('en-IN')} have no tax in this app, so they are only in the value of the bills. Ask your accountant if tax is due on them.` })
  const text = JSON.stringify(json); if (text.length > 4.7 * 1024 * 1024) stop.push({ text: 'The file is over 5 MB, which is more than the portal takes. File every month instead of every 3 months, or ask your accountant.' })

  const det = (x: any) => x.itm_det ?? x, line = (table: string, name: string, count: number | null, xs: any[], sign = 1): Line => { const f = (k: string) => r2(xs.reduce((a, x) => a + Number(det(x)[k] ?? 0), 0) * sign); return { table, name, count, taxable: f('txval'), igst: f('iamt'), cgst: f('camt'), sgst: f('samt') } }
  const inv = (g: any[], k: 'inv' | 'nt') => g.flatMap(x => x[k]), its = (g: any[]) => g.flatMap(x => x.itms)
  const tables = [line('4', 'Sales to businesses with a GSTIN', inv(b2b, 'inv').length, its(inv(b2b, 'inv'))), line('5', 'Large sales to people in other states', inv(b2cl, 'inv').length, its(inv(b2cl, 'inv'))), line('7', 'All other sales, less what came back', null, b2cs),
    { ...line('8', 'Sold with 0% tax', null, []), taxable: r2(nilRows.reduce((a, r) => a + r.nil_amt, 0)) }, line('9B', 'Credit notes to businesses', inv(cdnr, 'nt').length, its(inv(cdnr, 'nt')), -1), line('9B', 'Credit notes for large sales to people', cdnur.length, its(cdnur), -1)]
  return { json, text, stop, look, tables, hsn: { b2b: hb, b2c: hc }, issued, b2cs, name: `GSTR1_${gstin}_${json.fp}.json`, empty: !docs.length && !small.length && !nil.length && !issued.length }
}
