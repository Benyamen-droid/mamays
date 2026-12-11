// Prepara el proyecto iOS de MAMAYS (solo en una Mac con Xcode): crea ios/ (si no existe), agrega los permisos
// de UBICACIÓN (GPS en vivo del repartidor) y de CÁMARA/FOTOS (foto de entrega y constancias) y sincroniza la web.
// Uso: npm run ios:prepare   (ya incluye "npm run build")   →   luego: npx cap open ios
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const run = (cmd) => { console.log(`\n> ${cmd}`); execSync(cmd, { stdio: 'inherit' }) }
const root = process.cwd()

if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('Falta dist/. Ejecuta primero: npm run build'); process.exit(1)
}
if (process.platform !== 'darwin') console.warn('⚠️  Para compilar la app de iPhone necesitas una Mac con Xcode. Igual se preparan los archivos.')
if (!fs.existsSync(path.join(root, 'ios'))) run('npx cap add ios')

// Permisos que iOS muestra al usuario (texto en español)
const plist = path.join(root, 'ios', 'App', 'App', 'Info.plist')
let pl = fs.readFileSync(plist, 'utf8')
const permisos = {
  NSLocationWhenInUseUsageDescription: 'MAMAYS usa tu ubicación para mostrar tu ruta de reparto en vivo, calcular la distancia y avisar al comensal cuando llegas.',
  NSCameraUsageDescription: 'MAMAYS usa la cámara para tomar la foto de evidencia de la entrega y las fotos de tus platitos.',
  NSPhotoLibraryUsageDescription: 'MAMAYS usa tus fotos para adjuntar constancias de pago y fotos de tus platitos.',
}
let cambios = 0
for (const [k, v] of Object.entries(permisos)) {
  if (pl.includes(`<key>${k}</key>`)) continue
  // se agrega antes del último </dict> del archivo
  const i = pl.lastIndexOf('</dict>')
  pl = `${pl.slice(0, i)}\t<key>${k}</key>\n\t<string>${v}</string>\n${pl.slice(i)}`
  cambios++
}
// v7.3 · poder abrir Waze y Google Maps directo
if (!pl.includes('<key>LSApplicationQueriesSchemes</key>')) {
  const i = pl.lastIndexOf('</dict>')
  pl = `${pl.slice(0, i)}\t<key>LSApplicationQueriesSchemes</key>\n\t<array><string>waze</string><string>comgooglemaps</string></array>\n${pl.slice(i)}`
  cambios++
}
if (cambios) fs.writeFileSync(plist, pl)
console.log(`\n✔ Permisos de iOS en Info.plist (${cambios} agregados)`)

run('npx cap sync ios')
console.log('\n✅ Proyecto iOS listo en ./ios\n   - Abre Xcode: npx cap open ios → elige tu equipo (Signing) → Run')
