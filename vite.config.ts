/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/v2/',
  server: {
    port: 5173,
    open: false,
    host: '127.0.0.1'
  },
  build: {
    target: 'esnext',
    sourcemap: false
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
});
