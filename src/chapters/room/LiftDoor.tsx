import { useMemo, useRef } from 'react';
import { textureContext } from '../../engine/assets/canvas2d.ts';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MergedStatic } from '../../engine/MergedStatic.tsx';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';
import { CAB, DOOR, leafAt } from './liftShape.ts';

/**
 * The lift (lift → cockpit join, handoff: SC03 → SC04). The astronaut steps into it on the bridge,
 * the doors slide shut as the camera closes in until they fill the frame; in the cockpit the same
 * doors, seen from the same distance, slide open and he steps out. Everything here is drawn unlit
 * from the same painted textures, so the lift looks identical in both chapters whatever their
 * lighting: a portal with lit jambs, a header display and a threshold, two pocket doors that slide
 * into the jambs, and the cab behind them.
 */
export { DOOR } from './liftShape.ts';
export { DOOR_VIEW } from './doorView.ts';

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

const canvases = new Map<string, HTMLCanvasElement>();
function canvas(key: string, w: number, h: number, draw: Draw): HTMLCanvasElement {
  const hit = canvases.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = textureContext(c);
  if (g) draw(g, w, h);
  canvases.set(key, c);
  return c;
}

function vertical(g: CanvasRenderingContext2D, h: number, stops: readonly string[]) {
  const grad = g.createLinearGradient(0, 0, 0, h);
  stops.forEach((s, i) => grad.addColorStop(i / (stops.length - 1), s));
  return grad;
}

/** Brushed grain (seeded, so it is the same every visit). */
function grain(g: CanvasRenderingContext2D, w: number, h: number, n: number) {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < n; i += 1) {
    g.fillStyle = `rgba(255,255,255,${(0.01 + rand() * 0.022).toFixed(3)})`;
    g.fillRect(rand() * w, rand() * h, 1, 30 + rand() * 120);
  }
}

function groove(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) {
  for (const [dy, style, width] of [
    [0, 'rgba(6,8,12,0.9)', 4],
    [3, 'rgba(180,205,240,0.18)', 2],
  ] as const) {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y + dy) : g.moveTo(x, y + dy)));
    g.stroke();
  }
}

/** The two leaves as one picture: mirrored panelling round a centre seam, with light channels. */
const doorCanvas = () =>
  canvas('door', 512, 1072, (g, w, h) => {
    g.fillStyle = vertical(g, h, ['#4a5362', '#39414e', '#272d37']);
    g.fillRect(0, 0, w, h);
    grain(g, w, h, 1500);
    for (const k of [-1, 1] as const) {
      const x = (u: number) => w / 2 + k * u;
      // angled panel breaks
      groove(g, [
        [x(250), 150],
        [x(120), 150],
        [x(70), 220],
        [x(70), 760],
        [x(120), 830],
        [x(250), 830],
      ]);
      groove(g, [
        [x(250), 930],
        [x(14), 930],
      ]);
      // the light channel beside the seam, in a dark slot
      g.fillStyle = '#0b0e13';
      g.fillRect(x(34) - 9, 170, 18, 640);
      g.fillStyle = '#7fe6ff';
      g.fillRect(x(34) - 3, 180, 6, 620);
      // vent slots low down
      g.fillStyle = '#10141b';
      for (let i = 0; i < 5; i += 1) g.fillRect(x(165) - 60, 962 + i * 18, 120, 8);
      // a stencilled chevron
      g.strokeStyle = 'rgba(214,167,86,0.8)';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x(180), 470);
      g.lineTo(x(145), 505);
      g.lineTo(x(180), 540);
      g.stroke();
    }
    g.fillStyle = '#07090d';
    g.fillRect(w / 2 - 3, 0, 6, h);
  });

const headerCanvas = () =>
  canvas('liftHeader', 768, 128, (g, w, h) => {
    g.fillStyle = vertical(g, h, ['#2b313c', '#1a1f27']);
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#07121a';
    g.fillRect(224, 22, 320, 84);
    g.strokeStyle = '#3d6f86';
    g.lineWidth = 3;
    g.strokeRect(224, 22, 320, 84);
    g.fillStyle = '#8fe9ff';
    g.font = '600 46px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('DECK 2', w / 2, 66);
    g.fillStyle = '#d6a756';
    for (const x of [262, 506]) {
      g.beginPath();
      g.moveTo(x, 48);
      g.lineTo(x + 16, 76);
      g.lineTo(x - 16, 76);
      g.fill();
    }
    g.fillStyle = '#4fd8ff';
    for (const x of [60, 612]) g.fillRect(x, 61, 96, 6);
  });

