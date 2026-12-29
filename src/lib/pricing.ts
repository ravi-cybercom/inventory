/** Same sums as app.price_cart in the database, so the counter can show totals at once. The database has the last word. */
export interface CartLine { product_id: string; name: string; sku?: string; qty: number; unit_price: number; discount_pct: number; tax_rate: number; tax_inclusive: boolean; stock?: number; unit?: string; allow_decimal?: boolean; image_url?: string; auto_discount?: number; list_price?: number; hsn_code?: string }
export interface Totals { gross: number; item_discount: number; discount: number; coupon_discount: number; tax: number; round_off: number; total: number; lines: { net: number; tax: number; total: number }[] }

/** The price a customer pays for one, with the tax in it. The bill adds up from the price as it is kept. */
export const withTax = (p: { tax_inclusive?: boolean | null; tax_rate?: any }, price: any) => p.tax_inclusive ? r2(Number(price)) : r2(Number(price) * (1 + Number(p.tax_rate ?? 0) / 100))
export const r2 = (x: number) => { const s = Math.sign(x), a = Math.abs(x); return (s * Math.round(Number((a * 100).toPrecision(14)))) / 100 }
/** Quantities have three decimals (0.125 kg), money has two */
export const r3 = (x: number) => { const s = Math.sign(x), a = Math.abs(x); return (s * Math.round(Number((a * 1000).toPrecision(14)))) / 1000 }
export function priceCart(lines: Pick<CartLine, 'qty' | 'unit_price' | 'discount_pct' | 'tax_rate' | 'tax_inclusive'>[], discount = 0, roundTo = 0): Totals {
  let gross = 0, item = 0
  const after = lines.map(l => { const g = r2(l.qty * l.unit_price), d = r2(g * l.discount_pct / 100); gross = r2(gross + g); item = r2(item + d); return r2(g - d) })
  const sum = r2(after.reduce((a, b) => a + b, 0)), man = Math.min(Math.max(discount || 0, 0), sum)
  let run = 0, prev = 0, tax = 0, total = 0
  const out = lines.map((l, i) => {
    run = r2(run + after[i])
    const share = sum === 0 ? 0 : r2(r2(man * run / sum) - prev); prev = r2(prev + share)
    const base = r2(after[i] - share)
    const t = l.tax_inclusive ? r2(base * l.tax_rate / (100 + l.tax_rate)) : r2(base * l.tax_rate / 100)
    const tot = l.tax_inclusive ? base : r2(base + t)
    tax = r2(tax + t); total = r2(total + tot)
    return { net: r2(tot - t), tax: t, total: tot }
  })
  const full = roundTo > 0 ? r2(Math.round(Number((total / roundTo).toPrecision(14))) * roundTo) : total
  return { gross, item_discount: item, discount: man, coupon_discount: 0, tax, round_off: r2(full - total), total: full, lines: out }
}
/** Tax that comes on top of the prices, and tax that is already in them. Shown apart, so the lines above a total always add up. */
export const taxRows = (before: number, tax: number, total: number): [string, number][] => { const added = r2(total - before), inside = r2(tax - added); return ([['Tax', added], ['Tax, already in the prices', inside]] as [string, number][]).filter(([, v]) => v) }
