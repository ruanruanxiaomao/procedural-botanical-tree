// @ts-nocheck — Studio runtime is the extracted v14 cinematic layer (legacy DOM-heavy code);
// the reusable engine in packages/core is fully type-checked.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './styles.css';
import {
  SPECIES, LIGHTING, createParams, barkKindForParams,
  mulberry32, clamp, smooth, terrainHeight, pathX, fbm2D, tNoise3,
  patchPCSSShadowChunk, CLOUD_GOBO_GLSL, WIND_GLSL, CLUMP_WIND_VERT, PHYLLOTAXIS_MOSAIC_GLSL, ATMOS_FOG_GLSL,
  generateTreeData, collectTransferables, buildGLB, canvasToPngBytes,
  encodeShareState, decodeShareState, exportPresetJSON, importPresetJSON,
  type TreeParams, type TreeBuildData, type SpeciesKey, type LightingKey
} from '@botanical-tree/core';
import {
  photoLeaf, photoBark, photoStatus, PHOTO_KINDS, ensureSpeciesTextures, resetLazyLoadCache,
  getLeafAtlas, getBark, getBarkHeight, getLeafExportCanvas, getBarkExportCanvas,
  ingestTextureFiles, ingestDropped, photoCount, setMaxAniso, setTextureChangeHandler,
  textureResOf, textureFetchLog, barkRevision
} from './textures/index.js';
import { setPreferLowRes } from './assetUrls.js';
import TreeWorker from './worker/tree.worker.ts?worker&inline';

// Install 6-sample PCSS contact-hardening shadows + 4-tap PCF fallback before any material compiles.
patchPCSSShadowChunk(THREE);

/* ============ Studio state ============ */
let speciesKey: SpeciesKey = 'oak';
let lightKey: LightingKey = 'golden';
let activeTab = 'form';
let currentSeed = 20240521;
const P: TreeParams = createParams(speciesKey, lightKey);
/** Fixed-seed stream for non-tree decor (ground texture). */
const trr = (() => { const r = mulberry32(0xC0FFEE); return (a: number, b: number) => a + (b - a) * r(); })();


/* ============ 2. Stage: renderer, sky dome, lights, fog, terrain ground ============ */

/* ============ 2. 渲染器 / 场景 / 天空穹顶 / 阴影 / 大气雾 / 根丘地表 ============ */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;   // 色调映射由后处理末段统一执行（HDR → AgX → sRGB）
renderer.outputColorSpace = THREE.SRGBColorSpace;
const HDR_OK = renderer.capabilities.isWebGL2 &&
  (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
document.body.insertBefore(renderer.domElement, document.body.firstChild.nextSibling);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(12.2, 8.3, 22.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 5.6, 0);
controls.enableDamping = true; controls.dampingFactor = 0.07;
controls.minDistance = 3.0; controls.maxDistance = 36;
controls.maxPolarAngle = Math.PI * 0.505; controls.enablePan = false;
controls.update();

// ACES Filmic 正向 / 反向矩阵：天空用逆 ACES 反解为线性 HDR，经后处理再还原为设计色，同时保留太阳盘的 >1 峰值供 Bloom 捕捉
const ACES_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777);
const ACES_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const ACES_IN_INV = ACES_IN.clone().invert();
const ACES_OUT_INV = ACES_OUT.clone().invert();

const skyUniforms = {
  uTop:    { value: new THREE.Color(0x254d8a) },
  uMid:    { value: new THREE.Color(0x6e95bc) },
  uHor:    { value: new THREE.Color(0xf0c492) },
  uSunCol: { value: new THREE.Color(0xfff1cc) },
  uSunDir: { value: new THREE.Vector3(-1, 0.4, -0.6).normalize() },
  uCloudCover: { value: 0.55 },
  uSkyTime: { value: 0 },
  uAcesInInv:  { value: ACES_IN_INV },
  uAcesOutInv: { value: ACES_OUT_INV }
};
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: skyUniforms,
  vertexShader: `
    varying vec3 vDir;
    void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform vec3 uTop, uMid, uHor, uSunCol, uSunDir;
    uniform mat3 uAcesInInv, uAcesOutInv;
    uniform float uCloudCover, uSkyTime;
    varying vec3 vDir;
    vec3 srgb2lin(vec3 c){
      return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045))));
    }
    float skHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float skNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(skHash(i), skHash(i + vec2(1.0, 0.0)), f.x), mix(skHash(i + vec2(0.0, 1.0)), skHash(i + vec2(1.0, 1.0)), f.x), f.y); }
    float skFbm(vec2 p){ return 0.50 * skNoise(p) + 0.27 * skNoise(p * 2.03 + 11.7) + 0.15 * skNoise(p * 4.1 + 3.1) + 0.08 * skNoise(p * 8.3 + 7.7); }
    vec3 invRRT(vec3 u){
      // 反解 u = (v^2 + a v - b) / (c v^2 + d v + e)
      vec3 A = u * 0.983729 - 1.0;
      vec3 B = u * 0.432951 - 0.0245786;
      vec3 C = u * 0.238081 + 0.000090537;
      vec3 disc = max(B * B - 4.0 * A * C, 0.0);
      return max((-B - sqrt(disc)) / (2.0 * A - vec3(1e-5)), 0.0);
    }
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.24, h));
      col = mix(col, uTop, smoothstep(0.20, 0.85, h));
      col = mix(uHor * 0.30, col, smoothstep(-0.18, 0.02, d.y));
      float mu = max(dot(d, normalize(uSunDir)), 0.0);
      col += uSunCol * (pow(mu, 6.0) * 0.26 + pow(mu, 64.0) * 0.65 + smoothstep(0.9982, 0.9994, mu) * 2.2);
      // ---------- 双层程序化云物理天空：高空卷云 + 中层积云（1 步前向消光银边） ----------
      float cK = clamp(uCloudCover, 0.0, 1.0);
      if (cK > 0.01 && d.y > 0.015){
        vec2 cuv = d.xz / (d.y + 0.16);
        vec2 wdir = vec2(0.85, 0.35);
        float tt = uSkyTime * 0.006;
        float horizonFade = smoothstep(0.015, 0.20, d.y);
        // ① 高层薄卷云：沿风向拉伸的丝缕
        vec2 p1 = cuv * vec2(1.25, 3.4) + wdir * tt * 2.2;
        vec2 p1w = p1 + vec2(skFbm(p1 * 0.7 + 2.0), skFbm(p1 * 0.7 + 9.0)) * 0.55;
        float cir = skFbm(p1w * 1.6);
        float cirM = smoothstep(0.52, 0.86, cir) * horizonFade * (1.0 - 0.55 * smoothstep(0.5, 0.95, d.y)) * cK;
        // ② 中层积云：域扭曲 FBM 蓬松云团
        vec2 p2 = cuv * 1.10 + wdir * tt;
        vec2 w2 = vec2(skFbm(p2 + 1.3), skFbm(p2 + 7.1)) - 0.5;
        float cum = skFbm(p2 + w2 * 0.62);
        float cumM = smoothstep(0.64 - cK * 0.28, 0.84 - cK * 0.20, cum) * horizonFade;
        // 向太阳方向偏移 1 步采样判断迎光边缘（Beer-Lambert 近似 + 前向散射银边）
        vec2 sunXZ = normalize(uSunDir.xz + vec2(1e-4));
        float cumSun = skFbm(p2 + w2 * 0.62 + sunXZ * 0.14);
        float silver = clamp((cum - cumSun) * 3.2, 0.0, 1.0);
        float sunSide = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-4)), sunXZ);
        vec3 cloudDark = mix(uMid * 0.52, uTop * 0.55, 0.42);
        vec3 cloudLit = mix(uHor, uSunCol, 0.45) * 1.02;
        float litK = clamp(0.30 + 0.38 * sunSide + 0.30 * mu + silver * (0.45 + 0.35 * mu), 0.0, 1.0);
        vec3 cloudCol = mix(cloudDark, cloudLit, litK);
        cloudCol += uSunCol * silver * pow(mu, 4.0) * 0.45;
        col = mix(col, mix(col, cloudLit * 0.96, 0.45), cirM * 0.40);
        col = mix(col, cloudCol, clamp(cumM * (0.74 + 0.15 * silver), 0.0, 0.92));
      }
      // 目标显示色 → 线性 HDR（逆 ACES 精确反解，保留原色相与饱和度）；仅把亮度封顶在阈值以下，再单独抬高太阳盘供 Bloom 捕捉
      vec3 D = clamp(srgb2lin(clamp(col, 0.0, 1.0)), 0.0, 0.985);
      vec3 vv = invRRT(uAcesOutInv * D);
      vec3 lin = 0.6 * (uAcesInInv * vv);
      float linMax = max(lin.r, max(lin.g, lin.b));
      lin *= min(0.96 / max(linMax, 1e-4), 1.0);       // 保色相压顶，天空渐变不会触发 Bloom
      // 太阳盘 + 极靠近太阳的紧光晕单独抬入 HDR > 1
      lin += uSunCol * (smoothstep(0.9972, 0.9992, mu) * 3.2 + pow(mu, 240.0) * 0.9);
      gl_FragColor = vec4(max(lin, 0.0), 1.0);
    }
  `
});
const skyGeo = new THREE.SphereGeometry(180, 32, 20);
scene.add(new THREE.Mesh(skyGeo, skyMat));

const pmrem = new THREE.PMREMGenerator(renderer);
const skyEnvScene = new THREE.Scene();
skyEnvScene.add(new THREE.Mesh(skyGeo, skyMat));
let envRT = null;

const hemi = new THREE.HemisphereLight(0x8cb8ed, 0x5d4429, 0.80); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd79c, 3.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 2; sun.shadow.camera.far = 48;
sun.shadow.camera.left = -9.5; sun.shadow.camera.right = 9.5;
sun.shadow.camera.top = 14.5; sun.shadow.camera.bottom = -3.5;
sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.030;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0x7da5db, 0.44); scene.add(fill);
const nightLamp = new THREE.PointLight(0xffb266, 0.0, 14, 1.7);
nightLamp.position.set(1.6, 1.35, 1.8); scene.add(nightLamp);

// 动态阴影视锥：按当前树冠真实包围盒在光源空间内贴合，提高 2048² 贴图有效像素密度
let treeBounds = null;
const _shadowCam = new THREE.OrthographicCamera();
const _corner = new THREE.Vector3();
function fitShadowCamera(){
  if (!treeBounds) return;
  const c = treeBounds.center;
  sun.target.position.copy(c);
  sun.target.updateMatrixWorld();
  _shadowCam.position.copy(sun.position);
  _shadowCam.up.set(0, 1, 0);
  _shadowCam.lookAt(c);
  _shadowCam.updateMatrixWorld();
  const inv = _shadowCam.matrixWorldInverse;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const bmin = treeBounds.min, bmax = treeBounds.max;
  for (let k = 0; k < 8; k++){
    _corner.set(k & 1 ? bmax.x : bmin.x, k & 2 ? bmax.y : bmin.y, k & 4 ? bmax.z : bmin.z).applyMatrix4(inv);
    minX = Math.min(minX, _corner.x); maxX = Math.max(maxX, _corner.x);
    minY = Math.min(minY, _corner.y); maxY = Math.max(maxY, _corner.y);
    minZ = Math.min(minZ, _corner.z); maxZ = Math.max(maxZ, _corner.z);
  }
  const pad = 0.45;
  const sc = sun.shadow.camera;
  sc.left = minX - pad; sc.right = maxX + pad;
  sc.bottom = minY - pad; sc.top = maxY + pad;
  sc.near = Math.max(0.6, -maxZ - 1.0);
  sc.far = -minZ + 1.5;
  sc.updateProjectionMatrix();
}

