/**
 * Vite asset manifest for the 6 WebP texture sets at two resolutions.
 * In normal builds these are hashed URLs emitted as separate files; in `--mode singlefile`
 * they are inlined as data URLs. Only the current species pair is fetched at runtime (lazy).
 *
 * Loading strategy (see textures/index.ts):
 *   1. Every species first loads its 512² pair (65–157 KB) so the first textured frame stays
 *      under the 450 KB first-paint budget.
 *   2. On high/medium tiers the 1024² pair is then fetched on idle and swapped in behind the scenes.
 *   3. The low tier only ever fetches the 512² pair.
 */
const MAP1024 = import.meta.glob('./assets/textures/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const MAP512 = import.meta.glob('./assets/textures/512/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let preferLowRes = false;

export function setPreferLowRes(v: boolean): void { preferLowRes = v; }
export function isLowResPreferred(): boolean { return preferLowRes; }

/** Resolve a texture base name (e.g. "bark_oak_albedo") to a URL. `res` overrides the global preference. */
export function textureAssetUrl(baseName: string, res?: 'low' | 'full'): string | null {
  const file = `${baseName}.webp`;
  const low = res ? res === 'low' : preferLowRes;
  if (low) {
    return MAP512[`./assets/textures/512/${file}`] ?? MAP1024[`./assets/textures/${file}`] ?? null;
  }
  return MAP1024[`./assets/textures/${file}`] ?? MAP512[`./assets/textures/512/${file}`] ?? null;
}

/** All texture base names currently known (used by tests / export debugging). */
export function textureAssetList(): string[] {
  return Object.keys(MAP1024).map(p => p.replace(/^.*\//, '').replace(/\.webp$/, '')).sort();
}
