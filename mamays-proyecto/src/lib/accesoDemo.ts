/* v6.0 · Enlaces directos de la DEMO: …/artifact/…#supervisor, #mamita, #comensal, #nueva-mamita
   (en la demo las cuentas de ejemplo usan la clave demo123, salvo los repartidores, que tienen la suya; en la app real no hace nada) */
import { api } from '../data'

export const ACCESOS_DEMO = {
  supervisor: { titulo: 'Supervisor', dato: 'admin@demo.pe', ruta: '/admin', emoji: '🩷' },
  mamita: { titulo: 'Mamita', dato: '955000111', ruta: '/mamita', emoji: '👩‍🍳' },
  comensal: { titulo: 'Comensal', dato: 'comensal@demo.pe', ruta: '/comensal', emoji: '🍲' },
  repartidor: { titulo: 'Repartidor', dato: '994323818', ruta: '/repartidor', emoji: '🛵' },
} as const
export type AccesoDemo = keyof typeof ACCESOS_DEMO

/** Inicia sesión con la cuenta de ejemplo y devuelve a qué pantalla ir */
export async function entrarDemo(k: AccesoDemo): Promise<string> {
  const a = ACCESOS_DEMO[k]
  try { sessionStorage.setItem('mamays-portada-vista', '1') } catch { /* sin almacenamiento */ }
  if (k === 'repartidor') await api.ingresarConCelular(a.dato, 'deliboy994')
  else if (k === 'mamita') await api.ingresarConCelular(a.dato, 'demo123')
  else await api.signIn(a.dato, 'demo123')
  return a.ruta
}

/** Antes de abrir la app: si el enlace trae #supervisor, #mamita, #comensal o #nueva-mamita, entra directo */
export async function accesoDirectoDesdeHash() {
  if (api.mode !== 'demo') return
  const k = location.hash.replace(/^#/, '')
  if (k === 'nueva-mamita') { history.replaceState(null, '', '#/registro/mamita'); return }
  if (!(k in ACCESOS_DEMO)) return
  try { history.replaceState(null, '', `#${await entrarDemo(k as AccesoDemo)}`) } catch { history.replaceState(null, '', '#/') }
}
