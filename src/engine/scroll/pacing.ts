/**
 * Wheel pacing: pure maths for the scroll governor (unit-tested; the DOM wiring is in
 * usePacedWheel.ts). Each wheel event moves a *target* by the full wheel delta; the page follows
 * it with one exponential ease (the only smoothing layer: the story follows the page directly).
 * A hard flick or trackpad momentum still travels about one chapter, never the whole story: the
 * target may not run far ahead of the page, and a fling's budget runs out.
 *
 * 2026-11-22 (scroll fix): one ease, no hard speed cap (it made flings travel at a constant speed
 * and stop abruptly); speed is bounded smoothly by maxLead × ease. 2026-12-08 (step 3b): a softer
 * glide after sebastien-lempens.com, about 1.7 screens per second at most.
 *
 * Distances are fractions of the viewport height (vh), so the feel is the same on any screen.
 * History: v1 kept 55 % of each notch and dropped the rest after 120 ms of silence, which made one
 * 100 px notch move 32 px and Projects 350 notches away (UI_SCROLL_AUDIT.md, step 0).
 */
export const PACING = {
  /** Largest target change one wheel event can make (vh). A mouse notch (~100 px) passes whole. */
  maxStep: 0.3,
  /**
   * Fraction of the remaining gap closed per 60 fps frame: ~50 % in 0.28 s, ~90 % in 0.95 s, so each
   * scroll keeps gliding and settles (2026-12-08, step 3b: Raju found the start "fast, not smooth
   * like the reference"; sebastien-lempens.com eases 1.2 % a frame and drifts for 1.5–2 s).
   */
  ease: 0.04,
  /**
   * Furthest the target may run ahead of the page (vh). Input beyond it is discarded, never queued.
   * Raised with the softer ease so a steady wheel still keeps up (top speed maxLead × ease ≈ 1.7
   * screens a second).
   */
  maxLead: 0.7,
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
 * most cards were passed half drawn. The wheel now stops on every rest point it would cross, until
 * the card there has fully appeared (`ready`, from the Director). Then:
 * - a new wheel gesture moves on at once, to the next card at most;
 * - gestures made while the card was still coming in are kept, not dropped, and carry the page on
 *   by themselves as soon as it is shown (Raju: "takes 2 to 3 scrolls to move to the next");
 * - the momentum that brought the page there cannot carry it past, unless the wheel keeps turning
 *   for `continuousMs`.
 * Leaving a card for one less than `glide` screens away, one gesture glides all the way to it (the
 * belt's outposts sit half a screen apart: two flicks each felt slow).
 * Leaving any card, one gesture carries the page at least to where that card has gone (`leave`,
 * the edge of its readable band): one notch used to move ~0.1 screen, slowed further in the dwell
 * band, and the card hung on for 2-3 notches (Raju, 2026-12-08: "sticky, takes 3 scrolls to move").
 * Never past the next card.
 * Keyboard, scrollbar, touch and jumps are native and unaffected. Distances are px.
 */
export const DETENT = { tolerance: 3, continuousMs: 900, glide: 0.65 } as const;

/**
 * Where the card at a rest point has gone, scrolling away from it in direction `dir` (page px);
 * the rest itself when there is no card to leave behind.
 */
export type CardExit = (rest: number, dir: 1 | -1) => number;

/** The target `to` pushed at least past the card at `held` (toward `to`). */
function pastCard(held: number, to: number, leave?: CardExit): number {
  if (!leave || to === held) return to;
  return to > held ? Math.max(to, leave(held, 1)) : Math.min(to, leave(held, -1));
}

export interface Detent {
  /** The rest point the page is resting on, if any. */
  at: number | null;
  /** When it got there (ms) and which wheel stream brought it. */
  since: number;
  stream: number;
  /** Wheel travel asked for while the card was still coming in (signed px). */
  pending: number;
  /** The page may leave `at` (the card has been shown and the wheel asked to go on). */
  open: boolean;
}

export const createDetent = (): Detent => ({
  at: null,
  since: 0,
  stream: -1,
  pending: 0,
  open: false,
});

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
    d.pending = 0;
    d.open = false;
  }
}

/**
 * The target `to`, limited so that it does not cross the next rest point beyond `base`. Leaving a
 * card (`glide` > 0, px), a next card that close is reached in one go.
 */
function toNextStop(rests: readonly number[], base: number, to: number, glide = 0): number {
  const dir = Math.sign(to - base);
  if (dir === 0) return to;
  const next =
    dir > 0
      ? rests.find((r) => r > base + DETENT.tolerance)
      : [...rests].reverse().find((r) => r < base - DETENT.tolerance);
  if (next === undefined) return to;
  if (Math.abs(next - base) <= glide) return next;
  return dir > 0 ? Math.min(to, next) : Math.max(to, next);
}

/**
 * The wheel's new target, held so that it never crosses a rest point before its card has been
 * shown. `from` is the target before this event; `rests` are sorted ascending; `ready` says the
 * card at the page's rest point has fully appeared.
 */
export function detent(
  d: Detent,
  rests: readonly number[],
  from: number,
  target: number,
  now: number,
  stream: number,
  ready: boolean,
  viewportH = 0,
  leave?: CardExit,
): number {
  if (target === from) return target;
  const held = restNear(rests, from);
  if (held !== null && !(d.at === held && d.open)) {
    // still arriving: the momentum may not carry it past
    if (d.at !== held) return held;
    const fresh = stream !== d.stream || now - d.since >= DETENT.continuousMs;
    if (!fresh) return held;
    if (!ready) {
      d.pending += target - from;
      return held;
    }
    d.open = true;
    d.pending = 0;
    return toNextStop(rests, held, pastCard(held, target, leave), DETENT.glide * viewportH);
  }
  return toNextStop(rests, held ?? from, target);
}

/**
 * Each frame, once the card is shown: the travel asked for while it came in, as the new target
 * (to the next card at most), or null when there is nothing to release.
 */
export function releaseQueued(
  d: Detent,
  rests: readonly number[],
  ready: boolean,
  viewportH = 0,
  leave?: CardExit,
): number | null {
  if (d.at === null || d.open || d.pending === 0 || !ready) return null;
  d.open = true;
  const to = toNextStop(
    rests,
    d.at,
    pastCard(d.at, d.at + d.pending, leave),
    DETENT.glide * viewportH,
  );
  d.pending = 0;
  return to;
}
