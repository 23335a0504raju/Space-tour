import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chapters } from '../../chapters/registry.ts';
import { CHAPTER_ASSETS } from './chapterAssets.ts';
import {
  criticalAssets,
  DECODERS,
  keptAssets,
  NOT_PRELOADED,
  PAGE_ASSETS,
  windowAssets,
} from './preload.ts';

const SRC = join(__dirname, '..', '..');
const PUBLIC = join(SRC, '..', 'public');
const tiers = ['balanced', 'low'] as const;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === 'spikes' || f === 'tools' ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) &&
      !f.endsWith('.test.ts') &&
      f !== 'chapterAssets.ts' &&
      f !== 'preload.ts'
      ? [p]
      : [];
  });
}

const mapped = (tier: 'balanced' | 'low') =>
  new Set(Object.values(CHAPTER_ASSETS).flatMap((v) => v[tier]));

describe('journey preload map', () => {
  it('accounts for every asset the journey code references', () => {
    const used = new Set<string>();
    for (const file of sources(SRC)) {
      for (const m of readFileSync(file, 'utf8').matchAll(/['"`](\/assets\/[^'"`]+)['"`]/g)) {
        if (m[1]) used.add(m[1]);
      }
    }
    expect(used.size).toBeGreaterThan(10);
    const known = new Set([
      ...mapped('balanced'),
      ...mapped('low'),
      ...PAGE_ASSETS,
      ...Object.keys(NOT_PRELOADED),
    ]);
    expect([...used].filter((u) => !known.has(u))).toEqual([]);
  });

  it('only lists files that exist', () => {
    const all = new Set([
      ...mapped('balanced'),
      ...mapped('low'),
      ...DECODERS,
      ...PAGE_ASSETS,
      ...Object.keys(NOT_PRELOADED),
    ]);
    expect([...all].filter((u) => !existsSync(join(PUBLIC, u)))).toEqual([]);
  });

  it('has every chapter, on both tiers, and keeps "not preloaded" out of it', () => {
    for (const c of chapters) {
      for (const t of tiers) expect(CHAPTER_ASSETS[c.id]?.[t].length ?? 0).toBeGreaterThan(0);
    }
    for (const t of tiers)
      expect(Object.keys(NOT_PRELOADED).filter((u) => mapped(t).has(u))).toEqual([]);
  });

  it('gives each tier only its own variants', () => {
    expect([...mapped('low')].filter((u) => /_4k\./.test(u))).toEqual([]);
    // the anime worlds' simplified copies are Low's (Bennu's _lo/_mid are belt detail levels, both tiers)
    expect([...mapped('balanced')].filter((u) => /anime_.*_lo\./.test(u))).toEqual([]);
  });
});

describe('download window', () => {
  it('starts with the decoders and the opening, per tier', () => {
    for (const t of tiers) {
      const c = criticalAssets(t);
      expect(c.slice(0, DECODERS.length)).toEqual(DECODERS);
      for (const u of CHAPTER_ASSETS['sc02-room']![t]) expect(c).toContain(u);
      expect(new Set(c).size).toBe(c.length);
    }
    expect(criticalAssets('balanced')).toContain('/assets/textures/milky_way_4k.ktx2');
    expect(criticalAssets('low')).toContain('/assets/textures/milky_way_2k.ktx2');
    expect(criticalAssets('low')).not.toContain('/assets/textures/milky_way_4k.ktx2');
  });

  it('wants the whole journey for the tier, from the visitor’s chapter on, then behind', () => {
    const i = chapters.findIndex((c) => c.id === 'sc07-outbound');
    const w = windowAssets(i, 'balanced');
    expect(w.slice(0, DECODERS.length)).toEqual(DECODERS);
    for (const c of chapters)
      for (const u of CHAPTER_ASSETS[c.id]!.balanced) expect(w).toContain(u);
    // the visitor's next chapters come before the ones left behind
    const next = CHAPTER_ASSETS['sc08-jupiter']!.balanced.find(
      (u) => !CHAPTER_ASSETS['sc02-room']!.balanced.includes(u),
    )!;
    const behind = CHAPTER_ASSETS['sc02-room']!.balanced.find(
      (u) => !chapters.slice(i).some((c) => CHAPTER_ASSETS[c.id]!.balanced.includes(u)),
    );
    if (behind) expect(w.indexOf(next)).toBeLessThan(w.indexOf(behind));
    expect(new Set(w).size).toBe(w.length);
  });

  it('never wants a file it would drop, at any chapter, on either tier', () => {
    for (const t of tiers)
      chapters.forEach((_, i) => {
        const keep = keptAssets(i, t);
        expect(windowAssets(i, t).filter((u) => !keep.has(u))).toEqual([]);
      });
  });

  it('keeps every chapter’s files, behind the visitor too', () => {
    const i = chapters.findIndex((c) => c.id === 'sc11a-discipline');
    expect(keptAssets(i, 'balanced').has('/assets/models/bridge.glb')).toBe(true);
  });
});
