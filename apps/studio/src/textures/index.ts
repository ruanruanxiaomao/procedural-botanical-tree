/**
 * Texture pipeline: lazy WebP photo textures → derived PBR data maps, manual import and fallbacks.
 *
 * Priority: local manual import (PNG/JPG) > lazy WebP pair for the current species > procedural.
 * Derived maps:
 *   bark:  albedo RGB + roughness(A)  |  data RG tangent normal, B cavity AO, A height
 *   leaf:  RGBA atlas (4px dilation)  |  data RG vein/edge normal, B transmission, A micro-roughness
 */
import * as THREE from 'three';
import { clamp, smooth, buildBarkBuffers, barkKindForParams, type AtlasKind, type BarkBuffers } from '@botanical-tree/core';
import { getProceduralLeaf, dilateAlbedo } from './leafAtlas.js';
import { getMaxAniso, setMaxAniso } from './aniso.js';
import { textureAssetUrl, isLowResPreferred } from '../assetUrls.js';

export { setMaxAniso };

export type PhotoSource = 'local' | 'auto' | 'embed';
export type PhotoKind = 'oak' | 'pine' | 'willow';
export const PHOTO_KINDS: PhotoKind[] = ['oak', 'pine', 'willow'];
export const PHOTO_SIZE = 1024;

export interface PhotoBark {
  albedoTex: THREE.DataTexture; dataTex: THREE.DataTexture;
  height: Float32Array; heightSmooth: Float32Array; size: number;
  exportCanvas?: HTMLCanvasElement;
}
export interface PhotoLeaf {
  atlas: THREE.DataTexture; data: THREE.DataTexture; size: number;
  exportCanvas?: HTMLCanvasElement;
}

export const photoLeaf: Partial<Record<PhotoKind, PhotoLeaf>> = {};
export const photoBark: Partial<Record<PhotoKind, PhotoBark>> = {};
export const photoStatus: { bark: Partial<Record<PhotoKind, PhotoSource>>; leaf: Partial<Record<PhotoKind, PhotoSource>> } = { bark: {}, leaf: {} };

let changeHandler: (() => void) | null = null;
export function setTextureChangeHandler(fn: () => void): void { changeHandler = fn; }
function notifyChanged(): void { if (changeHandler) changeHandler(); }

const procBarkCache: Partial<Record<PhotoKind, PhotoBark>> = {};

/* ---------------- packed DataTexture helper ---------------- */
export function makeDataTex(arr: Uint8Array, S: number, srgb: boolean, repeat: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(arr as any, S, S, THREE.RGBAFormat);
  tex.flipY = true;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = getMaxAniso();
  tex.needsUpdate = true;
  return tex;
}

