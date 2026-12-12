/**
 * First-visit load of the start screen (Phase 1, Batch 2): bytes, requests, LCP, the time until the
 * start screen is usable (Begin mission enabled) and the total after a minute idle on it. Each run
 * is a fresh browser profile (empty HTTP cache), 1366x768.
 *   npm run build && npx vite preview --port 4173 --strictPort   (in another terminal)
 *   node scripts/measure-load.ts [--net=10] [--latency=40] [--idle=60] [--runs=2] [--low] [--url=…]
 * --net: throttle download to that many Mbit/s (upload half), with --latency ms round trips.
 * Bytes are what crossed the network (encoded), same origin only; other origins are listed apart.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name: string, fallback: number) =>
  Number(args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const net = opt('net', 0);
const latency = opt('latency', 40);
const idle = opt('idle', 60);
const runs = opt('runs', 2);
const low = args.includes('--low');
const base = args.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:4173';
const origin = new URL(base).origin;
const viewport = { width: 1366, height: 768 };

interface Req {
  url: string;
  bytes: number;
  end: number;
}

const kindOf = (path: string) =>
  path.startsWith('/assets/models/')
    ? 'models'
    : path.startsWith('/assets/textures/') ||
        path.startsWith('/assets/projects/') ||
        path.startsWith('/assets/me/')
      ? path.endsWith('.ktx2')
        ? 'ktx2'
        : 'images'
      : path.startsWith('/assets/env/')
        ? 'hdr'
        : path.startsWith('/basis/')
          ? 'basis'
          : /\.(js|css)$/.test(path)
            ? 'js+css'
            : 'other';

const mb = (b: number) => (b / 2 ** 20).toFixed(2);

for (let run = 1; run <= runs; run += 1) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({ viewport });
  if (low) await context.addInitScript(() => localStorage.setItem('mission.quality', 'low'));
  // LCP and the moment Begin mission is enabled, from the page's own clock
  await context.addInitScript(() => {
    const w = window as unknown as { __lcp: number; __usable: number };
    w.__lcp = 0;
    w.__usable = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    const check = () => {
      const b = [...document.querySelectorAll('button')].find((x) =>
        /begin mission/i.test(x.textContent ?? ''),
      );
      if (b && !b.disabled) w.__usable = performance.now();
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  if (net > 0)
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency,
      downloadThroughput: (net * 1e6) / 8,
      uploadThroughput: (net * 1e6) / 16,
    });
  const urls = new Map<string, string>();
  const reqs: Req[] = [];
  let t0 = 0;
  cdp.on(
    'Network.requestWillBeSent',
    (e: { requestId: string; request: { url: string }; timestamp: number }) => {
      urls.set(e.requestId, e.request.url);
      if (!t0) t0 = e.timestamp;
    },
  );
  cdp.on(
    'Network.loadingFinished',
    (e: { requestId: string; encodedDataLength: number; timestamp: number }) => {
      const url = urls.get(e.requestId);
      if (url && !url.startsWith('data:') && !url.startsWith('blob:'))
        reqs.push({ url, bytes: e.encodedDataLength, end: (e.timestamp - t0) * 1000 });
    },
  );
  await page.goto(base + '/');
  await page.waitForFunction(() => (window as unknown as { __usable: number }).__usable > 0, null, {
    timeout: 180_000,
    polling: 250,
  });
  const usable = await page.evaluate(() => (window as unknown as { __usable: number }).__usable);
  await page.waitForTimeout(idle * 1000);
  const lcp = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);

  const own = reqs.filter((r) => r.url.startsWith(origin));
  const other = reqs.filter((r) => !r.url.startsWith(origin));
  const sum = (rs: Req[]) => rs.reduce((s, r) => s + r.bytes, 0);
  const atUsable = own.filter((r) => r.end <= usable);
  const kinds = new Map<string, Req[]>();
  for (const r of own) {
    const k = kindOf(new URL(r.url).pathname);
    kinds.set(k, [...(kinds.get(k) ?? []), r]);
  }
  console.log(
    `run ${run}${low ? ' (low)' : ''}${net ? ` @ ${net} Mbps / ${latency} ms` : ' unthrottled'}: usable ${(usable / 1000).toFixed(1)} s, LCP ${(lcp / 1000).toFixed(2)} s`,
  );
  console.log(
    `  by usable: ${mb(sum(atUsable))} MB in ${atUsable.length} requests; after ${idle} s idle: ${mb(sum(own))} MB in ${own.length} requests`,
  );
  console.log(
    '  ' +
      [...kinds.entries()]
        .sort((a, b) => sum(b[1]) - sum(a[1]))
        .map(([k, rs]) => `${k} ${mb(sum(rs))} MB (${rs.length})`)
        .join(', '),
  );
  if (other.length)
    console.log(
      `  other origins: ${mb(sum(other))} MB in ${other.length} requests (${[...new Set(other.map((r) => new URL(r.url).host))].join(', ')})`,
    );
  await browser.close();
}
