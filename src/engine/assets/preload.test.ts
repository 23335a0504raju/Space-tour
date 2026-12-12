import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chapters } from '../../chapters/registry.ts';
import { CHAPTER_ASSETS } from './chapterAssets.ts';
import {
  AHEAD,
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

  it('covers the visitor’s chapter and the next AHEAD, after the opening', () => {
    const i = chapters.findIndex((c) => c.id === 'sc07-outbound');
    const w = windowAssets(i, 'balanced');
    expect(w.slice(0, DECODERS.length)).toEqual(DECODERS);
    // everything the window wants is kept, or it would be fetched, dropped and fetched again
    const keep = keptAssets(i, 'balanced');
    expect(w.filter((u) => !keep.has(u))).toEqual([]);
    for (const c of chapters.slice(i, i + AHEAD + 1))
      for (const u of CHAPTER_ASSETS[c.id]!.balanced) expect(w).toContain(u);
    const beyond = chapters[i + AHEAD + 1]!;
    const onlyBeyond = CHAPTER_ASSETS[beyond.id]!.balanced.filter(
      (u) =>
        !chapters.slice(0, i + AHEAD + 1).some((c) => CHAPTER_ASSETS[c.id]!.balanced.includes(u)),
    );
    for (const u of onlyBeyond) expect(w).not.toContain(u);
  });

  it('never wants a file it would drop, at any chapter, on either tier', () => {
    for (const t of tiers)
      chapters.forEach((_, i) => {
        const keep = keptAssets(i, t);
        expect(windowAssets(i, t).filter((u) => !keep.has(u))).toEqual([]);
      });
  });

  it('keeps what the window needs, and drops what only chapters far behind need', () => {
    const i = chapters.findIndex((c) => c.id === 'sc11a-discipline');
    const keep = keptAssets(i, 'balanced');
    for (const u of windowAssets(i, 'balanced').filter(
      (u) => !criticalAssets('balanced').includes(u),
    ))
      expect(keep.has(u)).toBe(true);
    // the room is far behind by SC11a
    expect(keep.has('/assets/models/bridge.glb')).toBe(
      chapters
        .slice(i - 2, i + AHEAD + 1)
        .some((c) => CHAPTER_ASSETS[c.id]!.balanced.includes('/assets/models/bridge.glb')),
    );
  });
});
