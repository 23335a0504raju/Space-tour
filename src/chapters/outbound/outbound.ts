import { createShotState, sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { CHASE_06_07, LIGHT_07, blendShot } from '../handoff.ts';
import { routeZ, storyU } from './outboundTime.ts';
import { outpostShot, tourWeight } from './outposts.ts';

/**
 * SC07 Outbound story maths (no React/three scene code; unit-tested). The ship flies down -z; the
 * Moon, Mars and the belt are fixed in the chapter's local frame. In the belt it slows to a crawl
 * while the camera visits the survey outposts (outposts.ts; time map in outboundTime.ts).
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
/** Sun direction (unit-ish): the tour's one Sun, behind-left (handoff.ts LIGHT_07). */
export const SUN = LIGHT_07.direction;

/** Camera offsets relative to the ship (position, then look-at offset). */
const rel: ShotKey[] = [
  // SC06's departure chase (handoff.ts): below-behind, looking up past the ship
  { t: 0, ...CHASE_06_07 },
  // look back over the stern: Earth's night side below and behind, the ship pulling away
  { t: 0.045, position: [14, 6, -40], target: [0, -150, 260], fov: 50 },
  // settle into the chase camera (behind and above, looking ahead)
  { t: 0.09, position: [18, 7, 46], target: [-10, 0, -80], fov: 54 },
  // the Moon (space/tour.ts SC07_PASS.moon = 0.2): small ahead-right, growing on a long lens...
  { t: 0.15, position: [-18, 7, 46], target: [30, -6, -80], fov: 44 },
  // ...beside the ship: the camera out to port looks across the ship at the Moon filling the starboard side
  { t: 0.2, position: [-75, 14, 34], target: [80, -14, 15], fov: 54 },
  // ...and behind: the camera ahead of the bow looks back, the ship coming on with the Moon behind it
  { t: 0.235, position: [-40, 12, -95], target: [40, -10, 60], fov: 52 },
  // the long cruise to Mars, behind the ship
  { t: 0.3, position: [-20, 7, 46], target: [4, 0, -90], fov: 54 },
  // Mars (SC07_PASS.mars = 0.42): ahead-right and a little high, growing...
  { t: 0.37, position: [-18, 4, 46], target: [30, 6, -80], fov: 44 },
  // ...beside the ship, seen from below-port across the ship...
  { t: 0.42, position: [-75, -8, 34], target: [80, 14, 15], fov: 54 },
  // ...and behind
  { t: 0.455, position: [-40, -4, -95], target: [40, 10, 60], fov: 52 },
  // toward the belt: behind and above the ship for parallax
  // (from the port side: swinging over from starboard would cut through the hull)
  { t: 0.64, position: [-16, 6, 44], target: [10, 0, -90], fov: 56 },
  { t: 0.8, position: [10, 7, 18], target: [0, 0, -50], fov: 60 },
  { t: 1, position: [-8, 5, 14], target: [2, 0, -60], fov: 62 },
];

const tour = createShotState();

/**
 * The camera at chapter time t: the chase camera of the route, and in the belt the tour of the
 * outposts (outposts.ts), blended in and out.
 */
export function outboundShot(t: number, out: ShotState): void {
  const u = storyU(t);
  sampleKeys(rel, u, out);
  const z = routeZ(u);
  out.position.z += z;
  out.target.z += z;
  const w = tourWeight(t);
  if (w > 0) blendShot(out, outpostShot(t, tour), w);
}
