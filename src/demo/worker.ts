import { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import { ready } from './shop'

void worker({
  async init() {
    let db: PGlite
    try { db = await PGlite.create('idb://test-shop', { relaxedDurability: true }) } catch { db = await PGlite.create() } // private windows may refuse to keep data
    await ready(db)
    return db
  },
})
