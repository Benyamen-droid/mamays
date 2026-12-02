import { useNotifications } from '../context/AppContext'
import { avisoSalida } from '../lib/constants'
import { hora } from '../lib/format'
import type { Order } from '../lib/types'
import { COLOR_ETAPA, IconoEtapa, etapaDeAviso } from './Etapas'
import { tituloLimpio } from './AvisosEnPantalla'

/**
 * Registro de los avisos de SALIDA y LLEGADA dentro del detalle del pedido (en curso o finalizado),
 * con su mensaje tal como lo recibió el comensal. Quedan guardados en la base de datos.
 */
export function RegistroAvisos({ o }: { o: Order }) {
  const { items } = useNotifications()
  const delPedido = items.filter((n) => n.order_id === o.id)
  const buscar = (e: 'en_camino' | 'llegada') => delPedido.filter((n) => etapaDeAviso(n) === e).sort((a, b) => a.created_at.localeCompare(b.created_at))[0]
  const sal = buscar('en_camino'), lle = buscar('llegada')
  const registros = [
    (sal || o.aviso_salida_at) && { k: 'salida', etapa: 'en_camino' as const, nombre: 'Aviso de salida', at: sal?.created_at ?? o.aviso_salida_at!, titulo: sal ? tituloLimpio(sal.title) : '🛵 ¡Tu pedido ya salió!', texto: sal?.body ?? avisoSalida(o.mamita_name) },
    (lle || o.llegada_at) && { k: 'llegada', etapa: 'llegada' as const, nombre: 'Aviso de llegada', at: lle?.created_at ?? o.llegada_at!, titulo: lle ? tituloLimpio(lle.title) : '📍 ¡Tu pedido llegó!', texto: lle?.body ?? `El almuerzo de ${o.mamita_name} ya está en tu dirección. ¡Sal a recibirlo!` },
  ].filter(Boolean) as { k: string; etapa: 'en_camino' | 'llegada'; nombre: string; at: string; titulo: string; texto: string }[]
  if (o.mode !== 'delivery' || (!registros.length && !['en_camino', 'entregado'].includes(o.status))) return null
  return (
    <section className="mt-4 rounded-[24px] border border-borde bg-white p-4" aria-labelledby="registro-avisos" data-testid="registro-avisos">
      <h2 id="registro-avisos" className="font-serif text-[20px] font-extrabold leading-tight text-tinta">Registro de salida y llegada</h2>
      <p className="text-[12.5px] text-gris">Los avisos que recibiste de este pedido, con su mensaje.</p>
      <ul className="mt-3 space-y-2.5">
        {registros.map((r) => (
          <li key={r.k} className="flex gap-3 rounded-2xl p-3" style={{ background: COLOR_ETAPA[r.etapa] }} data-testid={`registro-${r.k}`}>
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px] bg-white/80"><IconoEtapa tipo={r.etapa} size={44} /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] font-bold uppercase tracking-wide text-guinda">{r.nombre}<span className="font-semibold normal-case tracking-normal text-gris">· {hora(r.at)}</span></div>
              <div className="text-[15px] font-extrabold leading-tight text-tinta">{r.titulo}</div>
              <p className="text-[13.5px] leading-snug text-cafe">{r.texto}</p>
            </div>
          </li>
        ))}
        {!lle && o.status !== 'entregado' && registros.length > 0 && (
          <li className="rounded-2xl border border-dashed border-borde p-3 text-[13px] text-gris">📍 El aviso de llegada aparecerá aquí cuando el pedido llegue a tu dirección.</li>
        )}
      </ul>
    </section>
  )
}
