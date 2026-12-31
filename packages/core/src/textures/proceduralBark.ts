import { clamp, smooth } from "../math.js";

export type BarkKind = "oak" | "pine" | "willow";
export interface BarkBuffers { albedo: Uint8Array; data: Uint8Array; height: Float32Array; size: number; }

/**
 * Procedural 512² bark generated from layered value noise + Voronoi plates.
 * albedo: RGB + roughness(A); data: RG tangent normal, B cavity AO, A height.
 * Pure CPU — usable in workers/tests and as the zero-asset fallback for the photo pipeline.
 */
export function buildBarkBuffers(kind: BarkKind): BarkBuffers {
  const S = 512, N = S * S;
  const alb = new Uint8Array(N * 4), data = new Uint8Array(N * 4);
  const H = new Float32Array(N), AO0 = new Float32Array(N);

  const hash2 = (x, y) => {
    let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const pnoise = (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = hash2(x0, y0), b = hash2(x1, y0), c = hash2(x0, y1), d = hash2(x1, y1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  const pfbm = (x, y, px, py, oct) => {
    let s = 0, amp = 0.5, tot = 0, fx = x, fy = y, fpx = px, fpy = py;
    for (let o = 0; o < oct; o++){
      s += amp * pnoise(fx, fy, fpx, fpy); tot += amp;
      amp *= 0.5; fx *= 2; fy *= 2; fpx *= 2; fpy *= 2;
    }
    return s / tot;
  };
  const voronoi = (u, v, cx, cy, jitter) => {
    const gx = u * cx, gy = v * cy;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    let f1 = 9, f2 = 9, ch = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++){
      const cx0 = ix + ox, cy0 = iy + oy;
      const wx = ((cx0 % cx) + cx) % cx, wy = ((cy0 % cy) + cy) % cy;
      const h1 = hash2(wx * 7 + 13, wy * 11 + 5), h2 = hash2(wx * 17 + 3, wy * 5 + 29);
      const fx = cx0 + 0.5 + (h1 - 0.5) * jitter, fy = cy0 + 0.5 + (h2 - 0.5) * jitter;
      const dd = Math.hypot(gx - fx, gy - fy);
      if (dd < f1){ f2 = f1; f1 = dd; ch = hash2(wx * 23 + 7, wy * 31 + 17); }
      else if (dd < f2){ f2 = dd; }
    }
    return [f1, f2, ch];
  };
  const wrap01 = t => ((t % 1) + 1) % 1;

  // ---- 一次性烘焙三尺度高度场 + 反照率 + 粗糙度 ----
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){
    const u = x / S, v = y / S, i = y * S + x, o = i * 4;
    let r, g, b, hVal, ao, rough;

    if (kind === 'oak'){
      // 宏观：域扭曲 + 纵向拉伸 Voronoi 裂板
      const wx = (pfbm(u * 4, v * 4, 4, 4, 3) - 0.5) * 0.22;
      const wy = (pfbm(u * 4 + 7.3, v * 4 + 2.1, 4, 4, 3) - 0.5) * 0.09;
      const wu = wrap01(u + wx), wv = wrap01(v + wy);
      const [f1, f2, ch] = voronoi(wu, wv, 9, 3, 0.92);
      const fine = pfbm(u * 36, v * 14, 36, 14, 3);           // 中观粗纤维
      const fib = pfbm(u * 76 + fine * 2.0, v * 9, 76, 9, 2); // 微观纵向纤维脊
      const micro = pnoise(u * 120, v * 44, 120, 44);
      const edgeW = 0.050 + 0.085 * fine;
      const plate = smooth(0.012, edgeW, f2 - f1);
      const crack = 1 - plate;
      // 中观：高度场阶梯化削坡 + 低幅横向干裂
      const hsRaw = plate * (0.46 + 0.34 * (fine - 0.5) + 0.26 * (fib - 0.5) + 0.14 * (ch - 0.5));
      const st = Math.max(0, hsRaw) * 5.0, fl = Math.floor(st);
      const terrace = (fl + smooth(0.10, 0.90, st - fl)) / 5.0;
      const hCrack = smooth(0.70, 0.84, pnoise(wu * 9, wv * 26, 9, 26)) * 0.30;
      const hs = Math.max(0, hsRaw * 0.55 + terrace * 0.45 - hCrack * plate * 0.45);
      hVal = clamp(0.10 + hs * 0.78 + (micro - 0.5) * 0.04, 0, 1);
      const top = plate * (0.36 + 0.34 * fine + 0.30 * fib);
      r = 96 + 64 * top + 20 * (ch - 0.5) + 10 * (micro - 0.5) - crack * 30 - hCrack * 16;
      g = 73 + 44 * top + 12 * (ch - 0.5) + 8 * (micro - 0.5) - crack * 22 - hCrack * 11;
      b = 52 + 27 * top + 7 * (ch - 0.5) - crack * 15 - hCrack * 7;
      // 脊背微包浆（Edge Wear）：凸脊高点略提亮去饱和
      const worn = clamp(smooth(0.58, 0.92, fib) * 0.26 + smooth(0.72, 0.95, hs) * 0.14, 0, 0.36) * plate;
      r = r * (1 - worn) + 134 * worn; g = g * (1 - worn) + 122 * worn; b = b * (1 - worn) + 104 * worn;
      r -= crack * 10; g -= crack * 4; b -= crack * 6;
      ao = clamp((0.34 + 0.66 * plate + 0.10 * (fib - 0.5) - hCrack * 0.22), 0, 1) * (0.86 + 0.14 * fine);
      rough = clamp(0.95 - 0.15 * plate - 0.07 * fib - 0.04 * hCrack, 0.7, 0.97);
    } else if (kind === 'pine'){
      // 黑松：龟裂鳞片皮 —— 圆顶鳞片 + 2 级阶梯削坡，裂缘暗灰、鳞心红褐
      const wx = (pfbm(u * 5, v * 5, 5, 5, 2) - 0.5) * 0.10;
      const wy = (pfbm(u * 5 + 3.3, v * 5 + 8.1, 5, 5, 2) - 0.5) * 0.10;
      const wu = wrap01(u + wx), wv = wrap01(v + wy);
      const [f1, f2, ch] = voronoi(wu, wv, 7, 8, 0.78);
      const fine = pfbm(u * 34, v * 34, 34, 34, 3);
      const fib = pfbm(u * 64, v * 20, 64, 20, 2);
      const micro = pnoise(u * 72, v * 72, 72, 72);
      const edgeW = 0.060 + 0.075 * fine;
      const plate = smooth(0.015, edgeW, f2 - f1);
      const dome = Math.pow(1 - smooth(0.08, 0.62, f1), 0.85);
      // 中观阶梯：把圆顶鳞片切成 2~3 级台阶
      const hs0 = plate * (0.14 + 0.68 * dome + 0.10 * fib);
      const st = hs0 * 4.0, fl = Math.floor(st);
      const terr = (fl + smooth(0.12, 0.88, st - fl)) / 4.0;
      hVal = clamp(0.10 + (hs0 * 0.42 + terr * 0.58) + 0.06 * (fine - 0.5) + 0.03 * micro, 0, 1);
      const cw = 0.28 + 0.72 * dome;
      r = 70 + 64 * cw + 24 * (ch - 0.5) + 14 * (fine - 0.5) + 8 * (fib - 0.5) - (1 - plate) * 18;
      g = 54 + 42 * cw + 12 * (ch - 0.5) + 9 * (fine - 0.5) - (1 - plate) * 13;
      b = 42 + 24 * cw + 6 * (ch - 0.5) - (1 - plate) * 8;
      const rim = smooth(0.14, 0.32, f1) * (1 - smooth(0.32, 0.56, f1)) * smooth(0.42, 0.78, fine);
      r = r * (1 - rim * 0.32) + 112 * rim * 0.32; g = g * (1 - rim * 0.32) + 106 * rim * 0.32; b = b * (1 - rim * 0.32) + 96 * rim * 0.32;
      const crackMul = 0.62 + 0.38 * plate;
      r *= crackMul; g *= crackMul; b *= crackMul;
      ao = clamp((0.38 + 0.62 * plate) * (0.72 + 0.28 * dome) * (0.86 + 0.14 * fine), 0, 1);
      rough = clamp(0.94 - 0.12 * dome * plate - 0.06 * fine, 0.72, 0.96);
    } else {
      // 樱柳：灰褐柔润皮孔皮 —— 低幅纵纹 + 横向拉长皮孔（Lenticels）
      const w1 = (pfbm(u * 6, v * 6, 6, 6, 2) - 0.5) * 0.07;
      const stri = pfbm(u * 15 + w1 * 8, v * 3, 15, 3, 3);
      const stri2 = pfbm(u * 52, v * 6, 52, 6, 2);
      const lw = (pfbm(u * 5 + 3.1, v * 5 + 1.7, 5, 5, 2) - 0.5) * 0.09;
      const lent = smooth(0.74, 0.88, pnoise(wrap01(u + lw) * 12, v * 58, 12, 58))
                 * smooth(0.42, 0.66, pnoise(wrap01(u + 0.33) * 6 + 2.0, v * 9 + 4.0, 6, 9));
      const patch = pfbm(u * 5 + 0.4, v * 5 + 0.8, 5, 5, 3);
      r = 104 + 26 * (stri - 0.5) + 12 * (stri2 - 0.5) + 28 * (patch - 0.5);
      g = 90 + 22 * (stri - 0.5) + 9 * (stri2 - 0.5) + 22 * (patch - 0.5);
      b = 76 + 16 * (stri - 0.5) + 7 * (stri2 - 0.5) + 15 * (patch - 0.5);
      r = r * (1 - lent * 0.58) + 44 * lent * 0.58; g = g * (1 - lent * 0.58) + 36 * lent * 0.58; b = b * (1 - lent * 0.58) + 30 * lent * 0.58;
      g += 3;
      hVal = clamp(0.46 + 0.34 * (stri - 0.5) + 0.18 * (stri2 - 0.5) - 0.20 * lent + 0.10 * (patch - 0.5), 0, 1);
      ao = clamp(0.88 + 0.12 * (stri - 0.5) * 2.0 - 0.22 * lent + 0.10 * (patch - 0.5), 0, 1);
      rough = clamp(0.75 - 0.08 * lent + 0.09 * (stri2 - 0.5) + (patch - 0.5) * 0.10, 0.65, 0.88);
    }

    alb[o] = clamp(Math.round(r), 0, 255); alb[o + 1] = clamp(Math.round(g), 0, 255);
    alb[o + 2] = clamp(Math.round(b), 0, 255); alb[o + 3] = clamp(Math.round(rough * 255), 0, 255);
    H[i] = hVal; AO0[i] = ao;
  }

  // ---- 第二遍：双半径融合 Sobel 强法线（±1px 微纤维 + ±3px 宏观裂谷斜壁）+ 高度场拉普拉斯 Cavity AO ----
  const strength = kind === 'oak' ? 9.5 : (kind === 'pine' ? 11.0 : 4.5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){
    const i = y * S + x, o = i * 4;
    const xm = (x - 1 + S) % S, xp = (x + 1) % S, ym = (y - 1 + S) % S, yp = (y + 1) % S;
    const h00 = H[ym * S + xm], h10 = H[ym * S + x], h20 = H[ym * S + xp];
    const h01 = H[y * S + xm],                      h21 = H[y * S + xp];
    const h02 = H[yp * S + xm], h12 = H[yp * S + x], h22 = H[yp * S + xp];
    const dx1 = (h20 + 2 * h21 + h22) - (h00 + 2 * h01 + h02);
    const dy1 = (h02 + 2 * h12 + h22) - (h00 + 2 * h10 + h20);
    const x3m = (x - 3 + S) % S, x3p = (x + 3) % S, y3m = (y - 3 + S) % S, y3p = (y + 3) % S;
    const Hs = (xx, yy) => H[yy * S + xx];
    const dx3 = (Hs(x3p, y3m) + 2 * Hs(x3p, y) + Hs(x3p, y3p)) - (Hs(x3m, y3m) + 2 * Hs(x3m, y) + Hs(x3m, y3p));
    const dy3 = (Hs(x3m, y3p) + 2 * Hs(x, y3p) + Hs(x3p, y3p)) - (Hs(x3m, y3m) + 2 * Hs(x, y3m) + Hs(x3p, y3m));
    const sdx = (0.58 * dx1 + 0.22 * dx3) * strength;
    const sdy = (0.58 * dy1 + 0.22 * dy3) * strength;
    let nx = -sdx, ny = sdy, nz = 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    const lap = Math.abs(4 * H[i] - (h01 + h21 + h10 + h12));
    const ao = clamp(AO0[i] * (1.0 - clamp(lap * 5.5, 0.0, 0.42)), 0, 1);
    data[o] = (nx / l * 0.5 + 0.5) * 255;
    data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
    data[o + 2] = ao * 255;
    data[o + 3] = H[i] * 255;
  }

  return { albedo: alb, data, height: H, size: S };
}
