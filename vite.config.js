import { defineConfig } from 'vite';
// games are served from a subdirectory, so every asset path must be relative
export default defineConfig({ base: './', build: { outDir: 'dist', chunkSizeWarningLimit: 1500 } });
