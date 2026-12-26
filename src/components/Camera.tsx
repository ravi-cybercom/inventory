import { useEffect, useRef, useState } from 'react'

/** Reads barcodes with the camera. The same code is told once, until it leaves the picture for a moment. */
export function Camera({ onCode, otherwise }: { onCode: (code: string) => void; otherwise: string }) {
  const video = useRef<HTMLVideoElement>(null), tell = useRef(onCode), [bad, setBad] = useState(''); tell.current = onCode
  useEffect(() => {
    let stop = false, stream: MediaStream | undefined, timer = 0, last = '', seen = 0
    const D = (window as any).BarcodeDetector
    if (!D || !navigator.mediaDevices?.getUserMedia) { setBad(`This browser cannot read barcodes with the camera. Chrome on Android can. ${otherwise}`); return }
    void (async () => { try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); if (stop) { stream.getTracks().forEach(t => t.stop()); return }
      const v = video.current!; v.srcObject = stream; await v.play(); const det = new D()
      const look = async () => { if (stop) return; try { const code = (await det.detect(v))[0]?.rawValue as string | undefined; if (code) { if (code !== last || Date.now() - seen > 1200) tell.current(code); last = code; seen = Date.now() } } catch { /* frame not ready */ } timer = window.setTimeout(look, 200) }
      void look()
    } catch { setBad('The camera could not be opened. Allow camera access for this site, or type the code below.') } })()
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [otherwise])
  return bad ? <p className="card p-4 text-dim">{bad}</p> : <video ref={video} muted playsInline className="w-full rounded-xl bg-black aspect-video" />
}
