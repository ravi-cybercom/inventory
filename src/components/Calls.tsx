import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { list, rpc, type Row } from '../lib/api'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { isQuiet } from '../lib/quiet'
import { beep } from './Extra'
import { Button, cx, useSay } from './ui'

/** Voice and video calls between two people here. The sound and picture go straight from browser to browser; the database only rings and keeps the history. */
interface Live { id: string; name: string; kind: 'audio' | 'video'; mine: boolean; stage: 'ringing' | 'joining' | 'on' }
const C = createContext<{ call: (id: string, name: string, kind: 'audio' | 'video') => void; busy: boolean }>({ call: () => {}, busy: false })
export const useCalls = () => useContext(C)
const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] }

export function CallHub({ children }: { children: ReactNode }) {
  const { me } = useAuth(); const say = useSay(), qc = useQueryClient(); const [live, setLive] = useState<Live | null>(null), [muted, setMuted] = useState(false), [dark, setDark] = useState(false), [since, setSince] = useState(0), [now, tick] = useState(0)
  const cur = useRef<Live | null>(null); cur.current = live; const pc = useRef<RTCPeerConnection>(undefined), ch = useRef<any>(undefined), cam = useRef<MediaStream>(undefined), timers = useRef<number[]>([]); const far = useRef<HTMLVideoElement>(null), near = useRef<HTMLVideoElement>(null), queue = useRef<any[]>([])
  const close = useCallback((tell = true) => {
    const c = cur.current; timers.current.forEach(t => { clearTimeout(t); clearInterval(t) }); timers.current = []; if (tell && c) { void ch.current?.send({ type: 'broadcast', event: 'bye', payload: {} }); void rpc('set_call', { p_id: c.id, p_status: c.stage === 'ringing' && !c.mine ? 'declined' : 'ended' }).catch(() => {}).finally(() => void qc.invalidateQueries({ queryKey: ['v_calls'] })) }
    pc.current?.close(); pc.current = undefined; cam.current?.getTracks().forEach(t => t.stop()); cam.current = undefined; const old = ch.current; ch.current = undefined; if (old) setTimeout(() => void supabase.removeChannel(old), 400); queue.current = []; cur.current = null; setLive(null); setMuted(false); setDark(false); setSince(0); void qc.invalidateQueries({ queryKey: ['v_calls'] })
  }, [qc])
  const open = useCallback(async (kind: string) => {
    cam.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === 'video' }); const p = new RTCPeerConnection(ICE); pc.current = p; cam.current.getTracks().forEach(t => p.addTrack(t, cam.current!)); if (near.current) near.current.srcObject = cam.current
    p.onicecandidate = e => { if (e.candidate) void ch.current?.send({ type: 'broadcast', event: 'ice', payload: e.candidate.toJSON() }) }; p.ontrack = e => { if (far.current && far.current.srcObject !== e.streams[0]) { far.current.srcObject = e.streams[0]; void far.current.play().catch(() => {}) } }
    p.onconnectionstatechange = () => { if (p.connectionState === 'connected') { setLive(o => o && { ...o, stage: 'on' }); setSince(Date.now()) } if (p.connectionState === 'failed') { say.bad('The call could not connect. One of the networks may be blocking calls.'); close() } }
    return p
  }, [close, say])
  const drain = async () => { if (pc.current?.remoteDescription) for (const i of queue.current.splice(0)) await pc.current.addIceCandidate(i).catch(() => {}) }
  const join = useCallback((id: string, ready?: () => void) => {
    const c = supabase.channel(`call-${id}`, { config: { broadcast: { self: false } } }); ch.current = c
    const guard = (f: (p: any) => Promise<void>) => ({ payload }: any) => { f(payload).catch(e => { say.bad(e); close() }) }
    c.on('broadcast', { event: 'ready' }, guard(async () => { const p = pc.current; if (!p || !cur.current?.mine || p.signalingState !== 'stable' || p.remoteDescription) return; setLive(o => o && { ...o, stage: 'joining' }); await p.setLocalDescription(await p.createOffer()); void c.send({ type: 'broadcast', event: 'offer', payload: p.localDescription }) }))
      .on('broadcast', { event: 'offer' }, guard(async o => { const p = pc.current; if (!p || cur.current?.mine || p.remoteDescription) return; await p.setRemoteDescription(o); await p.setLocalDescription(await p.createAnswer()); void c.send({ type: 'broadcast', event: 'answer', payload: p.localDescription }); await drain() }))
      .on('broadcast', { event: 'answer' }, guard(async a => { const p = pc.current; if (!p || p.signalingState !== 'have-local-offer') return; await p.setRemoteDescription(a); await drain() }))
      .on('broadcast', { event: 'ice' }, guard(async i => { queue.current.push(i); await drain() }))
      .on('broadcast', { event: 'bye' }, () => { say.ok('The call ended'); close(false) }).subscribe(s => { if (s === 'SUBSCRIBED') ready?.() })
  }, [close, say])
  const call = async (id: string, name: string, kind: 'audio' | 'video') => {
    if (cur.current) return say.bad('Finish the call you are on first.'); if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') return say.bad('This browser cannot make calls. Calls need a secure (https) address.')
    try { const cid = await rpc<string>('start_call', { p_to: id, p_kind: kind }); const l: Live = { id: cid, name, kind, mine: true, stage: 'ringing' }; cur.current = l; setLive(l); await open(kind); join(cid); timers.current.push(window.setTimeout(() => { if (cur.current?.stage === 'ringing') { say.ok(`${name} did not answer`); close() } }, 45000)) } catch (e) { say.bad(mic(e)); close() }
  }
  const answer = async () => { const l = cur.current; if (!l) return; try { await open(l.kind); await rpc('set_call', { p_id: l.id, p_status: 'answered' }); setLive({ ...l, stage: 'joining' }); const hello = () => { if (!pc.current?.remoteDescription) void ch.current?.send({ type: 'broadcast', event: 'ready', payload: {} }) }; hello(); timers.current.push(window.setInterval(hello, 1500)) } catch (e) { say.bad(mic(e)); close() } }
  // someone is calling me
  useEffect(() => { if (!me) return; const ring = async (id: string) => { if (cur.current) return; const c = (await list('v_calls', { filters: [['id', 'eq', id]], size: 1 }).catch(() => null))?.rows[0]; if (!c || c.state !== 'ringing' || c.direction !== 'in' || cur.current) return; const l: Live = { id, name: c.other_name, kind: c.kind, mine: false, stage: 'ringing' }; cur.current = l; setLive(l); join(id); const hush = isQuiet(me.prefs); if (!hush) beep(); timers.current.push(window.setInterval(() => !hush && cur.current?.stage === 'ringing' && beep(), 1500), window.setTimeout(() => { if (cur.current?.id === id && cur.current.stage === 'ringing') close(false) }, 50000)) }
    const c = supabase.channel('ring').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${me.id}` }, p => void ring((p.new as Row).id)).subscribe(); return () => void supabase.removeChannel(c) }, [me?.id, join, close])
  useEffect(() => { if (!since) return; const t = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(t) }, [since])
  useEffect(() => { if (live && near.current && cam.current) near.current.srcObject = cam.current }, [live])
  const secs = since ? Math.max(0, Math.floor((Math.max(now, since) - since) / 1000)) : 0; const track = (k: 'audio' | 'video', on: boolean) => cam.current?.getTracks().filter(t => t.kind === k).forEach(t => { t.enabled = on })
  return <C.Provider value={{ call: (a, b, k) => void call(a, b, k), busy: !!live }}>{children}
    {live && <div role="dialog" aria-label={`Call with ${live.name}`} className={cx('no-print fixed z-[65] card shadow-2xl overflow-hidden', live.kind === 'video' && live.stage !== 'ringing' ? 'inset-3 md:inset-auto md:end-5 md:bottom-5 md:w-[560px]' : 'end-4 bottom-4 start-4 sm:start-auto sm:w-80')}>
      <div className={cx('relative bg-black', live.kind === 'video' && live.stage !== 'ringing' ? 'aspect-video' : 'h-0')}><video ref={far} autoPlay playsInline className="w-full h-full object-contain" /><video ref={near} autoPlay playsInline muted className={cx('absolute bottom-3 end-3 w-28 rounded-lg', live.kind === 'audio' && 'hidden')} /></div>
      <div className="p-4 text-center"><p className="text-base font-semibold">{live.name}</p><p className="text-dim" role="status">{live.stage === 'ringing' ? live.mine ? 'Ringing...' : `Is calling you${live.kind === 'video' ? ' with video' : ''}` : live.stage === 'joining' ? 'Connecting...' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</p>
        <div className="flex justify-center gap-3 mt-4">{live.stage === 'ringing' && !live.mine ? <><Button kind="danger" onClick={() => close()}><PhoneOff size={16} />Decline</Button><Button kind="main" onClick={() => void answer()}><Phone size={16} />Answer</Button></> : <><Button aria-pressed={muted} aria-label={muted ? 'Turn the microphone on' : 'Turn the microphone off'} onClick={() => { track('audio', muted); setMuted(!muted) }}>{muted ? <MicOff size={16} /> : <Mic size={16} />}</Button>{live.kind === 'video' && <Button aria-pressed={dark} aria-label={dark ? 'Turn the camera on' : 'Turn the camera off'} onClick={() => { track('video', dark); setDark(!dark) }}>{dark ? <VideoOff size={16} /> : <Video size={16} />}</Button>}<Button kind="danger" onClick={() => close()}><PhoneOff size={16} />End call</Button></>}</div></div></div>}
  </C.Provider>
}
const mic = (e: any) => /NotAllowed|Permission/i.test(e?.name ?? '') ? new Error('Allow the microphone and camera for this site, then try again.') : /NotFound/i.test(e?.name ?? '') ? new Error('No microphone or camera was found on this device.') : e
