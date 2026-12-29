import { expect, test } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
// Served like GitHub Pages does, and then the server goes away.
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', wasm: 'application/wasm', webmanifest: 'application/manifest+json' }
let server: Server; const home = 'http://shop.localhost:4197/inventory/'
const up = () => new Promise<void>(ok => { server = createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url!, 'http://x').pathname); if (!p.startsWith('/inventory/')) return void r.writeHead(404).end(); p = p.slice(11); if (!p || p.endsWith('/')) p += 'index.html'; try { const f = await readFile(p); r.setHeader('content-type', TYPES[p.split('.').pop()!] ?? 'application/octet-stream'); r.end(f) } catch { r.writeHead(404).end() } }); server.listen(4197, ok) })
const down = () => new Promise<void>(ok => { server.close(() => ok()); server.closeAllConnections() })
test.use({ serviceWorkers: 'allow' })
test.beforeAll(up); test.afterAll(down)

test('the site opens and sells without internet, and sends the sale later', async ({ page, context }) => {
  test.setTimeout(240_000); await page.goto(home); await page.getByRole('button', { name: /^Admin/ }).first().click({ timeout: 90000 }); await expect(page.getByRole('heading', { level: 1 })).toContainText('Dashboard', { timeout: 20000 })
  await page.evaluate(() => { location.hash = '#/pos' }); await expect(page.getByRole('button', { name: /^Add LED bulb/ })).toBeVisible({ timeout: 20000 })
  // the worker has the app, and everything the test shop itself loaded
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active && (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat().some(u => u.endsWith('.wasm')), null, { timeout: 60000 }); await page.waitForTimeout(2000)
  await down(); await context.setOffline(true)
  try {
    await page.reload(); await expect(page.getByText('No internet.')).toBeVisible({ timeout: 90000 }); await page.getByRole('button', { name: /^Add LED bulb/ }).click({ timeout: 30000 })
    await page.screenshot({ path: 'screens/offline-pos.jpg', type: 'jpeg', quality: 72 })
    await page.getByRole('button', { name: 'Take payment' }).click(); await page.getByRole('button', { name: 'Complete sale' }).click(); await expect(page.getByRole('heading', { name: 'Sold without internet' })).toBeVisible(); await page.screenshot({ path: 'screens/offline-sold.jpg', type: 'jpeg', quality: 72 }); await page.getByRole('button', { name: 'Next customer' }).click(); await expect(page.getByText(/1 sale .* will be sent later/)).toBeVisible()
    // it is still waiting after the page is closed and opened again
    await page.reload(); await expect(page.getByText(/1 sale .* will be sent later/)).toBeVisible({ timeout: 90000 })
  } finally { await up(); await context.setOffline(false) }
  await expect(page.getByText(/1 sale made without internet is now recorded/)).toBeVisible({ timeout: 30000 }); await expect(page.getByText('No internet.')).toHaveCount(0)
})
