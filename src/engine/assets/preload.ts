import * as THREE from 'three';
import { chapters } from '../../chapters/registry.ts';
import type { QualityTier } from '../quality/pixelBudget.ts';
import { readDeviceSignals, readTierOverride, recommendTier } from '../quality/detect.ts';
import { CHAPTER_ASSETS } from './chapterAssets.ts';

/**
 * Downloads the journey's files ahead of the visitor (Phase 1, Batch 2, 2026-12-09).
 *
 * It used to fetch all 78 files (31.5 MB, both tiers' variants) from the start screen on, four at a
 * time, competing with the opening's warm-up for bandwidth. Now:
 *  - the start screen waits for the decoders and the opening's files only (SC02, which mounts SC03
 *    and primes SC04 behind the gate), for the visitor's tier;
 *  - once the title is up (Journey calls preloadAhead), the files of the visitor's chapter and the
 *    next AHEAD chapters follow, for that tier only, in journey order, and the window moves with
 *    the visitor;
 *  - blob copies of files only chapters well behind the visitor need are dropped (their loaders
 *    fetch them again if the visitor goes back).
 * Which chapter loads what, per tier, is measured: chapterAssets.ts (scripts/map-chapter-assets.ts).
 * Nothing changes what is drawn: a file not downloaded ahead is fetched by its own loader.
 */

/** The KTX2 transcoder: every KTX2 texture needs it, so it is first in line. */
export const DECODERS: readonly string[] = [
  '/basis/basis_transcoder.js',
  '/basis/basis_transcoder.wasm',
];

/** Chapters whose files the start screen waits for (SC02's warm window covers SC02-SC04). */
const OPENING: readonly string[] = ['sc02-room'];

/** Chapters ahead of the visitor's whose files are downloaded. The warm window mounts one ahead,
 *  so this leaves two chapters of runway. */
export const AHEAD = 3;
/** Blob copies are kept for chapters this far behind the visitor (the warm window reaches one). */
const BEHIND = 2;

/** Not tied to a chapter: Project Bay images, plain <img> shown when a card is opened. Fetched
 *  last, once the visitor's chapters are in (they only warm the HTTP cache). */
export const PAGE_ASSETS: readonly string[] = [
  '/assets/projects/smartway-traffic.webp',
  '/assets/projects/documentdb.webp',
  '/assets/projects/stash.webp',
  '/assets/projects/sports-paramount.webp',
  '/assets/projects/mutiny.webp',
  '/assets/projects/chamillion.webp',
  '/assets/projects/openplan-ai.webp',
  '/assets/projects/referral-bazaar.webp',
  '/assets/projects/scaleup-stories.webp',
];

/**
 * Referenced in the code but never downloaded ahead, with the reason (preload.test.ts requires
 * every referenced asset to be in the chapter map, in PAGE_ASSETS or here). Measured 2026-12-09:
 * no chapter requests them on either tier; if one ever does, its loader fetches it.
 */
export const NOT_PRELOADED: Readonly<Record<string, string>> = {
  '/assets/models/metal_office_desk.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/models/modern_arm_chair_01.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/models/desk_lamp_arm_01.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/models/office_notepads.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/models/Shelf_01.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/models/modern_ceiling_lamp_01.glb': 'room furniture no longer placed (ROOM_MODELS)',
  '/assets/textures/planet_pluto_2k.ktx2': 'in the planet table, never drawn textured',
  '/assets/me/portrait.webp': 'Mission Brief only (its own page)',
};

/** The tier the journey will pick (Journey sets the store from the same two calls). */
export function initialTier(): QualityTier {
  const r = recommendTier(readDeviceSignals());
  return readTierOverride() ?? (r === 'brief' ? 'low' : r);
}

const filesOf = (id: string, tier: QualityTier) => CHAPTER_ASSETS[id]?.[tier] ?? [];
const unique = (urls: Iterable<string>) => [...new Set(urls)];

