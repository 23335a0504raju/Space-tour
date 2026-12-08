import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getKTX2Loader } from '../../engine/assets/loaders.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';
import { createOutpostScreenMaterial } from '../../shaders/outpostScreen.ts';
import type { ChapterSceneProps } from '../contract.ts';
import { useUnitGeometry } from '../nasa/NasaModel.tsx';
import { createRockMaterial } from './Belt.tsx';
import { ATLAS, OUTPOSTS, SCREEN, screenOpen } from './outposts.ts';

export const OUTPOST_ATLAS = '/assets/projects/outposts.ktx2';
// lumpy, with a few real craters (forty made it a sponge of rings up close)
const SHAPE = { roughen: 0.24, craters: 9, seed: 53 };

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The holograms' geometry: a page and a beam for each outpost, in the chapter's frame. */
function buildScreens(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const rects: number[] = [];
  const panes: number[] = [];
  const index: number[] = [];
  const ids: number[] = [];
  const [cw, ch] = ATLAS.cell;
  const aw = cw * ATLAS.columns;
  const ah = ch * ATLAS.rows;
  OUTPOSTS.forEach((o, i) => {
    q.fromArray(o.screen.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const centre = new THREE.Vector3(...o.screen.centre);
    const rect = [((i % 2) * cw) / aw, (Math.floor(i / 2) * ch) / ah, cw / aw, ch / ah];
    const quad = (corners: THREE.Vector3[], kind: number) => {
      const base = positions.length / 3;
      corners.forEach((c, k) => {
        positions.push(c.x, c.y, c.z);
        uvs.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
        rects.push(...rect);
        panes.push(SCREEN.width, SCREEN.height, kind);
        ids.push(i);
      });
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const hw = SCREEN.width / 2;
    const hh = SCREEN.height / 2;
    const at = (x: number, y: number) =>
      centre.clone().addScaledVector(right, x).addScaledVector(UP, y);
    // corners: bottom left, bottom right, top right, top left
    quad([at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)], 0);
    const head = new THREE.Vector3(...o.mast.head);
    const foot = at(0, -hh);
    quad(
      [
        head.clone().addScaledVector(right, -0.5),
        head.clone().addScaledVector(right, 0.5),
        foot.clone().addScaledVector(right, hw * 0.95),
        foot.clone().addScaledVector(right, -hw * 0.95),
      ],
      1,
    );
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aRect', new THREE.Float32BufferAttribute(rects, 4));
  g.setAttribute('aPane', new THREE.Float32BufferAttribute(panes, 3));
  g.setAttribute('aIndex', new THREE.Float32BufferAttribute(ids, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/**
 * SC07's survey outposts (outposts.ts): six asteroids in the belt, each with a projector mast and a
 * beacon, throwing one Spotmies site's home page up as a hologram. The camera visits them in turn;
 * the card beside each is DOM (overlays.tsx). Holograms open from scroll; the float, the beam's
 * shimmer and the beacons' slow pulse are ambient.
 */
export function Outposts({ id, frame }: ChapterSceneProps) {
  const gl = useThree((st) => st.gl);
  const low = useJourneyStore((st) => st.tier !== 'balanced');
  const map = useLoader(getKTX2Loader(gl), OUTPOST_ATLAS);
  useLayoutEffect(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }, [map]);
  const rockGeo = useUnitGeometry(low ? 'bennuMid' : 'bennu', SHAPE);
  const rockMat = useMemo(() => createRockMaterial(low), [low]);
  const screenGeo = useMemo(() => buildScreens(), []);
  const screenMat = useMemo(() => createOutpostScreenMaterial(map, low), [map, low]);
  const mastGeo = useMemo(() => new THREE.CylinderGeometry(0.13, 0.26, 1, 10), []);
  const headGeo = useMemo(() => new THREE.CylinderGeometry(0.42, 0.26, 0.32, 12), []);
  const beaconGeo = useMemo(() => new THREE.SphereGeometry(0.11, 10, 8), []);
  const metal = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#8d939c', metalness: 0.6, roughness: 0.4 }),
    [],
  );
  const beaconMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.35) }),
    [],
  );
  useDisposeOnUnmount(rockMat, screenGeo, screenMat, mastGeo, headGeo, beaconGeo, metal, beaconMat);

  const rocks = useRef<THREE.InstancedMesh>(null);
  const masts = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const beacons = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const colour = new THREE.Color();
    OUTPOSTS.forEach((o, i) => {
      const r = o.rock.radius;
      // turned first, then squashed in world axes, so its flat top stays up under the mast
      m.makeRotationFromEuler(new THREE.Euler(i * 1.3, i * 2.1, i * 0.7));
      s.fromArray(o.rock.shape).multiplyScalar(r);
      m.premultiply(new THREE.Matrix4().makeScale(s.x, s.y, s.z));
      m.setPosition(v.fromArray(o.rock.centre));
      rocks.current?.setMatrixAt(i, m);
      rocks.current?.setColorAt(i, colour.set(i % 2 ? '#7c766e' : '#857e75'));
      // the mast stands from the foot to the head
      v.fromArray(o.mast.foot);
      w.fromArray(o.mast.head);
      const len = v.distanceTo(w);
      masts.current?.setMatrixAt(
        i,
        m.compose(v.clone().lerp(w, 0.5), q.identity(), s.set(1, len, 1)),
      );
      heads.current?.setMatrixAt(i, m.compose(w, q.identity(), s.set(1, 1, 1)));
      // the beacon: a small light on a short arm beside the head
      beacons.current?.setMatrixAt(
        i,
        m.compose(w.clone().add(v.set(0.55, -0.15, 0)), q.identity(), s.set(1, 1, 1)),
      );
    });
    for (const mesh of [rocks.current, masts.current, heads.current, beacons.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [rockGeo]);

  useFrame(({ clock }) => {
    const u = screenMat.uniforms;
    if (u['uTime']) u['uTime'].value = clock.elapsedTime;
    // the beacons breathe (well under one pulse a second)
    beaconMat.color
      .setRGB(2.4, 1.3, 0.35)
      .multiplyScalar(0.55 + 0.45 * Math.sin(clock.elapsedTime * 2.2) ** 2);
    if (frame.id !== id) return;
    const open = u['uOpen']?.value as number[] | undefined;
    if (open) for (let i = 0; i < OUTPOSTS.length; i += 1) open[i] = screenOpen(i, frame.t);
  });

  const n = OUTPOSTS.length;
  return (
    <group>
      <instancedMesh ref={rocks} args={[rockGeo, rockMat, n]} />
      <instancedMesh ref={masts} args={[mastGeo, metal, n]} />
      <instancedMesh ref={heads} args={[headGeo, metal, n]} />
      <instancedMesh ref={beacons} args={[beaconGeo, beaconMat, n]} />
      <mesh geometry={screenGeo} material={screenMat} renderOrder={2} frustumCulled={false} />
    </group>
  );
}
