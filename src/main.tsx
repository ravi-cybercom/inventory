import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Providers } from './Providers'
import App from './App'
import './index.css'
import { apply } from './lib/look'
import { loadLang } from './lib/i18n'

apply()
void loadLang().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(<StrictMode><Providers><App /></Providers></StrictMode>))
