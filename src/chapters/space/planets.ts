import * as THREE from 'three';
import {
  createHaloMaterial,
  createPlanetMaterial,
  createRingMaterial,
} from '../../shaders/planet.ts';
import type { PlanetLook } from '../../shaders/planet.ts';
import type { Body } from './scale.ts';
import { SATURN_TILT_DEG } from './tour.ts';

/**
 * How each planet of the tour looks (docs/REALISM_PLAN.md step 3): its maps (A065–A074), relief,
 * scattering, air, axial tilt and rings. One builder (createPlanet) makes the three.js object; the
 * tour chapter and the dev preview (tools/planet-preview.html) both use it.
 */

export type TourPlanet = Exclude<Body, 'sun' | 'earth'>;

interface Profile extends PlanetLook {
  /** Balanced map, Low map. */
  maps: readonly [string, string];
  /** Axial tilt in degrees (real obliquity, unless noted). */
  tilt: number;
  /** Fixed turn about the axis (radians) and no spin: the face toward the ship is chosen. */
  face?: number;
  /** Halo shell radius (planet radii) and strength; 0 strength = no halo. */
  halo: { shell: number; strength: number };
  /** Ring radii in planet radii, and the ring texture (Saturn), or a faint procedural set (Uranus). */
  rings?: {
    inner: number;
    outer: number;
    map?: string;
    tint?: readonly [number, number, number];
    /** SC09's stack bands across the ring (0 = inner edge, 1 = outer). */
    bands?: ReadonlyArray<readonly [number, number]>;
  };
}

const none = [0, 0, 0] as const;

export const PLANETS: Readonly<Record<TourPlanet, Profile>> = {
  mercury: {
    maps: ['/assets/textures/planet_mercury_2k.ktx2', '/assets/textures/planet_mercury_2k.ktx2'],
    relief: 0.7,
    regolith: 1,
    atmosphere: none,
    atmosphereStrength: 0,
    wrap: 0,
    tilt: 0.03,
    halo: { shell: 1, strength: 0 },
  },
  venus: {
    maps: ['/assets/textures/planet_venus_2k.ktx2', '/assets/textures/planet_venus_2k.ktx2'],
    relief: 0,
    regolith: 0,
    atmosphere: [1.0, 0.82, 0.55],
    atmosphereStrength: 0.45,
    wrap: 0.25,
    tilt: 177.4,
    halo: { shell: 1.06, strength: 0.9 },
  },
  moon: {
    maps: ['/assets/textures/planet_moon_4k.ktx2', '/assets/textures/planet_moon_2k.ktx2'],
    relief: 0.8,
    regolith: 1,
    atmosphere: none,
    atmosphereStrength: 0,
    wrap: 0,
    tilt: 6.7,
    halo: { shell: 1, strength: 0 },
  },
  mars: {
    maps: ['/assets/textures/planet_mars_4k.ktx2', '/assets/textures/planet_mars_2k.ktx2'],
    relief: 0.6,
    regolith: 0.4,
    // a thin, pale butterscotch haze at the limb
    atmosphere: [0.9, 0.62, 0.45],
    atmosphereStrength: 0.22,
    wrap: 0.04,
    tilt: 25.2,
    halo: { shell: 1.02, strength: 0.35 },
  },
  jupiter: {
    maps: ['/assets/textures/planet_jupiter_4k.ktx2', '/assets/textures/planet_jupiter_2k.ktx2'],
    relief: 0.12,
    regolith: 0,
    atmosphere: [0.85, 0.8, 0.72],
    atmosphereStrength: 0.25,
    wrap: 0.12,
    tilt: 3.1,
    halo: { shell: 1.03, strength: 0.4 },
  },
  saturn: {
    maps: ['/assets/textures/planet_saturn_4k.ktx2', '/assets/textures/planet_saturn_2k.ktx2'],
    relief: 0.08,
    regolith: 0,
    atmosphere: [0.95, 0.87, 0.68],
    atmosphereStrength: 0.25,
    wrap: 0.12,
    tilt: SATURN_TILT_DEG,
    halo: { shell: 1.03, strength: 0.4 },
    // the C ring's inner edge to the A ring's outer edge (the texture's span)
    rings: {
      inner: 1.24,
      outer: 2.27,
      map: '/assets/textures/planet_saturn_ring.ktx2',
      // the strip is grey; in Cassini's natural colour the rings are a warm tan
      tint: [1.2, 1.02, 0.78],
      // five stack groups on the real ring system: two in the C ring, two in the B ring, the A ring
      // beyond the Cassini Division (1.95–2.03 R, u 0.69–0.77, left dark)
      bands: [
        [0, 0.14],
        [0.14, 0.28],
        [0.28, 0.48],
        [0.48, 0.69],
        [0.77, 1],
      ],
    },
  },
  uranus: {
    maps: ['/assets/textures/planet_uranus_2k.ktx2', '/assets/textures/planet_uranus_2k.ktx2'],
    relief: 0,
    regolith: 0,
    atmosphere: [0.62, 0.9, 0.95],
    atmosphereStrength: 0.4,
    wrap: 0.1,
    tilt: 97.8,
    halo: { shell: 1.04, strength: 0.55 },
    // narrow, dark, faint rings (6 R to the epsilon ring ≈ 2.0 R)
    rings: { inner: 1.64, outer: 2.02 },
  },
  neptune: {
    maps: ['/assets/textures/planet_neptune_2k.ktx2', '/assets/textures/planet_neptune_2k.ktx2'],
    relief: 0,
    regolith: 0,
    atmosphere: [0.35, 0.55, 1.0],
    atmosphereStrength: 0.45,
    wrap: 0.1,
    tilt: 28.3,
    halo: { shell: 1.04, strength: 0.6 },
  },
  pluto: {
    maps: ['/assets/textures/planet_pluto_2k.ktx2', '/assets/textures/planet_pluto_2k.ktx2'],
    relief: 0.35,
    regolith: 0.8,
    // New Horizons' famous blue haze layers: a thin blue ring round the limb
    atmosphere: [0.45, 0.62, 1.0],
    atmosphereStrength: 0.2,
    wrap: 0,
    // shown as New Horizons saw it: the imaged hemisphere, the "heart" (Sputnik Planitia, the map's
    // centre, which faces +x in the sphere's frame) turned toward the ship passing on its -x side,
    // north tipped away (the map's pole is smeared). Its real 122.5° tilt put the unimaged, filled-in
    // south toward the camera.
    tilt: -18,
    face: Math.PI,
    halo: { shell: 1.035, strength: 0.6 },
  },
};

