#!/usr/bin/env node
/**
 * Build optimized WebP texture sets from the originals in assets-src/textures.
 * Outputs:
 *   apps/studio/src/assets/textures/<name>.webp       "full" tier (1024² by default; see FULL_OVERRIDES)
 *   apps/studio/src/assets/textures/512/<name>.webp   512² tier (low tier + fast first textured paint)
 *   apps/studio/src/assets/textures/manifest.json
 *
 * Byte budgets (measured by this script):
 *   - 512² pair  ≤ ~160 KB per species  → first textured frame stays under 450 KB gzip (HTML+JS+CSS ≈ 270 KB)
 *   - full pair  ≈ 350 KB per species or less (oak ≈ 281 KB, pine ≈ 352 KB, willow ≈ 217 KB)
 *
 * The pine atlas is noisy RGBA detail that WebP cannot compress below ~200 KB at 1024², so its
 * "full" tier is encoded at 704² × q76 and its bark at q54; every other species keeps 1024².
 */
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'assets-src/textures');
const outDir = path.join(root, 'apps/studio/src/assets/textures');
const out512 = path.join(outDir, '512');

// Tier defaults. 512² trims a little more quality since it is the low-tier / fast-first-paint asset.
const FULL = {
  bark: { size: 1024, quality: 62, effort: 6, smartSubsample: true },
  leaf: { size: 1024, quality: 76, effort: 6, alphaQuality: 92, smartSubsample: true }
};
const SMALL = {
  bark: { size: 512, quality: 68, effort: 6, smartSubsample: true },
  leaf: { size: 512, quality: 76, effort: 6, alphaQuality: 92, smartSubsample: true }
};
// Per-file overrides for the full tier to keep every species pair near the ~350 KB budget.
const FULL_OVERRIDES = {
  bark_pine_albedo: { quality: 54 },
  leaf_pine_atlas: { size: 704, quality: 76 }
};

function kindOf(file) {
  return file.startsWith('bark_') ? 'bark' : 'leaf';
}

async function main() {
  await mkdir(out512, { recursive: true });
  const files = (await readdir(srcDir)).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  const manifest = {};
  let totalFull = 0, totalSmall = 0, totalSource = 0;
  const rows = [];
  const pairBytes = {}; // species → { full, small }

  for (const file of files) {
    const base = file.replace(/\.(jpe?g|png|webp)$/i, '');
    const kind = kindOf(file);
    const input = path.join(srcDir, file);

    for (const [tier, dir, baseOpts, overrides] of [
      ['full', outDir, FULL[kind], FULL_OVERRIDES[base] || {}],
      ['small', out512, SMALL[kind], {}]
    ]) {
      const opts = { ...baseOpts, ...overrides };
      const size = opts.size;
      delete opts.size;
      const out = path.join(dir, `${base}.webp`);
      await sharp(input).rotate().resize(size, size, { fit: 'fill' }).webp(opts).toFile(out);
      if (tier === 'full') rows.push({ file: `${base}.webp`, tier: 'full', size: `${size}²`, quality: opts.quality });
      else rows.push({ file: `${base}.webp`, tier: '512', size: '512²', quality: opts.quality });
    }

    const main = path.join(outDir, `${base}.webp`);
    const small = path.join(out512, `${base}.webp`);
    const [a, b] = await Promise.all([stat(main), stat(small)]);
    const orig = await stat(input);
    totalFull += a.size; totalSmall += b.size; totalSource += orig.size;

    // measure the real pixel dimensions of the full-tier WebP
    const meta = await sharp(main).metadata();
    manifest[`${base}.webp`] = {
      source: `assets-src/textures/${file}`,
      width: meta.width, height: meta.height,
      bytes: a.size, bytes512: b.size
    };
    const species = (base.match(/(oak|pine|willow)/) || [])[1];
    if (species) {
      pairBytes[species] ||= { full: 0, small: 0 };
      pairBytes[species].full += a.size;
      pairBytes[species].small += b.size;
    }
    rows[rows.length - 2].sourceKB = Math.round(orig.size / 1024);
    rows[rows.length - 2].kb = Math.round(a.size / 1024);
    rows[rows.length - 1].kb = Math.round(b.size / 1024);
  }

  await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.table(rows);
  console.log(`Full tier:  ${(totalFull / 1024).toFixed(0)} KB total · pairs: ` +
    Object.entries(pairBytes).map(([s, v]) => `${s} ${Math.round(v.full / 1024)} KB`).join(' · '));
  console.log(`512² tier:  ${(totalSmall / 1024).toFixed(0)} KB total · pairs: ` +
    Object.entries(pairBytes).map(([s, v]) => `${s} ${Math.round(v.small / 1024)} KB`).join(' · '));
  console.log(`Original sources: ${Math.round(totalSource / 1024)} KB total (no longer shipped; Studio fetches WebP on demand)`);
}

main().catch(err => { console.error(err); process.exit(1); });
