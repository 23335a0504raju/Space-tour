import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import { OUTER_PASS, angularRadius, bodyFromShip, outerPose } from '../space/tour.ts';
import { HOLE_FROM, outerShot, shipZ } from './outer.ts';

const deg = (r: number) => (r * 180) / Math.PI;

describe('the outer planets', () => {
  it('passes Uranus, Neptune and Pluto in order, each huge beside the ship on the starboard side', () => {
    expect(OUTER_PASS.uranus).toBeLessThan(OUTER_PASS.neptune);
    expect(OUTER_PASS.neptune).toBeLessThan(OUTER_PASS.pluto);
    for (const [body, t] of Object.entries(OUTER_PASS) as Array<
      ['uranus' | 'neptune' | 'pluto', number]
    >) {
      const { s, y } = outerPose(t);
      const v = bodyFromShip(body, s, new THREE.Vector3(), 0, y);
      expect(v.x).toBeGreaterThan(0);
      const a = deg(angularRadius(body, s));
      expect(a).toBeGreaterThan(25);
      expect(a).toBeLessThan(40);
    }
  });

  it('only one is big at a time', () => {
    expect(deg(angularRadius('neptune', outerPose(OUTER_PASS.uranus).s))).toBeLessThan(1);
    expect(deg(angularRadius('uranus', outerPose(OUTER_PASS.neptune).s))).toBeLessThan(2);
    expect(deg(angularRadius('neptune', outerPose(OUTER_PASS.pluto).s))).toBeLessThan(2);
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
    expect(HOLE_FROM).toBeGreaterThan(OUTER_PASS.pluto);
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
