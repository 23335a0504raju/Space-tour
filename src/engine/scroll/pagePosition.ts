/**
 * The page's exact scroll position (2026-12-11, scroll smoothness fix).
 *
 * The browser keeps the page's scroll position in whole pixels, so a glide written through
 * `scrollTo` lands on 1, 2, 1, 2 px a frame, and the story (a function of scroll progress) moved
 * in that uneven staircase. The wheel follower, the autopilot and the cards' flights write the page
 * through `writePage`, which remembers the exact (fractional) value they meant; the story reads
 * `pageY()`, which returns that value for as long as the page is still where it was written, and the
 * browser's own position otherwise (keyboard, scrollbar, touch, jumps). Writers notify the scroll
 * master at once, so the frame rendered next already shows where the page has gone.
 */
let exact = 0;
let written = Number.NaN;
const listeners = new Set<() => void>();

/** Scrolls the page to `y` (px, may be fractional) and tells the scroll master. */
export function writePage(y: number): void {
  window.scrollTo({ top: y, behavior: 'instant' });
  exact = y;
  written = window.scrollY;
  for (const fn of listeners) fn();
}

/** The page's scroll position: the exact value last written, while the page is still there. */
export function pageY(): number {
  const y = window.scrollY;
  return y === written && Math.abs(exact - y) < 1 ? exact : y;
}

/** Calls `fn` after every `writePage`; returns the unsubscribe. */
export function onPageWrite(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
