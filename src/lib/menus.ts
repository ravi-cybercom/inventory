import { NAV, type NavItem } from '../components/nav'

/** One line of the menu: what it opens, and what someone needs to open it. Each entry of `needs` has to be met by one of its permissions. */
export interface MenuLeaf { to: string; label: string; under?: string; needs: string[][]; fixed: boolean }
export interface MenuGroup { label: string; mod?: string; items: { label: string; icon: any; mod?: string; leaves: MenuLeaf[] }[] }
/** Only the super admin has this one. Full access ("*") does not include it. */
export const SUPER = '@super'
/** These stay for everyone, so nobody can be left without a page */
const FIXED = ['/profile', '/menus']
const leaf = (i: NavItem, x: { to?: string; label: string; perm?: string[] }): MenuLeaf => ({ to: x.to!, label: x.label, under: i.items ? i.label : undefined, needs: [i.perm, x === i ? undefined : x.perm].filter(Boolean) as string[][], fixed: FIXED.includes(x.to!) })
export const MENUS: MenuGroup[] = NAV.map(g => ({ label: g.label, mod: g.mod, items: g.items.map(i => ({ label: i.label, icon: i.icon, mod: i.mod, leaves: (i.items ?? [i as any]).map(x => leaf(i, x)) })) }))
export const LEAVES = MENUS.flatMap(g => g.items.flatMap(i => i.leaves))
const KEYS = LEAVES.map(l => l.to).sort((a, b) => b.length - a.length)
/** The menu a page belongs to: /products/123 belongs to /products */
export const menuOf = (path: string) => { const p = path.split('?')[0]; return KEYS.find(k => p === k || (k !== '/' && p.startsWith(k + '/'))) }
/** A sale opens after selling and a payslip belongs to its owner, so those two are not tied to a menu. The database decides who may read them. */
const FREE = /^\/(sales|hr\/payslip)\/[0-9a-f-]{36}$/
export const isHidden = (path: string, hidden: string[]) => { if (!hidden.length || FREE.test(path.split('?')[0])) return false; const k = menuOf(path); return !!k && !FIXED.includes(k) && hidden.includes(k) }

/** May this person open the page: is its menu on for them, and does their role allow it? */
export function mayOpen(path: string, can: (...p: string[]) => boolean, hidden: string[]) {
  if (isHidden(path, hidden)) return false; if (FREE.test(path.split('?')[0])) return true
  const k = menuOf(path), l = k && LEAVES.find(x => x.to === k); return !l || l.needs.every(n => can(...n))
}
const has = (perms: string[], p: string) => p === SUPER ? false : perms.includes('*') || perms.includes(p)
/** What a role still needs before this menu works: a list of permissions, or null when only an admin can have it */
export function missing(perms: string[], l: MenuLeaf): string[] | null {
  const out: string[] = []
  for (const any of l.needs) if (!any.some(p => has(perms, p) || out.includes(p))) { const p = any.find(x => x.endsWith('.view')) ?? any[0]; if (p === '*' || p === SUPER) return null; out.push(p) }
  return out
}
/** What a role can be allowed to do: the area, the permission to look, the permission to change */
export const PERMS: [string, string, string?, string?][] = [['Dashboard', 'dashboard.view'], ['Sales screen', '', 'pos.use'], ['Products', 'products.view', 'products.manage'], ['Stock', 'stock.view', 'stock.manage'], ['Sales and quotations', 'sales.view', 'sales.manage'], ['Purchases', 'purchases.view', 'purchases.manage'], ['Offers', 'promo.view', 'promo.manage'], ['Customers and suppliers', 'people.view', 'people.manage'], ['Finance', 'finance.view', 'finance.manage'], ['Staff, leave and payroll', 'hr.view', 'hr.manage'], ['Reports', 'reports.view'], ['Activity', 'activity.view'], ['Website', '', 'website.manage'], ['Users', '', 'users.manage'], ['Settings, taxes, warehouses', '', 'settings.manage'], ['Own deliveries', 'delivery.view']]
export const EXTRA: [string, string][] = [['products.add', 'Add a missing product while making a bill'], ['sales.discount', 'Give discounts and change prices'], ['sales.refund', 'Take returns, refund and void sales']]
/** The words for a permission, as the role page shows them */
export const permName = (p: string) => { const r = PERMS.find(x => x[1] === p || x[2] === p); return r ? r[0] : EXTRA.find(x => x[0] === p)?.[1] ?? p }
