import { useEffect, useRef, useState, type RefObject } from "react";
import { grabGray } from "../scan/photoStitch";
import type { StitchPhoto } from "../scan/stitch";
import { align, apply, invert, prepare, type Mat } from "../scan/track";
import { isWeakDevice } from "./device";
import { strings } from "./strings";

/** Width of the small frame the overlap is checked in (px); narrower on a slow phone. */
const GRAB_W = 240;
const GRAB_W_WEAK = 160;
/** Below this average light the picture is too dark to match. */
const DARK = 55;
/** How long the phone is held still on a good overlap before the photo is taken by itself (ms). */
const HOLD_MS = 700;
/** Movement between two looks still counted as held still (share of the height): less is a sharper photo. */
const STILL = 0.008;
/**
 * Where the new frame's top may lie in the last photo (share of its height): below MIN there is
 * too much overlap (move further down), above MAX too little (go back up a bit).
 */
const MIN_DOWN = 0.45;
const MAX_DOWN = 0.8;
/** Agreement below this is no match (the paper's edges alone give about 0.5). */
const MATCH = 0.65;

export type GuideState = "first" | "more" | "ok" | "back" | "lost" | "dark";

/** One look takes `ms`; the next comes after twice that, but at least 4 times a second. */
export function guideDelay(ms: number): number {
  return Math.round(Math.min(250, Math.max(100, ms * 2)));
}

/**
 * "Paragon" in the camera, photo by photo: while `enabled`, the live picture is matched with the
 * last photo of the receipt (`last`) a few times a second. It says whether to move further down or
 * back up; on a good overlap held still for a moment, `onSteady` takes the next photo.
 */
export function useReceiptGuide(
  video: RefObject<HTMLVideoElement>,
  last: StitchPhoto | null,
  enabled: boolean,
  onSteady: () => void,
) {
  const [state, setState] = useState<GuideState>("first");
  const [progress, setProgress] = useState(0);
  const steadyRef = useRef(onSteady);
  steadyRef.current = onSteady;

  useEffect(() => {
    if (!enabled) {
      setState("first");
      setProgress(0);
      return;
    }
    const canvas = document.createElement("canvas");
    const side = isWeakDevice() ? GRAB_W_WEAK : GRAB_W;
    let alive = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    // the last good match (where to start the next one), and since when the phone is still on a good overlap
    let m: Mat | null = null;
    let bad = 0;
    let prevDown = -1;
    let stillSince = 0;
    let fired = false;
    const look = () => {
      const v = video.current;
      if (!v) return;
      let g: ReturnType<typeof grabGray> = null;
      try {
        g = grabGray(v, canvas, side);
      } catch {
        return;
      }
      if (!g) return;
      if (g.light < DARK) {
        setState("dark");
        setProgress(0);
        return;
      }
      if (!last) {
        setState("first");
        setProgress(0);
        return;
      }
      const cur = prepare(g.gray, g.w, g.h);
      // the last photo's size may differ (a slower phone grabs smaller): match in its pixels
      const k = last.w / g.w;
      const init: Mat = m ?? [1, 0, 0, 0, 1, -0.6 * last.h];
      const r =
        last.w === g.w
          ? align(last.pic, cur, init, m ? 0.2 : 0.45)
          : { m: init, ncc: 0 };
      if (r.ncc < MATCH) {
        m = null;
        if (++bad >= 2) {
          setState("lost");
          setProgress(0);
        }
        stillSince = 0;
        return;
      }
      bad = 0;
      m = r.m;
      // how far down the last photo the live picture's top is (share of its height)
      const down =
        (apply(invert(r.m), 0, (-g.h * k) / 2).y + last.h / 2) / last.h;
      const now = performance.now();
      const still = prevDown >= 0 && Math.abs(down - prevDown) < STILL;
      prevDown = down;
      if (down < MIN_DOWN) {
        setState("more");
        stillSince = 0;
        setProgress(0);
        return;
      }
      if (down > MAX_DOWN) {
        setState("back");
        stillSince = 0;
        setProgress(0);
        return;
      }
      setState("ok");
      if (!still) {
        stillSince = now;
        setProgress(0);
        return;
      }
      if (!stillSince) stillSince = now;
      const p = Math.min(1, (now - stillSince) / HOLD_MS);
      setProgress(p);
      if (p >= 1 && !fired) {
        fired = true;
        steadyRef.current();
      }
    };
    const tick = () => {
      const t0 = performance.now();
      look();
      if (alive) t = setTimeout(tick, guideDelay(performance.now() - t0));
    };
    t = setTimeout(tick, 0);
    return () => {
      alive = false;
      clearTimeout(t);
      canvas.width = 0;
    };
    // a new last photo starts a new guide (and a new photo may be taken by itself again)
  }, [enabled, last, video]);

  const hint =
    state === "dark"
      ? strings.receiptDark
      : state === "first"
        ? strings.receiptFirst
        : state === "more"
          ? strings.receiptMore
          : state === "back"
            ? strings.receiptBack
            : state === "lost"
              ? strings.receiptLost
              : strings.receiptHold;
  return {
    state,
    progress,
    hint,
    warn: state === "back" || state === "lost" || state === "dark",
  };
}
