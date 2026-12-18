import { describe, expect, it } from 'vitest';
import { createShotState, fovForAspect, sampleKeys } from './camera/shots.ts';
import type { ShotKey } from './camera/shots.ts';
import { recommendTier } from './quality/detect.ts';

const keys: ShotKey[] = [
  { t: 0, position: [0, 0, 10], target: [0, 0, 0], fov: 40 },
  { t: 0.5, position: [10, 0, 10], target: [0, 1, 0], fov: 50 },
  { t: 1, position: [10, 5, 0], target: [0, 2, 0], fov: 60 },
];

describe('sampleKeys', () => {
  it('hits keys exactly', () => {
    const s = sampleKeys(keys, 0.5, createShotState());
    expect(s.position.toArray()).toEqual([10, 0, 10]);
    expect(s.fov).toBe(50);
  });

  it('clamps outside the key range', () => {
    expect(sampleKeys(keys, -1, createShotState()).position.toArray()).toEqual([0, 0, 10]);
    expect(sampleKeys(keys, 2, createShotState()).position.toArray()).toEqual([10, 5, 0]);
  });

  it('is path-independent (same camera whichever direction t is reached from)', () => {
    const out = createShotState();
    const direct = sampleKeys(keys, 0.37, createShotState()).position.toArray();
    for (const t of [0.9, 0.1, 0.6]) sampleKeys(keys, t, out);
    expect(sampleKeys(keys, 0.37, out).position.toArray()).toEqual(direct);
  });

  const x = (k: readonly ShotKey[], t: number) => sampleKeys(k, t, createShotState()).position.x;
  const speed = (k: readonly ShotKey[], t: number, h = 1e-4) =>
    (x(k, t + h) - x(k, t - h)) / (2 * h);

  // x moves steadily through the middle key (uneven spacing, as real chapters have)
  const flowing: ShotKey[] = [
    { t: 0, position: [0, 0, 0], target: [0, 0, -1], fov: 50 },
    { t: 0.3, position: [4, 0, 0], target: [0, 0, -1], fov: 50 },
    { t: 1, position: [10, 0, 0], target: [0, 0, -1], fov: 50 },
  ];

  it('flows through interior keys instead of stopping (v1 stopped at every key)', () => {
    expect(speed(flowing, 0.3)).toBeGreaterThan(5);
  });

  it('has no velocity jump at a key (continuous first derivative)', () => {
    const h = 1e-4;
    const left = (x(flowing, 0.3) - x(flowing, 0.3 - h)) / h;
    const right = (x(flowing, 0.3 + h) - x(flowing, 0.3)) / h;
    expect(Math.abs(left - right)).toBeLessThan(0.01 * Math.abs(left));
  });

  it('carries its motion through the first and last key (no stop at every chapter join)', () => {
    // 2026-12-18: it eased to zero there, so the camera braked to a stop at each join
    expect(speed(flowing, 0.0001, 1e-5)).toBeGreaterThan(5);
    expect(speed(flowing, 0.9999, 1e-5)).toBeGreaterThan(5);
  });

  it('turns the look evenly between keys, never in a sliver (the look is a direction)', () => {
    // the camera flies past the point between two keys looking different ways: with the target
    // point interpolated, that point passed beside the camera and the view whipped round
    const past: ShotKey[] = [
      { t: 0, position: [0, 0, 20], target: [0, 50, -50], fov: 50 },
      { t: 1, position: [0, 0, -20], target: [0, -50, 50], fov: 50 },
    ];
    const s = createShotState();
    const dir = (t: number) => {
      sampleKeys(past, t, s);
      return s.target.clone().sub(s.position).normalize();
    };
    let peak = 0;
    let total = 0;
    for (let i = 1; i <= 100; i += 1) {
      const a = dir((i - 1) / 100).angleTo(dir(i / 100));
      peak = Math.max(peak, a);
      total += a;
    }
    // even: no 1 % of the way turns more than ~2.5× its share
    expect(peak).toBeLessThan((2.5 * total) / 100);
    // and the keys themselves are exact
    sampleKeys(past, 1, s);
    expect(s.target.toArray().map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, -50, 50]);
  });

  it('never overshoots its keys (monotone), so a camera cannot swing through a wall', () => {
    for (let i = 0; i <= 200; i += 1) {
      const t = i / 200;
      const v = x(keys, t);
      expect(v).toBeGreaterThanOrEqual(-1e-9);
      expect(v).toBeLessThanOrEqual(10 + 1e-9);
    }
    // where a channel turns or holds (x: 0 → 10 → 10), it settles at the key
    expect(Math.abs(speed(keys, 0.5))).toBeLessThan(0.01);
  });
});

describe('fovForAspect', () => {
  it('widens for portrait, within limits', () => {
    expect(fovForAspect(50, 'portrait')).toBeGreaterThan(50);
    expect(fovForAspect(80, 'portrait')).toBeLessThanOrEqual(85);
    expect(fovForAspect(50, 'landscape')).toBe(50);
  });
});

describe('recommendTier', () => {
  const base = {
    webgl2: true,
    deviceMemoryGb: 16,
    cores: 16,
    saveData: false,
    coarsePointer: false,
  };
  it('recommends Balanced for the reference laptop', () => {
    expect(recommendTier(base)).toBe('balanced');
  });
  it('recommends the Brief without WebGL2', () => {
    expect(recommendTier({ ...base, webgl2: false })).toBe('brief');
  });
  it('recommends Low for phones, Save-Data and low-memory devices', () => {
    expect(recommendTier({ ...base, coarsePointer: true })).toBe('low');
    expect(recommendTier({ ...base, saveData: true })).toBe('low');
    expect(recommendTier({ ...base, deviceMemoryGb: 4 })).toBe('low');
  });
  it('treats unknown signals as capable (Safari/Firefox hide them)', () => {
    expect(recommendTier({ ...base, deviceMemoryGb: null, cores: null })).toBe('balanced');
  });
});
