import * as THREE from 'three';
import { createShotState, sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import type { AspectClass } from '../types.ts';
import {
  CHASE_07_08,
  CHASE_08_09,
  LIGHT_07,
  blendShot,
  chaseShot,
  run,
  smooth,
} from '../handoff.ts';
import type { Vec3 } from '../handoff.ts';
import { jupiterFromPark } from '../space/tour.ts';

/**
 * SC08 Jupiter story data (no React; unit-tested). The three installations hold still in the
 * chapter's local frame; the camera visits each at the rest points in RESTS (the overlay panel sits
 * on the opposite side of the frame from the station: right, left, right, left).
 */
/**
 * Jupiter itself is the tour's (space/tour.ts): ahead-left, about 15° across, while the ship parks.
 * The stations' orbits are drawn round this point instead: 600 m from the parked ship toward
 * Jupiter's centre, so from the camera the arcs circle the planet.
 */
export const JUPITER = {
  position: (() => {
    const d = jupiterFromPark(new THREE.Vector3());
    return [-40 + d.x * 600, -8 + d.y * 600, 40 + d.z * 600] as const;
  })(),
} as const;
/** The Sun as SC07 has it, so Jupiter is lit the same on both sides of the boundary. */
export const SUN = LIGHT_07.direction;

/**
 * The ship (handoff.ts): it arrives from the belt behind the chase camera, slows and parks out of
 * shot while the camera visits the installations, then leaves for Saturn, which waits ahead.
 */
export const SHIP_START: Vec3 = [0, 0, 1000];
export const SHIP_PARK: Vec3 = [-40, -8, 40];
export const SHIP_EXIT: Vec3 = [-110, 14, -170];
export const ARRIVE = 0.2;
export const LEAVE = 0.84;
export function jupiterShip(t: number, out: THREE.Vector3): THREE.Vector3 {
  if (t <= ARRIVE) return run(SHIP_START, SHIP_PARK, t / ARRIVE, 'out', out);
  if (t < LEAVE) return out.set(...SHIP_PARK);
  return run(SHIP_PARK, SHIP_EXIT, (t - LEAVE) / (1 - LEAVE), 'in', out);
}

export type StationKind = 'traffic' | 'documents' | 'vault' | 'map';
export const STATIONS: ReadonlyArray<{
  readonly kind: StationKind;
  readonly position: readonly [number, number, number];
}> = [
  { kind: 'traffic', position: [-14, 3, -24] },
  { kind: 'documents', position: [9, 0, -30] },
  { kind: 'vault', position: [16, 14, -50] },
  { kind: 'map', position: [38, 4, -62] },
];

/** Where the camera rests at each installation; the overlay panels use the same points. */
export const RESTS = [0.23, 0.41, 0.59, 0.76] as const;

const keys: ShotKey[] = [
  { t: 0, position: [6, 10, 34], target: [14, -22, -150], fov: 56 },
  // station 1 on the left of the frame (panel on the right)
  { t: RESTS[0], position: [-4, 4, -6], target: [-9, 2.5, -24], fov: 44 },
  // station 2 on the right (panel on the left)
  { t: RESTS[1], position: [-2, 0, -10], target: [5, -2, -30], fov: 44 },
  // station 3 on the left again
  { t: RESTS[2], position: [8, 9, -20], target: [21, 13, -50], fov: 44 },
  // station 4 on the right
  { t: RESTS[3], position: [27, 4, -42], target: [34, 2, -62], fov: 44 },
  { t: 1, position: [12, 9, -6], target: [30, -4, -90], fov: 52 },
];

/**
 * Phones: the card fills the lower half, so each station is centred in the upper band instead of
 * sitting at a side of the frame (it was cut at the left edge), seen from a little further back.
 */
const pull = (k: ShotKey, s: readonly [number, number, number], k2: number): ShotKey => ({
  t: k.t,
  position: [
    s[0] + (k.position[0] - s[0]) * k2,
    s[1] + (k.position[1] - s[1]) * k2,
    s[2] + (k.position[2] - s[2]) * k2,
  ],
  // aim below the craft so it sits high in the frame, above the card
  target: [s[0], s[1] - 5, s[2]],
  fov: k.fov,
});
const portraitKeys: ShotKey[] = keys.map((k, i) => {
  const station = STATIONS[i - 1];
  return station && i >= 1 && i <= STATIONS.length ? pull(k, station.position, 1.35) : k;
});

const ship = new THREE.Vector3();
const chase = createShotState();
export function jupiterShot(t: number, out: ShotState, aspect: AspectClass = 'landscape'): void {
  sampleKeys(aspect === 'portrait' ? portraitKeys : keys, t, out);
  jupiterShip(t, ship);
  // arriving: the chase camera SC07 ended with, handing over to the first installation
  const arriving = 1 - smooth((t - 0.08) / 0.15);
  if (arriving > 0) {
    chaseShot(ship, CHASE_07_08, chase);
    blendShot(out, chase, arriving);
  }
  // leaving: back behind the ship, Saturn ahead, exactly as SC09 opens
  const leaving = smooth((t - LEAVE) / 0.1);
  if (leaving > 0) {
    chaseShot(ship, CHASE_08_09, chase);
    blendShot(out, chase, leaving);
  }
}