// 方向性高度 / 米氏大气雾（线性 HDR 空间混合，随高度衰减；迎光面偏暖金、背光面偏冷青）
const atmosUniforms = {
  uFogCool:   { value: new THREE.Color(0xc9b39c) },
  uFogWarm:   { value: new THREE.Color(0xffd7a0) },
  uFogParams: { value: new THREE.Vector4(0.0047, 0.16, 0.85, 6.0) }  // x 密度, y 高度衰减, z 米氏强度, w 米氏指数
};
function makeGroundTex(){
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#b2ad9c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 8000; i++){
    const x = trr(0, S), y = trr(0, S), r = trr(0.8, 3.6), k = trr(0, 1);
    g.fillStyle = k < 0.42 ? 'rgba(76,86,58,0.20)' : (k < 0.78 ? 'rgba(140,130,100,0.20)' : 'rgba(58,48,36,0.20)');
    g.fillRect(x, y, r, r * trr(0.8, 2.2));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(18, 18);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

// 径向均匀细分的地表：中心密、外围疏，统一使用 terrainHeight(x,z)（微隆土丘 + 低频坡地 + 远端抬升）
const MOUND_H = 0.18, MOUND_R = 3.1;
function makeGroundGeo(){
  const RINGS = 84, SEGS = 112, RMAX = 168;
  const pos = [0, terrainHeight(0, 0), 0], uv = [0.5, 0.5], idx = [];
  for (let i = 1; i <= RINGS; i++){
    const rad = RMAX * Math.pow(i / RINGS, 2.25);
    for (let j = 0; j < SEGS; j++){
      const a = j / SEGS * Math.PI * 2;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      pos.push(x, terrainHeight(x, z), z);
      uv.push(x / 190 + 0.5, z / 190 + 0.5);
    }
  }
  for (let j = 0; j < SEGS; j++) idx.push(0, 1 + (j + 1) % SEGS, 1 + j);
  for (let i = 1; i < RINGS; i++){
    const a0 = 1 + (i - 1) * SEGS, b0 = 1 + i * SEGS;
    for (let j = 0; j < SEGS; j++){
      const j1 = (j + 1) % SEGS;
      idx.push(a0 + j, a0 + j1, b0 + j);
      idx.push(a0 + j1, b0 + j1, b0 + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// x 根际接触半径, y 树冠近似遮蔽半径, z 根丘高度, w 保留
const groundAO = { value: new THREE.Vector4(2.6, 5.4, MOUND_H, 0) };
const groundMat = new THREE.MeshStandardMaterial({ map: makeGroundTex(), color: 0x5d583d, roughness: 0.96, metalness: 0 });
groundMat.onBeforeCompile = shader => {
  shader.uniforms.uRootAO = groundAO;
  shader.uniforms.uFogCool = atmosUniforms.uFogCool;
  shader.uniforms.uFogWarm = atmosUniforms.uFogWarm;
  shader.uniforms.uFogParams = atmosUniforms.uFogParams;
  shader.uniforms.uSunDir = uniforms.uSunDir;
  shader.uniforms.uCloudCover = uniforms.uCloudCover; shader.uniforms.uCloudTime = uniforms.uTime;
  shader.uniforms.uPcssSoftness = uniforms.uPcssSoftness;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGWorld;\nuniform vec4 uRootAO;\n' + ATMOS_FOG_GLSL + CLOUD_GOBO_GLSL)
    .replace('#include <map_fragment>', `#include <map_fragment>
      float gRad = length(vGWorld.xz);
      float gReach = max(0.8, uRootAO.x);
      float gNV = cgFbm(vGWorld.xz * 0.85);
      float gNV2 = cgFbm(vGWorld.xz * 2.35 + 5.0);
      float gNV3 = cgFbm(vGWorld.xz * 0.16 + 1.7);
      // ① 树下腐殖土与青苔核区（保留原树下细节）
      vec3 soilCol = diffuseColor.rgb;
      float ring = smoothstep(gReach * 0.45, gReach * 0.80, gRad) * (1.0 - smoothstep(gReach * 1.05 + gNV2 * 0.7, gReach * 1.75 + gNV * 0.5, gRad));
      float litter = ring * smoothstep(0.36, 0.70, gNV2 * 0.65 + gNV * 0.50);
      soilCol = mix(soilCol, soilCol * vec3(0.54, 0.41, 0.27) + vec3(0.012, 0.007, 0.002), clamp(litter * 0.85, 0.0, 0.85));
      float gMoss = smoothstep(gReach * 0.95, gReach * 0.20, gRad) * smoothstep(0.34, 0.66, gNV2);
      soilCol = mix(soilCol, soilCol * vec3(0.74, 0.95, 0.52), gMoss * 0.48);
      // ② 中远景草坡：暖橄榄绿与枯草褐交织
      vec3 meadowA = vec3(0.030, 0.062, 0.018);
      vec3 meadowB = vec3(0.072, 0.088, 0.032);
      vec3 meadowC = vec3(0.016, 0.036, 0.013);
      float m1 = smoothstep(0.22, 0.72, gNV3), m2 = smoothstep(0.50, 0.92, gNV2);
      vec3 meadow = mix(mix(meadowC, meadowA, m1), meadowB, m2 * 0.55);
      meadow *= 0.82 + 0.40 * gNV;
      // ③ S 形踩踏野径（pathX(z) = 2.6 + 2.2 sin(0.11 z)）：压实黄褐泥土，边缘噪声羽化
      float pathD = abs(vGWorld.x - (2.6 + 2.2 * sin(vGWorld.z * 0.11)));
      float pathM = (1.0 - smoothstep(0.42, 1.05, pathD + (gNV2 - 0.5) * 0.55)) * smoothstep(3.2, 6.5, gRad - (gNV - 0.5) * 1.2) * (1.0 - smoothstep(30.0, 46.0, gRad));
      vec3 pathCol = mix(vec3(0.115, 0.088, 0.052), vec3(0.185, 0.142, 0.085), gNV2) * (0.82 + 0.36 * gNV);
      vec3 outerCol = mix(meadow, pathCol, pathM);
      // ④ 三层无缝融合：树下核区 → 草坡 / 野径
      float outer = smoothstep(3.0 + gNV * 1.2, 5.6 + gNV2 * 1.4, gRad);
      diffuseColor.rgb = mix(soilCol, outerCol, outer);
      // ⑤ 根际接触影 + 树冠静态环境遮蔽（全地表统一叠加）
      float gShade = smoothstep(gReach, gReach * 0.08, gRad);
      float canopyAO = smoothstep(uRootAO.y, uRootAO.y * 0.18, gRad);
      diffuseColor.rgb *= mix(1.0, 0.32, gShade * gShade);
      diffuseColor.rgb *= 1.0 - canopyAO * (0.18 + 0.15 * gNV);
      // ⑥ 根丘潮气与野径湿润压暗
      float gWet = (1.0 - smoothstep(gReach * 0.20, gReach * 0.90, gRad)) + pathM * (0.22 + 0.30 * gNV);
      diffuseColor.rgb *= mix(1.0, 0.72, clamp(gWet, 0.0, 1.0) * (0.45 + 0.55 * gNV));
    `)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.86, clamp(gWet, 0.0, 1.0) * 0.30 * (0.4 + 0.6 * gNV));
    `)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float gGobo = sampleCloudGobo(vGWorld, uCloudTime, uCloudCover);
      reflectedLight.directDiffuse *= gGobo;
      reflectedLight.directSpecular *= gGobo;
    `)
    .replace('#include <fog_fragment>', `gl_FragColor.rgb = applyAtmosFog(gl_FragColor.rgb, vGWorld);`);
};
groundMat.customProgramCacheKey = () => 'v14-ground';
const ground = new THREE.Mesh(makeGroundGeo(), groundMat);
ground.receiveShadow = true; scene.add(ground);


/* ============ 5. Shared uniforms, atmosphere update, wind ============ */

/* ============ 5. 共享 Uniform、光影更新与风场 GLSL ============ */
const uniforms = {
  uTime: { value: 0 }, uWind: { value: P.wind },
  uSunDir: { value: new THREE.Vector3(-1, 0.4, -0.6).normalize() },
  uLeafData: { value: null },                     // 在 buildClumpMesh 中按当前树种绑定（程序化或实拍派生）
  uWarmColor: { value: new THREE.Vector3(1.18, 1.06, 0.78) },
  uCoolShadow: { value: new THREE.Vector3(0.24, 0.39, 0.58) },
  uSssColor: { value: new THREE.Vector3(0.98, 0.80, 0.22) },
  uSssStrength: { value: P.sssStr },
  uRimColor: { value: new THREE.Vector3(1.00, 0.84, 0.56) },
  uRimStrength: { value: P.rimStr },
  uGroundBounce: { value: new THREE.Vector3(0.45, 0.34, 0.18) },
  // v14 零延迟 Uniform：叶序叶镶嵌 3 项 + 单叶形态 3 项 + 树皮凹凸 + 光影环境 5 项（共享引用，滑块 0ms 生效）
  uPhototropism: { value: P.phototropism }, uPhylloSpread: { value: P.phylloSpread }, uBioJitter: { value: P.bioJitter },
  uLeafSizeVar: { value: P.leafSizeVar }, uLeafAspect: { value: P.leafAspect }, uLeafColorVar: { value: P.leafColorVar },
  uBarkRelief: { value: P.barkRelief },
  uCloudCover: { value: P.cloudCover }, uPcssSoftness: { value: P.pcssSoftness },
  uMountainScale: { value: P.mountainScale }, uParticlesOn: { value: Number(P.particlesOn) ? 1 : 0 },
  uNight: { value: 0 }
};
function syncLiveUniforms(){
  uniforms.uPhototropism.value = P.phototropism; uniforms.uPhylloSpread.value = P.phylloSpread; uniforms.uBioJitter.value = P.bioJitter;
  uniforms.uLeafSizeVar.value = P.leafSizeVar;
  uniforms.uLeafAspect.value = P.leafAspect;
  uniforms.uLeafColorVar.value = P.leafColorVar;
  uniforms.uBarkRelief.value = P.barkRelief;
  uniforms.uCloudCover.value = P.cloudCover;
  // Low quality tier encodes "PCF fallback" as softness <= 0 (see PCSS_GETSHADOW_GLSL).
  uniforms.uPcssSoftness.value = pcssEnabled ? P.pcssSoftness : 0;
  uniforms.uMountainScale.value = P.mountainScale;
  uniforms.uParticlesOn.value = Number(P.particlesOn) ? 1 : 0;
  skyUniforms.uCloudCover.value = P.cloudCover;
  if (typeof applyEnvLive === 'function') applyEnvLive();
}

function updateSunAndAtmosphere(rebakeEnv){
  const L = LIGHTING[lightKey];
  const az = P.sunAzim * Math.PI / 180, el = P.sunElev * Math.PI / 180;
  const R = 22;
  sun.position.set(R * Math.cos(el) * Math.cos(az), R * Math.sin(el), R * Math.cos(el) * Math.sin(az));
  sun.color.setHex(L.sunColor); sun.intensity = P.sunInt;
  hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGnd); hemi.intensity = L.hemiInt;
  fill.position.set(-sun.position.x * 0.6, 5, -sun.position.z * 0.6);
  fill.color.setHex(L.fillColor); fill.intensity = L.fillInt;
  nightLamp.intensity = L.lampInt;

  // 方向性米氏高度雾 + 曝光（后处理统一色调映射）
  atmosUniforms.uFogCool.value.setHex(L.fogCool);
  atmosUniforms.uFogWarm.value.setHex(L.fogWarm);
  // 线性 HDR 空间里只需很稀的雾量即可获得明显空气透视（显示空间观感约为数值的 2~3 倍）
  atmosUniforms.uFogParams.value.set(Math.max(0.0001, P.fogDensity * 0.17), 0.16, 0.85, 6.0);
  postUniforms.uExposure.value = P.exposure;
  groundMat.color.setHex(L.groundTint);

  const sDir = sun.position.clone().normalize();
  uniforms.uSunDir.value.copy(sDir);
  uniforms.uWind.value = P.wind;
  uniforms.uWarmColor.value.set(...L.warm);
  uniforms.uCoolShadow.value.set(...L.cool);
  uniforms.uSssColor.value.set(...L.sss);
  uniforms.uSssStrength.value = P.sssStr;
  uniforms.uRimColor.value.set(...L.rim);
  uniforms.uRimStrength.value = P.rimStr;
  uniforms.uGroundBounce.value.set(...L.bounce);

  skyUniforms.uTop.value.setHex(L.skyTop);
  skyUniforms.uMid.value.setHex(L.skyMid);
  skyUniforms.uHor.value.setHex(L.skyHor);
  skyUniforms.uSunCol.value.setHex(L.sunDisk);
  skyUniforms.uSunDir.value.copy(sDir);
  skyUniforms.uCloudCover.value = P.cloudCover;
  uniforms.uNight.value = L.night || 0;
  fitShadowCamera();

  if (rebakeEnv){
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(skyEnvScene, 0.04);
    scene.environment = envRT.texture;
    // 天空已用逆 ACES 反解为线性 HDR（亮度高于旧版直写颜色），环境光强度相应折算
    scene.environmentIntensity = L.envInt * 0.46;
  }
}

/* ============ 11.5 Living environment: meadow, rocks, litter, particles, mountains, shafts ============ */

/* ============ 11.5 v14 四层自然环境：草甸 / 风化青石 / 落叶野花 / 空气微粒 + 双层远山 + 丁达尔光束 ============ */
const envRefs = { group: null, grass: null, rocks: null, litterMat: null, litterMesh: null, particles: null, mountains: null, shafts: null };
const ROCK_DEFS = [
  { x: 1.95, z: 1.25, s: 0.78, sy: 0.72, rot: 0.5, seed: 3 },
  { x: -2.15, z: -1.05, s: 0.62, sy: 0.66, rot: 2.2, seed: 7 },
  { x: 0.75, z: -2.35, s: 0.48, sy: 0.70, rot: 4.1, seed: 11 },
  { x: -1.35, z: 1.95, s: 0.36, sy: 0.75, rot: 1.2, seed: 17 }
];
function rocksNear(x, z, pad){ return ROCK_DEFS.some(r => Math.hypot(x - r.x, z - r.z) < r.s * 1.12 + pad); }

// —— 第二层：25,000 根实例化风吹草甸（单 InstancedMesh，1 Draw Call；5 顶点 / 3 三角形） ——
function buildGrassMeadow(){
  const MAXG = 30000;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -0.5, 0, 0,  0.5, 0, 0,  -0.34, 0.5, 0.015,  0.34, 0.5, 0.015,  0, 1, 0.10
  ]), 3));
  geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: uniforms.uTime, uWind: uniforms.uWind, uWarmColor: uniforms.uWarmColor, uCoolShadow: uniforms.uCoolShadow,
      uCloudCover: uniforms.uCloudCover, uCloudTime: uniforms.uTime,
      uFogCool: atmosUniforms.uFogCool, uFogWarm: atmosUniforms.uFogWarm, uFogParams: atmosUniforms.uFogParams,
      uNight: uniforms.uNight, uParticlesOn: uniforms.uParticlesOn
    },
    vertexShader: `
      uniform float uTime, uWind;
      varying vec3 vWPos, vTint; varying float vH;
      void main(){
        vec3 p = position;
        float h = p.y;
        #ifdef USE_INSTANCING
          vec4 base = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 base = vec4(0.0);
        #endif
        float ph = base.x * 0.42 + base.z * 0.31;
        // 双频草浪：低频阵风滚过整片草坡 + 顶梢高频微颤（共享全局 uWind/uTime）
        float wave = sin(uTime * 1.15 + ph) * 0.55 + sin(uTime * 0.47 + ph * 0.45 + 1.7) * 0.45;
        float flick = sin(uTime * 5.3 + ph * 3.7 + p.x * 6.0) * 0.22;
        float bend = (wave * 0.55 + flick) * uWind * h * h;
        p.x += bend * 0.35; p.z += bend * 0.62;
        p.y -= abs(bend) * 0.22 * h;
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(1.0);
        #endif
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWPos = wp.xyz; vH = h;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uWarmColor, uCoolShadow; uniform float uNight;
      ${ATMOS_FOG_GLSL}
      ${CLOUD_GOBO_GLSL}
      varying vec3 vWPos, vTint; varying float vH;
      void main(){
        vec3 baseA = vec3(0.030, 0.066, 0.020);   // 草根深绿
        vec3 baseB = vec3(0.080, 0.130, 0.042);   // 叶身橄榄绿
        vec3 tipC  = vec3(0.155, 0.205, 0.072);   // 顶梢偏暖
        vec3 c = mix(baseA, baseB, smoothstep(0.0, 0.55, vH));
        c = mix(c, tipC, smoothstep(0.40, 1.0, vH));
        c *= vTint;
        c *= mix(0.42, 1.0, smoothstep(0.0, 0.32, vH));    // 草根 AO：消除草片硬插感
        float sunUp = clamp(uSunDir.y, 0.0, 1.0);
        float gobo = sampleCloudGobo(vWPos, uCloudTime, uCloudCover);
        vec3 amb = mix(uCoolShadow * 0.60, vec3(0.42, 0.50, 0.56), 0.55);
        vec3 col = c * (amb * 0.62 + uWarmColor * (0.28 + 0.72 * sunUp) * 1.00 * gobo);
        // 逆光暖金草尖 SSS
        vec3 vd = normalize(vWPos - cameraPosition);
        float back = pow(clamp(dot(vd, uSunDir), 0.0, 1.0), 2.2) * smoothstep(0.32, 1.0, vH) * gobo;
        col += (c * 1.7 + vec3(0.14, 0.11, 0.035)) * uWarmColor * back * 0.85;
        col *= mix(1.0, 0.45, uNight);
        col = applyAtmosFog(col, vWPos);
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAXG);
  const er = mulberry32(777001);
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  let n = 0, guard = 0;
  while (n < MAXG && guard < MAXG * 14){
    guard++;
    const r = Math.sqrt(2.0 * 2.0 + (26.0 * 26.0 - 4.0) * er());
    const a = er() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const pd = Math.abs(x - pathX(z));
    if (pd < 0.34) continue;
    if (pd < 0.62 && r > 3.0 && er() < 0.82) continue;            // 野径中心稀疏退让
    if (rocksNear(x, z, 0.30)) continue;                           // 青石下方退让
    const cl = fbm2D(x * 0.22 + 5.0, z * 0.22 + 2.0);
    if (cl < 0.36 - 0.10 * Math.min(1, r / 12)) continue;          // 噪声团簇分布
    const y = terrainHeight(x, z);
    const farK = 1 - 0.55 * smooth(18, 26, r);
    const h = (0.30 + 0.36 * er() * er()) * (0.72 + 0.58 * cl) * farK;
    const w = 0.050 * (0.72 + 0.6 * er()) * (0.8 + 0.4 * cl);
    dummy.position.set(x, y - 0.012, z);
    dummy.rotation.set(0, er() * Math.PI * 2, 0);
    dummy.scale.set(w, h, h * (0.8 + 0.5 * er()));
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    const dry = er() < 0.14 + 0.32 * fbm2D(x * 0.3 + 9.0, z * 0.3 + 4.0);
    if (dry) tmpC.setRGB(1.45 + 0.35 * er(), 1.02 + 0.25 * er(), 0.62 + 0.15 * er());
    else tmpC.setRGB(0.80 + 0.35 * er(), 0.92 + 0.30 * er(), 0.70 + 0.25 * er());
    mesh.setColorAt(n, tmpC);
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}

// —— 第三层之一：风化苔石（3D Voronoi 平面削切 + FBM 扰动，合并为 1 个 Mesh） ——
function buildMossyRocks(){
  const ico = new THREE.IcosahedronGeometry(1, 2);
  const src = ico.attributes.position.array;
  const posAll = [];
  for (const def of ROCK_DEFS){
    const cy = terrainHeight(def.x, def.z);
    const cs = Math.cos(def.rot), sn = Math.sin(def.rot);
    for (let i = 0; i < src.length; i += 3){
      let x = src[i], y = src[i + 1], z = src[i + 2];
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const n1 = tNoise3(x * 1.7 + def.seed, y * 1.7, z * 1.7 + 3.1) - 0.5;
      const n2 = tNoise3(x * 4.1 + 9.3, y * 4.1 + def.seed, z * 4.1) - 0.5;
      let r = 1 + n1 * 0.42 + n2 * 0.15;
      const p1 = x * 0.72 + y * 0.30 + z * 0.62, p2 = -x * 0.38 + y * 0.42 + z * 0.82;
      if (p1 > 0.50) r *= 1 - Math.min(0.38, (p1 - 0.50) * 1.10);
      if (p2 > 0.56) r *= 1 - Math.min(0.30, (p2 - 0.56) * 1.00);
      const sy = def.s * def.sy;
      const px = x * r * def.s, py = y * r * sy, pz = z * r * def.s;
      posAll.push(def.x + px * cs - pz * sn, cy + py * 0.86 + sy * 0.30, def.z + px * sn + pz * cs);
    }
  }
  ico.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posAll, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.envMapIntensity = 0.35;   // 压低天空环境镜面，避免背阴青石泛蓝塑料感
  mat.onBeforeCompile = shader => {
    shader.uniforms.uCloudCover = uniforms.uCloudCover; shader.uniforms.uCloudTime = uniforms.uTime; shader.uniforms.uPcssSoftness = uniforms.uPcssSoftness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRWorld, vRNrm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRNrm = normalize(mat3(modelMatrix) * objectNormal);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRWorld, vRNrm;
        ${CLOUD_GOBO_GLSL}
        float rNoise(vec3 p){ return 0.55 * cgNoise(p.xz + p.y * 1.7) + 0.45 * cgNoise(p.zx * 2.3 + p.y * 0.9 + 3.1); }
      `)
      .replace('#include <map_fragment>', `
        vec3 rn = normalize(vRNrm);
        float rn1 = rNoise(vRWorld * 2.1 + 0.7), rn2 = cgNoise(vRWorld.xz * 5.2 + vRWorld.y * 3.1);
        // 暖灰褐青石（抵消背阴处偏蓝天光，避免呈现蓝紫塑料感）
        vec3 rockC = mix(vec3(0.250, 0.205, 0.150), vec3(0.560, 0.480, 0.360), rn1 * 0.7 + rn2 * 0.3);
        rockC = mix(rockC, vec3(0.70, 0.62, 0.48), smoothstep(0.72, 0.95, rn2) * 0.35);
        rockC *= 0.72 + 0.55 * cgNoise(vRWorld.xz * 9.0 + vRWorld.y * 5.0);
        // 朝上面青苔 + 石缝/背阴苔
        float rMoss = smoothstep(0.20, 0.75, rn.y) * smoothstep(0.36, 0.66, rNoise(vRWorld * 1.6 + 4.2)) * 0.80;
        vec3 mossC = mix(vec3(0.090, 0.120, 0.042), vec3(0.180, 0.205, 0.078), rn2) * (0.65 + 0.5 * rn1);
        diffuseColor.rgb = mix(rockC, mossC, rMoss);
        // 近地潮气：仅底部贴土处压暗略偏苔绿，向上快速过渡到干燥石面
        float rWet = 1.0 - smoothstep(-0.42, -0.04, vRWorld.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.78, 0.70), rWet * 0.8);
        diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(-0.50, 0.12, vRWorld.y));
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.94, 0.86, rn2), 0.74, rWet * 0.6);
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rGobo = sampleCloudGobo(vRWorld, uCloudTime, uCloudCover);
        reflectedLight.directDiffuse *= rGobo; reflectedLight.directSpecular *= rGobo;
      `);
  };
  mat.customProgramCacheKey = () => 'v14-rocks';
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// —— 第三层之二：树下枯叶 + 草甸零星野花（1 个 InstancedMesh） ——
function buildGroundLitter(){
  const N_LIT = 350, N_FLW = 100, NTOT = N_LIT + N_FLW;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: getLeafAtlas('oak').atlas, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, metalness: 0, color: 0xffffff
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uCloudCover = uniforms.uCloudCover; shader.uniforms.uCloudTime = uniforms.uTime; shader.uniforms.uPcssSoftness = uniforms.uPcssSoftness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLWorld;\nfloat gLeafLum;\n${CLOUD_GOBO_GLSL}`)
      .replace('#include <map_fragment>', `
        vec4 ltx = texture2D(map, vMapUv);
        gLeafLum = dot(ltx.rgb, vec3(0.35, 0.50, 0.22));
        diffuseColor.a = ltx.a;
        diffuseColor.rgb = vec3(1.0);
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = vec3(gLeafLum) * 2.6 * vColor.rgb;
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float lGobo = sampleCloudGobo(vLWorld, uCloudTime, uCloudCover);
        reflectedLight.directDiffuse *= lGobo; reflectedLight.directSpecular *= lGobo;
      `);
  };
  mat.customProgramCacheKey = () => 'v14-litter';
  const mesh = new THREE.InstancedMesh(geo, mat, NTOT);
  const er = mulberry32(555321);
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  let n = 0;
  // 枯叶：树冠投影范围 r < 5.5m，部分飘落到野径上
  let guard = 0;
  while (n < N_LIT && guard < N_LIT * 20){
    guard++;
    const r = Math.sqrt(0.5 * 0.5 + (5.6 * 5.6 - 0.25) * er());
    const a = er() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (rocksNear(x, z, 0.05) && er() < 0.7) continue;
    const y = terrainHeight(x, z) + 0.014 + 0.010 * er();
    dummy.position.set(x, y, z);
    dummy.rotation.set((er() - 0.5) * 0.5, er() * Math.PI * 2, (er() - 0.5) * 0.5);
    const s = 0.085 + 0.085 * er();
    dummy.scale.set(s, 1, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    const k = er();
    if (k < 0.45) tmpC.setRGB(0.52 + 0.25 * er(), 0.34 + 0.14 * er(), 0.15 + 0.08 * er());     // 枯黄褐
    else if (k < 0.82) tmpC.setRGB(0.34 + 0.16 * er(), 0.24 + 0.10 * er(), 0.12 + 0.06 * er()); // 深褐
    else tmpC.setRGB(0.55 + 0.15 * er(), 0.40 + 0.10 * er(), 0.13 + 0.05 * er());              // 赭金
    mesh.setColorAt(n, tmpC);
    n++;
  }
  // 野花：外围草甸中点缀（约 1.5% 草量对应的 100 朵），淡白/淡黄小花瓣
  guard = 0;
  while (n < NTOT && guard < 4000){
    guard++;
    const r = 4.6 + 15.0 * Math.sqrt(er());
    const a = er() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x - pathX(z)) < 0.55 || rocksNear(x, z, 0.15)) continue;
    const y = terrainHeight(x, z) + 0.055 + 0.06 * er();
    dummy.position.set(x, y, z);
    dummy.rotation.set((er() - 0.5) * 0.9, er() * Math.PI * 2, (er() - 0.5) * 0.6);
    const s = 0.045 + 0.045 * er();
    dummy.scale.set(s * 1.25, 1, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    if (er() < 0.55) tmpC.setRGB(0.95, 0.93, 0.84);       // 淡白
    else if (er() < 0.8) tmpC.setRGB(0.96, 0.86, 0.45);   // 淡黄
    else tmpC.setRGB(0.86, 0.80, 0.92);                   // 极淡紫
    mesh.setColorAt(n, tmpC);
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  envRefs.litterMat = mat;
  return mesh;
}

// —— 第三层之三：空气生命微粒（浮尘 / 月夜萤火虫，1 个 Points） ——
function buildAtmosphereParticles(){
  const N = 150;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  const er = mulberry32(424242);
  for (let i = 0; i < N; i++){
    const r = 0.8 + 13.2 * Math.sqrt(er());
    const a = er() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = 0.8 + 8.7 * er() * (0.35 + 0.65 * er()); pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = er();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniforms.uTime, uWarmColor: uniforms.uWarmColor, uNight: uniforms.uNight, uParticlesOn: uniforms.uParticlesOn,
      uSunDir: uniforms.uSunDir
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uNight;
      varying float vSeed; varying vec3 vW;
      void main(){
        vec3 p = position;
        float t = uTime * (0.22 + 0.28 * aSeed);
        p.x += sin(t + aSeed * 31.0) * 0.55 + sin(t * 0.37 + aSeed * 7.0) * 0.40;
        p.y += sin(t * 0.8 + aSeed * 17.0) * 0.32 + (0.35 + 0.65 * aSeed) * uNight * 0.4;
        p.z += cos(t * 0.9 + aSeed * 23.0) * 0.55;
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz; vSeed = aSeed;
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        float sz = mix(1.0, 2.0, aSeed) * (1.0 + uNight * 2.4);
        gl_PointSize = sz * (70.0 / max(1.0, -mv.z));
      }`,
    fragmentShader: `
      uniform float uTime, uNight, uParticlesOn; uniform vec3 uWarmColor, uSunDir;
      varying float vSeed; varying vec3 vW;
      void main(){
        if (uParticlesOn < 0.5) discard;
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.5, 0.05, d);
        vec3 vd = normalize(vW - cameraPosition);
        if (uNight > 0.5){
          // 月夜：暖黄萤火虫，缓缓呼吸明灭
          float blink = 0.30 + 0.70 * pow(0.5 + 0.5 * sin(uTime * (1.3 + vSeed * 2.2) + vSeed * 40.0), 3.0);
          float glow = smoothstep(0.5, 0.0, d); glow *= glow;
          vec3 col = vec3(1.0, 0.76, 0.30) * (core * core * 2.2 + glow * 0.55) * blink;
          gl_FragColor = vec4(col, 1.0);
        } else {
          // 黄金午后 / 晨雾：逆光浮尘与花粉
          float back = pow(clamp(dot(vd, uSunDir), 0.0, 1.0), 3.0);
          float a = core * (0.025 + 0.60 * back);
          gl_FragColor = vec4(uWarmColor * a * 0.55, a);
        }
      }`
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 8;
  return pts;
}

