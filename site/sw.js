// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = 'fd8a74fecc49'
const FILES = ["assets/Admin-CFpFwsH4.js","assets/Apps-CrhV1lho.js","assets/Buying-DwSJSWer.js","assets/Camera-DujXCyQu.js","assets/Charts-C9pXoTb_.js","assets/Clients-L3gFdav2.js","assets/Correct-DxaTDCLs.js","assets/Count-BB6zC2Fq.js","assets/Credit-BoRU-R6D.js","assets/Dashboard-Ioa4eLNm.js","assets/Gst-VuiNzR-y.js","assets/Gstr1-dkqJLm4b.js","assets/Hr-Ci4yaR_A.js","assets/Lines-CAY42zix.js","assets/Menus-jgzx3T58.js","assets/More-Dnr1HfiN.js","assets/Payment-CDi1Mx4U.js","assets/Products-DYoxun3J.js","assets/Profile-D6sMdqSh.js","assets/Purchases-BU3frd3o.js","assets/Reports-Do5Mi7ER.js","assets/Resource-DAYFuWBf.js","assets/SendMessage-DbTUr56w.js","assets/Settings-BX_kT6ZV.js","assets/Site-BEOF8rXn.js","assets/Summary-XMLbJG81.js","assets/Till-BSaOQmKH.js","assets/Upi-3G9FD-c2.js","assets/Waiting-DJXF4Xmx.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-D2YUD7UQ.js","assets/api-Bl13JSGp.js","assets/archive-Dfo58rSf.js","assets/browser-CfcQbO05.js","assets/csv-DTkaJGJa.js","assets/data-DQQlbQBd.js","assets/defs-CKAInwVn.js","assets/gst-ZVpmOfQw.js","assets/gstr1-CGShChkV.js","assets/heart-Vh0jckTf.js","assets/index-CsGfsBXP.css","assets/index-T1ZyJT6Y.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-ryUTiCGd.js","assets/minus-epNpr7eM.js","assets/nodefs-DHjYUMVP.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-YsBb1QD_.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-CyrNU759.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-Bnw7C8t1.js","assets/share-2-Dn18EnJp.js","assets/smartphone-paDDvZh0.js","assets/trash-C3jLfM-o.js","assets/ui-BZK98yea.js","assets/words-BWCUAzfP.js","icon.svg","manifest.webmanifest"]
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
