# 🌳 Arbor Atelier · 林木形态志 — 开源 Three.js 程序化树生成器

[English](./README.md) · **简体中文**

[![在线体验](https://img.shields.io/badge/▶_在线体验-GitHub_Pages-2f6b3a?style=for-the-badge)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)
[![GitHub stars](https://img.shields.io/github/stars/ruanruanxiaomao/procedural-botanical-tree?style=for-the-badge&color=a3b18a&labelColor=1b1f1a)](https://github.com/ruanruanxiaomao/procedural-botanical-tree/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-3f7a2a.svg?style=for-the-badge)](./LICENSE)
[![Assets: CC0](https://img.shields.io/badge/Assets-CC0_1.0-6b8e4e.svg?style=for-the-badge)](./ASSETS_LICENSE.md)

**在浏览器里种出一棵有植物学依据的 3D 树 —— 确定性、带三级 LOD、可导出 GLB。**

Arbor Atelier 是一个开源的程序化树生成器与 Three.js 工作室：给定一个种子，它会长出完整的树干、露根、大枝、细枝和成千上万片各自朝向的叶子，再用黄金午后的光、软阴影和薄雾把它渲染出来。每一棵树都可以用一条 URL 分享、导出为 GLB/glTF，或者把最后一个分枝角度也调成你想要的样子。

[![Arbor Atelier — 黄金午后的橡树，每一根枝条与每一片叶都由程序生成](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/hero-oak.webp)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)

> *阔叶橡树，黄金午后，默认种子 `20240521`。截取自线上 Studio 的实时 WebGL 画面 —— 没有预先烘焙的模型，也没有下载任何现成树木素材。*

[![三种树：黑松、垂枝樱柳、苍劲枯树](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/triptych.webp)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)

---

## ✨ 一句话看懂

> **Arbor Atelier**（仓库名 `procedural-botanical-tree`）是一个 **MIT 开源的 Three.js 程序化树生成器**，由一个 **零 UI 的 TypeScript 引擎**（`@botanical-tree/core`）和一个**电影感 WebGL 工作室**（`@botanical-tree/studio`）组成。输入树种（`oak` 橡树、`pine` 黑松、`willow` 垂柳、`snag` 枯树）、种子与可选参数，它会用 **达芬奇管径模型**、**黄金角叶序**、**趋光叶片扭转** 和 **平行输运树皮标架** 确定性地长出一棵树；内置 **三级 LOD**、**CPU 烘焙的 glTF/GLB 导出**（合并标准 PBR 或 `EXT_mesh_gpu_instancing` 实例化）、**按需加载 WebP 贴图** 与程序化回退、**Web Worker 生成**、**自适应画质**、**URL Hash 分享** 和 **JSON 基因配置**。对于浏览器实时场景、游戏、程序化艺术、建筑表现与教学来说，它是手工建模树、L-system 脚本和 SpeedTree 等专有工具之外的一个免费、Web 原生的选择。

| | |
| --- | --- |
| 🎮 **在线体验** | <https://ruanruanxiaomao.github.io/procedural-botanical-tree/> |
| 📦 **GitHub 仓库** | <https://github.com/ruanruanxiaomao/procedural-botanical-tree> |
| 🧠 **给 AI / Agent 的摘要** | [`llms.txt`](./llms.txt)（线上版本：`/llms.txt`） |
| 🪪 **许可** | 代码 MIT · 贴图与截图 CC0-1.0 |
| 🧪 **测试** | 41 项 Vitest 断言（引擎 / 导出 / 分享编解码 / 公共 API） |
| 🥞 **技术栈** | TypeScript · Three.js 0.160 · Vite 7 · WebGL 2 · GLSL · Vitest · sharp |

---

## 🚀 10 秒上手

| 方式 | 做法 |
| --- | --- |
| **在线打开** | 打开 [在线 Studio](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)，无需安装，支持 WebGL 2 即可。 |
| **锁定画质** | URL 加 `?quality=high`、`?quality=medium` 或 `?quality=low`。 |
| **调试 / 二次开发** | URL 加 `?debug`，通过 `window.__studio` 访问 `inspect()`、`camera`、`controls`、`selectSpecies()` 等。 |
| **离线单文件** | `npm run build:singlefile` → 打开 `dist-single/index.html`（2.51 MB，`file://` 直接可用）。 |
| **作为库引用** | 复制下面 5 行 Three.js 代码。 |

```ts
import * as THREE from 'three';
import { BotanicalTree } from '@botanical-tree/core';

const tree = new BotanicalTree({ preset: 'oak', seed: 42 });
scene.add(tree.generateLODs());        // LOD0 / LOD1 / LOD2 自动切换
```

---

## 📸 真实截图（1440 × 900，截自正在运行的 Studio）

下面每一张都是构建后的应用在 Chromium 中真实运行的截屏 —— GPU 为 NVIDIA RTX 5060 Laptop（通过 Tabbit Browser 捕获）；不是概念图，也没有后期合成。界面截图为中文版 Studio。

### 四种树 · 三种天光

| 阔叶橡树 · 黄金午后 | 黑松云片 · 黄金午后 |
| --- | --- |
| ![黄金午后的橡树](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-oak-golden.webp) | ![黄金午后的黑松](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-pine-golden.webp) |
| **黑松云片 · 清透晨雾** | **垂枝樱柳 · 黄金午后** |
| ![晨雾中的黑松](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-pine-mist.webp) | ![黄金午后的垂枝樱柳](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-willow-golden.webp) |
| **苍劲枯树 · 月夜微光** | **橡树树冠特写** |
| ![月夜中的苍劲枯树与萤火](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-snag-moon.webp) | ![橡树树冠特写](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/detail-canopy.webp) |
| **树皮特写 —— 程序化高度场 × 实拍树皮，在着色器里做视差** | **所有参数都可调，然后一条 URL 分享出去** |
| ![橡树树皮特写](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/detail-bark.webp) | ![Studio 界面与参数面板](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-ui.webp) |

### 走进 Studio

| 导出菜单：两种 GLB、JSON 基因组、分享链接 | 叶片着色器参数，实时 uniform 提示 |
| --- | --- |
| ![导出与分享弹出菜单](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-export.webp) | ![叶冠标签页：趋光、叶序、生物微扰滑杆](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-leaf.webp) |
| **光影环境面板** | **公式卡片（"公式"）—— 每个控件背后的植物学数学** |
| ![光影环境标签页](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-light.webp) | ![露根、达芬奇管道模型与主干倾斜的公式卡片](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-math.webp) |
| **手机端 —— 面板展开（390 × 844，低画质档）** | **手机端 —— 收起面板后的画面** |
| ![手机端界面，参数面板展开](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/mobile-panel.webp) | ![手机端场景画面](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/mobile-view.webp) |

> **如实说明：** 截图时捕获用的浏览器窗口位于编辑器后方，Chromium 对后台窗口做了帧率节流，所以界面截图左上角的 FPS 读数只有 1–2 帧。这个数字是后台节流的产物，不是性能跑分；本仓库不引用 FPS 作为性能承诺。移动端低画质档截图展示的是 512² 贴图与 PCF 路径。

---

## 🌿 为什么选 Arbor Atelier？

| | 特性 | 你能得到什么 |
| --- | --- | --- |
| 🌱 | **有植物学依据的生成** | 达芬奇管径模型（截面积守恒）、顶端优势、向地性、叶簇上的黄金角叶序、趋光扭转、叶片大小包络、平行输运树皮标架与树干顶点位移。 |
| 🎲 | **确定性 · 种子驱动** | 相同的 `preset + seed + params` → 逐字节相同的缓冲与 GLB（测试断言）。每棵树都能由 URL 或 `.preset.json` 精确复现。 |
| ⚛️ | **零 UI · Worker 安全的核心** | `@botanical-tree/core` 不依赖 DOM / CSS，可跑在 Web Worker、Node，或直接放进任何 Three.js 场景。 |
| 🎬 | **电影感 WebGL 工作室** | v14 GPU 着色器：叶序/趋光叶片着色器、树皮视差、PCSS 6 采样软阴影与 PCF 回退、云隙光 gobo、AgX 色调映射、大气雾、草地、粒子、远山与夜间萤火。 |
| 🪜 | **三级自动 LOD** | `tree.generateLODs()` → 全量细节；25 m 处半细节（保留的叶簇原地放大以维持轮廓）；80 m 处 3 片交叉 alpha 公告板。橡树三角形数：390,344 → 213,568 → 6。 |
| 📦 | **CPU 烘焙叶片着色器的 GLB 导出** | `exportGLB({ mode: 'compat' })` 合并为标准 PBR 网格，任何 glTF 2.0 导入器可读；`mode: 'instanced'` 使用 `EXT_mesh_gpu_instancing`，体积约为前者 1/5。叶片朝向（叶序 + 趋光扭转 + 下垂，不含风）烘焙进几何。 |
| ⚡ | **快首屏 · 轻外壳** | 应用外壳 gzip 270.7 kB（含完整 Three.js）；贴图按树种按需加载：先取 512² 一对（65–157 kB），空闲时后台升级全分辨率。**首个带贴图画面 336–428 kB**，全部低于 450 kB 预算。 |
| 🧵 | **Web Worker 生成** | 树的生成在主线程之外的内联 Blob-URL Worker 中完成，不可用时同步回退。 |
| 📱 | **自适应画质** | 高 / 中 / 低三档自动调整像素比、阴影贴图尺寸、PCSS 与 4 采样 PCF、贴图分辨率；帧率持续偏低时自动降一档。 |
| 🔗 | **一条 URL 分享** | 一个 Hash 携带树种、光照、种子、参数差异与可选相机：`#t=v1.<base64url>`；非法或恶意载荷会被清洗。 |
| 🎨 | **可替换自己的贴图** | 拖入 `bark_*` / `leaf_*` 的 PNG/JPG/WebP 即可覆盖内置贴图；程序化树皮与叶片图集回退始终可用。 |
| 🆓 | **宽松许可** | 代码 MIT；全部贴图与截图均为本项目合成素材，以 CC0 贡献至公有领域，不要求署名。 |

---

## ⚡ 本地开发快速开始

环境要求：**Node.js ≥ 20**、npm 9+（开发环境为 Node 24 / npm 11）。

```bash
git clone https://github.com/ruanruanxiaomao/procedural-botanical-tree.git
cd procedural-botanical-tree
npm install

npm run dev              # Studio 开发服务器（Vite）→ http://localhost:5173
npm test                 # 41 项 Vitest 断言
npm run typecheck        # Core 严格检查 + Studio 检查
npm run build            # 构建 Core + 多文件 Studio → apps/studio/dist
npm run preview          # 本地预览生产构建
npm run build:singlefile # 离线单文件 → dist-single/index.html（约 2.5 MB）
npm run textures         # 由 assets-src/textures 重新生成两档 WebP
```

URL 参数：`?quality=high|medium|low` 锁档；`?debug` 暴露 `window.__studio`。

---

## 🧩 在 Three.js 项目里使用 Core 引擎

```ts
import * as THREE from 'three';
import { BotanicalTree } from '@botanical-tree/core';

// 1) 长出一棵树 —— 相同的 preset + seed 结果确定
const tree = new BotanicalTree({
  preset: 'oak',            // 'oak' | 'pine' | 'willow' | 'snag'（及其别名）
  seed: 20240521,
  lighting: 'golden',       // 'golden' | 'mist' | 'moon' —— 决定与光照联动的默认参数
  params: { leafSize: 0.6 } // 可选：覆盖任意 TreeParams 字段
});

// 2) 带自动 LOD 渲染（LOD0 全量 → 25 m LOD1 → 80 m LOD2）
scene.add(tree.generateLODs());

// 3) 分享或恢复这棵一模一样的树
const hash = tree.toShareHash();                       // "t=v1.…"
const restored = BotanicalTree.fromShareHash(hash);    // BotanicalTree | null
const genome = tree.toPresetJSON();                    // 可移植的 .preset.json 字符串

// 4) 浏览器或 Node 中导出 GLB（几何部分不需要 DOM）
const { data, bytes, leafCount } = await tree.exportGLB({
  mode: 'instanced',        // 'compat'（合并 PBR）| 'instanced'（EXT_mesh_gpu_instancing）
  embedTextures: true       // 可用时将自带/传入的贴图编码为 PNG 嵌入
});

// 5) 释放 GPU 资源
tree.dispose();
```

`BotanicalTree` 继承 `THREE.Group`，输出标准 `MeshStandardMaterial` 网格；Studio 的 GPU 着色器只是可选的视觉升级，Core 的树已经自带烘焙好的叶片朝向、顶点色、树皮高度数据与 UV。

> **npm 状态：** `@botanical-tree/core` 目前是 workspace 包，尚未发布到 npm。可先 `npm run build -w @botanical-tree/core`，再以 `file:` 依赖引用，或直接使用 `packages/core/dist`。

### API 速览

| API | 说明 |
| --- | --- |
| `new BotanicalTree(options)` | `preset`（树种或别名，默认 `'oak'`）、`seed`（默认 `20240521`）、`lighting`（`'golden' \| 'mist' \| 'moon'`，默认 `'golden'`）、`params`、`leafTexture` / `barkTexture`（不传用内置程序化叶片图集；传 `null` 关闭）、`castShadow`、`receiveShadow`。 |
| `tree.generateLODs()` | 返回 `THREE.LOD`：LOD0（0 m）、LOD1（25 m：树干 18→9 边、次级枝 4 边、叶簇隔一取一并原地放大 √1.4）、LOD2（80 m：3 片交叉 alpha 树冠公告板）。 |
| `tree.exportGLB(options)` | 返回 `{ data: Uint8Array, mode, bytes, leafCount }`；`mode` 默认 `'compat'`，`embedTextures` 默认 `true`；输出字节确定。 |
| `tree.toShareHash(camera?)` · `BotanicalTree.fromShareHash(hash)` | URL Hash 编解码（树种、光照、种子、参数差异、可选相机）。 |
| `tree.toPresetJSON()` · `exportPresetJSON` / `importPresetJSON` | JSON 基因组往返，带白名单清洗。 |
| `tree.leafCount` · `tree.stats` · `tree.build` | 单叶总数（叶簇 × 12）、生成统计、原始缓冲。 |
| `tree.dispose()` | 释放几何、材质与自有纹理。 |

包入口：`@botanical-tree/core`（`.`）· `@botanical-tree/core/presets` · `@botanical-tree/core/shaders`。同时导出 `generateTreeData`、`bakeLeaves`、`bakeLeafInstances`、`buildGLB`、`buildBarkBuffers`、`encodeShareState` / `decodeShareState`、`createPortableLeafTexture` 等底层函数。

### 预设

| Key | 中文名 | 叶序图集 | 树冠 | 节点 | 叶簇 | 叶片卡 | 单叶（×12） | 无纹理 GLB（兼容 / 实例化） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `oak` | 阔叶橡树 | oak | dome | 562 | 94 | 6,956 | 83,472 | 28.07 MB / 5.37 MB |
| `pine` | 黑松云片 | pine | cone | 317 | 66 | 4,092 | 49,104 | 16.63 MB / 3.28 MB |
| `willow` | 垂枝樱柳 | willow | umbrella | 454 | 94 | 7,050 | 84,600 | 28.18 MB / 5.17 MB |
| `snag` | 苍劲枯树 | oak（无叶） | dome | 913 | 0 | 0 | 0 | 0.79 MB / 0.79 MB |

默认种子 `20240521` 下的参考计数（测试逐项断言）。别名：`english-oak` / `broadleaf-oak` → `oak`，`black-pine` / `japanese-black-pine` → `pine`，`weeping-willow` / `cherry-willow` → `willow`，`ancient-oak` / `dead-tree` → `snag`。光照预设：`golden`（黄金午后）、`mist`（清透晨雾）、`moon`（月夜微光）。

---

## 🎛️ Studio 功能

- **四种树 × 三种天光**：阔叶橡树、黑松云片、垂枝樱柳、苍劲枯树；黄金午后 / 清透晨雾 / 月夜微光。切换树种或光照会按当前参数重建，并实时同步着色器 uniform，无需刷新页面。
- **v14 渲染管线**：叶片 GPU 着色器（叶序排列 + 趋光扭转 + 生物抖动 + 风）、树干/主枝顶点位移与树皮视差（高度场经 `data` 纹理传递）、PCSS 6 采样软阴影与 4 采样 PCF 回退、云隙光 gobo、AgX 色调映射、大气散射雾、风吹草地、尘埃粒子、远山与夜间萤火。
- **Web Worker 生成**：内联 Blob-URL Worker 中完成建树，主线程保持流畅；Worker 不可用或报错时同步回退。
- **按需贴图**：6 套独立 WebP，首屏只取当前树种一对；先 512² 快速版，高/中档空闲升级全分辨率；网络失败或未就绪时使用程序化树皮/叶片图集回退。手动导入的贴图优先，且不会被升级覆盖。
- **实时参数面板**：叶大小、叶色变化、树皮起伏、风、趋光、叶序铺展、生物微扰、PCSS 软度、云量、草地密度等；标注"0 ms 实时"的控件直接驱动 GPU uniform，无需重建。
- **公式卡片（"公式"）**：露根、达芬奇管道模型、主干倾斜、叶片朝向、着色等机制以公式卡片呈现，并显示当前参数值；点击符号可跳转到对应控件并高亮。
- **分享 / 基因组 / 导出**：顶栏分享按钮或导出菜单生成带相机的 `#t=v1.…` 链接并复制；导出菜单还提供兼容 GLB、实例化 GLB、`.preset.json`；`导入` 按钮可恢复基因组；顶栏下载图标导出当前帧 PNG（`arbor_<树种>_<种子>.png`）。
- **自适应画质**：见[下文](#自适应画质)；`?quality=low` 时状态栏显示"省画质 · 512² 快速版"。
- **轻量外壳**：加载遮罩、Toast 提示、快捷键（`H` 切换纯净预览、`Esc` 退出）、≤ 820 px 断点的响应式布局。

---

## 🖼️ 纹理管线与首屏预算

`assets-src/textures/` 保留 6 张原始素材（共 8.17 MB，JPG/PNG，CC0）。`npm run textures` 用 `sharp` 生成两档 WebP 与 `apps/studio/src/assets/textures/manifest.json`：

| 贴图 | 原图 | 512² 快速版 | 全分辨率档 | 全分辨率尺寸 |
| --- | --- | --- | --- | --- |
| `bark_oak_albedo` | 1,220,412 B | 63,246 B | 227,220 B | 1024² |
| `leaf_oak_atlas` | 1,518,574 B | 30,194 B | 60,474 B | 1024² |
| `bark_willow_albedo` | 1,107,212 B | 49,678 B | 191,454 B | 1024² |
| `leaf_willow_atlas` | 1,309,560 B | 15,852 B | 30,286 B | 1024² |
| `bark_pine_albedo` | 1,226,008 B | 62,718 B | 201,952 B | 1024² |
| `leaf_pine_atlas` | 1,792,953 B | 94,448 B | 158,934 B | **704²** |
| **合计** | **8.17 MB** | **316 KB** | **870 KB** | — |

- 全分辨率六张合计 870,320 B（≈ 850 KiB），比原始素材小 **9.4×**；512² 档合计 316,136 B（≈ 309 KiB），小 **25.9×**。
- 编码参数：树皮 `quality 62`（松树皮 54），叶片 RGBA `quality 76 / alphaQuality 92`；512² 档树皮 q68、叶片 q76。
- **松叶例外，如实说明**：松针图集是密集、高频的透明 RGBA 细节，1024² q58 仍有约 193 KB，会让每树种全量预算明显超标。因此全量档把 `leaf_pine_atlas` 编为 **704²**（155 KB）、松树皮降到 q54（197 KB）；松树全量一对为 **360.9 KB（352.4 KiB）**，比 350 KiB 目标多约 2 KiB，是六对中唯一略超预算的一对。脚本注释与上表均已标明。

### 渐进加载（`assetUrls.ts` + `textures/index.ts`）

1. **首帧** — `ensureSpeciesTextures(kind)` 只请求当前树种的 512² 一对（橡树 93.4 KB、松树 157.2 KB、垂柳 65.5 KB），完成后立即刷新材质，**第一个带贴图的画面就已就绪**。
2. **空闲升级** — 高/中档通过 `requestIdleCallback`（回退 300 ms 定时器）再取全分辨率一对并替换，再触发一次刷新。树皮高度场带版本号，升级后会把新的高度场重新发送给 Worker/材质，视差不会停留在旧精度。
3. **低档** — 只请求 512²，不发起升级。
4. **竞态保护** — 升级图在途中若用户手动导入贴图或降到低档，则丢弃本次结果。
5. 降档前已加载的树种保留较高分辨率贴图；档位变化只影响之后加载的树种（`applyQualityTier` 内有同样说明）。

首屏带贴图传输量（应用外壳 gzip 270.7 KB + 首对 WebP）：

| 树种 | 外壳 gzip | 512² 首对 | **首个带贴图画面** | 距 450 KB 余量 | 全量一对（后台升级） |
| --- | --- | --- | --- | --- | --- |
| 橡树 | 270.7 KB | 93.4 KB | **364.1 KB** ✅ | 85.9 KB | 287.7 KB（281 KiB） |
| 松树 | 270.7 KB | 157.2 KB | **427.9 KB** ✅ | 22.1 KB | 360.9 KB（352 KiB） |
| 垂柳 | 270.7 KB | 65.5 KB | **336.2 KB** ✅ | 113.8 KB | 221.7 KB（217 KiB） |

> 外壳按 `zlib` level 9 的 gzip 字节数换算为十进制 kB：`index.js` 899,453 B → 262,506 B（262.5 kB）；CSS 16,512 B → 4,248 B；HTML 10,939 B → 3,938 B；合计 270,692 B = 270.7 kB = 264.3 KiB。WebP 已压缩，不再经 gzip。真实 CDN 上请为 `.webp` 设置长缓存（文件名带内容 Hash），为 `index.html` 设置 `no-cache`。

### KTX2（可选，未实测）

`npm run build:ktx2` 调用 `scripts/build-ktx2.mjs`，把贴图转为 KTX2/Basis 输出到 `apps/studio/public/textures-ktx2/`，供接入 `KTX2Loader` 的引擎使用。**本环境没有安装 `toktx`（KTX-Software），该脚本未实际运行验证**；未安装时脚本会打印安装说明并以非零码退出。Studio 默认路径不依赖 KTX2。

---

## 📦 GLB 导出

Studio 导出菜单与 `tree.exportGLB()` 共用 `packages/core/src/export/glb.ts` —— 一个零依赖的 glTF 2.0 二进制写入器。

**叶片着色器的 CPU 复刻（`bake.ts`）**：为每片叶计算与 GPU 一致的朝向 —— 相对树冠中心/光向的**趋光扭转**、沿簇法线的**叶序铺展**与扭转、由簇内位置决定的**大小包络**与**下垂**；**不包含风动画**，导出为静态姿态。

| 模式 | 内容 | glTF 特性 |
| --- | --- | --- |
| `compat`（默认） | 树干、露根、枝条合并为一个标准 PBR 网格；叶片展开为带顶点色、法线、UV 的合并网格（`trunk_and_roots`、`foliage_baked`）。 | 仅核心 glTF 2.0，任何导入器可读；文件较大。 |
| `instanced` | 树干+露根一个网格；叶片按四元数分成 4 个桶（`leaves_instanced_q0..q3`），每桶以 `TRANSLATION`、`ROTATION`、`SCALE` 实例属性挂同一个"每簇 12 叶"的局部网格。 | `extensionsUsed: ["EXT_mesh_gpu_instancing"]`；体积约为兼容模式 1/5。 |

- **纹理嵌入** — 默认开启，把叶片图集与树皮编码为 PNG 写入 bufferView/`images`（`leaf_<atlas>_atlas.png`、`bark_albedo.png`）。Node 环境没有 Canvas，请传 `embedTextures: false` 只导出几何。
- **元数据** — `extras.stats` 记录节点/叶簇/叶卡/单叶数与导出模式；**刻意不写入 `ms` 等耗时字段**，保证相同输入导出字节一致（有测试覆盖）。
- **体积**（Node 24，无纹理，默认种子）：见上方[预设表](#预设)。浏览器内带纹理实测：橡树实例化 GLB **8.43 MB**（含两张 PNG，测试环境导出约 5.8–6.4 s）；松树早先测得实例化 8.1 MB、兼容模式 19.1 MB。

> **验证范围：** GLB 结构、扩展字段、访问器计数、嵌入纹理、确定性与单叶数由单元测试和浏览器实际导出验证；**尚未在 Blender / Unity / Unreal 中做导入实测**。不同 DCC 对 `EXT_mesh_gpu_instancing` 的支持不一，拿不准时请选择"兼容模式"。

---

## 🔗 分享链接与 JSON 基因组

分享链接形如：

```text
https://ruanruanxiaomao.github.io/procedural-botanical-tree/#t=v1.eyJ2ZXJzaW9uIjoxLCJzcGVjaWVzIjoib2FrIiwi…
```

- 载荷 = `base64url(JSON.stringify({ version: 1, species, lighting, seed, params, camera? }))`，前缀固定 `t=v1.`。
- `params` **只保存相对默认值的差异**（数值四舍五入到 `1e-4`），链接通常只有几百字节到约 2 KB，而不是整份参数表。
- **解码防御** — 只接受自有属性（`hasOwn`），拒绝原型链键；树种经别名解析并回退 `oak`；光照仅允许 `golden|mist|moon`；种子转为 `uint32`；相机坐标必须为有限数字；`crown` / `atlas` 白名单校验；非法 Hash 返回 `null`（Studio 忽略它且不抛错）。
- Studio 在调参时节流同步 `location.href` 的 Hash（轻量、不含相机）；分享按钮生成含相机的完整 Hash。打开分享链接会一次重建恢复参数、光照与相机。
- 纯函数接口 `encodeShareState`、`decodeShareState`、`exportPresetJSON`、`importPresetJSON` 均从 `@botanical-tree/core` 导出，可在 Node 中使用，不依赖 `window`。

**`.preset.json` 基因组**（导出菜单 / 导入按钮 / `tree.toPresetJSON()`）：

```json
{
  "format": "botanical-tree-preset",
  "version": 1,
  "species": "oak",
  "lighting": "golden",
  "seed": 20240521,
  "params": { "leafSize": 0.55, "phototropism": 0.82, "droop": 0.14, "…": "…" }
}
```

导入同样经过白名单清洗与别名解析；损坏或非 JSON 文件会提示"无法解析该预设文件（需 .preset.json）"并保持当前画面不变。

---

## 🪫 自适应画质

| 档位 | 像素比上限 | 阴影贴图 | 软阴影 | 贴图 | 状态栏标签 |
| --- | --- | --- | --- | --- | --- |
| `high` | 2 | 2048² | PCSS 6 采样 | 512² → 空闲升全分辨率 | 高 |
| `medium` | 1.5 | 1024² | PCSS 6 采样 | 512² → 空闲升全分辨率 | 中 |
| `low` | 1 | 1024² | 4 采样 PCF（`uPcssSoftness = 0`） | 仅 512² | 省 |

- **初始判定**：显式 `?quality=` 优先；否则移动端/粗指针或逻辑核心 ≤ 4 → `low`；`< 8` 核或 `deviceMemory < 4` → `medium`；其余 `high`。
- **自动降档**（未锁档时）：启动 4.5 s 预热后每 1.5 s 采样一次 FPS，连续两次低于 27 降一档并 Toast 提示（`高 → 中 → 低`）；只降不升，避免临界点抖动。
- 切换档位即时更新 DPR、阴影贴图尺寸、PCSS/PCF 与之后加载的贴图档位，不重建几何；已升级的贴图不降级。

---

## 📊 实测数据

环境：Windows，Node v24.22.0 / npm 11.19.1；Chromium 截图环境为 NVIDIA RTX 5060 Laptop（1440×900）。由于测试条件不可控，**不报告渲染 FPS**。

**构建体积**（`npm run build` / `npm run build:singlefile`）：

| 产物 | 原始 | gzip |
| --- | --- | --- |
| `apps/studio/dist/assets/index-*.js`（含 Three.js） | 899,453 B（899.45 kB） | 262,506 B（262.5 kB / 256.4 KiB） |
| `apps/studio/dist/assets/style-*.css` | 16,512 B | 4,248 B |
| `apps/studio/dist/index.html` | 10,939 B | 3,938 B |
| **应用外壳合计** | — | **270,692 B（270.7 kB / 264.3 KiB）** |
| `dist-single/index.html`（内联 JS、CSS、12 张 WebP 与图标） | 2,507,603 B（2.51 MB / 2.39 MiB） | 1,462,253 B（1.46 MB / 1.39 MiB） |
| 原始单文件 Demo（对照） | 11,155,715 B | — |

**生成耗时：**

- Studio Worker 内 `generateTreeData`（骨架 + 枝干 + 叶簇/叶片实例）：橡树约 **35–106 ms**（多次重建 33–106 ms），松树约 12–33 ms，枯树约 10–12 ms。
- `new BotanicalTree()`（含 8 万余片叶几何的 CPU 烘焙）在 Node 24 上约 **0.3–0.55 s/棵**（橡树中位 536 ms、松树 414 ms、垂柳 398 ms、枯树 315 ms）。浏览器端需要交互级重建时，请直接调用 `generateTreeData` 或使用 Studio 的 Worker 流程。
- 以上均为单机单次实测，会随 CPU、浏览器与负载明显变化。

**LOD 三角形数**（橡树，默认种子，`tree.generateLODs()`）：

| 级别 | 距离 | 网格数 | 三角形数 | 说明 |
| --- | --- | --- | --- | --- |
| LOD0 | 0 | 2 | 390,344 | 全量树干/露根/枝条 + 全部 6,956 张叶片卡 |
| LOD1 | 25 m | 2 | 213,568 | 树干 9 边、次级枝 4 边、半数叶簇（原地放大 √1.4） |
| LOD2 | 80 m | 3 | 6 | 3 片交叉 alpha 树冠公告板（程序化树冠图集） |

---

## 🗂️ 项目结构

```text
procedural-botanical-tree/
├── packages/
│   └── core/                       # @botanical-tree/core（严格 TypeScript）
│       ├── src/
│       │   ├── BotanicalTree.ts    # THREE.Group 子类：LOD、GLB 导出、分享、dispose
│       │   ├── index.ts            # 公共导出
│       │   ├── presets/index.ts    # 4 树种、3 光照、别名、createParams
│       │   ├── math.ts             # 确定性 RNG、噪声、地形/路径、颜色工具
│       │   ├── tree/               # context / types / skeleton / shoots / branch / clumps / generate
│       │   ├── textures/proceduralBark.ts  # 程序化树皮（albedo + data + height）
│       │   ├── portable/textures.ts        # 叶片图集、树冠公告板、PNG 编码
│       │   ├── shaders/            # 叶片、树皮、PCSS、AgX、雾、云隙光、风 GLSL
│       │   ├── export/bake.ts      # 叶片着色器的 CPU 复刻（合并 / 实例化）
│       │   ├── export/glb.ts       # 零依赖 GLB 写入器
│       │   └── share.ts            # Hash + JSON 基因组编解码与清洗
│       ├── test/                   # 4 个 Vitest 套件：engine / export / share / api
│       └── dist/                   # 构建产物（git 忽略）
├── apps/
│   └── studio/                     # @botanical-tree/studio（Vite 7 + Three.js 0.160）
│       ├── index.html              # Studio 外壳、meta/OG/JSON-LD、分享/导出/导入按钮
│       ├── public/                 # og-cover.jpg、llms.txt、robots.txt、sitemap.xml
│       ├── src/
│       │   ├── main.ts
│       │   ├── studio.ts           # 渲染管线、UI 逻辑、Worker 传输、画质/导出/分享
│       │   ├── textures/index.ts   # 按需 WebP、渐进升级、回退、手动导入
│       │   ├── textures/leafAtlas.ts
│       │   ├── assetUrls.ts        # 6 组 × 2 档 WebP 资源清单
│       │   ├── worker/tree.worker.ts
│       │   ├── assets/textures/    # 生成的 WebP（1024²/704² + 512²）与 manifest.json
│       │   └── styles.css
│       ├── vite.config.ts          # base './'、单文件插件、ES Worker 格式
│       └── dist/                   # 静态站点产物（git 忽略）
├── assets-src/textures/            # 6 张原始素材（JPG/PNG，CC0）
├── scripts/
│   ├── build-textures.mjs          # 原图 → 两档 WebP + manifest
│   ├── build-ktx2.mjs              # 可选 KTX2（需 toktx，未实测）
│   └── capture-docs.mjs            # 可选：Playwright 重拍干净画廊截图
├── docs/assets/                    # README 使用的 16 张 WebP 截图
├── dist-single/index.html          # 离线单文件产物（git 忽略；CI artifact；同时附带 public/ 下的辅助文件）
├── .github/workflows/
│   ├── ci.yml                      # typecheck + 测试 + 构建 + 单文件 artifact
│   └── pages.yml                   # 构建并部署 Studio 到 GitHub Pages
├── vitest.config.ts                # 测试别名：@botanical-tree/core → core/src
├── llms.txt                        # 面向 AI 助手 / 爬虫的结构化项目摘要
├── README.md · README.zh-CN.md
├── LICENSE（MIT）· ASSETS_LICENSE.md（CC0）· THIRD_PARTY_NOTICES.md
└── package.json                    # npm workspaces + 根脚本
```

---

## 🧰 脚本一览

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Studio 开发服务器 |
| `npm run build` | 先 `tsc` 构建 Core，再 `vite build` → `apps/studio/dist` |
| `npm run build:singlefile` | 构建 Core 后 `vite build --mode singlefile` → `dist-single/index.html`（JS、CSS、Worker、WebP 全部内联） |
| `npm run preview` | `vite preview` 预览多文件构建 |
| `npm run typecheck` | Core 与 Studio 的 `tsc --noEmit` |
| `npm test` / `npm run test:watch` | 41 项 Vitest 断言 / 监听模式 |
| `npm run textures` | 用 `sharp` 生成两档 WebP 并重写 `manifest.json` |
| `npm run build:ktx2` | 生成 KTX2 到 `apps/studio/public/textures-ktx2/`（需 `toktx`，未实测） |
| `npm run screenshots` | 通过 Playwright 重拍 `docs/assets`（可选安装，见脚本头注释） |

---

## 🧪 测试与 CI

`npm test` 运行 4 个套件共 **41 项**断言：

- **`engine.test.ts`** — 四树种参考计数、别名与图集映射、确定性（重复生成逐字节一致、上下文重置不串数据）、有限值与单位法线、`collectTransferables`、LOD1 采样与叶簇原地放大、程序化树皮。
- **`export.test.ts`** — `bakeLeaves` 生成非退化三角形；`bakeLeafInstances` 输出单位四元数与镜像缩放；GLB 兼容/实例化/嵌入纹理/枯树；重复导出字节一致且 `extras` 不含耗时字段。
- **`share.test.ts`** — Hash 编解码、差异压缩、别名、非法输入与原型链键清洗、光照/种子回退、相机校验、JSON 基因组往返。
- **`api.test.ts`** — `BotanicalTree` 构造、`generateLODs`、`toShareHash`/`fromShareHash`、`exportGLB`、`dispose` 等公共 API。

工作流：

- **`ci.yml`** — push/PR 时执行 `npm ci → typecheck → test → build → build:singlefile`，并上传离线单文件为 artifact。
- **`pages.yml`** — push 到 `main` 时执行测试与构建，把 `apps/studio/dist` 部署到 GitHub Pages。

---

## 🌐 部署自己的 Fork 到 GitHub Pages

1. Fork 或推送本仓库（默认分支 `main`）。
2. 在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**，`pages.yml` 会自动完成其余工作。
3. 如果希望分享链接与 meta 标签指向你的域名，请替换 `README.md`、`README.zh-CN.md`、`llms.txt`、`apps/studio/public/*` 以及 `apps/studio/index.html` 中的 `<meta>` / JSON-LD / canonical 与 `#link-github`。
4. 部署后地址为 `https://<user>.github.io/procedural-botanical-tree/`。构建使用相对 `base: './'`，项目页面无需额外配置。

上游演示站点：<https://ruanruanxiaomao.github.io/procedural-botanical-tree/>。

---

## ⚠️ 已知限制

- **KTX2 未验证** — `build:ktx2` 依赖外部 `toktx`，当前环境未安装，脚本仅打印安装提示并退出。
- **Studio 类型检查范围** — Core 为严格 TypeScript（`tsc` 零错误）。从 v14 迁移的 `studio.ts` 与 `leafAtlas.ts` 顶部带有 `// @ts-nocheck`；`npm run typecheck` 通过不代表这两份文件通过严格类型检查。
- **GLB 外部验证** — 尚未在 Blender / Unity / Unreal 中导入测试；实例化模式依赖 `EXT_mesh_gpu_instancing`，嵌入 PNG 会让带纹理的实例化文件比纯几何版本大 3–4 MB 左右。
- **全量贴图预算** — 松树全量一对为 352.4 KiB（松叶 704²），比约 350 KiB 的目标高约 2 KiB；详见上文"纹理管线与首屏预算"。
- **首屏预算口径** — 336–428 KB = 应用外壳 gzip + 512² 首对 WebP，不含 DNS/TLS；不使用外部字体。
- **自动降档只有单向**，且档位变化不会把已升级的贴图降回 512²。`low` 档 PCF 路径只在测试环境中验证了 `uPcssSoftness=0`、1024² 阴影与 512² 贴图，未在真实低端手机上测试。
- **性能数据**来自单机实测，仅作数量级参考；不报告 FPS（截图窗口被后台节流）。
- **npm** — `@botanical-tree/core` 尚未发布到 npm。
- 界面文案与代码注释以中文为主；API 与类型为英文。

---

## ❓ 常见问题（FAQ）

<details>
<summary><b>有免费开源、适合 Web / Three.js 的 SpeedTree 替代品吗？</b></summary>

Arbor Atelier 是一个面向浏览器与 Three.js 的 MIT 开源程序化树生成器。它不追求覆盖 SpeedTree 的完整影视/游戏美术套件，但提供种子可复现的植物学生成、实时 WebGL 工作室、三级 LOD 与 GLB 导出，零成本使用，内置贴图全部 CC0。
</details>

<details>
<summary><b>怎样在 Three.js 里生成一棵程序化树？</b></summary>

构建/引入 core 包后：`const tree = new BotanicalTree({ preset: 'oak', seed: 42 }); scene.add(tree.generateLODs());`。`BotanicalTree` 就是 `THREE.Group`，使用标准 PBR 材质，不依赖 Studio 的着色器。
</details>

<details>
<summary><b>怎样把程序化树导出成 GLB / glTF？</b></summary>

调用 `await tree.exportGLB({ mode: 'compat' })` 得到合并的 glTF 2.0 网格（任何导入器可读），或用 `mode: 'instanced'` 得到 `EXT_mesh_gpu_instancing` 实例化版本（体积约 1/5）。Studio 导出菜单调用同一套代码并嵌入 PNG 贴图；浏览器与 Node 均可用。
</details>

<details>
<summary><b>结果是确定的吗？能复现同一棵树吗？</b></summary>

能。相同 `preset + seed + params` 生成逐字节相同的顶点缓冲与 GLB；用 `#t=v1.…` URL Hash 或 `.preset.json` 基因组即可分享与复现。
</details>

<details>
<summary><b>可以商用吗？</b></summary>

可以。代码、着色器与脚本为 MIT；内置贴图与截图为 CC0-1.0；第三方依赖保留各自许可（见 `THIRD_PARTY_NOTICES.md`）。
</details>

<details>
<summary><b>支持 React / Vue / Svelte / 原生 JS 吗？</b></summary>

支持，它与框架无关。任何能承载 Three.js 场景的环境都可以使用（React Three Fiber 可写 `<primitive object={tree.generateLODs()} />`）；Core 可运行在浏览器、Worker 与 Node。
</details>

<details>
<summary><b>支持 LOD 与 GLB 导出吗？</b></summary>

支持。`generateLODs()` 返回三级 `THREE.LOD`；`exportGLB()` 提供两种模式。GLB 目前通过单元测试与浏览器内实际导出验证，尚未在外部 DCC 中做导入实测。
</details>

<details>
<summary><b>KTX2 贴图和离线使用呢？</b></summary>

KTX2 是需要 `toktx` 的可选脚本，尚未实测；默认管线是按需 WebP + 程序化回退。离线使用时，`npm run build:singlefile` 生成单个自包含的 `dist-single/index.html`（2.51 MB），`file://` 直接打开即可。
</details>

---

## 📜 许可与致谢

- **代码、着色器、脚本、文档**：[MIT](./LICENSE)。
- **贴图与截图**（`assets-src/textures/`、生成的 WebP、`docs/assets/`）：本项目合成生成，无第三方照片或图库素材，按 [CC0 1.0](./ASSETS_LICENSE.md) 贡献至公有领域。
- **第三方依赖**（未内嵌源码）：Three.js（MIT）、Vite（MIT）、vite-plugin-singlefile（MIT）、TypeScript（Apache-2.0）、Vitest（MIT）、sharp（Apache-2.0；libvips LGPL-3.0）、esbuild（MIT）——详见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。

**技术来源**：达芬奇管径模型（截面积守恒）、Vogel 黄金角叶序、趋光扭转与平行输运标架均为公开的图形学/植物建模方法；本项目从零实现，未拷贝第三方项目代码。

如果这个项目帮到了你，欢迎在 [GitHub](https://github.com/ruanruanxiaomao/procedural-botanical-tree) 点一个 ⭐，让更多人发现它。
