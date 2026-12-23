import type { Row } from './api'
/** Quiet hours can run past midnight, like 21:00 to 07:00 */
export const isQuiet = (p?: Row, now = new Date()) => { if (!p?.quiet_on || !p.quiet_from || !p.quiet_to) return false; const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; return p.quiet_from <= p.quiet_to ? t >= p.quiet_from && t < p.quiet_to : t >= p.quiet_from || t < p.quiet_to }
