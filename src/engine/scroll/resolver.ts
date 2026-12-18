import type { AspectClass, ChapterMeta } from '../../chapters/types.ts';

/** Scroll-length multipliers per aspect class (SCROLL_EXPERIENCE_MAP.md: mobile ~10% shorter). */
export const ASPECT_SCALE: Record<AspectClass, number> = {
  portrait: 0.9,
  landscape: 1,
  ultrawide: 1,
};

export function classifyAspect(width: number, height: number): AspectClass {
  const ratio = width / Math.max(height, 1);
  if (ratio < 0.8) return 'portrait';
  if (ratio > 2) return 'ultrawide';
  return 'landscape';
}

export interface TrackSegment {
  readonly id: string;
  readonly index: number;
  /** Master progress where the chapter starts / ends, in [0, 1]. */
  readonly start: number;
  readonly end: number;
  readonly screens: number;
}

export interface Track {
  readonly segments: readonly TrackSegment[];
  readonly totalScreens: number;
}

export function buildTrack(chapters: readonly ChapterMeta[], aspect: AspectClass): Track {
  if (chapters.length === 0) throw new Error('buildTrack: no chapters');
  const scale = ASPECT_SCALE[aspect];
  const lengths = chapters.map((c) => {
    if (!(c.screens > 0)) throw new Error(`buildTrack: chapter ${c.id} has no length`);
    return c.screens * scale;
  });
  const totalScreens = lengths.reduce((a, b) => a + b, 0);
  let cursor = 0;
  const segments = chapters.map((c, index) => {
    const screens = lengths[index] ?? 0;
    const start = cursor / totalScreens;
    cursor += screens;
    const end = index === chapters.length - 1 ? 1 : cursor / totalScreens;
    return { id: c.id, index, start, end, screens };
  });
  return { segments, totalScreens };
}

export interface Resolved {
  readonly index: number;
  readonly id: string;
  /** Progress within the chapter, in [0, 1]. */
  readonly localT: number;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Master progress → (chapter, local t). Pure and stateless, so the result never
 * depends on scroll direction or history (the reverse-scroll guarantee).
 * A progress value exactly on a boundary belongs to the later chapter.
 */
export function resolve(track: Track, progress: number): Resolved {
  const p = clamp01(Number.isFinite(progress) ? progress : 0);
  const { segments } = track;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const seg = segments[mid];
    if (seg && seg.start <= p) lo = mid;
    else hi = mid - 1;
  }
  const seg = segments[lo];
  if (!seg) throw new Error('resolve: empty track');
  const span = seg.end - seg.start;
  return { index: seg.index, id: seg.id, localT: span > 0 ? clamp01((p - seg.start) / span) : 0 };
}

/** Inverse of resolve: master progress for a chapter's local t (chapter jumps). */
export function progressFor(track: Track, id: string, localT = 0): number {
  const seg = track.segments.find((s) => s.id === id);
  if (!seg) throw new Error(`progressFor: unknown chapter ${id}`);
  return seg.start + (seg.end - seg.start) * clamp01(localT);
}

export interface DwellOptions {
  /** Width of each dwell band, in local scroll units. */
  readonly width: number;
  /** Fraction of the band's width that time advances while inside it (0 = frozen, 1 = no dwell). */
  readonly flatness: number;
}

/** A dwell curve: knots (s → t) and the slope at each (monotone cubic, PCHIP). */
interface DwellCurve {
  readonly s: number[];
  readonly t: number[];
  readonly m: number[];
}

const curves = new WeakMap<readonly number[], Map<string, DwellCurve>>();
const NO_RESTS: readonly number[] = [];