// —— 第四层：双层青黛远山剪影（半径 78m / 132m，高度雾 + 米氏方向散射，1 Draw Call） ——
function buildDistantMountains(){
  const segs = 72;
  const pos = [], aT = [], idx = [];
  const ridge = (th, sd) => {
    let h = 0.42 + 0.30 * Math.sin(th * 3.0 + sd) + 0.17 * Math.sin(th * 7.3 + sd * 2.1)
          + 0.12 * fbm2D(th * 2.2 + sd, sd * 1.7) + 0.17 * Math.abs(Math.sin(th * 5.0 + sd * 0.7));
    return clamp(h, 0.10, 1.0);
  };
  const addRing = (radius, baseH, ampH, sd) => {
    const start = pos.length / 3;
    for (let i = 0; i <= segs; i++){
      const th = i / segs * Math.PI * 2;
      const rv = ridge(th, sd);
      const rr = radius + (rv - 0.5) * radius * 0.10;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      pos.push(x, -4.0, z); aT.push(0);
      pos.push(x, baseH + ampH * rv, z); aT.push(1);
    }
    for (let i = 0; i < segs; i++){
      const a = start + i * 2, b = a + 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };
  addRing(78, 2.2, 10.5, 1.3);
  addRing(132, 5.0, 24.0, 4.7);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMountainScale: uniforms.uMountainScale, uNight: uniforms.uNight,
      uFogCool: atmosUniforms.uFogCool, uFogWarm: atmosUniforms.uFogWarm, uFogParams: atmosUniforms.uFogParams, uSunDir: uniforms.uSunDir
    },
    vertexShader: `
      attribute float aT; uniform float uMountainScale;
      varying vec3 vW; varying float vT;
      void main(){
        vec3 p = position;
        p.y = -4.0 + (p.y + 4.0) * uMountainScale;
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz; vT = aT;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uNight; uniform vec3 uFogCool, uFogWarm, uSunDir;
      varying vec3 vW; varying float vT;
      void main(){
        vec3 vd = normalize(vW - cameraPosition);
        float sunSide = pow(max(dot(vd, uSunDir), 0.0), 3.0);
        float dist = length(vW - cameraPosition);
        // 青黛山体：近处略深、远景更淡；迎光侧染暖金暮霭
        vec3 ridgeCol = mix(vec3(0.022, 0.042, 0.058), vec3(0.060, 0.090, 0.098), vT);
        vec3 col = ridgeCol + uFogWarm * sunSide * 0.10;
        float haze = clamp(0.10 + dist * 0.0012 + (1.0 - vT) * 0.28, 0.0, 0.58);
        vec3 fogCol = mix(uFogCool * 0.30, uFogWarm * 0.42, clamp(sunSide * 0.8 + 0.05, 0.0, 1.0));
        col = mix(col, fogCol, haze);
        col *= mix(1.0, 0.45, uNight);
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -5;
  return mesh;
}

// —— 丁达尔漏光光束：单 Quad、3 层交错径向光束、加法混合，仅逆光且雾浓时若隐若现（1 Draw Call） ——
function buildLightShafts(){
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: uniforms.uTime, uShaftK: { value: 0.0 }, uWarmColor: uniforms.uWarmColor },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime, uShaftK; uniform vec3 uWarmColor; varying vec2 vUv;
      float shHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float shNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float a = atan(p.y, p.x);
        float beams = 0.0;
        beams += pow(max(0.0, sin(a * 7.0 + shNoise(vec2(a * 2.0, uTime * 0.05)) * 4.0 + uTime * 0.03)), 6.0);
        beams += 0.7 * pow(max(0.0, sin(a * 13.0 - uTime * 0.04 + 1.7)), 9.0);
        beams += 0.5 * pow(max(0.0, sin(a * 23.0 + uTime * 0.02 + 4.1)), 14.0);
        float radial = smoothstep(1.0, 0.05, r) * smoothstep(0.02, 0.16, r);
        float dust = 0.55 + 0.45 * shNoise(p * 7.0 + vec2(uTime * 0.03, 0.0));
        float al = beams * radial * dust * uShaftK;
        gl_FragColor = vec4(uWarmColor * al, al);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.visible = false;
  return mesh;
}

function buildEnvironment(){
  const g = new THREE.Group(); g.name = 'environment';
  envRefs.group = g;
  envRefs.grass = buildGrassMeadow(); g.add(envRefs.grass);
  envRefs.rocks = buildMossyRocks(); g.add(envRefs.rocks);
  envRefs.litterMesh = buildGroundLitter(); g.add(envRefs.litterMesh);
  envRefs.particles = buildAtmosphereParticles(); g.add(envRefs.particles);
  envRefs.mountains = buildDistantMountains(); g.add(envRefs.mountains);
  envRefs.shafts = buildLightShafts(); g.add(envRefs.shafts);
  scene.add(g);
  applyEnvLive();
}
function applyEnvLive(){
  if (envRefs.grass) envRefs.grass.count = clamp(Math.round(Number(P.grassDensity) || 0), 0, 30000);
}
let _envViewDir = null;
function updateEnvFrame(t){
  skyUniforms.uSkyTime.value = t;
  const sh = envRefs.shafts; if (!sh) return;
  const sd = uniforms.uSunDir.value;
  const L = LIGHTING[lightKey] || LIGHTING.golden;
  if (!_envViewDir) _envViewDir = new THREE.Vector3();
  camera.getWorldDirection(_envViewDir);
  const toward = Math.max(0, -_envViewDir.dot(sd));
  const fogGate = smooth(0.0025, 0.008, P.fogDensity);
  const k = (L.shaftK || 0.3) * Math.pow(toward, 4.0) * fogGate;
  sh.visible = k > 0.002;
  if (sh.visible){
    sh.position.copy(camera.position).addScaledVector(sd, 60);
    sh.quaternion.copy(camera.quaternion);
    sh.scale.setScalar(44);
    sh.material.uniforms.uShaftK.value = k;
  }
}
function refreshEnvLitterAtlas(){
  if (envRefs.litterMat){
    envRefs.litterMat.map = getLeafAtlas('oak').atlas;
    envRefs.litterMat.needsUpdate = true;
  }
}

/* ============ 13. Botanical Atelier UI ============ */

/* ============ 13. Botanical Atelier：五层参数 / 公式双向联动 ============ */
const TABS = [
  { id:'form', label:'形态', groups:[
    { id:'g-trunk', title:'主干与露根', items:[
      { k:'crown', label:'冠形包络', sym:'R_env(h)', type:'select', f:'f-env',
        opts:[['dome','穹顶阔叶 · Dome'],['cone','圆锥针叶 · Cone'],['umbrella','伞形垂冠 · Umbrella']], rebuild:true },
      { k:'lean', label:'主干倾角', sym:'θ_lean', min:0, max:0.45, step:0.01, rebuild:true, f:'f-trunk', desc:'0 为笔直，0.45 约 26° 斜干' },
      { k:'curve', label:'主干预弯幅', sym:'A_curve', min:0, max:1, step:0.02, rebuild:true, f:'f-trunk', desc:'沿主干叠加 S 形侧弯，塑造斜干与苍劲古树' },
      { k:'gnarl', label:'枝干扭曲度', sym:'γ_gnarl', min:0.05, max:0.85, step:0.02, rebuild:true, f:'f-trunk' },
      { k:'trunk', label:'主干基部半径', sym:'R₀', min:0.14, max:0.50, step:0.01, rebuild:true, f:'f-pipe' },
      { k:'trunkH', label:'枝下高', sym:'H_trunk', min:1.8, max:5.2, step:0.1, rebuild:true, f:'f-env' },
      { k:'rootFlare', label:'根颈膨大系数', sym:'k_flare', min:0, max:0.9, step:0.02, rebuild:true, f:'f-root' },
      { k:'rootCount', label:'露根数量', sym:'N_root', min:0, max:8, step:1, rebuild:true, f:'f-root', desc:'0 隐藏；5~7 条板根拱出地表再斜插入土' },
      { k:'rootLen', label:'露根伸展', sym:'L_root', min:0.5, max:2.4, step:0.05, rebuild:true, f:'f-root' },
      { k:'pipeExp', label:'达芬奇管道指数', sym:'n', min:1.7, max:2.8, step:0.05, rebuild:true, f:'f-pipe', desc:'越大，母枝相对子枝越粗壮' }
    ]},
    { id:'g-crown', title:'大枝骨架', items:[
      { k:'limbs', label:'一级主枝数', sym:'N_limb', min:3, max:8, step:1, rebuild:true, f:'f-env' },
      { k:'crownW', label:'冠幅宽高比', sym:'W_crown', min:0.75, max:1.35, step:0.01, rebuild:true, f:'f-env' },
      { k:'crownH', label:'冠高比例', sym:'H_crown', min:0.80, max:1.30, step:0.01, rebuild:true, f:'f-env' },
      { k:'apical', label:'顶端优势', sym:'α_apical', min:0.15, max:0.90, step:0.02, rebuild:true, f:'f-env' },
      { k:'angle', label:'分枝偏角', sym:'θ_branch', min:0.35, max:1.30, step:0.02, rebuild:true, f:'f-env' },
      { k:'pBranch', label:'分枝概率', sym:'p_b', min:0.15, max:0.78, step:0.02, rebuild:true, f:'f-env' },
      { k:'gravity', label:'枝条重力', sym:'g_b', min:-0.15, max:0.85, step:0.02, rebuild:true, f:'f-env' }
    ]},
    { id:'g-bark', title:'树皮凹凸与实拍贴图', items:[
      { k:'barkRelief', label:'树皮凹凸深度', sym:'δ_bark', min:0, max:2, step:0.02, live:true, f:'f-normal',
        desc:'0ms Uniform 实时：法线起伏 / 视差深度 / 裂谷微阴影联动；为 0 时退回光滑圆柱' }
    ]}
  ]},
  { id:'leaf', label:'叶冠', groups:[
    { id:'g-leaf-ind', title:'叶片朝向与个体形态', items:[
      { k:'phototropism', label:'趋光叶镶嵌度', sym:'τ_photo', min:0, max:1, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：0 保持放射叶面 → 1 叶柄扭转把叶面正面朝向局部最优受光向量（瓦片状叶镶嵌）' },
      { k:'phylloSpread', label:'叶序展开角', sym:'φ_spread', min:0.35, max:1.15, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：沿 137.508° 黄金角螺旋的叶柄外展张角缩放；基部舒展、顶梢收拢' },
      { k:'bioJitter', label:'生物微扰度', sym:'ξ_bio', min:0, max:0.6, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：在植物学秩序上叠加 ±12° 级滚转与方位微扰，破除机械感' },
      { k:'leafSizeVar', label:'单叶尺寸离散度', sym:'σ_size', min:0, max:0.65, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：沿枝梢尺寸包络 ×(1 ± σ_size) 个体离散（钳制 0.35~1.85）' },
      { k:'leafAspect', label:'单叶长宽比', sym:'γ_aspect', min:0.5, max:1.6, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：沿叶宽方向拉伸 / 收窄；樱柳 0.85 呈细长披针形' },
      { k:'leafColorVar', label:'簇内单叶色差', sym:'σ_col', min:0, max:0.6, step:0.01, live:true, f:'f-leafrand',
        desc:'0ms 实时：同簇单叶明度 ±12% 与冷暖微偏，打破整簇一色' }
    ]},
    { id:'g-clump', title:'叶团密度与重叠', items:[
      { k:'atlas', label:'叶枝贴图', sym:'Atlas', type:'select', f:'f-atlas',
        opts:[['oak','阔叶橡树 · 波瓣叶'],['pine','黑松云片 · 辐射松针'],['willow','垂枝樱柳 · 细长柳叶']], rebuild:true },
      { k:'clumpTarget', label:'叶团数量上限', sym:'N_clump', min:0, max:150, step:2, rebuild:true, f:'f-clump' },
      { k:'clumpScale', label:'叶团空间尺度', sym:'S_clump', min:0.4, max:1.8, step:0.04, rebuild:true, f:'f-clump' },
      { k:'pack', label:'叶团重叠度', sym:'ρ_pack', min:0.15, max:1.0, step:0.02, rebuild:true, f:'f-pack', desc:'与叶团尺度解耦；越高，邻团越能交错嵌套' },
      { k:'flat', label:'叶团扁平度', sym:'κ_flat', min:0.35, max:1.0, step:0.02, rebuild:true, f:'f-clump', desc:'0.45 云片状 · 0.95 饱满圆团' },
      { k:'exposureCut', label:'内腔留白阈值', sym:'E_cut', min:0.0, max:0.55, step:0.02, rebuild:true, f:'f-env', desc:'越高，内腔越通透、越能透出主干' }
    ]},
    { id:'g-fork', title:'团内分叉与叶量', items:[
      { k:'forks1', label:'一级分叉数', sym:'N_fork1', min:2, max:8, step:1, rebuild:true, f:'f-fork' },
      { k:'forks2', label:'二级细叉数', sym:'N_fork2', min:0, max:3, step:1, rebuild:true, f:'f-fork' },
      { k:'forkAngle', label:'分叉张角', sym:'θ_fork', min:0.35, max:1.15, step:0.02, rebuild:true, f:'f-fork' },
      { k:'coreFill', label:'团心暗叶填充', sym:'α_core', min:0, max:1, step:0.02, rebuild:true, f:'f-fork' },
      { k:'cardsTip', label:'每梢叶簇数', sym:'N_card', min:1, max:5, step:1, rebuild:true, f:'f-fork' },
      { k:'leafSize', label:'叶片尺寸', sym:'S_leaf', min:0.24, max:0.78, step:0.02, rebuild:true, f:'f-frame' }
    ]},
    { id:'g-shade', title:'叶色、姿态与成熟度', items:[
      { k:'curl', label:'叶片拱曲度', sym:'κ_curl', min:0, max:1, step:0.02, rebuild:true, f:'f-frame' },
      { k:'hue', label:'基础色相', sym:'H₀', min:0.04, max:0.42, step:0.005, rebuild:true, f:'f-frame', desc:'0.08 秋赭 · 0.27 阔叶绿 · 0.34 松青' },
      { k:'hueVar', label:'色相离散度', sym:'σ_H', min:0, max:0.08, step:0.002, rebuild:true, f:'f-frame', desc:'同一棵树上团簇间的自然色差' },
      { k:'maturityContrast', label:'外嫩内老对比', sym:'κ_M', min:0, max:1.6, step:0.05, rebuild:true, f:'f-mature' },
      { k:'droop', label:'叶片重力下弯', sym:'d_leaf', min:0, max:0.45, step:0.01, rebuild:true, f:'f-frame' },
      { k:'gravExtra', label:'垂瀑附加重力', sym:'g_extra', min:0, max:1.5, step:0.05, rebuild:true, f:'f-frame' },
      { k:'normalBlend', label:'球形法线混合', sym:'β_norm', min:0, max:0.85, step:0.02, rebuild:true, f:'f-normal', desc:'越高越有云团整体体积；v13 默认 0.34，让每片单叶各自吃光出碎光斑' }
    ]}
  ]},
  { id:'light', label:'光影环境', groups:[
    { id:'g-sun', title:'太阳与大气', items:[
      { k:'sunElev', label:'太阳仰角', sym:'φ_sun', min:6, max:78, step:1, light:true, rebake:true, f:'f-light', unit:'°' },
      { k:'sunAzim', label:'太阳方位角', sym:'λ_sun', min:-180, max:180, step:2, light:true, rebake:true, f:'f-light', unit:'°' },
      { k:'sunInt', label:'主光强度', sym:'I_sun', min:0.4, max:4.8, step:0.05, light:true, f:'f-light' },
      { k:'exposure', label:'电影曝光', sym:'EV', min:0.65, max:1.50, step:0.02, light:true, f:'f-light' },
      { k:'fogDensity', label:'大气雾浓度', sym:'σ_fog', min:0, max:0.032, step:0.0005, light:true, f:'f-light' }
    ]},
    { id:'g-env', title:'自然环境', items:[
      { k:'grassDensity', label:'草甸密度', sym:'N_grass', min:0, max:30000, step:500, live:true, f:'f-pcss',
        desc:'0ms 实时：实例化风吹草甸根数（上限 30000），0 隐藏草甸' },
      { k:'cloudCover', label:'云层与移云光影', sym:'C_cloud', min:0, max:1, step:0.02, live:true, f:'f-pcss',
        desc:'0ms 实时：天空双层云的覆盖率 + 地表/树冠移云光影（Cloud Gobo）强度' },
      { k:'mountainScale', label:'远山起伏高度', sym:'H_mount', min:0, max:1.8, step:0.05, live:true, f:'f-pcss',
        desc:'0ms 实时：双层青黛远山剪影高度缩放' },
      { k:'particlesOn', label:'浮尘 / 萤火虫', sym:'P_air', type:'select', live:true, f:'f-pcss',
        opts:[['1','开启 · 逆光浮尘 / 月夜萤火'],['0','关闭']], desc:'黄金午后与晨雾为逆光浮尘，月夜自动切换为明灭萤火虫' },
      { k:'pcssSoftness', label:'阴影柔和度', sym:'σ_pcss', min:0.2, max:2, step:0.05, live:true, f:'f-pcss',
        desc:'0ms 实时：6 采样 PCSS 接触硬化软阴影的半影宽度（贴地锐利、离地弥散）' }
    ]},
    { id:'g-air', title:'着色与风动', items:[
      { k:'sssStr', label:'逆光透射强度', sym:'I_sss', min:0, max:3.5, step:0.05, light:true, f:'f-normal' },
      { k:'rimStr', label:'边缘天光强度', sym:'I_rim', min:0, max:1.2, step:0.02, light:true, f:'f-normal' },
      { k:'wind', label:'阵风强度', sym:'W', min:0, max:1.6, step:0.02, light:true, f:'f-wind' }
    ]}
  ]},
  { id:'math', label:'公式' }
];

const PARAM_TAB = {};
for (const tab of TABS){
  if (!tab.groups) continue;
  for (const grp of tab.groups) for (const it of grp.items) PARAM_TAB[it.k] = tab.id;
}
function findControl(k){
  for (const tab of TABS){
    if (!tab.groups) continue;
    for (const grp of tab.groups){
      const item = grp.items.find(it => it.k === k);
      if (item) return { tab: tab.id, grp, item };
    }
  }
  return null;
}
const openGroups = {};
let lastTouchedKey = null;

/* ---------- 公式卡片 ---------- */
function renderFormulas(){
  const fv = (k, text) => `<button type="button" class="fv" data-jump="${PARAM_TAB[k] || 'form'}:${k}" title="点击跳转到该参数">${text}</button>`;
  const I = k => Math.round(Number(P[k]));
  const F2 = k => Number(P[k]).toFixed(2);
  const F3 = k => Number(P[k]).toFixed(3);
  const F4 = k => Number(P[k]).toFixed(4);
  const envEq = P.crown === 'cone'
    ? `R_env(h) = 0.96·(1 − h) + 0.08`
    : (P.crown === 'umbrella'
      ? `R_env(h) = 1.06·sin(π·(h − 0.20)/1.38)^0.42`
      : `R_env(h) = 0.90·sin(π·h^0.62)^0.72 + 0.08`);
  const cards = [
    ['f-root', '01', '露根拱地与根际接触影', '根际', `
      N_root = ${fv('rootCount', I('rootCount'))} · L_root = ${fv('rootLen', F2('rootLen'))} m · k_flare = ${fv('rootFlare', F2('rootFlare'))}<br>
      y(u) = y₀(1−u)^2.1 + arch·sin(πu′) − 0.46·u^2.55<br>
      AO_ground = smoothstep(ρ_reach, 0.10·ρ_reach, r_ground)`,
      `沿根颈按 6 个非均匀方位抽出拱形板根，约在 0.6 处触地并斜插入土；地面着色器同步叠加随根幅自适应的柔和暗影与苔色过渡。`],
    ['f-pipe', '02', '达芬奇管道模型', '骨架粗细', `
      R_parent = ( Σ R_child ^ ${fv('pipeExp', F2('pipeExp'))} )^(1 / ${F2('pipeExp')})<br>
      R₀ = ${fv('trunk', F2('trunk'))} m · (1 + ${fv('rootFlare', F2('rootFlare'))}·flare²)`,
      `叶团载荷自底向上累加，并施加锥度平滑下限；主干老皮深褐粗裂，二级以上细枝渐变为灰褐半光滑树皮。`],
    ['f-trunk', '03', '主干倾斜与 S 弯', '主干形态', `
      slope(t) = tan(θ_lean) + A_curve·1.55·cos(2πt) + γ_gnarl·noise<br>
      θ_lean = ${fv('lean', F2('lean'))} rad · A_curve = ${fv('curve', F2('curve'))} · γ_gnarl = ${fv('gnarl', F2('gnarl'))}`,
      `倾角决定主干整体偏向；S 弯项沿高度以余弦导数起伏，在主干上形成一正一反的自然侧弯；扭曲噪声逐段累积。`],
    ['f-env', '04', '冠形包络与外密内疏', '枝冠骨架', `
      ${envEq} · 包络型 ${fv('crown', String(P.crown))}<br>
      R_max = 5.0 · ${fv('crownW', F2('crownW'))} = ${(5 * P.crownW).toFixed(2)} m · H_top = 12 · ${fv('crownH', F2('crownH'))} = ${(12 * P.crownH).toFixed(2)} m<br>
      E = 0.56·max(r/R_env, h^1.32) + 0.44·e^(−0.04·occ) · 留叶 E ≥ ${fv('exposureCut', F2('exposureCut'))}<br>
      N_limb = ${fv('limbs', I('limbs'))} · α_apical = ${fv('apical', F2('apical'))} · θ_branch = ${fv('angle', F2('angle'))} · p_b = ${fv('pBranch', F2('pBranch'))} · g_b = ${fv('gravity', F2('gravity'))} · H_trunk = ${fv('trunkH', Number(P.trunkH).toFixed(1))} m`,
      `24³ 体素上方遮挡 + 径向冠壳比共同决定暴露度；外缘优先留叶，内腔按阈值留白以透出主干。`],
    ['f-clump', '05', '叶团配额与扁平尺度', '叶团结构', `
      N_clump = ${fv('clumpTarget', I('clumpTarget'))} · S_clump = ${fv('clumpScale', F2('clumpScale'))} · κ_flat = ${fv('flat', F2('flat'))}<br>
      r = 0.82 · S_clump · rand(0.80, 1.04) · r_y = r · (0.42 + 0.60·κ_flat)<br>
      q_bough = ceil(1.12 · N_clump · span_b / Σ span)`,
      `按一级大枝空间跨度分配软配额；叶团三轴按 κ_flat 压扁成云片或撑成圆团，是松树云片层叠感的关键。骨架只保留通往叶团的枝链，没有叶团的末端小枝一律剪除。`],
    ['f-pack', '06', '叶团重叠度（解耦泊松间距）', '密度控制', `
      gap = (r_A + r_B) · (1.42 − 1.06·${fv('pack', F2('pack'))}) · 0.80^pass · {0.84 同枝, 1.0 异枝}<br>
      ρ_pack = ${F2('pack')} 与 S_clump 完全解耦；不足目标数时自动执行 0.80^pass 逐轮松弛`,
      `ρ_pack 越高，基准间距越小、允许相邻叶团交错嵌套，彻底消除“团大就筛掉一半”的秃斑；内腔候选仅在松弛轮补位。`],
    ['f-fork', '07', '团内二级分叉与暗核填充', '微枝结构', `
      N_fork1 = ${fv('forks1', I('forks1'))} 根一级分叉（主梗黄金角出枝）· N_fork2 = ${fv('forks2', I('forks2'))} 根二级细叉 · θ_fork = ${fv('forkAngle', F2('forkAngle'))} rad<br>
      n_core = round(2 + 6·${fv('coreFill', F2('coreFill'))}) = ${Math.round(2 + 6 * P.coreFill)} 簇暗核叶 · N_card = ${fv('cardsTip', I('cardsTip'))} 簇 / 梢（每簇 12 片独立单叶）`,
      `每团 = 1 根托枝 + N_fork1 根一级分叉 + N_fork2 根二级细叉；团心由粗大暗叶簇封实，外缘只留轻盈叶梢，托枝与二级细叉全部 6 边管（省约 50% 顶点）；二级细叉末梢之外全部按黄金角 3D 螺旋挂 12 叶簇。`],
    ['f-leafrand', '08', '黄金角叶序与叶柄趋光扭转（叶镶嵌）', '叶序', `
      φ_j = j·2.39996323 (137.508°) + φ_seed · u_j=(j+0.5)/12 · j=0..11<br>
      θ_j = clamp((0.92 − 0.46·u^1.15)·${fv('phylloSpread', F2('phylloSpread'))} + mix(−0.14,0.18,E) ± 0.26·${fv('bioJitter', F2('bioJitter'))}, 0.14, 1.40)<br>
      Z_ideal = norm(L_opt − (L_opt·Y)Y) · Z = norm(mix(Z_raw, Z_ideal, ${fv('phototropism', F2('phototropism'))})) · roll = ±12°·${fv('bioJitter', F2('bioJitter'))}<br>
      S_shoot = (0.64 + 0.48·sin(π·u^0.76))·mix(1.14, 0.92, E)·(1 ± ${fv('leafSizeVar', F2('leafSizeVar'))})<br>
      γ_aspect = ${fv('leafAspect', F2('leafAspect'))} · σ_col = ${fv('leafColorVar', F2('leafColorVar'))} · q=⌊4h⌋, flip=[h>0.5]<br>
      p = [X_f, Y, Z_f]·( ${fv('leafAspect', F2('leafAspect'))}x, y−a_droop·v², z )·S_shoot + (r_stem cosφ, 0.36u, r_stem sinφ)`,
      `85% 植物学秩序 + 15% 受控生物微扰：每簇 12 片独立单叶按 137.508° 黄金角螺旋着生，叶柄外展基部大、顶梢收拢；固定叶柄轴 Y，把叶面法线 Z 绕 Y 朝簇局部最优受光向量 L_opt（天光 + 树冠径向 + 团簇径向）扭转，形成外冠瓦片状叶镶嵌；阳生叶更陡更小（×0.92）、阴生叶更平更大（×1.14）。三树种预设：橡树 τ 0.82 / 0.78 / 0.24，黑松 0.56 / 0.88 / 0.18（莲座轮生针簇），樱柳 0.72 / 0.58 / 0.22。全部 Uniform，0ms 实时；depthMat 同步同一变换。`],
    ['f-frame', '09', '单叶折面与贴枝承光坐标系', '叶片姿态', `
      Y = norm(0.86·T_twig + side + (w_up − w_grav)·U) · X = norm(N_target × Y) · Z = Y × X<br>
      折面 z = κ_curl·[ eL·|x|·(1−0.55y) − tD·y² ] · κ_curl = ${fv('curl', F2('curl'))}<br>
      x → x·γ_aspect · y → y − a_droop·v² （单叶局部先变形，再随机旋转）<br>
      h = ${fv('hue', F3('hue'))} + σ_H·ξ + 0.026(1−M) − 0.044M · σ_H = ${fv('hueVar', F3('hueVar'))}<br>
      S_leaf = ${fv('leafSize', F2('leafSize'))} m · d_leaf = ${fv('droop', F2('droop'))} · g_extra = ${fv('gravExtra', F2('gravExtra'))}`,
      `叶簇实例纵轴顺小枝切向，正面经施密特正交化朝向天空与团外；单叶 3×2 折面由 κ_curl 控制中脉微折、叶缘兜起与叶尖微垂。下垂量 a_droop 在随机旋转之前沿叶身施加（修复 v12 旋转后再下垂导致横斜叶片被拉变形的顺序问题），法线随单叶同步旋转；κ_curl 控制单叶折面深度，σ_H 给团簇间注入自然色差。`],
    ['f-atlas', '10', '四象限实拍单叶图集（双贴图打包）', '图集', `
      Q0~Q3 = 4 片独立单叶 / 针束（逐叶随机象限 + 镜像）<br>
      uv_atlas = (flip ? 1−u : u, v)·0.5 + (mod(q, 2), floor(q / 2))·0.5 · Atlas = ${fv('atlas', String(P.atlas))}<br>
      Tex① = 实拍 RGBA（4px 溢色外扩）· Tex② = RG 叶脉/叶缘法线 · B 透光厚度 0.25~0.85 · A 微粗糙 0.38~0.62`,
      `textures/ 内 3 张 1024² 透明单叶图集（橡树波瓣叶 / 黑松针束+木质叶鞘 / 樱柳披针叶）与 3 张 1024² 无缝树皮实拍；http(s) 下自动探测 ./textures，file:// 受限时静默回退程序化贴图，并可在面板顶部「载入贴图包 / 选文件夹 / 直接拖入」本地导入。透明 PNG 运行时再补 4px RGB 溢色外扩，并由叶脉亮度梯度 + 距离变换派生切线法线、透光厚度与微粗糙度（每类只加载 1 张实拍图）。二级细叉仍按黄金角 3D 螺旋排叶，另留 15% 径向迎面托叶撑起侧视剪影。`],
    ['f-mature', '11', '叶龄成熟度 M（外嫩内老 6 通道）', '生理梯度', `
      M₀ = 1 − (0.45·E + 0.34·h + 0.21·layer) + 0.24·[core]<br>
      M = clamp(0.5 + (M₀ − 0.5)·${fv('maturityContrast', F2('maturityContrast'))}, 0, 1)<br>
      roughness = mix(0.46, 0.82, M)`,
      `M→0：外顶新叶浅亮、柔韧、微蜡光、高透；M→1：团心与内底老叶深暗、硬挺、哑光、低透。`],
    ['f-normal', '12', '三层混合法线 · 镜面遮蔽 · 树皮凹凸', '艺术着色', `
      N_final = norm(${fv('normalBlend', F2('normalBlend'))}·N_sphere + ${(1 - P.normalBlend).toFixed(2)}·N_geo + 0.60·N_detail·[d < 11m])<br>
      wax = N_fine·H^mix(96,48,M) · I_wax 0.14 橡 / 0.08 松 · sss_back ×1.45 · r_back ≥ 0.82<br>
      specAO = clamp((ndotv + ao)^(2^(−16r − 1)) − 1 + ao, 0, 1) · L_multi = albedo^1.55·1.25·(1−smoothstep(0.15,0.65,ndotl))·(0.35+0.45·vAO)<br>
      I_sss = ${fv('sssStr', F2('sssStr'))}·max(−V·L,0)^2.8·thick^1.35 · I_rim = ${fv('rimStr', F2('rimStr'))}·(1 − |N·V|)³<br>
      δ_bark = ${fv('barkRelief', F2('barkRelief'))} → 法线切向 ×δ · 视差 0.048/0.024×δ · 微阴影 0.62×δ · 树干位移 ±5.5%·δ`,
      `β_norm 下调至 ~0.34：漫反射保留云团体积大关系，高光与受光逐片单叶独立（碎光斑）；蜡质高光压窄压暗、叶背降饱和 22% 且哑光 SSS ×1.45；实拍树皮派生高度场驱动 18 边树干 ±5.5% 轮廓位移、双半径强法线、26m 视差与 1 步裂谷微阴影，全部随 δ_bark 实时联动。`],
    ['f-light', '13', '日光方位、大气雾与 HDR 合成', '光影氛围', `
      φ_sun = ${fv('sunElev', I('sunElev'))}° · λ_sun = ${fv('sunAzim', I('sunAzim'))}° · I_sun = ${fv('sunInt', F2('sunInt'))}<br>
      EV = ${fv('exposure', F2('exposure'))} · σ_fog = ${fv('fogDensity', F4('fogDensity'))}<br>
      fog = 1 − e^(−d·σ(0.30 + 0.70·e^(−0.16y))) · mie = max(V·L, 0)^6`,
      `天空用逆 ACES 反解为线性 HDR 并 PMREM 烘焙；场景渲染到 HalfFloat HDR 缓冲（1024² 动态贴合阴影视锥），仅对阈值 1.05 以上的太阳盘与叶面高光做半分辨率 Bloom，末段统一 ACES + 暗角 + 1.5% 胶片颗粒；雾在低处更浓、迎光暖金、背光冷青。`],
    ['f-wind', '14', '阵风包络与弧长守恒摆动', '物理风动', `
      A = ${fv('wind', F2('wind'))}·gust(p, t)·flex·(0.14·sin_s + 0.05·sin_m)<br>
      Δp = (A, −A² / (2L), 0.42·A)`,
      `托枝、二级细叉与叶簇共享同一团枢轴 aPivot 与 aFlex，大风下整团同步摇曳、不拉伸脱节；嫩叶抖动幅度是老叶的 3 倍；草甸共享同一 uWind/uTime 做双频草浪。`],
    ['f-pcss', '15', 'PCSS 接触硬化软阴影 · 移云光影 · AgX', '光影环境', `
      r_pen = clamp((z_recv − d_blk)/d_blk · 26 · ${fv('pcssSoftness', F2('pcssSoftness'))}, 0.55σ, 8σ) · 4 采样 Blocker + 6 采样旋转泊松 PCF<br>
      gobo = mix(1, 0.56, smoothstep(0.68−0.35·${fv('cloudCover', F2('cloudCover'))}, 0.88−0.25·C, fbm₂(p·0.024 + wind·t·0.016)))<br>
      N_grass = ${fv('grassDensity', I('grassDensity'))} · H_mount = ${fv('mountainScale', F2('mountainScale'))} · P_air = ${fv('particlesOn', String(P.particlesOn))}<br>
      col = lin2sRGB( AgX( (scene + bloom·0.22) · EV/0.6 ) ) · EV = ${fv('exposure', F2('exposure'))}`,
      `日影 2048² 动态贴冠；6 采样 PCSS 让树影贴地锐利、远离接触点柔和弥散；移云光影乘在所有受光材质的太阳直接光项上，云影缓慢掠地；天空为卷云 + 积云双层程序化云并实时重烘 PMREM；AgX 取代 ACES 消除高光荧光黄漂移，高光柔和去饱和、暗部保留深翠绿；四层环境（土丘野径 / 草甸 / 青石落叶野花微粒 / 双层远山）与丁达尔漏光随三套氛围预设联动。`]
  ];
  return cards.map(([id, idx, title, tag, eq, note]) => `<div class="formula-card" id="${id}" data-card="${id}">
    <div class="formula-head"><span class="formula-name">${title}</span><span class="formula-meta"><span class="formula-tag">${tag}</span><span class="formula-idx">${idx}</span></span></div>
    <div class="formula-eq">${eq.replace(/\n\s+/g, '<br>').replace(/(<br>)+/g, '<br>').replace(/^<br>|<br>$/g, '')}</div>
    <div class="formula-note">${note}</div>
  </div>`).join('');
}
function bindFormulaJumps(){
  panelBody.querySelectorAll('.fv[data-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.jump.split(':')[1];
      jumpToParam(k);
    });
  });
}

