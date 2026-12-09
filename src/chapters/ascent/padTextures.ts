import { useEffect } from 'react';
import * as THREE from 'three';
import { textureContext } from '../../engine/assets/canvas2d.ts';
import { PAD_MAPS, padSizes, paintPadMap } from './padMaps.ts';
import type { PadMapName } from './padMaps.ts';
import type { PadReply, PadRequest } from './padWorker.ts';

/**
 * The launch pad's maps, painted in a worker and shared by both pads (SC05's, and the one the
 * cockpit's windscreen shows in SC04): one set of textures per tier, kept while any pad is mounted.
 * The textures exist at once and get their pictures when the worker answers, long before the pad
 * is on screen (it mounts a chapter ahead, in the warm window). Painted upside down (padMaps.ts),
 * so flipY is off.
 */
type Maps = Readonly<Record<PadMapName, THREE.Texture>>;
interface Entry {
  readonly maps: Maps;
  users: number;
  disposed: boolean;
}
const cache = new Map<boolean, Entry>();

let worker: Worker | null = null;
let failed = false;
let nextId = 0;
const waiting = new Map<number, (reply: PadReply) => void>();

function getWorker(): Worker | null {
  if (worker || failed) return worker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    failed = true;
    return null;
  }
  try {
    worker = new Worker(new URL('./padWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<PadReply>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
      // nothing left to paint: let the worker go
      if (!waiting.size) {
        worker?.terminate();
        worker = null;
      }
    };
  } catch {
    failed = true;
    worker = null;
  }
  return worker;
}

/** Fallback: paint on the page (the old cost, but correct). */
function paintHere(name: PadMapName, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = textureContext(canvas);
  if (g) paintPadMap(name, g, size);
  return canvas;
}

function create(low: boolean): Entry {
  const sizes = padSizes(low);
  const make = () => {
    const t = new THREE.Texture();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = false;
    return t;
  };
  const entry: Entry = {
    maps: { apron: make(), glow: make(), floor: make() },
    users: 0,
    disposed: false,
  };
  const fill = (name: PadMapName, image: ImageBitmap | HTMLCanvasElement) => {
    if (entry.disposed) {
      if ('close' in image) image.close();
      return;
    }
    const t = entry.maps[name];
    t.image = image;
    t.needsUpdate = true;
  };
  for (const name of PAD_MAPS) {
    const size = sizes[name];
    const w = getWorker();
    if (!w) {
      fill(name, paintHere(name, size));
      continue;
    }
    const id = (nextId += 1);
    waiting.set(id, (reply) => fill(name, 'image' in reply ? reply.image : paintHere(name, size)));
    const request: PadRequest = { id, name, size };
    w.postMessage(request);
  }
  return entry;
}

function dispose(entry: Entry) {
  entry.disposed = true;
  for (const t of Object.values(entry.maps)) {
    const image = t.image as ImageBitmap | null;
    t.dispose();
    if (image && 'close' in image) image.close();
  }
}

/** The pad's three maps for this tier; released (and freed) when the last pad unmounts. */
export function usePadMaps(low: boolean): Maps {
  let entry = cache.get(low);
  if (!entry || entry.disposed) {
    entry = create(low);
    cache.set(low, entry);
  }
  const maps = entry.maps;
  useEffect(() => {
    const e = cache.get(low);
    if (!e) return;
    e.users += 1;
    return () => {
      e.users -= 1;
      // a moment later: StrictMode's simulated unmount (and a pad remounting at once) keeps them
      setTimeout(() => {
        if (e.users > 0 || e.disposed) return;
        dispose(e);
        if (cache.get(low) === e) cache.delete(low);
      }, 0);
    };
  }, [low]);
  return maps;
}
