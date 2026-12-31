/**
 * @botanical-tree/core — public API
 */
export { BotanicalTree } from './BotanicalTree.js';
export type { BotanicalTreeOptions, ExportResult } from './BotanicalTree.js';

export {
  SPECIES, LIGHTING, PRESET_ALIASES, LIGHT_KEYS, DEFAULT_WIND,
  createParams, resolveSpeciesKey, barkKindForParams
} from './presets/index.js';
export type { SpeciesKey, LightingKey, AtlasKind, CrownShape, SpeciesPreset, LightingPreset, TreeParams } from './presets/index.js';

export { generateTreeData, collectTransferables } from './tree/generate.js';
export type { GenerateOptions, TreeBuildData, BranchGeometryArrays, LeafBaseGeometry, LeafInstanceData } from './tree/generate.js';

export { buildGLB, parseGlbJson, exportedLeafCount } from './export/glb.js';
export type { ExportGlbOptions, GlbTextureInput } from './export/glb.js';
export { bakeLeaves, bakeLeafInstances, buildLeafFrameCPU, leafHash, LEAF_N } from './export/bake.js';
export type { BakedLeafGeometry, BakedLeafInstances, LeafFrame } from './export/bake.js';

export { buildBarkBuffers } from './textures/proceduralBark.js';
export type { BarkBuffers } from './textures/proceduralBark.js';

export { encodeShareState, decodeShareState, exportPresetJSON, importPresetJSON } from './share.js';
export type { SharedTreeState, ShareInput } from './share.js';

export * from './shaders/index.js';
export { mulberry32, clamp, smooth, terrainHeight, pathX, fbm2D, tNoise2, tNoise3, srgbLin, hslLinear } from './math.js';
export { createPortableLeafTexture, createCanopyImpostorTexture, canvasToPngBytes, textureToPngBytes } from './portable/textures.js';
