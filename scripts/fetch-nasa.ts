/**
 * Downloads the NASA public-domain planet maps for SC06 (approved by Raju 2026-11-17) into
 * raw-assets/nasa/ (gitignored; raw downloads never ship) and encodes web versions into
 * public/assets/textures/ with KTX-Software:
 *   Earth day    Blue Marble Next Generation, July 2004, 5400×2700  → 4096×2048 + 2048×1024 KTX2
 *   Earth night  Black Marble 2016 colour, 3600×1800                → 2048×1024 KTX2
 *   Mars         Viking MDIM 2.1 colour mosaic (via Wikimedia Commons)    → 2048×1024 KTX2
 *   Moon         SVS CGI Moon Kit, LROC colour, 1K                  → 1024×512 KTX2
 *   Milky Way sky: Solar System Scope 8K star map (CC BY 4.0) → 4096×2048 + 2048×1024 UASTC KTX2
 *   Venus, Uranus, Neptune (SC10): Solar System Scope maps via Wikimedia Commons. These are CC BY 4.0
 *   (based on NASA data, colours adjusted), not public domain: credited in the Mission Brief footer.
 * All colour maps (sRGB), ETC1S, mipmapped. Prints sizes and SHA-256 for the asset register.
 * Outputs that already exist are kept (pass --force to re-encode them).
 *   node scripts/fetch-nasa.ts [--force]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const RAW = join(ROOT, 'raw-assets', 'nasa');
const OUT = join(ROOT, 'public', 'assets', 'textures');

/** etc1s-hq: the highest ETC1S quality, for 4K planet surfaces (same look as UASTC at a quarter the size). */
type Encoding = 'etc1s' | 'etc1s-hq' | 'uastc';
interface Source {
  id: string;
  url: string;
  file: string;
  /** Default encoding of the outputs (ETC1S). */
  encode?: Encoding;
  /**
   * [file, size, encoding?]. Measured on Mars at 4K (2026-12-08): UASTC 9 MB (5.6 MB with RDO),
   * ETC1S at top quality 1.5 MB and indistinguishable on a planet surface at 1:1. UASTC stays for
   * smooth gradients (Uranus, Neptune, the sky), where ETC1S shows blocks.
   */
  outputs: ReadonlyArray<readonly [string, string, Encoding?]>;
  /** Turns the download into the image that is encoded (returns its path). */
  prepare?: (raw: string) => Promise<string>;
}