/* ---------------- procedural bark (zero-asset fallback, pure data in core) ---------------- */
function wrapProceduralBark(kind: PhotoKind): PhotoBark {
  const buf: BarkBuffers = buildBarkBuffers(kind);
  const albedoTex = makeDataTex(buf.albedo, buf.size, true, true);
  const dataTex = makeDataTex(buf.data, buf.size, false, true);
  const res: PhotoBark = { albedoTex, dataTex, height: buf.height, heightSmooth: buf.height, size: buf.size };
  // Canvas for GLB export (data-space rows flipped back to image orientation).
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = cv.height = buf.size;
    const g = cv.getContext('2d')!; const id = g.createImageData(buf.size, buf.size); const S = buf.size;
    for (let y = 0; y < S; y++) {
      const srcRow = (S - 1 - y) * S;
      for (let x = 0; x < S; x++) {
        const si = (srcRow + x) * 4, di = (y * S + x) * 4;
        id.data[di] = buf.albedo[si]; id.data[di + 1] = buf.albedo[si + 1]; id.data[di + 2] = buf.albedo[si + 2]; id.data[di + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0); res.exportCanvas = cv;
  }
  return res;
}
export function getProceduralBark(kind: PhotoKind): PhotoBark {
  if (!procBarkCache[kind]) procBarkCache[kind] = wrapProceduralBark(kind);
  return procBarkCache[kind]!;
}

/* ---------------- lookup ---------------- */
export function getLeafAtlas(kind: string): { atlas: THREE.Texture; data: THREE.Texture } {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  return photoLeaf[k] || getProceduralLeaf(k);
}
export function getBark(kind: string): PhotoBark {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  return photoBark[k] || getProceduralBark(k);
}
/** Height field consumed by the generator for 18-side trunk displacement. */
export function getBarkHeight(kind: string): { height: Float32Array; size: number } {
  const b = getBark(kind);
  return { height: b.heightSmooth || b.height, size: b.size };
}
export function photoCount(): number {
  return PHOTO_KINDS.reduce((n, k) => n + (photoStatus.bark[k] ? 1 : 0) + (photoStatus.leaf[k] ? 1 : 0), 0);
}
export function speciesTexturesReady(kind: string): boolean {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  return !!(photoBark[k] && photoLeaf[k]);
}

/* ---------------- image decode + derived maps ---------------- */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('texture load failed: ' + (src.length > 80 ? src.slice(0, 80) + '…' : src)));
    im.src = src;
  });
}
function imageToData(img: CanvasImageSource & { width?: number; height?: number }, S: number): ImageData {
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, S, S);
  return g.getImageData(0, 0, S, S);
}
/** Separable wrap-around box blur (keeps 4-way continuity; separates macro/micro detail and local means). */
export function boxBlurWrap(src: Float32Array, S: number, r: number): Float32Array {
  const tmp = new Float32Array(S * S), out = new Float32Array(S * S);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < S; y++) {
    const row = y * S; let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + ((k % S) + S) % S];
    for (let x = 0; x < S; x++) {
      tmp[row + x] = acc * inv;
      acc += src[row + ((x + r + 1) % S)] - src[row + ((x - r + S) % S)];
    }
  }
  for (let x = 0; x < S; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[(((k % S) + S) % S) * S + x];
    for (let y = 0; y < S; y++) {
      out[y * S + x] = acc * inv;
      acc += tmp[((y + r + 1) % S) * S + x] - tmp[((y - r + S) % S) * S + x];
    }
  }
  return out;
}

