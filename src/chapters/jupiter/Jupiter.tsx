import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield } from '../greybox/parts.tsx';
import { ARRIVE, STATIONS, jupiterShip, jupiterShot } from './jupiter.ts';
import { HelVela } from '../ship/HelVela.tsx';
import { LIGHT_07, LIGHT_08, TRAVEL_STARS, smooth } from '../handoff.ts';
import { TourPlanets } from '../space/TourPlanets.tsx';
import type { TourBody } from '../space/TourPlanets.tsx';
import { sc08S } from '../space/tour.ts';
import { SUN } from '../outbound/outbound.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import { Station } from './Stations.tsx';

/**
 * SC08 · Jupiter: Project Installations. Jupiter (and Saturn far ahead) are the tour's
 * (space/tour.ts; REALISM_PLAN step 4b): the ship parks with Jupiter huge ahead-left behind the
 * stations, then flies on past it.
 */
const BODIES: readonly TourBody[] = ['jupiter', 'saturn'];
const ENGINE = { current: 0.45 };
const DIR_07 = new THREE.Vector3(...LIGHT_07.direction).normalize();
const DIR_08 = new THREE.Vector3(...LIGHT_08.direction).normalize();
const C = {
  key07: new THREE.Color(LIGHT_07.color),
  key08: new THREE.Color(LIGHT_08.color),
  sky07: new THREE.Color(LIGHT_07.sky),
  sky08: new THREE.Color(LIGHT_08.sky),
  ground07: new THREE.Color(LIGHT_07.ground),
  ground08: new THREE.Color(LIGHT_08.ground),
};

function JupiterScene({ id, frame }: ChapterSceneProps) {
  const ship = useRef<THREE.Group>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  const tourShip = useMemo(
    () => (out: THREE.Vector3) => {
      jupiterShip(frame.t, out);
      return sc08S(frame.t);
    },
    [frame],
  );
  const isActive = useMemo(() => () => frame.id === id, [frame, id]);
  useFrame(() => {
    if (frame.id !== id) return;
    if (ship.current) jupiterShip(frame.t, ship.current.position);
    // SC07's light at the boundary, turning into Jupiter's own while the ship arrives
    const w = smooth(frame.t / ARRIVE);
    if (key.current) {
      key.current.position.copy(DIR_07).lerp(DIR_08, w).normalize().multiplyScalar(300);
      key.current.color.copy(C.key07).lerp(C.key08, w);
      key.current.intensity = LIGHT_07.intensity + (LIGHT_08.intensity - LIGHT_07.intensity) * w;
    }
    if (fill.current) {
      fill.current.color.copy(C.sky07).lerp(C.sky08, w);
      fill.current.groundColor.copy(C.ground07).lerp(C.ground08, w);
      fill.current.intensity = LIGHT_07.ambient + (LIGHT_08.ambient - LIGHT_07.ambient) * w;
    }
  });
  return (
    <group>
      <Starfield {...TRAVEL_STARS} follow orient={TRAVEL_SKY} />
      <directionalLight ref={key} />
      <hemisphereLight ref={fill} />
      <TourPlanets bodies={BODIES} ship={tourShip} sun={SUN} active={isActive} />
      {STATIONS.map((s) => (
        <Station key={s.kind} kind={s.kind} position={s.position} />
      ))}
      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc08Jupiter: ChapterImpl = {
  Scene: JupiterScene,
  shot: jupiterShot,
  background: '#010208',
};
