import { beforeEach, describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import type { ShotState } from '../camera/shots.ts';
import { createShotState } from '../camera/shots.ts';
import { chapters } from '../../chapters/registry.ts';
import { implementations } from '../../chapters/implementations.ts';
import { PACE, paced, resetPace, storyTime } from './pace.ts';
import type { PaceInput } from './pace.ts';
import { dwell } from './resolver.ts';

/** A chapter that looks straight ahead, then whips half a turn between 0.6 and 0.65. */
function whip(id: string, rests: number[] = []): PaceInput {
  return {
    id,
    screens: 2,
    restPoints: rests,
    shot: (t: number, out: ShotState) => {
      const k = Math.min(1, Math.max(0, (t - 0.6) / 0.05));
      const yaw = k * Math.PI * 0.9;
      out.position.set(0, 0, 0);
      out.target.set(Math.sin(yaw), 0, -Math.cos(yaw));
    },
  };
}

const deg = (a: THREE.Vector3, b: THREE.Vector3) => (a.angleTo(b) * 180) / Math.PI;

function dirAt(p: PaceInput, x: number, s: ShotState): THREE.Vector3 {
  p.shot(storyTime(p, x), s);
  return s.target.clone().sub(s.position).normalize();
}

describe('even pace', () => {
  beforeEach(() => resetPace());

  it('keeps both ends and every rest point where they were', () => {
    const p = whip('rests', [0.3, 0.8]);
    for (const x of [0, 0.3, 0.8, 1]) expect(paced(p, x)).toBeCloseTo(x, 9);
  });

  it('is monotone (scrolling forward never runs the story backwards)', () => {
    const p = whip('mono', [0.4]);
    let last = -1;
    for (let i = 0; i <= 2000; i += 1) {
      const t = paced(p, i / 2000);
      expect(t).toBeGreaterThanOrEqual(last - 1e-12);
      last = t;
    }
  });

  it('is a pure function of scroll (same answer whatever came before)', () => {
    const p = whip('pure');
    const a = paced(p, 0.62);
    for (let i = 0; i < 50; i += 1) paced(p, ((i * 37) % 100) / 100);
    expect(paced(p, 0.62)).toBe(a);
    resetPace();
    expect(paced(p, 0.62)).toBeCloseTo(a, 12);
  });

  it('gives a whip more scroll, so its peak turn per screen drops', () => {
    const p = whip('slow');
    const s = createShotState();
    const peak = (warp: boolean) => {
      let best = 0;
      const n = 4000;
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= n; i += 1) {
        const x = i / n;
        p.shot(warp ? storyTime(p, x) : dwell(x, p.restPoints), s);
        const d = s.target.clone().sub(s.position).normalize();
        if (prev) best = Math.max(best, deg(prev, d) / (p.screens / n));
        prev = d;
      }
      return best;
    };
    const before = peak(false);
    const after = peak(true);
    expect(after).toBeLessThan(before * 0.85);
  });

  it('speeds calm stretches up by no more than its limit', () => {
    const p = whip('calm');
    const h = 1e-3;
    // before the whip the story advances at most PACE.fastest × scroll
    for (const x of [0.05, 0.2, 0.4]) {
      const rate = (paced(p, x + h) - paced(p, x - h)) / (2 * h);
      expect(rate).toBeLessThanOrEqual(PACE.fastest + 1e-3);
    }
  });

  /** A camera that walks slowly, surges through the middle, then walks slowly again. */
  const surge = (id: string, fastest?: number): PaceInput => ({
    id,
    screens: 2,
    restPoints: [],
    fastest,
    shot: (t: number, out: ShotState) => {
      const x = t + 4 * Math.max(0, Math.min(t, 0.6) - 0.4); // 5× speed between 0.4 and 0.6
      out.position.set(x, 0, 0);
      out.target.set(x, 0, -1);
    },
  });

  it('evens out a surge: the camera moves at a steadier speed per scroll (Raju: "like a bike")', () => {
    const spread = (warp: boolean, p: PaceInput) => {
      const s = createShotState();
      const v: number[] = [];
      let prev: number | null = null;
      for (let i = 0; i <= 200; i += 1) {
        p.shot(warp ? storyTime(p, i / 200) : i / 200, s);
        if (prev !== null) v.push(s.position.x - prev);
        prev = s.position.x;
      }
      // typical speeds (the synthetic surge switches on in one step, which no real path does)
      const sorted = [...v].sort((x, y) => x - y);
      const q = (f: number) => sorted[Math.floor(f * (sorted.length - 1))] ?? 1;
      return q(0.9) / q(0.1);
    };
    const p = surge('surge');
    expect(spread(false, p)).toBeGreaterThan(4.5);
    expect(spread(true, p)).toBeLessThan(1.6);
  });

  it('a chapter can forbid speeding up (its story plays on a held camera)', () => {
    const p = surge('held', 1.2);
    const h = 1e-3;
    for (const x of [0.1, 0.2, 0.8, 0.9]) {
      const rate = (paced(p, x + h) - paced(p, x - h)) / (2 * h);
      expect(rate).toBeLessThanOrEqual(1.2 + 1e-3);
    }
  });

  it('leaves a chapter that never turns fast untouched', () => {
    const p: PaceInput = {
      id: 'still',
      screens: 3,
      restPoints: [0.5],
      shot: (_t, out) => {
        out.position.set(0, 0, 0);
        out.target.set(0, 0, -1);
      },
    };
    for (const x of [0.1, 0.37, 0.5, 0.9]) expect(paced(p, x)).toBeCloseTo(x, 9);
  });

  it('keeps every real chapter monotone with its cards fixed', () => {
    for (const meta of chapters) {
      const impl = implementations[meta.id];
      if (!impl) continue;
      const p: PaceInput = {
        id: meta.id,
        screens: meta.screens,
        restPoints: meta.restPoints,
        dwell: meta.dwell,
        shot: (t, out) => impl.shot(t, out, 'landscape'),
      };
      for (const r of [0, ...meta.restPoints, 1]) expect(paced(p, r)).toBeCloseTo(r, 9);
      let last = -1;
      for (let i = 0; i <= 400; i += 1) {
        const t = paced(p, i / 400);
        expect(t).toBeGreaterThanOrEqual(last - 1e-12);
        last = t;
      }
      // a sample in the middle is a real camera
      const d = dirAt(p, 0.5, createShotState());
      expect(Number.isFinite(d.x + d.y + d.z)).toBe(true);
    }
  });
});
