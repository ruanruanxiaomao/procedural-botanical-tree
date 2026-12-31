import { P } from "./context.js";
import { clamp, smooth, basisPerp } from "../math.js";
import type { SkeletonNode, Clump, RootPath } from "./types.js";

export type BranchDetail = "full" | "half";
export interface BranchGeometryArrays {
  position: Float32Array; normal: Float32Array; uv: Float32Array;
  aFlex: Float32Array; aAge: Float32Array; aPivot: Float32Array; aCollar: Float32Array;
  index: Uint32Array;
}

/**
 * One merged buffer for trunk + limbs + twig pipes + surface roots.
 * Trunk / primary limbs use 18 sides (9 in LOD1) displaced by the bark height field;
 * secondary twigs use 6-sided pipes. Materials are supplied by the renderer.
 */
export function buildBranchGeometry(
  nodes: SkeletonNode[], clumps: Clump[], roots: RootPath[],
  bark: { height: Float32Array; size: number }, detail: BranchDetail = "full"
): BranchGeometryArrays {
  const TW = 5;
  const half = detail === "half";
  const edgeRc = (n: SkeletonNode) => n.depth <= 1 ? (half ? 9 : 18) : (n.depth <= 3 ? (half ? 4 : 6) : (half ? 3 : 5));
  const edgeSegs = (n: SkeletonNode) => n.depth <= 1 ? (half ? 2 : 3) : (n.depth <= 3 ? (half ? 1 : 2) : 1);
  const BH = bark.height, BS = bark.size;
  const reliefV = clamp(P.barkRelief, 0, 2);
  const barkH = (u, v) => {
    const x = (((u % 1) + 1) % 1) * BS, y = (((v % 1) + 1) % 1) * BS;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const x1 = (x0 + 1) % BS, y1 = (y0 + 1) % BS;
    const a = BH[y0 * BS + x0], b = BH[y0 * BS + x1], c = BH[y1 * BS + x0], d = BH[y1 * BS + x1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };

  let estVerts = 0, estIdx = 0;
  for (let i = 1; i < nodes.length; i++){
    const n = nodes[i]; if (n.pruned) continue;
    const rc = edgeRc(n), sg = edgeSegs(n);
    estVerts += (sg + 1) * rc; estIdx += sg * rc * 6;
  }
  for (const c of clumps) for (const p of c.twigPaths){
    estVerts += p.pts.length * TW; estIdx += (p.pts.length - 1) * TW * 6;
  }
  for (const r of roots){
    estVerts += r.pts.length * r.sides; estIdx += (r.pts.length - 1) * r.sides * 6;
  }
  const pos = new Float32Array(estVerts * 3), nor = new Float32Array(estVerts * 3);
  const uvs = new Float32Array(estVerts * 2), flex = new Float32Array(estVerts), age = new Float32Array(estVerts);
  const collar = new Float32Array(estVerts), piv = new Float32Array(estVerts * 3);
  collar.fill(1.0);
  const idx = new Uint32Array(estIdx);
  let vp = 0, ip = 0;

  // ---- A. 骨架枝干 ----
  // 环向贴图平铺数按「深度」固定（不再随局部半径取整跳变），避免相邻环之间 u 密度跳变造成树干轮廓台阶/错缝
  const trunkCircum = Math.max(1, Math.round(2 * Math.PI * P.trunk / 0.65));
  const circumAt = n => n.depth === 0 ? trunkCircum
    : Math.max(1, Math.round(2 * Math.PI * P.trunk * Math.pow(0.62, n.depth) / 0.65));
  for (let i = 1; i < nodes.length; i++){
    const n = nodes[i]; if (n.pruned) continue;
    const p = nodes[n.parent];
    const rc = edgeRc(n), sg = edgeSegs(n);
    const edgeLen = Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z);
    const branchStart = n.depth > 0 && p.children > 1;   // 仅侧枝根部做膨大/内插/腋下暗影，主干延续段不做以免出现台阶
    const circum = circumAt(n);
    const startRing = vp, nAge = Math.min(1, n.depth / 5);
    for (let s = 0; s <= sg; s++){
      const t = s / sg;
      const inset = branchStart ? 0.14 * p.r * (1 - t) : 0;
      const cx = p.x + (n.x - p.x) * t - p.tx * inset;
      const cy = p.y + (n.y - p.y) * t - p.ty * inset;
      const cz = p.z + (n.z - p.z) * t - p.tz * inset;
      let tx = p.tx + (n.tx - p.tx) * t, ty = p.ty + (n.ty - p.ty) * t, tz = p.tz + (n.tz - p.tz) * t;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let nx = p.nx + (n.nx - p.nx) * t, ny = p.ny + (n.ny - p.ny) * t, nz = p.nz + (n.nz - p.nz) * t;
      const dn = nx * tx + ny * ty + nz * tz; nx -= dn * tx; ny -= dn * ty; nz -= dn * tz;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      let rad = p.r + (n.r - p.r) * t;
      if (branchStart) rad *= 1 + 0.12 * Math.pow(1 - t, 3);
      if (n.children === 0) rad *= 1 - 0.74 * t * t;   // 末梢收尖，消除“剪断水管”式平口
      const flare = Math.max(0, 1 - cy / 0.72);
      const rootMul = 1 + P.rootFlare * Math.pow(flare, 2.0);
      const slope = clamp((p.r - n.r) / Math.max(0.08, edgeLen), -0.35, 0.35);
      const f = Math.pow(clamp(cy / 9.5, 0, 1), 1.35) * (0.35 + 0.65 * n.depth / 7);
      // 分叉腋下 AO：分叉根部 0.45，沿 0.85 段平滑回到 1.0
      const collarV = branchStart ? 0.45 + 0.55 * smooth(0.0, 0.85, t) : 1.0;
      for (let j = 0; j < rc; j++){
        const a = j / rc * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        let r = rad * rootMul * (1 + 0.05 * Math.cos(5 * a + 0.4) * flare * flare);
        let cyV = cy;
        if (n.depth <= 1){
          const uTex = (j / rc) * circum;
          const vTex = ((p.arc || 0) + edgeLen * t) / 0.90;
          const hv = barkH(uTex, vTex);
          const depthFade = n.depth === 0 ? 1.0 : 0.62;
          // 树瘤 / 节疤：沿弧长与角度局部鼓起的低频包
          const knot = Math.pow(Math.max(0, Math.sin(a * 2.0 + vTex * 5.3 + 1.3) * Math.sin(vTex * 11.0 + a + 0.7)), 6.0);
          r *= 1 + 0.11 * reliefV * (hv - 0.5) * depthFade + 0.045 * knot * depthFade;
          // 径向树皮沟槽同时微调高度，让树干不再是笔直圆柱
          cyV = cy + (hv - 0.5) * 0.020 * reliefV * depthFade;
        }
        const rx = ca * nx + sa * bx, ry = ca * ny + sa * by, rz = ca * nz + sa * bz;
        pos[vp * 3] = cx + rx * r; pos[vp * 3 + 1] = cyV + ry * r; pos[vp * 3 + 2] = cz + rz * r;
        const nl2 = Math.hypot(rx - slope * tx, ry - slope * ty, rz - slope * tz) || 1;
        nor[vp * 3] = (rx - slope * tx) / nl2; nor[vp * 3 + 1] = (ry - slope * ty) / nl2; nor[vp * 3 + 2] = (rz - slope * tz) / nl2;
        uvs[vp * 2] = (j / rc) * circum; uvs[vp * 2 + 1] = ((p.arc || 0) + edgeLen * t) / 0.90;
        flex[vp] = f; age[vp] = nAge; collar[vp] = collarV;
        piv[vp * 3] = pos[vp * 3]; piv[vp * 3 + 1] = pos[vp * 3 + 1]; piv[vp * 3 + 2] = pos[vp * 3 + 2];
        vp++;
      }
    }
    for (let s = 0; s < sg; s++){
      const A = startRing + s * rc, B = A + rc;
      for (let j = 0; j < rc; j++){
        const j1 = (j + 1) % rc;
        idx[ip++] = A + j; idx[ip++] = B + j1; idx[ip++] = B + j;
        idx[ip++] = A + j; idx[ip++] = A + j1; idx[ip++] = B + j1;
      }
    }
    n.arc = (p.arc || 0) + edgeLen;
  }
  // 树干基部封底（首环 12 边）
  {
    const capIdx = vp;
    pos[vp * 3] = pos[vp * 3 + 1] = pos[vp * 3 + 2] = 0;
    nor[vp * 3] = 0; nor[vp * 3 + 1] = -1; nor[vp * 3 + 2] = 0;
    flex[vp] = 0; age[vp] = 0; vp++;
    for (let j = 0; j < 18; j++){ idx[ip++] = capIdx; idx[ip++] = j; idx[ip++] = (j + 1) % 18; }
  }

  // ---- B. 6 边微枝（叶团内托枝 / 一级分叉 / 二级细叉） ----
  for (const c of clumps) for (const path of c.twigPaths){
    const nPts = path.pts.length, start = vp;
    for (let s = 0; s < nPts; s++){
      const pt = path.pts[s];
      const A = path.pts[Math.max(0, s - 1)], B = path.pts[Math.min(nPts - 1, s + 1)];
      const tl = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) || 1;
      const bs = basisPerp((B[0] - A[0]) / tl, (B[1] - A[1]) / tl, (B[2] - A[2]) / tl);
      const rad = path.radii[s];
      for (let j = 0; j < TW; j++){
        const a = j / TW * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const rx = bs[0] * ca + bs[3] * sa, ry = bs[1] * ca + bs[4] * sa, rz = bs[2] * ca + bs[5] * sa;
        pos[vp * 3] = pt[0] + rx * rad; pos[vp * 3 + 1] = pt[1] + ry * rad; pos[vp * 3 + 2] = pt[2] + rz * rad;
        nor[vp * 3] = rx; nor[vp * 3 + 1] = ry; nor[vp * 3 + 2] = rz;
        uvs[vp * 2] = j / TW; uvs[vp * 2 + 1] = s * 0.24;
        flex[vp] = path.flex; age[vp] = -0.36;
        piv[vp * 3] = path.center[0]; piv[vp * 3 + 1] = path.center[1]; piv[vp * 3 + 2] = path.center[2];
        vp++;
      }
    }
    for (let s = 0; s < nPts - 1; s++){
      const A = start + s * TW, B = A + TW;
      for (let j = 0; j < TW; j++){
        const j1 = (j + 1) % TW;
        idx[ip++] = A + j; idx[ip++] = B + j1; idx[ip++] = B + j;
        idx[ip++] = A + j; idx[ip++] = A + j1; idx[ip++] = B + j1;
      }
    }
  }

  // ---- C. 露根（老皮，无风动） ----
  for (const root of roots){
    const sides = root.sides, nPts = root.pts.length, start = vp;
    for (let s = 0; s < nPts; s++){
      const pt = root.pts[s];
      const A = root.pts[Math.max(0, s - 1)], B = root.pts[Math.min(nPts - 1, s + 1)];
      const tl = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) || 1;
      const bs = basisPerp((B[0] - A[0]) / tl, (B[1] - A[1]) / tl, (B[2] - A[2]) / tl);
      const rad = root.radii[s];
      for (let j = 0; j < sides; j++){
        const a = j / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const rx = bs[0] * ca + bs[3] * sa, ry = bs[1] * ca + bs[4] * sa, rz = bs[2] * ca + bs[5] * sa;
        pos[vp * 3] = pt[0] + rx * rad; pos[vp * 3 + 1] = pt[1] + ry * rad; pos[vp * 3 + 2] = pt[2] + rz * rad;
        nor[vp * 3] = rx; nor[vp * 3 + 1] = ry; nor[vp * 3 + 2] = rz;
        uvs[vp * 2] = (j / sides) * 2.0; uvs[vp * 2 + 1] = s * 0.30;
        flex[vp] = 0; age[vp] = 0;
        piv[vp * 3] = pos[vp * 3]; piv[vp * 3 + 1] = pos[vp * 3 + 1]; piv[vp * 3 + 2] = pos[vp * 3 + 2];
        vp++;
      }
    }
    for (let s = 0; s < nPts - 1; s++){
      const A = start + s * sides, B = A + sides;
      for (let j = 0; j < sides; j++){
        const j1 = (j + 1) % sides;
        idx[ip++] = A + j; idx[ip++] = B + j1; idx[ip++] = B + j;
        idx[ip++] = A + j; idx[ip++] = A + j1; idx[ip++] = B + j1;
      }
    }
  }
  return {
    position: pos.slice(0, vp * 3),
    normal: nor.slice(0, vp * 3),
    uv: uvs.slice(0, vp * 2),
    aFlex: flex.slice(0, vp),
    aAge: age.slice(0, vp),
    aPivot: piv.slice(0, vp * 3),
    aCollar: collar.slice(0, vp),
    index: idx.slice(0, ip)
  };
}
