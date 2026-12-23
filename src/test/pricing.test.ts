import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv } from '../lib/csv'
import { inWords, toMoment, clock24 } from '../lib/format'
import { priceCart, r2, taxRows } from '../lib/pricing'
describe('sums', () => {
  it('shows tax on top apart from tax already in the prices', () => { const l = (tax_inclusive: boolean) => ({ qty: 1, unit_price: 115, discount_pct: 0, tax_rate: 5, tax_inclusive }); const rows = (x: any[]) => { const t = priceCart(x); return taxRows(r2(t.gross - t.item_discount), t.tax, r2(t.total - t.round_off)) }; expect(rows([l(true)])).toEqual([['Tax, already in the prices', 5.48]]); expect(rows([l(false)])).toEqual([['Tax', 5.75]]); expect(rows([l(true), l(false)])).toEqual([['Tax', 5.75], ['Tax, already in the prices', 5.48]]) })
  it('rounds half up, like the database', () => { expect(r2(1.005)).toBe(1.01); expect(r2(2.675)).toBe(2.68); expect(r2(-1.005)).toBe(-1.01) })
  it('spreads a discount so the lines add up', () => { const t = priceCart([{ qty: 3, unit_price: 33.33, discount_pct: 0, tax_rate: 18, tax_inclusive: false }, { qty: 1, unit_price: 10, discount_pct: 5, tax_rate: 5, tax_inclusive: true }], 7); expect(r2(t.lines.reduce((a, l) => a + l.total, 0))).toBe(t.total); expect(r2(t.lines.reduce((a, l) => a + l.tax, 0))).toBe(t.tax) })
  it('reads and writes CSV safely', () => { expect(parseCsv('a,b\r\n"x, ""y""",2\n\n')).toEqual([['a', 'b'], ['x, "y"', '2']]); expect(toCsv([{ a: '=1+1', b: -5 }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }])).toContain("'=1+1,-5") })
  it('says amounts and times in Indian style', () => { expect(inWords(125050.5)).toBe('One Lakh Twenty Five Thousand Fifty Rupees and Fifty Paise only'); expect(toMoment('2026-12-23', '09:05')).toBe('2026-12-23T03:35:00.000Z'); expect(clock24('2026-12-23T03:35:00Z')).toBe('09:05') })
})
