import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * API của BE chạy ở cổng 4000 (`apps/api`). Đổi hằng số này nếu chạy API ở
 * cổng khác; không đọc `process.env` để giữ devDependencies tối thiểu.
 */
const API_TARGET = 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
    },
  },
  preview: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
