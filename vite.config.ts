import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Writes sw.js with the list of built files, so the site opens without internet. The big test shop files and the PDF maker are kept only once they are used. */
const offline = () => ({
  name: 'offline', apply: 'build' as const, enforce: 'post' as const,
  generateBundle(this: any, _: unknown, bundle: Record<string, { type: string; code?: string; source?: string | Uint8Array }>) {
    const names = Object.keys(bundle).filter(f => f.startsWith('assets/')).sort(), size = (f: string) => { const b = bundle[f]; return (b.code ?? b.source ?? '').length }
    const test = names.filter(f => /^assets\/(worker|shop|pglite|initdb)-/.test(f)), files = names.filter(f => !test.includes(f) && !f.startsWith('assets/bill-pdf-') && (/\.(js|css)$/.test(f) || /-latin-wght.*\.woff2$/.test(f)) && size(f) < 700_000)
    const src = readFileSync('src/sw.js', 'utf8'), version = createHash('sha256').update(src + names.join()).digest('hex').slice(0, 12)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: src.replace('__VERSION__', version).replace('__TEST_SHOP__', JSON.stringify(test)).replace('__FILES__', JSON.stringify([...files, 'icon.svg', 'manifest.webmanifest'])) })
  },
})

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  // jsPDF can also turn web pages and SVGs into a PDF, which this site does not use
  resolve: { alias: Object.fromEntries(['html2canvas', 'dompurify', 'canvg'].map(x => [x, '/src/lib/nothing.ts'])) },
  // Libraries change less often than the site, so browsers can keep them
  build: { chunkSizeWarningLimit: 600, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ }, { name: 'data', test: /node_modules[\\/](@supabase|@tanstack)[\\/]/ }] } } } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  test: { setupFiles: ['src/test/demo-setup.ts'], include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', testTimeout: 60000, hookTimeout: 60000 },
})
