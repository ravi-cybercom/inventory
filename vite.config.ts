import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // Libraries change less often than the site, so browsers can keep them
  build: { chunkSizeWarningLimit: 600, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ }, { name: 'data', test: /node_modules[\\/](@supabase|@tanstack)[\\/]/ }] } } } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  test: { setupFiles: ['src/test/demo-setup.ts'], include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', testTimeout: 60000, hookTimeout: 60000 },
})
