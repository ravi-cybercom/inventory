import { createClient } from '@supabase/supabase-js'

export const url = (import.meta.env.VITE_SUPABASE_URL ?? '') as string
export const key = (import.meta.env.VITE_SUPABASE_KEY ?? '') as string
export const configured = /^https?:\/\//.test(url) && key.length > 10 && !url.includes('YOUR-PROJECT')
// A placeholder keeps the import safe; the setup screen shows until real values are set.
export const supabase = createClient(configured ? url : 'https://not-set.invalid', configured ? key : 'not-set', { auth: { flowType: 'pkce' } })
