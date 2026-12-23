import { createClient } from '@supabase/supabase-js'
import { demoClient } from '../demo/client'

// Build-time settings (.env) win. Without them the site reads public/config.js, which can be changed without building.
const live = (globalThis as any).SHOP ?? {}
export const url = String(import.meta.env.VITE_SUPABASE_URL || live.url || '').trim().replace(/\/+(rest\/v1\/?)?$/, '')
export const key = String(import.meta.env.VITE_SUPABASE_KEY || live.key || '').trim()
/** The secret key opens everything to everyone, so the site refuses to run with it. */
export const isSecret = (k: string) => { if (k.startsWith('sb_secret_')) return true; try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role' } catch { return false } }
export const secretUsed = isSecret(key)
export const configured = /^https?:\/\//.test(url) && key.length > 10 && !url.includes('YOUR-PROJECT') && !secretUsed
/** Nothing filled in yet: the site opens as a test shop, with made-up data that stays in this browser. */
export const demo = !configured && !url && !key
export const supabase = demo ? demoClient() : createClient(configured ? url : 'https://not-set.invalid', configured ? key : 'not-set', { auth: { flowType: 'pkce' } })
