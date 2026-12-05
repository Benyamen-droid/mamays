/* v7.0 · Mapa del reparto: ruta previa (cocina → comensal) y, en camino, el tramo RECORRIDO y el que FALTA.
   Lo ven el repartidor, la mamá y el comensal con los mismos datos del pedido. */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { capaBase } from '../lib/mapaBase'
import { CENTRO_PUNO } from '../lib/delivery'
import { haversineKm, type LatLng } from '../lib/route'

const VEL_MOTO_KMH = 18
const km = (a: LatLng, b: LatLng) => haversineKm(a, b) * 1.35

/** Distancia total, recorrida, faltante y minutos que faltan (estimado en moto) */
export function resumenRuta(cocina: LatLng | null, destino: LatLng | null, moto: LatLng | null) {
  const total = cocina && destino ? km(cocina, destino) : null
  const faltan = moto && destino ? km(moto, destino) : total
  const recorrido = moto && cocina ? km(cocina, moto) : 0
  const min = faltan == null ? null : Math.max(2, Math.round((faltan / VEL_MOTO_KMH) * 60 + 2))
  return { total, recorrido, faltan, min }
}
export const fmtKm = (k: number | null) => (k == null ? '—' : k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(1).replace('.', ',')} km`)

function icono(emoji: string, fondo: string, testid: string) {
  return L.divIcon({
    className: '', iconSize: [38, 38], iconAnchor: [19, 19],
    html: `<div data-testid="${testid}" style="width:38px;height:38px;border-radius:50%;background:${fondo};display:grid;place-items:center;font-size:20px;box-shadow:0 3px 10px rgb(0 0 0/.3);border:3px solid #fff">${emoji}</div>`,
  })
}

export function RutaReparto({ cocina, destino, moto, alto = 230, previa = false }: {
  cocina: LatLng | null; destino: LatLng | null; moto?: LatLng | null; alto?: number
  /** ruta previa: línea punteada cocina → comensal (aún sin recoger) */
  previa?: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, scrollWheelZoom: false }).setView(CENTRO_PUNO, 13)
    capaBase(m, { maxZoom: 18 })
    capa.current = L.layerGroup().addTo(m)
    mapa.current = m
    return () => { m.remove(); mapa.current = null }
  }, [])

  useEffect(() => {
    const m = mapa.current, g = capa.current
    if (!m || !g) return
    g.clearLayers()
    const pts: L.LatLngExpression[] = []
    if (cocina) { L.marker([cocina.lat, cocina.lng], { icon: icono('🍲', '#FCE7F1', 'pin-cocina') }).addTo(g); pts.push([cocina.lat, cocina.lng]) }
    if (destino) { L.marker([destino.lat, destino.lng], { icon: icono('🏠', '#E6F7EE', 'pin-destino') }).addTo(g); pts.push([destino.lat, destino.lng]) }
    if (moto && !previa) {
      L.marker([moto.lat, moto.lng], { icon: icono('🛵', '#FFE07A', 'pin-moto') }).addTo(g); pts.push([moto.lat, moto.lng])
      // tramo RECORRIDO (fucsia, continuo) y tramo que FALTA (gris, punteado)
      if (cocina) L.polyline([[cocina.lat, cocina.lng], [moto.lat, moto.lng]], { color: '#D80062', weight: 6, opacity: 0.9 }).addTo(g)
      if (destino) L.polyline([[moto.lat, moto.lng], [destino.lat, destino.lng]], { color: '#8A7F82', weight: 5, opacity: 0.85, dashArray: '8 10' }).addTo(g)
    } else if (cocina && destino) {
      L.polyline([[cocina.lat, cocina.lng], [destino.lat, destino.lng]], { color: '#D80062', weight: 5, opacity: 0.8, dashArray: previa ? '10 8' : undefined }).addTo(g)
    }
    if (pts.length >= 2) m.fitBounds(L.latLngBounds(pts as L.LatLngTuple[]).pad(0.25), { animate: false, maxZoom: 16 })
    else if (pts.length === 1) m.setView(pts[0], 15, { animate: false })
  }, [cocina?.lat, cocina?.lng, destino?.lat, destino?.lng, moto?.lat, moto?.lng, previa]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="relative z-0 w-full overflow-hidden rounded-[22px] border border-borde" style={{ height: alto }} data-testid="mapa-reparto" role="img" aria-label="Mapa de la ruta del delivery" />
}

/** Barrita de avance: recorrido / faltante */
export function AvanceRuta({ cocina, destino, moto }: { cocina: LatLng | null; destino: LatLng | null; moto: LatLng | null }) {
  const r = resumenRuta(cocina, destino, moto)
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
