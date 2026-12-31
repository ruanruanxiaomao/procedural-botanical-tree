// @ts-nocheck — procedural atlas painter originally extracted from the v14 showcase.
import * as THREE from "three";
import { clamp, smooth, mulberry32 } from "@botanical-tree/core";
import { getMaxAniso } from "./aniso.js";

const trr = (() => { const r = mulberry32(0xC0FFEE); return (a: number, b: number) => a + (b - a) * r(); })();

/* ============ 3. 1024² 四象限叶枝图集：Albedo(溢色) / 切线法线 / 高度-厚度 ============ */
function sobelNormal(heightCanvas, strength){
  const W = heightCanvas.width, H = heightCanvas.height;
  const h = heightCanvas.getContext('2d').getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  const lum = (x, y) => h[((clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)) * 4)] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
    const dx = (lum(x+1,y-1)+2*lum(x+1,y)+lum(x+1,y+1)) - (lum(x-1,y-1)+2*lum(x-1,y)+lum(x-1,y+1));
    const dy = (lum(x-1,y+1)+2*lum(x,y+1)+lum(x+1,y+1)) - (lum(x-1,y-1)+2*lum(x,y-1)+lum(x+1,y-1));
    let nx = -dx * strength, ny = dy * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz), i = (y * W + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i+1] = (ny / l * 0.5 + 0.5) * 255;
    d[i+2] = (nz / l * 0.5 + 0.5) * 255; d[i+3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = getMaxAniso();
  return tex;
}

