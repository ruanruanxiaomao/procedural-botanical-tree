/**
 * URL-hash / preset sharing. Encodes only parameters that differ from the preset defaults,
 * prefixed with a version tag: #t=v1.<base64url(JSON)>.
 */
import { createParams, LIGHTING, resolveSpeciesKey, type SpeciesKey, type LightingKey, type TreeParams } from './presets/index.js';

export interface SharedTreeState {
  version: 1;
  species: SpeciesKey;
  lighting: LightingKey;
  seed: number;
  params: Partial<TreeParams>;
  /** Optional camera framing for the studio. */
  camera?: { position: [number, number, number]; target: [number, number, number] };
}

export interface ShareInput {
  species: string;
  lighting: string;
  seed: number;
  params: TreeParams;
  camera?: { position: [number, number, number]; target: [number, number, number] };
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;
const hasOwn = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const VALID_CROWNS = new Set(['dome', 'cone', 'umbrella']);
const VALID_ATLASES = new Set(['oak', 'pine', 'willow']);
const DEFAULT_SEED = 20240521;

function resolvedLighting(value: unknown): LightingKey {
  // hasOwn: never accept prototype keys such as "toString" as a lighting preset
  return typeof value === 'string' && hasOwn(LIGHTING, value) ? (value as LightingKey) : 'golden';
}

/** Apply an untrusted partial parameter object onto preset defaults. Only own, known keys survive. */
function sanitizeParams(base: TreeParams, incoming: unknown): TreeParams {
  const params: any = { ...base };
  if (incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
    for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
      if (k === 'label') continue;
      // own-property check: "__proto__" / "constructor" / "toString" must never slip through the prototype chain
      if (!hasOwn(base, k) && k !== 'wind') continue;
      if (typeof base[k] === 'number') { if (typeof v === 'number' && Number.isFinite(v)) params[k] = v; }
      else if (typeof v === 'string' || typeof v === 'number') params[k] = v;
    }
  }
  // Guard: only known enum-like options.
  if (!VALID_CROWNS.has(params.crown)) params.crown = base.crown;
  if (!VALID_ATLASES.has(params.atlas)) params.atlas = base.atlas;
  return params;
}

/** Parameters that actually differ from the preset defaults (the compact form stored in hashes). */
function diffFromDefaults(base: TreeParams, resolved: TreeParams): Partial<TreeParams> {
  const diff: Record<string, unknown> = {};
  for (const k of Object.keys(resolved)) {
    if (k === 'label') continue;
    const v = (resolved as any)[k], d = (base as any)[k];
    if (typeof v === 'number' && typeof d === 'number') {
      if (Math.abs(v - d) > 1e-9) diff[k] = v;
    } else if (v !== d) diff[k] = v;
  }
  return diff as Partial<TreeParams>;
}

function validCamera(cam: any): cam is { position: [number, number, number]; target: [number, number, number] } {
  const ok = (v: any) => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n));
  return !!cam && typeof cam === 'object' && ok(cam.position) && ok(cam.target);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

/** Serialize the current studio state, diffing against the preset defaults. */
export function encodeShareState(input: ShareInput): string {
  const species = resolveSpeciesKey(input.species);
  const lighting = resolvedLighting(input.lighting);
  const defaults = createParams(species, lighting);
  const params: Record<string, any> = {};
  for (const k of Object.keys(defaults)) {
    if (k === 'label') continue;
    const v = (input.params as any)[k], d = (defaults as any)[k];
    if (typeof v === 'number' && typeof d === 'number') {
      if (Math.abs(v - d) > 1e-4) params[k] = k === 'wind' ? round4(v) : round4(v);
    } else if (v !== d) params[k] = v;
  }
  // The stored lighting preset, seed and non-default params are all a receiver needs.
  const state: SharedTreeState = { version: 1, species, lighting, seed: (Number(input.seed) >>> 0) || DEFAULT_SEED, params: params as Partial<TreeParams> };
  if (validCamera(input.camera)) {
    state.camera = {
      position: input.camera.position.map(v => round4(v)) as [number, number, number],
      target: input.camera.target.map(v => round4(v)) as [number, number, number]
    };
  }
  return `t=v1.${toBase64Url(JSON.stringify(state))}`;
}

/** Parse a hash string (with or without leading '#') into full parameters. */
export function decodeShareState(hash: string): (SharedTreeState & { resolvedParams: TreeParams }) | null {
  try {
    const raw = String(hash || '').replace(/^#/, '').replace(/^t=/, '');
    if (!raw.startsWith('v1.')) return null;
    const obj = JSON.parse(fromBase64Url(raw.slice(3)));
    if (!obj || typeof obj !== 'object' || obj.version !== 1) return null;
    const species = resolveSpeciesKey(obj.species);
    const lighting = resolvedLighting(obj.lighting);
    const base = createParams(species, lighting);
    const params = sanitizeParams(base, obj.params);
    const seed = typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? (obj.seed >>> 0) : DEFAULT_SEED;
    const state: SharedTreeState & { resolvedParams: TreeParams } = {
      version: 1, species, lighting, seed,
      params: diffFromDefaults(base, params),
      resolvedParams: params
    };
    if (validCamera(obj.camera)) {
      state.camera = {
        position: obj.camera.position.map(Number) as [number, number, number],
        target: obj.camera.target.map(Number) as [number, number, number]
      };
    }
    return state;
  } catch {
    return null;
  }
}

/** Export the full current state as a portable JSON "genome" preset. */
export function exportPresetJSON(species: string, lighting: string, seed: number, params: TreeParams): string {
  return JSON.stringify({
    format: 'botanical-tree-preset',
    version: 1,
    species: resolveSpeciesKey(species),
    lighting, seed: seed >>> 0, params
  }, null, 2);
}

/** Import a genome JSON (from exportPresetJSON) or a raw parameter object. */
export function importPresetJSON(text: string): (SharedTreeState & { resolvedParams: TreeParams }) | null {
  try {
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || obj.format !== 'botanical-tree-preset' || !obj.params) return null;
    const species = resolveSpeciesKey(obj.species);
    const lighting = resolvedLighting(obj.lighting);
    const base = createParams(species, lighting);
    const params = sanitizeParams(base, obj.params);
    const seed = typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? (obj.seed >>> 0) : DEFAULT_SEED;
    return { version: 1, species, lighting, seed, params: diffFromDefaults(base, params), resolvedParams: params };
  } catch { return null; }
}
