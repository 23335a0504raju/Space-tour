import * as THREE from 'three';

/**
 * One PMREMGenerator per renderer for the whole session (step 8, 2026-12-09).
 *
 * Each environment used to build its own generator and dispose it, which disposed its blur and GGX
 * materials and with them their programs: SC05's night environment linked them again mid-scroll,
 * inside a React effect, waiting 15 + 26 ms on the link (Chrome trace: GetProgramiv in SC04 as
 * SC05 mounted). In three r187 those shaders do not depend on the size, so one generator's
 * programs serve every environment. On first use it runs one tiny blurred capture, so both
 * programs exist from then on; the first user is SC02's room, behind the start gate.
 */
const shared = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>();

export function sharedPmrem(gl: THREE.WebGLRenderer): THREE.PMREMGenerator {
  let pmrem = shared.get(gl);
  if (!pmrem) {
    pmrem = new THREE.PMREMGenerator(gl);
    shared.set(gl, pmrem);
    pmrem.fromScene(new THREE.Scene(), 0.01, 0.1, 1, { size: 16 }).dispose();
  }
  return pmrem;
}

/** A stand-in output for compiling scenes a PMREM capture draws (into a render target). */
const captureTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

/**
 * Compiles a scene for a PMREM capture off the main thread (KHR_parallel_shader_compile), so
 * `fromScene` afterwards only draws.
 */
export function compileForCapture(gl: THREE.WebGLRenderer, scene: THREE.Scene): Promise<unknown> {
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(captureTarget);
  try {
    return gl.compileAsync(scene, new THREE.PerspectiveCamera()).catch(() => undefined);
  } finally {
    gl.setRenderTarget(previous);
  }
}