// 叶图集打包数据（RGBA 单贴图）：R,G = 切线空间法线 xy（画布 y 向下、v 向上，绿色通道取 +dy），
// B = 厚度/高度（SSS 透射与叶脉粗细），A = 微粗糙度基准（高层嫩叶更滑，底层暗叶更粗）
function buildLeafData(hc, S){
  const hd = hc.getContext('2d').getImageData(0, 0, S, S).data;
  const out = new Uint8Array(S * S * 4);
  const H = (x, y) => hd[(clamp(y, 0, S - 1) * S + clamp(x, 0, S - 1)) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){
    const hC = H(x, y);
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * 1.25, ny = dy * 1.25, nz = 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    const micro = ((Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0) / 4294967296 - 0.5;
    const r0 = clamp(0.92 - 0.55 * smooth(0.20, 0.82, hC) + micro * 0.10, 0.30, 0.97);
    const i = (y * S + x) * 4;
    out[i] = (nx / l * 0.5 + 0.5) * 255;
    out[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    out[i + 2] = hC * 255;
    out[i + 3] = r0 * 255;
  }
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = getMaxAniso();
  tex.needsUpdate = true;
  return tex;
}

// RGB 溢色（边缘外扩）：把不透明叶缘的叶绿颜色向透明区做 4 像素形态学外扩，彻底消除 mip / 双线性过滤的黑边
export function dilateAlbedo(g: CanvasRenderingContext2D, S: number, passes: number){
  const img = g.getImageData(0, 0, S, S), d = img.data;
  const N = S * S;
  const rgb = new Uint8Array(N * 3), filled = new Uint8Array(N);
  for (let i = 0; i < N; i++){
    if (d[i * 4 + 3] > 24){
      filled[i] = 1; rgb[i * 3] = d[i * 4]; rgb[i * 3 + 1] = d[i * 4 + 1]; rgb[i * 3 + 2] = d[i * 4 + 2];
    }
  }
  const addR = new Float32Array(N), addG = new Float32Array(N), addB = new Float32Array(N), addCnt = new Uint8Array(N);
  const offs = [-S - 1, -S, -S + 1, -1, 1, S - 1, S, S + 1];
  for (let pass = 0; pass < passes; pass++){
    for (let y = 1; y < S - 1; y++){
      const row = y * S;
      for (let x = 1; x < S - 1; x++){
        const i = row + x;
        if (filled[i]) continue;
        let r = 0, gg = 0, b = 0, c = 0;
        for (let k = 0; k < 8; k++){
          const j = i + offs[k];
          if (filled[j]){ r += rgb[j * 3]; gg += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; c++; }
        }
        if (c){ addR[i] = r / c; addG[i] = gg / c; addB[i] = b / c; addCnt[i] = 1; }
      }
    }
    for (let i = 0; i < N; i++){
      if (addCnt[i]){
        rgb[i * 3] = addR[i]; rgb[i * 3 + 1] = addG[i]; rgb[i * 3 + 2] = addB[i];
        filled[i] = 1; addCnt[i] = 0;
      }
    }
  }
  for (let i = 0; i < N; i++){
    if (filled[i]){ d[i * 4] = rgb[i * 3]; d[i * 4 + 1] = rgb[i * 3 + 1]; d[i * 4 + 2] = rgb[i * 3 + 2]; }
  }
  return img;
}

// 图集象限约定（与着色器 uv*0.5 + (mod(a,2), floor(a/2))*0.5 严格对应）：
//   Q0 = 暗核密叶丛（团心填实）  Q1 = 左偏生枝梢  Q2 = 右偏生枝梢  Q3 = 轻盈嫩芽梢
export function makeLeafAtlas(kind: string){
  const S = 1024, Q = S / 2;
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  const hc = document.createElement('canvas'); hc.width = hc.height = S; const h = hc.getContext('2d');
  g.clearRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);   // 中性高度基准（兼作厚度 / SSS 通道）

  const PAL = {
    oak: {
      dark:  ['#33472a', '#4b6339', '#5f7b45'],
      mid:   ['#64824a', '#88a65e', '#a6c178'],
      young: ['#93b562', '#b7d284', '#d2e4a6']
    },
    pine: {
      dark:  ['#2b3f23', '#40582f', '#57733d'],
      mid:   ['#415c37', '#5e8047', '#7fa055'],
      young: ['#5c7e44', '#7a9951', '#96b363']
    },
    willow: {
      dark:  ['#526a3c', '#6f894e', '#8ea563'],
      mid:   ['#8da75e', '#b3cb7c', '#d0e19c'],
      young: ['#b4ce7c', '#d0e19e', '#e6f0c2']
    }
  };
  const SHAPE = kind === 'oak' ? 'oak' : (kind === 'willow' ? 'willow' : 'ovate');

  function leafPath(ctx, L, W, shape){
    ctx.beginPath();
    if (shape === 'oak'){
      const steps = 26;
      for (let i = 0; i <= steps; i++){
        const u = i / steps, y = -L * u;
        const lobe = 1 + 0.24 * Math.cos(u * Math.PI * 7.5) * Math.sin(u * Math.PI) + 0.05 * Math.sin(u * Math.PI * 43.0 + 0.6) * Math.sin(u * Math.PI);
        const w = W * Math.sin(Math.pow(u, 0.70) * Math.PI) * lobe;
        if (i === 0) ctx.moveTo(0, 0); else ctx.lineTo(w, y);
      }
      for (let i = steps; i >= 0; i--){
        const u = i / steps, y = -L * u;
        const lobe = 1 + 0.24 * Math.cos(u * Math.PI * 7.5) * Math.sin(u * Math.PI) + 0.05 * Math.sin(u * Math.PI * 43.0 + 0.6) * Math.sin(u * Math.PI);
        const w = W * Math.sin(Math.pow(u, 0.70) * Math.PI) * lobe;
        ctx.lineTo(-w, y);
      }
    } else if (shape === 'willow'){
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(W * 0.72, -L * 0.24, W * 0.64, -L * 0.74, 0, -L);
      ctx.bezierCurveTo(-W * 0.64, -L * 0.74, -W * 0.72, -L * 0.24, 0, 0);
    } else {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(W * 0.95, -L * 0.20, W * 0.80, -L * 0.72, 0, -L);
      ctx.bezierCurveTo(-W * 0.80, -L * 0.72, -W * 0.95, -L * 0.20, 0, 0);
    }
    ctx.closePath();
  }

  // 单张叶卡：反照率（渐变 + 叶绿素斑驳 + 叶基遮蔽 + 叶脉 + 微焦斑）与同步高度/厚度
  function drawLeafCard(L, W, shade, layerH, veinAlpha, micro){
    const pal = PAL[kind][shade];
    // ---------- Albedo ----------
    leafPath(g, L, W, SHAPE);
    const grd = g.createLinearGradient(0, 0, 0, -L);
    grd.addColorStop(0, pal[0]); grd.addColorStop(0.52, pal[1]); grd.addColorStop(1, pal[2]);
    g.fillStyle = grd; g.fill();
    g.strokeStyle = 'rgba(22,34,16,0.20)'; g.lineWidth = Math.max(1, L * 0.013); g.stroke();
    g.save(); g.clip();
    // 叶绿素不均的斑驳云斑
    const blot = shade === 'dark' ? ['rgba(14,28,10,0.36)', 'rgba(98,126,66,0.22)']
      : shade === 'young' ? ['rgba(196,220,120,0.30)', 'rgba(240,250,204,0.24)']
      : ['rgba(50,82,30,0.26)', 'rgba(190,214,116,0.22)'];
    for (let i = 0; i < 4; i++){
      const bx = trr(-W * 0.62, W * 0.62), by = -L * trr(0.12, 0.90), br = L * trr(0.10, 0.25);
      const rg = g.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, blot[i % 2]); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    // 叶基暗部遮蔽
    const bg = g.createLinearGradient(0, 0, 0, -L * 0.36);
    bg.addColorStop(0, 'rgba(8,18,6,0.46)'); bg.addColorStop(1, 'rgba(8,18,6,0)');
    g.fillStyle = bg; g.fillRect(-W * 1.15, -L * 0.38, W * 2.3, L * 0.42);
    // 叶脉
    if (SHAPE === 'oak'){
      g.beginPath(); g.moveTo(0, -L * 0.02); g.lineTo(0, -L * 0.93);
      g.strokeStyle = `rgba(196,214,128,${veinAlpha * 0.95})`; g.lineWidth = Math.max(1, L * 0.027); g.lineCap = 'round'; g.stroke();
      for (let v = 1; v <= 4; v++){
        const vu = v * 0.18, vw = W * 0.56 * Math.sin(vu * Math.PI);
        g.beginPath(); g.moveTo(0, -L * vu); g.lineTo(vw, -L * (vu + 0.10));
        g.moveTo(0, -L * vu); g.lineTo(-vw, -L * (vu + 0.10));
        g.lineWidth = Math.max(0.8, L * 0.011); g.strokeStyle = `rgba(188,208,122,${veinAlpha * 0.60})`; g.stroke();
      }
    } else {
      g.beginPath(); g.moveTo(0, -L * 0.02); g.lineTo(0, -L * 0.92);
      g.strokeStyle = `rgba(206,222,142,${veinAlpha})`; g.lineWidth = Math.max(1, L * 0.022); g.lineCap = 'round'; g.stroke();
    }
    // 轻微虫斑 / 焦斑
    if (micro){
      for (let i = 0; i < 2; i++){
        const sx = trr(-W * 0.62, W * 0.62), sy = -L * trr(0.25, 0.88);
        g.beginPath(); g.ellipse(sx, sy, L * trr(0.012, 0.026), L * trr(0.009, 0.020), trr(0, 3.14), 0, 6.283);
        g.fillStyle = 'rgba(74,46,22,0.30)'; g.fill();
      }
    }
    g.restore();
    // ---------- Height / Thickness ----------
    leafPath(h, L, W, SHAPE);
    h.fillStyle = layerH; h.fill();
    h.strokeStyle = 'rgba(0,0,0,0.30)'; h.lineWidth = Math.max(1.2, L * 0.016); h.stroke();
    h.save(); h.clip();
    // 叶面微卷：中心鼓、边缘收，Sobel 后形成卷曲叶缘法线
    const hg = h.createRadialGradient(0, -L * 0.45, L * 0.05, 0, -L * 0.45, L * 0.64);
    hg.addColorStop(0, 'rgba(255,255,255,0.42)');
    hg.addColorStop(0.55, 'rgba(255,255,255,0.08)');
    hg.addColorStop(1, 'rgba(0,0,0,0.36)');
    h.fillStyle = hg; h.fillRect(-W * 1.2, -L * 1.05, W * 2.4, L * 1.15);
    // 主脉隆起
    h.beginPath(); h.moveTo(0, -L * 0.02); h.lineTo(0, -L * 0.93);
    h.strokeStyle = 'rgba(255,255,255,0.58)'; h.lineWidth = Math.max(1.2, L * 0.030); h.lineCap = 'round'; h.stroke();
    if (SHAPE === 'oak'){
      for (let v = 1; v <= 4; v++){
        const vu = v * 0.18, vw = W * 0.54 * Math.sin(vu * Math.PI);
        h.beginPath(); h.moveTo(0, -L * vu); h.lineTo(vw, -L * (vu + 0.10));
        h.moveTo(0, -L * vu); h.lineTo(-vw, -L * (vu + 0.10));
        h.lineWidth = Math.max(1, L * 0.016); h.strokeStyle = 'rgba(255,255,255,0.32)'; h.stroke();
      }
    }
    h.restore();
  }

  function drawStem(sx, sy, cx, cy, ex, ey, w, young){
    const cols = young ? ['#7b6a4e', '#5a5a5a'] : ['#54412c', '#363636'];
    for (const [ctx, col] of [[g, cols[0]], [h, cols[1]]]){
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.strokeStyle = col; ctx.stroke();
    }
  }
  const qpt = (u, s) => {
    const m = 1 - u;
    return [m*m*s[0] + 2*m*u*s[2] + u*u*s[4], m*m*s[1] + 2*m*u*s[3] + u*u*s[5]];
  };
  // 让叶片完全落在象限内，避免在边界被硬切
  function fitLeaf(px, py, ang, L){
    for (const k of [1, -1]){
      const a = ang * k;
      const tx = px - Math.sin(a) * L * 0.92, ty = py - Math.cos(a) * L * 0.92;
      if (tx > 12 && tx < Q - 12 && ty > 12 && ty < Q - 6) return { ang: a, L };
    }
    for (const k of [1, -1]){
      const a = ang * k;
      const tx = px - Math.sin(a) * L * 0.68, ty = py - Math.cos(a) * L * 0.68;
      if (tx > 10 && tx < Q - 10 && ty > 10 && ty < Q - 5) return { ang: a, L: L * 0.72 };
    }
    return { ang, L: L * 0.55 };
  }
  function placeLeaf(px, py, ang, L, W, shade, layerH, vein, micro, alpha){
    const f = fitLeaf(px, py, ang, L);
    const Lf = f.L, Wf = W * (Lf / L);
    g.save(); h.save(); g.globalAlpha = alpha; h.globalAlpha = alpha;
    g.translate(px, py); h.translate(px, py); g.rotate(f.ang); h.rotate(f.ang);
    drawLeafCard(Lf, Wf, shade, layerH, vein, micro);
    g.restore(); h.restore(); g.globalAlpha = 1; h.globalAlpha = 1;
  }
  function scatterLeaves(stem, count, o){
    for (let i = 0; i < count; i++){
      const u = clamp(o.u0 + (o.u1 - o.u0) * ((i + 0.5) / count) + trr(-0.035, 0.035), 0.06, 0.995);
      const [px, py] = qpt(u, stem);
      const side = i % 2 === 0 ? 1 : -1;
      const ang = (o.sideBias || 0) + side * trr(o.angMin ?? 0.42, o.angMax ?? 1.02) + trr(-0.2, 0.2);
      const L = Q * trr(o.lenMin, o.lenMax);
      const W = L * trr(o.wMin ?? 0.42, o.wMax ?? 0.56);
      placeLeaf(px, py, ang, L, W, o.shade, o.layerH, o.vein ?? 0.42, o.micro ?? true, o.alpha ?? 1);
    }
  }

  /* ---------- 阔叶橡树：四象限功能异构 ---------- */
  function drawBroadleaf(k){
    const isCore = k === 0, isLeft = k === 1, isRight = k === 2, isTip = k === 3;
    const bias = isLeft ? -0.055 : isRight ? 0.055 : 0;
    const rootX = Q * 0.5, rootY = Q * 0.992;
    const twigs = [
      [rootX, rootY, Q * (0.50 + bias * 0.4 + trr(-0.03, 0.03)), Q * 0.58, Q * (0.50 + bias), Q * 0.13],
      [rootX, Q * 0.80, Q * (isLeft ? 0.28 : 0.33), Q * 0.60, Q * (isLeft ? 0.16 : (isRight ? 0.26 : 0.20)), Q * 0.30],
      [rootX, Q * 0.76, Q * (isRight ? 0.72 : 0.66), Q * 0.58, Q * (isRight ? 0.84 : (isLeft ? 0.74 : 0.80)), Q * 0.34]
    ];
    // 1) 底层暗叶（最低高度层）
    for (let b = 0; b < 3; b++) scatterLeaves(twigs[b], isCore ? 6 : (isTip ? 2 : 4), {
      u0: 0.12, u1: 0.92, lenMin: 0.19, lenMax: 0.28, shade: 'dark', layerH: '#484848', vein: 0.18, micro: false,
      sideBias: (b === 1 ? -0.45 : b === 2 ? 0.45 : 0) + bias * 2, alpha: 0.9 });
    // 2) 木枝
    for (const tw of twigs) drawStem(tw[0], tw[1], tw[2], tw[3], tw[4], tw[5], Q * (isTip ? 0.010 : 0.014));
    // 3) 中层主叶
    const sideBias = isLeft ? -0.42 : isRight ? 0.42 : 0;
    for (let b = 0; b < 3; b++){
      const n = isCore ? 8 : (isTip ? 4 : 7);
      scatterLeaves(twigs[b], n, {
        u0: 0.16, u1: 0.97, lenMin: isCore ? 0.20 : 0.17, lenMax: isCore ? 0.285 : 0.25,
        wMin: 0.44, wMax: 0.56, shade: isCore ? 'dark' : 'mid', layerH: isCore ? '#8e8e8e' : '#9e9e9e', vein: 0.44,
        sideBias: (b === 1 ? -0.4 : b === 2 ? 0.4 : 0) + sideBias });
    }
    if (isCore){
      scatterLeaves(twigs[0], 5, { u0: 0.10, u1: 0.80, lenMin: 0.18, lenMax: 0.25, shade: 'mid', layerH: '#969696', vein: 0.38 });
    }
    // 4) 顶层嫩梢亮叶（最高高度层）
    const nTop = isTip ? 12 : (isCore ? 4 : 7);
    for (let i = 0; i < nTop; i++){
      const tw = twigs[i % 3];
      const u = trr(isTip ? 0.30 : 0.56, 0.99);
      const [px, py] = qpt(u, tw);
      const ang = (i % 2 === 0 ? 1 : -1) * trr(0.25, 0.85) + bias * 1.5 + trr(-0.2, 0.2);
      const L = Q * trr(isTip ? 0.16 : 0.14, isTip ? 0.23 : 0.20);
      placeLeaf(px, py, ang, L, L * trr(0.44, 0.56), 'young', '#d2d2d2', 0.52, true, 1);
    }
  }

  /* ---------- 黑松：二针一束 + 褐色叶鞘基座 ---------- */
  function drawPine(k){
    const isCore = k === 0, isLeft = k === 1, isRight = k === 2, isTip = k === 3;
    const bias = isLeft ? -1 : isRight ? 1 : 0;
    const rootX = Q * 0.50, rootY = Q * 0.992;
    const topX = Q * (0.50 + bias * 0.05), topY = Q * (isTip ? 0.22 : 0.20);
    const main = [rootX, rootY, Q * (0.50 + bias * 0.02), Q * 0.62, topX, topY];
    const hubs = isCore
      ? [[0.50, 0.21], [0.28, 0.37], [0.72, 0.37], [0.31, 0.64], [0.69, 0.64], [0.50, 0.72]]
      : isLeft
        ? [[0.44, 0.21], [0.24, 0.35], [0.36, 0.52], [0.18, 0.64], [0.46, 0.74], [0.60, 0.46]]
        : isRight
          ? [[0.56, 0.21], [0.76, 0.35], [0.64, 0.52], [0.82, 0.64], [0.54, 0.74], [0.40, 0.46]]
          : [[0.50, 0.20], [0.38, 0.40], [0.62, 0.40], [0.44, 0.62]];
    const Hh = hubs.map(([fx, fy]) => [Q * fx, Q * fy]);

    // 一束 = 褐色叶鞘 + 两枚略微分叉的松针
    function fascicleFan(hx, hy, baseAng, spread, pairs, lenMin, lenMax, shade, alpha, layerH, sheathW){
      const cols = PAL[kind][shade];
      for (let f = 0; f < pairs; f++){
        const a = baseAng + (pairs === 1 ? 0 : ((f + 0.5) / pairs - 0.5)) * spread * 2 + trr(-0.06, 0.06);
        const dx = Math.cos(a), dy = Math.sin(a);
        const sl = Q * trr(0.032, 0.048);
        const sxp = hx + dx * sl, syp = hy + dy * sl;
        // 叶鞘基座
        g.globalAlpha = alpha;
        g.beginPath(); g.moveTo(hx, hy); g.lineTo(sxp, syp);
        g.lineCap = 'round'; g.lineWidth = Q * 0.030 * sheathW;
        g.strokeStyle = shade === 'young' ? '#8b6b46' : '#5d4028'; g.stroke();
        h.globalAlpha = alpha;
        h.beginPath(); h.moveTo(hx, hy); h.lineTo(sxp, syp);
        h.lineWidth = Q * 0.030 * sheathW; h.lineCap = 'round'; h.strokeStyle = '#5a5a5a'; h.stroke();
        // 二针一束
        for (const sgn of [-1, 1]){
          const a2 = a + sgn * trr(0.034, 0.072);
          const ddx = Math.cos(a2), ddy = Math.sin(a2);
          let maxT = 1e9;
          if (ddx > 1e-4) maxT = Math.min(maxT, (Q - 20 - sxp) / ddx);
          if (ddx < -1e-4) maxT = Math.min(maxT, (20 - sxp) / ddx);
          if (ddy > 1e-4) maxT = Math.min(maxT, (Q - 18 - syp) / ddy);
          if (ddy < -1e-4) maxT = Math.min(maxT, (18 - syp) / ddy);
          const L = Math.max(14, Math.min(Q * trr(lenMin, lenMax), maxT - 14));
          const ex = sxp + ddx * L, ey = syp + ddy * L;
          const bend = trr(-0.06, 0.06) * L;
          const cxp = (sxp + ex) * 0.5 - ddy * bend, cyp = (syp + ey) * 0.5 + ddx * bend;
          const grd = g.createLinearGradient(sxp, syp, ex, ey);
          grd.addColorStop(0, cols[0]); grd.addColorStop(0.55, cols[1]); grd.addColorStop(1, cols[2]);
          g.globalAlpha = alpha;
          g.beginPath(); g.moveTo(sxp, syp); g.quadraticCurveTo(cxp, cyp, ex, ey);
          g.lineWidth = Q * trr(0.013, 0.020); g.lineCap = 'round'; g.strokeStyle = grd; g.stroke();
          h.globalAlpha = alpha;
          h.beginPath(); h.moveTo(sxp, syp); h.quadraticCurveTo(cxp, cyp, ex, ey);
          h.lineWidth = Q * 0.016; h.lineCap = 'round'; h.strokeStyle = layerH; h.stroke();
        }
      }
      g.globalAlpha = 1; h.globalAlpha = 1;
    }

    // 1) 底层暗针（较少，让针扇之间保留负形空隙，远景才读得出“松针束”而不是实心叶片）
    for (const [hx, hy] of Hh){
      fascicleFan(hx, hy, -Math.PI / 2 + bias * 0.28 + trr(-0.18, 0.18), 1.28, isTip ? 4 : 6, 0.13, 0.23, 'dark', 0.88, '#424242', 1.1);
    }
    // 2) 木茎与鳞片节
    drawStem(...main, Q * (isTip ? 0.012 : 0.020), isTip);
    for (let i = 1; i < Hh.length; i++){
      const [hx, hy] = Hh[i];
      const [sx, sy] = qpt(clamp(0.35 + 0.12 * i, 0.3, 0.86), main);
      drawStem(sx, sy, (sx + hx) * 0.5 + (i % 2 ? -1 : 1) * Q * 0.04, (sy + hy) * 0.5, hx, hy, Q * (isTip ? 0.008 : 0.011), isTip);
    }
    // 3) 主体针束扇
    for (let hi = 0; hi < Hh.length; hi++){
      const [hx, hy] = Hh[hi];
      const pairs = isCore ? 12 : (isTip ? 8 : 10);
      fascicleFan(hx, hy, -Math.PI / 2 + bias * 0.30 + trr(-0.22, 0.22), 1.34, pairs, 0.18, 0.30, isCore ? 'dark' : 'mid', 0.97, isCore ? '#8c8c8c' : '#9c9c9c', 1.0);
      if (!isCore) fascicleFan(hx, hy, -Math.PI / 2 + bias * 0.30 + trr(-0.14, 0.14), 1.08, 4, 0.20, 0.32, 'mid', 0.92, '#a8a8a8', 0.9);
      // 褐色鳞片状叶鞘节
      g.beginPath(); g.arc(hx, hy, Q * 0.023, 0, 6.283); g.fillStyle = isTip ? '#6f5b40' : '#58452d'; g.fill();
      g.beginPath(); g.arc(hx - Q * 0.006, hy - Q * 0.006, Q * 0.012, 0, 6.283); g.fillStyle = 'rgba(146,112,74,0.65)'; g.fill();
      h.beginPath(); h.arc(hx, hy, Q * 0.023, 0, 6.283); h.fillStyle = '#666666'; h.fill();
    }
    // 4) 顶层嫩梢亮针（更高高度层）
    const topN = isTip ? Hh.length : 2;
    for (let hi = 0; hi < topN; hi++){
      const [hx, hy] = Hh[hi];
      fascicleFan(hx + trr(-8, 8), hy + trr(-8, 8), -Math.PI / 2 + bias * 0.32 + trr(-0.2, 0.2), 1.02,
        isTip ? 8 : 6, 0.15, 0.26, 'young', 0.95, '#d0d0d0', 0.9);
    }
  }

  /* ---------- 垂枝樱柳：垂帘细叶 + 侧视扭转叶 + 芽苞高光 ---------- */
  function drawWillow(k){
    const isCore = k === 0, isLeft = k === 1, isRight = k === 2, isTip = k === 3;
    const bias = isLeft ? -1 : isRight ? 1 : 0;
    const rootX = Q * 0.50, rootY = Q * 0.992;
    const crownX = Q * (0.50 + bias * 0.03), crownY = Q * (isTip ? 0.20 : 0.16);
    const main = [rootX, rootY, Q * (0.50 + bias * 0.015), Q * 0.58, crownX, crownY];
    let strands;
    if (isCore) strands = [[0, -0.36, -0.34, 0.74], [0, 0.36, 0.34, 0.74], [0, 0, 0.0, 0.82], [-0.04, -0.20, -0.16, 0.66], [0.04, 0.20, 0.16, 0.66]];
    else if (isLeft) strands = [[0, -0.34, -0.36, 0.76], [-0.06, -0.26, -0.16, 0.82], [0.02, 0.22, 0.12, 0.70], [-0.08, -0.42, -0.40, 0.58], [-0.02, 0.14, 0.26, 0.62]];
    else if (isRight) strands = [[0, 0.34, 0.36, 0.76], [0.06, 0.26, 0.16, 0.82], [-0.02, -0.22, -0.12, 0.70], [0.08, 0.42, 0.40, 0.58], [0.02, -0.14, -0.26, 0.62]];
    else strands = [[0, -0.30, -0.28, 0.68], [0, 0.30, 0.30, 0.70], [0, 0.02, 0.02, 0.78]];
    const rects = strands.map(([o0, pull, endX, endY]) => [
      crownX + Q * o0 * 0.5, crownY + Q * 0.02,
      crownX + Q * (o0 * 0.5 + pull), crownY + Q * 0.10,
      crownX + Q * endX, Q * endY
    ]);
    // 1) 底层暗叶
    for (const s of rects){
      for (let i = 0; i < 8; i++){
        const [px, py] = qpt(clamp(0.18 + 0.80 * ((i + 0.5) / 8), 0, 1), s);
        const ang = Math.PI + (i % 2 ? 1 : -1) * trr(0.20, 0.62);
        const L = Q * trr(0.17, 0.24);
        placeLeaf(px, py, ang, L, L * trr(0.19, 0.25), 'dark', '#464646', 0.20, false, 0.88);
      }
    }
    // 2) 主茎与垂枝
    drawStem(...main, Q * (isTip ? 0.011 : 0.015), isTip);
    for (const s of rects) drawStem(...s, Q * (isTip ? 0.006 : 0.009), isTip);
    // 3) 中层柳叶（部分画成侧视扭转窄条）
    const leafBias = bias * 0.22;
    for (const s of rects){
      const n = isCore ? 13 : (isTip ? 8 : 11);
      for (let i = 0; i < n; i++){
        const u = clamp(0.14 + 0.85 * ((i + 0.5) / n) + trr(-0.03, 0.03), 0, 0.99);
        const [px, py] = qpt(u, s);
        const [qx, qy] = qpt(Math.min(1, u + 0.04), s), [rx, ry] = qpt(Math.max(0, u - 0.04), s);
        const tAng = Math.atan2(qx - rx, -(qy - ry));
        const side = i % 2 === 0 ? 1 : -1;
        const twist = (i % 5 === 2);   // 侧视扭转叶
        const ang = tAng + side * trr(0.26, 0.72) * (twist ? 0.45 : 1.0) + leafBias;
        const L = Q * trr(0.15, 0.215) * (twist ? 1.06 : 1.0);
        const W = L * trr(0.20, 0.26) * (twist ? 0.34 : 1.0);
        placeLeaf(px, py, ang, L, W, isCore ? 'dark' : 'mid', twist ? '#7c7c7c' : (isCore ? '#8e8e8e' : '#9e9e9e'), twist ? 0.30 : 0.46, true, 1);
      }
    }
    // 4) 顶层嫩叶
    const nTop = isTip ? 16 : (isCore ? 6 : 10);
    for (let i = 0; i < nTop; i++){
      const s = rects[i % rects.length];
      const u = trr(0.26, 0.96);
      const [px, py] = qpt(u, s);
      const ang = Math.PI + (i % 2 ? 1 : -1) * trr(0.25, 0.7) + leafBias + trr(-0.15, 0.15);
      const L = Q * trr(0.12, 0.175);
      placeLeaf(px, py, ang, L, L * trr(0.22, 0.28), 'young', '#d4d4d4', 0.5, true, 1);
    }
    // 5) 嫩梢端芽苞高光（淡黄绿 / 极淡粉）
    function bud(x, y, rad, pink){
      const rg = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, rad * 0.1, x, y, rad);
      if (pink){ rg.addColorStop(0, '#fff0ee'); rg.addColorStop(0.55, '#f3cdd4'); rg.addColorStop(1, '#c997a2'); }
      else { rg.addColorStop(0, '#fbfbe4'); rg.addColorStop(0.55, '#d9e6a4'); rg.addColorStop(1, '#9cb26a'); }
      g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fillStyle = rg; g.fill();
      h.beginPath(); h.arc(x, y, rad, 0, 6.283); h.fillStyle = '#e2e2e2'; h.fill();
    }
    if (isTip){
      for (let i = 0; i < 12; i++){
        const s = rects[i % rects.length];
        const [px, py] = qpt(trr(0.18, 0.92), s);
        bud(px + trr(-9, 9), py + trr(-9, 9), Q * trr(0.016, 0.026), i % 3 === 0);
      }
    } else if (k === 2 || isCore){
      for (let i = 0; i < 5; i++){
        const s = rects[i % rects.length];
        const [px, py] = qpt(trr(0.35, 0.92), s);
        bud(px + trr(-8, 8), py + trr(-8, 8), Q * trr(0.013, 0.020), i % 2 === 0);
      }
    }
  }

  for (let k = 0; k < 4; k++){
    // 画布坐标与 WebGL UV 对齐：k=0,1 在底排（v 0~0.5），k=2,3 在顶排
    const ox = (k % 2) * Q, oy = (1 - Math.floor(k / 2)) * Q;
    g.save(); h.save(); g.translate(ox, oy); h.translate(ox, oy);
    g.beginPath(); g.rect(1, 1, Q - 2, Q - 2); g.clip();
    h.beginPath(); h.rect(1, 1, Q - 2, Q - 2); h.clip();
    if (kind === 'pine') drawPine(k);
    else if (kind === 'willow') drawWillow(k);
    else drawBroadleaf(k);
    g.restore(); h.restore();
  }

  // ---------- 通道打包：只需 2 张贴图 ----------
  // ① Albedo(DataTexture, sRGB)：RGB 含 4px 边缘溢色，A = 裁剪透明度
  const img = dilateAlbedo(g, S, 4);
  const atlas = new THREE.DataTexture(new Uint8Array(img.data.buffer), S, S, THREE.RGBAFormat);
  atlas.flipY = true;
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = getMaxAniso();
  atlas.needsUpdate = true;
  // ② LeafData(DataTexture, 线性)：RG 法线 xy · B 厚度 · A 微粗糙度
  const data = buildLeafData(hc, S);
  return { atlas, data };
}
// 程序化叶图集按需懒加载（避免无谓占用显存/启动时间）；若已载入实拍叶图集（photoLeaf）则优先使用
const procLeafCache = {};
export function getProceduralLeaf(kind: string): { atlas: THREE.DataTexture; data: THREE.DataTexture } { if (!procLeafCache[kind]) procLeafCache[kind] = makeLeafAtlas(kind); return procLeafCache[kind]; }