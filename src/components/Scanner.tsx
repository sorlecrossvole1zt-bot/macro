import { useEffect, useRef, useState } from 'react';
import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
// Le moteur de lecture (WebAssembly) est livré avec l'app : il marche hors ligne, sans CDN.
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  },
});

const READER_OPTIONS: ReaderOptions = {
  formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
  tryHarder: true,
  tryRotate: true,
  maxNumberOfSymbols: 1,
};

type CamState = 'starting' | 'running' | 'denied' | 'unavailable' | 'insecure';

/** Vidéo de la caméra arrière + lecture du code-barres dans le cadre central. */
export function Scanner({ onDetect }: { onDetect: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CamState>('starting');
  const detected = useRef(false);
  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;

  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState('insecure');
      return;
    }
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const scan = async () => {
      if (stopped || detected.current) return;
      const video = videoRef.current;
      if (video && ctx && video.readyState >= 2 && video.videoWidth > 0) {
        // On lit seulement la bande centrale (là où est le cadre) : plus rapide et plus fiable.
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const cw = Math.round(vw * 0.9);
        const ch = Math.round(vh * 0.5);
        const scale = Math.min(1, 1000 / cw);
        canvas.width = Math.round(cw * scale);
        canvas.height = Math.round(ch * scale);
        ctx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
        try {
          const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), READER_OPTIONS);
          const hit = results.find((r) => r.isValid && r.text);
          if (hit && !stopped && !detected.current) {
            detected.current = true;
            navigator.vibrate?.(60);
            onDetectRef.current(hit.text);
            return;
          }
        } catch (e) {
          console.error('Lecture code-barres', e);
        }
      }
      timer = setTimeout(scan, 120);
    };

    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      .then(async (s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoRef.current!;
        video.srcObject = s;
        await video.play().catch(() => undefined);
        setState('running');
        scan();
      })
      .catch((e: DOMException) => {
        setState(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'unavailable');
      });

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="scanner">
      <video ref={videoRef} playsInline muted autoPlay />
      {state === 'running' && <div className="scan-frame" aria-hidden="true" />}
      {state === 'starting' && <p className="scan-msg">Ouverture de la caméra…</p>}
      {state === 'denied' && (
        <p className="scan-msg">
          Accès à la caméra refusé. Sur iPhone : Réglages › Apps › Safari › Caméra › « Autoriser », puis recharge la
          page. Tu peux aussi taper le code ci-dessous.
        </p>
      )}
      {state === 'unavailable' && <p className="scan-msg">Aucune caméra disponible. Tape le code ci-dessous.</p>}
      {state === 'insecure' && (
        <p className="scan-msg">La caméra demande une adresse en https. Tape le code ci-dessous.</p>
      )}
    </div>
  );
}
