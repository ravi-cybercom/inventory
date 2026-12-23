import { lazy, Suspense, useEffect, type ComponentType, type ReactElement } from 'react'
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './lib/auth'
import { configured, demo } from './lib/supabase'
import { DemoGate } from './demo/ui'
import { Empty, Spinner } from './components/ui'
import Layout, { useNav } from './components/Layout'
import { Code, Locked, Login, Maintenance, NewPassword, Waiting } from './pages/Auth'
import Setup from './pages/Setup'
import { useLang } from './lib/i18n'

const pick = <M,>(load: () => Promise<M>, name: keyof M) => lazy(async () => ({ default: (await load())[name] as ComponentType<any> }))
const D = () => import('./pages/defs'), S = () => import('./pages/Sales'), B = () => import('./pages/Purchases'), P = () => import('./pages/Products'), K = () => import('./pages/Stock'), H = () => import('./pages/Hr'), R = () => import('./pages/Reports'), A = () => import('./pages/Apps'), U = () => import('./pages/Admin'), W = () => import('./pages/Site'), O = () => import('./pages/Pos'), G = () => import('./pages/More'), Q = () => import('./pages/Clients')
const SettingsPage = lazy(() => import('./pages/Settings')), Profile = lazy(() => import('./pages/Profile')), Dashboard = lazy(() => import('./pages/Dashboard')), Menus = lazy(() => import('./pages/Menus')), Pos = pick(O, 'default'), Scan = pick(O, 'ScanPage'), Simple = pick(D, 'Simple'), Returns = pick(D, 'Returns'), Places = pick(D, 'Locations'), Entries = pick(D, 'Entries'), PurchasesL = pick(D, 'Purchases'), SaleForm = pick(S, 'SaleForm')
type Def = [path: string, el: ReactElement, perms?: string[]]
const el = (C: ComponentType<any>) => <C />, V = ['products.view'], M = ['products.manage'], F = ['finance.view'], HV = ['hr.view'], WM = ['website.manage'], SV = ['sales.view'], SM = ['sales.manage'], PV = ['purchases.view'], PM = ['purchases.manage'], KV = ['stock.view'], UM = ['users.manage'], ST = ['settings.manage'], AD = ['*']
const simple = (path: string, k: string, perms?: string[]): Def => [path, <Simple k={k} />, perms]
export const ROUTES: Def[] = [
  ['/dashboard/admin', <Dashboard kind="admin" />, ['dashboard.view']], ['/dashboard/sales', <Dashboard kind="sales" />, ['dashboard.view']],
  ['/pos', el(Pos), ['pos.use']], ['/pos/scan', el(Scan), ['pos.use']], ['/pos/orders', el(pick(D, 'PosOrders')), ['pos.use', 'sales.view']],
  ['/products', el(pick(D, 'ProductsPage')), V], ['/products/new', el(pick(P, 'ProductForm')), M], ['/products/import', el(pick(P, 'ImportProducts')), M], ['/products/low-stock', el(pick(D, 'LowStock')), V], ['/products/expired', el(pick(D, 'Expired')), V], ['/products/tags', el(pick(D, 'TagsPage')), V], ['/products/:id', el(pick(P, 'ProductDetail')), V], ['/products/:id/edit', el(pick(P, 'ProductForm')), M], ['/barcodes', el(pick(P, 'Barcodes')), V],
  simple('/categories', 'categories', V), simple('/sub-categories', 'subcategories', V), simple('/brands', 'brands', V), simple('/units', 'units', V), simple('/attributes', 'attributes', V),
  ['/stock', el(pick(K, 'StockPage')), KV], ['/stock/adjustments', el(pick(K, 'Adjustments')), KV], ['/stock/transfers', el(pick(K, 'Transfers')), KV], ['/stock/transfers/new', el(pick(K, 'TransferForm')), ['stock.manage']], ['/stock/transfers/:id', el(pick(K, 'TransferDetail')), KV], simple('/stock/history', 'movements', KV), simple('/warehouses', 'warehouses', ['stock.view', 'settings.manage']),
  ['/sales', el(pick(D, 'SalesList')), SV], ['/sales/new', <SaleForm kind="invoice" />, SM], ['/sales/returns', <Returns kind="sale" />, SV], ['/refunds', <Returns kind="sale" refunds />, SV], ['/refunds/requests', <Returns kind="sale" refunds asked />, ['sales.view', 'pos.use']], ['/sales/:id', el(pick(S, 'SaleDetail'))], ['/quotations', el(pick(D, 'Quotations')), SV], ['/quotations/new', <SaleForm kind="quotation" />, SM], ['/quotations/:id', el(pick(S, 'QuotationDetail')), SV], ['/quotations/:id/edit', <SaleForm kind="quotation" />, SM],
  ['/online-orders', el(pick(D, 'OnlineOrders')), SV], ['/deliveries', el(pick(D, 'Deliveries')), ['sales.view', 'delivery.view']], ['/leaderboard', el(pick(R, 'Leaderboard')), ['reports.view']], simple('/taxes', 'taxes', ['settings.manage', 'finance.view']),
  simple('/coupons', 'coupons', ['promo.view']), simple('/discounts', 'discounts', ['promo.view']), ['/gift-cards', el(pick(D, 'GiftCards')), ['promo.view']],
  ['/purchases', <PurchasesL />, PV], ['/purchase-orders', <PurchasesL orders />, PV], ['/purchases/new', el(pick(B, 'PurchaseForm')), PM], ['/purchases/:id', el(pick(B, 'PurchaseDetail')), PV], ['/purchases/:id/edit', el(pick(B, 'PurchaseForm')), PM], ['/purchase-returns', <Returns kind="purchase" />, PV],
  ['/finance/expenses', <Entries kind="expense" />, F], ['/finance/income', <Entries kind="income" />, F], simple('/finance/expense-categories', 'expenseCategories', F), simple('/finance/income-categories', 'incomeCategories', F), ['/finance/accounts', el(pick(D, 'Accounts')), F], ['/finance/transfers', el(pick(D, 'Transfers$')), F], ['/finance/balance-sheet', el(pick(R, 'BalanceSheet')), F], ['/finance/trial-balance', el(pick(R, 'TrialBalance')), F], ['/finance/cash-flow', el(pick(R, 'CashFlow')), F], ['/finance/statement', el(pick(R, 'Statement')), F], ['/finance/profit-loss', el(pick(R, 'ProfitLoss')), F], ['/finance/annual', el(pick(R, 'Annual')), F],
  ['/people/customers', el(pick(D, 'Customers')), ['people.view']], ['/people/customers/:id', el(pick(U, 'CustomerDetail')), ['people.view']], ['/people/suppliers', el(pick(D, 'Suppliers')), ['people.view']], ['/people/suppliers/:id', el(pick(U, 'SupplierDetail')), ['people.view']], ['/people/billers', el(pick(D, 'Billers')), ['reports.view']], simple('/stores', 'stores', ['settings.manage', 'people.view']),
  ['/my-attendance', el(pick(H, 'MyAttendance'))], ['/hr/employees', el(pick(H, 'Employees')), HV], simple('/hr/departments', 'departments', HV), simple('/hr/designations', 'designations', HV), simple('/hr/shifts', 'shifts', HV), ['/hr/attendance', el(pick(H, 'AttendanceAdmin')), HV], ['/hr/leaves', el(pick(H, 'Leaves')), HV], simple('/hr/leave-types', 'leaveTypes', HV), simple('/hr/holidays', 'holidays', HV), ['/hr/payroll', el(pick(H, 'Payroll')), HV], ['/hr/payslip/:id', el(pick(H, 'Payslip'))],
  ['/reports/:name', el(pick(R, 'Report')), ['reports.view']],
  ['/apps/chat', el(pick(A, 'Chat'))], ['/apps/calendar', el(pick(A, 'Calendar'))], ['/apps/todo', el(pick(A, 'Todo'))], ['/apps/notes', el(pick(A, 'Notes'))], ['/apps/files', el(pick(A, 'Files'))], ['/apps/projects', el(pick(A, 'Projects'))], ['/apps/feed', el(pick(A, 'Feed'))], ['/apps/contacts', el(pick(G, 'Contacts'))], ['/apps/mail', el(pick(G, 'Mail'))], ['/apps/calls', el(pick(G, 'Calls'))], ['/search', el(pick(G, 'SearchPage'))], simple('/activity', 'activity', ['activity.view']),
  simple('/website/pages', 'cmsPages', WM), simple('/website/blog', 'blog', WM), simple('/website/blog-categories', 'blogCategories', WM), ['/website/comments', el(pick(D, 'BlogComments')), WM], ['/website/blog-tags', el(pick(G, 'BlogTags')), WM], ['/website/reviews', el(pick(G, 'Reviews')), WM], simple('/website/testimonials', 'testimonials', WM), simple('/website/faq', 'faqs', WM), ['/website/locations', <Places kind="country" />, WM], ['/website/states', <Places kind="state" />, WM], ['/website/cities', <Places kind="city" />, WM], simple('/delivery-choices', 'deliveryOptions', ST),
  ['/users', el(pick(U, 'Users')), UM], ['/roles', el(pick(U, 'Roles')), UM], ['/menus', <Menus />, ['@super']], ['/delete-requests', el(pick(U, 'DeleteRequests')), UM], ['/settings', <SettingsPage />, ST], ['/settings/:tab', <SettingsPage />, ST], ['/profile', <Profile />],
  simple('/warranties', 'warranties', V), simple('/warranties/sold', 'soldWarranties', ['products.view', 'sales.view']), simple('/discount-plans', 'discountPlans', ['promo.view']), simple('/targets', 'targets', ST), simple('/currencies', 'currencies', ST), simple('/custom-fields', 'customFields', ST), simple('/blocked-addresses', 'bannedIps', ST), simple('/messages', 'templates', ST),
  ['/clients', el(pick(Q, 'ClientDashboard')), AD], simple('/clients/companies', 'companies', AD), simple('/clients/packages', 'packages', AD), simple('/clients/domains', 'domains', AD), ['/clients/subscriptions', el(pick(Q, 'Subscriptions')), AD], ['/clients/payments', el(pick(Q, 'ClientPayments')), AD],
]
const Site = pick(W, 'default'), SH = pick(W, 'SiteHome'), SB = pick(W, 'SiteBlog'), SPo = pick(W, 'SitePost'), SPg = pick(W, 'SitePage'), SF = pick(W, 'SiteFaq'), SS = pick(W, 'SiteShop'), SPr = pick(W, 'SiteProduct'), SPk = pick(W, 'SitePrices'), SC = pick(W, 'SiteCart'), ST$ = pick(W, 'SiteTrack')
function Guard({ perms, children }: { perms?: string[]; children: ReactElement }) { const { can, sees } = useAuth(), { pathname } = useLocation(); return !sees(pathname) ? <Empty>This menu is switched off for you. The super admin can switch it on under Menu access.</Empty> : !perms || can(...perms) ? children : <Empty>You do not have access to this page. Ask an admin if you need it.</Empty> }
const FIRST = ['/', '/dashboard/admin', '/dashboard/sales', '/pos', '/sales', '/products', '/hr/employees', '/deliveries', '/my-attendance']
/** The overview, or else the most useful page this person has in their menu */
function Home() {
  const mine = useNav().flatMap(g => g.items.flatMap(i => i.items ? i.items.map(x => x.to) : [i.to!])).filter(p => p !== '/site'), to = FIRST.find(p => mine.includes(p)) ?? mine[0] ?? '/profile'
  return to === '/' ? <Dashboard kind="overview" /> : <Navigate replace to={to} />
}
function Shell() {
  const { session, me, loading, recovering, error, needCode, locked, closed } = useAuth(); const at = useLocation(); useEffect(() => { document.documentElement.dataset.path = at.pathname }, [at.pathname]); const wait = <Suspense fallback={<Spinner />}>{null}</Suspense>
  if (demo && at.pathname === '/connect') return <Setup />
  if (at.pathname.startsWith('/site')) return <Suspense fallback={<Spinner />}><Routes><Route path="/site" element={<Site />}><Route index element={<SH />} /><Route path="shop" element={<SS />} /><Route path="shop/:id" element={<SPr />} /><Route path="cart" element={<SC />} /><Route path="track" element={<ST$ />} /><Route path="prices" element={<SPk />} /><Route path="blog" element={<SB />} /><Route path="blog/:slug" element={<SPo />} /><Route path="page/:slug" element={<SPg />} /><Route path="faq" element={<SF />} /><Route path="*" element={<Empty>This page does not exist.</Empty>} /></Route></Routes></Suspense>
  if (loading) return <><Spinner />{wait}</>
  if (!session) return <Login />
  if (recovering) return <NewPassword />
  if (needCode) return <Code />
  if (error || !me || me.status !== 'active') return <Waiting />
  if (closed) return <Maintenance />
  if (locked) return <Locked />
  return <Suspense fallback={<Spinner />}><Routes><Route element={<Suspense fallback={<Spinner />}><Layout /></Suspense>}><Route index element={<Home />} />{ROUTES.map(([path, e, perms]) => <Route key={path} path={path} element={<Suspense fallback={<Spinner />}><Guard perms={perms}>{e}</Guard></Suspense>} />)}<Route path="*" element={<Lost />} /></Route></Routes></Suspense>
}
const Lost = () => <div className="grid place-items-center text-center p-10 min-h-[60vh]"><div><p className="text-7xl font-semibold tracking-tight text-brand" aria-hidden>404</p><h1 className="text-xl font-semibold mt-3">This page does not exist.</h1><p className="text-dim mt-1 mb-5">The address may have a typing mistake, or the page has moved.</p><Link className="inline-flex h-10 px-4 items-center rounded-lg bg-brand text-brand-ink font-medium" to="/">Go to the start</Link></div></div>
export default function App() { const lang = useLang(); return !configured && !demo ? <Setup /> : <DemoGate><HashRouter key={lang}><Shell /></HashRouter></DemoGate> }
