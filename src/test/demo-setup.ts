import { vi } from 'vitest'
// The test shop runs its database in a web worker. Here it runs in the same process, so the same tests can use it.
vi.mock('@electric-sql/pglite/worker', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  return { PGliteWorker: class extends PGlite { constructor() { super(); const w = this as any, up = this.waitReady; w.waitReady = up.then(async () => { await (await import('../demo/shop')).ready(this) }) } onLeaderChange() { return () => {} } } }
})
if (process.env.DEMO) (globalThis as any).Worker = class {}
