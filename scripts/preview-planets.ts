/**
 * Renders every tour planet in three shots for review (docs/REALISM_PLAN.md step 3; no app involved):
 *   approach  three-quarter lit, the whole disc
 *   pass      close beside the planet, along the terminator, its limb across the frame
 *   behind    looking back at the crescent after the pass
 *   node scripts/preview-planets.ts [--low] [planet …]
 * Writes spike-results/planets/<planet>-<shot>.png and one contact sheet, sheet.png.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';
import type { TourPlanet } from '../src/chapters/space/planets.ts';
// brings in the preview page's window.planetLoad / planetView types
import type {} from '../src/tools/planetPreview.ts';

const args = process.argv.slice(2);
const low = args.includes('--low');
const ALL: TourPlanet[] = [
  'mercury',
  'venus',
  'moon',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
];
const names = (args.filter((a) => !a.startsWith('--')) as TourPlanet[]).filter((n) =>
  ALL.includes(n),
);
const list = names.length ? names : ALL;
// [sunAz, sunEl, camAz, camEl, dist, fov, aim]
const SHOTS: Record<string, readonly number[]> = {
  approach: [60, 15, 20, 12, 4.2, 35, 0],
  pass: [95, 10, 0, 8, 1.55, 50, 0.55],
  behind: [180, 8, 10, 6, 3.4, 35, 0],
};
/** Saturn's rings are judged from their sunlit face: camera and Sun on the same side of the ring plane. */
const SATURN_APPROACH = [40, 30, 15, 28, 5.2, 35, 0] as const;

const outDir = join(import.meta.dirname, '..', 'spike-results', 'planets');
mkdirSync(outDir, { recursive: true });
const server = await createServer({
  root: `${import.meta.dirname}/..`,
  server: { port: 5185, strictPort: true },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
const files: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
  await page.goto('http://localhost:5185/tools/planet-preview.html');
  await page.waitForFunction(() => typeof window.planetLoad === 'function');
  for (const name of list) {
    const info = await page.evaluate(([n, l]) => window.planetLoad?.(n, l), [name, low] as const);
    console.log(JSON.stringify(info));
    for (const [shot, base] of Object.entries(SHOTS)) {
      const v = name === 'saturn' && shot === 'approach' ? SATURN_APPROACH : base;
      await page.evaluate(
        (a) => window.planetView?.(...(a as Parameters<NonNullable<typeof window.planetView>>)),
        v,
      );
      const file = join(outDir, `${name}-${shot}${low ? '-low' : ''}.png`);
      await page.screenshot({ path: file });
      files.push(file);
      console.log(`✓ ${file}`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}

// contact sheet: one row per planet, the three shots side by side
const tw = 420;
const th = 236;
const tiles = await Promise.all(
  files.map(async (f, i) => ({
    input: await sharp(f).resize(tw, th).png().toBuffer(),
    left: (i % 3) * (tw + 6),
    top: Math.floor(i / 3) * (th + 6),
  })),
);
const sheet = join(outDir, `sheet${low ? '-low' : ''}.png`);
await sharp({
  create: {
    width: 3 * (tw + 6),
    height: Math.ceil(files.length / 3) * (th + 6),
    channels: 3,
    background: '#303030',
  },
})
  .composite(tiles)
  .toFile(sheet);
console.log(`sheet ${sheet}`);
