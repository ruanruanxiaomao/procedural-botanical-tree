import type * as THREE_NS from "three";

/** 6-sample PCSS contact-hardening shadow replacing three's getShadow() in shadowmap_pars_fragment. */
export const PCSS_GETSHADOW_GLSL = `
uniform float uPcssSoftness;
float pcssIGN(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float pcssTap(sampler2D depths, vec2 uv, float z){ return step(z, unpackRGBAToDepth(texture2D(depths, uv))); }
float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  float shadow = 1.0;
  shadowCoord.xyz /= shadowCoord.w;
  shadowCoord.z += shadowBias;
  bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
  bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
  if ( frustumTest ) {
    vec2 texel = 1.0 / shadowMapSize;
    // Adaptive quality escape hatch: uPcssSoftness <= 0 → cheap 4-tap PCF (mobile / low-end GPUs).
    if (uPcssSoftness <= 0.0) {
      vec2 t = texel * 1.4;
      float p = pcssTap(shadowMap, shadowCoord.xy + vec2(-t.x, -t.y), shadowCoord.z)
              + pcssTap(shadowMap, shadowCoord.xy + vec2( t.x, -t.y), shadowCoord.z)
              + pcssTap(shadowMap, shadowCoord.xy + vec2(-t.x,  t.y), shadowCoord.z)
              + pcssTap(shadowMap, shadowCoord.xy + vec2( t.x,  t.y), shadowCoord.z);
      return p * 0.25;
    }
    float sK = max(uPcssSoftness, 0.18);
    float ang = 6.2831853 * pcssIGN( gl_FragCoord.xy );
    float ca = cos(ang), sa = sin(ang);
    mat2 R = mat2(ca, -sa, sa, ca);
    // ① Blocker search：4 采样旋转十字估计遮挡物平均深度
    float bSum = 0.0, bCnt = 0.0;
    float d0 = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy));
    if (d0 < shadowCoord.z - 0.0006){ bSum += d0; bCnt += 1.0; }
    float d1 = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + R * vec2(7.0, 0.0) * sK * texel));
    if (d1 < shadowCoord.z - 0.0006){ bSum += d1; bCnt += 1.0; }
    float d2 = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + R * vec2(-3.5, 6.06) * sK * texel));
    if (d2 < shadowCoord.z - 0.0006){ bSum += d2; bCnt += 1.0; }
    float d3 = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + R * vec2(-3.5, -6.06) * sK * texel));
    if (d3 < shadowCoord.z - 0.0006){ bSum += d3; bCnt += 1.0; }
    // ② 动态半影半径：遮挡物离接收面越远半影越宽（贴地锐利、离地弥散）
    float pen = 0.55 * sK;
    if (bCnt > 0.0){
      float dBlk = bSum / bCnt;
      pen = clamp((shadowCoord.z - dBlk) / max(dBlk, 0.02) * 26.0 * sK, 0.55 * sK, 8.0 * sK);
    }
    // ③ 6 采样旋转泊松盘 PCF（交错梯度噪声旋转，低采样数下无条纹）
    float lit = 0.0;
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2( 0.29, 0.00) * pen * texel, shadowCoord.z);
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2(-0.37, 0.34) * pen * texel, shadowCoord.z);
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2( 0.06,-0.64) * pen * texel, shadowCoord.z);
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2( 0.46, 0.61) * pen * texel, shadowCoord.z);
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2(-0.85,-0.15) * pen * texel, shadowCoord.z);
    lit += pcssTap(shadowMap, shadowCoord.xy + R * vec2( 0.81,-0.51) * pen * texel, shadowCoord.z);
    shadow = lit / 6.0;
  }
  return shadow;
}
`;

// Declare the shared uniform once inside three's shadowmap chunk.
/**
 * Patch THREE.ShaderChunk.shadowmap_pars_fragment in place. Safe to call once after importing three.
 * All shadow-receiving materials must bind `uniforms.uPcssSoftness`.
 */
export function patchPCSSShadowChunk(THREE: typeof THREE_NS): boolean {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = src.indexOf('float getShadow(');
  if (start < 0) return false;
  let i = src.indexOf('{', start), depth = 0, end = -1;
  for (let k = i; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  if (end < 0) return false;
  THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, start) + PCSS_GETSHADOW_GLSL + src.slice(end);
  return true;
}
