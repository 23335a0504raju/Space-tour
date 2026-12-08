import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import gsap from 'gsap';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useJourneyStore } from '../../engine/store.ts';

/**
 * The deep sky behind every space chapter: a photograph of the whole sky (Raju, 2026-12-08: the
 * procedural nebulae looked fictional). The Milky Way star map is re-projected onto the flight's
 * galaxy frame (GALAXY, skyFrame.ts) and *baked once* into an equirectangular texture the first time a
 * space chapter mounts, so every chapter keeps its framing of the band and it costs one textured
 * sphere per frame. Sharp stars are drawn separately on top (Starfield), since a baked texel is
 * magnified about 2.5x on screen.
 *
 * The texture is shared by every chapter and lives for the session (one allocation: 32 MB on the
 * Balanced tier at 4096 x 2048, 8 MB otherwise). It is stored sRGB-encoded in 8 bits (less banding in
 * the darks than linear 8-bit) and decoded in the sky shader. The photograph is freed after the bake.
 */

/** Galactic plane normal and core direction (world). Shared with Starfield's star density. */
export const GALAXY = {
  // the band runs diagonally through the forward (-z) view most chapter cameras use
  normal: new THREE.Vector3(0.6, 0.8, 0.05).normalize(),
  core: new THREE.Vector3(0.3, -0.2, -0.93).normalize(),
} as const;

const bakeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const bakeFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uSrc;
  uniform vec3 uN;
  uniform vec3 uCore;
  uniform float uExposure;

  void main() {
    // equirectangular texel -> world direction (matches SphereGeometry's UV layout)
    float phi = vUv.x * 6.2831853;
    float theta = (1.0 - vUv.y) * 3.1415927;
    vec3 d = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));

    // world direction -> galactic latitude / longitude (the photograph's own frame: galactic plane
    // along its equator, the core at its centre, north up)
    vec3 gx = normalize(uCore - uN * dot(uCore, uN));
    vec3 gy = cross(uN, gx);
    float b = asin(clamp(dot(d, uN), -1.0, 1.0));
    float l = atan(dot(d, gy), dot(d, gx));
    vec2 uv = vec2(fract(0.5 - l / 6.2831853), 0.5 - b / 3.1415927);
    // lod 0: across the longitude seam the derivatives jump and would pick a blurry mip (a seam line)
    vec3 c = textureLod(uSrc, uv, 0.0).rgb;
    c = pow(c, vec3(2.2)); // sRGB-encoded source -> linear

    // the photograph is a faithful, dim exposure (Raju, 2026-12-08: the cruise "still looks blank").
    // An astrophotographer's asinh stretch: the faint band, its dust lanes and star clouds come up a
    // lot, bright stars only a little, and the black point keeps empty sky black. Then the core is
    // warmed the way long exposures show it.
    c = max(c - 0.0007, 0.0);
    c = asinh(c * 90.0) / asinh(90.0) * uExposure;
    float core = exp(-pow(acos(clamp(dot(d, uCore), -1.0, 1.0)) / 0.45, 2.0));
    c *= mix(vec3(1.0), vec3(1.22, 1.02, 0.8), core);

    gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform sampler2D uSky;
  uniform float uGain;
  varying vec2 vUv;
  void main() {
    vec3 c = pow(texture2D(uSky, vUv).rgb, vec3(2.2)) * uGain;
    // half-step dither: the dark gradients would band on 8-bit displays
    float r = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    c += (r - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

const skyVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/**
 * The sky is a photograph (Raju, 2026-12-08: "the sky needs to look realistic"): Solar System Scope's
 * 8K star map (CC BY 4.0, A064), re-projected onto the flight's galaxy frame. UASTC (fetch-nasa.ts).
 */
const SKY_SRC = {
  hi: '/assets/textures/milky_way_4k.ktx2',
  lo: '/assets/textures/milky_way_2k.ktx2',
} as const;
/** Top of the stretched sky (linear): its brightest stars; the band sits far below it. */
const SKY_EXPOSURE = 0.5;

const baked = new Map<number, THREE.Texture>();

/** Horizontal bands the bake is split into, one per tick (no single long GPU stall). */
const BAKE_BANDS = 8;

/**
 * The shared baked Milky Way (equirectangular, sRGB-encoded in 8 bits: decode with pow 2.2). SC05
 * samples it in its own sky dome. Lives for the session; never dispose it.
 *
 * Progressive (loader fix, 2026-11-22): the texture is returned at once and filled in afterwards.
 * Its shader compiles off the main thread first, then one band renders per tick. Baking it in one
 * call blocked the main thread for ~2.5 s (shader link plus a 4096 × 2048 procedural pass); it
 * runs behind the start gate's warm-up pass, so the sky is complete before anyone sees it.
 */
export function bakeSky(gl: THREE.WebGLRenderer, width: number): THREE.Texture {
  const hit = baked.get(width);
  if (hit) return hit;
  const src = getKTX2Loader(gl).loadAsync(width > 2048 ? SKY_SRC.hi : SKY_SRC.lo);
  const rt = new THREE.WebGLRenderTarget(width, width / 2, {
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  rt.texture.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: bakeFragment,
    uniforms: {
      uSrc: { value: null as THREE.Texture | null },
      uN: { value: GALAXY.normal },
      uCore: { value: GALAXY.core },
      uExposure: { value: SKY_EXPOSURE },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const height = width / 2;
  let band = 0;
  const step = () => {
    const prev = gl.getRenderTarget();
    rt.scissor.set(0, (band * height) / BAKE_BANDS, width, height / BAKE_BANDS);
    rt.scissorTest = true;
    gl.setRenderTarget(rt);
    gl.render(scene, cam);
    rt.scissorTest = false;
    gl.setRenderTarget(prev);
    band += 1;
    if (band < BAKE_BANDS) return;
    gsap.ticker.remove(step);
    quad.geometry.dispose();
    mat.dispose();
    // the photograph is only the bake's source: free it (the baked target is what the sky draws)
    mat.uniforms['uSrc']!.value?.dispose();
  };
  // download the photograph, then compile for the bake target (its encoding is part of the
  // program) off the main thread, then bake one band per tick
  void src
    .then((tex) => {
      tex.colorSpace = THREE.NoColorSpace; // decoded by hand in the shader (pow 2.2)
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      mat.uniforms['uSrc']!.value = tex;
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(rt);
      const compiled = gl.compileAsync(scene, cam);
      gl.setRenderTarget(prev);
      return compiled.catch(() => undefined);
    })
    .then(() => gsap.ticker.add(step))
    .catch((e: unknown) => console.error('deep sky: the Milky Way photograph did not load', e));
  baked.set(width, rt.texture);
  return rt.texture;
}

const SKY_RADIUS = 1900; // inside the 2 km far plane, behind every subject

export function DeepSky({
  rotation = 0,
  quaternion,
  gain = 1,
  fade,
}: {
  /** Brightness 0..1 read every frame (SC10 clears the space sky before it is painted). */
  fade?: { current: number };
  /** Turn about the vertical axis, so each chapter frames a different stretch of the sky. */
  rotation?: number;
  /** A full orientation instead (the shared flight sky, chapters/space/skyFrame.ts). */
  quaternion?: THREE.Quaternion;
  /** Overall brightness (1 = reference). */
  gain?: number;
}) {
  const gl = useThree((s) => s.gl);
  const balanced = useJourneyStore((s) => s.tier === 'balanced');
  const width = balanced ? 4096 : 2048;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: { uSky: { value: bakeSky(gl, width) }, uGain: { value: gain } },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [gl, width, gain],
  );
  useDisposeOnUnmount(material);
  const orientation = useMemo(
    () => quaternion ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotation, 0)),
    [quaternion, rotation],
  );
  const group = useRef<THREE.Group>(null);
  // camera-centred: the sky is at infinity, so it never parallaxes
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    group.current?.position.copy(camera.position);
    if (fade) {
      material.uniforms['uGain']!.value = gain * fade.current;
      if (mesh.current) mesh.current.visible = fade.current > 0.001;
    }
  });
  return (
    <group ref={group}>
      <mesh
        ref={mesh}
        quaternion={orientation}
        material={material}
        renderOrder={-10}
        frustumCulled={false}
      >
        <sphereGeometry args={[SKY_RADIUS, 64, 32]} />
      </mesh>
    </group>
  );
}
