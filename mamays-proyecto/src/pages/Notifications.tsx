import { useEffect, useMemo, useState } from 'react'
import { api } from '../data'
import { useNavigate } from 'react-router-dom'
import { Bell, ChevronRight } from 'lucide-react'
import { useAuth, useNotifications } from '../context/AppContext'
import { haceCuanto, hora } from '../lib/format'
import { EmptyState, PageTitle, Screen } from '../components/ui'
import { COLOR_ETAPA, IconoEtapa, etapaDeAviso, type Etapa } from '../components/Etapas'
import { tituloLimpio } from '../components/AvisosEnPantalla'
import type { AppNotification } from '../lib/types'

/** Camino del pedido (para dibujar en qué etapa iba cuando llegó el aviso) */
const CAMINO: Etapa[] = ['aceptado', 'preparando', 'listo', 'en_camino', 'llegada', 'entregado']
const NOMBRE: Partial<Record<Etapa, string>> = { aceptado: 'Aceptado', preparando: 'Cocinando', listo: 'Listo', mesa: 'Listo', en_camino: 'En camino', llegada: 'Llegó', entregado: 'Entregado' }

const diaLima = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
function nombreDia(d: string) {
  const hoy = diaLima(new Date().toISOString())
  const ayer = diaLima(new Date(Date.now() - 864e5).toISOString())
  if (d === hoy) return 'Hoy'
  if (d === ayer) return 'Ayer'
  return new Date(d + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
}

function MiniCamino({ e, delivery }: { e: Etapa; delivery: boolean }) {
  const pasos = delivery ? CAMINO : CAMINO.filter((x) => x !== 'en_camino' && x !== 'llegada')
  const idx = pasos.indexOf(e === 'mesa' ? 'listo' : e)
  if (idx < 0) return null
  return (
    <div className="mt-2.5" aria-label={`Etapa ${idx + 1} de ${pasos.length}: ${NOMBRE[e]}`}>
      <div className="flex items-center">
        {pasos.map((p, i) => (
          <div key={p} className="flex flex-1 items-center last:flex-none">
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${i < idx ? 'border-ok bg-ok' : i === idx ? 'border-white shadow-[0_0_0_2px_#E8137A]' : 'border-borde bg-white'}`}
              style={i === idx ? { background: COLOR_ETAPA[p] } : undefined}>
              {i === idx ? <IconoEtapa tipo={p} size={18} anim={false} /> : i < idx ? <svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2 6l3 3 5-6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" /></svg> : null}
            </span>
            {i < pasos.length - 1 && <span className={`mx-0.5 h-1 flex-1 rounded-full ${i < idx ? 'bg-ok' : 'bg-borde'}`} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[9.5px] font-bold text-gris">{pasos.map((p, i) => <span key={p} className={i === idx ? 'text-guinda' : ''}>{NOMBRE[p]}</span>)}</div>
    </div>
  )
}

function Tarjeta({ n, onOpen, modo }: { n: AppNotification; onOpen: () => void; modo?: string }) {
  const e = etapaDeAviso(n)
  const codigo = /MAM-\d+/.exec(n.title + ' ' + n.body)?.[0]
  const delivery = modo ? modo === 'delivery' : e === 'en_camino' || e === 'llegada' || /salió|llegó|tu dirección/i.test(n.body)
  return (
    <button onClick={onOpen} data-testid="aviso" data-etapa={e}
      className={`relative w-full overflow-hidden rounded-[24px] border bg-white p-3.5 text-left shadow-[0_8px_20px_-16px_rgb(70_25_25/0.6)] transition active:scale-[.99] ${n.read ? 'border-borde' : 'border-coral/50'}`}>
      {!n.read && <span className="absolute right-3 top-3 rounded-full bg-coral px-2 py-0.5 text-[10px] font-extrabold text-white">NUEVO</span>}
      <div className="flex gap-3">
        <span className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-[20px]" style={{ background: COLOR_ETAPA[e] }}>
          <IconoEtapa tipo={e} size={54} anim={!n.read} />
        </span>
        <div className="min-w-0 flex-1 pr-14">
          <div className="font-serif text-[17px] font-extrabold leading-tight text-tinta">{tituloLimpio(n.title)}</div>
          <p className="mt-0.5 text-[13.5px] leading-snug text-cafe">{n.body}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-gris">
            <span>{hora(n.created_at)} · {haceCuanto(n.created_at)}</span>
            {codigo && <span className="rounded-full bg-crema-200 px-2 py-0.5 font-mono font-bold text-cafe">{codigo}</span>}
          </div>
        </div>
      </div>
      <MiniCamino e={e} delivery={delivery} />
      {n.order_id && (/te esperamos/i.test(n.title + ' ' + n.body)
        ? <div className="mt-2.5 flex justify-end"><span className="inline-flex items-center gap-1.5 rounded-full bg-[#1A73E8] px-3.5 py-1.5 text-[13px] font-extrabold text-white" data-testid="noti-como-llegar">📍 Cómo llegar</span></div>
        : <div className="mt-2.5 flex items-center justify-end gap-1 text-[12.5px] font-bold text-guinda">Ver mi pedido <ChevronRight size={15} /></div>)}
      {n.kind === 'evento' && <div className="mt-2.5 flex items-center justify-end gap-1 text-[12.5px] font-bold text-guinda">Ver el evento <ChevronRight size={15} /></div>}
      {n.kind === 'mensaje' && <div className="mt-2.5 flex items-center justify-end gap-1 text-[12.5px] font-bold text-guinda">Abrir el chat <ChevronRight size={15} /></div>}
    </button>
  )
}

export function NotificationsPage() {
  const { items, markRead, reload } = useNotifications()
  const { profile } = useAuth()
  const nav = useNavigate()
  useEffect(() => { reload().then(() => setTimeout(() => { markRead().catch(() => {}) }, 2500)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const open = (orderId: string | null) => {
    if (!orderId) return
    nav(profile?.role === 'mamita' ? `/mamita/pedidos?o=${orderId}` : `/comensal/pedidos/${orderId}`)
  }
  const grupos = useMemo(() => {
    const m = new Map<string, AppNotification[]>()
    for (const n of items) { const d = diaLima(n.created_at); m.set(d, [...(m.get(d) ?? []), n]) }
    return [...m.entries()]
  }, [items])
  const nuevos = items.filter((n) => !n.read).length
  const [modos, setModos] = useState<Record<string, string>>({})
  useEffect(() => { api.listMyOrders().then((os) => setModos(Object.fromEntries(os.map((o) => [o.id, o.mode])))).catch(() => {}) }, [])
  return (
    <Screen>
      <PageTitle eyebrow="Avisos" title="Tus notificaciones" />
      {items.length > 0 && (
        <div className="-mt-2 mb-4 flex items-center gap-3 rounded-[22px] bg-gradient-to-r from-coral to-guinda-700 p-3 text-white">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/95"><IconoEtapa tipo="nuevo" size={38} anim={nuevos > 0} /></span>
          <div className="text-[13.5px] leading-snug"><b className="block text-[16px]">{nuevos ? `${nuevos} ${nuevos === 1 ? 'aviso nuevo' : 'avisos nuevos'}` : 'Estás al día'}</b>Aquí queda el historial de cada paso de tus pedidos.</div>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon={<Bell />} title="Todo tranquilo por aquí" text="Te avisaremos de cada novedad de tus pedidos." />
      ) : (
        <div className="space-y-5" data-testid="historial-avisos">
          {grupos.map(([dia, ns]) => (
            <section key={dia}>
              <h2 className="mb-2 font-serif text-[15px] font-extrabold capitalize text-gris">{nombreDia(dia)}</h2>
              <ul className="space-y-2.5">{ns.map((n) => <li key={n.id}><Tarjeta n={n} onOpen={() => (n.kind === 'mensaje' ? nav(`/${profile?.role === 'mamita' ? 'mamita' : 'comensal'}/mensajes`) : n.kind === 'evento' ? nav(`/${profile?.role === 'mamita' ? 'mamita' : 'comensal'}/eventos`) : open(n.order_id))} modo={n.order_id ? modos[n.order_id] : undefined} /></li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </Screen>
  )
}
