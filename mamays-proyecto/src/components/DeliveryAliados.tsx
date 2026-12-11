/* =====================================================================
   v7.0 · DELIVERY CON ALIADOS: el comensal ve en el mapa en qué zona está,
   su tarifa sale sola, puede cambiar de zona y elige Nodo Delivery o DeliBoy.
   ===================================================================== */
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Check, LocateFixed, MapPin, Phone } from 'lucide-react'
import { capaBase, modoMapa } from '../lib/mapaBase'
import { ALIADOS, CENTRO_PUNO, POLIGONOS, ZONAS, aliadoAtiendeAhora, zonaDe, zonaPorId, type AliadoId, type ZonaId } from '../lib/delivery'
import { soles } from '../lib/format'
import type { LatLng } from '../lib/route'

/** v7.3 · dónde va la etiqueta de cada tramo (en el medio de su franja) */
const ETIQUETAS: Partial<Record<ZonaId, [number, number]>> = {
  naranja: [-15.8392, -70.0248], verde: [-15.8505, -70.0262], azul: [-15.8590, -70.0232], amarilla: [-15.8715, -70.0228],
}
const precioTramo = (z: ZonaId) => {
  const ps = ALIADOS.map((a) => a.tarifas[z]).filter((x): x is number => x != null)
  const mn = Math.min(...ps), mx = Math.max(...ps)
  return mn === mx ? `S/ ${mn}` : `S/ ${mn}–${mx}`
}

/** Mapa de zonificación de los aliados (Naranja, Verde, Azul, Amarilla) con el punto de entrega */
export function MapaZonas({ punto, onPunto, alto = 300 }: { punto: LatLng | null; onPunto?: (p: LatLng) => void; alto?: number }) {
  const el = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const marca = useRef<L.Marker | null>(null)
  const cb = useRef(onPunto)
  cb.current = onPunto
  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false }).setView(CENTRO_PUNO, 13)
    capaBase(m, { maxZoom: 18 })
    // de afuera hacia adentro, para que las zonas del centro queden encima
    // v7.3: con la foto satelital las zonas van más transparentes y con borde blanco, para que se vean las calles
    const sat = modoMapa() === 'satelite'
    for (const id of ['amarilla', 'azul', 'verde', 'naranja'] as const) {
      const z = zonaPorId(id)!
      L.polygon(POLIGONOS[id], { color: '#ffffff', weight: 5, opacity: 0.55, fill: false, interactive: false }).addTo(m)
      L.polygon(POLIGONOS[id], { color: z.borde, weight: 3, fillColor: z.color, fillOpacity: sat ? 0.3 : 0.36, interactive: false, className: `zona-${id}` }).addTo(m)
    }
    // etiqueta de cada tramo, con su precio, en su franja (hacia el sur del centro)
    for (const [id, pos] of Object.entries(ETIQUETAS)) {
      const z = zonaPorId(id)!, precios = precioTramo(id as ZonaId)
      L.marker(pos, { opacity: 0, interactive: false, keyboard: false }).addTo(m)
        .bindTooltip(`<span style="--zb:${z.borde}">${z.tramo.split(' · ')[0]} · ${z.nombre.replace('Zona ', '')}<br><b>${precios}</b></span>`, { permanent: true, direction: 'center', className: 'zona-etq' })
    }
    m.on('click', (e: L.LeafletMouseEvent) => cb.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }))
    mapa.current = m
    return () => { m.remove(); mapa.current = null; marca.current = null }
  }, [])
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    if (!punto) { marca.current?.remove(); marca.current = null; return }
    const icono = L.divIcon({ className: 'mk-entrega', html: '<div class="mk-entrega-pin"><span>🏠</span></div>', iconSize: [34, 40], iconAnchor: [17, 38] })
    if (!marca.current) {
      marca.current = L.marker([punto.lat, punto.lng], { icon: icono, draggable: true, keyboard: false }).addTo(m)
      marca.current.on('dragend', () => { const ll = marca.current!.getLatLng(); cb.current?.({ lat: ll.lat, lng: ll.lng }) })
    } else marca.current.setLatLng([punto.lat, punto.lng])
    m.setView([punto.lat, punto.lng], Math.max(m.getZoom(), 14), { animate: false })
  }, [punto?.lat, punto?.lng]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} className="relative z-0 w-full overflow-hidden rounded-[20px] border border-borde" style={{ height: alto }} data-testid="mapa-zonas" aria-label="Mapa de zonas de delivery" />
}

