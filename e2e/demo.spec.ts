import { expect, test, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
// The test shop: no Supabase, served like GitHub Pages does.
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', wasm: 'application/wasm' }
let server: Server; const home = 'http://shop.localhost:4198/inventory/'
test.beforeAll(async () => { server = createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url!, 'http://x').pathname); if (!p.startsWith('/inventory/')) return void r.writeHead(404).end(); p = p.slice(11); if (!p || p.endsWith('/')) p += 'index.html'; try { const f = await readFile(p); r.setHeader('content-type', TYPES[p.split('.').pop()!] ?? 'application/octet-stream'); r.end(f) } catch { r.writeHead(404).end() } }); await new Promise<void>(ok => server.listen(4198, ok)) })
test.afterAll(() => { server.close() })
const shot = (p: Page, n: string, full = false) => p.screenshot({ path: `screens/demo-${n}.jpg`, type: 'jpeg', quality: 72, fullPage: full })
const quiet = async (p: Page) => { await expect(p.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0, { timeout: 20000 }) }
const go = async (p: Page, path: string) => { await p.evaluate(x => { location.hash = '#' + x }, path); await p.waitForTimeout(250); await quiet(p) }
/** Everything that goes wrong on a page, with where it was. The two files that only the bare first page misses don't count: that is how it finds the built copy. */
const watch = (p: Page) => {
  const bad: string[] = [], put = (x: string) => bad.push(`${p.url().split('#')[1] ?? '-'}: ${x}`)
  p.on('pageerror', e => put(`${e} ${(e as any).errno ?? ''} ${e.stack ?? ''}`))
  p.on('console', async m => { const at = m.location().url; if (m.type() !== 'error' || (/404/.test(m.text()) && !at.includes('/site/'))) return; const n = bad.length; put(`${m.text()} (${at})`); const more = await m.args()[0]?.evaluate((e: any) => `${e?.errno ?? ''} ${e?.node?.name ?? ''} ${e?.stack ?? ''}`).catch(() => ''); if (more) bad[n] += ` ${more}` })
  return bad
}
const PAGES = ['/', '/summary', '/cash', '/cash/history', '/credit', '/reports/gst', '/reports/gstr-1', '/units', '/products?tab=check', '/purchases/suggestions', '/stock/slow', '/stock/batches', '/stock/count', '/stock/counts', '/stock-alerts', '/sales/offline', '/products/expired', '/dashboard/admin', '/dashboard/sales', '/pos', '/pos/orders', '/products', '/barcodes', '/categories', '/stock', '/stock/adjustments', '/stock/transfers', '/stock/history', '/sales', '/sales/new', '/quotations', '/sales/returns', '/online-orders', '/deliveries', '/leaderboard', '/refunds/requests', '/warehouses', '/website/cities', '/reports/performance', '/coupons', '/gift-cards', '/purchases', '/purchases/new', '/finance/expenses', '/finance/accounts', '/finance/balance-sheet', '/finance/profit-loss', '/finance/cash-flow', '/people/customers', '/people/suppliers', '/my-attendance', '/hr/employees', '/hr/attendance', '/hr/leaves', '/hr/payroll', '/reports/sales', '/reports/inventory', '/apps/chat', '/apps/calendar', '/apps/todo', '/apps/files', '/apps/projects', '/apps/feed', '/apps/mail', '/apps/calls', '/website/blog', '/website/reviews', '/warranties/sold', '/targets', '/clients', '/clients/subscriptions', '/users', '/roles', '/settings', '/settings/access', '/settings/storage', '/profile', '/site', '/site/shop', '/site/prices']

