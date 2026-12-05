/* v7.0 · El delivery del aliado se paga APARTE y DIRECTO al número del aliado (Yape o Plin).
   No entra en el pago a MAMAYS, ni en el 15 % de MAMAYS, ni en el abono a la mamá. */
import { useState } from 'react'
import { Check, Copy, Phone } from 'lucide-react'
import { aliadoPorId, zonaPorId } from '../lib/delivery'
import { soles } from '../lib/format'

type PedidoDelivery = { mode: string; delivery_cost: number; delivery_aliado?: string; delivery_zona?: string; delivery_pago_directo?: boolean; status?: string }

/** ¿Este pedido tiene delivery de aliado que se paga directo? */
export const deliveryDirecto = (o: PedidoDelivery) => o.mode === 'delivery' && !!o.delivery_aliado && (o.delivery_pago_directo ?? true)

export function PagoDeliveryAliado({ pedidos, cuando = 'al recibir tu pedido', compacto = false }: { pedidos: PedidoDelivery[]; cuando?: string; compacto?: boolean }) {
  const [copiado, setCopiado] = useState('')
  const por = new Map<string, { monto: number; n: number; zona: string }>()
  for (const o of pedidos) {
    if (!deliveryDirecto(o) || o.status === 'cancelado' || o.status === 'expirado') continue
    const x = por.get(o.delivery_aliado!) ?? { monto: 0, n: 0, zona: o.delivery_zona ?? '' }
    por.set(o.delivery_aliado!, { monto: x.monto + o.delivery_cost, n: x.n + 1, zona: x.zona })
  }
  if (!por.size) return null
  const copiar = async (num: string) => {
    try { await navigator.clipboard.writeText(num) } catch { /* */ }
    setCopiado(num); setTimeout(() => setCopiado(''), 1800)
  }
  return (
    <section className="rounded-[22px] border-2 border-dashed border-[#F4A06B] bg-[#FFF6EE] p-3.5" data-testid="pago-delivery-aliado" aria-label="Pago del delivery al aliado">
      <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#B2541A]">🛵 Delivery · se paga aparte</p>
      {[...por.entries()].map(([id, x]) => {
        const a = aliadoPorId(id)
        if (!a) return null
        const num = a.telefono.replace(/^51/, '')
        return (
          <div key={id} className="mt-2 flex items-center gap-3">
            <img src={a.logo} alt="" className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-0.5 shadow-sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] leading-snug text-tinta">Paga <b className="text-[#B2541A]">{soles(x.monto)}</b> directo a <b>{a.nombre}</b>{x.n > 1 ? ` (${x.n} entregas)` : ''}</p>
              <p className="font-mono text-[15px] font-bold tracking-wide text-tinta" data-testid={`numero-aliado-${id}`}>{a.telefonoTexto}</p>
              {!compacto && x.zona && <p className="text-[11.5px] text-gris">{zonaPorId(x.zona)?.nombre}</p>}
            </div>
            <div className="flex shrink-0 flex-col gap-1.5">
              <button type="button" onClick={() => copiar(num)} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-[#B2541A] shadow-sm" aria-label={`Copiar el número de ${a.nombre}`}>
                {copiado === num ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar</>}
              </button>
              <a href={`tel:+${a.telefono}`} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-[#B2541A] shadow-sm"><Phone size={13} /> Llamar</a>
            </div>
          </div>
        )
      })}
      <p className="mt-2 text-[12px] leading-snug text-cafe">Págale por <b>Yape o Plin</b> a su número {cuando}. Este monto <b>no se suma</b> al pago a MAMAYS: es del repartidor.</p>
    </section>
  )
}
