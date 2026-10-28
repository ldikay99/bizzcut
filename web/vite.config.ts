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
      target: 'es2022',
      sourcemap: true,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules')) {
              if (/[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
              if (id.includes('lucide-react')) return 'icons';
              return 'vendor';
            }
            if (id.includes(`${path.sep}mock${path.sep}`) || id.includes('/mock/')) return 'mock';
            return undefined;
          },
        },
      },
    },
    worker: { format: 'es' as const },
  };
});
