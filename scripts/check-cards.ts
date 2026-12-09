/**
 * Card overflow check (Raju, 2026-12-09: "there are scroll bars in cards"): opens the production
 * build at several window sizes and reports every chapter card whose box would scroll (content
 * taller or wider than the card) or that leaves the window. Cards are laid out while hidden, so
 * all of them are measured without scrolling the journey.
 *   npx vite preview --port 4173 --strictPort   (in another terminal)
 *   node scripts/check-cards.ts [--url=http://localhost:4173]
 * Exit code 1 if any card overflows.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:4173';
const SIZES: ReadonlyArray<readonly [number, number]> = [
  [1920, 1080],
  [1536, 864], // a 1080p laptop at 125 %
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [1280, 600], // a zoomed or short window
  [1024, 768],
  [820, 1180],
  [412, 915],
  [390, 844],
  [360, 640],
];

interface Row {
  readonly card: string;
  readonly fit: string;
  readonly scrollY: number;
  readonly scrollX: number;
  readonly outside: number;
}

const browser = await chromium.launch({ channel: 'chrome' });
let bad = 0;
for (const [width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(base + '/?gate=off');
  await page.waitForSelector('section[aria-label]', { state: 'attached', timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200); // fitCards runs after the fonts
  const rows: Row[] = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('section[aria-label]')).flatMap((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0) return [];
      const outside = Math.max(0, -r.top, -r.left, r.bottom - innerHeight, r.right - innerWidth);
      // only a box that can scroll shows bars (editorial and contact cards never do)
      const css = getComputedStyle(el);
      const scrolls = (o: string) => o === 'auto' || o === 'scroll';
      return [
        {
          card: el.getAttribute('aria-label') ?? '?',
          fit: el.style.getPropertyValue('--fit') || '1',
          scrollY: scrolls(css.overflowY) ? el.scrollHeight - el.clientHeight : 0,
          scrollX: scrolls(css.overflowX) ? el.scrollWidth - el.clientWidth : 0,
          outside: Math.round(outside),
        },
      ];
    }),
  );
  const over = rows.filter((r) => r.scrollY > 0 || r.scrollX > 0 || r.outside > 1);
  bad += over.length;
  console.log(`${width}×${height}: ${rows.length} cards, ${over.length} overflowing`);
  if (over.length) console.table(over);
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
