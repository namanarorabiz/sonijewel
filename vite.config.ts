import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            /\/node_modules\/(?:victory-vendor|d3-[^/]+|decimal\.js-light)\//.test(
              id,
            )
          )
            return 'chart-math'
          if (/\/node_modules\/recharts\//.test(id)) return 'charts'
        },
      },
    },
  },
})
