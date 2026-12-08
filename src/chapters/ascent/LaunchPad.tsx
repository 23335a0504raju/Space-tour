import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { textureContext } from '../../engine/assets/canvas2d.ts';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { useJourneyStore } from '../../engine/store.ts';

/**
 * The SC05 launch pad, built here (Raju, 2026-12-08: "change the structure"; the downloaded
 * hangar's splayed blast fins read as broken glass). A modern pad: a plated apron round the launch
 * pit with a hazard band and an inlaid light line, a ribbed pit wall with two light bands, and a
 * grated pit floor with crossed flame trenches and a blast deflector under the ship. The pit keeps
 * its old size, so the cradles, tower, smoke and the ship's mount (Ascent.tsx) are unchanged.
 * The cockpit's windscreen view (SC04) shows the same pad.
 */
export const PIT = {
  /** pit floor (m): the cradles and the tower's pedestal stand on it */
  floorY: -10.4,
  /** pit opening (m): wider than the 60 m hull */
  radius: 31.9,
} as const;
/** The deck's top (m): just above the ground plane. */
const DECK_Y = 0.62;
/** Width of the plated apron round the pit (m). */
const APRON = 16;
const OUTER = PIT.radius + APRON;
const RIBS = 48;

/** A disc-shaped canvas: draws are in metres from the pad's centre (the ring's planar uvs). */
function discCanvas(size: number, radius: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = textureContext(canvas);
  if (g) {
    g.translate(size / 2, size / 2);
    g.scale(size / (2 * radius), size / (2 * radius));
    draw(g);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}

const ring = (g: CanvasRenderingContext2D, r: number, width: number, style: string) => {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
};

/** The apron: graphite plates, seams, a hazard band at the edge, chevrons on the four axes. */
function apronMaps(size: number) {
  const R = PIT.radius;
  const colour = discCanvas(size, OUTER, (g) => {
    g.fillStyle = '#1b1e23';
    g.beginPath();
    g.arc(0, 0, OUTER, 0, Math.PI * 2);
    g.fill();
    // plates: a slightly different tone each, in rings of 4 m and 7.5° sectors
    for (let r = R; r < OUTER; r += 4)
      for (let k = 0; k < 48; k += 1) {
        const tone = 24 + ((k * 7 + Math.round(r) * 3) % 8);
        g.fillStyle = `rgb(${tone} ${tone + 2} ${tone + 6})`;
        g.beginPath();
        g.arc(0, 0, r + 4, (k / 48) * Math.PI * 2, ((k + 1) / 48) * Math.PI * 2);
        g.arc(0, 0, r, ((k + 1) / 48) * Math.PI * 2, (k / 48) * Math.PI * 2, true);
        g.fill();
      }
    // seams
    g.strokeStyle = '#121418';
    g.lineWidth = 0.09;
    for (let k = 0; k < 48; k += 1) {
      const a = (k / 48) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * R, Math.sin(a) * R);
      g.lineTo(Math.cos(a) * OUTER, Math.sin(a) * OUTER);
      g.stroke();
    }
    for (let r = R + 4; r < OUTER; r += 4) ring(g, r, 0.09, '#121418');
    // hazard band at the pit edge: yellow and black at 45°
    g.save();
    g.beginPath();
    g.arc(0, 0, R + 1.6, 0, Math.PI * 2);
    g.arc(0, 0, R, 0, Math.PI * 2, true);
    g.clip();
    g.fillStyle = '#0f1012';
    g.fillRect(-OUTER, -OUTER, OUTER * 2, OUTER * 2);
    g.fillStyle = '#c79a2e';
    for (let x = -OUTER * 2; x < OUTER * 2; x += 1.6) {
      g.beginPath();
      g.moveTo(x, -OUTER);
      g.lineTo(x + 0.8, -OUTER);
      g.lineTo(x + 0.8 + OUTER * 2, OUTER);
      g.lineTo(x + OUTER * 2, OUTER);
      g.fill();
    }
    g.restore();
    ring(g, R + 1.65, 0.1, '#0b0c0e');
    // the light line's channel, and the outer kerb
    ring(g, R + 2.6, 0.32, '#16181c');
    ring(g, OUTER - 0.6, 0.5, '#1b1d21');
    // painted chevrons on the four axes, pointing at the pit
    g.fillStyle = 'rgb(200 204 210 / 45%)';
    for (let k = 0; k < 4; k += 1) {
      g.save();
      g.rotate((k * Math.PI) / 2);
      for (const d of [R + 6, R + 8.5, R + 11]) {
        g.beginPath();
        g.moveTo(d - 1.1, 0);
        g.lineTo(d + 0.4, -1.6);
        g.lineTo(d + 1.2, -1.6);
        g.lineTo(d - 0.3, 0);
        g.lineTo(d + 1.2, 1.6);
        g.lineTo(d + 0.4, 1.6);
        g.fill();
      }
      g.restore();
    }
  });
  colour.colorSpace = THREE.SRGBColorSpace;
  const glow = discCanvas(size / 2, OUTER, (g) => {
    g.fillStyle = '#000';
    g.fillRect(-OUTER, -OUTER, OUTER * 2, OUTER * 2);
    ring(g, PIT.radius + 2.6, 0.12, '#5fd8ff');
    ring(g, OUTER - 0.6, 0.08, '#3a8fb8');
  });
  glow.colorSpace = THREE.SRGBColorSpace;
  return { colour, glow };
}

