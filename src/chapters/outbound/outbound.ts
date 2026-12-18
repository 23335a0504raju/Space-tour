import { sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { CHASE_06_07, LIGHT_07 } from '../handoff.ts';
import { routeZ, storyU } from './outboundTime.ts';
import { SC07_STOPS, sc07S } from '../space/tour.ts';
import { stopKeys } from '../space/craft.ts';
import { OUTPOSTS, hologram } from './outposts.ts';

/**
 * SC07 Outbound story maths (no React/three scene code; unit-tested). The ship flies down -z,
 * slowing beside each craft (the first five carry the Spotmies sites, outposts.ts), and crawls
 * through the belt (time map in outboundTime.ts).
 * Everything is a pure function of t, so reverse scrolling is exact.
 */
export { EXIT, TRAVEL, routeZ } from './outboundTime.ts';
/** The ship's position along the route at chapter time t. */
export const shipZ = (t: number) => routeZ(storyU(t));
export const END_Z = shipZ(1);

/**
 * Earth, the Moon and Mars are the tour's (space/tour.ts): real proportions, passed one at a time,
 * huge beside the ship (Raju, 2026-12-08). Only the belt and Jupiter ahead stay in this frame.
 */
export const BELT = { centre: [0, 0, -840] as const, spread: [300, 50, 230] as const } as const;
/**
 * The belt flying in (Raju, 2026-12-08: "the asteroids suddenly appeared"): the belt sits in this
 * frame round the route at u 0.7, so drawn as soon as it was needed it popped in all round the
 * ship. Now it starts BELT_APPROACH.far metres further ahead at route time BELT_APPROACH.from (past
 * the Mars Reconnaissance Orbiter) and closes in, easing, until it is in place at u 0.7: rocks come
 * up from the distance, small first, as the ship flies into the belt. Returns the belt's extra z
 * offset (negative: ahead).
 */
export const BELT_APPROACH = { from: 0.662, to: 0.7, far: 1600 } as const;
export function beltApproach(u: number): number {
  const k = Math.min(
    1,
    Math.max(0, (u - BELT_APPROACH.from) / (BELT_APPROACH.to - BELT_APPROACH.from)),
  );
  // fast while far, slowing as it arrives (the ship decelerating into the belt)
  return k >= 1 ? 0 : -BELT_APPROACH.far * (1 - k) ** 2;
}

/** Sun direction (unit-ish): the tour's one Sun, behind-left (handoff.ts LIGHT_07). */
export const SUN = LIGHT_07.direction;

/** Keys in time order (the craft stops' keys are spliced in among the hand-placed ones). */
const byTime = (keys: ShotKey[]) => keys.sort((p, q) => p.t - q.t);

const CHASE: Omit<ShotKey, 't'> = { position: [-20, 7, 46], target: [4, 0, -90], fov: 54 };

/**
 * Camera offsets relative to the ship (position, then look-at offset). Route times: the craft stops
 * (space/craft.ts) and the passes (space/tour.ts SC07_PASS: Moon 0.36, Mars 0.577).
 */
const rel: ShotKey[] = byTime([
  // SC06's departure chase (handoff.ts): below-behind, looking up past the ship
  { t: 0, ...CHASE_06_07 },
  // (2026-12-18: the look back over the stern at t 0.03 is gone. Between this key and the first
  // craft stop it made two half turns in a third of a screen: one wheel notch spun the view.)
  // each craft stop: the eye beside the ship, the view following the craft past it
  // (the five with a site look a little to starboard, so craft and hologram clear the card)
  ...SC07_STOPS.flatMap((stop, i) =>
    stopKeys(stop, sc07S, OUTPOSTS.some((o) => o.craftStop === i) ? hologram(stop).aim : 0),
  ),
  // the Moon: small ahead-right, growing on a long lens (between the Lunar Module and the pass)
  { t: 0.336, position: [-18, 7, 46], target: [30, -6, -80], fov: 44 },
  // ...beside the ship: the camera out to port looks across the ship at the Moon filling the
  // starboard side (then the Lunar Reconnaissance Orbiter stop, the Moon big behind it)
  { t: 0.36, position: [-75, 14, 34], target: [80, -14, 15], fov: 54 },
  // the cruise to Mars, behind the ship
  { t: 0.466, ...CHASE },
  // Mars (after MAVEN and Odyssey): ahead-right and a little high, growing...
  { t: 0.553, position: [-18, 4, 46], target: [30, 6, -80], fov: 44 },
  // ...beside the ship, seen from below-port across the ship (then the Mars Reconnaissance Orbiter)
  { t: 0.577, position: [-75, -8, 34], target: [80, 14, 15], fov: 54 },
  // toward the belt: behind and above the ship for parallax
  { t: 0.68, position: [-16, 6, 44], target: [10, 0, -90], fov: 56 },
  { t: 0.8, position: [10, 7, 18], target: [0, 0, -50], fov: 60 },
  { t: 1, position: [-8, 5, 14], target: [2, 0, -60], fov: 62 },
]);

/** The camera at chapter time t: the route's chase camera, carried along with the ship. */
export function outboundShot(t: number, out: ShotState): void {
  const u = storyU(t);
  sampleKeys(rel, u, out);
  const z = routeZ(u);
  out.position.z += z;
  out.target.z += z;
}
