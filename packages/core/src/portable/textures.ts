/**
 * Browser-only procedural helper textures for the portable `BotanicalTree` class.
 * These keep the npm package zero-asset: four simple leaf silhouettes in a 2×2 atlas
 * (one per quadrant, matching the Studio atlas convention) + a far-LOD canopy impostor.
 * For photoreal foliage, Studio's photo pipeline (baked data maps + PBR shader) is used instead.
 */
import * as THREE from 'three';
import type { AtlasKind } from '../presets/index.js';
import { mulberry32 } from '../math.js';

export function canUseCanvas(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function drawLeafShape(g: CanvasRenderingContext2D, cx: number, baseY: number, len: number, wid: number, fill: string, vein: string): void {
  // Leaf points up: base at baseY, tip at baseY - len (canvas y grows downward).
  const tipY = baseY - len;
  g.beginPath();
  g.moveTo(cx, baseY);
  g.bezierCurveTo(cx - wid * 0.95, baseY - len * 0.25, cx - wid * 0.80, baseY - len * 0.72, cx, tipY);
  g.bezierCurveTo(cx + wid * 0.80, baseY - len * 0.72, cx + wid * 0.95, baseY - len * 0.25, cx, baseY);
  g.closePath();
  g.fillStyle = fill; g.fill();
  g.strokeStyle = vein; g.lineWidth = Math.max(1, wid * 0.035); g.beginPath();
  g.moveTo(cx, baseY); g.lineTo(cx, tipY + len * 0.04); g.stroke();
  g.lineWidth = Math.max(0.6, wid * 0.018);
  for (let k = 1; k <= 4; k++) {
    const t = k / 5, y = baseY - len * t, w = wid * 0.62 * Math.sin(Math.PI * t);
    g.beginPath(); g.moveTo(cx, y); g.lineTo(cx - w, y - len * 0.09); g.stroke();
    g.beginPath(); g.moveTo(cx, y); g.lineTo(cx + w, y - len * 0.09); g.stroke();
  }
}

function drawNeedleFan(g: CanvasRenderingContext2D, cx: number, baseY: number, len: number, wid: number, fill: string, vein: string): void {
  for (let k = -3; k <= 3; k++) {
    const ang = k * 0.17;
    const ex = cx + Math.sin(ang) * len * 0.82, ey = baseY - Math.cos(ang) * len * 0.92;
    g.strokeStyle = fill; g.lineWidth = Math.max(2, wid * 0.13); g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx, baseY); g.quadraticCurveTo(cx + Math.sin(ang) * len * 0.42, baseY - len * 0.5, ex, ey); g.stroke();
    g.strokeStyle = vein; g.lineWidth = Math.max(0.8, wid * 0.035);
    g.beginPath(); g.moveTo(cx, baseY); g.lineTo(ex, ey); g.stroke();
  }
}

/** 4-quadrant procedural leaf atlas as a CanvasTexture (browser only; returns null in Node). */
export function createPortableLeafTexture(kind: AtlasKind = 'oak'): THREE.CanvasTexture | null {
  if (!canUseCanvas()) return null;
  const S = 256, Q = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const palette = kind === 'pine'
    ? [['#1f3a22', '#31502e'], ['#294a27', '#3d5e36'], ['#1b3420', '#2c4a2a'], ['#365a2e', '#4c6b3c']]
    : kind === 'willow'
      ? [['#4f7a3a', '#6e9552'], ['#5d8746', '#7aa35f'], ['#456f35', '#648c4c'], ['#6b944d', '#86ab65']]
      : [['#3c6b2a', '#5f8a43'], ['#4a7a32', '#6f984f'], ['#356127', '#58823e'], ['#5a8a3b', '#7da35a']];
  for (let q = 0; q < 4; q++) {
    const ox = (q % 2) * Q, oyTop = Math.floor(q / 2) * Q;
    const [fill, vein] = palette[q];
    if (kind === 'pine') drawNeedleFan(g, ox + Q * 0.5, oyTop + Q * 0.94, Q * 0.88, Q * 0.34, fill, vein);
    else if (kind === 'willow') drawLeafShape(g, ox + Q * 0.5, oyTop + Q * 0.96, Q * 0.92, Q * 0.26, fill, vein);
    else drawLeafShape(g, ox + Q * 0.5, oyTop + Q * 0.95, Q * 0.90, Q * 0.44, fill, vein);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Far-LOD canopy impostor: three crossed alpha-tested planes painted with leaf dabs. */
export function createCanopyImpostorTexture(kind: AtlasKind = 'oak', seed = 1): THREE.CanvasTexture | null {
  if (!canUseCanvas()) return null;
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32((seed | 0) ^ 0x5f3759df);
  const cols = kind === 'pine' ? ['#1f3521', '#2c482a', '#3c5a33', '#182b1c']
    : kind === 'willow' ? ['#5a8145', '#6f9654', '#466d38', '#86a467']
      : ['#35622a', '#477537', '#558543', '#294f23'];
  // Irregular canopy blob built from many leaf dabs inside an ellipse.
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.55) * 0.46;
    // slightly flatten bottom / round top
    const x = 0.5 + Math.cos(a) * r * (0.96 + 0.06 * Math.sin(a * 3));
    const y = 0.5 + Math.sin(a) * r * (0.94 + 0.05 * Math.cos(a * 4));
    const w = 4 + rnd() * 9, h = 2 + rnd() * 5;
    g.save(); g.translate(x * S, y * S); g.rotate(rnd() * Math.PI);
    g.globalAlpha = 0.45 + rnd() * 0.5; g.fillStyle = cols[(rnd() * cols.length) | 0];
    g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // soft core density
  const grd = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.08, S * 0.5, S * 0.5, S * 0.48);
  grd.addColorStop(0, 'rgba(30,58,26,0.50)'); grd.addColorStop(0.72, 'rgba(35,65,30,0.20)'); grd.addColorStop(1, 'rgba(35,65,30,0)');
  g.globalAlpha = 1; g.fillStyle = grd; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Convert a canvas backing texture to PNG bytes (top row first) for GLB embedding. */
export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('toBlob failed')), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/** Convert any texture whose image is drawable to PNG bytes; returns null when unavailable. */
export async function textureToPngBytes(tex: THREE.Texture | null | undefined): Promise<Uint8Array | null> {
  const img: any = tex?.image;
  if (!img || !canUseCanvas()) return null;
  if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) return canvasToPngBytes(img);
  const w = img.width || img.videoWidth, h = img.height || img.videoHeight;
  if (!w || !h) return null;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  // DataTexture (raw RGBA, row 0 is the bottom in three with flipY=true) → canvas is top-first.
  if (img.data && (img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray)) {
    const S = img.width;
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = S;
    const id = new ImageData(new Uint8ClampedArray(img.data.buffer.slice(0)), S, S);
    tmp.getContext('2d')!.putImageData(id, 0, 0);
    if (tex!.flipY) { g.translate(0, h); g.scale(1, -1); }
    g.drawImage(tmp, 0, 0, w, h);
    if (tex!.flipY) g.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    g.drawImage(img as any, 0, 0, w, h);
  }
  return canvasToPngBytes(cv);
}
