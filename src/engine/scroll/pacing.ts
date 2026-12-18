/**
 * Wheel pacing: pure maths for the scroll governor (unit-tested; the DOM wiring is in
 * usePacedWheel.ts). Each wheel event moves a *target* by the full wheel delta; the page follows
 * it with one critically damped spring (the only smoothing layer: the story follows the page
 * directly). 2026-12-11 (steadier glide): the spring replaced a plain exponential ease, whose speed
 * jumped at every wheel notch and decayed until the next, so a turning wheel pulsed; the spring
 * keeps its speed from notch to notch.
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
   * Fraction of the remaining gap closed per 60 fps frame by a plain ease (the start gate's scroll
   * hint uses it; the journey's wheel uses the spring below).
   */
  ease: 0.09,
  /**
   * The wheel spring's smoothing time (s): one notch is half there in ~0.28 s and 90 % there in
   * ~0.63 s, starting and ending gently; a wheel turning steadily keeps a steady speed (speed swing
   * about ±2 % at 10 notches a second, ±6 % at 6, ±14 % at 4; the old exponential ease swung ±25 %
   * and more). 2026-12-11: 0.25 → 0.32 (Raju: slow wheel turning smoother too). 2026-12-18 → 0.24
   * (Raju: "the scroll is not synced"): measured, each notch kept the page moving 1.1–1.3 s after
   * the wheel stopped; now half there in ~0.22 s, 90 % in ~0.47 s, settled by ~0.8 s (a spring
   * still: a wheel turned at 6 notches a second keeps its speed within about ±10 %). Same day → 0.16
   * (Raju: "it needs to settle and then allows me to scroll"): half there in ~0.15 s, 90 % in
   * ~0.3 s, so the page follows the hand instead of trailing it.
   */
  smoothTime: 0.16,
  /**
   * Furthest the target may run ahead of the page (vh). Input beyond it is discarded, never queued.
   * Top speed maxLead / smoothTime ≈ 4.4 screens a second, so a steady wheel never saturates it.
   */
  maxLead: 0.7,
  /** Wheel silence (ms) that ends a continuous input stream (a fling and its momentum). */
  streamGapMs: 150,
  /**
   * Travel (vh) one stream may make while it outruns the page, before the rest of it is ignored.
   * Unlimited since 2026-12-18 (Raju: "it is not allowing me to scroll, I have to wait, then I can
   * move"): a long touchpad swipe or a spun wheel was cut after ~1.3 screens until the visitor
   * paused. A fling still cannot skip a card (the card stop below).
   */
  burstBudget: Number.POSITIVE_INFINITY,
  /**
   * A fling: more than this much wheel travel (vh) asked for within `flingWindowMs`. A mouse wheel
   * turned steadily asks ~0.2 vh in that time (8 notches a second); a trackpad flick or a spun
   * wheel several times that. Only flings are stopped on a card (see `detent`).
   */
  flingVh: 0.6,
  flingWindowMs: 250,
} as const;

/** Recent wheel travel, for telling a fling from a turning wheel. Mutable, per hook. */
export interface Recent {
  times: number[];
  px: number[];
}
export const createRecent = (): Recent => ({ times: [], px: [] });

/** Notes one wheel event's travel (px); says whether the input is now a fling. */
export function noteWheel(r: Recent, now: number, px: number, viewportH: number): boolean {
  r.times.push(now);
  r.px.push(Math.abs(px));
  while (r.times.length && now - (r.times[0] ?? now) > PACING.flingWindowMs) {
    r.times.shift();
    r.px.shift();
  }
  return r.px.reduce((a, b) => a + b, 0) > PACING.flingVh * viewportH;
}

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

/** The page's glide: exact position (fractional px) and speed (px/s). Mutable, per hook. */
/**
 * The wheel's rhythm (2026-12-18, Raju: "it moves like a bike: start, stop, start, stop"). One
 * fixed spring cannot suit every hand: short enough to follow a quick wheel, it let the page nearly
 * stop between the notches of a relaxed one (2-3 a second: down to 8-30 % of the mean speed, then
 * twice it); long enough to carry a relaxed wheel, it trails a quick one. So the spring's time
 * follows the time between notches: each glide lasts about until the next notch is due, and the
 * page cruises at the hand's pace. A trackpad's stream (events every frame) gets the short spring.
 */
