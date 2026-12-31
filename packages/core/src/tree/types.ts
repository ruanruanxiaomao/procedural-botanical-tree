export type Vec3 = number[];

export interface SkeletonNode {
  x: number; y: number; z: number; parent: number; depth: number; bough: number;
  r: number; load: number; dead: boolean; children: number;
  tx: number; ty: number; tz: number; nx: number; ny: number; nz: number; bx: number; by: number; bz: number;
  pruned?: boolean; arc?: number;
}

export interface Anchor {
  pos: Vec3; dir: Vec3; nodeId: number; boughId: number; depth: number; isTip: boolean;
  exposure?: number;
}

export interface TwigPath { pts: Vec3[]; radii: number[]; flex: number; center: Vec3; }
export interface LeafCard {
  attachPos: Vec3; twigDir: Vec3; radial: Vec3; sideSign: number; phyllo: number; faceOut: boolean;
  size: number; layer: number; role: 'core' | 'shell' | 'tip'; fy: number; atlas: number;
}

export interface Clump {
  id: number; boughId: number; anchorNode: number; anchorPos: Vec3; center: Vec3; dir: Vec3;
  depth: number; isOuter: boolean; exposure: number; rA: number; radius: number; scale: Vec3;
  flex: number; hueShift: number; twigPaths: TwigPath[]; cards: LeafCard[];
  interAO?: number;
}

export interface RootPath { pts: Vec3[]; radii: number[]; sides: number; }

export interface BoundsData { min: Vec3; max: Vec3; center: Vec3; radius: number; }
export interface FogSphere { x: number; y: number; z: number; r: number; }

export interface BuildStats {
  species: string; preset?: string;
  ms: number; nodes: number; pruned: number; roots: number; clumps: number; cards: number; verts: number;
}