/** The textures a planet needs, by tier. */
export function planetTextures(body: TourPlanet, low: boolean): string[] {
  const p = PLANETS[body];
  const urls = [low ? p.maps[1] : p.maps[0]];
  if (p.rings?.map) urls.push(p.rings.map);
  return urls;
}

/** Uranus's ring strip, drawn: a few narrow dark-grey rings (no texture exists). */
function uranusRings(): THREE.DataTexture {
  const w = 512;
  const data = new Uint8Array(w * 4);
  // ring radii (planet radii) across 1.64–2.02: 6, 5, 4, alpha, beta, eta, gamma, delta, epsilon
  const rings = [1.64, 1.66, 1.68, 1.75, 1.79, 1.85, 1.86, 1.9, 2.0];
  for (let i = 0; i < w; i += 1) {
    const r = 1.64 + (0.38 * i) / (w - 1);
    let a = 0;
    for (const c of rings)
      a = Math.max(a, Math.exp(-(((r - c) / (c === 2.0 ? 0.006 : 0.002)) ** 2)));
    // dark and very faint (Voyager 2): brighter read as wire hoops
    data.set([70, 72, 76, Math.round(a * 70)], i * 4);
  }
  const t = new THREE.DataTexture(data, w, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface PlanetObject {
  /** Tilted group: place and scale this (scale = radius). */
  root: THREE.Group;
  /** The body itself: spin it about its local y. */
  body: THREE.Mesh;
  /** The ring's stack-band levels, 0..1 each (mutate in place every frame); none without rings. */
  ringBands?: number[];
  /** Point every shader at the Sun (world direction) and refresh the ring-shadow frame. */
  setSun(dir: THREE.Vector3): void;
  dispose(): void;
}

/**
 * The planet as a three.js object of unit radius (scale `root` to size). `maps` are the loaded
 * textures in planetTextures order.
 */
export function createPlanet(
  name: TourPlanet,
  maps: readonly THREE.Texture[],
  low: boolean,
): PlanetObject {
  const p = PLANETS[name];
  const [surfaceMap, ringMap] = maps;
  if (!surfaceMap) throw new Error(`planet ${name}: map missing`);
  for (const t of maps) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  }
  const ringTex = p.rings ? (ringMap ?? uranusRings()) : undefined;
  if (ringTex && ringMap) {
    ringTex.wrapS = THREE.ClampToEdgeWrapping;
  }
  const surface = createPlanetMaterial(
    surfaceMap,
    p,
    low,
    p.rings && ringTex ? { map: ringTex, inner: p.rings.inner, outer: p.rings.outer } : undefined,
  );
  const geometry = new THREE.SphereGeometry(1, low ? 96 : 160, low ? 64 : 112);
  const body = new THREE.Mesh(geometry, surface);
  const root = new THREE.Group();
  root.rotation.z = THREE.MathUtils.degToRad(p.tilt);
  root.add(body);

  let halo: THREE.Mesh | undefined;
  if (p.halo.strength > 0) {
    halo = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      createHaloMaterial(p.atmosphere, p.halo.strength, p.halo.shell),
    );
    halo.scale.setScalar(p.halo.shell);
    root.add(halo);
  }
  let ring: THREE.Mesh | undefined;
  if (p.rings && ringTex) {
    ring = new THREE.Mesh(
      new THREE.RingGeometry(p.rings.inner, p.rings.outer, low ? 128 : 256, 1),
      createRingMaterial(ringTex, p.rings.inner, p.rings.outer, p.rings.tint, p.rings.bands),
    );
    ring.rotation.x = -Math.PI / 2; // into the equatorial plane
    ring.renderOrder = 1;
    root.add(ring);
  }

  const m3 = new THREE.Matrix3();
  const m4 = new THREE.Matrix4();
  return {
    root,
    body,
    ...(ring
      ? { ringBands: (ring.material as THREE.ShaderMaterial).uniforms['uBand']!.value as number[] }
      : {}),
    setSun(dir) {
      (surface.uniforms['uSun']!.value as THREE.Vector3).copy(dir);
      if (halo)
        ((halo.material as THREE.ShaderMaterial).uniforms['uSun']!.value as THREE.Vector3).copy(
          dir,
        );
      if (ring)
        ((ring.material as THREE.ShaderMaterial).uniforms['uSun']!.value as THREE.Vector3).copy(
          dir,
        );
      const w2o = surface.uniforms['uWorldToObj'];
      if (w2o) {
        body.updateWorldMatrix(true, false);
        m4.extractRotation(body.matrixWorld).invert();
        (w2o.value as THREE.Matrix3).copy(m3.setFromMatrix4(m4));
      }
    },
    dispose() {
      geometry.dispose();
      surface.dispose();
      if (halo) {
        halo.geometry.dispose();
        (halo.material as THREE.Material).dispose();
      }
      if (ring) {
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
      }
      if (ringTex && !ringMap) ringTex.dispose();
    },
  };
}
