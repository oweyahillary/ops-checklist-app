import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // PGlite ships its own WASM + data files; pre-bundling breaks their URLs.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  server: {
    port: 5173,
    // Remote mode only: the app calls '/api'; proxy it to the local backend.
    proxy: { '/api': 'http://localhost:4000' },
    // Local mode imports docs/schema.sql + the checklist seed (outside frontend/).
    fs: { allow: ['..'] },
  },
  worker: { format: 'es' },
});