/** The pit floor: steel grating, two crossed flame trenches, a ring of drains. */
function floorMap(size: number) {
  const R = PIT.radius;
  const tex = discCanvas(size, R, (g) => {
    g.fillStyle = '#24272c';
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fill();
    // grating
    g.strokeStyle = 'rgb(10 11 13 / 70%)';
    g.lineWidth = 0.08;
    for (let x = -R; x <= R; x += 1) {
      g.beginPath();
      g.moveTo(x, -R);
      g.lineTo(x, R);
      g.stroke();
      g.beginPath();
      g.moveTo(-R, x);
      g.lineTo(R, x);
      g.stroke();
    }
    // the flame trenches: dark, scorched, with their own fine slots
    for (const vertical of [false, true]) {
      g.save();
      if (vertical) g.rotate(Math.PI / 2);
      const grad = g.createLinearGradient(0, -4, 0, 4);
      grad.addColorStop(0, '#2a2018');
      grad.addColorStop(0.5, '#08080a');
      grad.addColorStop(1, '#2a2018');
      g.fillStyle = grad;
      g.fillRect(-R, -4, R * 2, 8);
      g.strokeStyle = 'rgb(60 62 68 / 60%)';
      g.lineWidth = 0.06;
      for (let x = -R; x <= R; x += 0.6) {
        g.beginPath();
        g.moveTo(x, -4);
        g.lineTo(x, 4);
        g.stroke();
      }
      g.restore();
    }
    ring(g, R - 1.2, 0.5, '#15171a');
    ring(g, 9, 0.3, '#15171a');
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

export function LaunchPad() {
  const low = useJourneyStore((s) => s.tier !== 'balanced');
  const apron = useMemo(() => apronMaps(low ? 1024 : 2048), [low]);
  const floor = useMemo(() => floorMap(low ? 512 : 1024), [low]);
  const apronMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: apron.colour,
        emissiveMap: apron.glow,
        emissive: new THREE.Color(1.6, 1.6, 1.6),
        roughness: 0.7,
        metalness: 0.3,
      }),
    [apron],
  );
  const floorMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: floor, roughness: 0.75, metalness: 0.4 }),
    [floor],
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
  useDisposeOnUnmount(
    apron.colour,
    apron.glow,
    floor,
    apronMat,
    floorMat,
    steel,
    bandMat,
    wall,
    bands,
    deflector,
  );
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
