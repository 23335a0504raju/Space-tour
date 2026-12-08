/**
 * NASA public-domain 3D models for the belt (SC07), the project installations (SC08) and the craft
 * the ship passes between Earth, the Moon and Mars (SC07).
 * Source: https://github.com/nasa/NASA-3D-Resources (NASA media guidelines: no copyright, free use).
 *   node scripts/optimize-nasa-models.ts [output.glb …] [--fetch-only]
 * Named outputs rebuild only those (the others stay byte-identical); --fetch-only downloads only.
 * Downloads the GLBs into raw-assets/nasa-models/ (gitignored), then for each output:
 *   weld -> palette (merge flat-colour materials into one) -> join -> simplify -> Meshopt.
 * Craft whose look is in their maps (MAPS) keep them as ETC1S KTX2 (needs KTX-Software).
 * The merged palette keeps each craft at 1-2 draw calls instead of 16-33.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  join as joinMeshes,
  meshopt,
  palette,
  prune,
  simplify,
  weld,
} from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const RAW = join(ROOT, 'raw-assets', 'nasa-models');
const OUT = join(ROOT, 'public', 'assets', 'models');
const BASE = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models';

const SOURCES = {
  bennu: '1999%20RQ36%20asteroid/1999%20RQ36%20asteroid.glb',
  juno: 'Juno%20(B)/Juno%20(B).glb',
  landsat8: 'Landsat%208/Landsat%208.glb',
  voyager: 'Voyager%20Probe%20(A)/Voyager%20Probe%20(A).glb',
  // the craft along the legs Earth -> Moon -> Mars (approved by Raju 2026-12-08)
  iss: 'International%20Space%20Station%20(ISS)%20(A)/International%20Space%20Station%20(ISS)%20(A).glb',
  hubble: 'Hubble%20Space%20Telescope%20(A)/Hubble%20Space%20Telescope%20(A).glb',
  goes: 'Geostationary%20Operational%20Environmental%20Satellites/Geostationary%20Operational%20Environmental%20Satellites.glb',
  tdrs: 'Tracking%20and%20Data%20Relay%20Satellites%20(TDRS)%20(A)/Tracking%20and%20Data%20Relay%20Satellites%20(TDRS)%20(A).glb',
  lunarModule: 'Apollo%20Lunar%20Module/Apollo%20Lunar%20Module.glb',
  lro: 'Lunar%20Reconnaissance%20Orbiter%20(A)/Lunar%20Reconnaissance%20Orbiter%20(A).glb',
  mro: 'Mars%20Reconnaissance%20Orbiter%20(MRO)%20(A)/Mars%20Reconnaissance%20Orbiter%20(MRO)%20(A).glb',
  odyssey: 'Mars%20Odyssey/Mars%20Odyssey.glb',
} as const;

/** [source, output, target triangles] */
const JOBS: ReadonlyArray<readonly [keyof typeof SOURCES, string, number]> = [
  ['bennu', 'nasa_bennu_lo.glb', 320],
  ['bennu', 'nasa_bennu.glb', 9000],
  ['bennu', 'nasa_bennu_mid.glb', 2500],
  ['juno', 'nasa_juno.glb', 14000],
  ['landsat8', 'nasa_landsat8.glb', 16000],
  ['voyager', 'nasa_voyager.glb', 12000],
  ['iss', 'nasa_iss.glb', 7000],
  ['hubble', 'nasa_hubble.glb', 8000],
  ['goes', 'nasa_goes.glb', 8000],
  ['tdrs', 'nasa_tdrs.glb', 4000],
  ['lunarModule', 'nasa_lunar_module.glb', 10000],
  ['lro', 'nasa_lro.glb', 10000],
  ['mro', 'nasa_mro.glb', 12000],
  ['odyssey', 'nasa_odyssey.glb', 9000],
];

/**
 * The newer craft (SC07's legs). Painted spacecraft and solar cells are not mirrors: the sources set
 * metalness 0.5-1, which turned the ISS's blue arrays into grey reflections, so metalness goes to 0.
 * Primitives drawn with an invisible material (TDRS's "Transparency") are dropped. Only base-colour
 * maps are kept; WebP maps become PNG so KTX-Software can encode them (MAPS below).
 */
/**
 * Colours that read badly in space (linear RGB): the ISS's arrays are dark navy in the source and
 * vanished against black space, leaving only their frames; in sunlight they look gold.
 */
const RECOLOR: Partial<
  Record<keyof typeof SOURCES, Record<string, readonly [number, number, number]>>
