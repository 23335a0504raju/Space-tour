import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createGargantuaMaterial } from '../../shaders/gargantua.ts';
import { bakeSky } from '../space/DeepSky.tsx';
import { TRAVEL_SKY } from '../space/skyFrame.ts';
import type { JourneyFrame } from '../contract.ts';
import { HOLE_DIR, HOLE_E1, HOLE_N } from './crossing.ts';

/**
 * The ray-traced black hole (shaders/gargantua.ts) as a sky object: one full-screen pass at the far
 * plane, drawn after the deep sky and before the star points and everything transparent. Every
 * value comes from the chapter's t (dist, open, fade), so it is reversible; the disc's turning is
 * the only clock-driven motion.
 */
const SKY_ROT = new THREE.Matrix3().setFromMatrix4(
  new THREE.Matrix4().makeRotationFromQuaternion(TRAVEL_SKY.clone().invert()),
);

interface Props {
  readonly id: string;
  readonly frame: JourneyFrame;
  /** Camera distance from the hole's centre (horizon radii) at chapter time t. */
  readonly distAt: (t: number) => number;
  readonly openAt: (t: number) => number;
  /** 0..1: how much of the pass is drawn (0 hides it). */
  readonly fadeAt: (t: number) => number;
  /**
   * The camera's position in the hole's frame (Rs) at t, when it leaves the line to the hole (the
   * skim over the disc); otherwise it is on that line at distAt(t).
   */
  readonly posAt?: (t: number, out: THREE.Vector3) => void;
  /** 0..1 the disc's fine turbulence (close shots only). */
  readonly detailAt?: (t: number) => number;
  /** 0..1 whether the sky round the hole is bent and drawn (0 over a painted sky). */
  readonly lensSkyAt?: (t: number) => number;
}
const ONE = () => 1;

const ZERO = () => 0;

export function Gargantua({
  id,
  frame,
  distAt,
  openAt,
  fadeAt,
  posAt,
  detailAt = ZERO,
  lensSkyAt = ONE,
}: Props) {
  const gl = useThree((s) => s.gl);
  const balanced = useJourneyStore((s) => s.tier === 'balanced');
  const sky = useMemo(() => bakeSky(gl, balanced ? 4096 : 2048), [gl, balanced]);
  const material = useMemo(() => {
    const m = createGargantuaMaterial(!balanced, sky);
    m.uniforms['uN']!.value.copy(HOLE_N);
    m.uniforms['uE1']!.value.copy(HOLE_E1);
    m.uniforms['uSkyRot']!.value.copy(SKY_ROT);
    return m;
  }, [balanced, sky]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useDisposeOnUnmount(material, geometry);
  const mesh = useRef<THREE.Mesh>(null);

  useFrame(({ camera, clock }) => {
    const m = mesh.current;
    if (!m) return;
    const mine = frame.id === id;
    const fade = mine ? fadeAt(frame.t) : 0;
    m.visible = fade > 0.001;
    if (!m.visible) return;
    const u = material.uniforms;
    const pos = u['uCamPos']!.value as THREE.Vector3;
    if (posAt) posAt(frame.t, pos);
    else pos.copy(HOLE_DIR).multiplyScalar(-distAt(frame.t));
    u['uDetail']!.value = detailAt(frame.t);
    u['uLensSky']!.value = lensSkyAt(frame.t);
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
    u['uPix']!.value = (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, gl.domElement.height);
    u['uOpen']!.value = openAt(frame.t);
    u['uFade']!.value = fade;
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
