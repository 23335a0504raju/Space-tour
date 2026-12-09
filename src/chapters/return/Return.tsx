import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { keepState } from '../../shaders/styleBlend.ts';
import { createLimbAtmosphereMaterial, createEarthMaterial } from '../../shaders/earth.ts';
import { AREAS } from '../anime/anime.ts';
import { PAINTED_CLOUDS, SUN_BEYOND } from '../anime/clouds.ts';
import { Clouds, RingedPlanet, SkyDome } from '../anime/parts.tsx';
import { AREA_LIGHT, HORIZON_PLANETS } from '../anime/areas.tsx';
import type { ChapterImpl, ChapterSceneProps } from '../contract.ts';
import { Starfield } from '../greybox/parts.tsx';
import { TRAVEL_STARS } from '../handoff.ts';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import { Fall } from '../crossing/Fall.tsx';
import { Gargantua } from '../crossing/Gargantua.tsx';
import { HelVela } from '../ship/HelVela.tsx';
import {
  DAWN_SUN,
  EARTH,
  MOON,
  T_GATE,
  TUNNEL,
  fallRevealAt,
  fallShownAt,
  gateOpen,
  holeDistAt,
  holeFadeAt,
  paintedLightAt,
  planetAwayAt,
  PLANET_AWAY,
  lensSkyAt,
  starsShownAt,
  holePosAt,
  realShownAt,
  colourInkAt,
  returnShot,
  shipZ,
  styleAt,
} from './return.ts';

/** The painted sun here sits on the other side (mirrored x): the clouds are lit from it. */
const RETURN_SUN = [-SUN_BEYOND[0], SUN_BEYOND[1], -300] as const;

/**
 * SC12 · The Return (FINAL_STORYLINE SC12). The crossing in reverse; the screen-space style pass
 * (driven by `style()`) un-draws the cel look while this scene supplies the gate, the tunnel and
 * the real world beyond: Earth and the Moon at dawn (NASA maps A021–A023).
 */
const TEX = {
  day: '/assets/textures/earth_day_2k.ktx2',
  // the closest views of Earth (here and SC13) use the 4K map on Balanced (A021)
  dayHi: '/assets/textures/earth_day_4k.ktx2',
  night: '/assets/textures/earth_night_2k.ktx2',
  moon: '/assets/textures/moon_1k.ktx2',
} as const;
const ENGINE = { current: 0.5 };
const SUN = new THREE.Vector3(...DAWN_SUN).normalize();
const SKY = AREAS.horizon.sky;

