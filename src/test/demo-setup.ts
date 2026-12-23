import { vi } from 'vitest'
// The test shop runs its database in a web worker. Here it runs in the same process, so the same tests can use it.
vi.mock('@electric-sql/pglite/worker', () => ({ PGliteWorker: { create: async () => { const { PGlite } = await import('@electric-sql/pglite'), { ready } = await import('../demo/shop'); const db = await PGlite.create(); await ready(db); return Object.assign(db, { onLeaderChange: () => () => {} }) } } }))
if (process.env.DEMO) (globalThis as any).Worker = class {}
