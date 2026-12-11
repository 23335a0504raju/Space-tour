import gsap from 'gsap';
import { writePage } from './pagePosition.ts';

/**
 * One way of travelling between cards (Raju, 2026-12-08: "taking some long time to move ... use
 * ease in/out, not linear motion"): an eased flight, slow off the card, fast in between, slow onto
 * the next. The autopilot (autopilot.ts), the bottom bar's ← → and the cards' Next button all use
 * it. Its length grows with the distance, but gently, so a long stretch never drags.
 */
export const FLIGHT = {
  /** Shortest flight (s), for a card half a screen away. */
  min: 0.9,
  /** Added per square root of the screens travelled (s). */
  perScreen: 0.55,
  /** Longest flight (s). */
  max: 3,
} as const;

/** Flight time (s) for `distance` page px on a `viewportH` px tall screen. */
export function flightDuration(distance: number, viewportH: number): number {
  const screens = Math.abs(distance) / Math.max(1, viewportH);
  return Math.min(
    FLIGHT.max,
    Math.max(FLIGHT.min, FLIGHT.min + FLIGHT.perScreen * Math.sqrt(screens)),
  );
}

/** Ease in and out (cubic): 0 → 0, 1 → 1, still at both ends. */
export function easeInOut(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

let active: gsap.core.Tween | null = null;
let cancelInput: (() => void) | null = null;

/** Stops a flight in progress (the page stays where it is). */
export function stopFlight(): void {
  active?.kill();
  active = null;
  cancelInput?.();
  cancelInput = null;
}

/**
 * Flies the page to `top` (px) on the GSAP ticker, the one clock: everything else follows the
 * scroll as usual, so the story stays a function of scroll progress. A wheel, touch or key from the
 * visitor ends it where it is.
 */
export function flyTo(top: number): void {
  stopFlight();
  const from = window.scrollY;
  if (Math.abs(top - from) < 1) return;
  const at = { y: from };
  active = gsap.to(at, {
    y: top,
    duration: flightDuration(top - from, window.innerHeight),
    ease: easeInOut,
    onUpdate: () => writePage(at.y),
    onComplete: () => {
      active = null;
      cancelInput?.();
      cancelInput = null;
    },
  });
  const take = () => stopFlight();
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('wheel', take, opts);
  window.addEventListener('touchstart', take, opts);
  cancelInput = () => {
    window.removeEventListener('wheel', take, opts);
    window.removeEventListener('touchstart', take, opts);
  };
}
