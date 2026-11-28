import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5175,
    host: true, // reachable from a phone on the same Wi-Fi for testing
    // The SWAS API (apps/api) runs on port 3001; the app reaches it at /res on the same address
    proxy: { '/res/': { target: 'http://127.0.0.1:3001', changeOrigin: false } },
  },
})
