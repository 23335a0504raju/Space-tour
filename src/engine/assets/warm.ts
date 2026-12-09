import * as THREE from 'three';
import { inFrames } from './slices.ts';

/**
 * Chapter warm-up (scroll fix, 2026-11-22). A chapter's first visible frame used to compile and
 * link every shader synchronously: the profile showed 6.6 s inside getProgramInfoLog while
 * scrolling the first chapters, with single freezes of up to 7.9 s.
 *
 *  - compileChapter: compiles one chapter's materials off the main thread
 *    (KHR_parallel_shader_compile via compileAsync) with the same lights as when it is on screen;
 *    its textures then upload a few per frame (uploadTexturesInFrames).
 *  - pinPrograms: keeps every compiled program alive after its chapter unmounts, so a chapter that
 *    comes back reuses its programs instead of compiling them again. Programs are small (driver
 *    objects); textures and geometry are still freed as before.
 */

const pinned = new WeakSet<object>();

interface ProgramLike {
  usedTimes: number;
}

/** Keep every program compiled so far: three.js destroys a program when usedTimes reaches 0. */
export function pinPrograms(gl: THREE.WebGLRenderer): void {
  const programs = gl.info.programs as unknown as ProgramLike[] | null;
  for (const p of programs ?? []) {
    if (pinned.has(p)) continue;
    pinned.add(p);
    p.usedTimes += 1;
  }
}

/** Every texture the group's materials use that the renderer still has to upload. */
export function chapterTextures(root: THREE.Object3D): THREE.Texture[] {
  const seen = new Set<THREE.Texture>();
  root.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      for (const v of Object.values(m)) {
        if ((v as THREE.Texture | null)?.isTexture) seen.add(v as THREE.Texture);
      }
      const uniforms = (m as THREE.ShaderMaterial).uniforms;
      if (uniforms) {
        for (const u of Object.values(uniforms)) {
          if ((u?.value as THREE.Texture | null)?.isTexture) seen.add(u.value as THREE.Texture);
        }
      }
    }
  });
  // render-target textures and textures without data are set up by the renderer itself
  return [...seen].filter(
    (t) =>
      !(t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture &&
      (t.image || (t as THREE.CompressedTexture).mipmaps?.length),
  );
}

/**
 * Frees the GPU copies of a cooled chapter's textures that nothing left in `scene` still uses
 * (step 8, 2026-12-09). Loader caches (useLoader, by URL) keep the Texture objects, and disposing a
 * material never frees its maps, so every map a chapter uploaded stayed resident for the session:
 * Balanced rose from 253 MB to 335 MB over the journey and 464 MB back in SC02 (eleven 4096×2048
 * planet maps among them). The Texture keeps its data: when the chapter warms again,
 * uploadTexturesInFrames uploads it again like on a first visit.
 */
export function releaseTextures(
  candidates: Iterable<THREE.Texture>,
  scene: THREE.Object3D,
): number {
  const inUse = new Set<THREE.Texture>(chapterTextures(scene));
  // the backdrop and environment are textures too, outside any material
  const root = scene as THREE.Scene;
  for (const t of [root.background, root.environment])
    if ((t as THREE.Texture | null)?.isTexture) inUse.add(t as THREE.Texture);
  let freed = 0;
  for (const t of candidates) {
    if (inUse.has(t)) continue;
    t.dispose();
    freed += 1;
  }
  return freed;
}

/** Upload every texture the group's materials use (otherwise uploaded on the first frame). */
export function uploadTextures(gl: THREE.WebGLRenderer, root: THREE.Object3D): void {
  for (const t of chapterTextures(root)) gl.initTexture(t);
}

/**
 * The same, a few textures per frame (slices.ts): uploading a chapter's maps in one task was a
 * 77–92 ms hitch. initTexture is a no-op for a texture already uploaded.
 */
export function uploadTexturesInFrames(
  gl: THREE.WebGLRenderer,
  root: THREE.Object3D,
  alive: () => boolean,
): Promise<boolean> {
  return inFrames(
    chapterTextures(root),
    (batch) =>
      batch.forEach((t) => {
        const start = performance.now();
        gl.initTexture(t);
        // one texture is one GL call and cannot be split: name the slow ones (measure-freezes --why)
        if (performance.now() - start > 16) {
          const img = t.image as { width?: number; height?: number } | null;
          performance.measure(
            `warm:texture ${t.name || t.uuid.slice(0, 8)} ${img?.width ?? '?'}x${img?.height ?? '?'} ${t.constructor.name}`,
            { start },
          );
        }
      }),
    alive,
  );
}

