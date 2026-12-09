import type { PageFlag, Rotation } from '../model/document';
import type { OrientationResult } from './detector';

export interface PolicyThresholds {
  minConfidence: number;
  minInk: number;
}

/**
 * Content ink (see `contentInk`) below this is a blank page (offered for removal, never removed
 * automatically). On a page analysed at 2000 px a lone page number stays below it; one short line
 * (a reference number, a footer, a signature) is above it.
 */
export const BLANK_INK = 0.0002;
/** Darkest grey counted as ink on a blank check: scanner noise on white paper stays out. */
export const BLANK_MAX_THRESHOLD = 160;

export const DEFAULT_THRESHOLDS: PolicyThresholds = { minConfidence: 2.0, minInk: 0.01 };

export interface OrientationDecision {
  rotation: Rotation;
  flags: PageFlag[];
  needsVerify: boolean;
}

/**
 * - Too little ink: nothing to trust, leave the page as is and flag 'low-text'.
 * - Low OSD confidence: keep the proposed rotation but flag it and request verification.
 */
export function decideOrientation(r: OrientationResult, ink: number, t: PolicyThresholds = DEFAULT_THRESHOLDS): OrientationDecision {
  if (ink < t.minInk) return { rotation: 0, flags: ['low-text'], needsVerify: false };
  if (r.confidence < t.minConfidence) {
    return { rotation: r.rotation, flags: ['check-orientation'], needsVerify: true };
  }
  return { rotation: r.rotation, flags: [], needsVerify: false };
}
