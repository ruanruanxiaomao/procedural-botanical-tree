/**
 * Dependency-free GLB (glTF 2.0 binary) writer.
 *
 * Two foliage modes:
 *  - "compat"    : every leaf is CPU-baked and merged into one indexed mesh with standard PBR
 *                  material (alpha mask + double sided). Opens identically in Blender, Unity,
 *                  Godot, Unreal. Largest file, highest fidelity.
 *  - "instanced" : one folded-leaf mesh per atlas quadrant, leaves encoded with
 *                  EXT_mesh_gpu_instancing (TRANSLATION/ROTATION/SCALE). 4–8× smaller, supported by
 *                  modern glTF loaders. Droop is folded into the shared blade in this mode.
 */
import type { TreeParams } from '../presets/index.js';
import type { TreeBuildData } from '../tree/generate.js';
import { bakeLeaves, bakeLeafInstances } from './bake.js';
import { LEAF_N } from './bake.js';

export interface GlbTextureInput {
  /** PNG bytes (top row first). */
  png: Uint8Array;
  name?: string;
}

export interface ExportGlbOptions {
  mode?: 'compat' | 'instanced';
  leafTexture?: GlbTextureInput | null;
  barkTexture?: GlbTextureInput | null;
  /** Fallback leaf material colour when no leaf texture is supplied. */
  leafColor?: [number, number, number];
  barkColor?: [number, number, number];
  generator?: string;
}

const COMPONENT = { FLOAT: 5126, UINT: 5125, USHORT: 5123 } as const;
const TARGET = { ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963 } as const;

class GlbBuilder {
  json: any;
  chunks: Uint8Array[] = [];
  byteLength = 0;

  constructor(generator: string) {
    this.json = {
      asset: { version: '2.0', generator },
      extensionsUsed: [] as string[],
      scene: 0, scenes: [{ name: 'Tree', nodes: [] as number[] }],
      nodes: [] as any[], meshes: [] as any[], materials: [] as any[],
      accessors: [] as any[], bufferViews: [] as any[],
      buffers: [{ byteLength: 0 }]
    };
  }

  addView(data: ArrayBufferView, target?: number): number {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) { this.chunks.push(new Uint8Array(pad)); this.byteLength += pad; }
    const view = { buffer: 0, byteOffset: this.byteLength, byteLength: bytes.byteLength, ...(target ? { target } : {}) };
    this.chunks.push(bytes);
    this.byteLength += bytes.byteLength;
    this.json.bufferViews.push(view);
    return this.json.bufferViews.length - 1;
  }

  addAccessor(data: ArrayBufferView, componentType: number, count: number, type: string, opts: { target?: number; minMax?: boolean } = {}): number {
    const bufferView = this.addView(data, opts.target);
    const acc: any = { bufferView, componentType, count, type };
    if (opts.minMax) {
      const arr = data as unknown as ArrayLike<number>;
      const comps = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : type === 'VEC4' ? 4 : 1;
      const min = new Array(comps).fill(Infinity), max = new Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) for (let c = 0; c < comps; c++) {
        const v = arr[i * comps + c]; if (v < min[c]) min[c] = v; if (v > max[c]) max[c] = v;
      }
      acc.min = min; acc.max = max;
    }
    this.json.accessors.push(acc);
    return this.json.accessors.length - 1;
  }

  addTexture(tex: GlbTextureInput): number {
    const png = tex.png;
    const view = this.addView(png);
    this.json.images = this.json.images || [];
    this.json.textures = this.json.textures || [];
    this.json.samplers = this.json.samplers || [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    const image = this.json.images.length;
    this.json.images.push({ bufferView: view, mimeType: 'image/png', ...(tex.name ? { name: tex.name } : {}) });
    this.json.textures.push({ source: image, sampler: 0 });
    return this.json.textures.length - 1;
  }

  addMaterial(mat: any): number { this.json.materials.push(mat); return this.json.materials.length - 1; }
  addMesh(mesh: any): number { this.json.meshes.push(mesh); return this.json.meshes.length - 1; }
  addNode(node: any): number { this.json.nodes.push(node); return this.json.nodes.length - 1; }

  finish(): Uint8Array {
    this.json.buffers[0].byteLength = this.byteLength;
    if (!this.json.extensionsUsed.length) delete this.json.extensionsUsed;
    if (!this.json.images) { delete this.json.images; delete this.json.textures; delete this.json.samplers; }
    const binPad = (4 - (this.byteLength % 4)) % 4;
    const binLen = this.byteLength + binPad;
    const jsonBytes = new TextEncoder().encode(JSON.stringify(this.json));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const jsonLen = jsonBytes.byteLength + jsonPad;
    const total = 12 + 8 + jsonLen + 8 + binLen;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4E4F534A, true);
    out.set(jsonBytes, 20);
    out.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLen);
    const binStart = 20 + jsonLen;
    dv.setUint32(binStart, binLen, true); dv.setUint32(binStart + 4, 0x004E4942, true);
    let p = binStart + 8;
    for (const c of this.chunks) { out.set(c, p); p += c.byteLength; }
    return out;
  }
}