/** The cab's back wall: a tall lit panel between dark ribs. */
const cabBackCanvas = () =>
  canvas('cabBack', 384, 768, (g, w, h) => {
    g.fillStyle = vertical(g, h, ['#4c5666', '#2c333e', '#1d222a']);
    g.fillRect(0, 0, w, h);
    grain(g, w, h, 500);
    g.fillStyle = vertical(g, h, ['#dbeaf7', '#8fb0cc', '#4c6379']);
    g.fillRect(96, 60, 192, 560);
    g.fillStyle = 'rgba(10,16,24,0.55)';
    for (let y = 130; y < 600; y += 70) g.fillRect(96, y, 192, 5);
    g.fillStyle = '#7fe6ff';
    for (const x of [62, 316]) g.fillRect(x, 60, 6, 560);
  });

const cabSideCanvas = () =>
  canvas('cabSide', 384, 768, (g, w, h) => {
    g.fillStyle = vertical(g, h, ['#3d4553', '#272d37', '#181c23']);
    g.fillRect(0, 0, w, h);
    grain(g, w, h, 500);
    groove(g, [
      [0, 120],
      [w, 120],
    ]);
    groove(g, [
      [0, 620],
      [w, 620],
    ]);
    for (const x of [128, 256])
      groove(g, [
        [x, 120],
        [x, 620],
      ]);
    // handrail and kick light
    g.fillStyle = '#aab6c6';
    g.fillRect(24, 432, w - 48, 10);
    g.fillStyle = '#0b0e13';
    g.fillRect(24, 442, w - 48, 8);
    g.fillStyle = '#4fd8ff';
    g.fillRect(24, 728, w - 48, 6);
  });

const cabFloorCanvas = () =>
  canvas('cabFloor', 256, 256, (g, w, h) => {
    g.fillStyle = '#1b2028';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#333c49';
    g.lineWidth = 4;
    for (let i = 1; i < 8; i += 1) {
      g.beginPath();
      g.moveTo(14, i * 32);
      g.lineTo(w - 14, i * 32);
      g.stroke();
    }
    g.strokeStyle = '#4fd8ff';
    g.lineWidth = 3;
    g.strokeRect(8, 8, w - 16, h - 16);
  });

function textured(c: HTMLCanvasElement): THREE.MeshBasicMaterial {
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map });
}

function useLift() {
  const kit = useMemo(() => {
    const flat = (color: string) => new THREE.MeshBasicMaterial({ color });
    const door = doorCanvas();
    return {
      // each leaf needs its own copy of the picture: its window onto it moves as it slides
      left: textured(door),
      right: textured(door),
      header: textured(headerCanvas()),
      back: textured(cabBackCanvas()),
      side: textured(cabSideCanvas()),
      floor: textured(cabFloorCanvas()),
      ceiling: flat('#2a303a'),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.65, 1.85) }),
      frame: flat('#222833'),
      face: flat('#333b49'),
      sill: flat('#59616f'),
      strip: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#6fe0ff').multiplyScalar(1.15),
      }),
      amber: flat('#d6a756'),
    };
  }, []);
  useDisposeOnUnmount(
    ...Object.values(kit),
    ...Object.values(kit).flatMap((m) => (m.map ? [m.map] : [])),
  );
  return kit;
}

function Box({
  at,
  size,
  material,
}: {
  at: [number, number, number];
  size: [number, number, number];
  material: THREE.Material;
}) {
  return (
    <mesh position={at} material={material}>
      <boxGeometry args={size} />
    </mesh>
  );
}

function Panel({
  at,
  turn = [0, 0, 0],
  size,
  material,
}: {
  at: [number, number, number];
  turn?: [number, number, number];
  size: [number, number];
  material: THREE.Material;
}) {
  return (
    <mesh position={at} rotation={turn} material={material}>
      <planeGeometry args={size} />
    </mesh>
  );
}

/**
 * The lift, its doorway centred on `position` (its bottom on the floor), the doors' face turned by
 * `rotationY` toward the camera; the cab lies behind them. `open` is read every frame (0 = shut,
 * 1 = both leaves inside the jambs): story time drives it, never React state.
 */
