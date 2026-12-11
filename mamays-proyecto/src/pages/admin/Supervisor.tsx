/* =====================================================================
   v6.0 · SUPERVISOR MAMAYS — centro de control de todo el ecosistema
   Inicio · Mamitas · Platitos · Pedidos · Delivery · Pagos · Clientes · Monedas ·
   Reseñas · Banners · Avisos · Reportes · Configuración · Historial
   Móvil: barra inferior + «Más». PC: barra lateral.
   Todo cambio de dinero, pagos o datos sensibles pide confirmación y queda en el historial.
   ===================================================================== */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import { capaBase } from '../../lib/mapaBase'
import 'leaflet/dist/leaflet.css'
import {
  BarChart3, Bell, Bike, ChefHat, Coins, Eye, EyeOff, Flag, History, Home, ImageIcon, LayoutGrid, LogOut, Megaphone,
  MessageSquareHeart, Package, Search, Settings, ShieldCheck, Star, Trash2, UserCheck, UserRound, Users, Wallet, X,
  TriangleAlert,
} from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import type {
  AccionAdmin, AdminDatos, AdminPedido, Banner, DestinoBanner, EstadoCuenta, OrderStatus, PedidoDetalle, PremioAdmin, SupComensal, SupMamita, SupPlato, SupResena, SupervisorDatos, AdminRepartidores, RepartidorAdmin,
  AdminCalificaciones, CalificacionAdmin,
} from '../../lib/types'
import { comisionDe, CATEGORIAS, PAGO_MAMAYS, PUNO_CENTER, STATUS_LABEL, ZONAS, ZONA_COORDS } from '../../lib/constants'
import { ALIADOS, ZONAS as ZONAS_DELIVERY, aliadoPorId, zonaPorId } from '../../lib/delivery'
import { MapaZonas } from '../../components/DeliveryAliados'
import { INGREDIENTES, NUTRIENTES } from '../../lib/ingredientes'
import { fechaHora, primerNombre, soles } from '../../lib/format'
import { Avatar, Button, DishPhoto, ImagePicker, Loading, Sheet } from '../../components/ui'
import { VoucherImage } from '../../components/orders'
import { ReclamosAdmin } from './ReclamosAdmin'
import { ChipModeracion, Estrellas } from '../../components/reviews'
import { MamaysLogo } from '../../components/Brand'
import { Icono, Ollitas } from '../../components/Cocina'
import { useConfirmar } from '../../components/Confirmar'
import { AdminPanel } from './AdminPanel'
import { AdornosColgantes } from '../../components/Navidad'
import { deliveryAparte } from '../../lib/analitica'
import { BannerVista } from '../../components/Banners'

type Sec = 'inicio' | 'mamitas' | 'platitos' | 'pedidos' | 'delivery' | 'repartidores' | 'pagos' | 'clientes' | 'monedas' | 'reclamos' | 'resenas' | 'banners' | 'avisos' | 'reportes' | 'config' | 'historial'
const SECCIONES: { k: Sec; t: string; icon: ReactNode; principal?: boolean }[] = [
  { k: 'inicio', t: 'Inicio', icon: <Home size={20} />, principal: true },
  { k: 'mamitas', t: 'Mamitas', icon: <ChefHat size={20} />, principal: true },
  { k: 'pedidos', t: 'Pedidos', icon: <Package size={20} />, principal: true },
  { k: 'pagos', t: 'Pagos', icon: <Wallet size={20} />, principal: true },
  { k: 'reportes', t: 'Reportes', icon: <BarChart3 size={20} />, principal: true },
  { k: 'platitos', t: 'Platitos', icon: <LayoutGrid size={20} /> },
  { k: 'delivery', t: 'Delivery', icon: <Bike size={20} /> },
  { k: 'repartidores', t: 'Repartidores', icon: <UserCheck size={20} /> },
  { k: 'clientes', t: 'Clientes', icon: <Users size={20} /> },
  { k: 'monedas', t: 'Monedas', icon: <Coins size={20} /> },
  { k: 'reclamos', t: 'Reclamos', icon: <TriangleAlert size={20} /> },
  { k: 'resenas', t: 'Reseñas', icon: <MessageSquareHeart size={20} /> },
  { k: 'banners', t: 'Banners', icon: <ImageIcon size={20} /> },
  { k: 'avisos', t: 'Avisos', icon: <Megaphone size={20} /> },
  { k: 'config', t: 'Configuración', icon: <Settings size={20} /> },
  { k: 'historial', t: 'Historial', icon: <History size={20} /> },
]
const limaDia = (d: string | number | Date) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const hoyLima = () => limaDia(Date.now())
const EN_CURSO: OrderStatus[] = ['aceptado', 'preparando', 'listo', 'en_camino']
const PERDIDOS: OrderStatus[] = ['cancelado', 'rechazado', 'expirado']
const min = (iso: string | null | undefined) => (iso ? (Date.now() - Date.parse(iso)) / 60000 : 0)
const ESTADO_CUENTA: Record<EstadoCuenta, { t: string; c: string }> = {
  activa: { t: '🟢 Activa', c: 'bg-[#e8f5ee] text-[#1d6b41]' },
  en_revision: { t: '🟡 En revisión', c: 'bg-[#FFF6E0] text-[#7a5a10]' },
  observada: { t: '🟠 Con observaciones', c: 'bg-[#FFEBD9] text-[#8a4a10]' },
  en_registro: { t: '⚪ Completando registro', c: 'bg-crema-200 text-gris' },
  suspendida: { t: '🔴 Suspendida', c: 'bg-[#fde8e8] text-[#8f1f1f]' },
}
const ACCIONES: Record<string, string> = {
  aprobar_mamita: '✅ Aprobó a una mamita', aprobar_repartidor: '🛵 Aprobó a un repartidor', pedir_correcciones: '✏️ Pidió correcciones', suspender_cuenta: '⛔ Suspendió una cuenta', reactivar_cuenta: '🟢 Reactivó una cuenta',
  plato_ocultar: '🙈 Ocultó un platito', plato_mostrar: '👀 Mostró un platito', plato_destacar: '⭐ Destacó un platito', plato_quitar_destacado: '☆ Quitó un destacado', plato_eliminar: '🗑️ Eliminó un platito',
  resena_ocultar: '🙈 Ocultó una reseña', resena_mostrar: '👀 Mostró una reseña', resena_descartar: '🏳️ Descartó un reporte', banner_guardar: '📢 Guardó un banner', banner_borrar: '🗑️ Borró un banner',
  premio_guardar: '🎁 Guardó un premio', aviso_enviar: '🔔 Envió un aviso', config: '⚙️ Cambió la configuración', restablecer_clave: '🔑 Restableció una contraseña',
}

