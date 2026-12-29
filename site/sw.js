// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = 'ca911d99db29'
const FILES = ["assets/Admin-BJvpHzWG.js","assets/Apps-BVag4S5G.js","assets/Buying-D9WVR-Ol.js","assets/Camera-DujXCyQu.js","assets/Charts-COtkwb84.js","assets/Clients-hBe_6hWt.js","assets/Correct-DB2RMKu5.js","assets/Count-CWtBILjE.js","assets/Credit-BPGEnGFT.js","assets/Dashboard-BoS-83O_.js","assets/Gst-CTuztc7s.js","assets/Gstr1-BA40aGYN.js","assets/Hr-BFo3QPTb.js","assets/Lines-D9OlWB2H.js","assets/Menus-DbOtzafJ.js","assets/More-x703NEHx.js","assets/Payment-B4ExLjPg.js","assets/Products-Bft8WC2o.js","assets/Profile-GTAIF3E-.js","assets/Purchases-BJPAqwk7.js","assets/Reports-By1jksJl.js","assets/Resource-CoSxCxEf.js","assets/SendMessage-DfiA0ECj.js","assets/Settings-C33sCzx7.js","assets/Site-C5ETr41B.js","assets/Summary-BdcsIQbY.js","assets/Till-rIS9TxbH.js","assets/Upi-3G9FD-c2.js","assets/Waiting-BA8sdhXr.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-CllfTfQq.js","assets/api-GQAXJpOy.js","assets/archive-D5jIT7kL.js","assets/browser-CfcQbO05.js","assets/csv-BtJXJBBb.js","assets/data-DQQlbQBd.js","assets/defs-CXt_xTn_.js","assets/gst-ZVpmOfQw.js","assets/gstr1-CGShChkV.js","assets/heart-BSkkdZT0.js","assets/index-C6hPU2HB.css","assets/index-CQTD5o5P.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-CyxZWY3I.js","assets/minus-DWnBv3gV.js","assets/nodefs-CWUDms3m.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-mJC7qLby.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-CXlyxclr.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-BeIE0q7h.js","assets/share-2-B_UsUgPo.js","assets/smartphone-Cy70-Yfl.js","assets/trash-BnJeVqF5.js","assets/ui-CfG5qgAG.js","assets/words-CS8bsm-i.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-kdIuewbP.js","assets/worker-Dc_S9iOB.js"] // big, and only for the test shop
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