export function LiftDoor({
  position,
  rotationY,
  open,
}: {
  position: readonly [number, number, number];
  /** turns the door so its face points at the camera (0 faces +z) */
  rotationY: number;
  open: { readonly current: number };
}) {
  const kit = useLift();
  const left = useRef<THREE.Mesh>(null);
  const right = useRef<THREE.Mesh>(null);
  const half = DOOR.width / 2;
  const { width, height } = DOOR;
  useFrame(() => {
    for (const [mesh, side] of [
      [left.current, -1],
      [right.current, 1],
    ] as const) {
      if (!mesh) continue;
      const leaf = leafAt(open.current, side);
      mesh.visible = leaf.width > 0.001;
      mesh.scale.x = leaf.width / half;
      mesh.position.x = leaf.centre;
      const map = (mesh.material as THREE.MeshBasicMaterial).map;
      if (map) {
        map.repeat.x = leaf.repeat;
        map.offset.x = leaf.offset;
      }
    }
  });

  const jamb = 0.13;
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {/* pocket doors */}
      <mesh ref={left} material={kit.left} position={[-half / 2, height / 2, 0]}>
        <planeGeometry args={[half, height]} />
      </mesh>
      <mesh ref={right} material={kit.right} position={[half / 2, height / 2, 0]}>
        <planeGeometry args={[half, height]} />
      </mesh>

      <MergedStatic>
        {/* portal: two jambs with a light channel each, a header with the deck display, a sill */}
        {[-1, 1].map((k) => (
          <group key={k} position={[k * (half + jamb / 2), 0, 0]}>
            <Box at={[0, height / 2, 0.04]} size={[jamb, height, 0.11]} material={kit.frame} />
            <Box at={[0, height / 2, 0.1]} size={[0.07, height - 0.1, 0.012]} material={kit.face} />
            <Box
              at={[-k * (jamb / 2 - 0.022), height / 2, 0.105]}
              size={[0.012, height - 0.16, 0.008]}
              material={kit.strip}
            />
          </group>
        ))}
        <Box
          at={[0, height + 0.09, 0.045]}
          size={[width + jamb * 2, 0.18, 0.12]}
          material={kit.frame}
        />
        <Panel at={[0, height + 0.09, 0.108]} size={[width + 0.18, 0.17]} material={kit.header} />
        <Box at={[0, 0.006, 0.12]} size={[width, 0.012, 0.22]} material={kit.sill} />
        <Box at={[0, 0.014, 0.2]} size={[width - 0.12, 0.006, 0.012]} material={kit.strip} />
        {/* call panel on the right jamb */}
        <group position={[half + jamb / 2, 1.18, 0.112]}>
          <Box at={[0, 0, 0]} size={[0.065, 0.18, 0.012]} material={kit.frame} />
          <Box at={[0, 0.035, 0.008]} size={[0.03, 0.03, 0.006]} material={kit.strip} />
          <Box at={[0, -0.035, 0.008]} size={[0.03, 0.03, 0.006]} material={kit.amber} />
        </group>

        {/* the cab */}
        <Panel
          at={[0, CAB.height / 2, -CAB.depth]}
          size={[CAB.width, CAB.height]}
          material={kit.back}
        />
        {[-1, 1].map((k) => (
          <Panel
            key={k}
            at={[(k * CAB.width) / 2, CAB.height / 2, -CAB.depth / 2]}
            turn={[0, (-k * Math.PI) / 2, 0]}
            size={[CAB.depth, CAB.height]}
            material={kit.side}
          />
        ))}
        <Panel
          at={[0, 0.008, -CAB.depth / 2]}
          turn={[-Math.PI / 2, 0, 0]}
          size={[CAB.width, CAB.depth]}
          material={kit.floor}
        />
        <Panel
          at={[0, CAB.height, -CAB.depth / 2]}
          turn={[Math.PI / 2, 0, 0]}
          size={[CAB.width, CAB.depth]}
          material={kit.ceiling}
        />
        <Panel
          at={[0, CAB.height - 0.008, -CAB.depth / 2]}
          turn={[Math.PI / 2, 0, 0]}
          size={[0.72, 0.62]}
          material={kit.lamp}
        />
      </MergedStatic>
    </group>
  );
}
