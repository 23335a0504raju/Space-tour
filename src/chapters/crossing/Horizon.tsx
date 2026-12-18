import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createHorizonMaterial } from '../../shaders/horizon.ts';
import { bakeSky } from '../space/DeepSky.tsx';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import type { JourneyFrame } from '../contract.ts';
import {
  HORIZON_OUT,
  HORIZON_SIDE,
  horizonBoostAt,
  horizonGasAt,
  horizonRadiusAt,
  horizonRevealAt,
  horizonShownAt,
  horizonSpinAt,
} from './crossing.ts';

/**
 * Inside the horizon (shaders/horizon.ts): the universe left behind squeezed into one shrinking
 * bright circle, the disc's gas spiralling past. A sky pass at the far plane, opaque (the void is
 * black), in the slot the hole's pass leaves. It reads the same baked Milky Way as the hole
 * (bakeSky is cached per size), so it adds no texture. Every value is a pure function of t; the
 * clock only moves the gas along its streams.
 */
const SKY_ROT = new THREE.Matrix3().setFromMatrix4(
  new THREE.Matrix4().makeRotationFromQuaternion(TRAVEL_SKY.clone().invert()),
);

interface Props {
  readonly id: string;
  readonly frame: JourneyFrame;
}

export function Horizon({ id, frame }: Props) {
  const gl = useThree((s) => s.gl);
  const balanced = useJourneyStore((s) => s.tier === 'balanced');
  const sky = useMemo(() => bakeSky(gl, balanced ? 4096 : 2048), [gl, balanced]);
  const material = useMemo(() => {
    const m = createHorizonMaterial(!balanced, sky);
    m.uniforms['uOut']!.value.copy(HORIZON_OUT);
    m.uniforms['uSide']!.value.copy(HORIZON_SIDE);
    m.uniforms['uSkyRot']!.value.copy(SKY_ROT);
    return m;
  }, [balanced, sky]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useDisposeOnUnmount(material, geometry);
  const mesh = useRef<THREE.Mesh>(null);

  useFrame(({ camera, clock }) => {
    const m = mesh.current;
    if (!m) return;
    const t = frame.t;
    m.visible = frame.id === id && horizonShownAt(t);
    if (!m.visible) return;
    const u = material.uniforms;
    u['uRadius']!.value = horizonRadiusAt(t);
    u['uBoost']!.value = horizonBoostAt(t);
    u['uGas']!.value = horizonGasAt(t);
    u['uReveal']!.value = horizonRevealAt(t);
    u['uSpin']!.value = horizonSpinAt(t);
    u['uTime']!.value = clock.elapsedTime;
    camera.updateMatrixWorld();
    u['uInvProj']!.value.copy(camera.projectionMatrixInverse);
    u['uCamWorld']!.value.copy(camera.matrixWorld);
  });

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      renderOrder={-5}
      frustumCulled={false}
      visible={false}
    />
  );
}
