import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin, Navigation, Ruler, Timer } from 'lucide-react'
import type { Order } from '../lib/types'
import { estimateRoute, fmtKm, getRoute, type LatLng, type RouteResult } from '../lib/route'
import { IconoEtapa, RepartidorMoto } from './Etapas'

const OLLA = `<div class="mk-cuerpo"><svg viewBox="0 0 56 64" width="40" height="46" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path class="mk-vapor" d="M22 15c-4-4 4-6 0-11"/><path class="mk-vapor" style="animation-delay:.7s" d="M34 15c-4-4 4-6 0-11"/></g><path d="M28 62 L21 50 h14 Z" fill="#D33434"/><path d="M9 24 C6 34 10 51 28 52 C46 51 50 34 47 24 Z" fill="#B4532E" stroke="#D33434" stroke-width="3"/><ellipse cx="28" cy="24" rx="21" ry="5.5" fill="#7A321C" stroke="#D33434" stroke-width="3"/><ellipse cx="28" cy="24.5" rx="16" ry="3" fill="#F4B54C"/></svg></div>`
const CASA = `<div class="mk-cuerpo"><svg viewBox="0 0 64 64" width="42" height="42" aria-hidden="true"><path d="M32 62 L25 52 h14 Z" fill="#2E9C6A"/><path d="M12 30L32 12l20 18v22H12Z" fill="#FFE3C2" stroke="#2E9C6A" stroke-width="3"/><path d="M8 32L32 10l24 22" fill="none" stroke="#C2452D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="27" y="36" width="10" height="16" rx="2" fill="#8A5E33"/><rect x="16" y="34" width="8" height="7" rx="1.5" fill="#8ED1F2"/><rect x="40" y="34" width="8" height="7" rx="1.5" fill="#8ED1F2"/></svg></div>`
const MOTO = `<div class="mk-cuerpo esc-moto"><svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#fff" stroke="#FE504F" stroke-width="3"/><g transform="translate(4 6) scale(.88)"><rect x="14" y="18" width="17" height="15" rx="3" fill="#D33434"/><circle cx="40" cy="14" r="6.5" fill="#E8382F"/><path d="M34 21c3-1 7 0 8 4l2 9h-9z" fill="#F26B3A"/><path d="M12 44c0-5 4-9 9-9h17l9-13" fill="none" stroke="#E8382F" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 44h16c2-6-2-10-6-10" fill="#E8382F"/><circle cx="16" cy="48" r="7" fill="#2E2326"/><circle cx="48" cy="48" r="7" fill="#2E2326"/><circle cx="16" cy="48" r="3" fill="#C9D2DA"/><circle cx="48" cy="48" r="3" fill="#C9D2DA"/></g></svg></div>`

/** Punto del recorrido que corresponde al avance p (0 = cocina, 1 = tu casa) */
function puntoEn(path: [number, number][], p: number): [number, number] {
  if (path.length < 2) return path[0]
  const seg = path.slice(1).map((b, i) => { const a = path[i]; return Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180)) })
  let falta = seg.reduce((x, y) => x + y, 0) * Math.max(0, Math.min(1, p))
  for (let i = 0; i < seg.length; i++) {
    if (falta <= seg[i] || i === seg.length - 1) { const t = seg[i] ? Math.min(1, falta / seg[i]) : 0; const a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
    falta -= seg[i]
  }
  return path[path.length - 1]
}

/** Avance estimado del delivery: sale de la cocina al marcar “salió” y llega con el aviso de llegada */
export function avanceDelivery(o: Order, min: number, ahora = Date.now()) {
  if (o.llegada_at || o.status === 'entregado') return 1
  if (o.status !== 'en_camino' || !o.aviso_salida_at) return 0
  return Math.max(0.02, Math.min(0.95, (ahora - new Date(o.aviso_salida_at).getTime()) / (min * 60_000)))
}

/**
 * Seguimiento del delivery: dónde va el pedido (en un mapa), a qué distancia está y en cuánto llega.
 * La posición de la moto es ESTIMADA con la ruta y la hora de salida (la mamita no comparte su GPS).
 */
