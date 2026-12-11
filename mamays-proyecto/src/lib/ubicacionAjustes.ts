/* v7.3 · Activar la ubicación con un toque.
   · En el APK: pide el permiso; si ya fue negado, abre DIRECTO los ajustes de MAMAYS en el celular
     (Ajustes → Apps → MAMAYS → Permisos), y si el GPS del celular está apagado, abre los ajustes de Ubicación.
   · En el navegador no se puede abrir los ajustes: se pide el permiso y, si se niega, se explica cómo activarlo.
   · Abierta como archivo (content:// o file://) el navegador NO permite la ubicación: hay que abrirla desde el enlace https o el APK. */
import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { AndroidSettings, IOSSettings, NativeSettings } from 'capacitor-native-settings'

export type ResultadoUbicacion = 'ok' | 'denegado' | 'gps_apagado' | 'inseguro' | 'sin_gps'
export const esNativo = () => Capacitor.isNativePlatform()

/** abre los ajustes del celular: los de MAMAYS (permisos) o los de Ubicación (GPS) */
export async function abrirAjustesUbicacion(que: 'app' | 'gps' = 'app') {
  if (!esNativo()) return false
  try {
    await NativeSettings.open({ optionAndroid: que === 'gps' ? AndroidSettings.Location : AndroidSettings.ApplicationDetails, optionIOS: que === 'gps' ? IOSSettings.LocationServices : IOSSettings.App })
    return true
  } catch { return false }
}

/** pide la ubicación una vez (muestra el aviso del sistema si todavía no se decidió) */
export async function pedirUbicacion(): Promise<ResultadoUbicacion> {
  if (esNativo()) {
    try {
      let perm = await Geolocation.checkPermissions()
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await Geolocation.requestPermissions()
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') return 'denegado'
      await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 12000 })
      return 'ok'
    } catch (e) {
      const t = String(e)
      if (/disabled|not enabled|services|apagad/i.test(t)) return 'gps_apagado'
      return /denied|permission/i.test(t) ? 'denegado' : 'gps_apagado'
    }
  }
  if (!window.isSecureContext) return 'inseguro'
  if (!('geolocation' in navigator)) return 'sin_gps'
  return new Promise((ok) => navigator.geolocation.getCurrentPosition(() => ok('ok'), (e) => ok(e.code === 1 ? 'denegado' : 'gps_apagado'), { enableHighAccuracy: true, timeout: 12000 }))
}

/** El botón: intenta activarla; si el celular la tiene bloqueada, lleva directo a los ajustes */
export async function activarUbicacion(): Promise<ResultadoUbicacion> {
  const r = await pedirUbicacion()
  if (r === 'denegado') await abrirAjustesUbicacion('app')
  else if (r === 'gps_apagado') await abrirAjustesUbicacion('gps')
  return r
}

/** Texto de ayuda cuando no se puede abrir los ajustes (navegador) */
export function ayudaUbicacion(r: ResultadoUbicacion) {
  if (r === 'inseguro') return 'Abriste MAMAYS como archivo: así el celular no permite la ubicación. Ábrela desde su enlace web (https://…) o desde la app instalada.'
  if (r === 'denegado') return esNativo() ? 'En los ajustes que se abrieron, toca «Permisos» → «Ubicación» → «Permitir siempre» o «Mientras se usa la app» y vuelve.' : 'Toca el candado 🔒 junto a la dirección, en «Permisos» activa «Ubicación» y vuelve a tocar el botón.'
  if (r === 'gps_apagado') return esNativo() ? 'Activa «Usar ubicación» en los ajustes que se abrieron y vuelve.' : 'Activa la ubicación (GPS) de tu celular desde la barra de arriba y vuelve a tocar el botón.'
  if (r === 'sin_gps') return 'Este celular no tiene GPS disponible.'
  return ''
}
