import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createOutpostScreenMaterial } from '../../shaders/outpostScreen.ts';
import type { ChapterSceneProps } from '../contract.ts';
import { craftFromShip } from '../space/craft.ts';
import type { CraftStop } from '../space/craft.ts';
import { ATLAS, OUTPOSTS, SCREEN, hologram, screenOpen } from './outposts.ts';

export const OUTPOST_ATLAS = '/assets/projects/outposts.ktx2';

/** Drawn while its craft is between this far ahead of and behind the ship (TourCraft's window). */
const AHEAD = 1200;
const BEHIND = 400;

/** One site's page: a 16:9 pane at the origin facing +z (scaled and placed per frame). */
function pane(i: number): THREE.BufferGeometry {
  const [cw, ch] = ATLAS.cell;
  const aw = cw * ATLAS.columns;
  const ah = ch * ATLAS.rows;
  const rect = [((i % 2) * cw) / aw, (Math.floor(i / 2) * ch) / ah, cw / aw, ch / ah];
  const hw = SCREEN.width / 2;
  const hh = SCREEN.height / 2;
  const g = new THREE.BufferGeometry();
  // bottom left, bottom right, top right, top left
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0], 3),
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute(
    'aRect',
    new THREE.Float32BufferAttribute([...rect, ...rect, ...rect, ...rect], 4),
  );
  g.setAttribute(
    'aPane',
    new THREE.Float32BufferAttribute(
      Array.from({ length: 4 }, () => [SCREEN.width, SCREEN.height, 0]).flat(),
      3,
    ),
  );
  g.setAttribute('aIndex', new THREE.Float32BufferAttribute([i, i, i, i], 1));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}

const shipAt = new THREE.Vector3();
const at = new THREE.Vector3();
const face = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

/**
 * The Spotmies sites on SC07's legs (outposts.ts): each site's home page as a hologram riding beside
 * its craft, turned to the camera and upright; the card beside it is DOM (overlays.tsx). The pane
 * unfolds from scroll as the ship slows beside the craft; its float, scan lines and shimmer are
 * ambient.
 */
export function Outposts({
  id,
  frame,
  stops,
  ship,
}: ChapterSceneProps & {
  readonly stops: readonly CraftStop[];
  /** Writes the ship's local position into `out`; returns its tour distance. */
  readonly ship: (out: THREE.Vector3) => number;
}) {
  const gl = useThree((st) => st.gl);
  const low = useJourneyStore((st) => st.tier !== 'balanced');
  const map = useLoader(getKTX2Loader(gl), OUTPOST_ATLAS);
  useLayoutEffect(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }, [map]);
  const material = useMemo(() => createOutpostScreenMaterial(map, low), [map, low]);
  const panes = useMemo(() => OUTPOSTS.map((_, i) => pane(i)), []);
  useDisposeOnUnmount(material, ...panes);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  const placed = useMemo(
    () =>
      OUTPOSTS.map((o) => {
        const stop = stops[o.craftStop];
        return stop ? { craft: stop.craft[0], ...hologram(stop) } : undefined;
      }),
    [stops],
  );

  useFrame(({ clock, camera }) => {
    const u = material.uniforms;
    if (u['uTime']) u['uTime'].value = clock.elapsedTime;
    if (frame.id !== id) return;
    const open = u['uOpen']?.value as number[] | undefined;
    const s = ship(shipAt);
    OUTPOSTS.forEach((_, i) => {
      const mesh = meshes.current[i];
      const p = placed[i];
      if (!mesh || !p?.craft) return;
      if (open) open[i] = screenOpen(i, frame.t);
      craftFromShip(p.craft, s, at);
      mesh.visible = (open?.[i] ?? 0) > 0 && at.z > -AHEAD && at.z < BEHIND;
      if (!mesh.visible) return;
      mesh.position.set(at.x + p.offset[0], at.y + p.offset[1], at.z + p.offset[2]).add(shipAt);
      mesh.scale.setScalar(p.width / SCREEN.width);
      // turned to the camera, kept upright
      face.subVectors(camera.position, mesh.position);
      face.y = 0;
      mesh.quaternion.setFromUnitVectors(Z, face.normalize());
    });
  });

  return (
    <group>
      {panes.map((g, i) => (
        <mesh
          key={OUTPOSTS[i]!.site}
          ref={(m) => {
            meshes.current[i] = m;
          }}
          geometry={g}
          material={material}
          renderOrder={2}
          frustumCulled={false}
          visible={false}
        />
      ))}
    </group>
  );
}
