/**
 * Species genomes and lighting presets — the single source of truth for the studio and the library.
 */
export type SpeciesKey = 'oak' | 'pine' | 'willow' | 'snag';
export type LightingKey = 'golden' | 'mist' | 'moon';
export type CrownShape = 'dome' | 'cone' | 'umbrella';
export type AtlasKind = 'oak' | 'pine' | 'willow';

export interface SpeciesPreset {
  label: string;
  atlas: AtlasKind;
  crown: CrownShape;
  trunk: number; trunkH: number; lean: number; curve: number; gnarl: number; rootFlare: number; rootCount: number; rootLen: number; pipeExp: number;
  limbs: number; crownW: number; crownH: number; apical: number; angle: number; pBranch: number; gravity: number; dead: number;
  clumpTarget: number; clumpScale: number; pack: number; flat: number; exposureCut: number;
  forks1: number; forks2: number; forkAngle: number; coreFill: number; cardsTip: number;
  leafSize: number; curl: number; hueVar: number; maturityContrast: number;
  droop: number; gravExtra: number; hue: number; normalBlend: number;
  leafSizeVar: number; leafAspect: number; leafColorVar: number; barkRelief: number;
  phototropism: number; phylloSpread: number; bioJitter: number;
}

export interface LightingPreset {
  label: string;
  sunAzim: number; sunElev: number; sunInt: number; sunColor: number;
  hemiSky: number; hemiGnd: number; hemiInt: number; fillColor: number; fillInt: number;
  lampInt: number; exposure: number; envInt: number;
  skyTop: number; skyMid: number; skyHor: number; sunDisk: number;
  fogColor: number; fogCool: number; fogWarm: number; fogDensity: number; groundTint: number;
  warm: [number, number, number]; cool: [number, number, number];
  sss: [number, number, number]; sssStr: number;
  rim: [number, number, number]; rimStr: number;
  bounce: [number, number, number];
  cloudCover: number; pcssSoftness: number; grassDensity: number; mountainScale: number;
  particlesOn: '1' | '0'; shaftK: number; night: number;
}

const oak: SpeciesPreset = {
  label: '阔叶橡树', atlas: 'oak', crown: 'dome',
  trunk: 0.32, trunkH: 3.1, lean: 0.07, curve: 0.26, gnarl: 0.30, rootFlare: 0.50, rootCount: 6, rootLen: 1.55, pipeExp: 2.20,
  limbs: 5, crownW: 1.12, crownH: 1.05, apical: 0.56, angle: 0.70, pBranch: 0.42, gravity: 0.10, dead: 0.03,
  clumpTarget: 94, clumpScale: 1.06, pack: 0.58, flat: 0.92, exposureCut: 0.22,
  forks1: 5, forks2: 3, forkAngle: 0.82, coreFill: 0.55, cardsTip: 4,
  leafSize: 0.55, curl: 0.55, hueVar: 0.026, maturityContrast: 1.0,
  droop: 0.14, gravExtra: 0.0, hue: 0.255, normalBlend: 0.34,
  leafSizeVar: 0.32, leafAspect: 1.00, leafColorVar: 0.28, barkRelief: 1.00,
  phototropism: 0.82, phylloSpread: 0.78, bioJitter: 0.24
};

const pine: SpeciesPreset = {
  label: '黑松云片', atlas: 'pine', crown: 'cone',
  trunk: 0.26, trunkH: 3.6, lean: 0.20, curve: 0.44, gnarl: 0.22, rootFlare: 0.42, rootCount: 5, rootLen: 1.45, pipeExp: 2.15,
  limbs: 7, crownW: 1.02, crownH: 1.08, apical: 0.64, angle: 1.00, pBranch: 0.58, gravity: 0.03, dead: 0.02,
  clumpTarget: 66, clumpScale: 1.26, pack: 0.48, flat: 0.42, exposureCut: 0.22,
  forks1: 6, forks2: 2, forkAngle: 0.74, coreFill: 0.55, cardsTip: 4,
  leafSize: 0.56, curl: 0.45, hueVar: 0.018, maturityContrast: 0.85,
  droop: 0.05, gravExtra: 0.0, hue: 0.33, normalBlend: 0.34,
  leafSizeVar: 0.28, leafAspect: 1.00, leafColorVar: 0.22, barkRelief: 1.15,
  phototropism: 0.56, phylloSpread: 0.88, bioJitter: 0.18
};

