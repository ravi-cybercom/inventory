import { vi } from 'vitest'
// The test shop runs its database in a web worker. Here it runs in the same process, so the same tests can use it.
vi.mock('@electric-sql/pglite/worker', () => {
  const make = async () => { const { PGlite } = await import('@electric-sql/pglite'), { ready } = await import('../demo/shop'); const db = await PGlite.create(); await ready(db); return db }
  type Db = Awaited<ReturnType<typeof make>>
  return { PGliteWorker: class {
    db = make()
    constructor() { queueMicrotask(() => void this._initArrayTypes().catch(() => {})) }
    async _initArrayTypes() { await this.db }
    async query(...a: Parameters<Db['query']>) { return (await this.db).query(...a) }
    async exec(...a: Parameters<Db['exec']>) { return (await this.db).exec(...a) }
    async transaction(f: Parameters<Db['transaction']>[0]) { return (await this.db).transaction(f) }
    async listen(...a: Parameters<Db['listen']>) { return (await this.db).listen(...a) }
    async _cleanupBlob() {}
    onLeaderChange() { return () => {} }
  } }
})
if (process.env.DEMO) (globalThis as any).Worker = class {}
