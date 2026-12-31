/** Shared wind field used by branches, twigs and leaf clusters (uniforms: uTime, uWind). */
export const WIND_GLSL = `
uniform float uTime;
uniform float uWind;
float gustNoise(vec3 p, float t){
  return 0.5 + 0.5 * sin(t * 0.37 + p.x * 0.22 + p.z * 0.19)
                   * cos(t * 0.24 - p.z * 0.28 + p.y * 0.14);
}
vec3 windDisplace(vec3 p, float flex, float t, float w){
  float gust = 0.40 + 0.60 * smoothstep(0.0, 1.0, gustNoise(p, t));
  float slow = sin(t * 0.72 + p.y * 0.16 + p.x * 0.11);
  float mid  = sin(t * 1.95 + p.x * 1.35 + p.z * 1.15 + p.y * 0.55);
  float amp  = w * gust * flex * (0.14 * slow + 0.05 * mid);
  float len  = max(0.45, p.y * 0.7 + 0.5);
  return vec3(amp, -(amp * amp) / (2.0 * len), amp * 0.42);
}
`;

/** Cluster-space wind + leaf flutter for InstancedMesh leaves; requires WIND_GLSL in the same shader. */
export const CLUMP_WIND_VERT = `
  vec3 leafWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #ifdef USE_INSTANCING
    // 注：抛物线重力下弯（aDroop）已移至单叶局部空间、随机旋转之前执行，避免横斜叶片被局部 -Y 拉变形
    vec3 wDelta = windDisplace(aPivot, aClumpFlex, uTime, uWind);
    mat3 imW = mat3(instanceMatrix);
    float s2 = max(dot(imW[0], imW[0]), 1e-4);
    transformed += vec3(dot(imW[0], wDelta), dot(imW[1], wDelta), dot(imW[2], wDelta)) / s2;
    float flutterMul = mix(1.40, 0.45, aMaturity);
    float ph = uTime * 3.9 + aPivot.x * 2.1 + aPivot.z * 1.7;
    float fl = (sin(ph) + 0.35 * sin(ph * 2.4)) * uWind * 0.014 * flutterMul * uv.y;
    // 叶缘左右对称微颤：按 |uv.x - 0.5| 加权，让整张叶卡边缘细碎抖动
    float edgeW = abs(uv.x - 0.5) * 2.0;
    float fl2 = sin(ph * 2.7 + uv.x * 6.0) * uWind * 0.008 * flutterMul * uv.y * edgeW;
    transformed.x += fl + fl2 * 0.65; transformed.z += fl * 0.4 + fl2 * 0.35;
    leafWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #endif
`;
