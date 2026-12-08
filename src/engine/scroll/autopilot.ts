import { easeInOut, flightDuration } from './flight.ts';

/**
 * Autopilot (Raju, 2026-12-08: "an auto scroll button to move properly"): the page flies itself
 * from card to card. Each leg is the same eased flight as the cards' Next button (flight.ts): slow
 * off the card, fast in between, slow onto the next. At a card it waits until the card has fully
 * appeared, gives it time to be read, then flies on. Pure and frame-rate independent: a leg is a
 * function of the time since it started. The hook (useAutopilot.ts) runs it on the GSAP ticker and
 * writes the scroll position, so the story stays a function of scroll progress. Distances are px.
 */
export const AUTOPILOT = {
  /** Reading time once a card has fully appeared (ms). */
  readMs: 4000,
} as const;

export interface Pilot {
  /** Where the page is (float px: the page itself scrolls in whole pixels). */
  pos: number;
  /** The rest point it is holding at, if any. */
  holdAt: number | null;
  /** When the card there was first seen fully shown (ms), if it has been. */
  shownSince: number | null;
  /** The leg being flown: from, to (px), when it started (ms) and how long it takes (ms). */
  leg: { from: number; to: number; start: number; ms: number; card: boolean } | null;
}

export const createPilot = (pos: number): Pilot => ({
  pos,
  holdAt: null,
  shownSince: null,
  leg: null,
});

/**
 * One step: the new page position. `rests` are ascending; `shown` says the card at the page's rest
 * point has fully appeared; `end` is the bottom of the page. Starting on a card moves on from it.
 */
export function pilotStep(
  p: Pilot,
  rests: readonly number[],
  now: number,
  viewportH: number,
  shown: boolean,
  end: number,
): number {
  if (p.holdAt !== null) {
    if (!shown) {
      p.shownSince = null;
      return p.pos;
    }
    p.shownSince ??= now;
    if (now - p.shownSince < AUTOPILOT.readMs) return p.pos;
    p.holdAt = null;
    p.shownSince = null;
  }
  if (!p.leg) {
    // strictly ahead: a card the page sits on is behind it (it is either held or being left)
    const next = rests.find((r) => r > p.pos + 0.5);
    const to = next ?? end;
    if (to - p.pos <= 0.5) return p.pos;
    p.leg = {
      from: p.pos,
      to,
      start: now,
      ms: flightDuration(to - p.pos, viewportH) * 1000,
      card: next !== undefined,
    };
  }
  const leg = p.leg;
  const k = (now - leg.start) / leg.ms;
  if (k >= 1) {
    p.pos = leg.to;
    p.leg = null;
    if (leg.card) {
      p.holdAt = leg.to;
      p.shownSince = null;
    }
  } else p.pos = leg.from + (leg.to - leg.from) * easeInOut(k);
  return p.pos;
}

/** At the bottom of the page, with nothing left to fly to. */
export const pilotDone = (p: Pilot, end: number): boolean =>
  p.holdAt === null && p.leg === null && p.pos >= end - 0.5;
