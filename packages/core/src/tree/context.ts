/**
 * Per-build mutable context. The generator is intentionally synchronous and single-threaded
 * inside a worker; each call to resetTreeContext() reseeds the RNG so builds are reproducible.
 */
import { mulberry32, clamp, smooth, hslLinear, type RNG } from '../math.js';
import { createParams, type TreeParams } from '../presets/index.js';

export { clamp, smooth, hslLinear };

export const GRID = { bx: 6.5, by: 12.0, bz: 6.5, rmax: 5.0, crownW: 1, crownH: 1 };
export const MAX_NODES = 940;
export const GOLDEN = 2.399963229728653;
export const STEP = 0.50;

/** Live parameter object shared by the generator modules. */
export const P: TreeParams = createParams();
/** Seeded PRNG; re-assigned by resetTreeContext. */
export let rnd: RNG = mulberry32(1);
/** Fixed-seed stream for non-tree decor (ground texture etc.). */
export const trr = (() => { const r = mulberry32(0xC0FFEE); return (a: number, b: number) => a + (b - a) * r(); })();
export const rr = (a: number, b: number): number => a + (b - a) * rnd();

export function resetTreeContext(params: TreeParams, seed: number): void {
  // Keep P's hidden class stable — deleting keys turns it into a slow dictionary object.
  Object.assign(P, params);
  rnd = mulberry32(seed);
  GRID.crownW = P.crownW; GRID.crownH = P.crownH;
  GRID.bx = 6.5 * P.crownW; GRID.by = 16 * 0.75 * P.crownH; GRID.bz = 6.5 * P.crownW; GRID.rmax = 5.0 * P.crownW;
}

/** Canopy envelope radius by normalized height h∈[0,1]. */
export function envelopeRadius(h: number, crown: string): number {
  h = clamp(h, 0, 1);
  if (crown === 'cone') return 0.96 * (1 - h) + 0.08;
  if (crown === 'umbrella') return h < 0.42 ? 0.18 + 0.32 * h
    : 1.06 * Math.pow(Math.max(0, Math.sin(Math.PI * (h - 0.20) / 1.38)), 0.42);
  return 0.90 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(h, 0.62))), 0.72) + 0.08;
}
