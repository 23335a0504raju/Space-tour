import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import { OUTER_PASS, angularRadius, bodyFromShip, outerPose } from '../space/tour.ts';
import { HOLE_FROM, outerShot, shipZ } from './outer.ts';

const deg = (r: number) => (r * 180) / Math.PI;

describe('the outer planets', () => {
  it('passes Neptune huge beside the ship on the starboard side', () => {
    const { s, y } = outerPose(OUTER_PASS.neptune);
    const v = bodyFromShip('neptune', s, new THREE.Vector3(), 0, y);
    expect(v.x).toBeGreaterThan(0);
    const a = deg(angularRadius('neptune', s));
    expect(a).toBeGreaterThan(25);
    expect(a).toBeLessThan(40);
  });

  it('Neptune is small at the start and gone behind by the time the hole shows', () => {
    expect(deg(angularRadius('neptune', outerPose(0.1).s))).toBeLessThan(2);
    expect(deg(angularRadius('neptune', outerPose(HOLE_FROM).s))).toBeLessThan(3);
  });

  it('the ship only moves forward and comes back down to the flight line', () => {
    let last = 0;
    for (let t = 0; t <= 1; t += 0.002) {
      const s = outerPose(t).s;
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(outerPose(0.2).y).toBeCloseTo(0, 6);
    expect(shipZ(1)).toBeLessThan(shipZ(0));
    expect(HOLE_FROM).toBeGreaterThan(OUTER_PASS.neptune);
  });

  it('the camera is a pure function of t', () => {
    const a = createShotState();
    const b = createShotState();
    outerShot(0.5, a);
    outerShot(0.9, b);
    outerShot(0.5, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
  });
});
