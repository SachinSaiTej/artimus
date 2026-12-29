import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Without this, `localhost` may mean IPv6 only, and http://127.0.0.1:5173 does not open.
  server: { host: '127.0.0.1' },
  build: {
    // The only chunk over 500 kB is ELK (auto-layout, ~1.45 MB / 445 kB gzip). It is
    // loaded on first Auto-layout click, never at startup. Initial JS stays < 400 kB.
    chunkSizeWarningLimit: 1500,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
