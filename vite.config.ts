import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/nostr-tools/')) return 'nostr'
          if (id.includes('node_modules/react-virtuoso/')) return 'virtual-list'
        },
      },
    },
  },
})
