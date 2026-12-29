import type { Row } from './api'
import { date } from './format'
import { isGst, stateName, taxSplit } from './gst'
import { r2, taxRows } from './pricing'

/** In a GST shop the tax line becomes CGST and SGST, or IGST for another state */
const gstRows = (rows: [string, number][], inter: boolean): [string, number][] => rows.flatMap(([k, v]) => taxSplit(v, inter).map(([n, x]) => [k.replace('Tax', n), x] as [string, number]))
/** The lines between the items and the total. The printed bill, the receipt and the PDF all use these. */
export const sums = (s: Row, gst = false): [string, any][] => ([['Subtotal', s.gross], ['Item discounts', -s.item_discount], ['Extra discount', -s.order_discount], [`Coupon ${s.coupon_code ?? ''}`, -s.coupon_discount], ...(gst ? (x: [string, number][]) => gstRows(x, !!s.inter_state) : (x: [string, number][]) => x)(taxRows(r2(s.gross - s.item_discount - s.order_discount - s.coupon_discount), Number(s.tax), r2(s.total - s.round_off - s.shipping))), ['Rounding', s.round_off], ['Delivery', s.shipping]] as [string, any][]).filter(([k, v]) => k === 'Subtotal' || Number(v))
export const canUpi = (s: Row, set: Row) => set.show_payment_qr && set.upi_id && set.currency_code === 'INR' && s.status !== 'void' && Number(s.due) > 0
/** What stands at the top of a bill, and which columns it needs */
export function billHead(s: Row, items: Row[], set: Row) {
  const gst = isGst(set) && Number(s.tax) > 0, place = stateName(s.place_of_supply), word = gst ? 'Tax invoice' : 'Invoice'
  const facts: [string, string][] = [['Date', date(s.sale_date)], ...(s.corrected_at ? [['Corrected on', date(s.corrected_at)] as [string, string]] : []), ...(s.due_date ? [['Due by', date(s.due_date)] as [string, string]] : []), ...(gst && place ? [['Place of supply', `${place} (${s.place_of_supply})`] as [string, string]] : []), ...(s.tracking_no ? [['Tracking', `${s.courier ? `${s.courier} ` : ''}${s.tracking_no}`] as [string, string]] : [])]
  return { gst, hsn: gst && items.some(i => i.hsn_code), title: s.status === 'void' ? `${word} (void)` : word, facts }
}
/** The customer's address, phone and tax number, as they go under the name */
export const billTo = (c: Row | undefined, gst: boolean): string[] => c ? [c.address, c.phone, c.tax_number && (gst ? `GSTIN: ${c.tax_number}` : c.tax_number)].filter(Boolean) : []
