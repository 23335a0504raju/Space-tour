import { describe, expect, it } from 'vitest';
import { AUTOPILOT, createPilot, pilotDone, pilotStep } from './autopilot.ts';
import { FLIGHT, easeInOut, flightDuration } from './flight.ts';

const VH = 900;
const rests = [1000, 2000];
const END = 3000;

/** Runs the pilot at 60 fps from `from` for `ms`; the card is shown when `shown(now)` says so. */
function fly(
  p: ReturnType<typeof createPilot>,
  from: number,
  ms: number,
  shown: (now: number) => boolean = () => true,
) {
  const out: number[] = [];
  for (let t = 0; t <= ms; t += 1000 / 60) {
    out.push(pilotStep(p, rests, from + t, VH, shown(from + t), END));
  }
  return out;
}

describe('flight', () => {
  it('eases in and out: still at both ends, fastest in the middle', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    const d = 0.01;
    const start = easeInOut(d) / d;
    const mid = (easeInOut(0.5 + d) - easeInOut(0.5)) / d;
    expect(start).toBeLessThan(0.01);
    expect(mid).toBeGreaterThan(1.4);
  });
  it('takes longer for longer distances, within its bounds', () => {
    expect(flightDuration(450, VH)).toBeGreaterThanOrEqual(FLIGHT.min);
    expect(flightDuration(9000, VH)).toBeGreaterThan(flightDuration(900, VH));
    expect(flightDuration(1e6, VH)).toBe(FLIGHT.max);
  });
});

describe('autopilot', () => {
  it('flies to the next card in one eased leg and stops on it', () => {
    const p = createPilot(0);
    const path = fly(p, 0, flightDuration(1000, VH) * 1000 + 100);
    expect(p.pos).toBe(1000);
    expect(p.holdAt).toBe(1000);
    // slow start, fast middle, slow arrival
    const steps = path.slice(1).map((y, i) => y - (path[i] ?? 0));
    const moving = steps.filter((s) => s > 0);
    const mid = Math.max(...moving);
    expect(moving[1] ?? 0).toBeLessThan(mid / 5);
    expect(moving[moving.length - 2] ?? 0).toBeLessThan(mid / 5);
  });
  it('waits until the card has fully appeared, then gives it the reading time', () => {
    const p = createPilot(1000);
    p.holdAt = 1000;
    fly(p, 0, 2000, () => false);
    expect(p.pos).toBe(1000);
    fly(p, 2100, AUTOPILOT.readMs - 200);
    expect(p.pos).toBe(1000);
    fly(p, 2100 + AUTOPILOT.readMs, 600);
    expect(p.pos).toBeGreaterThan(1000);
  });
  it('starting on a card moves on from it', () => {
    const p = createPilot(1000);
    fly(p, 0, 600);
    expect(p.pos).toBeGreaterThan(1000);
  });
  it('is a function of time, whatever the frame rate', () => {
    const a = createPilot(0);
    const b = createPilot(0);
    for (let t = 0; t < 600; t += 1000 / 60) pilotStep(a, rests, t, VH, true, END);
    for (let t = 0; t < 600; t += 1000 / 30) pilotStep(b, rests, t, VH, true, END);
    pilotStep(a, rests, 600, VH, true, END);
    pilotStep(b, rests, 600, VH, true, END);
    expect(a.pos).toBeCloseTo(b.pos, 6);
  });
  it('ends at the bottom of the page', () => {
    const p = createPilot(2000);
    fly(p, 0, 20000);
    expect(p.pos).toBe(END);
    expect(pilotDone(p, END)).toBe(true);
  });
});
