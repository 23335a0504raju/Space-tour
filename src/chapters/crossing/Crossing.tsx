import { Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield, seeded } from '../greybox/parts.tsx';
import { PAINTED_CLOUDS, SUN_BEYOND } from '../anime/clouds.ts';
import { Clouds, PaintedSun } from '../anime/parts.tsx';
import { HelVela } from '../ship/HelVela.tsx';
import { LIGHT_10, TRAVEL_STARS, smooth } from '../handoff.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import { DeepSky } from '../space/DeepSky.tsx';
import { createFallMaterial } from '../../shaders/crossing.ts';
import { Gargantua } from './Gargantua.tsx';
import { GalaxySky } from './GalaxySky.tsx';
import { SolarSystem } from './SolarSystem.tsx';
import {
  GATE,
  TUNNEL,
  T_IN,
  T_MOUTH,
  backdropAt,
  crossingShot,
  discLightAt,
  emptySkyAt,
  engineAt,
  gateOpen,
  holeDistAt,
  holeFadeAt,
  shipShownAt,
  shipZ,
  spaceSkyAt,
  starPointsAt,
  styleAt,
  BEYOND_DZ,
  GALAXY_DIR,
  beyondShownAt,
  deepSkyAt,
  diveShip,
  dustAt,
  galaxyAt,
  lookBackShownAt,
  holeDetailAt,
  holePosAt,
  shipY,
} from './crossing.ts';

/**
 * SC10 · The Edge & The Crossing (FINAL_STORYLINE SC10). A quiet, cold edge of the system → the
 * gate → a tunnel → a painted sky. The re-drawing (line art, then cel colour) is the screen-space
 * style pass driven by `style()`; this scene only provides the world it acts on.
 */
const SUN_DIR = new THREE.Vector3(...LIGHT_10.direction).normalize().multiplyScalar(100).toArray();

