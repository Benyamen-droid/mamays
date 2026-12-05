/* v7.0 · Seguimiento del delivery con repartidor aliado: MISMO estado y ruta para comensal y mamá.
   Listo → «esperando repartidor» · tomado → quién lo recoge · En camino → mapa con tramo recorrido y faltante. */
import type { Order } from '../lib/types'
import { aliadoPorId } from '../lib/delivery'
import { AvanceRuta, RutaReparto } from './RutaReparto'

const hora = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }) : '')

export function SeguimientoReparto({ o, cocina }: { o: Order; cocina?: { lat: number; lng: number } | null }) {
  const al = aliadoPorId(o.delivery_aliado ?? '')
  const ck = cocina ?? (o.ubicacion_recojo ? o.ubicacion_recojo : o.pickup_lat != null && o.pickup_lng != null ? { lat: o.pickup_lat, lng: o.pickup_lng } : null)
  const destino = o.delivery_lat != null && o.delivery_lng != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : null
  const moto = o.repartidor_lat != null && o.repartidor_lng != null ? { lat: o.repartidor_lat, lng: o.repartidor_lng } : o.ubicacion_recojo ?? null
  return (
    <div className="mt-3 rounded-[20px] border border-guinda/20 bg-guinda-50/60 p-3" data-testid="seguimiento-reparto">
      <div className="flex items-center gap-2.5">
        {al && <img src={al.logo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-0.5" />}
        <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
          {o.status === 'listo' && !o.repartidor_id && <p data-testid="estado-reparto"><b>📦 Listo, esperando repartidor</b> de {al?.nombre ?? 'el aliado'}{o.hora_listo ? ` · desde ${hora(o.hora_listo)}` : ''}</p>}
          {o.status === 'listo' && o.repartidor_id && <p data-testid="estado-reparto"><b>🛵 {o.repartidor_nombre}</b> ({al?.nombre}) va a recoger el pedido</p>}
          {o.status === 'en_camino' && <p data-testid="estado-reparto"><b>🛵 En camino</b> con {o.repartidor_nombre || al?.nombre}{o.hora_recojo ? ` · recogido ${hora(o.hora_recojo)}` : ''}</p>}
        </div>
      </div>
      {o.status === 'en_camino' && (destino || moto) && (
        <>
          <div className="mt-2"><RutaReparto cocina={ck} destino={destino} moto={moto} alto={170} /></div>
          <AvanceRuta cocina={ck} destino={destino} moto={moto} />
          {o.posicion_at && <p className="mt-0.5 text-[11.5px] text-gris">Ubicación del repartidor actualizada a las {hora(o.posicion_at)}</p>}
        </>
      )}
    </div>
  )
}