export const RHYTHM = {
  /** Spring time per second of gap between notches. */
  k: 1.1,
  /** Shortest and longest spring (s). */
  min: PACING.smoothTime,
  max: 0.55,
  /** A gap longer than this (ms) is a fresh start: the spring for a single notch. */
  resetMs: 800,
  /** Spring for a single notch, or the first of a run (s). */
  single: 0.2,
  /** How fast the measured gap follows a change of pace (share of the new gap). */
  follow: 0.5,
} as const;

export interface Rhythm {
  last: number;
  /** smoothed gap between wheel events (s), or null for a single notch */
  gap: number | null;
}

export const createRhythm = (): Rhythm => ({ last: -Infinity, gap: null });

/** Notes a wheel event at `now` (ms). */
export function noteRhythm(r: Rhythm, now: number): void {
  const gap = (now - r.last) / 1000;
  r.last = now;
  if (gap * 1000 > RHYTHM.resetMs) r.gap = null;
  else r.gap = r.gap === null ? gap : r.gap + (gap - r.gap) * RHYTHM.follow;
}

/**
 * How the wheel feels (2026-12-18, Raju: "I get the scenes like photos: one appears, then it stops,
 * then the next; it should flow like a video, as on the reference site"). One notch used to move a
 * tenth of a screen of a 36-screen journey and settle within ~0.6 s, so each notch showed a small
 * step and a halt. A feel sets how far one notch carries the story (`step`, × the notch) and how long
 * the motion keeps gliding before it settles (the springs, s). Chosen with `?feel=1|2|3`; the
 * default is FEEL_DEFAULT.
 */
export interface Feel {
  readonly step: number;
  /** spring for a stream (trackpad, spun wheel), for a single notch, and the longest */
  readonly min: number;
  readonly single: number;
  readonly max: number;
}
export const FEELS: Readonly<Record<1 | 2 | 3, Feel>> = {
  /** quick: short steps that settle fast (the morning of 2026-12-18) */
  1: { step: 1, min: RHYTHM.min, single: RHYTHM.single, max: RHYTHM.max },
  /** flowing: half again as far per notch, a glide of about 1.5 s */
  2: { step: 1.5, min: 0.3, single: 0.45, max: 0.7 },
  /** cinematic: twice as far per notch, a glide of about 2 s */
  3: { step: 2, min: 0.4, single: 0.6, max: 0.9 },
};
export const FEEL_DEFAULT = 2;

/** The feel named in the address (`?feel=1|2|3`), or the default. */
export function feelFromSearch(search: string): Feel {
  const n = Number(new URLSearchParams(search).get('feel'));
  return n === 1 || n === 2 || n === 3 ? FEELS[n] : FEELS[FEEL_DEFAULT];
}

/** The spring time (s) for the wheel's current rhythm. */
export function rhythmSmoothTime(r: Rhythm, feel: Feel = FEELS[1]): number {
  if (r.gap === null) return feel.single;
  return Math.min(feel.max, Math.max(feel.min, RHYTHM.k * r.gap));
}

/**
 * Does a wheel step of `step` px turn back against the glide still owed (`lead` = target − page)?
 * Only a real step the other way does: a step of 0, or a page at rest, is not a reversal.
 */
export const isReversal = (step: number, lead: number): boolean => step * lead < 0;

export interface Glide {
  pos: number;
  vel: number;
}

export const createGlide = (pos: number): Glide => ({ pos, vel: 0 });

/**
 * One step of the critically damped spring toward `target` over `dt` seconds (frame-rate
 * independent; the closed-form step of Unity's SmoothDamp). It never overshoots: a step that
 * would pass the target lands on it and stops, so a card stop is never passed and come back to.
 */
export function glide(
  g: Glide,
  target: number,
  dt: number,
  smoothTime: number = PACING.smoothTime,
): void {
  const omega = 2 / smoothTime;
  const x = omega * Math.min(dt, 0.25);
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = g.pos - target;
  const temp = (g.vel + omega * change) * Math.min(dt, 0.25);
  let pos = target + (change + temp) * decay;
  let vel = (g.vel - omega * temp) * decay;
  if (target - g.pos > 0 === pos > target) {
    pos = target;
    vel = 0;
  }
  // settled: the last fraction of a pixel lands exactly
  if (Math.abs(target - pos) < 0.05 && Math.abs(vel) < 3) {
    pos = target;
    vel = 0;
  }
  g.pos = pos;
  g.vel = vel;
}

