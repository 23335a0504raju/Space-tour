import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createShotState } from '../../engine/camera/shots.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import type { ChapterSceneProps } from '../contract.ts';
import { useUnitGeometry } from '../nasa/NasaModel.tsx';
import { createRockMaterial } from './Belt.tsx';
import { fleetIn, fleetOut, outboundShot, ROCK_ANCHOR } from './outbound.ts';

/** One asteroid for each card of the Spotmies sites (WorkFleet.tsx). */
const COUNT = 6;
const SHAPE = { roughen: 0.07, craters: 16, seed: 41 };
/** Metres ahead of the camera while they hold: in front of the ship. */
const DEPTH = 14;
const GREY = ['#a39f97', '#8e8a83', '#b0aca4'] as const;

const shot = createShotState();
const eye = new THREE.PerspectiveCamera();
const forward = new THREE.Vector3();
const ray = new THREE.Vector3();
const spin = new THREE.Matrix4();
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * The rocks the cards stand on. Each is placed so that from the camera it sits in the empty box
 * under its card, whatever the window's shape. Arrival and departure follow the scroll; only the
 * slow turn is ambient.
 */
export function FleetRocks({ id, frame }: ChapterSceneProps) {
  // Low tier: the lighter shape model (triangle budget 200k)
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const geometry = useUnitGeometry(low ? 'bennuMid' : 'bennu', SHAPE);
  // one crater octave: these fill more of the screen than the belt's rocks, and the fine second
  // octave broke up into speckle that close
  const material = useMemo(() => createRockMaterial(true), []);
  useDisposeOnUnmount(material);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const anchors = useRef<HTMLElement[]>([]);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const colour = new THREE.Color();
    for (let i = 0; i < COUNT; i += 1) m.setColorAt(i, colour.set(GREY[i % GREY.length]!));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);

  useFrame(({ clock, camera, size }) => {
    const m = mesh.current;
    if (!m || frame.id !== id) return;
    const arrive = fleetIn(frame.localT);
    const leave = fleetOut(frame.localT);
    m.visible = arrive > 0.001 && leave < 0.999;
    if (!m.visible) return;
    if (!anchors.current[0]?.isConnected)
      anchors.current = Array.from(document.querySelectorAll<HTMLElement>(`[${ROCK_ANCHOR}]`));

    // this frame's camera, from the same shot the Director uses (no one-frame lag)
    outboundShot(frame.t, shot);
    eye.position.copy(shot.position);
    eye.lookAt(shot.target);
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    eye.getWorldDirection(forward);
    // metres per screen pixel at the holding depth
    const perPx = (2 * DEPTH) / (camera.projectionMatrix.elements[5]! * size.height);
    const time = clock.elapsedTime;

    for (let i = 0; i < COUNT; i += 1) {
      const box = anchors.current[i]?.getBoundingClientRect();
      if (!box || box.width < 8) {
        m.setMatrixAt(i, matrix.makeScale(0, 0, 0));
        continue;
      }
      // they arrive one after another from far ahead, and sweep out past the edges
      const a = clamp01(arrive * 1.5 - i * 0.1);
      const out = 1 + leave * 2.2;
      const nx = (((box.left + box.width / 2) / size.width) * 2 - 1) * out;
      const ny = -(((box.top + box.height / 2) / size.height) * 2 - 1) * out;
      ray.set(nx, ny, 0.5).unproject(eye).sub(eye.position).normalize();
      const depth = DEPTH * (1 + 5 * (1 - a) ** 2) * (1 - 0.4 * leave);
      position.copy(eye.position).addScaledVector(ray, depth / ray.dot(forward));
      // a footing for the card, its top tucked under the card's lower edge
      const wide = box.width * 0.37 * perPx;
      scale.set(wide, box.height * 0.95 * perPx, wide * 0.8);
      matrix.compose(position, eye.quaternion, scale);
      // turning inside the stretch keeps the silhouette wide
      matrix.multiply(spin.makeRotationY(i * 1.9 + time * (i % 2 ? 0.07 : -0.06)));
      m.setMatrixAt(i, matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, COUNT]}
      frustumCulled={false}
      visible={false}
    />
  );
}
