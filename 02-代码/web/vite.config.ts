import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
  preview: { allowedHosts: ['.preview.chatgpt.site'] },
})
