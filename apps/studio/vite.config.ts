import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const single = mode === 'singlefile';
  return {
    base: './',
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
