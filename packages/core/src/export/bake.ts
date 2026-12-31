/**
 * CPU Export Baker — reproduces the GPU leaf vertex shader statically.
 *
 * In the studio, PHYLLOTAXIS_MOSAIC_GLSL runs per-vertex on the GPU and rotates 12 leaves per
 * cluster around their petioles toward the optimal light vector. GLTF exporters cannot execute
 * custom GLSL, so before exporting we bake the *static* part of that transform here (golden-angle
 * phyllotaxis, phototropic torsion, size envelope, bend, quadrant + mirror + tint). Dynamic wind
 * is stripped by design.
 */
import type { TreeParams } from '../presets/index.js';
import type { LeafBaseGeometry, LeafInstanceData } from '../tree/clumps.js';

export const LEAF_N = 12;
const TAU = Math.PI * 2;

function fract(x: number): number { return x - Math.floor(x); }
function clamp(v: number, a: number, b: number): number { return Math.max(a, Math.min(b, v)); }
function mix(a: number, b: number, t: number): number { return a + (b - a) * t; }

/** JS twin of GLSL leafHash(vec3 ip, float k). */
export function leafHash(ix: number, iy: number, iz: number, k: number): number {
  const d = ix * 127.1 + iy * 311.7 + iz * 74.7 + k * 41.317;
  return fract(Math.sin(d) * 43758.5453123);
}

export interface LeafFrame {
  rot: number[];      // 9 floats, column-major [Xf, Y, Zf]
  off: [number, number, number];
  sc: number; q: number; flip: number; tintShift: number; tintTemp: number;
}

/** JS twin of GLSL buildLeafFrame(). `exposure` is clamp(aAO*1.15, 0, 1). */
export function buildLeafFrameCPU(
  ip: [number, number, number] | number[], j: number, nLeaves: number, lopt: number[],
  exposure: number, p: Pick<TreeParams, 'phototropism' | 'phylloSpread' | 'bioJitter' | 'leafSizeVar' | 'leafColorVar'>
): LeafFrame {
  const ix = ip[0], iy = ip[1], iz = ip[2];
  const bio = clamp(p.bioJitter, 0, 0.60);
  const u = (j + 0.5) / nLeaves;
  const seedPhi = leafHash(ix, iy, iz, 0.37) * TAU;
  const phi = j * 2.39996323 + seedPhi + (leafHash(ix, iy, iz, j * 5.0 + 1.0) - 0.5) * 0.28 * bio;
  const sunPitchBias = mix(-0.14, 0.18, exposure);
  const spread = clamp((0.92 - 0.46 * Math.pow(u, 1.15)) * p.phylloSpread + sunPitchBias, 0.18, 1.32);
  const spJit = (leafHash(ix, iy, iz, j * 5.0 + 2.0) - 0.5) * 0.26 * bio;
  const th = clamp(spread + spJit, 0.14, 1.40);

  // Petiole axis Y and raw radial normal Z_raw
  let Yx = Math.sin(th) * Math.cos(phi), Yy = Math.cos(th), Yz = Math.sin(th) * Math.sin(phi);
  let yl = Math.hypot(Yx, Yy, Yz) || 1; Yx /= yl; Yy /= yl; Yz /= yl;
  let Z0x = Math.cos(th) * Math.cos(phi), Z0y = -Math.sin(th), Z0z = Math.cos(th) * Math.sin(phi);
  let zl = Math.hypot(Z0x, Z0y, Z0z) || 1; Z0x /= zl; Z0y /= zl; Z0z /= zl;

  // Phototropic torsion: rotate leaf face normal Z around petiole Y toward local Lopt
  const d = lopt[0] * Yx + lopt[1] * Yy + lopt[2] * Yz;
  let px = lopt[0] - d * Yx, py = lopt[1] - d * Yy, pz = lopt[2] - d * Yz;
  const pp = px * px + py * py + pz * pz;
  let Zix = Z0x, Ziy = Z0y, Ziz = Z0z;
  if (pp > 1e-4) { const pl = Math.sqrt(pp); Zix = px / pl; Ziy = py / pl; Ziz = pz / pl; }
  const photo = clamp(p.phototropism, 0, 1);
  let Zx = Z0x + (Zix - Z0x) * photo, Zy = Z0y + (Ziy - Z0y) * photo, Zz = Z0z + (Ziz - Z0z) * photo;
  let zl2 = Math.hypot(Zx, Zy, Zz) || 1; Zx /= zl2; Zy /= zl2; Zz /= zl2;

  // X = norm(Y × Z); Z = norm(X × Y)
  let Xx = Yy * Zz - Yz * Zy, Xy = Yz * Zx - Yx * Zz, Xz = Yx * Zy - Yy * Zx;
  let xl = Math.hypot(Xx, Xy, Xz) || 1; Xx /= xl; Xy /= xl; Xz /= xl;
  Zx = Xy * Yz - Xz * Yy; Zy = Xz * Yx - Xx * Yz; Zz = Xx * Yy - Xy * Yx;

  // Tiny biological roll (±12° class)
  const roll = (leafHash(ix, iy, iz, j * 5.0 + 3.0) - 0.5) * 0.44 * bio;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const Xfx = Xx * cr + Zx * sr, Xfy = Xy * cr + Zy * sr, Xfz = Xz * cr + Zz * sr;
  const Zfx = -Xx * sr + Zx * cr, Zfy = -Xy * sr + Zy * cr, Zfz = -Xz * sr + Zz * cr;

  const rStem = 0.025 + 0.035 * (1 - u);
  const off: [number, number, number] = [Math.cos(phi) * rStem, u * 0.36, Math.sin(phi) * rStem];

  const shootEnv = 0.64 + 0.48 * Math.sin(Math.PI * Math.pow(u, 0.76));
  const shadeBoost = mix(1.14, 0.92, exposure);
  const sRand = (leafHash(ix, iy, iz, j * 5.0 + 4.0) * 2 - 1) * p.leafSizeVar;
  const sc = clamp(shootEnv * shadeBoost * (1 + sRand), 0.35, 1.85);
  const q = Math.min(3, Math.floor(leafHash(ix, iy, iz, j * 5.0 + 5.0) * 4.0));
  const flip = leafHash(ix, iy, iz, j * 5.0 + 6.0) >= 0.5 ? 1 : 0;
  const tintShift = (leafHash(ix, iy, iz, j * 5.0 + 7.0) * 2 - 1) * p.leafColorVar;
  const tintTemp = (leafHash(ix, iy, iz, j * 5.0 + 8.0) * 2 - 1) * p.leafColorVar;

  // Column-major [Xf, Y, Zf]
  return { rot: [Xfx, Xfy, Xfz, Yx, Yy, Yz, Zfx, Zfy, Zfz], off, sc, q, flip, tintShift, tintTemp };
}