/* ---------- 参数控件 ---------- */
const CHEV_SVG = `<svg class="acc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
const SEL_CHEV = `<svg class="sel-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>`;

function fmtVal(it, v){
  const n = Number(v);
  if (it.step < 0.002) return n.toFixed(4);
  if (it.step < 0.01) return n.toFixed(3);
  if (it.step < 0.05) return n.toFixed(2);
  if (it.step < 1) return n.toFixed(1);
  return String(Math.round(n));
}
function renderControl(it){
  const label = `<span class="ctrl-name">${it.label}</span>`;
  const sym = `<button class="sym" type="button" data-sym="${it.k}" data-f="${it.f}" title="查看关联公式">${it.sym}</button>`;
  if (it.type === 'select'){
    return `<div class="ctrl" data-ctrl="${it.k}">
      <div class="ctrl-head">${label}<span class="ctrl-tools">${sym}</span></div>
      <div class="select-wrap"><select data-k="${it.k}" aria-label="${it.label}">${it.opts.map(([v, t]) => `<option value="${v}" ${P[it.k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>${SEL_CHEV}</div>
    </div>`;
  }
  const val = Number(P[it.k]);
  const pct = clamp((val - it.min) / (it.max - it.min), 0, 1) * 100;
  return `<div class="ctrl" data-ctrl="${it.k}">
    <div class="ctrl-head">${label}<span class="ctrl-tools">${sym}<button class="val" type="button" data-val="${it.k}" title="双击还原默认值">${fmtVal(it, val)}${it.unit || ''}</button></span></div>
    <input class="range" type="range" data-k="${it.k}" min="${it.min}" max="${it.max}" step="${it.step}" value="${val}" style="--p:${pct.toFixed(2)}%" aria-label="${it.label}">
    ${it.desc ? `<div class="ctrl-desc">${it.desc}</div>` : ''}
  </div>`;
}

const panelBody = document.getElementById('panel-body');
function renderPanel(){
  if (activeTab === 'math'){
    panelBody.innerHTML = renderFormulas();
    bindFormulaJumps();
    return;
  }
  const tab = TABS.find(t => t.id === activeTab);
  let html = texBarHtml();
  if (activeTab === 'light'){
    html += `<div class="preset-strip">` + Object.entries(LIGHTING).map(([k, L]) =>
      `<button type="button" class="preset-btn ${k === lightKey ? 'on' : ''}" data-preset="${k}">${L.label}</button>`).join('') + `</div>`;
  }
  for (const grp of tab.groups){
    const open = openGroups[grp.id] !== false;
    html += `<section class="acc ${open ? '' : 'collapsed'}" data-grp="${grp.id}">
      <button class="acc-head" type="button" data-grp-toggle="${grp.id}">
        <span>${grp.title}</span><span class="acc-right"><span class="acc-count">${grp.items.length}</span>${CHEV_SVG}</span>
      </button>
      <div class="acc-body"><div class="acc-inner"><div class="acc-inner-pad">`;
    for (const it of grp.items) html += renderControl(it);
    html += `</div></div></div></section>`;
  }
  panelBody.innerHTML = html;
  bindPanelEvents();
  updateTexBar();
}
function texBarHtml(){
  return `<div class="tex-bar" id="tex-bar">
    <span class="tex-dot" id="tex-dot"></span>
    <span class="tex-info"><b>实拍贴图 · WebP 按需</b><span id="tex-status">…</span></span>
    <span class="tex-btns">
      <button type="button" class="tex-btn" id="btn-tex-files" title="多选 textures/ 中的 6 张贴图；也可直接把文件或文件夹拖进窗口">载入贴图包</button>
      <button type="button" class="tex-btn subtle" id="btn-tex-dir" title="选择整个 textures 文件夹（Chrome / Edge / Safari）">选文件夹</button>
    </span>
  </div>`;
}
function texStatusText(){
  const n = photoCount();
  if (n > 0){
    const vals = Object.values(photoStatus.bark).concat(Object.values(photoStatus.leaf));
    const src = vals.includes('local') ? '本地导入' : (vals.includes('auto') ? 'WebP 按需' : '内置实拍');
    const res = textureResOf(P.atlas);
    const resText = res === 'procedural' ? '程序化回退' : res === '1024' ? '1024²' : res === '512' ? '512² 快速版' : '512²→1024² 升级中';
    return `${n}/6 已启用 · ${src} · ${resText}`;
  }
  return '程序化贴图回退 · 可点此载入或拖入';
}
function updateTexBar(){
  const st = document.getElementById('tex-status');
  if (st) st.textContent = texStatusText();
  const dot = document.getElementById('tex-dot');
  if (dot) dot.classList.toggle('on', photoCount() > 0);
}

function bindPanelEvents(){
  const btFiles = panelBody.querySelector('#btn-tex-files');
  if (btFiles) btFiles.addEventListener('click', () => document.getElementById('tex-files').click());
  const btDir = panelBody.querySelector('#btn-tex-dir');
  if (btDir) btDir.addEventListener('click', () => document.getElementById('tex-dir').click());
  panelBody.querySelectorAll('[data-grp-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.grpToggle;
      const sec = btn.closest('.acc');
      const collapsed = sec.classList.toggle('collapsed');
      openGroups[id] = !collapsed;
    });
  });
  panelBody.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => selectLightingPreset(btn.dataset.preset));
  });
  panelBody.querySelectorAll('[data-sym]').forEach(btn => {
    btn.addEventListener('click', () => jumpToFormula(btn.dataset.f));
  });
  panelBody.querySelectorAll('select[data-k]').forEach(sel => {
    sel.addEventListener('change', () => {
      const k = sel.dataset.k;
      P[k] = sel.value;
      lastTouchedKey = k;
      const found = findControl(k), it = found ? found.item : null;
      if (it && it.live){ syncLiveUniforms(); updateStatsText(); pulseVal(k); return; }
      clearTimeout(rebuildTimer);
      regenerate(currentSeed);
      pulseVal(k);
    });
  });
  panelBody.querySelectorAll('input.range').forEach(inp => {
    const k = inp.dataset.k;
    const it = findControl(k).item;
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      P[k] = v;
      lastTouchedKey = k;
      const pct = clamp((v - it.min) / (it.max - it.min), 0, 1) * 100;
      inp.style.setProperty('--p', pct.toFixed(2) + '%');
      const vEl = panelBody.querySelector(`.val[data-val="${k}"]`);
      if (vEl) vEl.textContent = fmtVal(it, v) + (it.unit || '');
      if (it.light) updateSunAndAtmosphere(!!it.rebake);
      if (it.live) syncLiveUniforms();
      if (it.rebuild) scheduleRebuild();
    });
    inp.addEventListener('dblclick', () => resetControl(k));
    const vEl = panelBody.querySelector(`.val[data-val="${k}"]`);
    if (vEl) vEl.addEventListener('dblclick', () => resetControl(k));
  });
}
function pulseVal(k){
  const v = panelBody.querySelector(`.val[data-val="${k}"]`);
  if (v){ v.classList.remove('pulse'); void v.offsetWidth; v.classList.add('pulse'); }
}

/* ---------- 默认值 / 单项还原 / 联动跳转 ---------- */
const LIGHT_KEYS = ['sunAzim', 'sunElev', 'sunInt', 'sssStr', 'rimStr', 'fogDensity', 'exposure', 'cloudCover', 'pcssSoftness', 'grassDensity', 'mountainScale', 'particlesOn'];
function defaultValueFor(k){
  const sp = SPECIES[speciesKey];
  if (Object.prototype.hasOwnProperty.call(sp, k)) return sp[k];
  if (k === 'wind') return 0.46;
  const L = LIGHTING[lightKey];
  if (Object.prototype.hasOwnProperty.call(L, k)) return L[k];
  return P[k];
}
function resetControl(k){
  const f = findControl(k); if (!f) return;
  const it = f.item;
  P[k] = defaultValueFor(k);
  lastTouchedKey = k;
  if (it.light) updateSunAndAtmosphere(!!it.rebake);
  if (it.live) syncLiveUniforms();
  if (it.rebuild){ clearTimeout(rebuildTimer); regenerate(currentSeed); }
  else updateStatsText();
  renderPanel();
  const row = panelBody.querySelector(`.ctrl[data-ctrl="${k}"]`);
  if (row){
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1600);
  }
}
function jumpToFormula(cardId){
  activeTab = 'math';
  syncTabs();
  renderPanel();
  const el = document.getElementById(cardId);
  if (el){
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1700);
    // 刚拖动过的变量在公式卡片中二次脉动高亮
    if (lastTouchedKey){
      panelBody.querySelectorAll(`.fv[data-jump$=":${lastTouchedKey}"]`).forEach(b => {
        b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
        setTimeout(() => b.classList.remove('hit'), 1600);
      });
    }
  }
}
function jumpToParam(k){
  const f = findControl(k); if (!f) return;
  activeTab = f.tab;
  openGroups[f.grp.id] = true;
  syncTabs();
  renderPanel();
  const row = panelBody.querySelector(`.ctrl[data-ctrl="${k}"]`);
  if (row){
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1600);
  }
}

/* ---------- 底部胶囊坞 / 标签 / 纯净预览 ---------- */
function buildDock(){
  const ds = document.getElementById('dock-species');
  for (const [key, sp] of Object.entries(SPECIES)){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sp-btn'; b.textContent = sp.label; b.dataset.sp = key;
    b.title = `${sp.label} · 点击切换树种`;
    b.addEventListener('click', () => selectSpecies(key));
    ds.appendChild(b);
  }
  const dl = document.getElementById('dock-lights');
  for (const [key, L] of Object.entries(LIGHTING)){
    const b = document.createElement('button');
    b.type = 'button'; b.className = `light-dot dot-${key}`; b.dataset.light = key;
    b.title = `${L.label} · 点击切换光影`;
    b.setAttribute('aria-label', L.label);
    b.addEventListener('click', () => selectLightingPreset(key));
    dl.appendChild(b);
  }
}
function syncDock(){
  document.querySelectorAll('.sp-btn').forEach(b => b.classList.toggle('on', b.dataset.sp === speciesKey));
  document.querySelectorAll('.light-dot').forEach(b => b.classList.toggle('on', b.dataset.light === lightKey));
  const spEl = document.getElementById('sp-label');
  if (spEl) spEl.textContent = SPECIES[speciesKey].label;
}
function syncTabs(){
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === activeTab));
}
function selectSpecies(key){
  if (!SPECIES[key]) return;
  speciesKey = key;
  Object.assign(P, SPECIES[key]);
  syncLiveUniforms();
  syncDock();
  renderPanel();
  if (rebuildTimer) clearTimeout(rebuildTimer);
  regenerate(currentSeed);
  // Lazy texture loading: only the new species pair is fetched. afterPhotoIngest() schedules
  // a rebuild with derived PBR maps once it arrives; already-loaded pairs need no second build.
  ensureSpeciesTextures(P.atlas);
  panelBody.scrollTop = 0;
}
function selectLightingPreset(key){
  if (!LIGHTING[key]) return;
  lightKey = key;
  const L = LIGHTING[key];
  P.sunAzim = L.sunAzim; P.sunElev = L.sunElev; P.sunInt = L.sunInt;
  P.sssStr = L.sssStr; P.rimStr = L.rimStr; P.fogDensity = L.fogDensity; P.exposure = L.exposure;
  P.cloudCover = L.cloudCover; P.pcssSoftness = L.pcssSoftness; P.grassDensity = L.grassDensity;
  P.mountainScale = L.mountainScale; P.particlesOn = L.particlesOn;
  if (window.treeStats) lastStats.preset = key;
  syncLiveUniforms();
  updateSunAndAtmosphere(true);
  syncDock();
  renderPanel();
  scheduleHashUpdate();
}

document.getElementById('tabs').addEventListener('click', e => {
  const btn = e.target.closest('.tab'); if (!btn) return;
  activeTab = btn.dataset.tab;
  syncTabs();
  renderPanel();
  panelBody.scrollTop = 0;
});
function updateViewOffset(){
  const W = window.innerWidth, H = window.innerHeight;
  const open = document.body.classList.contains('drawer-open') && !document.body.classList.contains('clean');
  // 检查器展开时把投影主点左移半个面板宽，让树始终落在留白画框中央
  if (open && W > 820){
    camera.setViewOffset(W, H, Math.round((348 + 24) * 0.48), 0, W, H);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}
document.getElementById('btn-drawer').addEventListener('click', e => {
  const open = document.body.classList.toggle('drawer-open');
  e.currentTarget.classList.toggle('on', open);
  updateViewOffset();
});
let cleanMode = false, toastTimer = null;
function showToast(html, ms = 1800){
  const t = document.getElementById('toast');
  t.innerHTML = html; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function setClean(on){
  cleanMode = on;
  document.body.classList.toggle('clean', on);
  if (on){
    showToast('按 <kbd>H</kbd> 恢复界面', 1900);
  } else {
    document.getElementById('toast').classList.remove('show');
  }
}
// ---- 实拍贴图本地导入：文件多选 / 文件夹选择 / 拖拽（文件或文件夹） ----
document.getElementById('tex-files').addEventListener('change', e => {
  const fs = [...e.target.files]; e.target.value = '';
  if (fs.length) ingestTextureFiles(fs);
});
document.getElementById('tex-dir').addEventListener('change', e => {
  const fs = [...e.target.files]; e.target.value = '';
  if (fs.length) ingestTextureFiles(fs);
});
let lastDragToast = 0;
window.addEventListener('dragover', e => {
  if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  const now = performance.now();
  if (now - lastDragToast > 1600){ lastDragToast = now; showToast('松开以载入实拍贴图（bark_* / leaf_* 命名，支持整夹拖入）', 1500); }
});
window.addEventListener('drop', e => {
  if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault();
  ingestDropped(e.dataTransfer);
});
document.getElementById('btn-clean').addEventListener('click', () => { setClean(!cleanMode); updateViewOffset(); });
document.getElementById('btn-reset').addEventListener('click', () => {
  Object.assign(P, SPECIES[speciesKey]);
  const L = LIGHTING[lightKey];
  for (const k of LIGHT_KEYS) P[k] = L[k];
  P.wind = 0.46;
  syncLiveUniforms();
  updateSunAndAtmosphere(true);
  renderPanel();
  syncDock();
  clearTimeout(rebuildTimer);
  regenerate(currentSeed);
});


document.getElementById('btn-seed').addEventListener('click', () => regenerate((Math.random() * 1e9) | 0));
document.getElementById('btn-shot').addEventListener('click', () => {
  renderPost();
  const a = document.createElement('a');
  a.download = `arbor_${speciesKey}_${currentSeed}.png`;
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
});
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H'){
    e.preventDefault();
    setClean(!cleanMode);
    updateViewOffset();
  } else if (e.key === 'Escape' && cleanMode){
    setClean(false);
    updateViewOffset();
  }
});

/* ============ 14. HDR post pipeline: Bloom + AgX + vignette + grain ============ */

/* ============ 14. HDR 后处理链（Bloom + ACES + 暗角 + 胶片颗粒）与渲染循环 ============ */
const postUniforms = {
  uExposure: { value: P.exposure },
  uBloomStrength: { value: 0.22 },
  uBloomThreshold: { value: HDR_OK ? 1.05 : 0.82 },
  uBloomKnee: { value: 0.06 },
  uVignette: { value: 0.26 },
  uGrain: { value: 0.015 },
  uTime: { value: 0 }
};
const postScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
postQuad.frustumCulled = false;
postScene.add(postQuad);
const POST_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const rtType = HDR_OK ? THREE.HalfFloatType : THREE.UnsignedByteType;
const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: rtType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false, samples: HDR_OK ? 4 : 0 });
const rtHalfA = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false, stencilBuffer: false });
const rtHalfB = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false, stencilBuffer: false });
const rtQuarterA = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false, stencilBuffer: false });
const rtQuarterB = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthBuffer: false, stencilBuffer: false });

const brightMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uThreshold: postUniforms.uBloomThreshold, uKnee: postUniforms.uBloomKnee },
  vertexShader: POST_VERT,
  fragmentShader: `
    uniform sampler2D tSrc; uniform float uThreshold, uKnee; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb;
      float br = max(c.r, max(c.g, c.b));
      float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
      soft = soft * soft / (4.0 * uKnee + 1e-4);
      float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
      gl_FragColor = vec4(c * contrib, 1.0);
    }`,
  depthTest: false, depthWrite: false
});
const blurMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } },
  vertexShader: POST_VERT,
  fragmentShader: `
    uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
      c += (texture2D(tSrc, vUv + uStep * 1.384615).rgb + texture2D(tSrc, vUv - uStep * 1.384615).rgb) * 0.316216;
      c += (texture2D(tSrc, vUv + uStep * 3.230769).rgb + texture2D(tSrc, vUv - uStep * 3.230769).rgb) * 0.070270;
      gl_FragColor = vec4(c, 1.0);
    }`,
  depthTest: false, depthWrite: false
});
const copyMat = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null } },
  vertexShader: POST_VERT,
  fragmentShader: `uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }`,
  depthTest: false, depthWrite: false
});
const finalMat = new THREE.ShaderMaterial({
  uniforms: {
    tScene: { value: rtScene.texture }, tBloomA: { value: rtHalfA.texture }, tBloomB: { value: rtQuarterA.texture },
    uExposure: postUniforms.uExposure, uBloomStrength: postUniforms.uBloomStrength,
    uVignette: postUniforms.uVignette, uGrain: postUniforms.uGrain, uTime: postUniforms.uTime
  },
  vertexShader: POST_VERT,
  fragmentShader: `
    uniform sampler2D tScene, tBloomA, tBloomB;
    uniform float uExposure, uBloomStrength, uVignette, uGrain, uTime;
    varying vec2 vUv;
    // v14 AgX 色调映射（与 three.js r160 AgXToneMapping 同源矩阵）：高光柔和去饱和、暗部保留干净深翠绿与冷蓝层次
    vec3 agxDefaultContrastApprox(vec3 x){
      vec3 x2 = x * x, x4 = x2 * x2;
      return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
    }
    vec3 agxFilmic(vec3 color){
      const mat3 LSRGB2REC = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
      const mat3 LREC2SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
      const mat3 AgXIn = mat3(vec3(0.856627153315983, 0.137318972929847, 0.111898212999950), vec3(0.095121240538159, 0.761241990602591, 0.076799418603190), vec3(0.048251606145858, 0.101439036467562, 0.811302368396859));
      const mat3 AgXOut = mat3(vec3(1.127100581814437, -0.141329763498438, -0.141329763498438), vec3(-0.110606643096603, 1.157823702216272, -0.110606643096603), vec3(-0.016493938717835, -0.016493938717834, 1.251936406595041));
      const float MIN_EV = -12.47393, MAX_EV = 4.026069;
      color = LSRGB2REC * max(color, vec3(0.0));
      color = AgXIn * color;
      color = max(color, vec3(1e-10));
      color = clamp(log2(color), MIN_EV, MAX_EV);
      color = (color - MIN_EV) / (MAX_EV - MIN_EV);
      color = agxDefaultContrastApprox(color);
      color = AgXOut * color;
      color = pow(max(vec3(0.0), color), vec3(2.2));
      return clamp(LREC2SRGB * color, 0.0, 1.0);
    }
    vec3 lin2srgb(vec3 c){
      return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
    }
    float grainHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 scene = texture2D(tScene, vUv).rgb;
      vec3 bloom = texture2D(tBloomA, vUv).rgb * 0.62 + texture2D(tBloomB, vUv).rgb * 0.72;
      vec3 hdr = (scene + bloom * uBloomStrength) * (uExposure * 0.80);
      vec3 col = lin2srgb(agxFilmic(hdr));
      // 微暗角：把视线收束到树冠主体
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.86, 0.24, length(q * vec2(1.12, 1.0)));
      col *= mix(1.0 - uVignette, 1.0, vig);
      // 约 1.5% 胶片颗粒：打散天空渐变与阴影暗部的色带
      float gr = grainHash(gl_FragCoord.xy + fract(uTime) * vec2(37.0, 17.0))
               + grainHash(gl_FragCoord.yx * 1.31 + fract(uTime) * vec2(11.0, 53.0)) - 1.0;
      col += gr * uGrain * mix(1.25, 0.75, dot(col, vec3(0.333)));
      // v14 末段调色：轻对比 + 轻饱和，抵消 AgX 的胶片式去饱和，保住草木层次
      col = pow(max(col, vec3(0.0)), vec3(1.07));
      float lumG = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(lumG), col, 1.14), 0.0, 1.0);
      gl_FragColor = vec4(col, 1.0);
    }`,
  depthTest: false, depthWrite: false
});
function updatePostSize(){
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const w = Math.max(2, size.x | 0), h = Math.max(2, size.y | 0);
  rtScene.setSize(w, h);
  const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
  rtHalfA.setSize(hw, hh); rtHalfB.setSize(hw, hh);
  const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
  rtQuarterA.setSize(qw, qh); rtQuarterB.setSize(qw, qh);
}
updatePostSize();

function blit(mat, target){
  postQuad.material = mat;
  renderer.setRenderTarget(target);
  renderer.render(postScene, postCam);
}
function renderPost(){
  // 1) 场景 → 线性 HDR 缓冲（渲染到 RT 时不套色调映射）
  renderer.setRenderTarget(rtScene);
  renderer.render(scene, camera);
  // 2) 高亮提取（阈值 1.05）→ 半分辨率可分离高斯模糊
  brightMat.uniforms.tSrc.value = rtScene.texture;
  blit(brightMat, rtHalfA);
  blurMat.uniforms.tSrc.value = rtHalfA.texture; blurMat.uniforms.uStep.value.set(1 / rtHalfA.width, 0);
  blit(blurMat, rtHalfB);
  blurMat.uniforms.tSrc.value = rtHalfB.texture; blurMat.uniforms.uStep.value.set(0, 1 / rtHalfA.height);
  blit(blurMat, rtHalfA);
  // 3) 下采样到 1/4 分辨率再模糊，得到更宽的柔和空气光晕
  copyMat.uniforms.tSrc.value = rtHalfA.texture;
  blit(copyMat, rtQuarterA);
  blurMat.uniforms.tSrc.value = rtQuarterA.texture; blurMat.uniforms.uStep.value.set(1.2 / rtQuarterA.width, 0);
  blit(blurMat, rtQuarterB);
  blurMat.uniforms.tSrc.value = rtQuarterB.texture; blurMat.uniforms.uStep.value.set(0, 1.2 / rtQuarterA.height);
  blit(blurMat, rtQuarterA);
  // 4) 合成到屏幕：半分辨率紧光晕 + 1/4 分辨率宽光晕
  finalMat.uniforms.tBloomA.value = rtHalfA.texture;
  finalMat.uniforms.tBloomB.value = rtQuarterA.texture;
  blit(finalMat, null);
}

const clock = new THREE.Clock();
let frames = 0, fpsLast = performance.now(), fps = 60;
function updateStatsText(){
  const el = document.getElementById('stats');
  if (!el || !lastStats.nodes) return;
  el.textContent = `${fps} FPS · 生成 ${lastStats.ms} ms · ${lastStats.nodes} 节 · ${lastStats.clumps} 团 · ${lastStats.cards} 簇 · ${QUALITY[qualityTier].label}画质`;
}
function animate(){
  requestAnimationFrame(animate);
  uniforms.uTime.value = clock.getElapsedTime();
  postUniforms.uTime.value = uniforms.uTime.value;
  updateEnvFrame(uniforms.uTime.value);
  controls.update();
  renderPost();
  frames++;
  const now = performance.now();
  if (now - fpsLast >= 600){
    fps = Math.round(frames * 1000 / (now - fpsLast));
    frames = 0; fpsLast = now;
    updateStatsText();
  }
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  updateViewOffset();
  renderer.setSize(window.innerWidth, window.innerHeight);
  updatePostSize();
});


/* ============ 12. Tree build runtime: worker generation, mesh assembly, request IDs ============ */
function buildBranchMeshFromData(data: TreeBuildData): THREE.Mesh {
  const b = data.branch;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2));
  geo.setAttribute('aFlex', new THREE.BufferAttribute(b.aFlex, 1));
  geo.setAttribute('aAge', new THREE.BufferAttribute(b.aAge, 1));
  geo.setAttribute('aPivot', new THREE.BufferAttribute(b.aPivot, 3));
  geo.setAttribute('aCollar', new THREE.BufferAttribute(b.aCollar, 1));
  geo.setIndex(new THREE.BufferAttribute(b.index, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5.5, 0), 16);
  const bark = getBark(barkKindForParams(P));
  const mat = new THREE.MeshStandardMaterial({
    map: bark.albedoTex, roughness: 1.0, metalness: 0
  });
  const applyWind = shader => {
    Object.assign(shader.uniforms, {
      uTime: uniforms.uTime, uWind: uniforms.uWind, uSunDir: uniforms.uSunDir,
      uBarkData: { value: bark.dataTex }, uBarkRelief: uniforms.uBarkRelief,
      uCloudCover: uniforms.uCloudCover, uCloudTime: uniforms.uTime, uPcssSoftness: uniforms.uPcssSoftness,
      uFogCool: atmosUniforms.uFogCool, uFogWarm: atmosUniforms.uFogWarm, uFogParams: atmosUniforms.uFogParams
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlex;\nattribute float aAge;\nattribute float aCollar;\nattribute vec3 aPivot;\nvarying float vAge;\nvarying float vCollar;\nvarying vec2 vBarkUv;\nvarying vec3 vBarkWPos;\nvarying vec3 vBarkWNormal;\nvarying float vViewDist;\n' + WIND_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAge = aAge; vCollar = aCollar; vBarkUv = uv;
        transformed += windDisplace(aPivot, aFlex, uTime, uWind);
        vBarkWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vBarkWNormal = normalize(mat3(modelMatrix) * normal);
        vViewDist = distance(cameraPosition, vBarkWPos);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAge;\nvarying float vCollar;\nvarying vec2 vBarkUv;\nvarying vec3 vBarkWPos;\nvarying vec3 vBarkWNormal;\nvarying float vViewDist;\nuniform sampler2D uBarkData;\nuniform float uBarkRelief;\n' + ATMOS_FOG_GLSL + CLOUD_GOBO_GLSL + `
        float bHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float bNoise(vec3 p){
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          float n000 = bHash(i), n100 = bHash(i + vec3(1.0, 0.0, 0.0)), n010 = bHash(i + vec3(0.0, 1.0, 0.0)), n110 = bHash(i + vec3(1.0, 1.0, 0.0));
          float n001 = bHash(i + vec3(0.0, 0.0, 1.0)), n101 = bHash(i + vec3(1.0, 0.0, 1.0)), n011 = bHash(i + vec3(0.0, 1.0, 1.0)), n111 = bHash(i + vec3(1.0, 1.0, 1.0));
          return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
        }
        float bFbm(vec3 p){ return 0.56 * bNoise(p) + 0.29 * bNoise(p * 2.13 + 7.3) + 0.15 * bNoise(p * 4.41 + 2.1); }
      `)
      .replace('#include <map_fragment>', `
        // ---- 切线空间标架（屏幕导数，免切线属性） ----
        vec3 bNv = normalize(vNormal);
        vec3 bPv = -vViewPosition;
        vec3 bQ0 = dFdx(bPv), bQ1 = dFdy(bPv);
        vec2 bSt0 = dFdx(vBarkUv), bSt1 = dFdy(vBarkUv);
        vec3 bQ1p = cross(bQ1, bNv), bQ0p = cross(bNv, bQ0);
        vec3 bT = bQ1p * bSt0.x + bQ0p * bSt1.x;
        vec3 bB = bQ1p * bSt0.y + bQ0p * bSt1.y;
        float bTDet = max(dot(bT, bT), dot(bB, bB));
        float bTSc = bTDet > 1e-8 ? inversesqrt(bTDet) : 0.0;
        bT *= bTSc; bB *= bTSc;
        // ---- 远近自适应 2 步视差映射：26m → 12m 平滑启用；深度随 uBarkRelief 联动 ----
        float bRel = clamp(uBarkRelief, 0.0, 2.0);
        vec2 bUv = vBarkUv;
        float bParK = smoothstep(26.0, 12.0, vViewDist) * step(-0.2, vAge) * bRel;
        if (bParK > 0.001){
          vec3 bVd = normalize(vViewPosition);
          vec3 bVdT = vec3(dot(bVd, bT), dot(bVd, bB), dot(bVd, bNv));
          vec2 bPslope = bVdT.xy / max(bVdT.z, 0.35);
          float bh0 = texture2D(uBarkData, bUv).a;
          bUv -= bPslope * (0.5 - bh0) * 0.048 * bParK;
          float bh1 = texture2D(uBarkData, bUv).a;
          bUv -= bPslope * (0.5 - bh1) * 0.024 * bParK;
        }
        // 切线空间太阳方向（供裂谷微阴影步进使用）
        vec3 bLv = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        vec3 bLdT = vec3(dot(bLv, bT), dot(bLv, bB), dot(bLv, bNv));
        vec4 bData = texture2D(uBarkData, bUv);   // RG 法线 · B Cavity AO · A 高度
        vec4 bAlb = texture2D(map, bUv);          // RGB 反照率 · A 粗糙度
        float barkAo = bData.b;
        float barkRough = bAlb.a;
        float bCollarAO = mix(0.52, 1.0, vCollar);
        float barkAoCombined = barkAo * bCollarAO;
        diffuseColor.rgb *= bAlb.rgb * mix(0.58, 0.94, barkAoCombined) * 0.90;
        // 三段树皮：老皮深褐 → 二级枝灰褐 → 嫩梢微绿浅褐
        diffuseColor.rgb *= mix(vec3(0.94, 0.97, 0.96), vec3(1.04, 0.99, 0.93), smoothstep(0.0, 0.55, vAge));
        if (vAge < 0.0){
          float young = clamp(-vAge * 2.6, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 1.16, 0.58) * 1.55, young);
        }
        // 分叉腋下咬合暗影
        diffuseColor.rgb *= mix(0.62, 1.0, vCollar);
        // ---- 世界空间动态苔藓：背阴面 + 朝上表面 + 树干中下部（y < 2.8m）自然附着 ----
        float bUp = smoothstep(0.20, 0.78, vBarkWNormal.y);
        float bShade = 1.0 - smoothstep(-0.35, 0.35, dot(vBarkWNormal, uSunDir));
        float bLow = 1.0 - smoothstep(0.4, 2.8, vBarkWPos.y);
        float bN1 = bFbm(vBarkWPos * 3.4);
        float bN2 = bFbm(vBarkWPos * 11.0 + 5.0);
        float bN3 = bFbm(vBarkWPos * 27.0 + 1.3);
        float bMossDrive = bN1 * (0.40 * bUp + 0.56 * bShade) * (0.32 + 0.68 * bLow);
        float bMoss = smoothstep(0.23, 0.42, bMossDrive) * smoothstep(0.30, 0.62, bN2 * 0.55 + bN3 * 0.35 + bN1 * 0.25)
                    * smoothstep(-0.15, 0.25, vAge);
        vec3 mossCol = mix(vec3(0.058, 0.072, 0.030), vec3(0.135, 0.155, 0.062), bN3 * 0.6 + bN2 * 0.4) * (0.70 + 0.45 * barkAo);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, clamp(bMoss, 0.0, 1.0) * 0.62);
        // 近地潮气浸润（y < 0.48m 压暗 + 略降粗糙度）
        float bWet = 1.0 - smoothstep(0.04, 0.48, vBarkWPos.y);
        bWet *= 0.55 + 0.45 * bN1;
        diffuseColor.rgb *= mix(1.0, 0.55, bWet);
        float barkMossK = bMoss;
        float barkAoFinal = barkAoCombined;
      `)
      .replace('#include <roughnessmap_fragment>', `
        float rk = mix(1.0, 0.68, smoothstep(0.18, 0.85, max(vAge, 0.0)));
        if (vAge < 0.0) rk = 0.56;
        float barkFinalR = barkRough * rk;
        barkFinalR = mix(barkFinalR, 0.96, barkMossK * 0.85);
        barkFinalR = mix(barkFinalR, 0.38, bWet * 0.72);
        float roughnessFactor = clamp(barkFinalR, 0.08, 1.0);
      `)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Lagarde 镜面遮蔽：裂隙与分叉腋下不再泛塑料油光
        float bNdV = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float bSpecAO = clamp(pow(bNdV + barkAoFinal, exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + barkAoFinal, 0.0, 1.0);
        material.specularColor *= mix(0.50, 1.0, barkAoFinal);
        material.specularF90 *= mix(0.45, 1.0, barkAoFinal);
      `)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          radiance *= bSpecAO;
        #endif
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 裂谷光线步进微阴影：沿切线空间太阳方向 1 次额外高度采样，树皮脊把影子投进相邻裂谷
        float bCurrH = bData.a;
        float bLxy = length(bLdT.xy);
        vec2 bSunStep = bLxy > 1e-4 ? (bLdT.xy / bLxy) * 0.016 * (0.6 + 0.4 * bRel) : vec2(0.0);
        float bSunH = texture2D(uBarkData, bUv + bSunStep).a;
        float bMicroShadow = 1.0 - smoothstep(0.02, 0.20, bSunH - bCurrH) * clamp(0.62 * bRel, 0.0, 0.90);
        float bGobo = sampleCloudGobo(vBarkWPos, uCloudTime, uCloudCover);
        reflectedLight.directDiffuse *= bMicroShadow * bGobo;
        reflectedLight.directSpecular *= mix(0.35, 1.0, bMicroShadow) * bGobo;
      `)
      .replace('#include <normal_fragment_maps>', `
        float barkBumpK = mix(1.0, 0.42, smoothstep(0.12, 0.80, max(vAge, 0.0)));
        if (vAge < 0.0) barkBumpK = 0.12;
        barkBumpK *= (1.0 - 0.50 * barkMossK);
        normal = bNv;
        if (bTDet > 1e-6){
          vec2 bNxy = bData.rg * 2.0 - 1.0;
          float bNz = sqrt(max(0.0, 1.0 - dot(bNxy, bNxy)));
          // 树皮凹凸深度：法线切向分量 × uBarkRelief（0 时退回光滑几何法线，2 时裂纹加倍锐利）
          vec3 bNmap = normalize(bT * (bNxy.x * bRel) + bB * (bNxy.y * bRel) + bNv * (bNz + 0.08));
          normal = normalize(mix(bNv, bNmap, clamp(barkBumpK * min(1.0, 0.35 + 0.65 * bRel), 0.0, 1.0)));
        }
      `)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = applyAtmosFog(gl_FragColor.rgb, vBarkWPos);`);
  };
  mat.onBeforeCompile = applyWind; mat.customProgramCacheKey = () => 'v14-branch';
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime; shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlex;\nattribute vec3 aPivot;\n' + WIND_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += windDisplace(aPivot, aFlex, uTime, uWind);');
  };
  depthMat.customProgramCacheKey = () => 'v11-branch-depth';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = depthMat;
  return mesh;
}

