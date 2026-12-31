import { P, rnd, rr, GRID, MAX_NODES, GOLDEN, STEP, envelopeRadius } from "./context.js";
import { clamp, norm3 } from "../math.js";
import type { SkeletonNode, Anchor, Clump } from "./types.js";

/* ============ 6. 动态体素光照场（随冠幅缩放） ============ */
const V = 24, occ = new Uint8Array(V * V * V);
function vIndex(x, y, z){
  const ix = Math.floor((x / (2 * GRID.bx) + 0.5) * V);
  const iy = Math.floor(y / GRID.by * V);
  const iz = Math.floor((z / (2 * GRID.bz) + 0.5) * V);
  if (ix < 0 || ix >= V || iy < 0 || iy >= V || iz < 0 || iz >= V) return -1;
  return (iy * V + iz) * V + ix;
}
function markOcc(x, y, z, amt){ const i = vIndex(x, y, z); if (i >= 0) occ[i] = Math.min(255, occ[i] + amt); }
function sampleOcc(x, y, z){
  const ix = Math.floor((x / (2 * GRID.bx) + 0.5) * V), iy = Math.floor(y / GRID.by * V), iz = Math.floor((z / (2 * GRID.bz) + 0.5) * V);
  let s = 0;
  for (let dz = -1; dz <= 1; dz++){ const zz = iz + dz; if (zz < 0 || zz >= V) continue;
    for (let dx = -1; dx <= 1; dx++){ const xx = ix + dx; if (xx < 0 || xx >= V) continue;
      if (iy >= 0 && iy < V) s += occ[(iy * V + zz) * V + xx];
    }
  }
  return s;
}
function aboveOcc(x, y, z){
  const ix = Math.floor((x / (2 * GRID.bx) + 0.5) * V), iy = Math.floor(y / GRID.by * V), iz = Math.floor((z / (2 * GRID.bz) + 0.5) * V);
  let s = 0;
  for (let dy = 1; dy <= 4 && iy + dy < V; dy++){ const yy = iy + dy;
    for (let dz = -1; dz <= 1; dz++){ const zz = iz + dz; if (zz < 0 || zz >= V) continue;
      for (let dx = -1; dx <= 1; dx++){ const xx = ix + dx; if (xx < 0 || xx >= V) continue;
        s += occ[(yy * V + zz) * V + xx] * (1 - dy / 9);
      }
    }
  }
  return s;
}

