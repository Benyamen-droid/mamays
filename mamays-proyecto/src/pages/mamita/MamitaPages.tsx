import { CierrePedidosMamita, VideoPresentacion, videoValido } from '../../components/ConfianzaMamita'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  BookOpen, Camera, MessageCircle, PartyPopper, Check, ChevronDown, ChevronRight, ClipboardList, LocateFixed, DoorOpen, Eye, Heart, Navigation, Pause, Pencil, Phone, PlayCircle, Play, Plus, Store, Target, Trash2, Truck, Users,
} from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { COMISION_PCT, comisionDe, parteMamita, ACTIVE_STATUSES, ALERGENOS, CATEGORIAS, ETIQUETAS, HORARIOS, ZONAS, nextActionLabel, nextStatus } from '../../lib/constants'
import type { DeliveryMode, Dish, DishView, Extra, Order, Review } from '../../lib/types'
import { celularValido, comprimirImagen, fechaHora, hora, primerNombre, soles } from '../../lib/format'
import { RouteCard } from '../../components/RouteCard'
import fotoOlla from '../../assets/olla-real.jpg'
import { IngredientePicker, NutricionInput } from '../../components/Nutricion'
import { alergenosDe, claveParaTexto, deducirIconos, iconoExtra, ingrediente } from '../../lib/ingredientes'
import { getMyLocation } from '../../lib/route'
import { ReviewItem } from '../../components/reviews'
import { PrimerosPasos } from './MamitaHelp'
import { CalificarComensal, MiDesempeno, NormasCasa } from './Desempeno'
import { Ollitas, PlatoMesa, Tenedores } from '../../components/Cocina'
import type { Reputacion } from '../../lib/types'
import { OrderItems, OrderTotals, StatusBadge, VoucherImage } from '../../components/orders'
import { AdornosColgantes } from '../../components/Navidad'
import { SeguimientoReparto } from '../../components/SeguimientoReparto'
import { ConfirmarEntregaMamita, EntregaConfirmada } from '../../components/EntregaReparto'
import {
  Avatar, Button, Card, CheckGrid, DishPhoto, EmptyState, Eyebrow, Field, ImagePicker, Loading, PageTitle, Screen, Segmented, Sheet, Stepper,
} from '../../components/ui'

const limaDay = (iso: string | Date) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const isToday = (iso: string) => limaDay(iso) === limaDay(new Date())

/* ===================== INICIO (DASHBOARD) ===================== */
export function MamitaHome() {
  const { profile } = useAuth()
  const [dishes, setDishes] = useState<DishView[] | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const load = useCallback(async () => {
    const [d, o] = await Promise.all([api.listMyDishes().catch(() => []), api.listMyOrders().catch(() => [])])
    setDishes(d); setOrders(o)
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load])
  const visibles = orders.filter((o) => o.status !== 'reservado' && o.status !== 'expirado')
  const porAtender = visibles.filter((o) => ['enviado', 'aceptado', 'preparando', 'listo', 'en_camino'].includes(o.status)).length
  const nuevos = visibles.filter((o) => o.status === 'enviado').length
  const ventasHoy = visibles.filter((o) => o.status === 'entregado' && isToday(o.created_at)).reduce((a, o) => a + o.total, 0)
  const sinStock = (dishes ?? []).filter((d) => !d.paused && d.available === 0).length
  const [monedas, setMonedas] = useState<number | null>(null)
  const [cumple, setCumple] = useState(false)
  const bannerIdx = new Date().getDate() % BANNERS.length
  useEffect(() => {
    api.misMonedas().then((m) => setMonedas(m.saldo)).catch(() => {})
    api.regaloCumpleanos().then((ok) => { setCumple(ok); if (ok) api.misMonedas().then((m) => setMonedas(m.saldo)).catch(() => {}) }).catch(() => {})
  }, [])

  return (
    <Screen>
      <div className="hero-coral -mx-5 -mt-5 mb-4 rounded-b-[30px] px-5 pb-6 pt-5 text-white lg:mx-0 lg:mt-0 lg:mb-7 lg:rounded-[30px] lg:px-9 lg:pb-8 lg:pt-7">
        <AdornosColgantes />
        <div className="relative z-[1] flex items-center gap-3">
          <div className="rounded-full ring-4 ring-white/40"><Avatar name={profile!.full_name} url={profile!.avatar_url} size={58} /></div>
          <div className="min-w-0">
            <h1 className="font-serif text-[24px] font-extrabold leading-tight">Hola, mamita {primerNombre(profile!.full_name)} ❤️</h1>
            <p className="text-[14px] text-white/90">Qué bueno tenerte aquí.</p>
          </div>
        </div>
        {cumple && (
          <div className="relative z-[1] mt-4 flex items-center gap-3 rounded-[20px] bg-white/15 p-3" data-testid="saludo-cumple">
            <span className="text-[34px]" aria-hidden>🎂</span>
            <p className="text-[13.5px] leading-snug"><b className="block text-[15px]">¡Feliz cumpleaños, mamita!</b>MAMAYS te regaló 20 monedas para celebrar contigo ❤️</p>
          </div>
        )}
        {/* «Tu cocina hoy» */}
        <div className="relative z-[1] mt-4 rounded-[24px] bg-white p-3 text-tinta shadow-[0_14px_30px_-18px_rgb(60_10_10/0.9)]" data-testid="tu-cocina-hoy">
          <p className="px-1 font-serif text-[17px] font-bold">Tu cocina hoy</p>
          <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
            {([['🍲', dishes ? dishes.filter((d) => !d.paused).length : '—', 'Platitos publicados'], ['📦', visibles.filter((o) => isToday(o.created_at)).length, 'Pedidos de hoy'],
              ['💰', soles(ventasHoy).replace('S/ ', 'S/'), 'Ventas de hoy'], ['🪙', monedas ?? '—', 'Monedas']] as const).map(([e, v, l]) => (
              <div key={l} className="rounded-[16px] bg-guinda-50 px-1 py-2.5">
                <div className="text-[20px] leading-none" aria-hidden>{e}</div>
                <div className="mt-1 truncate text-[15px] font-extrabold leading-tight text-tinta">{v}</div>
                <div className="mt-0.5 text-[10px] font-semibold leading-tight text-gris">{l}</div>
              </div>
            ))}
          </div>
          {porAtender > 0 && <p className="mt-2 px-1 text-[12px] text-gris">Tienes <b className="text-guinda">{porAtender} por atender</b> ahora mismo.</p>}
        </div>
      </div>
      {/* v7.5 · en PC: a la izquierda el día de hoy, a la derecha qué quieres hacer */}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div>
      <CierrePedidosMamita />
      {nuevos > 0 && (
        <Link to="/mamita/pedidos" className="rise mb-4 flex items-center gap-3 rounded-2xl bg-guinda p-4 text-white shadow-lg">
          <span className="relative flex h-3 w-3"><span className="absolute h-full w-full animate-ping rounded-full bg-white/70" /><span className="relative h-3 w-3 rounded-full bg-white" /></span>
          <span className="flex-1 font-bold">{nuevos === 1 ? 'Tienes 1 pedido nuevo' : `Tienes ${nuevos} pedidos nuevos`}</span><ChevronRight />
        </Link>
      )}
      {dishes && <PrimerosPasos dishCount={dishes.length} />}
      {sinStock > 0 && <p className="mb-3 rounded-2xl bg-[#fff4ea] p-3 text-sm text-[#9a4b0f]">{sinStock} plato(s) sin porciones. Actualízalos en <Link to="/mamita/platos" className="font-bold underline">Mis platitos</Link>.</p>}

      {/* banner coral con foto: invitación a publicar */}
      <Link to="/mamita/platos/nuevo" className="hero-coral relative flex min-h-[132px] items-stretch overflow-hidden rounded-[26px] text-white" data-testid="banner-mamita">
        <div className="relative z-[1] flex flex-1 flex-col justify-center p-4 pr-1">
          <p className="font-serif text-[20px] font-extrabold leading-[1.1]">{BANNERS[bannerIdx][0]}</p>
          <p className="mt-1 text-[12.5px] text-white/90">{BANNERS[bannerIdx][1]}</p>
          <span className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-extrabold text-guinda">Publicar mi platito <ChevronRight size={14} /></span>
        </div>
        <div className="relative w-[38%] max-w-[150px] shrink-0" aria-hidden>
          <img src={fotoOlla} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ maskImage: 'linear-gradient(90deg, transparent 0%, #000 35%)', WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 35%)' }} />
          <span className="vapor-banner left-[45%]" /><span className="vapor-banner left-[70%]" />
        </div>
      </Link>

      </div>
      <div>
      <h2 className="mb-3 mt-6 font-serif text-[21px] font-bold text-tinta lg:mt-0">¿Qué quieres hacer hoy?</h2>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3" data-testid="acciones-mamita">
        {([['🍲', 'Publicar mi platito', '/mamita/platos/nuevo', 'Cuéntanos qué cocinaste'], ['📦', 'Mis pedidos', '/mamita/pedidos', porAtender ? `${porAtender} por atender` : 'Quién espera tus delicias'],
          ['💰', 'Mis ventas', '/mamita/ventas', 'Cuánto ganaste'], ['🫕', 'Mi desempeño', '/mamita/perfil?tab=desempeno', 'Tus ollitas y opiniones'],
          ['🪙', 'Mis monedas', '/mamita/monedas', 'Premios para tu cocina'], ['👩', 'Mi perfil', '/mamita/perfil', 'Tus datos y tu casa']] as const).map(([e, t, to, sub], i) => (
          <Link key={t} to={to} className={`flex flex-col gap-2 rounded-[22px] p-4 ${i === 0 ? 'bg-guinda text-white shadow-[0_14px_28px_-14px_rgb(216_0_98/0.9)]' : 'tarjeta'}`}>
            <span className={`grid h-12 w-12 place-items-center rounded-2xl text-[26px] ${i === 0 ? 'bg-white/20' : 'bg-guinda-50'}`} aria-hidden>{e}</span>
            <span><b className={`block text-[15px] leading-tight ${i === 0 ? '' : 'text-tinta'}`}>{t}</b><span className={`text-[11.5px] ${i === 0 ? 'text-white/85' : 'text-gris'}`}>{sub}</span></span>
          </Link>
        ))}
      </div>
      <div className="mt-5 space-y-3">
        <MenuRow to="/mamita/platos" icon={<Target />} title="Mis platitos" text="Mira y administra lo que tienes publicado" />
        <MenuRow to="/mamita/eventos" icon={<PartyPopper />} title="Pedidos para eventos" text="Cumpleaños, reuniones y graduaciones que te piden" />
        <MenuRow to="/mamita/mensajes" icon={<MessageCircle />} title="Mensajes" text="Responde las dudas de tus comensales" />
        <MenuRow to="/mamita/bienvenida?ver=1" icon={<PlayCircle />} title="Bienvenida y tu guía" text="Vuelve a ver el video y tus tarjetas" />
        <MenuRow to="/mamita/guia" icon={<BookOpen />} title="Guía de uso" text="Aprende paso a paso a usar MAMAYS" />
      </div>
      </div>
      </div>
    </Screen>
  )
}
const BANNERS = [
  ['¿Qué vas a cocinar hoy?', 'Publica tu platito y déjalo que hable por ti.'],
  ['Tu sazón puede llegar a más hogares.', 'Una buena foto hace que te pidan más.'],
  ['Publica tu platito y déjalo que hable por ti.', 'Los comensales de tu zona lo ven al instante.'],
] as const
const MenuRow = ({ to, icon, title, text }: { to: string; icon: React.ReactNode; title: string; text: string }) => (
  <Link to={to} className="flex items-center gap-4 rounded-[20px] border border-borde bg-white p-4">
    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-crema-200 text-guinda">{icon}</span>
    <span className="flex-1"><span className="block font-bold">{title}</span><span className="text-xs text-gris">{text}</span></span>
    <ChevronRight className="text-cafe" />
  </Link>
)

