/**
 * Golden-angle phyllotaxis + phototropic petiole torsion (leaf mosaic).
 * 12 independent leaves per cluster; all controls are uniforms and update in 0 ms.
 * Vertex attributes: aLeafId, aLopt (instance), aAO (instance).
 */
export const PHYLLOTAXIS_MOSAIC_GLSL = `
attribute float aLeafId;
attribute vec3 aLopt;
uniform float uPhototropism, uPhylloSpread, uBioJitter, uLeafSizeVar, uLeafAspect, uLeafColorVar;
float leafHash(vec3 p, float k){
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7)) + k * 41.317) * 43758.5453123);
}
void buildLeafFrame(
  vec3 ip, float j, float nLeaves, vec3 LoptLocal, float exposure,
  out mat3 rotMat, out vec3 offPos, out float sc, out float qId, out float flipX, out float tintShift, out float tintTemp
){
  float bio = clamp(uBioJitter, 0.0, 0.60);
  float u = (j + 0.5) / nLeaves;
  float seedPhi = leafHash(ip, 0.37) * 6.2831853;
  float phi = j * 2.39996323 + seedPhi + (leafHash(ip, j * 5.0 + 1.0) - 0.5) * 0.28 * bio;
  // 1) 叶柄外展角：基部舒展、顶梢收拢，阳生叶更陡、阴生叶更平
  float sunPitchBias = mix(-0.14, 0.18, exposure);
  float spread = clamp((0.92 - 0.46 * pow(u, 1.15)) * uPhylloSpread + sunPitchBias, 0.18, 1.32);
  float spJit = (leafHash(ip, j * 5.0 + 2.0) - 0.5) * 0.26 * bio;
  float th = clamp(spread + spJit, 0.14, 1.40);
  // 2) 叶柄生长轴 Y 与原始放射法线 Z_raw（簇局部空间，+Y 为微枝切向）
  vec3 Y = normalize(vec3(sin(th) * cos(phi), cos(th), sin(th) * sin(phi)));
  vec3 Z_raw = normalize(vec3(cos(th) * cos(phi), -sin(th), cos(th) * sin(phi)));
  // 3) 叶柄向光扭转：固定 Y，把叶面正面 Z 朝局部最优受光向量 LoptLocal 扭转
  vec3 proj = LoptLocal - dot(LoptLocal, Y) * Y;
  vec3 Z_ideal = dot(proj, proj) > 1e-4 ? normalize(proj) : Z_raw;
  vec3 Z = normalize(mix(Z_raw, Z_ideal, clamp(uPhototropism, 0.0, 1.0)));
  vec3 X = normalize(cross(Y, Z));
  Z = normalize(cross(X, Y));
  // 4) 克制的生物微滚转（±12° 级别）
  float roll = (leafHash(ip, j * 5.0 + 3.0) - 0.5) * 0.44 * bio;
  float cr = cos(roll), sr = sin(roll);
  vec3 Xf = X * cr + Z * sr;
  vec3 Zf = -X * sr + Z * cr;
  rotMat = mat3(Xf, Y, Zf);
  // 5) 沿小枝螺旋着生偏移（叶柄不再全部挤在原点）
  float rStem = 0.025 + 0.035 * (1.0 - u);
  offPos = vec3(cos(phi) * rStem, u * 0.36, sin(phi) * rStem);
  // 6) 枝梢尺寸包络 × 阳生/阴生缩放 × 个体离散度
  float shootEnv = 0.64 + 0.48 * sin(3.1415926 * pow(u, 0.76));
  float shadeBoost = mix(1.14, 0.92, exposure);
  float sRand = (leafHash(ip, j * 5.0 + 4.0) * 2.0 - 1.0) * uLeafSizeVar;
  sc = clamp(shootEnv * shadeBoost * (1.0 + sRand), 0.35, 1.85);
  // 7) 独立 2×2 象限抽样 + 50% 水平镜像 + 簇内色差
  qId = floor(leafHash(ip, j * 5.0 + 5.0) * 4.0);
  flipX = step(0.5, leafHash(ip, j * 5.0 + 6.0));
  tintShift = (leafHash(ip, j * 5.0 + 7.0) * 2.0 - 1.0) * uLeafColorVar;
  tintTemp  = (leafHash(ip, j * 5.0 + 8.0) * 2.0 - 1.0) * uLeafColorVar;
}
`;
