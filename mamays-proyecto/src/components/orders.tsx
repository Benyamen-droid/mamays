import { useEffect, useState } from 'react'
import { Bike, Check } from 'lucide-react'
import type { Order, OrderStatus } from '../lib/types'
import { STATUS_BADGE, STATUS_LABEL, avisoSalida, statusLabel, timelineSteps } from '../lib/constants'
import { hora, soles } from '../lib/format'
import { api } from '../data'
import { DishPhoto } from './ui'
import { COLOR_ETAPA, IconoEtapa, type Etapa } from './Etapas'

const BADGE_TONE: Partial<Record<OrderStatus, string>> = {
  reservado: 'bg-[#fff4ea] text-[#9a4b0f]',
  enviado: 'bg-guinda text-white',
  aceptado: 'bg-[#e8f5ee] text-ok',
  preparando: 'bg-[#fff4ea] text-[#9a4b0f]',
  listo: 'bg-[#e8f5ee] text-ok',
  en_camino: 'bg-[#e9f0fb] text-[#285ea8]',
  entregado: 'bg-[#eee8e6] text-cafe',
  rechazado: 'bg-[#fde8e8] text-[#a32020]',
  cancelado: 'bg-[#eee8e6] text-gris',
  expirado: 'bg-[#eee8e6] text-gris',
}

export function StatusBadge({ s }: { s: OrderStatus }) {
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold tracking-wider ${BADGE_TONE[s]}`}>{STATUS_BADGE[s]}</span>
}

type Paso = { key: OrderStatus | 'llegada'; etapa: Etapa; titulo: string; texto: string; at?: string }
/** Seguimiento del pedido con un ícono ilustrado y animado en cada etapa */
export function OrderTimeline({ order }: { order: Order }) {
  const m = order.mode
  const at = (s: OrderStatus) => order.history.find((h) => h.status === s)?.at
  const pasos: Paso[] = timelineSteps(m).flatMap((s): Paso[] => {
    const base: Paso = { key: s, etapa: s === 'listo' && m === 'en_casa' ? 'mesa' : (s as Etapa), at: at(s),
      titulo: s === 'enviado' ? 'Pedido enviado · esperando revisión' : statusLabel(s, m), texto: TEXTO_PASO[s]?.(m) ?? '' }
    if (s === 'en_camino') return [base, { key: 'llegada', etapa: 'llegada', titulo: '¡Llegó a tu dirección!', texto: 'Sal a recibir tu almuerzo 🍲', at: order.llegada_at ?? undefined }]
    return [base]
  })
  const closedBad = ['rechazado', 'cancelado', 'expirado'].includes(order.status)
  const ultimo = pasos.reduce((k, p, i) => (p.at ? i : k), -1)
  const actual = closedBad || order.status === 'entregado' ? -1 : ultimo + 1
  return (
    <ol className="relative" data-testid="seguimiento">
      {pasos.map((p, i) => {
        const done = !!p.at
        const esActual = i === actual
        return (
          <li key={p.key} className="relative flex gap-3.5 pb-4 last:pb-0" data-testid={`paso-${p.key}`} data-estado={done ? 'hecho' : esActual ? 'actual' : 'pendiente'}>
            {i < pasos.length - 1 && <span className={`absolute left-[27px] top-[56px] h-[calc(100%-52px)] w-1 rounded-full ${done && pasos[i + 1].at ? 'bg-gradient-to-b from-ok to-[#3CC47E]' : 'bg-[repeating-linear-gradient(to_bottom,#EFDCDC_0_6px,transparent_6px_10px)]'}`} />}
            <span className={`relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-[18px] ${esActual ? 'etapa-actual ring-2 ring-coral' : ''}`}
              style={{ background: done || esActual ? COLOR_ETAPA[p.etapa] : '#F6F1EF' }}>
              <IconoEtapa tipo={p.etapa} size={42} anim={done || esActual} gris={!done && !esActual} />
              {done && <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-white bg-ok text-white"><Check size={11} strokeWidth={3.5} /></span>}
            </span>
            <div className="min-w-0 pt-1.5">
              <div className={`text-[15px] font-extrabold leading-tight ${done || esActual ? 'text-tinta' : 'text-gris'}`}>{p.titulo}</div>
              <div className="text-[12.5px] text-gris">{p.at ? <><b className="text-cafe">{hora(p.at)}</b> · {p.texto}</> : esActual ? <span className="font-semibold text-guinda">En curso… {p.texto}</span> : 'Pendiente'}</div>
            </div>
          </li>
        )
      })}
      {closedBad && (
        <li className="mt-3 flex items-center gap-3 rounded-2xl bg-[#fde8e8] p-3 text-sm font-semibold text-[#a32020]">
          <IconoEtapa tipo="rechazado" size={36} />
          <span>{STATUS_LABEL[order.status]}{order.history.at(-1)?.reason ? ` · ${order.history.at(-1)?.reason}` : ''}</span>
        </li>
      )}
    </ol>
  )
}
const TEXTO_PASO: Partial<Record<OrderStatus, (m: Order['mode']) => string>> = {
  enviado: () => 'La mamita está revisando tu pedido',
  aceptado: () => '¡Dijo que sí! Ya verificó tu pago',
  preparando: () => 'Tu almuerzo se está cocinando',
  listo: (m) => (m === 'delivery' ? 'Empacado y listo para salir' : m === 'en_casa' ? 'Tu mesa te espera' : 'Ya puedes pasar a recogerlo'),
  en_camino: () => 'El repartidor va hacia tu casa',
  entregado: (m) => (m === 'en_casa' ? '¡Gracias por tu visita!' : '¡Buen provecho!'),
}

/** Aviso “tu almuerzo ya salió” guardado en el pedido (visible aunque no se haya abierto la notificación) */
export function AvisoSalida({ o, compacto = false }: { o: Order; compacto?: boolean }) {
  if (!o.aviso_salida_at || o.status !== 'en_camino') return null
  return (
    <div data-testid="aviso-salida" className={`flex items-start gap-2.5 rounded-2xl bg-[#e8f5ee] text-[#1d6b41] ${compacto ? 'mt-2 px-3 py-2 text-[12.5px]' : 'p-3.5 text-sm'}`}>
      <Bike size={compacto ? 16 : 20} className="mt-0.5 shrink-0" />
      <span><b>{avisoSalida(o.mamita_name)}</b>{!compacto && <span className="block text-xs opacity-80">Salió a las {new Date(o.aviso_salida_at).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }).replace(/\.$/, '')}.</span>}</span>
    </div>
  )
}

