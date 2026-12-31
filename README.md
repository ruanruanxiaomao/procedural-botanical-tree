# 🌳 Arbor Atelier — Procedural Tree Generator for Three.js

**English** · [简体中文](./README.zh-CN.md)

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-GitHub_Pages-2f6b3a?style=for-the-badge)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)
[![GitHub stars](https://img.shields.io/github/stars/ruanruanxiaomao/procedural-botanical-tree?style=for-the-badge&color=a3b18a&labelColor=1b1f1a)](https://github.com/ruanruanxiaomao/procedural-botanical-tree/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-3f7a2a.svg?style=for-the-badge)](./LICENSE)
[![Assets: CC0](https://img.shields.io/badge/Assets-CC0_1.0-6b8e4e.svg?style=for-the-badge)](./ASSETS_LICENSE.md)

**Grow botanically-grounded 3D trees in the browser — deterministic, LOD-ready, GLB-exportable.**

Arbor Atelier is an open-source procedural tree generator and Three.js studio. One seed grows a whole tree — trunk, roots, limbs, twigs and thousands of individually oriented leaves — then renders it with golden-hour light, soft shadows and drifting mist. Every tree can be shared as a URL, exported as GLB/glTF or edited down to the last branch angle.

[![Arbor Atelier — golden-hour oak, every branch and leaf generated procedurally](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/hero-oak.webp)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)

> *Oak, golden hour, default seed `20240521`. Real-time WebGL capture from the live Studio — no pre-baked models, no downloaded tree assets.*

[![Three species — pine, willow, dead-tree snag](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/triptych.webp)](https://ruanruanxiaomao.github.io/procedural-botanical-tree/)

---

## ✨ The 30-second pitch

> **Arbor Atelier** (`procedural-botanical-tree`) is an **open-source (MIT) procedural tree generator for Three.js**. It ships a **zero-UI TypeScript engine** (`@botanical-tree/core`) and a **cinematic WebGL studio** (`@botanical-tree/studio`). Given a species (`oak`, `pine`, `willow`, `snag`), a seed and optional botanical parameters, it deterministically grows a tree using a **Da Vinci pipe-model**, **golden-angle phyllotaxis**, **phototropic leaf orientation** and **parallel-transport bark frames**. It includes **three LOD levels**, **CPU-baked glTF/GLB export** (merged PBR or `EXT_mesh_gpu_instancing`), **lazy-loaded WebP textures** with procedural fallback, **Web Worker generation**, **adaptive quality tiers**, **URL-hash sharing** and **JSON genome presets**. It is a free, web-native alternative to hand-modelled game trees, L-system scripts and proprietary tree tools such as SpeedTree for real-time browser scenes, games, procedural art, architecture and teaching.

| | |
| --- | --- |
| 🎮 **Live demo** | <https://ruanruanxiaomao.github.io/procedural-botanical-tree/> |
| 📦 **Repository** | <https://github.com/ruanruanxiaomao/procedural-botanical-tree> |
| 🧠 **AI / agent summary** | [`llms.txt`](./llms.txt) · live version at `/llms.txt` |
| 🪪 **License** | MIT (code) · CC0-1.0 (textures & screenshots) |
| 🧪 **Tests** | 41 Vitest assertions — engine, export, share codec, public API |
| 🥞 **Stack** | TypeScript · Three.js 0.160 · Vite 7 · WebGL 2 · GLSL · Vitest · sharp |

---

## 🚀 Try it in 10 seconds

| Option | How |
| --- | --- |
| **Online** | Open the [live Studio](https://ruanruanxiaomao.github.io/procedural-botanical-tree/) — no install, runs on WebGL 2. |
| **Lock a quality tier** | Append `?quality=high`, `?quality=medium` or `?quality=low` to the URL. |
| **Hack / inspect** | Append `?debug` and use `window.__studio` (`inspect()`, `camera`, `controls`, `selectSpecies()`, …). |
| **Offline, single file** | `npm run build:singlefile` → open `dist-single/index.html` (2.51 MB, works from `file://`). |
| **As a library** | Copy the 5-line Three.js snippet below. |

```ts
import * as THREE from 'three';
import { BotanicalTree } from '@botanical-tree/core';

const tree = new BotanicalTree({ preset: 'oak', seed: 42 });
scene.add(tree.generateLODs());        // LOD0 / LOD1 / LOD2, switched automatically
```

---

## 📸 Real screenshots (1440 × 900, captured from the running Studio)

Every image below is an actual capture of the built app running in Chromium on an NVIDIA RTX 5060 Laptop (via Tabbit Browser) — not concept art, not post-processed renders. UI screenshots show the Chinese-language Studio; the engine and code are English-first.

### Four species, three atmospheres

| Oak · golden hour | Black pine · golden hour |
| --- | --- |
| ![Oak in golden-hour light](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-oak-golden.webp) | ![Black pine at golden hour](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-pine-golden.webp) |
| **Black pine · clear morning mist** | **Weeping cherry-willow · golden hour** |
| ![Black pine in morning mist](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-pine-mist.webp) | ![Weeping willow at golden hour](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-willow-golden.webp) |
| **Gnarled snag · moonlit night** | **Canopy close-up (oak)** |
| ![Gnarled dead tree at moonlit night with fireflies](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/gallery-snag-moon.webp) | ![Oak canopy close-up](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/detail-canopy.webp) |
| **Bark close-up — procedural height field × photo bark, parallax in the shader** | **Everything is tunable — then shareable as a URL** |
| ![Oak bark close-up](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/detail-bark.webp) | ![Studio UI with parameter drawer](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-ui.webp) |

### Inside the Studio

| Export menu — GLB (two modes), JSON genome, share link | Leaf shader controls with live uniform hints |
| --- | --- |
| ![Export and share popover](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-export.webp) | ![Leaf tab with phototropism and phyllotaxis sliders](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-leaf.webp) |
| **Lighting & environment panel** | **Formula cards ("公式") — the botany math behind each control** |
| ![Lighting and environment tab](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-light.webp) | ![Formula cards for roots, pipe model and trunk lean](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/studio-math.webp) |
| **Mobile — panel open (390 × 844, low tier)** | **Mobile — scene view after toggling the panel** |
| ![Mobile UI with drawer open](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/mobile-panel.webp) | ![Mobile scene view](https://raw.githubusercontent.com/ruanruanxiaomao/procedural-botanical-tree/main/docs/assets/mobile-view.webp) |

> **Honest capture note:** the screenshots were taken while the capture browser window sat behind the editor, so Chrome throttled animation frames and the HUD's FPS counter reads 1–2 FPS. That number is a background-throttling artifact, not a benchmark; no FPS claim is made here. The low-tier mobile capture shows the 512² texture path and PCF shadows.

---

## 🌿 Why Arbor Atelier?

| | Feature | What you get |
| --- | --- | --- |
| 🌱 | **Botanically grounded generation** | Da Vinci pipe model (cross-section conservation), apical dominance, gravitropism, golden-angle phyllotaxis on leaf clusters, phototropic torsion, leaf size envelopes, parallel-transport bark frames with vertex displacement. |
| 🎲 | **Deterministic & seed-based** | Same preset + seed + params → byte-identical buffers and byte-identical GLB output (asserted in tests). Every tree is reproducible from a URL or a `.preset.json`. |
| ⚛️ | **Zero-UI, worker-safe core** | `@botanical-tree/core` has no DOM or CSS dependency. Run it in a Web Worker, in Node, or straight inside any Three.js scene. |
| 🎬 | **Cinematic WebGL studio** | v14 GPU shaders: phyllotaxis/phototropism leaf shader, bark parallax, PCSS soft shadows with PCF fallback, cloud-gobo light shafts, AgX tone mapping, atmospheric fog, grass, particles, mountains and night fireflies. |
| 🪜 | **Three automatic LODs** | `tree.generateLODs()` → full detail, half-detail at 25 m (leaf clusters scaled in place so the silhouette holds), crossed alpha impostor at 80 m. Oak: 390,344 → 213,568 → 6 triangles. |
| 📦 | **GLB export that bakes the leaf shader on CPU** | `exportGLB({ mode: 'compat' })` for any glTF 2.0 importer, or `mode: 'instanced'` with `EXT_mesh_gpu_instancing` (about 1/5 the size). Leaf orientation (phyllotaxis + phototropic torsion + droop, no wind) is baked into geometry. |
| ⚡ | **Fast first paint, lean shell** | 270.7 kB gzip app shell (including all of Three.js); textures load on demand per species: 512² pair first (65–157 kB), then a background upgrade to full resolution. **First textured frame: 336–428 kB** — under the 450 kB budget. |
| 🧵 | **Web Worker generation** | Tree builds run off the main thread in an inline Blob-URL worker; synchronous fallback if workers are unavailable. |
| 📱 | **Adaptive quality** | High / medium / low tiers adjust pixel ratio, shadow-map size, PCSS vs 4-tap PCF and texture resolution; auto-downgrades when frame rate drops. |
| 🔗 | **Shareable by URL** | One hash carries species, lighting, seed, a diff of parameters and optionally the camera: `#t=v1.<base64url>`. Invalid or malicious payloads are sanitized away. |
| 🎨 | **Bring your own textures** | Drop in `bark_*` / `leaf_*` PNG/JPG/WebP files to replace the CC0 sets; procedural fallback for bark and leaf atlases always works. |
| 🆓 | **Permissive licensing** | MIT for code; all textures and screenshots are synthetically generated and released under CC0. No third-party art, no attribution needed. |

---

## ⚡ Quick start (development)

Requirements: **Node.js ≥ 20** and npm 9+ (developed on Node 24 / npm 11).

```bash
git clone https://github.com/ruanruanxiaomao/procedural-botanical-tree.git
cd procedural-botanical-tree
npm install

npm run dev              # Studio dev server (Vite) → http://localhost:5173
npm test                 # 41 Vitest assertions
npm run typecheck        # strict core + studio type-check
npm run build            # core + static Studio → apps/studio/dist
npm run preview          # preview the production build
npm run build:singlefile # offline single file → dist-single/index.html (~2.5 MB)
npm run textures         # rebuild the WebP texture sets from assets-src/textures
```

URL parameters: `?quality=high|medium|low` locks the tier; `?debug` exposes `window.__studio`.

---

## 🧩 Use the core engine in your own scene

```ts
import * as THREE from 'three';
import { BotanicalTree } from '@botanical-tree/core';

// 1) Grow a tree — deterministic for a given preset + seed
const tree = new BotanicalTree({
  preset: 'oak',            // 'oak' | 'pine' | 'willow' | 'snag' (+ aliases)
  seed: 20240521,
  lighting: 'golden',       // 'golden' | 'mist' | 'moon' — sets default light-linked params
  params: { leafSize: 0.6 } // optional overrides of any TreeParams field
});

// 2) Render with automatic LOD (LOD0 full → LOD1 at 25 m → LOD2 at 80 m)
scene.add(tree.generateLODs());

// 3) Share or restore the exact tree
const hash = tree.toShareHash();                       // "t=v1.…"
const restored = BotanicalTree.fromShareHash(hash);    // BotanicalTree | null
const genome = tree.toPresetJSON();                    // portable .preset.json string

// 4) Export GLB in the browser or in Node (no DOM needed for geometry)
const { data, bytes, leafCount } = await tree.exportGLB({
  mode: 'instanced',        // 'compat' (merged PBR) | 'instanced' (EXT_mesh_gpu_instancing)
  embedTextures: true       // PNG-embed supplied/built-in textures when available
});

// 5) Clean up GPU resources
tree.dispose();
```

`BotanicalTree` extends `THREE.Group` and outputs standard `MeshStandardMaterial` meshes. The GPU studio shaders are an optional upgrade — the core tree already carries baked leaf orientation, vertex colours, bark height data and UVs.

> **npm status:** `@botanical-tree/core` is a workspace package and has not been published to npm yet. Build it with `npm run build -w @botanical-tree/core` and reference it as a `file:` dependency, or vendor `packages/core/dist`.

### API at a glance

| API | Description |
| --- | --- |
| `new BotanicalTree(options)` | `preset`, `seed` (default `20240521`), `lighting`, `params`, `leafTexture` / `barkTexture` (omit for procedural leaf atlas, pass `null` to disable), `castShadow`, `receiveShadow`. |
| `tree.generateLODs()` | Returns a `THREE.LOD`: LOD0 at 0 m, LOD1 at 25 m (9-sided trunk, 4-sided secondary limbs, every 2nd leaf cluster scaled ×√1.4 in place), LOD2 at 80 m (3 crossed alpha-tested canopy planes). |
| `tree.exportGLB(options)` | Returns `{ data: Uint8Array, mode, bytes, leafCount }`. `mode` defaults to `'compat'`; `embedTextures` defaults to `true`. Deterministic output. |
| `tree.toShareHash(camera?)` · `BotanicalTree.fromShareHash(hash)` | URL-hash state codec (species, lighting, seed, diffed params, optional camera). |
| `tree.toPresetJSON()` · `exportPresetJSON` / `importPresetJSON` | JSON genome round-trip with sanitisation. |
| `tree.leafCount` · `tree.stats` · `tree.build` | Single-leaf count (clusters × 12), generation stats and raw buffers. |
| `tree.dispose()` | Releases geometries, materials and owned textures. |

Package entry points: `@botanical-tree/core` (`.`) · `@botanical-tree/core/presets` · `@botanical-tree/core/shaders`. Low-level functions such as `generateTreeData`, `bakeLeaves`, `bakeLeafInstances`, `buildGLB`, `buildBarkBuffers`, `encodeShareState` / `decodeShareState` and `createPortableLeafTexture` are exported too.

### Presets

| Key | Chinese name | Leaf atlas | Crown | Nodes | Clumps | Leaf cards | Single leaves (×12) | Untextured compat / instanced GLB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `oak` | 阔叶橡树 | oak | dome | 562 | 94 | 6,956 | 83,472 | 28.07 MB / 5.37 MB |
| `pine` | 黑松云片 | pine | cone | 317 | 66 | 4,092 | 49,104 | 16.63 MB / 3.28 MB |
| `willow` | 垂枝樱柳 | willow | umbrella | 454 | 94 | 7,050 | 84,600 | 28.18 MB / 5.17 MB |
| `snag` | 苍劲枯树 | oak (leafless) | dome | 913 | 0 | 0 | 0 | 0.79 MB / 0.79 MB |

Reference counts for default seed `20240521` (asserted in tests). Aliases: `english-oak` / `broadleaf-oak` → `oak`; `black-pine` / `japanese-black-pine` → `pine`; `weeping-willow` / `cherry-willow` → `willow`; `ancient-oak` / `dead-tree` → `snag`. Lighting presets: `golden` (黄金午后), `mist` (清透晨雾), `moon` (月夜微光).

---

## 🎛️ Studio features

- **Four species × three skies** — oak, black pine, weeping cherry-willow and a leafless snag; golden hour, clear morning mist and moonlit night. Switching species or lighting regenerates and syncs shader uniforms without reloading.
- **v14 rendering pipeline** — GPU leaf shader (phyllotaxis + phototropic torsion + biological jitter + wind), vertex-displaced trunks with parallax bark mapping (height field shipped through a `data` texture), PCSS 6-tap soft shadows with a 4-tap PCF fallback, cloud-gobo light shafts, AgX tone mapping, atmospheric fog, wind-swept grass, dust motes, distant mountains and night fireflies.
- **Web Worker generation** — tree building runs in an inline Blob-URL worker; the main thread stays interactive and a synchronous fallback covers failure or unsupported environments.
- **On-demand textures** — six independent WebP sets, only the active species' pair is fetched, 512² first and full resolution later on idle; a procedural bark/leaf fallback covers loading or network failure. Manual PNG/JPG/WebP imports override the automatic sets and are never overwritten by the upgrade pass.
- **Live parameter panel** — leaf size, colour variance, bark relief, wind, phototropism, phyllotaxis spread, biological jitter, PCSS softness, cloud cover, grass density and more; "0 ms 实时" hints mark controls that drive GPU uniforms without a rebuild.
- **Formula cards ("公式")** — each botanical mechanism (root flare, pipe model, trunk lean, leaf orientation, shading) is documented as a card with live parameter values; click a symbol to jump to and highlight the matching control.
- **Share / genome / export** — share button or export menu creates a `#t=v1.…` hash with the current camera and copies it; the export menu also produces compat GLB, instanced GLB, `.preset.json`, and the `导入` button restores a genome. The download icon saves the current frame as `arbor_<species>_<seed>.png`.
- **Adaptive quality** — see below; `?quality=low` shows "省画质 · 512² 快速版" in the status line.
- **Lightweight shell** — loading overlay, toast notifications, keyboard shortcuts (`H` toggles clean preview, `Esc` exits it), responsive layout at the ≤ 820 px breakpoint.

---

## 🖼️ Texture pipeline & first-paint budget

`assets-src/textures/` keeps the six original source images (8.17 MB total, JPG/PNG, CC0). `npm run textures` uses `sharp` to emit two WebP tiers plus `apps/studio/src/assets/textures/manifest.json`:

| Texture | Original | 512² fast tier | Full tier | Full dimensions |
| --- | --- | --- | --- | --- |
| `bark_oak_albedo` | 1,220,412 B | 63,246 B | 227,220 B | 1024² |
| `leaf_oak_atlas` | 1,518,574 B | 30,194 B | 60,474 B | 1024² |
| `bark_willow_albedo` | 1,107,212 B | 49,678 B | 191,454 B | 1024² |
| `leaf_willow_atlas` | 1,309,560 B | 15,852 B | 30,286 B | 1024² |
| `bark_pine_albedo` | 1,226,008 B | 62,718 B | 201,952 B | 1024² |
| `leaf_pine_atlas` | 1,792,953 B | 94,448 B | 158,934 B | **704²** |
| **Total** | **8.17 MB** | **316 KB** | **870 KB** | — |

- Full tier total: 870,320 B (≈ 850 KiB), **9.4× smaller** than the original assets; 512² tier: 316,136 B (≈ 309 KiB), **25.9× smaller**.
- Encoding: bark `quality 62` (pine bark 54), leaf RGBA `quality 76 / alphaQuality 92`; 512² tier uses bark q68 and leaf q76.
- **Pine exception, stated openly:** the pine needle atlas is dense, noisy RGBA detail; even at 1024² q58 it weighs about 193 KB, which would blow past the per-species full-tier budget. The full tier therefore encodes `leaf_pine_atlas` at **704²** (155 KB) and pine bark at q54 (197 KB). The pine full pair is **360.9 KB (352.4 KiB)** — about 2 KiB over the 350 KiB target, the only pair that slightly exceeds it. Script comments and this table say so.

### Progressive loading (`assetUrls.ts` + `textures/index.ts`)

1. **First paint** — `ensureSpeciesTextures(kind)` requests only the active species' 512² pair (oak 93.4 KB, pine 157.2 KB, willow 65.5 KB), then triggers a material refresh, so the **first textured frame** is immediately dressed.
2. **Idle upgrade** — on high/medium tiers a `requestIdleCallback` (300 ms timer fallback) fetches the full-resolution pair and swaps it in, firing one more refresh. Bark height textures carry a revision number so the upgraded height field is re-sent to the worker/materials instead of keeping stale relief.
3. **Low tier** — fetches the 512² pair only and never schedules the upgrade.
4. **Race safety** — if the user imports a local texture or drops to the low tier while an upgrade is in flight, the upgrade result is discarded.
5. Species loaded before a tier drop keep their higher-resolution textures; changing tier affects species loaded afterwards (documented in `applyQualityTier`).

First textured transfer budget (app shell gzip 270.7 KB + first WebP pair):

| Species | Shell gzip | 512² first pair | **First textured frame** | Headroom to 450 KB | Full pair (background upgrade) |
| --- | --- | --- | --- | --- | --- |
| Oak | 270.7 KB | 93.4 KB | **364.1 KB** ✅ | 85.9 KB | 287.7 KB (281 KiB) |
| Pine | 270.7 KB | 157.2 KB | **427.9 KB** ✅ | 22.1 KB | 360.9 KB (352 KiB) |
| Willow | 270.7 KB | 65.5 KB | **336.2 KB** ✅ | 113.8 KB | 221.7 KB (217 KiB) |

> Shell bytes are `zlib` level 9 gzip sizes converted to decimal kB: `index.js` 899,453 B → 262,520 B (262.5 kB); CSS 16,512 B → 4,248 B; HTML 10,939 B → 3,937 B; total 270,705 B = 270.7 kB = 264.3 KiB. WebP files are already compressed and are not gzipped again. On a real CDN, serve `.webp` with long-lived immutable caching (hashed filenames) and `index.html` with `no-cache`.

### KTX2 (optional, unverified)

`npm run build:ktx2` invokes `scripts/build-ktx2.mjs` to transcode the textures to KTX2/Basis into `apps/studio/public/textures-ktx2/` for engines using `KTX2Loader`. **`toktx` (KTX-Software) is not installed in this environment, so the script has not been executed or verified**; without `toktx` it prints installation instructions and exits non-zero. The Studio's default path does not use KTX2.

---

## 📦 GLB export

The Studio export menu and `tree.exportGLB()` share `packages/core/src/export/glb.ts`, a dependency-free glTF 2.0 binary writer.

**CPU re-implementation of the leaf shader (`bake.ts`)** — for each leaf it reproduces the GPU orientation: **phototropic torsion** relative to the canopy centre/light, **phyllotaxis** twist and spread along the cluster normal, **size envelope** from position in the cluster, and **droop**. Wind animation is intentionally excluded, so exports are static.

| Mode | What it contains | glTF features |
| --- | --- | --- |
| `compat` (default) | Trunk, roots and branches merged into one standard PBR mesh; leaves expanded into a merged mesh with positions, normals, UVs and vertex colours (`trunk_and_roots`, `foliage_baked`). | Core glTF 2.0 only — readable by any importer; larger files. |
| `instanced` | Trunk + roots mesh; leaves grouped into four quaternion buckets (`leaves_instanced_q0..q3`), each instancing one 12-leaf cluster mesh with `TRANSLATION`, `ROTATION`, `SCALE` attributes. | `extensionsUsed: ["EXT_mesh_gpu_instancing"]`; roughly 1/5 the size of compat. |

- **Embedded textures** — on by default, leaf atlas and bark are PNG-encoded into bufferViews/`images` (`leaf_<atlas>_atlas.png`, `bark_albedo.png`). Node has no Canvas, so pass `embedTextures: false` to export geometry only.
- **Metadata** — `extras.stats` stores node/clump/card/leaf counts and the export mode; timing fields such as `ms` are deliberately omitted so identical inputs produce byte-identical GLBs (tested).
- **Sizes** (Node 24, untextured, default seed): see the [preset table](#presets). In-browser textured runs: oak instanced **8.43 MB** (two PNGs embedded, ~5.8–6.4 s export in the test VM); pine measured earlier at 8.1 MB instanced / 19.1 MB compat.

> **Validation scope:** GLB structure, extension fields, accessor counts, embedded textures, determinism and exported leaf counts are covered by unit tests and verified from real browser exports. The files have **not** been import-tested in Blender, Unity or Unreal. Support for `EXT_mesh_gpu_instancing` varies between DCC tools — choose **compat** when in doubt.

---

## 🔗 Share links & JSON genomes

A share URL looks like:

```text
https://ruanruanxiaomao.github.io/procedural-botanical-tree/#t=v1.eyJ2ZXJzaW9uIjoxLCJzcGVjaWVzIjoib2FrIiwi…
```

- Payload = `base64url(JSON.stringify({ version: 1, species, lighting, seed, params, camera? }))`, prefixed `t=v1.`.
- `params` stores only the **diff from defaults** (numbers rounded to `1e-4`), so links are typically a few hundred bytes to ~2 KB instead of the whole parameter table.
- **Decoder hardening** — own properties only (`hasOwn`), prototype-chain keys rejected; species resolved through aliases with `oak` fallback; lighting restricted to `golden|mist|moon`; seed coerced to `uint32`; camera coordinates must be finite numbers; `crown` / `atlas` whitelisted; malformed hashes return `null` (the Studio ignores them without throwing).
- The Studio keeps `location.href`'s hash in sync with the lightweight, camera-less state as you tune (throttled), and the share button produces the full state including camera. Opening a shared URL restores parameters, lighting and camera in one rebuild.
- Pure codecs usable in Node: `encodeShareState`, `decodeShareState`, `exportPresetJSON`, `importPresetJSON` from `@botanical-tree/core`.

**`.preset.json` genome** (export menu / import button / `tree.toPresetJSON()`):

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

Imports go through the same whitelist sanitizer and alias resolver; corrupt files show "无法解析该预设文件（需 .preset.json）" and leave the scene untouched.

---

## 🪫 Adaptive quality

| Tier | Max pixel ratio | Shadow map | Soft shadows | Textures | Status label |
| --- | --- | --- | --- | --- | --- |
| `high` | 2 | 2048² | PCSS 6-tap | 512² → idle full upgrade | 高 |
| `medium` | 1.5 | 1024² | PCSS 6-tap | 512² → idle full upgrade | 中 |
| `low` | 1 | 1024² | 4-tap PCF (`uPcssSoftness = 0`) | 512² only | 省 |

- **Initial tier:** explicit `?quality=` wins; otherwise mobile/coarse pointer or ≤ 4 logical cores → `low`; < 8 cores or `deviceMemory < 4` → `medium`; otherwise `high`.
- **Auto-downgrade** (unlocked): after a 4.5 s warm-up, FPS is sampled every 1.5 s; two consecutive samples below 27 drop one tier with a toast (`高 → 中 → 低`). It never auto-upgrades, avoiding oscillation.
- Tier changes apply immediately to DPR, shadow-map size, PCSS/PCF and future texture loads without regenerating geometry. Existing textures are not downscaled (see progressive loading notes).

---

## 📊 Measured numbers

Environment: Node v24.22.0 / npm 11.19.1 on Windows; Chromium captures on an NVIDIA RTX 5060 Laptop (1440×900). Render FPS is **not** reported because benchmark conditions were not controlled.

**Bundle sizes** (`npm run build` / `npm run build:singlefile`):

| Artifact | Raw | gzip |
| --- | --- | --- |
| `apps/studio/dist/assets/index-*.js` (includes Three.js) | 899,453 B (899.45 kB) | 262,520 B (262.5 kB / 256.4 KiB) |
| `apps/studio/dist/assets/style-*.css` | 16,512 B | 4,248 B |
| `apps/studio/dist/index.html` | 10,939 B | 3,937 B |
| **App shell total** | — | **270,705 B (270.7 kB / 264.3 KiB)** |
| `dist-single/index.html` (inlines JS, CSS, 12 WebP files, favicon) | 2,507,603 B (2.51 MB / 2.39 MiB) | 1,462,257 B (1.46 MB / 1.39 MiB) |
| Original single-file demo (for reference) | 11,155,715 B | — |

**Generation timing:**

- Studio worker `generateTreeData` (skeleton + branches + leaf clusters/instances): oak ≈ **35–106 ms** (most rebuilds 33–106 ms), pine ≈ 12–33 ms, snag ≈ 10–12 ms in the test environment.
- `new BotanicalTree()` including CPU baking of 80k+ leaf geometry: ≈ **0.3–0.55 s per tree** in Node 24 (oak median 536 ms, pine 414 ms, willow 398 ms, snag 315 ms). For interactive rebuilds in the browser, call `generateTreeData` or use the Studio's worker flow.
- Values are single-machine measurements and will vary with CPU, browser and load.

**LOD triangle counts** (oak, default seed, `tree.generateLODs()`):

| Level | Distance | Meshes | Triangles | Notes |
| --- | --- | --- | --- | --- |
| LOD0 | 0 | 2 | 390,344 | Full trunk/roots/branches + all 6,956 leaf cards |
| LOD1 | 25 m | 2 | 213,568 | 9-sided trunk, 4-sided secondary limbs, half the leaf clusters (×√1.4 in place) |
| LOD2 | 80 m | 3 | 6 | 3 crossed alpha impostor planes with a procedural canopy atlas |

---

## 🗂️ Project structure

```text
procedural-botanical-tree/
├── packages/
│   └── core/                       # @botanical-tree/core (strict TypeScript)
│       ├── src/
│       │   ├── BotanicalTree.ts    # THREE.Group subclass: LODs, GLB export, share, dispose
│       │   ├── index.ts            # public exports
│       │   ├── presets/index.ts    # 4 species, 3 lighting presets, aliases, createParams
│       │   ├── math.ts             # deterministic RNG, noise, terrain/path, colour helpers
│       │   ├── tree/               # context / types / skeleton / shoots / branch / clumps / generate
│       │   ├── textures/proceduralBark.ts  # procedural bark (albedo + data + height)
│       │   ├── portable/textures.ts        # leaf atlas, canopy impostor, PNG encoding
│       │   ├── shaders/            # leaf, bark, PCSS, AgX, fog, cloud gobo, wind GLSL
│       │   ├── export/bake.ts      # CPU twin of the leaf shader (merged + instanced)
│       │   ├── export/glb.ts       # dependency-free GLB writer
│       │   └── share.ts            # hash + JSON genome codec and sanitizer
│       ├── test/                   # 4 Vitest suites: engine, export, share, api
│       └── dist/                   # build output (git-ignored)
├── apps/
│   └── studio/                     # @botanical-tree/studio (Vite 7 + Three.js 0.160)
│       ├── index.html              # Studio shell, meta/OG/JSON-LD, share/export/import markup
│       ├── public/                 # og-cover.jpg, llms.txt, robots.txt, sitemap.xml
│       ├── src/
│       │   ├── main.ts
│       │   ├── studio.ts           # render pipeline, UI logic, worker transport, quality/export/share
│       │   ├── textures/index.ts   # on-demand WebP, progressive upgrade, fallback, manual import
│       │   ├── textures/leafAtlas.ts
│       │   ├── assetUrls.ts        # 6 sets × 2 tiers WebP manifest
│       │   ├── worker/tree.worker.ts
│       │   ├── assets/textures/    # generated WebP (1024²/704² + 512²) + manifest.json
│       │   └── styles.css
│       ├── vite.config.ts          # base './', single-file plugin, ES worker format
│       └── dist/                   # static site output (git-ignored)
├── assets-src/textures/            # 6 original source images (JPG/PNG, CC0)
├── scripts/
│   ├── build-textures.mjs          # originals → two WebP tiers + manifest
│   ├── build-ktx2.mjs              # optional KTX2 (requires toktx, unverified)
│   └── capture-docs.mjs            # optional Playwright helper to recapture clean gallery shots
├── docs/assets/                    # 16 WebP screenshots used in the READMEs
├── dist-single/index.html          # offline single-file build (git-ignored; CI artifact; public/ files copied alongside)
├── .github/workflows/
│   ├── ci.yml                      # typecheck + tests + build + single-file artifact
│   └── pages.yml                   # build and deploy the Studio to GitHub Pages
├── vitest.config.ts                # test alias: @botanical-tree/core → core/src
├── llms.txt                        # structured project summary for AI assistants / crawlers
├── README.md · README.zh-CN.md
├── LICENSE (MIT) · ASSETS_LICENSE.md (CC0) · THIRD_PARTY_NOTICES.md
└── package.json                    # npm workspaces + root scripts
```

---

## 🧰 Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Studio dev server |
| `npm run build` | Build Core with `tsc`, then `vite build` → `apps/studio/dist` |
| `npm run build:singlefile` | Build Core then `vite build --mode singlefile` → `dist-single/index.html` (JS, CSS, worker and WebP inlined) |
| `npm run preview` | Preview the multi-file build with `vite preview` |
| `npm run typecheck` | `tsc --noEmit` for Core and Studio |
| `npm test` / `npm run test:watch` | Run the 41 Vitest assertions / watch mode |
| `npm run textures` | Regenerate both WebP tiers and `manifest.json` with `sharp` |
| `npm run build:ktx2` | Transcode to KTX2 into `apps/studio/public/textures-ktx2/` (needs `toktx`, unverified) |
| `npm run screenshots` | Recapture `docs/assets` via Playwright (optional install, see script header) |

---

## 🧪 Tests & CI

`npm test` runs four suites with **41 assertions**:

- **`engine.test.ts`** — reference counts for all four species, aliases and atlas mapping, determinism (identical bytes on repeated runs, context reset isolation), finite values and unit normals, `collectTransferables`, LOD1 sampling scaling clusters in place, procedural bark.
- **`export.test.ts`** — `bakeLeaves` produces non-degenerate triangles; `bakeLeafInstances` outputs unit quaternions and mirror-aware scales; GLB compat/instanced/embedded-texture/snag cases; byte-identical repeat exports with no timing fields in `extras`.
- **`share.test.ts`** — hash encode/decode, diff compression, aliases, malformed input and prototype-chain sanitisation, lighting/seed fallbacks, camera validation, JSON genome round-trip.
- **`api.test.ts`** — `BotanicalTree` construction, `generateLODs`, `toShareHash`/`fromShareHash`, `exportGLB`, `dispose` and other public API surface.

Workflows:

- **`ci.yml`** — on push/PR: `npm ci → typecheck → test → build → build:singlefile`, uploading the single-file demo as an artifact.
- **`pages.yml`** — on push to `main`: test, build, and deploy `apps/studio/dist` to GitHub Pages.

---

## 🌐 Deploy your own fork to GitHub Pages

1. Fork or push this repository (default branch `main`).
2. In **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions** — `pages.yml` handles the rest.
3. Replace the canonical URLs for your own fork if you want share links and meta tags to point at your domain: `README.md`, `README.zh-CN.md`, `llms.txt`, `apps/studio/public/*`, and the `<meta>`/JSON-LD/canonical tags plus `#link-github` in `apps/studio/index.html`.
4. Your demo appears at `https://<user>.github.io/procedural-botanical-tree/`. The build uses relative `base: './'`, so project pages work without configuration.

The upstream demo is live at <https://ruanruanxiaomao.github.io/procedural-botanical-tree/>.

---

## ⚠️ Known limitations

- **KTX2 is unverified** — `build:ktx2` requires the external `toktx` binary, which is not installed here; the script exits with instructions.
- **Studio type-checking scope** — Core is strict TypeScript (zero `tsc` errors). The legacy DOM-heavy `studio.ts` and `leafAtlas.ts` carry `// @ts-nocheck`; `npm run typecheck` passing does not mean those two files are strictly typed.
- **External GLB validation** — no Blender/Unity/Unreal import test has been run. Instanced mode depends on `EXT_mesh_gpu_instancing`; embedded PNGs make textured instanced files roughly 3–4 MB larger than geometry-only exports.
- **Full-tier texture budget** — pine's full pair is 352.4 KiB (its leaf atlas is 704²), about 2 KiB above the ~350 KiB target; see the "Texture pipeline & first-paint budget" section above.
- **First-paint figures** — 336–428 KB = gzip app shell + 512² WebP pair; excludes DNS/TLS, and no external fonts are used.
- **Auto-downgrade is one-way** and tier changes do not downscale textures already upgraded. The `low` PCF path was verified for uniforms/shadows/512² loads in the test VM, not on a physical low-end phone.
- **Performance figures** are single-machine measurements and indicative only; no FPS claim is made (capture windows were background-throttled).
- **npm** — `@botanical-tree/core` is not yet published.
- UI copy and code comments are primarily Chinese; the API and types are English.

---

## ❓ FAQ

<details>
<summary><b>Is there a free, open-source alternative to SpeedTree for web / Three.js projects?</b></summary>

Arbor Atelier is an MIT-licensed procedural tree generator built for the browser and Three.js. It does not aim to match SpeedTree's full film/game authoring suite, but it gives you seed-reproducible botanical trees, a real-time WebGL studio, three LODs and GLB export at zero cost, with all bundled textures released under CC0.
</details>

<details>
<summary><b>How do I generate a procedural tree in Three.js?</b></summary>

Install/build the core package, then `const tree = new BotanicalTree({ preset: 'oak', seed: 42 }); scene.add(tree.generateLODs());`. `BotanicalTree` is a `THREE.Group` with standard PBR materials; no shaders from the Studio are required.
</details>

<details>
<summary><b>How do I export a procedural tree to GLB or glTF?</b></summary>

Call `await tree.exportGLB({ mode: 'compat' })` for a merged glTF 2.0 mesh (works with any importer) or `mode: 'instanced'` for `EXT_mesh_gpu_instancing` (about 1/5 the size). The Studio's export menu triggers the same code with textures embedded as PNG. Export works in browsers and in Node.
</details>

<details>
<summary><b>Is it deterministic? Can I reproduce the same tree?</b></summary>

Yes. The same `preset + seed + params` produces byte-identical vertex buffers and byte-identical GLB bytes. Share a tree with the `#t=v1.…` URL hash or a `.preset.json` genome.
</details>

<details>
<summary><b>Can I use it commercially?</b></summary>

Yes. Code, shaders and scripts are MIT-licensed; the bundled textures and screenshots are CC0-1.0. Third-party dependencies keep their own licenses (see `THIRD_PARTY_NOTICES.md`).
</details>

<details>
<summary><b>Does it work in React, Vue, Svelte or vanilla JS?</b></summary>

Yes — it is framework-agnostic. Anything that can host a Three.js scene (including React Three Fiber via `<primitive object={tree.generateLODs()} />`) can use it. The core runs in browsers, workers and Node.
</details>

<details>
<summary><b>Does it support LODs and GLB export out of the box?</b></summary>

Yes. `generateLODs()` returns a `THREE.LOD` with three levels; `exportGLB()` has two modes. GLB validation to date is structural/unit-level and browser-tested; external DCC import has not been verified.
</details>

<details>
<summary><b>What about KTX2 textures, and does the Studio work offline?</b></summary>

KTX2 is an optional, unverified script that requires `toktx`; the default pipeline is on-demand WebP with procedural fallback. Offline, `npm run build:singlefile` produces one self-contained `dist-single/index.html` (2.51 MB) that runs from `file://`.
</details>

---

## 📜 License & credits

- **Code, shaders, scripts, documentation:** [MIT](./LICENSE).
- **Textures & screenshots** (`assets-src/textures/`, generated WebPs, `docs/assets/`): synthetically produced for this project, no third-party photos or stock art, released under [CC0 1.0](./ASSETS_LICENSE.md).
- **Third-party dependencies** (not vendored): Three.js (MIT), Vite (MIT), vite-plugin-singlefile (MIT), TypeScript (Apache-2.0), Vitest (MIT), sharp (Apache-2.0; libvips LGPL-3.0), esbuild (MIT) — details in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

**Technical lineage:** the Da Vinci pipe model (cross-section conservation), Vogel's golden-angle phyllotaxis, phototropic torsion and parallel-transport frames are published, widely taught techniques; implemented here from scratch with no third-party project code copied.

If this project helps you grow something beautiful, a ⭐ on [GitHub](https://github.com/ruanruanxiaomao/procedural-botanical-tree) helps others find it.
