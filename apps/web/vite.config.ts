import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
      '/mock': { target: 'http://localhost:3000', changeOrigin: true },
      '/docs-api': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
  build: {
    // Monaco 编辑器与 Element Plus 已拆为独立 vendor chunk，体积由其自身决定（gzip 后约 1.1MB / 0.26MB）
    chunkSizeWarningLimit: 4200,
    rollupOptions: {
      output: {
        // 把体积大且低频变动的依赖拆成独立 chunk，避免业务代码与编辑器/组件库耦合在一个大包里
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('monaco-editor')) return 'monaco'
          if (id.includes('element-plus') || id.includes('@element-plus')) return 'element-plus'
          if (id.includes('vue-router') || id.includes('pinia') || id.includes('@vue/') || id.includes('/vue/')) {
            return 'vue-vendor'
          }
          return 'vendor'
        },
      },
    },
  },
})
