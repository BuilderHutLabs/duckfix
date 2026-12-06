import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canAnimate, motionOk } from './motion';
import { useAppStore } from './store';
import { strings } from './strings';
import { useBackLayer } from './backStack';
import { isWeakDevice, nextLookDelay } from './device';
import { useReceiptGuide } from './receiptGuide';
import { composePhotos, grabGray, type Box } from '../scan/photoStitch';
import { placePhotos, type StitchPhoto } from '../scan/stitch';
import { prepare } from '../scan/track';
import { storageKey } from '../config';
import { analyzeFrame } from '../scan/liveFrame';
import { createOutline, createSteady, quadToView, type LiveState } from '../scan/liveScan';
import type { Pt } from '../scan/quad';

/**
 * One photo picked anywhere (Android offers the camera in every file chooser) goes through the crop
 * screen; PDFs and several files at once are added as they are.
 */
export function isSinglePhoto(files: File[]): boolean {
  return files.length === 1 && (files[0].type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(files[0].name));
}

/** The one hidden camera input of the app (the phone's own camera app); the fallback of the built-in camera. */
let cameraInput: HTMLInputElement | null = null;

/** Built-in camera open or not; a tiny store so any button can open it. */
let liveOpen = false;
const listeners = new Set<() => void>();
function setLiveOpen(v: boolean) {
  liveOpen = v;
  listeners.forEach((l) => l());
}

/** The browser can show the camera inside the app (needs https and a camera API). */
export function hasLiveCamera(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    (typeof window === 'undefined' || window.isSecureContext !== false)
  );
}

/**
 * Opens the camera. Call it straight from a tap. Inside the app when the browser can (the page is not
 * left, so Android does not close it to free memory for the camera app); else the phone's camera.
 */
/** A mode the next opening starts in ("Kopia dowodu" opens straight in "Dowód"). */
let startMode: CameraMode | null = null;

export function openCamera(mode?: 'card'): void {
  startMode = mode === 'card' ? 'card' : null; // (a click handler may pass its event here)
  if (hasLiveCamera()) setLiveOpen(true);
  else cameraInput?.click();
}

/** Opens the phone's own camera app (or a file chooser on a computer). */
function openPhoneCamera(): void {
  cameraInput?.click();
}

export function CameraInput() {
  const { setScanPhoto, setScanPhotos } = useAppStore();
  const ref = useRef<HTMLInputElement>(null);
  const open = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => liveOpen,
  );
  useEffect(() => {
    cameraInput = ref.current;
    return () => {
      if (cameraInput === ref.current) cameraInput = null;
      liveOpen = false; // a new app starts with the camera off
    };
  }, []);
  return (
    <>
      <input
        ref={ref}
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // the same photo name may come again
          if (file) setScanPhoto(file);
        }}
      />
      {open && (
        <LiveCamera
          onClose={() => setLiveOpen(false)}
          onDone={(files, cardFiles) => {
            setLiveOpen(false);
            setScanPhotos(files, null, cardFiles);
          }}
          onPhoneCamera={() => {
            setLiveOpen(false);
            openPhoneCamera();
          }}
        />
      )}
    </>
  );
}

/** Asked size of the camera picture: as sharp as the camera gives, for readable text. */
const VIDEO = { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } } as const;
/** A weak phone: a lighter live picture (about 2 MP, still sharp enough for a page). */
const VIDEO_WEAK = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } as const;

type TorchTrack = Omit<MediaStreamTrack, 'getCapabilities'> & { getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean } };

const AUTO_KEY = storageKey('duckfix-auto-shot');
/** How often the live picture is searched for the sheet (longer on a slow phone, see nextLookDelay). */
const LOOK_MS = 200;
/** A weak phone looks at a smaller copy of the picture. */
const LIVE_SIDE_WEAK = 200;
/** Below this mean brightness (0–255) the picture is too dark for a good scan. */
const DARK = 55;

/** Auto: outline + picture by itself; Ręcznie: just the shutter; Dowód: front and back of a card, one page. */
type CameraMode = 'auto' | 'manual' | 'card' | 'receipt';
const MODES: Array<[CameraMode, () => string]> = [
  ['auto', () => strings.modeAuto],
  ['manual', () => strings.modeManual],
  ['card', () => strings.modeCard],
  ['receipt', () => strings.modeReceipt],
];

