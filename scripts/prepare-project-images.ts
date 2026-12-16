/**
 * Re-encodes the project screenshots: the flagships for the Project Bay (PROJECT_PRESENTATION_PLAN.md
 * §5), and the Spotmies sites (A065) from the screenshots Raju supplied, kept in raw-assets/work/.
 * Reads the originals from the live site's folder (read-only; never modified) and writes resized
 * WebP files to public/assets/projects/. Prints sizes and SHA-256 of the originals for the register.
 *   node scripts/prepare-project-images.ts
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import sharp from 'sharp';
import type { OverlayOptions } from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const SRC = 'C:/projects/MainPortfolio/port/public/image';
const OUT = join(ROOT, 'public', 'assets', 'projects');
const WIDTH = 1280;

const FILES = [
  ['docintel.png', 'documentdb.webp'],
  ['stash.png', 'stash.webp'],
] as const;

mkdirSync(OUT, { recursive: true });
for (const [from, to] of FILES) {
  const input = join(SRC, from);
  const sha = createHash('sha256').update(readFileSync(input)).digest('hex');
  const out = join(OUT, to);
  const info = await sharp(input)
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(out);
  console.log(
    `${from} → ${to}  ${info.width}×${info.height}  ${(statSync(out).size / 1024).toFixed(0)} KB  sha256 ${sha.slice(0, 7)}…${sha.slice(-4)}`,
  );
}

/**
 * Screenshots Raju supplied of his own projects (2026-12-16), cropped to leave out the browser bar
 * and scroll bar. Crops are [left, top, width, height] in pixels.
 */
const OWN = [
  ['smartway-sim', 'smartway-traffic', 0, 2, 1902, 1040],
  ['vizag3d', 'vizag-3d', 0, 125, 1903, 1025],
] as const;
for (const [from, to, left, top, width, height] of OWN) {
  const input = join(ROOT, 'raw-assets', 'work', `${from}.png`);
  const sha = createHash('sha256').update(readFileSync(input)).digest('hex');
  const out = join(OUT, `${to}.webp`);
  const info = await sharp(input)
    .extract({ left, top, width, height })
    .resize({ width: WIDTH })
    .webp({ quality: 82 })
    .toFile(out);
  console.log(
    `${from}.png → ${to}.webp  ${info.width}×${info.height}  ${(statSync(out).size / 1024).toFixed(0)} KB  sha256 ${sha.slice(0, 7)}…${sha.slice(-4)}`,
  );
}

/**
 * The Spotmies sites: each screenshot cropped to the page's own hero at 16:9, which leaves out the
 * browser bar, the scroll bar and OpenPlan's cookie banner. Crops are [left, top, width] in pixels.
 */
const WORK = [
  ['sports-paramount', 240, 48, 1440],
  ['mutiny', 240, 46, 1440],
  ['chamillion', 240, 3, 1440],
  ['openplan-ai', 232, 2, 1456],
  ['referral-bazaar', 240, 8, 1440],
  ['scaleup-stories', 240, 0, 1440],
] as const;

/** The SC07 outposts' holograms: the same crops in one 2 × 3 atlas of 640 × 360 pages, as KTX2. */
const CELL = { width: 640, height: 360 };
const tiles: OverlayOptions[] = [];
for (const [i, [name, left, top, width]] of WORK.entries()) {
  const input = join(ROOT, 'raw-assets', 'work', `${name}.png`);
  const sha = createHash('sha256').update(readFileSync(input)).digest('hex');
  const crop = sharp(input).extract({ left, top, width, height: Math.round((width * 9) / 16) });
  const out = join(OUT, `${name}.webp`);
  const info = await crop
    .clone()
    .resize({ width: 720, height: 405 })
    .webp({ quality: 80 })
    .toFile(out);
  console.log(
    `${name}.png → ${name}.webp  ${info.width}×${info.height}  ${(statSync(out).size / 1024).toFixed(0)} KB  sha256 ${sha.slice(0, 7)}…${sha.slice(-4)}`,
  );
  tiles.push({
    input: await crop.clone().resize(CELL).png().toBuffer(),
    left: (i % 2) * CELL.width,
    top: Math.floor(i / 2) * CELL.height,
  });
}
const work = mkdtempSync(join(tmpdir(), 'outposts-'));
const atlasPng = join(work, 'outposts.png');
await sharp({
  create: { width: CELL.width * 2, height: CELL.height * 3, channels: 3, background: '#000000' },
})
  .composite(tiles)
  .png()
  .toFile(atlasPng);
const ktxBin = join(process.env['LOCALAPPDATA'] ?? '', 'Programs', 'KTX-Software', 'bin');
const atlas = join(OUT, 'outposts.ktx2');
// UASTC keeps the pages' small type legible (ETC1S breaks it into blocks)
const r = spawnSync(
  'toktx',
  [
    '--t2',
    '--encode',
    'uastc',
    '--uastc_rdo_l',
    '1',
    '--zcmp',
    '19',
    '--genmipmap',
    '--assign_oetf',
    'srgb',
    atlas,
    atlasPng,
  ],
  {
    env: { ...process.env, PATH: `${process.env['PATH'] ?? ''}${delimiter}${ktxBin}` },
    stdio: ['ignore', 'ignore', 'pipe'],
  },
);
rmSync(work, { recursive: true, force: true });
if (r.status !== 0) throw new Error(`toktx ${atlas}\n${r.stderr?.toString() ?? ''}`);
console.log(`outposts atlas → outposts.ktx2  ${(statSync(atlas).size / 1024).toFixed(0)} KB`);
