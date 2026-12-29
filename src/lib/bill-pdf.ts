import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import { upiLink } from '../components/Upi'
import type { Row } from './api'
import { billHead, billTo, canUpi, sums } from './bill'
import { date, inWords, money, moneyIn, qty } from './format'
import { taxSplit, taxTable } from './gst'
import { ACCENTS, look } from './look'
import bold from '../assets/bill-bold.ttf?inline'
import regular from '../assets/bill-regular.ttf?inline'

// The bill as a PDF, made on this device, in the design chosen in Settings. Sizes are points on an A4 page.
// The font in the file knows Latin letters and money signs. Words in other scripts, like Hindi or Gujarati,
// need their letters joined, so the browser draws those and they go in as small pictures.
const W = 595.28, H = 841.89, INK = '#18202c', DIM = '#5d6878', LINE = '#dfe4ec', SOFT = '#f5f7fa', BAD = '#b3261e', SCALE = 4
type Look = { size?: number; b?: boolean; color?: string; align?: 'left' | 'right' | 'center' }
interface Col { head: string; num?: boolean; cells: { v: string; sub?: string; bad?: boolean; b?: boolean }[] }

/** A picture as PNG, which a PDF can hold whatever it was before. A logo that will not load is left out. */
const picture = (url: string) => new Promise<{ src: string; w: number; h: number } | null>(done => {
  const i = new Image(), stop = setTimeout(() => done(null), 6000); i.crossOrigin = 'anonymous'
  i.onerror = () => { clearTimeout(stop); done(null) }
  i.onload = () => { clearTimeout(stop); try { const w = i.naturalWidth || 300, h = i.naturalHeight || 150, k = Math.min(1, 700 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); done({ src: c.toDataURL('image/png'), w, h }) } catch { done(null) } }
  i.src = url
})

