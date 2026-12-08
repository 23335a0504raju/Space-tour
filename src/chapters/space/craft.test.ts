import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createShotState } from '../../engine/camera/shots.ts';
import { HELVELA } from '../ship/helvelaDimensions.ts';
import { STALL, craftFromShip } from './craft.ts';
import { SC07_PASS, SC07_STOPS, sc07S } from './tour.ts';
import { outboundShot } from '../outbound/outbound.ts';
import { storyU } from '../outbound/outboundTime.ts';

/** Chapter time at route time u (storyU is monotone). */
function chapterT(u: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i += 1) {
    const m = (lo + hi) / 2;
    if (storyU(m) < u) lo = m;
    else hi = m;
  }
  return lo;
}

describe('craft on the legs Earth → Moon → Mars', () => {
  it('the stops come in order, inside the cruise, clear of the planet passes', () => {
    let last = 0;
    for (const stop of SC07_STOPS) {
      expect(stop.u - stop.half).toBeGreaterThan(last);
      last = stop.u + stop.half;
      for (const pass of Object.values(SC07_PASS))
        expect(Math.abs(stop.u - pass)).toBeGreaterThan(stop.half + 0.01);
    }
    expect(last).toBeLessThan(0.7);
  });

  it('the ship slows to a walking pace beside each craft, and goes on fast between', () => {
    const du = 0.002;
    const speed = (u: number) => (sc07S(u + du) - sc07S(u - du)) / (2 * du);
    for (const stop of SC07_STOPS) {
      // tour units per route time: under 100 (10 km of local space per whole route) at the stop
      expect(speed(stop.u)).toBeLessThan(100);
      // it covers the stall in order: from ahead of the craft to past it
      const at = stop.craft[0]!.at;
      expect(sc07S(stop.u - stop.half)).toBeCloseTo(at + STALL[0], 6);
      expect(sc07S(stop.u + stop.half)).toBeCloseTo(at + STALL[2], 6);
    }
    // between the Lunar Reconnaissance Orbiter and Odyssey the ship crosses ~15 000 tour units fast
    expect(speed(0.465)).toBeGreaterThan(50_000);
  });

  it('no craft passes through the hull', () => {
    const v = new THREE.Vector3();
    const hull = Math.max(HELVELA.width, HELVELA.height);
    for (const stop of SC07_STOPS)
      for (const c of stop.craft) {
        craftFromShip(c, c.at, v);
        // abeam, its nearest part stays clear of the hull's side
        expect(Math.hypot(v.x, v.y) - c.size / 2).toBeGreaterThan(hull / 2 + 3);
      }
  });

  it('at each stop the camera looks at the craft, which is in view and near enough to read', () => {
    const shot = createShotState();
    const v = new THREE.Vector3();
    for (const stop of SC07_STOPS) {
      const t = chapterT(stop.u);
      const lead = stop.craft[0]!;
      outboundShot(t, shot);
      const eye = shot.position;
      const ahead = shot.target.clone().sub(eye).normalize();
      // the craft in the ship's frame, then in the chapter's (the ship sits at the camera's z offset)
      craftFromShip(lead, sc07S(storyU(t)), v);
      const shipZ = shot.position.z - stop.eye[2];
      v.z += shipZ;
      const to = v.clone().sub(eye);
      expect(to.dot(ahead)).toBeGreaterThan(0);
      expect(to.clone().normalize().dot(ahead)).toBeGreaterThan(Math.cos((15 * Math.PI) / 180));
      // it spans at least an eighth of the frame height
      const span = (2 * Math.atan(lead.size / 2 / to.length()) * 180) / Math.PI;
      expect(span).toBeGreaterThan(stop.fov / 8);
    }
  });
});