/** Photo bark JPG/WebP → derived data map + albedo with roughness in A. */
function buildPhotoBark(img: HTMLImageElement, kind: string): PhotoBark {
  const S = PHOTO_SIZE, N = S * S;
  const src = imageToData(img, S).data;
  const R = new Uint8Array(N), G = new Uint8Array(N), B = new Uint8Array(N), lum = new Float32Array(N);
  for (let yImg = 0; yImg < S; yImg++) {
    const yd = S - 1 - yImg; // flip into data space: row0 ↔ v=0
    for (let x = 0; x < S; x++) {
      const si = (yImg * S + x) * 4, di = yd * S + x;
      R[di] = src[si]; G[di] = src[si + 1]; B[di] = src[si + 2];
      lum[di] = (0.299 * src[si] + 0.587 * src[si + 1] + 0.114 * src[si + 2]) / 255;
    }
  }
  const H = new Float32Array(N);
  for (let i = 0; i < N; i++) H[i] = smooth(0.08, 0.88, lum[i]);
  const mean = boxBlurWrap(H, S, 10);
  for (let i = 0; i < N; i++) H[i] = clamp(0.5 + (H[i] - mean[i]) * 1.25 + (mean[i] - 0.5) * 0.55, 0, 1);
  const hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) hist[Math.min(255, (H[i] * 255) | 0)]++;
  let acc = 0, lo = 0, hi = 255;
  for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= N * 0.02) { lo = k; break; } }
  acc = 0;
  for (let k = 255; k >= 0; k--) { acc += hist[k]; if (acc >= N * 0.02) { hi = k; break; } }
  const loV = lo / 255, hiV = Math.max(loV + 0.06, hi / 255);
  for (let i = 0; i < N; i++) H[i] = clamp((H[i] - loV) / (hiV - loV), 0, 1) * 0.92 + 0.04;
  const strength = kind === 'pine' ? 11.0 : (kind === 'willow' ? 4.8 : 9.5);
  const alb = new Uint8Array(N * 4), data = new Uint8Array(N * 4);
  const Hs = (x: number, y: number) => H[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, o = i * 4;
    const dx1 = (Hs(x + 1, y - 1) + 2 * Hs(x + 1, y) + Hs(x + 1, y + 1)) - (Hs(x - 1, y - 1) + 2 * Hs(x - 1, y) + Hs(x - 1, y + 1));
    const dy1 = (Hs(x - 1, y + 1) + 2 * Hs(x, y + 1) + Hs(x + 1, y + 1)) - (Hs(x - 1, y - 1) + 2 * Hs(x, y - 1) + Hs(x + 1, y - 1));
    const dx3 = (Hs(x + 3, y - 3) + 2 * Hs(x + 3, y) + Hs(x + 3, y + 3)) - (Hs(x - 3, y - 3) + 2 * Hs(x - 3, y) + Hs(x - 3, y + 3));
    const dy3 = (Hs(x - 3, y + 3) + 2 * Hs(x, y + 3) + Hs(x + 3, y + 3)) - (Hs(x - 3, y - 3) + 2 * Hs(x, y - 3) + Hs(x + 3, y - 3));
    const sdx = (0.58 * dx1 + 0.22 * dx3) * strength;
    const sdy = (0.58 * dy1 + 0.22 * dy3) * strength;
    let nx = -sdx, ny = sdy, nz = 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    const lap = Math.abs(4 * H[i] - (Hs(x - 1, y) + Hs(x + 1, y) + Hs(x, y - 1) + Hs(x, y + 1)));
    const ao = clamp(0.35 + 0.65 * H[i] - 4.5 * lap, 0, 1);
    data[o] = (nx / l * 0.5 + 0.5) * 255; data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
    data[o + 2] = ao * 255; data[o + 3] = H[i] * 255;
    const rough = clamp(0.94 - 0.20 * smooth(0.45, 0.92, H[i]) - 0.06 * (1 - H[i]), 0.62, 0.97);
    alb[o] = R[i]; alb[o + 1] = G[i]; alb[o + 2] = B[i]; alb[o + 3] = rough * 255;
  }
  const exportCanvas = document.createElement('canvas'); exportCanvas.width = exportCanvas.height = S;
  exportCanvas.getContext('2d')!.drawImage(img, 0, 0, S, S);
  return {
    albedoTex: makeDataTex(alb, S, true, true), dataTex: makeDataTex(data, S, false, true),
    height: H, heightSmooth: boxBlurWrap(H, S, 40), size: S, exportCanvas
  };
}

