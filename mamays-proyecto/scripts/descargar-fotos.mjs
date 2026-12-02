// Descarga las FOTOS REALES de los platos de ejemplo (Wikimedia Commons, licencias libres) y las guarda
// en public/fotos/ para que vayan DENTRO de la app (APK y web): se ven aunque no haya internet.
// Se ejecuta solo antes de "npm run build" (en GitHub Actions hay internet). Si no hay conexión, no falla:
// la app intenta cargar la foto desde internet y, si tampoco puede, muestra una ilustración.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const FOTOS = {
  chairo: 'Chairo.jpg',
  chairo2: 'Chairo paceno.jpg',
  pejerrey: 'Pejerrey frito.jpg',
  olluquitoPollo: 'Olluquito con pollo y arroz blanco B 11082011.jpg',
  olluquitoCerdo: 'Olluquito con cerdo y arroz blanco 21042010.JPG',
  chaufa: 'Chaufa salvaje Selva 17042010.JPG',
  caucau: 'Caucau.jpg',
  caldo: 'Caldo Gallina.jpg',
  kispinas: 'Kispiñas.jpg',
  jugoQuinua: 'Jugo de Quinua.jpg',
}
const UA = 'MamaysBuild/2.9 (app de comida casera de Puno; https://github.com/Benyamen-droid/mamays)'
const dir = path.join(process.cwd(), 'public', 'fotos')
fs.mkdirSync(dir, { recursive: true })

function urls(file) {
  const name = file.replace(/ /g, '_')
  const h = crypto.createHash('md5').update(name, 'utf8').digest('hex')
  const base = `https://upload.wikimedia.org/wikipedia/commons/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(name)}`
  const thumb = (w) => `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(name)}/${w}px-${encodeURIComponent(name)}`
  return [thumb(960), thumb(500), base]
}

let ok = 0, ya = 0
for (const [slug, file] of Object.entries(FOTOS)) {
  const dest = path.join(dir, `${slug}.jpg`)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 5000) { ya++; continue }
  let listo = false
  for (const u of urls(file)) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) })
      const tipo = r.headers.get('content-type') || ''
      if (!r.ok || !tipo.startsWith('image/')) continue
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length < 5000) continue
      fs.writeFileSync(dest, buf); ok++; listo = true
      console.log(`  ✔ ${slug}.jpg (${Math.round(buf.length / 1024)} KB)`)
      break
    } catch { /* se prueba el siguiente tamaño */ }
  }
  if (!listo) console.log(`  · ${slug}: sin conexión con Wikimedia, la app la cargará de internet`)
}
console.log(`Fotos reales: ${ok} descargadas, ${ya} ya estaban (public/fotos/).`)
