import { defineConfig } from 'vite';

// local dev: `node server.mjs local` serves /api/state, /api/fund, the /rpc proxy and the /ws live feed on port 3000
const server = process.env.DEMIRCI_SERVER || 'http://localhost:3000';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target: server, changeOrigin: true },
      '/rpc': { target: server, changeOrigin: true },
      '/ws': { target: server.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
    },
  },
  preview: { host: true, port: 4173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
