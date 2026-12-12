import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss(), react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://localhost:4005', changeOrigin: true },
      '/uploads': { target: 'http://localhost:4005', changeOrigin: true },
      '/robots.txt': { target: 'http://localhost:4005', changeOrigin: true },
      '/sitemap.xml': { target: 'http://localhost:4005', changeOrigin: true },
    },
  },
});
