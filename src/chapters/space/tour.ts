import * as THREE from 'three';
import { tourDistance, tourRadius } from './scale.ts';
import type { Body } from './scale.ts';
import { CRAFT_STOPS, stall } from './craft.ts';
import type { CraftStop } from './craft.ts';

/**
 * The solar-system tour in space (docs/REALISM_PLAN.md step 4; pure, unit-tested).
 *
 * Bodies sit along the flight line (the ship flies down -z in every chapter's frame, handoff.ts) at
 * their tour distances (scale.ts), each a little off the line, so the ship passes *beside* it: the
 * planet fills one side of the frame and the ship is a speck in front of it. Sizes and distances
 * keep the tour's real proportions, `LOCAL_PER_TOUR` local units to the tour unit, which puts most
 * bodies far beyond the 2 km far plane. `scaledSpace` draws such a body nearer and smaller in the
 * same proportion, so it covers exactly the same part of the screen: correct size, perspective and
 * occlusion, no depth-precision trouble. Everything is a pure function of the ship's tour distance.
 */

/** Local (chapter) units per tour unit: Earth's radius is 10 km of local space, the 60 m ship a speck. */
export const LOCAL_PER_TOUR = 100;

/** Saturn's axial tilt (its rings' plane), degrees; planets.ts tilts the model by the same. */
export const SATURN_TILT_DEG = -26.7;

/** Off the flight line, in the body's own radii: x (+ starboard / - port) and y (+ up). */
const OFFSET: Partial<Record<Body, readonly [number, number]>> = {
  // the launch: Earth below and behind the ship
  earth: [0, -1.5],
  // passed on the starboard side, in front of the Milky Way's core (the Sun behind-left lights the
  // side facing the ship), a little below; close: about 35° across (Raju, 2026-12-08: "make planets
  // a little bigger")
  moon: [1.75, -0.3],
  // also on the starboard side, a little above the ship instead of below
  mars: [1.7, 0.25],
  // ahead-right of the ship while it parks among the project stations (SC08)
  jupiter: [2.2, 0.15],
  // in its own ring plane (rings edge-on as the ship arrives), starboard side and below: just
  // beyond the rings' outer edge (2.27 R). The ship then rises and the rings open (SC09)
  saturn: [
    2.6 * Math.cos((SATURN_TILT_DEG * Math.PI) / 180),
    2.6 * Math.sin((SATURN_TILT_DEG * Math.PI) / 180),
  ],
  // the last planet (sc09b-outer), to starboard before the galactic core, like the rest
  neptune: [1.8, 0.25],
};

/** A body's centre in tour space (the ship at tour distance s is at (0, 0, -s)). */
export function bodyTourPosition(body: Body, out: THREE.Vector3): THREE.Vector3 {
  const r = tourRadius(body);
  const [x, y] = OFFSET[body] ?? [0, 0];
  return out.set(x * r, y * r, -tourDistance(body));
}

/**
 * The body's centre relative to a ship at tour distance s, in local units. `sx`, `sy`: the ship off
 * the flight line, in tour units (SC09 rises above Saturn's ring plane).
 */
export function bodyFromShip(
  body: Body,
  s: number,
  out: THREE.Vector3,
  sx = 0,
  sy = 0,
): THREE.Vector3 {
  bodyTourPosition(body, out);
  out.x -= sx;
  out.y -= sy;
  out.z += s;
  return out.multiplyScalar(LOCAL_PER_TOUR);
}

/** A body's radius in local units. */
export const localRadius = (body: Body) => tourRadius(body) * LOCAL_PER_TOUR;

/** The farthest a body is drawn from the camera (inside the 2 km far plane, behind every subject). */
export const SCALED_SPACE_MAX = 1450;

/**
 * Pull a body at `centre` (world) with `radius` in toward the camera so its centre is no farther
 * than `max`, shrinking it in proportion: the same angular size and screen position. Writes the
 * drawn centre into `out` and returns the drawn radius.
 */
export function scaledSpace(
  camera: THREE.Vector3,
  centre: THREE.Vector3,
  radius: number,
  out: THREE.Vector3,
  max = SCALED_SPACE_MAX,
): number {
  out.subVectors(centre, camera);
  const d = out.length();
  // the shell must stay in front of the far plane: the whole radius has to fit behind `max`
  const k = d > max ? max / d : 1;
  out.multiplyScalar(k).add(camera);
  return radius * k;
}

