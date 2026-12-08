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
import { DistantBlackHole } from '../crossing/BlackHole.tsx';
import { HOLE_RADIUS, gateOpen, holeRadiusAt } from '../crossing/crossing.ts';
import { HOLE_AHEAD, HOLE_FROM, outerShot, shipZ } from './outer.ts';

/**
 * sc09b-outer · The Outer Planets (REALISM_PLAN step 4c): Uranus on its side with its faint rings,
 * deep-blue Neptune, then little Pluto with its heart and blue haze, each passing huge beside the
 * ship; then the black hole, a small ring ahead (SC10 takes over from there).
 */
const BODIES: readonly TourBody[] = ['saturn', 'uranus', 'neptune', 'pluto'];
const ENGINE = { current: 0.45 };
const KEY = new THREE.Vector3(...LIGHT_10.direction).normalize().multiplyScalar(300);

function OuterScene({ id, frame }: ChapterSceneProps) {
  const ship = useRef<THREE.Group>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const hole = useRef<THREE.Group>(null);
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
    if (hole.current) hole.current.visible = frame.t >= HOLE_FROM;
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
      <group ref={hole} visible={false}>
        <DistantBlackHole
          position={HOLE_AHEAD}
          // SC10 opens with the lens already magnifying the hole about 1.6×; match its apparent size
          radius={holeRadiusAt(0) * 1.6}
          size={HOLE_RADIUS}
          open={gateOpen(0)}
        />
      </group>
      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc09bOuter: ChapterImpl = {
  Scene: OuterScene,
  shot: outerShot,
  background: '#010208',
};
