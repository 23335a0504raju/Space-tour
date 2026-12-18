import * as THREE from 'three';
import { createShotState, sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { monotone } from '../space/tour.ts';
import { LOOK_BACK } from './solarSystem.ts';

/**
 * SC10 The Crossing story maths (no React; unit-tested). REALISM_PLAN step 6:
 *   0 … T_LOOK       the join from the outer planets and the look back at the Sun and the planets
 *   T_LOOK … T_HOLD  forward again: the black hole fills the screen (ray-traced, Gargantua.tsx)
 *   T_HOLD … T_SPECK the camera holds back while the ship falls on toward the disc and shrinks to a
 *                    speck, its engines a spark against the light
 *   T_SPECK … T_IN   the camera follows it down to the disc, skims low over it (Raju's Interstellar
 *                    still, 2026-12-09: the shadow's edge upper left, the disc's light filling the
 *                    frame, the ship a speck ahead), then turns to the hole and falls in (all black)
 *   T_HORIZON … T_IN inside the horizon (2026-12-18): the camera looks up and back at the universe
 *                    it left, squeezed into one shrinking bright circle, the ship a silhouette
 *                    against it, the disc's gas spiralling past; then it turns forward to the fall
 * REALISM_PLAN step 7:
 *   T_IN … T_MOUTH   the fall: streaks, the light at the end, out through the mouth (tunnel time u)
 *   T_MOUTH … T_GAL  the camera looks up as the ship climbs: the galaxy whole, across the sky
 *   T_GAL … T_TURN   the hold under it (GalaxySky.tsx)
 *   T_TURN … 1       down to the horizon: the painted sun and clouds rise into the frame, the world
 *                    is inked and painted, and it ends on SC11a's first picture
 * Everything is a pure function of t, so scrolling back is exact.
 *
 * The look back and the fall keep their own time `u` (the chapter's time before step 6), in which
 * the tunnel is laid out along z.
 */
export const TRAVEL = 220;
/** The ship's z in tunnel time u. */
const shipZU = (u: number) => -Math.min(1, Math.max(0, u)) * TRAVEL;

export const GATE = { z: -110, radius: 14 } as const;
/**
 * The fall ends at a mouth the trailing camera flies straight out of. Any longer and the camera,
 * which runs ~45 units behind the ship, swings out through the tunnel's side wall.
 */
export const TUNNEL = { start: -110, end: -150, radius: 11 } as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));

/**
 * SC10 in screens: the black hole's part (2.2 in step 6), the galaxy (+1, step 7) and the skim over
 * the disc (+0.4, inside the dive). Times are written in the units they were tuned in.
 */
export const SCREENS = 4.3;
const SKIM_SCREENS = 0.4;
/** Inside the horizon, between the crossing and the fall (2026-12-18). */
export const HORIZON_SCREENS = 0.7;
/** A step-6 time (fraction of its 2.2 screens), up to the dive. */
const hb = (x: number) => (x * 2.2) / SCREENS;
/** A step-7 time (fraction of the 3.2-screen chapter before the skim), from the fall on. */
const st = (x: number) => (x * 3.2 + SKIM_SCREENS + HORIZON_SCREENS) / SCREENS;
export const T_LOOK = hb(0.13);
export const T_HOLD = hb(0.34);
export const T_SPECK = hb(0.56);
/** x screens into the dive. */
const dv = (x: number) => T_SPECK + x / SCREENS;
export const T_IN = st(0.7 * (2.2 / 3.2));
/** The beat inside the horizon starts where the fall used to (the picture is black there). */
export const T_HORIZON = T_IN - HORIZON_SCREENS / SCREENS;
/** x screens after the fall begins (offsets tuned when the chapter was 3.6 screens). */
const fl = (x: number) => T_IN + x / SCREENS;
export const T_MOUTH = st(0.56);
export const T_GAL = st(0.66);
export const T_TURN = st(0.8);
/** The skim: low over the disc, between the descent to it and the turn to the hole. */
export const T_SKIM = dv(0.2);
export const T_SKIM_END = dv(0.48);
/** Tunnel time at T_LOOK (the look back's end), T_IN (just inside the gate), T_MOUTH (out). */
const U_LOOK = 0.2;
const U_IN = 0.71;
const U_MOUTH = 0.9;

