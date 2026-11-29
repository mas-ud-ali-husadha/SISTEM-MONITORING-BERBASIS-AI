import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Port API Go (bukan 8000, itu layanan Python STT).
const API_PROXY_TARGET = 'http://127.0.0.1:8080';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // FE memanggil '/api/...' sehingga tidak perlu mengurus CORS di development.
    // Backend Go memakai CORS "*" + credentials yang tidak sah untuk browser,
    // jadi proxy ini bukan kemudahan, melainkan syarat.
    proxy: {
      '/api': {
        target: API_PROXY_TARGET,
        changeOrigin: true,
      },
    },
  },
});