/** Sparse icy debris near the flight line, so the edge reads as cold and empty (parallax only). */
function EdgeDust({ id, frame }: ChapterSceneProps) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rand = seeded(17);
    const n = 700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      pos[i * 3] = (rand() - 0.5) * 220;
      pos[i * 3 + 1] = (rand() - 0.5) * 60;
      pos[i * 3 + 2] = 40 - rand() * 160;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#9fb4d0',
        size: 2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    [],
  );
  useDisposeOnUnmount(geo, mat);
  // fades in after the boundary (SC09 has no dust: nothing may pop in at the cut)
  useFrame(() => {
    if (frame.id === id)
      mat.opacity = 0.6 * smooth(frame.t / 0.08) * spaceSkyAt(frame.t) * dustAt(frame.t);
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

/**
 * The fall (createFallMaterial): inside the horizon, a dark void with thin shifted streaks and the
 * light at the far end. It fades in once the camera is in and goes as the camera nears the mouth.
 */
function Fall({ id, frame }: ChapterSceneProps) {
  const fall = useMemo(() => createFallMaterial(), []);
  useDisposeOnUnmount(fall);
  const group = useRef<THREE.Group>(null);
  const length = TUNNEL.start - TUNNEL.end;
  useFrame(({ camera, clock }) => {
    fall.uniforms['uTime']!.value = clock.elapsedTime;
    if (frame.id !== id || !group.current) return;
    const inside = 1 - smooth((GATE.z - camera.position.z) / length / 0.15 - 0.85 / 0.15);
    const reveal = span(frame.t, T_IN, T_IN + 0.04) * inside * spaceSkyAt(frame.t);
    fall.uniforms['uReveal']!.value = reveal;
    // the walls stand (black) from the moment the camera is in, so nothing beyond shows but through
    // the mouth; the streaks and the light fade in on them
    // only while the camera is in it: after the mouth the camera drops back past the tunnel's z
    // (outside it) and its walls would draw over the scene
    group.current.visible = frame.t >= T_IN && frame.t <= T_MOUTH && inside > 0.002;
  });
  return (
    <group ref={group} visible={false}>
      <mesh
        position={[0, 0, (TUNNEL.start + TUNNEL.end) / 2]}
        rotation={[Math.PI / 2, 0, 0]}
        material={fall}
        renderOrder={-10}
      >
        <cylinderGeometry args={[TUNNEL.radius, TUNNEL.radius, length, 48, 1, true]} />
      </mesh>
    </group>
  );
}

const span = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const SHIP_TURN = new THREE.Euler(0, -Math.PI / 2, 0);

function CrossingScene({ id, frame }: ChapterSceneProps) {
  const ship = useRef<THREE.Group>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const disc = useRef<THREE.DirectionalLight>(null);
  const glow = useRef<THREE.DirectionalLight>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  const beyond = useRef<THREE.Group>(null);
  const lookBack = useRef<THREE.Group>(null);
  const stars = useMemo(() => ({ current: 1 }), []);
  const sky = useMemo(() => ({ current: 1 }), []);
  const engine = useMemo(() => ({ current: 0.5 }), []);
  useFrame(() => {
    if (frame.id !== id) return;
    const t = frame.t;
    stars.current = starPointsAt(t);
    sky.current = Math.min(spaceSkyAt(t), deepSkyAt(t));
    engine.current = engineAt(t);
    // story: ship position (in the dive it leads the camera round), lights follow the ship
    const s = ship.current;
    if (s) {
      if (!diveShip(t, s.position, s.quaternion)) {
        s.position.set(0, shipY(t), shipZ(t));
        s.rotation.copy(SHIP_TURN);
      }
      s.visible = shipShownAt(t);
    }
    const x = s ? s.position.x : 0;
    const y = s ? s.position.y : shipY(t);
    const z = s ? s.position.z : shipZ(t);
    light.current?.position.set(
      (SUN_DIR[0] ?? 0) + x,
      (SUN_DIR[1] ?? 0) + y,
      (SUN_DIR[2] ?? 0) + z,
    );
    if (glow.current) {
      glow.current.position.set(
        x + GALAXY_DIR.x * 100,
        y + GALAXY_DIR.y * 100,
        z + GALAXY_DIR.z * 100,
      );
      glow.current.intensity = 1.1 * galaxyAt(t);
    }
    if (disc.current) {
      disc.current.position.set(x, y - 12, z - 100);
      disc.current.intensity = 2.4 * discLightAt(t);
    }
    sunTarget.position.set(x, y, z);
    // the far side stays hidden until the camera nears the mouth (pure function of t)
    // the painted world is there once it is out of shot (the camera looks up at the galaxy)
    if (beyond.current) beyond.current.visible = beyondShownAt(t);
    if (lookBack.current) lookBack.current.visible = lookBackShownAt(t);
  });
  return (
    <group>
      <DeepSky quaternion={TRAVEL_SKY} fade={sky} />
      <Starfield {...TRAVEL_STARS} sky={false} follow orient={TRAVEL_SKY} fade={stars} />
      {/* the black hole, ray-traced, as a sky object (REALISM_PLAN step 6) */}
      <Gargantua
        id={id}
        frame={frame}
        distAt={holeDistAt}
        posAt={holePosAt}
        detailAt={holeDetailAt}
        openAt={gateOpen}
        fadeAt={holeFadeAt}
      />
      {/* and on the other side, the galaxy seen whole (REALISM_PLAN step 7) */}
      <GalaxySky id={id} frame={frame} fadeAt={galaxyAt} />
      {/* the Sun and the eight planets behind us: the look back (solarSystem.ts) */}
      <group ref={lookBack}>
        <Suspense fallback={null}>
          <SolarSystem />
        </Suspense>
      </group>
      <EdgeDust id={id} frame={frame} />
      <directionalLight
        ref={light}
        target={sunTarget}
        color={LIGHT_10.color}
        intensity={LIGHT_10.intensity}
      />
      {/* the disc's warm light from ahead and below, on the ship as it heads in */}
      <directionalLight ref={disc} target={sunTarget} color="#ffae66" intensity={0} />
      {/* the galaxy's light from above while the ship flies under it */}
      <directionalLight ref={glow} target={sunTarget} color="#d9ddff" intensity={0} />
      <primitive object={sunTarget} />
      <hemisphereLight args={[LIGHT_10.sky, LIGHT_10.ground, LIGHT_10.ambient]} />

      <Fall id={id} frame={frame} />

      {/* the world beyond: a big warm sun and painted clouds */}
      <group ref={beyond} visible={false} position={[0, 0, BEYOND_DZ]}>
        <PaintedSun radius={34} position={SUN_BEYOND} halo={false} />
        <Clouds items={PAINTED_CLOUDS} />
      </group>

      <HelVela ref={ship} engine={engine} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc10Crossing: ChapterImpl = {
  Scene: CrossingScene,
  shot: crossingShot,
  style: styleAt,
  backdrop: backdropAt,
  emptyBackground: emptySkyAt,
  background: '#020308',
};
