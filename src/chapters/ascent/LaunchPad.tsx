import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { OUTER, PIT } from './padMaps.ts';
import { usePadMaps } from './padTextures.ts';

export { PIT };

/** The deck's top (m): just above the ground plane. */
const DECK_Y = 0.62;
const RIBS = 48;

/** Ribs up the pit wall and the two light bands: one geometry each. */
function wallGeometry() {
  const height = DECK_Y - PIT.floorY;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < RIBS; i += 1) {
    const a = (i / RIBS) * Math.PI * 2;
    const b = new THREE.BoxGeometry(0.7, height, 0.9);
    b.rotateY(-a + Math.PI / 2);
    b.translate(
      Math.cos(a) * (PIT.radius - 0.4),
      PIT.floorY + height / 2,
      Math.sin(a) * (PIT.radius - 0.4),
    );
    parts.push(b);
  }
  // the coping: a steel lip round the opening
  const lip = new THREE.CylinderGeometry(PIT.radius + 0.1, PIT.radius + 0.1, 0.5, 96, 1, true);
  lip.translate(0, DECK_Y - 0.15, 0);
  parts.push(lip);
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  for (const p of parts) p.dispose();
  return merged;
}

function bandGeometry() {
  const parts = [-2.2, -7.4].map((y) => {
    const t = new THREE.TorusGeometry(PIT.radius - 0.9, 0.07, 6, 128);
    t.rotateX(Math.PI / 2);
    t.translate(0, y, 0);
    return t;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Guide lights around the pit opening: alternating white and cyan, one draw call. */
const RIM_LIGHTS = 72;
function RimLights() {
  const geometry = useMemo(() => new THREE.BoxGeometry(0.7, 0.22, 0.7), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useDisposeOnUnmount(geometry, material);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const mx = new THREE.Matrix4();
    const white = new THREE.Color(2.2, 2.3, 2.5);
    const cyan = new THREE.Color(0.5, 1.9, 2.4);
    for (let i = 0; i < RIM_LIGHTS; i += 1) {
      const a = (i / RIM_LIGHTS) * Math.PI * 2;
      mx.makeRotationY(-a).setPosition(
        Math.cos(a) * (PIT.radius + 0.6),
        0.75,
        Math.sin(a) * (PIT.radius + 0.6),
      );
      m.setMatrixAt(i, mx);
      m.setColorAt(i, i % 3 === 0 ? cyan : white);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, []);
  return <instancedMesh ref={ref} args={[geometry, material, RIM_LIGHTS]} />;
}

/**
 * The SC05 launch pad, built here (Raju, 2026-12-08: "change the structure"; the downloaded
 * hangar's splayed blast fins read as broken glass). A modern pad: a plated apron round the launch
 * pit with a hazard band and an inlaid light line, a ribbed pit wall with two light bands, and a
 * grated pit floor with crossed flame trenches and a blast deflector under the ship. The pit keeps
 * its old size, so the cradles, tower, smoke and the ship's mount (Ascent.tsx) are unchanged.
 * The cockpit's windscreen view (SC04) shows the same pad.
 */
export function LaunchPad() {
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  // painted in a worker and shared by both pads (padTextures.ts)
  const maps = usePadMaps(low);
  const apronMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: maps.apron,
        emissiveMap: maps.glow,
        emissive: new THREE.Color(1.6, 1.6, 1.6),
        roughness: 0.7,
        metalness: 0.3,
      }),
    [maps],
  );
  const floorMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: maps.floor, roughness: 0.75, metalness: 0.4 }),
    [maps],
  );
  const steel = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#3a3f47', roughness: 0.45, metalness: 0.7 }),
    [],
  );
  const bandMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.6, 2.2), toneMapped: false }),
    [],
  );
  const wall = useMemo(() => wallGeometry(), []);
  const bands = useMemo(() => bandGeometry(), []);
  const deflector = useMemo(() => new THREE.CylinderGeometry(0.8, 8, 3.2, 48, 1), []);
  useDisposeOnUnmount(apronMat, floorMat, steel, bandMat, wall, bands, deflector);
  return (
    <>
      {/* deck floodlights */}
      <pointLight
        position={[-48, 30, 62]}
        color="#bcd0ff"
        intensity={52000}
        distance={240}
        decay={2}
      />
      <pointLight
        position={[48, 30, 62]}
        color="#ffd9a8"
        intensity={40000}
        distance={240}
        decay={2}
      />
      <RimLights />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, DECK_Y, 0]} material={apronMat}>
        <ringGeometry args={[PIT.radius, OUTER, 128, 1]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, PIT.floorY, 0]} material={floorMat}>
        <circleGeometry args={[PIT.radius, 96]} />
      </mesh>
      <mesh geometry={wall} material={steel} />
      <mesh geometry={bands} material={bandMat} />
      {/* the blast deflector under the engines' centre line */}
      <mesh geometry={deflector} material={steel} position={[0, PIT.floorY + 1.6, 0]} />
    </>
  );
}