export function OrderTotals({ o }: { o: Order }) {
  return (
    <>
    {o.discount > 0 && (
      <div className="mb-2 flex items-center justify-between rounded-xl bg-[#fff4d6] px-3 py-2 text-[13px] text-[#7a5a10]" data-testid="descuento">
        <span>🪙 Descuento con monedas Mamays <span className="text-[11px]">(lo asume MAMAYS)</span></span><b className="whitespace-nowrap">− {soles(o.discount)}</b>
      </div>
    )}
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl bg-crema p-2"><div className="text-[10px] text-gris">Platos</div><div className="text-sm font-bold">{soles(o.subtotal)}</div></div>
      <div className="rounded-xl bg-crema p-2"><div className="text-[10px] text-gris">{o.mode === 'delivery' ? 'Delivery' : o.mode === 'en_casa' ? 'En el hogar' : 'Recojo'}</div><div className="text-sm font-bold">{soles(o.delivery_cost)}</div></div>
      <div className="rounded-xl bg-guinda-50 p-2"><div className="text-[10px] text-gris">Total</div><div className="text-sm font-extrabold text-guinda">{soles(o.total)}</div></div>
    </div>
    </>
  )
}

export function OrderItems({ o }: { o: Order }) {
  return (
    <ul className="space-y-2">
      {o.items.map((it) => (
        <li key={it.dish_id + it.dish_name} className="flex items-center gap-3">
          <DishPhoto src={it.photo} alt={it.dish_name} className="h-11 w-11 rounded-xl object-cover" />
          <div className="min-w-0 flex-1 text-sm"><span className="font-bold">{it.qty} ×</span> {it.dish_name}
            {it.extras?.length > 0 && <span className="block text-xs text-gris">+ {it.extras.map((x) => x.name).join(', ')}</span>}</div>
          <div className="whitespace-nowrap text-sm font-semibold">{soles((it.unit_price + (it.extras_total ?? 0)) * it.qty)}</div>
        </li>
      ))}
    </ul>
  )
}

/** Constancia de Yape: en Supabase se pide un enlace firmado temporal (bucket privado) */
export function VoucherImage({ ref_ }: { ref_: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { let on = true; api.resolveImage('voucher', ref_).then((u) => on && setSrc(u)).catch(() => {}); return () => { on = false } }, [ref_])
  if (!src) return <div className="grid h-64 place-items-center text-sm text-gris">Cargando constancia…</div>
  return <img src={src} alt="Constancia de pago" className="max-h-[65vh] w-full rounded-2xl object-contain bg-crema" />
}

export function ReservaCountdown({ until, onExpire }: { until: string; onExpire?: () => void }) {
  const [left, setLeft] = useState(() => new Date(until).getTime() - Date.now())
  useEffect(() => {
    const t = setInterval(() => {
      const l = new Date(until).getTime() - Date.now()
      setLeft(l)
      if (l <= 0) { clearInterval(t); onExpire?.() }
    }, 1000)
    return () => clearInterval(t)
  }, [until, onExpire])
  const s = Math.max(0, Math.floor(left / 1000))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return (
    <div className={`flex items-center justify-between rounded-2xl px-4 py-3 ${s < 120 ? 'bg-[#fde8e8] text-[#a32020]' : 'bg-[#fff4ea] text-[#9a4b0f]'}`}>
      <span className="text-sm font-semibold">Tu porción está reservada</span>
      <span className="font-mono text-xl font-extrabold tabular-nums" aria-live="off">{mm}:{ss}</span>
    </div>
  )
}
