import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { money } from '../lib/format'

export const upiLink = (upi: string, name: string, amount?: number, note?: string) => `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(name)}&cu=INR${amount ? `&am=${amount.toFixed(2)}` : ''}${note ? `&tn=${encodeURIComponent(note)}` : ''}`
export function UpiCode({ upi, name, amount, note, size = 110 }: { upi: string; name: string; amount?: number; note?: string; size?: number }) {
  const [src, set] = useState(''); const link = upiLink(upi, name, amount, note); useEffect(() => { let on = true; void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(s => on && set(`data:image/svg+xml;utf8,${encodeURIComponent(s)}`)).catch(() => {}); return () => { on = false } }, [link])
  return src ? <img src={src} width={size} height={size} alt={`UPI code to pay ${amount ? money(amount) : name}`} className="rounded-lg bg-white" /> : <span style={{ width: size, height: size }} />
}
