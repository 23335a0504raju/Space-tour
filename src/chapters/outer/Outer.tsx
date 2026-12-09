import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield } from '../greybox/parts.tsx';
import { HelVela } from '../ship/HelVela.tsx';
import { LIGHT_10, TRAVEL_STARS } from '../handoff.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import { TourPlanets } from '../space/TourPlanets.tsx';
import type { TourBody } from '../space/TourPlanets.tsx';
import { outerPose } from '../space/tour.ts';
import { SUN } from '../outbound/outbound.ts';
import { Gargantua } from '../crossing/Gargantua.tsx';
import { HOLE_DIST_START, gateOpen } from '../crossing/crossing.ts';
import { HOLE_FROM, outerShot, shipZ } from './outer.ts';

/**
 * sc09b-outer · The Outer Planets (REALISM_PLAN step 4c): deep-blue Neptune passing huge beside the
 * ship; then the black hole, a small ring ahead (SC10 takes over from there).
 */
const BODIES: readonly TourBody[] = ['saturn', 'neptune'];
const ENGINE = { current: 0.45 };
const KEY = new THREE.Vector3(...LIGHT_10.direction).normalize().multiplyScalar(300);

const holeDist = () => HOLE_DIST_START;
const holeOpen = () => gateOpen(0);
/** It comes up once Neptune has gone behind (out of shot before). */
const holeFade = (t: number) => {
  const x = Math.min(1, Math.max(0, (t - HOLE_FROM) / 0.05));
  return x * x * (3 - 2 * x);
};

function OuterScene({ id, frame }: ChapterSceneProps) {
  const ship = useRef<THREE.Group>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const tourShip = useMemo(
    () => (out: THREE.Vector3) => {
      out.set(0, 0, shipZ(frame.t));
      return outerPose(frame.t).s;
    },
    [frame],
  );
  const lateral = useMemo(() => (out: THREE.Vector2) => out.set(0, outerPose(frame.t).y), [frame]);
  const isActive = useMemo(() => () => frame.id === id, [frame, id]);
  useFrame(() => {
    if (frame.id !== id) return;
    const z = shipZ(frame.t);
    ship.current?.position.set(0, 0, z);
    light.current?.position.set(KEY.x, KEY.y, KEY.z + z);
    target.position.set(0, 0, z);
  });
  return (
    <group>
      <Starfield {...TRAVEL_STARS} follow orient={TRAVEL_SKY} />
      <directionalLight
        ref={light}
        target={target}
        color={LIGHT_10.color}
        intensity={LIGHT_10.intensity}
      />
      <primitive object={target} />
      <hemisphereLight args={[LIGHT_10.sky, LIGHT_10.ground, LIGHT_10.ambient]} />
      <TourPlanets bodies={BODIES} ship={tourShip} sun={SUN} active={isActive} lateral={lateral} />
      {/* SC10's black hole as a ring far ahead (the same ray-traced pass and distance as SC10's start) */}
      <Gargantua id={id} frame={frame} distAt={holeDist} openAt={holeOpen} fadeAt={holeFade} />
      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc09bOuter: ChapterImpl = {
  Scene: OuterScene,
  shot: outerShot,
  background: '#010208',
};
