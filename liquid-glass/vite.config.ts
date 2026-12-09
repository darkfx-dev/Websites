import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        glass: resolve(__dirname, 'glass.html'),
        gallery: resolve(__dirname, 'gallery.html'),
      },
    },
  },
  base: './',
  server: { port: 5173, strictPort: true },
});
