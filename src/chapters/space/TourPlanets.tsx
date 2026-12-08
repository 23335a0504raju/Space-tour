import { useEffect, useMemo } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createAtmosphereMaterial, createEarthMaterial } from '../../shaders/earth.ts';
import { createPlanet, planetTextures } from './planets.ts';
import type { PlanetObject, TourPlanet } from './planets.ts';
import {
  COMETS,
  LOCAL_PER_TOUR,
  SCALED_SPACE_MAX,
  bodyFromShip,
  cometFromShip,
  dustDrift,
  localRadius,
  scaledSpace,
} from './tour.ts';
import { aimComet, createComet, createDust, createPlanetPoint } from './between.ts';
import { TOUR, tourDistance } from './scale.ts';

/**
 * The tour's planets in a chapter (docs/REALISM_PLAN.md step 4): each body at its tour position
 * relative to the ship, drawn in scaled space (tour.ts) so it has its true size on screen however far
 * it really is, lit by the one Sun. `ship` writes the ship's local position and returns its tour
 * distance; a pure function of the chapter's story time, so reverse scrolling is exact. Spin is
 * ambient (clock time).
 */

export type TourBody = TourPlanet | 'earth';

const EARTH_TEX = {
  day: '/assets/textures/earth_day_2k.ktx2',
  dayHi: '/assets/textures/earth_day_4k.ktx2',
  night: '/assets/textures/earth_night_2k.ktx2',
} as const;

/** Spin in radians per clock second (ambient; slow enough to read as stately, not real time). */
const SPIN: Partial<Record<TourBody, number>> = {
  earth: 0.004,
  mars: 0.004,
  jupiter: 0.01,
  saturn: 0.009,
  uranus: -0.006,
  neptune: 0.006,
};

/** Each body's colour as a distant point (linear-ish, as it looks to the eye from space). */
const POINT_COLOR: Record<TourBody, readonly [number, number, number]> = {
  earth: [0.55, 0.72, 1.0],
  mercury: [0.8, 0.78, 0.74],
  venus: [1.0, 0.93, 0.75],
  moon: [0.85, 0.85, 0.82],
  mars: [1.0, 0.55, 0.35],
  jupiter: [1.0, 0.9, 0.75],
  saturn: [1.0, 0.92, 0.7],
  uranus: [0.65, 0.92, 0.95],
  neptune: [0.45, 0.62, 1.0],
  pluto: [0.95, 0.85, 0.78],
};

/**
 * Below this angular radius (about 1.5 px at 1080p) a body is a dot the stars already outshine: not
 * drawn (a full sphere for a dot put the belt's end over the triangle budget).
 */
const MIN_ANGLE = 0.0012;

function earthObject(day: THREE.Texture, night: THREE.Texture, low: boolean): PlanetObject {
  for (const t of [day, night]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  }
  const surface = createEarthMaterial(day, night, low);
  const air = createAtmosphereMaterial();
  const geometry = new THREE.SphereGeometry(1, low ? 96 : 192, low ? 64 : 128);
  const airGeometry = new THREE.SphereGeometry(1.03, 96, 64);
  const body = new THREE.Mesh(geometry, surface);
  const root = new THREE.Group();
  root.rotation.z = THREE.MathUtils.degToRad(23.4);
  root.add(body, new THREE.Mesh(airGeometry, air));
  return {
    root,
    body,
    setSun(dir) {
      (surface.uniforms['uSun']!.value as THREE.Vector3).copy(dir);
      (air.uniforms['uSun']!.value as THREE.Vector3).copy(dir);
    },
    dispose() {
      geometry.dispose();
      airGeometry.dispose();
      surface.dispose();
      air.dispose();
    },
  };
}

const rel = new THREE.Vector3();
const drawn = new THREE.Vector3();
const shipAt = new THREE.Vector3();
const side = new THREE.Vector2();
const away = new THREE.Vector3();

/**
 * Only the next destination and the last two left behind are drawn as discs: anything beyond the
 * next is a point of light, as it really looks from that far. (The tour's distances are compressed,
 * so Jupiter would otherwise show as a disc beside Mars: "planets all together".)
 */
function asDisc(body: TourBody, s: number): boolean {
  const i = TOUR.indexOf(body);
  if (i < 0) return true; // the look-back bodies (Mercury, Venus)
  let next = TOUR.findIndex((b) => tourDistance(b) > s);
  if (next < 0) next = TOUR.length - 1;
  return i <= next && i >= next - 2;
}

