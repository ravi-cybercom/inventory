import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Providers } from './Providers'
import App from './App'
import './index.css'
import { apply } from './lib/look'
import { loadLang } from './lib/i18n'
import { demo } from './lib/supabase'

apply()
// The published site also opens without internet. The worker comes after the page, so it never slows the first visit.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(r => {
  const keep = () => r.active?.postMessage({ demo, keep: performance.getEntriesByType('resource').map(e => e.name).filter(n => n.startsWith(location.origin)) }); keep(); setTimeout(keep, 15000)
}).catch(() => {}))
void loadLang().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(<StrictMode><Providers><App /></Providers></StrictMode>))
