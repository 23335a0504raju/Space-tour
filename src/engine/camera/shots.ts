import * as THREE from 'three';
import type { AspectClass } from '../../chapters/types.ts';

/** Camera state a chapter writes for its local time t. */
export interface ShotState {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  fov: number;
}

export const createShotState = (): ShotState => ({
  position: new THREE.Vector3(),
  target: new THREE.Vector3(),
  fov: 50,
});

export type Vec3 = readonly [number, number, number];

export interface ShotKey {
  /** Local time in [0, 1]. Keys must be sorted by t. */
  readonly t: number;
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fov: number;
}

/**
 * The keys as interpolated channels: 0–2 position, 3 look yaw (radians, unwrapped from key to key),
 * 4 look pitch, 5 log of the look distance, 6 fov. Built once per key list (no allocation in the
 * frame loop).
 *
 * 2026-12-18 (Raju: "one scroll moves several times"): the look used to be interpolated as the
 * target point. Between two keys looking different ways that point travels in a straight line and
 * can pass right beside the camera, and the view then swung through most of the turn in a sliver of
 * scroll (SC07's opening: 150–700° per wheel notch where the point came within 26 units, against
 * 100–300 elsewhere). Interpolating the direction itself, as yaw and pitch, spreads every turn
 * evenly over its segment, and a turn between keys looking opposite ways goes round the side
 * instead of flipping (x/y/z of a unit vector would pass through zero there). Yaw is undefined
 * straight up or down; no shot looks there. At the keys the camera is exactly as before.
 */
const tables = new WeakMap<readonly ShotKey[], Float64Array>();
const CH = 7;
function table(keys: readonly ShotKey[]): Float64Array {
  let tb = tables.get(keys);
  if (tb) return tb;
  tb = new Float64Array(keys.length * CH);
  keys.forEach((k, i) => {
    const [px, py, pz] = k.position;
    const dx = k.target[0] - px;
    const dy = k.target[1] - py;
    const dz = k.target[2] - pz;
    const len = Math.hypot(dx, dy, dz) || 1e-6;
    const o = i * CH;
    let yaw = Math.atan2(dx, -dz);
    // the shorter way round from the previous key
    if (i > 0) {
      const prev = tb![o - CH + 3] ?? 0;
      yaw += 2 * Math.PI * Math.round((prev - yaw) / (2 * Math.PI));
    }
    tb![o] = px;
    tb![o + 1] = py;
    tb![o + 2] = pz;
    tb![o + 3] = yaw;
    tb![o + 4] = Math.asin(Math.max(-1, Math.min(1, dy / len)));
    tb![o + 5] = Math.log(len);
    tb![o + 6] = k.fov;
  });
  tables.set(keys, tb);
  return tb;
}

/** Slope of channel c over segment i (key i → key i+1). */
function slope(keys: readonly ShotKey[], tb: Float64Array, i: number, c: number): number {
  const a = keys[i];
  const b = keys[i + 1];
  if (!a || !b || b.t <= a.t) return 0;
  return ((tb[(i + 1) * CH + c] ?? 0) - (tb[i * CH + c] ?? 0)) / (b.t - a.t);
}

/**
 * Tangent of channel c at key i (monotone cubic / PCHIP, Fritsch–Carlson with the weighted harmonic
 * mean): zero where the channel turns back or holds, otherwise the camera passes through the key
 * without stopping. At the first and last key, the slope of the segment they end (2026-12-18): the
 * camera carries its motion through a chapter join instead of braking to a stop at every one (it
 * did: SC02 → SC03 slowed to a sixth at the join and sped up again).
 */
function tangent(keys: readonly ShotKey[], tb: Float64Array, i: number, c: number): number {
  if (keys.length < 2) return 0;
  if (i <= 0) return slope(keys, tb, 0, c);
  if (i >= keys.length - 1) return slope(keys, tb, keys.length - 2, c);
  const d0 = slope(keys, tb, i - 1, c);
  const d1 = slope(keys, tb, i, c);
  if (d0 * d1 <= 0) return 0;
  const h0 = (keys[i]?.t ?? 0) - (keys[i - 1]?.t ?? 0);
  const h1 = (keys[i + 1]?.t ?? 0) - (keys[i]?.t ?? 0);
  const w0 = 2 * h1 + h0;
  const w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / d0 + w1 / d1);
}

const scratch = new Float64Array(CH);

/**
 * Keyframed camera: a monotone cubic spline through the keys, per channel (position, look
 * direction, look distance, fov). Velocity is continuous across keys, so the camera flows through
 * them instead of stopping at each one (v1 eased every segment to a standstill; UI_SCROLL_AUDIT.md
 * S4). Monotone, so no channel overshoots its neighbouring keys (no swinging through walls or
 * subjects). Pure in t, so any t, reached from any direction, produces the same camera (the
 * reverse-scroll guarantee for cameras).
 */
export function sampleKeys(keys: readonly ShotKey[], t: number, out: ShotState): ShotState {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) throw new Error('sampleKeys: no keys');
  const tb = table(keys);
  let i = 0;
  if (t <= first.t) i = -1;
  else if (t >= last.t) i = keys.length - 1;
  else while (i < keys.length - 2 && t > (keys[i + 1]?.t ?? Infinity)) i += 1;

  if (i < 0 || i >= keys.length - 1) {
    const k = i < 0 ? first : last;
    out.position.set(k.position[0], k.position[1], k.position[2]);
    out.target.set(k.target[0], k.target[1], k.target[2]);
    out.fov = k.fov;
    return out;
  }
  const a = keys[i] ?? first;
  const b = keys[i + 1] ?? last;
  const h = b.t - a.t;
  const s = h > 0 ? (t - a.t) / h : 0;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  for (let c = 0; c < CH; c += 1) {
    scratch[c] =
      h00 * (tb[i * CH + c] ?? 0) +
      h10 * h * tangent(keys, tb, i, c) +
      h01 * (tb[(i + 1) * CH + c] ?? 0) +
      h11 * h * tangent(keys, tb, i + 1, c);
  }
  out.position.set(scratch[0] ?? 0, scratch[1] ?? 0, scratch[2] ?? 0);
  const yaw = scratch[3] ?? 0;
  const pitch = scratch[4] ?? 0;
  const cp = Math.cos(pitch);
  const dist = Math.exp(scratch[5] ?? 0);
  out.target.set(
    out.position.x + Math.sin(yaw) * cp * dist,
    out.position.y + Math.sin(pitch) * dist,
    out.position.z - Math.cos(yaw) * cp * dist,
  );
  out.fov = scratch[6] ?? 0;
  return out;
}

/** Portrait screens see less horizontally: widen the field of view instead of cropping the subject. */
export function fovForAspect(fov: number, aspect: AspectClass): number {
  if (aspect === 'portrait') return Math.min(fov * 1.35, 85);
  if (aspect === 'ultrawide') return fov * 0.9;
  return fov;
}
