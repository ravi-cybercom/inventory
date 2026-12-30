// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '5b08b989a017'
const FILES = ["assets/Admin-CDxI7caO.js","assets/Apps-p4HumwmP.js","assets/Buying-gXkbPC3A.js","assets/Camera-DujXCyQu.js","assets/Charts-BY9w3R2t.js","assets/Clients-BChyMOfj.js","assets/Correct-BR-OflDS.js","assets/Count-F1F_87b0.js","assets/Credit-TVOIGkrm.js","assets/Dashboard-BakLwug1.js","assets/Gst-CZcTWoqN.js","assets/Gstr1-CjcPGPye.js","assets/Hr-B9oVluRK.js","assets/Lines-l_mkbEZd.js","assets/Menus-BOMuRDzU.js","assets/More-iIR9nXm_.js","assets/Payment-C-cZp1H-.js","assets/Products-Dc1Mnfeq.js","assets/Profile-BNO-0Kus.js","assets/Purchases-DcHGuaLV.js","assets/Reports-DqeSZN6h.js","assets/Resource-BvKN1AT8.js","assets/SendMessage-C78QipyW.js","assets/Settings-CGDf3vtF.js","assets/Site-DP5wzLeL.js","assets/Summary-BbV-4QRf.js","assets/Till-BlV3DPeb.js","assets/Upi-3G9FD-c2.js","assets/Waiting-YVD0mFyy.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-D2YUD7UQ.js","assets/api-Bl13JSGp.js","assets/archive-qTYGr7zG.js","assets/browser-CfcQbO05.js","assets/csv-P_6JVduR.js","assets/data-DQQlbQBd.js","assets/defs-B938tEU7.js","assets/gst-ZVpmOfQw.js","assets/gstr1-CGShChkV.js","assets/heart-CCW9P1oY.js","assets/index-C2NU72dR.js","assets/index-Yx20QbFj.css","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/look-Cif-ulFF.js","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-ryUTiCGd.js","assets/minus-Eit1jqBp.js","assets/nodefs-DHjYUMVP.js","assets/nothing-BVbAFEK2.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-YsBb1QD_.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-TFXxoB5x.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/server-Bnw7C8t1.js","assets/share-2-CZUtSX-G.js","assets/smartphone-B7CH9az5.js","assets/trash-HjsqFJn9.js","assets/ui-CJrULlxX.js","assets/words-BWCUAzfP.js","icon.svg","manifest.webmanifest"]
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
