import { STOP_U } from '../space/craft.ts';
import { SC07_PASS } from '../space/tour.ts';

/**
 * SC07's time map (pure; unit-tested). The chapter has three parts in scroll order: the cruise past
 * the craft, the Moon and Mars, where the camera stops beside the first five craft for the Spotmies
 * sites (outposts.ts); the belt, a short crawl through the asteroids; then the run out of the belt
 * toward Jupiter. `storyU` turns chapter time into the route's time, so the ship, the planets and
 * the chase camera of the cruise are unchanged.
 */
/**
 * SC07 is 6.75 screens (registry.ts). The cruise has the first 5.2 (the ship slows beside each
 * craft, space/craft.ts); the belt 0.85 (the sites moved from the belt's asteroids to the craft,
 * so it is a fly-through now, not a tour); the run out 0.7. Raju, 2026-12-09: the flights from
 * planet to planet still took a little too long.
 */
const CRUISE = 5.5; // 5.2 + 0.3 for slower Moon and Mars passes (2026-12-12, PASS_SLOW below)
const BELT_SCREENS = 0.85;
export const SC07_SCREENS = 7.05;
/**
 * Raju, 2026-12-12: "while crossing the moon or other planets it still moves super fast, I need a
 * little slow". Around each pass the route runs at `speed` of the cruise's pace over ±`half` route
 * time (a smooth dip), and the cruise has the scroll that takes, so the legs keep their pace.
 */
const PASS_SLOW = { speed: 0.6, half: 0.03 } as const;
export const SECTION = {
  from: CRUISE / SC07_SCREENS,
  to: (CRUISE + BELT_SCREENS) / SC07_SCREENS,
} as const;
/** The craft stops that carry a site (the first five: ISS to LRO). */
export const SITE_STOP_U: readonly number[] = STOP_U.slice(0, 5);
/** The personal projects' card, once out of the belt. */
export const BEACONS_STOP = Math.round((SECTION.to + 0.36 / SC07_SCREENS) * 1000) / 1000;
/**
 * Short holds, so most of each stop's scroll is the flight on (Raju, 2026-12-08: with 0.07 holds
 * the move between two outposts fitted in one wheel notch and jumped). 0.28 screens wide, kept in
 * screens as the chapter's length changes.
 */
export const SC07_DWELL = { width: 0.28 / SC07_SCREENS, flatness: 0.3 } as const;

/** Route time reached at the section's ends (the ship crawls 0.7 → 0.82 through the belt). */
const U_IN = 0.7;
const U_OUT = 0.82;

/**
 * Route speed over chapter time: three plateaus joined by smooth changes, integrated once into a
 * table, so the ship slows into the belt and speeds out of it without a jolt.
 */
const N = 2000;
const table = (() => {
  const plateau = [
    U_IN / SECTION.from,
    (U_OUT - U_IN) / (SECTION.to - SECTION.from),
    (1 - U_OUT) / (1 - SECTION.to),
  ] as const;
  const blend = 0.05;
  const step = (t: number, at: number) => {
    const x = Math.min(1, Math.max(0, (t - at + blend) / (2 * blend)));
    return x * x * (3 - 2 * x);
  };
  // the passes, in chapter time (the cruise's route time runs about linearly with it)
  const passT = Object.values(SC07_PASS).map((u) => (u / U_IN) * SECTION.from);
  const passHalf = (PASS_SLOW.half / U_IN) * SECTION.from;
  const dip = (t: number) =>
    passT.reduce((k, at) => {
      const x = Math.min(1, Math.abs(t - at) / passHalf);
      const bump = 0.5 + 0.5 * Math.cos(Math.PI * x);
      return k * (1 - (1 - PASS_SLOW.speed) * bump);
    }, 1);
  // the cruise still reaches U_IN at SECTION.from: its pace outside the passes makes up the dips
  let dipSum = 0;
  for (let i = 0; i < N; i += 1) dipSum += dip(((i + 0.5) / N) * SECTION.from) / N;
  const cruiseK = 1 / dipSum;
  const speed = (t: number) => {
    const a = step(t, SECTION.from);
    const b = step(t, SECTION.to);
    return plateau[0] * cruiseK * dip(t) * (1 - a) + plateau[1] * (a - b) + plateau[2] * b;
  };
  const out = new Float64Array(N + 1);
  for (let i = 1; i <= N; i += 1) out[i] = (out[i - 1] ?? 0) + (speed((i - 0.5) / N) * 1) / N;
  const total = out[N] ?? 1;
  for (let i = 0; i <= N; i += 1) out[i] = (out[i] ?? 0) / total;
  return out;
})();

/** The original route's time at chapter time t (0 → 0, 1 → 1, monotonic). */
export function storyU(t: number): number {
  const x = Math.min(1, Math.max(0, t)) * N;
  const i = Math.min(N - 1, Math.floor(x));
  const a = table[i] ?? 0;
  const b = table[i + 1] ?? 1;
  return a + (b - a) * (x - i);
}

export const TRAVEL = 1000;
/**
 * Out of the belt the ship speeds up toward Jupiter (handoff.ts): an extra run over the last
 * tenth of the route, so the chapter ends in open space with Jupiter growing ahead, never mid-belt.
 */
export const EXIT = { from: 0.9, extra: 250 } as const;
/** The ship's z at route time u. */
export function routeZ(u: number): number {
  const c = Math.min(1, Math.max(0, u));
  const k = Math.max(0, (c - EXIT.from) / (1 - EXIT.from));
  return -c * TRAVEL - k * k * EXIT.extra;
}

/** Chapter time at route time u (storyU's inverse, by bisection; storyU is monotonic). */
export function chapterT(u: number): number {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k += 1) {
    const mid = (lo + hi) / 2;
    if (storyU(mid) < u) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Chapter time at which the camera holds beside each site's craft (the card's rest). */
export const OUTPOST_STOPS: readonly number[] = SITE_STOP_U.map(
  (u) => Math.round(chapterT(u) * 1000) / 1000,
);
