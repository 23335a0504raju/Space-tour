import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import { crossingShot } from '../crossing/crossing.ts';
import {
  EARTH,
  GATE,
  T_OUT,
  TUNNEL,
  T_SWALLOW,
  fallShownAt,
  holeDistAt,
  holeFadeAt,
  planetAwayAt,
  realShownAt,
  MOON,
  T_EXIT,
  T_GATE,
  TRAVEL,
  colourInkAt,
  returnShot,
  shipZ,
  styleAt,
} from './return.ts';

describe('SC12 return', () => {
  it('passes the gate then leaves the tunnel into the real world, in order', () => {
    expect(shipZ(T_GATE)).toBeCloseTo(GATE.z, 6);
    expect(T_EXIT).toBeGreaterThan(T_GATE);
    expect(shipZ(1)).toBe(-TRAVEL);
    // Earth and the Moon lie beyond the ship's final position
    expect(EARTH.position[2]).toBeLessThan(shipZ(1));
    expect(MOON.position[2]).toBeLessThan(EARTH.position[2]);
  });
  it('the style runs cel (2) → line art (1) → real (0), monotonically', () => {
    expect(styleAt(0)).toBe(2);
    expect(styleAt(T_GATE - 0.02)).toBe(2);
    expect(styleAt(T_EXIT)).toBeCloseTo(0, 6);
    expect(styleAt(1)).toBe(0);
    let prev = 3;
    let sawLine = false;
    for (let t = 0; t <= 1; t += 0.01) {
      const s = styleAt(t);
      expect(s).toBeLessThanOrEqual(prev);
      prev = s;
      if (Math.abs(s - 1) < 0.02) sawLine = true;
    }
    expect(sawLine).toBe(true);
  });
  it('is the visual mirror of the crossing: both end states are the other chapter’s start', () => {
    // SC10 ends cel-styled (2), SC12 begins cel-styled (2); SC10 begins real (0), SC12 ends real (0)
    expect(styleAt(0)).toBe(2);
    expect(styleAt(1)).toBe(0);
    const a = createShotState();
    const b = createShotState();
    crossingShot(0.3, a);
    returnShot(0.3, b);
    expect(Number.isFinite(a.position.x + b.position.x)).toBe(true);
  });
  it('inks shapes over the painted world and the light itself inside the gate', () => {
    // SC11c hands over with shape ink; the tunnel keeps its drawn line art
    expect(colourInkAt(0)).toBe(0);
    expect(colourInkAt(T_GATE)).toBeCloseTo(1, 6);
    expect(colourInkAt(1)).toBe(1);
  });
  it('closes in on the hole until the camera is swallowed, then falls to the mouth and out', () => {
    let prev = Infinity;
    for (let t = 0; t < T_SWALLOW; t += 0.002) {
      const d = holeDistAt(t);
      expect(d).toBeLessThanOrEqual(prev + 1e-9);
      prev = d;
    }
    expect(T_GATE).toBeLessThan(T_SWALLOW);
    expect(T_SWALLOW).toBeLessThan(T_OUT);
    // the hole pass hands over to the fall while the picture is black (at the horizon)
    expect(holeDistAt(T_SWALLOW)).toBeLessThan(1);
    expect(holeFadeAt(T_SWALLOW - 0.001)).toBe(1);
    expect(fallShownAt(T_SWALLOW - 0.001)).toBe(true);
    expect(holeFadeAt(T_SWALLOW)).toBe(0);
    // Earth is only there behind the void, from the swallowing on
    expect(realShownAt(T_SWALLOW - 0.001)).toBe(false);
    expect(realShownAt(1)).toBe(true);
    expect(fallShownAt(1)).toBe(false);
  });

  it('the camera leaves the tunnel through its mouth, never through the wall', () => {
    const s = createShotState();
    for (let t = 0; t <= 1; t += 0.002) {
      returnShot(t, s);
      const z = s.position.z;
      if (z < TUNNEL.start && z > TUNNEL.end)
        expect(Math.hypot(s.position.x, s.position.y)).toBeLessThan(TUNNEL.radius * 0.9);
    }
  });

  it('is path independent (reverse scrolling is exact)', () => {
    const a = createShotState();
    const b = createShotState();
    returnShot(0.5, a);
    returnShot(0.95, b);
    returnShot(0.5, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
  });

  it('the ringed planet is in place at the join and gone before the hole fills the frame', () => {
    expect(planetAwayAt(0)).toBe(0);
    expect(planetAwayAt(0.12)).toBe(1);
    expect(planetAwayAt(T_GATE)).toBe(1);
  });
});
