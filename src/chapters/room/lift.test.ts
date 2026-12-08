import { describe, expect, it } from 'vitest';
import { DOOR, leafAt } from './liftShape.ts';

describe('lift doors', () => {
  it('meet in the middle when shut', () => {
    const l = leafAt(0, -1);
    const r = leafAt(0, 1);
    expect(l.centre + l.width / 2).toBeCloseTo(0);
    expect(r.centre - r.width / 2).toBeCloseTo(0);
    expect([l.offset, l.repeat, r.offset, r.repeat]).toEqual([0, 0.5, 0.5, 0.5]);
  });

  it('stay inside the doorway while they slide, and clear it when open', () => {
    for (let o = 0; o <= 1; o += 0.05) {
      for (const side of [-1, 1] as const) {
        const leaf = leafAt(o, side);
        expect(Math.abs(leaf.centre) + leaf.width / 2).toBeCloseTo(DOOR.width / 2);
      }
    }
    expect(leafAt(1, -1).width).toBe(0);
  });
});
