import { useEffect } from 'react';
import gsap from 'gsap';
import { useJourneyStore } from '../store.ts';
import { createPilot, pilotDone, pilotStep } from './autopilot.ts';

/**
 * Runs the autopilot (autopilot.ts) while the store says it is on: on the GSAP ticker, the one
 * clock, it writes the page's scroll position, and everything else follows the scroll as usual.
 * Any wheel, touch, key or click elsewhere hands control back at once; so does a modal (Project
 * Bay) opening, or the end of the page. The store changes only on those events, never per frame.
 */
export function useAutopilot(
  enabled: boolean,
  rests: () => readonly number[],
  cardShown: () => boolean,
): void {
  const on = useJourneyStore((s) => s.autopilot);
  useEffect(() => {
    if (!enabled || !on) return;
    const stop = () => useJourneyStore.getState().setAutopilot(false);
    const pilot = createPilot(window.scrollY);
    let written = window.scrollY;

    const tick = () => {
      if (document.querySelector('dialog[open]')) return stop();
      // someone else moved the page (a jump, the keyboard): fly on from there
      if (Math.abs(window.scrollY - written) > 2) {
        pilot.pos = window.scrollY;
        pilot.holdAt = null;
        pilot.leg = null;
      }
      const end = document.documentElement.scrollHeight - window.innerHeight;
      const y = pilotStep(pilot, rests(), performance.now(), window.innerHeight, cardShown(), end);
      if (Math.round(y) !== Math.round(window.scrollY))
        window.scrollTo({ top: y, behavior: 'instant' });
      written = window.scrollY;
      if (pilotDone(pilot, end)) stop();
    };
    // the visitor takes the controls back; the autopilot's own button toggles it instead
    const own = (e: Event) =>
      e.target instanceof Element && e.target.closest('[data-autopilot]') !== null;
    const take = (e: Event) => {
      if (!own(e)) stop();
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('wheel', take, opts);
    window.addEventListener('touchstart', take, opts);
    window.addEventListener('pointerdown', take, opts);
    window.addEventListener('keydown', take, opts);
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      window.removeEventListener('wheel', take, opts);
      window.removeEventListener('touchstart', take, opts);
      window.removeEventListener('pointerdown', take, opts);
      window.removeEventListener('keydown', take, opts);
    };
  }, [enabled, on, rests, cardShown]);
}
