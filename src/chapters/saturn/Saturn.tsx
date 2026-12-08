import { useCallback, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield } from '../greybox/parts.tsx';
import { LEAVE, bandLevel, saturnShip, saturnShot } from './saturn.ts';
import { HelVela } from '../ship/HelVela.tsx';
import { LIGHT_08, LIGHT_10, TRAVEL_STARS, smooth } from '../handoff.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import { TourPlanets } from '../space/TourPlanets.tsx';
import type { TourBody } from '../space/TourPlanets.tsx';
import type { PlanetObject } from '../space/planets.ts';
import { sc09Pose } from '../space/tour.ts';
import { SUN as TOUR_SUN } from '../outbound/outbound.ts';

/**
 * SC09 · Saturn: Stack Rings (FINAL_STORYLINE SC09). The planet is the tour's (space/tour.ts;
 * REALISM_PLAN step 4b): real maps and rings, whose five stack bands light up one after another.
 * Uranus is the next stop: a point ahead (the outer planets follow, outer/Outer.tsx).
 */
const BODIES: readonly TourBody[] = ['jupiter', 'saturn', 'uranus'];
const ENGINE = { current: 0.45 };
const DIR_08 = new THREE.Vector3(...LIGHT_08.direction).normalize();
const DIR_10 = new THREE.Vector3(...LIGHT_10.direction).normalize();
const LC = {
  key08: new THREE.Color(LIGHT_08.color),
  key10: new THREE.Color(LIGHT_10.color),
  sky08: new THREE.Color(LIGHT_08.sky),
  sky10: new THREE.Color(LIGHT_10.sky),
  ground08: new THREE.Color(LIGHT_08.ground),
  ground10: new THREE.Color(LIGHT_10.ground),
};

function SaturnScene({ id, frame }: ChapterSceneProps) {
  const bands = useRef<number[]>([]);
  // the tour's Saturn hands over its ring-band levels (mutated in place each frame: no allocation)
  const onPlanet = useCallback((body: TourBody, planet: PlanetObject) => {
    if (body === 'saturn' && planet.ringBands) bands.current = planet.ringBands;
  }, []);
  const tourShip = useMemo(
    () => (out: THREE.Vector3) => {
      saturnShip(frame.t, out);
      return sc09Pose(frame.t).s;
    },
    [frame],
  );
  const lateral = useMemo(() => (out: THREE.Vector2) => out.set(0, sc09Pose(frame.t).y), [frame]);
  const isActive = useMemo(() => () => frame.id === id, [frame, id]);
  const ship = useRef<THREE.Group>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  useFrame(() => {
    if (frame.id !== id) return;
    for (let i = 0; i < bands.current.length; i += 1) bands.current[i] = bandLevel(i, frame.t);
    if (ship.current) saturnShip(frame.t, ship.current.position);
    // the ship arrives in Jupiter's light and leaves in the outer system's (LIGHT_10)
    const w = smooth((frame.t - LEAVE) / (1 - LEAVE));
    if (key.current) {
      key.current.position.copy(DIR_08).lerp(DIR_10, w).normalize().multiplyScalar(300);
      key.current.color.copy(LC.key08).lerp(LC.key10, w);
      key.current.intensity = LIGHT_08.intensity + (LIGHT_10.intensity - LIGHT_08.intensity) * w;
    }
    if (fill.current) {
      fill.current.color.copy(LC.sky08).lerp(LC.sky10, w);
      fill.current.groundColor.copy(LC.ground08).lerp(LC.ground10, w);
      fill.current.intensity = LIGHT_08.ambient + (LIGHT_10.ambient - LIGHT_08.ambient) * w;
    }
  });
  return (
    <group>
      <Starfield {...TRAVEL_STARS} follow orient={TRAVEL_SKY} />
      {/* the ship keeps the light it had leaving Jupiter (the planet's shaders light themselves) */}
      <directionalLight ref={key} />
      <hemisphereLight ref={fill} />
      <TourPlanets
        bodies={BODIES}
        ship={tourShip}
        sun={TOUR_SUN}
        active={isActive}
        lateral={lateral}
        onPlanet={onPlanet}
      />
      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc09Saturn: ChapterImpl = {
  Scene: SaturnScene,
  shot: saturnShot,
  background: '#010208',
};