/** Tunnel time u at chapter time t (piecewise linear, monotone; held at U_MOUTH after the mouth). */
export function tunnelU(t: number): number {
  const c = clamp01(t);
  if (c <= T_LOOK) return (c / T_LOOK) * U_LOOK;
  if (c >= T_MOUTH) return U_MOUTH;
  if (c >= T_IN) return U_IN + ((c - T_IN) / (T_MOUTH - T_IN)) * (U_MOUTH - U_IN);
  return U_LOOK + ((c - T_LOOK) / (T_IN - T_LOOK)) * (U_IN - U_LOOK);
}

/** Tunnel time u as chapter time (u ≤ U_MOUTH). */
const tOfU = (u: number) =>
  u <= U_LOOK
    ? (u / U_LOOK) * T_LOOK
    : u >= U_IN
      ? T_IN + ((u - U_IN) / (U_MOUTH - U_IN)) * (T_MOUTH - T_IN)
      : T_LOOK + ((u - U_LOOK) / (U_IN - U_LOOK)) * (T_IN - T_LOOK);

// ── the black hole ────────────────────────────────────────────────────────────────────────────
/** World direction of the hole (it is a sky object: no parallax, like the stars). */
export const HOLE_DIR = new THREE.Vector3(0, 0, -1);
/** The disc's axis: almost edge-on, its top face tipped 8° toward us and rolled a little. */
export const HOLE_N = new THREE.Vector3(0, 1, 0)
  .applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.14)
  .applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.07)
  .normalize();
export const HOLE_E1 = new THREE.Vector3(1, 0, 0).addScaledVector(HOLE_N, -HOLE_N.x).normalize();

/**
 * Camera distance from the hole (horizon radii), anchors in log distance: a ring ahead at the
 * join, screen-filling for the hold, then the dive (inside the disc's outer edge from ~15 Rs,
 * over the disc, into the shadow); at 1 Rs every ray falls in and the picture is black.
 */
const DIST_ANCHORS: ReadonlyArray<readonly [number, number]> = (
  [
    [0, 70],
    [T_LOOK, 48],
    [hb(0.25), 24],
    [T_HOLD, 20],
    [T_SPECK, 17],
    [T_SKIM, 6.4],
    [T_SKIM_END, 4.8],
    [dv(0.6), 2.6],
    [dv(0.655), 1],
    [dv(0.69), 0.9],
  ] as const
).map(([t, d]) => [t, Math.log(d)] as const);
export const holeDistAt = (t: number) => Math.exp(monotone(DIST_ANCHORS, t));
/** Where the outer planets show it (SC09b's last stretch): SC10's first distance. */
export const HOLE_DIST_START = 70;

/**
 * Off the line to the hole, in the dive: the camera's angle round the disc from where it started
 * (φ, along the disc's turning), its elevation over the disc plane (β), and where it looks: the
 * hole α to the left of the view's centre and δ above it (radians). Before the dive φ, α, δ are 0
 * and β is the approach's (the disc tipped 8° to us), so the camera is on the line.
 */
const E2 = new THREE.Vector3().crossVectors(HOLE_N, HOLE_E1);
const START = HOLE_DIR.clone().negate();
const PHI0 = Math.atan2(START.dot(E2), START.dot(HOLE_E1));
const BETA0 = Math.asin(START.dot(HOLE_N));
const deg = (d: number) => (d * Math.PI) / 180;
const PHI_KEYS = [
  [T_SPECK, PHI0],
  [T_SKIM, PHI0 + 0.3],
  [T_SKIM_END, PHI0 + 1.15],
  [dv(0.6), PHI0 + 1.4],
  [dv(0.66), PHI0 + 1.46],
] as const;
const BETA_KEYS = [
  [T_SPECK, BETA0],
  [T_SKIM, 0.05],
  [T_SKIM_END, 0.045],
  [dv(0.66), 0.07],
] as const;
const ALPHA_KEYS = [
  [T_SPECK, 0],
  [T_SKIM, deg(50)],
  [T_SKIM_END, deg(54)],
  [dv(0.6), deg(18)],
  [dv(0.66), 0],
] as const;
const DELTA_KEYS = [
  [T_SPECK, 0],
  [T_SKIM, deg(13)],
  [T_SKIM_END, deg(12)],
  [dv(0.6), deg(4)],
  [dv(0.66), 0],
] as const;