export async function billPdf({ sale: s, items, customer, settings: set }: { sale: Row; items: Row[]; customer?: Row; settings: Row }): Promise<File> {
  const kind: string = set.invoice_template ?? 'classic', modern = kind === 'modern', small = kind === 'compact', M = small ? 32 : 40, base = small ? 8 : 9, brand = (ACCENTS[look().accent] ?? ACCENTS.Indigo)[0], soft = (ACCENTS[look().accent] ?? ACCENTS.Indigo)[2]
  const { gst, hsn, title, facts } = billHead(s, items, set), logo = set.logo_url ? await picture(set.logo_url) : null
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true }), shop: string = set.legal_name || set.company_name || ''
  for (const [style, data] of [['normal', regular], ['bold', bold]]) { doc.addFileToVFS(`bill-${style}.ttf`, data.slice(data.indexOf(',') + 1)); doc.addFont(`bill-${style}.ttf`, 'bill', style) }
  doc.setProperties({ title: `${title} ${s.number}`, author: shop, creator: shop })

  // ---- words
  const pen = document.createElement('canvas').getContext?.('2d') ?? null, drawn = new Map<string, { src: string; w: number; h: number }>()
  const face = (size: number, b?: boolean) => `${b ? 600 : 400} ${size * SCALE}px "Inter Variable", system-ui, sans-serif`
  const font = (size: number, b?: boolean) => { doc.setFont('bill', b ? 'bold' : 'normal'); doc.setFontSize(size) }
  font(base); const known = (doc.getFont() as any).metadata, plain = (t: string) => !pen || [...t].every(c => known.characterToGlyph(c.codePointAt(0)) > 0)
  const clean = (t: any) => String(t ?? '').normalize('NFC').replace(/[\t\r]+/g, ' ').replace(/[\u200b\u2060\ufeff\u00ad]/g, '')
  const width = (t: string, size: number, b?: boolean) => { if (plain(t)) { font(size, b); return doc.getTextWidth(t) } pen!.font = face(size, b); return pen!.measureText(t).width / SCALE }
  /** One line. y is the line the letters stand on. */
  const text = (t: string, x: number, y: number, { size = base, b, color = INK, align = 'left' }: Look = {}) => {
    if (!t) return; const w = width(t, size, b), left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x
    if (plain(t)) { font(size, b); doc.setTextColor(color); doc.text(t, left, y); return }
    const key = [t, size, b, color].join('|'); let p = drawn.get(key)
    if (!p) { const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = Math.ceil((w + 2) * SCALE); c.height = Math.ceil(size * 2 * SCALE); g.font = face(size, b); g.fillStyle = color; g.textBaseline = 'alphabetic'; g.fillText(t, SCALE, size * 1.4 * SCALE); drawn.set(key, p = { src: c.toDataURL('image/png'), w: c.width / SCALE, h: c.height / SCALE }) }
    doc.addImage(p.src, 'PNG', left - 1, y - size * 1.4, p.w, p.h, key, 'FAST')
  }
  const letters = (t: string) => 'Segmenter' in Intl ? [...new Intl.Segmenter().segment(t)].map(x => x.segment) : [...t]
  const wrap = (all: any, max: number, size = base, b?: boolean): string[] => clean(all).split('\n').flatMap(par => {
    const out: string[] = []; let cur = ''
    for (let w of par.split(/ +/)) {
      if (cur && width(`${cur} ${w}`, size, b) <= max) { cur += ` ${w}`; continue }
      if (cur) out.push(cur)
      while (w && width(w, size, b) > max) { const l = letters(w); let n = 1; while (n < l.length && width(l.slice(0, n + 1).join(''), size, b) <= max) n++; if (n >= l.length) break; out.push(l.slice(0, n).join('')); w = l.slice(n).join('') }
      cur = w
    }
    return [...out, cur]
  })

  // ---- pages
  let y = M; const bottom = H - M - 14, gap = small ? 1.35 : 1.45
  const next = () => { doc.addPage(); y = M; text(`${title} ${s.number}, continued`, M, y + base, { color: DIM }); y += base * 2.4 }
  const room = (h: number) => { if (y + h > bottom) { next(); return true } return false }
  const lines = (all: any, x: number, max: number, o: Look = {}) => { const size = o.size ?? base; for (const l of wrap(all, max, size, o.b)) { room(size * gap); text(l, x, y + size, o); y += size * gap } }
  const box = (x: number, top: number, w: number, h: number, color: string, r = 0) => { doc.setFillColor(color); r ? doc.roundedRect(x, top, w, h, r, r, 'F') : doc.rect(x, top, w, h, 'F') }
  const rule = (at = y, x = M, to = W - M) => { doc.setDrawColor(LINE); doc.setLineWidth(.6); doc.line(x, at, to, at) }
  const table = (cols: Col[], wide: number, size: number, tint?: string) => {
    // Numbers get the room they need, names get the rest
    let pad = 5; const need = (c: Col, z: number) => Math.max(width(c.head, z - .5, true), ...c.cells.map(x => Math.max(width(x.v, z, x.b), x.sub ? width(x.sub, z - 1) : 0))) + pad * 2
    let ws = cols.map(() => 0); const fit = () => { ws = cols.map((c, i) => i === wide ? 0 : need(c, size)); ws[wide] = W - M * 2 - ws.reduce((a, b) => a + b, 0) }
    fit(); while (ws[wide] < 120 && size > 5.5) { size -= .5; pad = Math.max(2.5, pad - .5); fit() }
    const at = (i: number) => M + ws.slice(0, i).reduce((a, b) => a + b, 0), put = (c: Col, i: number, t: string, line: number, o: Look) => text(t, c.num ? at(i) + ws[i] - pad : at(i) + pad, line, { ...o, align: c.num ? 'right' : 'left' })
    const head = () => { const h = size * 2.3; if (tint) box(M, y, W - M * 2, h, tint); cols.forEach((c, i) => put(c, i, c.head, y + size * 1.45, { size: size - .5, b: true, color: tint ? INK : DIM })); y += h; if (!tint) rule() }
    const rows = cols[0].cells.map((_, r) => { const cell = cols.map((c, i) => ({ t: i === wide ? wrap(c.cells[r].v, ws[i] - pad * 2, size, c.cells[r].b) : [clean(c.cells[r].v)], sub: c.cells[r].sub ? i === wide ? wrap(c.cells[r].sub, ws[i] - pad * 2, size - 1) : [c.cells[r].sub!] : [] })); return { cell, h: Math.max(...cell.map(x => x.t.length * size * 1.35 + x.sub.length * (size - 1) * 1.4)) + size * (small ? .55 : .95) } })
    room(size * 2.3 + (rows[0]?.h ?? 0)); head()
    rows.forEach((row, r) => {
      if (room(row.h)) head()
      const top = y + size * (small ? .2 : .4); row.cell.forEach((x, i) => { const c = cols[i], v = c.cells[r]; x.t.forEach((t, k) => put(c, i, t, top + size + k * size * 1.35, { size, b: v.b })); x.sub.forEach((t, k) => put(c, i, t, top + x.t.length * size * 1.35 + (size - 1) + k * (size - 1) * 1.4, { size: size - 1, color: v.bad ? BAD : DIM })) }); y += row.h; rule()
    })
  }

  // ---- the shop, and what this paper is
  const on = modern ? '#ffffff' : INK, quiet = modern ? '#ffffff' : DIM, half = (W - M * 2 - 24) / 2, big = small ? 12 : 15, left = [set.address, [set.phone, set.email, set.website].filter(Boolean).join(' · '), set.tax_number && `${set.tax_label ?? 'Tax number'}: ${set.tax_number}`].filter(Boolean).join('\n'), pic = logo ? (k => ({ w: logo.w * k, h: logo.h * k }))(Math.min(150 / logo.w, (small ? 30 : 46) / logo.h)) : null
  const nameLines = wrap(shop, half, big, true), leftLines = wrap(left, half), size = modern ? 21 : big, factLines = facts.flatMap(([k, v]) => wrap(`${k}: ${v}`, half)), tall = Math.max((pic ? pic.h + 8 : 0) + nameLines.length * big * 1.3 + leftLines.length * base * gap, wrap(title, half, size, true).length * size * 1.3 + base * 1.6 + factLines.length * base * gap)
  if (modern) box(0, 0, W, M + tall + 18, brand)
  let a = y; if (pic) { if (modern) box(M - 4, a - 4, pic.w + 8, pic.h + 8, '#ffffff', 4); doc.addImage(logo!.src, 'PNG', M, a, pic.w, pic.h, 'logo', 'FAST'); a += pic.h + 8 }
  for (const l of nameLines) { text(l, M, a + big, { size: big, b: true, color: on }); a += big * 1.3 } for (const l of leftLines) { text(l, M, a + base, { color: quiet }); a += base * gap }
  let z = y; for (const l of wrap(title, half, size, true)) { text(l, W - M, z + size, { size, b: true, color: on, align: 'right' }); z += size * 1.3 } text(clean(s.number), W - M, z + base + 1, { size: base + 1, b: true, color: on, align: 'right' }); z += base * 1.6; for (const l of factLines) { text(l, W - M, z + base, { color: quiet, align: 'right' }); z += base * gap }
  y += tall + (modern ? 36 : small ? 10 : 20); if (small) { rule(); y += 10 }

  // ---- the customer
  const to = billTo(customer, gst); if (!customer && gst && s.customer_tax_number) to.push(`GSTIN: ${s.customer_tax_number}`)
  const inner = modern ? 12 : 0, toLines = wrap(to.join(small ? ' · ' : '\n'), W - M * 2 - inner * 2).filter(Boolean), nameTo = wrap(s.customer_name, W - M * 2 - inner * 2, base + 1, true), h = base * gap + nameTo.length * (base + 1) * gap + toLines.length * base * gap
  if (modern) { box(M, y, W - M * 2, h + 20, SOFT, 6); y += 10 }
  text('Bill to', M + inner, y + base, { color: DIM }); y += base * gap; for (const l of nameTo) { text(l, M + inner, y + base + 1, { size: base + 1, b: true }); y += (base + 1) * gap } for (const l of toLines) { text(l, M + inner, y + base, { color: DIM }); y += base * gap } y += modern ? 24 : small ? 8 : 16

  // ---- the items
  const tax = set.show_tax !== false, col = (head: string, f: (r: Row, i: number) => Col['cells'][0] | string, num = true): Col => ({ head, num, cells: items.map((r, i) => { const v = f(r, i); return typeof v === 'string' ? { v } : v }) })
  table([col('#', (_, i) => String(i + 1), false), col('Item', r => ({ v: clean(r.name), b: true, sub: r.warranty_until ? `Warranty until ${date(r.warranty_until)}` : undefined }), false), ...(hsn ? [col('HSN', r => r.hsn_code || '-', false)] : []), col('Qty', r => ({ v: qty(r.qty), ...(Number(r.returned_qty) > 0 && { sub: `${qty(r.returned_qty)} returned`, bad: true }) })), col('Price', r => money(r.unit_price)), col('Discount', r => Number(r.discount) ? money(r.discount) : '-'), ...(tax ? [col('Tax', r => gst ? `${qty(r.tax_rate)}%` : { v: money(r.tax), sub: `${qty(r.tax_rate)}%` })] : []), col('Total', r => ({ v: money(r.total), b: true }))], 1, base, modern ? soft : undefined)
  if (gst) {
    const inter = !!s.inter_state, rows = taxTable(items, inter), share = inter ? 1 : 2, size = base - 1, c = (head: string, f: (r: (typeof rows)[0]) => string, num = true): Col => ({ head, num, cells: rows.map(r => ({ v: f(r) })) })
    y += 12; room(size * 7); text('Tax by HSN code', M + 5, y + size, { size, color: DIM }); y += size * 1.6
    table([c('HSN', r => r.hsn || '-', false), c('Before tax', r => money(r.taxable)), ...taxSplit(0, inter).map(([k], i) => c(k, r => `${money(r.parts[i][1])} (${qty(r.rate / share)}%)`)), c('Total tax', r => money(r.tax))], 0, size)
  }

  // ---- the sums, with the words and the payment code beside them
  y += 14; const other = set.second_currency ? set.second : undefined, rows: [string, string, boolean?][] = [...sums(s, gst).map(([k, v]) => [k, money(v)] as [string, string]), ['Total', money(s.total), true], ...(other ? [[`In ${other.name}`, moneyIn(Number(s.total) / Number(other.rate), other.code)] as [string, string]] : []), ...(Number(s.returned) > 0 ? [['Returned', money(-s.returned)] as [string, string]] : []), ['Paid', money(s.paid)], ...(Number(s.due) !== 0 ? [['Due', money(s.due)] as [string, string]] : [])]
  const sw = 220, sx = W - M - sw, lw = sx - M - 24, rh = base * 1.65, pay = canUpi(s, set), words = set.currency_code === 'INR' ? wrap(`In words: ${inWords(s.total)}`, lw) : [], q = 84, sumH = rows.length * rh + 16, sideH = words.length * base * gap + (pay ? q + 14 : 0)
  room(Math.max(sumH, sideH)); const top = y; let r = top
  for (const [k, v, total] of rows) { if (total) { r += 4; if (modern) box(sx - 8, r, sw + 8, rh + 6, brand, 4); else rule(r, sx); text(k, sx, r + base + 5, { size: base + 1.5, b: true, color: on }); text(v, W - M - (modern ? 8 : 0), r + base + 5, { size: base + 1.5, b: true, color: on, align: 'right' }); r += rh + 10 } else { const due = k === 'Due'; text(k, sx, r + base, { color: due ? INK : DIM, b: due }); text(v, W - M - (modern ? 8 : 0), r + base, { align: 'right', b: due }); r += rh } }
  let l = top; for (const w of words) { text(w, M, l + base); l += base * gap }
  if (pay) {
    const link = upiLink(set.upi_id, set.company_name, Number(s.due), s.number), { size: n, data } = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules, u = q / n; l += 8; doc.setFillColor('#000000')
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (data[i * n + j]) { let e = j; while (e < n && data[i * n + e]) e++; doc.rect(M + j * u, l + i * u, (e - j) * u, u * 1.02, 'F'); j = e }
    doc.link(M, l, q, q, { url: link }); let t = l + 14; for (const w of [...wrap(`Scan with any UPI app to pay ${money(s.due)}.`, lw - q - 12), ...wrap(`UPI ID: ${set.upi_id}`, lw - q - 12)]) { text(w, M + q + 12, t + base, { color: DIM }); t += base * gap } l += q
  }
  y = Math.max(r, l) + 18
  if (set.invoice_terms) { room(base * 4); text('Terms', M, y + base, { b: true }); y += base * 1.6; lines(set.invoice_terms, M, W - M * 2, { color: DIM }); y += 12 }
  if (set.invoice_footer) lines(set.invoice_footer, W / 2, W - M * 2, { color: DIM, align: 'center' })
  const pages = doc.getNumberOfPages(); if (pages > 1) for (let p = 1; p <= pages; p++) { doc.setPage(p); text(`Page ${p} of ${pages}`, W - M, H - M + 6, { size: 7.5, color: DIM, align: 'right' }) }
  return new File([doc.output('arraybuffer')], `${clean(s.number).replace(/[^\p{L}\p{N}._-]+/gu, '-')}.pdf`, { type: 'application/pdf' })
}
