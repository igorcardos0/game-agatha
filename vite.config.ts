/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const isNative = mode === 'native';
  return {
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { host: true, port: 5173, strictPort: true },
    build: {
      target: 'baseline-widely-available', // Chrome 111+; casa com android.minWebViewVersion
      assetsInlineLimit: 0, // nunca embutir cartas em base64
      sourcemap: !isNative,
    },
    plugins: [react(), tailwindcss()],
    test: {
      environment: 'jsdom',
      setupFiles: ['src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      benchmark: { include: ['src/**/*.bench.ts'] },
      coverage: {
        provider: 'v8',
        include: ['src/engine/**', 'src/controller/**', 'src/layout/**'],
        exclude: ['src/engine/solver/**', '**/*.bench.ts', '**/*.test.ts'],
        thresholds: {
          'src/engine/**': { lines: 95, functions: 95, branches: 90 },
        },
      },
    },
  };
});
