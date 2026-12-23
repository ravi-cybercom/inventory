import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
// Serves the repository the way GitHub Pages does from the main branch, and checks that the site opens instead of a blank page.
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' }
let server: Server, config: string | null = null; const home = 'http://shop.localhost:4199/inventory/'
test.beforeAll(async () => { server = createServer(async (q, r) => { let p = new URL(q.url!, 'http://x').pathname; if (!p.startsWith('/inventory/')) return void r.writeHead(404).end(); p = p.slice(11); if (!p || p.endsWith('/')) p += 'index.html'; try { r.setHeader('content-type', TYPES[p.split('.').pop()!] ?? 'application/octet-stream'); r.end(config && p === 'public/config.js' ? config : await readFile(p)) } catch { r.writeHead(404).end() } }); await new Promise<void>(ok => server.listen(4199, ok)) })
test.afterAll(() => { server.close() })
test('GitHub Pages opens the setup page, checks the project and then the sign-in', async ({ page }) => {
  const url = process.env.VITE_SUPABASE_URL!, key = process.env.VITE_SUPABASE_KEY!
  config = `window.SHOP = { url: '', key: '' }`; await page.goto(home); await expect(page.getByText('This is a test shop.')).toBeVisible({ timeout: 90000 }); expect(page.url()).toContain('/inventory/site/'); await page.getByRole('link', { name: 'Connect Supabase' }).click(); await expect(page.getByRole('heading', { name: 'Connect your database' })).toBeVisible()
  await page.screenshot({ path: 'screens/setup.jpg', type: 'jpeg', quality: 72, fullPage: true })
  await page.getByLabel('Project address (URL)').fill(url); await page.getByLabel('Publishable key').fill('sb_secret_abcdefghijk'); await page.getByRole('button', { name: 'Check' }).click(); await expect(page.getByText('That is the secret key')).toBeVisible()
  await page.getByLabel('Publishable key').fill(key); await page.getByRole('button', { name: 'Check' }).click(); await expect(page.getByTestId('config')).toContainText(url); await page.screenshot({ path: 'screens/setup-done.jpg', type: 'jpeg', quality: 72, fullPage: true })
  config = await page.getByTestId('config').textContent(); await page.goto(home + '#/'); await page.reload(); await expect(page.getByLabel('Password')).toBeVisible({ timeout: 15000 })
})
