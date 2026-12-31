import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Tests run against the TypeScript sources of the core package directly.
export default defineConfig({
  resolve: {
    alias: {
      '@botanical-tree/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url))
    }
  },
  test: {
    environment: 'node',
    include: ['packages/core/test/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000
  }
});
