import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@fairground/runtime': resolve(__dirname, '../fairground/packages/fairground-runtime/src'),
    },
  },
  test: {
    environment: 'jsdom',
  },
});
