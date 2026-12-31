import { describe, it, expect } from 'vitest';
import {
  SPECIES, createParams, resolveSpeciesKey, barkKindForParams, generateTreeData, collectTransferables,
  bakeLeaves, bakeLeafInstances, buildBarkBuffers, type SpeciesKey
} from '@botanical-tree/core';

const SEED = 20240521;
const params = (sp: SpeciesKey, seed = SEED, extra: Record<string, any> = {}) => {
  const p = createParams(sp, 'golden');
  (p as any).label = p.label || sp;
  Object.assign(p, extra);
  return p;
};
const bytesOf = (v: ArrayBufferView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

function expectClose(a: Uint8Array, b: Uint8Array, label: string) {
  expect(a.length, `${label} length`).toBe(b.length);
  let firstDiff = -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { firstDiff = i; break; }
  expect(firstDiff, `${label} first differing byte`).toBe(-1);
}

describe('determinism', () => {
  it('same preset + seed → byte-identical branch and leaf buffers', () => {
    const p = params('oak', 4242);
    const a = generateTreeData(p, 4242, { species: 'oak' });
    const b = generateTreeData(p, 4242, { species: 'oak' });
    for (const k of ['position', 'normal', 'uv', 'aFlex', 'aAge', 'aPivot', 'aCollar', 'index'] as const) {
      expectClose(bytesOf((a.branch as any)[k]), bytesOf((b.branch as any)[k]), `branch.${k}`);
    }
    for (const k of ['matrices', 'colors', 'normalSphere', 'lopt', 'pivot', 'clumpFlex', 'maturity', 'droop', 'ao'] as const) {
      expectClose(bytesOf((a.leaves as any)[k]), bytesOf((b.leaves as any)[k]), `leaves.${k}`);
    }
    expectClose(bytesOf(a.leafBase!.position), bytesOf(b.leafBase!.position), 'leafBase.position');
    expect(a.stats.nodes).toBe(b.stats.nodes);
    expect(a.stats.cards).toBe(b.stats.cards);
    expect(a.bounds).toEqual(b.bounds);
  });

  it('different seeds produce genuinely different trees', () => {
    const p = params('oak');
    const a = generateTreeData(p, 1, { species: 'oak' });
    const b = generateTreeData(p, 2, { species: 'oak' });
    expect(bytesOf(a.branch.position).every((v, i) => v === bytesOf(b.branch.position)[i])).toBe(false);
  });

  it('does not leave stale parameter state between trees (context reset)', () => {
    const oak = params('oak');
    const first = generateTreeData(oak, 77, { species: 'oak' });
    generateTreeData(params('willow'), 99, { species: 'willow' });
    generateTreeData(params('pine', 7, { crown: 'cone' }), 7, { species: 'pine' });
    const again = generateTreeData(oak, 77, { species: 'oak' });
    expectClose(bytesOf(first.branch.position), bytesOf(again.branch.position), 'oak.position');
    expectClose(bytesOf(first.leaves!.matrices), bytesOf(again.leaves!.matrices), 'oak.leaf matrices');
    expect(again.stats.cards).toBe(first.stats.cards);
  });
});

describe('species presets', () => {
  const expected: Record<string, { nodes: number; clumps: number; cards: number; verts: number }> = {
    oak:    { nodes: 562, clumps: 94, cards: 6956, verts: 42048 },
    pine:   { nodes: 317, clumps: 66, cards: 4092, verts: 27026 },
    willow: { nodes: 454, clumps: 94, cards: 7050, verts: 36948 },
    snag:   { nodes: 913, clumps: 0,  cards: 0,    verts: 16612 }
  };

  for (const sp of Object.keys(expected) as SpeciesKey[]) {
    it(`${sp} matches the reference v14 counts`, () => {
      const data = generateTreeData(params(sp), SEED, { species: sp });
      expect(data.stats).toMatchObject(expected[sp]);
      expect(data.branch.position.length).toBe(expected[sp].verts * 3);
      if (expected[sp].cards === 0) {
        expect(data.leaves).toBeNull();
        expect(data.leafBase).toBeNull();
      } else {
        expect(data.leaves!.count).toBe(expected[sp].cards);
        expect(data.leafBase!.index.length).toBeGreaterThan(0);
      }
    });
  }

  it('emits only finite numbers and unit normals in every buffer', () => {
    for (const sp of ['oak', 'pine', 'willow', 'snag'] as SpeciesKey[]) {
      const d = generateTreeData(params(sp), SEED, { species: sp });
      for (const [k, arr] of Object.entries(d.branch)) {
        if (k === 'index') continue;
        const a = arr as Float32Array;
        for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error(`${sp}.branch.${k}[${i}] is not finite`);
      }
      const n = d.branch.normal;
      for (let i = 0; i < n.length; i += 3) {
        const len = Math.hypot(n[i], n[i + 1], n[i + 2]);
        if (Math.abs(len - 1) > 1e-3) throw new Error(`${sp} branch normal not unit (${len})`);
      }
      for (const b of d.bounds.min.concat(d.bounds.max, d.bounds.center)) expect(Number.isFinite(b)).toBe(true);
      expect(d.bounds.max[1]).toBeGreaterThan(2);
      // indices stay within the vertex range
      const vcount = d.branch.position.length / 3;
      for (let i = 0; i < d.branch.index.length; i++) expect(d.branch.index[i]).toBeLessThan(vcount);
    }
  });

  it('collectTransferables returns unique ArrayBuffers covering the build', () => {
    const d = generateTreeData(params('oak'), SEED, { species: 'oak' });
    const t = collectTransferables(d);
    expect(new Set(t).size).toBe(t.length);
    expect(t.length).toBeGreaterThanOrEqual(2 + 8);
    expect(t).toContain(d.branch.position.buffer);
    expect(t).toContain(d.leaves!.matrices.buffer);
  });

  it('resolves aliases and bark kinds', () => {
    expect(resolveSpeciesKey('ancient-oak')).toBe('snag');
    expect(resolveSpeciesKey('dead-tree')).toBe('snag');
    expect(resolveSpeciesKey('black-pine')).toBe('pine');
    expect(resolveSpeciesKey('Japanese-Black-Pine')).toBe('pine');
    expect(resolveSpeciesKey('weeping-willow')).toBe('willow');
    expect(resolveSpeciesKey('english-oak')).toBe('oak');
    expect(resolveSpeciesKey('nonsense')).toBe('oak');
    expect(resolveSpeciesKey(undefined)).toBe('oak');
    expect(Object.keys(SPECIES).sort()).toEqual(['oak', 'pine', 'snag', 'willow']);
    expect(barkKindForParams(createParams('pine', 'golden'))).toBe('pine');
    expect(barkKindForParams(createParams('snag', 'golden'))).toBe('oak');
    expect(barkKindForParams(createParams('willow', 'golden'))).toBe('willow');
  });
});

describe('LOD generation inputs', () => {
  it('half-detail branch geometry + 50% leaf stride keeps canopy coverage', () => {
    const p = params('oak');
    const full = generateTreeData(p, SEED, { species: 'oak' });
    const lod1 = generateTreeData(p, SEED, {
      species: 'oak', branchDetail: 'half', leafStride: 2, leafScale: Math.sqrt(1.4)
    });
    expect(lod1.stats.nodes).toBe(full.stats.nodes); // same skeleton
    expect(lod1.stats.clumps).toBe(full.stats.clumps); // same clump anchors
    expect(lod1.stats.cards).toBe(Math.ceil(full.stats.cards / 2));
    expect(lod1.stats.verts).toBeLessThan(full.stats.verts);
    expect(lod1.stats.verts).toBeGreaterThan(full.stats.verts * 0.4);
    // survived clusters are the even-indexed originals, scaled by sqrt(1.4) to keep canopy volume
    const m0 = full.leaves!.matrices, m1 = lod1.leaves!.matrices;
    for (const cluster of [0, 1, 5, 10]) {
      const src = cluster * 2 * 16, dst = cluster * 16;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        expect(m1[dst + c * 4 + r]).toBeCloseTo(m0[src + c * 4 + r] * Math.sqrt(1.4), 4);
      }
      for (let c = 0; c < 3; c++) expect(m1[dst + 12 + c]).toBeCloseTo(m0[src + 12 + c], 4);
    }
  });

  it('leafStride / leafScale affect only the foliage', () => {
    const p = params('pine');
    const a = generateTreeData(p, SEED, { species: 'pine' });
    const b = generateTreeData(p, SEED, { species: 'pine', leafStride: 3, leafScale: 2 });
    expect(b.stats.cards).toBe(Math.ceil(a.stats.cards / 3));
    expectClose(bytesOf(a.branch.position), bytesOf(b.branch.position), 'branch unchanged');
  });
});

