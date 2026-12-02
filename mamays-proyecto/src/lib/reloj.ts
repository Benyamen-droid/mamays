/**
 * Reloj CONFIABLE para el modo demo (sin servidor propio).
 * - Con internet: toma la hora de un servidor de hora (en el APK lee la cabecera Date de Google;
 *   en la web usa worldtimeapi / timeapi), así cambiar la hora del celular no sirve.
 * - Sin internet: recuerda la hora más avanzada que ya vio; si alguien atrasa la hora del
 *   celular (por ejemplo de 10:15 a 9:00), se sigue usando la que ya vio y los pedidos siguen cerrados.
 * Con Supabase la hora la decide la base de datos (America/Lima), que es lo que vale al pagar.
 */
import { CapacitorHttp } from '@capacitor/core'

const KEY = 'mamays-reloj-max'
const TOLERANCIA = 2 * 60_000 // 2 min: diferencias normales entre relojes
let offset = 0                // hora real − hora del celular (ms)
let verificadoEn = 0          // Date.now() de la última vez que se confirmó con internet
let enCurso: Promise<boolean> | null = null
let maxMem = 0

const nativo = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
const leerMax = () => { try { return Math.max(maxMem, Number(localStorage.getItem(KEY)) || 0) } catch { return maxMem } }
const guardarMax = (t: number) => { maxMem = Math.max(maxMem, t); try { localStorage.setItem(KEY, String(maxMem)) } catch { /* sin almacenamiento */ } }

/** Hora actual confiable (ms). Nunca retrocede respecto a lo ya visto en este celular. */
export function ahoraConfiable(): number {
  const t = Date.now() + offset
  const max = leerMax()
  if (t < max - TOLERANCIA) return max          // el reloj del celular se atrasó a mano
  if (t > max + 30_000) guardarMax(t)
  return Math.max(t, Math.min(max, t + TOLERANCIA))
}

/** true si la hora ya se confirmó con internet en los últimos 10 minutos */
export const relojVerificado = () => verificadoEn > 0 && Date.now() - verificadoEn < 10 * 60_000

async function horaDeInternet(): Promise<number | null> {
  if (nativo()) {
    for (const url of ['https://www.google.com/generate_204', 'https://www.cloudflare.com/cdn-cgi/trace']) {
      try {
        const r = await CapacitorHttp.request({ url, method: 'GET', connectTimeout: 4000, readTimeout: 4000 })
        const h = r.headers as Record<string, string>
        const d = h.Date ?? h.date
        if (d && !Number.isNaN(Date.parse(d))) return Date.parse(d)
      } catch { /* siguiente */ }
    }
  }
  const intentos: [string, (j: Record<string, unknown>) => number][] = [
    ['https://worldtimeapi.org/api/timezone/Etc/UTC', (j) => Number(j.unixtime) * 1000],
    ['https://timeapi.io/api/time/current/zone?timeZone=UTC', (j) => Date.parse(String(j.dateTime) + 'Z')],
  ]
  for (const [url, leer] of intentos) {
    try {
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
      if (!r.ok) continue
      const t = leer(await r.json())
      if (Number.isFinite(t) && t > 1.7e12) return t
    } catch { /* siguiente */ }
  }
  return null
}

/** Sincroniza con un servidor de hora (si hay internet). Devuelve true si lo logró. */
export function sincronizarReloj(): Promise<boolean> {
  if (relojVerificado()) return Promise.resolve(true)
  enCurso ??= (async () => {
    const t0 = Date.now()
    const real = await horaDeInternet()
    const t1 = Date.now()
    enCurso = null
    if (real == null) return false
    offset = real - (t0 + t1) / 2
    verificadoEn = t1
    // la hora verificada manda: si antes se guardó una hora adelantada a mano, se corrige
    maxMem = real; try { localStorage.setItem(KEY, String(real)) } catch { /* */ }
    return true
  })()
  return enCurso
}
