import type { TreeParams } from '../presets/index.js';
import { barkKindForParams, type AtlasKind } from '../presets/index.js';
import { clamp } from '../math.js';
import { resetTreeContext, GRID, P } from './context.js';
import { buildSkeleton, buildClumps } from './skeleton.js';
import { pruneToClumps, attachShootsAndPipe, buildRoots } from './shoots.js';
import { buildBranchGeometry, type BranchGeometryArrays, type BranchDetail } from './branch.js';
import { buildLeafMeshData, type LeafBaseGeometry, type LeafInstanceData } from './clumps.js';
import { buildBarkBuffers } from '../textures/proceduralBark.js';
import type { BoundsData, BuildStats } from './types.js';

export type { BranchGeometryArrays, LeafBaseGeometry, LeafInstanceData };

export interface GenerateOptions {
  /** LOD1 uses 'half': 9 trunk sides, 4-sided secondary limbs, fewer radial segments. */
  branchDetail?: BranchDetail;
  /** Emit every Nth leaf cluster (LOD1 uses 2 = 50% of clusters). */
  leafStride?: number;
  /** Uniform instance scale for surviving clusters (LOD1 uses sqrt(1.4) to keep canopy volume). */
  leafScale?: number;
  /** Photo-derived bark height field (bark.heightSmooth). Falls back to procedural 512² bark. */
  barkHeight?: { height: Float32Array; size: number } | null;
  /** Which procedural bark to use when barkHeight is not supplied. */
  barkKind?: AtlasKind;
  /** Optional label stored in stats (e.g. species key). */
  species?: string;
}

export interface TreeBuildData {
  branch: BranchGeometryArrays;
  leaves: LeafInstanceData | null;
  leafBase: LeafBaseGeometry | null;
  bounds: BoundsData;
  stats: BuildStats;
  seed: number;
}

const proceduralBarkCache = new Map<string, { height: Float32Array; size: number }>();
function proceduralBarkHeight(kind: string): { height: Float32Array; size: number } {
  let b = proceduralBarkCache.get(kind);
  if (!b) {
    const buffers = buildBarkBuffers(kind as any);
    b = { height: buffers.height, size: buffers.size };
    proceduralBarkCache.set(kind, b);
  }
  return b;
}

/**
 * Pure, deterministic, worker-safe tree generation.
 * Pipeline: skeleton → Poisson clumping → pruning to clumps → Da Vinci pipe radii →
 * twig growth → root flares → merged branch buffer → golden-angle leaf instance attributes.
 */
export function generateTreeData(params: TreeParams, seed: number, options: GenerateOptions = {}): TreeBuildData {
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  resetTreeContext(params, seed);

  const barkKind = options.barkKind ?? barkKindForParams(P);
  const bark = options.barkHeight ?? proceduralBarkHeight(barkKind);
  const detail = options.branchDetail ?? 'full';

  const { nodes, anchors } = buildSkeleton();
  const clumps = buildClumps(anchors);
  const pruneInfo = pruneToClumps(nodes, clumps);
  attachShootsAndPipe(nodes, clumps);
  const roots = buildRoots();

  const branch = buildBranchGeometry(nodes, clumps, roots, bark, detail);
  let leafMesh = buildLeafMeshData(clumps, { leafStride: options.leafStride, leafScale: options.leafScale });
  // LOD-only branch reduction: if no clumps exist there is no leaf mesh.
  if (leafMesh && detail === 'half' && options.leafStride === undefined) {
    // Branch-only reduction is handled by leafStride from caller; keep signature simple.
  }

  // ---- Bounds (same conservative canopy envelope used by shadow fitting & env LOD) ----
  let mnx = 0, mxx = 0, mny = -0.25, mxy = P.trunkH * 0.8, mnz = 0, mxz = 0;
  for (const n of nodes) {
    if (n.pruned) continue;
    if (n.x < mnx) mnx = n.x; if (n.x > mxx) mxx = n.x;
    if (n.z < mnz) mnz = n.z; if (n.z > mxz) mxz = n.z;
    if (n.y > mxy) mxy = n.y;
  }
  for (const c of clumps) {
    const re = c.radius * 2.25 + P.leafSize * 1.15;
    mnx = Math.min(mnx, c.center[0] - re); mxx = Math.max(mxx, c.center[0] + re);
    mnz = Math.min(mnz, c.center[2] - re); mxz = Math.max(mxz, c.center[2] + re);
    mxy = Math.max(mxy, c.center[1] + re * 0.85);
  }
  for (const root of roots) for (const pt of root.pts) {
    mnx = Math.min(mnx, pt[0] - 0.2); mxx = Math.max(mxx, pt[0] + 0.2);
    mnz = Math.min(mnz, pt[2] - 0.2); mxz = Math.max(mxz, pt[2] + 0.2);
  }
  const min: [number, number, number] = [mnx - 0.3, mny, mnz - 0.3];
  const max: [number, number, number] = [mxx + 0.3, mxy + 0.3, mxz + 0.3];
  const center: [number, number, number] = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
  const radius = Math.hypot(max[0] - center[0], max[1] - center[1], max[2] - center[2]);

  const leaves: LeafInstanceData | null = leafMesh
    ? {
        count: leafMesh.count, matrices: leafMesh.matrices, colors: leafMesh.colors,
        normalSphere: leafMesh.normalSphere, lopt: leafMesh.lopt, pivot: leafMesh.pivot,
        clumpFlex: leafMesh.clumpFlex, maturity: leafMesh.maturity, droop: leafMesh.droop, ao: leafMesh.ao
      }
    : null;

  const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const stats: BuildStats = {
    species: options.species ?? 'oak', ms: +ms.toFixed(1),
    nodes: pruneInfo.kept, pruned: pruneInfo.pruned, roots: roots.length, clumps: clumps.length,
    cards: leaves ? leaves.count : 0, verts: branch.position.length / 3
  };

  return { branch, leaves, leafBase: leafMesh ? leafMesh.base : null, bounds: { min, max, center, radius }, stats, seed };
}

/** Collect every unique ArrayBuffer in a build result (for zero-copy postMessage transfer). */
export function collectTransferables(build: TreeBuildData): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  const add = (v: any) => { if (ArrayBuffer.isView(v)) seen.add(v.buffer as ArrayBuffer); };
  const walk = (o: any) => { if (!o || typeof o !== 'object') return; for (const k of Object.keys(o)) { const v = o[k]; if (ArrayBuffer.isView(v)) add(v); else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v); } };
  walk(build);
  return [...seen];
}
