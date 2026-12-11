/* v7.3 · Navegación por voz con Waze o Google Maps, directo a la dirección que toca:
   antes de recoger → la cocina de la mamá; ya recogido («En camino») → la casa del comensal.
   · En el APK abre la APP de Waze / Google Maps ya navegando (waze://… y google.navigation:…);
     si el celular no la tiene, abre la versión web (que ofrece instalarla).
   · En el navegador usa los enlaces universales https.
   · Recuerda la app que eligió el repartidor y, si quiere, la abre sola al tomar y al recoger el pedido. */
import { Capacitor } from '@capacitor/core'
import { AppLauncher } from '@capacitor/app-launcher'
import type { LatLng } from './route'

export type AppNav = 'waze' | 'google'
const KEY_APP = 'mamays-nav-app', KEY_AUTO = 'mamays-nav-auto'

export const appNavPreferida = (): AppNav | null => { try { const v = localStorage.getItem(KEY_APP); return v === 'waze' || v === 'google' ? v : null } catch { return null } }
export const guardarAppNav = (a: AppNav) => { try { localStorage.setItem(KEY_APP, a) } catch { /* */ } }
/** abrir sola la navegación al tomar / recoger (activado por defecto apenas eligió una app) */
export const navAuto = () => { try { return localStorage.getItem(KEY_AUTO) !== 'no' } catch { return true } }
export const guardarNavAuto = (on: boolean) => { try { localStorage.setItem(KEY_AUTO, on ? 'si' : 'no') } catch { /* */ } }

const lugar = (texto: string) => encodeURIComponent(texto?.trim() || 'Puno, Perú')

/** Enlaces web (funcionan en cualquier navegador; en el celular abren la app si está instalada) */
export function enlacesNavegacion(destino: LatLng | null, textoDestino: string, origen?: LatLng | null) {
  const d = destino ? `${destino.lat},${destino.lng}` : lugar(textoDestino)
  return {
    google: `https://www.google.com/maps/dir/?api=1${origen ? `&origin=${origen.lat},${origen.lng}` : ''}&destination=${d}&travelmode=driving&dir_action=navigate`,
    waze: destino ? `https://waze.com/ul?ll=${destino.lat},${destino.lng}&navigate=yes&zoom=17` : `https://waze.com/ul?q=${lugar(textoDestino)}&navigate=yes`,
  }
}

/** Enlaces que abren directamente la APP (solo en el APK) */
export function enlacesApp(destino: LatLng | null, textoDestino: string) {
  return {
    waze: destino ? `waze://?ll=${destino.lat},${destino.lng}&navigate=yes&zoom=17` : `waze://?q=${lugar(textoDestino)}&navigate=yes`,
    google: Capacitor.getPlatform() === 'ios'
      ? `comgooglemaps://?daddr=${destino ? `${destino.lat},${destino.lng}` : lugar(textoDestino)}&directionsmode=driving`
      : destino ? `google.navigation:q=${destino.lat},${destino.lng}&mode=d` : `google.navigation:q=${lugar(textoDestino)}&mode=d`,
  }
}

/** Abre Waze o Google Maps navegando hacia el destino. Devuelve true si lo abrió. */
export async function abrirNavegacion(app: AppNav, destino: LatLng | null, textoDestino: string, origen?: LatLng | null) {
  guardarAppNav(app)
  const web = enlacesNavegacion(destino, textoDestino, origen)[app]
  if (Capacitor.isNativePlatform()) {
    try { const r = await AppLauncher.openUrl({ url: enlacesApp(destino, textoDestino)[app] }); if (r.completed) return true } catch { /* sin la app: va la web */ }
  }
  const w = window.open(web, '_blank', 'noopener')
  if (!w) location.href = web
  return true
}

/** Al tomar o recoger: abre sola la app preferida (si el repartidor ya eligió una y no lo desactivó) */
export async function navegarSolo(destino: LatLng | null, textoDestino: string) {
  const app = appNavPreferida()
  if (!app || !navAuto() || (!destino && !textoDestino)) return false
  if (typeof navigator !== 'undefined' && navigator.webdriver && localStorage.getItem('mamays-nav-pruebas') !== '1') return false
  return abrirNavegacion(app, destino, textoDestino)
}
