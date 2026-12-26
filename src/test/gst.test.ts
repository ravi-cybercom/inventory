import { describe, expect, it } from 'vitest'
import { isGst, stateName, taxSplit, taxTable } from '../lib/gst'
describe('GST', () => {
  it('splits a tax in two halves that add up again', () => { for (const t of [0, 0.01, 0.05, 17.99, 449.82, 1000.01]) { const [[, c], [, s]] = taxSplit(t, false); expect(Math.round((c + s) * 100) / 100).toBe(t); expect(Math.abs(c - s)).toBeLessThan(0.011) } expect(taxSplit(18, true)).toEqual([['IGST', 18]]) })
  it('adds up the lines with the same code and rate', () => { const r = taxTable([{ hsn_code: '6109', tax_rate: 5, net: 100, tax: 5 }, { hsn_code: '6109', tax_rate: '5.00', net: 50.1, tax: 2.51 }, { hsn_code: null, tax_rate: 18, net: 10, tax: 1.8 }], false); expect(r.map(x => [x.hsn, x.rate, x.taxable, x.tax])).toEqual([['', 18, 10, 1.8], ['6109', 5, 150.1, 7.51]]) })
  it('knows an Indian tax number', () => { expect(isGst({ currency_code: 'INR', tax_number: '24AAAAA0000A1Z5' })).toBe(true); expect(isGst({ currency_code: 'INR', tax_number: '' })).toBe(false); expect(isGst({ currency_code: 'USD', tax_number: '24AAAAA0000A1Z5' })).toBe(false); expect(stateName('24')).toBe('Gujarat') })
})