> = {
  iss: { ISSSolarPanels: [0.42, 0.25, 0.08] },
};
async function cleanCraft(
  doc: Awaited<ReturnType<typeof io.read>>,
  key: keyof typeof SOURCES,
): Promise<void> {
  // the Lunar Module's file animates every node (135 clips), and flatten/join skip animated nodes:
  // it came out as 142 draw calls. The craft are static, so the clips go.
  // (an animation's channels outlive it and still hold their nodes: dispose them first)
  for (const anim of doc.getRoot().listAnimations()) {
    for (const channel of anim.listChannels()) channel.dispose();
    for (const sampler of anim.listSamplers()) sampler.dispose();
    anim.dispose();
  }
  // a mesh shared by several nodes is never joined (the Lunar Module came out as 149 draw calls):
  // give every node its own copy first
  const seen = new Set<unknown>();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    if (seen.has(mesh)) node.setMesh(mesh.clone());
    else seen.add(mesh);
  }
  for (const mat of doc.getRoot().listMaterials()) {
    const c = RECOLOR[key]?.[mat.getName()];
    if (c) mat.setBaseColorFactor([c[0], c[1], c[2], 1]);
  }
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const a = prim.getMaterial()?.getBaseColorFactor()[3] ?? 1;
      if (a < 0.1) prim.dispose();
    }
  for (const mat of doc.getRoot().listMaterials()) {
    mat.setNormalTexture(null);
    mat.setOcclusionTexture(null);
    mat.setEmissiveTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setMetallicFactor(0);
    mat.setRoughnessFactor(Math.max(0.55, mat.getRoughnessFactor()));
    mat.setAlphaMode('OPAQUE');
  }
  for (const tex of doc.getRoot().listTextures())
    if (tex.getMimeType() === 'image/webp') {
      const image = tex.getImage();
      if (image) tex.setImage(await sharp(Buffer.from(image)).png().toBuffer());
      tex.setMimeType('image/png').setURI(tex.getURI().replace(/\.webp$/i, '.png'));
    }
  // Untextured parts lose their own UVs, so palette() writes its colour lookup to TEXCOORD_0 (with
  // the source's TEXCOORD_0 still there it wrote TEXCOORD_1, which the attribute strip below then
  // dropped: every palette part sampled one texel and the ISS's arrays came out grey).
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives())
      if (!prim.getMaterial()?.getBaseColorTexture())
        for (const semantic of prim.listSemantics())
          if (semantic.startsWith('TEXCOORD_')) prim.setAttribute(semantic, null);
  for (const ext of doc.getRoot().listExtensionsUsed())
    if (ext.extensionName === 'EXT_texture_webp' || ext.extensionName === 'KHR_materials_specular')
      ext.dispose();
}
const CRAFT = new Set<string>([
  'iss',
  'hubble',
  'goes',
  'tdrs',
  'lunarModule',
  'lro',
  'mro',
  'odyssey',
]);
/** Craft whose look lives in their maps (atlases): the maps' largest side, encoded ETC1S KTX2. */
const MAPS: Partial<Record<keyof typeof SOURCES, number>> = {
  hubble: 512,
  lunarModule: 512,
  mro: 1024,
  odyssey: 512,
};
const GLTF = join(ROOT, 'node_modules', '.bin', 'gltf-transform');
const KTX_BIN = join(process.env['LOCALAPPDATA'] ?? '', 'Programs', 'KTX-Software', 'bin');
function run(args: string[]): void {
  const env = { ...process.env, PATH: `${KTX_BIN}${delimiter}${process.env['PATH'] ?? ''}` };
  const r = spawnSync(GLTF, args, { env, stdio: ['ignore', 'ignore', 'pipe'], shell: true });
  if (r.status !== 0)
    throw new Error(`gltf-transform ${args.join(' ')}
${r.stderr?.toString() ?? ''}`);
}

mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const [key, path] of Object.entries(SOURCES)) {
  const file = join(RAW, `${key}.glb`);
  if (existsSync(file)) continue;
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`${key}: HTTP ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log('downloaded', key);
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

const tris = (doc: Awaited<ReturnType<typeof io.read>>) => {
  let n = 0;
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) n += (p.getIndices()?.getCount() ?? 0) / 3;
  return Math.round(n);
};

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const jobs = args.includes('--fetch-only')
  ? []
  : JOBS.filter(([, out]) => only.length === 0 || only.includes(out));
for (const [key, out, target] of jobs) {
  const src = join(RAW, `${key}.glb`);
  const doc = await io.read(src);
  for (const ext of doc.getRoot().listExtensionsUsed())
    if (ext.extensionName === 'KHR_draco_mesh_compression') ext.dispose();
  const before = tris(doc);
  if (CRAFT.has(key)) await cleanCraft(doc, key);
  await doc.transform(dedup(), flatten());
  if (key !== 'bennu') await doc.transform(palette({ min: 2 }));
  // Split normals stop vertices welding, so nothing would simplify (and Bennu came out shredded).
  // Keep positions (and the palette UVs of the craft) only; normals are recomputed at load:
  // flat for the craft, smooth for the asteroid.
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives())
      for (const semantic of prim.listSemantics())
        if (semantic !== 'POSITION' && !(semantic === 'TEXCOORD_0' && key !== 'bennu'))
          prim.setAttribute(semantic, null);
  await doc.transform(weld(), joinMeshes(), prune());
  const start = tris(doc);
  for (const error of [0.01, 0.03, 0.06, 0.12]) {
    await doc.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, target / start), error }),
    );
    if (tris(doc) <= target * 1.15) break;
  }
  const file = join(OUT, out);
  const maps = MAPS[key];
  if (maps) {
    // textured craft: KTX2 maps through KTX-Software (as optimize-anime.ts), then Meshopt
    await doc.transform(prune());
    const scratch = mkdtempSync(join(tmpdir(), 'nasa-'));
    try {
      const t1 = join(scratch, '1.glb');
      const t2 = join(scratch, '2.glb');
      await io.write(t1, doc);
      run(['resize', t1, t2, '--width', String(maps), '--height', String(maps)]);
      run(['etc1s', t2, t1, '--quality', '200']);
      run(['meshopt', t1, file]);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  } else {
    doc.createExtension(EXTMeshoptCompression);
    await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(file, doc);
  }
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
  console.log(
    `${out}: ${before} -> ${tris(await io.read(file))} tris, ${doc.getRoot().listMaterials().length} materials, ${(statSync(file).size / 1024).toFixed(0)} KB, sha256 ${sha}`,
  );
}
