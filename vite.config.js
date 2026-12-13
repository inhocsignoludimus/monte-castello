import { defineConfig } from 'vite';

// Relative base so the static dist/ works on GitHub Pages and itch.io.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
