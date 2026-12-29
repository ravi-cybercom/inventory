import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { billPdf } from '../lib/bill-pdf'
import { inWords, money } from '../lib/format'

const dir = process.env.BILLS ?? mkdtempSync(join(tmpdir(), 'bills-'))
/** The words of a PDF, the way a reader sees them */
const read = async (f: File, name: string) => { const at = join(dir, `${name}.pdf`), b = await new Promise<ArrayBuffer>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(f) }); writeFileSync(at, new Uint8Array(b)); return execFileSync('pdftotext', ['-layout', at, '-'], { encoding: 'utf8' }) }
const set = { company_name: 'Test Shop', legal_name: 'Test Shop Private Limited', address: '12 Market Road\nAhmedabad 380001', phone: '98250 00000', email: 'shop@example.com', tax_label: 'GSTIN', tax_number: '24ABCDE1234F1Z5', currency_code: 'INR', show_payment_qr: true, upi_id: 'shop@upi', invoice_terms: 'Goods once sold are changed within 7 days.', invoice_footer: 'Thank you for shopping with us' }
const item = (i: number, x = {}) => ({ id: String(i), name: `Product ${i}`, qty: 2, unit_price: 1249, discount: 0, tax_rate: 18, net: 2498, tax: 449.64, total: 2947.64, returned_qty: 0, hsn_code: '8518', ...x })
const sale = (n: number, x = {}) => ({ number: 'INV-00042', status: 'completed', sale_date: '2026-12-29', due_date: '2027-01-13', customer_name: 'Ramesh Patel', place_of_supply: '24', inter_state: false, gross: 2498 * n, item_discount: 0, order_discount: 0, coupon_discount: 0, tax: 449.64 * n, shipping: 0, round_off: 0, total: 2947.64 * n, returned: 0, paid: 0, due: 2947.64 * n, ...x })
const customer = { address: '4 Station Road\nSurat', phone: '99090 12345', tax_number: '24AAAAA0000A1Z5' }

describe('the bill as a PDF', () => {
  for (const invoice_template of ['classic', 'modern', 'compact']) it(`has everything a GST bill needs, ${invoice_template}`, async () => {
    const items = [item(1, { name: 'Wireless headset with a very long name that does not fit on one line of the bill, black, with case', warranty_until: '2027-12-29' }), item(2, { returned_qty: 1 }), item(3, { hsn_code: '6109' })], s = sale(3), f = await billPdf({ sale: s, items, customer, settings: { ...set, invoice_template } }), t = await read(f, invoice_template)
    expect(f.name).toBe('INV-00042.pdf'); expect(f.type).toBe('application/pdf')
    for (const w of ['Tax invoice', 'INV-00042', '29 Dec 2026', '13 Jan 2027', 'Gujarat (24)', 'Test Shop Private Limited', 'GSTIN: 24ABCDE1234F1Z5', 'Ramesh Patel', 'GSTIN: 24AAAAA0000A1Z5', 'Warranty until 29 Dec 2027', '1 returned', 'CGST', 'SGST', '8518', '6109', money(s.total), 'In words:', 'UPI ID: shop@upi', 'Terms', 'Thank you for shopping with us']) expect(t).toContain(w)
    expect(t.replace(/\s+/g, ' ')).toContain('Rupees'); expect(inWords(s.total)).toContain('Rupees'); expect(t).not.toContain('IGST'); expect(t).not.toContain('Page 1')
  })
  it('goes on to more pages, with the headings again, and loses no item', async () => {
    const items = Array.from({ length: 70 }, (_, i) => item(i + 1)), t = await read(await billPdf({ sale: sale(70, { inter_state: true, place_of_supply: '27' }), items, customer, settings: set }), 'long'), pages = t.split('\f').filter(p => p.trim()); expect(pages.length).toBeGreaterThan(2)
    for (let i = 1; i <= 70; i++) expect(t).toMatch(new RegExp(`Product ${i}\\s`)); expect(pages[1]).toMatch(/INV-00042, continued/); expect(pages[1]).toMatch(/Item\s+HSN\s+Qty/); expect(t).toContain(`Page ${pages.length} of ${pages.length}`); expect(t).toContain('IGST'); expect(t).not.toContain('CGST')
  })
  it('stays inside the page with very large amounts, and without GST', async () => {
    const big = { unit_price: 98765432.1, discount: 1234567.89, tax: 0, tax_rate: 0, total: 196296296.31 }, t = await read(await billPdf({ sale: sale(1, { total: 196296296.31, gross: 197530864.2, item_discount: 1234567.89, tax: 0, due: 0, paid: 196296296.31, status: 'void' }), items: [item(1, big)], settings: { ...set, tax_number: '', invoice_template: 'modern' } }), 'big')
    expect(t).toContain('Invoice (void)'); expect(t).toContain('₹19,62,96,296.31'); expect(t).toContain('₹9,87,65,432.10'); expect(t).not.toContain('CGST'); expect(t).not.toContain('UPI ID')
  })
})
