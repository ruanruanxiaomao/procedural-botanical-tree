# Third-Party Notices

This project builds on the following open-source packages. They are installed via npm and are not
vendored into the source tree; their license texts ship with each package in `node_modules/`.

| Package | Version | License | Role |
| --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.160.0 | MIT | WebGL renderer, scene graph, PBR materials, OrbitControls |
| [vite](https://github.com/vitejs/vite) | 7.x | MIT | Studio dev server and production bundler |
| [vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) | 2.x | MIT | Inlines JS/CSS/assets for `dist-single/index.html` |
| [typescript](https://github.com/microsoft/TypeScript) | 5.x | Apache-2.0 | Type-checking and core package build |
| [vitest](https://github.com/vitest-dev/vitest) | 3.x | MIT | Unit tests |
| [sharp](https://github.com/lovell/sharp) | 0.35.x | Apache-2.0 | Build-time texture resizing / WebP encoding and docs screenshot conversion (libvips: LGPL-3.0) |
| [@types/three](https://github.com/DefinitelyTyped/DefinitelyTyped) | 0.160.0 | MIT | Type definitions |
| [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) | 24.x | MIT | Type definitions |
| esbuild (transitive via Vite) | — | MIT | JS/TS transform & minification |

## Optional external tools (not bundled)

- **KTX-Software (`toktx`)** — Apache-2.0 — only required if you run the optional
  `npm run build:ktx2` texture pipeline: <https://github.com/KhronosGroup/KTX-Software>
- **Playwright** — Apache-2.0 — only required if you want to regenerate `docs/assets/*.webp` with
  `npm run screenshots`; it is intentionally not a dependency of the default install.
- **KTX2 / Basis Universal loaders** — `three/examples/jsm/loaders/KTX2Loader.js` ships with three.js
  (MIT) if you wire the optional KTX2 output into an engine pipeline.
