import * as THREE from 'three';
import { sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';
import { smooth } from '../handoff.ts';
import type { Vec3 } from '../handoff.ts';
import { OUTPOST_COUNT, OUTPOST_STOPS, SECTION, routeZ, storyU } from './outboundTime.ts';

/**
 * The survey outposts in the belt (pure layout; unit-tested). Each is an asteroid with a projector
 * mast on top that throws one site's home page up as a hologram, turned toward the camera's hold.
 * Outposts alternate sides of the flight line, ahead of the ship, so the ship crawls on behind the
 * camera while it visits them. The card sits on the other half of the frame (overlays.tsx).
 */

/**
 * The sites in atlas order (outposts.ktx2, `npm run assets:projects`); ids from experience.ts.
 * ScaleUp Stories (the atlas's sixth page) is left out of the belt (Raju, 2026-12-08).
 */
export const OUTPOST_SITES = [
  'sports-paramount',
  'mutiny',
  'chamillion',
  'openplan-ai',
  'referral-bazaar',
] as const;
/** The atlas: 2 columns × 3 rows of 640 × 360 pages. */
export const ATLAS = { columns: 2, rows: 3, cell: [640, 360] as const } as const;

/** Hologram size (metres; the pages' 16:9). */
export const SCREEN = { width: 9.6, height: 5.4 } as const;
/** Each outpost's asteroid: big enough to read as ground the station stands on (Raju: the small
 * rocks under the large holograms did not look right). */
const ROCK_RADIUS = [4.2, 3.8, 4.0, 3.9, 4.3] as const;
/** The rock's squash (x, y, z), so no two read as the same ball. */
const ROCK_SHAPE = [
  [1.1, 0.8, 0.95],
  [0.95, 0.85, 1.15],
  [1.15, 0.78, 1.0],
  [1.0, 0.82, 1.1],
  [1.1, 0.8, 0.9],
] as const;
const HEIGHT = [1.5, -2.5, 3, -1, 2.5] as const;
/** The projector's head above the outpost's anchor point (the camera frames the anchor). */
const HEAD_RISE = 3.2;
/** How far the outposts sit off the flight line, and ahead of where the ship is at the hold. */
const SIDE = 13;
// the hull is 60 m long: the camera must stay well clear of the bow between holds
const AHEAD = 75;
/** The camera holds this far in front of the outpost, the picture centred this far up it. */
const VIEW = { distance: 24, rise: 3.6, height: 2.5, shift: 7.8, fov: 46 } as const;

export interface Outpost {
  readonly site: (typeof OUTPOST_SITES)[number];
  /** Chapter time of the hold. */
  readonly stop: number;
  /** -1: on the left of the frame (card on the right); 1: the other way round. */
  readonly side: -1 | 1;
  readonly rock: { readonly centre: Vec3; readonly radius: number; readonly shape: Vec3 };
  /** The projector: the mast's foot on the rock and its head. */
  readonly mast: { readonly foot: Vec3; readonly head: Vec3 };
  /** The hologram's centre and orientation (it faces the camera's hold, kept upright). */
  readonly screen: { readonly centre: Vec3; readonly quaternion: readonly number[] };
  readonly view: ShotKey;
}

const up = new THREE.Vector3(0, 1, 0);

function layout(i: number): Outpost {
  const stop = OUTPOST_STOPS[i] ?? 0.5;
  const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
  const radius = ROCK_RADIUS[i] ?? 4;
  const shape: Vec3 = [...(ROCK_SHAPE[i] ?? [1, 0.82, 1])];
  const z = routeZ(storyU(stop)) - AHEAD;
  // the anchor frames the shot; the projector stands on the rock's top, the rock below it
  const centre = new THREE.Vector3(side * SIDE, HEIGHT[i] ?? 0, z);
  const head = centre.clone().addScaledVector(up, HEAD_RISE);
  const top = radius * (shape[1] ?? 0.82);
  const rockAt = head.clone().addScaledVector(up, -(top + 1.6));
  // the mast's foot sinks into the rock (its top is not flat)
  const foot = rockAt.clone().addScaledVector(up, top * 0.8);
  const screenAt = head.clone().addScaledVector(up, 0.9 + SCREEN.height / 2);
  // the camera: in front of the outpost, a little toward the flight line, the outpost on its side
  const look = centre.clone().addScaledVector(up, VIEW.rise);
  const eye = new THREE.Vector3(centre.x * 0.4, look.y + VIEW.height, centre.z + VIEW.distance);
  const forward = look.clone().sub(eye).normalize();
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();
  const target = look.clone().addScaledVector(right, -side * VIEW.shift);
  // the hologram faces the eye, upright
  const face = eye.clone().sub(screenAt);
  face.y = 0;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), face.normalize());
  return {
    site: OUTPOST_SITES[i] ?? 'sports-paramount',
    stop,
    side,
    rock: { centre: rockAt.toArray(), radius, shape },
    mast: { foot: foot.toArray(), head: head.toArray() },
    screen: { centre: screenAt.toArray(), quaternion: q.toArray() },
    view: { t: stop, position: eye.toArray(), target: target.toArray(), fov: VIEW.fov },
  };
}

export const OUTPOSTS: readonly Outpost[] = Array.from({ length: OUTPOST_COUNT }, (_, i) =>
  layout(i),
);

/** The hologram at an outpost unfolds as the camera comes in, and stays lit after. */
export function screenOpen(i: number, t: number): number {
  const stop = OUTPOSTS[i]?.stop ?? 0;
  return smooth((t - (stop - 0.05)) / 0.03);
}

/** The tour's keys: each hold, kept still across its dwell, and between two holds a rise. */
const HOLD = 0.006;
/**
 * Between two outposts the camera lifts and looks down the belt toward the next one, then settles
 * in front of it: a flight, not a sideways pan. (The monotone spline eases through every key.)
 */
function between(a: Outpost, b: Outpost): ShotKey {
  const mid = (i: number, x: readonly number[], y: readonly number[]) =>
    ((x[i] ?? 0) + (y[i] ?? 0)) / 2;
  const pa = a.view.position;
  const pb = b.view.position;
  const ta = a.view.target;
  const tb = b.view.target;
  return {
    t: (a.stop + b.stop) / 2,
    position: [mid(0, pa, pb), mid(1, pa, pb) + 2.5, mid(2, pa, pb)],
    // ahead of both holds, toward the outpost coming up
    target: [(tb[0] ?? 0) * 0.8 + (ta[0] ?? 0) * 0.2, mid(1, ta, tb), (tb[2] ?? 0) - 10],
    fov: VIEW.fov + 4,
  };
}
const tourKeys: ShotKey[] = OUTPOSTS.flatMap((o, i) => {
  const next = OUTPOSTS[i + 1];
  const hold: ShotKey[] = [
    { ...o.view, t: o.stop - HOLD },
    { ...o.view, t: o.stop + HOLD },
  ];
  return next ? [...hold, between(o, next)] : hold;
});
const FIRST = OUTPOSTS[0]?.stop ?? SECTION.from;
const LAST = OUTPOSTS[OUTPOSTS.length - 1]?.stop ?? SECTION.to;

/** How far the camera follows the tour rather than the chase (0..1) at chapter time t. */
export function tourWeight(t: number): number {
  const into = smooth((t - SECTION.from) / (FIRST - HOLD - SECTION.from));
  const out = smooth((t - (LAST + HOLD)) / (SECTION.to + 0.03 - (LAST + HOLD)));
  return into * (1 - out);
}

export function outpostShot(t: number, out: ShotState): ShotState {
  return sampleKeys(tourKeys, t, out);
}
