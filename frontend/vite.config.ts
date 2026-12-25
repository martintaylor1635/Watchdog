import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const backend = 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  // The app is one bundle of about 230 kB gzipped, served by the Watchdog
  // server on the local network; splitting it would not make it faster.
  build: { chunkSizeWarningLimit: 800 },
  server: {
    // changeOrigin stays false so the backend sees the browser's Host
    // header, which its same-origin WebSocket check compares with Origin.
    proxy: {
      '/api': { target: backend, changeOrigin: false },
      '/auth': { target: backend, changeOrigin: false },
      '/ws': { target: backend, changeOrigin: false, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
  },
});