describe('CPU leaf baking (JS twin of the GPU leaf shader)', () => {
  it('bakeLeaves: 12 leaves per cluster, 6 vertices / 12 indices per leaf', () => {
    const p = params('oak');
    const d = generateTreeData(p, SEED, { species: 'oak' });
    const baked = bakeLeaves(d.leaves!, d.leafBase!, p);
    expect(baked.leafCount).toBe(d.leaves!.count * 12);
    expect(baked.vertexCount).toBe(baked.leafCount * 6);
    expect(baked.position.length).toBe(baked.vertexCount * 3);
    expect(baked.normal.length).toBe(baked.vertexCount * 3);
    expect(baked.color.length).toBe(baked.vertexCount * 3);
    expect(baked.uv.length).toBe(baked.vertexCount * 2);
    expect(baked.index.length).toBe(baked.vertexCount * 2);
    expect(baked.triangleCount).toBe(baked.leafCount * 4);

    for (const [name, arr] of [['position', baked.position], ['normal', baked.normal], ['uv', baked.uv], ['color', baked.color]] as const) {
      for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) throw new Error(`${name}[${i}] non-finite baked value`);
    }
    for (let i = 0; i < baked.uv.length; i++) if (baked.uv[i] < 0 || baked.uv[i] > 1) throw new Error(`uv[${i}]=${baked.uv[i]}`);
    for (let i = 0; i < baked.color.length; i++) if (baked.color[i] < 0 || baked.color[i] > 1) throw new Error(`color[${i}]=${baked.color[i]}`);
    for (let i = 0; i < baked.normal.length; i += 3) {
      const len = Math.hypot(baked.normal[i], baked.normal[i + 1], baked.normal[i + 2]);
      if (Math.abs(len - 1) > 0.02) throw new Error(`normal[${i / 3}] not unit (${len})`);
    }
    for (let i = 0; i < baked.index.length; i++) if (baked.index[i] >= baked.vertexCount) throw new Error(`index[${i}] out of range`);
    // non-degenerate triangles: every triangle has area > 0
    let degenerate = 0;
    for (let t = 0; t < baked.index.length; t += 3) {
      const a = baked.index[t] * 3, b = baked.index[t + 1] * 3, c = baked.index[t + 2] * 3, P = baked.position;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (area < 1e-9) degenerate++;
    }
    expect(degenerate).toBe(0);

    // leaves are distributed around the crown, not collapsed into a point
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < baked.position.length; i += 3) for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], baked.position[i + c]); max[c] = Math.max(max[c], baked.position[i + c]);
    }
    expect(max[1] - min[1]).toBeGreaterThan(4);
    expect(max[0] - min[0]).toBeGreaterThan(4);
  });

  it('bakeLeaves is deterministic and supports stride/extraScale', () => {
    const p = params('willow');
    const d = generateTreeData(p, SEED, { species: 'willow' });
    const a = bakeLeaves(d.leaves!, d.leafBase!, p);
    const b = bakeLeaves(d.leaves!, d.leafBase!, p);
    expectClose(bytesOf(a.position), bytesOf(b.position), 'bake.position');
    const half = bakeLeaves(d.leaves!, d.leafBase!, p, { stride: 2, extraScale: Math.sqrt(1.4) });
    expect(half.leafCount).toBe(Math.ceil(d.leaves!.count / 2) * 12);
    expect(half.leafCount).toBeLessThan(a.leafCount);
  });

  it('bakeLeafInstances produces unit quaternions and mirror-aware scales', () => {
    const p = params('pine');
    const d = generateTreeData(p, SEED, { species: 'pine' });
    const inst = bakeLeafInstances(d.leaves!, p);
    expect(inst.count).toBe(d.leaves!.count * 12);
    expect(inst.translation.length).toBe(inst.count * 3);
    expect(inst.rotation.length).toBe(inst.count * 4);
    expect(inst.scale.length).toBe(inst.count * 3);
    expect(inst.quadrant.length).toBe(inst.count);
    let mirrors = 0, quadrants = [0, 0, 0, 0];
    for (let i = 0; i < inst.count; i++) {
      const q = [inst.rotation[i * 4], inst.rotation[i * 4 + 1], inst.rotation[i * 4 + 2], inst.rotation[i * 4 + 3]];
      const len = Math.hypot(q[0], q[1], q[2], q[3]);
      expect(len).toBeGreaterThan(0.98); expect(len).toBeLessThan(1.02);
      for (let c = 0; c < 3; c++) {
        expect(Number.isFinite(inst.translation[i * 3 + c])).toBe(true);
        expect(Number.isFinite(inst.scale[i * 3 + c])).toBe(true);
      }
      expect(inst.scale[i * 3 + 1]).toBeGreaterThan(0);
      expect(inst.scale[i * 3 + 2]).toBeGreaterThan(0);
      if (inst.scale[i * 3] < 0) mirrors++;
      quadrants[inst.quadrant[i]]++;
      expect(inst.quadrant[i]).toBeLessThan(4);
    }
    expect(mirrors).toBeGreaterThan(0);
    expect(mirrors).toBeLessThan(inst.count);
    // every quadrant is populated for a full oak/pine crown
    expect(quadrants.every(n => n > 0)).toBe(true);
  });
});

