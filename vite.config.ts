import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  test: { setupFiles: ['src/test/demo-setup.ts'], include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', testTimeout: 60000, hookTimeout: 60000 },
})
