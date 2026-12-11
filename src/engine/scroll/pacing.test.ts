import { describe, expect, it } from 'vitest';
import {
  DETENT,
  PACING,
  createDetent,
  detent,
  detentRests,
  noteArrival,
  admitWheel,
  chargeBurst,
  clampLead,
  createBurst,
  createGlide,
  glide,
  wheelStep,
} from './pacing.ts';

const VH = 900;

describe('scroll pacing', () => {
  it('passes a mouse notch whole and clamps a huge delta to one capped step', () => {
    expect(wheelStep(100, 0, VH)).toBe(100);
    expect(wheelStep(5000, 0, VH)).toBe(PACING.maxStep * VH);
    expect(wheelStep(-5000, 0, VH)).toBe(-PACING.maxStep * VH);
  });

  it('normalises line and page delta modes', () => {
    expect(wheelStep(3, 1, VH)).toBe(48);
    expect(wheelStep(1, 2, VH)).toBe(PACING.maxStep * VH);
  });

  const DT = 1 / 60;

  it('delivers one notch in full, gently: half in about 0.28 s, 90 % within 0.65 s', () => {
    const g = createGlide(0);
    const target = clampLead(0, wheelStep(100, 0, VH), VH);
    for (let i = 0; i < 17; i += 1) glide(g, target, DT);
    expect(g.pos).toBeGreaterThan(42);
    expect(g.pos).toBeLessThan(58);
    for (let i = 17; i < 39; i += 1) glide(g, target, DT);
    expect(g.pos).toBeGreaterThan(90);
    for (let i = 0; i < 120; i += 1) glide(g, target, DT);
    expect(g.pos).toBe(100);
    expect(g.vel).toBe(0);
  });

  it('starts and ends gently: the speed rises to one peak, then falls, never past the target', () => {
    const g = createGlide(0);
    const steps: number[] = [];
    for (let i = 0; i < 90; i += 1) {
      const from = g.pos;
      glide(g, 300, DT);
      steps.push(g.pos - from);
      expect(g.pos).toBeLessThanOrEqual(300);
    }
    const peak = steps.indexOf(Math.max(...steps));
    expect(peak).toBeGreaterThan(0);
    for (let i = 1; i <= peak; i += 1) expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]!);
    // after the peak it only slows, except the landing on the exact target (under 0.1 px)
    for (let i = peak + 1; i < steps.length; i += 1)
      if (steps[i]! > steps[i - 1]!) expect(steps[i]!).toBeLessThan(0.1);
  });

  it('a slowly turning wheel (6 notches a second) still glides at a steady speed', () => {
    const g = createGlide(0);
    let target = 0;
    const steps: number[] = [];
    for (let f = 0; f < 300; f += 1) {
      if (f % 10 === 0) target = clampLead(g.pos, target + wheelStep(100, 0, VH), VH);
      const from = g.pos;
      glide(g, target, DT);
      if (f >= 150) steps.push(g.pos - from);
    }
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.15 * mean);
  });

  it('a steadily turning wheel glides at a steady speed (no pulse per notch)', () => {
    const g = createGlide(0);
    let target = 0;
    const steps: number[] = [];
    for (let f = 0; f < 180; f += 1) {
      if (f % 6 === 0) target = clampLead(g.pos, target + wheelStep(100, 0, VH), VH);
      const from = g.pos;
      glide(g, target, DT);
      if (f >= 90) steps.push(g.pos - from);
    }
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    // the old exponential ease swung about ±25 % around its mean at this rate
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.2 * mean);
  });

  it('keeps up with a brisk mouse wheel (10 notches per second) without losing input', () => {
    const g = createGlide(0);
    let target = 0;
    for (let f = 0; f < 120; f += 1) {
      if (f % 6 === 0) target = clampLead(g.pos, target + wheelStep(100, 0, VH), VH);
      glide(g, target, DT);
    }
    for (let f = 0; f < 180; f += 1) glide(g, target, DT);
    expect(g.pos).toBe(2000);
  });

  it('speed is bounded smoothly by the lead: about maxLead / smoothTime at most', () => {
    const g = createGlide(0);
    let target = 0;
    let fastest = 0;
    for (let i = 0; i < 240; i += 1) {
      target = clampLead(g.pos, target + 400, VH); // input far beyond the lead, every frame
      glide(g, target, DT);
      fastest = Math.max(fastest, g.vel);
    }
    expect(fastest).toBeLessThanOrEqual((PACING.maxLead * VH) / PACING.smoothTime + 1e-6);
  });

  it('discards input beyond the lead instead of queueing it', () => {
    let target = 1000;
    for (let i = 0; i < 200; i += 1) target = clampLead(1000, target + 90, VH);
    expect(target).toBe(1000 + PACING.maxLead * VH);
    expect(clampLead(1000, 0, VH)).toBe(1000 - PACING.maxLead * VH);
  });

  /** Same wiring as usePacedWheel: deltas[f] is the wheel delta at frame f (0 = no event). */
  function simulate(deltas: number[]): { screens: number; spent: number } {
    const burst = createBurst();
    const g = createGlide(0);
    let target = 0;
    const frames = deltas.length + 180;
    for (let f = 0; f < frames; f += 1) {
      const d = deltas[f] ?? 0;
      if (d && admitWheel(burst, f * (1000 / 60), VH))
        target = clampLead(g.pos, target + wheelStep(d, 0, VH), VH);
      const from = g.pos;
      glide(g, target, DT);
      chargeBurst(burst, g.pos - from, target - from, VH);
    }
    return { screens: g.pos / VH, spent: burst.spent };
  }

  it('a hard trackpad flick (1 s of momentum) travels about one chapter', () => {
    const { screens } = simulate(Array.from({ length: 60 }, (_, i) => 160 * 0.95 ** i));
    expect(screens).toBeGreaterThan(1);
    expect(screens).toBeLessThan(2.2);
  });

  it('a very hard fling (2 s of momentum, 9 screens of input) still stops after about one chapter', () => {
    const { screens } = simulate(Array.from({ length: 120 }, (_, i) => 260 * 0.97 ** i));
    expect(screens).toBeLessThan(2.2);
  });

  it('never cuts a steady wheel: 60 notches at 10 per second all arrive', () => {
    const deltas = Array.from({ length: 360 }, (_, f) => (f % 6 === 0 ? 100 : 0));
    const { screens, spent } = simulate(deltas);
    expect(spent).toBe(0);
    expect(screens * VH).toBeCloseTo(6000, 0);
  });

  it('a pause starts a fresh stream, so a spent fling does not block the next scroll', () => {
    const b = createBurst();
    expect(admitWheel(b, 0, VH)).toBe(true);
    b.spent = 10 * VH;
    expect(admitWheel(b, 16, VH)).toBe(false);
    expect(admitWheel(b, 16 + PACING.streamGapMs + 1, VH)).toBe(true);
  });

  it('settles exactly on the target and is frame-rate independent', () => {
    const a = createGlide(0);
    const b = createGlide(0);
    for (let i = 0; i < 120; i += 1) glide(a, 100, DT);
    for (let i = 0; i < 60; i += 1) glide(b, 100, 2 * DT);
    expect(a.pos).toBe(100);
    expect(b.pos).toBe(100);
    // midway, 30 fps and 60 fps agree to within a pixel
    const c = createGlide(0);
    const d = createGlide(0);
    for (let i = 0; i < 12; i += 1) glide(c, 100, DT);
    for (let i = 0; i < 6; i += 1) glide(d, 100, 2 * DT);
    expect(Math.abs(c.pos - d.pos)).toBeLessThan(1);
  });

  it('arriving fast on a stop lands on it, never past it and back', () => {
    const g = createGlide(0);
    g.vel = 3000; // a fling's speed, 60 px short of a card
    for (let i = 0; i < 60; i += 1) {
      glide(g, 60, DT);
      expect(g.pos).toBeLessThanOrEqual(60);
    }
    expect(g.pos).toBe(60);
  });

  describe('card stops', () => {
    it('the glide reaches a target a few pixels away, smoothly, and stops there', () => {
      const g = createGlide(3193);
      for (let i = 0; i < 60; i += 1) glide(g, 3196, DT);
      expect(g.pos).toBe(3196);
      expect(g.vel).toBe(0);
    });
    const rests = [1000, 2000];
    it('two rest points a pixel apart are one stop, and the wheel moves on from it', () => {
      const merged = detentRests([2000, 1001.4, 999.8]);
      expect(merged).toEqual([1000, 2000]);
      const d = createDetent();
      // unmerged, the old first-match lookup pinned the page between the two
      const close = [1000, 1004.5, 2000];
      expect(detent(d, close, 1004.5, 1104.5, 500, 2)).toBe(1104.5);
    });
    it('the momentum that brings the page onto a card stops there', () => {
      const d = createDetent();
      expect(detent(d, rests, 900, 1100, 0, 1)).toBe(1000);
      // still gliding in, same gesture: held
      expect(detent(d, rests, 1000, 1200, 200, 1)).toBe(1000);
      noteArrival(d, 1000, 300);
      expect(detent(d, rests, 1000, 1200, 300 + DETENT.continuousMs - 1, 1)).toBe(1000);
      // a wheel that keeps on turning is let through soon after the page arrives
      expect(detent(d, rests, 1000, 1200, 300 + DETENT.continuousMs, 1)).toBe(1200);
    });
    it('a new gesture moves on at once, to the next card at most (nothing waits, nothing queued)', () => {
      const d = createDetent();
      expect(detent(d, rests, 900, 1100, 0, 1)).toBe(1000);
      // even before the page has finished gliding onto the card
      expect(detent(d, rests, 1000, 1200, 50, 2)).toBe(1200);
      const e = createDetent();
      expect(detent(e, rests, 900, 1100, 0, 1)).toBe(1000);
      expect(detent(e, rests, 1000, 2500, 50, 2)).toBe(2000);
    });
    it('a new gesture backwards leaves the card at once, too', () => {
      const d = createDetent();
      expect(detent(d, rests, 900, 1100, 0, 1)).toBe(1000);
      noteArrival(d, 1000, 100);
      expect(detent(d, rests, 1000, 900, 150, 2)).toBe(900);
    });
    it('leaving a card, one gesture glides to a next card less than glide screens away, and stops there', () => {
      const near = [1000, 1400, 3000];
      const d = createDetent();
      // 400 px is within 0.65 of a 900 px screen
      expect(detent(d, near, 1000, 1100, 50, 2, 900)).toBe(1400);
      // the rest of that gesture does not carry it past the card it glided to
      expect(detent(d, near, 1400, 1500, 100, 2, 900)).toBe(1400);
      // a far card is not glided to
      const e = createDetent();
      expect(detent(e, near, 1400, 1500, 50, 3, 900)).toBe(1500);
    });
    it('leaving a card, one notch carries the page to where the card has gone (never past the next)', () => {
      // the card at 1000 is gone 280 px either side of it (Raju: "takes 3 scrolls to move on")
      const leave = (rest: number, dir: 1 | -1) => rest + dir * 280;
      expect(detent(createDetent(), rests, 1000, 1100, 50, 2, 0, leave)).toBe(1280);
      // a bigger gesture still goes further
      expect(detent(createDetent(), rests, 1000, 1500, 50, 2, 0, leave)).toBe(1500);
      // backwards too
      expect(detent(createDetent(), rests, 2000, 1900, 50, 2, 0, leave)).toBe(1720);
      // never past the next card
      expect(detent(createDetent(), [1000, 1150], 1000, 1100, 50, 2, 0, leave)).toBe(1150);
      // still held while the arriving gesture's momentum lasts
      const k = createDetent();
      expect(detent(k, rests, 900, 1100, 0, 1, 0, leave)).toBe(1000);
      expect(detent(k, rests, 1000, 1100, 50, 1, 0, leave)).toBe(1000);
    });
    it('works the same scrolling back up', () => {
      const d = createDetent();
      expect(detent(d, rests, 2100, 1900, 0, 1)).toBe(2000);
      expect(detent(d, rests, 2000, 900, 500, 3)).toBe(1000);
    });
    it('moving between cards is free', () => {
      const d = createDetent();
      expect(detent(d, rests, 1200, 1500, 0, 1)).toBe(1500);
      expect(detent(d, rests, 2100, 3000, 0, 1)).toBe(3000);
    });
    it('a page that left the stop by other means (keyboard, jump) no longer holds the wheel', () => {
      const d = createDetent();
      expect(detent(d, rests, 900, 1100, 0, 1)).toBe(1000);
      noteArrival(d, 1000, 100);
      noteArrival(d, 1400, 200);
      expect(d.at).toBeNull();
    });
  });
});