/* ============ 7. 骨架生长：斜干 / S 弯 / N_limb / 冠幅缩放 + 暴露度 E ============ */
export function buildSkeleton(): { nodes: SkeletonNode[]; anchors: Anchor[] } {
  occ.fill(0);
  const nodes = [];
  function add(x, y, z, parent, depth, bough){
    const n = { x, y, z, parent, depth, bough, r: 0, load: 0, dead: false, children: 0,
                tx: 0, ty: 1, tz: 0, nx: 1, ny: 0, nz: 0, bx: 0, by: 0, bz: 1 };
    if (parent >= 0) nodes[parent].children++;
    nodes.push(n); return nodes.length - 1;
  }
  const tips = [], anchors = [];
  const envLUT = new Float32Array(64);
  for (let i = 0; i < 64; i++) envLUT[i] = envelopeRadius(i / 63, P.crown);
  const envAt = h => envLUT[Math.round(clamp(h, 0, 1) * 63)];
  const RMAX = 5.0 * P.crownW, TOP = GRID.by;
  const C0 = [0, 0, 0], C1 = [0, 0, 0], C2 = [0, 0, 0], B = [0, 0, 0];
  function rotateDir(x, y, z, ang, roll, out){
    let ux = -z, uy = 0, uz = x, ul = Math.sqrt(ux*ux + uz*uz);
    if (ul < 1e-4){ ux = 1; uy = 0; uz = 0; ul = 1; }
    ux /= ul; uz /= ul;
    const vx = y*uz - z*uy, vy = z*ux - x*uz, vz = x*uy - y*ux;
    const c = Math.cos(ang), s = Math.sin(ang), cr = Math.cos(roll), sr = Math.sin(roll);
    const ax = ux*cr + vx*sr, ay = uy*cr + vy*sr, az = uz*cr + vz*sr;
    out[0] = x*c + ax*s; out[1] = y*c + ay*s; out[2] = z*c + az*s;
  }

  // ---- 主干：倾角 θ_lean + S 弯 A_curve + 扭曲 γ_gnarl ----
  let cur = add(0, 0, 0, -1, 0, 0);
  const trunkSteps = Math.max(4, Math.round(P.trunkH / STEP));
  const azL = rr(-0.55, 0.55);                 // 倾斜方位（偏屏幕右侧，构图更易读）
  const lx = Math.cos(azL), lz = Math.sin(azL);
  const sxA = -Math.sin(azL), szA = Math.cos(azL);
  const leanTan = Math.tan(clamp(P.lean, 0, 0.62));
  let wx = 0, wz = 0;
  for (let i = 1; i <= trunkSteps; i++){
    const t = (i - 0.5) / trunkSteps;
    wx = wx * 0.90 + rr(-P.gnarl, P.gnarl) * 0.085;
    wz = wz * 0.90 + rr(-P.gnarl, P.gnarl) * 0.085;
    const sBend = P.curve * 1.55 * Math.cos(t * Math.PI * 2.0);
    const hx = lx * (leanTan + wx) + sxA * (sBend + wz);
    const hz = lz * (leanTan + wx) + szA * (sBend + wz);
    const vl = Math.hypot(hx, 1, hz);
    const dx = hx / vl, dy = 1 / vl, dz = hz / vl;
    cur = add(nodes[cur].x + dx * STEP, nodes[cur].y + dy * STEP, nodes[cur].z + dz * STEP, cur, 0, 0);
    markOcc(nodes[cur].x, nodes[cur].y, nodes[cur].z, 2);
  }
  const pStart = Math.max(2, Math.round(trunkSteps * (P.crown === 'umbrella' ? 0.60 : 0.50)));
  const primaryAt = [];
  for (let i = pStart; i <= trunkSteps; i++) primaryAt.push(i);

  tips.push({ node: cur, dx: nodes[cur].tx, dy: 1, dz: 0, energy: Math.round(9 + P.apical * 8), depth: 1, bough: 0, cooldown: 1 });

  // ---- 一级主枝：N_limb 根，沿主干上部黄金角错落 ----
  const nPrim = clamp(Math.round(P.limbs), 2, 10);
  for (let k = 0; k < nPrim; k++){
    const t = k / Math.max(1, nPrim - 1);
    const idx = primaryAt[Math.min(primaryAt.length - 1, Math.round(t * (primaryAt.length - 1)))];
    const p = nodes[idx], az = k * GOLDEN + rr(-0.26, 0.26) + azL;
    const shape = P.crown === 'cone' ? (1.14 - 0.56 * t)
      : (P.crown === 'umbrella' ? (1.02 - 0.20 * t) : (0.84 + 0.22 * t));
    const ang = P.angle * shape * rr(0.90, 1.10);
    const sx = Math.sin(ang) * Math.cos(az), sy = Math.cos(ang) + (P.crown === 'umbrella' ? 0.08 : 0.13), sz = Math.sin(ang) * Math.sin(az);
    const sl = Math.hypot(sx, sy, sz);
    const reach = envAt(Math.min(0.95, p.y / TOP + 0.20)) * RMAX / STEP;
    const energy = Math.max(6, Math.round(reach * 1.32 * (P.crown === 'cone' ? (1.14 - 0.30 * t) : 1.04) * rr(0.86, 1.08)));
    tips.push({ node: idx, dx: sx / sl, dy: sy / sl, dz: sz / sl, energy, depth: 1, bough: k + 1, cooldown: 2 });
  }

  const minY = P.crown === 'umbrella' ? 0.45 : (P.crown === 'cone' ? 2.05 : 1.50);
  let guard = 0, head = 0;
  while (head < tips.length && nodes.length < MAX_NODES && guard++ < 7000){
    const tip = tips[head++];
    let n = nodes[tip.node], { dx: tx, dy: ty, dz: tz } = tip;
    let curId = tip.node;   // 关键：每个新节点都接在上一步节点之后，形成连续枝链
    for (let s = 0; s < tip.energy && nodes.length < MAX_NODES; s++){
      const useField = tip.depth >= 2;
      C0[0] = tx; C0[1] = ty; C0[2] = tz;
      let nCand = 1;
      if (useField){
        const a = P.angle * rr(0.55, 1.02), roll = rnd() * 6.283;
        rotateDir(tx, ty, tz, a, roll, C1); nCand = 2;
        if (tip.depth < 4){ rotateDir(tx, ty, tz, a, roll + Math.PI * 0.85, C2); nCand = 3; }
      }
      const rHoriz = Math.hypot(n.x, n.z);
      const rx = rHoriz > 0.3 ? n.x / rHoriz : 0, rz = rHoriz > 0.3 ? n.z / rHoriz : 0;
      let best = C0, bestScore = -1e9, bestEnv = 0, bestAbove = 0;
      for (let q = 0; q < nCand; q++){
        const c = q === 0 ? C0 : (q === 1 ? C1 : C2);
        const nx = n.x + c[0] * STEP, ny = n.y + c[1] * STEP, nz = n.z + c[2] * STEP;
        const outward = rHoriz > 0.3 ? (c[0] * rx + c[2] * rz) : 1;
        const polarity = outward < -0.25 ? -5.0 : outward * 0.35;
        const env = envAt(ny / TOP) - Math.hypot(nx, nz) / RMAX;
        const open = useField ? -sampleOcc(nx, ny, nz) * 0.035 : 0;
        const abv = useField ? aboveOcc(nx, ny, nz) : 0;
        const align = c[0] * tx + c[1] * ty + c[2] * tz;
        const score = env * 3.2 + open - abv * 0.006 + align * 1.15 + polarity
                    - c[1] * P.gravity + rr(-P.gnarl, P.gnarl) * 0.20;
        if (score > bestScore){ bestScore = score; best = c; bestEnv = env; bestAbove = abv; }
      }
      let cx = best[0], cy = best[1], cz = best[2];
      const cl = Math.hypot(cx, cy, cz) || 1; cx /= cl; cy /= cl; cz /= cl;
      const nx = n.x + cx * STEP, ny = n.y + cy * STEP, nz = n.z + cz * STEP;
      if (ny < minY || ny > TOP * 0.97) break;
      const id = add(nx, ny, nz, curId, tip.depth, tip.bough);
      curId = id;
      markOcc(nx, ny, nz, tip.depth <= 1 ? 2 : 1);
      n = nodes[id]; tx = cx; ty = cy; tz = cz;
      if (tip.cooldown > 0) tip.cooldown--;

      // 锚点池：2 级枝隔步取样，3 级以上每步取样；一级主枝仅在外围补少量锚点以遮盖光秃大枝
      const anchorStep = tip.depth >= 2
        ? (tip.depth >= 3 || (s % 2 === 1) || s === tip.energy - 1)
        : ((tip.bough > 0 && s >= 1 && Math.hypot(nx, nz) > 1.9 && s % 2 === 0) || (tip.bough === 0 && s >= 2 && s % 2 === 0));
      if (P.clumpTarget > 0 && anchorStep){
        anchors.push({ pos: [nx, ny, nz], dir: [cx, cy, cz], nodeId: id,
                       boughId: tip.bough, depth: tip.depth, isTip: s === tip.energy - 1 });
      }
      if (useField && (bestAbove > (P.dead >= 1 ? 120 : 82) || bestEnv < (P.dead >= 1 ? -0.85 : -0.55))){
        if (rnd() < P.dead) n.dead = true;
        break;
      }
      const mustBranch = !tip.hasChild && tip.depth <= 2 && (tip.energy - s <= 2);
      if (tip.cooldown === 0 && tip.depth < 6 && s < tip.energy - 1 && nodes.length < MAX_NODES && (rnd() < P.pBranch || mustBranch)){
        rotateDir(tx, ty, tz, P.angle * rr(0.75, 1.25), rnd() * 6.283, B);
        tips.push({ node: id, dx: B[0], dy: B[1], dz: B[2],
                    energy: Math.max(3, Math.round(tip.energy * (0.86 - tip.depth * 0.04))),
                    depth: tip.depth + 1, bough: tip.bough, cooldown: 2 + (rnd() < 0.5 ? 1 : 0), hasChild: false });
        tip.hasChild = true;
        tip.cooldown = 2 + Math.floor(rnd() * 2);
        tip.energy = Math.max(1, tip.energy - 1);
      }
    }
  }

  let maxY = P.trunkH + 1;
  for (const nd of nodes) if (nd.y > maxY) maxY = nd.y;
  for (const a of anchors){
    const [ax, ay, az] = a.pos;
    const envR = Math.max(0.45, envAt(ay / TOP) * RMAX);
    const rNorm = Math.min(1.0, Math.hypot(ax, az) / envR);
    const hTop = clamp((ay - P.trunkH) / Math.max(1.5, maxY - P.trunkH), 0, 1);
    const sunAccess = Math.exp(-0.040 * aboveOcc(ax, ay, az));
    a.exposure = clamp(0.56 * Math.max(rNorm, Math.pow(hTop, 1.32)) + 0.44 * sunAccess + (a.isTip ? 0.08 : 0), 0, 1);
  }
  return { nodes, anchors };
}

