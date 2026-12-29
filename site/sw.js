// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '17f0049e4e89'
const FILES = ["assets/Admin-3BxaozEw.js","assets/Apps-Y-UQaQOU.js","assets/Buying-Bs8l4-t2.js","assets/Camera-DujXCyQu.js","assets/Charts-iARPuVY3.js","assets/Clients-BzsCq4lG.js","assets/Count-CjYDfx2f.js","assets/Credit-Bhn0roWV.js","assets/Dashboard-Bc5PJmS9.js","assets/Gst-C7bDTh9m.js","assets/Hr-COK6nkDu.js","assets/Lines-D7m8W4nX.js","assets/Menus-C0KcxlDa.js","assets/More-CxLzMrpG.js","assets/Payment-7DLVMu1c.js","assets/Products-BBYW9BSc.js","assets/Profile-DwuCVq2G.js","assets/Purchases-BVoCvtEe.js","assets/Reports-BTG9H3Ra.js","assets/Resource-TTzNBQ8e.js","assets/SendMessage-BIJ-xg_0.js","assets/Settings-DfMz5W3c.js","assets/Site-GVjoysWB.js","assets/Summary-DglwGiX6.js","assets/Till-B_GNuuyn.js","assets/Upi-DZo3NaH6.js","assets/Waiting-0UA-3_qP.js","assets/__vite-browser-external-6Pv1WqML.js","assets/__vite-browser-external-BtQTJ51O.js","assets/api-BPtvSkXd.js","assets/archive-B_0yHpCq.js","assets/browser-CfcQbO05.js","assets/csv-DoJK8jCL.js","assets/data-DQQlbQBd.js","assets/defs-zNgd1fmh.js","assets/gst-ZVpmOfQw.js","assets/heart-axM_813H.js","assets/index-DnMJzG5q.css","assets/index-JfAfljQ1.js","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-B-ugUKef.js","assets/minus-Di46kG4s.js","assets/nodefs-CpDwU5DV.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-VxyEo5nH.js","assets/preload-helper-R788qrqa.js","assets/pricing-BiIDS36y.js","assets/printer-CF-WzVRG.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/send-COdE_jjP.js","assets/server-C494jn7C.js","assets/smartphone-9y1omfzX.js","assets/trash-Y4KG1jWQ.js","assets/ui-CoUK-jfJ.js","assets/words-dspqBxaH.js","icon.svg","manifest.webmanifest"]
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
