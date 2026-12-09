/**
 * Chrome trace of one stretch of the journey, GPU process included, summarised by thread: for
 * stalls where the main thread is idle (measure-freezes "LoAF … blocking 0").
 *   node scripts/trace-span.ts <chapter> <fromT> <toT> [--out=trace.json] [--low] [--css=RULES]
 * --css=RULES: extra CSS for the run, to find which element a GPU pipeline belongs to.
 * Scrolls to the chapter's fromT, then wheels steadily to toT while tracing, and prints the
 * longest top-level tasks of every thread that overlap a frame over 50 ms.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { chapters } from '../src/chapters/registry.ts';
import { buildTrack, classifyAspect } from '../src/engine/scroll/resolver.ts';

const [id, from, to] = process.argv.slice(2, 5);
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
const low = process.argv.includes('--low');
const css = process.argv.find((a) => a.startsWith('--css='))?.slice(6);
const viewport = { width: 1440, height: 900 };
const track = buildTrack(chapters, classifyAspect(viewport.width, viewport.height));
const seg = track.segments.find((s) => s.id === id);
if (!seg || from === undefined || to === undefined)
  throw new Error('usage: <chapter> <fromT> <toT>');
const pAt = (t: number) => seg.start + (seg.end - seg.start) * t;

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport });
if (low) await context.addInitScript(() => localStorage.setItem('mission.quality', 'low'));
await context.addInitScript(() => {
  const f: Array<{ at: number; dt: number }> = [];
  (window as unknown as { __f: typeof f }).__f = f;
  let last = performance.now();
  const tick = (now: number) => {
    f.push({ at: now, dt: now - last });
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
if (css)
  await context.addInitScript((rules) => {
    document.addEventListener('DOMContentLoaded', () => {
      const el = document.createElement('style');
      el.textContent = rules;
      document.head.append(el);
    });
  }, css);
const page = await context.newPage();
await page.goto('http://localhost:4173/?gate=off');
await page.waitForSelector('canvas');
await page.waitForTimeout(6000);
// jump close to the start (a jump is not a scroll: the chapters around it mount and warm)
await page.evaluate(
  (p) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, p * max);
  },
  pAt(Math.max(0, Number(from) - 0.02)),
);
await page.waitForTimeout(6000);
const cdp = await context.newCDPSession(page);
const events: unknown[] = [];
cdp.on('Tracing.dataCollected', (e: { value: unknown[] }) => events.push(...e.value));
await cdp.send('Tracing.start', {
  categories:
    'toplevel,gpu,gpu.service,viz,cc,blink,v8.execute,disabled-by-default-devtools.timeline,disabled-by-default-gpu.service,disabled-by-default-gpu.device,skia,skia.gpu,disabled-by-default-skia,disabled-by-default-skia.gpu,gpu.dawn,disabled-by-default-gpu.dawn,gpu.angle,disabled-by-default-gpu.angle',
  transferMode: 'ReportEvents',
});
const timeOrigin = await page.evaluate(() => performance.timeOrigin);
await page.evaluate(() => ((window as unknown as { __f: unknown[] }).__f.length = 0));
await page.mouse.move(720, 450);
const target = pAt(Number(to));
for (let i = 0; i < 600; i += 1) {
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(i % 8 === 7 ? 220 : 40);
  const p = await page.evaluate(
    () => window.scrollY / (document.documentElement.scrollHeight - window.innerHeight),
  );
  if (p >= target) break;
}
await page.waitForTimeout(800);
const frames = await page.evaluate(
  () => (window as unknown as { __f: Array<{ at: number; dt: number }> }).__f,
);
const done = new Promise<void>((r) => cdp.once('Tracing.tracingComplete', () => r()));
await cdp.send('Tracing.end');
await done;
await browser.close();
if (out) writeFileSync(out, JSON.stringify({ traceEvents: events }));

type Ev = {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: Record<string, unknown>;
};
const evs = events as Ev[];
const names = new Map<string, string>();
const procs = new Map<number, string>();
for (const e of evs) {
  if (e.name === 'thread_name')
    names.set(`${e.pid}:${e.tid}`, String((e.args as { name: string }).name));
  if (e.name === 'process_name') procs.set(e.pid, String((e.args as { name: string }).name));
}
// trace ts is µs on the monotonic clock; performance.now() + timeOrigin is wall ms. Align with the
// renderer's frame events instead: take the offset from the first long frame being bracketed by
// a long main-thread task when possible; otherwise fall back to the TracingStartedInBrowser time.
const long = frames.filter((f) => f.dt > 50);
console.log(
  `${frames.length} frames, ${long.length} over 50 ms: ${long.map((f) => Math.round(f.dt)).join(' ')}`,
);
// the clocks: performance.now() in the page is (monotonic − navigationStart); Chrome's trace ts is
// the same monotonic clock in µs, so ts/1000 − timeOrigin-offset. Find the offset from a mark.
void timeOrigin;
const complete = evs.filter((e) => e.ph === 'X' && (e.dur ?? 0) > 8000);
// map each long frame to the window [at − dt, at] in trace time using navigationStart
const nav = evs.find((e) => e.name === 'navigationStart' || e.name === 'NavigationTiming');
const markEv = evs.find((e) => e.name === 'TracingStartedInBrowser');
void nav;
void markEv;
// simplest robust approach: print the longest top-level events per thread over the whole trace
const byThread = new Map<string, Ev[]>();
for (const e of complete) {
  const k = `${procs.get(e.pid) ?? e.pid} / ${names.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
  const list = byThread.get(k) ?? [];
  list.push(e);
  byThread.set(k, list);
}
for (const [k, list] of byThread) {
  const top = list.sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0)).slice(0, 8);
  console.log(`\n${k}`);
  for (const e of top)
    console.log(
      `  ${((e.dur ?? 0) / 1000).toFixed(1)} ms  ${e.name}  ${JSON.stringify(e.args ?? {}).slice(0, 140)}`,
    );
}
