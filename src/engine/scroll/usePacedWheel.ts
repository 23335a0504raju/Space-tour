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
  releaseQueued,
  wheelStep,
} from './pacing.ts';

/**
 * Desktop wheel/trackpad governor. Touch, keyboard, scrollbar drags and programmatic jumps stay
 * native: we only follow them (when the page moves by itself, the target re-syncs to it). Runs on
 * the GSAP ticker, the one clock. Disabled for reduced motion, where the journey is a photo story.
 * `rests()` gives the cards' rest points in page px (ascending): the wheel stops on each until
 * `cardShown()` says the card there has fully appeared (pacing.ts); `leave` where each card has
 * gone, so one gesture moves on from it.
 */
export function usePacedWheel(
  enabled: boolean,
  rests: () => readonly number[],
  cardShown: () => boolean,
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
      const from = target;
      target = Math.min(max(), Math.max(0, target + wheelStep(e.deltaY, e.deltaMode, vh)));
      const r = rests();
      target = detent(
        stop,
        r,
        from,
        target,
        performance.now(),
        burst.stream,
        cardShown(),
        vh,
        leave,
      );
      // a stop (or the glide to one) is reached whole; any other target stays near the page (a card's
      // exit, 0.2-0.4 screens away, is well inside the lead)
      if (!r.includes(target)) target = clampLead(window.scrollY, target, vh);
    };
    const tick = () => {
      noteArrival(stop, rests(), window.scrollY, performance.now(), burst.stream);
      if (Math.abs(window.scrollY - last) > 2) {
        target = window.scrollY;
        last = window.scrollY;
        return;
      }
      const vh = window.innerHeight;
      // scrolls made while the card came in carry the page on once it is shown
      if (stop.pending !== 0 && !stop.open) {
        const r = rests();
        const queued = releaseQueued(stop, r, cardShown(), vh, leave);
        if (queued !== null)
          target = r.includes(queued) ? queued : clampLead(window.scrollY, queued, vh);
      }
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
  }, [enabled, rests, cardShown, leave]);
}
