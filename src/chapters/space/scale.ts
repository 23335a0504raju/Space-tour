/**
 * One scale for the whole solar-system tour (docs/REALISM_PLAN.md step 1; Raju, 2026-12-08: "planets
 * need to keep a certain distance; ours look all together, not like real planets").
 *
 * Sizes keep their real ratios: Jupiter is 11 Earths across, Pluto a fifth of one. Distances cannot be
 * real (Neptune would be 30 AU of scroll), so they are compressed (legLength): the order and the
 * widening gaps of the real system survive, and every gap stays many times wider than the larger of
 * its two planets, so only one planet ever dominates the screen.
 *
 * Pure data and pure functions; chapters convert to their own local units (never place a body at
 * planetary distances in one scene: the tour moves its local origin from planet to planet).
 */

export type Body =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto';

/** Mean radius in km and mean distance from the Sun in AU (NASA planetary fact sheets). */
export const REAL: Readonly<Record<Body, { radiusKm: number; au: number }>> = {
  sun: { radiusKm: 695_700, au: 0 },
  mercury: { radiusKm: 2_439.7, au: 0.387 },
  venus: { radiusKm: 6_051.8, au: 0.723 },
  earth: { radiusKm: 6_371.0, au: 1 },
  moon: { radiusKm: 1_737.4, au: 1.00257 },
  mars: { radiusKm: 3_389.5, au: 1.524 },
  jupiter: { radiusKm: 69_911, au: 5.203 },
  saturn: { radiusKm: 58_232, au: 9.537 },
  uranus: { radiusKm: 25_362, au: 19.19 },
  neptune: { radiusKm: 24_622, au: 30.07 },
  pluto: { radiusKm: 1_188.3, au: 39.48 },
};

/** The planets in flight order, from Earth outward (Mercury and Venus are a look back at launch). */
export const TOUR: readonly Body[] = [
  'earth',
  'moon',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
];

/** Tour units per Earth radius: the yardstick every chapter scales from. */
export const EARTH_UNITS = 100;

/** A body's radius in tour units, in its real ratio to Earth. */
export function tourRadius(body: Body): number {
  return (EARTH_UNITS * REAL[body].radiusKm) / REAL.earth.radiusKm;
}

/**
 * Each leg of the flight: a base length plus the square root of the real gap in AU. The real gaps
 * widen outward (0.5 AU Earth→Mars, 11 AU Uranus→Neptune); a square root keeps that order without
 * the outer legs taking twenty times the scroll of the inner ones.
 */
const LEG_BASE = 8_000;
const LEG_K = 10_000;

/**
 * The Moon sits by Earth, not on Earth's orbit: about 60 Earth radii in reality; the tour keeps it a
 * short, separate leg.
 */
export const MOON_LEG = 30 * EARTH_UNITS;

/** Distance travelled between two consecutive tour stops. */
export function legLength(from: Body, to: Body): number {
  if (from === 'earth' && to === 'moon') return MOON_LEG;
  const a = from === 'moon' ? 'earth' : from;
  return LEG_BASE + LEG_K * Math.sqrt(Math.abs(REAL[to].au - REAL[a].au));
}

/** Distance from Earth along the tour, in tour units (Earth = 0). */
export function tourDistance(body: Body): number {
  let d = 0;
  for (let i = 1; i < TOUR.length; i += 1) {
    if (TOUR[i - 1] === body) return d;
    d += legLength(TOUR[i - 1]!, TOUR[i]!);
  }
  return d;
}