/**
 * Card stops (Raju, 2026-12-08: "the scroll skips the card before it appears"). The momentum of a
 * fling that brings the page onto a card's rest point stops there; it may carry on only if the
 * wheel keeps turning for `continuousMs` after the page has arrived. Any new gesture moves on at
 * once, in either direction, even while the page is still gliding in.
 *
 * 2026-12-18 (Raju: "getting stuck", "one scroll moves several times"; measured with a real wheel):
 * the stop applied to a steadily turning wheel too, so the page braked onto every card (notches of
 * 30, 14, 9, 4, 1 px, then a 170–270 ms halt while the wheel turned), and leaving a card one notch
 * glided the page on by itself, 229–498 px instead of 100. Now only flings are stopped (the hook
 * decides, `noteWheel`), and leaving a card is an ordinary notch: one notch is one notch everywhere.
 * Cards leave within ~1.5 notches instead (their bands are capped in screens, overlays.tsx).
 *
 * 2026-12-11 (scroll sync fix, Raju: "takes too many scrolls, then moves on its own after a few
 * seconds, forwards or backwards"): input is never queued and never waits for the card's entrance.
 * The old detent kept wheel travel made while a card came in and released it up to a second later,
 * and swallowed every gesture made during the glide onto a card. Now the page answers each wheel
 * event in the same frame, and only ever moves where the wheel last asked.
 *
 * Keyboard, scrollbar, touch and jumps are native and unaffected. Distances are px.
 */
/**
 * Card stop. `arrive` (px): the page counts as on the card once this close (the last pixels of the
 * glide took ~0.4 s more). `continuousMs`: how long after arriving the same fling is still held.
 * 2026-12-18 (Raju: "stuck, then settling, then allowing to move"): was 3 px and 450 ms, so a
 * flick held the page up to 1.3 s while the visitor kept scrolling.
 */
export const DETENT = { tolerance: 3, arrive: 40, continuousMs: 120 } as const;

export interface Detent {
  /** The rest point the wheel's target was stopped on, if any. */
  at: number | null;
  /** The wheel stream whose momentum was stopped there. */
  stream: number;
  /** When the page itself arrived on it (ms), or null while it is still gliding in. */
  arrived: number | null;
}

export const createDetent = (): Detent => ({ at: null, stream: -1, arrived: null });

/** The rest point at `y` (the nearest within tolerance), if any. */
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

/** Each frame: notes when the page itself reaches the stop (the hold is timed from then). */
export function noteArrival(d: Detent, y: number, now: number): void {
  if (d.at === null) return;
  if (Math.abs(d.at - y) <= DETENT.arrive) d.arrived ??= now;
  else if (d.arrived !== null) d.at = null; // the page left by other means (keyboard, jump)
}

/** The target `to`, limited so that it does not cross the next rest point beyond `base`. */
function toNextStop(rests: readonly number[], base: number, to: number): number {
  const dir = Math.sign(to - base);
  if (dir === 0) return to;
  const next =
    dir > 0
      ? rests.find((r) => r > base + DETENT.tolerance)
      : [...rests].reverse().find((r) => r < base - DETENT.tolerance);
  if (next === undefined) return to;
  return dir > 0 ? Math.min(to, next) : Math.max(to, next);
}

/**
 * The wheel's new target. `from` is the target before this event, `target` where the event asks to
 * go, `stream` the wheel stream it belongs to; `rests` are sorted ascending.
 */
export function detent(
  d: Detent,
  rests: readonly number[],
  from: number,
  target: number,
  now: number,
  stream: number,
): number {
  if (target === from) return target;
  const held = restNear(rests, from);
  if (held !== null) {
    // the momentum that stopped here may not carry it past, unless the wheel keeps on turning
    const momentum =
      d.at === held &&
      stream === d.stream &&
      (d.arrived === null || now - d.arrived < DETENT.continuousMs);
    if (momentum) return held;
    d.at = null;
    return stopOn(d, rests, toNextStop(rests, held, target), stream);
  }
  return stopOn(d, rests, toNextStop(rests, from, target), stream);
}

/** A target that lands on a rest point stops this stream's momentum there. */
function stopOn(d: Detent, rests: readonly number[], to: number, stream: number): number {
  if (restNear(rests, to) === to) {
    d.at = to;
    d.stream = stream;
    d.arrived = null;
  }
  return to;
}
