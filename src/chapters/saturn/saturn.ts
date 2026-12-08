import * as THREE from 'three';
import { createShotState, sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { CHASE_08_09, CHASE_09_10, blendShot, carry, chaseShot, run, smooth } from '../handoff.ts';
import { GATE } from '../crossing/crossing.ts';
import type { Vec3 } from '../handoff.ts';

/**
 * SC09 Saturn story data (no React; unit-tested). Band highlights and the camera are pure functions
 * of story time t. `SATURN` and `SUN` are the old local system's, still drawn by SC10's look back
 * (SolarSystem.tsx); SC09 itself shows the tour's Saturn.
 */
export const SATURN = { radius: 40, ringInner: 54, ringOuter: 112, tilt: 0.1 } as const;
/** Direction to the Sun: behind and a little above the planet, as seen from the camera. */
export const SUN = [-0.3, 0.22, -1] as const;

/** Radial ranges (0 = inner edge, 1 = outer edge), one per stack group; the gap sits between 3 and 4. */
export const BAND_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0, 0.2],
  [0.2, 0.4],
  [0.4, 0.58],
  [0.62, 0.8],
  [0.8, 1],
];
export const GAP: readonly [number, number] = [0.58, 0.62];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);

/** Highlight level 0..1 of band `i`: they light one after another and all stay lit at the rest point. */
export const bandLevel = (i: number, t: number) => ease(clamp01((t - (0.14 + i * 0.1)) / 0.1));

/**
 * Camera offsets from the ship (REALISM_PLAN step 4b): Saturn is the tour's, ahead-right and below
 * (space/tour.ts). The ship arrives level with the ring plane (a thin line across the planet), then
 * climbs above it so the rings open; at the rest point the planet and its lit bands sit on the right
 * of the frame, clear of the card on the left.
 */
const keys: ShotKey[] = [
  { t: 0, ...CHASE_08_09 },
  // edge-on, far ahead-right
  { t: 0.3, position: [-16, 10, 70], target: [135, -69, -261], fov: 40 },
  { t: 0.55, position: [16, 26, 62], target: [130, -200, -200], fov: 48 },
  // rest: rings open below-right; the aim sits left of the planet so it lands on the right half
  { t: 0.75, position: [24, 30, 60], target: [99, -201, -225], fov: 58 },
  { t: 1, position: [26, 31, 58], target: [100, -195, -235], fov: 58 },
];

/**
 * The ship arrives from Jupiter (handoff.ts): it opens behind the chase camera exactly where SC08
 * left it, slows, and holds off the rings while the camera rises.
 */
export const SHIP_START: Vec3 = [-12, -10.5, 200];
export const SHIP_PARK: Vec3 = [-34, -14, 105];
export const ARRIVE = 0.3;
/** On toward the edge of the system: up over the rings and past the planet. */
export const SHIP_EXIT: Vec3 = [-150, 60, -260];
export const LEAVE = 0.84;
export function saturnShip(t: number, out: THREE.Vector3): THREE.Vector3 {
  if (t <= ARRIVE) return run(SHIP_START, SHIP_PARK, t / ARRIVE, 'out', out);
  if (t < LEAVE) return out.set(...SHIP_PARK);
  return run(SHIP_PARK, SHIP_EXIT, (t - LEAVE) / (1 - LEAVE), 'in', out);
}
/** SC10's black hole (on its flight line, GATE.z ahead of its ship) carried into this frame. */
export const HOLE_AHEAD: Vec3 = carry(SHIP_EXIT, [0, 0, GATE.z], [0, 0, 0]);
/** The hole is drawn only for the way out (from the end of the rest point, out of shot). */
export const HOLE_FROM = 0.8;

const ship = new THREE.Vector3();
const chase = createShotState();
export function saturnShot(t: number, out: ShotState): void {
  sampleKeys(keys, t, out);
  saturnShip(t, ship);
  out.position.add(ship);
  out.target.add(ship);
  // the opening chases the ship (as SC08 ended), then hands over to the keys
  const w = 1 - smooth((t - 0.04) / 0.2);
  if (w > 0) {
    chaseShot(ship, CHASE_08_09, chase);
    blendShot(out, chase, w);
  }
  // the way out: behind the ship again, the black hole ahead, exactly as SC10 opens
  const leaving = smooth((t - LEAVE) / 0.1);
  if (leaving > 0) {
    chaseShot(ship, CHASE_09_10, chase);
    blendShot(out, chase, leaving);
  }
}
