import * as THREE from 'three';
import { seeded } from '../greybox/parts.tsx';

/**
 * What fills the long legs between the planets (Raju, 2026-12-08: "nothing in between causes a
 * blank; make it proper or add something to fill the gap"). All real things a ship would see:
 * - space dust streaming past (it rushes by on a cruise and slows as a planet comes alongside);
 * - every planet still too far to be a disc shines as a point, in its own colour, so the next
 *   destination is always there ahead;
 * - comets crossing the emptiest legs, their tails pointing away from the Sun.
 * Pure three.js objects; TourPlanets places them each frame from the ship's tour distance.
 */

// ── Dust ──────────────────────────────────────────────────────────────────────────────────────

/** The dust box round the ship (local units): ±x, ±y, and its length along the flight line. */
const DUST_BOX = [160, 90, 900] as const;

export function createDust(count: number): THREE.Points {
  const rand = seeded(17);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    pos[i * 3] = (rand() * 2 - 1) * DUST_BOX[0];
    pos[i * 3 + 1] = (rand() * 2 - 1) * DUST_BOX[1];
    pos[i * 3 + 2] = rand() * DUST_BOX[2];
    seed[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uShip: { value: new THREE.Vector3() },
      uDrift: { value: 0 },
      uLength: { value: DUST_BOX[2] },
      uScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform vec3 uShip; uniform float uDrift; uniform float uLength; uniform float uScale;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        // the dust flows from ahead of the ship to behind it, wrapping round the box
        float z = mod(p.z + uDrift, uLength);
        p.z = z - uLength * 0.6;
        p += uShip;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        // fade at the box's ends and right at the lens
        float ends = smoothstep(0.0, 0.15, z / uLength) * (1.0 - smoothstep(0.85, 1.0, z / uLength));
        vAlpha = ends * smoothstep(4.0, 30.0, d) * (0.35 + 0.65 * aSeed);
        gl_PointSize = clamp(uScale * (1.0 + 2.0 * aSeed) * 160.0 / max(d, 1.0), 1.0, 3.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(c)) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.62, 0.66, 0.74) * a * 0.55, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return points;
}

// ── Distant planets as points ─────────────────────────────────────────────────────────────────

/** A planet too far to be a disc: one bright point in its colour. */
export function createPlanetPoint(color: readonly [number, number, number]): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(...color) },
      uBright: { value: 1 },
      uScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uScale;
      void main() {
        gl_PointSize = 4.0 * uScale;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uBright;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        // a small, solid point (a planet), not a glowing light
        float a = 1.0 - smoothstep(0.55, 1.0, r);
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor * a * uBright, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

// ── Comets ────────────────────────────────────────────────────────────────────────────────────

/** A comet: a glowing coma and a long tail (a ribbon along its own axis, turned to face the camera). */
export function createComet(): { root: THREE.Group; coma: THREE.Mesh; tail: THREE.Mesh } {
  const glow = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        // a soft, faintly green coma round a small bright nucleus (it was a hard white star)
        float core = exp(-r * r * 40.0) * 0.9;
        float halo = exp(-r * r * 5.0) * 0.32 * (1.0 - smoothstep(0.7, 1.0, r));
        vec3 col = vec3(0.95, 0.97, 1.0) * core + vec3(0.62, 0.92, 0.82) * halo;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coma = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow);
  const tailGeo = new THREE.PlaneGeometry(1, 1, 24, 1);
  tailGeo.translate(0.5, 0, 0);
  const tailMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float u = vUv.x;
        float v = (vUv.y - 0.5) * 2.0;
        // the dust tail: a broad, curved fan of yellow-white haze (it lags behind the comet's
        // motion, so it bends); the ion tail: a thin, straight, blue streak (it was one hard line)
        float bend = v + 0.55 * u * u;
        float w = 0.05 + 0.55 * u;
        float head = smoothstep(0.0, 0.04, u);
        float dust = exp(-pow(bend / w, 2.0) * 2.2) * pow(1.0 - u, 1.3) * head;
        float ion = exp(-pow(v / (0.012 + 0.035 * u), 2.0)) * pow(1.0 - u, 0.7) * head;
        vec3 col = vec3(1.0, 0.94, 0.82) * dust * 0.32 + vec3(0.45, 0.68, 1.0) * ion * 0.38;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const tail = new THREE.Mesh(tailGeo, tailMat);
  const root = new THREE.Group();
  root.add(tail, coma);
  return { root, coma, tail };
}

const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const basis = new THREE.Matrix4();

/**
 * Turn a comet's parts: the tail along `away` (from the Sun), its broad side toward the camera; the
 * coma facing the camera. `at` is the drawn nucleus, `size` the drawn coma radius, `length` the
 * drawn tail length.
 */
export function aimComet(
  c: { root: THREE.Group; coma: THREE.Mesh; tail: THREE.Mesh },
  at: THREE.Vector3,
  camera: THREE.Camera,
  away: THREE.Vector3,
  size: number,
  length: number,
): void {
  c.root.position.copy(at);
  bx.copy(away).normalize();
  bz.subVectors(camera.position, at).normalize();
  bz.addScaledVector(bx, -bz.dot(bx)).normalize();
  by.crossVectors(bz, bx).normalize();
  basis.makeBasis(bx, by, bz);
  c.tail.quaternion.setFromRotationMatrix(basis);
  c.tail.scale.set(length, length * 0.42, 1);
  c.coma.quaternion.copy(camera.quaternion);
  c.coma.scale.setScalar(size * 2);
}
