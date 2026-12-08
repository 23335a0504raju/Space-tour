import { describe, expect, it } from 'vitest';
import { REAL, TOUR, legLength, tourDistance, tourRadius } from './scale.ts';

describe('tour scale', () => {
  it('keeps the real size ratios', () => {
    expect(tourRadius('jupiter') / tourRadius('earth')).toBeCloseTo(10.97, 1);
    expect(tourRadius('pluto') / tourRadius('earth')).toBeCloseTo(0.187, 2);
    expect(tourRadius('sun') / tourRadius('earth')).toBeCloseTo(109.2, 0);
  });

  it('flies the planets in their real order, ending at Pluto', () => {
    const outward = TOUR.filter((b) => b !== 'moon');
    for (let i = 1; i < outward.length; i += 1) {
      expect(REAL[outward[i]!].au).toBeGreaterThan(REAL[outward[i - 1]!].au);
      expect(tourDistance(outward[i]!)).toBeGreaterThan(tourDistance(outward[i - 1]!));
    }
    expect(TOUR[TOUR.length - 1]).toBe('pluto');
  });

  it('never lets two planets crowd: every leg is many times the larger planet', () => {
    for (let i = 1; i < TOUR.length; i += 1) {
      const a = TOUR[i - 1]!;
      const b = TOUR[i]!;
      const larger = Math.max(tourRadius(a), tourRadius(b));
      expect(legLength(a, b) / larger).toBeGreaterThan(20);
    }
  });

  it('keeps the outer legs longer than the inner ones (the real gaps widen)', () => {
    expect(legLength('saturn', 'uranus')).toBeGreaterThan(legLength('mars', 'jupiter') * 0.9);
    expect(legLength('jupiter', 'saturn')).toBeGreaterThan(legLength('earth', 'mars'));
  });
});