/* ------------------------------ piezas de diseño ------------------------------ */
function Tarjeta({ titulo, icon, extra, children, className = '', testid }: { titulo?: ReactNode; icon?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; testid?: string }) {
  return (
    <section className={`rounded-[24px] border border-borde bg-white p-4 shadow-[0_8px_24px_-18px_rgb(216_0_98/0.35)] ${className}`} data-testid={testid}>
      {titulo && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-[15px] font-extrabold">{icon}{titulo}</h2>{extra}</div>}
      {children}
    </section>
  )
}
function Kpi({ emoji, label, valor, nota, onClick, testid, alerta }: { emoji: string; label: string; valor: string; nota?: string; onClick?: () => void; testid?: string; alerta?: boolean }) {
  const C = onClick ? 'button' : 'div'
  return (
    <C onClick={onClick} data-testid={testid} className={`flex flex-col items-start rounded-[22px] border p-3.5 text-left shadow-[0_8px_24px_-18px_rgb(216_0_98/0.35)] ${alerta ? 'border-[#F5C26B] bg-[#FFF6E0]' : 'border-borde bg-white'}`}>
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-guinda-50 text-[22px]" aria-hidden>{emoji}</span>
      <span className="mt-2 text-[12px] font-bold text-gris">{label}</span>
      <span className="font-serif text-[26px] font-bold leading-tight text-tinta">{valor}</span>
      {nota && <span className="text-[11.5px] text-gris">{nota}</span>}
    </C>
  )
}
function Chips<T extends string>({ opciones, valor, onChange, label }: { opciones: { k: T; t: string }[]; valor: T; onChange: (k: T) => void; label: string }) {
  return (
    <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label={label}>
      {opciones.map((o) => (
        <button key={o.k} role="radio" aria-checked={valor === o.k} onClick={() => onChange(o.k)}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-bold ${valor === o.k ? 'border-guinda bg-guinda text-white' : 'border-borde bg-white text-cafe'}`}>{o.t}</button>
      ))}
    </div>
  )
}
function Buscador({ valor, onChange, placeholder }: { valor: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative mb-3 block">
      <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gris" />
      <input className="field-input !rounded-full !pl-11" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  )
}
function BarrasV({ datos, formato, alto = 140, etiqueta }: { datos: { k: string; eje: string; v: number; t: string }[]; formato: (v: number) => string; alto?: number; etiqueta: string }) {
  const max = Math.max(1, ...datos.map((d) => d.v))
  return (
    <div className="flex items-end gap-1.5" style={{ height: alto }} role="img" aria-label={`${etiqueta}: ${datos.map((d) => `${d.t} ${formato(d.v)}`).join(', ')}`}>
      {datos.map((d) => (
        <div key={d.k} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.t}: ${formato(d.v)}`}>
          <span className="text-[10px] font-bold text-gris">{d.v ? formato(d.v) : ''}</span>
          <div className="w-full max-w-[38px] rounded-t-lg bg-guinda transition group-hover:bg-guinda-700" style={{ height: `${(d.v / max) * 75}%`, minHeight: d.v ? 4 : 2, opacity: d.v ? 1 : 0.2 }} />
          <span className="text-[10.5px] text-gris">{d.eje}</span>
        </div>
      ))}
    </div>
  )
}
function BarrasH({ filas, formato }: { filas: { k: string; v: number; color?: string; nota?: string }[]; formato: (v: number) => string }) {
  const max = Math.max(1, ...filas.map((f) => f.v))
  return (
    <ul className="space-y-2">
      {filas.map((f) => (
        <li key={f.k} className="text-[13px]" title={`${f.k}: ${formato(f.v)}`}>
          <div className="flex justify-between"><span className="font-semibold">{f.k}</span><b>{formato(f.v)}</b></div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-guinda-50"><div className="h-full rounded-full" style={{ width: `${(f.v / max) * 100}%`, background: f.color ?? '#D80062' }} /></div>
          {f.nota && <div className="mt-0.5 text-[11.5px] text-gris">{f.nota}</div>}
        </li>
      ))}
    </ul>
  )
}
const Vacio = ({ texto }: { texto: string }) => <p className="rounded-2xl bg-white p-6 text-center text-sm text-gris">{texto}</p>
function Pasos({ s }: { s: OrderStatus }) {
  const pasos: [string, OrderStatus[]][] = [['Confirmado', ['aceptado', 'preparando', 'listo', 'en_camino', 'entregado']], ['En cocina', ['preparando', 'listo', 'en_camino', 'entregado']], ['Listo', ['listo', 'en_camino', 'entregado']], ['En camino', ['en_camino', 'entregado']], ['Entregado', ['entregado']]]
  if (PERDIDOS.includes(s)) return <span className="rounded-full bg-[#fde8e8] px-2.5 py-1 text-[11px] font-bold text-[#8f1f1f]">{STATUS_LABEL[s]}</span>
  if (s === 'reservado' || s === 'enviado') return <span className="rounded-full bg-[#FFF6E0] px-2.5 py-1 text-[11px] font-bold text-[#7a5a10]">{STATUS_LABEL[s]}</span>
  return (
    <ol className="flex items-center gap-1" aria-label={`Estado: ${STATUS_LABEL[s]}`}>
      {pasos.map(([t, ok], i) => (
        <li key={t} className="flex items-center gap-1">
          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ${ok.includes(s) ? 'bg-guinda text-white' : 'bg-crema-200 text-gris'}`}>{t}</span>
          {i < pasos.length - 1 && <span className="text-[10px] text-gris" aria-hidden>→</span>}
        </li>
      ))}
    </ol>
  )
}

/* ------------------------------ mapa de deliverys ------------------------------ */
function MapaDeliverys({ puntos }: { puntos: { id: string; lat: number; lng: number; titulo: string; tipo: 'mamita' | 'cliente'; retraso?: boolean }[] }) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)
  useEffect(() => {
    if (!caja.current || mapa.current) return
    mapa.current = L.map(caja.current, { zoomControl: true, attributionControl: true, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView(PUNO_CENTER as [number, number], 13)
    capaBase(mapa.current, { maxZoom: 19 })
    capa.current = L.layerGroup().addTo(mapa.current)
    return () => { mapa.current?.remove(); mapa.current = null }
  }, [])
  useEffect(() => {
    const g = capa.current; if (!g) return
    g.clearLayers()
    for (const p of puntos) {
      const color = p.tipo === 'mamita' ? '#D80062' : p.retraso ? '#C62828' : '#1F8A5B'
      L.circleMarker([p.lat, p.lng], { radius: p.tipo === 'mamita' ? 9 : 7, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).bindTooltip(p.titulo).addTo(g)
    }
    const ll = puntos.map((p) => [p.lat, p.lng] as [number, number])
    if (ll.length > 1) mapa.current?.fitBounds(L.latLngBounds(ll), { padding: [30, 30], maxZoom: 15, animate: false })
  }, [puntos])
  return <div ref={caja} className="relative isolate z-0 h-72 w-full overflow-hidden rounded-2xl" data-testid="mapa-deliverys" role="img" aria-label={`Mapa con ${puntos.length} puntos de delivery`} />
}

/* =====================================================================
   PANEL
   ===================================================================== */
export function Supervisor() {
  const { profile, signOut } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const sec = (SECCIONES.some((x) => x.k === params.get('s')) ? params.get('s') : 'inicio') as Sec
  const ir = useCallback((s: Sec, extra: Record<string, string> = {}) => { setParams({ s, ...extra }); window.scrollTo(0, 0) }, [setParams])
  const [mas, setMas] = useState(false)
  const [sup, setSup] = useState<SupervisorDatos | null>(null)
  const [datos, setDatos] = useState<AdminDatos | null>(null)
  const [detalle, setDetalle] = useState<Record<string, PedidoDetalle>>({})
  const [confirmacion, confirmar] = useConfirmar()

  const cargar = useCallback(async () => {
    const desde = new Date(Date.now() - 30 * 86400_000).toISOString(), hasta = new Date(Date.now() + 86400_000).toISOString()
    try {
      const [s, d, dd] = await Promise.all([api.adminSupervisor(), api.adminDatos(desde, hasta), api.adminPedidosDetalle(desde, hasta)])
      setSup(s); setDatos(d); setDetalle(Object.fromEntries(dd.map((x) => [x.id, x])))
    } catch (e) { toast(mensajeError(e), 'error') }
  }, [toast])
  useEffect(() => { void cargar(); const id = window.setInterval(() => { void cargar() }, 30000); return () => window.clearInterval(id) }, [cargar])
  /** ejecuta una acción del supervisor, avisa y recarga */
  const hacer = useCallback(async (f: () => Promise<unknown>, ok: string) => {
    try { await f(); toast(ok); await cargar() } catch (e) { toast(mensajeError(e), 'error'); throw e }
  }, [cargar, toast])

  const k = useMemo(() => {
    if (!sup || !datos) return null
    const hoy = hoyLima()
    const ped = datos.pedidos.filter((o) => o.status !== 'expirado')
    const deHoy = ped.filter((o) => limaDia(o.created_at) === hoy && o.status !== 'reservado')
    const vivosHoy = deHoy.filter((o) => !PERDIDOS.includes(o.status))
    const deliverys = ped.filter((o) => o.mode === 'delivery' && EN_CURSO.includes(o.status))
    const retrasados = ped.filter((o) => (o.status === 'en_camino' && min(detalle[o.id]?.aviso_salida_at) > 60) || (o.status === 'enviado' && min(o.created_at) > 20))
    const porVerificar = ped.filter((o) => o.status === 'enviado' && ['yape_manual', 'plin_manual'].includes(o.payment_method))
    const incidencias = ped.filter((o) => limaDia(o.created_at) === hoy && (o.status === 'rechazado' || (o.status === 'cancelado' && (detalle[o.id]?.history ?? []).some((h) => h.status === 'aceptado'))))
    const pendientesMamitas = sup.mamitas.filter((m) => m.estado_cuenta === 'en_revision')
    const reportadas = sup.resenas.filter((r) => r.reportada)
    return {
      ped, deHoy, vivosHoy, deliverys, retrasados, porVerificar, incidencias, pendientesMamitas, reportadas,
      ventasHoy: vivosHoy.reduce((a, o) => a + o.total, 0),
      comisionHoy: deHoy.filter((o) => o.status === 'entregado').reduce((a, o) => a + o.comision, 0),
      mamitasActivas: sup.mamitas.filter((m) => m.estado_cuenta === 'activa').length,
      pendientes: pendientesMamitas.length + reportadas.length + porVerificar.length + incidencias.length + new Set(retrasados.map((o) => o.id)).size,
    }
  }, [sup, datos, detalle])

  const titulo = SECCIONES.find((x) => x.k === sec)!
  return (
    <div className="supervisor-ancho min-h-dvh bg-crema lg:pl-64" data-testid="supervisor">
      {/* barra lateral (PC) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto bg-white px-3 py-5 shadow-[4px_0_24px_-16px_rgb(0_0_0/0.25)] lg:flex">
        <div className="px-3 pb-5"><MamaysLogo color="#D80062" tagline={false} /><p className="mt-1 text-[12px] font-bold text-gris">Panel de administración</p></div>
        <nav aria-label="Secciones del supervisor" className="space-y-0.5">
          {SECCIONES.map((x) => (
            <button key={x.k} onClick={() => ir(x.k)} aria-current={sec === x.k ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] font-bold ${sec === x.k ? 'bg-guinda text-white' : 'text-cafe hover:bg-guinda-50'}`}>
              {x.icon}{x.t}
              {x.k === 'mamitas' && k && k.pendientesMamitas.length > 0 && <span className="ml-auto rounded-full bg-[#F5C26B] px-2 text-[11px] text-tinta">{k.pendientesMamitas.length}</span>}
            </button>
          ))}
        </nav>
        <button onClick={async () => { await signOut(); nav('/') }} className="mt-auto flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] font-bold text-gris"><LogOut size={20} /> Salir</button>
      </aside>

      {/* cabecera */}
      <header className="sticky top-0 z-20 bg-white/95 px-4 py-3 backdrop-blur safe-top lg:px-8">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="w-24 lg:hidden"><MamaysLogo color="#D80062" tagline={false} /></div>
          <span className="hidden rounded-full bg-guinda-50 px-3 py-1 text-[12px] font-extrabold text-guinda sm:inline lg:hidden">Supervisor</span>
          <h1 className="hidden font-serif text-[22px] font-bold lg:block">{titulo.t}</h1>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => ir('inicio')} className="relative grid h-10 w-10 place-items-center rounded-full bg-guinda-50 text-guinda" aria-label={`Pendientes: ${k?.pendientes ?? 0}`}>
              <Bell size={19} />{!!k?.pendientes && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-guinda px-1 text-[10px] font-extrabold text-white">{k.pendientes}</span>}
            </button>
            <button onClick={async () => { await signOut(); nav('/') }} className="grid h-10 w-10 place-items-center rounded-full text-gris lg:hidden" aria-label="Salir"><LogOut size={19} /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-4 lg:px-8 lg:pb-12">
        {!sup || !datos || !k ? <Loading text="Abriendo el panel…" /> : (
          <>
            {sec === 'inicio' && <Inicio nombre={primerNombre(profile?.full_name ?? '')} sup={sup} datos={datos} k={k} ir={ir} />}
            {sec === 'mamitas' && <Mamitas sup={sup} datos={datos} filtroInicial={params.get('f') ?? ''} ir={ir} hacer={hacer} confirmar={confirmar} />}
            {sec === 'platitos' && <Platitos sup={sup} filtroInicial={params.get('f') ?? ''} mamita={params.get('m') ?? ''} hacer={hacer} confirmar={confirmar} />}
            {sec === 'pedidos' && <Pedidos datos={datos} detalle={detalle} filtroInicial={params.get('f') ?? ''} mamita={params.get('m') ?? ''} comensal={params.get('c') ?? ''} quitarFiltro={() => ir('pedidos')} />}
            {sec === 'delivery' && <Delivery sup={sup} k={k} datos={datos} detalle={detalle} />}
            {sec === 'pagos' && <Pagos datos={datos} detalle={detalle} />}
            {sec === 'repartidores' && <Repartidores />}
            {sec === 'clientes' && <Clientes sup={sup} datos={datos} ir={ir} hacer={hacer} confirmar={confirmar} />}
            {sec === 'monedas' && <Monedas sup={sup} hacer={hacer} confirmar={confirmar} />}
            {sec === 'reclamos' && <ReclamosAdmin abrir={params.get('r') ?? undefined} />}
            {sec === 'resenas' && <Resenas sup={sup} filtroInicial={params.get('f') ?? ''} hacer={hacer} />}
            {sec === 'banners' && <Banners sup={sup} ir={ir} hacer={hacer} confirmar={confirmar} />}
            {sec === 'avisos' && <Avisos sup={sup} hacer={hacer} confirmar={confirmar} />}
            {sec === 'reportes' && <Reportes datos={datos} sup={sup} />}
            {sec === 'config' && <Configuracion ir={ir} />}
            {sec === 'historial' && <Historial log={sup.log} />}
          </>
        )}
      </main>

      {/* barra inferior (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-borde bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 backdrop-blur lg:hidden" aria-label="Secciones principales">
        <div className="mx-auto grid max-w-xl grid-cols-6">
          {[...SECCIONES.filter((x) => x.principal), { k: 'mas' as const, t: 'Más', icon: <LayoutGrid size={20} /> }].map((x) => {
            const activo = x.k === 'mas' ? !SECCIONES.find((y) => y.k === sec)?.principal : sec === x.k
            return (
              <button key={x.k} onClick={() => (x.k === 'mas' ? setMas(true) : ir(x.k))} aria-current={activo ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-bold ${activo ? 'text-guinda' : 'text-gris'}`}>
                <span className={`grid h-8 w-12 place-items-center rounded-full ${activo ? 'bg-guinda text-white' : ''}`}>{x.icon}</span>{x.t}
              </button>
            )
          })}
        </div>
      </nav>
      <Sheet open={mas} onClose={() => setMas(false)} title="Más secciones">
        <div className="grid grid-cols-3 gap-2" data-testid="mas-secciones">
          {SECCIONES.filter((x) => !x.principal).map((x) => (
            <button key={x.k} onClick={() => { setMas(false); ir(x.k) }} className="flex flex-col items-center gap-1.5 rounded-2xl border border-borde bg-white p-3 text-[12.5px] font-bold text-cafe">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-guinda">{x.icon}</span>{x.t}
            </button>
          ))}
        </div>
      </Sheet>
      {confirmacion}
    </div>
  )
}

type Confirmar = ReturnType<typeof useConfirmar>[1]
type Hacer = (f: () => Promise<unknown>, ok: string) => Promise<void>
/** indicadores del día que comparten las secciones */
interface K {
  ped: AdminPedido[]; deHoy: AdminPedido[]; vivosHoy: AdminPedido[]; deliverys: AdminPedido[]; retrasados: AdminPedido[]; porVerificar: AdminPedido[]; incidencias: AdminPedido[]
  pendientesMamitas: SupMamita[]; reportadas: SupResena[]; ventasHoy: number; comisionHoy: number; mamitasActivas: number; pendientes: number
}

/* ------------------------------ 1. INICIO ------------------------------ */
function Inicio({ nombre, sup, datos, k, ir }: { nombre: string; sup: SupervisorDatos; datos: AdminDatos; k: K; ir: (s: Sec, e?: Record<string, string>) => void }) {
  const dias = Array.from({ length: 7 }, (_, i) => limaDia(Date.now() - (6 - i) * 86400_000))
  const porDia = dias.map((d) => ({ k: d, eje: new Date(d + 'T12:00').toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', ''), t: new Date(d + 'T12:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'short' }),
    v: datos.pedidos.filter((o) => limaDia(o.created_at) === d && o.status === 'entregado').reduce((a, o) => a + o.total, 0) }))
  const semana = datos.pedidos.filter((o) => Date.now() - Date.parse(o.created_at) < 7 * 86400_000)
  const estados: { k: string; s: OrderStatus[]; color: string }[] = [
    { k: 'Confirmados', s: ['aceptado'], color: '#F27BB0' }, { k: 'En cocina', s: ['preparando'], color: '#E8137A' }, { k: 'En camino', s: ['listo', 'en_camino'], color: '#A8004C' },
    { k: 'Entregados', s: ['entregado'], color: '#1F8A5B' }, { k: 'Cancelados', s: ['cancelado', 'rechazado'], color: '#9E9E9E' },
  ]
  const atencion = [
    { n: k.pendientesMamitas.length, t: k.pendientesMamitas.length === 1 ? 'mamita esperando aprobación' : 'mamitas esperando aprobación', ir: () => ir('mamitas', { f: 'pendientes' }) },
    { n: k.incidencias.length, t: k.incidencias.length === 1 ? 'pedido con incidencia hoy' : 'pedidos con incidencia hoy', ir: () => ir('pedidos', { f: 'incidencias' }) },
    { n: new Set(k.retrasados.map((o) => o.id)).size, t: 'pedidos retrasados', ir: () => ir('delivery') },
    { n: k.porVerificar.length, t: k.porVerificar.length === 1 ? 'pago por verificar' : 'pagos por verificar', ir: () => ir('pagos') },
    { n: k.reportadas.length, t: k.reportadas.length === 1 ? 'reseña reportada' : 'reseñas reportadas', ir: () => ir('resenas', { f: 'reportadas' }) },
  ].filter((x) => x.n > 0)
  return (
    <div className="space-y-4" data-testid="sup-inicio">
      <div className="hero-coral rounded-[28px] p-5 text-white">
        <AdornosColgantes />
        <h2 className="relative z-[1] font-serif text-[28px] font-bold leading-tight">Hola, {nombre ? nombre : 'administradora'} 👋</h2>
        <p className="relative z-[1] mt-1 text-[14.5px] text-white/90">Aquí tienes el resumen de lo que está pasando hoy.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="kpis-hoy">
        <Kpi emoji="👩‍🍳" label="Mamitas activas" valor={String(k.mamitasActivas)} nota={`${sup.mamitas.length} registradas`} onClick={() => ir('mamitas', { f: 'activas' })} />
        <Kpi emoji="🍲" label="Pedidos de hoy" valor={String(k.vivosHoy.length)} nota={`${k.deHoy.length - k.vivosHoy.length} perdidos`} onClick={() => ir('pedidos')} testid="kpi-pedidos" />
        <Kpi emoji="💰" label="Ventas del día" valor={soles(k.ventasHoy)} nota="pedidos confirmados" onClick={() => ir('pagos')} testid="kpi-ventas" />
        <Kpi emoji="🛵" label="Deliverys activos" valor={String(k.deliverys.length)} nota={`${k.deliverys.filter((o) => o.status === 'en_camino').length} en camino`} onClick={() => ir('delivery')} />
        <Kpi emoji="🩷" label="Comisión MAMAYS" valor={soles(k.comisionHoy)} nota="de lo entregado hoy" onClick={() => ir('pagos')} />
        <Kpi emoji="⚠️" label="Pendientes" valor={String(k.pendientes)} nota="requieren tu atención" alerta={k.pendientes > 0} testid="kpi-pendientes" onClick={() => document.getElementById('atencion')?.scrollIntoView({ behavior: 'smooth' })} />
      </div>
      <Tarjeta titulo="🔔 Requiere tu atención" testid="requiere-atencion">
        <div id="atencion" />
        {atencion.length === 0 ? <p className="text-[14px] text-ok">✓ Todo en orden. No hay nada pendiente.</p> : (
          <ul className="space-y-2">
            {atencion.map((a) => (
              <li key={a.t}><button onClick={a.ir} className="flex w-full items-center gap-3 rounded-2xl bg-[#FFF6E0] px-3 py-2.5 text-left text-[14px]">
                <span aria-hidden>🟠</span><b className="text-[16px]">{a.n}</b><span className="flex-1">{a.t}</span><span className="text-[12px] font-bold text-guinda">Revisar →</span>
              </button></li>
            ))}
          </ul>
        )}
      </Tarjeta>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="📈 Ventas de los últimos 7 días" testid="ventas-7-dias">
          <BarrasV datos={porDia} formato={(v) => `S/${Math.round(v)}`} etiqueta="Ventas entregadas por día" />
        </Tarjeta>
        <Tarjeta titulo="📊 Pedidos por estado (7 días)" testid="pedidos-por-estado">
          <BarrasH filas={estados.map((e) => ({ k: e.k, v: semana.filter((o) => e.s.includes(o.status)).length, color: e.color }))} formato={(v) => String(v)} />
        </Tarjeta>
      </div>
    </div>
  )
}

