import { describe, it, expect } from 'vitest';
import {
  createParams, encodeShareState, decodeShareState, exportPresetJSON, importPresetJSON,
  SPECIES, LIGHTING, PRESET_ALIASES, LIGHT_KEYS, DEFAULT_WIND, mulberry32, clamp, smooth,
  terrainHeight, pathX, hslLinear, srgbLin, fbm2D, tNoise2, tNoise3
} from '@botanical-tree/core';

const SEED = 20240521;

describe('URL hash sharing', () => {
  it('round-trips species / lighting / seed / diffs / camera', () => {
    const params = createParams('pine', 'mist');
    params.phototropism = 0.1;
    params.phylloSpread = 1.0;
    params.grassDensity = 6000;
    const camera = { position: [12.25, 8.5, 22.75] as [number, number, number], target: [-1.5, 5.5, 0.25] as [number, number, number] };
    const hash = encodeShareState({ species: 'pine', lighting: 'mist', seed: SEED, params, camera });
    expect(hash.startsWith('t=v1.')).toBe(true);
    expect(hash.slice(5)).toMatch(/^[A-Za-z0-9_-]+$/); // base64url-safe payload

    const state = decodeShareState('#' + hash)!;
    expect(state).not.toBeNull();
    expect(state.version).toBe(1);
    expect(state.species).toBe('pine');
    expect(state.lighting).toBe('mist');
    expect(state.seed).toBe(SEED);
    expect(state.params).toEqual({ phototropism: 0.1, phylloSpread: 1, grassDensity: 6000 });
    expect(state.camera).toEqual(camera);
    expect(state.resolvedParams.phototropism).toBe(0.1);
    expect(state.resolvedParams.grassDensity).toBe(6000);
    // untouched keys come from the preset defaults
    expect(state.resolvedParams.atlas).toBe('pine');
    expect(state.resolvedParams.trunkH).toBe(createParams('pine', 'mist').trunkH);
  });

  it('diffs against defaults: an unmodified tree yields an almost empty params object', () => {
    const params = createParams('oak', 'golden');
    const hash = encodeShareState({ species: 'oak', lighting: 'golden', seed: 7, params });
    expect(hash.length).toBeLessThan(110); // mostly the preset name + seed; params is empty
    const payload = JSON.parse(Buffer.from(hash.slice(5), 'base64url').toString('utf8'));
    expect(payload).toEqual({ version: 1, species: 'oak', lighting: 'golden', seed: 7, params: {} });
    const state = decodeShareState(hash)!;
    expect(state.params).toEqual({});
    expect(state.seed).toBe(7);
    // decoding reproduces defaults exactly
    expect(createParams('oak', 'golden')).toEqual(state.resolvedParams);
  });

  it('accepts hash with/without # and with/without t= prefix', () => {
    const params = createParams('willow', 'golden');
    params.leafSize = 0.77;
    const hash = encodeShareState({ species: 'willow', lighting: 'golden', seed: 11, params });
    const a = decodeShareState(hash)!;
    const b = decodeShareState('#' + hash)!;
    const c = decodeShareState(hash.replace(/^t=/, ''))!;
    expect(a.resolvedParams.leafSize).toBeCloseTo(0.77, 4);
    expect(b.seed).toBe(11); expect(c.seed).toBe(11);
  });

  it('returns null for malformed or foreign hashes', () => {
    expect(decodeShareState('')).toBeNull();
    expect(decodeShareState('#')).toBeNull();
    expect(decodeShareState('#foo=bar')).toBeNull();
    expect(decodeShareState('t=v2.eyJ2ZXJzaW9uIjoxfQ')).toBeNull();
    expect(decodeShareState('t=v1.!!!notbase64')).toBeNull();
    expect(decodeShareState('t=v1.' + Buffer.from('{"version":2}').toString('base64url'))).toBeNull();
  });

  it('sanitizes untrusted hashes (unknown keys, wrong types, bad enums)', () => {
    // Built as text so "__proto__" is a real own key (an object literal would set the prototype).
    const payload = '{"version":1,"species":"ancient-oak","lighting":"nonexistent","seed":"oops","params":{'
      + '"phototropism":"high","crown":"triangle","atlas":"banana","__proto__":{"polluted":true},'
      + '"constructor":"x","unknownKey":123,"leafSize":0.8,"wind":0.9},'
      + '"camera":{"position":[1,2,3],"target":[0,0,0]}}';
    const hash = '#t=v1.' + Buffer.from(payload).toString('base64url');
    const state = decodeShareState(hash)!;
    expect(state).not.toBeNull();
    expect(state.species).toBe('snag'); // alias resolved
    expect(state.lighting).toBe('golden'); // invalid lighting fallback
    expect(state.seed).toBe(SEED); // non-finite seed fallback
    expect(state.resolvedParams.leafSize).toBe(0.8);
    expect(state.resolvedParams.wind).toBe(0.9);
    expect(state.resolvedParams.crown).toBe('dome');
    expect(state.resolvedParams.atlas).toBe('oak');
    expect((state.resolvedParams as any).polluted).toBeUndefined();
    expect(({} as any).polluted).toBeUndefined();
    expect((state.params as any).unknownKey).toBeUndefined();
  });
});

