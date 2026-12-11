/* v7.1 · NAVEGACIÓN DEL REPARTIDOR
   · El ícono 🛵 se mueve con el GPS real del celular (lo da useGpsVivo en «En ruta»).
   · Ruta REAL por las calles con OSRM + OpenStreetMap (gratis, sin API Key): desde donde está el repartidor
     hasta la cocina (antes de «Recogí») o hasta el comensal (en camino), con distancia y tiempo.
   · Se vuelve a calcular si se sale de la ruta (más de 80 m) o cada 45 s mientras avanza.
   · Botones para navegar con voz en Google Maps o Waze con las coordenadas exactas del destino. */
import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Crosshair, Navigation } from 'lucide-react'
import { capaBase } from '../lib/mapaBase'
import { CENTRO_PUNO } from '../lib/delivery'
import { estimateRoute, getRoute, haversineKm, type LatLng, type RouteResult } from '../lib/route'
import { fmtKm } from './RutaReparto'

function icono(emoji: string, fondo: string, testid: string, tam = 38) {
  return L.divIcon({
    className: '', iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2],
    html: `<div data-testid="${testid}" style="width:${tam}px;height:${tam}px;border-radius:50%;background:${fondo};display:grid;place-items:center;font-size:${Math.round(tam * 0.52)}px;box-shadow:0 3px 10px rgb(0 0 0/.3);border:3px solid #fff">${emoji}</div>`,
  })
}

import { abrirNavegacion, appNavPreferida, enlacesNavegacion, guardarNavAuto, navAuto, type AppNav } from '../lib/navegar'
export { enlacesNavegacion } from '../lib/navegar'

/** distancia (m) del punto a la ruta (al vértice más cercano: suficiente para rutas de ciudad) */
function fueraDeRuta(p: LatLng, path: [number, number][]) {
  if (path.length < 2) return Infinity
  let min = Infinity
  for (const [lat, lng] of path) min = Math.min(min, haversineKm(p, { lat, lng }) * 1000)
  return min
}