const willow: SpeciesPreset = {
  label: '垂枝樱柳', atlas: 'willow', crown: 'umbrella',
  trunk: 0.24, trunkH: 4.0, lean: 0.14, curve: 0.34, gnarl: 0.34, rootFlare: 0.44, rootCount: 5, rootLen: 1.35, pipeExp: 2.18,
  limbs: 5, crownW: 1.14, crownH: 1.0, apical: 0.42, angle: 0.90, pBranch: 0.50, gravity: 0.58, dead: 0.02,
  clumpTarget: 94, clumpScale: 1.0, pack: 0.58, flat: 0.72, exposureCut: 0.20,
  forks1: 6, forks2: 2, forkAngle: 0.72, coreFill: 0.45, cardsTip: 5,
  leafSize: 0.62, curl: 0.50, hueVar: 0.022, maturityContrast: 0.95,
  droop: 0.24, gravExtra: 0.95, hue: 0.285, normalBlend: 0.32,
  leafSizeVar: 0.35, leafAspect: 0.85, leafColorVar: 0.26, barkRelief: 0.65,
  phototropism: 0.72, phylloSpread: 0.58, bioJitter: 0.22
};

const snag: SpeciesPreset = {
  label: '苍劲枯树', atlas: 'oak', crown: 'dome',
  trunk: 0.31, trunkH: 3.2, lean: 0.16, curve: 0.50, gnarl: 0.70, rootFlare: 0.58, rootCount: 7, rootLen: 1.90, pipeExp: 2.25,
  limbs: 5, crownW: 1.05, crownH: 1.05, apical: 0.44, angle: 0.86, pBranch: 0.56, gravity: 0.12, dead: 1.00,
  clumpTarget: 0, clumpScale: 0.0, pack: 0.55, flat: 0.80, exposureCut: 0.28,
  forks1: 4, forks2: 1, forkAngle: 0.80, coreFill: 0.40, cardsTip: 2,
  leafSize: 0.40, curl: 0.40, hueVar: 0.020, maturityContrast: 1.0,
  droop: 0.0, gravExtra: 0.0, hue: 0.10, normalBlend: 0.35,
  leafSizeVar: 0.32, leafAspect: 1.00, leafColorVar: 0.25, barkRelief: 1.00,
  phototropism: 0.80, phylloSpread: 0.76, bioJitter: 0.22
};

export const SPECIES: Record<SpeciesKey, SpeciesPreset> = { oak, pine, willow, snag };

/** Friendly preset aliases accepted by `BotanicalTree({ preset })`. */
export const PRESET_ALIASES: Record<string, SpeciesKey> = {
  oak: 'oak', 'english-oak': 'oak', 'broadleaf-oak': 'oak',
  pine: 'pine', 'black-pine': 'pine', 'japanese-black-pine': 'pine',
  willow: 'willow', 'weeping-willow': 'willow', 'cherry-willow': 'willow',
  snag: 'snag', 'ancient-oak': 'snag', 'dead-tree': 'snag'
};

const golden: LightingPreset = {
  label: '黄金午后', sunAzim: -124, sunElev: 24, sunInt: 4.0, sunColor: 0xffd79c,
  hemiSky: 0x8cb8ed, hemiGnd: 0x5d4429, hemiInt: 0.52, fillColor: 0xa3bde0, fillInt: 0.25,
  lampInt: 0.0, exposure: 1.15, envInt: 0.62,
  skyTop: 0x254d8a, skyMid: 0x6e95bc, skyHor: 0xf0c492, sunDisk: 0xfff1cc,
  fogColor: 0xdab894, fogCool: 0xcdb7a0, fogWarm: 0xffd59a, fogDensity: 0.0085, groundTint: 0x5d583d,
  warm: [1.18, 1.06, 0.78], cool: [0.24, 0.39, 0.58],
  sss: [0.98, 0.80, 0.22], sssStr: 1.85, rim: [1.00, 0.84, 0.56], rimStr: 0.40, bounce: [0.45, 0.34, 0.18],
  cloudCover: 0.58, pcssSoftness: 0.95, grassDensity: 25000, mountainScale: 1.0, particlesOn: '1', shaftK: 0.55, night: 0
};

