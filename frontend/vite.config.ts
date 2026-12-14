import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  publicDir: false,
  server: { hmr: false, ws: false, fs: { allow: ['.', '../backend/data', '../backend/models'] } },
  devtools: false,
  plugins: [react()],
})