/** The camera in the hole's frame (Rs; world axes: the hole is a sky object). */
export function holePosAt(t: number, out: THREE.Vector3): THREE.Vector3 {
  const r = holeDistAt(t);
  const phi = monotone(PHI_KEYS, t);
  const beta = monotone(BETA_KEYS, t);
  return out
    .copy(HOLE_E1)
    .multiplyScalar(Math.cos(phi))
    .addScaledVector(E2, Math.sin(phi))
    .multiplyScalar(Math.cos(beta))
    .addScaledVector(HOLE_N, Math.sin(beta))
    .multiplyScalar(r);
}
const pScratch = new THREE.Vector3();
const tScratch = new THREE.Vector3();
/** Where the camera looks in the dive: the hole α left of and δ above the view's centre. */
function diveLook(t: number, out: THREE.Vector3): THREE.Vector3 {
  holePosAt(t, pScratch).normalize();
  // the hole, and the way round the disc (the hole is on the left of it)
  out.copy(pScratch).negate();
  tScratch.crossVectors(HOLE_N, pScratch).normalize();
  const a = monotone(ALPHA_KEYS, t);
  const d = monotone(DELTA_KEYS, t);
  out.multiplyScalar(Math.cos(a)).addScaledVector(tScratch, Math.sin(a)).normalize();
  return out.multiplyScalar(Math.cos(d)).addScaledVector(HOLE_N, -Math.sin(d)).normalize();
}
/**
 * The Sun and the planets (the look back) are behind the camera until the dive turns it round the
 * disc: they are gone from then (out of shot as it starts), or they would stand over the shadow.
 */
export const lookBackShownAt = (t: number) => t <= T_SPECK;
/** The edge's dust (world points, unlensed) goes as the camera dives: over the disc it is wrong. */
export const dustAt = (t: number) =>
  t < T_SPECK || t >= T_IN ? 1 : 1 - span(t, T_SPECK, dv(0.12));
/** The disc's fine turbulence: only while the camera is close over it. */
export const holeDetailAt = (t: number) =>
  span(t, dv(0.05), T_SKIM) * (1 - span(t, dv(0.6), dv(0.66)));

/** The disc is already blazing when the story begins; it brightens a little on approach. */
export const gateOpen = (t: number) => 0.9 + 0.1 * span(t, 0, 0.3);
/** The hole pass is drawn until the camera is inside (the fall takes over, all black between). */
export const holeFadeAt = (t: number) => (t < T_HORIZON ? 1 : 0);

/** Warm light from the disc on the ship while it heads in (none in the look back). */
export const discLightAt = (t: number) =>
  span(t, hb(0.16), hb(0.28)) * (1 - span(t, T_SPECK - hb(0.04), T_SPECK)) +
  span(t, dv(0.1), T_SKIM) * (1 - span(t, T_SKIM_END, dv(0.58)));

/**
 * The star points are unlensed: they would show over the shadow. They go out as the camera turns
 * back to the hole and return, fainter, in the fall: out here the sky is intergalactic.
 */
export const starPointsAt = (t: number) =>
  Math.min(1 - span(t, hb(0.15), hb(0.24)) + 0.6 * span(t, T_IN, fl(0.065)), spaceSkyAt(t));
/**
 * The Milky Way photograph is the sky from inside the galaxy: once through the hole the ship is
 * outside it, looking at it whole, so the photograph is gone (it goes while the screen is black).
 */
export const deepSkyAt = (t: number) => (t < T_HORIZON ? 1 : 0);

// ── the ship ──────────────────────────────────────────────────────────────────────────────────
/** How far the ship falls ahead of the camera's hold (world units, 0 before T_HOLD). */
export const FALL_AHEAD = 1050;
/** Speed (units per chapter t) the ship keeps from the look back. */
const CRUISE = (TRAVEL * U_LOOK) / T_LOOK;
/** How far behind the ship is when the camera, inside, catches up with it again. */
const CATCH = 650;
/**
 * The painted world beyond (sun, clouds) sits this much further down the flight line than before
 * step 7, so the ship can fly on under the galaxy; the end picture relative to the ship is the same.
 */
export const BEYOND_DZ = -400;
/** Where the ship ends (SC11a's ship starts at its own origin: the join is relative to it). */
export const SHIP_END_Z = -TRAVEL + BEYOND_DZ;

