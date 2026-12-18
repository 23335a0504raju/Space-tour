import * as THREE from 'three';
import type { ShotState } from '../camera/shots.ts';
import { createShotState } from '../camera/shots.ts';
import { dwell } from './resolver.ts';
import type { DwellOptions } from './resolver.ts';

/**
 * Even pace (2026-12-18; Raju: "one scroll moves several times", "it gets stuck"). Measured with
 * a real wheel, the camera turned 150–700° in one wheel notch in a few places (SC07's look back,
 * SC09b's pass, SC10's look back) while elsewhere it barely moved. Those turns were authored over
 * too little scroll. Rather than re-time every shot by hand, each chapter's scroll is warped so the
 * camera never turns faster than `CAP` per screen where it can help it: the fast stretches are given
 * more scroll, the slow ones a little less. Only the mapping scroll → story time changes; the
 * picture at any story time is untouched. Rest points (cards) and the chapter's two ends stay
 * exactly where they were, so cards and chapter joins are unaffected.
 *
 * A pure function of the chapter's meta and its shot, built once per chapter: the reverse-scroll
 * guarantee holds.
 */
export const PACE = {
  /** Turn the warp aims to keep under (degrees per screen of scroll; ~30° per wheel notch). */
  cap: 300,
  /** At most this much faster may a slow stretch become to make room (keeps cruises calm). */
  maxSqueeze: 1.3,
  /** Samples per chapter. */
  samples: 2048,
  /** Smoothing of the turn rate (screens, each side), so the warp's speed changes gently. */
  smooth: 0.06,
} as const;

export interface PaceInput {
  readonly id: string;
  readonly screens: number;
  readonly restPoints: readonly number[];
  readonly dwell?: DwellOptions | undefined;
  readonly shot: (t: number, out: ShotState) => void;
}

interface Segment {
  /** old local scroll at each sample (exact anchors at both ends) */
  readonly s: Float64Array;
  /** new local scroll at each sample (the same anchors at both ends) */
  readonly u: Float64Array;
}
interface Warp {
  readonly segments: readonly Segment[];
}

const warps = new Map<string, Warp>();

const dirScratch = new THREE.Vector3();
function lookDir(p: PaceInput, s: number, state: ShotState, out: THREE.Vector3): THREE.Vector3 {
  p.shot(dwell(s, p.restPoints, p.dwell), state);
  return out.copy(state.target).sub(state.position).normalize();
}

function build(p: PaceInput): Warp {
  const state = createShotState();
  const prev = new THREE.Vector3();
  // segments between anchors (0, the rest points, 1) keep their length
  const anchors = [0, ...[...p.restPoints].sort((x, y) => x - y), 1].filter(
    (x, i, all) => x >= 0 && x <= 1 && (i === 0 || x > (all[i - 1] ?? 0)),
  );
  const segments: Segment[] = [];
  for (let k = 0; k < anchors.length - 1; k += 1) {
    const a = anchors[k] ?? 0;
    const b = anchors[k + 1] ?? 1;
    const m = Math.max(16, Math.round((b - a) * PACE.samples));
    const s = new Float64Array(m + 1);
    for (let j = 0; j <= m; j += 1) s[j] = a + ((b - a) * j) / m;
    // turn per screen over each sample step
    const ds = ((b - a) * p.screens) / m;
    const rate = new Float64Array(m);
    lookDir(p, a, state, prev);
    for (let j = 0; j < m; j += 1) {
      lookDir(p, s[j + 1] ?? b, state, dirScratch);
      const ang = prev.angleTo(dirScratch);
      rate[j] = Number.isFinite(ang) ? (ang * 180) / Math.PI / ds : 0;
      prev.copy(dirScratch);
    }
    // smoothed (box over ±smooth screens), then how far over the cap
    const half = Math.max(1, Math.round(PACE.smooth / ds));
    const cum = new Float64Array(m + 1);
    for (let j = 0; j < m; j += 1) cum[j + 1] = (cum[j] ?? 0) + (rate[j] ?? 0);
    const over = new Float64Array(m);
    let sumOver = 0;
    for (let j = 0; j < m; j += 1) {
      const lo = Math.max(0, j - half);
      const hi = Math.min(m, j + half + 1);
      const r = ((cum[hi] ?? 0) - (cum[lo] ?? 0)) / (hi - lo);
      over[j] = Math.max(0, r / PACE.cap - 1);
      sumOver += over[j] ?? 0;
    }
    // density 1 + α·over, α chosen so the calm parts speed up by at most maxSqueeze
    const alpha = sumOver > 0 ? Math.min(1, ((PACE.maxSqueeze - 1) * m) / sumOver) : 0;
    let total = 0;
    for (let j = 0; j < m; j += 1) total += 1 + alpha * (over[j] ?? 0);
    const u = new Float64Array(m + 1);
    let acc = 0;
    for (let j = 0; j <= m; j += 1) {
      u[j] = j === m ? b : a + ((b - a) * acc) / total;
      if (j < m) acc += 1 + alpha * (over[j] ?? 0);
    }
    u[0] = a;
    segments.push({ s, u });
  }
  return { segments };
}

/** The chapter's warp, built on first use. */
function warpOf(p: PaceInput): Warp {
  let w = warps.get(p.id);
  if (!w) {
    w = build(p);
    warps.set(p.id, w);
  }
  return w;
}

/** Old local scroll for a new one (the warp's inverse, linear between samples). */
export function paced(p: PaceInput, localT: number): number {
  const x = Math.min(1, Math.max(0, localT));
  const { segments } = warpOf(p);
  const seg =
    segments.find((g) => x <= (g.u[g.u.length - 1] ?? 1)) ?? segments[segments.length - 1];
  if (!seg) return x;
  const { s, u } = seg;
  let lo = 0;
  let hi = u.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((u[mid] ?? 0) <= x) lo = mid;
    else hi = mid;
  }
  const a = u[lo] ?? 0;
  const b = u[hi] ?? 1;
  const f = b > a ? (x - a) / (b - a) : 0;
  return (s[lo] ?? 0) + ((s[hi] ?? 0) - (s[lo] ?? 0)) * Math.min(1, Math.max(0, f));
}

/** Story time for a chapter's local scroll: the even-pace warp, then the cards' dwell. */
export function storyTime(p: PaceInput, localT: number): number {
  return dwell(paced(p, localT), p.restPoints, p.dwell);
}

/** For tests: forget built warps. */
export function resetPace(): void {
  warps.clear();
}