function ReturnScene({ id, frame }: ChapterSceneProps) {
  const gl = useThree((s) => s.gl);
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const maps = useLoader(getKTX2Loader(gl), [low ? TEX.day : TEX.dayHi, TEX.night, TEX.moon]);
  const [dayMap, nightMap, moonMap] = maps;
  if (!dayMap || !nightMap || !moonMap) throw new Error('SC12: textures missing');
  useLayoutEffect(() => {
    for (const t of [dayMap, nightMap, moonMap]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
    }
  }, [dayMap, nightMap, moonMap]);
  const { earth, atmosphere } = useMemo(() => {
    const e = createEarthMaterial(dayMap, nightMap, low, { closeup: true });
    // the thin limb atmosphere of SC06 (the old shell read as a hazy halo behind the planet)
    const a = createLimbAtmosphereMaterial(EARTH.radius, new THREE.Vector3(...EARTH.position));
    (e.uniforms['uSun']?.value as THREE.Vector3).copy(SUN);
    (a.uniforms['uSun']?.value as THREE.Vector3).copy(SUN);
    return { earth: e, atmosphere: a };
  }, [dayMap, nightMap, low]);
  useDisposeOnUnmount(earth, atmosphere);

  const ship = useRef<THREE.Group>(null);
  const dome = useRef<THREE.Group>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  const areaLight = useRef<THREE.DirectionalLight>(null);
  const areaFill = useRef<THREE.HemisphereLight>(null);
  const painted = useRef<THREE.Group>(null);
  const painted2 = useRef<THREE.Group>(null);
  const real = useRef<THREE.Group>(null);
  const stars = useRef<THREE.Group>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    if (frame.id !== id) {
      if (keepState.owner === id) {
        keepState.on = 0;
        keepState.owner = '';
      }
      return;
    }
    // the style pass keeps the hole's own pixels real (black and gold, not painted violet and
    // orange); it finds them by the coverage the hole writes into the depth buffer
    keepState.owner = id;
    keepState.on = 1;
    {
      const t = frame.t;
      const z = shipZ(t);
      ship.current?.position.set(0, 0, z);
      dome.current?.position.set(0, 0, z);
      light.current?.position.set(SUN.x * 100, SUN.y * 100, SUN.z * 100 + z);
      areaLight.current?.position.set(AREA_LIGHT.dir.x, AREA_LIGHT.dir.y, AREA_LIGHT.dir.z + z);
      // the painted world's light hands over to the real dawn light inside the gate
      const p = paintedLightAt(t);
      if (areaLight.current) areaLight.current.intensity = AREA_LIGHT.key * p;
      if (areaFill.current) areaFill.current.intensity = AREA_LIGHT.fill * p;
      if (light.current) light.current.intensity = 3 * (1 - p);
      if (fill.current) fill.current.intensity = 0.55 * (1 - p);
      sunTarget.position.set(0, 0, z);
      // which world is on stage is a pure function of t
      if (painted.current) painted.current.visible = t < T_GATE + 0.03;
      // the ringed planet leaves the frame early so the hole stands alone
      const away = planetAwayAt(t);
      if (painted2.current) {
        painted2.current.position.set(PLANET_AWAY.x * away, PLANET_AWAY.y * away, 0);
        painted2.current.visible = away < 1;
      }
      if (real.current) real.current.visible = realShownAt(t);
      // real stars only exist once the painted sky is behind us
      if (stars.current) stars.current.visible = starsShownAt(t);
    }
  });

  return (
    <group>
      {/* before the gate: the painted sky we are leaving */}
      <group ref={painted}>
        <group ref={dome}>
          {/* painted (a smooth gradient), exactly as SC11c's last frame draws it */}
          <SkyDome colors={SKY} painted />
        </group>
        <group position={[0, 0, 400]}>
          <Clouds items={PAINTED_CLOUDS} sun={RETURN_SUN} />
        </group>
        {/* (no painted sun disc: SC11c's last frame has none, and the smaller hole no longer
            hides it, so it would pop in at the join; the clouds keep its light, RETURN_SUN) */}
      </group>

      {/* the big ringed planet of SC11c, still ahead (its place relative to the ship) */}
      <group ref={painted2}>
        <RingedPlanet
          position={[HORIZON_PLANETS.big[0], HORIZON_PLANETS.big[1], HORIZON_PLANETS.big[2] + 220]}
          radius={40}
        />
      </group>

      <group ref={stars} visible={false}>
        <Starfield {...TRAVEL_STARS} follow orient={TRAVEL_SKY} />
      </group>
      <directionalLight ref={light} target={sunTarget} color="#fff1dc" intensity={0} />
      <hemisphereLight ref={fill} args={['#5a6f9a', '#06070b', 0]} />
      {/* SC11c's light (areas.tsx), on until the gate */}
      <directionalLight
        ref={areaLight}
        target={sunTarget}
        color={AREAS.horizon.light}
        intensity={AREA_LIGHT.key}
      />
      <hemisphereLight ref={areaFill} args={['#ffffff', SKY[1], AREA_LIGHT.fill]} />
      <primitive object={sunTarget} />

      {/* the black hole (SC10's, ray-traced, at the gate) and the fall home */}
      <Gargantua
        id={id}
        frame={frame}
        distAt={holeDistAt}
        posAt={holePosAt}
        openAt={gateOpen}
        fadeAt={holeFadeAt}
        lensSkyAt={lensSkyAt}
      />
      <Fall id={id} frame={frame} tunnel={TUNNEL} shownAt={fallShownAt} revealAt={fallRevealAt} />

      {/* real space beyond: Earth with the sun rising on its limb, and the Moon */}
      <group ref={real} visible={false}>
        <mesh position={[...EARTH.position]} rotation={[0.2, 1.0, 0]} material={earth}>
          <sphereGeometry args={[EARTH.radius, low ? 64 : 128, low ? 48 : 96]} />
        </mesh>
        <mesh position={[...EARTH.position]} material={atmosphere}>
          <sphereGeometry args={[EARTH.radius * 1.04, 96, 64]} />
        </mesh>
        <mesh position={[...MOON.position]} rotation={[0, 2.4, 0]}>
          <sphereGeometry args={[MOON.radius, 48, 32]} />
          <meshLambertMaterial map={moonMap} color="#d8d8d8" />
        </mesh>
        <mesh position={[SUN.x * 1500, SUN.y * 1500, SUN.z * 1500]}>
          <sphereGeometry args={[16, 16, 12]} />
          <meshBasicMaterial color={new THREE.Color(4, 3.2, 2.4)} toneMapped={false} />
        </mesh>
      </group>

      <HelVela ref={ship} engine={ENGINE} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

export const sc12Return: ChapterImpl = {
  Scene: ReturnScene,
  shot: returnShot,
  style: styleAt,
  colourInk: colourInkAt,
  background: '#020308',
};
