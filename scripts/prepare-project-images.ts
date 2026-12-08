/**
 * Re-encodes the project screenshots: the flagships for the Project Bay (PROJECT_PRESENTATION_PLAN.md
 * §5), and the Spotmies sites (A065) from the screenshots Raju supplied, kept in raw-assets/work/.
 * Reads the originals from the live site's folder (read-only; never modified) and writes resized
 * WebP files to public/assets/projects/. Prints sizes and SHA-256 of the originals for the register.
 *   node scripts/prepare-project-images.ts
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const SRC = 'C:/projects/MainPortfolio/port/public/image';
const OUT = join(ROOT, 'public', 'assets', 'projects');
const WIDTH = 1280;

const FILES = [
  ['traffic.png', 'smartway-traffic.webp'],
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

for (const [name, left, top, width] of WORK) {
  const input = join(ROOT, 'raw-assets', 'work', `${name}.png`);
  const sha = createHash('sha256').update(readFileSync(input)).digest('hex');
  const out = join(OUT, `${name}.webp`);
  const info = await sharp(input)
    .extract({ left, top, width, height: Math.round((width * 9) / 16) })
    .resize({ width: 720, height: 405 })
    .webp({ quality: 80 })
    .toFile(out);
  console.log(
    `${name}.png → ${name}.webp  ${info.width}×${info.height}  ${(statSync(out).size / 1024).toFixed(0)} KB  sha256 ${sha.slice(0, 7)}…${sha.slice(-4)}`,
  );
}