// ── SC07: Earth → Moon → Mars → the belt ─────────────────────────────────────────────────────

/**
 * Anchors around one planet's pass: the ship slows right down, so the approach, its moment beside
 * the ship and the look back each get their own scroll (first try: the Moon was big for 0.07
 * screens). `u` is the time it is abeam, `d` its tour distance, `r` its radius; `k` scales the
 * times (SC07's cruise has more screens per unit of route time since the craft stops, so its passes
 * use k 0.6 for the same scroll as before). `approach`: drop the far approach anchor (a craft stop
 * takes its place).
 */
function pass(
  u: number,
  d: number,
  r: number,
  k = 1,
  approach = true,
): Array<readonly [number, number]> {
  return [
    ...(approach ? [[u - 0.05 * k, d - 15 * r] as const] : []),
    [u - 0.02 * k, d - 3.3 * r],
    // 2026-12-12 (Raju: "while crossing the moon or other planets it still moves super fast"): the
    // ship crawls while the planet is beside it, where it swings across the view fastest
    [u - 0.01 * k, d - 0.8 * r],
    [u, d],
    [u + 0.01 * k, d + 0.8 * r],
    [u + 0.02 * k, d + 3.3 * r],
    ...(approach ? [[u + 0.06 * k, d + 10 * r] as const] : []),
  ];
}

/** The belt: about two fifths of the way from Mars to Jupiter. */
export const BELT_S = tourDistance('mars') + 0.4 * (tourDistance('jupiter') - tourDistance('mars'));

/**
 * Route time at which each planet is abeam (the pass). The legs carry craft stops (craft.ts; Raju,
 * 2026-12-08: the legs Earth → Moon → Mars "still look blank"), so the passes come later in route
 * time; SC07's cruise is longer in scroll to match (outboundTime.ts SECTION).
 */
export const SC07_PASS = { moon: 0.36, mars: 0.577 } as const;
/**
 * How long each SC07 pass lasts in route time (pass() k). 0.6 → 1.2 on 2026-12-12 (Raju: "while
 * crossing the moon or other planets it still moves super fast"); more would run into the craft
 * stops on either side.
 */
export const SC07_PASS_K = 1.2;

/** The craft the ship passes on SC07's legs (craft.ts), each with its slow-down. */
export const SC07_STOPS: readonly CraftStop[] = CRAFT_STOPS(
  tourDistance('moon'),
  tourRadius('moon'),
  tourDistance('mars'),
  tourRadius('mars'),
);

/**
 * SC07's route time u (outboundTime.ts storyU) → the ship's tour distance. Anchors: just off Earth;
 * a stop beside each craft; the Moon abeam; Mars abeam; the belt (u 0.7, where the chapter's own
 * belt begins). Interpolated in log distance with a monotone cubic, so the ship covers far ground
 * quickly between stops and slows as a planet or a craft comes alongside, never stopping or going
 * back.
 */
export const SC07_ANCHORS: ReadonlyArray<readonly [number, number]> = (() => {
  const moon = tourDistance('moon');
  const mars = tourDistance('mars');
  const anchors: Array<readonly [number, number]> = [
    [0, 260],
    ...SC07_STOPS.flatMap(stall),
    ...pass(SC07_PASS.moon, moon, tourRadius('moon'), SC07_PASS_K, false),
    ...pass(SC07_PASS.mars, mars, tourRadius('mars'), SC07_PASS_K, false),
    [0.7, BELT_S],
    [1, BELT_S + 2600],
  ];
  return anchors.sort((p, q) => p[0] - q[0]);
})();

/** Monotone cubic (Fritsch–Carlson) through (x, y) anchors, sorted by x; clamps outside. */
export function monotone(anchors: ReadonlyArray<readonly [number, number]>, x: number): number {
  const n = anchors.length;
  const first = anchors[0]!;
  const last = anchors[n - 1]!;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  const xs = anchors.map((a) => a[0]);
  const ys = anchors.map((a) => a[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i += 1) d.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!));
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i += 1) {
    const a = d[i - 1]!;
    const b = d[i]!;
    // weighted harmonic mean of the neighbouring slopes (Fritsch–Butland): never overshoots
    const h0 = xs[i]! - xs[i - 1]!;
    const h1 = xs[i + 1]! - xs[i]!;
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    m.push(a * b <= 0 ? 0 : (w1 + w2) / (w1 / a + w2 / b));
  }
  m.push(d[n - 2]!);
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]!) i += 1;
  const h = xs[i + 1]! - xs[i]!;
  const t = (x - xs[i]!) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * ys[i]! +
    (t3 - 2 * t2 + t) * h * m[i]! +
    (-2 * t3 + 3 * t2) * ys[i + 1]! +
    (t3 - t2) * h * m[i + 1]!
  );
}

