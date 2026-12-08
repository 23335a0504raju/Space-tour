import { useMemo } from 'react';
import { textureContext } from '../../engine/assets/canvas2d.ts';
import * as THREE from 'three';
import { useDisposeOnUnmount } from '../../engine/lifecycle.ts';

/**
 * Spacecraft cabin surfaces for the cockpit (SC04), generated in code (no texture files, nothing to
 * license): dark composite wall plates with cut corners, vents, fasteners and light channels, and a
 * plated deck with recessed guide lights. Each has an emissive map, so only the lights glow.
 */
export type CabinKind = 'wall' | 'floor';

const SIZE = 512;
const cache = new Map<string, HTMLCanvasElement>();

function canvas(key: string, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const g = textureContext(c);
  if (g) draw(g);
  cache.set(key, c);
  return c;
}

/** A rectangle with its corners cut at 45 degrees. */
function plate(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
) {
  g.beginPath();
  g.moveTo(x + cut, y);
  g.lineTo(x + w - cut, y);
  g.lineTo(x + w, y + cut);
  g.lineTo(x + w, y + h - cut);
  g.lineTo(x + w - cut, y + h);
  g.lineTo(x + cut, y + h);
  g.lineTo(x, y + h - cut);
  g.lineTo(x, y + cut);
  g.closePath();
}

/** A raised plate: dark groove round it, face, and a thin highlight on its upper edge. */
function raised(
  g: CanvasRenderingContext2D,
  [x, y, w, h, cut]: readonly [number, number, number, number, number],
  face: string,
) {
  plate(g, x, y, w, h, cut);
  g.fillStyle = face;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#0b0d12';
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(190,210,240,0.28)';
  g.beginPath();
  g.moveTo(x + 4, y + cut);
  g.lineTo(x + cut, y + 4);
  g.lineTo(x + w - cut, y + 4);
  g.stroke();
}

function bolt(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#12151b';
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7d8798';
  g.beginPath();
  g.arc(x - 1, y - 1, 2.5, 0, Math.PI * 2);
  g.fill();
}

const WALL_PLATES = [
  [20, 20, 300, 300, 34],
  [344, 20, 148, 190, 22],
  [344, 232, 148, 260, 22],
  [20, 344, 300, 148, 26],
] as const;
/** [x, y, w, h, colour] of the wall's lights, shared by the colour and emissive maps. */
const WALL_LIGHTS = [
  [60, 330, 220, 5, '#4fd8ff'],
  [331, 60, 5, 120, '#4fd8ff'],
  [372, 190, 14, 6, '#ffb04a'],
  [394, 190, 14, 6, '#5fd3a1'],
  [48, 46, 46, 5, '#ffb870'],
] as const;

function wallCanvas(): HTMLCanvasElement {
  return canvas('wall', (g) => {
    g.fillStyle = '#171b23';
    g.fillRect(0, 0, SIZE, SIZE);
    for (const [i, p] of WALL_PLATES.entries()) raised(g, p, i % 2 === 0 ? '#3c4352' : '#323846');
    // an inset service hatch
    raised(g, [64, 84, 212, 190, 20], '#2a303c');
    for (const [x, y] of [
      [82, 102],
      [258, 102],
      [82, 256],
      [258, 256],
    ] as const)
      bolt(g, x, y);
    // vent slats
    g.fillStyle = '#0b0d12';
    for (let i = 0; i < 8; i += 1) g.fillRect(366, 262 + i * 24, 104, 9);
    // stencil marks (shapes only, no words)
    g.fillStyle = 'rgba(190,205,230,0.35)';
    for (let i = 0; i < 14; i += 1) g.fillRect(52 + i * 9, 440, i % 3 === 0 ? 6 : 3, 24);
    for (const [x, y, w, h, c] of WALL_LIGHTS) {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    }
  });
}

function wallGlowCanvas(): HTMLCanvasElement {
  return canvas('wallGlow', (g) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, SIZE, SIZE);
    for (const [x, y, w, h, c] of WALL_LIGHTS) {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    }
  });
}

/** Rows of short raised tread bars, alternating direction (diamond plate). */
function tread(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number) {
  g.lineWidth = 6;
  g.lineCap = 'round';
  for (let row = 0, y = y0 + 16; y < y0 + h - 8; row += 1, y += 30) {
    for (let col = 0, x = x0 + 16; x < x0 + w - 8; col += 1, x += 30) {
      const k = (row + col) % 2 === 0 ? 1 : -1;
      g.beginPath();
      g.moveTo(x - 7, y - 7 * k);
      g.lineTo(x + 7, y + 7 * k);
      g.stroke();
    }
  }
}

function floorCanvas(): HTMLCanvasElement {
  return canvas('floor', (g) => {
    g.fillStyle = '#10131a';
    g.fillRect(0, 0, SIZE, SIZE);
    raised(g, [18, 18, 476, 476, 54], '#333946');
    raised(g, [70, 70, 372, 372, 36], '#272c37');
    g.strokeStyle = 'rgba(150,165,190,0.32)';
    tread(g, 82, 82, 348, 348);
    for (const [x, y] of [
      [46, 74],
      [74, 46],
      [466, 74],
      [438, 46],
      [46, 438],
      [74, 466],
      [466, 438],
      [438, 466],
    ] as const)
      bolt(g, x, y);
    g.fillStyle = '#2f9cc0';
    g.fillRect(196, 44, 120, 5);
    g.fillRect(196, 463, 120, 5);
  });
}

function floorGlowCanvas(): HTMLCanvasElement {
  return canvas('floorGlow', (g) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#4fd8ff';
    g.fillRect(196, 44, 120, 5);
    g.fillRect(196, 463, 120, 5);
  });
}

const BASE = {
  wall: { roughness: 0.48, metalness: 0.45, draw: wallCanvas, glow: wallGlowCanvas },
  floor: { roughness: 0.55, metalness: 0.6, draw: floorCanvas, glow: floorGlowCanvas },
} as const;

function tile(c: HTMLCanvasElement, repeat: [number, number]): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A cabin surface material. `repeat` is tiles across / along the mesh's UVs. */
export function useCabinSurface(
  kind: CabinKind,
  repeat: [number, number],
  side: THREE.Side = THREE.FrontSide,
): THREE.MeshStandardMaterial {
  const [rx, ry] = repeat;
  const { material, map, glow } = useMemo(() => {
    const { draw, glow: drawGlow, roughness, metalness } = BASE[kind];
    const m = tile(draw(), [rx, ry]);
    const e = tile(drawGlow(), [rx, ry]);
    const mat = new THREE.MeshStandardMaterial({
      map: m,
      // the plates double as their own relief
      bumpMap: m,
      bumpScale: 1.2,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: e,
      emissiveIntensity: 1.1,
      roughness,
      metalness,
      side,
    });
    return { material: mat, map: m, glow: e };
  }, [kind, rx, ry, side]);
  useDisposeOnUnmount(map, glow, material);
  return material;
}