function addFloatAccessor(b: GlbBuilder, arr: Float32Array, type: string, count: number, opts: { target?: number; minMax?: boolean } = {}): number {
  return b.addAccessor(arr, COMPONENT.FLOAT, count, type, opts);
}

/**
 * Build a GLB from a generated tree. Textures are embedded as PNG buffer views.
 */
export function buildGLB(build: TreeBuildData, params: TreeParams, opts: ExportGlbOptions = {}): Uint8Array {
  const mode = opts.mode ?? 'compat';
  const b = new GlbBuilder(opts.generator ?? 'Arbor Atelier procedural-botanical-tree');

  // ---- textures & materials ----
  const leafTexIndex = opts.leafTexture ? b.addTexture(opts.leafTexture) : -1;
  const barkTexIndex = opts.barkTexture ? b.addTexture(opts.barkTexture) : -1;
  const leafColor = opts.leafColor ?? [0.30, 0.42, 0.16];
  const barkColor = opts.barkColor ?? [0.32, 0.24, 0.16];

  const leafMat = b.addMaterial({
    name: 'Foliage',
    doubleSided: true,
    alphaMode: 'MASK',
    alphaCutoff: 0.42,
    pbrMetallicRoughness: {
      metallicFactor: 0, roughnessFactor: 0.68,
      ...(leafTexIndex >= 0 ? { baseColorTexture: { index: leafTexIndex } } : { baseColorFactor: [...leafColor, 1] })
    }
  });
  const barkMat = b.addMaterial({
    name: 'Bark',
    pbrMetallicRoughness: {
      metallicFactor: 0, roughnessFactor: 1,
      ...(barkTexIndex >= 0 ? { baseColorTexture: { index: barkTexIndex } } : { baseColorFactor: [...barkColor, 1] })
    }
  });

  // ---- branch mesh ----
  {
    const br = build.branch;
    const vcount = br.position.length / 3;
    const aPos = addFloatAccessor(b, br.position, 'VEC3', vcount, { target: TARGET.ARRAY_BUFFER, minMax: true });
    const aNor = addFloatAccessor(b, br.normal, 'VEC3', vcount, { target: TARGET.ARRAY_BUFFER });
    const aUv = addFloatAccessor(b, br.uv, 'VEC2', vcount, { target: TARGET.ARRAY_BUFFER });
    const aIdx = b.addAccessor(br.index, COMPONENT.UINT, br.index.length, 'SCALAR', { target: TARGET.ELEMENT_ARRAY_BUFFER });
    const mesh = b.addMesh({ name: 'BarkMesh', primitives: [{ attributes: { POSITION: aPos, NORMAL: aNor, TEXCOORD_0: aUv }, indices: aIdx, material: barkMat }] });
    const node = b.addNode({ name: 'trunk_and_roots', mesh });
    b.json.scenes[0].nodes.push(node);
  }

  // ---- foliage ----
  if (build.leaves && build.leafBase) {
    if (mode === 'compat') {
      const baked = bakeLeaves(build.leaves, build.leafBase, params);
      // glTF V is top-down: flip V once here.
      for (let i = 1; i < baked.uv.length; i += 2) baked.uv[i] = 1 - baked.uv[i];
      const aPos = addFloatAccessor(b, baked.position, 'VEC3', baked.vertexCount, { target: TARGET.ARRAY_BUFFER, minMax: true });
      const aNor = addFloatAccessor(b, baked.normal, 'VEC3', baked.vertexCount, { target: TARGET.ARRAY_BUFFER });
      const aUv = addFloatAccessor(b, baked.uv, 'VEC2', baked.vertexCount, { target: TARGET.ARRAY_BUFFER });
      const aCol = addFloatAccessor(b, baked.color, 'VEC3', baked.vertexCount, { target: TARGET.ARRAY_BUFFER });
      const aIdx = b.addAccessor(baked.index, COMPONENT.UINT, baked.index.length, 'SCALAR', { target: TARGET.ELEMENT_ARRAY_BUFFER });
      const mesh = b.addMesh({
        name: 'FoliageBaked', primitives: [{
          attributes: { POSITION: aPos, NORMAL: aNor, TEXCOORD_0: aUv, COLOR_0: aCol }, indices: aIdx, material: leafMat, mode: 4
        }]
      });
      const node = b.addNode({ name: 'foliage_baked', mesh, extras: { leaves: baked.leafCount, triangles: baked.triangleCount } });
      b.json.scenes[0].nodes.push(node);
    } else {
      if (!b.json.extensionsUsed.includes('EXT_mesh_gpu_instancing')) b.json.extensionsUsed.push('EXT_mesh_gpu_instancing');
      const inst = bakeLeafInstances(build.leaves, params);
      const base = build.leafBase;
      // single folded-leaf template: 6 verts, 12 indices (first leaf of the cluster geometry)
      const templatePos = base.position.subarray(0, 18);
      const templateNor = base.normal.subarray(0, 18);
      const templateUv = base.uv.subarray(0, 12);
      const templateIdx = base.index.subarray(0, 12);
      for (let q = 0; q < 4; q++) {
        const ids: number[] = [];
        for (let i = 0; i < inst.count; i++) if (inst.quadrant[i] === q) ids.push(i);
        if (!ids.length) continue;
        const n = ids.length;
        const tr = new Float32Array(n * 3), ro = new Float32Array(n * 4), sc = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) {
          const i = ids[k];
          tr[k * 3] = inst.translation[i * 3]; tr[k * 3 + 1] = inst.translation[i * 3 + 1]; tr[k * 3 + 2] = inst.translation[i * 3 + 2];
          ro[k * 4] = inst.rotation[i * 4]; ro[k * 4 + 1] = inst.rotation[i * 4 + 1]; ro[k * 4 + 2] = inst.rotation[i * 4 + 2]; ro[k * 4 + 3] = inst.rotation[i * 4 + 3];
          sc[k * 3] = inst.scale[i * 3]; sc[k * 3 + 1] = inst.scale[i * 3 + 1]; sc[k * 3 + 2] = inst.scale[i * 3 + 2];
        }
        // quadrant atlas UVs (glTF V flipped)
        const uvs = new Float32Array(12);
        const ox = (q % 2) * 0.5, oy = Math.floor(q / 2) * 0.5;
        for (let v = 0; v < 6; v++) {
          uvs[v * 2] = templateUv[v * 2] * 0.5 + ox;
          uvs[v * 2 + 1] = 1 - (templateUv[v * 2 + 1] * 0.5 + oy);
        }
        const aPos = addFloatAccessor(b, templatePos, 'VEC3', 6, { target: TARGET.ARRAY_BUFFER, minMax: true });
        const aNor = addFloatAccessor(b, templateNor, 'VEC3', 6, { target: TARGET.ARRAY_BUFFER });
        const aUv = addFloatAccessor(b, uvs, 'VEC2', 6, { target: TARGET.ARRAY_BUFFER });
        const aIdx = b.addAccessor(templateIdx, COMPONENT.USHORT, 12, 'SCALAR', { target: TARGET.ELEMENT_ARRAY_BUFFER });
        const aTr = addFloatAccessor(b, tr, 'VEC3', n);
        const aRo = addFloatAccessor(b, ro, 'VEC4', n);
        const aSc = addFloatAccessor(b, sc, 'VEC3', n);
        const mesh = b.addMesh({ name: `LeafQuadrant${q}`, primitives: [{ attributes: { POSITION: aPos, NORMAL: aNor, TEXCOORD_0: aUv }, indices: aIdx, material: leafMat, mode: 4 }] });
        const node = b.addNode({
          name: `leaves_instanced_q${q}`, mesh,
          extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: aTr, ROTATION: aRo, SCALE: aSc } } }
        });
        b.json.scenes[0].nodes.push(node);
      }
    }
  }

  // `stats.ms` is wall-clock timing noise — drop it so identical builds yield byte-identical GLBs.
  const { ms: _timingMs, ...stableStats } = build.stats;
  b.json.extras = {
    generator: 'procedural-botanical-tree',
    seed: build.seed,
    stats: stableStats,
    exportMode: mode,
    note: mode === 'instanced'
      ? 'Foliage uses EXT_mesh_gpu_instancing; dynamic wind is not exported.'
      : 'Foliage is CPU-baked (phyllotaxis + phototropism) and merged; dynamic wind is not exported.'
  };
  return b.finish();
}

/** Decode a GLB header / JSON chunk — useful for tests and tooling. */
export function parseGlbJson(glb: Uint8Array): { json: any; binLength: number } {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Not a GLB file');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  const binStart = 20 + jsonLen;
  const binLength = dv.getUint32(binStart, true);
  return { json, binLength };
}

/** Number of leaf instances (clusters × 12) that a build will export. */
export function exportedLeafCount(build: TreeBuildData): number {
  return build.leaves ? build.leaves.count * LEAF_N : 0;
}
