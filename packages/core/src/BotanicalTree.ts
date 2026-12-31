/**
 * BotanicalTree — the 5-line public API.
 *
 *   import { BotanicalTree } from '@botanical-tree/core';
 *   const tree = new BotanicalTree({ preset: 'oak', seed: 42 });
 *   scene.add(tree.generateLODs());
 *
 * The library builds portable PBR meshes on the CPU (phyllotaxis/phototropism baked into foliage)
 * with Three.js standard materials, so the same geometry is used for rendering and GLB export.
 * The Studio app layers its real-time GPU leaf shader, PCSS and living environment on top of the
 * same generator for the cinematic showcase.
 */
import * as THREE from 'three';
import { createParams, resolveSpeciesKey, barkKindForParams, type SpeciesKey, type LightingKey, type TreeParams } from './presets/index.js';
import { generateTreeData, type TreeBuildData, type GenerateOptions } from './tree/generate.js';
import { bakeLeaves, type BakedLeafGeometry } from './export/bake.js';
import { buildGLB, type ExportGlbOptions } from './export/glb.js';
import { buildBarkBuffers } from './textures/proceduralBark.js';
import { createPortableLeafTexture, createCanopyImpostorTexture, canUseCanvas, textureToPngBytes } from './portable/textures.js';
import { encodeShareState, decodeShareState, exportPresetJSON, type SharedTreeState } from './share.js';

