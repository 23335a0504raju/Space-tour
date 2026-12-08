import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import { BELT, END_Z, TRAVEL, outboundShot, routeZ, shipZ } from './outbound.ts';
import { BELT_S, SC07_PASS, sc07S } from '../space/tour.ts';
import { tourDistance } from '../space/scale.ts';
import { OUTPOST_STOPS, SC07_DWELL, SECTION, storyU } from './outboundTime.ts';
import { OUTPOSTS, outpostShot, tourWeight } from './outposts.ts';

describe('SC07 outbound maths', () => {
  it('the ship flies the full route and clamps outside [0,1]', () => {
    expect(shipZ(0)).toBe(-0);
    expect(shipZ(1)).toBe(END_Z);
    expect(shipZ(2)).toBe(END_Z);
    // it ends past the belt, in open space
    expect(END_Z).toBeLessThan(BELT.centre[2] - BELT.spread[2]);
    expect(routeZ(0.9)).toBe(-0.9 * TRAVEL);
  });
  it('passes the Moon, then Mars, then reaches the belt, in order (the tour, space/tour.ts)', () => {
    expect(SC07_PASS.moon).toBeLessThan(SC07_PASS.mars);
    // the belt starts where the route slows (u 0.7), after both passes
    expect(SC07_PASS.mars).toBeLessThan(0.7);
    expect(sc07S(0.7)).toBeCloseTo(BELT_S, 3);
    expect(tourDistance('mars')).toBeLessThan(BELT_S);
    expect(-BELT.centre[2]).toBeLessThan(TRAVEL + BELT.spread[2]);
  });
  it('camera is path independent and always looks ahead of the ship', () => {
    const a = createShotState();
    const b = createShotState();
    outboundShot(0.4, a);
    outboundShot(0.9, b);
    outboundShot(0.4, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
    expect(a.target.z).toBeLessThan(shipZ(0.4));
  });

  it('the time map runs 0 → 1 without going back, and crawls through the belt', () => {
    expect(storyU(0)).toBe(0);
    expect(storyU(1)).toBeCloseTo(1, 9);
    let last = -1;
    for (let t = 0; t <= 1; t += 0.001) {
      const u = storyU(t);
      expect(u).toBeGreaterThanOrEqual(last);
      last = u;
    }
    // the ship moves far slower in the belt than on the cruise
    const cruise = storyU(0.2) - storyU(0.1);
    const belt = storyU(0.6) - storyU(0.5);
    expect(belt).toBeLessThan(cruise / 5);
  });
});

describe('SC07 survey outposts', () => {
  it('five holds inside the belt section, far enough apart for their own dwell', () => {
    expect(OUTPOST_STOPS).toHaveLength(5);
    for (let i = 1; i < OUTPOST_STOPS.length; i += 1)
      expect(OUTPOST_STOPS[i]! - OUTPOST_STOPS[i - 1]!).toBeGreaterThan(SC07_DWELL.width);
    expect(OUTPOST_STOPS[0]! - SC07_DWELL.width / 2).toBeGreaterThan(SECTION.from);
  });
  it('at each hold the camera looks at its outpost, which sits off the flight line ahead of the ship', () => {
    const shot = createShotState();
    for (const o of OUTPOSTS) {
      expect(tourWeight(o.stop)).toBe(1);
      outboundShot(o.stop, shot);
      const eye = shot.position;
      const ahead = shot.target.clone().sub(eye).normalize();
      const to = new THREE.Vector3(...o.rock.centre).sub(eye);
      // in front of the camera, within the view, on its own side
      expect(to.dot(ahead)).toBeGreaterThan(10);
      expect(to.normalize().dot(ahead)).toBeGreaterThan(Math.cos((25 * Math.PI) / 180));
      // the ship stays behind the camera
      expect(shipZ(o.stop)).toBeGreaterThan(eye.z);
      expect(Math.abs(o.rock.centre[0])).toBeGreaterThan(8);
    }
  });
  it('the tour is a pure function of t', () => {
    const a = createShotState();
    const b = createShotState();
    outpostShot(0.5, a);
    outpostShot(0.7, b);
    outpostShot(0.5, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
  });
});
