import { P, rnd, rr, GOLDEN, clamp, smooth, hslLinear } from "./context.js";
import { norm3 } from "../math.js";
import type { Clump, SkeletonNode } from "./types.js";

export interface LeafBaseGeometry {
  position: Float32Array; normal: Float32Array; uv: Float32Array; leafId: Float32Array; index: Uint16Array;
}
export interface LeafInstanceData {
  count: number;
  matrices: Float32Array; colors: Float32Array;
  normalSphere: Float32Array; lopt: Float32Array; pivot: Float32Array;
  clumpFlex: Float32Array; maturity: Float32Array; droop: Float32Array; ao: Float32Array;
}
export interface LeafMeshData extends LeafInstanceData { base: LeafBaseGeometry; }

/** Smooth vertex normals for an indexed triangle mesh. */
export function computeVertexNormals(position: Float32Array, index: ArrayLike<number>): Float32Array {
  const n = new Float32Array(position.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

export interface LeafDetail { leafStride?: number; leafScale?: number; }

/**
 * Builds leaf-cluster instance attributes and the 12-leaf (72 verts / 48 tris) folded blade geometry.
 * The per-leaf golden-angle phyllotaxis + phototropic torsion is executed on the GPU in Studio
 * (PHYLLOTAXIS_MOSAIC_GLSL) or baked on the CPU by export/bake.ts.
 */
export function buildLeafMeshData(clumps: Clump[], detail: LeafDetail = {}): LeafMeshData | null {
  const stride = Math.max(1, Math.round(detail.leafStride || 1));
  const leafScale = detail.leafScale || 1;
  if (!clumps.length) return null;
  const canopy = [0, 0, 0];
  let minY = Infinity, maxY = -Infinity;
  for (const c of clumps){
    canopy[0] += c.center[0]; canopy[1] += c.center[1]; canopy[2] += c.center[2];
    minY = Math.min(minY, c.center[1] - c.radius * 1.2); maxY = Math.max(maxY, c.center[1] + c.radius * 1.2);
  }
  canopy[0] /= clumps.length; canopy[1] /= clumps.length; canopy[2] /= clumps.length;
  const crownSpan = Math.max(0.5, maxY - minY);

  let totalCards = 0;
  for (const c of clumps) totalCards += c.cards.length;
  const im = new Float32Array(totalCards * 16), col = new Float32Array(totalCards * 3);
  const normArr = new Float32Array(totalCards * 3), pivotArr = new Float32Array(totalCards * 3), loptArr = new Float32Array(totalCards * 3);
  const flexArr = new Float32Array(totalCards);
  const matArr = new Float32Array(totalCards), droopArr = new Float32Array(totalCards), aoArr = new Float32Array(totalCards);
  let ci = 0;

  const skyW = P.crown === 'cone' ? 0.64 : (P.crown === 'umbrella' ? 0.30 : 0.54);
  const radW = P.crown === 'umbrella' ? 0.86 : 0.68;

  for (const c of clumps){
    const gx0 = c.center[0] - canopy[0], gy0 = c.center[1] - canopy[1], gz0 = c.center[2] - canopy[2];
    const gl0 = Math.hypot(gx0, gy0, gz0) || 1;
    const gx = gx0 / gl0, gy = gy0 / gl0, gz = gz0 / gl0;

    for (const sp of c.cards){
      const ax = sp.attachPos[0], ay = sp.attachPos[1], az = sp.attachPos[2];
      const lx = ax - c.center[0], ly = ay - c.center[1], lz = az - c.center[2];
      const [tx, ty, tz] = sp.twigDir, [rx, ry, rz] = sp.radial;

      const hCard = clamp((ay - minY) / crownSpan, 0, 1);
      const topLight = smooth(0.30, 0.86, hCard) * smooth(-0.25, 0.6, sp.fy);
      const wUp = 0.10 + 0.42 * topLight;
      const wGrav = 0.10 + 0.60 * (1 - smooth(0.25, 0.68, hCard)) * (1 - smooth(-0.5, 0.3, sp.fy))
                  + P.gravExtra * rr(0.70, 1.15);

      // 1) 叶卡纵轴 Y：核心叶放射；15% 外缘迎面托叶顺径向向外；其余顺小枝切向 + 侧偏 + ±28° 俯仰抖动
      let yx, yy, yz;
      if (sp.role === 'core'){
        yx = tx + rr(-0.06, 0.06); yy = ty + 0.10 + rr(-0.06, 0.06); yz = tz + rr(-0.06, 0.06);
      } else if (sp.faceOut){
        yx = rx * 0.84 + tx * 0.24 + rr(-0.10, 0.10);
        yy = ry * 0.84 + ty * 0.24 + 0.06 + rr(-0.08, 0.08);
        yz = rz * 0.84 + tz * 0.24 + rr(-0.10, 0.10);
      } else {
        let sx = -tz, sz = tx, sl = Math.hypot(sx, sz);
        if (sl < 1e-4){ sx = 1; sz = 0; sl = 1; }
        sx /= sl; sz /= sl;
        const sideBias = sp.sideSign * rr(0.16, 0.42);
        const rw = rr(0.10, 0.30);            // 团外放射权重
        const pitch = rr(-0.46, 0.46);        // ±28° 俯仰起伏：让卡片绕侧向轴上下翻动
        yx = tx * 0.80 + sx * sideBias + rx * (rw * 0.65 + pitch * 0.55);
        yy = ty * 0.80 + (wUp - wGrav) * 0.26 + ry * rw * 0.50 + pitch * 0.42 + rr(-0.16, 0.16);
        yz = tz * 0.80 + sz * sideBias + rz * (rw * 0.65 + pitch * 0.55);
      }
      let yl = Math.hypot(yx, yy, yz) || 1; yx /= yl; yy /= yl; yz /= yl;

      // 2) 承光目标法线：天空 + 团外放射 + 树冠整体径向（柳树垂帘偏外下）
      const ux = rx * radW + gx * 0.16 + rr(-0.10, 0.10);
      const uy = skyW + ry * radW * 0.55 + gy * 0.10 + rr(-0.07, 0.07);
      const uz = rz * radW + gz * 0.16 + rr(-0.10, 0.10);
      let xx = uy * yz - uz * yy, xy = uz * yx - ux * yz, xz = ux * yy - uy * yx;
      let xl = Math.hypot(xx, xy, xz);
      if (xl < 1e-4){ xx = 1; xy = 0; xz = 0; xl = 1; }
      xx /= xl; xy /= xl; xz /= xl;
      let zx = yy * xz - yz * xy, zy = yz * xx - yx * xz, zz = yx * xy - yy * xx;
      if (zy < 0 && P.crown !== 'umbrella'){ xx = -xx; xy = -xy; xz = -xz; zx = -zx; zy = -zy; zz = -zz; }
      // 3D 螺旋滚转：沿二级细叉按黄金角 137.5° 交替绕枝，滚转放宽至 ±42°，打破“一摞摊平扑克牌”
      let roll;
      if (sp.role === 'core') roll = rr(-0.55, 0.55);
      else {
        const gfrac = ((sp.phyllo || 0) * GOLDEN) % 1.0;
        roll = (gfrac - 0.5) * 2.0 * 0.73 + rr(-0.10, 0.10);
      }
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const nxX = xx * cr + zx * sr, nxY = xy * cr + zy * sr, nxZ = xz * cr + zz * sr;
      const nzX = -xx * sr + zx * cr, nzY = -xy * sr + zy * cr, nzZ = -xz * sr + zz * cr;

      const s = sp.size, o = ci * 16;
      im[o] = nxX * s; im[o + 1] = nxY * s; im[o + 2] = nxZ * s; im[o + 3] = 0;
      im[o + 4] = yx * s; im[o + 5] = yy * s; im[o + 6] = yz * s; im[o + 7] = 0;
      im[o + 8] = nzX * s; im[o + 9] = nzY * s; im[o + 10] = nzZ * s; im[o + 11] = 0;
      im[o + 12] = ax; im[o + 13] = ay; im[o + 14] = az; im[o + 15] = 1;

      // 3) 叶龄成熟度 M ∈ [0,1]（0 = 外顶鲜嫩，1 = 团心/内底老硬）
      const E = clamp(0.55 * c.exposure + 0.45 * c.interAO, 0, 1);
      const roleBias = sp.role === 'core' ? 0.24 : (sp.role === 'tip' ? -0.10 : 0.0);
      const rawM = clamp(1 - (0.45 * E + 0.34 * hCard + 0.21 * sp.layer) + roleBias + rr(-0.07, 0.07), 0, 1);
      const M = clamp(0.5 + (rawM - 0.5) * P.maturityContrast, 0, 1);
      matArr[ci] = M;
      // 单叶几何长度 0.36，下垂量按叶长比例折算（在单叶局部空间先弯曲、再做随机旋转）
      droopArr[ci] = P.droop * (1.35 - 0.80 * M) * (0.62 + 0.52 * wGrav) * s * 0.42;

      // 4) 宏观球面法线（团局部球心 64% + 整树球心 36%）；逐叶几何法线由 12 片独立单叶的随机旋转法线提供
      const rl = Math.hypot(lx, ly, lz) || 1;
      const clx = lx / rl, cly = ly / rl, clz = lz / rl;
      const n3 = ci * 3;
      const spX = clx * 0.64 + gx * 0.36, spY = cly * 0.64 + gy * 0.36, spZ = clz * 0.64 + gz * 0.36;
      const spl = Math.hypot(spX, spY, spZ) || 1;
      normArr[n3] = spX / spl; normArr[n3 + 1] = spY / spl; normArr[n3 + 2] = spZ / spl;
      pivotArr[n3] = c.center[0]; pivotArr[n3 + 1] = c.center[1]; pivotArr[n3 + 2] = c.center[2];
      // 4.5) 局部最优受光向量 Lopt（世界/树空间：天光 + 树冠径向 + 团簇径向）→ 变换到簇实例局部空间（旋转变换的转置）
      let Lx = gx * 0.45 + clx * 0.45, Ly = 0.68 + gy * 0.30 + cly * 0.22, Lz = gz * 0.45 + clz * 0.45;
      const Ll = Math.hypot(Lx, Ly, Lz) || 1; Lx /= Ll; Ly /= Ll; Lz /= Ll;
      loptArr[n3]     = Lx * nxX + Ly * nxY + Lz * nxZ;
      loptArr[n3 + 1] = Lx * yx  + Ly * yy  + Lz * yz;
      loptArr[n3 + 2] = Lx * nzX + Ly * nzY + Lz * nzZ;
      flexArr[ci] = c.flex;

      // 5) 色彩：自然低饱和植物色域 + 团簇色相离散 σ_H + 7% 生态老化叶（偏暖黄褐）+ 宽动态 vAO
      const ao = c.interAO * (sp.role === 'core' ? 0.78
        : 0.64 + 0.36 * (0.55 * sp.layer + 0.45 * clamp(0.5 + 0.5 * sp.fy, 0, 1)));
      aoArr[ci] = clamp(ao, 0, 1);
      const ageRoll = rnd();
      const ageProb = sp.role === 'core' ? 0.10 : ((sp.role === 'tip' && c.isOuter) ? 0.11 : 0.055);
      const aged = ageRoll < ageProb;
      const hue = P.hue + c.hueShift + 0.026 * (1 - M) - 0.044 * M + (aged ? -0.085 : 0) + rr(-0.010, 0.010);
      const sat = (0.40 - 0.14 * M) * (0.82 + 0.18 * ao) * (aged ? 0.84 : 1);
      const lum = (0.46 - 0.24 * M) * (0.34 + 0.66 * ao) * (aged ? 0.94 : 1) + rr(-0.012, 0.012);
      hslLinear(hue, clamp(sat, 0, 1), clamp(lum, 0.06, 0.58), col, n3);
      ci++;
    }
  }

  const count = ci;
  /* v13 单簇几何：12 片独立 3D 弯曲单叶（每片 3×2 折面 6 顶点 / 4 三角形 → 整簇 72 顶点 / 48 三角形，仍是 1 个 InstancedMesh）。
     几何只烘焙单叶自身的折面形状（中脉微折 + 叶缘兜起 + 叶尖微垂，κ_curl 控制折深）；
     每片叶的 2×2 象限、50% 镜像、3D 朝向、尺寸、长宽比、微枝挂点与色差全部由顶点着色器 PHYLLOTAXIS_MOSAIC_GLSL 按黄金角叶序 + 趋光叶柄扭转实时生成。 */
  const ck = clamp(P.curl, 0, 1);
  const LEAF_N = 12;
  const LEAF_LEN = 0.56;                          // 单叶几何长度（簇本地单位：图集叶片约占象限高 80% → 真实叶长 ≈0.45×S_leaf）
  const hw = LEAF_LEN * 0.5;
  const eL = 0.30 * hw * (0.30 + 0.70 * ck);      // 叶缘兜起量（横向折面）
  const tD = 0.22 * LEAF_LEN * (0.30 + 0.70 * ck); // 叶尖下垂量（纵向微弯）
  const BLADE_BASE = [
    [-hw, 0.0, eL], [0.0, 0.0, 0.0], [hw, 0.0, eL],
    [-hw, LEAF_LEN, eL * 0.45 - tD * 0.35], [0.0, LEAF_LEN, -tD], [hw, LEAF_LEN, eL * 0.45 - tD * 0.35]
  ];
  const BLADE_UV = [0, 0, 0.5, 0, 1, 0, 0, 1, 0.5, 1, 1, 1];
  const BLADE_IDX = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4];
  const posArr = new Float32Array(LEAF_N * 6 * 3);
  const uvArr = new Float32Array(LEAF_N * 6 * 2);
  const leafIdArr = new Float32Array(LEAF_N * 6);
  const idxArr = [];
  for (let li = 0; li < LEAF_N; li++){
    for (let i = 0; i < 6; i++){
      const vo = li * 6 + i;
      posArr[vo * 3] = BLADE_BASE[i][0]; posArr[vo * 3 + 1] = BLADE_BASE[i][1]; posArr[vo * 3 + 2] = BLADE_BASE[i][2];
      uvArr[vo * 2] = BLADE_UV[i * 2]; uvArr[vo * 2 + 1] = BLADE_UV[i * 2 + 1];
      leafIdArr[vo] = li;
    }
    for (const k of BLADE_IDX) idxArr.push(li * 6 + k);
  }
  // --- Optional LOD sampling: keep every stride-th cluster, scale survivors to preserve canopy volume.
  let outCount = count;
  if (stride > 1) outCount = Math.ceil(count / stride);
  const oIm = new Float32Array(outCount * 16), oCol = new Float32Array(outCount * 3);
  const oNorm = new Float32Array(outCount * 3), oLopt = new Float32Array(outCount * 3), oPiv = new Float32Array(outCount * 3);
  const oFlex = new Float32Array(outCount), oMat = new Float32Array(outCount), oDroop = new Float32Array(outCount), oAo = new Float32Array(outCount);
  for (let d = 0, s = 0; d < outCount; d++, s += stride) {
    for (let k = 0; k < 16; k++) {
      // Column-major 4×4: scale the upper-left 3×3 (and any projective row-3 terms stay put) but never the
      // translation in m[12..14] — survivors grow in place so the canopy silhouette matches LOD0.
      const isTranslation = k >= 12 && k <= 14;
      const isBottomRow = (k & 3) === 3;
      oIm[d * 16 + k] = im[s * 16 + k] * (isTranslation || isBottomRow ? 1 : leafScale);
    }
    oCol[d * 3] = col[s * 3]; oCol[d * 3 + 1] = col[s * 3 + 1]; oCol[d * 3 + 2] = col[s * 3 + 2];
    for (let k = 0; k < 3; k++) {
      oNorm[d * 3 + k] = normArr[s * 3 + k]; oLopt[d * 3 + k] = loptArr[s * 3 + k]; oPiv[d * 3 + k] = pivotArr[s * 3 + k];
    }
    oFlex[d] = flexArr[s]; oMat[d] = matArr[s]; oDroop[d] = droopArr[s]; oAo[d] = aoArr[s];
  }
  const normals = computeVertexNormals(posArr, idxArr);
  return {
    count: outCount,
    matrices: oIm, colors: oCol, normalSphere: oNorm, lopt: oLopt, pivot: oPiv,
    clumpFlex: oFlex, maturity: oMat, droop: oDroop, ao: oAo,
    base: { position: posArr, normal: normals, uv: uvArr, leafId: leafIdArr, index: new Uint16Array(idxArr) }
  };
}
