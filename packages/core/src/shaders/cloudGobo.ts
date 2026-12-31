/** Cloud-shadow gobo drifting across world space; uniforms: uCloudCover, uCloudTime. */
export const CLOUD_GOBO_GLSL = `
uniform float uCloudCover, uCloudTime;
float cgHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cgNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cgHash(i), cgHash(i + vec2(1.0, 0.0)), f.x), mix(cgHash(i + vec2(0.0, 1.0)), cgHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cgFbm(vec2 p){ return 0.50 * cgNoise(p) + 0.27 * cgNoise(p * 2.03 + 11.7) + 0.15 * cgNoise(p * 4.1 + 3.1) + 0.08 * cgNoise(p * 8.3 + 7.7); }
float sampleCloudGobo(vec3 wpos, float time, float coverage){
  vec2 p = wpos.xz * 0.024 + vec2(0.85, 0.35) * time * 0.016;
  float n = cgFbm(p) * 0.65 + cgFbm(p * 2.1 + 4.3) * 0.35;
  float thick = smoothstep(0.68 - coverage * 0.35, 0.88 - coverage * 0.25, n);
  return mix(1.0, 0.56, thick * smoothstep(0.01, 0.08, coverage));
}
`;
