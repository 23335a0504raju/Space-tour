import * as THREE from 'three';

/**
 * What the first scenes (SC02 room, SC03 departure, SC04 cockpit: the start gate's warm window)
 * need. The start gate waits for these only; everything else keeps downloading in the background while the visitor
 * reads the title (it used to wait for all ~17 MB, half of it the far chapters' models).
 */
export const CRITICAL_ASSETS: readonly string[] = [
  // decoders first: every KTX2 texture needs them
  '/basis/basis_transcoder.js',
  '/basis/basis_transcoder.wasm',
  '/assets/env/empty_warehouse_01_1k.hdr',
  '/assets/models/astronaut.glb',
  '/assets/models/astronaut-eva.glb',
  '/assets/models/bridge.glb',
  '/assets/models/metal_office_desk.glb',
  '/assets/models/modern_arm_chair_01.glb',
  '/assets/models/desk_lamp_arm_01.glb',
  '/assets/models/potted_plant_04.glb',
  '/assets/models/office_notepads.glb',
  '/assets/models/Shelf_01.glb',
  '/assets/models/modern_ceiling_lamp_01.glb',
  // the bridge's screen
  '/assets/textures/earth_day_2k.ktx2',
  // the hologram on the desk
  '/assets/me/hologram.ktx2',
];

/**
 * Every file the journey loads, fetched once from the start gate on (FIX_LIST 8), in journey order:
 * the first scenes' files, then the rest in the background. Kept in sync with the code by
 * preload.test.ts.
 */
export const JOURNEY_ASSETS: readonly string[] = [
  ...CRITICAL_ASSETS,
  // the sky of every space chapter (DeepSky bakes it from this photograph; needed from SC05 on, so
  // first in line). Balanced loads the 4K, the other tiers the 2K.
  '/assets/textures/milky_way_4k.ktx2',
  '/assets/textures/milky_way_2k.ktx2',
  // background, in the order the journey meets them
  // ship and space (SC05 launch onwards)
  '/assets/models/helvela.glb',
  '/assets/models/nasa_bennu.glb',
  '/assets/models/nasa_bennu_mid.glb',
  '/assets/models/nasa_bennu_lo.glb',
  '/assets/models/nasa_juno.glb',
  '/assets/models/nasa_landsat8.glb',
  '/assets/models/nasa_voyager.glb',
  // the craft on SC07's legs, in the order the ship meets them
  '/assets/models/nasa_iss.glb',
  '/assets/models/nasa_hubble.glb',
  '/assets/models/nasa_goes.glb',
  '/assets/models/nasa_tdrs.glb',
  '/assets/models/nasa_lunar_module.glb',
  '/assets/models/nasa_lro.glb',
  '/assets/models/nasa_odyssey.glb',
  '/assets/models/nasa_mro.glb',
  // SC11 anime worlds
  '/assets/models/anime_village.glb',
  '/assets/models/anime_sage.glb',
  '/assets/models/anime_itachi.glb',
  '/assets/models/anime_jiraiya.glb',
  '/assets/models/anime_pain.glb',
  '/assets/models/anime_obito.glb',
  '/assets/models/anime_deathnote.glb',
  '/assets/models/anime_ryuk.glb',
  '/assets/models/anime_kinnaird.glb',
  '/assets/models/anime_kinnaird_lo.glb',
  '/assets/models/anime_tanjiro.glb',
  '/assets/models/anime_nezuko.glb',
  '/assets/models/anime_inosuke.glb',
  '/assets/models/anime_katana.glb',
  '/assets/models/anime_farm.glb',
  '/assets/models/anime_farm_lo.glb',
  '/assets/models/anime_town.glb',
  '/assets/models/anime_rural.glb',
  '/assets/textures/earth_night_2k.ktx2',
  '/assets/textures/moon_1k.ktx2',
  // the closest views of Earth (SC12, SC13; Balanced)
  '/assets/textures/earth_day_4k.ktx2',
  // the portrait on the crew record card (plain <img>)
  '/assets/me/portrait.webp',
  // Project Bay images (plain <img>: these only warm the HTTP cache)
  '/assets/projects/smartway-traffic.webp',
  '/assets/projects/documentdb.webp',
  '/assets/projects/stash.webp',
  '/assets/projects/sports-paramount.webp',
  '/assets/projects/mutiny.webp',
  '/assets/projects/chamillion.webp',
  '/assets/projects/openplan-ai.webp',
  '/assets/projects/referral-bazaar.webp',
  '/assets/projects/scaleup-stories.webp',
  '/assets/projects/outposts.ktx2',
  // the solar-system tour's planets (REALISM_PLAN step 3; last in line until step 4 wires the
  // tour and orders them by when they are needed)
  '/assets/textures/planet_jupiter_2k.ktx2',
  '/assets/textures/planet_jupiter_4k.ktx2',
  '/assets/textures/planet_mars_2k.ktx2',
  '/assets/textures/planet_mars_4k.ktx2',
  '/assets/textures/planet_mercury_2k.ktx2',
  '/assets/textures/planet_moon_2k.ktx2',
  '/assets/textures/planet_moon_4k.ktx2',
  '/assets/textures/planet_neptune_2k.ktx2',
  '/assets/textures/planet_pluto_2k.ktx2',
  '/assets/textures/planet_saturn_2k.ktx2',
  '/assets/textures/planet_saturn_4k.ktx2',
  '/assets/textures/planet_saturn_ring.ktx2',
  '/assets/textures/planet_uranus_2k.ktx2',
  '/assets/textures/planet_venus_2k.ktx2',
];

export interface PreloadProgress {
  /** 0..1, weighted by bytes once sizes are known. */
  readonly fraction: number;
  /** The same, over the first scenes' files only (what the start gate waits for). */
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
const listeners = new Set<(p: PreloadProgress) => void>();
let running: Promise<void> | null = null;
let criticalDone: Promise<void> | null = null;
let resolveCritical: () => void = () => undefined;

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
  return {
    fraction: fractionOf(JOURNEY_ASSETS),
    critical: fractionOf(CRITICAL_ASSETS),
    done: [...done],
  };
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
    if (CRITICAL_ASSETS.every((u) => done.includes(u))) resolveCritical();
    report();
  }
}

/**
 * Download all journey assets once (later calls share the same run), reporting byte progress to
 * `onProgress` until the returned unsubscribe is called. `critical` resolves when the first
 * scenes' files are in, `finished` when everything is. A failed file is skipped (its loader falls
 * back to the network later); neither promise rejects, so the gate can never get stuck.
 */
export function preloadJourney(onProgress?: (p: PreloadProgress) => void): {
  readonly critical: Promise<void>;
  readonly finished: Promise<void>;
  readonly unsubscribe: () => void;
} {
  installUrlModifier();
  if (onProgress) listeners.add(onProgress);
  criticalDone ??= new Promise<void>((resolve) => (resolveCritical = resolve));
  if (!running) {
    // 4 at a time: fast on HTTP/2, polite on HTTP/1 and mobile radios
    const queue = [...JOURNEY_ASSETS];
    const worker = async () => {
      for (let url = queue.shift(); url; url = queue.shift()) await fetchOne(url);
    };
    running = Promise.all([worker(), worker(), worker(), worker()]).then(() => undefined);
  }
  onProgress?.(snapshot());
  return {
    critical: criticalDone,
    finished: running,
    unsubscribe: () => {
      if (onProgress) listeners.delete(onProgress);
    },
  };
}