/**
 * An empty stand-in for the real scene while a chapter compiles. `compile(object, camera, scene)`
 * gathers lights from `scene` AND from `object`, so compiling a chapter's group against the real
 * scene counted its own lights twice (NUM_DIR_LIGHTS 2 for a one-sun chapter): every lit program
 * compiled while warm was a variant the chapter never draws, and they all linked again on its
 * first visible frame (scripts/measure-freezes.ts --dump). The stand-in has no children, so the
 * lights come from the chapter alone, and it carries the environment the Director applies when
 * the chapter is on screen (the environment is part of the program key, too).
 */
const stage = new THREE.Scene();

/**
 * Where a chapter may be drawn. The output is part of every program key (three 0.187
 * WebGLPrograms): drawing to the screen bakes in `renderer.toneMapping` and the output colour space;
 * drawing into ANY render target means no tone mapping and linear output. So one stand-in target
 * covers every "into the post chain" case.
 */
export interface Output {
  readonly target: THREE.WebGLRenderTarget | null;
  readonly toneMapping: THREE.ToneMapping;
}

const intoPost = new THREE.WebGLRenderTarget(1, 1);
/** Drawn into the post chain's input buffer (the composer owns tone mapping). */
export const POST_OUTPUT: Output = { target: intoPost, toneMapping: THREE.NoToneMapping };
/** Drawn straight to the canvas, the renderer applying AgX itself (Low without post). */
export const SCREEN_OUTPUT: Output = { target: null, toneMapping: THREE.AgXToneMapping };

/**
 * Compile one chapter's group as it will be drawn (its own lights and environment) for each
 * output it may be drawn to, with keepers for its custom shaders. Resolves when every program has
 * linked.
 */
export async function compileChapter(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  group: THREE.Group,
  environment: THREE.Texture | null,
  outputs: readonly Output[],
): Promise<void> {
  const holder = makeKeepers(group);
  const previous = gl.getRenderTarget();
  const previousToneMapping = gl.toneMapping;
  const wasVisible = group.visible;
  // lights are gathered with traverseVisible: the group itself must count as visible
  group.visible = true;
  stage.environment = environment;
  if (holder) group.add(holder);
  const pending: Promise<unknown>[] = [];
  try {
    for (const output of outputs) {
      gl.setRenderTarget(output.target);
      gl.toneMapping = output.toneMapping;
      // the synchronous part (program creation, light gathering) happens inside this call
      pending.push(gl.compileAsync(group, camera, stage).catch(() => undefined));
    }
  } finally {
    if (holder) group.remove(holder);
    stage.environment = null;
    group.visible = wasVisible;
    gl.toneMapping = previousToneMapping;
    gl.setRenderTarget(previous);
  }
  await Promise.all(pending);
  // textures are uploaded by the caller, spread over frames (uploadTexturesInFrames)
  pinPrograms(gl);
}

/**
 * compileChapter, a few objects per frame (step 8, 2026-12-09). The synchronous half of
 * compileAsync (building every program's source and key, creating the GL objects) ran for a whole
 * chapter in one task: 66–98 ms on Low, which compiles for two outputs (SC11c's warm-up as a hitch
 * in SC11b, SC07's in SC06; measure-freezes --low --why, `compile-sync`).
 *
 * `compile(object, camera, scene)` takes its lights from `scene` and from `object`'s own subtree,
 * and each program's key from the real object and material, so each renderable can be compiled on
 * its own against a stage holding copies of the chapter's visible lights: the same programs as
 * compiling the whole group. Keepers go first (see makeKeepers). `issued` resolves when every
 * object has been handed to the renderer (true) or the work was dropped (false: `alive()` turned
 * false); `linked` when the programs issued have linked. A chapter with a light inside one of its
 * renderables falls back to the one-task compile (its lights would count twice).
 */
