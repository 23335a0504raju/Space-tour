import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useJourneyStore } from '../../engine/store.ts';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield } from '../greybox/parts.tsx';
import { Belt } from './Belt.tsx';
import { Outposts } from './Outposts.tsx';
import { OUTPOSTS } from './outposts.ts';
import type { Clearing } from './Belt.tsx';
import { HelVela } from '../ship/HelVela.tsx';
import { BELT, SUN, outboundShot, shipZ } from './outbound.ts';
import { storyU } from './outboundTime.ts';
import { TourPlanets } from '../space/TourPlanets.tsx';
import type { TourBody } from '../space/TourPlanets.tsx';
import { sc07S } from '../space/tour.ts';
import { TRAVEL_STARS } from '../handoff.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';

/**
 * SC07 · Outbound: leaving Earth, the Moon and Mars passing huge beside the ship one at a time (the
 * tour, space/tour.ts; REALISM_PLAN step 4a), the belt and its outposts, Jupiter ahead.
 */
const BODIES: readonly TourBody[] = ['earth', 'moon', 'mars', 'jupiter'];
/**
 * Route time from which the belt's rocks and outposts are drawn: after Mars has gone behind (in this
 * frame they sit a few hundred metres ahead from the start, and showed beside the Moon).
 */
const BELT_FROM = 0.6;
const ENGINE = { current: 0.45 };
const SUN_POS = new THREE.Vector3(...SUN).normalize().multiplyScalar(200);
const SPREAD: [number, number, number] = [...BELT.spread];
/** Each outpost, and the camera's line of sight to it, is kept free of belt rocks. */
const toBelt = (p: readonly number[]): [number, number, number] => [
  (p[0] ?? 0) - BELT.centre[0],
  (p[1] ?? 0) - BELT.centre[1],
  (p[2] ?? 0) - BELT.centre[2],
];
const CLEAR: readonly Clearing[] = OUTPOSTS.flatMap((o) => [
  { a: toBelt(o.rock.centre), b: toBelt(o.screen.centre), r: 9 },
  // the line of sight, carried on past the hologram so nothing shows through its glass
  {
    a: toBelt(o.view.position),
    b: toBelt(o.screen.centre.map((c, k) => c + (c - (o.view.position[k] ?? 0)) * 0.8)),
    r: 7,
  },
]);

function OutboundScene({ id, frame }: ChapterSceneProps) {
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const ship = useRef<THREE.Group>(null);
  const belt = useRef<THREE.Group>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  // the ship's place in the tour: a pure function of story time (reverse scrolling is exact)
  const tourShip = useMemo(
    () => (out: THREE.Vector3) => {
      out.set(0, 0, shipZ(frame.t));
      return sc07S(storyU(frame.t));
    },
    [frame],
  );
  const isActive = useMemo(() => () => frame.id === id, [frame, id]);
  useFrame(() => {
    if (frame.id !== id) return;
    if (belt.current) belt.current.visible = storyU(frame.t) >= BELT_FROM;
    const z = shipZ(frame.t);
    ship.current?.position.set(0, 0, z);
    // the key light travels with the ship so shadows/phase stay stable at any distance
    light.current?.position.set(SUN_POS.x, SUN_POS.y, SUN_POS.z + z);
    sunTarget.position.set(0, 0, z);
  });
  return (
    <group>
      <Starfield {...TRAVEL_STARS} follow orient={TRAVEL_SKY} />
      <directionalLight ref={light} target={sunTarget} color="#fff2e0" intensity={3.4} />
      <primitive object={sunTarget} />
      <hemisphereLight args={['#33415f', '#08090d', 0.12]} />
      <TourPlanets bodies={BODIES} ship={tourShip} sun={SUN} active={isActive} />
      {/* the belt is out between Mars and Jupiter: only there once the ship is (BELT_FROM) */}
      <group ref={belt} visible={false}>
        <group position={[...BELT.centre]}>
          <Belt count={low ? 130 : 520} spread={SPREAD} seed={9} low={low} clear={CLEAR} />
        </group>
        <Outposts id={id} frame={frame} />
      </group>
      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc07Outbound: ChapterImpl = {
  Scene: OutboundScene,
  shot: outboundShot,
  background: '#010208',
};
