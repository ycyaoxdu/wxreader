import { defineConfig } from 'vite';
import { cpSync, mkdirSync } from 'node:fs';

// PDF.js loads these lazily. Package them locally for offline CJK books.
export default defineConfig({
  build: { target: 'safari16', chunkSizeWarningLimit: 650 },
  plugins: [
    {
      name: 'pdf-resources',
      buildStart() {
        mkdirSync('public/pdf', { recursive: true });
        for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
          cpSync('node_modules/pdfjs-dist/' + dir, 'public/pdf/' + dir, { recursive: true });
        }
      },
    },
  ],
});