const mist: LightingPreset = {
  label: '清透晨雾', sunAzim: -50, sunElev: 39, sunInt: 3.0, sunColor: 0xfff7e4,
  hemiSky: 0xb8d9ef, hemiGnd: 0x505c46, hemiInt: 0.54, fillColor: 0xa4c9dc, fillInt: 0.26,
  lampInt: 0.0, exposure: 1.08, envInt: 0.66,
  skyTop: 0x4e85b8, skyMid: 0x99bfd6, skyHor: 0xdceae5, sunDisk: 0xffffff,
  fogColor: 0xcce0db, fogCool: 0xd2e0dc, fogWarm: 0xfff3da, fogDensity: 0.0135, groundTint: 0x4d5e44,
  warm: [1.08, 1.12, 0.92], cool: [0.24, 0.48, 0.54],
  sss: [0.66, 0.94, 0.34], sssStr: 1.45, rim: [0.84, 0.96, 1.00], rimStr: 0.32, bounce: [0.32, 0.42, 0.30],
  cloudCover: 0.26, pcssSoftness: 1.25, grassDensity: 25000, mountainScale: 1.0, particlesOn: '1', shaftK: 0.22, night: 0
};

const moon: LightingPreset = {
  label: '月夜微光', sunAzim: 132, sunElev: 45, sunInt: 3.15, sunColor: 0xb9d6ff,
  hemiSky: 0x3c5e8f, hemiGnd: 0x1c202a, hemiInt: 0.52, fillColor: 0x4a6a96, fillInt: 0.30,
  lampInt: 3.5, exposure: 1.30, envInt: 0.62,
  skyTop: 0x060c18, skyMid: 0x11223d, skyHor: 0x223854, sunDisk: 0xd8e8ff,
  fogColor: 0x152438, fogCool: 0x1b2c44, fogWarm: 0x56749c, fogDensity: 0.0125, groundTint: 0x242c36,
  warm: [0.82, 0.92, 1.14], cool: [0.09, 0.16, 0.28],
  sss: [0.46, 0.72, 0.98], sssStr: 1.30, rim: [0.66, 0.84, 1.00], rimStr: 0.46, bounce: [0.44, 0.28, 0.14],
  cloudCover: 0.42, pcssSoftness: 0.80, grassDensity: 25000, mountainScale: 1.0, particlesOn: '1', shaftK: 0.26, night: 1
};

export const LIGHTING: Record<LightingKey, LightingPreset> = { golden, mist, moon };

/** Parameters copied from a lighting preset into `TreeParams` when switching atmosphere. */
export const LIGHT_KEYS = [
  'sunAzim', 'sunElev', 'sunInt', 'sssStr', 'rimStr', 'fogDensity', 'exposure',
  'cloudCover', 'pcssSoftness', 'grassDensity', 'mountainScale', 'particlesOn'
] as const;

export const DEFAULT_WIND = 0.46;

export interface TreeParams extends SpeciesPreset {
  sunAzim: number; sunElev: number; sunInt: number;
  sssStr: number; rimStr: number; fogDensity: number; exposure: number; wind: number;
  cloudCover: number; pcssSoftness: number; grassDensity: number; mountainScale: number; particlesOn: '1' | '0';
  [key: string]: any;
}

/** Build the full flat parameter object used by the generator and the studio. */
export function createParams(
  species: SpeciesKey = 'oak',
  lighting: LightingKey = 'golden',
  overrides: Partial<TreeParams> = {}
): TreeParams {
  const S = SPECIES[species] ?? SPECIES.oak;
  const L = LIGHTING[lighting] ?? LIGHTING.golden;
  const P: TreeParams = { ...S, wind: DEFAULT_WIND } as TreeParams;
  for (const k of LIGHT_KEYS) (P as any)[k] = (L as any)[k];
  (P as any).wind = DEFAULT_WIND;
  return Object.assign(P, overrides);
}

/** Resolve a species key or friendly alias, falling back to oak. */
export function resolveSpeciesKey(name: string | undefined | null): SpeciesKey {
  if (!name) return 'oak';
  if ((SPECIES as any)[name]) return name as SpeciesKey;
  return PRESET_ALIASES[String(name).toLowerCase()] ?? 'oak';
}

/** Bark atlas used for a given parameter set (respects manual atlas override / crown shape). */
export function barkKindForParams(p: Pick<TreeParams, 'atlas' | 'crown'>): AtlasKind {
  return p.atlas === 'pine' ? 'pine' : (p.crown === 'umbrella' || p.atlas === 'willow') ? 'willow' : 'oak';
}
