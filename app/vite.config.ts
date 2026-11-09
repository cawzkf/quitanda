import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ['pdfjs-dist'] },
  clearScreen: false,
  server: {
    port: Number(process.env.QUITANDA_UI_PORT ?? 5173),
    strictPort: true,
    watch: {
      ignored: [
        '**/test-results*/**',
        '**/.design-review/**',
        '**/test-artifacts/**',
        '**/.wrangler/**',
      ],
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.QUITANDA_API_PORT ?? 8787}`,
        changeOrigin: false,
      },
    },
  },
})
