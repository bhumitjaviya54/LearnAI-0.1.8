import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
if (process.env.VERCEL && process.env.VITE_API_BASE_URL && process.env.VITE_API_BASE_URL !== '/api')
  throw Error('Use /api for VITE_API_BASE_URL in Vercel.')
export default defineConfig({
  define: { __LEARN_AI_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        // Keep shared React dependencies out of the lazy reader and chart bundles.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('/axios/')) return 'http'
          if (id.includes('pdfjs-dist') || id.includes('/react-pdf/')) return 'reader'
          if (id.includes('/recharts/') || id.includes('/d3-')) return 'charts'
        },
      },
    },
  },
})