export function SeguimientoDelivery({ o, cocina, destino, destinoAprox }: { o: Order; cocina: LatLng | null; destino: LatLng | null; destinoAprox: boolean }) {
  const [ruta, setRuta] = useState<RouteResult | null>(null)
  const [ahora, setAhora] = useState(Date.now())
  const el = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const moto = useRef<L.Marker | null>(null)
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 2000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!cocina || !destino) return
    let vivo = true
    setRuta(estimateRoute(cocina, destino, 'car'))
    getRoute(cocina, destino, 'car').then((r) => { if (vivo) setRuta(r) }).catch(() => {})
    return () => { vivo = false }
  }, [cocina?.lat, cocina?.lng, destino?.lat, destino?.lng]) // eslint-disable-line react-hooks/exhaustive-deps

  const path = useMemo<[number, number][]>(() => (!cocina || !destino ? [] : ruta?.path.length ? ruta.path : [[cocina.lat, cocina.lng], [destino.lat, destino.lng]]), [ruta, cocina, destino])
  const p = ruta ? avanceDelivery(o, ruta.min, ahora) : 0
  const faltaKm = ruta ? ruta.km * (1 - p) : 0
  const faltaMin = ruta ? Math.max(0, Math.ceil(ruta.min * (1 - p))) : 0

  // mapa: cocina (ollita), tu casa y la moto que avanza por la ruta
  useEffect(() => {
    if (!el.current || path.length < 2) return
    if (!mapa.current) {
      mapa.current = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa.current)
    }
    const m = mapa.current
    const capa = L.layerGroup().addTo(m)
    L.polyline(path, { color: '#FE504F', weight: 6, opacity: 0.9, dashArray: ruta?.estimado ? '8 9' : undefined }).addTo(capa)
    L.marker(path[0], { icon: L.divIcon({ className: 'mk-olla', html: OLLA, iconSize: [40, 46], iconAnchor: [20, 46] }), title: `Cocina de ${o.mamita_name}` }).bindTooltip(`Cocina de ${o.mamita_name}`).addTo(capa)
    L.marker(path[path.length - 1], { icon: L.divIcon({ className: 'mk-olla', html: CASA, iconSize: [42, 42], iconAnchor: [21, 42] }), title: 'Tu dirección' }).bindTooltip(destinoAprox ? 'Tu zona (aprox.)' : 'Tu dirección').addTo(capa)
    moto.current = L.marker(path[0], { icon: L.divIcon({ className: 'mk-moto', html: MOTO, iconSize: [46, 46], iconAnchor: [23, 23] }), zIndexOffset: 1000, title: 'Tu pedido' }).addTo(capa)
    m.fitBounds(L.latLngBounds(path), { padding: [34, 34], maxZoom: 16 })
    return () => { capa.remove(); moto.current = null }
  }, [path, ruta?.estimado, o.mamita_name, destinoAprox])
  useEffect(() => { if (moto.current && path.length >= 2) moto.current.setLatLng(puntoEn(path, p)) }, [p, path])
  useEffect(() => () => { mapa.current?.remove(); mapa.current = null }, [])

  const enCamino = o.status === 'en_camino' && !o.llegada_at
  const llego = !!o.llegada_at && o.status === 'en_camino'
  return (
    <section className="mt-4 overflow-hidden rounded-[24px] border border-borde bg-white" aria-label="¿Dónde está mi pedido?" data-testid="seguimiento-delivery">
      {llego ? (
        <div className="flex items-center gap-3 bg-gradient-to-r from-[#FFF0EA] to-[#FFE1D6] p-4" data-testid="llego">
          <IconoEtapa tipo="llegada" size={64} />
          <div><div className="font-serif text-[22px] font-extrabold leading-tight text-tinta">¡Tu pedido llegó!</div>
            <p className="text-[13px] text-cafe">Está en tu dirección{o.delivery_address ? ` (${o.delivery_address})` : ''}. ¡Sal a recibirlo! 🍲</p></div>
        </div>
      ) : (
        <RepartidorMoto mensaje={enCamino
          ? <>🛵 <b>¡Va en camino!</b><br />{ruta ? <>A <b data-testid="falta-km">{fmtKm(faltaKm)}</b> · llega en <b>~{faltaMin} min</b></> : 'Calculando…'}</>
          : <>🍲 Tu almuerzo saldrá de la cocina de <b>{o.mamita_name.split(' ')[0]}</b>{ruta ? <> · está a <b>{fmtKm(ruta.km)}</b> de ti</> : ''}</>} />
      )}
      {cocina && destino ? (
        <>
          <div className="relative">
            <div ref={el} className="isolate relative z-0 h-[210px] w-full" data-testid="mapa-delivery" role="region" aria-label="Mapa del recorrido de tu pedido" />
            {enCamino && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-1.5 bg-crema-200"><div className="h-full bg-gradient-to-r from-coral to-[#F6C945] transition-[width] duration-1000" style={{ width: `${Math.round(p * 100)}%` }} /></div>}
          </div>
          <div className="grid grid-cols-3 divide-x divide-borde text-center">
            <div className="px-1 py-2.5"><Ruler size={16} className="mx-auto text-guinda" /><div className="text-[15px] font-extrabold text-tinta">{ruta ? fmtKm(enCamino ? faltaKm : ruta.km) : '—'}</div><div className="text-[10.5px] text-gris">{enCamino ? 'le falta' : 'de distancia'}</div></div>
            <div className="px-1 py-2.5"><Timer size={16} className="mx-auto text-guinda" /><div className="text-[15px] font-extrabold text-tinta" data-testid="falta-min">{ruta ? (llego || o.status === 'entregado' ? '¡Ya!' : `~${enCamino ? faltaMin : ruta.min} min`) : '—'}</div><div className="text-[10.5px] text-gris">{llego || o.status === 'entregado' ? 'llegó' : enCamino ? 'para llegar' : 'en moto'}</div></div>
            <div className="px-1 py-2.5"><Navigation size={16} className="mx-auto text-guinda" /><div className="text-[15px] font-extrabold text-tinta">{Math.round(p * 100)} %</div><div className="text-[10.5px] text-gris">del camino</div></div>
          </div>
          <p className="border-t border-borde px-4 py-2 text-[11px] text-gris">
            <MapPin size={11} className="inline text-guinda" /> {destinoAprox ? 'Tu zona es aproximada (no compartiste tu ubicación). ' : ''}La posición de la moto es estimada según la ruta y la hora de salida.
          </p>
        </>
      ) : (
        <p className="p-4 text-sm text-gris">No tenemos la ubicación para calcular la distancia. La próxima vez toca “Compartir mi ubicación” en el carrito.</p>
      )}
    </section>
  )
}
