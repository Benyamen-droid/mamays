/**
 * Notificaciones del CELULAR (barra de notificaciones / pantalla bloqueada) para el cierre de pedidos.
 * En el APK usa @capacitor/local-notifications: avisa 30 minutos antes del cierre, a la hora del cierre
 * y, si el comensal abre la app después, al instante. Las horas se calculan con la hora del SERVIDOR
 * (hora de Perú), así que cambiar la hora del teléfono no cambia el aviso.
 * En la web no hay notificaciones del sistema: la app muestra el aviso dentro de la pantalla.
 */
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import type { CierreModo } from './types'

const nativo = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
const CANAL = 'pedidos'
const ID_AHORA = 1999
const IDS = Array.from({ length: 14 }, (_, i) => 2000 + i)
const HORA = 3600_000

export const horaBonita = (h: string) => { const [hh, mm] = h.split(':').map(Number); return `${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, '0')} ${hh >= 12 ? 'p. m.' : 'a. m.'}` }

let listoCanal: Promise<boolean> | null = null
/** Pide permiso una sola vez y crea el canal “Pedidos” (sale como aviso emergente) */
function preparar(): Promise<boolean> {
  if (!nativo()) return Promise.resolve(false)
  listoCanal ??= (async () => {
    try {
      let p = await LocalNotifications.checkPermissions()
      if (p.display !== 'granted') p = await LocalNotifications.requestPermissions()
      if (p.display !== 'granted') return false
      await LocalNotifications.createChannel({ id: CANAL, name: 'Pedidos del almuerzo', description: 'Avisos del horario de pedidos', importance: 5, visibility: 1, vibration: true }).catch(() => {})
      return true
    } catch { return false }
  })()
  return listoCanal
}

/** Programa los avisos de los próximos 7 días según el modo y la hora de cierre del administrador */
export async function programarAvisosCierre({ modo, hora, offset }: { modo: CierreModo; hora: string; offset: number }) {
  if (!(await preparar())) return
  try {
    await LocalNotifications.cancel({ notifications: IDS.map((id) => ({ id })) })
    if (modo !== 'automatico') return
    const [hh, mm] = hora.split(':').map(Number)
    const ahora = Date.now() + offset                    // hora del servidor
    const lima = new Date(ahora - 5 * HORA)
    const lista: LocalNotificationSchema[] = []
    for (let k = 0; k < 7; k++) {
      const cierre = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate() + k, hh + 5, mm) // 10:00 Lima = 15:00 UTC
      const avisos: [number, string, string][] = [
        [cierre - 30 * 60_000, '⏰ ¡Quedan 30 minutos para pedir!', `Los pedidos del almuerzo cierran a las ${horaBonita(hora)} (hora de Perú). Elige tu platito 🍲`],
        [cierre, '🔒 Pedidos cerrados por hoy', `Vuelve mañana antes de las ${horaBonita(hora)}. Igual puedes mirar el menú 🍽️`],
      ]
      avisos.forEach(([t, title, body], j) => {
        if (t > ahora + 5000) lista.push({ id: IDS[k * 2 + j], title, body, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#FE504F', schedule: { at: new Date(t - offset), allowWhileIdle: true } })
      })
    }
    if (lista.length) await LocalNotifications.schedule({ notifications: lista })
  } catch { /* sin permiso o sin soporte: queda el aviso dentro de la app */ }
}

/** Al abrir la app después del cierre: notificación al instante (una vez por día) */
export async function avisarCerradoAhora(hora: string, offset: number) {
  const dia = new Date(Date.now() + offset - 5 * HORA).toISOString().slice(0, 10)
  try { if (localStorage.getItem('mamays-noti-cerrado') === dia) return } catch { /* */ }
  if (!(await preparar())) return
  try {
    await LocalNotifications.schedule({ notifications: [{ id: ID_AHORA, title: '🔒 Pedidos cerrados', body: `Pedidos cerrados. Vuelve mañana antes de las ${horaBonita(hora)} 🍲`, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#FE504F', schedule: { at: new Date(Date.now() + 800) } }] })
    try { localStorage.setItem('mamays-noti-cerrado', dia) } catch { /* */ }
  } catch { /* */ }
}

/** Muestra una notificación del sistema (barra del celular) para un aviso nuevo de MAMAYS (solo APK) */
export async function notificarSistema(n: { id: string; title: string; body: string }) {
  if (!(await preparar())) return
  let h = 0; for (const c of n.id) h = (h * 31 + c.charCodeAt(0)) | 0
  try {
    await LocalNotifications.schedule({ notifications: [{ id: 3000 + (Math.abs(h) % 90000), title: n.title, body: n.body, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#FE504F', schedule: { at: new Date(Date.now() + 300) } }] })
  } catch { /* */ }
}
