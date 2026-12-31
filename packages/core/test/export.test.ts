import { describe, it, expect } from 'vitest';
import {
  createParams, generateTreeData, buildGLB, parseGlbJson, exportedLeafCount, type SpeciesKey
} from '@botanical-tree/core';

const SEED = 20240521;
const params = (sp: SpeciesKey, extra: Record<string, any> = {}) => {
  const p = createParams(sp, 'golden');
  (p as any).label = p.label || sp;
  Object.assign(p, extra);
  return p;
};
const FAKE_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);

describe('GLB writer', () => {
  const p = params('oak');
  const data = generateTreeData(p, SEED, { species: 'oak' });

  it('compat mode: one merged PBR mesh set, no extensions, textures optional', () => {
    const glb = buildGLB(data, p, { mode: 'compat' });
    const { json, binLength } = parseGlbJson(glb);
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);

    // GLB container header
    expect(dv.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
    expect(dv.getUint32(4, true)).toBe(2);
    expect(dv.getUint32(8, true)).toBe(glb.byteLength);
    expect(glb.byteLength % 4).toBe(0);
    expect(dv.getUint32(16, true)).toBe(0x4e4f534a); // 'JSON'
    expect(json.buffers[0].byteLength).toBe(binLength);
    expect(binLength % 4).toBe(0);

    expect(json.asset.version).toBe('2.0');
    expect(json.extensionsUsed).toBeUndefined();
    expect(json.scenes[0].name).toBe('Tree');
    const nodeNames = json.scenes[0].nodes.map((i: number) => json.nodes[i].name);
    expect(nodeNames).toEqual(['trunk_and_roots', 'foliage_baked']);
    expect(json.meshes.map((m: any) => m.name)).toEqual(['BarkMesh', 'FoliageBaked']);
    expect(json.materials.map((m: any) => m.name)).toEqual(['Foliage', 'Bark']);

    const baked = json.nodes.find((n: any) => n.name === 'foliage_baked');
    expect(baked.extras.leaves).toBe(data.leaves!.count * 12);
    expect(baked.extras.triangles).toBe(data.leaves!.count * 12 * 4);
    const leafPrim = json.meshes[baked.mesh].primitives[0];
    expect(Object.keys(leafPrim.attributes).sort()).toEqual(['COLOR_0', 'NORMAL', 'POSITION', 'TEXCOORD_0']);
    const posAccessor = json.accessors[leafPrim.attributes.POSITION];
    expect(posAccessor.count).toBe(data.leaves!.count * 12 * 6);
    expect(posAccessor.min.length).toBe(3); expect(posAccessor.max.length).toBe(3);
    for (let c = 0; c < 3; c++) {
      expect(Number.isFinite(posAccessor.min[c])).toBe(true);
      expect(posAccessor.max[c]).toBeGreaterThanOrEqual(posAccessor.min[c]);
    }
    // positions bounds overlap the tree's real bounds
    expect(posAccessor.max[1]).toBeGreaterThan(data.bounds.max[1] * 0.5);

    // no textures embedded → baseColorFactor fallback, no images
    expect(json.images).toBeUndefined();
    expect(json.textures).toBeUndefined();
    expect(leafPrim.material).toBe(0);
    expect(json.materials[0].pbrMetallicRoughness.baseColorFactor).toHaveLength(4);
    expect(json.materials[0].alphaMode).toBe('MASK');
    expect(json.materials[0].doubleSided).toBe(true);
    expect(json.materials[1].pbrMetallicRoughness.baseColorFactor).toHaveLength(4);
    expect(json.extras.exportMode).toBe('compat');
    expect(json.extras.seed).toBe(SEED);
    expect(json.extras.stats.cards).toBe(data.stats.cards);
  });

  it('instanced mode: EXT_mesh_gpu_instancing on four quadrant nodes, much smaller', () => {
    const compat = buildGLB(data, p, { mode: 'compat' });
    const glb = buildGLB(data, p, { mode: 'instanced' });
    const { json, binLength } = parseGlbJson(glb);
    expect(glb.byteLength).toBeLessThan(compat.byteLength / 3);
    expect(json.extensionsUsed).toEqual(['EXT_mesh_gpu_instancing']);
    expect(json.extras.exportMode).toBe('instanced');
    const nodeNames = json.scenes[0].nodes.map((i: number) => json.nodes[i].name);
    expect(nodeNames[0]).toBe('trunk_and_roots');
    const qNodes = nodeNames.slice(1);
    expect(qNodes.length).toBeGreaterThanOrEqual(2);
    expect(qNodes.length).toBeLessThanOrEqual(4);
    let total = 0;
    for (const name of qNodes) {
      expect(name).toMatch(/^leaves_instanced_q[0-3]$/);
      const node = json.nodes.find((n: any) => n.name === name);
      const ext = node.extensions.EXT_mesh_gpu_instancing;
      expect(ext.attributes.TRANSLATION).toBeTypeOf('number');
      expect(ext.attributes.ROTATION).toBeTypeOf('number');
      expect(ext.attributes.SCALE).toBeTypeOf('number');
      const count = json.accessors[ext.attributes.TRANSLATION].count;
      expect(json.accessors[ext.attributes.ROTATION].count).toBe(count);
      expect(json.accessors[ext.attributes.ROTATION].type).toBe('VEC4');
      expect(json.accessors[ext.attributes.SCALE].count).toBe(count);
      expect(count).toBeGreaterThan(0);
      total += count;
      // instanced base quad: 6 verts, 12 indices
      const prim = json.meshes[node.mesh].primitives[0];
      expect(json.accessors[prim.attributes.POSITION].count).toBe(6);
      expect(json.accessors[prim.indices].count).toBe(12);
      // attribute accessors must not carry bufferView target semantics that break instancing
      expect(json.accessors[ext.attributes.TRANSLATION].bufferView).toBeTypeOf('number');
    }
    expect(total).toBe(data.leaves!.count * 12);
    expect(total).toBe(exportedLeafCount(data));
    expect(json.buffers[0].byteLength).toBe(binLength);
    expect(glb.byteLength % 4).toBe(0);
  });

  it('embeds supplied textures as PNG bufferViews and wires materials', () => {
    const glb = buildGLB(data, p, {
      mode: 'compat',
      leafTexture: { png: FAKE_PNG, name: 'leaf_atlas.png' },
      barkTexture: { png: FAKE_PNG, name: 'bark_albedo.png' }
    });
    const { json, binLength } = parseGlbJson(glb);
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(json.images).toHaveLength(2);
    expect(json.images.map((i: any) => i.name)).toEqual(['leaf_atlas.png', 'bark_albedo.png']);
    expect(json.textures).toHaveLength(2);
    expect(json.textures[0]).toEqual({ source: 0, sampler: 0 });
    expect(json.materials[0].pbrMetallicRoughness.baseColorTexture).toEqual({ index: 0 });
    expect(json.materials[0].pbrMetallicRoughness.baseColorFactor).toBeUndefined();
    expect(json.materials[1].pbrMetallicRoughness.baseColorTexture).toEqual({ index: 1 });
    // image bytes are actually present in the binary chunk (PNG signature at the view offset)
    const imgView = json.bufferViews[json.images[1].bufferView];
    const binStart = glb.byteLength - binLength;
    expect(Array.from(glb.subarray(binStart + imgView.byteOffset, binStart + imgView.byteOffset + 8))).toEqual(Array.from(FAKE_PNG.subarray(0, 8)));
    // JSON chunk is padded with spaces (0x20) to 4-byte alignment
    const jsonLen = dv.getUint32(12, true);
    expect(jsonLen % 4).toBe(0);
    const jsonChunk = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen));
    const trimmed = jsonChunk.trimEnd();
    expect(jsonChunk.endsWith('}') || jsonChunk.endsWith(' ')).toBe(true);
    for (let i = trimmed.length; i < jsonLen; i++) expect(jsonChunk[i]).toBe(' ');
    // binary chunk starts on a 4-byte boundary and ends the file
    expect(20 + jsonLen + 8 + binLength).toBe(glb.byteLength);
  });

  it('handles a leafless tree (snag) in both modes', () => {
    const sp = params('snag');
    const d = generateTreeData(sp, SEED, { species: 'snag' });
    expect(d.leaves).toBeNull();
    for (const mode of ['compat', 'instanced'] as const) {
      const glb = buildGLB(d, sp, { mode });
      const { json } = parseGlbJson(glb);
      expect(json.scenes[0].nodes.map((i: number) => json.nodes[i].name)).toEqual(['trunk_and_roots']);
      expect(json.meshes).toHaveLength(1);
      expect(json.extensionsUsed).toBeUndefined();
    }
  });

  it('is byte-deterministic for identical inputs', () => {
    const d1 = generateTreeData(p, SEED, { species: 'oak' });
    const a = buildGLB(data, p, { mode: 'instanced' });
    const b = buildGLB(d1, p, { mode: 'instanced' });
    expect(a.byteLength).toBe(b.byteLength);
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0);
  });

  it('parseGlbJson rejects non-GLB data', () => {
    expect(() => parseGlbJson(new Uint8Array(16))).toThrow(/Not a GLB/);
  });
});
