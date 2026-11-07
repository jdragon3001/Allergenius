'use client';

import { useEffect, useRef, useState } from 'react';

/** Camera barcode reader. Uses ZXing (WASM, served from our own origin) because Safari's native detector is off by default. */
export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | undefined;
    let stopped = false;
    (async () => {
      try {
        const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
        prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith('.wasm') ? `/${p}` : prefix + p) } });
        const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stopped) {
          const [hit] = await detector.detect(video.current);
          if (hit?.rawValue) { onCode(hit.rawValue); return; }
          await new Promise((r) => setTimeout(r, 200));
        }
      } catch (e) {
        setError((e as Error).name === 'NotAllowedError' ? 'Camera permission was denied. Type the number under the barcode instead.' : (e as Error).message);
      }
    })();
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-4">
      <video ref={video} className="w-full max-w-md rounded-lg" playsInline muted />
      <p className="text-center text-white">{error || 'Point the camera at the barcode.'}</p>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
    </div>
  );
}
