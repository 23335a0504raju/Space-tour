/**
 * Spreads warm-up work over frames (step 8, 2026-12-09). A hidden chapter used to upload all its
 * textures and buffers in one task when its shaders finished linking: 77–92 ms for SC07 and SC10,
 * 104 ms for SC11b (measure-freezes --why), landing as a hitch in the chapter before it.
 *
 * `inFrames` hands out items one by one at the start of animation frames, up to `budgetMs` per
 * frame (at least one item per frame, so a single big item still finishes). It stops early, and
 * resolves false, as soon as `alive()` says the work is no longer wanted (the chapter came on
 * screen, where its own first frame uploads whatever is left, or it unmounted).
 */
export function inFrames<T>(
  items: readonly T[],
  work: (batch: readonly T[]) => void,
  alive: () => boolean,
  budgetMs = 4,
  /** items in the first batch; later batches size themselves from measured cost */
  first = 1,
  /** most items per batch: 1 for work whose cost varies a lot from item to item (the budget is
   *  checked between batches) */
  most = Infinity,
): Promise<boolean> {
  return new Promise((resolve) => {
    let next = 0;
    let perItem = 0;
    const step = () => {
      if (!alive()) {
        resolve(false);
        return;
      }
      const start = performance.now();
      while (next < items.length) {
        const n = Math.min(
          most,
          perItem > 0
            ? Math.max(1, Math.floor((budgetMs - (performance.now() - start)) / perItem))
            : first,
        );
        const batch = items.slice(next, next + n);
        const s = performance.now();
        work(batch);
        next += batch.length;
        const cost = (performance.now() - s) / batch.length;
        perItem = perItem > 0 ? perItem * 0.5 + cost * 0.5 : cost;
        if (performance.now() - start >= budgetMs) break;
      }
      if (next >= items.length) resolve(true);
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
