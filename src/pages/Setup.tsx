import { useState } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Button, ErrorBox, Field } from '../components/ui'
import { demo, isSecret, secretUsed } from '../lib/supabase'

/** On GitHub Pages the address holds the owner and the repository, so the page can link to the right files. */
const repo = () => { const m = /^([^.]+)\.github\.io$/.exec(location.hostname); const name = location.pathname.split('/')[1]; return m && name ? `https://github.com/${m[1]}/${name}` : '' }

/** Asks the project a question that only works when the address, the key and the database are all right. */
export async function tryProject(url: string, key: string) {
  if (!/^https?:\/\/[^\s/]+$/.test(url)) throw new Error('The project address looks like https://abcd.supabase.co.')
  if (isSecret(key)) throw new Error('That is the secret key. Use the publishable key, because anyone can read the one you put here.')
  if (key.length < 10) throw new Error('Paste the publishable key too.')
  let r: Response
  try { r = await fetch(`${url}/rest/v1/rpc/site_info`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) }, body: '{}' }) } catch { throw new Error('No answer from that address. Check it for a typing mistake, and that the project is running.') }
  if (r.status === 401 || r.status === 403) throw new Error('The project did not accept that key. Copy the publishable key again.')
  if (r.status === 404) throw new Error('The project answers, but the database is not there yet. Do step 2, then check again.')
  if (!r.ok) throw new Error(`The project answered with an error (${r.status}). Try again in a minute.`)
}

export default function Setup() {
  const [url, setUrl] = useState(''), [key, setKey] = useState(''), [bad, setBad] = useState<unknown>(secretUsed ? 'config.js holds the secret key. Take it out, make a new secret key in Supabase, and use the publishable key here.' : ''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false)
  const u = url.trim().replace(/\/+$/, ''), k = key.trim(), r = repo()
  const text = `window.SHOP = {\n  url: ${JSON.stringify(u)},\n  key: ${JSON.stringify(k)},\n}\n`
  const check = async () => { setBusy(true); setBad(''); setOk(false); setCopied(false); try { await tryProject(u, k); setOk(true) } catch (e) { setBad(e) } finally { setBusy(false) } }
  const link = (to: string, label: string) => <a className="text-brand inline-flex items-center gap-1" href={to} target="_blank" rel="noreferrer">{label}<ExternalLink size={13} /></a>
  return <div className="min-h-screen grid place-items-center p-4 sm:p-6"><div className="card p-6 sm:p-8 max-w-2xl w-full"><h1 className="text-2xl font-semibold mb-1">Connect your database</h1><p className="text-dim mb-6">{demo ? 'The test shop keeps its data in this browser only. Your Supabase project holds the real products, sales and sign-ins, for everyone who works with you.' : 'The site is online. It needs your Supabase project to hold your products, sales and sign-ins.'}</p>{demo && <a className="text-brand inline-block mb-5" href="#/">Back to the test shop</a>}
    <ol className="space-y-5 [counter-reset:s] [&>li]:[counter-increment:s] [&>li]:relative [&>li]:ps-11 [&>li]:before:content-[counter(s)] [&>li]:before:absolute [&>li]:before:start-0 [&>li]:before:size-7 [&>li]:before:grid [&>li]:before:place-items-center [&>li]:before:rounded-full [&>li]:before:bg-brand-soft [&>li]:before:text-brand [&>li]:before:font-semibold">
      <li><p className="font-medium">Make a project</p><p className="text-dim">Go to {link('https://supabase.com/dashboard', 'supabase.com')} and press New project. The free plan is enough to start.</p></li>
      <li><p className="font-medium">Put the database in</p><p className="text-dim">Copy everything in {r ? link(`${r}/blob/main/supabase/setup.sql`, 'setup.sql') : <code>supabase/setup.sql</code>}, paste it into the SQL Editor of the project and press Run once.</p></li>
      <li><p className="font-medium mb-2">Check the connection</p><form className="space-y-3" onSubmit={e => { e.preventDefault(); void check() }}><Field label="Project address (URL)">{id => <input id={id} className="field" placeholder="https://abcd.supabase.co" value={url} onChange={e => { setUrl(e.target.value); setOk(false) }} autoComplete="off" />}</Field><Field label="Publishable key" hint="In Project Settings, API keys. Not the secret key.">{id => <input id={id} className="field" value={key} onChange={e => { setKey(e.target.value); setOk(false) }} autoComplete="off" />}</Field><ErrorBox error={bad} /><Button type="submit" kind="main" busy={busy}>Check</Button></form></li>
      <li><p className="font-medium">Save it in the site</p>{!ok ? <p className="text-dim">When the check passes, the text to save shows here.</p> : <div className="space-y-2 mt-1"><p className="text-good flex items-center gap-1"><Check size={16} />The project answers and the database is there.</p><p className="text-dim">Open {r ? link(`${r}/edit/main/public/config.js`, 'config.js') : <code>public/config.js</code>}, replace everything in it with this, and save (Commit changes). The site picks it up in a minute or two.</p><pre className="bg-soft rounded-lg p-3 text-xs overflow-x-auto" data-testid="config">{text}</pre><Button onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)) }}><Copy size={15} />{copied ? 'Copied' : 'Copy'}</Button></div>}</li>
      <li><p className="font-medium">Tell Supabase this address</p><p className="text-dim">In the project, open Authentication, URL Configuration, and set the Site URL to this, so that the links in sign-up mails come back here:</p><code className="block bg-soft rounded-lg p-2 mt-1 text-xs break-all">{location.origin + location.pathname}</code></li>
      <li><p className="font-medium">Create your account</p><p className="text-dim">Open the site again and sign up. The first account is the admin.</p></li>
    </ol></div></div>
}
