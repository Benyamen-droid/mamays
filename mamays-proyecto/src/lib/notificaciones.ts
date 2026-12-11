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
        if (t > ahora + 5000) lista.push({ id: IDS[k * 2 + j], title, body, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#E8137A', schedule: { at: new Date(t - offset), allowWhileIdle: true } })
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
    await LocalNotifications.schedule({ notifications: [{ id: ID_AHORA, title: '🔒 Pedidos cerrados', body: `Pedidos cerrados. Vuelve mañana antes de las ${horaBonita(hora)} 🍲`, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#E8137A', schedule: { at: new Date(Date.now() + 800) } }] })
    try { localStorage.setItem('mamays-noti-cerrado', dia) } catch { /* */ }
  } catch { /* */ }
}

/** Muestra una notificación del sistema (barra del celular) para un aviso nuevo de MAMAYS (solo APK) */
export async function notificarSistema(n: { id: string; title: string; body: string }) {
  if (!(await preparar())) return
  let h = 0; for (const c of n.id) h = (h * 31 + c.charCodeAt(0)) | 0
  try {
    await LocalNotifications.schedule({ notifications: [{ id: 3000 + (Math.abs(h) % 90000), title: n.title, body: n.body, channelId: CANAL, smallIcon: 'ic_stat_mamays', iconColor: '#E8137A', schedule: { at: new Date(Date.now() + 300) } }] })
  } catch { /* */ }
}

/** v7.0 · Aviso diario a las 11:30 a. m. (hora de Perú) para que la mamita o el supervisor revisen los pedidos (APK) */
const IDS_1130 = Array.from({ length: 7 }, (_, i) => 2100 + i)
/** Canal propio para la alerta de las 11:30: suena y vibra fuerte (patrón largo) aunque el celular esté bloqueado */
const CANAL_1130 = 'revisar-pedidos'
export async function programarAlertaRevision(rol: 'mamita' | 'comensal') {
  if (!(await preparar())) return
  try {
    await LocalNotifications.createChannel({ id: CANAL_1130, name: 'Revisar pedidos (11:30 a. m.)', description: 'Aviso diario para revisar tus pedidos', importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#E8137A' }).catch(() => {})
    await LocalNotifications.cancel({ notifications: IDS_1130.map((id) => ({ id })) })
    const ahora = Date.now()
    const lima = new Date(ahora - 5 * HORA)
    const lista: LocalNotificationSchema[] = []
    for (let k = 0; k < 7; k++) {
      const t = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate() + k, 11 + 5, 30) // 11:30 Lima = 16:30 UTC
      if (t > ahora + 5000) lista.push({
        id: IDS_1130[k], channelId: CANAL_1130, smallIcon: 'ic_stat_mamays', iconColor: '#E8137A', schedule: { at: new Date(t), allowWhileIdle: true },
        title: '⏰ Son las 11:30 a. m. · ¡Revisa tus pedidos!',
        body: rol === 'mamita' ? 'Mira tus pedidos y decide si sigues recibiendo o cierras por hoy 🍲' : 'Mira cómo va tu almuerzo o pide tu platito casero de hoy 🍲',
        extra: { ruta: rol === 'mamita' ? '/mamita/pedidos' : '/comensal/pedidos', alerta1130: true },
      })
    }
    if (lista.length) await LocalNotifications.schedule({ notifications: lista })
  } catch { /* sin permiso: queda el aviso dentro de la app */ }
}

/** v7.2 · la administradora y el repartidor NO reciben la alerta de las 11:30: se borran las que hubiera programadas */
export async function cancelarAlertaRevision() {
  if (!(await preparar())) return
  try { await LocalNotifications.cancel({ notifications: IDS_1130.map((id) => ({ id })) }) } catch { /* */ }
}

/** Al tocar una notificación que trae una ruta (por ejemplo la de las 11:30), abre esa pantalla de la app */
let escuchando = false
export function escucharToquesNotificacion() {
  if (escuchando || !nativo()) return
  escuchando = true
  LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
    const ruta = (e.notification?.extra as { ruta?: string } | undefined)?.ruta
    if (ruta) location.hash = '#' + ruta
  }).catch(() => { escuchando = false })
}
