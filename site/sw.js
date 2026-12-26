// Lets the app open without internet. vite.config.ts fills in the three lines below when it builds the site.
const VERSION = '8a438ca87ab4'
const FILES = ["assets/Admin-DVZnh3Wh.js","assets/Apps-CsnieSDU.js","assets/Buying-CO7N6b_u.js","assets/Camera-DujXCyQu.js","assets/Charts-D9mkWhXC.js","assets/Clients-N4LZZ05g.js","assets/Count-BCfiwiPl.js","assets/Credit-OuscAGtq.js","assets/Dashboard-C0-vc24H.js","assets/Gst-Ce9_Ab1f.js","assets/Hr-B-EhGegB.js","assets/Lines-DmzmPU1I.js","assets/Menus-DAzgrcB3.js","assets/More-CrGbl-30.js","assets/Payment-BNSueN_f.js","assets/Products-Ckhn_-Ko.js","assets/Profile-AjN9WUly.js","assets/Purchases-fg67VtaK.js","assets/Reports-DKWWfaRK.js","assets/Resource-C-1MA1au.js","assets/SendMessage-C6vHDqyA.js","assets/Settings-sAasCJgK.js","assets/Site-D8QVpeJZ.js","assets/Summary-CxraiPWv.js","assets/Till-CVLVJYv1.js","assets/Upi-BxJQRWAZ.js","assets/Waiting-B-WgJyhq.js","assets/__vite-browser-external-BqWYd71f.js","assets/__vite-browser-external-BtQTJ51O.js","assets/api-DKBnmGh9.js","assets/archive-BOSj7q7T.js","assets/browser-CfcQbO05.js","assets/csv-DM1Tbp8J.js","assets/data-DQQlbQBd.js","assets/defs-8rjdr5QS.js","assets/gst-ZVpmOfQw.js","assets/heart-DtoX_9KX.js","assets/index-DVKIrBAA.js","assets/index-DeH-EQxo.css","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/memfs2opfs-O0Wsvno8.js","assets/minus-BPC5kOkU.js","assets/nodefs-C7hAEJl6.js","assets/nunito-latin-wght-normal-BzFMHfZw.woff2","assets/opfs-ahp-Zb01e1rB.js","assets/preload-helper-R788qrqa.js","assets/pricing-BxG48Cfx.js","assets/printer-Jj3JdOA4.js","assets/react-CO9H2pUU.js","assets/rolldown-runtime-BLXQ4ufn.js","assets/send-BS1F4OpA.js","assets/server-PpsDO3kU.js","assets/smartphone-Ch9iRnbt.js","assets/trash-DILy4gBn.js","assets/ui-NspYXYRg.js","assets/words-dspqBxaH.js","icon.svg","manifest.webmanifest"]
const TEST_SHOP = ["assets/initdb-ClfUoPcB.wasm","assets/pglite-B_GYKitX.wasm","assets/pglite-CxES49tc.data","assets/shop-CJjJIrIz.js","assets/worker-BJZbMNeh.js"] // big, and only for the test shop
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