/* ============ 8. 叶团筛选：配额 + 解耦泊松盘（ρ_pack）+ 逐轮松弛 ============ */
export function buildClumps(anchors: Anchor[]): Clump[] {
  if (P.clumpTarget <= 0 || P.clumpScale <= 0) return [];
  const target = Math.max(1, Math.round(P.clumpTarget));
  const cut = P.exposureCut;
  const pack = clamp(P.pack, 0, 1);
  const flat = clamp(P.flat, 0.30, 1.0);
  if (!anchors.length) return [];

  // 候选优先级：外露枝梢优先，夹杂轻微抖动
  const pool = anchors.map(a => ({
    a, jitter: rr(-0.05, 0.05),
    prio: a.exposure + (a.depth >= 3 ? 0.05 : 0) + (a.isTip ? 0.035 : 0)
  })).sort((u, v) => (v.prio + v.jitter) - (u.prio + u.jitter)).map(o => o.a);

  // 按一级大枝空间跨度分配软配额，均衡各枝又不让单枝霸占
  const spanMap = new Map();
  for (const a of pool){
    const s = spanMap.get(a.boughId);
    if (!s) spanMap.set(a.boughId, { minx: a.pos[0], maxx: a.pos[0], miny: a.pos[1], maxy: a.pos[1], minz: a.pos[2], maxz: a.pos[2] });
    else {
      s.minx = Math.min(s.minx, a.pos[0]); s.maxx = Math.max(s.maxx, a.pos[0]);
      s.miny = Math.min(s.miny, a.pos[1]); s.maxy = Math.max(s.maxy, a.pos[1]);
      s.minz = Math.min(s.minz, a.pos[2]); s.maxz = Math.max(s.maxz, a.pos[2]);
    }
  }
  let spanSum = 0; const spanOf = new Map();
  for (const [bid, s] of spanMap){
    const sp = Math.hypot(s.maxx - s.minx, s.maxy - s.miny, s.maxz - s.minz) + 0.6;
    spanOf.set(bid, sp); spanSum += sp;
  }
  const quota = new Map();
  for (const [bid, sp] of spanOf) quota.set(bid, Math.max(3, Math.ceil(target * sp / spanSum * 1.12)));
  const used = new Map();

  // 解耦间距：仅与 ρ_pack 及绝对基准半径有关，与 S_clump 无关
  const baseK = 1.42 - 1.06 * pack;
  const chosen = [];
  for (let pass = 0; pass < 6 && chosen.length < target; pass++){
    const gapK = baseK * Math.pow(0.80, pass);
    const bonus = pass * 2;
    for (const a of pool){
      if (chosen.length >= target) break;
      const u = used.get(a.boughId) || 0;
      if (u >= quota.get(a.boughId) + bonus) continue;
      if (pass === 0 && a.exposure < cut - 0.012) continue;
      if (pass === 1 && a.exposure < cut - 0.10 && rnd() < 0.45) continue;
      const isOuter = a.exposure >= cut + 0.20;
      const rA = isOuter ? 0.52 : 0.82;
      let ok = true;
      for (const c of chosen){
        const dx = c.anchorPos[0] - a.pos[0], dy = c.anchorPos[1] - a.pos[1], dz = c.anchorPos[2] - a.pos[2];
        const gap = (rA + c.rA) * gapK * (c.boughId === a.boughId ? 0.84 : 1.0);
        if (dx * dx + dy * dy + dz * dz < gap * gap){ ok = false; break; }
      }
      if (ok){ used.set(a.boughId, u + 1); chosen.push({ ...a, anchorPos: a.pos.slice(), rA, isOuter }); }
    }
  }

  const clumps = chosen.map((a, i): Clump => {
    const base = (a.isOuter ? rr(0.95, 1.22) : rr(0.70, 0.90)) * P.clumpScale;
    const rad = base * 0.90;
    const center = a.pos.slice();
    if (P.crown === 'umbrella') center[1] -= rad * 0.20;
    else center[1] += rad * 0.08;
    return {
      id: i, boughId: a.boughId, anchorNode: a.nodeId, anchorPos: a.anchorPos,
      center, dir: a.dir, depth: a.depth, isOuter: a.isOuter, exposure: a.exposure, rA: a.rA,
      radius: rad,
      scale: [rad * 1.22, rad * (0.42 + 0.60 * flat), rad * 1.22],
      flex: Math.pow(clamp(a.pos[1] / 9.5, 0, 1), 1.35) * (0.35 + 0.65 * Math.min(1, a.depth / 6)),
      hueShift: rr(-1, 1) * P.hueVar,
      twigPaths: [], cards: []
    };
  });

  // 轻度软推斥 + 硬拴绳（<= 0.34 r），重叠系数随 ρ_pack 放宽
  const repK = 1.16 - 0.52 * pack;
  for (let iter = 0; iter < 3; iter++){
    for (let i = 0; i < clumps.length; i++){
      const A = clumps[i];
      for (let j = i + 1; j < clumps.length; j++){
        const B = clumps[j];
        let dx = B.center[0] - A.center[0], dy = B.center[1] - A.center[1], dz = B.center[2] - A.center[2];
        const dist = Math.hypot(dx, dy, dz) || 1e-4;
        const targetD = (A.radius + B.radius) * repK * (A.boughId === B.boughId ? 0.74 : 1.0);
        if (dist >= targetD) continue;
        const push = (targetD - dist) * 0.15 / dist;
        dx *= push; dy *= push; dz *= push;
        A.center[0] -= dx; A.center[1] -= dy; A.center[2] -= dz;
        B.center[0] += dx; B.center[1] += dy; B.center[2] += dz;
      }
      const maxD = A.radius * 0.34;
      const ox = A.center[0] - A.anchorPos[0], oy = A.center[1] - A.anchorPos[1], oz = A.center[2] - A.anchorPos[2];
      const od = Math.hypot(ox, oy, oz);
      if (od > maxD){
        const k = maxD / od;
        A.center[0] = A.anchorPos[0] + ox * k; A.center[1] = A.anchorPos[1] + oy * k; A.center[2] = A.anchorPos[2] + oz * k;
      }
    }
  }
  // 团间环境遮蔽 O(N²)
  for (let i = 0; i < clumps.length; i++){
    const A = clumps[i];
    let shade = 0;
    for (let j = 0; j < clumps.length; j++){
      if (i === j) continue;
      const B = clumps[j], dy = B.center[1] - A.center[1];
      if (dy < -0.25 * A.radius) continue;
      const d = Math.hypot(B.center[0] - A.center[0], dy, B.center[2] - A.center[2]);
      const reach = A.radius + B.radius;
      if (d < reach) shade += (1 - d / reach) * (0.45 + 0.55 * Math.max(0, dy / reach));
    }
    A.interAO = clamp((1 - 0.30 * shade) * (0.72 + 0.28 * A.exposure), 0.34, 1.0);
  }
  return clumps as unknown as Clump[];
}
