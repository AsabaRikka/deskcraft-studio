import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_PORT = process.env.API_PORT || process.env.PORT || '3847';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        deskcraft: path.resolve(__dirname, 'deskcraft.html'),
        curio: path.resolve(__dirname, 'curio.html'),
      },
    },
  },
  server: {
    port: 5173,
    watch: {
      ignored: ['**/data/**', '**/.deskcraft-data/**', '**/extension/**'],
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${API_PORT}`,
        changeOrigin: true,
      },
    },
  },
});