export function NavegacionRepartidor({ yo, cocina, destino, enCamino, textoDestino, alto = 300 }: {
  /** posición GPS del repartidor (null si aún no activó el GPS) */
  yo: LatLng | null
  cocina: LatLng | null
  destino: LatLng | null
  /** false: va a la cocina · true: va al comensal */
  enCamino: boolean
  textoDestino: string
  alto?: number
}) {
  const objetivo = enCamino ? destino : cocina
  const inicio = yo ?? (enCamino ? cocina : null)
  const [ruta, setRuta] = useState<RouteResult | null>(null)
  const [seguir, setSeguir] = useState(true)
  const el = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capas = useRef<{ base: L.LayerGroup; ruta: L.LayerGroup; moto: L.Marker | null; rastro: L.Polyline | null } | null>(null)
  const ultimoCalculo = useRef<{ t: number; desde: LatLng; hacia: string } | null>(null)
  const rastro = useRef<[number, number][]>([])

  // mapa
  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, fadeAnimation: false }).setView(CENTRO_PUNO, 14)
    capaBase(m, { maxZoom: 19 })
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    capas.current = { base: L.layerGroup().addTo(m), ruta: L.layerGroup().addTo(m), moto: null, rastro: null }
    m.on('dragstart', () => setSeguir(false))
    mapa.current = m
    return () => { m.remove(); mapa.current = null; capas.current = null }
  }, [])

  // ruta real por calles (OSRM): al cambiar de objetivo, al salirse de la ruta o cada 45 s
  const claveObjetivo = objetivo ? `${objetivo.lat.toFixed(5)},${objetivo.lng.toFixed(5)}` : ''
  useEffect(() => {
    if (!inicio || !objetivo) { setRuta(null); return }
    const u = ultimoCalculo.current
    const cambiaObjetivo = !u || u.hacia !== claveObjetivo
    const fuera = ruta ? fueraDeRuta(inicio, ruta.path) > 80 : true
    const viejo = !u || Date.now() - u.t > 45_000
    const movio = !u || haversineKm(u.desde, inicio) * 1000 > 40
    if (!cambiaObjetivo && !fuera && !(viejo && movio)) return
    ultimoCalculo.current = { t: Date.now(), desde: inicio, hacia: claveObjetivo }
    let vivo = true
    if (cambiaObjetivo) setRuta(estimateRoute(inicio, objetivo, 'car'))
    getRoute(inicio, objetivo, 'car').then((r) => { if (vivo) setRuta(r) }).catch(() => {})
    return () => { vivo = false }
  }, [inicio?.lat, inicio?.lng, claveObjetivo]) // eslint-disable-line react-hooks/exhaustive-deps

  // marcadores fijos (cocina y comensal) y la línea de la ruta
  useEffect(() => {
    const m = mapa.current, c = capas.current
    if (!m || !c) return
    c.base.clearLayers(); c.ruta.clearLayers()
    if (cocina) L.marker([cocina.lat, cocina.lng], { icon: icono('🍲', '#FCE7F1', 'pin-cocina'), title: 'Cocina' }).addTo(c.base)
    if (destino) L.marker([destino.lat, destino.lng], { icon: icono('🏠', '#E6F7EE', 'pin-destino'), title: 'Comensal' }).addTo(c.base)
    if (ruta && ruta.path.length >= 2) {
      L.polyline(ruta.path, { color: '#0B57D0', weight: 9, opacity: 0.35 }).addTo(c.ruta)
      L.polyline(ruta.path, { color: '#1A73E8', weight: 5, opacity: 0.95, dashArray: ruta.estimado ? '8 9' : undefined }).addTo(c.ruta)
    }
    if (!yo) {
      const pts = [cocina, destino].filter(Boolean) as LatLng[]
      if (pts.length === 2) m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])).pad(0.3), { animate: false, maxZoom: 16 })
      else if (pts.length === 1) m.setView([pts[0].lat, pts[0].lng], 15, { animate: false })
    }
  }, [cocina?.lat, cocina?.lng, destino?.lat, destino?.lng, ruta]) // eslint-disable-line react-hooks/exhaustive-deps

  // el repartidor: ícono que se mueve con el GPS, su rastro y el mapa que lo sigue
  useEffect(() => {
    const m = mapa.current, c = capas.current
    if (!m || !c || !yo) return
    const ultimo = rastro.current[rastro.current.length - 1]
    if (!ultimo || haversineKm({ lat: ultimo[0], lng: ultimo[1] }, yo) * 1000 > 5) rastro.current = [...rastro.current, [yo.lat, yo.lng] as [number, number]].slice(-400)
    if (!c.moto) c.moto = L.marker([yo.lat, yo.lng], { icon: icono('🛵', '#FFE07A', 'pin-moto', 44), zIndexOffset: 1000, title: 'Tú' }).addTo(m)
    else c.moto.setLatLng([yo.lat, yo.lng])
    if (!c.rastro) c.rastro = L.polyline(rastro.current, { color: '#D80062', weight: 5, opacity: 0.85 }).addTo(m)
    else c.rastro.setLatLngs(rastro.current)
    if (seguir) m.setView([yo.lat, yo.lng], Math.max(m.getZoom(), 16), { animate: true })
  }, [yo?.lat, yo?.lng, seguir]) // eslint-disable-line react-hooks/exhaustive-deps

  const [pref, setPref] = useState<AppNav | null>(appNavPreferida())
  const [auto, setAuto] = useState(navAuto())
  const nav = useMemo(() => enlacesNavegacion(objetivo, textoDestino, yo), [objetivo?.lat, objetivo?.lng, textoDestino, yo?.lat, yo?.lng]) // eslint-disable-line react-hooks/exhaustive-deps
  const recto = inicio && objetivo ? haversineKm(inicio, objetivo) : null
  return (
    <section data-testid="navegacion-repartidor" aria-label="Navegación del repartidor">
      <div className="relative">
        <div ref={el} className="relative z-0 w-full overflow-hidden rounded-[22px] border border-borde" style={{ height: alto }} data-testid="mapa-navegacion" role="region" aria-label="Mapa de navegación con tu ubicación en vivo" />
        {yo && !seguir && (
          <button type="button" onClick={() => setSeguir(true)} className="absolute left-2 top-2 z-[500] inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[13px] font-extrabold text-guinda shadow-md" data-testid="centrar-mapa">
            <Crosshair size={16} /> Centrar en mí
          </button>
        )}
      </div>
      <div className="mt-2 flex items-center gap-3 rounded-[18px] bg-[#E8F0FE] px-3 py-2.5" data-testid="info-ruta">
        <span className="text-[24px]">🛣️</span>
        <div className="min-w-0 flex-1 leading-tight">
          {ruta && objetivo ? (
            <>
              <p className="text-[18px] font-extrabold text-[#0B57D0]" data-testid="ruta-km-min">{fmtKm(ruta.km)} · ~{ruta.min} min</p>
              <p className="text-[12.5px] font-semibold text-cafe">{enCamino ? 'Hasta el comensal' : 'Hasta la cocina'} · {ruta.estimado ? 'ruta aproximada (sin conexión al servidor de rutas)' : 'por las calles'}</p>
            </>
          ) : (
            <p className="text-[14px] font-bold text-cafe">{!yo ? 'Activa tu GPS para ver tu ruta por las calles.' : 'Calculando la ruta…'}{recto != null ? ` (${fmtKm(recto * 1.35)} aprox.)` : ''}</p>
          )}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(['google', 'waze'] as const).map((app) => (
          <a key={app} href={nav[app]} target="_blank" rel="noreferrer"
            onClick={(e) => { e.preventDefault(); setPref(app); abrirNavegacion(app, objetivo, textoDestino, yo) }}
            className={`relative flex min-h-[54px] items-center justify-center gap-2 rounded-[18px] text-[16px] font-extrabold ${app === 'google' ? 'bg-[#1A73E8] text-white' : 'bg-[#33CCFF] text-[#0b2a3a]'} ${pref === app ? 'ring-4 ring-guinda/40' : ''}`}
            data-testid={app === 'google' ? 'abrir-maps' : 'abrir-waze'} data-preferida={pref === app ? 'si' : 'no'}>
            {app === 'google' ? <><Navigation size={20} /> Google Maps</> : <>🚗 Waze</>}
          </a>
        ))}
      </div>
      {pref && (
        <label className="mt-2 flex items-center gap-2 rounded-[14px] bg-white px-3 py-2 text-[13px] font-bold text-cafe" data-testid="nav-auto">
          <input type="checkbox" className="h-5 w-5 accent-[#D80062]" checked={auto} onChange={(e) => { guardarNavAuto(e.target.checked); setAuto(e.target.checked) }} />
          Abrir {pref === 'waze' ? 'Waze' : 'Google Maps'} solo al tomar y al recoger el pedido
        </label>
      )}
      <p className="mt-1 text-center text-[11.5px] text-gris">Abre la navegación por voz con la ubicación exacta {enCamino ? 'del comensal' : 'de la cocina'}.</p>
    </section>
  )
}
