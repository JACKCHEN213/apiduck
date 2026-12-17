import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // workspace 包以 TS 源码分发，必须打进产物
  noExternal: ['@apiduck/shared'],
})
