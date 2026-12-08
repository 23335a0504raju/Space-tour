import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NasaCraft } from '../nasa/NasaModel.tsx';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { createOrbitGeometry, createOrbitMaterial, orbitMatrix } from '../../shaders/orbitLine.ts';
import { ORBIT, craftFromShip } from './craft.ts';
import type { Craft, CraftStop } from './craft.ts';
import { bodyFromShip } from './tour.ts';

/**
 * The spacecraft on the tour's legs (craft.ts): each placed from the ship's tour distance, so it
 * drifts past at the ship's own speed and runs back exactly when scrolling back. Drawn only while it
 * is near (from 1.2 km ahead to 0.4 km behind the ship), so at most a stop's one or two craft cost
 * draw calls. The slow turn is ambient (clock time) and changes nothing in the story.
 * Each craft has its orbit: a one-pixel ring round its host body through the craft (orbitLine.ts),
 * shown with it.
 */

/** Drawn while the craft is between this far ahead of and this far behind the ship (local units). */
const AHEAD = 1200;
const BEHIND = 400;

const shipAt = new THREE.Vector3();
const rel = new THREE.Vector3();
const host = new THREE.Vector3();
function CraftBody({
  craft,
  ship,
  active,
  orbit,
}: {
  readonly craft: Craft;
  readonly ship: (out: THREE.Vector3) => number;
  readonly active: () => boolean;
  readonly orbit: THREE.Line;
}) {
  const root = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = root.current;
    if (!g || !active()) return;
    const s = ship(shipAt);
    craftFromShip(craft, s, rel);
    g.visible = rel.z > -AHEAD && rel.z < BEHIND;
    orbit.visible = g.visible;
    if (!g.visible) return;
    g.position.copy(rel).add(shipAt);
    if (spin.current) spin.current.rotation.y = craft.spin * clock.elapsedTime;
    const o = ORBIT[craft.model];
    bodyFromShip(o.host, s, host).add(shipAt);
    orbitMatrix(host, g.position, o.tilt, orbit.matrix);
    orbit.matrixWorldNeedsUpdate = true;
  });
  return (
    <>
      <group ref={root} visible={false}>
        <group rotation={[...craft.rotation]}>
          <group ref={spin}>
            <NasaCraft model={craft.model} size={craft.size} doubleSide />
          </group>
        </group>
      </group>
      <primitive object={orbit} />
    </>
  );
}

export function TourCraft({
  stops,
  ship,
  active,
}: {
  readonly stops: readonly CraftStop[];
  /** Writes the ship's local position into `out`; returns its tour distance. */
  readonly ship: (out: THREE.Vector3) => number;
  /** Only the active chapter moves its craft. */
  readonly active: () => boolean;
}) {
  // one ring per craft, sharing one geometry and one material
  const orbits = useMemo(() => {
    const geometry = createOrbitGeometry();
    const material = createOrbitMaterial();
    const lines = stops.flatMap((stop) =>
      stop.craft.map(() => {
        const line = new THREE.Line(geometry, material);
        line.matrixAutoUpdate = false;
        line.frustumCulled = false;
        line.visible = false;
        line.renderOrder = -1;
        return line;
      }),
    );
    return { geometry, material, lines };
  }, [stops]);
  useDisposeOnUnmount(orbits.geometry, orbits.material);
  let k = 0;
  return (
    <group>
      {stops.flatMap((stop) =>
        stop.craft.map((c) => (
          <CraftBody
            key={`${stop.name}-${c.model}`}
            craft={c}
            ship={ship}
            active={active}
            orbit={orbits.lines[k++]!}
          />
        )),
      )}
    </group>
  );
}