/** After the fall: z (on through the hold, at SC11a's speed of 98 units a screen at the end). */
const Z_TAIL: ReadonlyArray<readonly [number, number]> = [
  [T_IN, shipZU(U_IN)],
  [T_MOUTH, shipZU(U_MOUTH)],
  [T_GAL, -300],
  [T_TURN, -450],
  [st(0.94), -600],
  [1, SHIP_END_Z],
];
/** ...and height: it climbs toward the galaxy, then comes down to the painted cloud tops. */
const Y_TAIL: ReadonlyArray<readonly [number, number]> = [
  [T_MOUTH, 0],
  [st(0.64), 36],
  [T_TURN, 44],
  [st(0.9), 8],
  [st(0.95), 0],
  [1, 0],
];

export function shipZ(t: number): number {
  const c = clamp01(t);
  if (c <= T_LOOK) return shipZU(tunnelU(c));
  if (c >= T_IN) return monotone(Z_TAIL, c) - CATCH * (1 - span(c, T_IN, fl(0.19)));
  const base = shipZU(U_LOOK) - CRUISE * (Math.min(c, T_SPECK) - T_LOOK);
  const s = clamp01((c - T_HOLD) / (T_SPECK - T_HOLD));
  return base - FALL_AHEAD * Math.pow(s, 2.4);
}
export const shipY = (t: number) => (t <= T_MOUTH ? 0 : monotone(Y_TAIL, t));
/**
 * The ship is drawn but for the end of the dive: it leads the camera down and over the disc, then
 * its spark goes out against the shadow (it is in the hole first) and it is drawn again in the fall.
 */
export const SHIP_GONE = dv(0.645);
export const shipShownAt = (t: number) => t <= SHIP_GONE || t >= T_IN || horizonShipShown(t);
/** Engine level: the burn goes up as it falls in, so the speck stays a spark. */
export const engineAt = (t: number) =>
  0.5 +
  0.5 * span(t, T_HOLD - hb(0.02), T_HOLD + hb(0.06)) -
  0.4 * span(t, T_MOUTH, T_GAL) -
  (t < T_IN ? span(t, dv(0.57), SHIP_GONE) : 0);

// ── the galaxy, the painted world, the style ─────────────────────────────────────────────────
/** Direction of the galaxy's centre: high up ahead-left, where the camera looks in the hold. */
export const GALAXY_DIR = new THREE.Vector3(-0.3, 1.75, -1).normalize();
/**
 * Its disc's axis: seen 55° from face-on, the far side tipped up (away from the horizon), the
 * near side toward the ship.
 */
export const GALAXY_N = (() => {
  const up = new THREE.Vector3(0, 1, 0);
  const u = up.addScaledVector(GALAXY_DIR, -GALAXY_DIR.y).normalize();
  const i = (55 * Math.PI) / 180;
  return GALAXY_DIR.clone()
    .multiplyScalar(-Math.cos(i))
    .addScaledVector(u, -Math.sin(i))
    .normalize();
})();
/** Camera distance from its centre in disc radii (about 33° from the centre to the rim). */
export const GALAXY_DIST = 1.85;
/** The galaxy is drawn once the ship is through (out of shot until the camera looks up) until the
 * camera has come down to the horizon (out of shot again). */
export const galaxyAt = (t: number) => (t < T_IN ? 0 : 1 - span(t, st(0.88), st(0.895)));
/** The painted sun and clouds: there once the camera looks up (out of shot below the frame). */
export const beyondShownAt = (t: number) => t >= T_GAL - 0.02;

/**
 * 0 realistic · 1 ink line art · 2 cel colour. The flight under the galaxy is real; the world is
 * inked as the camera comes down to the horizon and painted as the ship reaches the cloud tops.
 */
export const T_OUT = st(0.955);
export const styleAt = (t: number) => span(t, st(0.87), st(0.92)) + span(t, st(0.92), T_OUT);
/** The space sky is gone before the colour comes in (a part-strength star inks as a dark dot). */
export const spaceSkyAt = (t: number) => 1 - span(t, st(0.87), st(0.92));
/**
 * Dark pixels are open space (the style pass paints sky over them) until the picture is painted;
 * from there the background is left empty for the painted sky, as in SC11.
 */
export const emptySkyAt = (t: number) => t >= T_OUT;
export const backdropAt = (t: number) => 1 - span(t, T_OUT, st(0.995));

