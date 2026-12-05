// =====================================================================
//  MAMAYS · Edge Function "delivery"  — costo de delivery AUTOMÁTICO por distancia
//
//  POST { mamita_ids: string[], lat?: number, lng?: number, direccion?: string, zona?: string }
//  → { lat, lng, fuente_ubicacion, cotizaciones: [{ mamita_id, cotizacion_id, km, costo, fuera_de_zona, fuente }] }
//
//  1) Ubicación de entrega: la del GPS (lat/lng) o, si no, la DIRECCIÓN escrita convertida a coordenadas
//     (Google Geocoding si hay clave; si no, OpenStreetMap/Nominatim, gratis).
//  2) Ruta por calles desde la zona pública de cada mamita: Google Distance Matrix si hay clave;
//     si no, OSRM (OpenStreetMap, gratis). Si nada responde: línea recta × 1,35.
//  3) Precio: tabla de tarifas de MAMAYS (app_config.tarifa_delivery, la edita el administrador).
//  4) Se guarda una COTIZACIÓN (válida 30 min): el pedido cobra exactamente ese monto.
//
//  Secreto OPCIONAL (Supabase → Edge Functions → Secrets):  GOOGLE_MAPS_API_KEY
//  SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase automáticamente.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const GOOGLE = Deno.env.get('GOOGLE_MAPS_API_KEY') ?? ''
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const UA = { 'User-Agent': 'MAMAYS/5.0 (app de comida casera, Puno; mamayspuno@gmail.com)' }
type P = { lat: number; lng: number }

const enPeru = (p: P) => p.lat > -18.5 && p.lat < 0 && p.lng > -81.5 && p.lng < -68.5
function recta(a: P, b: P) {
  const r = (x: number) => (x * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
async function conTiempo<T>(p: Promise<T>, ms = 6000): Promise<T> {
  return await Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('tiempo')), ms))])
}

async function geocodificar(direccion: string, zona: string): Promise<{ p: P; fuente: string } | null> {
  const q = `${direccion}, ${zona ? zona + ', ' : ''}Puno, Perú`
  try {
    if (GOOGLE) {
      const r = await conTiempo(fetch(`https://maps.googleapis.com/maps/api/geocode/json?region=pe&address=${encodeURIComponent(q)}&key=${GOOGLE}`))
      const j = await r.json()
      const l = j.results?.[0]?.geometry?.location
      if (l) return { p: { lat: l.lat, lng: l.lng }, fuente: 'google' }
    }
    const r = await conTiempo(fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pe&q=${encodeURIComponent(q)}`, { headers: UA }))
    const j = await r.json()
    if (j?.[0]) return { p: { lat: Number(j[0].lat), lng: Number(j[0].lon) }, fuente: 'osm' }
  } catch { /* sin servicio de mapas */ }
  return null
}

async function rutaKm(a: P, b: P): Promise<{ km: number; fuente: 'google' | 'osrm' | 'aprox' }> {
  try {
    if (GOOGLE) {
      const r = await conTiempo(fetch(`https://maps.googleapis.com/maps/api/distancematrix/json?mode=driving&origins=${a.lat},${a.lng}&destinations=${b.lat},${b.lng}&key=${GOOGLE}`))
      const j = await r.json()
      const m = j.rows?.[0]?.elements?.[0]?.distance?.value
      if (typeof m === 'number') return { km: m / 1000, fuente: 'google' }
    }
    const r = await conTiempo(fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, { headers: UA }))
    const j = await r.json()
    const m = j.routes?.[0]?.distance
    if (typeof m === 'number') return { km: m / 1000, fuente: 'osrm' }
  } catch { /* sin servicio de rutas */ }
  return { km: recta(a, b) * 1.35, fuente: 'aprox' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  // quién pide: el comensal con su sesión
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return json({ error: 'NO_AUTENTICADO' }, 401)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json({ error: 'Datos incompletos.' }, 400) }
  const ids = (Array.isArray(b.mamita_ids) ? b.mamita_ids : []).map(String).slice(0, 5)
  if (!ids.length) return json({ error: 'Datos incompletos.' }, 400)

  let destino: P | null = typeof b.lat === 'number' && typeof b.lng === 'number' ? { lat: b.lat, lng: b.lng } : null
  let fuenteUbic = 'gps'
  if (!destino && typeof b.direccion === 'string' && b.direccion.trim().length >= 5) {
    const g = await geocodificar(b.direccion.trim(), String(b.zona ?? ''))
    if (g) { destino = g.p; fuenteUbic = g.fuente }
  }
  if (!destino || !enPeru(destino)) return json({ error: 'SIN_UBICACION' }, 400)

  const { data: ms } = await admin.from('profiles').select('id, lat, lng').in('id', ids).eq('role', 'mamita')
  const cotizaciones = []
  for (const m of ms ?? []) {
    if (m.lat == null || m.lng == null) { cotizaciones.push({ mamita_id: m.id, cotizacion_id: null, km: null, costo: null, fuera_de_zona: false, fuente: null }); continue }
    const r = await rutaKm({ lat: m.lat, lng: m.lng }, destino)
    const km = Math.round(r.km * 10) / 10
    const { data: costo } = await admin.rpc('tarifa_delivery', { p_km: km })
    const { data: q } = await admin.from('cotizaciones_delivery')
      .insert({ comensal_id: u.user.id, mamita_id: m.id, lat: destino.lat, lng: destino.lng, km, costo: costo ?? null, fuente: r.fuente })
      .select('id').single()
    cotizaciones.push({ mamita_id: m.id, cotizacion_id: q?.id ?? null, km, costo: costo ?? null, fuera_de_zona: costo == null, fuente: r.fuente })
  }
  return json({ lat: destino.lat, lng: destino.lng, fuente_ubicacion: fuenteUbic, cotizaciones })
})
