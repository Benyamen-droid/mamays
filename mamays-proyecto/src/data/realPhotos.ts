/**
 * Fotos REALES de platos andinos/peruanos para el modo demo.
 * Fuente: Wikimedia Commons (licencias libres CC BY / CC BY-SA). Autor y licencia en cada enlace.
 * Se cargan desde internet; si no hay conexión, la app muestra una ilustración de respaldo.
 * En la versión con Supabase, las fotos las sube cada mamita desde su celular.
 */
export interface RealPhoto { file: string; title: string }

export const PHOTOS = {
  chairo: { file: 'Chairo.jpg', title: 'Chairo' },
  chairo2: { file: 'Chairo paceno.jpg', title: 'Chairo' },
  pejerrey: { file: 'Pejerrey frito.jpg', title: 'Pejerrey frito' },
  olluquitoPollo: { file: 'Olluquito con pollo y arroz blanco B 11082011.jpg', title: 'Olluquito con pollo' },
  olluquitoCerdo: { file: 'Olluquito con cerdo y arroz blanco 21042010.JPG', title: 'Olluquito con cerdo' },
  chaufa: { file: 'Chaufa salvaje Selva 17042010.JPG', title: 'Arroz chaufa' },
  caucau: { file: 'Caucau.jpg', title: 'Cau cau' },
  caldo: { file: 'Caldo Gallina.jpg', title: 'Caldo de gallina' },
  kispinas: { file: 'Kispiñas.jpg', title: 'Kispiñas' },
  jugoQuinua: { file: 'Jugo de Quinua.jpg', title: 'Jugo de quinua' },
} satisfies Record<string, RealPhoto>

/** Foto incluida DENTRO de la app (la descarga scripts/descargar-fotos.mjs al compilar): se ve sin internet */
export const photoUrl = (p: RealPhoto) => {
  const slug = (Object.keys(PHOTOS) as (keyof typeof PHOTOS)[]).find((k) => PHOTOS[k].file === p.file)
  return slug ? `fotos/${slug}.jpg` : photoRemota(p)
}

/** La misma foto desde internet (Wikimedia Commons, tamaño estándar 960 px) */
export const photoRemota = (p: RealPhoto, width = 960) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p.file.replace(/ /g, '_'))}?width=${width}`

/** Si la foto local no está (p. ej. se compiló sin internet), su respaldo en internet */
export function respaldoRemoto(src: string): string | null {
  const m = /^(?:\.\/)?fotos\/([A-Za-z0-9]+)\.jpg$/.exec(src)
  if (!m) return null
  const p = (PHOTOS as Record<string, RealPhoto>)[m[1]]
  return p ? photoRemota(p) : null
}

/** Datos guardados por versiones anteriores (enlace de Wikimedia) → foto incluida en la app */
export function aFotoLocal(src: string): string {
  const m = /Special:FilePath\/([^?]+)/.exec(src)
  if (!m) return src
  const file = decodeURIComponent(m[1]).replace(/_/g, ' ')
  const p = Object.values(PHOTOS).find((x) => x.file === file)
  return p ? photoUrl(p) : src
}

export const photoPage = (p: RealPhoto) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(p.file.replace(/ /g, '_'))}`

export const CREDITS = Object.values(PHOTOS)
