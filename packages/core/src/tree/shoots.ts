import { P, rnd, rr, GOLDEN } from "./context.js";
import { clamp, smooth, norm3, rotAxis, basisPerp, flattenDir } from "../math.js";
import type { SkeletonNode, Clump, RootPath } from "./types.js";

// 只保留“通往叶团”的枝链：无叶团的末端小枝、枯梢、挡在冠内的光秃短枝全部剪除
// （无叶团模式如枯树 / N_clump = 0 时跳过，保留完整骨感枝桠）
export function pruneToClumps(nodes: SkeletonNode[], clumps: Clump[]): { kept: number; pruned: number } {
  if (!clumps.length){
    for (const n of nodes) n.pruned = false;
    return { kept: nodes.length, pruned: 0 };
  }
  const keep = new Uint8Array(nodes.length);
  for (const c of clumps){
    let i = c.anchorNode;
    while (i >= 0 && !keep[i]){ keep[i] = 1; i = nodes[i].parent; }
  }
  for (let i = 0; i < nodes.length; i++) if (nodes[i].depth === 0) keep[i] = 1;
  let kept = 0;
  for (let i = 0; i < nodes.length; i++){
    nodes[i].children = 0;
    nodes[i].pruned = !keep[i];
    if (keep[i]) kept++;
  }
  for (let i = 1; i < nodes.length; i++) if (keep[i]) nodes[nodes[i].parent].children++;
  return { kept, pruned: nodes.length - kept };
}

