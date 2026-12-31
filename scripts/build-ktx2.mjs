#!/usr/bin/env node
/**
 * Optional GPU-compressed texture pipeline.
 *
 *   npm run build:ktx2
 *
 * Requires KTX-Software (`toktx` on PATH — https://github.com/KhronosGroup/KTX-Software).
 * Encodes the 6 studio textures to KTX2/Basis Universal into apps/studio/public/textures-ktx2/.
 * ETC1S gives the smallest download; UASTC gives higher quality for normal/data maps.
 *
 * NOTE: the Studio runtime derives normal / thickness / roughness data maps on the CPU from
 * the albedo pixels, so KTX2 albedo files are intended for engine / custom-shader pipelines
 * (and are the input to a future pre-baked KTX2 data channel). The default Studio build uses WebP.
 */
import { spawnSync } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'assets-src/textures');
const outDir = path.join(root, 'apps/studio/public/textures-ktx2');

function hasToktx() {
  const r = spawnSync('toktx', ['--version'], { stdio: 'ignore' });
  return r.status === 0;
}

async function main() {
  if (!hasToktx()) {
    console.error('toktx was not found on PATH.');
    console.error('Install KTX-Software first: https://github.com/KhronosGroup/KTX-Software/releases');
    process.exit(1);
  }
  await mkdir(outDir, { recursive: true });
  const files = (await readdir(srcDir)).filter(f => /\.(jpe?g|png)$/i.test(f)).sort();
  for (const file of files) {
    const base = file.replace(/\.(jpe?g|png)$/i, '');
    const isLeaf = file.startsWith('leaf_');
    const out = path.join(outDir, `${base}.ktx2`);
    // Leaf atlases are sRGB RGBA; bark is sRGB RGB. ETC1S for smallest download.
    const args = ['--t2', '--encode', 'etc1s', '--genmipmap', '--zcmp', '15',
      ...(isLeaf ? [] : []), path.join(srcDir, file), out];
    const r = spawnSync('toktx', args, { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`toktx failed for ${file}`);
    console.log(`✓ ${base}.ktx2`);
  }
  console.log('Done. Files written to apps/studio/public/textures-ktx2/');
}

main().catch(err => { console.error(err); process.exit(1); });