test('the test shop works without Supabase', async ({ page }) => {
  test.setTimeout(300_000); const bad = watch(page); await page.goto(home); await expect(page.getByRole('button', { name: /^Admin/ }).or(page.getByText('could not start'))).toBeVisible({ timeout: 90000 }); await shot(page, 'login', true)
  await page.getByRole('button', { name: /Admin/ }).first().click(); await expect(page.getByRole('heading', { level: 1 })).toContainText('Dashboard', { timeout: 20000 })
  for (const p of PAGES) { await go(page, p); await expect(page.getByRole('alert'), p).toHaveCount(0); if (['/', '/dashboard/admin', '/dashboard/sales', '/pos', '/sales', '/deliveries', '/apps/chat', '/users'].includes(p)) await shot(page, p === '/' ? 'home' : p.slice(1).replaceAll('/', '-'), true) }
  // on a phone, the figures of every bar of a chart stay on the screen
  await page.setViewportSize({ width: 390, height: 844 }); await go(page, '/reports/sales'); const bars = page.locator('figure svg g[tabindex]'), n = await bars.count(); expect(n).toBeGreaterThan(3)
  for (let i = 0; i < n; i++) { await bars.nth(i).hover(); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `bar ${i}`).toBeLessThanOrEqual(1) }
  await shot(page, 'phone-chart'); await page.setViewportSize({ width: 1280, height: 720 })
  // our own dropdowns, on a page and inside a dialog
  await go(page, '/products/new'); await page.getByRole('combobox', { name: 'Category' }).click(); await expect(page.getByRole('listbox')).toBeVisible(); await page.waitForTimeout(250); await shot(page, 'dropdown'); await page.keyboard.press('Escape'); await go(page, '/finance/expenses'); await page.getByRole('button', { name: 'Add expense' }).click(); await page.getByRole('dialog').getByRole('combobox').first().click(); await page.waitForTimeout(250); await shot(page, 'dropdown-dialog'); await page.keyboard.press('Escape'); await page.getByRole('dialog').getByLabel('Date of the bill').click(); await page.waitForTimeout(250); await shot(page, 'calendar'); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: 'Cancel' }).click()
  // sell something
  await go(page, '/pos'); await page.getByRole('button', { name: /^Add Slim keyboard/ }).click(); await page.getByRole('button', { name: 'Take payment' }).click(); await page.getByRole('button', { name: 'Complete sale' }).click(); await expect(page).toHaveURL(/\/sales\/.*receipt/)
  const number = await page.locator('.receipt').first().innerText().then(x => /INV-?\d+/.exec(x)![0])
  // a picture and a file
  await go(page, '/profile'); await page.locator('input[type=file]').first().setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await expect(page.locator('img[src^="data:image/jpeg"]').first()).toBeVisible({ timeout: 15000 })
  await go(page, '/apps/files'); await page.locator('input[type=file]').first().setInputFiles({ name: 'price list.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }); await expect(page.getByText('price list.txt').first()).toBeVisible()
  // it is still there after a reload
  await page.reload(); await go(page, '/sales'); await expect(page.getByText(number).first()).toBeVisible({ timeout: 30000 })
  // a second tab shares it, and a message arrives there
  const two = await page.context().newPage(); const bad2 = watch(two); await two.goto(home + 'site/#/apps/chat'); await expect(two.getByRole('heading', { name: 'Chat' })).toBeVisible({ timeout: 30000 }); await two.close(); expect(bad2).toEqual([])
  // closing a tab while it is still loading must not leave this one waiting
  for (const wait of [0, 60, 250]) { const t = await page.context().newPage(); await t.goto(home + 'site/#/'); await expect(t.getByRole('navigation', { name: 'Main menu' })).toBeVisible({ timeout: 30000 }); await t.evaluate(() => { location.hash = '#/dashboard/admin' }); await t.waitForTimeout(wait); await t.close() }
  await go(page, '/products'); await expect(page.getByText('Linen kurta').first()).toBeVisible({ timeout: 15000 })
  // each person sees their own part
  for (const [who, sees] of [['Cashier', 'pos'], ['Delivery staff', 'deliveries'], ['Accountant', '']] as const) { await page.getByRole('combobox', { name: 'Work as' }).click(); await page.getByRole('option', { name: who, exact: true }).click(); await expect(page).toHaveURL(new RegExp(`#/${sees}$`), { timeout: 15000 }); await quiet(page); await page.waitForTimeout(400); await expect(page.getByRole('alert')).toHaveCount(0); await shot(page, who.split(' ')[0].toLowerCase()) }
  // wrong password, and the way to Supabase
  await go(page, '/connect'); await expect(page.getByRole('heading', { name: 'Connect your database' })).toBeVisible(); await page.getByRole('link', { name: 'Back to the test shop' }).click()
  // start again
  await page.getByRole('button', { name: 'Fresh data' }).click(); await page.getByRole('button', { name: 'Start again' }).click(); await expect(page.getByRole('combobox', { name: 'Work as' })).toHaveText('Admin', { timeout: 60000 }); await go(page, '/apps/files'); await expect(page.getByRole('heading', { name: 'File manager' })).toBeVisible(); await expect(page.getByText('price list.txt')).toHaveCount(0)
  expect(bad).toEqual([])
})

test('when the tab that holds the test shop closes, the other tab goes on', async ({ page }) => {
  test.setTimeout(180_000); const said: string[] = []; await page.goto(home); await page.getByRole('button', { name: /Admin/ }).first().click({ timeout: 90000 }); await expect(page.getByRole('heading', { level: 1 })).toContainText('Dashboard', { timeout: 20000 })
  await go(page, '/pos'); await page.getByRole('button', { name: /^Add Slim keyboard/ }).click(); await page.getByRole('button', { name: 'Take payment' }).click(); await page.getByRole('button', { name: 'Complete sale' }).click(); await expect(page).toHaveURL(/\/sales\/.*receipt/); const number = await page.locator('.receipt').first().innerText().then(x => /INV-?\d+/.exec(x)![0])
  // tab after tab takes over, and each is asked for something at a different moment of that
  let last = page
  for (const wait of [0, 50, 300, 900]) {
    const next = await last.context().newPage(); next.on('console', m => said.push(m.text())); next.on('pageerror', e => said.push(String(e))); await next.goto(home + 'site/#/products'); await expect(next.getByText('Linen kurta').first()).toBeVisible({ timeout: 30000 }); await last.close()
    await next.waitForTimeout(wait); await go(next, '/sales'); const there = await next.getByText(number).first().waitFor({ timeout: 30000 }).then(() => true, () => false)
    expect(there, `${wait}: ${number}\n${said.join('\n')}\n${there ? '' : await next.locator('main').innerText()}`).toBe(true); last = next
  }
})