/** What the start screen waits for, for a tier. */
export function criticalAssets(tier: QualityTier): readonly string[] {
  return unique([...DECODERS, ...OPENING.flatMap((id) => filesOf(id, tier))]);
}

/** What to have downloaded with the visitor at chapter `index`, in the order it is needed. */
export function windowAssets(index: number, tier: QualityTier): readonly string[] {
  const ids = chapters.slice(Math.max(0, index), index + AHEAD + 1).map((c) => c.id);
  // never more than keptAssets keeps: a wanted file dropped as "far behind" was fetched again,
  // dropped again, … (the astronaut, ~170 times from SC10 on, when the opening's files were forced
  // into every window)
  return unique([...DECODERS, ...ids.flatMap((id) => filesOf(id, tier))]);
}

/** Files whose blob copy is still worth keeping with the visitor at `index`. */
export function keptAssets(index: number, tier: QualityTier): ReadonlySet<string> {
  const ids = chapters.slice(Math.max(0, index - BEHIND), index + AHEAD + 1).map((c) => c.id);
  return new Set([...DECODERS, ...ids.flatMap((id) => filesOf(id, tier)), ...PAGE_ASSETS]);
}

export interface PreloadProgress {
  /** 0..1 over the files wanted so far, weighted by bytes once sizes are known. */
  readonly fraction: number;
  /** The same, over the start screen's files only (what the start gate waits for). */
  readonly critical: number;
  /** Files finished so far, in completion order. */
  readonly done: readonly string[];
}

/** Downloaded files as in-memory blob URLs; three.js loaders are pointed at them. */
const blobUrls = new Map<string, string>();
let installed = false;

function installUrlModifier() {
  if (installed) return;
  installed = true;
  // Every three.js FileLoader (GLTF, KTX2 and its transcoder, HDR) resolves through the default
  // manager. A blob URL hands each load a fresh ArrayBuffer, so workers that transfer (detach)
  // buffers, like KTX2's, never break a later load of the same file.
  THREE.DefaultLoadingManager.setURLModifier((url) => {
    const hit = blobUrls.get(url);
    if (hit) return hit;
    try {
      return blobUrls.get(new URL(url, window.location.href).pathname) ?? url;
    } catch {
      return url;
    }
  });
}

/** Average size used for a file whose size is not known yet (keeps the bar honest early on). */
const GUESS_BYTES = 350_000;

const size = new Map<string, number>();
const got = new Map<string, number>();
const done: string[] = [];
const started = new Set<string>();
const listeners = new Set<(p: PreloadProgress) => void>();
let tier: QualityTier | null = null;
let critical: readonly string[] = [];
/** The files wanted now, in order: the start screen's, then the window's (preloadAhead). */
let wanted: readonly string[] = [];
let ahead: { index: number; tier: QualityTier } | null = null;
let criticalDone: Promise<void> | null = null;
let resolveCritical: () => void = () => undefined;
let isCriticalDone = false;
let wake: () => void = () => undefined;
let running = false;

function fractionOf(urls: readonly string[]): number {
  let total = 0;
  let loaded = 0;
  for (const url of urls) {
    const s = size.get(url) ?? GUESS_BYTES;
    total += s;
    loaded += done.includes(url) ? s : Math.min(s, got.get(url) ?? 0);
  }
  return total ? loaded / total : 1;
}

function snapshot(): PreloadProgress {
  return { fraction: fractionOf(wanted), critical: fractionOf(critical), done: [...done] };
}

function report() {
  const p = snapshot();
  for (const l of listeners) l(p);
}