export function TourPlanets({
  bodies,
  ship,
  sun,
  active,
  lateral,
  onPlanet,
}: {
  bodies: readonly TourBody[];
  /** Writes the ship's local position into `out`; returns its tour distance. */
  ship: (out: THREE.Vector3) => number;
  /** Direction to the Sun (world). */
  sun: readonly [number, number, number];
  /** Only the active chapter moves its planets (a warm neighbour keeps its last pose). */
  active: () => boolean;
  /** The ship off the flight line, tour units (x starboard, y up); default on the line. */
  lateral?: (out: THREE.Vector2) => void;
  /** Hands each planet's object to the chapter once built (SC09 lights Saturn's ring bands). */
  onPlanet?: (body: TourBody, planet: PlanetObject) => void;
}) {
  const gl = useThree((s) => s.gl);
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const urls = useMemo(
    () =>
      bodies.flatMap((b) =>
        b === 'earth'
          ? [low ? EARTH_TEX.day : EARTH_TEX.dayHi, EARTH_TEX.night]
          : planetTextures(b, low),
      ),
    [bodies, low],
  );
  const maps = useLoader(getKTX2Loader(gl), urls);
  const objects = useMemo(() => {
    let i = 0;
    return bodies.map((b) => {
      if (b === 'earth') {
        const o = earthObject(maps[i]!, maps[i + 1]!, low);
        i += 2;
        return o;
      }
      const n = planetTextures(b, low).length;
      const o = createPlanet(b, maps.slice(i, i + n), low);
      i += n;
      return o;
    });
  }, [bodies, maps, low]);
  useDisposeOnUnmount(...objects);
  useEffect(() => {
    if (onPlanet) objects.forEach((o, k) => onPlanet(bodies[k]!, o));
  }, [objects, bodies, onPlanet]);
  const sunDir = useMemo(() => new THREE.Vector3(...sun).normalize(), [sun]);
  // what fills the legs between the planets (between.ts)
  const between = useMemo(() => {
    const dust = createDust(low ? 380 : 900);
    const points = bodies.map((b) => createPlanetPoint(POINT_COLOR[b]));
    const comets = COMETS.map(() => createComet());
    return { dust, points, comets };
  }, [bodies, low]);
  useDisposeOnUnmount(
    between.dust.geometry,
    between.dust.material as THREE.Material,
    ...between.points.flatMap((p) => [p.geometry, p.material as THREE.Material]),
    ...between.comets.flatMap((c) => [
      c.coma.geometry,
      c.coma.material as THREE.Material,
      c.tail.geometry,
      c.tail.material as THREE.Material,
    ]),
  );
  const dpr = useThree((s) => s.viewport.dpr);

  useFrame(({ camera, clock }) => {
    if (!active()) return;
    const s = ship(shipAt);
    side.set(0, 0);
    lateral?.(side);
    bodies.forEach((b, k) => {
      const o = objects[k];
      if (!o) return;
      bodyFromShip(b, s, rel, side.x, side.y).add(shipAt);
      const radius = localRadius(b);
      const far = rel.distanceTo(camera.position);
      const angle = radius / far;
      o.root.visible = angle > MIN_ANGLE && asDisc(b, s);
      // too far to be a disc: a point of light in its colour, so the next planet is always there
      const point = between.points[k];
      if (point) {
        point.visible = !o.root.visible;
        if (point.visible) {
          scaledSpace(camera.position, rel, radius, drawn, SCALED_SPACE_MAX * 0.98);
          point.position.copy(drawn);
          const pm = point.material as THREE.ShaderMaterial;
          pm.uniforms['uBright']!.value = 0.3 + 0.5 * Math.sqrt(Math.min(1, angle / MIN_ANGLE));
          pm.uniforms['uScale']!.value = Math.min(dpr, 2);
        }
      }
      if (!o.root.visible) return;
      o.root.scale.setScalar(scaledSpace(camera.position, rel, radius, drawn));
      o.root.position.copy(drawn);
      o.body.rotation.y = 1.3 * k + (SPIN[b] ?? 0.002) * clock.elapsedTime;
      o.setSun(sunDir);
    });
    // dust round the ship, drifting with the tour distance
    const dm = between.dust.material as THREE.ShaderMaterial;
    (dm.uniforms['uShip']!.value as THREE.Vector3).copy(shipAt);
    dm.uniforms['uDrift']!.value = dustDrift(s);
    dm.uniforms['uScale']!.value = Math.min(dpr, 2);
    // comets: tails away from the Sun, drawn in scaled space like the planets
    away.copy(sunDir).negate();
    COMETS.forEach((c, k) => {
      const comet = between.comets[k];
      if (!comet) return;
      cometFromShip(c, s, rel, side.x, side.y).add(shipAt);
      const length = c.tail * LOCAL_PER_TOUR;
      const far = rel.distanceTo(camera.position);
      // only once it is near: its tail spans a good part of the sky (far ones showed as stray streaks)
      comet.root.visible = length / far > 0.12;
      if (!comet.root.visible) return;
      const k2 = scaledSpace(camera.position, rel, length, drawn, SCALED_SPACE_MAX * 0.6) / length;
      aimComet(comet, drawn, camera, away, c.coma * LOCAL_PER_TOUR * 6 * k2, length * k2);
    });
  });

  return (
    <group>
      {objects.map((o, k) => (
        <primitive key={bodies[k]} object={o.root} />
      ))}
      {between.points.map((p, k) => (
        <primitive key={`point-${bodies[k]}`} object={p} />
      ))}
      {between.comets.map((c, k) => (
        <primitive key={`comet-${k}`} object={c.root} />
      ))}
      <primitive object={between.dust} />
    </group>
  );
}
