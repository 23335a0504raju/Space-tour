import { smooth } from '../handoff.ts';
import type { Craft, CraftStop } from '../space/craft.ts';
import { OUTPOST_STOPS } from './outboundTime.ts';

/**
 * The Spotmies sites on SC07's legs (pure layout; unit-tested). Each site's home page is thrown up
 * as a hologram beside one of the first five craft the ship slows beside (space/craft.ts: the ISS,
 * Hubble, the geostationary pair, the Lunar Module, LRO), riding along with it on its starboard
 * side, and its card holds on the left of the frame (overlays.tsx). Raju, 2026-12-08: "at start during satellite show
 * the works that is showing in asteroids, remove asteroids work from there" (the sites stood on
 * asteroids in the belt until then).
 */

/**
 * The sites in atlas order (outposts.ktx2, `npm run assets:projects`); ids from experience.ts.
 * ScaleUp Stories (the atlas's sixth page) is left out (Raju, 2026-12-08).
 */
export const OUTPOST_SITES = [
  'sports-paramount',
  'mutiny',
  'chamillion',
  'openplan-ai',
  'referral-bazaar',
] as const;
/** The atlas: 2 columns × 3 rows of 640 × 360 pages. */
export const ATLAS = { columns: 2, rows: 3, cell: [640, 360] as const } as const;

/** The hologram's own size (the pages' 16:9), before it is scaled to its craft. */
export const SCREEN = { width: 9.6, height: 5.4 } as const;

export interface Outpost {
  readonly site: (typeof OUTPOST_SITES)[number];
  /** Index of the craft stop it rides with (SC07_STOPS). */
  readonly craftStop: number;
  /** Chapter time of the hold. */
  readonly stop: number;
  /** The card's side of the frame: always the left, the craft and its hologram on the right. */
  readonly side: 1;
}

export const OUTPOSTS: readonly Outpost[] = OUTPOST_SITES.map((site, i) => ({
  site,
  craftStop: i,
  stop: OUTPOST_STOPS[i] ?? 0.5,
  side: 1,
}));

/**
 * Where the hologram rides relative to its craft (local units, the ship's frame): to starboard of
 * it, a little up, the same distance ahead; and its width, sized from the stop's camera so it reads
 * about a quarter of the frame across whatever the craft's size or distance. `aim`: how far to
 * starboard of the craft the camera looks, so the craft and the hologram share the right of the
 * frame, clear of the card on the left.
 */
export function hologram(stop: CraftStop): {
  offset: readonly [number, number, number];
  width: number;
  aim: number;
} {
  const c: Craft | undefined = stop.craft[0];
  if (!c) return { offset: [0, 0, 0], width: SCREEN.width, aim: 0 };
  // the craft is 30 m ahead of the ship mid-stop (craft.ts STALL)
  const distance = Math.hypot(c.x - stop.eye[0], c.y - stop.eye[1], -30 - stop.eye[2]);
  const width = 2 * distance * Math.tan((13 * Math.PI) / 180);
  // clear of the craft however it is turned (the ISS is wider than its trusses look)
  const gap = c.size * 0.75 + width * 0.58;
  // the pair's middle about 11 degrees right of the frame's centre
  const aim = gap / 2 - distance * Math.tan((11 * Math.PI) / 180);
  return { offset: [gap, width * 0.1, 0], width, aim };
}

/** A site's hologram unfolds as the camera comes in, and stays lit after. */
export function screenOpen(i: number, t: number): number {
  const stop = OUTPOSTS[i]?.stop ?? 0;
  return smooth((t - (stop - 0.035)) / 0.02);
}
