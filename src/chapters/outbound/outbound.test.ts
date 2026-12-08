import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import {
  BELT,
  BELT_APPROACH,
  END_Z,
  TRAVEL,
  beltApproach,
  outboundShot,
  routeZ,
  shipZ,
} from './outbound.ts';
import { BELT_S, SC07_PASS, SC07_STOPS, sc07S } from '../space/tour.ts';
import { craftFromShip } from '../space/craft.ts';
import { tourDistance } from '../space/scale.ts';
import { OUTPOST_STOPS, SC07_DWELL, SECTION, chapterT, storyU } from './outboundTime.ts';
import { OUTPOSTS, hologram } from './outposts.ts';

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
    // t 0.51: the cruise between the Moon and Mars (route time about 0.466), behind the ship
    outboundShot(0.51, a);
    outboundShot(0.9, b);
    outboundShot(0.51, b);
    expect(b.position.toArray()).toEqual(a.position.toArray());
    expect(a.target.z).toBeLessThan(shipZ(0.51));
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
    // the belt is a short fly-through at about the cruise's pace per screen (2026-12-09: shorter
    // flights), never a rush
    const cruise = storyU(0.2) - storyU(0.1);
    const belt = storyU(SECTION.from + 0.1) - storyU(SECTION.from);
    expect(belt).toBeLessThan(cruise * 1.2);
    // chapterT is storyU's inverse
    for (const u of [0.05, 0.3, 0.71, 0.95]) expect(storyU(chapterT(u))).toBeCloseTo(u, 6);
  });
});

describe('SC07 belt approach', () => {
  it('the belt flies in from far ahead and is in place when the ship reaches it', () => {
    // it first shows far beyond the nearest rocks, so nothing appears round the ship
    expect(beltApproach(BELT_APPROACH.from)).toBeLessThanOrEqual(-1500);
    expect(beltApproach(0.7)).toBe(0);
    expect(beltApproach(0.9)).toBe(0);
    let last = -Infinity;
    for (let u = BELT_APPROACH.from; u <= 0.75; u += 0.001) {
      const z = beltApproach(u);
      expect(z).toBeGreaterThanOrEqual(last);
      last = z;
    }
  });
});

describe('SC07 sites beside the craft', () => {
  it('five holds, one on each of the first five craft stops, far enough apart for their own dwell', () => {
    expect(OUTPOST_STOPS).toHaveLength(5);
    OUTPOSTS.forEach((o, i) => {
      expect(o.craftStop).toBe(i);
      expect(storyU(o.stop)).toBeCloseTo(SC07_STOPS[i]!.u, 2);
    });
    for (let i = 1; i < OUTPOST_STOPS.length; i += 1)
      expect(OUTPOST_STOPS[i]! - OUTPOST_STOPS[i - 1]!).toBeGreaterThan(SC07_DWELL.width);
    // all on the cruise, before the belt
    expect(OUTPOST_STOPS[4]! + SC07_DWELL.width / 2).toBeLessThan(SECTION.from);
  });
  it('at each hold the craft and its hologram are in view, right of the middle (the card is left)', () => {
    const shot = createShotState();
    const ship = new THREE.Vector3();
    const at = new THREE.Vector3();
    for (const o of OUTPOSTS) {
      const stop = SC07_STOPS[o.craftStop]!;
      const craft = stop.craft[0]!;
      outboundShot(o.stop, shot);
      ship.set(0, 0, shipZ(o.stop));
      craftFromShip(craft, sc07S(storyU(o.stop)), at);
      at.add(ship);
      const h = hologram(stop);
      const screen = at.clone().add(new THREE.Vector3(...h.offset));
      const forward = shot.target.clone().sub(shot.position).normalize();
      const right = new THREE.Vector3()
        .crossVectors(forward, new THREE.Vector3(0, 1, 0))
        .normalize();
      const halfH = ((shot.fov / 2) * Math.PI) / 180;
      const halfW = Math.atan(Math.tan(halfH) * (16 / 9));
      for (const p of [at, screen]) {
        const d = p.clone().sub(shot.position);
        const across = Math.atan2(d.dot(right), d.dot(forward));
        expect(d.dot(forward)).toBeGreaterThan(0);
        // inside the frame, and not under the card on the left third
        expect(Math.abs(across)).toBeLessThan(halfW);
        expect(across).toBeGreaterThan(-halfW / 3);
      }
    }
  });
});
