import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Draws its static children as one mesh per material: furniture built from many small boxes costs a
 * draw call each (the cockpit's couches and the lift's frame took it past the 150 budget). The
 * children stay as written, hidden; nothing inside may move after mounting. Shadows are not cast.
 */
export function MergedStatic({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert();
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const originals: THREE.Mesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      g.applyMatrix4(toRoot.clone().multiply(mesh.matrixWorld));
      const list = parts.get(mesh.material);
      if (list) list.push(g);
      else parts.set(mesh.material, [g]);
      originals.push(mesh);
    });
    const merged: THREE.Mesh[] = [];
    for (const [material, list] of parts) {
      const geometry = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!geometry) continue;
      merged.push(new THREE.Mesh(geometry, material));
    }
    // all or nothing: a failed merge leaves the originals on screen
    if (merged.length !== parts.size) {
      for (const m of merged) m.geometry.dispose();
      return;
    }
    for (const mesh of originals) mesh.visible = false;
    root.add(...merged);
    return () => {
      for (const m of merged) {
        root.remove(m);
        m.geometry.dispose();
      }
      for (const mesh of originals) mesh.visible = true;
    };
  }, []);
  return <group ref={ref}>{children}</group>;
}
