import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  SC07_PASS,
  angularRadius,
  bodyFromShip,
  localRadius,
  monotone,
  sc07S,
  scaledSpace,
} from './tour.ts';
import { tourDistance } from './scale.ts';

const deg = (r: number) => (r * 180) / Math.PI;

describe('tour in space', () => {
  it('the ship moves forward only, through the Moon and Mars in order', () => {
    let last = 0;
    for (let u = 0; u <= 1; u += 0.002) {
      const s = sc07S(u);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(sc07S(SC07_PASS.moon)).toBeCloseTo(tourDistance('moon'), 3);
    expect(sc07S(SC07_PASS.mars)).toBeCloseTo(tourDistance('mars'), 3);
  });

  it('each planet passes beside the ship, huge, on its own side', () => {
    const v = new THREE.Vector3();
    bodyFromShip('moon', sc07S(SC07_PASS.moon), v);
    expect(v.x).toBeGreaterThan(0); // starboard, before the Milky Way's core
    expect(Math.abs(v.z)).toBeLessThan(1e-6 * localRadius('moon') + 1);
    bodyFromShip('mars', sc07S(SC07_PASS.mars), v);
    expect(v.x).toBeGreaterThan(0); // starboard too
    expect(v.y).toBeGreaterThan(0); // above the ship
    for (const [b, u] of Object.entries(SC07_PASS) as Array<['moon' | 'mars', number]>) {
      const a = deg(angularRadius(b, sc07S(u)));
      // big beside the ship (Raju: "a little bigger"), never filling the whole frame
      expect(a).toBeGreaterThan(30);
      expect(a).toBeLessThan(40);
    }
  });

  it('only one planet is big at a time', () => {
    // at the Moon pass Mars is a dot; at the Mars pass the Moon is far behind
    expect(deg(angularRadius('mars', sc07S(SC07_PASS.moon)))).toBeLessThan(0.5);
    expect(deg(angularRadius('moon', sc07S(SC07_PASS.mars)))).toBeLessThan(0.5);
  });

  it('scaled space keeps the angular size and the direction', () => {
    const cam = new THREE.Vector3(3, -2, 5);
    const centre = new THREE.Vector3(40000, 9000, -250000);
    const out = new THREE.Vector3();
    const r = scaledSpace(cam, centre, 30000, out, 1450);
    expect(out.distanceTo(cam)).toBeCloseTo(1450, 6);
    expect(r / out.distanceTo(cam)).toBeCloseTo(30000 / centre.distanceTo(cam), 9);
    const a = centre.clone().sub(cam).normalize();
    const b = out.clone().sub(cam).normalize();
    expect(a.dot(b)).toBeCloseTo(1, 12);
    // near bodies are left where they are
    const near = new THREE.Vector3(10, 0, -100);
    expect(scaledSpace(cam, near, 5, out)).toBe(5);
    expect(out.toArray()).toEqual(near.toArray());
  });

  it('the monotone cubic goes through its anchors without overshooting', () => {
    const pts = [
      [0, 0],
      [1, 10],
      [2, 10.5],
      [3, 40],
    ] as const;
    for (const [x, y] of pts) expect(monotone(pts, x)).toBeCloseTo(y, 9);
    let last = -1;
    for (let x = 0; x <= 3; x += 0.01) {
      const y = monotone(pts, x);
      expect(y).toBeGreaterThanOrEqual(last - 1e-9);
      last = y;
    }
  });
});
