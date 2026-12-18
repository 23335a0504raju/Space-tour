import * as THREE from 'three';
import type { ShotState } from '../camera/shots.ts';
import { createShotState } from '../camera/shots.ts';
import { dwell } from './resolver.ts';
import type { DwellOptions } from './resolver.ts';

/**
 * Even pace (2026-12-18; Raju: "one scroll moves several times", "it gets stuck", "it moves like a
 * bike: start, stop, start, stop"). Measured, the camera's speed per screen of scroll swung 15× in
 * places (the walk to the lift) and stopped dead for three notches in others (the room's card), and
 * it turned 150–700° in one notch elsewhere (SC07, SC09b, SC10). The keyed paths ease into each key
 * and the cards' dwell slows the story further, so an even scroll gave an uneven picture.
 *
 * Each chapter's scroll is warped so each stretch of scroll shows about the same amount of camera
 * motion (its move and its turn, each measured against the chapter's own average): stretches where
 * the camera crawls take less scroll, surges and whips take more. Bounded both ways (`fastest`,
 * `slowest`), so a still camera over an animated moment is not rushed past, and a cut does not eat
 * the scroll. Only the mapping scroll → story time changes; the picture at any story time is
 * untouched. Rest points (cards) and the chapter's two ends stay exactly where they were.
 *
 * A pure function of the chapter's meta and its shot, built once per chapter: the reverse-scroll
 * guarantee holds.
 */
export const PACE = {
  /** The story may run at most this much faster than the stretch's average where little moves
   *  (a chapter may lower it: PaceInput.fastest). */
  fastest: 1.5,
  /** ...and at most this much slower where the camera surges or whips. */
  slowest: 3,
  /** Samples per chapter. */
  samples: 2048,
  /** Smoothing of the motion measure (screens, each side), so the warp's speed changes gently. */
  smooth: 0.06,
} as const;

export interface PaceInput {
  readonly id: string;
  readonly screens: number;
  readonly restPoints: readonly number[];
  readonly dwell?: DwellOptions | undefined;
  readonly shot: (t: number, out: ShotState) => void;
  /** Overrides PACE.fastest for this chapter. */
  readonly fastest?: number | undefined;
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

function sampleCamera(
  p: PaceInput,
  s: number,
  state: ShotState,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
) {
  p.shot(dwell(s, p.restPoints, p.dwell), state);
  pos.copy(state.position);
  dir.copy(state.target).sub(state.position).normalize();
}

function build(p: PaceInput): Warp {
  const state = createShotState();
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  const prevDir = new THREE.Vector3();
  // segments between anchors (0, the rest points, 1) keep their length
  const anchors = [0, ...[...p.restPoints].sort((x, y) => x - y), 1].filter(
    (x, i, all) => x >= 0 && x <= 1 && (i === 0 || x > (all[i - 1] ?? 0)),
  );
  // pass 1: camera move and turn per screen at every sample step
  const raw: { s: Float64Array; move: Float64Array; turn: Float64Array; ds: number }[] = [];
  let moveSum = 0;
  let turnSum = 0;
  let count = 0;
  for (let k = 0; k < anchors.length - 1; k += 1) {
    const a = anchors[k] ?? 0;
    const b = anchors[k + 1] ?? 1;
    const m = Math.max(16, Math.round((b - a) * PACE.samples));
    const s = new Float64Array(m + 1);
    for (let j = 0; j <= m; j += 1) s[j] = j === m ? b : a + ((b - a) * j) / m;
    const ds = ((b - a) * p.screens) / m;
    const move = new Float64Array(m);
    const turn = new Float64Array(m);
    sampleCamera(p, a, state, prevPos, prevDir);
    for (let j = 0; j < m; j += 1) {
      sampleCamera(p, s[j + 1] ?? b, state, pos, dir);
      const ang = prevDir.angleTo(dir);
      move[j] = pos.distanceTo(prevPos) / ds;
      turn[j] = Number.isFinite(ang) ? ang / ds : 0;
      moveSum += move[j] ?? 0;
      turnSum += turn[j] ?? 0;
      prevPos.copy(pos);
      prevDir.copy(dir);
    }
    count += m;
    raw.push({ s, move, turn, ds });
  }
  const meanMove = moveSum / Math.max(1, count);
  const meanTurn = turnSum / Math.max(1, count);
  // a measure counts only if the camera really does it (rounding noise in a fixed look is not a turn)
  const useMove = meanMove > 1e-6;
  const useTurn = meanTurn > 1e-3; // radians per screen
  const parts = (useMove ? 1 : 0) + (useTurn ? 1 : 0);
  // pass 2: per segment, density ∝ smoothed motion, bounded, then the new scroll at each sample
  const fastest = p.fastest ?? PACE.fastest;
  const segments: Segment[] = raw.map(({ s, move, turn, ds }) => {
    const m = move.length;
    const a = s[0] ?? 0;
    const b = s[m] ?? 1;
    const v = new Float64Array(m);
    for (let j = 0; j < m; j += 1)
      v[j] = parts
        ? ((useMove ? (move[j] ?? 0) / meanMove : 0) + (useTurn ? (turn[j] ?? 0) / meanTurn : 0)) /
          parts
        : 1;
    const half = Math.max(1, Math.round(PACE.smooth / ds));
    const cum = new Float64Array(m + 1);
    for (let j = 0; j < m; j += 1) cum[j + 1] = (cum[j] ?? 0) + (v[j] ?? 0);
    const d = new Float64Array(m);
    for (let j = 0; j < m; j += 1) {
      const lo = Math.max(0, j - half);
      const hi = Math.min(m, j + half + 1);
      d[j] = ((cum[hi] ?? 0) - (cum[lo] ?? 0)) / (hi - lo);
    }
    // bound the story's speed against this stretch's average: where little moves the density is
    // raised to a floor c with c = mean / fastest (solved exactly), surges are capped at
    // slowest × mean; a few alternations settle both
    const smoothed = Float64Array.from(d);
    const meanOf = (x: Float64Array) => x.reduce((acc, y) => acc + y, 0) / m;
    if (meanOf(smoothed) <= 1e-12) d.fill(1);
    else
      for (let round = 0; round < 4; round += 1) {
        const cap = PACE.slowest * meanOf(d);
        for (let j = 0; j < m; j += 1) smoothed[j] = Math.min(smoothed[j] ?? 0, cap);
        let lo = 0;
        let hi = Math.max(...smoothed);
        for (let it = 0; it < 50; it += 1) {
          const c = (lo + hi) / 2;
          let sum = 0;
          for (let j = 0; j < m; j += 1) sum += Math.max(smoothed[j] ?? 0, c);
          if (sum / m / fastest > c) lo = c;
          else hi = c;
        }
        for (let j = 0; j < m; j += 1) d[j] = Math.max(smoothed[j] ?? 0, hi);
      }
    let total = 0;
    for (let j = 0; j < m; j += 1) total += d[j] ?? 0;
    const u = new Float64Array(m + 1);
    let acc = 0;
    for (let j = 0; j <= m; j += 1) {
      u[j] = j === m ? b : a + ((b - a) * acc) / total;
      if (j < m) acc += d[j] ?? 0;
    }
    u[0] = a;
    return { s, u };
  });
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
