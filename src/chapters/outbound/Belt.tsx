import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { seeded } from '../greybox/parts.tsx';
import { useUnitGeometry } from '../nasa/NasaModel.tsx';

/**
 * The asteroid belt built from NASA's 3D model of Bennu (OSIRIS-REx target, asset A030). A real
 * field is thin, clumped and dominated by small rocks, so: a flat disc (gaussian thickness),
 * dense clusters, a power-law size distribution, and a clear corridor around the flight line.
 * Positions come from a seeded RNG, so the field is identical on every visit.
 */
interface Rock {
  readonly matrix: THREE.Matrix4;
  readonly color: THREE.Color;
  readonly size: number;
}

// stony grey with a little warmth (review 2026-11-21: the reference rocks are grey regolith, the
// brown read as mud); the hard key light and the crater shading carry the form
const BASE = ['#8a8782', '#76736e', '#9a9690', '#6b6864', '#827d75'] as const;
const HERO_COUNT = 9;
const NO_CLEARING: readonly Clearing[] = [];
const MID_COUNT = 36;

/** A capsule kept free of rocks (segment a–b, radius r), in the belt's own frame. */
export interface Clearing {
  readonly a: readonly [number, number, number];
  readonly b: readonly [number, number, number];
  readonly r: number;
}

function inside(c: Clearing, x: number, y: number, z: number, pad: number): boolean {
  const [ax, ay, az] = c.a;
  const dx = c.b[0] - ax;
  const dy = c.b[1] - ay;
  const dz = c.b[2] - az;
  const len = dx * dx + dy * dy + dz * dz || 1;
  const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / len));
  return Math.hypot(x - ax - k * dx, y - ay - k * dy, z - az - k * dz) < c.r + pad;
}

export function makeRocks(
  count: number,
  spread: readonly [number, number, number],
  seed: number,
  corridor: number,
  clear: readonly Clearing[] = [],
): Rock[] {
  const rand = seeded(seed);
  const clusters = Array.from({ length: 7 }, () => ({
    x: (rand() - 0.5) * spread[0] * 0.8,
    y: (rand() - 0.5) * spread[1] * 0.3,
    z: (rand() - 0.5) * spread[2] * 0.8,
    r: 14 + rand() * 26,
  }));
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const rocks: Rock[] = [];
  let guard = 0;
  while (rocks.length < count && guard < count * 20) {
    guard += 1;
    let x: number;
    let y: number;
    let z: number;
    if (rand() < 0.55) {
      const c = clusters[Math.floor(rand() * clusters.length)];
      if (!c) continue;
      x = c.x + (rand() + rand() + rand() - 1.5) * c.r;
      z = c.z + (rand() + rand() + rand() - 1.5) * c.r;
      y = c.y + (rand() + rand() + rand() - 1.5) * c.r * 0.35;
    } else {
      x = (rand() - 0.5) * spread[0];
      z = (rand() - 0.5) * spread[2];
      y = (rand() + rand() + rand() - 1.5) * spread[1] * 0.45;
    }
    // power law: many small rocks, a few large ones
    const size = 0.3 + 4.2 * rand() ** 5;
    // keep the flight line (x = 0, y = 0) clear, more for big rocks
    if (Math.hypot(x, y) < corridor + size * 1.2) continue;
    if (clear.some((c) => inside(c, x, y, z, size))) continue;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      q.setFromEuler(e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3)),
      new THREE.Vector3(size, size * (0.75 + rand() * 0.4), size * (0.85 + rand() * 0.3)),
    );
    const c = new THREE.Color(BASE[Math.floor(rand() * BASE.length)] ?? '#7d756a');
    c.multiplyScalar(0.8 + rand() * 0.5);
    rocks.push({ matrix: m, color: c, size });
  }
  return rocks;
}

/**
 * Regolith shading: lumps and ridges (value noise) with scattered craters pressed in, plus fine grit,
 * evaluated in each rock's own unit space, applied as a bump to the shading normal from screen-space
 * derivatives, over mottled, partly warmer stone. No textures; the low tier drops the fine octave.
 * (2026-12-08, Raju: the rocks were not right. A crater in every cell, and 30-54 dug craters per
 * shape, made pale sponges of rings.)
 */
