import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/**/*.test.ts', 'shared/**/*.test.ts'],
          // One file at a time: a shared real database cannot be reset by parallel files, and each
          // PGlite instance holds a full Postgres in WebAssembly memory. The suite still runs in seconds.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
      {
        plugins: [vue()],
        resolve: {
          alias: {
            '@': fileURLToPath(new URL('./client/src', import.meta.url)),
            '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
          },
        },
        test: {
          name: 'client',
          environment: 'jsdom',
          include: ['client/**/*.test.ts'],
          setupFiles: ['client/test/setup.ts'],
        },
      },
    ],
  },
});