export interface ElegidoDelivery { aliado: AliadoId | ''; zona: ZonaId | ''; zonaDetectada: ZonaId | '' }

type Props = {
  punto: LatLng | null
  onPunto: (p: LatLng | null) => void
  onGps: () => void
  gpsBusy: boolean
  valor: ElegidoDelivery
  onCambio: (v: ElegidoDelivery) => void
  /** cuántos pedidos (mamitas) llevan delivery: cada uno se cobra aparte */
  pedidos: number
}

export function DeliveryAliados({ punto, onPunto, onGps, gpsBusy, valor, onCambio, pedidos }: Props) {
  const [cambiarZona, setCambiarZona] = useState(false)
  const detectada = punto ? zonaDe(punto.lat, punto.lng) : null
  // zona detectada → se elige sola (salvo que el comensal la haya cambiado a mano)
  const manual = useRef(false)
  useEffect(() => {
    const zd: ZonaId | '' = detectada ?? ''
    if (zd === valor.zonaDetectada && (manual.current || valor.zona)) return
    const zona = manual.current && valor.zona ? valor.zona : zd
    onCambio({ ...valor, zonaDetectada: zd, zona, aliado: elegirAliado(valor.aliado, zona) })
  }, [detectada]) // eslint-disable-line react-hooks/exhaustive-deps

  function elegirAliado(actual: AliadoId | '', zona: ZonaId | ''): AliadoId | '' {
    if (!zona) return actual
    const ok = (a: (typeof ALIADOS)[number]) => a.tarifas[zona] != null
    if (actual && ok(ALIADOS.find((a) => a.id === actual)!)) return actual
    // el más económico que llega a esa zona y atiende ahora
    const opciones = ALIADOS.filter((a) => ok(a)).sort((a, b) => Number(!aliadoAtiendeAhora(a)) - Number(!aliadoAtiendeAhora(b)) || a.tarifas[zona]! - b.tarifas[zona]!)
    return opciones[0]?.id ?? ''
  }
  const zonaInfo = valor.zona ? zonaPorId(valor.zona) : null

  return (
    <div className="mt-3 space-y-3" data-testid="delivery-aliados">
      <div className="rounded-[22px] border border-borde bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-extrabold">📍 ¿Dónde lo entregamos?</p>
          <button type="button" onClick={onGps} disabled={gpsBusy} className="inline-flex items-center gap-1.5 rounded-full bg-guinda-50 px-3 py-1.5 text-[12.5px] font-bold text-guinda" data-testid="usar-gps">
            {gpsBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-guinda border-t-transparent" /> : <LocateFixed size={14} />} Mi ubicación
          </button>
        </div>
        <MapaZonas punto={punto} onPunto={(p) => onPunto(p)} />
        <p className="mt-1.5 text-[11.5px] text-gris">Toca el mapa o arrastra la casita 🏠 hasta tu puerta. Los colores son las zonas de los aliados de delivery.</p>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Leyenda de zonas">
          {ZONAS.slice(0, 4).map((z) => <span key={z.id} className="inline-flex items-center gap-1 rounded-full bg-crema px-2 py-0.5 text-[11px] font-semibold" data-testid="leyenda-zona"><span className="h-2.5 w-2.5 rounded-full" style={{ background: z.color, boxShadow: `inset 0 0 0 1.5px ${z.borde}` }} />{z.tramo.split(' · ')[0]} · {z.nombre.replace('Zona ', '')} · <b>{precioTramo(z.id)}</b></span>)}
        </div>
      </div>

      {/* zona detectada + cambiarla */}
      <div className="rounded-[22px] border border-borde bg-white p-3.5" data-testid="zona-delivery">
        {zonaInfo ? (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 h-9 w-9 shrink-0 rounded-full" style={{ background: zonaInfo.color, boxShadow: `inset 0 0 0 3px ${zonaInfo.borde}` }} aria-hidden />
            <div className="flex-1">
              <p className="text-[12px] font-bold text-gris">{valor.zona === valor.zonaDetectada ? 'Detectamos tu zona' : 'Zona elegida por ti'}</p>
              <p className="font-serif text-[18px] font-bold leading-tight" data-testid="zona-nombre">{zonaInfo.nombre}</p>
              <p className="text-[12px] text-cafe">{zonaInfo.tramo}</p>
              {valor.zonaDetectada && valor.zona !== valor.zonaDetectada && <p className="mt-0.5 text-[11.5px] text-[#9a4b0f]">El mapa marcaba {zonaPorId(valor.zonaDetectada)?.nombre}. La mamita y el delivery verán las dos.</p>}
            </div>
            <button type="button" onClick={() => setCambiarZona(!cambiarZona)} className="text-[12.5px] font-bold text-guinda underline" data-testid="cambiar-zona">{cambiarZona ? 'Listo' : 'Cambiar'}</button>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-cafe"><MapPin size={20} className="shrink-0 text-guinda" />
            <span className="flex-1">{punto && !detectada ? 'Ese punto está demasiado lejos para el delivery. Prueba con recojo o elige tu zona.' : 'Marca tu ubicación en el mapa o elige tu zona.'}</span>
            <button type="button" onClick={() => setCambiarZona(true)} className="text-[12.5px] font-bold text-guinda underline">Elegir zona</button>
          </div>
        )}
        {cambiarZona && (
          <div className="mt-3 grid gap-1.5" role="radiogroup" aria-label="Zona de entrega">
            {ZONAS.map((z) => (
              <button key={z.id} type="button" role="radio" aria-checked={valor.zona === z.id}
                onClick={() => { manual.current = true; onCambio({ ...valor, zona: z.id, aliado: elegirAliado(valor.aliado, z.id) }) }}
                className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-left ${valor.zona === z.id ? 'border-guinda bg-guinda-50' : 'border-borde bg-white'}`}>
                <span className="h-5 w-5 shrink-0 rounded-full" style={{ background: z.color, boxShadow: `inset 0 0 0 2px ${z.borde}` }} />
                <span className="flex-1"><b className="block text-[13.5px]">{z.nombre}{z.id === valor.zonaDetectada ? ' · detectada' : ''}</b><span className="block text-[11px] text-gris">{z.ejemplos}</span></span>
                <span className="text-right text-[11px] font-semibold text-cafe">{ALIADOS.map((a) => <span key={a.id} className="block">{a.nombre.split(' ')[0]} {a.tarifas[z.id] != null ? soles(a.tarifas[z.id]!) : '—'}</span>)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* aliado de delivery */}
      <div>
        <p className="mb-2 text-sm font-extrabold">🛵 ¿Quién te lo lleva?</p>
        <div className="grid gap-2" role="radiogroup" aria-label="Servicio de delivery">
          {ALIADOS.map((a) => {
            const precio = valor.zona ? a.tarifas[valor.zona] : null
            const llega = !valor.zona || precio != null
            const atiende = aliadoAtiendeAhora(a)
            const sel = valor.aliado === a.id
            return (
              <button key={a.id} type="button" role="radio" aria-checked={sel} disabled={!llega} data-testid={`aliado-${a.id}`}
                onClick={() => onCambio({ ...valor, aliado: a.id })}
                className={`flex items-center gap-3 rounded-[20px] border p-3 text-left transition disabled:opacity-50 ${sel ? 'border-guinda bg-guinda-50 ring-2 ring-guinda/30' : 'border-borde bg-white'}`}>
                <img src={a.logo} alt={`Logo de ${a.nombre}`} className="h-14 w-14 shrink-0 rounded-full object-cover shadow-sm ring-2 ring-white" />
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px]">{a.nombre}</b>
                  <span className="block text-[11.5px] text-gris">{a.horario}{!atiende ? ' · aún no abre' : ''}</span>
                  <span className="mt-0.5 block text-[11.5px] text-cafe">{llega ? a.nota : 'No llega a esta zona.'}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="rounded-full bg-white px-2.5 py-1 text-[15px] font-extrabold text-guinda shadow-sm">{precio != null ? soles(precio) : valor.zona ? '—' : `desde ${soles(Math.min(...Object.values(a.tarifas).filter((x): x is number => x != null)))}`}</span>
                  <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${sel ? 'border-guinda bg-guinda text-white' : 'border-[#cbb]'}`}>{sel && <Check size={12} strokeWidth={3} />}</span>
                </span>
              </button>
            )
          })}
        </div>
        {valor.aliado && (
          <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-gris"><Phone size={12} /> {ALIADOS.find((a) => a.id === valor.aliado)!.nombre}: {ALIADOS.find((a) => a.id === valor.aliado)!.telefonoTexto} · la mamita lo llama cuando tu pedido esté listo.{pedidos > 1 ? ` Cada mamita envía su pedido (${pedidos} deliverys).` : ''}</p>
        )}
      </div>
    </div>
  )
}