describe('preset JSON genome', () => {
  it('exports and imports the full parameter set', () => {
    const params = createParams('willow', 'moon');
    params.leafSize = 0.71; params.droop = 0.3; (params as any).seedCustom = 1;
    const json = exportPresetJSON('willow', 'moon', 99, params);
    const obj = JSON.parse(json);
    expect(obj.format).toBe('botanical-tree-preset');
    expect(obj.version).toBe(1);
    expect(obj.species).toBe('willow');
    expect(obj.lighting).toBe('moon');
    expect(obj.seed).toBe(99);
    expect(obj.params.leafSize).toBe(0.71);

    const state = importPresetJSON(json)!;
    expect(state).not.toBeNull();
    expect(state.species).toBe('willow');
    expect(state.lighting).toBe('moon');
    expect(state.seed).toBe(99);
    expect(state.resolvedParams.leafSize).toBe(0.71);
    expect(state.resolvedParams.droop).toBe(0.3);
    expect((state.resolvedParams as any).seedCustom).toBeUndefined();
    // imported genome reproduces the original parameter set
    const original = createParams('willow', 'moon'); original.leafSize = 0.71; original.droop = 0.3;
    expect(state.resolvedParams).toEqual(original);
  });

  it('falls back to a valid lighting preset for unknown names', () => {
    const params = createParams('oak', 'golden');
    const json = exportPresetJSON('oak', 'does-not-exist', 3, params);
    const state = importPresetJSON(json)!;
    expect(state.lighting).toBe('golden');
    expect(state.resolvedParams).toEqual(createParams('oak', 'golden'));
  });

  it('imports alias species and rejects non-preset JSON', () => {
    const params = createParams('oak', 'golden');
    const json = exportPresetJSON('ancient-oak', 'golden', 5, params);
    expect(importPresetJSON(json)!.species).toBe('snag');
    expect(importPresetJSON('{"foo":1}')).toBeNull();
    expect(importPresetJSON('not json')).toBeNull();
    expect(importPresetJSON('')).toBeNull();
    expect(importPresetJSON('null')).toBeNull();
  });
});

describe('presets and math helpers', () => {
  it('every species resolves to a complete parameter set', () => {
    const numericKeys = Object.keys(createParams('oak', 'golden')).filter(k => typeof (createParams('oak', 'golden') as any)[k] === 'number');
    expect(numericKeys.length).toBeGreaterThan(45);
    for (const sp of Object.keys(SPECIES)) {
      for (const lk of Object.keys(LIGHTING)) {
        const p = createParams(sp as any, lk as any);
        for (const k of numericKeys) expect(Number.isFinite((p as any)[k]), `${sp}/${lk}.${k}`).toBe(true);
        expect(['oak', 'pine', 'willow', 'snag']).toContain(sp);
      }
    }
    expect(Object.keys(LIGHTING)).toEqual(expect.arrayContaining(['golden', 'mist', 'moon']));
    expect(LIGHT_KEYS.length).toBeGreaterThan(10);
    expect(DEFAULT_WIND).toBeGreaterThan(0);
    expect(Object.keys(PRESET_ALIASES).length).toBeGreaterThanOrEqual(3);
  });

  it('seeded RNG, noise and terrain helpers are deterministic and bounded', () => {
    const r1 = mulberry32(42), r2 = mulberry32(42);
    for (let i = 0; i < 20; i++) { const v = r1(); expect(v).toBe(r2()); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    expect(mulberry32(43)()).not.toBe(mulberry32(42)());
    expect(clamp(5, 0, 1)).toBe(1); expect(clamp(-5, 0, 1)).toBe(0); expect(clamp(0.3, 0, 1)).toBe(0.3);
    // smooth(a, b, x): Hermite step clamped to [0, 1]
    expect(smooth(0, 1, -1)).toBe(0); expect(smooth(0, 1, 0)).toBe(0);
    expect(smooth(0, 1, 2)).toBe(1); expect(smooth(0, 1, 0.5)).toBe(0.5);
    for (let i = 0; i < 10; i++) {
      const x = i * 0.37 - 2, z = i * 0.21 - 1;
      expect(Number.isFinite(terrainHeight(x, z))).toBe(true);
      expect(Number.isFinite(pathX(z))).toBe(true);
      expect(Number.isFinite(fbm2D(x, z))).toBe(true);
      expect(Number.isFinite(tNoise2(x, z))).toBe(true);
      expect(Number.isFinite(tNoise3(x, z, i * 0.5))).toBe(true);
    }
    // the knoll at the origin is the highest ground point near the tree
    expect(terrainHeight(0, 0)).toBeGreaterThan(terrainHeight(9, 0));
    expect(tNoise2(1.3, 2.7)).toBe(tNoise2(1.3, 2.7));
    expect(tNoise3(1.3, 2.7, 0.4)).toBe(tNoise3(1.3, 2.7, 0.4));
    // hslLinear(h, s, l, out, o) writes 3 linear RGB values into `out`
    for (const c of [[0.25, 0.5, 0.15], [0.6, 0.3, 0.7], [0.02, 0.9, 0.4]]) {
      const out = [0, 0, 0];
      const ret = hslLinear(c[0], c[1], c[2], out, 0);
      expect(ret).toBeUndefined();
      for (const v of out) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1.0001); }
    }
    // hue wraps, s = 0 gives neutral grey
    const a = [0, 0, 0], b = [0, 0, 0], grey = [0, 0, 0];
    hslLinear(-0.5, 0.5, 0.5, a, 0); hslLinear(0.5, 0.5, 0.5, b, 0); hslLinear(0.3, 0, 0.5, grey, 0);
    expect(a[0]).toBeCloseTo(b[0], 6); expect(a[1]).toBeCloseTo(b[1], 6); expect(a[2]).toBeCloseTo(b[2], 6);
    expect(grey[0]).toBeCloseTo(grey[1], 6); expect(grey[1]).toBeCloseTo(grey[2], 6);
    expect(srgbLin(0)).toBe(0); expect(srgbLin(1)).toBeCloseTo(1, 5);
  });
});
