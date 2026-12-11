import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChefHat, ChevronRight, CookingPot, DoorOpen, Lock, MapPin, Phone, ReceiptText, RotateCcw, Store, Trophy, Truck, Users, UtensilsCrossed , Trash2 } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useCart, useToast } from '../../context/AppContext'
import { mensajeCerrado, useCierre } from '../../context/Cierre'
import { Ollitas, Tenedores } from '../../components/Cocina'
import { ACTIVE_STATUSES, ALERGENOS, PAYMENT_LABEL, STATUS_LABEL, ZONAS, ZONA_COORDS } from '../../lib/constants'
import type { DishView, MamitaPublic, Order, Reclamo, Reputacion, Review } from '../../lib/types'
import { BotonReportar } from './Reclamos'
import { celularValido, fechaHora, soles } from '../../lib/format'
import { AvisoSalida, OrderItems, OrderTimeline, OrderTotals, PasosPedido, StatusBadge } from '../../components/orders'
import { CREDITS, photoPage } from '../../data/realPhotos'
import { Avatar, Button, Card, CheckGrid, DishPhoto, EmptyState, Field, ImagePicker, Loading, PageTitle, Screen, Sheet } from '../../components/ui'
import { ChipModeracion, Estrellas, EstrellasInput, StarsInput } from '../../components/reviews'
import { PerfilResumen } from './PerfilResumen'
import { RouteCard } from '../../components/RouteCard'
import { SeguimientoDelivery } from '../../components/SeguimientoDelivery'
import { RegistroAvisos } from '../../components/RegistroAvisos'
import { AdornosColgantes } from '../../components/Navidad'
import { deliveryDirecto } from '../../components/PagoDelivery'
import { SeguimientoReparto } from '../../components/SeguimientoReparto'
import { ChipConfirmaciones, ConfirmarRecibido, EnviarPagoDelivery, EntregaConfirmada } from '../../components/EntregaReparto'
import { enlaceMaps } from '../../components/RutaReparto'
import type { LatLng } from '../../lib/route'

/* ===================== MIS PEDIDOS ===================== */
export function MyOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null)
  const { toast } = useToast()
  const load = useCallback(() => api.listMyOrders().then(setOrders).catch((e) => { toast(mensajeError(e), 'error'); setOrders([]) }), [toast])
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load])
  const active = (orders ?? []).filter((o) => ACTIVE_STATUSES.includes(o.status))
  const past = (orders ?? []).filter((o) => !ACTIVE_STATUSES.includes(o.status))
  return (
    <Screen>
      <PageTitle eyebrow="Seguimiento" title="Mis pedidos" text="Aquí ves en qué va tu almuerzo, paso a paso." />
      {!orders ? <Loading /> : orders.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title="Aún no tienes pedidos" text="Cuando pidas tu primer platito, lo seguirás desde aquí." action={<Link to="/comensal"><Button>Ver menú del día</Button></Link>} />
      ) : (
        <>
          {active.length > 0 && <h2 className="mb-2 text-sm font-extrabold text-guinda">EN CURSO</h2>}
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">{active.map((o) => <OrderRow key={o.id} o={o} highlight />)}</div>
          {past.length > 0 && <div className="mt-6"><HistorialPedidos orders={past} /></div>}
        </>
      )}
    </Screen>
  )
}

