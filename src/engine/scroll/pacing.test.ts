import { describe, expect, it } from 'vitest';
import {
  DETENT,
  PACING,
  createDetent,
  detent,
  detentRests,
  noteArrival,
  releaseQueued,
  admitWheel,
  chargeBurst,
  clampLead,
  createBurst,
  follow,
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

  it('delivers one notch in full, gliding: half in about 0.3 s, 90 % within 1 s (step 3b)', () => {
    let y = 0;
    const target = clampLead(0, wheelStep(100, 0, VH), VH);
    for (let i = 0; i < 17; i += 1) y = follow(y, target, 1);
    expect(y).toBeGreaterThan(45);
    expect(y).toBeLessThan(60);
    for (let i = 17; i < 60; i += 1) y = follow(y, target, 1);
    expect(y).toBeGreaterThan(90);
    for (let i = 0; i < 120; i += 1) y = follow(y, target, 1);
    expect(y).toBe(100);
  });

  it('keeps up with a brisk mouse wheel (10 notches per second) without losing input', () => {
    let y = 0;
    let target = 0;
    for (let f = 0; f < 120; f += 1) {
      if (f % 6 === 0) target = clampLead(y, target + wheelStep(100, 0, VH), VH);
      y = follow(y, target, 1);
    }
    // let the glide settle (about 3 s at the step-3b ease), then every notch has arrived
    for (let f = 0; f < 180; f += 1) y = follow(y, target, 1);
    expect(y).toBe(2000);
  });

  it('speed is bounded smoothly by the lead: never more than maxLead × ease per frame', () => {
    let y = 0;
    let target = 0;
    let fastest = 0;
    for (let i = 0; i < 120; i += 1) {
      target = clampLead(y, target + 400, VH); // input far beyond the lead, every frame
      const next = follow(y, target, 1);
      fastest = Math.max(fastest, next - y);
      y = next;
    }
    expect(fastest).toBeLessThanOrEqual(PACING.maxLead * VH * PACING.ease + 1e-6);
  });

  it('eases out without a constant-speed plateau (one ease, no cap)', () => {
    let y = 0;
    const steps: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const next = follow(y, 300, 1);
      steps.push(next - y);
      y = next;
    }
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]!).toBeLessThan(steps[i - 1]!);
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
    let y = 0;
    let target = 0;
    const frames = deltas.length + 180;
    for (let f = 0; f < frames; f += 1) {
      const d = deltas[f] ?? 0;
      if (d && admitWheel(burst, f * (1000 / 60), VH))
        target = clampLead(y, target + wheelStep(d, 0, VH), VH);
      const next = follow(y, target, 1);
      chargeBurst(burst, next - y, target - y, VH);
      y = next;
    }
    return { screens: y / VH, spent: burst.spent };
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
    let a = 0;
    for (let i = 0; i < 120; i += 1) a = follow(a, 100, 1);
    expect(a).toBe(100);
    let b = 0;
    for (let i = 0; i < 60; i += 1) b = follow(b, 100, 2);
    expect(b).toBe(100);
  });

  describe('card stops', () => {
    it('the follower reaches a target a few pixels away (whole-pixel scrolling)', () => {
      let y = 3193;
      for (let i = 0; i < 10; i += 1) y = Math.round(follow(y, 3196, 1));
      expect(y).toBe(3196);
    });
    const rests = [1000, 2000];
    it('two rest points a pixel apart are one stop, and the wheel moves on from it', () => {
      const merged = detentRests([2000, 1001.4, 999.8]);
      expect(merged).toEqual([1000, 2000]);
      const d = createDetent();
      // unmerged, the old first-match lookup pinned the page between the two
      const close = [1000, 1004.5, 2000];
      noteArrival(d, close, 1004.5, 0, 1);
      expect(detent(d, close, 1004.5, 1104.5, 500, 2, true)).toBe(1104.5);
    });
    it('a wheel moving down stops on the next card instead of passing it', () => {
      const d = createDetent();
      expect(detent(d, rests, 900, 1100, 0, 1, false)).toBe(1000);
      // the momentum that brought it there cannot carry it past, even once the card is shown
      noteArrival(d, rests, 1000, 100, 1);
      expect(detent(d, rests, 1000, 1200, 200, 1, true)).toBe(1000);
      expect(detent(d, rests, 1000, 1200, 900, 1, true)).toBe(1000);
      // a wheel that never pauses is let through after a while
      expect(detent(d, rests, 1000, 1200, 100 + DETENT.continuousMs, 1, true)).toBe(1200);
    });
    it('a new gesture moves on as soon as the card is shown, to the next card at most', () => {
      const d = createDetent();
      noteArrival(d, rests, 1000, 0, 1);
      expect(detent(d, rests, 1000, 1200, 50, 2, true)).toBe(1200);
      const e = createDetent();
      noteArrival(e, rests, 1000, 0, 1);
      expect(detent(e, rests, 1000, 2500, 50, 2, true)).toBe(2000);
    });
    it('scrolls made while the card comes in are kept and carry the page on once it is shown', () => {
      const d = createDetent();
      noteArrival(d, rests, 1000, 0, 1);
      expect(detent(d, rests, 1000, 1100, 100, 2, false)).toBe(1000);
      expect(detent(d, rests, 1000, 1100, 300, 3, false)).toBe(1000);
      expect(releaseQueued(d, rests, false)).toBeNull();
      expect(releaseQueued(d, rests, true)).toBe(1200);
      // released once; the page is free to leave
      expect(releaseQueued(d, rests, true)).toBeNull();
      expect(detent(d, rests, 1000, 1100, 400, 4, true)).toBe(1100);
      // the momentum of the arriving gesture is not kept
      const e = createDetent();
      noteArrival(e, rests, 1000, 0, 1);
      expect(detent(e, rests, 1000, 1100, 100, 1, false)).toBe(1000);
      expect(releaseQueued(e, rests, true)).toBeNull();
    });
    it('leaving a card, one gesture glides to a next card less than glide screens away', () => {
      const near = [1000, 1400, 3000];
      const d = createDetent();
      noteArrival(d, near, 1000, 0, 1);
      // 400 px is within 0.65 of a 900 px screen
      expect(detent(d, near, 1000, 1100, 50, 2, true, 900)).toBe(1400);
      // a far card is not glided to
      const e = createDetent();
      noteArrival(e, near, 1400, 0, 1);
      expect(detent(e, near, 1400, 1500, 50, 2, true, 900)).toBe(1500);
      // queued scrolls glide the same way
      const f = createDetent();
      noteArrival(f, near, 1000, 0, 1);
      detent(f, near, 1000, 1100, 50, 2, false, 900);
      expect(releaseQueued(f, near, true, 900)).toBe(1400);
    });
    it('leaving a card, one notch carries the page to where the card has gone (never past the next)', () => {
      // the card at 1000 is gone 280 px either side of it (Raju: "takes 3 scrolls to move on")
      const leave = (rest: number, dir: 1 | -1) => rest + dir * 280;
      const d = createDetent();
      noteArrival(d, rests, 1000, 0, 1);
      expect(detent(d, rests, 1000, 1100, 50, 2, true, 0, leave)).toBe(1280);
      // a bigger gesture still goes further
      const e = createDetent();
      noteArrival(e, rests, 1000, 0, 1);
      expect(detent(e, rests, 1000, 1500, 50, 2, true, 0, leave)).toBe(1500);
      // backwards too
      const f = createDetent();
      noteArrival(f, rests, 2000, 0, 1);
      expect(detent(f, rests, 2000, 1900, 50, 2, true, 0, leave)).toBe(1720);
      // never past the next card
      const close = [1000, 1150];
      const g = createDetent();
      noteArrival(g, close, 1000, 0, 1);
      expect(detent(g, close, 1000, 1100, 50, 2, true, 0, leave)).toBe(1150);
      // scrolls queued while the card came in leave the same way
      const h = createDetent();
      noteArrival(h, rests, 1000, 0, 1);
      detent(h, rests, 1000, 1100, 50, 2, false, 0, leave);
      expect(releaseQueued(h, rests, true, 0, leave)).toBe(1280);
      // still held while it arrives: the push only applies once the card may be left
      const k = createDetent();
      noteArrival(k, rests, 1000, 0, 1);
      expect(detent(k, rests, 1000, 1100, 50, 1, true, 0, leave)).toBe(1000);
    });
    it('works the same scrolling back up', () => {
      const d = createDetent();
      expect(detent(d, rests, 2100, 1900, 0, 1, false)).toBe(2000);
      noteArrival(d, rests, 2000, 0, 1);
      expect(detent(d, rests, 2000, 900, 500, 3, true)).toBe(1000);
    });
    it('moving between cards is free', () => {
      const d = createDetent();
      expect(detent(d, rests, 1200, 1500, 0, 1, true)).toBe(1500);
      expect(detent(d, rests, 2100, 3000, 0, 1, true)).toBe(3000);
    });
  });
});
