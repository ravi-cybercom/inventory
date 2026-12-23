import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: 'e2e', timeout: 60_000, workers: 1, fullyParallel: false, reporter: 'list', use: { baseURL: 'http://localhost:4173', timezoneId: 'Asia/Kolkata', viewport: { width: 1440, height: 900 } }, webServer: { command: 'npx vite preview --port 4173', url: 'http://localhost:4173' } })