async function fetchOne(url: string) {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(String(res.status));
    // a compressed response's length is not the byte count we read: treat it as unknown
    const len = Number(res.headers.get('content-length'));
    if (len > 0 && !res.headers.get('content-encoding')) size.set(url, len);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let n = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      chunks.push(value);
      n += value.byteLength;
      got.set(url, n);
      report();
    }
    if (!size.has(url)) size.set(url, n);
    const type = res.headers.get('content-type') ?? 'application/octet-stream';
    blobUrls.set(url, URL.createObjectURL(new Blob(chunks as BlobPart[], { type })));
  } catch {
    // leave it to the normal loader
  } finally {
    done.push(url);
    if (!isCriticalDone && critical.every((u) => done.includes(u))) {
      isCriticalDone = true;
      resolveCritical();
    }
    // the window may now be complete (the Project Bay images follow), or start
    if (isCriticalDone) applyAhead();
    else report();
  }
}

/** The next wanted file nobody has started, or null. */
function nextUrl(): string | null {
  for (const url of wanted) if (!started.has(url)) return url;
  return null;
}

async function worker() {
  for (;;) {
    const url = nextUrl();
    if (!url) {
      // idle until the window moves
      await new Promise<void>((resolve) => {
        const previous = wake;
        wake = () => {
          previous();
          resolve();
        };
      });
      continue;
    }
    started.add(url);
    await fetchOne(url);
  }
}

/** Once the start screen's files are in, follow the visitor's window (and drop far blobs). */
function applyAhead() {
  if (!isCriticalDone || !ahead) return;
  const { index, tier: t } = ahead;
  const inWindow = windowAssets(index, t);
  // the Project Bay images once the window's files are all in
  wanted = inWindow.every((u) => done.includes(u))
    ? unique([...inWindow, ...PAGE_ASSETS])
    : inWindow;
  const keep = keptAssets(index, t);
  for (const [url, blob] of blobUrls) {
    if (keep.has(url)) continue;
    URL.revokeObjectURL(blob);
    blobUrls.delete(url);
    // downloadable again: a later window that needs it fetches it ahead once more (the Moon's map:
    // SC06, then SC12)
    started.delete(url);
    done.splice(done.indexOf(url), 1);
  }
  const w = wake;
  wake = () => undefined;
  w();
  report();
}

/**
 * Start downloading the start screen's files (later calls share the same run), reporting byte
 * progress to `onProgress` until the returned unsubscribe is called. `critical` resolves when
 * they are in. A failed file is skipped (its loader falls back to the network later), so the
 * promise never rejects and the gate can never get stuck.
 */
export function preloadJourney(onProgress?: (p: PreloadProgress) => void): {
  readonly critical: Promise<void>;
  readonly unsubscribe: () => void;
} {
  installUrlModifier();
  if (onProgress) listeners.add(onProgress);
  criticalDone ??= new Promise<void>((resolve) => (resolveCritical = resolve));
  // ?preload=off: nothing is downloaded ahead and `critical` never resolves, so the journey opens
  // on its give-up timer wherever the page has been scrolled to meanwhile, and the loaders fetch
  // what each chapter asks for (scripts/map-chapter-assets.ts records it)
  if (!running && window.location.search.includes('preload=off')) running = true;
  if (!running) {
    running = true;
    tier = initialTier();
    critical = criticalAssets(tier);
    wanted = critical;
    // 4 at a time: fast on HTTP/2, polite on HTTP/1 and mobile radios
    for (let i = 0; i < 4; i += 1) void worker();
  }
  onProgress?.(snapshot());
  return {
    critical: criticalDone,
    unsubscribe: () => {
      if (onProgress) listeners.delete(onProgress);
    },
  };
}

/**
 * Move the download window to the visitor's chapter (index in the registry) and tier. Takes effect
 * once the start screen's files are in; Journey calls it from the title on.
 */
export function preloadAhead(index: number, visitorTier: QualityTier): void {
  if (ahead?.index === index && ahead.tier === visitorTier) return;
  ahead = { index, tier: visitorTier };
  applyAhead();
}

/** The tier the start screen's files were picked for (tests, measuring). */
export function preloadTier(): QualityTier | null {
  return tier;
}