/** Photo leaf atlas PNG/WebP → { atlas(RGBA sRGB) + data(RG vein normal · B thickness · A micro-roughness) }. */
function buildPhotoLeafAtlas(img: HTMLImageElement, kind: string): PhotoLeaf {
  const S = PHOTO_SIZE, N = S * S;
  const im = imageToData(img, S);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.putImageData(im, 0, 0);
  const spilled = dilateAlbedo(g, S, 4);
  const atlas = makeDataTex(new Uint8Array(spilled.data.buffer, spilled.data.byteOffset, spilled.data.length), S, true, false);
  const d = im.data;
  const alpha = new Float32Array(N), lum = new Float32Array(N), lumW = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const o = i * 4, a = d[o + 3] / 255;
    alpha[i] = a;
    const l = (0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]) / 255;
    lum[i] = l; lumW[i] = l * a;
  }
  const INF = 1e6, D2 = 1.41421356, dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = alpha[i] > 0.38 ? INF : 0;
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    const i = y * S + x; if (!dist[i]) continue;
    let v = dist[i];
    v = Math.min(v, dist[i - 1] + 1, dist[i - S] + 1, dist[i - S - 1] + D2, dist[i - S + 1] + D2);
    dist[i] = v;
  }
  for (let y = S - 2; y > 0; y--) for (let x = S - 2; x > 0; x--) {
    const i = y * S + x; if (!dist[i]) continue;
    let v = dist[i];
    v = Math.min(v, dist[i + 1] + 1, dist[i + S] + 1, dist[i + S + 1] + D2, dist[i + S - 1] + D2);
    dist[i] = v;
  }
  const aBlur = boxBlurWrap(alpha, S, 6), lBlur = boxBlurWrap(lumW, S, 6);
  const aBlur2 = boxBlurWrap(alpha, S, 2), lBlur2 = boxBlurWrap(lumW, S, 2);
  const Ht = new Float32Array(N), thick = new Float32Array(N), rough = new Float32Array(N);
  const Q = S / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const l0 = lum[i];
    const l6 = lBlur[i] / Math.max(aBlur[i], 0.08);
    const l2 = lBlur2[i] / Math.max(aBlur2[i], 0.08);
    const ridge = clamp((l0 - l6) / 0.075, -1, 1);
    const hp = Math.abs(l0 - l2);
    const dt = Math.min(dist[i], 40);
    Ht[i] = clamp(0.46 + 0.34 * ridge + 0.20 * smooth(0, 16, dt) - 0.10 * (1 - smooth(0, 5, dt)), 0, 1);
    const veinK = smooth(0.18, 0.62, ridge);
    const localX = x % Q, yFromBottom = Q - 1 - (y % Q);
    const midK = (1 - smooth(0.012, 0.050, Math.abs(localX - Q * 0.5) / Q)) * smooth(0.02, 0.16, yFromBottom / Q);
    const baseK = 1 - smooth(0.0, 0.16, yFromBottom / Q);
    thick[i] = clamp(0.85 - 0.50 * veinK - 0.55 * midK - 0.45 * baseK, 0.16, 0.95);
    rough[i] = clamp(0.40 + 0.32 * smooth(0.008, 0.05, hp) - 0.05 * veinK, 0.36, 0.64);
  }
  const data = new Uint8Array(N * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, o = i * 4;
    const xm = (x - 1 + S) % S, xp = (x + 1) % S, ym = (y - 1 + S) % S, yp = (y + 1) % S;
    const dx = (Ht[ym * S + xp] + 2 * Ht[y * S + xp] + Ht[yp * S + xp]) - (Ht[ym * S + xm] + 2 * Ht[y * S + xm] + Ht[yp * S + xm]);
    const dy = (Ht[yp * S + xm] + 2 * Ht[yp * S + x] + Ht[yp * S + xp]) - (Ht[ym * S + xm] + 2 * Ht[ym * S + x] + Ht[ym * S + xp]);
    let nx = -dx * 2.6, ny = dy * 2.6, nz = 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    data[o] = (nx / l * 0.5 + 0.5) * 255; data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
    data[o + 2] = thick[i] * 255; data[o + 3] = rough[i] * 255;
  }
  return { atlas, data: makeDataTex(data, S, false, false), size: S, exportCanvas: cv };
}

/** Bumped whenever a species' bark height field is replaced (resolution upgrade / manual import). */
const barkVersion: Partial<Record<PhotoKind, number>> = {};
export function barkRevision(kind: string): number {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  return barkVersion[k] || 0;
}
function ingestBarkImage(kind: PhotoKind, img: HTMLImageElement, label: PhotoSource): void {
  const next = buildPhotoBark(img, kind), old = photoBark[kind];
  photoBark[kind] = next; photoStatus.bark[kind] = label;
  barkVersion[kind] = (barkVersion[kind] || 0) + 1;
  if (old) { old.albedoTex.dispose(); old.dataTex.dispose(); }
}
function ingestLeafImage(kind: PhotoKind, img: HTMLImageElement, label: PhotoSource): void {
  const next = buildPhotoLeafAtlas(img, kind), old = photoLeaf[kind];
  photoLeaf[kind] = next; photoStatus.leaf[kind] = label;
  if (old) { old.atlas.dispose(); old.data.dispose(); }
}

