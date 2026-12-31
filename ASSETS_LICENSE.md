# Asset License

The MIT license in [`LICENSE`](./LICENSE) covers the source code, shaders, build scripts and
documentation in this repository. Creative assets are licensed as follows.

## Texture sources — CC0 1.0 (Public Domain)

Files covered:

- `assets-src/textures/` — the six original 1024×1024 source textures
  (`bark_{oak,pine,willow}_albedo.{jpg,png}` and `leaf_{oak,pine,willow}_atlas.png`)
- `apps/studio/src/assets/textures/**/*.webp` — the optimized 1024² / 512² WebP files generated from
  those originals by `npm run textures`
- `docs/assets/*.webp` — screenshots captured from the Studio

These textures were **generated synthetically (procedurally / with generative AI tools) for this
project** and contain no third-party photographs, scans, or stock imagery. To the extent possible
under law, their authors dedicate them to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). You may use, modify,
redistribute and sell them without attribution. Attribution to this repository is appreciated but
not required.

The procedural bark and leaf atlas generated at runtime by `@botanical-tree/core` is code output and
is covered by the MIT license.

## Replacing textures

The Studio's texture bar (or drag-and-drop) lets you load your own `bark_*` / `leaf_*` PNG/JPG/WebP
files at runtime — those files remain yours and are never uploaded anywhere. If you replace the
files under `assets-src/textures/` in a fork, update this notice if your new files carry different
terms.

## Third-party code

All third-party packages are consumed as dependencies (not vendored) and keep their own licenses;
see [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
