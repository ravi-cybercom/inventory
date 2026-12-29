// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '53170d8b51d7'
const FILES = ["assets/Admin-CazSfCCa.js","assets/Apps-CbhAsw97.js","assets/Buying-BcZSh04n.js","assets/Camera-DujXCyQu.js","assets/Charts-Dzwf_nqJ.js","assets/Clients-B03v5IPC.js","assets/Count-DKvJ0gtO.js","assets/Credit-BpGAJASf.js","assets/Dashboard-DYT7TXF7.js","assets/Gst-BVnAwp5y.js","assets/Hr-DT-JbQZI.js","assets/Lines-mbCwMc4k.js","assets/Menus-DV8rs1N3.js","assets/More-BDDy8v8b.js","assets/Payment-DMFjkgRH.js","assets/Products-Bw_3ZUZN.js","assets/Profile-Bpemy1Ph.js","assets/Purchases-BIXRaSha.js","assets/Reports-DMCInB8b.js","assets/Resource-Dlu-BEPl.js","assets/SendMessage-BLzVEcMY.js","assets/Settings-DOZvtysI.js","assets/Site-TcHca7Ul.js","assets/Summary-C_64w2oZ.js","assets/Till-Bkd0vUpc.js","assets/Upi-BqVIIb2k.js","assets/Waiting-BA8wJOW-.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-CZGekD6q.js","assets/api-DCgnyDoa.js","assets/archive-B4hcxSP3.js","assets/browser-CfcQbO05.js","assets/csv-CVAwDsY5.js","assets/data-DQQlbQBd.js","assets/defs-Bu_BBw06.js","assets/gst-ZVpmOfQw.js","assets/heart-gut_ThWm.js","assets/index-BU_aI8m-.js","assets/index-DeH-EQxo.css","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-DVcbTsif.js","assets/minus-Cf3-pXfm.js","assets/nodefs-Bhw1LFgE.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-BEqwFYJK.js","assets/preload-helper-R788qrqa.js","assets/pricing-BxG48Cfx.js","assets/printer-B8clH8Af.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/send-D1BzG5hf.js","assets/server-DuETK-ux.js","assets/smartphone-7Wq_OQFY.js","assets/trash-De1am_73.js","assets/ui-nShYrXmL.js","assets/words-dspqBxaH.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-CJjJIrIz.js","assets/worker-6tTX7YCH.js"] // big, and only for the test shop
const CACHE = `shop-app-${VERSION}`, here = new URL('./', self.location.href)
const config = u => u.origin === here.origin && u.pathname.endsWith('/config.js')
const mine = u => u.origin === here.origin && u.pathname.startsWith(here.pathname)

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE)
  await c.addAll(['./', ...FILES].map(f => new Request(f, { cache: 'reload' })))
  await c.add(new Request('./config.js', { cache: 'reload' })).catch(() => {})
  await self.skipWaiting()
})()))

// The copy before this one stays, because a page that is still open may need a file from it
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('shop-app-') && k !== CACHE)
  await Promise.all(old.slice(0, -1).map(k => caches.delete(k)))
  await self.clients.claim()
})()))

// Files the page had already loaded before this worker started
self.addEventListener('message', e => { if (e.data?.keep) e.waitUntil((async () => {
  const c = await caches.open(CACHE)
  for (const f of [...e.data.keep, ...(e.data.demo ? TEST_SHOP : [])]) { const u = new URL(f, here); if ((config(u) || (mine(u) && u.pathname.includes('/assets/'))) && !await caches.match(u.href)) await c.add(u.href).catch(() => {}) }
})()) })

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url)
  if (r.method !== 'GET' || !(mine(u) || config(u)) || r.headers.has('range')) return
  // The page itself, its settings and its icon: the newest when there is internet, the kept one when there is not
  if (config(u) || !u.pathname.includes('/assets/')) return e.respondWith((async () => {
    const page = r.mode === 'navigate', key = page ? new URL('./', here).href : u.href
    if (page && u.pathname !== here.pathname && u.pathname !== `${here.pathname}index.html`) return fetch(r)
    try { const x = await fetch(r); if (x.ok) { const copy = x.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))) } return x }
    catch (err) { const old = await caches.match(key); if (old) return old; throw err }
  })())
  // Built files never change under the same name
  e.respondWith((async () => {
    const old = await caches.match(u.href); if (old) return old
    const x = await fetch(r); if (x.ok && x.status === 200) { const copy = x.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(u.href, copy)).catch(() => {})) } return x
  })())
})
