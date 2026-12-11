/* v7.1 · GPS EN VIVO del repartidor.
   · En el APK usa el GPS nativo (Capacitor Geolocation.watchPosition); en la web, navigator.geolocation.
   · Avisa cada nueva posición; quien lo usa decide cada cuánto la manda al servidor.
   · Se recuerda si el repartidor lo dejó activado (no tiene que volver a tocarlo en cada pedido). */
import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import type { LatLng } from './route'

export type EstadoGps = 'apagado' | 'buscando' | 'activo' | 'denegado' | 'sin_gps'
const KEY = 'mamays-gps-repartidor'

export const gpsRecordado = () => { try { return localStorage.getItem(KEY) === 'si' } catch { return false } }
export const recordarGps = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'si' : 'no') } catch { /* */ } }

/** Sigue la posición del celular mientras `activo` sea true */
export function useGpsVivo(activo: boolean, onPos: (p: LatLng) => void, intento = 0) {
  const [estado, setEstado] = useState<EstadoGps>('apagado')
  const [pos, setPos] = useState<LatLng | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const cb = useRef(onPos)
  cb.current = onPos
  useEffect(() => {
    if (!activo) { setEstado('apagado'); return }
    let vivo = true
    let quitar: (() => void) | null = null
    const recibir = (lat: number, lng: number) => {
      if (!vivo) return
      const p = { lat, lng }
      setPos(p); setAt(Date.now()); setEstado('activo')
      cb.current(p)
    }
    setEstado('buscando')
    ;(async () => {
      if (Capacitor.isNativePlatform()) {
        try {
          let perm = await Geolocation.checkPermissions()
          if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await Geolocation.requestPermissions()
          if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') { if (vivo) setEstado('denegado'); return }
          const id = await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }, (p, err) => {
            if (err) { if (vivo && /denied|permission/i.test(String(err))) setEstado('denegado'); return }
            if (p) recibir(p.coords.latitude, p.coords.longitude)
          })
          if (!vivo) { Geolocation.clearWatch({ id }).catch(() => {}); return }
          quitar = () => { Geolocation.clearWatch({ id }).catch(() => {}) }
        } catch (e) { if (vivo) setEstado(/denied|permission/i.test(String(e)) ? 'denegado' : 'sin_gps') }
        return
      }
      if (!('geolocation' in navigator)) { setEstado('sin_gps'); return }
      const id = navigator.geolocation.watchPosition(
        (p) => recibir(p.coords.latitude, p.coords.longitude),
        (e) => { if (vivo) setEstado(e.code === 1 ? 'denegado' : 'buscando') },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
      )
      quitar = () => navigator.geolocation.clearWatch(id)
    })()
    return () => { vivo = false; quitar?.() }
  }, [activo, intento])
  return { estado, pos, at }
}

/** «hace 12 s», «hace 3 min» */
export function haceCuanto(ms: number | null, ahora = Date.now()) {
  if (ms == null) return ''
  const s = Math.max(0, Math.round((ahora - ms) / 1000))
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`
}