/* ===================== MIS PLATOS ===================== */
export function MyDishes() {
  const [dishes, setDishes] = useState<DishView[] | null>(null)
  const { toast } = useToast()
  const load = useCallback(() => api.listMyDishes().then(setDishes).catch((e) => { toast(mensajeError(e), 'error'); setDishes([]) }), [toast])
  useEffect(() => { load() }, [load])

  async function patch(d: DishView, p: Partial<Dish>) {
    setDishes((xs) => xs?.map((x) => (x.id === d.id ? { ...x, ...p, available: Math.max(0, (p.portions ?? x.portions) - x.sold - x.reserved) } : x)) ?? null)
    try { await api.saveDish({ ...stripView(d), ...p }) } catch (e) { toast(mensajeError(e), 'error'); load() }
  }

  return (
    <Screen>
      <PageTitle eyebrow="Tus sabores" title="¡Vamos a publicar tus platitos!" text="Elige cada mañana cuántos platos ofreces (tu stock) para que nadie se quede con las ganas." />
      <Link to="/mamita/platos/nuevo"><Button><Plus size={18} /> Publicar un nuevo platito</Button></Link>
      {!dishes ? <Loading /> : dishes.length === 0 ? (
        <EmptyState icon={<Target />} title="Aún no publicas platitos" text="Publica tu primer plato del día y los comensales de tu zona lo verán al instante." />
      ) : (
        <div className="mt-5 space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
          {dishes.map((d) => (
            <article key={d.id} className="tarjeta overflow-hidden">
              <div className="flex">
                <div className="relative w-36 shrink-0">
                  <PlatoMesa src={d.photos[0]} alt={d.name} className="absolute inset-0" plato={80} />
                </div>
                <div className="flex-1 p-3.5">
                  <div className="flex items-start justify-between">
                    <div className="eyebrow !text-[10px]">{d.category}</div>
                    <Link to={`/mamita/platos/${d.id}`} aria-label={`Editar ${d.name}`} className="-mr-1 -mt-1 grid h-9 w-9 place-items-center rounded-full bg-crema text-guinda"><Pencil size={16} /></Link>
                  </div>
                  <div className="font-bold leading-tight">{d.name}</div>
                  <div className="font-bold text-guinda">{soles(d.price)}</div>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${d.paused ? 'bg-[#eee8e6] text-gris' : d.available === 0 ? 'bg-[#fde8e8] text-[#a32020]' : 'bg-[#e8f5ee] text-ok'}`}>
                    {d.paused ? 'PAUSADO' : d.available === 0 ? 'AGOTADO' : 'DISPONIBLE'}
                  </span>
                  <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-crema p-2 text-center">
                    {[['Stock', d.portions], ['Vendidas', d.sold], ['Reserv.', d.reserved], ['Dispon.', d.available]].map(([k, v]) => (
                      <div key={k}><div className="text-[9px] text-gris">{k}</div><div className="text-sm font-bold">{v}</div></div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-borde px-3.5 py-2">
                <span className="flex items-center gap-2"><span className="text-[12px] font-bold text-gris">Stock</span><Stepper value={d.portions} min={d.sold + d.reserved} max={200} label="platos" onChange={(n) => patch(d, { portions: n })} /></span>
                <button onClick={() => patch(d, { paused: !d.paused })} className="inline-flex items-center gap-1 text-sm font-bold text-guinda">
                  {d.paused ? <><Play size={15} /> Reanudar</> : <><Pause size={15} /> Pausar</>}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </Screen>
  )
}

function stripView(d: DishView): Partial<Dish> {
  const { sold: _s, reserved: _r, available: _a, mamita_name: _n, mamita_zone: _z, mamita_rating: _mr, rating: _rt, ...rest } = d
  void _s; void _r; void _a; void _n; void _z; void _mr; void _rt
  return rest
}

/* ===================== PUBLICAR / EDITAR PLATO ===================== */
export function DishForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const [f, setF] = useState<Partial<Dish> | null>(id ? null : {
    name: '', description: '', category: 'Tradicional', price: undefined, portions: 5, ingredients: '', allergens: [], tags: [],
    delivery_mode: 'ambos', delivery_cost: null, available_from: '11:30', available_to: '15:00', conservation: '', photos: [], paused: false,
    extras: [], dine_in: false, ingredient_icons: [], nutrition: {},
  })
  const [comprometidos, setComprometidos] = useState(0)
  const [priceText, setPriceText] = useState('')
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  // v7.0: MAMAYS retiene un % del precio (15 % por defecto); la mamá recibe el resto
  const [comisionPct, setComisionPct] = useState(COMISION_PCT)
  useEffect(() => { api.comisionPct().then((p) => setComisionPct(p > 2 ? p : COMISION_PCT)).catch(() => {}) }, [])

  useEffect(() => {
    if (!id) return
    api.getDish(id).then((d) => {
      if (!d) return nav('/mamita/platos')
      // v5.1: el texto antiguo de ingredientes pasa a íconos (de galería o propios con su ícono generado)
      const iconos = [...(d.ingredient_icons ?? [])]
      for (const item of (d.ingredients ?? '').split(/[,;\n]| y /).map((x) => x.trim()).filter((x) => x.length >= 2)) {
        const deGaleria = deducirIconos(item)
        if (deGaleria.length) { if (!(d.ingredient_icons ?? []).length) deGaleria.filter((k) => !iconos.includes(k)).forEach((k) => iconos.push(k)); continue }
        const k = claveParaTexto(item)
        if (k && !iconos.includes(k)) iconos.push(k)
      }
      setF({ ...stripView(d), ingredient_icons: iconos.slice(0, 24) }); setPriceText(String(d.price)); setComprometidos(d.sold + d.reserved)
    })
  }, [id, nav])
  if (!f) return <Screen><Loading /></Screen>
  const set = <K extends keyof Dish>(k: K, v: Dish[K]) => setF((x) => ({ ...x!, [k]: v }))

  function validate() {
    const e: Record<string, string> = {}
    const price = Number(priceText.replace(',', '.'))
    if ((f!.name ?? '').trim().length < 2) e.name = 'Ponle nombre a tu plato.'
    if (!(price > 0 && price <= 500)) e.price = 'Precio entre S/ 0.10 y S/ 500.'
    if ((f!.ingredients ?? '').trim().length < 3 && !(f!.ingredient_icons ?? []).length) e.ingredients = 'Los ingredientes son obligatorios: toca los íconos de lo que lleva tu platito, o escribe los que no estén (ayudan a quienes tienen alergias).'
    const stock = f!.portions ?? 0
    if (!(Number.isInteger(stock) && stock >= 1 && stock <= 200)) e.portions = 'Indica cuántos platos vas a ofrecer (de 1 a 200).'
    else if (stock < comprometidos) e.portions = `Ya vendiste o reservaron ${comprometidos}: el stock no puede ser menor.`
    if ((f!.available_from ?? '') >= (f!.available_to ?? '')) e.horario = 'La hora final de entrega debe ser después de la hora de inicio.'
    if ((f!.extras ?? []).some((x) => x.name.trim().length < 2 || !(x.price >= 0 && x.price <= 50))) e.extras = 'Cada extra necesita nombre y un precio entre S/ 0 y S/ 50.'
    if (!f!.photos?.length) e.photos = 'Agrega al menos una foto: los platos con foto se piden más.'
    setErrs(e)
    return Object.keys(e).length === 0
  }

  async function save() {
    if (!validate()) return toast('Revisa los campos marcados', 'error')
    setBusy(true)
    try {
      // si solo eligió íconos, el texto de ingredientes se arma solo con sus nombres
      const iconos = f!.ingredient_icons ?? []
      const texto = iconos.length ? iconos.map((k) => ingrediente(k)?.label.toLowerCase()).filter(Boolean).join(', ') : f!.ingredients
      await api.saveDish({ ...f, ingredients: texto, price: Number(priceText.replace(',', '.')),
        // v7.0: el delivery lo cobran los aliados según la zona del comensal
        delivery_cost: f!.delivery_mode === 'recojo' ? null : 0 })
      toast(id ? 'Plato actualizado' : '¡Plato publicado! Ya lo ven los comensales.')
      nav('/mamita/platos')
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  async function remove() {
    try { await api.deleteDish(id!); toast('Plato eliminado', 'info'); nav('/mamita/platos') } catch (e) { toast(mensajeError(e), 'error') }
  }

  return (
    <Screen nav={false}>
      <PageTitle eyebrow={id ? 'Editar platito' : 'Nuevo platito'} title={id ? f.name || 'Editar platito' : 'Publica tu platito'} text={id ? 'Actualiza lo que haga falta.' : 'Cuéntanos qué preparaste hoy.'}>
        <Link to="/mamita/platos" className="inline-flex items-center gap-1 text-[13px] font-bold text-white/90"><ChevronRight size={16} className="rotate-180" /> Mis platitos</Link>
      </PageTitle>
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0 lg:[&>button]:col-span-2 lg:[&>button]:mx-auto lg:[&>button]:w-full lg:[&>button]:max-w-[520px]">
        <Seccion n={1} titulo="Foto" sub="Una foto grande y bonita hace que te pidan más.">
          <Field label="Fotos del plato" error={errs.photos} hint="Hasta 4. La primera es la portada.">
            <ImagePicker images={f.photos ?? []} onChange={(v) => set('photos', v)} kind="dish" />
          </Field>
          {(f.photos ?? []).length > 0 && (
            <div data-testid="vista-mesa">
              <p className="mb-1.5 text-[12.5px] font-bold text-gris">Así se verá tu platito servido 🍽️</p>
              <PlatoMesa src={f.photos![0]} alt={f.name || 'Tu platito'} className="h-44 rounded-[20px]" plato={58} />
            </div>
          )}
        </Seccion>
        <Seccion n={2} titulo="Nombre y precio">
          <Field label="Nombre del plato" error={errs.name}><input className="field-input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej. Pollo a la plancha" /></Field>
          <Field label="Descripción" optional><textarea className="field-input min-h-20" value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="¿Qué lo hace especial?" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría"><select className="field-input" value={f.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Precio (S/)" error={errs.price}><input className="field-input !text-[18px] !font-extrabold !text-guinda" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} placeholder="15.00" /></Field>
          </div>
          {Number(priceText.replace(',', '.')) > 0 && <p className="rounded-2xl bg-guinda-50 px-3 py-2 text-[12.5px] text-cafe" data-testid="vista-comision">
            Por cada platito: comensal paga <b>{soles(Number(priceText.replace(',', '.')))}</b> · MAMAYS {comisionPct} % <b>{soles(comisionDe(Number(priceText.replace(',', '.')), comisionPct))}</b> · <b className="text-guinda">para ti ({100 - comisionPct} %) {soles(Number(priceText.replace(',', '.')) - comisionDe(Number(priceText.replace(',', '.')), comisionPct))}</b>. El delivery lo cobra el aliado aparte.</p>}
          <div className={`rounded-[20px] border-2 p-3.5 ${errs.portions ? 'border-[#C62828] bg-[#fff6f6]' : 'border-guinda/25 bg-guinda-50'}`} data-testid="stock-plato">
            <div className="flex items-center justify-between gap-3">
              <span><b className="block text-[15.5px] text-tinta">🍲 ¿Cuántos platos vas a ofrecer?</b><span className="text-[12px] text-gris">Es tu stock: cuando se vendan todos, el platito aparece «agotado».</span></span>
              <Stepper value={f.portions ?? 5} min={Math.max(1, comprometidos)} max={200} label="platos" onChange={(n) => set('portions', n)} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Stock rápido">
              {[5, 10, 15, 20, 30].map((n) => (
                <button key={n} type="button" disabled={n < comprometidos} onClick={() => set('portions', n)}
                  className={`rounded-full px-3 py-1 text-[13px] font-bold disabled:opacity-40 ${f.portions === n ? 'bg-guinda text-white' : 'bg-white text-guinda'}`}>{n}</button>
              ))}
            </div>
            {comprometidos > 0 && <p className="mt-1.5 text-[11.5px] text-gris">Ya vendiste o reservaron {comprometidos}: quedan {Math.max(0, (f.portions ?? 0) - comprometidos)} para pedir.</p>}
            {errs.portions && <p className="mt-1.5 text-[12.5px] font-semibold text-[#C62828]" role="alert">{errs.portions}</p>}
          </div>
        </Seccion>
        <Seccion n={3} titulo="¿Qué lleva tu platito?" sub="Tócalos: el comensal verá estos mismos íconos.">
          <IngredientePicker value={f.ingredient_icons ?? []} onChange={(v) => {
            const antes = f.ingredient_icons ?? []
            const nuevos = v.filter((k) => !antes.includes(k)).map((k) => ingrediente(k)?.label ?? '')
            const alerg = alergenosDe(nuevos).filter((a) => !(f.allergens ?? []).includes(a))
            setF((x) => ({ ...x!, ingredient_icons: v, allergens: alerg.length ? [...(x!.allergens ?? []), ...alerg] : x!.allergens }))
            if (alerg.length) toast(`Marcamos el alérgeno ${alerg.join(' y ')} por lo que lleva. Revísalo abajo.`, 'info')
          }} />
          {errs.ingredients && <p className="text-[12.5px] font-semibold text-[#C62828]" role="alert">{errs.ingredients}</p>}
        </Seccion>
        <Seccion n={4} titulo="Información nutricional" sub="Opcional. Lo que aporta una porción (aproximado).">
          <NutricionInput value={f.nutrition ?? {}} onChange={(v) => set('nutrition', v)} />
        </Seccion>
        <fieldset className="tarjeta p-4">
          <legend className="sr-only">Alérgenos que contiene</legend>
          <p className="mb-3 font-serif text-[19px] font-bold text-tinta">Alérgenos que contiene</p>
          <CheckGrid options={ALERGENOS} value={f.allergens ?? []} onChange={(v) => set('allergens', v)} />
          <p className="mt-2 text-xs text-gris">Si no marcas ninguno, aparecerá como “Sin alérgenos declarados”.</p>
        </fieldset>
        <fieldset className="tarjeta p-4">
          <legend className="sr-only">Etiquetas</legend>
          <p className="mb-3 font-serif text-[19px] font-bold text-tinta">Etiquetas</p>
          <CheckGrid options={ETIQUETAS} value={f.tags ?? []} onChange={(v) => set('tags', v)} />
        </fieldset>

        <div className="tarjeta p-4">
          <div className="mb-3 flex items-center gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-guinda text-[14px] font-extrabold text-white">5</span><h2 className="font-serif text-[19px] font-bold text-tinta">Disponibilidad y entrega</h2></div>
          <Segmented<DeliveryMode> value={f.delivery_mode ?? 'ambos'} onChange={(v) => set('delivery_mode', v)} options={[
            { value: 'delivery', label: 'Solo delivery', icon: <Truck size={18} /> },
            { value: 'recojo', label: 'Comer en casa de mamita', icon: <DoorOpen size={18} /> },
            { value: 'ambos', label: 'Delivery y comer en casa de mamita', icon: <Users size={18} /> },
          ]} />
          {f.delivery_mode !== 'recojo' && (
            <p className="mt-3 rounded-2xl bg-crema-200 p-3 text-[12.5px] text-cafe" data-testid="delivery-aliados-mamita">🛵 El delivery lo hacen nuestros aliados <b>Nodo Delivery</b> y <b>DeliBoy</b>. El comensal elige uno y paga su tarifa según su zona: tú no pones el costo.</p>
          )}
        </div>

        <ExtrasEditor value={f.extras ?? []} onChange={(v) => set('extras', v)} error={errs.extras} />

        <label className="tarjeta flex items-start gap-3 p-4">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-[#D80062]" checked={!!f.dine_in} onChange={(e) => set('dine_in', e.target.checked)} />
          <span className="text-sm"><b className="flex items-center gap-1.5"><DoorOpen size={16} className="text-guinda" /> Ofrezco «Comer en casa de mamita»</b>
            <span className="text-gris">Al comensal le aparecerá la opción de venir a comer a tu mesa. Antes debe aceptar normas de seguridad y convivencia, y tu dirección se comparte solo cuando aceptas.</span></span>
        </label>

        <div className="tarjeta p-4">
          <div className="text-[15px] font-bold">🛵 Horario de entrega de tus pedidos</div>
          <p className="mb-2 text-xs text-gris">¿A qué hora entregas? Los pedidos se reciben en el horario que fija MAMAYS; aquí eliges cuándo los entregas tú.</p>
          <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Horarios de entrega rápidos">
            {HORARIOS.map((hh) => {
              const on = f.available_from === hh.from && f.available_to === hh.to
              return (
                <button key={hh.id} type="button" role="radio" aria-checked={on} onClick={() => setF((x) => ({ ...x!, available_from: hh.from, available_to: hh.to }))}
                  className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${on ? 'border-guinda bg-guinda text-white' : 'border-guinda/25 bg-white text-gris'}`}>
                  {hh.label}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="time" className="field-input" value={f.available_from} onChange={(e) => set('available_from', e.target.value)} aria-label="Entrego desde" />
            <input type="time" className="field-input" value={f.available_to} onChange={(e) => set('available_to', e.target.value)} aria-label="Entrego hasta" />
          </div>
          {errs.horario && <p className="mt-1 text-xs font-semibold text-[#b42323]">{errs.horario}</p>}
          <p className="mt-1 text-xs text-gris">El comensal verá «Horario de entrega» en tu platito y en tu perfil. “Toda la tarde” (12:00 a 6:30 p. m.) atrae a estudiantes que comen entre clases.</p>
        </div>
        <Field label="Conservación" optional><input className="field-input" value={f.conservation} onChange={(e) => set('conservation', e.target.value)} placeholder="Ej. Refrigerar y consumir en 24 h" /></Field>

        <Button onClick={save} loading={busy}>{id ? 'Guardar cambios' : 'Publicar platito'}</Button>
        {id && <Button variant="danger" onClick={() => setConfirmDel(true)}><Trash2 size={16} /> Eliminar plato</Button>}
      </div>
      <Sheet open={confirmDel} onClose={() => setConfirmDel(false)} title="¿Eliminar este plato?">
        <p className="text-sm text-gris">Desaparecerá del menú. Los pedidos anteriores se conservan. Esta acción no se puede deshacer.</p>
        <div className="mt-5 space-y-2"><Button variant="danger" onClick={remove}>Sí, eliminar</Button><Button variant="tertiary" onClick={() => setConfirmDel(false)}>Cancelar</Button></div>
      </Sheet>
    </Screen>
  )
}

/** Sección numerada del formulario «Publica tu platito» */
function Seccion({ n, titulo, sub, children }: { n: number; titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="tarjeta space-y-3 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-guinda text-[14px] font-extrabold text-white">{n}</span>
        <div><h2 className="font-serif text-[19px] font-bold leading-tight text-tinta">{titulo}</h2>{sub && <p className="text-[12.5px] text-gris">{sub}</p>}</div>
      </div>
      {children}
    </section>
  )
}

/** Editor de extras / acompañamientos del plato */
function ExtrasEditor({ value, onChange, error }: { value: Extra[]; onChange: (v: Extra[]) => void; error?: string }) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const sugerencias = ['Gelatina', 'Mazamorra morada', 'Arroz con leche', 'Ensalada fresca', 'Chicha morada', 'Refresco de maracuyá', 'Porción extra de arroz', 'Huevo frito']
  function add(n = name, p = price) {
    const precio = Number(String(p).replace(',', '.'))
    if (n.trim().length < 2 || !(precio >= 0 && precio <= 50) || value.length >= 10) return
    onChange([...value, { id: `x${Date.now().toString(36)}`, name: n.trim(), price: Math.round(precio * 100) / 100 }])
    setName(''); setPrice('')
  }
  return (
    <fieldset className="rounded-[20px] border border-borde bg-white p-4">
      <legend className="px-2 font-semibold">Extras y acompañamientos <span className="text-xs font-normal text-gris">(opcional)</span></legend>
      <p className="-mt-1 text-xs text-gris">El comensal los puede sumar a su plato: postres, gelatina, ensaladas, bebidas…</p>
      {value.length > 0 && (
        <ul className="mt-3 space-y-2">
          {value.map((x) => (
            <li key={x.id} className="flex items-center gap-3 rounded-2xl bg-guinda-50 px-3 py-2 text-sm" data-testid="extra-editor">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[22px] shadow-sm" aria-hidden>{iconoExtra(x.name)}</span>
              <span className="flex-1 font-semibold">{x.name}</span>
              <span className="whitespace-nowrap font-bold text-guinda">+ {soles(x.price)}</span>
              <button type="button" onClick={() => onChange(value.filter((e) => e.id !== x.id))} aria-label={`Quitar ${x.name}`} className="grid h-8 w-8 place-items-center rounded-full text-gris hover:bg-white"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 grid grid-cols-[auto_1fr_90px_auto] items-center gap-2">
        <span className="grid h-[46px] w-[46px] place-items-center rounded-full bg-guinda-50 text-[24px]" aria-hidden title="Su ícono">{name.trim().length >= 2 ? iconoExtra(name) : '🍽️'}</span>
        <input className="field-input !py-2.5" placeholder="Ej. Gelatina" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del extra" maxLength={40} />
        <input className="field-input !py-2.5" placeholder="S/ 2.00" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Precio del extra" />
        <button type="button" onClick={() => add()} className="grid h-[46px] w-[46px] place-items-center rounded-xl bg-guinda text-white disabled:opacity-40" disabled={name.trim().length < 2 || price === ''} aria-label="Agregar extra"><Plus size={18} /></button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {sugerencias.filter((sg) => !value.some((v) => v.name === sg)).slice(0, 6).map((sg) => (
          <button key={sg} type="button" onClick={() => setName(sg)} className="inline-flex items-center gap-1 rounded-full border border-guinda/30 bg-white px-2.5 py-1 text-[12px] font-semibold text-guinda"><span aria-hidden>{iconoExtra(sg)}</span> {sg}</button>
        ))}
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-[#b42323]">{error}</p>}
    </fieldset>
  )
}

/* ===================== PEDIDOS (MAMITA) ===================== */
export function MamitaOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [tab, setTab] = useState<'activos' | 'cerrados'>('activos')
  const [voucher, setVoucher] = useState<string | null>(null)
  const [reject, setReject] = useState<Order | null>(null)
  const [reason, setReason] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rutaId, setRutaId] = useState<string | null>(null)
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const focus = params.get('o')
  const { toast } = useToast()
  const load = useCallback(() => api.listMyOrders().then(setOrders).catch((e) => { toast(mensajeError(e), 'error'); setOrders([]) }), [toast])
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t) }, [load])
  useEffect(() => api.suscribirCambios(() => { void load() }), [load])
  // reputación de cada comensal (tenedores) y los tenedores que ya diste
  const [rep, setRep] = useState<Record<string, Reputacion>>({})
  const [dados, setDados] = useState<Record<string, number>>({})
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const idsComensales = [...new Set((orders ?? []).map((o) => o.comensal_id))].sort().join()
  useEffect(() => { if (idsComensales) api.reputacion(idsComensales.split(',')).then(setRep).catch(() => {}) }, [idsComensales])
  useEffect(() => { api.misCalificacionesAComensales().then(setDados).catch(() => {}) }, [])

  const visibles = useMemo(() => (orders ?? []).filter((o) => o.status !== 'reservado' && o.status !== 'expirado'), [orders])
  // v7.1: un pedido entregado por el repartidor sigue en «Activos» hasta que la mamita confirma «Pedido entregado»
  const porConfirmar = (o: Order) => o.status === 'entregado' && !!o.repartidor_id && !o.entrega_mamita_at
  const activo = (o: Order) => ACTIVE_STATUSES.includes(o.status) || porConfirmar(o)
  const list = visibles.filter((o) => (tab === 'activos' ? activo(o) : !activo(o)))

  async function advance(o: Order) {
    const n = nextStatus(o.status, o.mode)
    if (!n) return
    setBusyId(o.id)
    try { await api.setOrderStatus(o.id, n); toast(nextActionLabel(n, o.mode)); await load() } catch (e) { toast(mensajeError(e), 'error') } finally { setBusyId(null) }
  }
  async function doReject() {
    if (!reject) return
    try {
      await api.setOrderStatus(reject.id, 'rechazado', reason.trim())
      toast(reject.paid_at ? 'Pedido rechazado. Devuelve el pago desde Mercado Pago (Actividad → el pago → Devolver).' : 'Pedido rechazado. Si ya te yapearon, devuelve el dinero.', 'info')
      setReject(null); setReason(''); load()
    }
    catch (e) { toast(mensajeError(e), 'error') }
  }

  return (
    <Screen>
      <PageTitle eyebrow="Pedidos en tiempo real" title="¡Mira quién quiere probar tus platitos!" text="Aquí encontrarás los pedidos que llegan para ti." />
      <div className="mb-4 grid grid-cols-2 rounded-2xl bg-crema p-1">
        {(['activos', 'cerrados'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-xl py-2 text-sm font-bold capitalize ${tab === t ? 'bg-white text-guinda shadow-sm' : 'text-gris'}`}>
            {t} {t === 'activos' && visibles.filter(activo).length > 0 && `(${visibles.filter(activo).length})`}
          </button>
        ))}
      </div>
      {!orders ? <Loading /> : list.length === 0 ? (
        <EmptyState icon={<Heart />} title={tab === 'activos' ? 'Aún no llegaron pedidos' : 'Sin pedidos cerrados'} text={tab === 'activos' ? 'Cuando llegue uno, lo verás aquí al instante.' : 'Los pedidos entregados o cancelados aparecerán aquí.'} />
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
          {list.map((o) => {
            const n = nextStatus(o.status, o.mode)
            return (
              <article key={o.id} className={`rounded-[22px] border bg-white p-4 ${focus === o.id ? 'border-guinda ring-2 ring-guinda/20' : 'border-borde'}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-gris">{o.code}</span><StatusBadge s={o.status} />
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Avatar name={o.comensal_name} size={40} />
                  <div className="flex-1"><div className="text-[11px] text-gris">Comensal</div><div className="font-bold">{o.comensal_name}</div>
                    {rep[o.comensal_id] ? <Tenedores value={rep[o.comensal_id].promedio} count={rep[o.comensal_id].total} size={13} /> : <span className="text-[11px] text-gris">Comensal nuevo · sin tenedores</span>}</div>
                  <div className="text-right text-xs text-gris">{fechaHora(o.created_at)}</div>
                </div>
                <div className="mt-3"><OrderItems o={o} /></div>
                <button type="button" onClick={() => setAbiertos((x) => ({ ...x, [o.id]: !x[o.id] }))} aria-expanded={!!abiertos[o.id]} data-testid="detallitos-pedido"
                  className={`mt-3 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition ${abiertos[o.id] ? 'bg-guinda text-white' : 'bg-guinda-50 text-guinda'}`}>
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${abiertos[o.id] ? 'bg-white/20' : 'bg-white'}`}><ClipboardList size={18} /></span>
                  <span className="min-w-0 flex-1"><b className="block text-[15px]">Detallitos del pedido</b>
                    <span className={`block truncate text-xs ${abiertos[o.id] ? 'text-white/85' : 'text-gris'}`}>{o.mode === 'delivery' ? 'Delivery' : o.mode === 'en_casa' ? 'En casa de mamita' : 'Recojo'} · {o.payment_method === 'efectivo' ? 'Efectivo' : o.payment_method === 'tarjeta' ? 'Tarjeta' : o.payment_method === 'plin_manual' ? 'Plin' : 'Yape'} · Total {soles(o.total)}</span></span>
                  <ChevronDown size={20} className={`shrink-0 transition ${abiertos[o.id] ? 'rotate-180' : ''}`} />
                </button>
                {abiertos[o.id] && (
                  <div className="mt-2 rounded-2xl border border-guinda-50 p-1" data-testid="panel-detallitos">
                  <div className="mt-3 space-y-1 rounded-2xl bg-crema p-3 text-sm">
                    <div className="flex gap-2">{o.mode === 'delivery' ? <Truck size={16} className="mt-0.5 text-guinda" /> : o.mode === 'en_casa' ? <DoorOpen size={16} className="mt-0.5 text-guinda" /> : <Store size={16} className="mt-0.5 text-guinda" />}
                      {o.mode === 'delivery' && <span>Delivery a <b>{o.delivery_address}</b></span>}
                      {o.mode === 'recojo' && <span>Recoge en tu cocina</span>}
                      {o.mode === 'en_casa' && <span><b>Comerá en tu casa · {o.guests} {o.guests === 1 ? 'persona' : 'personas'}</b>
                        {o.terms_accepted_at && <span className="block text-xs text-ok">✓ Aceptó las normas de seguridad y convivencia</span>}</span>}</div>
                    {o.mode === 'delivery' && ACTIVE_STATUSES.includes(o.status) && (
                      rutaId === o.id ? (
                        <RouteCard className="mt-2" title={`¿A cuánto está ${primerNombre(o.receiver_name)}?`} defaultMode="car"
                          to={o.delivery_lat != null && o.delivery_lng != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : null}
                          toLabel={o.receiver_name} googleDest={o.delivery_address}
                          from={profile?.home_lat != null && profile.home_lng != null ? { lat: profile.home_lat, lng: profile.home_lng } : undefined}
                          fromLabel="Tu cocina" />
                      ) : (
                        <button onClick={() => setRutaId(o.id)} className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-guinda shadow-sm">
                          <Navigation size={13} /> {o.delivery_lat != null ? 'Ver ruta y tiempo de llegada' : 'Ruta en Google Maps'}
                        </button>
                      )
                    )}
                    <div className="flex gap-2"><Phone size={16} className="mt-0.5 text-guinda" /> Recibe {o.receiver_name} · <a className="font-semibold text-guinda" href={`tel:${o.receiver_phone}`}>{o.receiver_phone}</a></div>
                    {o.payer_name && o.payer_name !== o.receiver_name && <div className="flex gap-2"><Users size={16} className="mt-0.5 text-guinda" /> Paga {o.payer_name}</div>}
                    {o.notes && <div className="rounded-xl bg-white p-2 text-[13px]">📝 {o.notes}</div>}
                  </div>
                  <div className="mt-3"><OrderTotals o={o} etiquetaPlatos="Precio" /></div>
                  <div className={`mt-3 flex items-center justify-between gap-2 rounded-2xl p-3 ${o.paid_at ? 'bg-[#e8f5ee]' : o.payment_method === 'efectivo' ? 'bg-[#e9f0fb]' : 'bg-crema-200'}`}>
                    <span className="text-sm font-bold">
                      {o.payment_method === 'yape' && <>YAPE · <span className="text-ok">pagado en línea ✓</span></>}
                      {o.payment_method === 'tarjeta' && <>TARJETA · <span className="text-ok">pagado en línea ✓</span></>}
                      {o.payment_method === 'yape_manual' && 'YAPE · con constancia'}
                      {o.payment_method === 'plin_manual' && 'YAPE/PLIN a MAMAYS · con constancia'}
                      {o.codigo_pago && <span className="block text-[12px] font-semibold text-cafe" data-testid="codigo-pago-mamita">Código de verificación: <span className="font-mono tracking-wider">{o.codigo_pago}</span></span>}
                      {o.payment_method === 'efectivo' && 'EFECTIVO · cobrar al entregar'}
                      {o.payment_id && <span className="block text-[11px] font-normal text-gris">Op. {o.payment_id}</span>}
                    </span>
                    {(o.payment_method === 'yape_manual' || o.payment_method === 'plin_manual') && o.voucher_url && (
                      <button onClick={() => setVoucher(o.voucher_url)} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-bold text-guinda shadow-sm"><Eye size={14} /> Ver constancia</button>
                    )}
                  </div>
                  {o.status === 'enviado' && o.payment_method === 'plin_manual' && <p className="mt-2 text-xs text-gris">El pago de {soles(o.total)} llegó al número de MAMAYS (Yape/Plin). Revisa la captura y el código; MAMAYS te deposita tu parte ({100 - COMISION_PCT} % de tus platitos: {soles(parteMamita(o))}).{o.delivery_aliado ? ' El delivery lo cobra el aliado aparte.' : ''}</p>}
                  {o.status === 'enviado' && o.payment_method === 'yape_manual' && <p className="mt-2 text-xs text-gris">Verifica en tu app de Yape que llegaron {soles(o.total)} antes de aceptar.</p>}
                  {o.status === 'enviado' && o.paid_at && <p className="mt-2 text-xs text-ok">Mercado Pago ya confirmó el cobro de {soles(o.total)}.</p>}
                  </div>
                )}
                {/* v7.0 · repartidor aliado: el mismo estado que ven el comensal y el repartidor */}
                {o.mode === 'delivery' && o.delivery_aliado && ['listo', 'en_camino'].includes(o.status) && <SeguimientoReparto o={o} rol="mamita" cocina={profile?.home_lat != null && profile.home_lng != null ? { lat: profile.home_lat, lng: profile.home_lng } : profile?.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : null} />}
                {/* v7.1 · la mamita confirma «Pedido entregado» después del repartidor; se ven las tres confirmaciones */}
                <ConfirmarEntregaMamita o={o} onListo={load} />
                <EntregaConfirmada o={o} rol="mamita" />
                {o.mode === 'delivery' && o.status === 'en_camino' && !o.repartidor_id && (
                  o.llegada_at
                    ? <p className="mt-3 flex items-center gap-2 rounded-2xl bg-[#FCE7F1] px-3 py-2 text-[13px] font-semibold text-cafe" data-testid="llegada-avisada">📍 Avisaste la llegada a las {hora(o.llegada_at)}. Cuando lo reciba, márcalo como entregado.</p>
                    : <Button variant="secondary" className="mt-3" loading={busyId === `ll-${o.id}`} onClick={async () => {
                        setBusyId(`ll-${o.id}`)
                        try { await api.avisarLlegada(o.id); toast('Le avisamos al comensal que su pedido llegó 📍'); await load() } catch (e) { toast(mensajeError(e), 'error') } finally { setBusyId(null) }
                      }}>📍 Ya llegué a la dirección · avisar al comensal</Button>
                )}
                {n && !(o.repartidor_id && ['en_camino', 'entregado'].includes(n)) && (
                  <div className="mt-3 flex gap-2">
                    {['enviado', 'aceptado'].includes(o.status) && <Button variant="tertiary" full={false} onClick={() => setReject(o)}>Rechazar</Button>}
                    <Button onClick={() => advance(o)} loading={busyId === o.id} className="flex-1">{nextActionLabel(n, o.mode)}</Button>
                  </div>
                )}
                {o.rating && <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm"><span className="text-[12px] font-bold text-gris">Te dio</span><Ollitas value={o.rating} size={14} /> {o.review && <span className="text-gris">“{o.review}”</span>}</p>}
                {o.status === 'entregado' && <CalificarComensal o={o} yaDado={dados[o.id]} onDone={(v) => { setDados({ ...dados, [o.id]: v }); api.reputacion([o.comensal_id]).then((r) => setRep((x) => ({ ...x, ...r }))).catch(() => {}) }} />}
              </article>
            )
          })}
        </div>
      )}
      <Sheet open={!!voucher} onClose={() => setVoucher(null)} title="Constancia de pago">{voucher && <VoucherImage ref_={voucher} />}</Sheet>
      <Sheet open={!!reject} onClose={() => setReject(null)} title="Rechazar pedido">
        <p className="text-sm text-gris">Cuéntale al comensal el motivo. Si ya te yapeó, recuerda devolverle el dinero.</p>
        <textarea className="field-input mt-3 min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Se me acabó el arroz, disculpa" />
        <div className="mt-4 space-y-2"><Button variant="danger" onClick={doReject}>Rechazar pedido</Button><Button variant="tertiary" onClick={() => setReject(null)}>Volver</Button></div>
      </Sheet>
    </Screen>
  )
}

/* ===================== MIS VENTAS ===================== */
export function MamitaSales() {
  const [orders, setOrders] = useState<Order[] | null>(null)
  useEffect(() => { api.listMyOrders().then(setOrders).catch(() => setOrders([])) }, [])
  const done = (orders ?? []).filter((o) => o.status === 'entregado')
  const now = new Date()
  // v7.0: la mamita recibe el 85 % del precio de sus platitos (MAMAYS retiene el 15 %); el delivery de los aliados no es suyo
  const deMamita = (o: Order) => parteMamita(o)
  const sum = (days: number) => done.filter((o) => (now.getTime() - new Date(o.created_at).getTime()) / 86400000 < days).reduce((a, o) => a + deMamita(o), 0)
  const hoy = done.filter((o) => isToday(o.created_at)).reduce((a, o) => a + deMamita(o), 0)
  // últimos 7 días para el gráfico
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - (6 - i)); return limaDay(d) })
  const perDay = days.map((day) => done.filter((o) => limaDay(o.created_at) === day).reduce((a, o) => a + deMamita(o), 0))
  const max = Math.max(1, ...perDay)
  const [periodo, setPeriodo] = useState<1 | 7 | 30>(30)
  const enPeriodo = (o: Order) => (periodo === 1 ? isToday(o.created_at) : (now.getTime() - new Date(o.created_at).getTime()) / 86400000 < periodo)
  const delPeriodo = done.filter(enPeriodo)
  const nombrePeriodo = periodo === 1 ? 'Hoy' : `Últimos ${periodo} días`
  const top = Object.values(delPeriodo.flatMap((o) => o.items).reduce<Record<string, { name: string; qty: number; photo: string }>>((acc, i) => {
    const x = acc[i.dish_name] ?? { name: i.dish_name, qty: 0, photo: i.photo ?? '' }
    return { ...acc, [i.dish_name]: { ...x, qty: x.qty + i.qty, photo: x.photo || (i.photo ?? '') } }
  }, {})).sort((a, b) => b.qty - a.qty).slice(0, 5)
  const maxTop = Math.max(1, ...top.map((t) => t.qty))

  return (
    <Screen>
      <PageTitle eyebrow="Mis ventas" title="Lo que vas ganando" text={`Tu parte: el ${100 - COMISION_PCT} % del precio de tus platitos entregados (MAMAYS retiene el ${COMISION_PCT} %). Todo claro, sin letra chica.`}>
        {orders && (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Periodo" data-testid="periodo-ventas">
            {([[1, 'Hoy', hoy], [7, '7 días', sum(7)], [30, '30 días', sum(30)]] as const).map(([d, k, v]) => (
              <button key={k} type="button" role="radio" aria-checked={periodo === d} onClick={() => setPeriodo(d)}
                className={`rounded-[18px] p-3 text-center transition ${periodo === d ? 'bg-[#A8004C] text-white ring-2 ring-white shadow-[0_8px_18px_-6px_rgb(80_0_35/0.6)]' : 'bg-white text-guinda'}`}>
                <div className={`text-[11px] font-semibold ${periodo === d ? 'text-white/90' : 'text-gris'}`}>{k}</div>
                <div className={`mt-0.5 font-serif text-lg font-bold ${periodo === d ? 'text-white' : 'text-guinda'}`}>{soles(v)}</div>
              </button>
            ))}
          </div>
        )}
      </PageTitle>
      {!orders ? <Loading /> : (
        <>
          <Card>
            <div className="mb-3 text-sm font-bold">Últimos 7 días</div>
            <div className="flex h-36 items-end gap-2">
              {perDay.map((v, i) => (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${new Date(days[i] + 'T12:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'short' })}: ${soles(v)}`}>
                  <span className="text-[10px] font-semibold text-gris">{v ? Math.round(v) : ''}</span>
                  <div className="w-full rounded-t-lg bg-guinda" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 4 : 2, opacity: v ? 1 : 0.15 }} />
                  <span className="text-[10px] text-gris">{new Date(days[i] + 'T12:00').toLocaleDateString('es-PE', { weekday: 'narrow' })}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card className="mt-4">
            <div className="text-sm font-bold" data-testid="platos-mas-vendidos">Tus platos más vendidos</div>
            <div className="text-[11.5px] text-gris">{nombrePeriodo} · platitos entregados</div>
            {top.length === 0 ? <p className="mt-3 text-sm text-gris">Aún no hay platos entregados en este periodo.</p> : (
              <div className="mt-3 flex h-64 items-stretch gap-2" role="img" aria-label={top.map((t) => `${t.name}: ${t.qty}`).join(', ')}>
                {top.map((t, i) => (
                  <div key={t.name} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${t.name}: ${t.qty} ${t.qty === 1 ? 'platito' : 'platitos'}`} data-testid="barra-plato">
                    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end gap-1">
                      <DishPhoto src={t.photo} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-white object-cover shadow" />
                      <span className="text-[14px] font-extrabold leading-none text-tinta">{t.qty}</span>
                      <div className="w-full max-w-[56px] shrink-0 rounded-t-xl" style={{ height: `${Math.max(4, (t.qty / maxTop) * 68)}%`, background: i === 0 ? '#D80062' : i === 1 ? '#E8137A' : '#F27BB0' }} />
                    </div>
                    <span className="line-clamp-2 h-[2.6em] w-full text-center text-[11px] font-semibold leading-[1.25] text-gris">{t.name}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </Screen>
  )
}

/* ===================== MI PERFIL (MAMITA) ===================== */
/** Perfil de la mamita: «Mis platitos publicados» — al tocarlo se despliegan todos sus platitos ahí mismo */
function MisPlatitosPublicados({ platos, abierto, onToggle }: { platos: DishView[] | null; abierto: boolean; onToggle: () => void }) {
  const n = platos?.length ?? 0
  const disponibles = platos?.filter((d) => !d.paused && d.available > 0).length ?? 0
  return (
    <section className="tarjeta mt-3 overflow-hidden" data-testid="mis-platitos-perfil">
      <button type="button" onClick={onToggle} aria-expanded={abierto} aria-controls="lista-platitos-perfil" data-testid="ver-mis-platitos"
        className="flex w-full items-center gap-3 p-3.5 text-left">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-[30px]" aria-hidden>🍲</span>
        <span className="min-w-0 flex-1">
          <b className="block font-serif text-xl leading-tight text-tinta">Mis platitos publicados</b>
          <span className="text-[13px] text-gris">{platos === null ? 'Cargando…' : n === 0 ? 'Aún no publicas platitos' : `${n} ${n === 1 ? 'platito' : 'platitos'} · ${disponibles} ${disponibles === 1 ? 'disponible' : 'disponibles'} hoy`}</span>
        </span>
        <ChevronRight className={`shrink-0 text-guinda transition-transform duration-200 ${abierto ? 'rotate-90' : ''}`} />
      </button>
      {abierto && (
        <div id="lista-platitos-perfil" className="border-t border-borde p-3" data-testid="lista-platitos-perfil">
          {platos === null ? <Loading /> : n === 0 ? (
            <div className="py-3 text-center">
              <p className="text-sm text-gris">Publica tu primer platito y los comensales de tu zona lo verán al instante.</p>
              <Link to="/mamita/platos/nuevo" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-guinda px-4 py-2 text-sm font-bold text-white"><Plus size={16} /> Publicar un platito</Link>
            </div>
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-2.5" aria-label="Mis platitos publicados">
                {platos.map((d) => {
                  const estado = d.paused ? { t: 'Pausado', c: 'bg-[#eee8e6] text-gris' } : d.available === 0 ? { t: 'Agotado', c: 'bg-[#fde8e8] text-[#a32020]' } : { t: 'Disponible', c: 'bg-[#e8f5ee] text-ok' }
                  return (
                    <li key={d.id}>
                      <Link to={`/mamita/platos/${d.id}`} aria-label={`Ver o editar ${d.name}`} className="block overflow-hidden rounded-2xl border border-borde bg-white" data-testid="platito-perfil">
                        <div className="relative aspect-[4/3] bg-crema">
                          <DishPhoto src={d.photos[0]} alt={d.name} className="h-full w-full object-cover" />
                          <span className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${estado.c}`}>{estado.t}</span>
                        </div>
                        <div className="p-2">
                          <b className="line-clamp-2 block text-[13.5px] leading-tight text-tinta">{d.name}</b>
                          <div className="mt-1 flex items-center justify-between gap-1 text-[12px]">
                            <span className="font-bold text-guinda">{soles(d.price)}</span>
                            <span className="text-gris">{d.available}/{d.portions} platos</span>
                          </div>
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link to="/mamita/platos" className="rounded-full bg-crema px-3 py-2 text-center text-[13px] font-bold text-guinda">Administrar stock</Link>
                <Link to="/mamita/platos/nuevo" className="inline-flex items-center justify-center gap-1 rounded-full bg-guinda px-3 py-2 text-[13px] font-bold text-white"><Plus size={15} /> Nuevo platito</Link>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}

export function MamitaProfile() {
  const { profile, setProfile, signOut } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [edit, setEdit] = useState(false)
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as 'perfil' | 'desempeno' | 'casa' | null) ?? 'perfil'
  const setTab = (t: string) => setParams(t === 'perfil' ? {} : { tab: t }, { replace: true })
  const [f, setF] = useState(profile!)
  const [rating, setRating] = useState<{ r: number | null; c: number; n: number }>({ r: null, c: 0, n: 0 })
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [locBusy, setLocBusy] = useState(false)
  const [reviews, setReviews] = useState<Review[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => { api.getMamita(profile!.id).then((m) => m && setRating({ r: m.rating, c: m.rating_count, n: m.dish_count })).catch(() => {}) }, [profile])
  const loadReviews = useCallback(() => api.listReviews({ mamitaId: profile!.id }).then(setReviews).catch(() => {}), [profile])
  useEffect(() => { loadReviews() }, [loadReviews])
  const [dishNames, setDishNames] = useState<Record<string, string>>({})
  const [dishPhotos, setDishPhotos] = useState<Record<string, string>>({})
  const [misPlatos, setMisPlatos] = useState<DishView[] | null>(null)
  const [verPlatos, setVerPlatos] = useState(false)
  useEffect(() => { api.listMyDishes().then((ds) => { setMisPlatos(ds); setDishNames(Object.fromEntries(ds.map((d) => [d.id, d.name]))); setDishPhotos(Object.fromEntries(ds.map((d) => [d.id, d.photos[0] ?? '']))) }).catch(() => setMisPlatos([])) }, [])

  // Cambiar la foto de perfil tocando la cámara (se guarda al instante)
  async function changePhoto(file?: File) {
    if (!file || !file.type.startsWith('image/')) return
    setPhotoBusy(true)
    try {
      const blob = await comprimirImagen(file, 600, 0.8)
      const url = await api.uploadImage('avatar', blob)
      const p = await api.updateProfile({ avatar_url: url })
      setProfile(p); setF((x) => ({ ...x, avatar_url: url })); toast('¡Foto de perfil actualizada!')
    } catch (e) { toast(mensajeError(e), 'error') } finally { setPhotoBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  async function save() {
    if (!celularValido(f.phone)) return toast('Revisa tu número de celular', 'error')
    if (!videoValido(f.video_presentacion ?? '')) return toast('Revisa el enlace del video', 'error')
    setBusy(true)
    try { const p = await api.updateProfile({ ...f, phone: f.phone.replace(/\D/g, ''), yape_phone: f.yape_phone.replace(/\D/g, ''), plin_phone: (f.plin_phone ?? '').replace(/\D/g, '') }); setProfile(p); setF(p); setEdit(false); toast('Perfil actualizado') }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  const p = profile!
  return (
    <Screen className="!px-0 !pt-0">
      <div className="hero-coral h-36 rounded-b-[32px]" />
      <div className="px-5">
        <div className="-mt-14 flex items-end justify-between">
          <div className="relative">
            <Avatar name={p.full_name} url={p.avatar_url} size={104} />
            <button onClick={() => fileRef.current?.click()} disabled={photoBusy} aria-label="Cambiar foto de perfil"
              className="absolute -bottom-1 -right-1 grid h-10 w-10 place-items-center rounded-full border-[3px] border-white bg-guinda text-white shadow-lg">
              {photoBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Camera size={18} />}
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => changePhoto(e.target.files?.[0])} data-testid="avatar-input" />
          </div>
          <button onClick={() => setEdit(!edit)} className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-borde bg-white px-4 py-2 text-xs font-bold text-guinda shadow-sm">
            <Pencil size={14} /> {edit ? 'Cerrar edición' : 'Editar perfil y fotos'}
          </button>
        </div>
        <Eyebrow className="mt-4">Este es tu espacio, mamita</Eyebrow>
        <h1 className="mt-1 font-serif text-[32px] font-bold leading-tight">{p.full_name}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gris"><span className="rounded-full bg-guinda-50 px-3 py-1"><Ollitas value={rating.r} count={rating.c} size={16} /></span> · {p.zone} · 🍲 {rating.n} platitos</div>
        {!edit && (
          <div className="mt-4 grid grid-cols-3 gap-1 rounded-full bg-white p-1 sombra-suave" role="tablist" aria-label="Secciones de tu perfil">
            {([['perfil', 'Mi perfil'], ['desempeno', 'Desempeño'], ['casa', 'Mi casa']] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`rounded-full py-2.5 text-[13px] font-extrabold transition ${tab === k ? 'bg-guinda text-white' : 'text-gris'}`}>{l}</button>
            ))}
          </div>
        )}
        {/* v3.0: siempre a la mano, junto a su perfil */}
        {!edit && tab === 'perfil' && <Link to="/mamita/bienvenida?ver=1" data-testid="abrir-bienvenida"
          className="mt-4 flex items-center gap-3 rounded-[22px] bg-gradient-to-br from-coral to-guinda p-3.5 text-white shadow-[0_10px_24px_-12px_rgb(216_0_98/0.8)]">
          <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20">
            <span className="absolute inset-0 animate-ping rounded-2xl bg-white/15" />
            <PlayCircle size={30} />
          </span>
          <span className="flex-1">
            <b className="block font-serif text-xl leading-tight">Bienvenida y tu guía</b>
            <span className="text-[13px] text-white/90">🎬 Video · 🃏 9 tarjetas</span>
          </span>
          <ChevronRight />
        </Link>}
        {/* v7.1: sus platitos publicados, dentro de su perfil */}
        {!edit && tab === 'perfil' && <MisPlatitosPublicados platos={misPlatos} abierto={verPlatos} onToggle={() => setVerPlatos((v) => !v)} />}
        {!edit && tab === 'desempeno' ? (
          <>
            <MiDesempeno reviews={reviews} dishNames={dishNames} dishPhotos={dishPhotos} opiniones={(filtro) => {
              const xs = reviews.filter((r) => filtro === 'todo' || (filtro === 'sazon' ? r.kind === 'mamita' : r.kind !== 'mamita'))
              return xs.length === 0 ? <p className="mt-3 text-sm text-gris">{reviews.length === 0 ? 'Cuando te califiquen o comenten tus platos, aparecerá aquí y podrás responder.' : 'Aún no hay opiniones de este tipo.'}</p> : (
                <ul className="mt-3 space-y-3" aria-label="Lo que opinan de ti">
                  {xs.map((r) => (
                    <div key={r.id} className="tarjeta px-4"><ReviewItem r={r} canReply onChanged={loadReviews}
                      label={r.kind === 'mamita' ? 'Sobre tu sazón' : r.kind === 'dish' ? `Calificación · ${dishNames[r.dish_id ?? ''] ?? 'plato'}` : `Comentario · ${dishNames[r.dish_id ?? ''] ?? 'plato'}`} /></div>
                  ))}
                </ul>
              )
            }} />
          </>
        ) : !edit && tab === 'casa' ? (
          <>
            <Card tone="crema" className="mt-5">
              <div className="font-serif text-xl font-bold">Así es mi hogar</div>
              <p className="mt-1 text-sm text-gris">{p.home_description || 'Aún no describes tu cocina. Los comensales confían más cuando la conocen.'}</p>
              {p.home_photos.length > 0 && <div className="mt-3 flex gap-2 overflow-x-auto">{p.home_photos.map((x, i) => <img key={i} src={x} alt="Cocina" className="h-24 w-36 rounded-xl object-cover" />)}</div>}
              {!p.show_home && <p className="mt-2 text-[11px] font-semibold text-[#9a4b0f]">Oculto al público (actívalo en Editar)</p>}
            </Card>
            <NormasCasa />
          </>
        ) : !edit ? (
          <>
            {/* v7.6 · presentación y video en UNA sola tarjeta (antes el cuadro del video se veía montado encima) */}
            <section className="tarjeta mt-4 p-4" data-testid="mi-presentacion">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-guinda">Mi presentación</p>
              {p.bio ? <p className="mt-1 text-[15px] text-tinta">{p.bio}</p> : <p className="mt-1 text-[14px] text-gris">Aún no escribes tu presentación. Tócala en «Editar perfil y fotos».</p>}
              {!p.video_presentacion && <button onClick={() => setEdit(true)} className="mt-3 flex w-full items-center gap-3 rounded-[18px] border border-dashed border-guinda/30 bg-guinda-50/60 p-3 text-left" data-testid="agregar-video"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-[22px]" aria-hidden>🎥</span><span className="flex-1"><b className="block">Agrega tu video de presentación</b><span className="text-xs text-gris">Un video corto genera confianza: los comensales te conocen antes de pedir</span></span><ChevronRight className="text-gris" /></button>}
            </section>
            {p.video_presentacion && <VideoPresentacion url={p.video_presentacion} nombre={primerNombre(p.full_name)} />}
            <Card tone="crema" className="mt-3 space-y-2 text-sm">
              <div><div className="text-[10px] font-bold uppercase tracking-wider text-gris">Zona pública</div>{p.public_zone_label || p.zone}</div>
              <div><div className="text-[10px] font-bold uppercase tracking-wider text-gris">Pagos</div>Los comensales pagan por Yape o Plin al número de MAMAYS; MAMAYS te entrega tu parte.</div>
              <div><div className="text-[10px] font-bold uppercase tracking-wider text-gris">Contacto</div>{p.phone}</div>
            </Card>
            <Link to="/mamita/mensajes" className="tarjeta mt-4 flex items-center gap-3 p-4">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-[22px]" aria-hidden>💬</span><span className="flex-1"><b className="block">Mensajes de comensales</b><span className="text-xs text-gris">Responde sus dudas sobre tus platitos</span></span><ChevronRight className="text-gris" />
            </Link>
            <Link to="/mamita/guia" className="tarjeta mt-3 flex items-center gap-3 p-4">
              <BookOpen className="text-guinda" /><span className="flex-1 font-bold">Guía de uso</span><ChevronRight className="text-gris" />
            </Link>
            <Button variant="tertiary" className="mt-6" onClick={async () => { await signOut(); nav('/') }}>Cerrar sesión</Button>
          </>
        ) : (
          <div className="mt-5 space-y-4 pb-4">
            <Field label="Foto de perfil"><ImagePicker images={f.avatar_url ? [f.avatar_url] : []} onChange={(v) => set('avatar_url', v[0] ?? '')} max={1} kind="avatar" /></Field>
            <Field label="Nombres y apellidos"><input className="field-input" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Celular"><input className="field-input" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
              <Field label="Distrito o zona"><select className="field-input" value={f.zone} onChange={(e) => set('zone', e.target.value)}>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></Field>
            </div>
            <Field label="Dirección de referencia (privada)" hint="Solo la recibe el comensal cuando aceptas un pedido para recojo."><input className="field-input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
            <div className="rounded-[20px] border border-borde bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><LocateFixed size={17} className="text-guinda" /> Ubicación exacta de tu cocina <span className="text-xs font-normal text-gris">(privada)</span></div>
              <p className="mt-1 text-xs text-gris">Márcala estando en tu cocina. Así el comensal ve la ruta y el tiempo exacto para llegar, solo cuando aceptas su pedido de recojo o para comer en tu hogar.</p>
              {f.home_lat != null ? (
                <div className="mt-2 flex items-center gap-2 text-[13px] text-ok"><Check size={15} /> <span className="flex-1">Ubicación guardada</span>
                  <button type="button" onClick={() => setF((x) => ({ ...x, home_lat: null, home_lng: null }))} className="text-xs font-bold text-gris underline">Quitar</button></div>
              ) : null}
              <button type="button" disabled={locBusy} onClick={async () => {
                setLocBusy(true)
                try { const p = await getMyLocation(); setF((x) => ({ ...x, home_lat: Number(p.lat.toFixed(6)), home_lng: Number(p.lng.toFixed(6)) })); toast('Ubicación marcada. Toca “Guardar cambios”.', 'info') }
                catch (e) { toast(mensajeError(e), 'error') } finally { setLocBusy(false) }
              }} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-crema py-2.5 text-sm font-bold text-cafe">
                {locBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-guinda border-t-transparent" /> : <LocateFixed size={16} className="text-guinda" />}
                {f.home_lat != null ? 'Volver a marcar con mi ubicación actual' : 'Marcar con mi ubicación actual'}
              </button>
            </div>
            <Field label="Zona que deseas mostrar públicamente"><input className="field-input" value={f.public_zone_label} onChange={(e) => set('public_zone_label', e.target.value)} /></Field>
            <Field label="Fecha de nacimiento" hint="En tu cumpleaños MAMAYS te saluda y te regala 20 monedas 🎂" optional>
              <input type="date" className="field-input" min="1920-01-01" max="2010-12-31" value={f.birth_date ?? ''} onChange={(e) => set('birth_date', e.target.value || null)} /></Field>
            <Field label="Presentación personal"><textarea className="field-input min-h-24" value={f.bio} onChange={(e) => set('bio', e.target.value)} /></Field>
            <Field label="🎥 Video de presentación (enlace de YouTube, TikTok o Facebook)" hint="Graba un video corto: quién eres, qué cocinas y cómo lo preparas." error={videoValido(f.video_presentacion ?? '') ? undefined : 'Pega el enlace completo de YouTube, TikTok o Facebook (https://…)'}>
              <input className="field-input" inputMode="url" value={f.video_presentacion ?? ''} onChange={(e) => set('video_presentacion', e.target.value)} placeholder="https://youtu.be/…" data-testid="campo-video" />
            </Field>
            <Field label="Tu cocina y ambiente"><textarea className="field-input min-h-24" value={f.home_description} onChange={(e) => set('home_description', e.target.value)} /></Field>
            <Field label="Fotos de tu cocina"><ImagePicker images={f.home_photos} onChange={(v) => set('home_photos', v)} kind="home" /></Field>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[#D80062]" checked={f.show_home} onChange={(e) => set('show_home', e.target.checked)} />
              Deseo mostrar la descripción y fotos de mi hogar públicamente
            </label>
            <Button onClick={save} loading={busy}>Guardar cambios</Button>
          </div>
        )}
      </div>
    </Screen>
  )
}

