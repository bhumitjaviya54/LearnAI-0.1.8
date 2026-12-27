import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  define: { __LEARN_AI_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/axios/')) return 'http'
          if (id.includes('pdfjs-dist') || id.includes('/react-pdf/')) return 'reader'
          if (id.includes('/recharts/') || id.includes('/d3-')) return 'charts'
        },
      },
    },
  },
})