// ── the camera ────────────────────────────────────────────────────────────────────────────────
const BACK = LOOK_BACK.toArray() as [number, number, number];
/** The tunnel-time shots (relative to the ship's z in u): the join, the look back, the tunnel. */
const tunnelKeys: ShotKey[] = [
  // the join from the outer planets (handoff.ts): behind the ship, the hole a ring ahead
  { t: 0, position: [18, 6, 52], target: [0, 0, -60], fov: 48 },
  // the look back (Raju, 2026-11-22; restored 2026-12-08): round past the bow to the Sun and the
  // planets behind us, with their orbits
  { t: 0.07, position: [30, 9, 4], target: [BACK[0] * 0.5, BACK[1] * 0.5, BACK[2] * 0.5], fov: 54 },
  { t: 0.13, position: [-12, 6, -30], target: BACK, fov: 62 },
  { t: 0.2, position: [-15, 7, -33], target: BACK, fov: 62 },
  { t: 0.3, position: [22, 8, 54], target: [0, 0, -50], fov: 50 },
  { t: 0.48, position: [14, 6, 46], target: [0, 0, -50], fov: 54 },
  { t: 0.7, position: [4, 5, 40], target: [0, 0, -50], fov: 60 },
  // stays near the axis until it is out of the tunnel's mouth (rho < 9.5 while z > TUNNEL.end)
  { t: 0.9, position: [-6, 6, 46], target: [0, 2, -40], fov: 54 },
];
function tunnelShot(u: number, out: ShotState): void {
  sampleKeys(tunnelKeys, u, out);
  const z = shipZU(u);
  out.position.z += z;
  out.target.z += z;
}

const pose = (u: number): ShotKey => {
  const s = createShotState();
  tunnelShot(u, s);
  return {
    t: tOfU(u),
    position: s.position.toArray() as [number, number, number],
    target: s.target.toArray() as [number, number, number],
    fov: s.fov,
  };
};
const HOLD_Z = shipZU(U_LOOK) - CRUISE * (T_HOLD - T_LOOK) + 50;
/**
 * Between the look back and the fall the camera is in world terms (the hole is in the sky): it
 * swings forward behind the ship, holds while the ship falls away (the hole straight ahead, the
 * ship below it, sinking into the shadow), and moves on a little as the dive starts.
 */
const holeKeys: ShotKey[] = [
  pose(U_LOOK),
  { t: hb(0.205), position: [16, 8, HOLD_Z + 20], target: [0, 0, HOLD_Z - 300], fov: 46 },
  { t: hb(0.27), position: [6, 6, HOLD_Z + 4], target: [0, 1.5, HOLD_Z - 500], fov: 42 },
  { t: T_HOLD, position: [3, 5, HOLD_Z], target: [0, 1.2, HOLD_Z - 600], fov: 40 },
  // looking straight at the hole: the dive's turns start from here (diveLook)
  { t: T_SPECK, position: [1, 3.5, HOLD_Z - 8], target: [1, 3.5, HOLD_Z - 608], fov: 40 },
  // in the dive only the position and the field count: the look is diveLook's
  { t: T_SKIM, position: [0.5, 3.2, HOLD_Z - 15], target: [0, 0, HOLD_Z - 600], fov: 52 },
  { t: T_SKIM_END, position: [0, 3, HOLD_Z - 22], target: [0, 0, HOLD_Z - 600], fov: 52 },
  // in the black, at the place the fall starts from (the look is still the dive's)
  { ...pose(U_IN), t: T_HORIZON, fov: 54 },
];
const lookDir = new THREE.Vector3();
/** The camera's look in the dive: straight at the hole as it falls in (the horizon beat turns it). */
function holeShot(t: number, out: ShotState): void {
  sampleKeys(holeKeys, t, out);
  if (t <= T_SPECK) return;
  diveLook(t, lookDir);
  out.target.copy(out.position).addScaledVector(lookDir, 600);
}

