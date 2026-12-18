import { pageY } from '../engine/scroll/pagePosition.ts';
import { lastShown as c } from './probe.ts';

/**
 * Scroll recorder (2026-12-18, Raju: "stopping and moving in milliseconds", not reproducible with
 * simulated wheels). Loaded only with `?scrolllog` in the address. Records every wheel event as the
 * browser delivers it and, every frame, the frame time, the page position and the camera the
 * Director set, from the first wheel event for RECORD_S seconds, then saves `scroll-log.json`
 * (Downloads) for offline analysis.
 * Touches nothing: it only listens and reads.
 */
const RECORD_S = 30;

export function startScrollLog(): void {
  const wheels: number[][] = [];
  const frames: number[][] = [];
  let start: number | null = null;
  let done = false;

  const badge = document.createElement('div');
  badge.textContent = 'Scroll log: scroll to start recording';
  Object.assign(badge.style, {
    position: 'fixed',
    left: '12px',
    bottom: '12px',
    zIndex: '99999',
    padding: '6px 10px',
    font: '12px/1.3 monospace',
    color: '#fff',
    background: 'rgba(160, 20, 20, 0.85)',
    borderRadius: '4px',
    pointerEvents: 'none',
  });
  document.body.appendChild(badge);

  window.addEventListener(
    'wheel',
    (e) => {
      if (done) return;
      const now = performance.now();
      start ??= now;
      wheels.push([now, e.deltaY, e.deltaMode, e.deltaX]);
    },
    { capture: true, passive: true },
  );

  const save = () => {
    done = true;
    const data = {
      ua: navigator.userAgent,
      dpr: window.devicePixelRatio,
      viewport: [window.innerWidth, window.innerHeight],
      screen: [screen.width, screen.height],
      max: document.documentElement.scrollHeight - window.innerHeight,
      wheels,
      frames,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scroll-log.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    badge.textContent = 'Scroll log saved: scroll-log.json in Downloads';
    badge.style.background = 'rgba(20, 120, 40, 0.85)';
  };

  const tick = (now: number) => {
    if (done) return;
    if (start !== null) {
      frames.push([
        now,
        window.scrollY,
        pageY(),
        c.index,
        c.localT,
        c.t,
        c.x,
        c.y,
        c.z,
        c.tx,
        c.ty,
        c.tz,
      ]);
      const left = Math.ceil(RECORD_S - (now - start) / 1000);
      badge.textContent = `Scroll log: recording, ${left} s left`;
      if (now - start > RECORD_S * 1000) {
        save();
        return;
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
