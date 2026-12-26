// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '51c154439ab3'
const FILES = ["assets/Admin-Bf43fh2b.js","assets/Apps-34zv6l2g.js","assets/Buying-G_xKbFkF.js","assets/Camera-DujXCyQu.js","assets/Charts-BvGG4Dw4.js","assets/Clients-C1WkDJnh.js","assets/Count-c7qhGXqe.js","assets/Credit-ZjUwBtYt.js","assets/Dashboard-BCYcWBoU.js","assets/Gst-BhvIOGkg.js","assets/Hr-C2L7W4Qp.js","assets/Lines-DNS_Vruz.js","assets/Menus-o3IMnGXL.js","assets/More-BdOCkyv4.js","assets/Payment-s65OdnnD.js","assets/Products-IY1sij1k.js","assets/Profile-BGV7RLNR.js","assets/Purchases-Bp3VEOnj.js","assets/Reports-C8wtyGDP.js","assets/Resource-BLiIJ-6_.js","assets/SendMessage-a54hBgKj.js","assets/Settings-uqYC7IgC.js","assets/Site-e_y3dp7Z.js","assets/Summary-XzbKNJNN.js","assets/Till-BvnUzBgR.js","assets/Upi-BgmA8aWB.js","assets/Waiting-C0AODl-o.js","assets/__vite-browser-external-BtQTJ51O.js","assets/__vite-browser-external-CZGekD6q.js","assets/api-UCs-4qL2.js","assets/archive-C8LCyd4B.js","assets/browser-CfcQbO05.js","assets/csv-dJ3JunrQ.js","assets/data-DQQlbQBd.js","assets/defs-5dKehib2.js","assets/gst-ZVpmOfQw.js","assets/heart-B-vgoNyl.js","assets/index-BPmF0NcJ.js","assets/index-DeH-EQxo.css","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-DVcbTsif.js","assets/minus-Bkfc4g2r.js","assets/nodefs-Bhw1LFgE.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-BEqwFYJK.js","assets/preload-helper-R788qrqa.js","assets/pricing-BxG48Cfx.js","assets/printer-BBQ5HrNw.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/send-C9F1BV1L.js","assets/server-BRbEM8kO.js","assets/smartphone-kM1gbdE1.js","assets/trash-CdJ0r6k_.js","assets/ui-Dp2UUcNP.js","assets/words-dspqBxaH.js","icon.svg","manifest.webmanifest"]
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
