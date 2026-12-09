import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { createFallMaterial } from '../../shaders/crossing.ts';
import type { JourneyFrame } from '../contract.ts';

/**
 * The fall inside the hole (createFallMaterial), shared by SC10 (out to the galaxy) and SC12 (home
 * to Earth): a full-screen pass, so nothing is faceted. Drawn after the star points (renderOrder 1:
 * the void hides them, the opening shows them); the void sits at the depth of the tunnel wall, so
 * the ship stays in front and what lies beyond the mouth shows only through the opening.
 */
interface Props {
  readonly id: string;
  readonly frame: JourneyFrame;
  /** The tunnel along -z (world). */
  readonly tunnel: { readonly start: number; readonly end: number; readonly radius: number };
  /** Whether the pass is drawn at chapter time t. */
  readonly shownAt: (t: number) => boolean;
  /** 0..1 the void's light and the opening, after the black of the horizon. */
  readonly revealAt: (t: number) => number;
}

export function Fall({ id, frame, tunnel, shownAt, revealAt }: Props) {
  const material = useMemo(() => {
    const m = createFallMaterial();
    m.uniforms['uStartZ']!.value = tunnel.start;
    m.uniforms['uEndZ']!.value = tunnel.end;
    m.uniforms['uRadius']!.value = tunnel.radius;
    return m;
  }, [tunnel]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useDisposeOnUnmount(material, geometry);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera, clock }) => {
    const m = mesh.current;
    if (!m) return;
    const shown = frame.id === id && shownAt(frame.t);
    m.visible = shown;
    if (!shown) return;
    const u = material.uniforms;
    u['uTime']!.value = clock.elapsedTime;
    u['uReveal']!.value = revealAt(frame.t);
    camera.updateMatrixWorld();
    u['uInvProj']!.value.copy(camera.projectionMatrixInverse);
    u['uProj']!.value.copy(camera.projectionMatrix);
    u['uCamWorld']!.value.copy(camera.matrixWorld);
    u['uCamPos']!.value.copy(camera.position);
  });
  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      renderOrder={1}
      frustumCulled={false}
      visible={false}
    />
  );
}
