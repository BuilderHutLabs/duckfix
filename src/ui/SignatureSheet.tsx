import { useBackdropClose } from './backdrop';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { extractInk, extractStampInk, trimToInk } from '../signature/extract';
import { cropRgba, inkBox, type PxRect } from '../signature/geometry';
import { drawStrokes, steady, type PadPoint } from '../signature/strokes';
import { SignatureHelp } from './SignatureHelp';
import { SignatureCrop } from './SignatureCrop';
import { addSignature, type SavedSignature, type SignatureKind, type StoredSignature } from '../signature/storage';
import { loadPhoto } from '../scan/warp';
import { releaseCanvas } from '../imaging/render';
import { strings } from './strings';

const PAD_W = 900;
const PAD_H = 360;
const INKS = { blue: '#1a2a6c', black: '#111111' } as const;
const PEN = 7;

function toSignature(data: Uint8ClampedArray, w: number, h: number): SavedSignature | null {
  const t = trimToInk(data, w, h);
  if (!t) return null;
  const c = Object.assign(document.createElement('canvas'), { width: t.width, height: t.height });
  try {
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(t.width, t.height);
    img.data.set(t.data);
    ctx.putImageData(img, 0, 0);
    return { src: c.toDataURL('image/png'), aspect: t.width / t.height };
  } finally {
    releaseCanvas(c);
  }
}