export function attachShootsAndPipe(nodes: SkeletonNode[], clumps: Clump[]): void {
  // 1) 叶团载荷加到真实主枝锚点
  for (const c of clumps) nodes[c.anchorNode].load += Math.pow(c.radius * 0.44, P.pipeExp);

  // 2) 自底向上达芬奇管道模型（仅统计未剪除的枝链；末梢基准随深度递减）
  const childSum = new Float32Array(nodes.length);
  for (let i = nodes.length - 1; i >= 0; i--){
    const n = nodes[i];
    if (n.pruned) continue;
    const baseR = (n.dead ? 0.004 : 0.0085 * (1 - 0.085 * Math.min(n.depth, 6)));
    const load = childSum[i] + n.load;
    n.r = Math.pow(Math.max(load, Math.pow(baseR, P.pipeExp)), 1 / P.pipeExp);
    if (n.parent >= 0) childSum[n.parent] += Math.pow(n.r, P.pipeExp);
  }
  const scale = P.trunk / Math.max(0.01, nodes[0].r);
  for (const n of nodes) if (!n.pruned) n.r = Math.max(0.007, n.r * scale);
  // 防尖刺锥度平滑 + 深度上限（越细的枝越细，骨架不挡叶）
  for (let i = 1; i < nodes.length; i++){
    const n = nodes[i]; if (n.pruned) continue;
    const p = nodes[n.parent];
    const depthCap = P.trunk * Math.pow(0.60, n.depth) + 0.008;
    if (n.r > depthCap) n.r = depthCap;
    const minKeep = p.children === 1 ? (n.depth === 0 ? 0.88 : (n.depth <= 2 ? 0.74 : 0.60)) : 0.52;
    if (n.r < p.r * minKeep) n.r = Math.min(p.r * 0.92, p.r * minKeep + 0.002);
  }

  // 3) 平行传输标架（PTF）
  for (let i = 0; i < nodes.length; i++){
    const n = nodes[i]; if (n.pruned) continue;
    const p = n.parent >= 0 ? nodes[n.parent] : null;
    let tx = p ? n.x - p.x : 0, ty = p ? n.y - p.y : 1, tz = p ? n.z - p.z : 0;
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    n.tx = tx; n.ty = ty; n.tz = tz;
    let nx = 1, ny = 0, nz = 0;
    if (p){ const d = p.nx * tx + p.ny * ty + p.nz * tz; nx = p.nx - d * tx; ny = p.ny - d * ty; nz = p.nz - d * tz; }
    let nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-4){
      nx = Math.abs(ty) < 0.9 ? 0 : 1; ny = Math.abs(ty) < 0.9 ? 1 : 0; nz = 0;
      const d = nx * tx + ny * ty + nz * tz; nx -= d * tx; ny -= d * ty; nz -= d * tz; nl = Math.hypot(nx, ny, nz) || 1;
    }
    n.nx = nx / nl; n.ny = ny / nl; n.nz = nz / nl;
    n.bx = ty * n.nz - tz * n.ny; n.by = tz * n.nx - tx * n.nz; n.bz = tx * n.ny - ty * n.nx;
  }

  // 4) 叶团微型分叉结构：主梗 → N_fork1 一级分叉 → N_fork2 二级细叉 + 团心暗叶核
  const nF1 = clamp(Math.round(P.forks1), 1, 9);
  const nF2 = clamp(Math.round(P.forks2), 0, 4);
  const nCard = clamp(Math.round(P.cardsTip), 1, 6);
  const flat = clamp(P.flat, 0.30, 1.0);
  const angBase = clamp(P.forkAngle, 0.25, 1.30);
  const LS = P.leafSize;

  for (const c of clumps){
    const a = nodes[c.anchorNode];
    const startR = clamp(a.r * 0.70, 0.011, 0.022);
    const A0 = [a.x, a.y, a.z], C0 = c.center;
    let mx = C0[0] - A0[0], my = C0[1] - A0[1], mz = C0[2] - A0[2];
    const dist = Math.hypot(mx, my, mz);
    if (dist < 0.04){ mx = c.dir[0]; my = c.dir[1]; mz = c.dir[2]; }
    else { mx /= dist; my /= dist; mz /= dist; }
    const stemLen = Math.max(dist, c.radius * 0.35);
    const P1 = [A0[0] + mx * stemLen, A0[1] + my * stemLen, A0[2] + mz * stemLen];
    let px = -mz, pz = mx, pl = Math.hypot(px, pz);
    if (pl < 1e-4){ px = 1; pz = 0; pl = 1; }
    px /= pl; pz /= pl;
    const bowS = rr(-1, 1) * 0.12 * c.radius;
    const mainPts = [A0];
    for (let s = 1; s <= 3; s++){
      const t = s / 3, sw = Math.sin(t * Math.PI) * bowS;
      const sag = Math.sin(t * Math.PI) * 0.05 * c.radius * (0.4 + P.gravity);
      mainPts.push([A0[0] + (P1[0] - A0[0]) * t + px * sw, A0[1] + (P1[1] - A0[1]) * t - sag, A0[2] + (P1[2] - A0[2]) * t + pz * sw]);
    }
    c.twigPaths.push({ pts: mainPts, radii: [startR, startR * 0.80, startR * 0.62, 0.0068], flex: c.flex, center: c.center });

    // ---- 团心暗叶核：沿主梗向四周放射，封住“一眼望穿”的空洞 ----
    const nCore = Math.max(2, Math.round(nF1 * (1 + nF2 * nCard) * (0.08 + 0.12 * clamp(P.coreFill, 0, 1))));   // 暗核约占 8%→20%
    for (let i = 0; i < nCore; i++){
      const t = 0.30 + 0.66 * ((i + 0.5) / nCore) + rr(-0.03, 0.03);
      const seg = Math.min(2, Math.floor(t * 3)), lt = clamp(t * 3 - seg, 0, 1);
      const mA = mainPts[seg], mB = mainPts[seg + 1];
      const at = [mA[0] + (mB[0] - mA[0]) * lt, mA[1] + (mB[1] - mA[1]) * lt, mA[2] + (mB[2] - mA[2]) * lt];
      const tl = Math.hypot(mB[0] - mA[0], mB[1] - mA[1], mB[2] - mA[2]) || 1;
      const bs = basisPerp((mB[0] - mA[0]) / tl, (mB[1] - mA[1]) / tl, (mB[2] - mA[2]) / tl);
      const roll = i * GOLDEN + rr(-0.35, 0.35);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const rd = flattenDir(bs[0] * cr + bs[3] * sr, bs[1] * cr + bs[4] * sr, bs[2] * cr + bs[5] * sr, flat);
      const off = c.radius * rr(0.10, 0.24);
      const ap = [at[0] + rd[0] * off, at[1] + rd[1] * off, at[2] + rd[2] * off];
      c.cards.push({
        attachPos: ap, twigDir: rd, radial: rd, sideSign: 0, phyllo: i, faceOut: false,
        size: LS * rr(1.04, 1.34) * (c.isOuter ? 1.0 : 0.92),
        layer: 0.0, role: 'core', fy: clamp(rd[1], -1, 1), atlas: 0
      });
    }

    // ---- 一级分叉 ----
    for (let b = 0; b < nF1; b++){
      const t = 0.26 + 0.72 * ((b + 0.5) / nF1) + rr(-0.03, 0.03);
      const seg = Math.min(2, Math.floor(t * 3)), lt = clamp(t * 3 - seg, 0, 1);
      const mA = mainPts[seg], mB = mainPts[seg + 1];
      const root = [mA[0] + (mB[0] - mA[0]) * lt, mA[1] + (mB[1] - mA[1]) * lt, mA[2] + (mB[2] - mA[2]) * lt];
      const tl = Math.hypot(mB[0] - mA[0], mB[1] - mA[1], mB[2] - mA[2]) || 1;
      const tx = (mB[0] - mA[0]) / tl, ty = (mB[1] - mA[1]) / tl, tz = (mB[2] - mA[2]) / tl;
      const bs = basisPerp(tx, ty, tz);
      const roll = b * GOLDEN + rr(-0.26, 0.26);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const ax = bs[0] * cr + bs[3] * sr, ay = bs[1] * cr + bs[4] * sr, az = bs[2] * cr + bs[5] * sr;
      const ang = angBase * rr(0.82, 1.18);
      const sd = flattenDir(...rotAxis(tx, ty, tz, ax, ay, az, ang), flat);
      const len = c.radius * rr(0.66, 1.0) * (P.crown === 'cone' ? 1.06 : 1.0);
      const dr1 = (0.03 + P.gravity * 0.08 + P.gravExtra * 0.18) * len;
      const dr2 = (0.12 + P.gravity * 0.28 + P.gravExtra * 0.62) * len;
      const pMid = [root[0] + sd[0] * len * 0.5, root[1] + sd[1] * len * 0.5 - dr1, root[2] + sd[2] * len * 0.5];
      const pTip = [root[0] + sd[0] * len, root[1] + sd[1] * len - dr2, root[2] + sd[2] * len];
      const fPts = [root, pMid, pTip];
      c.twigPaths.push({ pts: fPts, radii: [0.0102, 0.0074, 0.0048], flex: c.flex, center: c.center });

      // 一级分叉中段过渡叶
      {
        const at = [root[0] + sd[0] * len * 0.56, root[1] + sd[1] * len * 0.56 - dr1 * 1.1, root[2] + sd[2] * len * 0.56];
        const rd = norm3(at[0] - C0[0], at[1] - C0[1], at[2] - C0[2]);
        const sside = b % 2 === 0 ? 1 : -1;
        c.cards.push({
          attachPos: at, twigDir: sd, radial: rd, sideSign: sside, phyllo: 0.5 + b * 0.31, faceOut: false,
          size: LS * rr(0.86, 1.04) * (c.isOuter ? 1.0 : 0.90),
          layer: 0.35, role: 'shell', fy: clamp(rd[1], -1, 1), atlas: sside > 0 ? 1 : 2
        });
      }

      // ---- 二级细叉 ----
      for (let q = 0; q < nF2; q++){
        const u = nF2 === 1 ? 0.64 : 0.34 + 0.58 * ((q + 0.5) / nF2);
        let r2, t2;
        if (u < 0.5){
          const k2 = u * 2;
          r2 = [root[0] + (pMid[0] - root[0]) * k2, root[1] + (pMid[1] - root[1]) * k2, root[2] + (pMid[2] - root[2]) * k2];
          t2 = norm3(pMid[0] - root[0], pMid[1] - root[1], pMid[2] - root[2]);
        } else {
          const k2 = (u - 0.5) * 2;
          r2 = [pMid[0] + (pTip[0] - pMid[0]) * k2, pMid[1] + (pTip[1] - pMid[1]) * k2, pMid[2] + (pTip[2] - pMid[2]) * k2];
          t2 = norm3(pTip[0] - pMid[0], pTip[1] - pMid[1], pTip[2] - pMid[2]);
        }
        const bs2 = basisPerp(t2[0], t2[1], t2[2]);
        const roll2 = q * GOLDEN + b * 1.7 + rr(-0.30, 0.30);
        const c2 = Math.cos(roll2), s2 = Math.sin(roll2);
        const ax2 = bs2[0] * c2 + bs2[3] * s2, ay2 = bs2[1] * c2 + bs2[4] * s2, az2 = bs2[2] * c2 + bs2[5] * s2;
        // 二级细叉不再压扁：末梢在 3D 球壳上自由向上拱起、向外探出（只在 forks1 一级骨架保留 κ_flat）
        const sd2 = rotAxis(t2[0], t2[1], t2[2], ax2, ay2, az2, angBase * rr(0.78, 1.16));
        const len2 = Math.min(c.radius * 0.64, len * 0.64) * rr(0.78, 1.06);
        const d2a = (0.02 + P.gravity * 0.06 + P.gravExtra * 0.14) * len2;
        const d2b = (0.08 + P.gravity * 0.22 + P.gravExtra * 0.56) * len2;
        const qMid = [r2[0] + sd2[0] * len2 * 0.5, r2[1] + sd2[1] * len2 * 0.5 - d2a, r2[2] + sd2[2] * len2 * 0.5];
        const qTip = [r2[0] + sd2[0] * len2, r2[1] + sd2[1] * len2 - d2b, r2[2] + sd2[2] * len2];
        const sPts = [r2, qMid, qTip];
        c.twigPaths.push({ pts: sPts, radii: [0.0060, 0.0046, 0.0034], flex: c.flex, center: c.center });

        // 沿二级细叉贴叶（叶柄点精确插值在枝段上）
        for (let i = 0; i < nCard; i++){
          const uu = nCard === 1 ? 0.78 : clamp(0.24 + 0.76 * (i / (nCard - 1)) + rr(-0.035, 0.035), 0.16, 1.0);
          const sIdx = uu < 0.5 ? 0 : 1, k3 = uu < 0.5 ? uu * 2 : (uu - 0.5) * 2;
          const A = sPts[sIdx], Bp = sPts[sIdx + 1];
          const ap = [A[0] + (Bp[0] - A[0]) * k3, A[1] + (Bp[1] - A[1]) * k3, A[2] + (Bp[2] - A[2]) * k3];
          const td = norm3(Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]);
          const rd = norm3(ap[0] - C0[0], ap[1] - C0[1], ap[2] - C0[2]);
          const sside = ((b + q + i) % 2 === 0) ? 1 : -1;
          const isTipCard = i === nCard - 1;
          let atlas;
          if (isTipCard && c.isOuter && rnd() < (P.crown === 'cone' ? 0.36 : 0.62)) atlas = 3;
          else if (isTipCard && rnd() < (P.crown === 'cone' ? 0.14 : 0.30)) atlas = 3;
          else atlas = sside > 0 ? 1 : 2;
          const faceOut = c.isOuter && rnd() < 0.15;   // 15% 径向迎面托叶：专接侧视与逆光剪影
          c.cards.push({
            attachPos: ap, twigDir: td, radial: rd, sideSign: sside, phyllo: i + q * 0.618 + b * 0.37, faceOut,
            size: LS * (isTipCard ? rr(0.74, 0.94) : rr(0.86, 1.08)) * (c.isOuter ? 1.0 : 0.88),
            layer: isTipCard ? 1.0 : (i === 0 ? 0.30 : 0.65),
            role: isTipCard ? 'tip' : 'shell', fy: clamp(rd[1], -1, 1), atlas
          });
        }
      }
    }
  }
}

