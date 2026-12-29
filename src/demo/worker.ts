import { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import { ready } from './shop'

void worker({
  async init() {
    let db: PGlite | undefined
    // A tab that has just closed may still be letting go of the kept data, so try a few times
    for (let n = 0; !db && n < 4; n++) try { db = await PGlite.create('idb://test-shop') } catch (e) { console.warn('The kept test data did not open', e); await new Promise(r => setTimeout(r, 250 * (n + 1))) }
    db ??= await PGlite.create() // private windows may refuse to keep data
    const d = db
    // Keeping the data in the browser runs on its own turn, never while the database is writing: a half written file must not be kept.
    // Several changes close together are kept in one go. It takes its turn with the jobs of all tabs: a tab that closes while its job waits behind this one would leave the database taken for good.
    let soon: ReturnType<typeof setTimeout> | undefined
    const keep = () => { clearTimeout(soon); soon = undefined; const go = () => d._runExclusiveTransaction(() => d._runExclusiveQuery(async () => { await d.fs?.syncToFs() })); return navigator.locks ? navigator.locks.request('test-shop-work', go) : go() }
    d.syncToFs = async () => { soon ??= setTimeout(() => { keep().catch(e => console.warn('The test data was not kept', e)) }, 150) }
    const air = new BroadcastChannel('test-shop-keep'); air.onmessage = e => { if (e.data === 'keep') keep().finally(() => air.postMessage('kept')) }
    await ready(d)
    return d
  },
})
