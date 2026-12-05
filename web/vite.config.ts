import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
    // local dev: /api/state and /api/fund are served by `node dev-api.mjs` (Vercel functions in production)
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
  preview: { host: true, port: 4173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
