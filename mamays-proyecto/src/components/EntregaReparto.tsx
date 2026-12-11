/* v7.1 · Entrega con repartidor aliado:
   · EnviarPagoDelivery: el comensal le envía al repartidor la captura + código del pago del delivery.
   · ConfirmarRecibido: «🙋 Ya me entregaron el pedido» (comensal, cuando el repartidor llegó).
   · ConfirmarEntregaMamita: «✅ Pedido entregado» (mamita, después de que el repartidor entregó).
   · EntregaConfirmada: las tres confirmaciones con su hora (historial del comensal y de la mamita). */
import { useState } from 'react'
import { CheckCircle2, Circle, HandHeart } from 'lucide-react'
import { api, mensajeError } from '../data'
import { useToast } from '../context/AppContext'
import type { Order } from '../lib/types'
import { aliadoPorId } from '../lib/delivery'
import { soles } from '../lib/format'
import { vibrar } from '../lib/vozVibracion'
import { Button, ImagePicker, Sheet } from './ui'
import { VoucherImage } from './orders'
import { PagoDeliveryAliado } from './PagoDelivery'

const hora = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }) : '')
const conAliado = (o: Order) => o.mode === 'delivery' && !!o.delivery_aliado

/** Comensal · pagar el delivery directo al repartidor y enviarle la constancia */
export function EnviarPagoDelivery({ o, onListo }: { o: Order; onListo: () => void }) {
  const { toast } = useToast()
  const [voucher, setVoucher] = useState<string[]>([])
  const [codigo, setCodigo] = useState('')
  const [busy, setBusy] = useState(false)
  if (!conAliado(o) || ['reservado', 'cancelado', 'rechazado', 'expirado'].includes(o.status)) return null
  const al = aliadoPorId(o.delivery_aliado ?? '')
  const monto = o.tarifa_delivery ?? o.delivery_cost
  const limpio = codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (o.delivery_pagado_at) return (
    <div className="mt-4 flex items-start gap-3 rounded-[22px] bg-[#E6F7EE] p-4" data-testid="delivery-pagado">
      <CheckCircle2 size={28} className="shrink-0 text-[#1d6b41]" />
      <div className="text-[14px] leading-snug text-cafe">
        <p className="font-extrabold text-[#1d6b41]">Pago del delivery enviado</p>
        <p>{soles(monto)} a {al?.nombre ?? 'el aliado'} · código <b className="font-mono">{o.delivery_codigo_pago}</b> · {hora(o.delivery_pagado_at)}</p>
        <p className="text-[12.5px] text-gris">{o.repartidor_id ? 'El repartidor ya recibió tu constancia.' : 'El repartidor la verá apenas tome tu pedido.'}</p>
      </div>
    </div>
  )
  async function enviar() {
    if (!voucher[0]) return toast('Adjunta la captura de tu pago del delivery', 'error')
    if (limpio.length < 3) return toast(mensajeError(new Error('FALTA_CODIGO_PAGO')), 'error')
    setBusy(true)
    try { await api.comensalPagarDelivery(o.id, voucher[0], limpio); toast('¡Listo! El repartidor recibió tu constancia del delivery 🛵'); onListo() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="mt-4 space-y-3" data-testid="enviar-pago-delivery">
      <PagoDeliveryAliado pedidos={[o]} cuando="ahora o al recibir tu pedido" />
      <div className="rounded-[22px] border border-borde bg-white p-4">
        <p className="text-[15px] font-extrabold text-tinta">💸 Envía tu constancia al repartidor</p>
        <p className="mt-0.5 text-[12.5px] text-gris">Cuando le pagues {soles(monto)}, adjunta la captura y el código. Le llega directo a su celular.</p>
        <div className="mt-3"><ImagePicker images={voucher} onChange={setVoucher} max={1} kind="voucher" label="Adjuntar captura" /></div>
        <label className="mt-3 block">
          <span className="mb-1 block text-[13px] font-bold">Código de verificación u operación</span>
          <input className="field-input font-mono tracking-widest" value={codigo} onChange={(e) => setCodigo(e.target.value.slice(0, 24))} autoComplete="off" placeholder="Ej. 123456" data-testid="codigo-delivery" />
        </label>
        <Button className="mt-3" onClick={enviar} loading={busy} disabled={!voucher[0] || limpio.length < 3} data-testid="enviar-constancia-delivery">Enviar constancia al repartidor</Button>
      </div>
    </div>
  )
}

/** Comensal · «Ya me entregaron el pedido» (cuando el repartidor llegó o ya marcó «Entregué») */
export function ConfirmarRecibido({ o, onListo }: { o: Order; onListo: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  if (o.mode !== 'delivery' || o.recibido_comensal_at) return null
  // v7.2 · también si el repartidor no marcó: la confirmación del comensal cierra el pedido como «Entregado»
  const puede = o.status === 'entregado' || o.status === 'en_camino' || (o.status === 'listo' && !!o.repartidor_id)
  if (!puede) return null
  async function confirmar() {
    setBusy(true)
    try { await api.comensalConfirmarRecibido(o.id); vibrar([120]); toast(o.status === 'entregado' ? '¡Gracias! Avisamos a la mamita que ya tienes tu almuerzo 🍲' : '🎉 ¡Listo! Tu pedido quedó como «Entregado»'); onListo() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="mt-4 rounded-[22px] bg-gradient-to-r from-[#FCE7F1] to-[#FFE1D6] p-4 text-center" data-testid="confirmar-recibido">
      <p className="text-[15px] font-extrabold text-tinta">{o.status === 'entregado' ? '¿Ya tienes tu pedido?' : o.llegada_at ? '📍 Tu pedido llegó. ¿Ya lo tienes?' : '¿Ya recibiste tu pedido?'}</p>
      {o.status !== 'entregado' && <p className="mt-0.5 text-[12.5px] text-cafe">Si ya lo tienes en tus manos, confírmalo: tu pedido quedará como «Entregado».</p>}
      <Button className="mt-2" onClick={confirmar} loading={busy} data-testid="ya-me-entregaron"><HandHeart size={20} /> Ya me entregaron el pedido</Button>
    </div>
  )
}

/** Mamita · «Pedido entregado» después de que el repartidor lo entregó */
export function ConfirmarEntregaMamita({ o, onListo }: { o: Order; onListo: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  if (o.status !== 'entregado' || !o.repartidor_id || o.entrega_mamita_at) return null
  async function confirmar() {
    setBusy(true)
    try { await api.mamitaConfirmarEntrega(o.id); toast('¡Listo! Avisamos al comensal ✅'); onListo() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="mt-3 rounded-[18px] bg-[#E6F7EE] p-3" data-testid="confirmar-entrega-mamita">
      <p className="text-[13.5px] font-bold text-[#1d6b41]">🛵 {o.repartidor_nombre || 'El repartidor'} marcó este pedido como entregado{o.hora_entrega ? ` a las ${hora(o.hora_entrega)}` : ''}.</p>
      <Button className="mt-2" onClick={confirmar} loading={busy} data-testid="mamita-pedido-entregado"><CheckCircle2 size={20} /> Pedido entregado</Button>
    </div>
  )
}

/** Las tres confirmaciones de la entrega (y la llegada), con su hora */
const fechaHora = (iso?: string | null) => (iso ? `${new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Lima' })} · ${hora(iso)}` : '')

export function EntregaConfirmada({ o, rol }: { o: Order; rol: 'comensal' | 'mamita' }) {
  const [verFoto, setVerFoto] = useState(false)
  if (!conAliado(o) || !['en_camino', 'entregado'].includes(o.status)) return null
  if (o.status === 'en_camino' && !o.llegada_at && !o.foto_entrega_url) return null
  const filas: { k: string; ok: boolean; t: string; h?: string | null }[] = [
    { k: 'llegada', ok: !!o.llegada_at, t: 'El repartidor llegó a la dirección', h: o.llegada_at },
    { k: 'repartidor', ok: o.status === 'entregado', t: `Entregado por el repartidor${o.repartidor_nombre ? ` (${o.repartidor_nombre})` : ''}`, h: o.hora_entrega },
    { k: 'mamita', ok: !!o.entrega_mamita_at, t: rol === 'mamita' ? 'Confirmado por ti (mamita)' : `Confirmado por la mamita (${o.mamita_name.split(' ')[0]})`, h: o.entrega_mamita_at },
    { k: 'comensal', ok: !!o.recibido_comensal_at, t: rol === 'comensal' ? 'Recibido por ti' : 'Recibido por el comensal', h: o.recibido_comensal_at },
  ]
  return (
    <section className="mt-4 rounded-[22px] border border-borde bg-white p-4" data-testid="entrega-confirmada" aria-label="Confirmaciones de la entrega">
      <p className="text-[12px] font-extrabold uppercase tracking-wider text-gris">Entrega del pedido</p>
      <ul className="mt-2 space-y-1.5">
        {filas.map((f) => (
          <li key={f.k} className="flex items-center gap-2 text-[14px]" data-testid={`conf-${f.k}`} data-ok={f.ok ? 'si' : 'no'}>
            {f.ok ? <CheckCircle2 size={20} className="shrink-0 text-[#1d6b41]" /> : <Circle size={20} className="shrink-0 text-borde" />}
            <span className={f.ok ? 'font-bold text-tinta' : 'text-gris'}>{f.t}</span>
            {f.ok && f.h && <span className="ml-auto shrink-0 text-[12.5px] font-bold text-gris">{hora(f.h)}</span>}
          </li>
        ))}
      </ul>
      {/* v7.1 · foto de evidencia que tomó el repartidor (con fecha y hora) */}
      {o.foto_entrega_url && (
        <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-[#F6F3F4] p-2.5" data-testid="foto-entrega-pedido">
          <span className="text-[24px]">📸</span>
          <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
            <p className="font-extrabold text-tinta">Foto de entrega del repartidor</p>
            <p className="text-gris" data-testid="foto-entrega-fecha">{fechaHora(o.foto_entrega_at)}</p>
          </div>
          <button type="button" onClick={() => setVerFoto(true)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-guinda shadow-sm" data-testid="ver-foto-entrega">Ver foto</button>
        </div>
      )}
      <Sheet open={verFoto} onClose={() => setVerFoto(false)} title={`Foto de entrega · ${fechaHora(o.foto_entrega_at)}`}>{verFoto && o.foto_entrega_url && <VoucherImage ref_={o.foto_entrega_url} />}</Sheet>
    </section>
  )
}

/** Chip corto para las listas de pedidos: cuántas confirmaciones tiene */
export function ChipConfirmaciones({ o }: { o: Order }) {
  if (!conAliado(o) || o.status !== 'entregado') return null
  const n = 1 + Number(!!o.entrega_mamita_at) + Number(!!o.recibido_comensal_at)
  return <span className="rounded-full bg-[#E6F7EE] px-2 py-0.5 text-[11.5px] font-extrabold text-[#1d6b41]" data-testid="chip-confirmaciones">✓ Entrega confirmada {n}/3</span>
}
