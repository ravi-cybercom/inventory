import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, CloudUpload } from 'lucide-react'
import { rpc } from '../lib/api'
import { useAuth } from '../lib/auth'
import { money } from '../lib/format'
import { loadQueue, sendSales, useOffline, useQueue } from '../lib/offline'
import { Button, LinkButton, useSay } from './ui'

/** Says when the internet is away, and sends the waiting sales once it is back */
export function OfflineBar() {
  const { me, opens } = useAuth(), off = useOffline(), queue = useQueue(), qc = useQueryClient(), say = useSay(), mine = queue.filter(s => s.by === me?.id), others = queue.filter(s => s.by !== me?.id), stuck = mine.find(s => s.problem)
  useEffect(() => { void loadQueue() }, [])
  // The device can say it is connected when it is not, so knock on the door until the shop answers
  useEffect(() => { if (!off) return; const id = setInterval(() => { if (navigator.onLine !== false) void rpc('shop_today').catch(() => {}) }, 8000); return () => clearInterval(id) }, [off])
  const run = useRef(async () => {}); run.current = async () => { if (off || !me || !mine.length) return; const r = await sendSales(me.id, p => rpc('sync_sale', { p })); if (r.sent || r.check) void qc.invalidateQueries(); if (r.sent) say.ok(`${r.sent} ${r.sent === 1 ? 'sale' : 'sales'} made without internet ${r.sent === 1 ? 'is' : 'are'} now recorded`); if (r.check) say.bad(`${r.check} ${r.check === 1 ? 'sale' : 'sales'} made without internet ${r.check === 1 ? 'needs' : 'need'} a check by a manager.`) }
  useEffect(() => { void run.current(); const id = setInterval(() => void run.current(), 30000); return () => clearInterval(id) }, [off, mine.length, me?.id])
  const was = useRef(off); useEffect(() => { if (was.current && !off) void qc.invalidateQueries(); was.current = off }, [off, qc])
  if (!off && !queue.length) return null; const sum = money(queue.reduce((a, s) => a + s.total, 0)), count = `${queue.length} ${queue.length === 1 ? 'sale' : 'sales'}`
  return <div role="status" className="no-print flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 md:px-6 py-2 bg-warn-soft text-ink">{off ? <CloudOff size={17} className="text-warn shrink-0" /> : <CloudUpload size={17} className="text-warn shrink-0" />}<span className="me-auto min-w-0">{off ? <><b className="font-semibold">No internet.</b> {opens('/pos') ? 'You can keep selling on the sales screen.' : 'Pages load again when it is back.'}{queue.length > 0 && ` ${count} (${sum}) will be sent later.`}</> : stuck ? <><b className="font-semibold">{count} could not be sent.</b> {stuck.problem}</> : mine.length ? `Sending ${count} (${sum}) made without internet.` : `${count} by ${others[0].name} ${others.length === 1 ? 'waits' : 'wait'} on this device. They are sent when ${others[0].name} signs in here.`}</span>{off && opens('/pos') && <LinkButton small to="/pos">Sales screen</LinkButton>}{!off && mine.length > 0 && <Button small onClick={() => void run.current()}>Send now</Button>}</div>
}