function buildClumpMeshFromData(data: TreeBuildData): THREE.InstancedMesh | null {
  if (!data.leaves || !data.leafBase) return null;
  const l = data.leaves, lb = data.leafBase;
  const count = l.count;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(lb.position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(lb.uv, 2));
  geo.setAttribute('aLeafId', new THREE.BufferAttribute(lb.leafId, 1));
  geo.setIndex(new THREE.BufferAttribute(lb.index, 1));
  geo.setAttribute('normal', new THREE.BufferAttribute(lb.normal, 3));
  geo.setAttribute('aNormalSphere', new THREE.InstancedBufferAttribute(l.normalSphere, 3));
  geo.setAttribute('aLopt', new THREE.InstancedBufferAttribute(l.lopt, 3));
  geo.setAttribute('aPivot', new THREE.InstancedBufferAttribute(l.pivot, 3));
  geo.setAttribute('aClumpFlex', new THREE.InstancedBufferAttribute(l.clumpFlex, 1));
  geo.setAttribute('aMaturity', new THREE.InstancedBufferAttribute(l.maturity, 1));
  geo.setAttribute('aDroop', new THREE.InstancedBufferAttribute(l.droop, 1));
  geo.setAttribute('aAO', new THREE.InstancedBufferAttribute(l.ao, 1));
  const mesh = new THREE.InstancedMesh(geo, null as any, count);
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(l.matrices, 16);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(l.colors, 3);
  const tex = getLeafAtlas(P.atlas);
  uniforms.uLeafData.value = tex.data;

  const leafMat = new THREE.MeshStandardMaterial({
    map: tex.atlas, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.64, metalness: 0
  });
  leafMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: uniforms.uTime, uWind: uniforms.uWind, uSunDir: uniforms.uSunDir,
      uLeafData: uniforms.uLeafData, uWarmColor: uniforms.uWarmColor,
      uCoolShadow: uniforms.uCoolShadow, uSssColor: uniforms.uSssColor,
      uSssStrength: uniforms.uSssStrength, uRimColor: uniforms.uRimColor,
      uRimStrength: uniforms.uRimStrength, uGroundBounce: uniforms.uGroundBounce,
      uFogCool: atmosUniforms.uFogCool, uFogWarm: atmosUniforms.uFogWarm, uFogParams: atmosUniforms.uFogParams,
      uCloudCover: uniforms.uCloudCover, uCloudTime: uniforms.uTime, uPcssSoftness: uniforms.uPcssSoftness,
      uPhototropism: uniforms.uPhototropism, uPhylloSpread: uniforms.uPhylloSpread, uBioJitter: uniforms.uBioJitter,
      uLeafSizeVar: uniforms.uLeafSizeVar, uLeafAspect: uniforms.uLeafAspect, uLeafColorVar: uniforms.uLeafColorVar,
      uMacro: { value: P.normalBlend }, uDetailK: { value: 0.60 }, uWax: { value: P.atlas === 'pine' ? 0.08 : 0.14 }
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_GLSL}\n${PHYLLOTAXIS_MOSAIC_GLSL}
        attribute float aClumpFlex, aMaturity, aDroop, aAO;
        attribute vec3 aNormalSphere, aPivot;
        varying vec3 vNSphere, vNVert, vLeafTX, vLeafTY, vLeafWorldPos, vLeafTint;
        varying vec2 vAtlasUv;
        varying float vMaturity, vAO, vViewDist;
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // v14 黄金角叶序 + 趋光叶柄扭转（叶镶嵌）：见 PHYLLOTAXIS_MOSAIC_GLSL
          mat3 lRot; vec3 lOff; float lSc, lQ, lFlip, lTint, lTemp;
          buildLeafFrame(instanceMatrix[3].xyz, aLeafId, 12.0, aLopt, clamp(aAO * 1.15, 0.0, 1.0),
                         lRot, lOff, lSc, lQ, lFlip, lTint, lTemp);
          vec2 luv = vec2(mix(uv.x, 1.0 - uv.x, lFlip), uv.y);
          vec2 lAtlasUv = luv * 0.5 + vec2(mod(lQ, 2.0), floor(lQ / 2.0)) * 0.5;
          vAtlasUv = lAtlasUv;
          #ifdef USE_MAP
            vMapUv = lAtlasUv;
          #endif
          float tl = 1.0 + lTint * 0.12;
          vLeafTint = vec3(tl * (1.0 + 0.07 * lTemp), tl, tl * (1.0 - 0.11 * lTemp));
          // ① 先在单叶局部空间：长宽比拉伸 + 叶身抛物线微垂（先弯后转，横斜叶片不再被拉变形）
          transformed.x *= uLeafAspect;
          transformed.y -= aDroop * uv.y * uv.y;
          // ② 正交旋转矩阵 [Xf, Y, Zf] → 独立缩放 → 沿微枝螺旋着生点；法线同步旋转
          transformed = lRot * (transformed * lSc) + lOff;
          objectNormal = normalize(lRot * objectNormal);
        }
        ${CLUMP_WIND_VERT}
        vNSphere = normalize(mat3(modelMatrix) * aNormalSphere);
        // 每片单叶的逐顶点真实曲面法线（随单叶一起旋转），高光只在各自叶脊折角零星跳动
        // 由顶点法线现场正交化出切线架（T = Y × N, B = N × T），无需额外顶点属性
        vec3 nGeoV = normalize(imW * objectNormal);
        vec3 tgV = cross(vec3(0.0, 1.0, 0.0), nGeoV);
        if (dot(tgV, tgV) < 1e-6) tgV = cross(vec3(1.0, 0.0, 0.0), nGeoV);
        vNVert = nGeoV;
        vLeafTX = normalize(tgV);
        vLeafTY = normalize(cross(nGeoV, vLeafTX));
        vLeafWorldPos = leafWPos;
        vMaturity = aMaturity;
        vAO = aAO;
        vViewDist = distance(cameraPosition, leafWPos);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uWarmColor, uCoolShadow, uSssColor, uRimColor, uGroundBounce;
        uniform float uSssStrength, uRimStrength, uMacro, uDetailK, uWax;
        uniform sampler2D uLeafData;
        varying vec3 vNSphere, vNVert, vLeafTX, vLeafTY, vLeafWorldPos, vLeafTint;
        varying vec2 vAtlasUv;
        varying float vMaturity, vAO, vViewDist;
        ${ATMOS_FOG_GLSL}
        ${CLOUD_GOBO_GLSL}
        float leafHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 移云光影：太阳直接光随世界空间缓慢漂移的云影明暗呼吸
        float cGobo = sampleCloudGobo(vLeafWorldPos, uCloudTime, uCloudCover);
        reflectedLight.directDiffuse *= cGobo;
        reflectedLight.directSpecular *= cGobo;
      `)
      .replace('#include <alphatest_fragment>', `
        #ifdef USE_ALPHATEST
          float mipBoost = 1.0 + 0.16 * clamp(fwidth(vAtlasUv.x) * 18.0, 0.0, 1.0);
          if (diffuseColor.a * mipBoost < alphaTest) discard;
        #endif
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 簇内单叶色差（Uniform uLeafColorVar 控制）：同簇相邻叶自带明度 ±12% 与冷暖微偏
        diffuseColor.rgb *= vLeafTint;
        // 叶图集数据一次采样：RG = 法线 xy，B = 透光厚度，A = 微粗糙度
        vec4 lData = texture2D(uLeafData, vAtlasUv);
        float leafNear = 1.0 - smoothstep(10.0, 16.0, vViewDist);   // 距离门控：近景才有叶脉法线与微粗糙细节
        // 叶面（朝天 adaxial）与叶背（abaxial）光学分化
        float leafTop = gl_FrontFacing ? 1.0 : 0.0;
        float leafLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        if (leafTop > 0.5){
          diffuseColor.rgb = mix(vec3(leafLum), diffuseColor.rgb, 1.04);   // 叶面：保留实拍叶低饱和植物色
        } else {
          diffuseColor.rgb = mix(vec3(leafLum), diffuseColor.rgb, 0.78) * 1.02 + vec3(0.007, 0.008, 0.007); // 叶背：降饱和 22%、微灰白绒毛
        }
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // 微粗糙度打散：近景廉价哈希噪声 ±0.10，把连片镜面打碎成植物微颗粒反光；叶背哑光 ~0.86
        float mR = leafHash(floor(vAtlasUv * 900.0)) + leafHash(floor(vAtlasUv * 311.0) + 7.7) - 1.0;
        float rBase = lData.a + mR * 0.20 * leafNear;
        float rTop = clamp(rBase + 0.05 * vMaturity - 0.04, 0.32, 0.93);
        float rBot = clamp(rBase + 0.32 + 0.04 * vMaturity, 0.82, 0.98);
        roughnessFactor = mix(rBot, rTop, leafTop);
      `)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // 压低标准 PBR 镜面（否则成簇叶卡同时反光会变成“白花”）；叶面星点高光交给下方自定义 wax 项
        material.specularColor *= 0.24 * mix(0.45, 1.0, vAO);
        material.specularF90 *= 0.40;
        // Lagarde 镜面遮蔽：掐死树冠内腔与叶背暗部的环境镜面油光
        float lNdV = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float lSpecAO = clamp(pow(lNdV + vAO, exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + vAO, 0.0, 1.0);
      `)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          radiance *= lSpecAO;
        #endif
      `)
      .replace('#include <normal_fragment_begin>', `
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 Nsp = normalize(vNSphere);
        vec3 Ngeo = normalize(vNVert);
        vec3 NgeoF = Ngeo * faceDirection;
        vec3 ndW = (normalize(vLeafTX) * (lData.r * 2.0 - 1.0) + normalize(vLeafTY) * (lData.g * 2.0 - 1.0)) * uDetailK * leafNear * faceDirection;
        vec3 Nfine = normalize(NgeoF + ndW);
        vec3 Nstd = normalize(mix(Nfine, Nsp, uMacro));
        vec3 normal = normalize((viewMatrix * vec4(Nstd, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;
      `)
      .replace('#include <opaque_fragment>', `
        vec3 nDiff = normalize(Nstd);
        vec3 nFine = normalize(Nfine);
        vec3 vDir = normalize(cameraPosition - vLeafWorldPos);
        float ndotl = dot(nDiff, uSunDir) * 0.5 + 0.5;
        float thick = lData.b;
        float youngW = 1.0 - vMaturity;
        // 1) 冷暖色温漂移（宏观球面法线主导）
        vec3 tintRamp = mix(uCoolShadow, uWarmColor, smoothstep(0.18, 0.86, ndotl));
        outgoingLight *= mix(vec3(1.0), tintRamp, 0.40);
        // 2) 地面暖反弹光
        float gndMask = clamp(-nDiff.y * 0.5 + 0.5, 0.0, 1.0) * (1.0 - smoothstep(2.0, 9.0, vLeafWorldPos.y));
        outgoingLight += diffuseColor.rgb * uGroundBounce * gndMask * 0.36;
        // 3) 内腔多次散射增艳：背光 / 阴影区由脏灰转为浓郁深翠绿
        float shadowZone = 1.0 - smoothstep(0.15, 0.65, ndotl);
        vec3 deepChroma = pow(max(diffuseColor.rgb, vec3(0.001)), vec3(1.55)) * 1.25;
        outgoingLight += deepChroma * uCoolShadow * shadowZone * (0.35 + 0.45 * vAO);
        // 4) SSS 逆光透射：叶背权重 ×1.45；薄叶 / 嫩叶更通透，中脉与叶基（L=0.25）克制
        float back = pow(clamp(dot(-vDir, uSunDir), 0.0, 1.0), 2.8);
        float sssWeight = mix(0.24, 1.0, youngW) * mix(1.45, 1.0, leafTop);
        outgoingLight += diffuseColor.rgb * uSssColor * back * pow(0.25 + 0.75 * thick, 1.35) * sssWeight * uSssStrength * 0.48;
        // 5) 叶面蜡质角质层高光：窄而锐（幂次 48~96，强度 uWax 0.14 / 黑松 0.08），只出现在弯曲单叶的局部折脊
        vec3 Hh = normalize(vDir + uSunDir);
        float ndh = max(dot(nFine, Hh), 0.0);
        float specPow = mix(96.0, 48.0, vMaturity);
        float wax = pow(ndh, specPow) * leafTop * (0.30 + 0.55 * youngW) * smoothstep(-0.05, 0.35, dot(nFine, uSunDir));
        outgoingLight += uWarmColor * wax * uWax;
        // 6) 叶面冷色天光菲涅尔（仅掠射角 + 受光面，极度克制避免暗部发蓝）+ 叶背绒毛边缘光
        float fres = pow(1.0 - clamp(dot(nFine, vDir), 0.0, 1.0), 6.0) * leafTop * (1.0 - 0.6 * vMaturity) * smoothstep(0.18, 0.72, ndotl);
        outgoingLight += uCoolShadow * fres * 0.05;
        float rim = pow(1.0 - abs(dot(nFine, vDir)), 3.0) * smoothstep(0.25, 0.95, ndotl) * (0.35 + 0.65 * youngW);
        outgoingLight += uRimColor * diffuseColor.rgb * rim * uRimStrength * (0.85 + 0.45 * (1.0 - leafTop));
        #include <opaque_fragment>
      `)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = applyAtmosFog(gl_FragColor.rgb, vLeafWorldPos);`);
  };
  leafMat.customProgramCacheKey = () => 'v14-leaf-' + P.atlas;
  mesh.material = leafMat;

  const depthMat = new THREE.MeshDepthMaterial({
    map: tex.atlas, alphaTest: 0.36, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking
  });
  depthMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime; shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uPhototropism = uniforms.uPhototropism; shader.uniforms.uPhylloSpread = uniforms.uPhylloSpread; shader.uniforms.uBioJitter = uniforms.uBioJitter;
    shader.uniforms.uLeafSizeVar = uniforms.uLeafSizeVar; shader.uniforms.uLeafAspect = uniforms.uLeafAspect;
    shader.uniforms.uLeafColorVar = uniforms.uLeafColorVar; shader.uniforms.uPcssSoftness = uniforms.uPcssSoftness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + WIND_GLSL + '\n' + PHYLLOTAXIS_MOSAIC_GLSL +
        '\nattribute float aClumpFlex, aMaturity, aDroop, aAO; attribute vec3 aPivot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // 与主材质完全相同的叶序/趋光扭转/象限镜像 UV/局部下垂，保证阴影与叶片严丝合缝
          mat3 lRot; vec3 lOff; float lSc, lQ, lFlip, lTint, lTemp;
          buildLeafFrame(instanceMatrix[3].xyz, aLeafId, 12.0, aLopt, clamp(aAO * 1.15, 0.0, 1.0),
                         lRot, lOff, lSc, lQ, lFlip, lTint, lTemp);
          vec2 luv = vec2(mix(uv.x, 1.0 - uv.x, lFlip), uv.y);
          #ifdef USE_MAP
            vMapUv = luv * 0.5 + vec2(mod(lQ, 2.0), floor(lQ / 2.0)) * 0.5;
          #endif
          transformed.x *= uLeafAspect;
          transformed.y -= aDroop * uv.y * uv.y;
          transformed = lRot * (transformed * lSc) + lOff;
        }
        ${CLUMP_WIND_VERT}`);
  };
  depthMat.customProgramCacheKey = () => 'v14-leaf-depth-' + P.atlas;
  mesh.customDepthMaterial = depthMat;
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

let treeGroup: THREE.Group | null = null;
let lastBuild: TreeBuildData | null = null;
let lastStats = { species: 'oak', preset: 'golden', ms: 0, nodes: 0, pruned: 0, roots: 0, clumps: 0, cards: 0, verts: 0 };
let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
let buildSeq = 0;

function disposeTree(g: THREE.Object3D): void {
  g.traverse((o: any) => {
    if (o.isMesh || o.isInstancedMesh) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
      if (o.customDepthMaterial) o.customDepthMaterial.dispose();
    }
  });
}

/* ---- Web Worker transport (zero-copy transfer; falls back to sync on failure) ---- */
let treeWorker: Worker | null = null;
let workerBroken = false;
const sentBarkSig: Record<string, string> = {};
// Includes the bark revision so a 512² → 1024² upgrade or manual import re-sends the height field.
function barkSig(kind: string): string { return (photoBark as any)[kind] ? `photo:${(photoStatus.bark as any)[kind]}:${barkRevision(kind)}` : 'proc'; }

function ensureWorker(): Worker | null {
  if (workerBroken) return null;
  if (treeWorker) return treeWorker;
  try {
    // Inline worker: a Blob-URL module worker, so both the multi-file build and the
    // single-file build (dist-single/index.html) are fully self-contained and work from file://.
    const w = new TreeWorker();
    w.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'built') {
        if (msg.id !== buildSeq) return; // stale result (slider kept moving)
        try { applyBuild(msg.data, msg.id); }
        catch (err) { console.error('[worker apply]', err); fallbackSyncBuild(); }
      } else if (msg.type === 'error') {
        console.error('[tree worker]', msg.message);
        if (msg.id === buildSeq) fallbackSyncBuild();
      }
    };
    w.onerror = (err) => {
      console.warn('[tree worker unavailable, using sync fallback]', err?.message || err);
      workerBroken = true; treeWorker = null;
      if (lastBuild === null) fallbackSyncBuild();
    };
    treeWorker = w;
    for (const k of Object.keys(sentBarkSig)) delete sentBarkSig[k];
    return w;
  } catch (e) {
    workerBroken = true; treeWorker = null;
    return null;
  }
}

function sendBarkHeightToWorker(kind: string, w: Worker): void {
  const sig = barkSig(kind);
  if (sentBarkSig[kind] === sig) return;
  const bh = getBarkHeight(kind);
  const copy = new Float32Array(bh.height);
  w.postMessage({ type: 'barkHeight', kind, height: copy, size: bh.size }, [copy.buffer]);
  sentBarkSig[kind] = sig;
}

function fallbackSyncBuild(): void {
  const seq = buildSeq;
  const kind = barkKindForParams(P);
  try {
    const data = generateTreeData(P, currentSeed, { species: speciesKey, barkKind: kind as any, barkHeight: getBarkHeight(kind) });
    applyBuild(data, seq);
  } catch (err) { console.error('[sync build]', err); }
}

function regenerate(seed = currentSeed): void {
  currentSeed = seed;
  const seq = ++buildSeq;
  const kind = barkKindForParams(P);
  const w = ensureWorker();
  if (w) {
    sendBarkHeightToWorker(kind, w);
    // Params snapshot is plain data; worker computes off the main thread and transfers buffers back.
    w.postMessage({ type: 'build', id: seq, params: { ...P }, seed, species: speciesKey, barkKind: kind });
  } else {
    fallbackSyncBuild();
  }
  scheduleHashUpdate();
}

function scheduleRebuild(): void {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => { rebuildTimer = null; regenerate(currentSeed); }, 40);
}

function applyBuild(data: TreeBuildData, seq: number): void {
  if (seq !== buildSeq) return;
  if (treeGroup) { scene.remove(treeGroup); disposeTree(treeGroup); treeGroup = null; }
  treeGroup = new THREE.Group();
  const bm = buildBranchMeshFromData(data);
  treeGroup.add(bm);
  const lm = buildClumpMeshFromData(data);
  if (lm) treeGroup.add(lm);
  scene.add(treeGroup);
  lastBuild = data;

  // ---- real bounding box drives dynamic shadow frustum fit + canopy ground AO ----
  treeBounds = {
    min: new THREE.Vector3(...data.bounds.min),
    max: new THREE.Vector3(...data.bounds.max),
    center: new THREE.Vector3(...data.bounds.center)
  };
  fitShadowCamera();
  const canR = Math.max(2.2, Math.abs(data.bounds.min[0]), Math.abs(data.bounds.max[0]), Math.abs(data.bounds.min[2]), Math.abs(data.bounds.max[2]));
  const rootReach = (P.rootCount > 0 ? P.rootLen * 1.42 : 0.55) + P.trunk * 1.8;
  groundAO.value.set(rootReach, Math.max(3.4, canR), MOUND_H, 0);

  lastStats = {
    species: speciesKey, preset: lightKey, ms: +data.stats.ms.toFixed(1),
    nodes: data.stats.nodes, pruned: data.stats.pruned, roots: data.stats.roots,
    clumps: data.stats.clumps, cards: data.leaves ? data.leaves.count : 0,
    verts: data.branch.position.length / 3
  };
  (window as any).treeStats = lastStats;
  (window as any).treeReady = true;
  updateStatsText();
  if (activeTab === 'math') renderPanel();
}

/* ============ 12.5 Adaptive quality: pixel ratio / shadow map / PCSS→PCF / low-res textures ============ */
type QualityTier = 'high' | 'medium' | 'low';
const QUALITY: Record<QualityTier, { pixelCap: number; shadow: number; pcss: boolean; label: string }> = {
  high:   { pixelCap: 2,   shadow: 2048, pcss: true,  label: '高' },
  medium: { pixelCap: 1.5, shadow: 1024, pcss: true,  label: '中' },
  low:    { pixelCap: 1,   shadow: 1024, pcss: false, label: '省' }
};
let qualityTier: QualityTier = 'high';
let pcssEnabled = true;
const qualityLocked = new URLSearchParams(location.search).has('quality');

function detectQualityTier(): QualityTier {
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'high' || q === 'medium' || q === 'low') return q;
  const cores = navigator.hardwareConcurrency || 8;
  const mem = (navigator as any).deviceMemory || 8;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const mobile = coarse && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile || cores <= 4) return 'low';
  if (cores < 8 || mem < 4) return 'medium';
  return 'high';
}

function applyQualityTier(tier: QualityTier, announce = false): void {
  qualityTier = tier;
  const q = QUALITY[tier];
  setPreferLowRes(tier === 'low');
  resetLazyLoadCache(); // future species pick up the new texture resolution
  const dpr = Math.min(window.devicePixelRatio || 1, q.pixelCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); (sun.shadow as any).map = null; sun.shadow.needsUpdate = true; }
  }
  pcssEnabled = q.pcss;
  syncLiveUniforms();
  updatePostSize();
  fitShadowCamera();
  updateStatsText();
  if (announce) showToast(`画质自动调整 → ${q.label} 档 · 阴影 ${q.shadow}² · ${q.pcss ? 'PCSS 6 采样' : 'PCF 4 采样'} · DPR ≤ ${q.pixelCap}`, 2400);
}

let perfTimer: ReturnType<typeof setInterval> | null = null;
let perfWarmup = 0, perfStrikes = 0;
function startPerfMonitor(): void {
  if (qualityLocked || perfTimer) return;
  perfWarmup = performance.now() + 4500; // ignore shader compile / first-frame hitches
  perfTimer = setInterval(() => {
    if (document.hidden || performance.now() < perfWarmup || !(window as any).treeReady) return;
    if (fps > 0 && fps < 27) perfStrikes++; else perfStrikes = Math.max(0, perfStrikes - 1);
    if (perfStrikes >= 2) {
      perfStrikes = 0;
      if (qualityTier === 'high') { applyQualityTier('medium', true); }
      else if (qualityTier === 'medium') { applyQualityTier('low', true); }
    }
  }, 1500);
}

/* ============ 12.6 URL hash sharing · JSON genome · GLB export ============ */
let hashTimer: ReturnType<typeof setTimeout> | null = null;
function currentShareHash(includeCamera = false): string {
  const cam = includeCamera ? {
    position: camera.position.toArray() as [number, number, number],
    target: controls.target.toArray() as [number, number, number]
  } : undefined;
  return encodeShareState({ species: speciesKey, lighting: lightKey, seed: currentSeed, params: P, camera: cam });
}
function updateHash(): void {
  try {
    const h = '#' + currentShareHash(false);
    if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
  } catch (e) { /* file:// or sandboxed iframe — sharing still works via the copy button */ }
}
function scheduleHashUpdate(): void {
  if (hashTimer) clearTimeout(hashTimer);
  hashTimer = setTimeout(() => { hashTimer = null; updateHash(); }, 280);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* fall through to legacy path */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

function downloadBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.download = name; a.href = URL.createObjectURL(blob);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function shareCurrentTree(): Promise<void> {
  const url = location.href.split('#')[0] + '#' + currentShareHash(true);
  const ok = await copyText(url);
  showToast(ok ? `分享链接已复制 · 同一棵树（种子 ${currentSeed}）` : `请手动复制地址栏链接（种子 ${currentSeed}）`, 2200);
  updateHash();
}

function applySharedState(state: NonNullable<ReturnType<typeof decodeShareState>>, moveCamera = true): void {
  speciesKey = state.species;
  lightKey = state.lighting;
  currentSeed = state.seed >>> 0;
  const params = state.resolvedParams;
  for (const k of Object.keys(P)) delete (P as any)[k];
  Object.assign(P, params);
  if (moveCamera && state.camera) {
    camera.position.set(...state.camera.position);
    controls.target.set(...state.camera.target);
    controls.update();
  }
  syncLiveUniforms();
  updateSunAndAtmosphere(true);
  syncDock();
  renderPanel();
  ensureSpeciesTextures(P.atlas);
  clearTimeout(rebuildTimer || undefined);
  regenerate(currentSeed);
  updateHash();
}

function readSharedHash(): ReturnType<typeof decodeShareState> {
  if (!location.hash) return null;
  return decodeShareState(location.hash);
}

let exportBusy = false;
async function exportGLBFile(mode: 'compat' | 'instanced', btn?: HTMLButtonElement | null): Promise<void> {
  if (exportBusy) return;
  if (!lastBuild) { showToast('树还在生成中，请稍候再导出', 1600); return; }
  exportBusy = true;
  if (btn) btn.disabled = true;
  const label = mode === 'compat' ? '兼容模式（合并烘焙）' : '轻量实例模式（EXT_mesh_gpu_instancing）';
  showToast(`正在 CPU 烘焙并打包 GLB · ${label}…`, 2400);
  await new Promise(r => setTimeout(r, 40)); // let the toast paint before the bake
  const t0 = performance.now();
  try {
    const leafCanvas = getLeafExportCanvas(P.atlas);
    const barkCanvas = getBarkExportCanvas(barkKindForParams(P));
    const [leafPng, barkPng] = await Promise.all([
      leafCanvas ? canvasToPngBytes(leafCanvas) : Promise.resolve(null),
      barkCanvas ? canvasToPngBytes(barkCanvas) : Promise.resolve(null)
    ]);
    const glb = buildGLB(lastBuild, P, {
      mode,
      leafTexture: leafPng ? { png: leafPng, name: `leaf_${P.atlas}_atlas.png` } : null,
      barkTexture: barkPng ? { png: barkPng, name: 'bark_albedo.png' } : null,
      generator: 'Arbor Atelier Studio · procedural-botanical-tree'
    });
    const blob = new Blob([glb], { type: 'model/gltf-binary' });
    downloadBlob(blob, `arbor_${speciesKey}_${currentSeed}_${mode}.glb`);
    showToast(`已导出 ${(glb.byteLength / 1048576).toFixed(1)} MB · ${mode === 'compat' ? '兼容 GLB' : '实例化 GLB'} · ${Math.round(performance.now() - t0)} ms`, 2800);
  } catch (err) {
    console.error('[export]', err);
    showToast('导出失败：' + (err as Error).message, 3000);
  } finally {
    exportBusy = false;
    if (btn) btn.disabled = false;
  }
}

function exportPresetFile(): void {
  const json = exportPresetJSON(speciesKey, lightKey, currentSeed, P);
  downloadBlob(new Blob([json], { type: 'application/json' }), `arbor_${speciesKey}_${currentSeed}.preset.json`);
  showToast('已导出基因配置 JSON（可再次导入或纳入版本管理）', 2200);
}

function applyImportedPreset(text: string): boolean {
  const state = importPresetJSON(text);
  if (!state) { showToast('无法解析该预设文件（需 .preset.json）', 2400); return false; }
  applySharedState(state, true);
  showToast(`已载入预设 · ${SPECIES[state.species].label} / 种子 ${state.seed}`, 2200);
  return true;
}

/* ============ 12.7 Boot: textures on demand, hash state, UI extras, perf monitor ============ */
function afterPhotoIngest(): void {
  refreshEnvLitterAtlas();
  if (activeTab !== 'math') renderPanel();
  updateTexBar();
  if (lastBuild) scheduleRebuild();
}

function toggleExportPop(open?: boolean): void {
  const pop = document.getElementById('export-pop'), btn = document.getElementById('btn-glb');
  if (!pop) return;
  const next = open === undefined ? !pop.classList.contains('show') : open;
  pop.classList.toggle('show', next);
  btn?.classList.toggle('on', next);
  pop.setAttribute('aria-hidden', next ? 'false' : 'true');
}

function bindExtraUI(): void {
  document.getElementById('btn-share')?.addEventListener('click', () => shareCurrentTree());
  document.getElementById('btn-glb')?.addEventListener('click', (e) => { e.stopPropagation(); toggleExportPop(); });
  document.addEventListener('click', (e) => {
    const pop = document.getElementById('export-pop');
    if (pop && pop.classList.contains('show') && !pop.contains(e.target as Node)) toggleExportPop(false);
  });
  document.querySelectorAll<HTMLButtonElement>('#export-pop [data-export]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.export;
      toggleExportPop(false);
      if (mode === 'compat' || mode === 'instanced') await exportGLBFile(mode, btn);
      else if (mode === 'json') exportPresetFile();
      else if (mode === 'share') await shareCurrentTree();
    });
  });
  const presetFile = document.getElementById('preset-file') as HTMLInputElement | null;
  document.getElementById('btn-import')?.addEventListener('click', () => presetFile?.click());
  presetFile?.addEventListener('change', async () => {
    const f = presetFile.files?.[0]; presetFile.value = '';
    if (!f) return;
    applyImportedPreset(await f.text());
  });
  // live parameter edits update the shareable URL (debounced), including light sliders that don't rebuild
  panelBody.addEventListener('input', scheduleHashUpdate);
  panelBody.addEventListener('change', scheduleHashUpdate);
  window.addEventListener('hashchange', () => {
    const state = readSharedHash();
    if (state) applySharedState(state, true);
  });
}

async function boot(): Promise<void> {
  setMaxAniso(renderer.capabilities.getMaxAnisotropy());

  // URL state (#t=v1....) overrides defaults before the first build
  const shared = readSharedHash();
  if (shared) {
    speciesKey = shared.species; lightKey = shared.lighting; currentSeed = shared.seed >>> 0;
    const params = shared.resolvedParams;
    for (const k of Object.keys(P)) delete (P as any)[k];
    Object.assign(P, params);
    if (shared.camera) {
      camera.position.set(...shared.camera.position);
      controls.target.set(...shared.camera.target);
      controls.update();
    }
  }

  buildDock();
  syncTabs();
  updateViewOffset();
  buildEnvironment();

  // adaptive quality after stage/environment exist (also sets low-res texture preference)
  applyQualityTier(detectQualityTier(), false);

  syncLiveUniforms();
  updateSunAndAtmosphere(true);
  syncDock();
  renderPanel();
  bindExtraUI();
  setTextureChangeHandler(afterPhotoIngest);
  startPerfMonitor();
  animate();

  // Only the active species pair is fetched on first paint; other pairs load lazily on demand.
  await ensureSpeciesTextures(P.atlas);
  regenerate(currentSeed);

  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
    (window as any).__studio = {
      THREE, renderer, scene, camera, controls, uniforms, skyUniforms, postUniforms,
      get build() { return lastBuild; }, get stats() { return lastStats; }, get qualityTier() { return qualityTier; },
      regenerate, selectSpecies, selectLightingPreset, exportGLBFile, shareCurrentTree, applyQualityTier, ensureSpeciesTextures,
      inspect: () => ({ stats: lastStats, species: speciesKey, lighting: lightKey, seed: currentSeed, params: { ...P }, quality: qualityTier, pcss: pcssEnabled, textureRes: textureResOf(P.atlas), textureFetches: textureFetchLog() })
    };
  }
}

boot();
