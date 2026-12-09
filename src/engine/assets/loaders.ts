import type { WebGLRenderer } from 'three';
import type { useGLTF } from '@react-three/drei';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

/**
 * Shared loader configuration (asset-pipeline skill: configure decoders once, never per component).
 * Basis transcoder files are served from /basis/ (copied from three/examples/jsm/libs/basis).
 * Meshopt decoding is enabled by drei's useGLTF; Draco is deliberately not used.
 */
const TRANSCODER_PATH = '/basis/';
const ktx2ByRenderer = new WeakMap<WebGLRenderer, KTX2Loader>();

export function getKTX2Loader(gl: WebGLRenderer): KTX2Loader {
  let loader = ktx2ByRenderer.get(gl);
  if (!loader) {
    loader = new KTX2Loader().setTranscoderPath(TRANSCODER_PATH).detectSupport(gl);
    ktx2ByRenderer.set(gl, loader);
  }
  return loader;
}

/** drei's loader-extension callback type (typed against three-stdlib's GLTFLoader). */
type ExtendLoader = NonNullable<Parameters<typeof useGLTF>[3]>;

/**
 * Pass as drei useGLTF's `extendLoader` argument: useGLTF(url, false, true, gltfExtender(gl)).
 * three-stdlib's GLTFLoader accepts three's KTX2Loader at runtime (verified in spike S3);
 * only the TypeScript declarations differ, hence the narrow structural cast.
 */
export const gltfExtender =
  (gl: WebGLRenderer): ExtendLoader =>
  (loader) => {
    (loader as unknown as { setKTX2Loader(l: KTX2Loader): void }).setKTX2Loader(getKTX2Loader(gl));
    parseOnePerFrame(loader as unknown as Parser);
  };

/**
 * One model's parse starts per frame (step 8, 2026-12-09). A chapter's models download together and
 * their responses resolve together: SC11b's four parses (6–20 ms each) landed in one frame with the
 * chapter's mount, a 100–117 ms hitch at SC11a t 0.03 on a cold load. The loader calls
 * `this.parse` once its file is in, so the instance's parse is wrapped (once; R3F shares the
 * loader between calls) to start from a queue, one per animation frame. A timer stands in for the
 * frame when the tab is hidden, so loading never waits for the tab to come back.
 */
interface Parser {
  parse(...args: unknown[]): unknown;
  __queued?: true;
}
const parses: Array<() => void> = [];
let pumping = false;
function pump(): void {
  let done = false;
  const next = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    parses.shift()?.();
    if (parses.length) pump();
    else pumping = false;
  };
  const timer = setTimeout(next, 100);
  requestAnimationFrame(next);
}
function parseOnePerFrame(loader: Parser): void {
  if (loader.__queued) return;
  loader.__queued = true;
  const parse = loader.parse.bind(loader);
  loader.parse = (...args: unknown[]) => {
    parses.push(() => parse(...args));
    if (!pumping) {
      pumping = true;
      pump();
    }
  };
}
