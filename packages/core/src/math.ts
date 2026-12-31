/**
 * Deterministic RNG, noise, terrain and small math helpers. No DOM, no Three.js.
 */
export type RNG = () => number;

export function mulberry32(seed: number): RNG {
  let a = seed | 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const norm3 = (x: number, y: number, z: number): [number, number, number] => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/* ---- Unified terrain height + procedural noise (ground / meadow / mossy rocks / litter / roots) ---- */
export function tHash2(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function tNoise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (tHash2(xi, yi) * (1 - u) + tHash2(xi + 1, yi) * u) * (1 - v)
    + (tHash2(xi, yi + 1) * (1 - u) + tHash2(xi + 1, yi + 1) * u) * v;
}
export function fbm2D(x: number, y: number): number {
  return 0.50 * tNoise2(x, y) + 0.25 * tNoise2(x * 2.03 + 11.7, y * 2.03 + 5.1)
    + 0.15 * tNoise2(x * 4.1 + 3.3, y * 4.1 + 7.7) + 0.10 * tNoise2(x * 8.3 + 1.7, y * 8.3 + 2.9);
}
export function tHash3(x: number, y: number, z: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1440662683);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function tNoise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const n = (a: number, b: number, c: number) => tHash3(xi + a, yi + b, zi + c);
  const x00 = n(0, 0, 0) * (1 - u) + n(1, 0, 0) * u, x10 = n(0, 1, 0) * (1 - u) + n(1, 1, 0) * u;
  const x01 = n(0, 0, 1) * (1 - u) + n(1, 0, 1) * u, x11 = n(0, 1, 1) * (1 - u) + n(1, 1, 1) * u;
  return (x00 * (1 - v) + x10 * v) * (1 - w) + (x01 * (1 - v) + x11 * v) * w;
}
/** Central knoll + low-frequency roll + distant rise. terrainHeight(0,0) === 0. */
export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const knoll = 0.65 * Math.exp(-(r * r) / 95.0);
  const roll = (fbm2D(x * 0.045 + 3.1, z * 0.045 - 1.7) - 0.5) * 1.4 * smooth(1.2, 10.0, r);
  const valley = Math.max(0, (r - 36) * 0.035) * (0.4 + 0.6 * fbm2D(x * 0.03, z * 0.03));
  return knoll + roll + valley - 0.65;
}
/** S-shaped trodden footpath centre line. */
export function pathX(z: number): number { return 2.6 + 2.2 * Math.sin(z * 0.11); }

export function srgbLin(v: number): number {
  return v <= 0.04045 ? v * 0.0773993808 : Math.pow(v * 0.9478672986 + 0.0521327014, 2.4);
}
/** HSL (hue wrapped, sRGB) → three consecutive linear RGB floats in `arr[o..o+2]`. */
export function hslLinear(h: number, s: number, l: number, arr: ArrayLike<number> & { [n: number]: number }, o: number): void {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 1) + 1) % 1) * 6;
  const x = c * (1 - Math.abs(hp % 2 - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; } else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; } else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; } else { r = c; b = x; }
  const m = l - c * 0.5;
  arr[o] = srgbLin(r + m); arr[o + 1] = srgbLin(g + m); arr[o + 2] = srgbLin(b + m);
}

/** Rodriques rotation of vector (x,y,z) about axis (ax,ay,az) by `ang`. */
export function rotAxis(x: number, y: number, z: number, ax: number, ay: number, az: number, ang: number): [number, number, number] {
  const c = Math.cos(ang), s = Math.sin(ang), d = ax * x + ay * y + az * z;
  return [x * c + (ay * z - az * y) * s + ax * d * (1 - c),
          y * c + (az * x - ax * z) * s + ay * d * (1 - c),
          z * c + (ax * y - ay * x) * s + az * d * (1 - c)];
}
/** Orthonormal basis around tangent t; returns [N(3), B(3)]. */
export function basisPerp(tx: number, ty: number, tz: number): [number, number, number, number, number, number] {
  let ux = -tz, uz = tx, ul = Math.hypot(ux, uz);
  if (ul < 1e-4) { ux = 1; uz = 0; ul = 1; }
  ux /= ul; uz /= ul;
  return [ux, 0, uz, ty * uz, tz * ux - tx * uz, -ty * ux];
}
export function flattenDir(dx: number, dy: number, dz: number, flat: number): [number, number, number] {
  const fy = 0.40 + 0.60 * flat;
  const l = Math.hypot(dx, dy * fy, dz) || 1;
  return [dx / l, dy * fy / l, dz / l];
}
