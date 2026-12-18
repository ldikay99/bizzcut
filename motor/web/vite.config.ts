import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mockMedia } from './vite-mock-media.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, here, '');
  const api = env.REEL_API ?? 'http://127.0.0.1:5178';
  const mediaDir = env.MOCK_MEDIA_DIR || path.resolve(here, '../../videos/bruto.proxy.studio');
  return {
    plugins: [react(), ...(env.VITE_MOCK === '1' ? [mockMedia(mediaDir)] : [])],
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        '/api/events': { target: api.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
        '/api': { target: api, changeOrigin: true },
        '/media': { target: api, changeOrigin: true },
        '/mcp': { target: api, changeOrigin: true },
      },
    },
    build: {
      // older Safari / Firefox / Chrome still parse the bundle (modern syntax is lowered; APIs they lack have fallbacks, lib/compat.ts)
      target: ['es2020', 'safari14', 'firefox90', 'chrome90', 'edge90'],
      sourcemap: true,
      chunkSizeWarningLimit: 600,
      // no manual chunks: hand-split vendor/react/icons chunks imported each other in a cycle and the
      // production build crashed on load ("t is not a function"); the bundler's own split is safe
    },
    worker: { format: 'es' as const },
  };
});
