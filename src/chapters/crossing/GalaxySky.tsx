import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createGalaxyMaterial } from '../../shaders/galaxy.ts';
import type { JourneyFrame } from '../contract.ts';
import { GALAXY_DIR, GALAXY_DIST, GALAXY_N } from './crossing.ts';

/**
 * The galaxy seen whole after the black hole (shaders/galaxy.ts), a sky object: one full-screen
 * pass at the far plane, after the deep sky, before the star points. Its strength is a pure
 * function of the chapter's t; it has no motion of its own.
 */
const E1 = new THREE.Vector3(1, 0, 0).addScaledVector(GALAXY_N, -GALAXY_N.x).normalize();

interface Props {
  readonly id: string;
  readonly frame: JourneyFrame;
  readonly fadeAt: (t: number) => number;
}

export function GalaxySky({ id, frame, fadeAt }: Props) {
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const material = useMemo(() => {
    const m = createGalaxyMaterial(low);
    m.uniforms['uDir']!.value.copy(GALAXY_DIR);
    m.uniforms['uN']!.value.copy(GALAXY_N);
    m.uniforms['uE1']!.value.copy(E1);
    m.uniforms['uDist']!.value = GALAXY_DIST;
    return m;
  }, [low]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useDisposeOnUnmount(material, geometry);
  const mesh = useRef<THREE.Mesh>(null);

  useFrame(({ camera }) => {
    const m = mesh.current;
    if (!m) return;
    const fade = frame.id === id ? fadeAt(frame.t) : 0;
    m.visible = fade > 0.001;
    if (!m.visible) return;
    const u = material.uniforms;
    u['uFade']!.value = fade;
    camera.updateMatrixWorld();
    u['uInvProj']!.value.copy(camera.projectionMatrixInverse);
    u['uCamWorld']!.value.copy(camera.matrixWorld);
  });

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      renderOrder={-6}
      frustumCulled={false}
      visible={false}
    />
  );
}
