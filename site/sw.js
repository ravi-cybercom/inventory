// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '7b102eb4bbcb'
const FILES = ["assets/Admin-Cf_Ciy9M.js","assets/Apps-U6pPfj5U.js","assets/Buying-CJSF8Jne.js","assets/Camera-DujXCyQu.js","assets/Charts-sdlhB5Mc.js","assets/Clients-BOuj2e8b.js","assets/Correct-Cd_W-LRX.js","assets/Count-ClHYqoAb.js","assets/Credit-CUBtKX_E.js","assets/Dashboard-DiMaz5CM.js","assets/Gst-8o_uCA2k.js","assets/Hr-zQbiHLqU.js","assets/Lines-BIn9Jazt.js","assets/Menus-7PuoRgc3.js","assets/More-FM2sTCQD.js","assets/Payment-C0uOPH2k.js","assets/Products-CdXtVsTv.js","assets/Profile-D3CCXuNd.js","assets/Purchases-LJCgcSU-.js","assets/Reports-jGjj3Y_n.js","assets/Resource-DZCSlX52.js","assets/SendMessage-CocaWDkU.js","assets/Settings-UXwlx7JW.js","assets/Site-DepPL6XA.js","assets/Summary-CDfbrcDM.js","assets/Till-B64FgFVH.js","assets/Upi-3G9FD-c2.js","assets/Waiting-D4ze16CE.js","assets/__vite-browser-external-BWFM8kQ0.js","assets/__vite-browser-external-BtQTJ51O.js","assets/api-NeO_KPGP.js","assets/archive-8pEljFf1.js","assets/browser-CfcQbO05.js","assets/csv-DGdQHYj2.js","assets/data-DQQlbQBd.js","assets/defs-D1oirOfm.js","assets/gst-ZVpmOfQw.js","assets/heart-DCNrsfwb.js","assets/index-BrZytufh.css","assets/index-DvWiiuSi.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-BQ6WC04D.js","assets/minus-BUW3J8NF.js","assets/nodefs-C6JnXkNo.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-gsYa-La1.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-DMY3Q-2b.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-Ci0Mgub7.js","assets/share-2-CkJBy-rT.js","assets/smartphone-iw5kDPIB.js","assets/trash-CVKaxO5j.js","assets/ui-pkIfb4LW.js","assets/words-D09EN67y.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-BnjzOkHI.js","assets/worker-VnX6A-2l.js"] // big, and only for the test shop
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
