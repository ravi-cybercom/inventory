// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '7f2243380547'
const FILES = ["assets/Admin-C11Q9VJq.js","assets/Apps-ClvxFRJS.js","assets/Buying-BhDRhISt.js","assets/Camera-DujXCyQu.js","assets/Charts-BM0RpeCl.js","assets/Clients-BnQ8BDD1.js","assets/Correct-OxUdcCDG.js","assets/Count-DkvgwnTY.js","assets/Credit-Cuczd0C_.js","assets/Dashboard-BFalg0xC.js","assets/Gst-D6IN5mYZ.js","assets/Gstr1-mhJ0fkob.js","assets/Hr-Cv9eN3NA.js","assets/Lines-Dhh56AWX.js","assets/Menus-DnQ6vo3F.js","assets/More-Bbk-uA4z.js","assets/Payment-DAQgrV1u.js","assets/Products-VodlqgO3.js","assets/Profile-C_47vymu.js","assets/Purchases-2xBhd8T_.js","assets/Reports-B1J7J4zT.js","assets/Resource-DCj9fs9n.js","assets/SendMessage-BYAESyoX.js","assets/Settings-8CBZ90Rg.js","assets/Site-CTkhk0Yx.js","assets/Summary-xql9K1qT.js","assets/Till-Cp9tq8ak.js","assets/Upi-3G9FD-c2.js","assets/Waiting-gH7YIuj3.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-D2YUD7UQ.js","assets/api-Bl13JSGp.js","assets/archive-4_PVq6Y2.js","assets/browser-CfcQbO05.js","assets/csv-B2-whNcM.js","assets/data-DQQlbQBd.js","assets/defs-CaxwMvIO.js","assets/gst-ZVpmOfQw.js","assets/gstr1-CGShChkV.js","assets/heart-BskZT-p-.js","assets/index-Bsf8XDPt.css","assets/index-J7SdP7Dn.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-ryUTiCGd.js","assets/minus-B1vBTQtx.js","assets/nodefs-DHjYUMVP.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-YsBb1QD_.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-B6c2w-pS.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-Bnw7C8t1.js","assets/share-2-DkNpE3Sm.js","assets/smartphone-q3eS49L_.js","assets/trash-DD1Wjc7Q.js","assets/ui-DXtskQMQ.js","assets/words-CT9Q__Su.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-BuZEsCHq.js","assets/worker-DeRnGoHT.js"] // big, and only for the test shop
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
