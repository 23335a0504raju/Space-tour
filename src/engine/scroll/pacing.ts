/**
 * Wheel pacing: pure maths for the scroll governor (unit-tested; the DOM wiring is in
 * usePacedWheel.ts). Each wheel event moves a *target* by the full wheel delta; the page follows
 * it with one exponential ease (the only smoothing layer: the story follows the page directly).
 * A hard flick or trackpad momentum still travels about one chapter, never the whole story: the
 * target may not run far ahead of the page, and a fling's budget runs out.
 *
 * 2026-11-22 (scroll fix): the ease matches the reference site (Shopify Editions, Lenis): one wheel
 * notch is half done in ~0.1 s and 90 % done in ~0.33 s. The hard speed cap is gone: it made
 * flings travel at a constant speed and stop abruptly. Speed is now bounded smoothly by
 * maxLead × ease, about 2.7 screens per second at most.
 *
 * Distances are fractions of the viewport height (vh), so the feel is the same on any screen.
 * History: v1 kept 55 % of each notch and dropped the rest after 120 ms of silence, which made one
 * 100 px notch move 32 px and Projects 350 notches away (UI_SCROLL_AUDIT.md, step 0).
 */
export const PACING = {
  /** Largest target change one wheel event can make (vh). A mouse notch (~100 px) passes whole. */
  maxStep: 0.3,
  /** Fraction of the remaining gap closed per 60 fps frame (~50 % in 0.1 s, ~90 % in 0.33 s). */
  ease: 0.11,
  /** Furthest the target may run ahead of the page (vh). Input beyond it is discarded, never queued. */
  maxLead: 0.45,
  /** Wheel silence (ms) that ends a continuous input stream (a fling and its momentum). */
  streamGapMs: 150,
  /**
   * Travel (vh) one stream may make while it outruns the page (lead saturated). Only flings
   * saturate the lead; a steady wheel or a slow trackpad drag never does, so they are never cut.
   * With the lead it can still drain, a fling ends after about one chapter (1.5–2 screens).
   */
  burstBudget: 1.3,
} as const;

/** Per-stream fling budget (mutable, owned by the wheel hook). */
export interface Burst {
  lastEvent: number;
  /** px travelled in this stream while the lead was saturated */
  spent: number;
  /** Counts streams: a new one starts after a pause in the wheel. */
  stream: number;
}

export const createBurst = (): Burst => ({ lastEvent: -Infinity, spent: 0, stream: 0 });

/** Should this wheel event count? A pause starts a fresh stream; a spent stream is ignored. */
export function admitWheel(b: Burst, now: number, viewportH: number): boolean {
  if (now - b.lastEvent > PACING.streamGapMs) {
    b.spent = 0;
    b.stream += 1;
  }
  b.lastEvent = now;
  return b.spent < PACING.burstBudget * viewportH;
}

/** Charge one frame's travel to the stream when the target is (nearly) at the lead cap. */
export function chargeBurst(b: Burst, moved: number, lead: number, viewportH: number): void {
  if (Math.abs(lead) >= 0.9 * PACING.maxLead * viewportH) b.spent += Math.abs(moved);
}

/** Keep the target within `maxLead` of where the page really is. */
export function clampLead(current: number, target: number, viewportH: number): number {
  const lead = PACING.maxLead * viewportH;
  return Math.max(current - lead, Math.min(current + lead, target));
}

/** Normalise a wheel event's delta to pixels (line/page modes) and clamp it. */
export function wheelStep(deltaY: number, deltaMode: number, viewportH: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * viewportH : deltaY;
  const cap = PACING.maxStep * viewportH;
  return Math.max(-cap, Math.min(cap, px));
}

/** One follower step toward `target`; `ratio` = frame time / (1/60 s). Frame-rate independent. */
export function follow(current: number, target: number, ratio: number): number {
  const gap = target - current;
  if (Math.abs(gap) <= 1) return target;
  const step = gap * (1 - Math.pow(1 - PACING.ease, ratio));
  // at least a whole pixel: the page scrolls in whole pixels, and smaller steps rounded back to
  // where it was, so it never reached a target a few pixels away (a card stop)
  return current + (Math.abs(step) < 1 ? Math.sign(gap) : step);
}

/**
 * Card stops (Raju, 2026-12-08: "the scroll skips the card before it appears"). A card takes
 * CARD_IN_S (0.9 s) to make its entrance, but a steady wheel crossed its readable band in less, so
 * most cards were passed half drawn. The wheel now stops on every rest point it would cross, and
 * moves on once the page has rested there `holdMs` and a new wheel gesture starts (the momentum
 * that carried it there cannot carry it past), or after `continuousMs` of a wheel that never pauses. Keyboard, scrollbar, touch and jumps are
 * native and unaffected. Distances are px.
 */
export const DETENT = { tolerance: 3, holdMs: 700, continuousMs: 1200 } as const;

export interface Detent {
  /** The rest point the page is resting on, if any. */
  at: number | null;
  /** When it got there (ms) and which wheel stream brought it. */
  since: number;
  stream: number;
}

export const createDetent = (): Detent => ({ at: null, since: 0, stream: -1 });

/** The rest point the page is at (the nearest within tolerance), if any. */
function restNear(rests: readonly number[], y: number): number | null {
  let best: number | null = null;
  for (const r of rests) {
    if (
      Math.abs(r - y) <= DETENT.tolerance &&
      (best === null || Math.abs(r - y) < Math.abs(best - y))
    )
      best = r;
  }
  return best;
}

/**
 * Rest points in page px, sorted, with points closer than twice the tolerance merged (a chapter's
 * last rest and the next one's first can land a pixel apart, and two stops there would pin the page).
 */
export function detentRests(px: readonly number[]): number[] {
  const out: number[] = [];
  for (const r of px.map(Math.round).sort((a, b) => a - b)) {
    const prev = out[out.length - 1];
    if (prev === undefined || r - prev > 2 * DETENT.tolerance) out.push(r);
  }
  return out;
}

/** Each frame: notes when the page arrives on a rest point (and leaves it). */
export function noteArrival(
  d: Detent,
  rests: readonly number[],
  y: number,
  now: number,
  stream: number,
): void {
  const r = restNear(rests, y);
  if (r === null) d.at = null;
  else if (d.at !== r) {
    d.at = r;
    d.since = now;
    d.stream = stream;
  }
}

/**
 * The wheel's new target, held so that it never crosses a rest point the page has not rested on.
 * `from` is the target before this event; `rests` are sorted ascending.
 */
export function detent(
  d: Detent,
  rests: readonly number[],
  from: number,
  target: number,
  now: number,
  stream: number,
): number {
  const dir = Math.sign(target - from);
  if (dir === 0) return target;
  const held = restNear(rests, from);
  if (held !== null) {
    const rested = d.at === held ? now - d.since : 0;
    const shown = (rested >= DETENT.holdMs && stream !== d.stream) || rested >= DETENT.continuousMs;
    if (!shown) return held;
  }
  const base = held ?? from;
  const next =
    dir > 0
      ? rests.find((r) => r > base + DETENT.tolerance)
      : [...rests].reverse().find((r) => r < base - DETENT.tolerance);
  if (next === undefined) return target;
  return dir > 0 ? Math.min(target, next) : Math.max(target, next);
}