/* ------------------------------ 2. MAMITAS ------------------------------ */
function Fila({ ok, t, v }: { ok: boolean; t: string; v: ReactNode }) {
  return (
    <li className="flex gap-3 border-b border-borde py-2.5 text-[13.5px] last:border-0">
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-extrabold ${ok ? 'bg-[#e8f5ee] text-ok' : 'bg-[#fde8e8] text-[#C62828]'}`}>{ok ? '✓' : '!'}</span>
      <span className="min-w-0 flex-1"><b className="block">{t}</b><span className="break-words text-gris">{v}</span></span>
    </li>
  )
}
const edad = (f: string | null) => { if (!f) return null; const h = hoyLima(); let a = Number(h.slice(0, 4)) - Number(f.slice(0, 4)); if (h.slice(5) < f.slice(5)) a--; return a }
function Mamitas({ sup, datos, filtroInicial, ir, hacer, confirmar }: { sup: SupervisorDatos; datos: AdminDatos; filtroInicial: string; ir: (s: Sec, e?: Record<string, string>) => void; hacer: Hacer; confirmar: Confirmar }) {
  type F = 'todas' | 'activas' | 'pendientes' | 'observadas' | 'suspendidas'
  const [f, setF] = useState<F>((['activas', 'pendientes', 'observadas', 'suspendidas'].includes(filtroInicial) ? filtroInicial : 'todas') as F)
  const [q, setQ] = useState('')
  const [ver, setVer] = useState<{ m: SupMamita; que: 'perfil' | 'menu' | 'desempeno' } | null>(null)
  const [nota, setNota] = useState('')
  const cuenta = (e: EstadoCuenta[]) => sup.mamitas.filter((m) => e.includes(m.estado_cuenta)).length
  const de: Record<F, EstadoCuenta[]> = { todas: ['activa', 'en_revision', 'observada', 'en_registro', 'suspendida'], activas: ['activa'], pendientes: ['en_revision'], observadas: ['observada', 'en_registro'], suspendidas: ['suspendida'] }
  const lista = sup.mamitas.filter((m) => de[f].includes(m.estado_cuenta) && (!q || `${m.full_name} ${m.zone} ${m.phone}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(b.estado_cuenta === 'en_revision') - Number(a.estado_cuenta === 'en_revision'))
  const m = ver?.m
  const cambiar = (estado: 'activa' | 'observada' | 'suspendida') => {
    if (!m) return
    const textos = { activa: m.estado_cuenta === 'suspendida' ? 'Reactivar' : 'Aprobar', observada: 'Pedir correcciones', suspendida: 'Suspender' }
    if (estado !== 'activa' && nota.trim().length < 5) { hacer(async () => { throw new Error('FALTA_MOTIVO') }, '').catch(() => {}); return }
    confirmar({
      titulo: `${textos[estado]} a ${primerNombre(m.full_name)}`,
      peligro: estado === 'suspendida',
      boton: estado === 'activa' ? `Sí, ${textos[estado].toLowerCase()}` : `Sí, ${textos[estado].toLowerCase()}`,
      detalle: estado === 'activa'
        ? <>{m.full_name} podrá publicar platitos y recibir pedidos. Le llegará el aviso <b>«🎉 ¡Ya eres parte de MAMAYS!»</b>.</>
        : <>Motivo que verá la mamita: <i>«{nota.trim()}»</i>{estado === 'suspendida' && <><br />Mientras esté suspendida, no aparece en el catálogo ni recibe pedidos.</>}</>,
      accion: () => hacer(() => api.adminCuentaEstado(m.id, estado, nota.trim()), estado === 'activa' ? `${primerNombre(m.full_name)} ya está activa 🎉` : 'Listo, se le avisó a la mamita').then(() => { setVer(null); setNota('') }),
    })
  }
  const pedidosDe = (id: string) => datos.pedidos.filter((o) => o.mamita_id === id)
  return (
    <div className="space-y-3" data-testid="sup-mamitas">
      <Buscador valor={q} onChange={setQ} placeholder="Buscar mamita por nombre, zona o celular…" />
      <Chips label="Filtrar mamitas" valor={f} onChange={setF} opciones={[
        { k: 'todas', t: `Todas (${sup.mamitas.length})` }, { k: 'activas', t: `Activas (${cuenta(['activa'])})` }, { k: 'pendientes', t: `Pendientes (${cuenta(['en_revision'])})` },
        { k: 'observadas', t: `Por completar (${cuenta(['observada', 'en_registro'])})` }, { k: 'suspendidas', t: `Suspendidas (${cuenta(['suspendida'])})` }]} />
      {lista.length === 0 ? <Vacio texto="No hay mamitas en este grupo." /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((x) => (
            <article key={x.id} className="rounded-[24px] border border-borde bg-white p-4" data-testid="tarjeta-mamita">
              <div className="flex items-start gap-3">
                <Avatar name={x.full_name} url={x.avatar_url} size={56} />
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-[16px]">{x.full_name}</b>
                  <div className="text-[12.5px]">{x.rating != null ? <Ollitas value={x.rating} count={x.rating_count} size={13} /> : <span className="text-gris">sin calificaciones</span>}</div>
                  <div className="text-[12.5px] text-gris">📍 {x.zone}</div>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${ESTADO_CUENTA[x.estado_cuenta].c}`}>{ESTADO_CUENTA[x.estado_cuenta].t}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['🍲', x.platos, 'platitos'], ['📦', x.pedidos, 'pedidos'], ['💰', soles(x.ventas), 'ventas']].map(([e, v, l]) => (
                  <div key={String(l)} className="rounded-2xl bg-crema-200 py-2"><div className="text-[14px] font-extrabold">{e} {v}</div><div className="text-[11px] text-gris">{l}</div></div>
                ))}
              </div>
              {x.estado_cuenta === 'en_revision' && x.registro_enviado_at && <p className="mt-2 text-[12px] font-semibold text-[#7a5a10]">Envió su registro {fechaHora(x.registro_enviado_at)}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => { setNota(x.revision_nota ?? ''); setVer({ m: x, que: 'perfil' }) }} className={`rounded-full py-2 text-[13px] font-bold ${x.estado_cuenta === 'en_revision' ? 'bg-guinda text-white' : 'bg-guinda-50 text-guinda'}`} data-testid="ver-perfil">{x.estado_cuenta === 'en_revision' ? 'Revisar registro' : 'Ver perfil'}</button>
                <button onClick={() => setVer({ m: x, que: 'menu' })} className="rounded-full bg-guinda-50 py-2 text-[13px] font-bold text-guinda">Ver menú</button>
                <button onClick={() => ir('pedidos', { m: x.id })} className="rounded-full bg-guinda-50 py-2 text-[13px] font-bold text-guinda">Ver pedidos</button>
                <button onClick={() => setVer({ m: x, que: 'desempeno' })} className="rounded-full bg-guinda-50 py-2 text-[13px] font-bold text-guinda">Ver desempeño</button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Sheet open={!!ver} onClose={() => setVer(null)} title={m ? (ver!.que === 'perfil' ? (m.estado_cuenta === 'en_revision' ? 'Revisar registro' : 'Perfil de la mamita') : ver!.que === 'menu' ? `Menú de ${primerNombre(m.full_name)}` : `Desempeño de ${primerNombre(m.full_name)}`) : ''}>
        {m && ver!.que === 'perfil' && (
          <div data-testid="perfil-mamita">
            <div className="flex items-center gap-3"><Avatar name={m.full_name} url={m.avatar_url} size={64} /><div><b className="block text-[17px]">{m.full_name}</b>
              <span className={`mt-1 inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${ESTADO_CUENTA[m.estado_cuenta].c}`}>{ESTADO_CUENTA[m.estado_cuenta].t}</span></div></div>
            <ul className="mt-3">
              <Fila ok={!!m.avatar_url && m.full_name.trim().split(/\s+/).length >= 2} t="Datos personales" v={<>{m.full_name} · {m.email.includes('+cel') ? 'entra con su celular' : m.email}</>} />
              <Fila ok={(edad(m.birth_date) ?? 0) >= 18} t="Fecha de nacimiento" v={m.birth_date ? `${new Date(m.birth_date + 'T12:00').toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })} · ${edad(m.birth_date)} años` : 'Sin fecha'} />
              <Fila ok={!!m.zone} t="Zona" v={`${m.zone}${m.public_zone_label ? ` · ${m.public_zone_label}` : ''}`} />
              <Fila ok={/^9\d{8}$/.test(m.phone)} t="Contacto" v={<>📞 {m.phone || '—'}{m.address ? ` · 🏠 ${m.address} (privada)` : ''}</>} />
              <Fila ok t="Pagos" v={<>Cobra MAMAYS (Yape/Plin {PAGO_MAMAYS.numeroTexto}) y le entrega el 85 % de sus platitos</>} />
              <Fila ok={m.bio.trim().length >= 20} t="Perfil (presentación)" v={m.bio || '—'} />
              <Fila ok t="Normas de la casa" v={m.house_rules.length ? m.house_rules.join(' · ') : 'Sin normas (solo si ofrece «Comer en casa de mamita»)'} />
              <Fila ok={m.home_description.trim().length >= 10} t="Su cocina" v={m.home_description || '—'} />
            </ul>
            {m.home_photos.length > 0 && <div className="mt-2 flex gap-2 overflow-x-auto">{m.home_photos.map((x, i) => <img key={i} src={x} alt={`Cocina ${i + 1}`} className="h-24 w-32 rounded-xl object-cover" />)}</div>}
            <Fila ok t="Estado de aprobación" v={m.aprobada_at ? `Aprobada el ${fechaHora(m.aprobada_at)}` : m.registro_enviado_at ? `Registro enviado ${fechaHora(m.registro_enviado_at)}` : 'Aún completa su registro'} />
            {m.estado_cuenta !== 'en_registro' && (
              <div className="mt-3 space-y-2">
                {m.estado_cuenta !== 'activa' && <Button onClick={() => cambiar('activa')} data-testid="aprobar-mamita">{m.estado_cuenta === 'suspendida' ? '🟢 Reactivar cuenta' : '✅ Aprobar mamita'}</Button>}
                <textarea className="field-input min-h-16" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Motivo (para pedir correcciones o suspender). Lo verá la mamita." aria-label="Motivo para la mamita" />
                <div className="grid grid-cols-2 gap-2">
                  {['en_revision', 'observada'].includes(m.estado_cuenta) && <Button variant="secondary" onClick={() => cambiar('observada')} data-testid="pedir-correcciones">✏️ Pedir correcciones</Button>}
                  {m.estado_cuenta !== 'suspendida' && <Button variant="tertiary" onClick={() => cambiar('suspendida')} data-testid="suspender-mamita">⛔ Suspender</Button>}
                </div>
              </div>
            )}
          </div>
        )}
        {m && ver!.que === 'menu' && (
          <ul className="space-y-2">
            {sup.platos.filter((p) => p.mamita_id === m.id).map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-borde p-2"><DishPhoto src={p.photo} alt={p.name} className="h-12 w-12 rounded-xl object-cover" />
                <span className="flex-1"><b className="block text-[14px]">{p.name}</b><span className="text-[12px] text-gris">{soles(p.price)} · {p.vendidos} vendidos{p.oculto_admin ? ' · 🙈 oculto' : p.paused ? ' · pausado' : ''}{p.destacado ? ' · ⭐' : ''}</span></span></li>
            ))}
            {!sup.platos.some((p) => p.mamita_id === m.id) && <Vacio texto="Aún no publica platitos." />}
            <Button variant="secondary" onClick={() => { setVer(null); ir('platitos', { m: m.id }) }}>Administrar sus platitos</Button>
          </ul>
        )}
        {m && ver!.que === 'desempeno' && (() => {
          const ps = pedidosDe(m.id); const ent = ps.filter((o) => o.status === 'entregado'); const perd = ps.filter((o) => PERDIDOS.includes(o.status))
          return (
            <div className="space-y-3" data-testid="desempeno-mamita">
              <div className="flex items-center gap-3 rounded-2xl bg-guinda-50 p-3"><span className="font-serif text-[36px] font-bold text-guinda">{m.rating != null ? m.rating.toFixed(1).replace('.', ',') : '—'}</span><Ollitas value={m.rating} count={m.rating_count} size={18} /></div>
              <div className="grid grid-cols-3 gap-2 text-center text-[13px]">
                <div className="rounded-2xl bg-crema-200 p-2"><b className="block text-[18px]">{ent.length}</b>entregados (30 d)</div>
                <div className="rounded-2xl bg-crema-200 p-2"><b className="block text-[18px]">{ps.length ? Math.round((perd.length / ps.length) * 100) : 0} %</b>perdidos</div>
                <div className="rounded-2xl bg-crema-200 p-2"><b className="block text-[18px]">{soles(ent.reduce((a, o) => a + o.subtotal - o.comision + o.delivery_cost, 0))}</b>para ella</div>
              </div>
            </div>
          )
        })()}
      </Sheet>
    </div>
  )
}

/* ------------------------------ 3. PLATITOS ------------------------------ */
function Platitos({ sup, filtroInicial, mamita, hacer, confirmar }: { sup: SupervisorDatos; filtroInicial: string; mamita: string; hacer: Hacer; confirmar: Confirmar }) {
  type F = 'todos' | 'destacados' | 'ocultos' | 'pausados'
  const [f, setF] = useState<F>((['destacados', 'ocultos', 'pausados'].includes(filtroInicial) ? filtroInicial : 'todos') as F)
  const [q, setQ] = useState('')
  const [ver, setVer] = useState<SupPlato | null>(null)
  const [motivo, setMotivo] = useState('')
  const lista = sup.platos.filter((p) => (!mamita || p.mamita_id === mamita) && (f === 'todos' || (f === 'destacados' ? p.destacado : f === 'ocultos' ? p.oculto_admin : p.paused))
    && (!q || `${p.name} ${p.mamita_name} ${p.category}`.toLowerCase().includes(q.toLowerCase())))
  const accion = (p: SupPlato, a: 'ocultar' | 'mostrar' | 'destacar' | 'quitar_destacado' | 'eliminar') => {
    if (a === 'ocultar' && motivo.trim().length < 5) { hacer(async () => { throw new Error('FALTA_MOTIVO') }, '').catch(() => {}); return }
    const go = () => hacer(() => api.adminPlato(p.id, a, motivo.trim()), { ocultar: 'Platito oculto', mostrar: 'Platito visible otra vez', destacar: '⭐ Platito destacado', quitar_destacado: 'Ya no está destacado', eliminar: 'Platito eliminado' }[a]).then(() => { setVer(null); setMotivo('') })
    if (a === 'eliminar' || a === 'ocultar') confirmar({ titulo: a === 'eliminar' ? `Eliminar «${p.name}»` : `Ocultar «${p.name}»`, peligro: a === 'eliminar', boton: a === 'eliminar' ? 'Sí, eliminar' : 'Sí, ocultar',
      detalle: a === 'eliminar' ? <>Se borra para siempre. Si ya tiene pedidos no se puede borrar: ocúltalo.</> : <>Nadie podrá verlo ni pedirlo. La mamita recibirá el motivo: <i>«{motivo.trim()}»</i></>, accion: go })
    else void go().catch(() => {})
  }
  return (
    <div className="space-y-3" data-testid="sup-platitos">
      <Buscador valor={q} onChange={setQ} placeholder="Buscar platito, mamita o categoría…" />
      <Chips label="Filtrar platitos" valor={f} onChange={setF} opciones={[{ k: 'todos', t: `Publicados (${sup.platos.length})` }, { k: 'destacados', t: `⭐ Destacados (${sup.platos.filter((p) => p.destacado).length})` },
        { k: 'ocultos', t: `Ocultos (${sup.platos.filter((p) => p.oculto_admin).length})` }, { k: 'pausados', t: `Pausados (${sup.platos.filter((p) => p.paused).length})` }]} />
      {mamita && <p className="text-[13px] text-gris">Mostrando los platitos de <b>{sup.mamitas.find((m) => m.id === mamita)?.full_name}</b></p>}
      {lista.length === 0 ? <Vacio texto="No hay platitos aquí." /> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {lista.map((p) => (
            <button key={p.id} onClick={() => { setMotivo(p.oculto_nota); setVer(p) }} className="overflow-hidden rounded-[22px] border border-borde bg-white text-left" data-testid="tarjeta-platito">
              <div className="relative"><DishPhoto src={p.photo} alt={p.name} className={`h-28 w-full object-cover ${p.oculto_admin ? 'opacity-40 grayscale' : ''}`} />
                {p.destacado && <span className="absolute left-2 top-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold text-guinda">⭐ Destacado</span>}</div>
              <div className="p-3">
                <b className="line-clamp-1 text-[14px]">{p.name}</b>
                <div className="truncate text-[12px] text-gris">{p.mamita_name}</div>
                <div className="mt-1 flex items-center justify-between text-[13px]"><b className="text-guinda">{soles(p.price)}</b><span>🫕 {p.rating != null ? p.rating.toFixed(1) : '—'}</span></div>
                <div className={`mt-1 text-[11.5px] font-bold ${p.oculto_admin ? 'text-[#C62828]' : p.paused ? 'text-gris' : 'text-ok'}`}>{p.oculto_admin ? '🙈 Oculto' : p.paused ? '⏸ Pausado por la mamita' : '🟢 Disponible'}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!ver} onClose={() => setVer(null)} title={ver?.name ?? ''}>
        {ver && (
          <div className="space-y-3" data-testid="detalle-platito">
            <DishPhoto src={ver.photo} alt={ver.name} className="h-44 w-full rounded-2xl object-cover" />
            <p className="text-[14px]">De <b>{ver.mamita_name}</b> · {ver.category} · <b className="text-guinda">{soles(ver.price)}</b> · {ver.vendidos} vendidos · 🫕 {ver.rating ?? '—'}</p>
            {ver.oculto_admin && <p className="rounded-xl bg-[#fde8e8] p-2 text-[13px] text-[#8f1f1f]">Oculto: {ver.oculto_nota}</p>}
            <p className="rounded-xl bg-crema-200 p-2 text-[12.5px] text-gris">✏️ El contenido del platito (foto, precio, ingredientes) lo edita su mamita. Si algo está mal, ocúltalo con el motivo y ella lo corrige.</p>
            <div className="grid grid-cols-2 gap-2">
              {ver.destacado ? <Button variant="secondary" onClick={() => accion(ver, 'quitar_destacado')}>☆ Quitar destacado</Button>
                : <Button variant="secondary" disabled={ver.oculto_admin} onClick={() => accion(ver, 'destacar')} data-testid="destacar-platito"><Star size={16} /> Destacar</Button>}
              {ver.oculto_admin ? <Button variant="secondary" onClick={() => accion(ver, 'mostrar')} data-testid="mostrar-platito"><Eye size={16} /> Mostrar</Button>
                : <Button variant="secondary" onClick={() => accion(ver, 'ocultar')} data-testid="ocultar-platito"><EyeOff size={16} /> Ocultar</Button>}
            </div>
            {!ver.oculto_admin && <textarea className="field-input min-h-14" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo para ocultarlo (lo verá la mamita)" aria-label="Motivo para ocultar" />}
            <Button variant="tertiary" onClick={() => accion(ver, 'eliminar')}><Trash2 size={16} /> Eliminar</Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

/* ------------------------------ 4. PEDIDOS ------------------------------ */
const GRUPOS: { k: string; t: string; s: OrderStatus[] }[] = [
  { k: 'todos', t: 'Todos', s: [] }, { k: 'nuevos', t: 'Nuevos', s: ['reservado', 'enviado'] }, { k: 'cocina', t: 'En cocina', s: ['aceptado', 'preparando'] },
  { k: 'camino', t: 'Listos / en camino', s: ['listo', 'en_camino'] }, { k: 'entregados', t: 'Entregados', s: ['entregado'] }, { k: 'cancelados', t: 'Cancelados', s: ['cancelado', 'rechazado', 'expirado'] },
  { k: 'incidencias', t: '⚠️ Incidencias', s: ['rechazado', 'cancelado'] },
]
/** v7.2 · si el repartidor no marcó la entrega, la administradora cierra el pedido como «Entregado» */
function MarcarEntregado({ o }: { o: AdminPedido }) {
  const { toast } = useToast()
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const [hecho, setHecho] = useState(false)
  if (hecho) return <p className="mt-3 rounded-xl bg-[#E6F7EE] p-3 text-[13.5px] font-bold text-[#1d6b41]" data-testid="marcado-entregado">✅ Pedido marcado como entregado</p>
  return (
    <div className="mt-3 rounded-2xl border border-[#F2C9A0] bg-[#FFF8EF] p-3" data-testid="marcar-entregado">
      <p className="text-[13.5px] font-extrabold text-tinta">¿El repartidor no marcó la entrega?</p>
      <p className="text-[12.5px] text-gris">Si confirmaste con el comensal que ya recibió su pedido, ciérralo como «Entregado».</p>
      <input className="field-input mt-2 text-[13px]" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Cómo lo confirmaste (ej. llamé al comensal)" aria-label="Nota" />
      <button disabled={busy} onClick={async () => { setBusy(true); try { await api.adminMarcarEntregado(o.id, nota); setHecho(true); toast('✅ Pedido marcado como entregado') } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) } }}
        className="mt-2 w-full rounded-full bg-[#1D9A5B] py-2.5 text-[14px] font-extrabold text-white disabled:opacity-60" data-testid="boton-marcar-entregado">✅ Marcar como entregado</button>
    </div>
  )
}

function DetallePedido({ o, d }: { o: AdminPedido; d?: PedidoDetalle }) {
  const pago = o.payment_method === 'efectivo' ? 'Efectivo (contra entrega)' : o.payment_method === 'tarjeta' ? 'Tarjeta' : o.payment_method === 'yape' ? 'Yape en línea' : o.payment_method === 'plin_manual' ? 'Plin a MAMAYS con constancia' : 'Yape con constancia'
  const filas: [string, ReactNode][] = [
    ['Cliente', o.comensal_name], ['Mamita', o.mamita_name],
    ['Platitos', o.items.map((i) => `${i.qty} × ${i.dish_name}`).join(', ')], ['Precio', soles(o.subtotal)],
    ['Delivery', o.mode === 'delivery' ? `${soles(o.delivery_cost)}${d?.delivery_km != null ? ` · ${String(d.delivery_km).replace('.', ',')} km` : ''}` : o.mode === 'en_casa' ? `Come en casa de mamita (${o.guests})` : 'Recojo'],
    ...(o.discount > 0 ? [['Descuento con monedas', `− ${soles(o.discount)} (lo asume MAMAYS)`] as [string, ReactNode]] : []),
    ['Total', <b key="t" className="text-guinda">{soles(o.total)}</b>],
    ['Método de pago', `${pago}${d?.paid_at ? ' · ✓ cobrado' : d?.voucher ? ' · constancia enviada' : ''}`],
    ...(d?.codigo_pago ? [['Código de verificación', <b key="c" className="font-mono tracking-wider">{d.codigo_pago}</b>] as [string, ReactNode]] : []),
    ['Repartidor', o.mode === 'delivery' ? (d?.delivery_aliado ? `${aliadoPorId(d.delivery_aliado)?.nombre ?? d.delivery_aliado} · ${aliadoPorId(d.delivery_aliado)?.telefonoTexto ?? ''}` : `La misma mamita (${primerNombre(o.mamita_name)})`) : '—'],
    ...(o.mode === 'delivery' && d?.delivery_zona ? [['Zona', `${zonaPorId(d.delivery_zona)?.nombre ?? d.delivery_zona}${d.delivery_zona_detectada && d.delivery_zona_detectada !== d.delivery_zona ? ` (el mapa detectó ${zonaPorId(d.delivery_zona_detectada)?.nombre})` : ''}`] as [string, ReactNode]] : []),
    ['Ubicación', o.mode === 'delivery' ? `${d?.delivery_address ?? ''}${d?.delivery_lat ? ' · 📍 con GPS' : ''}` : '—'],
    ['Recibe', d ? `${d.receiver_name} · ${d.receiver_phone}` : '—'], ['Hora', fechaHora(o.created_at)], ['Estado', STATUS_LABEL[o.status]],
  ]
  const inc = (d?.history ?? []).filter((h) => ['rechazado', 'cancelado'].includes(h.status))
  return (
    <div data-testid="detalle-pedido">
      <Pasos s={o.status} />
      <dl className="mt-3 divide-y divide-borde text-[13.5px]">{filas.map(([t, v]) => <div key={t} className="flex gap-3 py-2"><dt className="w-32 shrink-0 text-gris">{t}</dt><dd className="flex-1">{v}</dd></div>)}</dl>
      {d?.notes && <p className="mt-2 rounded-xl bg-crema-200 p-2 text-[13px]">📝 {d.notes}</p>}
      <h3 className="mt-3 text-[13px] font-extrabold">Historial</h3>
      <ol className="mt-1 space-y-1 text-[12.5px] text-gris">{(d?.history ?? []).map((h, i) => <li key={i}>• {new Date(h.at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })} — {STATUS_LABEL[h.status] ?? h.status}{h.reason ? ` («${h.reason}»)` : ''}</li>)}</ol>
      <h3 className="mt-3 text-[13px] font-extrabold">Incidencias</h3>
      {inc.length ? <ul className="text-[13px] text-[#8f1f1f]">{inc.map((h, i) => <li key={i}>⚠️ {STATUS_LABEL[h.status]}{h.reason ? `: ${h.reason}` : ''}</li>)}</ul> : <p className="text-[13px] text-ok">Sin incidencias</p>}
      {o.mode === 'delivery' && ['listo', 'en_camino'].includes(o.status) && <MarcarEntregado o={o} />}
    </div>
  )
}
function Pedidos({ datos, detalle, filtroInicial, mamita, comensal, quitarFiltro }: { datos: AdminDatos; detalle: Record<string, PedidoDetalle>; filtroInicial: string; mamita: string; comensal: string; quitarFiltro: () => void }) {
  const [g, setG] = useState(GRUPOS.some((x) => x.k === filtroInicial) ? filtroInicial : 'todos')
  const [q, setQ] = useState('')
  const [ver, setVer] = useState<AdminPedido | null>(null)
  const grupo = GRUPOS.find((x) => x.k === g)!
  const lista = [...datos.pedidos].reverse().filter((o) => o.status !== 'expirado' || g === 'cancelados')
    .filter((o) => (!mamita || o.mamita_id === mamita) && (!comensal || o.comensal_id === comensal))
    .filter((o) => g === 'todos' || grupo.s.includes(o.status))
    .filter((o) => g !== 'incidencias' || o.status === 'rechazado' || (detalle[o.id]?.history ?? []).some((h) => h.status === 'aceptado'))
    .filter((o) => !q || `${o.code} ${o.comensal_name} ${o.mamita_name} ${o.items.map((i) => i.dish_name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
  const [cuantos, setCuantos] = useState(30)
  return (
    <div className="space-y-3" data-testid="sup-pedidos">
      <Buscador valor={q} onChange={setQ} placeholder="Buscar por código MAM-…, cliente, mamita o platito" />
      <Chips label="Filtrar pedidos" valor={g} onChange={setG} opciones={GRUPOS.map((x) => ({ k: x.k, t: x.t }))} />
      {(mamita || comensal) && <button onClick={quitarFiltro} className="inline-flex items-center gap-1 rounded-full bg-guinda-50 px-3 py-1 text-[12.5px] font-bold text-guinda">Solo de {datos.pedidos.find((o) => o.mamita_id === mamita)?.mamita_name ?? datos.pedidos.find((o) => o.comensal_id === comensal)?.comensal_name ?? 'esa persona'} <X size={14} /></button>}
      <p className="text-[12px] text-gris">{lista.length} pedidos en los últimos 30 días</p>
      {lista.length === 0 ? <Vacio texto="No hay pedidos con este filtro." /> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {lista.slice(0, cuantos).map((o) => (
            <button key={o.id} onClick={() => setVer(o)} className="min-w-0 rounded-[22px] border border-borde bg-white p-4 text-left" data-testid="tarjeta-pedido">
              <div className="flex items-center justify-between"><b className="font-mono text-[13px]">Pedido #{o.code}</b><span className="text-[12px] text-gris">{fechaHora(o.created_at)}</span></div>
              <div className="mt-2 text-[13.5px]">🍲 {o.items.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.dish_name}`).join(', ')}</div>
              <div className="mt-1 grid grid-cols-2 gap-x-3 text-[12.5px] text-gris">
                <span>👩‍🍳 {o.mamita_name}</span><span>👤 {o.comensal_name}</span>
                <span>💰 <b className="text-tinta">{soles(o.total)}</b></span>
                <span>{o.mode === 'delivery' ? `🛵 Delivery${detalle[o.id]?.delivery_km != null ? ` · 📍 ${String(detalle[o.id]!.delivery_km).replace('.', ',')} km` : ''}` : o.mode === 'en_casa' ? '🏠 En casa de mamita' : '🛍️ Recojo'}</span>
              </div>
              <div className="no-scrollbar mt-2 overflow-x-auto"><Pasos s={o.status} /></div>
            </button>
          ))}
        </div>
      )}
      {lista.length > cuantos && <Button variant="tertiary" onClick={() => setCuantos(cuantos + 30)}>Ver más ({lista.length - cuantos})</Button>}
      <Sheet open={!!ver} onClose={() => setVer(null)} title={ver ? `Pedido #${ver.code}` : ''}>{ver && <DetallePedido o={ver} d={detalle[ver.id]} />}</Sheet>
    </div>
  )
}

/* ------------------------------ 5. DELIVERY ------------------------------ */
function Delivery({ sup, k, datos, detalle }: { sup: SupervisorDatos; k: K; datos: AdminDatos; detalle: Record<string, PedidoDetalle> }) {
  const [ver, setVer] = useState<AdminPedido | null>(null)
  const sinSalir = k.deliverys.filter((o) => o.status !== 'en_camino')
  const enCamino = k.deliverys.filter((o) => o.status === 'en_camino')
  const retr = new Set(k.retrasados.map((o) => o.id))
  const puntos = useMemo(() => {
    const ps: { id: string; lat: number; lng: number; titulo: string; tipo: 'mamita' | 'cliente'; retraso?: boolean }[] = []
    for (const o of k.deliverys) {
      const d = detalle[o.id]
      if (d?.mamita_lat != null && d.mamita_lng != null) ps.push({ id: `m${o.id}`, lat: d.mamita_lat, lng: d.mamita_lng, titulo: `👩‍🍳 ${o.mamita_name}`, tipo: 'mamita' })
      if (d?.delivery_lat != null && d.delivery_lng != null) ps.push({ id: `c${o.id}`, lat: d.delivery_lat, lng: d.delivery_lng, titulo: `🛵 ${o.code} → ${o.comensal_name}`, tipo: 'cliente', retraso: retr.has(o.id) })
    }
    if (!ps.length) for (const m of sup.mamitas.filter((x) => x.estado_cuenta === 'activa')) { const c = m.lat != null && m.lng != null ? [m.lat, m.lng] : ZONA_COORDS[m.zone]; if (c) ps.push({ id: m.id, lat: c[0], lng: c[1], titulo: `👩‍🍳 ${m.full_name}`, tipo: 'mamita' }) }
    return ps
  }, [k.deliverys, detalle, retr, sup.mamitas])
  const tarjeta = (o: AdminPedido) => {
    const d = detalle[o.id]
    const mins = o.status === 'en_camino' ? Math.round(min(d?.aviso_salida_at)) : Math.round(min(o.created_at))
    return (
      <button key={o.id} onClick={() => setVer(o)} className={`w-full rounded-2xl border p-3 text-left ${retr.has(o.id) ? 'border-[#F5A3A3] bg-[#fff2f2]' : 'border-borde bg-white'}`} data-testid="tarjeta-delivery">
        <div className="flex items-center justify-between"><b className="text-[14px]">🛵 {primerNombre(o.mamita_name)} <span className="font-normal text-gris">(repartidora)</span></b><span className="text-[12px] font-bold">{STATUS_LABEL[o.status]}</span></div>
        <div className="mt-1 text-[13px]">📍 {o.mamita_name.split(' ')[0]} → {o.comensal_name.split(' ')[0]} · {d?.delivery_km != null ? `${String(d.delivery_km).replace('.', ',')} km` : 'sin km'} · {o.status === 'en_camino' ? `salió hace ${mins} min` : `hace ${mins} min`}</div>
        {retr.has(o.id) && <div className="mt-1 text-[12px] font-bold text-[#C62828]">⚠️ Retrasado</div>}
      </button>
    )
  }
  const zonas = ZONAS.map((z) => ({ k: z, mamitas: sup.mamitas.filter((m) => m.zone === z && m.estado_cuenta === 'activa').length, pedidos: datos.pedidos.filter((o) => o.comensal_zone === z).length }))
    .filter((z) => z.mamitas || z.pedidos).sort((a, b) => b.pedidos - a.pedidos)
  return (
    <div className="space-y-4" data-testid="sup-delivery">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi emoji="🛵" label="Deliverys activos" valor={String(k.deliverys.length)} />
        <Kpi emoji="📍" label="En camino" valor={String(enCamino.length)} />
        <Kpi emoji="🍳" label="Aún en cocina" valor={String(sinSalir.length)} />
        <Kpi emoji="⏰" label="Retrasados" valor={String(retr.size)} alerta={retr.size > 0} />
      </div>
      <p className="rounded-2xl bg-white p-3 text-[12.5px] text-gris">ℹ️ Hoy cada mamita reparte sus propios pedidos (o los envía con quien ella elija). Por eso el «repartidor» es la mamita. Cuando MAMAYS tenga repartidores propios, aparecerán aquí.</p>
      <Tarjeta titulo="🗺️ Mapa general" extra={<span className="text-[11.5px] text-gris">🩷 cocina · 🟢 entrega · 🔴 retrasado</span>}><MapaDeliverys puntos={puntos} /></Tarjeta>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo={`📍 En camino (${enCamino.length})`}>{enCamino.length ? <div className="space-y-2">{enCamino.map(tarjeta)}</div> : <p className="text-[13px] text-gris">Ningún delivery en camino ahora.</p>}</Tarjeta>
        <Tarjeta titulo={`🍳 Aún sin salir (${sinSalir.length})`}>{sinSalir.length ? <div className="space-y-2">{sinSalir.map(tarjeta)}</div> : <p className="text-[13px] text-gris">Nada pendiente.</p>}</Tarjeta>
      </div>
      <Tarjeta titulo="🧭 Zonas de cobertura">
        <BarrasH filas={zonas.map((z) => ({ k: z.k, v: z.pedidos, nota: `${z.mamitas} ${z.mamitas === 1 ? 'mamita activa' : 'mamitas activas'}` }))} formato={(v) => `${v} pedidos`} />
      </Tarjeta>
      <AliadosDelivery />
      <Sheet open={!!ver} onClose={() => setVer(null)} title={ver ? `Pedido #${ver.code}` : ''}>{ver && <DetallePedido o={ver} d={detalle[ver.id]} />}</Sheet>
    </div>
  )
}

/** v7.0 · Aliados de delivery, su tarifario por zona y el mapa de zonificación */
function AliadosDelivery() {
  return (
    <Tarjeta titulo="🤝 Aliados de delivery y tarifas por zona" extra={<span className="text-[11.5px] text-gris">Trabajan con todas las mamitas</span>}>
      <div className="grid gap-2 sm:grid-cols-2" data-testid="aliados-supervisor">
        {ALIADOS.map((a) => (
          <div key={a.id} className="flex items-start gap-3 rounded-2xl border border-borde p-3">
            <img src={a.logo} alt={a.nombre} className="h-12 w-12 rounded-full object-cover" />
            <div className="text-[13px]"><b className="block text-[14.5px]">{a.nombre}</b>
              <a href={`https://wa.me/${a.telefono}`} target="_blank" rel="noreferrer" className="font-semibold text-guinda">{a.telefonoTexto}</a> · {a.horario}
              <p className="mt-0.5 text-[12px] text-gris">{a.nota}</p></div>
          </div>
        ))}
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-[13px]">
          <thead><tr className="text-left text-gris"><th className="py-1.5">Zona / tramo</th>{ALIADOS.map((a) => <th key={a.id} className="py-1.5 text-right">{a.nombre}</th>)}</tr></thead>
          <tbody className="divide-y divide-borde">
            {ZONAS_DELIVERY.map((z) => (
              <tr key={z.id}><td className="py-1.5"><span className="mr-1.5 inline-block h-3 w-3 rounded-full align-middle" style={{ background: z.color, boxShadow: `inset 0 0 0 1.5px ${z.borde}` }} /><b>{z.nombre}</b> <span className="text-gris">· {z.tramo}</span></td>
                {ALIADOS.map((a) => <td key={a.id} className="py-1.5 text-right font-bold">{a.tarifas[z.id] != null ? soles(a.tarifas[z.id]!) : '—'}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3"><MapaZonas punto={null} alto={300} /></div>
      <p className="mt-1.5 text-[11.5px] text-gris">El comensal ve este mapa al pedir delivery: la app detecta su zona y su tarifa, y puede cambiar de zona si hace falta.</p>
    </Tarjeta>
  )
}

/* ------------------------------ 6. PAGOS ------------------------------ */
function Pagos({ datos, detalle }: { datos: AdminDatos; detalle: Record<string, PedidoDetalle> }) {
  const [dias, setDias] = useState<'1' | '7' | '30'>('30')
  const [ver, setVer] = useState<AdminPedido | null>(null)
  const ps = datos.pedidos.filter((o) => (dias === '1' ? limaDia(o.created_at) === hoyLima() : Date.now() - Date.parse(o.created_at) < Number(dias) * 86400_000))
  const ent = ps.filter((o) => o.status === 'entregado')
  const ventas = ent.reduce((a, o) => a + o.total, 0), com = ent.reduce((a, o) => a + o.comision, 0), sub = ent.reduce((a, o) => a + o.subtotal, 0)
  const del = ent.reduce((a, o) => a + (deliveryAparte(o) ? 0 : o.delivery_cost), 0), dsc = ent.reduce((a, o) => a + o.discount, 0)
  const delAliados = ent.reduce((a, o) => a + (deliveryAparte(o) ? o.delivery_cost : 0), 0)
  const estadoPago = (o: AdminPedido) => {
    const d = detalle[o.id]
    if (d?.paid_at || (o.payment_method === 'efectivo' && o.status === 'entregado') || (['yape_manual', 'plin_manual'].includes(o.payment_method) && ['aceptado', 'preparando', 'listo', 'en_camino', 'entregado'].includes(o.status))) return { t: '🟢 Pago recibido', c: 'bg-[#e8f5ee] text-[#1d6b41]' }
    if (o.payment_method === 'efectivo') return { t: '🟡 Cobra al entregar', c: 'bg-[#FFF6E0] text-[#7a5a10]' }
    if (o.status === 'enviado') return { t: '🟡 Por verificar', c: 'bg-[#FFF6E0] text-[#7a5a10]' }
    if (PERDIDOS.includes(o.status)) return { t: '⚪ Sin cobro', c: 'bg-crema-200 text-gris' }
    return { t: '🟡 Pendiente', c: 'bg-[#FFF6E0] text-[#7a5a10]' }
  }
  const lista = [...ps].reverse().filter((o) => o.status !== 'expirado' && o.status !== 'reservado')
  return (
    <div className="space-y-4" data-testid="sup-pagos">
      <Chips label="Periodo" valor={dias} onChange={setDias} opciones={[{ k: '1', t: 'Hoy' }, { k: '7', t: '7 días' }, { k: '30', t: '30 días' }]} />
      <Tarjeta titulo="💳 Resumen financiero" testid="resumen-financiero">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {([['Cobrado por MAMAYS', ventas, 'lo que pagaron a MAMAYS'], [`Comisiones MAMAYS`, com, `${datos.comision_pct ?? 15} % de los platitos`], ['Monto para mamitas', sub - com + del, `${100 - (datos.comision_pct ?? 15)} % de los platitos`], ['Delivery aliados', delAliados, 'pagado directo al aliado'], ['Monedas (descuentos)', dsc, 'los asume MAMAYS']] as const).map(([t, v, n]) => (
            <div key={t} className="rounded-2xl bg-crema-200 p-3"><div className="text-[12px] font-bold text-gris">{t}</div><div className="font-serif text-[22px] font-bold">{soles(v)}</div><div className="text-[11px] text-gris">{n}</div></div>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-gris">Solo cuentan los pedidos entregados ({ent.length}).</p>
      </Tarjeta>
      <div className="rounded-2xl border border-[#F5C26B] bg-[#FFF6E0] p-3 text-[12.5px] text-[#6B4A00]">
        <b>El camino del dinero:</b> el comensal paga los platitos por Yape o Plin a la <b>cuenta MAMAYS</b> ({PAGO_MAMAYS.numeroTexto}) → MAMAYS <b>retiene el {datos.comision_pct ?? 15} %</b> → la <b>mamá recibe el {100 - (datos.comision_pct ?? 15)} %</b> del precio. El <b>delivery se paga aparte</b>, directo al número del aliado (Nodo Delivery o DeliBoy): no entra en el {datos.comision_pct ?? 15} % de MAMAYS ni en el abono a la mamá.
      </div>
      <h2 className="text-[13px] font-extrabold text-gris">CADA VENTA</h2>
      {lista.length === 0 ? <Vacio texto="No hay ventas en este periodo." /> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {lista.slice(0, 40).map((o) => {
            const e = estadoPago(o)
            const comision = o.status === 'entregado' ? o.comision : comisionDe(o.subtotal, datos.comision_pct ?? 15)
            return (
              <button key={o.id} onClick={() => setVer(o)} className="min-w-0 rounded-[22px] border border-borde bg-white p-4 text-left" data-testid="venta">
                <div className="flex items-center justify-between"><b className="font-mono text-[13px]">{o.code}</b><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${e.c}`}>{e.t}</span></div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px]">
                  <dt className="text-gris">Platito</dt><dd className="text-right">{soles(o.subtotal)}</dd>
                  <dt className="text-gris">Comisión MAMAYS</dt><dd className="text-right">{soles(comision)}</dd>
                  <dt className="text-gris">Mamita</dt><dd className="text-right">{soles(o.subtotal - comision)}</dd>
                  <dt className="text-gris">{deliveryAparte(o) ? 'Delivery (al aliado)' : 'Delivery'}</dt><dd className="text-right">{soles(o.delivery_cost)}</dd>
                  {o.discount > 0 && <><dt className="text-gris">Monedas</dt><dd className="text-right">− {soles(o.discount)}</dd></>}
                  <dt className="font-bold">{deliveryAparte(o) ? 'Pagado a MAMAYS' : 'Total cliente'}</dt><dd className="text-right font-extrabold text-guinda">{soles(o.total)}</dd>
                </dl>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded-full bg-[#e8f5ee] px-2 py-0.5 text-[#1d6b41]">🟢 Reparto calculado</span>
                  <span className={`rounded-full px-2 py-0.5 ${o.status === 'entregado' ? 'bg-[#e8f5ee] text-[#1d6b41]' : 'bg-[#FFF6E0] text-[#7a5a10]'}`}>{o.status === 'entregado' ? '🟢 Mamita recibió' : '🟡 Mamita pendiente'}</span>
                  {o.mode === 'delivery' && <span className={`rounded-full px-2 py-0.5 ${o.status === 'entregado' ? 'bg-[#e8f5ee] text-[#1d6b41]' : 'bg-[#FFF6E0] text-[#7a5a10]'}`}>{o.status === 'entregado' ? '🟢 Delivery recibido' : '🟡 Delivery pendiente'}</span>}
                </div>
              </button>
            )
          })}
        </div>
      )}
      <Sheet open={!!ver} onClose={() => setVer(null)} title={ver ? `Pedido #${ver.code}` : ''}>{ver && <DetallePedido o={ver} d={detalle[ver.id]} />}</Sheet>
    </div>
  )
}

/* ------------------------------ 7. CLIENTES ------------------------------ */
function Clientes({ sup, datos, ir, hacer, confirmar }: { sup: SupervisorDatos; datos: AdminDatos; ir: (s: Sec, e?: Record<string, string>) => void; hacer: Hacer; confirmar: Confirmar }) {
  const [q, setQ] = useState('')
  const [ver, setVer] = useState<SupComensal | null>(null)
  const [nota, setNota] = useState('')
  const lista = sup.comensales.filter((c) => !q || `${c.full_name} ${c.email} ${c.phone} ${c.zone}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.gastado - a.gastado)
  const tipo = (c: SupComensal) => (c.pedidos >= 15 ? '⭐ Caserito de oro' : c.pedidos >= 5 ? '⭐ Cliente frecuente' : c.pedidos > 0 ? 'Cliente' : 'Nuevo')
  const cambiar = (c: SupComensal, estado: 'activa' | 'suspendida') => {
    if (estado === 'suspendida' && nota.trim().length < 5) { hacer(async () => { throw new Error('FALTA_MOTIVO') }, '').catch(() => {}); return }
    confirmar({ titulo: estado === 'suspendida' ? `Suspender a ${primerNombre(c.full_name)}` : `Reactivar a ${primerNombre(c.full_name)}`, peligro: estado === 'suspendida',
      detalle: estado === 'suspendida' ? <>No podrá hacer pedidos ni comentar. Motivo: <i>«{nota.trim()}»</i></> : <>Podrá volver a pedir.</>,
      accion: () => hacer(() => api.adminCuentaEstado(c.id, estado, nota.trim()), estado === 'suspendida' ? 'Cuenta suspendida' : 'Cuenta reactivada').then(() => { setVer(null); setNota('') }) })
  }
  return (
    <div className="space-y-3" data-testid="sup-clientes">
      <Buscador valor={q} onChange={setQ} placeholder="🔎 Buscar cliente…" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {lista.slice(0, 60).map((c) => (
          <button key={c.id} onClick={() => { setNota(''); setVer(c) }} className="min-w-0 rounded-[22px] border border-borde bg-white p-4 text-left" data-testid="tarjeta-cliente">
            <div className="flex items-center gap-3"><Avatar name={c.full_name} size={44} /><div className="min-w-0 flex-1"><b className="block truncate">{c.full_name}</b><span className="text-[12px] text-gris">{tipo(c)}{c.estado_cuenta === 'suspendida' ? ' · 🔴 Suspendido' : ''}</span></div></div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-[12.5px]">
              <span>📦 {c.pedidos} pedidos</span><span>💰 {soles(c.gastado)} gastados</span><span>❤️ {c.favoritos} favoritos</span><span>🪙 {c.monedas} monedas</span>
            </div>
          </button>
        ))}
      </div>
      <Sheet open={!!ver} onClose={() => setVer(null)} title={ver?.full_name ?? ''}>
        {ver && (
          <div className="space-y-3 text-[13.5px]" data-testid="detalle-cliente">
            <p className="font-bold">{tipo(ver)}</p>
            <dl className="divide-y divide-borde">
              {([['Correo', ver.email], ['Celular', ver.phone || '—'], ['Dirección', ver.address || '—'], ['Zona', ver.zone], ['Alergias', ver.allergies.join(', ') || 'Ninguna'],
                ['Pedidos', `${ver.pedidos} entregados · ${ver.cancelados} cancelados`], ['Gastado', soles(ver.gastado)], ['Favoritos', String(ver.favoritos)], ['Monedas', `${ver.monedas} 🪙`],
                ['Estado de cuenta', ESTADO_CUENTA[ver.estado_cuenta].t + (ver.revision_nota ? ` — ${ver.revision_nota}` : '')]] as const).map(([t, v]) => <div key={t} className="flex gap-3 py-1.5"><dt className="w-28 shrink-0 text-gris">{t}</dt><dd className="flex-1 break-words">{v}</dd></div>)}
            </dl>
            <h3 className="font-extrabold">Últimos pedidos</h3>
            <ul className="space-y-1">{datos.pedidos.filter((o) => o.comensal_id === ver.id).slice(-5).reverse().map((o) => <li key={o.id}>• {o.code} · {o.mamita_name} · {soles(o.total)} · {STATUS_LABEL[o.status]}</li>)}</ul>
            <Button variant="secondary" onClick={() => { setVer(null); ir('pedidos', { c: ver.id }) }}>Ver su historial de pedidos</Button>
            {ver.estado_cuenta === 'suspendida' ? <Button onClick={() => cambiar(ver, 'activa')}>🟢 Reactivar cuenta</Button> : (
              <>
                <textarea className="field-input min-h-14" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Motivo de la restricción (lo verá el cliente)" aria-label="Motivo de la suspensión" />
                <Button variant="tertiary" onClick={() => cambiar(ver, 'suspendida')} data-testid="suspender-cliente">⛔ Bloquear / suspender</Button>
              </>
            )}
          </div>
        )}
      </Sheet>
    </div>
  )
}

/* ------------------------------ 8. MONEDAS ------------------------------ */
function Monedas({ sup, hacer, confirmar }: { sup: SupervisorDatos; hacer: Hacer; confirmar: Confirmar }) {
  const [porSol, setPorSol] = useState(String(sup.monedas.por_sol))
  const [bono, setBono] = useState(String(sup.monedas.bono_primera))
  const vacio: Partial<PremioAdmin> = { role: 'comensal', kind: 'descuento', name: '', description: '', cost: 100, value: 3, active: true, sort: 9 }
  const [edit, setEdit] = useState<Partial<PremioAdmin> | null>(null)
  const guardarRegla = () => confirmar({ titulo: 'Cambiar la regla de monedas', detalle: <>Desde ahora: <b>S/ 1 gastado = {porSol} {Number(porSol) === 1 ? 'moneda' : 'monedas'}</b> y bono de primera compra de <b>{bono} monedas</b>.</>,
    accion: () => hacer(() => api.adminSetMonedas(Number(porSol.replace(',', '.')), Number(bono)), 'Regla de monedas guardada') })
  const guardarPremio = (p: Partial<PremioAdmin>) => confirmar({ titulo: p.id ? `Guardar «${p.name}»` : 'Crear premio', detalle: <><b>{p.name}</b> por <b>{p.cost} 🪙</b> para {p.role === 'mamita' ? 'mamitas' : 'clientes'}{p.kind === 'descuento' ? ` · descuento de ${soles(Number(p.value))}` : ''}. {p.active ? 'Activo' : 'Desactivado'}.</>,
    accion: () => hacer(() => api.adminGuardarPremio(p), 'Premio guardado').then(() => setEdit(null)) })
  return (
    <div className="space-y-4" data-testid="sup-monedas">
      <Tarjeta titulo="🪙 Regla de monedas">
        <div className="grid grid-cols-2 gap-3">
          <label><span className="mb-1 block text-[12.5px] font-bold">Monedas por cada S/ 1</span><input className="field-input" inputMode="decimal" value={porSol} onChange={(e) => setPorSol(e.target.value)} aria-label="Monedas por cada sol" /></label>
          <label><span className="mb-1 block text-[12.5px] font-bold">Bono primera compra</span><input className="field-input" inputMode="numeric" value={bono} onChange={(e) => setBono(e.target.value)} aria-label="Bono de primera compra" /></label>
        </div>
        <p className="mt-2 text-[12.5px] text-gris">Ejemplo: un pedido de S/ 20 da {Math.floor(20 * (Number(porSol.replace(',', '.')) || 0))} monedas (más el multiplicador de su nivel).</p>
        <Button className="mt-3" onClick={guardarRegla} disabled={Number(porSol.replace(',', '.')) === sup.monedas.por_sol && Number(bono) === sup.monedas.bono_primera} data-testid="guardar-regla">Guardar regla</Button>
      </Tarjeta>
      <Tarjeta titulo="🎁 Recompensas" extra={<button onClick={() => setEdit({ ...vacio })} className="rounded-full bg-guinda px-3 py-1.5 text-[12.5px] font-bold text-white" data-testid="crear-premio">+ Crear recompensa</button>}>
        <ul className="grid gap-2 md:grid-cols-2">
          {sup.premios.map((p) => (
            <li key={p.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${p.active ? 'border-borde bg-white' : 'border-dashed border-borde bg-crema-200 opacity-70'}`} data-testid="premio">
              <span className="text-[26px]" aria-hidden>{p.kind === 'delivery_gratis' ? '🛵' : p.kind === 'descuento' ? '💰' : '🎁'}</span>
              <span className="min-w-0 flex-1"><b className="block text-[14px]">{p.name}</b><span className="text-[12px] text-gris">{p.cost} 🪙 · {p.role === 'mamita' ? 'mamitas' : 'clientes'}</span></span>
              <button onClick={() => guardarPremio({ ...p, active: !p.active })} className={`rounded-full px-3 py-1 text-[12px] font-bold ${p.active ? 'bg-[#e8f5ee] text-[#1d6b41]' : 'bg-white text-gris'}`} aria-label={`${p.active ? 'Desactivar' : 'Activar'} ${p.name}`}>{p.active ? 'Activo' : 'Inactivo'}</button>
              <button onClick={() => setEdit({ ...p })} className="text-[12px] font-bold text-guinda underline" aria-label={`Editar ${p.name}`}>Editar</button>
            </li>
          ))}
        </ul>
      </Tarjeta>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar recompensa' : 'Nueva recompensa'}>
        {edit && (
          <div className="space-y-3" data-testid="editor-premio">
            <label className="block"><span className="mb-1 block text-[12.5px] font-bold">Nombre</span><input className="field-input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="Nombre del premio" /></label>
            <label className="block"><span className="mb-1 block text-[12.5px] font-bold">Descripción</span><input className="field-input" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} aria-label="Descripción del premio" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label><span className="mb-1 block text-[12.5px] font-bold">Para</span><select className="field-input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as PremioAdmin['role'] })} aria-label="Para quién"><option value="comensal">Clientes</option><option value="mamita">Mamitas</option></select></label>
              <label><span className="mb-1 block text-[12.5px] font-bold">Tipo</span><select className="field-input" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as PremioAdmin['kind'] })} aria-label="Tipo de premio"><option value="descuento">Descuento</option><option value="delivery_gratis">Delivery gratis</option><option value="obsequio">Obsequio</option></select></label>
              <label><span className="mb-1 block text-[12.5px] font-bold">Cuesta (monedas)</span><input className="field-input" inputMode="numeric" value={edit.cost} onChange={(e) => setEdit({ ...edit, cost: Number(e.target.value) || 0 })} aria-label="Costo en monedas" /></label>
              {edit.kind === 'descuento' && <label><span className="mb-1 block text-[12.5px] font-bold">Descuento (S/)</span><input className="field-input" inputMode="decimal" value={edit.value} onChange={(e) => setEdit({ ...edit, value: Number(e.target.value) || 0 })} aria-label="Monto del descuento" /></label>}
            </div>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="h-5 w-5 accent-[#D80062]" checked={!!edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Activo</label>
            <Button onClick={() => guardarPremio(edit)} data-testid="guardar-premio">Guardar recompensa</Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

/* ------------------------------ 9. RESEÑAS ------------------------------ */
/* v7.1 · CALIFICACIONES CON APROBACIÓN: pendientes → aprobar / rechazar · promedio de satisfacción */
function Calificaciones({ hacer }: { hacer: Hacer }) {
  const { toast } = useToast()
  const [d, setD] = useState<AdminCalificaciones | null>(null)
  const [f, setF] = useState<'pendiente' | 'aprobado' | 'rechazado'>('pendiente')
  const [rechazar, setRechazar] = useState<CalificacionAdmin | null>(null)
  const [motivo, setMotivo] = useState('')
  const cargar = useCallback(() => api.adminCalificaciones().then(setD).catch((e) => toast(mensajeError(e), 'error')), [toast])
  useEffect(() => { cargar() }, [cargar])
  if (!d) return <Loading />
  const r = d.resumen
  const lista = d.items.filter((x) => x.moderacion === f)
  const maxDist = Math.max(1, ...Object.values(r.distribucion))
  return (
    <div className="space-y-3" data-testid="sup-calificaciones">
      <div className="grid gap-3 md:grid-cols-[1.1fr_1fr]">
        <Tarjeta titulo="🍲 Promedio de satisfacción" testid="promedio-satisfaccion">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <p className="font-serif text-[44px] font-extrabold leading-none text-tinta" data-testid="promedio-valor">{r.promedio != null ? r.promedio.toFixed(1).replace('.', ',') : '—'}</p>
              <div className="mt-1"><Estrellas value={r.promedio ?? 0} size={18} /></div>
              <p className="mt-1 text-[12px] text-gris">de {r.aprobadas} {r.aprobadas === 1 ? 'calificación aprobada' : 'calificaciones aprobadas'}</p>
            </div>
            <ul className="min-w-0 flex-1 space-y-1" aria-label="Calificaciones por ollitas">
              {[5, 4, 3, 2, 1].map((k) => (
                <li key={k} className="flex items-center gap-2 text-[12.5px]">
                  <span className="flex w-9 shrink-0 items-center gap-0.5 font-bold text-cafe">{k} <Icono tipo="olla" frac={1} size={13} /></span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-crema-200"><span className="block h-full rounded-full bg-[#F5B301]" style={{ width: `${(r.distribucion[String(k)] ?? 0) / maxDist * 100}%` }} /></span>
                  <span className="w-6 shrink-0 text-right font-bold text-gris">{r.distribucion[String(k)] ?? 0}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-2 text-[12px] text-gris">Se calcula solo con las calificaciones aprobadas.</p>
        </Tarjeta>
        <div className="grid grid-cols-3 gap-2">
          <Kpi emoji="⏳" label="Pendientes" valor={String(r.pendientes)} nota="por revisar" alerta={r.pendientes > 0} onClick={() => setF('pendiente')} testid="kpi-cal-pendientes" />
          <Kpi emoji="✅" label="Aprobadas" valor={String(r.aprobadas)} nota="publicadas" onClick={() => setF('aprobado')} />
          <Kpi emoji="❌" label="Rechazadas" valor={String(r.rechazadas)} nota="no publicadas" onClick={() => setF('rechazado')} />
        </div>
      </div>
      <Chips label="Estado de las calificaciones" valor={f} onChange={setF} opciones={[{ k: 'pendiente', t: `⏳ Pendientes de aprobación (${d.items.filter((x) => x.moderacion === 'pendiente').length})` }, { k: 'aprobado', t: '✅ Aprobadas' }, { k: 'rechazado', t: '❌ Rechazadas' }]} />
      {lista.length === 0 ? <Vacio texto={f === 'pendiente' ? 'No hay calificaciones por revisar ✓' : 'Nada por aquí todavía.'} /> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {lista.slice(0, 60).map((x) => (
            <article key={x.id} className={`rounded-[22px] border bg-white p-4 ${x.moderacion === 'pendiente' ? 'border-[#F5C26B]' : 'border-borde'}`} data-testid="tarjeta-calificacion">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 text-[13px] leading-snug">
                  <b className="text-tinta">{x.author_name}</b> → {x.kind === 'mamita' ? `pedido de ${x.mamita_name}` : `${x.dish_name ?? 'platito'} de ${x.mamita_name}`}
                  <span className="block text-[12px] text-gris">{x.order_code ? <b className="font-mono">{x.order_code}</b> : 'Comentario en un platito'} · {fechaHora(x.created_at)}</span>
                </div>
                <ChipModeracion estado={x.moderacion} />
              </div>
              {x.rating != null && <div className="mt-2"><Estrellas value={x.rating} size={20} /></div>}
              <p className="mt-1 text-[14.5px]">{x.body ? `“${x.body}”` : <span className="text-gris">(sin comentario)</span>}</p>
              {x.platos.length > 0 && <ul className="mt-2 space-y-0.5 rounded-xl bg-crema-200 px-3 py-2 text-[12.5px]">{x.platos.map((p, i) => <li key={i}>🍴 {p.dish_name}: <b>{p.rating} {p.rating === 1 ? 'tenedor' : 'tenedores'}</b>{p.body ? ` · “${p.body}”` : ''}</li>)}</ul>}
              {x.moderacion === 'rechazado' && x.motivo_rechazo && <p className="mt-2 text-[12.5px] text-[#a32020]">Motivo: {x.motivo_rechazo}</p>}
              {x.moderado_at && <p className="mt-1 text-[12px] text-gris">Revisado: {fechaHora(x.moderado_at)}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {x.moderacion !== 'aprobado' && <Button full={false} onClick={() => hacer(() => api.adminModerarResena(x.id, 'aprobar'), '✅ Calificación aprobada y publicada').then(cargar)} data-testid="aprobar-calificacion">✅ Aprobar</Button>}
                {x.moderacion !== 'rechazado' && <Button full={false} variant="secondary" onClick={() => { setMotivo(''); setRechazar(x) }} data-testid="rechazar-calificacion">❌ Rechazar</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <Sheet open={!!rechazar} onClose={() => setRechazar(null)} title="Rechazar calificación">
        {rechazar && (
          <div className="space-y-3" data-testid="hoja-rechazo">
            <p className="text-[14px]">El comentario de <b>{rechazar.author_name}</b> no se publicará y no contará en el promedio. Le avisaremos el motivo.</p>
            <textarea className="field-input min-h-20" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ej. contiene insultos o datos personales)" aria-label="Motivo del rechazo" data-testid="motivo-rechazo" />
            <Button variant="danger" onClick={() => { const x = rechazar; setRechazar(null); hacer(() => api.adminModerarResena(x.id, 'rechazar', motivo), 'Calificación rechazada').then(cargar) }} data-testid="confirmar-rechazo">Sí, rechazar</Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Resenas({ sup, filtroInicial, hacer }: { sup: SupervisorDatos; filtroInicial: string; hacer: Hacer }) {
  type F = 'reportadas' | 'todas' | 'negativas' | 'ocultas'
  const [f, setF] = useState<F>((['reportadas', 'negativas', 'ocultas'].includes(filtroInicial) ? filtroInicial : sup.resenas.some((r) => r.reportada) ? 'reportadas' : 'todas') as F)
  const lista = sup.resenas.filter((r) => f === 'todas' || (f === 'reportadas' ? r.reportada : f === 'ocultas' ? r.oculta : r.rating != null && r.rating <= 2))
  return (
    <div className="space-y-3" data-testid="sup-resenas">
      <Calificaciones hacer={hacer} />
      <h3 className="pt-3 text-[15px] font-extrabold text-tinta">Reseñas publicadas y reportes</h3>
      <Chips label="Filtrar reseñas" valor={f} onChange={setF} opciones={[{ k: 'reportadas', t: `⚠️ Reportadas (${sup.resenas.filter((r) => r.reportada).length})` }, { k: 'todas', t: 'Todas' },
        { k: 'negativas', t: 'Con 1–2 ollitas' }, { k: 'ocultas', t: `Ocultas (${sup.resenas.filter((r) => r.oculta).length})` }]} />
      <p className="text-[12.5px] text-gris">Las opiniones negativas no se borran solas: aquí se revisan. Ocultar solo si son inapropiadas.</p>
      {lista.length === 0 ? <Vacio texto="Nada por revisar aquí ✓" /> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {lista.slice(0, 60).map((r) => (
            <article key={r.id} className={`rounded-[22px] border bg-white p-4 ${r.reportada ? 'border-[#F5C26B]' : 'border-borde'} ${r.oculta ? 'opacity-60' : ''}`} data-testid="tarjeta-resena">
              <div className="flex items-center justify-between gap-2 text-[12.5px] text-gris"><span><b className="text-tinta">{r.author_name}</b> → {r.kind === 'mamita' ? `sazón de ${r.mamita_name}` : `${r.dish_name ?? 'platito'} de ${r.mamita_name}`}</span><span>{fechaHora(r.created_at)}</span></div>
              {r.rating != null && <div className="mt-1"><Ollitas value={r.rating} size={15} /></div>}
              <p className="mt-1 text-[14px]">{r.body ? `“${r.body}”` : <span className="text-gris">(sin comentario)</span>}</p>
              {r.reportada && <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-[#FFF6E0] px-2 py-1 text-[12.5px] text-[#7a5a10]"><Flag size={14} /> Reportada: {r.motivo_reporte}</p>}
              {r.oculta && <p className="mt-2 text-[12px] font-bold text-[#8f1f1f]">🙈 Oculta</p>}
              <div className="mt-2 flex gap-2">
                {r.oculta ? <Button variant="secondary" full={false} onClick={() => hacer(() => api.adminResena(r.id, 'mostrar'), 'La reseña se ve otra vez')}>👀 Mostrar</Button>
                  : <Button variant="secondary" full={false} onClick={() => hacer(() => api.adminResena(r.id, 'ocultar'), 'Reseña oculta')} data-testid="ocultar-resena">🙈 Ocultar</Button>}
                {r.reportada && <Button variant="tertiary" full={false} onClick={() => hacer(() => api.adminResena(r.id, 'descartar'), 'Reporte descartado: la reseña se queda')}>Está bien, dejarla</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

/* ------------------------------ 10. BANNERS ------------------------------ */
const DESTINOS: { k: DestinoBanner; t: string }[] = [{ k: 'platos', t: 'Ver platitos' }, { k: 'eventos', t: 'Eventos' }, { k: 'monedas', t: 'Monedas' }, { k: 'favoritos', t: 'Favoritos' }]
function Banners({ sup, ir, hacer, confirmar }: { sup: SupervisorDatos; ir: (s: Sec, e?: Record<string, string>) => void; hacer: Hacer; confirmar: Confirmar }) {
  const [edit, setEdit] = useState<Partial<Banner> | null>(null)
  const nuevo: Partial<Banner> = { titulo: '', texto: '', imagen: '', boton: 'Ver platitos', destino: 'platos', publico: 'comensal', activo: true, orden: sup.banners.length + 1 }
  return (
    <div className="space-y-4" data-testid="sup-banners">
      <div className="flex flex-wrap gap-2">
        <Button full={false} onClick={() => setEdit({ ...nuevo })} data-testid="crear-banner">+ Crear banner</Button>
        <Button full={false} variant="secondary" onClick={() => ir('platitos', { f: 'destacados' })}>⭐ Platitos destacados ({sup.platos.filter((p) => p.destacado).length})</Button>
      </div>
      {sup.banners.length === 0 ? <Vacio texto="Aún no hay banners." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sup.banners.map((b) => (
            <div key={b.id} className={`rounded-[26px] border border-borde bg-white p-3 ${b.activo ? '' : 'opacity-60'}`}>
              <BannerVista b={b} />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 font-bold ${b.activo ? 'bg-[#e8f5ee] text-[#1d6b41]' : 'bg-crema-200 text-gris'}`}>{b.activo ? '🟢 Visible' : '⚪ Oculto'}</span>
                <span className="text-gris">para {b.publico === 'mamita' ? 'mamitas' : 'clientes'} · lleva a {DESTINOS.find((d) => d.k === b.destino)?.t}</span>
                <button onClick={() => setEdit({ ...b })} className="ml-auto font-bold text-guinda underline">Editar</button>
                <button onClick={() => confirmar({ titulo: 'Borrar banner', peligro: true, boton: 'Sí, borrar', detalle: <>Se borra «{b.titulo}».</>, accion: () => hacer(() => api.adminBorrarBanner(b.id), 'Banner borrado') })} aria-label={`Borrar ${b.titulo}`} className="text-gris"><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar banner' : 'Nuevo banner'}>
        {edit && (
          <div className="space-y-3" data-testid="editor-banner">
            <BannerVista b={{ titulo: edit.titulo ?? '', texto: edit.texto ?? '', imagen: edit.imagen ?? '', boton: edit.boton ?? '' }} />
            <label className="block"><span className="mb-1 block text-[12.5px] font-bold">Título</span><input className="field-input" maxLength={70} value={edit.titulo} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} aria-label="Título del banner" placeholder="Hoy se come rico, como en casa ❤️" /></label>
            <label className="block"><span className="mb-1 block text-[12.5px] font-bold">Texto</span><input className="field-input" maxLength={140} value={edit.texto} onChange={(e) => setEdit({ ...edit, texto: e.target.value })} aria-label="Texto del banner" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label><span className="mb-1 block text-[12.5px] font-bold">Botón</span><input className="field-input" maxLength={24} value={edit.boton} onChange={(e) => setEdit({ ...edit, boton: e.target.value })} aria-label="Texto del botón" /></label>
              <label><span className="mb-1 block text-[12.5px] font-bold">Lleva a</span><select className="field-input" value={edit.destino} onChange={(e) => setEdit({ ...edit, destino: e.target.value as DestinoBanner })} aria-label="Destino del botón">{DESTINOS.map((d) => <option key={d.k} value={d.k}>{d.t}</option>)}</select></label>
              <label><span className="mb-1 block text-[12.5px] font-bold">Para</span><select className="field-input" value={edit.publico} onChange={(e) => setEdit({ ...edit, publico: e.target.value as Banner['publico'] })} aria-label="Para quién"><option value="comensal">Clientes</option><option value="mamita">Mamitas</option></select></label>
              <label><span className="mb-1 block text-[12.5px] font-bold">Orden</span><input className="field-input" inputMode="numeric" value={edit.orden} onChange={(e) => setEdit({ ...edit, orden: Number(e.target.value) || 0 })} aria-label="Orden" /></label>
            </div>
            <div><span className="mb-1 block text-[12.5px] font-bold">Imagen del plato (opcional)</span><ImagePicker images={edit.imagen ? [edit.imagen] : []} onChange={(v) => setEdit({ ...edit, imagen: v[0] ?? '' })} kind="dish" max={1} /></div>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="h-5 w-5 accent-[#D80062]" checked={!!edit.activo} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Visible en el inicio</label>
            <Button onClick={() => hacer(() => api.adminGuardarBanner(edit), 'Banner guardado').then(() => setEdit(null)).catch(() => {})} data-testid="guardar-banner">Guardar banner</Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

/* ------------------------------ 11. AVISOS ------------------------------ */
const PLANTILLAS: { publico: 'comensal' | 'mamita'; titulo: string; cuerpo: string }[] = [
  { publico: 'comensal', titulo: '¡Hoy hay nuevos platitos caseros cerca de ti!', cuerpo: '❤️ Entra y descubre lo que cocinaron las mamitas hoy.' },
  { publico: 'mamita', titulo: '¡Recuerda publicar tu platito de hoy!', cuerpo: '👩‍🍳 Los clientes ya están buscando su almuerzo.' },
  { publico: 'comensal', titulo: 'Pide temprano tu almuerzo', cuerpo: '⏰ Las porciones de cada mamita son limitadas: asegura la tuya.' },
]
function Avisos({ sup, hacer, confirmar }: { sup: SupervisorDatos; hacer: Hacer; confirmar: Confirmar }) {
  const [publico, setPublico] = useState<'comensal' | 'mamita' | 'todos'>('comensal')
  const [titulo, setTitulo] = useState('')
  const [cuerpo, setCuerpo] = useState('')
  const n = (publico !== 'mamita' ? sup.comensales.filter((c) => c.estado_cuenta !== 'suspendida').length : 0) + (publico !== 'comensal' ? sup.mamitas.filter((m) => m.estado_cuenta !== 'suspendida').length : 0)
  const enviados = sup.log.filter((l) => l.accion === 'aviso_enviar').slice(0, 8)
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="sup-avisos">
      <Tarjeta titulo="⏰ Alerta de las 11:30 a. m." testid="alerta-1130-admin" className="lg:col-span-2">
        <p className="text-[14px] text-cafe">Todos los días, <b>exactamente a las 11:30 a. m.</b>, MAMAYS muestra sola la alerta <b>«¡Revisa tus pedidos!»</b> a las <b>mamitas</b> y a los <b>comensales</b>, con vibración y la voz leyéndola automáticamente. A la mamita le pregunta si <b>sigue recibiendo pedidos o cierra por hoy</b>. No le llega a la administradora ni a los repartidores, y no aparece a otra hora.</p>
      </Tarjeta>
      <Tarjeta titulo="🔔 Enviar aviso">
        <Chips label="Para quién" valor={publico} onChange={setPublico} opciones={[{ k: 'comensal', t: '👤 Clientes' }, { k: 'mamita', t: '👩‍🍳 Mamitas' }, { k: 'todos', t: 'Todos' }]} />
        <div className="mt-3 space-y-2">
          <input className="field-input" maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" aria-label="Título del aviso" />
          <textarea className="field-input min-h-20" maxLength={300} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} placeholder="Mensaje" aria-label="Mensaje del aviso" />
        </div>
        <p className="mt-2 text-[12.5px] text-gris">Le llegará a <b>{n}</b> {n === 1 ? 'persona' : 'personas'} en sus avisos.</p>
        <Button className="mt-3" disabled={titulo.trim().length < 3} data-testid="enviar-aviso" onClick={() => confirmar({ titulo: 'Enviar aviso', boton: `Sí, enviar a ${n}`, detalle: <><b>📢 {titulo}</b><br />{cuerpo}<br /><span className="text-gris">Para {publico === 'todos' ? 'todos' : publico === 'mamita' ? 'las mamitas' : 'los clientes'} ({n}).</span></>,
          accion: () => hacer(() => api.adminEnviarAviso(publico, titulo, cuerpo), 'Aviso enviado 📢').then(() => { setTitulo(''); setCuerpo('') }) })}>Enviar aviso</Button>
        <h3 className="mt-4 text-[13px] font-extrabold">Plantillas</h3>
        <ul className="mt-1 space-y-1.5">{PLANTILLAS.map((p) => <li key={p.titulo}><button onClick={() => { setPublico(p.publico); setTitulo(p.titulo); setCuerpo(p.cuerpo) }} className="w-full rounded-2xl bg-guinda-50 px-3 py-2 text-left text-[13px]"><b>{p.publico === 'mamita' ? '👩‍🍳 Mamitas' : '👤 Clientes'}:</b> {p.titulo}</button></li>)}</ul>
      </Tarjeta>
      <Tarjeta titulo="📬 Últimos avisos enviados">
        {enviados.length === 0 ? <p className="text-[13px] text-gris">Aún no envías avisos.</p> : (
          <ul className="space-y-2">{enviados.map((l) => <li key={l.id} className="rounded-2xl bg-crema-200 p-2.5 text-[13px]"><b>{l.objetivo}</b><div className="text-[12px] text-gris">{fechaHora(l.created_at)} · {String(l.detalle.personas ?? '')} personas · {l.detalle.publico === 'mamita' ? 'mamitas' : l.detalle.publico === 'todos' ? 'todos' : 'clientes'}</div></li>)}</ul>
        )}
        <p className="mt-3 text-[12px] text-gris">Además, la app manda avisos automáticos: pedido aceptado, en camino, monedas ganadas, cierre de pedidos…</p>
      </Tarjeta>
    </div>
  )
}

/* ------------------------------ 12. REPORTES ------------------------------ */
function Reportes({ datos, sup }: { datos: AdminDatos; sup: SupervisorDatos }) {
  const ent = datos.pedidos.filter((o) => o.status === 'entregado')
  const zonas = Object.entries(datos.pedidos.reduce<Record<string, number>>((a, o) => ({ ...a, [o.comensal_zone ?? 'Sin zona']: (a[o.comensal_zone ?? 'Sin zona'] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 6)
  const mejores = [...sup.mamitas].filter((m) => m.rating != null).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 5)
  const masVentas = [...sup.mamitas].sort((a, b) => b.ventas - a.ventas).slice(0, 5)
  const platosValorados = [...sup.platos].filter((p) => p.rating != null).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 5)
  const semanas = Array.from({ length: 4 }, (_, i) => { const hasta = Date.now() - i * 7 * 86400_000, desde = hasta - 7 * 86400_000; return { k: String(i), eje: i === 0 ? 'Esta' : `−${i}`, t: i === 0 ? 'Esta semana' : `Hace ${i} semana${i > 1 ? 's' : ''}`, v: ent.filter((o) => { const t = Date.parse(o.created_at); return t >= desde && t < hasta }).reduce((a, o) => a + o.total, 0) } }).reverse()
  return (
    <div className="space-y-4" data-testid="sup-reportes">
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="📈 Ventas por semana"><BarrasV datos={semanas} formato={(v) => `S/${Math.round(v)}`} alto={120} etiqueta="Ventas por semana" /></Tarjeta>
        <Tarjeta titulo="👩‍🍳 Mejor valoradas"><BarrasH filas={mejores.map((m) => ({ k: m.full_name, v: m.rating ?? 0 }))} formato={(v) => `${v.toFixed(1)} 🫕`} /></Tarjeta>
        <Tarjeta titulo="📍 Zonas con más pedidos"><BarrasH filas={zonas.map(([z, v]) => ({ k: z, v }))} formato={(v) => `${v}`} /></Tarjeta>
        <Tarjeta titulo="💰 Mamitas con más ventas"><BarrasH filas={masVentas.map((m) => ({ k: m.full_name, v: m.ventas }))} formato={soles} /></Tarjeta>
        <Tarjeta titulo="🍲 Platitos mejor valorados"><BarrasH filas={platosValorados.map((p) => ({ k: p.name, v: p.rating ?? 0, nota: p.mamita_name }))} formato={(v) => `${v.toFixed(1)} 🍴`} /></Tarjeta>
      </div>
      <h2 className="pt-2 text-[13px] font-extrabold text-gris">ANÁLISIS DETALLADO</h2>
      <AdminPanel modo="reportes" />
    </div>
  )
}

/* ------------------------------ 13. CONFIGURACIÓN ------------------------------ */
function Configuracion({ ir }: { ir: (s: Sec, e?: Record<string, string>) => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="sup-config">
      <div className="space-y-4"><AdminPanel modo="config" /></div>
      <div className="space-y-4">
        <Tarjeta titulo="🪙 Monedas y recompensas"><p className="text-[13px] text-gris">Regla «S/ 1 = N monedas», bono de primera compra y premios.</p><Button className="mt-2" variant="secondary" onClick={() => ir('monedas')}>Abrir monedas</Button></Tarjeta>
        <Tarjeta titulo="🔔 Notificaciones"><p className="text-[13px] text-gris">Avisos masivos a clientes o mamitas.</p><Button className="mt-2" variant="secondary" onClick={() => ir('avisos')}>Abrir avisos</Button></Tarjeta>
        <Tarjeta titulo="💳 Métodos de pago"><ul className="space-y-1 text-[13px]"><li>✓ Un solo número para todos los pedidos: <b>{PAGO_MAMAYS.numeroTexto}</b> ({PAGO_MAMAYS.titular})</li><li>✓ Se paga por Yape o por Plin (cuenta Plin; Yape también le envía)</li><li>✓ El comensal adjunta la captura y el código de verificación</li><li className="text-gris">✗ Sin tarjeta ni efectivo</li></ul></Tarjeta>
        <Tarjeta titulo="📍 Zonas de cobertura"><div className="flex flex-wrap gap-1.5">{ZONAS.map((z) => <span key={z} className="rounded-full bg-guinda-50 px-2.5 py-1 text-[12px] font-semibold text-guinda">{z}</span>)}</div></Tarjeta>
        <Tarjeta titulo="🍲 Categorías"><div className="flex flex-wrap gap-1.5">{CATEGORIAS.map((c) => <span key={c} className="rounded-full bg-crema-200 px-2.5 py-1 text-[12px] font-semibold">{c}</span>)}</div></Tarjeta>
        <Tarjeta titulo="🥕 Ingredientes con ícono"><p className="text-[22px] leading-relaxed" aria-label="Ingredientes">{INGREDIENTES.map((i) => <span key={i.key} title={i.label}>{i.emoji} </span>)}</p><p className="text-[12px] text-gris">Las mamitas también pueden escribir los suyos: la app les crea su ícono.</p></Tarjeta>
        <Tarjeta titulo="💪 Información nutricional"><ul className="grid grid-cols-2 gap-1 text-[13px]">{NUTRIENTES.map((n) => <li key={n.key}>{n.emoji} {n.label}</li>)}</ul></Tarjeta>
        <Tarjeta titulo="📄 Políticas y términos"><ul className="space-y-1 text-[13px]"><li>• Normas de seguridad para «Comer en casa de mamita» (las acepta el cliente antes de pedir)</li><li>• Comisión de MAMAYS: 15 % del precio de los platitos; la mamá recibe el 85 % (se muestra antes de publicar)</li><li>• Delivery con aliados: se paga aparte, directo al número del aliado</li><li>• Datos privados: la dirección de la mamita solo se comparte al aceptar un pedido</li></ul></Tarjeta>
      </div>
    </div>
  )
}

/* ------------------------------ 14. HISTORIAL ------------------------------ */
function Historial({ log }: { log: AccionAdmin[] }) {
  const [q, setQ] = useState('')
  const lista = log.filter((l) => !q || `${l.accion} ${l.objetivo} ${l.admin_nombre} ${ACCIONES[l.accion] ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const detalle = (l: AccionAdmin) => {
    if (l.accion === 'config') return Object.entries(l.detalle).map(([k2, v]) => { const x = v as { antes?: unknown; ahora?: unknown }; return `${k2.replace(/_/g, ' ')}: ${JSON.stringify(x.antes)} → ${JSON.stringify(x.ahora)}` }).join(' · ')
    const n = (l.detalle.nota ?? l.detalle.motivo ?? l.detalle.texto) as string | undefined
    return n ? `«${n}»` : ''
  }
  return (
    <div className="space-y-3" data-testid="sup-historial">
      <p className="flex items-center gap-2 rounded-2xl bg-white p-3 text-[13px] text-gris"><ShieldCheck size={18} className="text-guinda" /> Quién hizo cada cambio y cuándo. Nadie puede borrar este historial.</p>
      <Buscador valor={q} onChange={setQ} placeholder="Buscar en el historial…" />
      {lista.length === 0 ? <Vacio texto="Aún no hay acciones registradas." /> : (
        <ol className="space-y-2">
          {lista.map((l) => (
            <li key={l.id} className="rounded-2xl border border-borde bg-white p-3" data-testid="accion-historial">
              <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[14px]">{ACCIONES[l.accion] ?? l.accion}</b><span className="text-[12px] text-gris">{fechaHora(l.created_at)}</span></div>
              <div className="text-[13px]">{l.objetivo}</div>
              {detalle(l) && <div className="mt-0.5 break-words text-[12px] text-gris">{detalle(l)}</div>}
              <div className="mt-1 flex items-center gap-1 text-[11.5px] text-gris"><UserRound size={12} /> {l.admin_nombre || 'Administrador'}</div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}


/* ------------------------------ v7.0 · REPARTIDORES ALIADOS ------------------------------ */
const MOTIVO_TXT: Record<string, string> = { no_responde: '📵 Comensal no responde', direccion_incorrecta: '📍 Dirección incorrecta', no_esta_listo: '⏳ Pedido no está listo', otro: '❓ Otro problema' }
function Repartidores() {
  const { toast } = useToast()
  const [d, setD] = useState<AdminRepartidores | null>(null)
  const [suspender, setSuspender] = useState<RepartidorAdmin | null>(null)
  const [nota, setNota] = useState('')
  const [foto, setFoto] = useState<string | null>(null)
  const cargar = useCallback(() => api.adminRepartidores().then(setD).catch((e) => toast(mensajeError(e), 'error')), [toast])
  useEffect(() => { cargar(); const t = setInterval(cargar, 20000); return () => clearInterval(t) }, [cargar])
  const estado = async (r: RepartidorAdmin, e: 'activa' | 'suspendida', n = '') => {
    try { await api.adminRepartidorEstado(r.id, e, n); toast(e === 'activa' ? `${r.full_name} ya puede tomar pedidos 🛵` : 'Cuenta suspendida'); setSuspender(null); setNota(''); cargar() }
    catch (er) { toast(mensajeError(er), 'error') }
  }
  if (!d) return <Loading />
  const pct = d.entregas_aliados ? Math.round((100 * d.entregas_a_tiempo) / d.entregas_aliados) : null
  const pend = d.repartidores.filter((r) => r.estado_cuenta === 'en_revision')
  return (
    <div className="space-y-4" data-testid="sup-repartidores">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi emoji="⏱️" label="Entregas a tiempo" valor={pct == null ? '—' : `${pct} %`} nota={`${d.entregas_a_tiempo} de ${d.entregas_aliados} (12:30–1:30)`} testid="kpi-a-tiempo" />
        <Kpi emoji="🛵" label="Repartidores activos" valor={String(d.repartidores.filter((r) => r.estado_cuenta === 'activa').length)} />
        <Kpi emoji="🕓" label="Por aprobar" valor={String(pend.length)} alerta={pend.length > 0} />
        <Kpi emoji="⚠️" label="Reportes abiertos" valor={String(d.reportes.filter((r) => !r.resuelto).length)} alerta={d.reportes.some((r) => !r.resuelto)} />
      </div>
      <Tarjeta titulo="🛵 Repartidores aliados">
        {d.repartidores.length === 0 ? <Vacio texto="Aún no hay repartidores registrados." /> : (
          <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {d.repartidores.map((r) => {
              const al = aliadoPorId(r.aliado)
              return (
                <li key={r.id} className="rounded-[20px] border border-borde bg-white p-3.5" data-testid="repartidor-admin">
                  <div className="flex items-center gap-2.5">
                    {al && <img src={al.logo} alt="" className="h-10 w-10 rounded-xl object-contain" />}
                    <div className="min-w-0 flex-1"><b className="block truncate">{r.full_name}</b><span className="text-[12.5px] text-gris">📞 {r.phone}{r.placa ? ` · 🏍️ ${r.placa}` : ''} · {al?.nombre ?? '—'}</span></div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold ${r.estado_cuenta === 'activa' ? 'bg-[#e8f5ee] text-[#1d6b41]' : r.estado_cuenta === 'suspendida' ? 'bg-[#fde8e8] text-[#a32020]' : 'bg-[#FFF6E0] text-[#7a5a10]'}`}>{r.estado_cuenta === 'activa' ? 'Activo' : r.estado_cuenta === 'suspendida' ? 'Suspendido' : 'Por aprobar'}</span>
                  </div>
                  <p className="mt-2 text-[12.5px] text-cafe">{r.entregas} entregas · {r.entregas ? Math.round((100 * r.a_tiempo) / r.entregas) : 0} % a tiempo · tarifas {soles(r.tarifas)}{r.activo ? ` · 🛵 en ruta con ${r.activo}` : ''}</p>
                  <div className="mt-2 flex gap-2">
                    {r.estado_cuenta !== 'activa' && <Button full={false} className="!min-h-[40px] !py-1.5 !text-[13.5px]" onClick={() => estado(r, 'activa')} data-testid="aprobar-repartidor">{r.estado_cuenta === 'suspendida' ? 'Reactivar' : 'Aprobar'}</Button>}
                    {r.estado_cuenta === 'activa' && <Button variant="danger" full={false} className="!min-h-[40px] !py-1.5 !text-[13.5px]" onClick={() => setSuspender(r)}>Suspender</Button>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Tarjeta>
      <Tarjeta titulo="⚠️ Reportes de los repartidores">
        {d.reportes.length === 0 ? <Vacio texto="Sin reportes. ¡Todo en orden!" /> : (
          <ul className="space-y-2" data-testid="reportes-reparto">
            {d.reportes.map((x) => (
              <li key={x.id} className={`flex items-start gap-3 rounded-2xl p-3 ${x.resuelto ? 'bg-crema-200 opacity-70' : 'bg-[#FFF6E0]'}`}>
                <div className="min-w-0 flex-1 text-[13px]"><b>{MOTIVO_TXT[x.motivo] ?? x.motivo}</b> · <span className="font-mono">{x.code}</span><span className="block text-gris">{x.repartidor} · {new Date(x.created_at).toLocaleString('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</span>{x.nota && <span className="block">“{x.nota}”</span>}</div>
                {!x.resuelto && <button onClick={() => api.adminReporteResuelto(x.id).then(cargar).catch((e) => toast(mensajeError(e), 'error'))} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-guinda shadow-sm">Resuelto</button>}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
      {/* v7.1 · registro de fotos de evidencia de las entregas (fecha y hora) */}
      <Tarjeta titulo="📸 Registro de fotos de entrega">
        {!(d.fotos_entrega ?? []).length ? <Vacio texto="Aún no hay fotos de entrega." /> : (
          <ul className="space-y-2" data-testid="registro-fotos-entrega">
            {(d.fotos_entrega ?? []).map((x) => {
              const f = new Date(x.foto_at)
              return (
                <li key={x.id} className="flex items-center gap-3 rounded-2xl bg-crema-200 p-3" data-testid="foto-registro">
                  <span className="text-[24px]">📸</span>
                  <div className="min-w-0 flex-1 text-[13px] leading-snug">
                    <b className="font-mono">{x.code}</b> · {x.repartidor} ({aliadoPorId(x.aliado)?.nombre ?? x.aliado})
                    <span className="block font-bold text-tinta" data-testid="foto-registro-fecha">{f.toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} · {f.toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit' })}</span>
                    <span className="block text-gris">{x.mamita} → {primerNombre(x.comensal)}{x.direccion ? ` · ${x.direccion}` : ''}</span>
                    <span className="block text-[12px] text-gris">{x.entrega_mamita_at ? '✓ Mamá confirmó' : '… mamá sin confirmar'} · {x.recibido_comensal_at ? '✓ Comensal confirmó' : '… comensal sin confirmar'}</span>
                  </div>
                  <button onClick={() => setFoto(x.foto)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-guinda shadow-sm" data-testid="ver-foto-registro">Ver foto</button>
                </li>
              )
            })}
          </ul>
        )}
      </Tarjeta>
      <Sheet open={!!foto} onClose={() => setFoto(null)} title="Foto de entrega">{foto && <VoucherImage ref_={foto} />}</Sheet>
      <Sheet open={!!suspender} onClose={() => setSuspender(null)} title="Suspender repartidor">
        <p className="text-sm text-gris">Escribe el motivo (lo verá el repartidor).</p>
        <textarea className="field-input mt-3 min-h-20" value={nota} onChange={(e) => setNota(e.target.value)} />
        <Button variant="danger" className="mt-3" onClick={() => suspender && estado(suspender, 'suspendida', nota)} disabled={nota.trim().length < 5}>Suspender</Button>
      </Sheet>
    </div>
  )
}
