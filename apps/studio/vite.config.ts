import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const single = mode === 'singlefile';
  return {
    base: './',
    resolve: {
      // Consume the core package from TypeScript source so `npm run dev` / `typecheck` work
      // on a fresh clone before `packages/core/dist` has been built.
      alias: {
        '@botanical-tree/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url))
      }
    },
    plugins: single ? [viteSingleFile({ removeViteModuleLoader: true })] : [],
    server: { port: 5173, host: true },
    build: {
      target: 'es2022',
      outDir: single ? '../../dist-single' : 'dist',
      emptyOutDir: true,
      assetsInlineLimit: single ? 100_000_000 : 4096,
      chunkSizeWarningLimit: 5000,
      cssCodeSplit: false,
      sourcemap: false
    },
    worker: { format: 'es' }
  };
});