/** "Mój podpis": draw it with a finger or take a photo of it on paper; it is kept on this phone. */
export function SignatureSheet({
  kind = 'signature',
  onSaved,
  onClose,
}: {
  /** A full signature or initials (parafka): only the title and the saved kind differ. */
  kind?: SignatureKind;
  onSaved(s: StoredSignature): void;
  onClose(): void;
}) {
  const stamp = kind === 'stamp'; // your own stamp: a photo only, the ink keeps its colour
  const title = stamp ? strings.stampOwnTitle : kind === 'initials' ? strings.initialsTitle : strings.signatureTitle;
  const backdrop = useBackdropClose(() => onClose());
  const [mode, setMode] = useState<'draw' | 'scan'>(stamp ? 'scan' : 'draw');
  /** The strokes drawn so far (finger down to finger up), the last one may still be going. */
  const strokes = useRef<PadPoint[][]>([]);
  const [count, setCount] = useState(0);
  const drawn = count > 0;
  const [ink, setInk] = useState<keyof typeof INKS>('blue');
  const [scanned, setScanned] = useState<SavedSignature | null>(null);
  const [failed, setFailed] = useState(false);
  /** The photo with its ink picked out, waiting for the crop frame. */
  const [photo, setPhoto] = useState<{ url: string; w: number; h: number } | null>(null);
  const [frame, setFrame] = useState<PxRect | null>(null);
  const inkData = useRef<Uint8ClampedArray | null>(null);
  const lastPhoto = useRef<{ url: string; w: number; h: number } | null>(null);
  if (photo) lastPhoto.current = photo;
  const pad = useRef<HTMLCanvasElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const drawing = useRef<number | null>(null);
  /** "Wygładź": the strokes drawn steadier (off: as the finger went); it can be switched back any time. */
  const [smooth, setSmooth] = useState(false);
  const smoothOn = useRef(false);
  /** "Czy taki podpis jest ważny?" open over the sheet. */
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (help) return; // Escape closes the note first
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, help]);

  const point = (e: { clientX: number; clientY: number }, r: DOMRect): PadPoint => ({
    x: ((e.clientX - r.left) / r.width) * PAD_W,
    y: ((e.clientY - r.top) / r.height) * PAD_H,
  });
  const redraw = (ink_: keyof typeof INKS = ink) => {
    const ctx = pad.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, PAD_W, PAD_H);
    drawStrokes(ctx, smoothOn.current ? strokes.current.map(steady) : strokes.current, INKS[ink_], PEN);
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== null) return; // a second finger does not draw
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawing.current = e.pointerId;
    // the touch itself is ink: a tap leaves a dot
    strokes.current = [...strokes.current, [point(e, e.currentTarget.getBoundingClientRect())]];
    setCount(strokes.current.length);
    redraw();
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    // the moves the screen saw between two frames too: a quick turn is followed, not cut across
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const pts = (all.length ? all : [e]).map((p) => point(p, r));
    strokes.current[strokes.current.length - 1].push(...pts);
    redraw();
  };
  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (drawing.current === e.pointerId) drawing.current = null;
  };
  /** "Cofnij": the last stroke goes, the rest stays. */
  const undoStroke = () => {
    strokes.current = strokes.current.slice(0, -1);
    setCount(strokes.current.length);
    redraw();
  };
  const clear = () => {
    strokes.current = [];
    setCount(0);
    redraw();
  };

  const onPhoto = async (file: File) => {
    setFailed(false);
    setScanned(null);
    try {
      const loaded = await loadPhoto(file);
      try {
        const w = loaded.width;
        const h = loaded.height;
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
        try {
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(loaded.bitmap, 0, 0);
          const ink = (stamp ? extractStampInk : extractInk)(ctx.getImageData(0, 0, w, h).data, w, h);
          inkData.current = ink;
          // small copy of the photo to crop on (the frame is in full-photo pixels)
          const k = Math.min(1, 1000 / Math.max(w, h));
          const small = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
          try {
            small.getContext('2d')!.drawImage(loaded.bitmap, 0, 0, small.width, small.height);
            setPhoto({ url: small.toDataURL('image/jpeg', 0.8), w, h });
          } finally {
            releaseCanvas(small);
          }
          setFrame(inkBox(ink, w, h, 0.03) ?? { x: 0, y: 0, w, h });
        } finally {
          releaseCanvas(c);
        }
      } finally {
        loaded.close();
      }
    } catch {
      setFailed(true);
    }
  };

  /** "Przytnij": only the ink inside the frame becomes the signature. */
  const applyCrop = () => {
    if (!photo || !frame || !inkData.current) return;
    const part = cropRgba(inkData.current, photo.w, photo.h, frame);
    const sig = toSignature(part.data, part.width, part.height);
    setFailed(!sig);
    if (sig) {
      setScanned(sig);
      setPhoto(null);
    }
  };
  const recrop = () => {
    // back to the frame on the same photo
    if (!inkData.current || !lastPhoto.current) return;
    setPhoto(lastPhoto.current);
    setScanned(null);
  };
  const save = () => {
    let sig: SavedSignature | null = null;
    if (mode === 'scan') sig = scanned;
    else {
      const ctx = pad.current?.getContext('2d');
      if (ctx) sig = toSignature(ctx.getImageData(0, 0, PAD_W, PAD_H).data, PAD_W, PAD_H);
    }
    if (!sig) return;
    onSaved(addSignature(sig, kind));
  };

  return (
    <div className="sheet-backdrop" {...backdrop}>
      <div className="sheet signature-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grabber" aria-hidden="true" />
        <h2 className="sheet-title">{title}</h2>
        {!stamp && (
          <div className="segmented" role="group">
            <button type="button" aria-pressed={mode === 'draw'} onClick={() => setMode('draw')}>
              {strings.signatureDraw}
            </button>
            <button type="button" aria-pressed={mode === 'scan'} onClick={() => setMode('scan')}>
              {strings.signatureScan}
            </button>
          </div>
        )}
        {mode === 'draw' ? (
          <>
            <canvas
              ref={pad}
              className="signature-pad"
              width={PAD_W}
              height={PAD_H}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            />
            <div className="ink-row">
              {/* the hint until something is drawn, then "Cofnij" in its place (under the pad: not over the ink).
                  Both always take the same room, so nothing moves while the finger writes. */}
              <div className="ink-slot">
                <p className="sheet-option-hint" style={{ visibility: drawn ? 'hidden' : 'visible' }}>
                  {strings.signatureDrawHint}
                </p>
                <div className="pad-tools" style={{ visibility: drawn ? 'visible' : 'hidden' }}>
                  <button
                    type="button"
                    className="signature-undo"
                    aria-label={strings.signatureUndo}
                    tabIndex={drawn ? 0 : -1}
                    onClick={undoStroke}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 14 4 9l5-5" />
                      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                    </svg>
                    {strings.signatureUndo}
                  </button>
                  <button
                    type="button"
                    className="signature-undo signature-smooth"
                    aria-label={strings.signatureSmooth}
                    aria-pressed={smooth}
                    tabIndex={drawn ? 0 : -1}
                    onClick={() => {
                      smoothOn.current = !smoothOn.current;
                      setSmooth(smoothOn.current);
                      redraw();
                    }}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M3 15c3-6 5-6 7-3s4 3 6-1 3-3 5-1" />
                    </svg>
                    {strings.signatureSmooth}
                  </button>
                </div>
              </div>
              {(['blue', 'black'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className="ink-swatch"
                  aria-pressed={ink === k}
                  aria-label={k === 'blue' ? strings.inkBlue : strings.inkBlack}
                  style={{ background: INKS[k] }}
                  onClick={() => {
                    setInk(k);
                    redraw(k); // the whole signature in the one ink
                  }}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="signature-scan">
            {photo && frame ? (
              <>
                <p className="sheet-option-hint">
                  {failed ? strings.signatureNotFound : stamp ? strings.stampOwnCropHint : strings.signatureCropHint}
                </p>
                <SignatureCrop src={photo.url} width={photo.w} height={photo.h} frame={frame} onChange={setFrame} />
              </>
            ) : scanned ? (
              <img className="signature-result" src={scanned.src} alt={strings.signature} />
            ) : (
              <p className="sheet-option-hint">
                {failed ? strings.signatureNotFound : stamp ? strings.stampOwnHint : strings.signatureScanHint}
              </p>
            )}
            <div className="signature-scan-actions">
              {scanned && (
                <button type="button" className="btn" onClick={recrop}>
                  {strings.signatureRecrop}
                </button>
              )}
              <button type="button" className="btn btn-camera" onClick={() => photoInput.current?.click()}>
                {scanned || photo ? strings.cropRetake : strings.takePhoto}
              </button>
            </div>
            <input
              ref={photoInput}
              className="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void onPhoto(f);
              }}
            />
          </div>
        )}
        {!stamp && (
          <button type="button" className="signature-valid-ask" onClick={() => setHelp(true)}>
            {strings.signatureValidAsk}
          </button>
        )}
        {help && <SignatureHelp onClose={() => setHelp(false)} />}
        <div className="sheet-actions">
          {mode === 'draw' ? (
            <button type="button" className="btn" disabled={!drawn} onClick={clear}>
              {strings.signatureClear}
            </button>
          ) : (
            <button type="button" className="btn" onClick={onClose}>
              {strings.cancel}
            </button>
          )}
          {mode === 'scan' && photo ? (
            <button type="button" className="btn btn-primary" onClick={applyCrop}>
              {strings.signatureCrop}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={mode === 'draw' ? !drawn : !scanned} onClick={save}>
              {stamp ? strings.stampOwnSave : kind === 'initials' ? strings.initialsSave : strings.signatureSave}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
