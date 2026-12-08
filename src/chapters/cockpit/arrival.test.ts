import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ARRIVAL, SEAT_FOOTPRINT, SEAT_X, arrivalAt } from './arrival.ts';
import { HULL, hullArc } from './hullShape.ts';

/** Ground distance from a point to a couch's footprint (0 = inside it). */
function distanceToSeat(x: number, p: THREE.Vector3): number {
  const { z, halfWidth, front, back } = SEAT_FOOTPRINT;
  const ox = Math.max(x - halfWidth - p.x, 0, p.x - (x + halfWidth));
  const oz = Math.max(z + front - p.z, 0, p.z - (z + back));
  return Math.hypot(ox, oz);
}

const samples = (a: number, b: number, n = 400) =>
  Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

describe('SC04 arrival', () => {
  const p = new THREE.Vector3();

  it('walks round the couches, never through them (Raju review, 2026-12-08)', () => {
    for (const t of samples(0, ARRIVAL.walk[1])) {
      arrivalAt(t, p);
      // body centre at least 0.2 m outside each couch (half depth about 0.15 m)
      expect(distanceToSeat(SEAT_X[0], p), `pilot seat at t=${t}`).toBeGreaterThan(0.2);
      expect(distanceToSeat(SEAT_X[1], p), `second seat at t=${t}`).toBeGreaterThan(0.2);
    }
  });

  it('keeps him inside the hull walls as he walks', () => {
    const atDeck = Math.sqrt(HULL.radius ** 2 - HULL.axis ** 2);
    for (const t of samples(ARRIVAL.walk[0], ARRIVAL.walk[1])) {
      arrivalAt(t, p);
      expect(Math.abs(p.x)).toBeLessThan(atDeck - 0.2);
    }
  });

  it('has walls down to the deck on both sides', () => {
    const { start, length } = hullArc();
    for (const end of [start, start + length]) {
      expect(HULL.axis + HULL.radius * Math.sin(end)).toBeLessThan(0);
    }
  });
});