export function matchTextureName(name: string): { type: 'bark' | 'leaf'; kind: PhotoKind } | null {
  const s = String(name).toLowerCase();
  const m = /(bark|leaf)[_\-\.]?(oak|pine|willow)/.exec(s);
  if (m) return { type: m[1] as any, kind: m[2] as PhotoKind };
  const m2 = /(oak|pine|willow)[_\-\.]?(bark|leaf)/.exec(s);
  if (m2) return { type: m2[2] as any, kind: m2[1] as PhotoKind };
  return null;
}

/* ---------------- lazy WebP loading (progressive: 512² first, then 1024² on idle) ---------------- */
const loadingPromises = new Map<PhotoKind, Promise<number>>();
/** Parts of each species that were filled from the 512² URL and are candidates for the 1024² upgrade. */
const lowResParts = new Map<PhotoKind, { bark: boolean; leaf: boolean }>();
/** Textures fetched so far since the last reset (diagnostics / tests). */
const fetched: string[] = [];

function scheduleIdle(fn: () => void, timeoutMs = 2500): void {
  const ric = (globalThis as any).requestIdleCallback;
  if (typeof ric === 'function') ric(fn, { timeout: timeoutMs });
  else setTimeout(fn, 300);
}

async function fetchPair(k: PhotoKind, res: 'low' | 'full', track: { bark: boolean; leaf: boolean }): Promise<number> {
  let n = 0;
  const jobs: Promise<void>[] = [];
  const wantBark = !photoBark[k] || (res === 'full' && track.bark && photoStatus.bark[k] === 'auto');
  const wantLeaf = !photoLeaf[k] || (res === 'full' && track.leaf && photoStatus.leaf[k] === 'auto');
  if (wantBark) {
    const url = textureAssetUrl(`bark_${k}_albedo`, res);
    if (url) jobs.push(loadImage(url).then(img => {
      // a manual import or a tier change may have won the race while the image was in flight
      if (res === 'full' && (isLowResPreferred() || photoStatus.bark[k] === 'local')) return;
      ingestBarkImage(k, img, 'auto'); track.bark = res === 'low'; fetched.push(`${k}:bark:${res}`); n++;
    }).catch(() => {}));
  }
  if (wantLeaf) {
    const url = textureAssetUrl(`leaf_${k}_atlas`, res);
    if (url) jobs.push(loadImage(url).then(img => {
      if (res === 'full' && (isLowResPreferred() || photoStatus.leaf[k] === 'local')) return;
      ingestLeafImage(k, img, 'auto'); track.leaf = res === 'low'; fetched.push(`${k}:leaf:${res}`); n++;
    }).catch(() => {}));
  }
  await Promise.all(jobs);
  return n;
}

/** After the fast 512² pair is visible, upgrade to the 1024² pair when the browser is idle. */
function upgradeToFull(k: PhotoKind, track: { bark: boolean; leaf: boolean }): void {
  scheduleIdle(async () => {
    if (isLowResPreferred()) return; // low tier (or auto-downgrade) keeps 512²
    if (!track.bark && !track.leaf) return;
    const n = await fetchPair(k, 'full', track);
    if (n) notifyChanged();
  });
}

/**
 * Ensure the WebP pair for one species is loaded. Only the active species is fetched at first paint:
 * the 512² pair resolves this promise (fast, < 450 KB first-paint budget), while high/medium tiers
 * upgrade to 1024² in the background and fire the change handler once more. Manual imports always win.
 */