// ── inside the horizon ────────────────────────────────────────────────────────────────────────
/** Local time of the beat inside the horizon (0 at the crossing's black, 1 where the fall starts). */
export const horizonH = (t: number) => clamp01((t - T_HORIZON) / (T_IN - T_HORIZON));
/** Back out the way the ship came: the camera's place in the hole's frame as it crossed (world). */
export const HORIZON_OUT = holePosAt(T_HORIZON, new THREE.Vector3()).normalize();
/** Across and up, round that direction (HORIZON_OUT's frame; the up is the disc's axis). */
export const HORIZON_SIDE = new THREE.Vector3().crossVectors(HOLE_N, HORIZON_OUT).normalize();
const HORIZON_UP = new THREE.Vector3().crossVectors(HORIZON_OUT, HORIZON_SIDE).normalize();
const FALL_POSE = pose(U_IN);
const H_POS = new THREE.Vector3(...FALL_POSE.position);
/** The look back: 10° under the circle's centre, so it sits high in the frame over the ship. */
const H_BACK = HORIZON_OUT.clone()
  .multiplyScalar(Math.cos(deg(10)))
  .addScaledVector(HORIZON_UP, -Math.sin(deg(10)));
/** ...and its slow drift while the circle shrinks. */
const H_BACK2 = H_BACK.clone().addScaledVector(HORIZON_SIDE, 0.06).normalize();
/** On the way round: up and across (never straight up, where the camera's roll is undefined). */
const H_TURN = HORIZON_OUT.clone()
  .multiplyScalar(-0.2)
  .addScaledVector(HORIZON_UP, 0.75)
  .addScaledVector(HORIZON_SIDE, 0.6)
  .normalize();
const hT = (h: number) => T_HORIZON + h * (T_IN - T_HORIZON);
const hKey = (h: number, dir: THREE.Vector3, fov: number): ShotKey => ({
  t: hT(h),
  position: FALL_POSE.position,
  target: [H_POS.x + dir.x * 400, H_POS.y + dir.y * 400, H_POS.z + dir.z * 400],
  fov,
});
/** The camera holds its place; only its look turns: ahead, up and round, back, then to the fall. */
const horizonKeys: ShotKey[] = [
  hKey(0, HORIZON_OUT.clone().negate(), 54),
  hKey(0.28, H_TURN, 56),
  hKey(0.44, H_BACK, 50),
  hKey(0.74, H_BACK2, 48),
  FALL_POSE,
];

/** The circle's angular radius (radians): half the sky at the crossing, a bright point at the end. */
const RADIUS_ANCHORS: ReadonlyArray<readonly [number, number]> = (
  [
    [0, 1.7],
    [0.3, 1.0],
    [0.55, 0.42],
    [0.8, 0.15],
    [1, 0.06],
  ] as const
).map(([h, r]) => [h, Math.log(r)] as const);
export const horizonRadiusAt = (t: number) => Math.exp(monotone(RADIUS_ANCHORS, horizonH(t)));
/** Its light concentrates as it shrinks. */
export const horizonBoostAt = (t: number) => 1 + 3 * Math.pow(1 - horizonRadiusAt(t) / 1.7, 1.6);
/** The disc's gas streaming past: in from the black, out as the camera turns to the fall. */
export const horizonGasAt = (t: number) => {
  const h = horizonH(t);
  return span(h, 0.02, 0.16) * (1 - span(h, 0.86, 0.98));
};
/** The pass: drawn through the beat, gone to black just before the fall (which reveals from black). */
export const horizonShownAt = (t: number) => t >= T_HORIZON && t < T_IN;
export const horizonRevealAt = (t: number) => 1 - span(horizonH(t), 0.92, 1);
/** The streamers' story turn (the clock only adds their flow). */
export const horizonSpinAt = (t: number) => horizonH(t) * 1.2;
/** Light from the circle on the ship's back while it is in front of it. */
export const horizonLightAt = (t: number) => {
  const h = horizonH(t);
  return t >= T_HORIZON && t < T_IN ? span(h, 0.24, 0.42) * (1 - span(h, 0.8, 0.9)) : 0;
};
/** The ship is drawn in front of the circle only while the camera faces it (out of shot either side). */
export const H_SHIP_IN = 0.34;
export const H_SHIP_OUT = 0.96;
const horizonShipShown = (t: number) => {
  const h = horizonH(t);
  return t >= T_HORIZON && t < T_IN && h >= H_SHIP_IN && h <= H_SHIP_OUT;
};
const H_NOSE = HORIZON_OUT.clone().negate().addScaledVector(HORIZON_SIDE, 0.9).normalize();
const H_SHIP_Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), H_NOSE);
/**
 * The ship in the horizon beat: on the look back, between the camera and the circle, drifting
 * closer as it falls (it is the camera that fell in first, and looks up at it). Returns false
 * outside the beat.
 */
