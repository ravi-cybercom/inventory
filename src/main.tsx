import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Providers } from './Providers'
import App from './App'
import './index.css'
import { apply } from './lib/look'

apply()
createRoot(document.getElementById('root')!).render(<StrictMode><Providers><App /></Providers></StrictMode>)
