/**
 * The launch pad's painted maps (LaunchPad.tsx), as pure 2D-canvas drawing: no DOM, React or three,
 * so the same code paints in a worker (padWorker.ts) or, as a fallback, on the page.
 *
 * Step 8 (2026-12-09): painted on the page, each 2048 px map was rasterised in software when its
 * texture first uploaded, ~90 ms per map on the main thread (Chrome trace:
 * CanvasRenderingContext2D::FinalizeFrame), four hitches in SC04 as SC05 and the windscreen's pad
 * mounted.
 */
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const PIT = {
  /** pit floor (m): the cradles and the tower's pedestal stand on it */
  floorY: -10.4,
  /** pit opening (m): wider than the 60 m hull */
  radius: 31.9,
} as const;
/** Width of the plated apron round the pit (m). */
const APRON = 16;
export const OUTER = PIT.radius + APRON;

/** Map sizes (px) per tier. */
export const padSizes = (low: boolean) => ({
  apron: low ? 1024 : 2048,
  glow: low ? 512 : 1024,
  floor: low ? 512 : 1024,
});
export type PadMapName = 'apron' | 'glow' | 'floor';
export const PAD_MAPS: readonly PadMapName[] = ['apron', 'glow', 'floor'];
export const paintPadMap = (name: PadMapName, g: Ctx, size: number) =>
  name === 'apron'
    ? paintApron(g, size)
    : name === 'glow'
      ? paintGlow(g, size)
      : paintFloor(g, size);

/**
 * Paints one disc-shaped map: draws are in metres from the pad's centre (the ring's planar uvs).
 * Painted upside down, so the texture is used with flipY off: an ImageBitmap ignores flipY, and
 * the picture then matches what a CanvasTexture (flipY on) showed.
 */
function disc(g: Ctx, size: number, radius: number, draw: (g: Ctx) => void) {
  g.save();
  g.translate(0, size);
  g.scale(1, -1);
  g.translate(size / 2, size / 2);
  g.scale(size / (2 * radius), size / (2 * radius));
  draw(g);
  g.restore();
}

const ring = (g: Ctx, r: number, width: number, style: string) => {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
};

/** The apron: graphite plates, seams, a hazard band at the edge, chevrons on the four axes. */
export function paintApron(g: Ctx, size: number) {
  const R = PIT.radius;
  disc(g, size, OUTER, (g) => {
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
}

/** The apron's light lines (the emissive map). */
export function paintGlow(g: Ctx, size: number) {
  disc(g, size, OUTER, (g) => {
    g.fillStyle = '#000';
    g.fillRect(-OUTER, -OUTER, OUTER * 2, OUTER * 2);
    ring(g, PIT.radius + 2.6, 0.12, '#5fd8ff');
    ring(g, OUTER - 0.6, 0.08, '#3a8fb8');
  });
}

/** The pit floor: steel grating, two crossed flame trenches, a ring of drains. */
export function paintFloor(g: Ctx, size: number) {
  const R = PIT.radius;
  disc(g, size, R, (g) => {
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
}