function dwellCurve(restPoints: readonly number[], width: number, flatness: number): DwellCurve {
  const key = `${width}|${flatness}`;
  let byOpts = curves.get(restPoints);
  const hit = byOpts?.get(key);
  if (hit) return hit;
  // the same knots as the piecewise-linear v1 (band edges), plus each rest point itself
  const s: number[] = [0];
  const t: number[] = [0];
  const push = (x: number, y: number) => {
    const last = s.length - 1;
    if (x > s[last]! && y >= t[last]!) {
      s.push(x);
      t.push(y);
    }
  };
  // 2026-12-12 (Raju: "while moving through planets the scroll is very fast"): with knots only at
  // the band edges, the cubic spread each card's braking over the whole flight to the next card,
  // so the middle of a long flight ran up to a third faster than its even cruise (SC07 past the
  // Moon and Mars 1.06× → 1.40×). Where the gap allows, the speed now eases over one band width
  // beside each band and cruises evenly in between (two knots on the straight line).
  const ramp = width;
  const cruiseTo = (x: number, y: number, fromRest: boolean, toRest: boolean) => {
    const x0 = s[s.length - 1]!;
    const y0 = t[t.length - 1]!;
    const need = (fromRest ? ramp : 0) + (toRest ? ramp : 0);
    if (!need || x - x0 <= need + ramp) return;
    const slope = (y - y0) / (x - x0);
    if (fromRest) push(x0 + ramp, y0 + slope * ramp);
    if (toRest) push(x - ramp, y - slope * ramp);
  };
  const sorted = [...restPoints].sort((x, y) => x - y);
  let afterRest = false;
  sorted.forEach((r, k) => {
    // close cards: each band takes at most 30 % of the gap to its neighbour, so the story never
    // crams the move between two cards into a sliver of scroll (sc04's three cards: 9× speed
    // over 34 px, read as a jolt between two stalls)
    const gaps = [sorted[k - 1], sorted[k + 1]]
      .filter((n) => n !== undefined)
      .map((n) => Math.abs(r - n));
    const half = Math.min(width / 2, ...gaps.map((g) => 0.3 * g));
    const a = Math.max(r - half, s[s.length - 1]!);
    const b = Math.min(r + half, 1);
    if (b <= a) return;
    const timeHalf = half * flatness;
    cruiseTo(a, Math.max(r - timeHalf, 0), afterRest, true);
    push(a, Math.max(r - timeHalf, 0));
    push(r, r);
    push(b, Math.min(r + timeHalf, 1));
    afterRest = true;
  });
  if (s[s.length - 1]! < 1) {
    cruiseTo(1, 1, afterRest, false);
    s.push(1);
    t.push(1);
  }
  // Fritsch–Carlson slopes: monotone, C1, and through every knot
  const n = s.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i += 1) d.push((t[i + 1]! - t[i]!) / (s[i + 1]! - s[i]!));
  const m: number[] = new Array<number>(n).fill(0);
  m[0] = d[0] ?? 1;
  m[n - 1] = d[n - 2] ?? 1;
  for (let i = 1; i < n - 1; i += 1) {
    const d0 = d[i - 1]!;
    const d1 = d[i]!;
    if (d0 <= 0 || d1 <= 0) continue;
    const h0 = s[i]! - s[i - 1]!;
    const h1 = s[i + 1]! - s[i]!;
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    m[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
  }
  const curve = { s, t, m };
  if (!byOpts) {
    byOpts = new Map();
    curves.set(restPoints, byOpts);
  }
  byOpts.set(key, curve);
  return curve;
}

/**
 * Remaps local scroll s → local time t so time nearly slows to a stop around each rest point
 * while scrolling continues (dwell zones without scroll locking). Monotonic, fixes 0 → 0, 1 → 1
 * and each rest point → itself.
 *
 * 2026-12-11 (Raju: scenes "feel stuck"): v1 was piecewise linear, so the story's speed changed in
 * one frame at every band edge: from about 1.2× (or more, between close cards) straight to a
 * quarter, and back. Under a steady glide the world braked hard as each card came up. The curve now
 * passes through the same points with a monotone cubic (C1): the speed eases down into each rest
 * and back up, with the same timing for every card.
 */
export function dwell(
  s: number,
  restPoints: readonly number[],
  // narrower and less frozen than v1 (0.2 / 0.15), which held the picture still while the visitor
  // kept scrolling (UI_SCROLL_AUDIT.md S5). 2026-12-18 (Raju: "stuck, then settling, then allowing
  // to move", phone too): 0.25 still slowed a fifth of the journey to under half speed; the
  // picture now eases to half speed at a card and never nearly stops.
  { width, flatness }: DwellOptions = { width: 0.16, flatness: 0.5 },
): number {
  const x = clamp01(s);
  const c = dwellCurve(restPoints.length ? restPoints : NO_RESTS, width, flatness);
  let i = 0;
  while (i < c.s.length - 2 && x > c.s[i + 1]!) i += 1;
  const s0 = c.s[i]!;
  const h = c.s[i + 1]! - s0;
  const u = (x - s0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return clamp01(
    (2 * u3 - 3 * u2 + 1) * c.t[i]! +
      (u3 - 2 * u2 + u) * h * c.m[i]! +
      (-2 * u3 + 3 * u2) * c.t[i + 1]! +
      (u3 - u2) * h * c.m[i + 1]!,
  );
}
