import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  BotanicalTree, encodeShareState, decodeShareState, parseGlbJson, collectTransferables, generateTreeData
} from '@botanical-tree/core';

describe('BotanicalTree public API (Three.js integration)', () => {
  it('constructs with sensible defaults and exposes stats', () => {
    const tree = new BotanicalTree();
    expect(tree.isBotanicalTree).toBe(true);
    expect(tree).toBeInstanceOf(THREE.Group);
    expect(tree.name).toBe('BotanicalTree');
    expect(tree.species).toBe('oak');
    expect(tree.lighting).toBe('golden');
    expect(tree.seed).toBe(20240521);
    expect(tree.stats.cards).toBe(6956);
    expect(tree.leafCount).toBe(6956 * 12);
    expect(tree.children.map(c => c.name)).toEqual(['trunk_and_roots', 'foliage']);
    expect(tree.userData.stats.cards).toBe(6956);
    expect(tree.userData.species).toBe('oak');
    tree.dispose();
  });

  it('supports aliases, lighting presets and param overrides', () => {
    const tree = new BotanicalTree({ preset: 'ancient-oak', lighting: 'moon', seed: 42, params: { wind: 0.9 } });
    expect(tree.species).toBe('snag');
    expect(tree.lighting).toBe('moon');
    expect(tree.seed).toBe(42);
    expect(tree.params.wind).toBe(0.9);
    expect(tree.children.map(c => c.name)).toEqual(['trunk_and_roots']); // leafless
    expect(tree.leafCount).toBe(0);
    const pine = new BotanicalTree({ preset: 'black-pine', params: { leafSize: 0.99 } });
    expect(pine.species).toBe('pine');
    expect(pine.stats.cards).toBe(4092);
    expect(pine.params.leafSize).toBe(0.99);
    pine.dispose(); tree.dispose();
  });

  it('uses the procedural leaf atlas when a DOM canvas is unavailable (Node) and honours explicit textures', () => {
    const tree = new BotanicalTree({ preset: 'oak' });
    const leafMesh: any = tree.children.find(c => c.name === 'foliage');
    expect(leafMesh).toBeInstanceOf(THREE.Mesh);
    expect(leafMesh.geometry.getAttribute('position').count).toBe(6956 * 12 * 6);
    expect(leafMesh.geometry.getAttribute('color')).toBeTruthy();
    expect(leafMesh.geometry.getAttribute('uv')).toBeTruthy();
    expect(leafMesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(leafMesh.material.vertexColors).toBe(true);
    expect(leafMesh.material.side).toBe(THREE.DoubleSide);
    // no canvas in Node → alphaTest 0, no map; buffer geometry is still fully baked
    expect(leafMesh.material.map).toBeNull();
    expect(leafMesh.material.alphaTest).toBe(0);
    const barkMesh: any = tree.children.find(c => c.name === 'trunk_and_roots');
    expect(barkMesh.material.map).toBeNull();
    expect(barkMesh.receiveShadow).toBe(true);
    expect(barkMesh.castShadow).toBe(true);
    tree.dispose();
  });

  it('generateLODs builds a standard THREE.LOD with three levels and is idempotent', () => {
    const tree = new BotanicalTree({ preset: 'oak', seed: 42 });
    const lod = tree.generateLODs();
    expect(lod).toBeInstanceOf(THREE.LOD);
    expect(lod.levels.map(l => l.distance)).toEqual([0, 25, 80]);
    expect(lod.levels[0].object).toBe(tree);
    const l1: any = lod.levels[1].object;
    expect(l1.name).toBe('LOD1');
    const l1Branch: any = l1.children.find((c: any) => c.name === '');
    const l1Leaf: any = l1.children.find((c: any) => c.isMesh && c.material === (tree.children[1] as any).material);
    const l0Branch: any = tree.children[0], l0Leaf: any = tree.children[1];
    expect(l1Leaf.geometry.getAttribute('position').count).toBeLessThan(l0Leaf.geometry.getAttribute('position').count);
    expect(l1Leaf.geometry.getAttribute('position').count).toBe(Math.ceil(6956 / 2) * 12 * 6);
    expect(l1Branch.geometry.getAttribute('position').count).toBeLessThan(l0Branch.geometry.getAttribute('position').count);
    const l2: any = lod.levels[2].object;
    expect(l2.name).toBe('LOD2_impostor');
    expect(l2.children).toHaveLength(3);
    for (const m of l2.children) {
      expect(m).toBeInstanceOf(THREE.Mesh);
      expect(m.geometry.type).toBe('PlaneGeometry');
      expect(m.castShadow).toBe(false);
      expect(m.material.alphaTest).toBeGreaterThan(0);
      expect(Math.abs(m.rotation.y % (Math.PI / 3))).toBeLessThan(1e-6);
    }
    expect(tree.generateLODs()).toBe(lod); // cached
    tree.dispose();
  });

  it('LODs work for a leafless snag (impostor only)', () => {
    const tree = new BotanicalTree({ preset: 'snag', seed: 5 });
    const lod = tree.generateLODs();
    expect(lod.levels).toHaveLength(3);
    const l1: any = lod.levels[1].object;
    expect(l1.children).toHaveLength(1);
    expect(lod.levels[2].object.children).toHaveLength(3);
    tree.dispose();
  });

  it('toPresetJSON / fromShareHash round-trip to an identical tree', () => {
    const opts = { preset: 'pine', lighting: 'moon' as const, seed: 31337, params: { leafSize: 0.66, phototropism: 0.35 } };
    const a = new BotanicalTree(opts);
    const genome = a.toPresetJSON();
    const parsed = JSON.parse(genome);
    expect(parsed.format).toBe('botanical-tree-preset');
    expect(parsed.params.leafSize).toBe(0.66);
    expect(JSON.parse(new BotanicalTree({ preset: 'pine', lighting: 'moon', seed: 31337, params: JSON.parse(genome).params }).toPresetJSON()).params.leafSize).toBe(0.66);

    const hash = a.toShareHash({ position: [1, 2, 3], target: [0, 1, 0] });
    expect(hash.startsWith('t=v1.')).toBe(true);
    const state = decodeShareState(hash)!;
    expect(state.params).toEqual({ leafSize: 0.66, phototropism: 0.35 });
    expect(state.camera).toEqual({ position: [1, 2, 3], target: [0, 1, 0] });

    const b = BotanicalTree.fromShareHash(hash)!;
    expect(b).not.toBeNull();
    expect(b.species).toBe('pine');
    expect(b.lighting).toBe('moon');
    expect(b.seed).toBe(31337);
    expect(b.params).toEqual(a.params);
    expect(b.stats.cards).toBe(a.stats.cards);
    const posOf = (t: BotanicalTree) => ((t.children[0] as THREE.Mesh).geometry.getAttribute('position').array);
    expect(Array.from(posOf(b))).toEqual(Array.from(posOf(a)));
    expect(BotanicalTree.fromShareHash('#garbage')).toBeNull();
    a.dispose(); b.dispose();
  });

  it('exportGLB returns bytes in both modes (untextured in Node)', async () => {
    const tree = new BotanicalTree({ preset: 'oak', seed: 20240521 });
    const inst = await tree.exportGLB({ mode: 'instanced' });
    expect(inst.mode).toBe('instanced');
    expect(inst.bytes).toBe(inst.data.byteLength);
    expect(inst.leafCount).toBe(6956 * 12);
    const ij = parseGlbJson(inst.data).json;
    expect(ij.extensionsUsed).toContain('EXT_mesh_gpu_instancing');
    expect(ij.extras.exportMode).toBe('instanced');
    expect(inst.data.byteLength).toBeLessThan(8_000_000);

    const compat = await tree.exportGLB({ mode: 'compat' });
    const cj = parseGlbJson(compat.data).json;
    expect(cj.extensionsUsed).toBeUndefined();
    expect(cj.meshes.map((m: any) => m.name)).toEqual(['BarkMesh', 'FoliageBaked']);
    expect(compat.bytes).toBeGreaterThan(inst.bytes);
    expect(compat.data.byteLength % 4).toBe(0);

    // explicit textures are embedded even without a canvas
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
    const withTex = await tree.exportGLB({ mode: 'instanced', leafTexture: { png, name: 'leaf.png' } });
    const tj = parseGlbJson(withTex.data).json;
    expect(tj.images).toHaveLength(1);
    expect(tj.images[0].name).toBe('leaf.png');
    tree.dispose();
  });

  it('dispose() releases geometry and materials without throwing', () => {
    const tree = new BotanicalTree({ preset: 'willow', seed: 9 });
    const lod = tree.generateLODs();
    let disposedGeos = 0;
    tree.traverse((o: any) => { if (o.isMesh) { const orig = o.geometry.dispose.bind(o.geometry); o.geometry.dispose = () => { disposedGeos++; orig(); }; } });
    expect(() => tree.dispose()).not.toThrow();
    expect(disposedGeos).toBeGreaterThan(0);
    expect(lod.levels.length).toBe(3);
  });

  it('collectTransferables covers worker postMessage payloads', () => {
    const d = generateTreeData(new BotanicalTree({ preset: 'pine' }).params, 1, { species: 'pine' });
    const bufs = collectTransferables(d);
    expect(bufs.every(b => b instanceof ArrayBuffer)).toBe(true);
    expect(bufs.length).toBeGreaterThan(10);
  });
});