const SOURCES: Source[] = [
  {
    id: 'earth_day',
    url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x5400x2700.jpg',
    file: 'world.topo.bathy.200407.3x5400x2700.jpg',
    outputs: [
      ['earth_day_4k.ktx2', '4096x2048'],
      ['earth_day_2k.ktx2', '2048x1024'],
    ],
  },
  {
    id: 'earth_night',
    url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg',
    file: 'BlackMarble_2016_01deg.jpg',
    outputs: [['earth_night_2k.ktx2', '2048x1024']],
  },
  {
    id: 'moon',
    url: 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_1k.jpg',
    file: 'lroc_color_poles_1k.jpg',
    outputs: [['moon_1k.ktx2', '1024x512']],
  },
  {
    id: 'mars',
    // Viking MDIM 2.1 colorized global mosaic (NASA/JPL/USGS, public domain) via Wikimedia Commons
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Mars_Viking_MDIM21_ClrMosaic_1km.jpg?width=2048',
    file: 'mars_viking_mdim21_2048.jpg',
    outputs: [['mars_2k.ktx2', '2048x1024']],
  },
  {
    id: 'jupiter',
    // Cassini narrow-angle cylindrical map, PIA07782 (NASA/JPL/SSI), via Wikimedia Commons
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg?width=2048',
    file: 'jupiter_pia07782_2048.jpg',
    outputs: [['jupiter_2k.ktx2', '2048x1024']],
  },
  {
    id: 'venus',
    // cloud tops (what Venus looks like from space); Solar System Scope, CC BY 4.0, via Commons
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_venus_atmosphere.jpg',
    file: 'sss_2k_venus_atmosphere.jpg',
    outputs: [['venus_1k.ktx2', '1024x512']],
  },
  {
    id: 'uranus',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_uranus.jpg',
    file: 'sss_2k_uranus.jpg',
    outputs: [['uranus_1k.ktx2', '1024x512']],
  },
  {
    id: 'neptune',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_neptune.jpg',
    file: 'sss_2k_neptune.jpg',
    outputs: [['neptune_1k.ktx2', '1024x512']],
  },
  {
    id: 'milky_way',
    // the whole sky as a photograph (galactic plane horizontal, core at the centre); Solar System
    // Scope, CC BY 4.0, via Commons. UASTC: ETC1S smeared the faint nebulae into blocks and tinted
    // them green (compared 2026-12-08). Only the bake source (DeepSky.tsx): freed after the bake.
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_stars_milky_way.jpg',
    file: 'sss_8k_stars_milky_way.jpg',
    encode: 'uastc',
    outputs: [
      ['milky_way_4k.ktx2', '4096x2048'],
      ['milky_way_2k.ktx2', '2048x1024'],
    ],
  },
  // ── The solar-system tour (docs/REALISM_PLAN.md step 2, 2026-12-08) ────────────────────────
  // Planets the ship passes close by get a 4K UASTC map (Balanced) and a 2K ETC1S one (Low).
  // Solar System Scope maps (CC BY 4.0, based on NASA mission data) via Wikimedia Commons; Pluto
  // is NASA's own New Horizons map (public domain), coloured and completed by preparePluto.
  {
    id: 'tour_mercury',
    // a look back at launch, small: 2K is enough
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_mercury.jpg',
    file: 'sss_2k_mercury.jpg',
    outputs: [['planet_mercury_2k.ktx2', '2048x1024']],
  },
  {
    id: 'tour_venus',
    // cloud tops; a look back at launch
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_venus_atmosphere.jpg',
    file: 'sss_2k_venus_atmosphere.jpg',
    outputs: [['planet_venus_2k.ktx2', '2048x1024']],
  },
  {
    id: 'tour_moon',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_moon.jpg',
    file: 'sss_8k_moon.jpg',
    outputs: [
      ['planet_moon_4k.ktx2', '4096x2048', 'etc1s-hq'],
      ['planet_moon_2k.ktx2', '2048x1024'],
    ],
  },
  {
    id: 'tour_mars',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_mars.jpg',
    file: 'sss_8k_mars.jpg',
    outputs: [
      ['planet_mars_4k.ktx2', '4096x2048', 'etc1s-hq'],
      ['planet_mars_2k.ktx2', '2048x1024'],
    ],
  },
  {
    id: 'tour_jupiter',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_jupiter.jpg',
    file: 'sss_4k_jupiter.jpg',
    outputs: [
      ['planet_jupiter_4k.ktx2', '4096x2048', 'etc1s-hq'],
      ['planet_jupiter_2k.ktx2', '2048x1024'],
    ],
  },
  {
    id: 'tour_saturn',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_saturn.jpg',
    file: 'sss_4k_saturn.jpg',
    outputs: [
      ['planet_saturn_4k.ktx2', '4096x2048', 'etc1s-hq'],
      ['planet_saturn_2k.ktx2', '2048x1024'],
    ],
  },
  {
    id: 'tour_saturn_ring',
    // colour + alpha strip, inner edge on the left (radial), kept RGBA
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_8k_saturn_ring_alpha.png',
    file: 'sss_8k_saturn_ring_alpha.png',
    outputs: [['planet_saturn_ring.ktx2', '4096x256', 'uastc']],
  },
  {
    id: 'tour_uranus',
    // the largest map there is (2K); UASTC, as it fills the frame on the pass
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_uranus.jpg',
    file: 'sss_2k_uranus.jpg',
    outputs: [['planet_uranus_2k.ktx2', '2048x1024', 'uastc']],
  },
  {
    id: 'tour_neptune',
    url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Solarsystemscope_texture_2k_neptune.jpg',
    file: 'sss_2k_neptune.jpg',
    outputs: [['planet_neptune_2k.ktx2', '2048x1024', 'uastc']],
  },
  {
    id: 'tour_pluto',
    // "Pluto: A Global Perspective", PIA20658 (NASA/JHUAPL/SwRI, public domain), 2400x1200 greyscale
    url: 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia20/pia20658/PIA20658.jpg',
    file: 'pluto/PIA20658.jpg',
    prepare: preparePluto,
    outputs: [['planet_pluto_2k.ktx2', '2048x1024', 'etc1s-hq']],
  },
];