export interface BakedLeafGeometry {
  position: Float32Array; normal: Float32Array; uv: Float32Array; color: Float32Array; index: Uint32Array;
  vertexCount: number; triangleCount: number; leafCount: number;
}

type LeafShaderParams = Pick<TreeParams, 'phototropism' | 'phylloSpread' | 'bioJitter' | 'leafSizeVar' | 'leafColorVar' | 'leafAspect'>;

/**
 * Bake the full 12-leaf clusters into a single indexed triangle mesh (compatibility export / LOD).
 * `stride` selects every Nth cluster and `extraScale` enlarges survivors (LOD1 uses stride=2,
 * extraScale=sqrt(1.4) to preserve canopy coverage with half the clusters).
 */
export function bakeLeaves(
  instances: LeafInstanceData,
  base: LeafBaseGeometry,
  params: LeafShaderParams,
  opts: { stride?: number; extraScale?: number } = {}
): BakedLeafGeometry {
  const stride = Math.max(1, Math.round(opts.stride ?? 1));
  const extra = opts.extraScale ?? 1;
  const count = Math.ceil(instances.count / stride);
  const leafCount = count * LEAF_N;
  const vertexCount = leafCount * 6;
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const color = new Float32Array(vertexCount * 3);
  const index = new Uint32Array(leafCount * 12);

  // base leaf template (first leaf of the 12-leaf cluster geometry: 6 verts / 12 indices)
  const bPos = base.position.subarray(0, 18);
  const bNor = base.normal.subarray(0, 18);
  const bUv = base.uv.subarray(0, 12);
  const bIdx = base.index.subarray(0, 12);
  const aspect = params.leafAspect ?? 1;

  let vo = 0, io = 0;
  for (let d = 0; d < count; d++) {
    const i = d * stride;
    const m = instances.matrices.subarray(i * 16, i * 16 + 16);
    // instance axes: rotation * size
    const axx = m[0], axy = m[1], axz = m[2];
    const ayx = m[4], ayy = m[5], ayz = m[6];
    const azx = m[8], azy = m[9], azz = m[10];
    const tx = m[12], ty = m[13], tz = m[14];
    const lopt = instances.lopt.subarray(i * 3, i * 3 + 3);
    const exposure = clamp(instances.ao[i] * 1.15, 0, 1);
    const droop = instances.droop[i];
    const cR = instances.colors[i * 3], cG = instances.colors[i * 3 + 1], cB = instances.colors[i * 3 + 2];

    for (let j = 0; j < LEAF_N; j++) {
      const f = buildLeafFrameCPU([tx, ty, tz], j, LEAF_N, [lopt[0], lopt[1], lopt[2]], exposure, params);
      const [Xx, Xy, Xz, Yx, Yy, Yz, Zx, Zy, Zz] = f.rot;
      const sc = f.sc * extra;
      const tl = 1 + f.tintShift * 0.12;
      const cr = cR * tl * (1 + 0.07 * f.tintTemp);
      const cg = cG * tl;
      const cb = cB * tl * (1 - 0.11 * f.tintTemp);

      const vStart = vo / 3;
      for (let v = 0; v < 6; v++) {
        // local-space bend happens before rotation (x aspect, y droop)
        const bx = bPos[v * 3] * aspect;
        const by = bPos[v * 3 + 1] - droop * bUv[v * 2 + 1] * bUv[v * 2 + 1];
        const bz = bPos[v * 3 + 2];
        // lRot * (b * sc) + off
        const qx = Xx * bx * sc + Yx * by * sc + Zx * bz * sc + f.off[0];
        const qy = Xy * bx * sc + Yy * by * sc + Zy * bz * sc + f.off[1];
        const qz = Xz * bx * sc + Yz * by * sc + Zz * bz * sc + f.off[2];
        // instance matrix * q
        position[vo] = axx * qx + ayx * qy + azx * qz + tx;
        position[vo + 1] = axy * qx + ayy * qy + azy * qz + ty;
        position[vo + 2] = axz * qx + ayz * qy + azz * qz + tz;

        // base normal (folded blade), scale inverse-transpose for x aspect then rotate by lRot, then instance basis
        let nx = bNor[v * 3] / aspect, ny = bNor[v * 3 + 1], nz = bNor[v * 3 + 2];
        const rnx = Xx * nx + Yx * ny + Zx * nz, rny = Xy * nx + Yy * ny + Zy * nz, rnz = Xz * nx + Yz * ny + Zz * nz;
        // normalize instance axes to get pure rotation (they carry uniform `size`)
        const axl = Math.hypot(axx, axy, axz) || 1, ayl = Math.hypot(ayx, ayy, ayz) || 1, azl = Math.hypot(azx, azy, azz) || 1;
        let wx = axx / axl * rnx + ayx / ayl * rny + azx / azl * rnz;
        let wy = axy / axl * rnx + ayy / ayl * rny + azy / azl * rnz;
        let wz = axz / axl * rnx + ayz / ayl * rny + azz / azl * rnz;
        const wl = Math.hypot(wx, wy, wz) || 1;
        normal[vo] = wx / wl; normal[vo + 1] = wy / wl; normal[vo + 2] = wz / wl;

        // atlas UV (three/WebGL convention: v up, q rows from bottom). glTF writer flips V once.
        const lu = f.flip ? 1 - bUv[v * 2] : bUv[v * 2];
        const lv = bUv[v * 2 + 1];
        uv[vo / 3 * 2] = lu * 0.5 + (f.q % 2) * 0.5;
        uv[vo / 3 * 2 + 1] = lv * 0.5 + Math.floor(f.q / 2) * 0.5;

        color[vo] = clamp(cr, 0, 1); color[vo + 1] = clamp(cg, 0, 1); color[vo + 2] = clamp(cb, 0, 1);
        vo += 3;
      }
      for (let k = 0; k < 12; k++) index[io++] = vStart + bIdx[k];
    }
  }
  return { position, normal, uv, color, index, vertexCount, triangleCount: io / 3, leafCount };
}