export function horizonShip(t: number, pos: THREE.Vector3, quat: THREE.Quaternion): boolean {
  if (t < T_HORIZON || t >= T_IN) return false;
  const h = horizonH(t);
  const k = span(h, 0.34, 0.86);
  const dist = 130 - 30 * k;
  // under the circle's centre and drifting down across its ring as it shrinks
  pos
    .copy(H_POS)
    .addScaledVector(H_BACK, dist)
    .addScaledVector(HORIZON_SIDE, 10 - 14 * k)
    .addScaledVector(HORIZON_UP, -dist * (0.06 + 0.06 * k));
  quat.copy(H_SHIP_Q).multiply(SHIP_BASE);
  return true;
}

/** A camera offset from the ship and the point it looks at, relative to the ship. */
const lookAt = (
  t: number,
  position: [number, number, number],
  dir: THREE.Vector3,
  fov: number,
): ShotKey => ({
  t,
  position,
  target: [position[0] + dir.x * 400, position[1] + dir.y * 400, position[2] + dir.z * 400],
  fov,
});
/**
 * After the mouth, relative to the ship (x 0, shipY, shipZ): the camera drops below and behind it
 * and looks up at the galaxy, the ship above in the lower frame; holds; then comes up behind the
 * ship and down to the horizon, ending on SC11a's first camera ([-22, 9, 52] → [0, 3, -30], 50°).
 */
/** In the hold the camera looks up at 48°, toward the galaxy: its centre high in the frame. */
const HOLD_LOOK = (() => {
  const h = Math.hypot(GALAXY_DIR.x, GALAXY_DIR.z);
  return new THREE.Vector3(
    GALAXY_DIR.x / h,
    Math.tan((48 * Math.PI) / 180),
    GALAXY_DIR.z / h,
  ).normalize();
})();
const tailKeys: ShotKey[] = [
  { t: T_MOUTH, position: [-6, 6, 46], target: [0, 2, -40], fov: 54 },
  // falling back and under the ship as the camera tips up
  { t: st(0.6), position: [-30, -24, 100], target: [-60, 150, -160], fov: 58 },
  // ~200 below and behind: the ship a silhouette low in the frame, the galaxy whole above it
  lookAt(T_GAL, [-70, -78, 170], HOLD_LOOK, 64),
  lookAt(T_TURN, [-62, -72, 160], HOLD_LOOK.clone().add(new THREE.Vector3(0.04, 0.02, 0)), 64),
  { t: st(0.89), position: [-18, 5, 50], target: [0, -2, -70], fov: 52 },
  { t: 1, position: [-22, 9, 52], target: [0, 3, -30], fov: 50 },
];

export function crossingShot(t: number, out: ShotState): void {
  if (t <= T_LOOK || (t >= T_IN && t <= T_MOUTH)) tunnelShot(tunnelU(t), out);
  else if (t >= T_HORIZON && t < T_IN) sampleKeys(horizonKeys, t, out);
  else if (t < T_IN) holeShot(t, out);
  else {
    sampleKeys(tailKeys, t, out);
    const y = shipY(t);
    const z = shipZ(t);
    out.position.y += y;
    out.target.y += y;
    out.position.z += z;
    out.target.z += z;
  }
}

const shotA = createShotState();
const shotB = createShotState();
const fwd = new THREE.Vector3(0, 0, -1);
const turn = new THREE.Quaternion();
const SHIP_BASE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
/**
 * The ship in the dive leads the camera: where it was as the camera lost it (a speck straight
 * ahead) turned with the camera's look, so it stays a speck in the middle of the frame, nose away.
 * Returns false outside the dive (the ship is then at (0, shipY, shipZ), unturned, or, inside the
 * horizon, where horizonShip puts it).
 */
export function diveShip(t: number, pos: THREE.Vector3, quat: THREE.Quaternion): boolean {
  if (t <= T_SPECK || t >= T_HORIZON) return false;
  crossingShot(T_SPECK, shotA);
  pos.set(0, 0, shipZ(T_SPECK)).sub(shotA.position);
  crossingShot(t, shotB);
  lookDir.copy(shotB.target).sub(shotB.position).normalize();
  turn.setFromUnitVectors(fwd, lookDir);
  pos.applyQuaternion(turn).add(shotB.position);
  quat.copy(turn).multiply(SHIP_BASE);
  return true;
}