const force = process.argv.includes('--force');

const ktxBin = join(process.env['LOCALAPPDATA'] ?? '', 'Programs', 'KTX-Software', 'bin');
const env = { ...process.env, PATH: `${process.env['PATH'] ?? ''}${delimiter}${ktxBin}` };
const kb = (p: string) => `${(statSync(p).size / 1024).toFixed(0)} KB`;

/**
 * Pluto: NASA's global map (PIA20658) is greyscale, and its southern third is black (that hemisphere
 * was in polar night during the 2015 flyby). Fill the gap with low-contrast terrain borrowed from
 * another longitude (fading toward a mean tone near the pole, which the tour keeps on the night side),
 * then colour it with Pluto's own muted palette, as in New Horizons' colour images: red-brown dark
 * plains (Cthulhu), tan and grey midlands, the cream "heart", a blue-grey north.
 */
async function preparePluto(raw: string): Promise<string> {
  const out = join(RAW, 'pluto', 'pluto_colour.png');
  if (existsSync(out) && !force) return out;
  const { data, info } = await sharp(raw).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const ch = info.channels;
  const at = (x: number, y: number) => (data[(y * W + x) * ch] ?? 0) / 255;

  // normalise the imaged part (2nd–98th percentile)
  const hist = new Array<number>(256).fill(0);
  let n = 0;
  for (let i = 0; i < W * H; i += 1) {
    const v = data[i * ch] ?? 0;
    if (v > 6) {
      hist[v] = (hist[v] ?? 0) + 1;
      n += 1;
    }
  }
  const pct = (q: number) => {
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v] ?? 0;
      if (acc >= q * n) return v / 255;
    }
    return 1;
  };
  const lo = pct(0.01);
  const hi = pct(0.995);
  let mean = 0;
  for (let v = 0; v < 256; v += 1) mean += ((hist[v] ?? 0) * v) / 255;
  mean = (mean / n - lo) / (hi - lo);

  // each column's lowest imaged row
  const edges = new Int32Array(W);
  for (let x = 0; x < W; x += 1) {
    let edge = H - 1;
    while (edge > 0 && at(x, edge) < 6 / 255) edge -= 1;
    edges[x] = Math.max(1, edge - 12); // skip the dark fringe along the edge
  }
  const norm = (v: number) => (v - lo) / (hi - lo);
  const lum = new Float32Array(W * H);
  for (let x = 0; x < W; x += 1) {
    const edge = edges[x] ?? 1;
    // the fill borrows terrain from another longitude (a mirror read as a reflection), at low
    // contrast, fading to the mean tone toward the pole
    const xs = (x + Math.round(W * 0.41)) % W;
    const es = edges[xs] ?? 1;
    for (let y = 0; y < H; y += 1) {
      let v: number;
      if (y <= edge) v = norm(at(x, y));
      else {
        const d = y - edge;
        const sy = Math.max(0, es - 12 - (d % Math.max(1, Math.floor(es * 0.45))));
        const f = d / Math.max(1, H - 1 - edge);
        const borrowed = mean + (norm(at(xs, sy)) - mean) * 0.45;
        // the terrain just above the edge carries on down and gives way slowly (a quick switch
        // showed a hard line where the red band met the fill)
        const r = Math.min(1, d / 140);
        const seam = r * r * (3 - 2 * r);
        let above = 0;
        for (let k = 0; k < 16; k += 1) above += norm(at(x, Math.max(0, edge - k * 3)));
        above /= 16;
        v = (above * (1 - seam) + borrowed * seam) * (1 - 0.6 * f) + mean * 0.6 * f;
      }
      lum[y * W + x] = Math.min(1, Math.max(0, v));
    }
  }
  // soften the filled part (borrowed bands and the wrap showed as stripes): a blurred copy below
  // each column's edge, blended in over 30 rows
  const blurred = await sharp(Buffer.from(lum.map((v) => Math.round(v * 255))), {
    raw: { width: W, height: H, channels: 1 },
  })
    .blur(9)
    .raw()
    .toBuffer({ resolveWithObject: true });
  // (sharp hands one-channel input back as three channels)
  const bc = blurred.info.channels;
  for (let x = 0; x < W; x += 1) {
    const edge = edges[x] ?? 1;
    for (let y = edge + 1; y < H; y += 1) {
      const k = Math.min(1, (y - edge) / 30);
      const i = y * W + x;
      lum[i] = (lum[i] ?? 0) * (1 - k) + ((blurred.data[i * bc] ?? 0) / 255) * k;
    }
  }

  // palette by brightness (display-space sRGB): red-brown plains, tan and grey midlands, cream
  // ices; a blue-grey cast over the north; a quarter of the plain grey kept so the colour stays
  // muted, as in the real colour images (a full palette turned it into red stains on white)
  const stops: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.0, 0.27, 0.1, 0.06],
    [0.25, 0.5, 0.25, 0.15],
    [0.45, 0.6, 0.49, 0.44],
    [0.65, 0.74, 0.7, 0.67],
    [0.85, 0.9, 0.87, 0.82],
    [1.0, 0.97, 0.95, 0.9],
  ];
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y += 1) {
    const lat = 90 - (180 * (y + 0.5)) / H;
    const polar = Math.min(1, Math.max(0, (lat - 35) / 35));
    for (let x = 0; x < W; x += 1) {
      const v = lum[y * W + x] ?? 0;
      let i = 1;
      while (i < stops.length - 1 && v > stops[i]![0]) i += 1;
      const a = stops[i - 1]!;
      const b = stops[i]!;
      const t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
      let r = a[1] + (b[1] - a[1]) * t;
      let g = a[2] + (b[2] - a[2]) * t;
      let bl = a[3] + (b[3] - a[3]) * t;
      const grey = 0.12 + 0.82 * v;
      r = r * 0.75 + grey * 0.25;
      g = g * 0.75 + grey * 0.25;
      bl = bl * 0.75 + grey * 0.25;
      const k = polar * 0.55;
      r = r * (1 - k) + grey * 0.78 * k;
      g = g * (1 - k) + grey * 0.82 * k;
      bl = bl * (1 - k) + grey * 0.98 * k;
      const o = (y * W + x) * 3;
      rgb[o] = Math.round(Math.min(1, r) * 255);
      rgb[o + 1] = Math.round(Math.min(1, g) * 255);
      rgb[o + 2] = Math.round(Math.min(1, bl) * 255);
    }
  }
  await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
    .png()
    .toFile(out);
  return out;
}

mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

for (const s of SOURCES) {
  const raw = join(RAW, s.file);
  if (!existsSync(raw)) {
    // Wikimedia rate-limits bursts: a pause before each download
    await new Promise((r) => setTimeout(r, 2000));
    // Wikimedia asks automated clients for a descriptive User-Agent
    const res = await fetch(s.url, { headers: { 'User-Agent': 'portfolio-asset-fetch/1.0' } });
    if (!res.ok) throw new Error(`${s.url}: HTTP ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) throw new Error(`${s.url}: unexpected content-type ${type}`);
    writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  }
  const sha = createHash('sha256').update(readFileSync(raw)).digest('hex');
  console.log(`raw     ${s.file}  ${kb(raw)}  sha256 ${sha}`);
  const input = s.prepare ? await s.prepare(raw) : raw;
  for (const [name, size, enc] of s.outputs) {
    const out = join(OUT, name);
    if (existsSync(out) && !force) {
      console.log(`  kept  ${name}  ${kb(out)}`);
      continue;
    }
    const r = spawnSync(
      'toktx',
      [
        '--t2',
        ...{
          uastc: ['--encode', 'uastc', '--uastc_quality', '2', '--zcmp', '19'],
          'etc1s-hq': ['--encode', 'etc1s', '--clevel', '4', '--qlevel', '255'],
          etc1s: ['--encode', 'etc1s', '--clevel', '2', '--qlevel', '200'],
        }[enc ?? s.encode ?? 'etc1s'],
        '--genmipmap',
        '--resize',
        size,
        '--assign_oetf',
        'srgb',
        out,
        input,
      ],
      // toktx is a plain executable: no shell (avoids unescaped-argument issues)
      { env, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    if (r.status !== 0) throw new Error(`toktx ${name}\n${r.stderr?.toString() ?? ''}`);
    console.log(`  →     ${name}  ${size}  ${kb(out)}`);
  }
}