export interface BakedLeafInstances {
  count: number;
  translation: Float32Array; // VEC3 per leaf
  rotation: Float32Array;    // VEC4 quaternion per leaf
  scale: Float32Array;       // VEC3 per leaf
  quadrant: Uint8Array;      // 0..3
}

/** Column-major rotation matrix (orthonormal columns) → quaternion [x,y,z,w]. */
function quatFromBasis(m00: number, m01: number, m02: number, m10: number, m11: number, m12: number, m20: number, m21: number, m22: number): [number, number, number, number] {
  // mRC naming: m[row][col] = m{row}{col}
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2; w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

/**
 * Rigid TRS per leaf (12 per cluster) for the lightweight EXT_mesh_gpu_instancing export.
 * Droop is folded into the shared base blade in this mode (GLB stays tiny).
 * `stride` / `extraScale` allow the same LOD sampling as bakeLeaves.
 */
export function bakeLeafInstances(
  instances: LeafInstanceData,
  params: LeafShaderParams,
  opts: { stride?: number; extraScale?: number } = {}
): BakedLeafInstances {
  const stride = Math.max(1, Math.round(opts.stride ?? 1));
  const extra = opts.extraScale ?? 1;
  const count = Math.ceil(instances.count / stride) * LEAF_N;
  const translation = new Float32Array(count * 3);
  const rotation = new Float32Array(count * 4);
  const scale = new Float32Array(count * 3);
  const quadrant = new Uint8Array(count);
  const aspect = params.leafAspect ?? 1;

  let o = 0;
  for (let d = 0; d < Math.ceil(instances.count / stride); d++) {
    const i = d * stride;
    const m = instances.matrices.subarray(i * 16, i * 16 + 16);
    const sx = Math.hypot(m[0], m[1], m[2]) || 1;
    const sy = Math.hypot(m[4], m[5], m[6]) || 1;
    const sz = Math.hypot(m[8], m[9], m[10]) || 1;
    const r = [m[0] / sx, m[1] / sx, m[2] / sx, m[4] / sy, m[5] / sy, m[6] / sy, m[8] / sz, m[9] / sz, m[10] / sz];
    const tx = m[12], ty = m[13], tz = m[14];
    const lopt = instances.lopt.subarray(i * 3, i * 3 + 3);
    const exposure = clamp(instances.ao[i] * 1.15, 0, 1);

    for (let j = 0; j < LEAF_N; j++, o++) {
      const f = buildLeafFrameCPU([tx, ty, tz], j, LEAF_N, [lopt[0], lopt[1], lopt[2]], exposure, params);
      const sc = f.sc * extra;
      // translation = R_inst * (s * off) + attachPos
      const ox = f.off[0] * sx, oy = f.off[1] * sy, oz = f.off[2] * sz;
      translation[o * 3] = r[0] * ox + r[3] * oy + r[6] * oz + tx;
      translation[o * 3 + 1] = r[1] * ox + r[4] * oy + r[7] * oz + ty;
      translation[o * 3 + 2] = r[2] * ox + r[5] * oy + r[8] * oz + tz;
      // rotation = R_inst * lRot
      const L = f.rot;
      const c00 = r[0] * L[0] + r[3] * L[1] + r[6] * L[2], c10 = r[1] * L[0] + r[4] * L[1] + r[7] * L[2], c20 = r[2] * L[0] + r[5] * L[1] + r[8] * L[2];
      const c01 = r[0] * L[3] + r[3] * L[4] + r[6] * L[5], c11 = r[1] * L[3] + r[4] * L[4] + r[7] * L[5], c21 = r[2] * L[3] + r[5] * L[4] + r[8] * L[5];
      const c02 = r[0] * L[6] + r[3] * L[7] + r[6] * L[8], c12 = r[1] * L[6] + r[4] * L[7] + r[7] * L[8], c22 = r[2] * L[6] + r[5] * L[7] + r[8] * L[8];
      const q = quatFromBasis(c00, c01, c02, c10, c11, c12, c20, c21, c22);
      rotation[o * 4] = q[0]; rotation[o * 4 + 1] = q[1]; rotation[o * 4 + 2] = q[2]; rotation[o * 4 + 3] = q[3];
      // mirroring via negative X scale (50% flip)
      const flipSign = f.flip ? -1 : 1;
      scale[o * 3] = sx * sc * aspect * flipSign;
      scale[o * 3 + 1] = sy * sc;
      scale[o * 3 + 2] = sz * sc;
      quadrant[o] = f.q;
    }
  }
  return { count, translation, rotation, scale, quadrant };
}
