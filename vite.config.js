import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The preview can be opened offline without a server, including on the demo PC.
export default defineConfig({
  root: 'src',
  plugins: [viteSingleFile()],
  esbuild: { jsx: 'automatic' },
  build: {
    outDir: '../dist', emptyOutDir: false,
    license: { fileName: 'licenses.md' },
    target: 'es2022', reportCompressedSize: false,
    rollupOptions: {
      onwarn(warning, emit) {
        // React server-component markers have no effect in this client-only bundle.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return
        emit(warning)
      },
    },
  },
})
