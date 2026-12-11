import { useEffect } from 'react';
import gsap from 'gsap';
import type { CardExit } from './pacing.ts';
import { writePage } from './pagePosition.ts';
import {
  admitWheel,
  chargeBurst,
  clampLead,
  createBurst,
  createDetent,
  detent,
  createGlide,
  glide,
  noteArrival,
  wheelStep,
} from './pacing.ts';

/**
 * Desktop wheel/trackpad governor. Touch, keyboard, scrollbar drags and programmatic jumps stay
 * native: we only follow them (when the page moves by itself, the target re-syncs to it). Runs on
 * the GSAP ticker, the one clock. Disabled for reduced motion, where the journey is a photo story.
 * `rests()` gives the cards' rest points in page px (ascending): a gesture's momentum stops on each
 * (pacing.ts), and the next gesture moves on at once; `leave` where each card has gone, so one
 * gesture moves on from it. Every wheel event is answered in the frame it arrives: nothing is
 * queued or released later (2026-12-11 scroll sync fix).
 */
export function usePacedWheel(
  enabled: boolean,
  rests: () => readonly number[],
  leave?: CardExit,
): void {
  useEffect(() => {
    if (!enabled) return;
    // the follower's exact position (fractional px): the page itself only keeps whole pixels, and
    // the story reads this value through pagePosition.ts, so a glide is smooth, not 1-2-1-2 px steps
    const g = createGlide(window.scrollY);
    let target = g.pos;
    const burst = createBurst();
    const stop = createDetent();
    const max = () => document.documentElement.scrollHeight - window.innerHeight;
    // someone else moved the page (keyboard, scrollbar, jump): carry on from where it really is
    const resync = () => {
      if (Math.abs(window.scrollY - Math.round(g.pos)) <= 2) return false;
      g.pos = window.scrollY;
      g.vel = 0;
      target = g.pos;
      return true;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      // a modal (Project Bay) scrolls itself; the page must stay where it is
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      const vh = window.innerHeight;
      // a fling that has already carried about one chapter: ignore the rest of its momentum
      if (!admitWheel(burst, performance.now(), vh)) return;
      resync();
      const step = wheelStep(e.deltaY, e.deltaMode, vh);
      // a reversal turns the page at once: the glide still owed the old way is dropped (it used to
      // carry the page on, then bring it back a moment later)
      if (Math.sign(step) !== Math.sign(target - g.pos)) {
        target = g.pos;
        g.vel = 0;
      }
      const from = target;
      target = Math.min(max(), Math.max(0, target + step));
      const r = rests();
      target = detent(stop, r, from, target, performance.now(), burst.stream, vh, leave);
      // a stop (or the glide to one) is reached whole; any other target stays near the page (a card's
      // exit, 0.2-0.4 screens away, is well inside the lead)
      if (!r.includes(target)) target = clampLead(g.pos, target, vh);
    };
    const tick = () => {
      if (resync()) return;
      noteArrival(stop, g.pos, performance.now());
      if (target === g.pos && g.vel === 0) return;
      const from = g.pos;
      glide(g, target, gsap.ticker.deltaRatio() / 60);
      chargeBurst(burst, g.pos - from, target - from, window.innerHeight);
      writePage(g.pos);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    // before the scene renders this tick (R3F advances on the same ticker), so it shows this step
    gsap.ticker.add(tick, false, true);
    return () => {
      window.removeEventListener('wheel', onWheel);
      gsap.ticker.remove(tick);
    };
  }, [enabled, rests, leave]);
}
