import { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import { ready } from './shop'

void worker({
  async init() {
    let db: PGlite | undefined
    // A tab that has just closed may still be letting go of the kept data, so try a few times
    for (let n = 0; !db && n < 4; n++) try { db = await PGlite.create('idb://test-shop', { relaxedDurability: true }) } catch (e) { console.warn('The kept test data did not open', e); await new Promise(r => setTimeout(r, 250 * (n + 1))) }
    db ??= await PGlite.create() // private windows may refuse to keep data
    await ready(db)
    return db
  },
})
