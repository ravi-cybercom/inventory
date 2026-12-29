import { describe, expect, it } from 'vitest'
import type { Row } from '../lib/api'
import { goodGstin, gstr1, UQC } from '../lib/gstr1'
import { periods } from '../pages/Gstr1'

const doc = (x: Row): Row => ({ part: 'b2b', doc: 'a', sale_id: 'a', number: 'INV-1', day: '2026-11-03', value: 1180, of_number: null, place: '24', inter: false, customer: 'Asha', customer_id: 'c', gstin: '24BBBBB1111B1ZT', rate: 18, taxable: 1000, tax: 180, ...x })
const base: Row = { docs: [], small: [], nil: [], hsn: [], numbers: [], no_code: [], no_unit: [], odd_tax_no: [], wrong_state: [], older: [], delivery: 0, last_year: 0 }
const make = (x: Row, me = '24AAAAA0000A1Z8') => gstr1({ ...base, ...x }, me, '2026-11-30')
describe('GSTR-1 file', () => {
  it('knows a GSTIN with a typing mistake', () => { for (const x of ['24AAAAA0000A1Z8', '27AAPFU0939F1ZV', ' 27aapfu0939f1zv ']) expect(goodGstin(x), x).toBe(true); for (const x of ['24AAAAA0000A1Z5', '27AAPFU0939F1VZ', '27AAPFU0993F1ZV', '27AAPFU0939F1Z', '', null]) expect(goodGstin(x), String(x)).toBe(false) })
  it('puts one bill with two rates in one entry, under its customer', () => {
    const { json, name } = make({ docs: [doc({}), doc({ rate: 5, taxable: 71.43, tax: 3.57 }), doc({ doc: 'b', number: 'INV-2' })] })
    expect(name).toBe('GSTR1_24AAAAA0000A1Z8_112026.json'); expect(json).toMatchObject({ gstin: '24AAAAA0000A1Z8', fp: '112026' }); expect(json.b2b).toHaveLength(1); expect(json.b2b[0].inv).toHaveLength(2)
    expect(json.b2b[0].inv[0]).toEqual({ inum: 'INV-1', idt: '03-11-2026', val: 1180, pos: '24', rchrg: 'N', inv_typ: 'R', itms: [{ num: 1801, itm_det: { txval: 1000, rt: 18, camt: 90, samt: 90, csamt: 0 } }, { num: 501, itm_det: { txval: 71.43, rt: 5, camt: 1.79, samt: 1.79, csamt: 0 } }] })
    expect(Object.keys(json)).toEqual(['gstin', 'fp', 'version', 'hash', 'b2b'])
  })
  it('puts large bills, credit notes, 0% and the rest where they belong', () => {
    const { json, tables, stop } = make({ docs: [doc({ part: 'b2cl', place: '27', inter: true, gstin: null, value: 118000, taxable: 100000, tax: 18000 }), doc({ part: 'cdnr', doc: 'n', number: 'SR-1', of_number: 'INV-1' }), doc({ part: 'cdnur', doc: 'm', number: 'SR-2', gstin: null, place: '27', inter: true })], small: [{ place: '24', inter: false, rate: 18, taxable: -500, tax: -90.01 }, { place: '27', inter: true, rate: 0.25, taxable: 100, tax: 0.25 }], nil: [{ b2b: true, inter: true, amount: 5 }, { b2b: false, inter: false, amount: -7 }] })
    expect(stop).toEqual([]); expect(json.b2cl[0]).toMatchObject({ pos: '27', inv: [{ itms: [{ itm_det: { iamt: 18000 } }] }] }); expect(json.b2cl[0].inv[0]).not.toHaveProperty('pos'); expect(json.cdnr[0].nt[0]).toMatchObject({ nt_num: 'SR-1', ntty: 'C', inv_typ: 'R' }); expect(json.cdnur[0]).toMatchObject({ typ: 'B2CL', pos: '27', nt_num: 'SR-2' })
    expect(json.b2cs).toEqual([{ sply_ty: 'INTRA', typ: 'OE', pos: '24', rt: 18, txval: -500, camt: -45.01, samt: -45.01, csamt: 0 }, { sply_ty: 'INTER', typ: 'OE', pos: '27', rt: 0.25, txval: 100, iamt: 0.25, csamt: 0 }])
    expect(json.nil.inv).toEqual([{ sply_ty: 'INTRB2B', expt_amt: 0, nil_amt: 5, ngsup_amt: 0 }, { sply_ty: 'INTRAB2C', expt_amt: 0, nil_amt: -7, ngsup_amt: 0 }]); expect(tables.find(t => t.name.startsWith('Credit notes to'))!.taxable).toBe(-1000)
  })
  it('splits the HSN codes and counts the numbers', () => {
    const { json } = make({ hsn: [{ b2b: true, hsn: '8516', rate: 18, unit: 'PCS', qty: 2, taxable: 100, igst: 18, local_tax: 0 }, { b2b: false, hsn: '9987', rate: 18, unit: 'NA', qty: 0, taxable: 10, igst: 0, local_tax: 1.8 }, { b2b: false, hsn: '1006', rate: 0, unit: 'KGS', qty: 0, taxable: 0, igst: 0, local_tax: 0 }], numbers: [{ kind: 'sale', first: 'INV-1', last: 'INV-9', total: 9, cancelled: 2 }, { kind: 'return', first: 'SR-1', last: 'SR-1', total: 1, cancelled: 0 }] })
    expect(json.hsn).toEqual({ hsn_b2b: [{ num: 1, hsn_sc: '8516', uqc: 'PCS', qty: 2, rt: 18, txval: 100, iamt: 18, camt: 0, samt: 0, csamt: 0 }], hsn_b2c: [{ num: 1, hsn_sc: '9987', uqc: 'NA', qty: 0, rt: 18, txval: 10, iamt: 0, camt: 0.9, samt: 0.9, csamt: 0 }] })
    expect(json.doc_issue.doc_det).toEqual([{ doc_num: 1, doc_typ: 'Invoices for outward supply', docs: [{ num: 1, from: 'INV-1', to: 'INV-9', totnum: 9, cancel: 2, net_issue: 7 }] }, { doc_num: 5, doc_typ: 'Credit Note', docs: [{ num: 1, from: 'SR-1', to: 'SR-1', totnum: 1, cancel: 0, net_issue: 1 }] }])
  })
  it('stops at what the portal refuses and names what to look at', () => {
    const words = (x: Row, me?: string) => { const g = make(x, me); return { stop: g.stop.map(p => p.text).join('\n'), look: g.look.map(p => p.text).join('\n') } }
    expect(words({}, '').stop).toMatch(/not filled in/); expect(words({}, '24AAAAA0000A1Z5').stop).toMatch(/typing mistake/); expect(words({ docs: [doc({ gstin: '24BBBBB1111B1Z4' })] }).stop).toMatch(/customers/); expect(words({ docs: [doc({ rate: 13 })] }).stop).toMatch(/13%/); expect(words({ numbers: [{ kind: 'sale', first: 'INV_1', last: 'INV_1', total: 1, cancelled: 0 }] }).stop).toMatch(/INV_1/); expect(words({ wrong_state: [{ id: 'a', number: 'INV-1' }] }).stop).toMatch(/state/)
    const h = { b2b: false, rate: 18, unit: 'PCS', qty: 1, taxable: 1, igst: 0, local_tax: 0.18 }, w = words({ no_code: [{ id: 'p', name: 'Cup' }], no_unit: ['Thali'], odd_tax_no: [{ id: 'c', name: 'Asha', number: 'X' }], older: [{ id: 's', number: 'INV-1', day: '2026-10-01', what: 'corrected' }], nil: [{ b2b: false, inter: false, amount: 5 }], delivery: 40, hsn: [{ ...h, hsn: '85167' }] }); expect(w.stop).toBe(''); for (const x of [/1 product has no HSN/, /Thali/, /not a GSTIN/, /older bills/, /nil rated/, /₹40/, /85167/]) expect(w.look).toMatch(x)
    expect(words({ hsn: [{ ...h, hsn: '8516' }] }).look).toBe(''); expect(words({ hsn: [{ ...h, hsn: '8516' }], last_year: 6e7 }).look).toMatch(/at least 6/)
  })
  it('offers months and quarters', () => {
    expect(periods(1, '2027-01-05').slice(0, 2)).toEqual([{ value: '2027-01-01_2027-01-31', label: 'January 2027' }, { value: '2026-12-01_2026-12-31', label: 'December 2026' }]); expect(periods(3, '2027-02-05').slice(0, 2)).toEqual([{ value: '2027-01-01_2027-03-31', label: 'Jan to Mar 2027' }, { value: '2026-10-01_2026-12-31', label: 'Oct to Dec 2026' }]); expect(new Set(UQC.map(x => x[0])).size).toBe(45)
  })
})
