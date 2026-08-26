import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The app calls the API at the relative '/api' (same-origin in production).
  // In dev, proxy that to the local backend on :4000 so it works the same way.
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});