type FiltroHist = 'todos' | 'entregado' | 'cancelado' | 'mes'
/** Historial completo de pedidos del comensal: filtros, resumen y “Volver a pedir” */
export function HistorialPedidos({ orders }: { orders: Order[] }) {
  const [f, setF] = useState<FiltroHist>('todos')
  const [cuantos, setCuantos] = useState(12)
  const [quitar, setQuitar] = useState<Order | null>(null)
  const [ocultos, setOcultos] = useState<string[]>([])
  // v7.1 · reportes ya enviados (para mostrar su estado debajo del pedido)
  const [reclamos, setReclamos] = useState<Reclamo[]>([])
  useEffect(() => { api.misReclamos().then(setReclamos).catch(() => {}) }, [])
  const cart = useCart()
  const cierre = useCierre()
  const nav = useNavigate()
  const { toast } = useToast()
  const mes = new Date().toISOString().slice(0, 7)
  const lista = orders.filter((o) => !ocultos.includes(o.id)).filter((o) => f === 'todos' || (f === 'entregado' ? o.status === 'entregado' : f === 'cancelado' ? ['cancelado', 'rechazado', 'expirado'].includes(o.status) : o.created_at.slice(0, 7) === mes))
  const entregados = orders.filter((o) => o.status === 'entregado')
  const gastado = entregados.reduce((a, o) => a + o.total, 0)
  async function repetir(o: Order) {
    if (!cierre.abierto) return toast(mensajeCerrado(cierre.horaCierre), 'error')
    const ds = await Promise.all(o.items.map((i) => api.getDish(i.dish_id).catch(() => null)))
    let n = 0
    o.items.forEach((i, k) => { const d = ds[k]; if (d && d.available > 0) { cart.add(d.id, d.mamita_id, Math.min(i.qty, d.available), i.extras.map((x) => x.id).filter((x) => d.extras.some((e) => e.id === x))); n++ } })
    if (!n) return toast('Esos platos no están en el menú de hoy', 'info')
    toast(n === o.items.length ? '¡Listo! Lo pusimos en tu carrito' : 'Agregamos los platos que hay hoy', 'ok')
    nav('/comensal/carrito')
  }
  return (
    <section aria-label="Historial de pedidos" data-testid="historial">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-gris"><ReceiptText size={15} /> HISTORIAL DE PEDIDOS</h2>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        {[[String(orders.length), 'pedidos'], [String(entregados.length), 'entregados'], [soles(gastado), 'en almuercitos']].map(([v, l]) => (
          <div key={l} className="rounded-2xl border border-borde bg-white px-2 py-2.5"><div className="text-[17px] font-extrabold text-cafe">{v}</div><div className="text-[11px] text-gris">{l}</div></div>
        ))}
      </div>
      <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto" role="tablist" aria-label="Filtrar historial">
        {([['todos', 'Todos'], ['entregado', 'Entregados'], ['cancelado', 'Cancelados'], ['mes', 'Este mes']] as [FiltroHist, string][]).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={f === k} onClick={() => { setF(k); setCuantos(12) }}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold ${f === k ? 'border-guinda bg-guinda text-white' : 'border-borde bg-white text-cafe'}`}>{t}</button>
        ))}
      </div>
      {lista.length === 0 ? <p className="rounded-2xl bg-crema-200 p-4 text-center text-sm text-gris">No hay pedidos con este filtro.</p> : (
        <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
          {lista.slice(0, cuantos).map((o) => (
            <div key={o.id} className="relative">
              <OrderRow o={o} conBorrar />
              <button onClick={() => setQuitar(o)} aria-label={`Eliminar ${o.code} de mi historial`} data-testid="eliminar-historial"
                className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-gris shadow-sm hover:text-[#a32020]"><Trash2 size={15} /></button>
              {o.status === 'entregado' && (
                <button onClick={() => repetir(o)} disabled={!cierre.abierto}
                  className="-mt-2 ml-auto flex items-center gap-1.5 rounded-b-2xl bg-guinda-50 px-4 pb-2 pt-3 text-xs font-bold text-guinda disabled:text-gris">
                  {cierre.abierto ? <><RotateCcw size={13} /> Volver a pedir</> : <><Lock size={13} /> Volver a pedir mañana</>}
                </button>
              )}
              <BotonReportar o={o} reclamo={reclamos.find((r) => r.order_id === o.id)} />
            </div>
          ))}
          {lista.length > cuantos && <Button variant="secondary" onClick={() => setCuantos(cuantos + 12)}>Ver {Math.min(12, lista.length - cuantos)} pedidos más</Button>}
        </div>
      )}
      <Sheet open={!!quitar} onClose={() => setQuitar(null)} title="¿Quitar este pedido de tu historial?">
        <p className="text-sm text-gris">El pedido <b>{quitar?.code}</b> ya terminó. Dejarás de verlo en tu lista; tus monedas y calificaciones se mantienen.</p>
        <div className="mt-5 space-y-2">
          <Button variant="danger" onClick={async () => { const q = quitar!; setQuitar(null); try { await api.ocultarPedido(q.id); setOcultos((x) => [...x, q.id]); toast('Lo quitamos de tu historial', 'info') } catch (e) { toast(mensajeError(e), 'error') } }}>Sí, quitarlo</Button>
          <Button variant="tertiary" onClick={() => setQuitar(null)}>Dejarlo</Button>
        </div>
      </Sheet>
    </section>
  )
}

/** Lo mejor de MAMAYS: mamitas con más ollitas y platitos con más tenedores */
export function MejorCalificados() {
  const [ms, setMs] = useState<MamitaPublic[] | null>(null)
  const [ds, setDs] = useState<DishView[]>([])
  useEffect(() => {
    api.listMamitas().then(setMs).catch(() => setMs([]))
    api.listDishes().then(setDs).catch(() => {})
  }, [])
  const topM = useMemo(() => (ms ?? []).filter((m) => m.rating != null && m.rating_count >= 1).sort((a, b) => b.rating! - a.rating! || b.rating_count - a.rating_count).slice(0, 5), [ms])
  const topD = useMemo(() => ds.filter((d) => d.rating != null).sort((a, b) => b.rating! - a.rating! || b.review_count - a.review_count).slice(0, 6), [ds])
  if (!ms) return null
  return (
    <>
      <section className="mt-6" data-testid="top-mamitas">
        <h3 className="flex items-center gap-2 font-serif text-xl font-bold"><ChefHat size={20} className="text-guinda" /> Mamitas mejor calificadas</h3>
        <p className="text-xs text-gris">Las cocinas con más ollitas de Puno</p>
        <ol className="mt-3 space-y-2">
          {topM.map((m, i) => (
            <li key={m.id}><Link to={`/comensal/mamita/${m.id}`} className="flex items-center gap-3 rounded-2xl border border-borde bg-white p-2.5">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-extrabold ${i === 0 ? 'bg-[#F2B544] text-white' : 'bg-crema-200 text-cafe'}`}>{i === 0 ? <Trophy size={14} /> : i + 1}</span>
              <Avatar name={m.full_name} url={m.avatar_url} size={40} />
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{m.full_name}</b><Ollitas value={m.rating} count={m.rating_count} size={13} /></span>
              <ChevronRight size={16} className="text-gris" />
            </Link></li>
          ))}
          {topM.length === 0 && <li className="text-sm text-gris">Aún no hay calificaciones.</li>}
        </ol>
      </section>
      <section className="mt-6" data-testid="top-platos">
        <h3 className="flex items-center gap-2 font-serif text-xl font-bold"><CookingPot size={20} className="text-guinda" /> Platitos mejor calificados</h3>
        <div className="no-scrollbar -mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-1">
          {topD.map((d) => (
            <Link key={d.id} to={`/comensal/plato/${d.id}`} className="w-40 shrink-0 overflow-hidden rounded-2xl border border-borde bg-white">
              <DishPhoto src={d.photos[0]} alt={d.name} className="aspect-[4/3] w-full object-cover" />
              <div className="p-2.5"><b className="line-clamp-2 text-[13px] leading-tight">{d.name}</b>
                <div className="mt-1"><Tenedores value={d.rating} size={12} /></div>
                <div className="mt-0.5 truncate text-[11px] text-gris">{d.mamita_name} · <b className="text-guinda">{soles(d.price)}</b></div></div>
            </Link>
          ))}
          {topD.length === 0 && <p className="text-sm text-gris">Aún no hay platos calificados.</p>}
        </div>
      </section>
    </>
  )
}

