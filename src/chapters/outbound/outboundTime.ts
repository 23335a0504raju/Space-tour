/**
 * SC07's time map (pure; unit-tested). The chapter has three parts in scroll order: the cruise
 * past the Moon, Mercury and Mars; the belt, where the ship slows to a crawl and the camera visits
 * the six survey outposts (outposts.ts), one site of the Spotmies work at each; then the run out of
 * the belt toward Jupiter. `storyU` turns chapter time into the original route's time, so the ship,
 * the planets and the chase camera of the cruise are unchanged.
 */
/**
 * The cruise past the Moon and Mars has the first 45 % (Raju, 2026-12-08: it passed in about one
 * screen, planets crowding each other); the belt keeps each outpost's share of scroll (SC07 is 7
 * screens in registry.ts: 0.41 × 7 / 5 ≈ 0.57 screens per outpost, as before).
 */
export const SECTION = { from: 0.45, to: 0.86 } as const;
/** Outposts visited in the belt (five sites; ScaleUp Stories left out, Raju 2026-12-08). */
export const OUTPOST_COUNT = 5;
/** Chapter time at which the camera holds on each outpost. */
export const OUTPOST_STOPS: readonly number[] = Array.from(
  { length: OUTPOST_COUNT },
  (_, i) =>
    Math.round((SECTION.from + ((i + 0.5) * (SECTION.to - SECTION.from)) / OUTPOST_COUNT) * 1000) /
    1000,
);
/** The personal projects' card, once out of the belt. */
export const BEACONS_STOP = 0.93;
/**
 * Short holds, so most of each stop's scroll is the flight to the next outpost (Raju, 2026-12-08:
 * with 0.07 holds the move between two outposts fitted in one wheel notch and jumped).
 */
export const SC07_DWELL = { width: 0.04, flatness: 0.3 } as const;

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
  const speed = (t: number) => {
    const a = step(t, SECTION.from);
    const b = step(t, SECTION.to);
    return plateau[0] * (1 - a) + plateau[1] * (a - b) + plateau[2] * b;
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