function loadMode(): CameraMode {
  try {
    const v = localStorage.getItem(AUTO_KEY);
    return v === '0' ? 'manual' : 'auto';
  } catch {
    return 'auto';
  }
}
function saveMode(m: CameraMode): void {
  if (m === 'card' || m === 'receipt') return; // "Dowód" and "Paragon" are for this once; the next scan starts as before
  try {
    localStorage.setItem(AUTO_KEY, m === 'manual' ? '0' : '1');
  } catch {
    /* private mode */
  }
}
/** "Dowód" finishes by itself after the back: a moment later, so the flash is seen. */
const CARD_DONE_MS = 450;

function hintFor(state: LiveState, light: number): string {
  if (light < DARK && state !== 'hold' && state !== 'ready') return strings.hintDark;
  return { none: strings.hintFind, far: strings.hintCloser, hold: strings.hintHold, done: strings.hintNext, ready: '' }[state];
}

let shotNo = 0;

type P = { x: number; y: number };
/** Four corner marks of the found sheet (SVG paths): a short stroke along each edge from every corner. */
export function cornerMarks(pts: P[]): string[] {
  return pts.map((c, i) => {
    const prev = pts[(i + 3) % 4];
    const next = pts[(i + 1) % 4];
    const along = (to: P) => {
      const dx = to.x - c.x;
      const dy = to.y - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const k = Math.min(30, len * 0.22) / len;
      return { x: c.x + dx * k, y: c.y + dy * k };
    };
    const a = along(prev);
    const b = along(next);
    return `M${a.x.toFixed(1)},${a.y.toFixed(1)} L${c.x.toFixed(1)},${c.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  });
}
/** Each photo of the camera row its own number (taking one out finds it by that). */
let shotIds = 0;

/** A photo of the camera row: its small picture now, its full-size file when written. */
interface Shot {
  id: number;
  url: string;
  card: boolean;
  /** A part of a long receipt ("Paragon"), with its small grey copy for putting the parts together. */
  receipt?: StitchPhoto;
  file: Promise<File | null>;
  saved: boolean;
}

/** "Paragon": how much of the last part shows at the top (the overlap aimed at). */
const GHOST = 0.3;

/** Where the live picture is drawn in the camera (object-fit: contain). */
function videoBox(v: HTMLVideoElement | null): { left: number; top: number; width: number; height: number } | null {
  if (!v || !v.videoWidth || !v.clientWidth) return null;
  const k = Math.min(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
  const width = v.videoWidth * k;
  const height = v.videoHeight * k;
  return { left: (v.clientWidth - width) / 2, top: (v.clientHeight - height) / 2, width, height };
}

/** "Paragon": a small grey copy of a part, for matching it with the next part and putting them together. */
function stitchCopy(frame: HTMLCanvasElement): StitchPhoto | undefined {
  try {
    const g = grabGray(frame, document.createElement('canvas'), isWeakDevice() ? 160 : 240);
    return g ? { gray: g.gray, w: g.w, h: g.h, pic: prepare(g.gray, g.w, g.h) } : undefined;
  } catch {
    return undefined;
  }
}

/** A small picture of the frame for the counter, made at once (empty where the canvas cannot). */
function thumbnail(frame: HTMLCanvasElement): string {
  try {
    const w = 160;
    const t = document.createElement('canvas');
    t.width = w;
    t.height = Math.max(1, Math.round((frame.height / frame.width) * w));
    const ctx = t.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(frame, 0, 0, t.width, t.height);
    const url = t.toDataURL('image/jpeg', 0.7);
    t.width = 0;
    return url?.startsWith('data:image') ? url : '';
  } catch {
    return '';
  }
}

/** Photos taken in "Ręcznie": the crop screen starts from the whole photo, without looking for the sheet. */
export const takenByHand = new WeakSet<File>();

/**
 * "Paragon" put together from parts: where the receipt was found in it (shares of the width and
 * height). The crop screen starts its frame there; the table kept around it is there to frame by hand.
 */
export const receiptPaper = new WeakMap<File, Box>();

/** How much of the way to the newest outline the drawn one moves each frame (it glides, not jumps). */
const GLIDE = 0.32;

/**
 * The outline as drawn: it follows the newest corners found (a few times a second) smoothly, frame by
 * frame, so it seems to stick to the sheet. A new outline (or less motion asked) is drawn at once.
 */
function useGlidePoints(target: Pt[] | null): Pt[] | null {
  const [shown, setShown] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    const from = cur.current;
    if (!target || !from || from.length !== target.length || !motionOk()) {
      cur.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    const step = () => {
      const now = cur.current!;
      let far = 0;
      const next = now.map((p, i) => {
        const q = target[i];
        far = Math.max(far, Math.abs(q.x - p.x), Math.abs(q.y - p.y));
        return { x: p.x + (q.x - p.x) * GLIDE, y: p.y + (q.y - p.y) * GLIDE };
      });
      const done = far < 0.6;
      cur.current = done ? target : next;
      setShown(cur.current);
      if (!done) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

/** The box around an outline (where a photo just taken flies from), or null. */
function boxOf(pts: Pt[] | null): DOMRect | null {
  if (!pts?.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return new DOMRect(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
}

/**
 * Full-screen camera inside the app. The sheet is outlined live; with "Auto" the picture is taken by
 * itself once the phone is held still. Pages are collected in a row and go to the crop screen on "Gotowe".
 */
export function LiveCamera({
  onClose,
  onDone,
  onPhoneCamera,
}: {
  onClose(): void;
  /** `cardFiles`: the photos that are the front and back of a card (one page together). */
  onDone(files: File[], cardFiles?: File[]): void;
  onPhoneCamera(): void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting');
  const [torch, setTorch] = useState<boolean | null>(null);
  /**
   * Photos taken so far. Each counts at the flash, with a small picture; the full-size file is written
   * in the background ("Gotowe" waits for it).
   */
  const [shots, setShots] = useState<Shot[]>([]);
  /** The photos of the series are shown (a tap on the counter); a bad one can be taken out. */
  const [reviewing, setReviewing] = useState(false);
  useBackLayer(reviewing, () => setReviewing(false));
  const removeShot = (id: number) => {
    taken.current = taken.current.filter((x) => x.id !== id);
    setShots((list) => {
      const rest = list.filter((x) => x.id !== id);
      if (!rest.length) setReviewing(false);
      return rest;
    });
  };
  /** "Gotowe" pressed: waiting for the last photos to be written. */
  const [finishing, setFinishing] = useState(false);
  const finishingRef = useRef(false);
  /** The same photos, kept at once (the state shows them on the next render). */
  const taken = useRef<Shot[]>([]);
  /** Photos taken in "Dowód" (the card's sides); earlier ordinary photos are not counted. */
  const cardShots = shots.filter((s) => s.card).length;
  const modeRef = useRef<CameraMode>('auto');
  const [mode, setMode] = useState<CameraMode>(() => {
    const m = startMode ?? loadMode();
    startMode = null;
    return m;
  });
  const auto = mode !== 'manual';
  const [live, setLive] = useState<{ pts: Pt[] | null; state: LiveState; progress: number; hint: string }>({
    pts: null,
    state: 'none',
    progress: 0,
    hint: '',
  });
  const [flash, setFlash] = useState(0);
  /** The outline as drawn now, and where the last photo was taken from (it flies into the corner). */
  const ptsRef = useRef<Pt[] | null>(null);
  const flyFrom = useRef<DOMRect | null>(null);
  /** What the live look saw last ("hold": the sheet is in frame, the outline filling up). */
  const liveRef = useRef<LiveState>('none');
  const busy = useRef(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  modeRef.current = mode;

  useEffect(() => {
    let alive = true;
    void navigator.mediaDevices
      .getUserMedia({ video: isWeakDevice() ? VIDEO_WEAK : VIDEO, audio: false })
      .then((s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const v = video.current;
        if (v) {
          v.srcObject = s;
          void v.play?.()?.catch?.(() => {});
        }
        const track = s.getVideoTracks()[0] as unknown as TorchTrack | undefined;
        if (track?.getCapabilities?.().torch) setTorch(false);
        setState('ready');
      })
      .catch(() => alive && setState('failed'));
    return () => {
      alive = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, []);

  const shoot = (byItself = false) => {
    const v = video.current;
    if (!v || busy.current || !v.videoWidth) return;
    busy.current = true;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      busy.current = false;
      return;
    }
    ctx.drawImage(v, 0, 0);
    flyFrom.current = boxOf(ptsRef.current);
    setFlash((f) => f + 1);
    if (byItself) navigator.vibrate?.(40);
    const byHand = !autoRef.current;
    // counted at once with a small picture; the full-size file follows
    const file = new Promise<File | null>((resolve) =>
      canvas.toBlob(
        (blob) => {
          canvas.width = 0; // free the picture memory at once (iOS)
          busy.current = false;
          if (!blob) return resolve(null);
          const f = new File([blob], `zdjecie-${Date.now()}-${++shotNo}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
          if (byHand) takenByHand.add(f);
          resolve(f);
        },
        'image/jpeg',
        0.92,
      ),
    );
    const shot: Shot = {
      id: ++shotIds,
      url: thumbnail(canvas),
      card: modeRef.current === 'card',
      receipt: modeRef.current === 'receipt' ? stitchCopy(canvas) : undefined,
      file,
      saved: false,
    };
    taken.current = [...taken.current, shot];
    void file.then(() => setShots((list) => list.map((x) => (x.id === shot.id ? { ...x, saved: true } : x))));
    setShots((list) => [...list, shot]);
  };

  /**
   * "Gotowe": with the sheet held in frame (the outline filling up) that page is taken first; then,
   * once every photo is written, on to the crop screen.
   */
  const finish = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setFinishing(true);
    if (autoRef.current && modeRef.current !== 'receipt' && liveRef.current === 'hold' && !busy.current) shootRef.current();
    const list = taken.current;
    const files = await Promise.all(list.map((x) => x.file));
    let kept = list
      .map((x, i) => ({ card: x.card, receipt: x.receipt, file: files[i] }))
      .filter((x): x is { card: boolean; receipt: StitchPhoto | undefined; file: File } => !!x.file);
    // "Paragon": its parts become one photo, where the first part was
    const parts = kept.filter((x) => x.receipt);
    if (parts.length > 1) {
      setJoining(true);
      try {
        const { placed, cuts, agree } = placePhotos(parts.map((x) => x.receipt!));
        if (agree.some((a) => a < 0.65)) throw new Error('parts do not match'); // better separate photos than a wrong receipt
        const { blob, paper } = await composePhotos(
          parts.map((x) => x.file),
          placed,
          cuts,
        );
        const whole = new File([blob], `paragon-${Date.now()}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
        takenByHand.add(whole); // no sheet to look for: the frame starts on the receipt found (or the whole picture)
        if (paper) receiptPaper.set(whole, paper);
        const at = kept.indexOf(parts[0]);
        kept = kept.filter((x) => !x.receipt);
        kept.splice(at, 0, { card: false, receipt: undefined, file: whole });
      } catch {
        // could not be put together: the parts stay separate photos
      }
    }
    onDone(
      kept.map((x) => x.file),
      kept.filter((x) => x.card).map((x) => x.file),
    );
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const shootRef = useRef(shoot);
  shootRef.current = shoot;

  /** "Paragon": the last part taken (the next one is matched against it). */
  const lastPart = [...shots].reverse().find((x) => x.receipt)?.receipt ?? null;
  const lastPartUrl = [...shots].reverse().find((x) => x.receipt)?.url ?? '';
  const [joining, setJoining] = useState(false);
  const guide = useReceiptGuide(video, lastPart, state === 'ready' && mode === 'receipt' && !finishing, () => {
    if (!busy.current && !finishingRef.current) shootRef.current(true);
  });

  // look for the sheet a few times a second: outline, hint, and the picture taken by itself when still
  useEffect(() => {
    if (state !== 'ready' || !auto || mode === 'receipt') {
      setLive({ pts: null, state: 'none', progress: 0, hint: '' });
      return;
    }
    const steady = createSteady();
    const outline = createOutline();
    const look = document.createElement('canvas');
    const side = isWeakDevice() ? LIVE_SIDE_WEAK : undefined;
    let t: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    // one look, then a pause that grows on a slow phone (the picture stays smooth)
    const next = (ms: number) => {
      if (alive) t = setTimeout(tick, nextLookDelay(ms));
    };
    const tick = () => {
      const v = video.current;
      if (!v) return next(0);
      const t0 = performance.now();
      let r: ReturnType<typeof analyzeFrame> = null;
      try {
        r = analyzeFrame(v, look, side);
      } catch {
        return next(0);
      }
      next(performance.now() - t0);
      if (!r) return;
      const st = steady.push(r.quad, r.width, r.height, performance.now());
      const shown = outline.push(r.quad, r.width, r.height);
      liveRef.current = st.state;
      setLive({
        pts: shown ? quadToView(shown, r.width, r.height, v.clientWidth, v.clientHeight) : null,
        state: st.state,
        progress: st.progress,
        hint: hintFor(st.state, r.light),
      });
      if (st.state === 'ready' && !busy.current && !finishingRef.current) {
        steady.fired();
        shootRef.current(true);
      }
    };
    t = setTimeout(tick, LOOK_MS);
    return () => {
      alive = false;
      clearTimeout(t);
      look.width = 0;
    };
  }, [state, auto, mode]);

  // "Dowód": after the front and the back, straight on to the crop screen
  useEffect(() => {
    if (mode !== 'card' || cardShots < 2) return;
    const t = setTimeout(() => void finishRef.current(), CARD_DONE_MS);
    return () => clearTimeout(t);
  }, [mode, cardShots]);

  const toggleTorch = () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    const on = !torch;
    void track
      .applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => setTorch(on))
      .catch(() => setTorch(null));
  };

  const close = () => {
    if (shots.length && !window.confirm(strings.cameraDiscard(shots.length))) return false;
    onClose();
    return true;
  };
  useBackLayer(true, close); // the phone's Back closes the camera (asking first when photos would be lost)

  const last = shots.at(-1);
  const pts = useGlidePoints(live.pts);
  ptsRef.current = pts;
  // a photo just taken shrinks from the sheet on the screen into the small picture in the corner
  const shotCount = useRef(shots.length);
  useLayoutEffect(() => {
    const more = shots.length > shotCount.current;
    shotCount.current = shots.length;
    const el = document.querySelector<HTMLElement>('.live-camera-thumb');
    if (!more || !canAnimate(el)) return;
    const to = el.getBoundingClientRect();
    if (!to.width) return;
    const from =
      flyFrom.current ??
      new DOMRect(window.innerWidth * 0.15, window.innerHeight * 0.18, window.innerWidth * 0.7, window.innerHeight * 0.5);
    flyFrom.current = null;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    el.style.animation = 'none';
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.95 },
        { transform: `translate(${dx * 0.2}px, ${dy * 0.2 - 30}px) scale(${1 + (sx - 1) * 0.15}, ${1 + (sy - 1) * 0.15})`, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots.length]);
  const counting = live.state === 'hold' || live.state === 'ready';
  const receipt = mode === 'receipt';
  const hint = receipt ? guide.hint : live.hint;
  const receiptParts = shots.filter((x) => x.receipt).length;
  const ghost = receipt && lastPartUrl ? videoBox(video.current) : null;

  return (
    <div className="live-camera" role="dialog" aria-modal="true" aria-label={strings.cameraTitle}>
      <video ref={video} className="live-camera-video" playsInline muted autoPlay />
      {pts && state === 'ready' && (
        <svg className={`live-camera-outline ${live.state}`} aria-hidden="true">
          <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />
          {cornerMarks(pts).map((d, i) => (
            <path key={i} className="live-camera-corner" d={d} />
          ))}
        </svg>
      )}
      {receipt && lastPartUrl && state === 'ready' && ghost && (
        // the bottom of the last part, see-through at the top of the picture: lay it over the receipt
        <div
          className="receipt-ghost"
          style={{ left: ghost.left, top: ghost.top, width: ghost.width, height: ghost.height * GHOST }}
          aria-hidden="true"
        >
          <img src={lastPartUrl} alt="" style={{ width: ghost.width, height: ghost.height, top: -ghost.height * (1 - GHOST) }} />
        </div>
      )}
      {flash > 0 && <div className="live-camera-flash" key={flash} aria-hidden="true" />}
      {state === 'starting' && <p className="live-camera-msg">{strings.cameraStarting}</p>}
      {state === 'failed' && (
        <div className="live-camera-msg">
          <p>{strings.cameraFailed}</p>
          <button type="button" className="btn btn-primary" onClick={onPhoneCamera}>
            {strings.cameraPhone}
          </button>
        </div>
      )}
      <div className="live-camera-top">
        <button type="button" className="live-camera-btn" aria-label={strings.close} onClick={close}>
          ✕
        </button>
        {state === 'ready' && hint && (
          <p
            className={`live-camera-hint${counting || (receipt && guide.state === 'ok') ? ' counting' : ''}${receipt && guide.warn ? ' warn' : ''}`}
            role="status"
          >
            <span className="live-camera-hint-dot" aria-hidden="true" />
            {hint}
          </p>
        )}
        <div className="live-camera-tools">
          {torch !== null && (
            <button type="button" className="live-camera-btn" aria-label={strings.cameraTorch} aria-pressed={torch} onClick={toggleTorch}>
              ⚡
            </button>
          )}
        </div>
      </div>
      {mode === 'card' && cardShots < 2 && <p className="live-camera-step">{cardShots === 0 ? strings.cardFront : strings.cardBack}</p>}
      {receipt && receiptParts > 0 && <p className="live-camera-step">{strings.receiptParts(receiptParts)}</p>}
      {reviewing && (
        <div className="shots-review" role="dialog" aria-modal="true" aria-label={strings.shotsTitle(shots.length)}>
          <div className="shots-review-top">
            <button
              type="button"
              className="live-camera-btn shots-review-back"
              aria-label={strings.shotsBack}
              onClick={() => setReviewing(false)}
            >
              ‹
            </button>
            <h2>{strings.shotsTitle(shots.length)}</h2>
          </div>
          <div className="shots-grid">
            {shots.map((x, i) => (
              <div key={x.id} className={`shot-tile${x.saved ? '' : ' saving'}`}>
                {x.url ? <img src={x.url} alt="" /> : <span className="shot-blank" />}
                <span className="shot-no">{i + 1}</span>
                <button type="button" className="shot-remove" aria-label={strings.shotRemove(i + 1)} onClick={() => removeShot(x.id)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
          <p className="shots-hint">{strings.shotsHint}</p>
        </div>
      )}
      <div className="live-camera-panel">
        <div className="live-camera-modes" role="group">
          {MODES.map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                saveMode(m);
              }}
            >
              {label()}
            </button>
          ))}
        </div>
        <div className="live-camera-bottom">
          {last ? (
            <button
              type="button"
              className={`live-camera-thumb${last.saved ? '' : ' saving'}`}
              key={shots.length}
              aria-label={strings.shotsReview(shots.length)}
              onClick={() => setReviewing(true)}
            >
              {last.url ? <img src={last.url} alt="" /> : null}
              <span className="live-camera-count">{shots.length}</span>
            </button>
          ) : (
            <button type="button" className="live-camera-side" onClick={onPhoneCamera}>
              {strings.cameraPhone}
            </button>
          )}
          <button
            type="button"
            className="live-camera-shutter"
            aria-label={strings.cameraShoot}
            disabled={state !== 'ready'}
            onClick={() => shoot()}
          >
            {/* the ring fills while the sheet is held still (the picture is then taken by itself) */}
            {(counting || (receipt && guide.state === 'ok')) && (
              <span
                className="live-camera-progress"
                style={{ ['--p' as string]: receipt ? guide.progress : live.progress }}
                aria-hidden="true"
              />
            )}
          </button>
          {shots.length ? (
            <button type="button" className="live-camera-done" disabled={finishing} onClick={() => void finish()}>
              {joining ? strings.receiptJoining : finishing ? strings.cameraSaving : strings.cameraDone(shots.length)}
            </button>
          ) : (
            <span className="live-camera-side" aria-hidden="true" />
          )}
        </div>
      </div>
    </div>
  );
}