describe('procedural bark fallback', () => {
  it('builds deterministic 512² albedo/data/height buffers', () => {
    for (const kind of ['oak', 'pine', 'willow'] as const) {
      const a = buildBarkBuffers(kind), b = buildBarkBuffers(kind);
      expect(a.size).toBe(512);
      expect(a.albedo.length).toBe(512 * 512 * 4);
      expect(a.data.length).toBe(512 * 512 * 4);
      expect(a.height.length).toBe(512 * 512);
      expectClose(a.albedo, b.albedo, `${kind}.albedo`);
      expectClose(a.data, b.data, `${kind}.data`);
      expectClose(bytesOf(a.height), bytesOf(b.height), `${kind}.height`);
      // height is normalized, albedo has real contrast and no alpha holes
      let mn = Infinity, mx = -Infinity, mnA = 255, mxA = 0;
      for (let i = 0; i < a.height.length; i++) { mn = Math.min(mn, a.height[i]); mx = Math.max(mx, a.height[i]); }
      expect(mn).toBeGreaterThanOrEqual(0); expect(mx).toBeLessThanOrEqual(1);
      expect(mx - mn).toBeGreaterThan(0.5); // real height relief, not a flat field
      // albedo: RGB + roughness in A (data texture, not premultiplied alpha)
      const rough = { mn: 255, mx: 0 };
      for (let i = 0; i < a.albedo.length; i += 4) {
        mnA = Math.min(mnA, a.albedo[i]); mxA = Math.max(mxA, a.albedo[i]);
        rough.mn = Math.min(rough.mn, a.albedo[i + 3]); rough.mx = Math.max(rough.mx, a.albedo[i + 3]);
      }
      expect(rough.mn).toBeGreaterThan(0);
      expect(rough.mx).toBeLessThanOrEqual(255);
      expect(mx).toBeGreaterThan(0.5); // height field spans a healthy relief range
      expect(mxA - mnA).toBeGreaterThan(40);
    }
    // different species have distinct bark
    expect(Buffer.compare(Buffer.from(buildBarkBuffers('oak').albedo), Buffer.from(buildBarkBuffers('pine').albedo))).not.toBe(0);
  });
});
