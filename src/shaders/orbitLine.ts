import * as THREE from 'three';

/**
 * A thin orbit line (Raju, 2026-12-08: "show orbits around the satellites, very thin lines, proper to
 * look realistic"): a one-pixel ring, faint, a little brighter at the craft and fading away from it,
 * the way mission graphics trace an orbit. The geometry is a unit circle in its xy plane; the
 * object's matrix places it (centre on the host body, x axis through the craft).
 *
 * Orbits are planet-sized and reach far beyond the 2 km far plane: each vertex farther than `uMax`
 * from the camera is pulled in along its own line of sight (scaled space, as the planets are drawn),
 * so the ring keeps its true place on screen. Additive-free normal blending, no depth writes. One cost
 * on every tier (a line of 256 points).
 */

export const ORBIT_SEGMENTS = 256;

export function createOrbitGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array((ORBIT_SEGMENTS + 1) * 3);
  for (let i = 0; i <= ORBIT_SEGMENTS; i += 1) {
    const a = (i / ORBIT_SEGMENTS) * Math.PI * 2;
    pos[i * 3] = Math.cos(a);
    pos[i * 3 + 1] = Math.sin(a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // the ring is placed per frame across kilometres: never culled by its unit-circle bounds
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

export function createOrbitMaterial(color = '#a9c6ee'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0.3 },
      uMax: { value: 1400 },
    },
    vertexShader: /* glsl */ `
      uniform float uMax;
      varying float vNear;
      void main() {
        // cos of the angle round the ring from the craft (which sits at angle 0)
        vNear = position.x;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 v = world.xyz - cameraPosition;
        float d = length(v);
        if (d > uMax) world.xyz = cameraPosition + v * (uMax / d);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vNear;
      void main() {
        // faint all round, brighter over the stretch near the craft
        float near = smoothstep(0.6, 1.0, vNear);
        gl_FragColor = vec4(uColor, uOpacity * (0.35 + 0.65 * near));
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

const u = new THREE.Vector3();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const ref = new THREE.Vector3();

/**
 * The orbit ring's matrix: centre on the host, x axis through the craft (radius the distance
 * between them), the plane tilted by the inclination about that axis. The ring's +y at the craft
 * is the direction of motion.
 */
export function orbitMatrix(
  centre: THREE.Vector3,
  craft: THREE.Vector3,
  tiltDeg: number,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  u.subVectors(craft, centre);
  const r = u.length();
  u.divideScalar(r);
  // a reference axis well away from u
  const ax = Math.abs(u.x);
  const ay = Math.abs(u.y);
  const az = Math.abs(u.z);
  if (ax <= ay && ax <= az) ref.set(1, 0, 0);
  else if (ay <= az) ref.set(0, 1, 0);
  else ref.set(0, 0, 1);
  w.crossVectors(u, ref).normalize();
  const t = THREE.MathUtils.degToRad(tiltDeg);
  v.crossVectors(u, w);
  w.multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).normalize();
  v.crossVectors(w, u);
  return out
    .makeBasis(u.multiplyScalar(r), v.multiplyScalar(r), w.multiplyScalar(r))
    .setPosition(centre);
}