export interface BotanicalTreeOptions {
  /** Species key or friendly alias: 'oak' | 'pine' | 'willow' | 'snag' | 'ancient-oak' ... */
  preset?: SpeciesKey | string;
  /** Deterministic seed; the same preset + seed always yields the same tree. */
  seed?: number;
  /** Atmosphere preset used for default lighting-related parameters. */
  lighting?: LightingKey;
  /** Override any generator parameter from the preset genome. */
  params?: Partial<TreeParams>;
  /** Optional external textures. Omit for the built-in procedural leaf atlas; pass null to disable. */
  leafTexture?: THREE.Texture | null;
  barkTexture?: THREE.Texture | null;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface ExportResult {
  data: Uint8Array;
  mode: 'compat' | 'instanced';
  bytes: number;
  leafCount: number;
}

function branchGeometryFrom(data: TreeBuildData): THREE.BufferGeometry {
  const b = data.branch;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
  geo.setAttribute('aFlex', new THREE.BufferAttribute(b.aFlex, 1));
  geo.setAttribute('aAge', new THREE.BufferAttribute(b.aAge, 1));
  geo.setAttribute('aPivot', new THREE.BufferAttribute(b.aPivot, 3));
  geo.setAttribute('aCollar', new THREE.BufferAttribute(b.aCollar, 1));
  geo.setIndex(new THREE.BufferAttribute(b.index, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function leafGeometryFrom(baked: BakedLeafGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(baked.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(baked.normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(baked.uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(baked.color, 3));
  geo.setIndex(new THREE.BufferAttribute(baked.index, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export class BotanicalTree extends THREE.Group {
  readonly isBotanicalTree = true;
  readonly species: SpeciesKey;
  readonly lighting: LightingKey;
  readonly seed: number;
  params: TreeParams;
  build: TreeBuildData;
  stats: TreeBuildData['stats'];

  private _barkHeight: { height: Float32Array; size: number };
  private _leafTexture: THREE.Texture | null = null;
  private _barkTexture: THREE.Texture | null = null;
  private _ownsLeafTexture = false;
  private _leafMaterial: THREE.MeshStandardMaterial;
  private _barkMaterial: THREE.MeshStandardMaterial;
  private _lod: THREE.LOD | null = null;
  private _lodOwned: THREE.Object3D[] = [];
  private _impostorTexture: THREE.Texture | null = null;
  private _leafCount = 0;

  constructor(options: BotanicalTreeOptions = {}) {
    super();
    this.name = 'BotanicalTree';
    this.species = resolveSpeciesKey(options.preset);
    this.lighting = options.lighting ?? 'golden';
    this.seed = (options.seed ?? 20240521) >>> 0;
    this.params = createParams(this.species, this.lighting, options.params || {});
    this.params.label = (this.params as any).label || this.species;

    // procedural bark height field (also drives vertex displacement of trunk / primary limbs)
    const bk = buildBarkBuffers(barkKindForParams(this.params));
    this._barkHeight = { height: bk.height, size: bk.size };
    this.build = generateTreeData(this.params, this.seed, { species: this.species, barkHeight: this._barkHeight });
    this.stats = this.build.stats as any;

    const castShadow = options.castShadow !== false, receiveShadow = options.receiveShadow !== false;

    // --- textures (procedural leaf atlas if the caller did not supply one) ---
    if (options.leafTexture !== undefined) this._leafTexture = options.leafTexture;
    else if (canUseCanvas()) { this._leafTexture = createPortableLeafTexture(this.params.atlas); this._ownsLeafTexture = !!this._leafTexture; }
    this._barkTexture = options.barkTexture ?? null;

    this._barkMaterial = new THREE.MeshStandardMaterial({
      map: this._barkTexture, color: this._barkTexture ? 0xffffff : 0x6d5942,
      roughness: 0.96, metalness: 0
    });
    this._leafMaterial = new THREE.MeshStandardMaterial({
      map: this._leafTexture, color: 0xffffff, vertexColors: true,
      alphaTest: this._leafTexture ? 0.42 : 0, side: THREE.DoubleSide,
      roughness: 0.68, metalness: 0
    });

    // --- LOD0: full branches + fully baked foliage ---
    const branch = new THREE.Mesh(branchGeometryFrom(this.build), this._barkMaterial);
    branch.name = 'trunk_and_roots'; branch.castShadow = castShadow; branch.receiveShadow = receiveShadow;
    this.add(branch);
    if (this.build.leaves && this.build.leafBase) {
      const baked = bakeLeaves(this.build.leaves, this.build.leafBase, this.params);
      this._leafCount = baked.leafCount;
      const leaves = new THREE.Mesh(leafGeometryFrom(baked), this._leafMaterial);
      leaves.name = 'foliage'; leaves.castShadow = castShadow; leaves.receiveShadow = receiveShadow;
      this.add(leaves);
    }
    this.userData.stats = this.stats;
    this.userData.species = this.species;
    this.userData.seed = this.seed;
  }

  /** Total single leaves across all clusters in LOD0 (clusters × 12). */
  get leafCount(): number { return this._leafCount; }

  /** Clone this tree's state as a portable JSON genome string. */
  toPresetJSON(): string {
    return exportPresetJSON(this.species, this.lighting, this.seed, this.params);
  }

  /** URL-safe hash payload that recreates this exact tree + atmosphere. */
  toShareHash(camera?: { position: [number, number, number]; target: [number, number, number] }): string {
    return encodeShareState({ species: this.species, lighting: this.lighting, seed: this.seed, params: this.params, camera });
  }

  static fromShareHash(hash: string): BotanicalTree | null {
    const state = decodeShareState(hash);
    if (!state) return null;
    return BotanicalTree.fromState(state);
  }

  static fromState(state: SharedTreeState & { resolvedParams?: TreeParams }): BotanicalTree {
    return new BotanicalTree({ preset: state.species, lighting: state.lighting, seed: state.seed, params: state.resolvedParams ?? state.params });
  }

  /**
   * Build a standard THREE.LOD:
   *  LOD0 (<25m):  full trunk (18 sides) + all leaf clusters (baked)
   *  LOD1 (25–80m): 9-sided trunk, 4-sided secondary limbs, 50% clusters scaled ×√1.4
   *  LOD2 (>80m):  3 crossed alpha-tested canopy impostor planes
   */
  generateLODs(): THREE.LOD {
    if (this._lod) return this._lod;
    const lod = new THREE.LOD();
    lod.name = `BotanicalTree(${this.species}#${this.seed})`;
    lod.addLevel(this, 0);

    // ---- LOD1 ----
    const l1 = new THREE.Group(); l1.name = 'LOD1';
    const d1 = generateTreeData(this.params, this.seed, {
      species: this.species, barkHeight: this._barkHeight,
      branchDetail: 'half', leafStride: 2, leafScale: Math.sqrt(1.4)
    });
    const bm1 = new THREE.Mesh(branchGeometryFrom(d1), this._barkMaterial);
    bm1.castShadow = true; bm1.receiveShadow = true; l1.add(bm1);
    if (d1.leaves && d1.leafBase) {
      const baked1 = bakeLeaves(d1.leaves, d1.leafBase, this.params);
      const lm1 = new THREE.Mesh(leafGeometryFrom(baked1), this._leafMaterial);
      lm1.castShadow = true; lm1.receiveShadow = true; l1.add(lm1);
    }
    lod.addLevel(l1, 25);
    this._lodOwned.push(l1);

    // ---- LOD2: crossed billboards ----
    const l2 = this._buildImpostorLevel();
    lod.addLevel(l2, 80);
    this._lodOwned.push(l2);
    this._lod = lod;
    return lod;
  }

  private _buildImpostorLevel(): THREE.Group {
    const g = new THREE.Group(); g.name = 'LOD2_impostor';
    const b = this.build.bounds;
    const canopyTop = b.max[1];
    const canopyBottom = Math.max(this.params.trunkH * 0.55, b.min[1] + (canopyTop - b.min[1]) * 0.28);
    const h = Math.max(1.2, canopyTop - canopyBottom);
    const w = Math.max(1.2, (b.max[0] - b.min[0]) * 1.08, (b.max[2] - b.min[2]) * 1.08);
    const cx = b.center[0], cz = b.center[2], cy = (canopyTop + canopyBottom) * 0.5;
    const tex = canUseCanvas() ? createCanopyImpostorTexture(this.params.atlas, this.seed) : null;
    if (tex) this._impostorTexture = tex;
    const mat = this._leafMaterial.clone();
    mat.map = tex; mat.vertexColors = false; mat.color = new THREE.Color(0xffffff);
    mat.alphaTest = 0.32; mat.side = THREE.DoubleSide; mat.roughness = 0.9;
    mat.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(w, h, 1, 1);
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(cx, cy, cz);
      m.rotation.y = k * Math.PI / 3;
      m.castShadow = false; m.receiveShadow = false;
      g.add(m);
    }
    return g;
  }

  /**
   * Export this tree as GLB bytes.
   * @param options.mode 'compat' (default, fully merged) or 'instanced' (EXT_mesh_gpu_instancing).
   */
  async exportGLB(options: ExportGlbOptions & { embedTextures?: boolean } = {}): Promise<ExportResult> {
    const mode = options.mode ?? 'compat';
    let leafTexture = options.leafTexture;
    let barkTexture = options.barkTexture;
    if (options.embedTextures !== false) {
      if (leafTexture === undefined && this._leafTexture) {
        const png = await textureToPngBytes(this._leafTexture);
        if (png) leafTexture = { png, name: `leaf_${this.params.atlas}_atlas.png` };
      }
      if (barkTexture === undefined && this._barkTexture) {
        const png = await textureToPngBytes(this._barkTexture);
        if (png) barkTexture = { png, name: 'bark_albedo.png' };
      }
    }
    const glb = buildGLB(this.build, this.params, { ...options, mode, leafTexture, barkTexture });
    return { data: glb, mode, bytes: glb.byteLength, leafCount: this._leafCount };
  }

  /** Dispose GPU resources owned by this tree (safe to call once). */
  dispose(): void {
    const disposed = new Set<any>();
    const disposeObj = (o: any) => {
      if (o.geometry && !disposed.has(o.geometry)) { disposed.add(o.geometry); o.geometry.dispose(); }
      if (o.material && !disposed.has(o.material)) {
        disposed.add(o.material);
        if (o.material.map && (o.material.map === this._leafTexture || o.material.map === this._impostorTexture || o.material.map === this._barkTexture)) {
          // textures disposed below
        }
        o.material.dispose();
      }
    };
    this.traverse(disposeObj);
    for (const owned of this._lodOwned) owned.traverse(disposeObj);
    if (this._ownsLeafTexture) this._leafTexture?.dispose();
    this._impostorTexture?.dispose();
    this._lod = null;
    this._lodOwned.length = 0;
  }
}
