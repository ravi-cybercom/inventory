// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '9158dbb2288c'
const FILES = ["assets/Admin-BdaFnuJm.js","assets/Apps-CcRWbPvX.js","assets/Buying-CpqcX_HY.js","assets/Camera-DujXCyQu.js","assets/Charts-xe9OBZ6D.js","assets/Clients-Co8-by4P.js","assets/Count-C1U2cNqE.js","assets/Credit-fvMtSEFO.js","assets/Dashboard-FxqqBopa.js","assets/Gst-C0UOYui7.js","assets/Hr-CMaGhhtw.js","assets/Lines-tP5Ii7ZW.js","assets/Menus-IoBXtD02.js","assets/More-pHaWkHw_.js","assets/Payment-Cshz8A5Z.js","assets/Products-D4LKM2h_.js","assets/Profile-dcKj8p1n.js","assets/Purchases-XUx6Muae.js","assets/Reports-s8Y8_wRG.js","assets/Resource-DoM-IpIz.js","assets/SendMessage-P9rTVPhW.js","assets/Settings-pRzizDSp.js","assets/Site-hNgO4Z68.js","assets/Summary-B-JNO66R.js","assets/Till-CdNYK7Oa.js","assets/Upi-3G9FD-c2.js","assets/Waiting-JlchmVdu.js","assets/__vite-browser-external-6Pv1WqML.js","assets/__vite-browser-external-BtQTJ51O.js","assets/api-BPtvSkXd.js","assets/archive-1y9qq7Qs.js","assets/browser-CfcQbO05.js","assets/csv-CjuFeOLL.js","assets/data-DQQlbQBd.js","assets/defs-Cfj4d7Nl.js","assets/gst-ZVpmOfQw.js","assets/heart-BS9gkQoD.js","assets/index-BrZytufh.css","assets/index-aOoJqTa1.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-B-ugUKef.js","assets/minus-BxURu1Qa.js","assets/nodefs-CpDwU5DV.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-VxyEo5nH.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-BcruE820.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-C494jn7C.js","assets/share-2-BIR076H_.js","assets/smartphone-BmgWxysD.js","assets/trash-BoIwetvA.js","assets/ui-D8yJwGLc.js","assets/words-D8eBPhTo.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-BtBmxpNz.js","assets/worker-BAPgJvaa.js"] // big, and only for the test shop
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
