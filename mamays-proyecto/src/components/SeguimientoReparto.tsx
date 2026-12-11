/* v7.0 · Seguimiento del delivery con repartidor aliado: MISMO estado y ruta para comensal y mamá.
   Listo → «esperando repartidor» · tomado → quién lo recoge (y a cuánto está de la cocina con su GPS)
   · En camino → mapa con el tramo recorrido y el que falta, a cuántos km/min está (GPS en vivo)
   · v7.1: llegó → «📍 ¡Llegó!» (aviso con vibración).
   · v7.3: el mapa va por las CALLES: el rastro real del GPS (fucsia) y lo que falta (azul), con «EN VIVO». */
import { useEffect, useRef, useState } from 'react'
import type { Order } from '../lib/types'
import { aliadoPorId } from '../lib/delivery'
import { haceCuanto } from '../lib/gpsVivo'
import { AvanceRuta, RutaReparto, fmtKm, kmRecorrido, resumenRuta, type RutaCalles } from './RutaReparto'

const hora = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }) : '')
/** el GPS del repartidor se considera «en vivo» si su última posición tiene menos de 2 minutos */
const VIVO_MS = 2 * 60_000

const enCaminoTmp = (o: Order) => o.status === 'en_camino'

export function SeguimientoReparto({ o, cocina, rol = 'comensal' }: { o: Order; cocina?: { lat: number; lng: number } | null; rol?: 'comensal' | 'mamita' }) {
  const [ahora, setAhora] = useState(Date.now())
  const [calles, setCalles] = useState<RutaCalles | null>(null)
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 5000); return () => clearInterval(t) }, [])
  const al = aliadoPorId(o.delivery_aliado ?? '')
  // punto de partida: donde el repartidor marcó «Recogí» (GPS real); si aún no recoge, la cocina
  const ck = o.ubicacion_recojo ?? cocina ?? (o.pickup_lat != null && o.pickup_lng != null ? { lat: o.pickup_lat, lng: o.pickup_lng } : null)
  const destino = o.delivery_lat != null && o.delivery_lng != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : null
  const gps = o.repartidor_lat != null && o.repartidor_lng != null ? { lat: o.repartidor_lat, lng: o.repartidor_lng } : null
  const moto = gps ?? o.ubicacion_recojo ?? null
  const posMs = o.posicion_at ? Date.parse(o.posicion_at) : null
  const enVivo = !!gps && posMs != null && ahora - posMs < VIVO_MS
  const enCamino = o.status === 'en_camino'
  const llego = enCamino && !!o.llegada_at
  const base = resumenRuta(ck, destino, moto)
  // v7.3 · distancias reales: lo recorrido sale del rastro del GPS y lo que falta, de la ruta por las calles
  const rastro = [...(ck ? [ck] : []), ...(o.recorrido ?? []).map(([lat, lng]) => ({ lat, lng })), ...(moto ? [moto] : [])]
  const recorridoKm = enCaminoTmp(o) && rastro.length > 1 ? kmRecorrido(rastro) : null
  const r = { ...base, faltan: calles?.km ?? base.faltan, min: calles?.min ?? base.min }
  // v7.3 · apenas sale el pedido, el comensal ve la ruta sin buscarla: la pantalla baja sola hasta el mapa
  const caja = useRef<HTMLDivElement>(null)
  const yaBajo = useRef(false)
  useEffect(() => {
    if (rol !== 'comensal' || !enCamino || yaBajo.current) return
    yaBajo.current = true
    setTimeout(() => caja.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
  }, [enCamino, rol])
  const cocinaReal = cocina ?? ck
  const aCocina = o.status === 'listo' && o.repartidor_id && gps && cocinaReal ? resumenRuta(gps, cocinaReal, null).total : null
  return (
    <div ref={caja} className="mt-3 scroll-mt-4 rounded-[20px] border border-guinda/20 bg-guinda-50/60 p-3" data-testid="seguimiento-reparto" data-estado={o.status}>
      <div className="flex items-center gap-2.5">
        {al && <img src={al.logo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-0.5" />}
        <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
          {o.status === 'listo' && !o.repartidor_id && <p data-testid="estado-reparto"><b>📦 Listo, esperando repartidor</b> de {al?.nombre ?? 'el aliado'}{o.hora_listo ? ` · desde ${hora(o.hora_listo)}` : ''}</p>}
          {o.status === 'listo' && o.repartidor_id && (
            <p data-testid="estado-reparto"><b>🛵 {o.repartidor_nombre}</b> ({al?.nombre}) va a recoger el pedido{aCocina != null ? <> · está a <b data-testid="a-cocina">{fmtKm(aCocina)}</b> de la cocina</> : ''}</p>
          )}
          {enCamino && !llego && <p data-testid="estado-reparto"><b>🛵 En camino</b> con {o.repartidor_nombre || al?.nombre}{o.hora_recojo ? ` · recogido ${hora(o.hora_recojo)}` : ''}</p>}
          {llego && <p data-testid="estado-reparto"><b>📍 ¡Llegó!</b> {o.repartidor_nombre || 'El repartidor'} está en {rol === 'mamita' ? 'la dirección del comensal' : 'tu dirección'} desde las {hora(o.llegada_at)}</p>}
        </div>
      </div>
      {enCamino && !llego && destino && (
        <div className="mt-2 rounded-[16px] bg-white px-3 py-2 text-center" data-testid="distancia-vivo">
          <p className="font-serif text-[22px] font-extrabold leading-tight text-guinda" data-testid="a-cuanto">A {fmtKm(r.faltan)}{r.min ? <span className="text-[16px] text-cafe"> · llega en ~{r.min} min</span> : null}</p>
          <p className={`text-[12px] font-bold ${enVivo ? 'text-[#1d6b41]' : 'text-[#B2541A]'}`} data-testid="gps-estado">
            {enVivo ? <>📡 GPS en vivo · {haceCuanto(posMs, ahora)}</> : gps ? <>⚠️ Sin señal del GPS desde las {hora(o.posicion_at)}</> : <>📡 Esperando el GPS del repartidor…</>}
          </p>
        </div>
      )}
      {enCamino && (destino || moto) && (
        <>
          <div className="relative mt-2">
            <RutaReparto cocina={ck} destino={destino} moto={llego ? destino : moto} recorrido={o.recorrido} vivo={enVivo && !llego} onRuta={setCalles} alto={rol === 'comensal' ? 300 : 220} />
            {!llego && (
              <span className={`pointer-events-none absolute left-2 top-2 z-[500] inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold shadow ${enVivo ? 'bg-[#C8352E] text-white' : 'bg-white text-cafe'}`} data-testid="badge-vivo">
                {enVivo ? <><span className="h-2 w-2 animate-pulse rounded-full bg-white" /> EN VIVO</> : '⏸ Última posición'}
              </span>
            )}
          </div>
          {!llego && (
            <>
              <AvanceRuta cocina={ck} destino={destino} moto={moto} recorridoKm={recorridoKm} faltanKm={calles?.km ?? null} faltanMin={calles?.min ?? null} />
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] font-bold text-gris" data-testid="leyenda-ruta">
                <span><span className="mr-1 inline-block h-1.5 w-4 rounded-full bg-guinda align-middle" />Por donde ya pasó</span>
                <span><span className="mr-1 inline-block h-1.5 w-4 rounded-full bg-[#1A73E8] align-middle" />Lo que le falta{calles && !calles.estimado ? ' (por las calles)' : ''}</span>
              </p>
            </>
          )}
        </>
      )}
    </div>
  )
}
