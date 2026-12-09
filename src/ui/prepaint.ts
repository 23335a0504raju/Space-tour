/**
 * Paints every chapter card, effectively invisibly, through its whole entrance before the journey
 * needs it.
 *
 * Chrome compiles a GPU pipeline for each kind of draw (a rounded box filled with a gradient, text
 * inside a clip, an image in a faded layer) the first time it rasterises one; on a first visit
 * (empty shader cache) each compile stalls the GPU process for 30–290 ms while the page's main
 * thread is idle (Chrome trace: RendererRasterWorker → DoEndRasterCHROMIUM, waiting on a Dawn
 * worker's CreatePipelineAsyncEvent). The cards are hidden until their rest point, so those
 * compiles used to land mid-scroll.
 *
 * A card's entrance (src/ui/cardReveal.ts) draws it in forms its resting state does not: a rounded
 * clip opening, children fading in their own layers, a scaled button. Painting only one state
 * missed those (SC07's card background compiled at 160 ms when the second outpost card came in), so
 * each hidden card is stepped through its own reveal timeline at `STATES`, `FRAMES` frames each, with
 * the card at 1 % opacity (`className` beats the inline visibility and opacity the Director
 * writes). Afterwards every card is put back exactly where the Director left it (`last`). A card
 * the Director starts showing meanwhile is handed back at once. The cards stay inert throughout.
 * Runs once per mount; returns a cancel function.
 */
export interface PrepaintEntry {
  readonly el: HTMLElement;
  readonly reveal?: { progress(p: number): unknown };
  /** the visibility the Director last wrote (0 = hidden) */
  readonly last: number;
}

/** reveal progress values painted, in order; 1 is the card at rest */
const STATES = [0.2, 0.45, 0.7, 1] as const;
/** frames each state is held */
const FRAMES = 4;

export function prepaintCards(
  root: HTMLElement,
  className: string,
  entries: () => Iterable<PrepaintEntry>,
): () => void {
  let live = true;
  let raf = 0;
  const held = new Set<PrepaintEntry>();
  /** hand a card back in the state the Director wrote */
  const release = (e: PrepaintEntry) => {
    e.reveal?.progress(e.last);
    e.el.style.setProperty('--o', e.last.toFixed(3));
    e.el.classList.remove(className);
    held.delete(e);
  };
  const frames = (n: number) =>
    new Promise<void>((done) => {
      const tick = () => {
        n -= 1;
        if (n <= 0) done();
        else raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  const run = async () => {
    const images = [...root.querySelectorAll('img')];
    for (const img of images) img.loading = 'eager';
    await Promise.all([
      document.fonts.ready,
      ...images.map((img) => img.decode().catch(() => undefined)),
    ]);
    if (!live) return;
    performance.mark('prepaint:start');
    for (const e of entries()) if (e.last === 0) held.add(e);
    for (const p of STATES) {
      for (const e of [...held]) {
        if (e.last !== 0) {
          release(e);
          continue;
        }
        e.el.classList.add(className);
        e.el.style.setProperty('--o', String(p));
        e.reveal?.progress(p);
      }
      // a few frames: new layers raster over one or two, then draw (the compiles happen in both)
      await frames(FRAMES);
      if (!live) return;
    }
    for (const e of [...held]) release(e);
    performance.mark('prepaint:end');
  };
  void run();
  return () => {
    live = false;
    cancelAnimationFrame(raf);
    for (const e of [...held]) release(e);
  };
}
