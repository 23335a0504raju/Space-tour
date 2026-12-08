import * as THREE from 'three';
import { sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { CHASE_09_10 } from '../handoff.ts';
import { OUTER_PASS } from '../space/tour.ts';
import { GATE } from '../crossing/crossing.ts';

/**
 * sc09b-outer · The Outer Planets (docs/REALISM_PLAN.md step 4c; pure, unit-tested). Between Saturn
 * and the black hole: Uranus, Neptune and Pluto each pass huge beside the ship on the starboard side,
 * one at a time (space/tour.ts outerPose). It opens on the very picture SC09 ends with and ends on
 * the one SC10 opens with: behind the ship, the black hole a small ring ahead (handoff.ts).
 */

/** Local flight: the ship's z down the flight line (the planets come from the tour, not from this). */
export const TRAVEL = 300;
export const shipZ = (t: number) => -Math.min(1, Math.max(0, t)) * TRAVEL;

/** SC10's black hole, carried into this frame: GATE.z ahead of where the ship ends. */
export const HOLE_AHEAD: readonly [number, number, number] = [0, 0, shipZ(1) + GATE.z];
/** The hole is drawn only for the last stretch, after Pluto has gone behind (out of shot before). */
export const HOLE_FROM = 0.9;

type Pose = Pick<ShotKey, 'position' | 'target' | 'fov'>;
/** One planet's pass, as in SC07: on a long lens ahead, beside the ship, then the look back. */
function passKeys(t: number, above: boolean): ShotKey[] {
  const y = above ? -1 : 1;
  const approach: Pose = {
    position: [-18, 7 - (above ? 3 : 0), 46],
    target: [30, -6 * y, -80],
    fov: 44,
  };
  const beside: Pose = { position: [-75, 14 * y, 34], target: [80, -14 * y, 15], fov: 54 };
  const behind: Pose = { position: [-40, 12 * y, -95], target: [40, -10 * y, 60], fov: 52 };
  const cruise: Pose = { position: [-16, 6, 44], target: [10, 0, -90], fov: 54 };
  return [
    { t: t - 0.05, ...approach },
    { t, ...beside },
    { t: t + 0.035, ...behind },
    { t: t + 0.1, ...cruise },
  ];
}

const keys: ShotKey[] = [
  // SC09's last picture (handoff.ts)
  { t: 0, ...CHASE_09_10 },
  ...passKeys(OUTER_PASS.uranus, false),
  ...passKeys(OUTER_PASS.neptune, true),
  ...passKeys(OUTER_PASS.pluto, false).slice(0, 3),
  { t: 0.93, position: [-16, 6, 44], target: [10, 0, -90], fov: 54 },
  // SC10's first picture: the black hole ahead
  { t: 1, ...CHASE_09_10 },
];

const ship = new THREE.Vector3();
/** Camera at story time t: offsets from the ship, carried down its flight line. */
export function outerShot(t: number, out: ShotState): void {
  sampleKeys(keys, t, out);
  ship.set(0, 0, shipZ(t));
  out.position.add(ship);
  out.target.add(ship);
}
