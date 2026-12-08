import { useMemo } from 'react';
import * as THREE from 'three';
import { MergedStatic } from '../../engine/MergedStatic.tsx';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useCabinSurface } from '../room/surfaces.ts';
import { HULL, hullArc } from './hullShape.ts';

/**
 * The cockpit's pressure hull: a plated barrel vault from deck to ceiling, structural ribs with
 * light channels, two light rails along the roof and the plated deck.
 */
export function Hull() {
  const wall = useCabinSurface('wall', [7, 3], THREE.BackSide);
  const deck = useCabinSurface('floor', [4, 4]);
  const parts = useMemo(() => {
    const { start, length } = hullArc();
    // CylinderGeometry measures its angle from +z, which the mesh's turn about x points down
    const shell = new THREE.CylinderGeometry(
      HULL.radius,
      HULL.radius,
      HULL.length,
      48,
      1,
      true,
      Math.PI - length / 2,
      length,
    );
    // a torus arc starts on +x and turns toward +y
    const arc = (radius: number, tube: number) => {
      const g = new THREE.TorusGeometry(radius, tube, 8, 64, length);
      g.rotateZ(start);
      return g;
    };
    return {
      shell,
      rib: arc(HULL.radius - 0.035, 0.05),
      ribLight: arc(HULL.radius - 0.09, 0.007),
      rail: new THREE.BoxGeometry(0.1, 0.045, HULL.length),
      railLight: new THREE.BoxGeometry(0.022, 0.012, HULL.length),
      frame: new THREE.MeshStandardMaterial({
        color: '#20242d',
        roughness: 0.35,
        metalness: 0.75,
      }),
      cool: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#4fd8ff').multiplyScalar(0.8),
        toneMapped: false,
      }),
      warm: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffd9ae').multiplyScalar(1.3),
        toneMapped: false,
      }),
    };
  }, []);
  useDisposeOnUnmount(...Object.values(parts));

  return (
    <group>
      <mesh
        position={[0, HULL.axis, HULL.z]}
        rotation={[Math.PI / 2, 0, 0]}
        geometry={parts.shell}
        material={wall}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, HULL.z]} material={deck} receiveShadow>
        <planeGeometry args={[3.6, HULL.length]} />
      </mesh>
      <MergedStatic>
        {HULL.ribs.map((z) => (
          <group key={z} position={[0, HULL.axis, z]}>
            <mesh geometry={parts.rib} material={parts.frame} />
            <mesh geometry={parts.ribLight} material={parts.cool} />
          </group>
        ))}
        {HULL.rails.map((a) => {
          const r = HULL.radius - 0.04;
          return (
            <group
              key={a}
              position={[r * Math.cos(a), HULL.axis + r * Math.sin(a), HULL.z]}
              rotation={[0, 0, a + Math.PI / 2]}
            >
              <mesh geometry={parts.rail} material={parts.frame} />
              <mesh geometry={parts.railLight} position={[0, 0.026, 0]} material={parts.warm} />
            </group>
          );
        })}
      </MergedStatic>
    </group>
  );
}
