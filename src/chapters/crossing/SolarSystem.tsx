import { useLayoutEffect, useMemo } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { SunStar } from '../space/SunStar.tsx';
import { createPlanet, planetTextures } from '../space/planets.ts';
import type { PlanetObject } from '../space/planets.ts';
import { EARTH_TEX, earthObject } from '../space/TourPlanets.tsx';
import {
  PLANETS,
  SUN_POSITION,
  SUN_RADIUS,
  orbitPoints,
  planetPosition,
  sunFrom,
} from './solarSystem.ts';

/**
 * SC10's look back: the Sun and all eight planets with their orbits (solarSystem.ts), each built by
 * the same builder as the tour's planets (space/planets.ts: the same maps, relief, air and rings),
 * lit from the visible Sun, so their phases and terminators are right.
 */

/** Where the Sun's disc is on screen (drawing-buffer pixels), written each frame by OrbitFade. */
const sunOnScreen = {
  px: { value: new THREE.Vector2(-1e4, -1e4) },
  r: { value: 0 },
};
const sunNdc = new THREE.Vector3();
const sunScratch = new THREE.Vector2();

/** Projects the Sun's centre and radius to the screen for the orbit lines' fade. */
function OrbitFade() {
  useFrame(({ camera, gl }) => {
    const size = gl.getDrawingBufferSize(sunScratch);
    sunNdc.copy(SUN_POSITION).project(camera);
    sunOnScreen.px.value.set(((sunNdc.x + 1) / 2) * size.x, ((sunNdc.y + 1) / 2) * size.y);
    const dist = camera.position.distanceTo(SUN_POSITION);
    const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov ?? 45);
    sunOnScreen.r.value =
      sunNdc.z < 1 ? (SUN_RADIUS / (dist * Math.tan(fov / 2))) * (size.y / 2) : 0;
  });
  return null;
}

/** Thin orbit lines round the Sun, one per planet (faint and additive). */
function Orbits() {
  const { lines, material } = useMemo(() => {
    const material = new THREE.LineBasicMaterial({
      color: new THREE.Color('#9fb6dc'),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    // edge-on, every orbit passes in front of the Sun: fade the lines where they cross its disc
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uSunPx'] = sunOnScreen.px;
      shader.uniforms['uSunR'] = sunOnScreen.r;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec2 uSunPx; uniform float uSunR;\nvoid main() {')
        .replace(
          '#include <opaque_fragment>',
          'diffuseColor.a *= smoothstep(uSunR * 1.15, uSunR * 2.2, distance(gl_FragCoord.xy, uSunPx));\n#include <opaque_fragment>',
        );
    };
    material.customProgramCacheKey = () => 'orbits-sun-fade';
    const lines = PLANETS.map((p) => {
      const g = new THREE.BufferGeometry().setFromPoints(orbitPoints(p));
      const line = new THREE.Line(g, material);
      line.frustumCulled = false;
      return line;
    });
    return { lines, material };
  }, []);
  useDisposeOnUnmount(material, ...lines.map((l) => l.geometry));
  return (
    <group>
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
    </group>
  );
}

export function SolarSystem() {
  const gl = useThree((s) => s.gl);
  // the 2K maps on every tier: here the planets are under 100 px across, and each 4K map was a
  // single 26–71 ms upload in SC09b while SC10 warmed (step 8, measure-freezes "slow upload")
  const urls = useMemo(
    () =>
      PLANETS.flatMap((p) =>
        p.kind === 'earth' ? [EARTH_TEX.day, EARTH_TEX.night] : planetTextures(p.kind, true),
      ),
    [],
  );
  const maps = useLoader(getKTX2Loader(gl), urls);
  const objects = useMemo(() => {
    let i = 0;
    return PLANETS.map((p): PlanetObject => {
      if (p.kind === 'earth') {
        const o = earthObject(maps[i]!, maps[i + 1]!, true);
        i += 2;
        return o;
      }
      const n = planetTextures(p.kind, true).length;
      const o = createPlanet(p.kind, maps.slice(i, i + n), true);
      i += n;
      return o;
    });
  }, [maps]);
  useDisposeOnUnmount(...objects);
  useLayoutEffect(() => {
    objects.forEach((o, k) => {
      const p = PLANETS[k]!;
      const at = planetPosition(p);
      o.root.position.copy(at);
      o.root.scale.setScalar(p.radius);
      o.body.rotation.y = 1.3 * k;
      o.setSun(sunFrom(at));
    });
  }, [objects]);
  return (
    <group>
      <group position={SUN_POSITION}>
        <SunStar radius={SUN_RADIUS} />
      </group>
      <Orbits />
      <OrbitFade />
      {objects.map((o, k) => (
        <primitive key={PLANETS[k]!.kind} object={o.root} />
      ))}
    </group>
  );
}