export function compileChapterInFrames(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  group: THREE.Group,
  environment: THREE.Texture | null,
  outputs: readonly Output[],
  alive: () => boolean,
): { issued: Promise<boolean>; linked: Promise<void> } {
  const renderable = (o: THREE.Object3D) =>
    Boolean(
      ((o as THREE.Mesh).isMesh ||
        (o as THREE.Points).isPoints ||
        (o as THREE.Line).isLine ||
        (o as THREE.Sprite).isSprite) &&
      (o as THREE.Mesh).material,
    );
  // the top renderables: compiling one covers its subtree, so nested ones are not repeated
  const roots: THREE.Object3D[] = [];
  let lightInside = false;
  const walk = (o: THREE.Object3D, under: boolean) => {
    const here = !under && renderable(o);
    if (here) roots.push(o);
    if (under && (o as THREE.Light).isLight) lightInside = true;
    for (const c of o.children) walk(c, under || here);
  };
  walk(group, false);
  if (lightInside) {
    const linked = compileChapter(gl, camera, group, environment, outputs);
    return { issued: Promise.resolve(true), linked };
  }
  // the lights the chapter is drawn with (as compileChapter gathers them, group counted visible)
  const rig = new THREE.Group();
  const wasVisible = group.visible;
  group.visible = true;
  group.traverseVisible((o) => {
    if ((o as THREE.Light).isLight) rig.add(o.clone(false));
  });
  group.visible = wasVisible;
  const holder = makeKeepers(group);
  const fresh = holder ? [...holder.children] : [];
  const items = [...fresh, ...roots];
  const pending: Promise<unknown>[] = [];
  let done = 0;
  const issued = inFrames(
    items,
    (batch) => {
      const previous = gl.getRenderTarget();
      const previousToneMapping = gl.toneMapping;
      stage.environment = environment;
      stage.add(rig);
      try {
        for (const output of outputs) {
          gl.setRenderTarget(output.target);
          gl.toneMapping = output.toneMapping;
          for (const o of batch)
            pending.push(gl.compileAsync(o, camera, stage).catch(() => undefined));
        }
      } finally {
        stage.remove(rig);
        stage.environment = null;
        gl.toneMapping = previousToneMapping;
        gl.setRenderTarget(previous);
      }
      done += batch.length;
    },
    alive,
    4,
    1,
    // one object per batch: most reuse a program (microseconds), some create two (milliseconds),
    // so an average sized a batch of a dozen new programs into one frame (56 ms, SC11b on Low)
    1,
  ).then((complete) => {
    // keepers never compiled are forgotten, so the next warm-up makes them again
    for (const k of fresh.slice(done)) {
      kept.delete(k.userData.keeperKey as string);
      keepers.splice(keepers.indexOf(k), 1);
    }
    for (const light of rig.children) (light as THREE.Light).dispose();
    return complete;
  });
  const linked = issued.then(async () => {
    await Promise.all(pending);
    pinPrograms(gl);
  });
  return { issued, linked };
}

/** Materials already kept, by their shader source pair (one keeper per distinct program). */
const kept = new Set<string>();
const keepers: THREE.Object3D[] = [];

/**
 * three.js numbers each custom shader source while some material uses it, and that number is
 * part of the program key. When a chapter unmounts, its materials are disposed, the numbers are
 * freed, and the same shaders get new numbers (new keys, a full recompile) when it comes back:
 * 164 byte-identical shaders were recompiled mid-scroll. A keeper (a clone of the object with a
 * clone of its material, never disposed and never drawn) holds each shader's number and program.
 * Returns a holder of the new keepers (compiled with the chapter, same lights), or null.
 */
function makeKeepers(group: THREE.Group): THREE.Group | null {
  const fresh: THREE.Object3D[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine) return;
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (!material || Array.isArray(material)) return;
    const shader = material as THREE.ShaderMaterial;
    const key = `${material.type}|${mesh.type}|${shader.vertexShader ?? ''}|${shader.fragmentShader ?? ''}|${JSON.stringify(shader.defines ?? {})}`;
    if (kept.has(key)) return;
    kept.add(key);
    const keeper = mesh.clone(false) as THREE.Mesh;
    keeper.material = material.clone();
    keeper.matrixAutoUpdate = false;
    keeper.userData = { keeperKey: key };
    fresh.push(keeper);
  });
  if (!fresh.length) return null;
  keepers.push(...fresh);
  const holder = new THREE.Group();
  for (const k of fresh) holder.add(k);
  return holder;
}
