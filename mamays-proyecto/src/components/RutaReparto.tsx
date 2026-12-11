/* v7.0 / v7.3 · Mapa del reparto: ruta previa (cocina → comensal) y, en camino, el tramo RECORRIDO y el que FALTA.
   Lo ven el repartidor, la mamá y el comensal con los mismos datos del pedido. */
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { capaBase } from '../lib/mapaBase'
import { CENTRO_PUNO } from '../lib/delivery'
import { getRoute, haversineKm, type LatLng } from '../lib/route'

const VEL_MOTO_KMH = 18
const km = (a: LatLng, b: LatLng) => haversineKm(a, b) * 1.35

/** Distancia total, recorrida, faltante y minutos que faltan (estimado en moto) */
export function resumenRuta(cocina: LatLng | null, destino: LatLng | null, moto: LatLng | null) {
  const total = cocina && destino ? km(cocina, destino) : null
  const faltan = moto && destino ? km(moto, destino) : total
  // v7.1: lo recorrido es lo que ya avanzó hacia el destino (nunca más que el total, aunque el GPS esté lejos de la ruta)
  const recorrido = total != null && faltan != null ? Math.max(0, Math.min(total, total - faltan)) : 0
  const min = faltan == null ? null : Math.max(2, Math.round((faltan / VEL_MOTO_KMH) * 60 + 2))
  return { total, recorrido, faltan, min }
}
export const fmtKm = (k: number | null) => (k == null ? '—' : k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(1).replace('.', ',')} km`)

function icono(emoji: string, fondo: string, testid: string, vivo = false) {
  return L.divIcon({
    className: '', iconSize: [38, 38], iconAnchor: [19, 19],
    html: `<div class="${vivo ? 'mk-moto-vivo' : ''}" data-testid="${testid}" style="width:38px;height:38px;border-radius:50%;background:${fondo};display:grid;place-items:center;font-size:20px;box-shadow:0 3px 10px rgb(0 0 0/.3);border:3px solid #fff">${emoji}</div>`,
  })
}

/** Kilómetros de un recorrido (suma de sus tramos) */
export function kmRecorrido(pts: LatLng[]) {
  let k = 0
  for (let n = 1; n < pts.length; n++) k += haversineKm(pts[n - 1], pts[n])
  return k
}

export interface RutaCalles { km: number; min: number; estimado: boolean }

/** v7.3 · Mapa del reparto por las CALLES:
 *  · antes de recoger: la ruta cocina → comensal por las calles (punteada);
 *  · en camino: el RECORRIDO real del repartidor (fucsia, con su GPS) + lo que FALTA por las calles (azul),
 *    la moto latiendo y el mapa siguiéndola. */
export function RutaReparto({ cocina, destino, moto, alto = 230, previa = false, recorrido, vivo = false, onRuta }: {
  cocina: LatLng | null; destino: LatLng | null; moto?: LatLng | null; alto?: number
  /** ruta previa: cocina → comensal (aún sin recoger) */
  previa?: boolean
  /** puntos del GPS desde «Recogí» */
  recorrido?: [number, number][] | null
  /** GPS en vivo: la moto late y el mapa la sigue */
  vivo?: boolean
  /** lo que falta por las calles (km y minutos) */
  onRuta?: (r: RutaCalles | null) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)
  const encuadrado = useRef(false)
  const [calles, setCalles] = useState<{ desde: LatLng; path: [number, number][] } | null>(null)
  const cb = useRef(onRuta)
  cb.current = onRuta

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, scrollWheelZoom: false }).setView(CENTRO_PUNO, 13)
    capaBase(m, { maxZoom: 18 })
    capa.current = L.layerGroup().addTo(m)
    mapa.current = m
    return () => { m.remove(); mapa.current = null }
  }, [])

  // ruta por las calles: se recalcula solo si la moto se movió más de 40 m (o cambió el destino)
  const desde = !previa && moto ? moto : cocina
  useEffect(() => {
    if (!desde || !destino) { setCalles(null); cb.current?.(null); return }
    if (calles && haversineKm(calles.desde, desde) * 1000 < 40 && calles.path.length) return
    let vivoEf = true
    getRoute(desde, destino, 'car').then((r) => {
      if (!vivoEf) return
      setCalles({ desde, path: r.path })
      cb.current?.({ km: r.km, min: r.min, estimado: r.estimado })
    }).catch(() => {})
    return () => { vivoEf = false }
  }, [desde?.lat, desde?.lng, destino?.lat, destino?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = mapa.current, g = capa.current
    if (!m || !g) return
    g.clearLayers()
    const pts: L.LatLngExpression[] = []
    if (cocina) { L.marker([cocina.lat, cocina.lng], { icon: icono('🍲', '#FCE7F1', 'pin-cocina') }).addTo(g); pts.push([cocina.lat, cocina.lng]) }
    if (destino) { L.marker([destino.lat, destino.lng], { icon: icono('🏠', '#E6F7EE', 'pin-destino') }).addTo(g); pts.push([destino.lat, destino.lng]) }
    const camino = calles?.path?.length ? calles.path : null
    if (moto && !previa) {
      // lo que FALTA, por las calles: azul con borde blanco (como en los navegadores)
      const falta: [number, number][] = camino ? [[moto.lat, moto.lng], ...camino.slice(1)] : destino ? [[moto.lat, moto.lng], [destino.lat, destino.lng]] : []
      if (falta.length > 1) {
        L.polyline(falta, { color: '#ffffff', weight: 9, opacity: 0.95 }).addTo(g)
        L.polyline(falta, { color: '#1A73E8', weight: 6, opacity: 0.95, dashArray: camino ? undefined : '8 10', className: 'ruta-falta' }).addTo(g)
      }
      // lo RECORRIDO: el rastro real del GPS desde que recogió
      const rastro: [number, number][] = [...(cocina ? [[cocina.lat, cocina.lng] as [number, number]] : []), ...(recorrido ?? []), [moto.lat, moto.lng]]
      if (rastro.length > 1) {
        L.polyline(rastro, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(g)
        L.polyline(rastro, { color: '#D80062', weight: 6, opacity: 0.95, className: 'ruta-recorrida' }).addTo(g)
      }
      L.marker([moto.lat, moto.lng], { icon: icono('🛵', '#FFE07A', 'pin-moto', vivo), zIndexOffset: 1000 }).addTo(g); pts.push([moto.lat, moto.lng])
    } else if (cocina && destino) {
      L.polyline(camino ?? [[cocina.lat, cocina.lng], [destino.lat, destino.lng]], { color: '#D80062', weight: 5, opacity: 0.85, dashArray: previa ? '10 8' : undefined }).addTo(g)
    }
    // encuadre: la primera vez todo; luego, en vivo, sigue a la moto sin perder el destino
    if (!encuadrado.current || !vivo) {
      if (pts.length >= 2) m.fitBounds(L.latLngBounds(pts as L.LatLngTuple[]).pad(0.25), { animate: false, maxZoom: 16 })
      else if (pts.length === 1) m.setView(pts[0], 15, { animate: false })
      encuadrado.current = pts.length > 0
    } else if (moto && destino) {
      const b = L.latLngBounds([[moto.lat, moto.lng], [destino.lat, destino.lng]])
      if (!m.getBounds().contains(b)) m.fitBounds(b.pad(0.3), { animate: true, maxZoom: 17 })
    }
  }, [cocina?.lat, cocina?.lng, destino?.lat, destino?.lng, moto?.lat, moto?.lng, previa, calles, recorrido?.length, vivo]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="relative z-0 w-full overflow-hidden rounded-[22px] border border-borde" style={{ height: alto }} data-testid="mapa-reparto" data-calles={calles ? 'si' : 'no'} role="img" aria-label="Mapa de la ruta del delivery" />
}

/** Barrita de avance: recorrido / faltante */
export function AvanceRuta({ cocina, destino, moto, recorridoKm, faltanKm, faltanMin }: {
  cocina: LatLng | null; destino: LatLng | null; moto: LatLng | null
  /** v7.3 · valores reales: recorrido del GPS y lo que falta por las calles */
  recorridoKm?: number | null; faltanKm?: number | null; faltanMin?: number | null
}) {
  const base = resumenRuta(cocina, destino, moto)
  const faltan = faltanKm ?? base.faltan
  const recorrido = recorridoKm ?? base.recorrido
  const total = recorridoKm != null && faltan != null ? recorrido + faltan : base.total
  const r = { ...base, faltan, recorrido, total, min: faltanMin ?? base.min }
  const pct = r.total && r.faltan != null ? Math.max(4, Math.min(100, Math.round(100 * (1 - r.faltan / Math.max(r.total, 0.01))))) : 4
  return (
    <div className="mt-2" data-testid="avance-ruta">
      <div className="h-3 overflow-hidden rounded-full bg-[#EDE7E9]"><div className="h-full rounded-full bg-guinda transition-all" style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 flex justify-between text-[12.5px] font-bold">
        <span className="text-guinda">Recorrido {fmtKm(r.recorrido)}</span>
        <span className="text-gris">Faltan {fmtKm(r.faltan)}{r.min ? ` · ~${r.min} min` : ''}</span>
      </div>
    </div>
  )
}

/** Enlace a Google Maps con la ruta (abre la app de mapas del celular) */
export function enlaceMaps(destino: LatLng | null, origen?: LatLng | null, textoDestino?: string) {
  const d = destino ? `${destino.lat},${destino.lng}` : encodeURIComponent(textoDestino ?? 'Puno, Perú')
  return `https://www.google.com/maps/dir/?api=1${origen ? `&origin=${origen.lat},${origen.lng}` : ''}&destination=${d}&travelmode=driving`
}
