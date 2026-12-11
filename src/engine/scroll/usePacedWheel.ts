import { useEffect } from 'react';
import gsap from 'gsap';
import type { CardExit } from './pacing.ts';
import {
  admitWheel,
  chargeBurst,
  clampLead,
  createBurst,
  createDetent,
  detent,
  follow,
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
    let target = window.scrollY;
    let last = window.scrollY;
    const burst = createBurst();
    const stop = createDetent();
    const max = () => document.documentElement.scrollHeight - window.innerHeight;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      // a modal (Project Bay) scrolls itself; the page must stay where it is
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      const vh = window.innerHeight;
      // a fling that has already carried about one chapter: ignore the rest of its momentum
      if (!admitWheel(burst, performance.now(), vh)) return;
      // someone else moved the page (keyboard, jump): start from where it really is
      if (Math.abs(window.scrollY - last) > 2) target = window.scrollY;
      const step = wheelStep(e.deltaY, e.deltaMode, vh);
      // a reversal turns the page at once: the glide still owed the old way is dropped (it used to
      // carry the page on, then bring it back a moment later)
      if (Math.sign(step) !== Math.sign(target - window.scrollY)) target = window.scrollY;
      const from = target;
      target = Math.min(max(), Math.max(0, target + step));
      const r = rests();
      target = detent(stop, r, from, target, performance.now(), burst.stream, vh, leave);
      // a stop (or the glide to one) is reached whole; any other target stays near the page (a card's
      // exit, 0.2-0.4 screens away, is well inside the lead)
      if (!r.includes(target)) target = clampLead(window.scrollY, target, vh);
    };
    const tick = () => {
      noteArrival(stop, window.scrollY, performance.now());
      if (Math.abs(window.scrollY - last) > 2) {
        target = window.scrollY;
        last = window.scrollY;
        return;
      }
      const vh = window.innerHeight;
      if (target === window.scrollY) return;
      const next = follow(window.scrollY, target, gsap.ticker.deltaRatio());
      chargeBurst(burst, next - window.scrollY, target - window.scrollY, vh);
      window.scrollTo({ top: next, behavior: 'instant' });
      last = window.scrollY;
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    gsap.ticker.add(tick);
    return () => {
      window.removeEventListener('wheel', onWheel);
      gsap.ticker.remove(tick);
    };
  }, [enabled, rests, leave]);
}