export function createRockMaterial(low: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRock;
        vec3 rh3(vec3 p) {
          p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
          return fract(sin(p) * 43758.5453);
        }
        float vnoise(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          float n000 = rh3(i).x, n100 = rh3(i + vec3(1, 0, 0)).x;
          float n010 = rh3(i + vec3(0, 1, 0)).x, n110 = rh3(i + vec3(1, 1, 0)).x;
          float n001 = rh3(i + vec3(0, 0, 1)).x, n101 = rh3(i + vec3(1, 0, 1)).x;
          float n011 = rh3(i + vec3(0, 1, 1)).x, n111 = rh3(i + vec3(1, 1, 1)).x;
          return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
                     mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
        }
        float fbm(vec3 p) {
          return vnoise(p) * 0.55 + vnoise(p * 2.03 + 1.7) * 0.3 + vnoise(p * 4.1 + 3.1) * 0.15;
        }
        // crater field: only some cells hold a crater (a sponge of rings read as fake), each a
        // shallow bowl with a soft raised rim, the ground between left to the lumps below
        float craters(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p);
          float h = 0.0;
          for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec3 g = vec3(x, y, z);
            vec3 o = rh3(i + g);
            if (o.y > 0.4) continue;
            float r = 0.22 + 0.32 * o.x;
            float d = length(g + o - f) / r;
            // continuous across the rim: a step there aliased into dotted dark rings
            float inner = max(0.0, 1.0 - d * d);
            float rim = exp(-pow((d - 1.0) * 2.2, 2.0)) * 0.18;
            h += rim - inner * inner * 0.55;
          }
          return h;
        }

        // fine: 0..1, how much of the small detail this pixel can show without sparkling
        float rockHeight(vec3 p, float fine) {
          // lumps and ridges first, craters pressed into them
          float h = (fbm(p * 3.2) - 0.5) * 0.9 + craters(p * 2.4) * 0.55;
          ${low ? '' : 'h += fine * (craters(p * 6.5 + 3.7) * 0.12 + (vnoise(p * 18.0) - 0.5) * 0.08);'}
          return h;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float fine = 1.0 - smoothstep(0.015, 0.05, length(fwidth(vRock)));
          float hgt = rockHeight(vRock, fine);
          vec3 sp = -vViewPosition;
          vec3 dpx = dFdx(sp); vec3 dpy = dFdy(sp);
          vec3 r1 = cross(dpy, normal); vec3 r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          float dhx = dFdx(hgt); float dhy = dFdy(hgt);
          // fade the bump where a crater spans only a few pixels (it would alias into sparkle)
          float fp = length(fwidth(vRock * 4.0));
          float keep = 1.0 - smoothstep(0.05, 0.22, fp);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2) * 0.4 * keep;
          normal = normalize(abs(det) * normal - grad);
          // mottled stone: darker and lighter patches, warmer in places, crater floors in shadow
          float patchy = fbm(vRock * 2.2 + 7.0);
          float warm = smoothstep(0.35, 0.75, fbm(vRock * 1.3 + 2.0));
          diffuseColor.rgb *= (0.72 + 0.45 * patchy) * mix(vec3(1.0), vec3(1.08, 0.97, 0.86), warm);
          // hollows and crater floors fall into shadow, ridges catch the light
          diffuseColor.rgb *= mix(0.55, 1.08, smoothstep(-0.6, 0.35, hgt));
        }`,
      );
  };
  m.customProgramCacheKey = () => `belt-rock-2-${low ? 'lo' : 'hi'}`;
  return m;
}

function Field({
  geometry,
  rocks,
  material,
}: {
  geometry: THREE.BufferGeometry;
  rocks: readonly Rock[];
  material: THREE.Material;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    rocks.forEach((r, i) => {
      mesh.setMatrixAt(i, r.matrix);
      mesh.setColorAt(i, r.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [rocks]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, rocks.length)]}
      count={rocks.length}
      frustumCulled={false}
    />
  );
}

export function Belt({
  count,
  spread,
  seed = 9,
  low = false,
  clear = NO_CLEARING,
}: {
  readonly count: number;
  readonly spread: readonly [number, number, number];
  readonly seed?: number;
  /** Low tier: fewer detailed rocks (triangle budget 200k). */
  readonly low?: boolean;
  /** Space kept free of rocks (the outposts and the camera's view of them). */
  readonly clear?: readonly Clearing[];
}) {
  const lo = useUnitGeometry('bennuLo', { roughen: 0.3, seed: 3 });
  const midA = useUnitGeometry('bennuMid', { roughen: 0.2, craters: 8, seed: 5 });
  const midB = useUnitGeometry('bennuMid', { roughen: 0.24, craters: 7, seed: 17 });
  // Three cratered hero shapes from the same NASA model; every hero uses one of them.
  const heroA = useUnitGeometry('bennu', { roughen: 0.2, craters: 12, seed: 11 });
  const heroB = useUnitGeometry('bennu', { roughen: 0.26, craters: 10, seed: 23 });
  const heroC = useUnitGeometry('bennu', { roughen: 0.18, craters: 14, seed: 37 });
  const material = useMemo(() => createRockMaterial(low), [low]);
  useDisposeOnUnmount(material);
  const { field, mids, groups } = useMemo(() => {
    const all = makeRocks(count, spread, seed, 7, clear);
    const sorted = [...all].sort((a, b) => b.size - a.size);
    const hero = sorted.slice(0, low ? 4 : HERO_COUNT);
    const mid = sorted.slice(low ? 4 : HERO_COUNT, (low ? 4 : HERO_COUNT) + (low ? 12 : MID_COUNT));
    const used = new Set([...hero, ...mid]);
    return {
      field: all.filter((r) => !used.has(r)),
      mids: [0, 1].map((k) => mid.filter((_, i) => i % 2 === k)),
      groups: [0, 1, 2].map((k) => hero.filter((_, i) => i % 3 === k)),
    };
  }, [count, spread, seed, low, clear]);
  const heroGeos = [heroA, heroB, heroC];
  return (
    <group>
      <Field geometry={lo} rocks={field} material={material} />
      <Field geometry={midA} rocks={mids[0] ?? []} material={material} />
      <Field geometry={midB} rocks={mids[1] ?? []} material={material} />
      {groups.map((rocks, k) => (
        <Field key={k} geometry={heroGeos[k] ?? heroA} rocks={rocks} material={material} />
      ))}
    </group>
  );
}