/** La reputación del comensal: tenedores que le dieron las mamitas */
function MiReputacion({ id }: { id: string }) {
  const [r, setR] = useState<Reputacion | null | undefined>(undefined)
  useEffect(() => { api.reputacion([id]).then((x) => setR(x[id] ?? null)).catch(() => setR(null)) }, [id])
  if (r === undefined) return null
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-borde bg-white p-3.5" data-testid="mi-reputacion">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-crema-200 text-cafe"><UtensilsCrossed size={21} /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-bold text-gris">Tu reputación como comensal</div>
        {r ? <><Tenedores value={r.promedio} count={r.total} etiqueta size={16} /><p className="text-[11.5px] text-gris">Tenedores que te dieron las mamitas por puntualidad y buen trato.</p></>
          : <p className="text-sm text-cafe">Aún sin tenedores. Las mamitas te califican después de entregarte un pedido.</p>}
      </div>
    </div>
  )
}


function OrderRow({ o, highlight, conBorrar }: { o: Order; highlight?: boolean; /** deja lugar al botón de borrar (arriba a la derecha) */ conBorrar?: boolean }) {
  return (
    <Link to={`/comensal/pedidos/${o.id}`} className={`block rounded-[20px] border p-4 ${highlight ? 'border-guinda/40 bg-white shadow-[0_8px_24px_-14px_rgb(216_0_98/0.6)]' : 'border-borde bg-white'}`}>
      <div className={`flex items-center justify-between gap-2 ${conBorrar ? 'pr-9' : ''}`}>
        <span className="font-mono text-xs font-bold text-gris">{o.code}</span>
        <StatusBadge s={o.status} />
      </div>
      <div className="mt-2 font-bold">{o.items.map((i) => `${i.qty} × ${i.dish_name}`).join(', ')}</div>
      <div className="mt-0.5 text-xs text-gris">{o.mamita_name} · {fechaHora(o.created_at)}</div>
      {o.status === 'entregado' && o.repartidor_nombre && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-cafe" data-testid="entregado-por">🛵 Entregado por {o.repartidor_nombre}{o.entrega_mamita_at ? ' · confirmado por la mamita' : ''} <ChipConfirmaciones o={o} /></div>}
      <AvisoSalida o={o} compacto />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-sm font-semibold">{highlight ? STATUS_LABEL[o.status] : soles(o.total)}</span>
        <ChevronRight size={18} className="text-gris" />
      </div>
    </Link>
  )
}

/* ===================== DETALLE / SEGUIMIENTO ===================== */
export function OrderDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const [o, setO] = useState<Order | null | undefined>(undefined)
  const [stars, setStars] = useState(0)
  const [review, setReview] = useState('')
  const [dishRates, setDishRates] = useState<Record<string, { rating: number; body: string }>>({})
  const [busy, setBusy] = useState(false)
  const [askCancel, setAskCancel] = useState(false)
  const { profile } = useAuth()
  const load = useCallback(() => api.getOrder(id!).then(setO).catch(() => setO(null)), [id])
  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t) }, [load])
  useEffect(() => api.suscribirCambios(() => { void load() }), [load])
  // antes de que acepte: zona aproximada de la mamita para estimar la distancia
  const [mamitaPos, setMamitaPos] = useState<LatLng | null>(null)
  const mamitaId = o?.mamita_id
  useEffect(() => {
    if (!mamitaId) return
    api.getMamita(mamitaId).then((m) => m && m.lat != null && m.lng != null && setMamitaPos({ lat: m.lat, lng: m.lng })).catch(() => {})
  }, [mamitaId])
  // v7.1 · la calificación que dejé, con su estado de aprobación
  const [miCal, setMiCal] = useState<Review | null>(null)
  const calificado = !!o?.rating
  useEffect(() => { if (calificado && id) api.miCalificacion(id).then(setMiCal).catch(() => {}) }, [calificado, id, o?.rating])

  if (o === undefined) return <Screen><Loading /></Screen>
  if (!o) return <Screen><EmptyState icon={<ReceiptText />} title="Pedido no encontrado" text="" /></Screen>
  const zc = profile?.zone ? ZONA_COORDS[profile.zone] : undefined
  const zonaMia: LatLng | null = zc ? { lat: zc[0], lng: zc[1] } : null

  async function cancel() {
    setAskCancel(false)
    try { await api.setOrderStatus(o!.id, 'cancelado'); toast('Pedido cancelado', 'info'); load() } catch (e) { toast(mensajeError(e), 'error') }
  }
  const platos = [...new Map(o.items.filter((i) => i.dish_id).map((i) => [i.dish_id, i])).values()]
  async function rate() {
    if (!stars) return toast('Califica a la mamita (de 1 a 5 ollitas)', 'error')
    const faltan = platos.filter((p) => !dishRates[p.dish_id]?.rating)
    if (faltan.length) return toast(`Califica también: ${faltan.map((p) => p.dish_name).join(', ')}`, 'error')
    setBusy(true)
    try {
      await api.submitReviews(o!.id, {
        mamita: { rating: stars, body: review },
        dishes: platos.map((p) => ({ dish_id: p.dish_id, rating: dishRates[p.dish_id].rating, body: dishRates[p.dish_id].body ?? '' })),
      })
      toast('¡Gracias! Tu comentario quedó pendiente de aprobación ⏳'); load()
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  return (
    <Screen>
      <div className="hero-coral -mx-5 -mt-5 mb-4 rounded-b-[30px] px-5 pb-6 pt-4 text-white">
        <AdornosColgantes />
        <div className="relative z-[1]">
          <Link to="/comensal/pedidos" className="inline-flex items-center gap-1 text-[13px] font-bold text-white/90"><ChevronRight size={16} className="rotate-180" /> Mis pedidos</Link>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">Tu pedido</p>
            <StatusBadge s={o.status} />
          </div>
          <h1 className="mt-1 font-mono text-[26px] font-bold">{o.code}</h1>
          <p className="text-[13.5px] text-white/90">{o.mamita_name} · {fechaHora(o.created_at)}</p>
        </div>
      </div>
      <PasosPedido o={o} />

      {o.status === 'reservado' && (
        <div className="mt-4 rounded-2xl bg-[#fff4ea] p-4 text-sm text-[#9a4b0f]">
          {o.payment_method === 'yape_manual' ? 'Falta adjuntar tu constancia de Yape.' : o.payment_method === 'plin_manual' ? 'Falta adjuntar tu constancia de Plin.' : 'Falta completar el pago de tu pedido.'}
          <Button className="mt-3" onClick={() => nav(`/comensal/pago/${o.id}`)}>{o.payment_method === 'yape_manual' || o.payment_method === 'plin_manual' ? 'Adjuntar constancia' : 'Completar pago'}</Button>
        </div>
      )}

      <AvisoSalida o={o} />
      {/* v7.0 · repartidor aliado: mismo estado y ruta que ven la mamá y el repartidor */}
      {o.mode === 'delivery' && o.delivery_aliado && (o.status === 'listo' || (o.status === 'en_camino' && o.repartidor_id)) && <SeguimientoReparto o={o} cocina={mamitaPos} />}
      {/* v7.1 · «Ya me entregaron el pedido» y las tres confirmaciones de la entrega */}
      <ConfirmarRecibido o={o} onListo={load} />
      <EntregaConfirmada o={o} rol="comensal" />
      {/* v7.0 · comer en casa: «Listo, te esperamos» con «Cómo llegar» (la dirección exacta solo con pedido pagado y aceptado) */}
      {o.mode === 'en_casa' && o.status === 'listo' && (
        <div className="mt-4 rounded-[22px] bg-[#E6F7EE] p-4 text-center" data-testid="listo-te-esperamos">
          <p className="font-serif text-[22px] font-extrabold text-[#1d6b41]">🍽️ ¡Listo, te esperamos!</p>
          <p className="text-[14px] text-cafe">{o.mamita_name} ya tiene tu mesa servida{o.pickup_address ? ` en ${o.pickup_address}` : ''}.</p>
          <a href={enlaceMaps(o.pickup_lat != null && o.pickup_lng != null ? { lat: o.pickup_lat, lng: o.pickup_lng } : null, null, o.pickup_address || o.mamita_name + ', Puno')} target="_blank" rel="noreferrer"
            className="mt-3 flex min-h-[54px] items-center justify-center gap-2 rounded-[18px] bg-[#1A73E8] text-[17px] font-extrabold text-white" data-testid="como-llegar">📍 Cómo llegar</a>
        </div>
      )}
      {o.mode === 'delivery' && ACTIVE_STATUSES.includes(o.status) && o.status !== 'reservado' && !(o.repartidor_id && o.status === 'en_camino') && (
        <SeguimientoDelivery o={o} cocina={mamitaPos}
          destino={o.delivery_lat != null && o.delivery_lng != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : zonaMia}
          destinoAprox={o.delivery_lat == null} />
      )}
      <RegistroAvisos o={o} />
      <Card className="mt-5"><OrderTimeline order={o} /></Card>

      {o.mode !== 'delivery' && ACTIVE_STATUSES.includes(o.status) && (
        o.pickup_lat != null && o.pickup_lng != null ? (
          <RouteCard className="mt-4" title={o.mode === 'en_casa' ? 'Cómo llegar al hogar de la mamita' : 'Cómo llegar a recoger tu pedido'}
            to={{ lat: o.pickup_lat, lng: o.pickup_lng }} toLabel={`Cocina de ${o.mamita_name}`} googleDest={o.pickup_address} />
        ) : o.pickup_address ? (
          <RouteCard className="mt-4" title="Cómo llegar" to={null} toLabel={o.mamita_name} googleDest={o.pickup_address} />
        ) : mamitaPos ? (
          <RouteCard className="mt-4" title={`¿A cuánto está ${o.mamita_name}?`} to={mamitaPos} toLabel={`Zona de ${o.mamita_name}`} approx />
        ) : null
      )}

      {/* v7.1 · el delivery se le paga directo al repartidor y se le envía la constancia */}
      {deliveryDirecto(o) && <EnviarPagoDelivery o={o} onListo={load} />}
      <Card className="mt-4">
        <OrderItems o={o} />
        <div className="mt-3"><OrderTotals o={o} /></div>
        <div className="mt-3 space-y-1.5 text-sm text-cafe">
          {o.mode === 'delivery' ? (
            <div className="flex gap-2"><Truck size={16} className="mt-0.5 shrink-0 text-guinda" /> Delivery a {o.delivery_address}</div>
          ) : (
            <div className="flex gap-2">{o.mode === 'en_casa' ? <DoorOpen size={16} className="mt-0.5 shrink-0 text-guinda" /> : <Store size={16} className="mt-0.5 shrink-0 text-guinda" />}
              <span>
                {o.mode === 'en_casa' ? `Comer en casa de mamita · ${o.guests} ${o.guests === 1 ? 'persona' : 'personas'}` : 'Recojo'}
                {o.pickup_address ? <> en <b>{o.pickup_address}</b></> : ' · la dirección aparece cuando la mamita acepte'}
                {o.mode === 'en_casa' && o.terms_accepted_at && <span className="block text-xs text-ok">✓ Aceptaste los términos de seguridad y convivencia</span>}
              </span>
            </div>
          )}

          {o.receiver_name && o.receiver_name !== o.comensal_name && (
            <div className="flex gap-2"><Users size={16} className="mt-0.5 shrink-0 text-guinda" /> Lo recibe {o.receiver_name} · {o.receiver_phone}</div>
          )}
          <div className="flex gap-2"><Phone size={16} className="mt-0.5 shrink-0 text-guinda" />
            <span>Pago: {PAYMENT_LABEL[o.payment_method]}{o.paid_at && <b className="text-ok"> · aprobado ✓</b>}{o.payment_id && <span className="block text-xs text-gris">Op. {o.payment_id}</span>}</span>
          </div>
        </div>
      </Card>

      {['reservado', 'enviado', 'aceptado'].includes(o.status) && (
        <div className="mt-4">
          <Button variant="danger" onClick={() => setAskCancel(true)} data-testid="cancelar-pedido">Cancelar pedido</Button>
          <p className="mt-1.5 text-center text-[12px] text-gris">Puedes cancelarlo mientras la mamita aún no empieza a cocinarlo.</p>
        </div>
      )}

      {o.status === 'entregado' && (
        <Card tone="crema" className="mt-4">
          {o.rating ? (
            <div className="text-sm" data-testid="mi-calificacion">
              <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[15px]">Tu calificación</b><ChipModeracion estado={miCal?.moderacion} /></div>
              <div className="mt-1.5"><Estrellas value={o.rating} size={22} /></div>
              {o.review && <p className="mt-1.5 rounded-2xl bg-white px-3 py-2 text-[14px] text-cafe" data-testid="mi-comentario">“{o.review}”</p>}
              <p className="mt-2 text-[12.5px] text-gris">{miCal?.moderacion === 'pendiente' ? 'La administradora de MAMAYS revisará tu comentario antes de publicarlo.'
                : miCal?.moderacion === 'rechazado' ? `No se publicó: ${miCal.motivo_rechazo}` : 'Tu comentario ya se ve en MAMAYS. ¡Gracias por compartir tu experiencia!'}</p>
            </div>
          ) : (
            <div data-testid="calificar-pedido">
              <div className="font-serif text-xl font-bold">¿Qué tal estuvo tu pedido?</div>
              <p className="text-xs text-gris">Tu opinión ayuda a otros comensales, a la mamita y a mejorar MAMAYS.</p>
              <div className="mt-3 rounded-2xl bg-white p-3">
                <div className="text-sm font-bold">🍲 Califica tu pedido · {o.mamita_name}</div>
                <p className="text-[11px] text-gris">Sabor, atención, puntualidad y trato</p>
                <div className="mt-1"><EstrellasInput value={stars} onChange={setStars} label="Calificación del pedido de 1 a 5 ollitas" /></div>
                <label className="mt-2 block text-[13px] font-bold" htmlFor="comentario-pedido">Cuéntanos tu experiencia</label>
                <textarea id="comentario-pedido" className="field-input mt-1 min-h-20 text-sm" placeholder="Escribe un comentario sobre tu experiencia (opcional)" value={review} onChange={(e) => setReview(e.target.value)} maxLength={400} data-testid="comentario-pedido" />
              </div>
              {platos.map((p) => (
                <div key={p.dish_id} className="mt-3 rounded-2xl bg-white p-3">
                  <div className="flex items-center gap-2">
                    <DishPhoto src={p.photo} alt={p.dish_name} className="h-9 w-9 rounded-lg object-cover" />
                    <div className="text-sm font-bold">{p.dish_name}</div>
                  </div>
                  <p className="mt-1 text-[11px] text-gris">Sabor, porción, presentación</p>
                  <div className="mt-1"><StarsInput tipo="tenedor" value={dishRates[p.dish_id]?.rating ?? 0} label={`Calificación de ${p.dish_name}`}
                    onChange={(n) => setDishRates((x) => ({ ...x, [p.dish_id]: { rating: n, body: x[p.dish_id]?.body ?? '' } }))} /></div>
                  <textarea className="field-input mt-2 min-h-14 text-sm" placeholder="Comentario del plato (opcional, será público)" maxLength={500}
                    value={dishRates[p.dish_id]?.body ?? ''} onChange={(e) => setDishRates((x) => ({ ...x, [p.dish_id]: { rating: x[p.dish_id]?.rating ?? 0, body: e.target.value } }))} />
                </div>
              ))}
              <Button className="mt-3" onClick={rate} loading={busy} data-testid="enviar-calificacion">Enviar calificación</Button>
            </div>
          )}
        </Card>
      )}
      <Sheet open={askCancel} onClose={() => setAskCancel(false)} title="¿Cancelar este pedido?">
        <p className="text-sm text-gris">{o.status === 'aceptado' ? 'La mamita ya lo aceptó, pero aún no lo empieza a cocinar. Le avisaremos para que no lo prepare.' : 'Le avisaremos a la mamita para que no lo prepare.'} Si ya le pagaste, ella te devolverá el pago; si no, escríbele con confianza desde el chat 💬</p>
        <div className="mt-5 space-y-2">
          <Button variant="danger" onClick={cancel}>Sí, cancelar pedido</Button>
          <Button variant="tertiary" onClick={() => setAskCancel(false)}>Mantener pedido</Button>
        </div>
      </Sheet>
    </Screen>
  )
}


/* ===================== MI PERFIL (COMENSAL) ===================== */
export function ComensalProfile() {
  const { profile, setProfile, signOut } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [f, setF] = useState(() => ({ ...profile!, allergies: profile!.allergies.length ? profile!.allergies : ['Ninguna'] }))
  const [busy, setBusy] = useState(false)
  const [credits, setCredits] = useState(false)
  const [tab, setTab] = useState<'resumen' | 'datos'>('resumen')
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const irA = (id: string) => { setTab('datos'); setTimeout(() => document.getElementById(`perfil-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80) }
  // v7.4 · desde el menú ☰: /comensal/perfil?ir=datos | preferencias | alergias | direccion
  const [params, setParams] = useSearchParams()
  const ir = params.get('ir')
  useEffect(() => {
    if (!ir) return
    if (ir === 'datos') { setTab('datos'); window.scrollTo({ top: 0 }) } else irA(ir)
    setParams({}, { replace: true })
  }, [ir]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!celularValido(f.phone)) return toast('Celular no válido', 'error')
    setBusy(true)
    try {
      const p = await api.updateProfile({ ...f, phone: f.phone.replace(/\D/g, ''), allergies: f.allergies.filter((a) => a !== 'Ninguna') })
      setProfile(p); toast('Perfil actualizado')
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  return (
    <Screen>
      <div className="hero-coral -mx-5 -mt-5 mb-4 rounded-b-[30px] px-5 pb-6 pt-5 text-white">
        <AdornosColgantes />
        <div className="relative z-[1] flex items-center gap-4">
          <div className="rounded-full ring-4 ring-white/40"><Avatar name={f.full_name} url={f.avatar_url} size={72} /></div>
          <div className="min-w-0"><div className="text-[12px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">Mi perfil</div>
            <h1 className="font-serif text-[25px] font-extrabold leading-tight">¡Hola, {profile!.full_name.split(' ')[0]}! 👋</h1>
            <p className="truncate text-[13.5px] text-white/90">Qué bueno verte por aquí ❤️</p></div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2.5 lg:hidden" data-testid="menu-perfil">
        {([['🧾', 'Mis pedidos', () => nav('/comensal/pedidos')], ['❤️', 'Mis favoritos', () => nav('/comensal/favoritos')], ['🪙', 'Mis monedas', () => nav('/comensal/monedas')],
          ['👤', 'Mis datos', () => setTab('datos')], ['🍲', 'Mis preferencias', () => irA('preferencias')], ['🛡️', 'Mis alergias', () => irA('alergias')]] as const).map(([e, l, go]) => (
          <button key={l} onClick={go} className="tarjeta flex flex-col items-center gap-1.5 px-1 py-3.5 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-guinda-50 text-[25px]" aria-hidden>{e}</span>
            <span className="text-[12.5px] font-extrabold leading-tight text-tinta">{l}</span>
          </button>
        ))}
      </div>
      <Link to="/comensal/mensajes" className="tarjeta mt-2.5 flex items-center gap-3 p-3 lg:hidden">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-[22px]" aria-hidden>💬</span>
        <span className="flex-1"><b className="block text-[14.5px] text-tinta">Mis mensajes</b><span className="text-[12px] text-gris">Tus charlas con las mamitas</span></span>
        <ChevronRight size={18} className="text-gris" />
      </Link>
      <Link to="/comensal/eventos" className="tarjeta mt-2.5 flex items-center gap-3 p-3 lg:hidden">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-[22px]" aria-hidden>🎉</span>
        <span className="flex-1"><b className="block text-[14.5px] text-tinta">Mis eventos</b><span className="text-[12px] text-gris">Cumpleaños, reuniones y graduaciones</span></span>
        <ChevronRight size={18} className="text-gris" />
      </Link>
      <div className="tarjeta mb-5 mt-2.5 flex items-center gap-3 p-3" data-testid="tarjeta-direccion">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-[22px]" aria-hidden>📍</span>
        <span className="min-w-0 flex-1"><b className="block text-[14.5px] text-tinta">Dirección de entrega</b><span className="block truncate text-[12.5px] text-gris">{profile!.address || 'Aún no la agregas'}{profile!.zone ? ` · ${profile!.zone}` : ''}</span></span>
        <button onClick={() => irA('direccion')} className="rounded-full bg-guinda-50 px-3.5 py-2 text-[13px] font-extrabold text-guinda">Editar</button>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-white p-1 sombra-suave" role="tablist">
        {([['resumen', 'Sobre mí'], ['datos', 'Mis datos']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full py-2.5 text-sm font-extrabold transition ${tab === k ? 'bg-guinda text-white' : 'text-gris'}`}>{l}</button>
        ))}
      </div>
      {tab === 'resumen' ? <><PerfilResumen profile={profile!} /><MiReputacion id={profile!.id} />
        <Link to="/comensal/ayuda" className="tarjeta mt-4 flex min-h-[68px] items-center gap-3 p-4" data-testid="ir-ayuda-soporte">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-[22px]">🛟</span>
          <span className="flex-1"><span className="block text-[17px] font-extrabold text-tinta">Ayuda y soporte</span><span className="text-[13px] text-gris">📄 Política de atención de reclamos</span></span>
          <ChevronRight size={20} className="text-gris" />
        </Link></> : (
      <div className="space-y-4">
        <Field label="Foto de perfil" optional><ImagePicker images={f.avatar_url ? [f.avatar_url] : []} onChange={(v) => set('avatar_url', v[0] ?? '')} max={1} kind="avatar" label="Subir foto" /></Field>
        <Field label="Nombres y apellidos"><input className="field-input" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Celular"><input className="field-input" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Zona"><select className="field-input" value={f.zone} onChange={(e) => set('zone', e.target.value)}>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></Field>
        </div>
        <div id="perfil-direccion"><Field label="Dirección de entrega"><input className="field-input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field></div>
        <fieldset id="perfil-alergias" className="tarjeta p-4">
          <legend className="sr-only">Alergias e intolerancias</legend>
          <p className="mb-3 font-serif text-[19px] font-bold text-tinta">Mis alergias</p>
          <CheckGrid options={ALERGENOS} value={f.allergies} onChange={(v) => set('allergies', v)} noneLabel="Ninguna" />
          <p className="mt-2 text-xs text-gris">Usamos esto para avisarte y ocultar platos que no son para ti.</p>
        </fieldset>
        <Field label="Otras alergias" optional><input className="field-input" value={f.other_allergies} onChange={(e) => set('other_allergies', e.target.value)} /></Field>
        <div id="perfil-preferencias" />
        <Field label="Preferencias de comida" optional><textarea className="field-input min-h-20" value={f.preferences} onChange={(e) => set('preferences', e.target.value)} /></Field>
        <Field label="Alimentos que deseas evitar" optional><textarea className="field-input min-h-20" value={f.avoid_foods} onChange={(e) => set('avoid_foods', e.target.value)} /></Field>
        <Button onClick={save} loading={busy}>Guardar cambios</Button>
        <Button variant="tertiary" onClick={async () => { await signOut(); nav('/') }}>Cerrar sesión</Button>
        <p className="flex items-center justify-center gap-1 text-center text-xs text-gris"><MapPin size={12} /> MAMAYS · Puno, Perú · {api.mode === 'demo' ? 'modo demo' : 'conectado'}</p>
        {api.mode === 'demo' && (
          <button onClick={() => setCredits(true)} className="mx-auto block text-xs font-semibold text-guinda underline">Créditos de las fotos de ejemplo</button>
        )}
        <Sheet open={credits} onClose={() => setCredits(false)} title="Créditos de fotos">
          <p className="text-sm text-gris">Las fotos de los platos de ejemplo son de <b>Wikimedia Commons</b>, con licencias libres (CC BY / CC BY-SA). Toca cada una para ver su autor y licencia. En la app real, cada mamita sube las fotos de sus propios platos.</p>
          <ul className="mt-3 divide-y divide-borde text-sm">
            {CREDITS.map((c) => (
              <li key={c.file} className="py-2"><a href={photoPage(c)} target="_blank" rel="noreferrer" className="font-semibold text-guinda underline">{c.title}</a><span className="block text-xs text-gris">{c.file}</span></li>
            ))}
          </ul>
        </Sheet>
      </div>
      )}
    </Screen>
  )
}
