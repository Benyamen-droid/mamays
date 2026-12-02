// Compila MAMAYS en UN solo archivo HTML conectado a Supabase (los datos se guardan en la nube).
// Uso: npx vite build -c vite.nube.config.ts  →  dist-nube/index.html
import fs from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const configEnLinea: Plugin = {
  name: 'mamays-config-en-linea',
  transformIndexHtml: (html) => html
    .replace(/<script src="\.\/config\.js"><\/script>/, () => `<script>${fs.readFileSync('public/config.js', 'utf8')}</script>`)
    .replace(/\s*<link rel="(icon|apple-touch-icon|manifest)"[^>]*>/g, ''),
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), configEnLinea, viteSingleFile()],
  publicDir: false,
  build: { outDir: 'dist-nube', chunkSizeWarningLimit: 4000 },
})
