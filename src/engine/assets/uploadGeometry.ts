import * as THREE from 'three';
import { inFrames } from './slices.ts';

/**
 * Uploads a hidden chapter's vertex and index buffers while it waits in the warm window.
 *
 * `compile`/`compileAsync` prepare materials only; three uploads an object's geometry on its first
 * real draw. SC11c's first visible frame queued every buffer of the anime worlds, and the first
 * synchronous GL query after them (getProgramParameter) waited for the GPU process to swallow the
 * lot: 125–211 ms at entry with no program linked (scripts/measure-freezes.ts --why: "shader ms"
 * with "0 programs linked", LoAF mostly render).
 *
 * The group is drawn once into a 1×1 target with frustum culling off and one plain override
 * material, so every visible object's buffers upload, and none of the chapter's real program
 * variants is created (the override's few programs compile once and are reused). Synchronous: the
 * group, its culling flags and its parent are restored before anyone else sees them. Objects a
 * chapter keeps hidden (reveals) are skipped, as a draw would skip them.
 */
const stage = new THREE.Scene();
stage.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });

export function uploadGeometry(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  group: THREE.Group,
  /** draw only these objects (layer SLICE_LAYER); all of them when absent */
  only?: readonly THREE.Object3D[],
): void {
  const parent = group.parent;
  if (!parent) return;
  const index = parent.children.indexOf(group);
  const culled: THREE.Object3D[] = [];
  group.traverse((o) => {
    if (o.frustumCulled) {
      o.frustumCulled = false;
      culled.push(o);
    }
  });
  const wasVisible = group.visible;
  const previous = gl.getRenderTarget();
  const shadowAuto = gl.shadowMap.autoUpdate;
  const shadowNeeds = gl.shadowMap.needsUpdate;
  const autoReset = gl.info.autoReset;
  // no shadow pass (it would draw with the chapter's depth programs); keep the frame's stats
  gl.shadowMap.autoUpdate = false;
  gl.shadowMap.needsUpdate = false;
  gl.info.autoReset = false;
  stage.add(group); // removes it from its parent for the duration
  group.visible = true;
  let view = camera;
  if (only) {
    // three still walks the children of an object that fails the layer test, so the slice is
    // exactly these objects, wherever they sit in the tree
    sliceCamera.copy(camera as THREE.PerspectiveCamera, false);
    sliceCamera.layers.set(SLICE_LAYER);
    for (const o of only) o.layers.enable(SLICE_LAYER);
    view = sliceCamera;
  }
  try {
    gl.setRenderTarget(target);
    gl.render(stage, view);
  } finally {
    if (only) for (const o of only) o.layers.disable(SLICE_LAYER);
    group.visible = wasVisible;
    stage.remove(group);
    // back in the same slot (draw order of the parent's children is unchanged)
    parent.children.splice(index, 0, group);
    group.parent = parent;
    for (const o of culled) o.frustumCulled = true;
    gl.setRenderTarget(previous);
    gl.shadowMap.autoUpdate = shadowAuto;
    gl.shadowMap.needsUpdate = shadowNeeds;
    gl.info.autoReset = autoReset;
  }
}

/** A layer no scene uses: the objects of one slice are put on it for one draw. */
const SLICE_LAYER = 31;
const sliceCamera = new THREE.PerspectiveCamera();

/** Every object a draw would upload buffers for (inside visible parents, as a draw skips the rest). */
function drawables(group: THREE.Group): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const x = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (x.isMesh || x.isPoints || x.isLine || x.isSprite) out.push(o);
    for (const c of o.children) walk(c);
  };
  for (const c of group.children) walk(c);
  return out;
}

/**
 * The same, a slice of objects per frame (slices.ts): SC11b's anime worlds took 69 ms in one draw.
 * A buffer already uploaded costs nothing, so slices that only share geometry are cheap.
 */
export function uploadGeometryInFrames(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  group: THREE.Group,
  alive: () => boolean,
): Promise<boolean> {
  return inFrames(
    drawables(group),
    (batch) => uploadGeometry(gl, camera, group, batch),
    alive,
    4,
    32,
  );
}

const primeStage = new THREE.Scene();
const primeTarget = new THREE.WebGLRenderTarget(1, 1);

/**
 * Draws a hidden chapter once, exactly as it will be drawn into the post chain, into a 1×1 target.
 * `compileAsync` leaves out the shadow pass, so the cockpit's shadow program for the skinned
 * astronaut linked on its first visible frame (180–300 ms at the lift, measure-freezes --why), along
 * with whatever else only a real draw creates. For the opening chapters only, behind the start gate:
 * it blocks while it links.
 */
export function primeChapter(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  group: THREE.Group,
  environment: THREE.Texture | null,
): void {
  const parent = group.parent;
  if (!parent) return;
  const index = parent.children.indexOf(group);
  const culled: THREE.Object3D[] = [];
  group.traverse((o) => {
    if (o.frustumCulled) {
      o.frustumCulled = false;
      culled.push(o);
    }
  });
  const wasVisible = group.visible;
  const previous = gl.getRenderTarget();
  const toneMapping = gl.toneMapping;
  const autoReset = gl.info.autoReset;
  gl.info.autoReset = false;
  primeStage.environment = environment;
  primeStage.add(group);
  group.visible = true;
  try {
    gl.setRenderTarget(primeTarget);
    gl.toneMapping = THREE.NoToneMapping;
    gl.shadowMap.needsUpdate = true;
    gl.render(primeStage, camera);
  } finally {
    group.visible = wasVisible;
    primeStage.remove(group);
    primeStage.environment = null;
    parent.children.splice(index, 0, group);
    group.parent = parent;
    for (const o of culled) o.frustumCulled = true;
    gl.setRenderTarget(previous);
    gl.toneMapping = toneMapping;
    gl.info.autoReset = autoReset;
  }
}
