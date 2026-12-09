import * as THREE from 'three';
import { createShotState, sampleKeys } from '../../engine/camera/shots.ts';
import type { ShotKey, ShotState } from '../../engine/camera/shots.ts';

/**
 * SC12 The Return story maths (no React; unit-tested): the crossing in reverse. The ship flies
 * through the gate home, the art style runs cel colour → ink line art → real rendering inside the
 * tunnel, then a calm emergence into real space with Earth and the Moon at dawn. Everything is a
 * pure function of t, so scrolling back re-draws it exactly.
 */
export const TRAVEL = 260;
export const shipZ = (t: number) => -Math.min(1, Math.max(0, t)) * TRAVEL;

export const GATE = { z: -65, radius: 14 } as const;
export const TUNNEL = { start: -65, end: -182, radius: 11 } as const;
export const T_GATE = -GATE.z / TRAVEL;
export const T_EXIT = -TUNNEL.end / TRAVEL;

/** The real world waiting beyond the tunnel (chapter frame). The Sun is low on the left, so the day side is a lit left half. */
export const EARTH = { radius: 240, position: [-40, -140, -640] as const } as const;
export const MOON = { radius: 55, position: [210, 60, -900] as const } as const;
export const DAWN_SUN = [-0.75, 0.15, 0.55] as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));

/** 2 cel colour → 1 line art → 0 real. Starts to un-draw as the gate is entered. */
export const styleAt = (t: number) =>
  2 - span(t, T_GATE, T_GATE + 0.08) - span(t, T_GATE + 0.08, T_GATE + 0.16);

/**
 * SC11c hands over with ink on shapes; entering the gate there is only light to draw, so the ink
 * follows colour boundaries again and the line-art stage draws the tunnel.
 */
export const colourInkAt = (t: number) => span(t, T_GATE - 0.08, T_GATE);

/** The gate is open and glowing as it is approached. */
export const gateOpen = (t: number) => 0.9 + 0.1 * span(t, 0, 0.12);

const rel: ShotKey[] = [
  // SC11c's last frame (handoff): behind the ship, the ringed planet ahead on the left
  { t: 0, position: [0, 10, 40], target: [-10, 8, -80], fov: 52 },
  // fast push toward the gate, then wide and tight inside the tunnel
  { t: 0.2, position: [8, 7, 50], target: [0, 0, -50], fov: 60 },
  { t: 0.45, position: [0, 6, 46], target: [0, 0, -50], fov: 68 },
  { t: 0.7, position: [-6, 7, 46], target: [0, 0, -60], fov: 58 },
  // calm: drift out and sideways so the whole planet and the Moon open up
  // (inside the tunnel's radius until past the mouth: the camera must not leave through the wall)
  { t: 0.85, position: [-5, 5, 48], target: [8, -6, -80], fov: 50 },
  // just out of the mouth (z < -182): from here it may drift wide
  { t: 0.9, position: [-8, 5, 50], target: [10, -8, -84], fov: 49 },
  { t: 1, position: [-24, 8, 58], target: [14, -12, -90], fov: 48 },
];

export function returnShot(t: number, out: ShotState): void {
  sampleKeys(rel, t, out);
  const z = shipZ(t);
  out.position.z += z;
  out.target.z += z;
}

// ── the hole (the same ray-traced one as SC10, Gargantua.tsx) and the fall home ─────────────
/**
 * World units per horizon radius. The hole sits at the gate; it starts small and far (~30 Rs,
 * clear of SC11c's ringed planet: their rings read as one shape, Raju 2026-12-09) and swells to
 * full size as the ship heads in, as the old hole did.
 */
export const holeScaleAt = (t: number) => 3.5 + 4.5 * span(t, 0, T_GATE);
/**
 * The painted world is not lensed: over the painted sky only the hole and its disc are drawn. The
 * bent real sky comes in as the gate is passed, while the painted sky is still behind it.
 */
export const lensSkyAt = (t: number) => span(t, T_GATE, T_GATE + 0.025);
const GATE_POS = new THREE.Vector3(0, 0, GATE.z);
const cam = createShotState();
/** The camera in the hole's frame (Rs), from where the shot puts it: real parallax with the ship. */
export function holePosAt(t: number, out: THREE.Vector3): THREE.Vector3 {
  returnShot(t, cam);
  return out.copy(cam.position).sub(GATE_POS).divideScalar(holeScaleAt(t));
}
const scratch = new THREE.Vector3();
export const holeDistAt = (t: number) => holePosAt(t, scratch).length();
/** First t (bisection; the camera only closes in) at which f(t) crosses to true. */
const firstT = (f: (t: number) => boolean) => {
  let a = 0;
  let b = 1;
  for (let i = 0; i < 40; i += 1) {
    const m = (a + b) / 2;
    if (f(m)) b = m;
    else a = m;
  }
  return b;
};
/** The camera is at the horizon: every ray falls in, the picture is black; the fall takes over. */
export const T_SWALLOW = firstT(
  // (the camera passes through the hole's centre point: past the gate plane counts as reached)
  (t) => holeDistAt(t) < 0.97 || (returnShot(t, cam), cam.position.z < GATE.z),
);
/** The camera is out past the mouth (the void is behind it, out of shot). */
export const T_OUT = firstT((t) => (returnShot(t, cam), cam.position.z < TUNNEL.end - 5));
export const holeFadeAt = (t: number) => (t < T_SWALLOW ? 1 : 0);
export const fallShownAt = (t: number) => t >= T_SWALLOW - 0.004 && t < T_OUT;
export const fallRevealAt = (t: number) => span(t, T_SWALLOW, T_SWALLOW + 0.05);
/**
 * Earth and the Moon are there from the swallowing on: the void (at the tunnel's depth) hides
 * them but for the opening, so the way out is Earth's light.
 */
/**
 * The real star points are unlensed: over the hole they would show in its shadow. Once through,
 * they are behind the fall's void and show only through its opening.
 */
export const starsShownAt = (t: number) => t >= T_SWALLOW;

/**
 * 1 while the painted world's light is on (SC11c's key and sky fill, so the ship and the ringed
 * planet are lit as at the end of SC11c), handing over to the real dawn light inside the gate.
 */
export const paintedLightAt = (t: number) => 1 - span(t, T_GATE, T_GATE + 0.1);

export const realShownAt = (t: number) => t >= T_SWALLOW;

/**
 * SC11c's ringed planet is still in view at the join, but beside the hole it hides most of the
 * disc, so it drifts down and out to the left early on (0 at the join, so nothing pops; 1 = gone).
 */
export const PLANET_AWAY = { x: -320, y: -220, until: 0.12 } as const;
export const planetAwayAt = (t: number) => span(t, 0, PLANET_AWAY.until);