// 地表抓根（板根）：从根颈抽出、拱出地面、末端斜插入土
export function buildRoots(): RootPath[] {
  const N = clamp(Math.round(P.rootCount), 0, 8);
  const roots = [];
  if (N <= 0) return roots;
  const az0 = rr(0, Math.PI * 2);
  for (let k = 0; k < N; k++){
    const phi = az0 + k * (Math.PI * 2 / N) + rr(-0.26, 0.26);
    const dist = P.rootLen * rr(0.80, 1.14);
    const y0 = clamp(0.16 + P.trunk * 0.92 + rr(0.0, 0.10), 0.22, 0.72);
    const r0 = Math.max(0.028, P.trunk * rr(0.30, 0.42) * (0.86 + 0.28 * P.rootFlare));
    const rIn = Math.max(0.018, P.trunk * 0.22);
    const bend = rr(-0.55, 0.55);
    const pts = [], radii = [];
    const steps = 6;
    for (let s = 0; s < steps; s++){
      const u = s / (steps - 1);
      const ang = phi + Math.sin(u * Math.PI) * bend + u * u * 0.22 * (bend >= 0 ? 1 : -1);
      const rad = rIn + dist * Math.pow(u, 0.90);
      // 从根颈斜出 → 贴地伸展 → 末端斜插入土
      const y = y0 * Math.pow(1 - u, 3.2) + 0.045 * Math.sin(u * Math.PI)
              - 0.34 * Math.pow(smooth(0.70, 1.0, u), 1.15);
      pts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad]);
      radii.push(r0 * Math.pow(Math.max(0.001, 1 - u * 0.84), 1.10) + 0.005);
    }
    roots.push({ pts, radii, sides: 6 });
  }
  return roots;
}