export function ensureSpeciesTextures(kind: string): Promise<number> {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  const existing = loadingPromises.get(k);
  if (existing) return existing;
  const job = (async () => {
    const track = lowResParts.get(k) ?? { bark: false, leaf: false };
    lowResParts.set(k, track);
    // Already low-res but a previous upgrade was cancelled (e.g. tier bounced back to high)?
    if (photoBark[k] && photoLeaf[k] && (track.bark || track.leaf) && !isLowResPreferred()) upgradeToFull(k, track);
    const n = await fetchPair(k, 'low', track);
    if (n) notifyChanged();
    if (!isLowResPreferred() && (track.bark || track.leaf)) upgradeToFull(k, track);
    return n;
  })();
  loadingPromises.set(k, job);
  return job;
}
/** Drop cached in-flight load state (e.g. after a tier change); already-ingested textures stay. */
export function resetLazyLoadCache(): void { loadingPromises.clear(); fetched.length = 0; }
/** Texture resolution actually used for a species, for the status line and tests. */
export function textureResOf(kind: string): '1024' | '512' | 'procedural' | 'mixed' {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  const b = photoStatus.bark[k], l = photoStatus.leaf[k];
  if (!b && !l) return 'procedural';
  const track = lowResParts.get(k);
  const bFull = !!b && !(track?.bark && b === 'auto'), lFull = !!l && !(track?.leaf && l === 'auto');
  if (bFull && lFull) return '1024';
  if (!bFull && !lFull) return '512';
  return 'mixed';
}
/** Log of texture URLs fetched since the last reset, e.g. ['oak:bark:low','oak:leaf:low','oak:leaf:full']. */
export function textureFetchLog(): string[] { return [...fetched]; }

/* ---------------- manual import ---------------- */
export async function ingestTextureFiles(fileList: FileList | File[]): Promise<number> {
  const files = [...fileList];
  let n = 0;
  for (const f of files) {
    const hit = matchTextureName(f.name);
    if (!hit) continue;
    const url = URL.createObjectURL(f);
    try {
      const img = await loadImage(url);
      if (hit.type === 'bark') ingestBarkImage(hit.kind, img, 'local');
      else ingestLeafImage(hit.kind, img, 'local');
      n++;
    } catch (e) { /* single failure never blocks the rest */ }
    finally { URL.revokeObjectURL(url); }
  }
  if (n) notifyChanged();
  return n;
}
export async function ingestDropped(dt: DataTransfer): Promise<number> {
  const entries: { entry: any; file: File | null }[] = [];
  const items = dt.items ? [...dt.items] : [];
  for (const it of items) {
    if (it.kind !== 'file') continue;
    const en = (it as any).webkitGetAsEntry ? (it as any).webkitGetAsEntry() : null;
    entries.push({ entry: en, file: it.getAsFile ? it.getAsFile() : null });
  }
  const out: File[] = [];
  async function walk(entry: any) {
    if (!entry) return;
    if (entry.isFile) {
      const f = await new Promise<File | null>(res => entry.file(res, () => res(null)));
      if (f) out.push(f);
    } else if (entry.isDirectory) {
      const rd = entry.createReader();
      const batch: any[] = await new Promise(res => rd.readEntries(res, () => res([])));
      for (const ch of batch) await walk(ch);
    }
  }
  if (entries.some(e => e.entry)) { for (const e of entries) if (e.entry) await walk(e.entry); }
  else { for (const f of [...(dt.files || [])]) out.push(f); }
  return ingestTextureFiles(out);
}

/* ---------------- export texture canvases ---------------- */
export function getLeafExportCanvas(kind: string): HTMLCanvasElement | null {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  if (photoLeaf[k]?.exportCanvas) return photoLeaf[k]!.exportCanvas!;
  // Procedural atlas: materialise its RGBA DataTexture into a canvas (top row first).
  const tex: any = getLeafAtlas(k).atlas;
  const S = tex.image.width;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!; const id = g.createImageData(S, S);
  const d = tex.image.data;
  for (let y = 0; y < S; y++) {
    const src = (S - 1 - y) * S * 4, dst = y * S * 4;
    id.data.set(d.subarray(src, src + S * 4), dst);
  }
  g.putImageData(id, 0, 0);
  return cv;
}
export function getBarkExportCanvas(kind: string): HTMLCanvasElement | null {
  const k: PhotoKind = (kind === 'pine' || kind === 'willow') ? kind : 'oak';
  return getBark(k).exportCanvas || null;
}