const LOG_ANCHORS = SC07_ANCHORS.map(([u, s]) => [u, Math.log(s)] as const);
/** The ship's tour distance at SC07 route time u. */
export const sc07S = (u: number) => Math.exp(monotone(LOG_ANCHORS, u));

/** True angular radius (radians) of a body seen from a ship at tour distance s. */
export function angularRadius(body: Body, s: number): number {
  const v = bodyFromShip(body, s, new THREE.Vector3());
  return Math.asin(Math.min(1, localRadius(body) / v.length()));
}

/** Where SC07 leaves the ship (SC08 starts there). */
export const SC07_END_S = SC07_ANCHORS[SC07_ANCHORS.length - 1]![1];

// ── SC08: Jupiter and the project stations ───────────────────────────────────────────────────

const J = tourDistance('jupiter');
const JR = tourRadius('jupiter');
/** The ship parks with Jupiter ahead-right (about 18° across) while the camera visits the stations. */
export const JUPITER_PARK_S = J - 2.5 * JR;
/** SC08's time map: arrive (to 0.2), park (to 0.84), then on past Jupiter toward Saturn. */
const SC08_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, Math.log(SC07_END_S)],
  [0.2, Math.log(JUPITER_PARK_S)],
  [0.84, Math.log(JUPITER_PARK_S)],
  [1, Math.log(J + 3 * JR)],
];
export const sc08S = (t: number) => Math.exp(monotone(SC08_ANCHORS, t));

/** The direction from the parked ship to Jupiter's centre (local axes): the stations orbit round it. */
export function jupiterFromPark(out: THREE.Vector3): THREE.Vector3 {
  return bodyFromShip('jupiter', JUPITER_PARK_S, out).normalize();
}

// ── SC09: Saturn and the stack rings ─────────────────────────────────────────────────────────

const SA = tourDistance('saturn');
const SR = tourRadius('saturn');
export const SC08_END_S = J + 3 * JR;
const SC09_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, Math.log(SC08_END_S)],
  // edge-on: the ring plane is a line across the planet
  [0.3, Math.log(SA - 4.5 * SR)],
  // the rest point: rings open, the stack bands lit
  [0.75, Math.log(SA - 2 * SR)],
  [0.84, Math.log(SA - 1.6 * SR)],
  [1, Math.log(SA + 1.5 * SR)],
];
/** How far the ship climbs above the ring plane (tour units), so the rings open. */
export const SC09_RISE = 1.6 * SR;
const smooth01 = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** SC09: the ship's tour distance and its height above the flight line. */
export function sc09Pose(t: number): { s: number; y: number } {
  return {
    s: Math.exp(monotone(SC09_ANCHORS, t)),
    y: SC09_RISE * smooth01((t - 0.3) / 0.45),
  };
}

// ── sc09b-outer: Neptune ─────────────────────────────────────────────────────────────────────

/**
 * Time at which Neptune is abeam. Only Neptune is shown after Saturn (Raju, 2026-12-08: the last
 * planets "feel more empty and blank"; Uranus and Pluto removed, the chapter shortened), so the
 * ship crosses Uranus's orbit on the way without stopping.
 */
export const OUTER_PASS = { neptune: 0.5 } as const;
const OUTER_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, SA + 1.5 * SR],
  ...pass(OUTER_PASS.neptune, tourDistance('neptune'), tourRadius('neptune')),
  [1, tourDistance('neptune') + 30 * tourRadius('neptune')],
].map(([u, d]) => [u, Math.log(d)] as const);
/** The outer planets: the ship's tour distance, and its height (it comes down from SC09's climb). */
export function outerPose(t: number): { s: number; y: number } {
  return {
    s: Math.exp(monotone(OUTER_ANCHORS, t)),
    y: SC09_RISE * (1 - smooth01(t / 0.18)),
  };
}

// ── Between the planets ──────────────────────────────────────────────────────────────────────

/**
 * Space dust streaming past the ship: its drift (local units) as a pure function of the tour
 * distance, so it rushes by on the cruises and slows as a planet comes alongside, and runs back
 * exactly when scrolling back.
 */
export const dustDrift = (s: number) => s * 0.45;
