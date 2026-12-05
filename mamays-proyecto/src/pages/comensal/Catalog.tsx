import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, ChevronDown, ChevronLeft, ChevronRight, CookingPot, Heart, Lock, MessageCircle, Plus, ScrollText, ShoppingBag, MapPin, Rotate3d, Search, ShieldAlert, Timer, X } from 'lucide-react'
import fotoBanner from '../../assets/olla-real.jpg'
import { BannerEventos } from '../Eventos'
import { BannersInicio } from '../../components/Banners'
import { api, mensajeError } from '../../data'
import { useAuth, useCart, useToast } from '../../context/AppContext'
import { ACTIVE_STATUSES, CATEGORIAS, STATUS_LABEL } from '../../lib/constants'
import { openMapsSearch } from '../../lib/maps'
import { ComentariosOllitas, DishComments } from '../../components/reviews'
import { RouteCard } from '../../components/RouteCard'
import { estimateRoute, fmtKm, fmtMin, getMyLocation, lastLocation, type LatLng } from '../../lib/route'
const Dish3DViewer = lazy(() => import('../../components/Dish3D'))
import type { DishView, MamitaPublic, Order, Review } from '../../lib/types'
import { horarioTexto, primerNombre, soles } from '../../lib/format'
import { DishCard, dishTags } from '../../components/DishCard'
import { MapView } from '../../components/MapView'
import { Avatar, Button, Card, Chip, DishPhoto, EmptyState, Eyebrow, FotoRef, ICONO_OPCION, Loading, Screen, Sheet, Stars, StockBar, Stepper, Tag } from '../../components/ui'
import { Corazon, Ollitas, Tenedores } from '../../components/Cocina'
import { GuiaNutricional, IngredientesIconos, LoQueAporta } from '../../components/Nutricion'
import { iconoExtra, tieneNutricion } from '../../lib/ingredientes'
import { BurbujaIcono, ICONO_CATEGORIA, Icono3D } from '../../components/Iconos'
import { CierreBanner, mensajeCerrado, useCierre } from '../../context/Cierre'
import { AdornosColgantes, SaludoNavidad, esNavidad } from '../../components/Navidad'

function useFavorites() {
  const [favs, setFavs] = useState<string[]>([])
  const { toast } = useToast()
  useEffect(() => { api.listFavorites().then(setFavs).catch(() => {}) }, [])
  const toggle = useCallback(async (id: string) => {
    try {
      const on = await api.toggleFavorite(id)
      setFavs((f) => (on ? [...f, id] : f.filter((x) => x !== id)))
    } catch (e) { toast(mensajeError(e), 'error') }
  }, [toast])
  return { favs, toggle }
}

/* ===================== INICIO / MENÚ DEL DÍA ===================== */
export function ComensalHome() {
  const { profile } = useAuth()
  const [dishes, setDishes] = useState<DishView[] | null>(null)
  const [mamitas, setMamitas] = useState<MamitaPublic[]>([])
  const [active, setActive] = useState<Order | null>(null)
  const [pasados, setPasados] = useState<Order[]>([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('Todos')
  const [zona, setZona] = useState('')
  const [mamita, setMamita] = useState('')
  const [minRating, setMinRating] = useState(0)
  const [hideMine, setHideMine] = useState(false)
  const [onlyFavs, setOnlyFavs] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [myLoc, setMyLoc] = useState<LatLng | null>(() => lastLocation(120))
  const cart = useCart()
  const cierre = useCierre()
  const nav = useNavigate()
  // registrar búsquedas (para la base de datos de interacciones), con una pausa para no guardar cada letra
  useEffect(() => {
    const s = q.trim(); if (s.length < 3) return
    const t = setTimeout(() => api.registrarInteraccion('buscar', undefined, { texto: s.slice(0, 60) }), 1200)
    return () => clearTimeout(t)
  }, [q])
  // agregar rápido desde el menú: si el plato tiene alérgenos, primero se avisa
  const [rapido, setRapido] = useState<DishView | null>(null)
  const [riesgo, setRiesgo] = useState(false)
  function agregarRapido(d: DishView) {
    if (!cierre.abierto) { toast(mensajeCerrado(cierre.horaCierre), 'error'); return }
    if (d.allergens.length) { setRiesgo(false); setRapido(d); return }
    cart.add(d.id, d.mamita_id, 1)
  }
  const resumenCarrito = useMemo(() => {
    let total = 0
    for (const l of cart.lines) {
      const d = dishes?.find((x) => x.id === l.dish_id)
      if (d) total += (d.price + d.extras.filter((x) => (l.extras ?? []).includes(x.id)).reduce((a, x) => a + x.price, 0)) * l.qty
    }
    return { total, mamitas: cart.mamitaIds.length }
  }, [cart.lines, cart.mamitaIds, dishes])
  const [cerca, setCerca] = useState(false)
  const [locBusy, setLocBusy] = useState(false)
  const { favs, toggle } = useFavorites()
  const { toast } = useToast()
  const alergias = profile?.allergies ?? []

  const load = useCallback(async () => {
    try {
      const [d, m, o] = await Promise.all([api.listDishes(), api.listMamitas(), api.listMyOrders()])
      setDishes(d); setMamitas(m)
      // el pedido más importante primero: el que ya salió, luego el listo, luego el resto
      const prio = (x: Order) => (x.status === 'en_camino' ? 0 : x.status === 'listo' ? 1 : x.status === 'reservado' ? 2 : 3)
      setActive(o.filter((x) => ACTIVE_STATUSES.includes(x.status)).sort((a, b) => prio(a) - prio(b))[0] ?? null)
      setPasados(o.filter((x) => x.status === 'entregado'))
    } catch (e) { toast(mensajeError(e), 'error'); setDishes([]) }
  }, [toast])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])

  const zonas = useMemo(() => [...new Set(mamitas.map((m) => m.zone))].sort(), [mamitas])
  // distancia aproximada (a la zona de cada mamita) y tiempo caminando
  const dist = useMemo(() => {
    const r: Record<string, { n: number; km: string; min: string }> = {}
    if (!myLoc) return r
    for (const m of mamitas) {
      if (m.lat == null || m.lng == null) continue
      const e = estimateRoute(myLoc, { lat: m.lat, lng: m.lng }, 'foot')
      r[m.id] = { n: e.km, km: fmtKm(e.km), min: e.km > 15 ? 'lejos' : fmtMin(e.min) }
    }
    return r
  }, [myLoc, mamitas])
  async function toggleCerca() {
    if (cerca) return setCerca(false)
    setLocBusy(true)
    try { setMyLoc(await getMyLocation()); setCerca(true) } catch (e) { toast(mensajeError(e), 'error') } finally { setLocBusy(false) }
  }
  const filtered = useMemo(() => {
    if (!dishes) return []
    const s = q.trim().toLowerCase()
    return dishes
      .filter((d) => cat === 'Todos' || d.category === cat || d.tags.includes(cat))
      .filter((d) => !zona || d.mamita_zone === zona)
      .filter((d) => !mamita || d.mamita_id === mamita)
      .filter((d) => !minRating || (d.rating ?? d.mamita_rating ?? 0) >= minRating)
      .filter((d) => !onlyFavs || favs.includes(d.id))
      .filter((d) => !hideMine || !d.allergens.some((a) => alergias.includes(a)))
      .filter((d) => !s || [d.name, d.description, d.ingredients, d.mamita_name, d.category].join(' ').toLowerCase().includes(s))
      .sort((a, b) => Number(b.available > 0) - Number(a.available > 0)
        || (cerca ? (dist[a.mamita_id]?.n ?? 999) - (dist[b.mamita_id]?.n ?? 999) : 0))
  }, [dishes, q, cat, zona, mamita, minRating, onlyFavs, favs, hideMine, alergias, cerca, dist])
  const ocultosPorAlergia = dishes ? dishes.filter((d) => d.allergens.some((a) => alergias.includes(a))).length : 0
  const mamitasMapa = useMemo(() => mamitas.filter((m) => !zona || m.zone === zona), [mamitas, zona])
  const onSelectMap = useCallback((id: string) => setMamita(id), [])
  // «Pide otra vez»: platos que ya compró y que hoy siguen en el menú
  const otraVez = useMemo(() => {
    if (!dishes) return []
    const ids = [...new Set(pasados.flatMap((o) => o.items.map((i) => i.dish_id)))]
    return ids.map((id) => dishes.find((d) => d.id === id)).filter((d): d is DishView => !!d).slice(0, 8)
  }, [pasados, dishes])

  return (
    <Screen>
      {/* Cabecera coral (como las apps de delivery): ubicación, saludo, buscador y promoción */}
      <section className="relative -mx-5 -mt-5 overflow-hidden rounded-b-[32px] bg-guinda px-5 pb-5 pt-4 text-white" data-testid="hero-menu">
        <AdornosColgantes className="!right-16" />
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"><MapPin size={20} /></span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[15px] font-extrabold">{profile?.zone || 'Puno'}</div>
            <div className="truncate text-[12px] text-white/85">{profile?.address || 'Puno, Perú'}</div>
          </div>
          <Link to="/comensal/favoritos" aria-label="Mis favoritos" className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><Heart size={20} /></Link>
        </div>
        <h1 className="mt-4 font-serif text-[25px] font-extrabold leading-[1.05]">¡Hola, {primerNombre(profile?.full_name ?? '')}! ¿Qué se te antoja hoy?</h1>
        <p className="mt-1 text-[14px] text-white/90">Un platito casero, preparado con cariño.</p>
        <label className="relative mt-3 block">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gris" size={20} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca tu platillo favorito..." aria-label="Buscar platos"
            className="w-full rounded-full border-0 bg-white py-3.5 pl-12 pr-10 text-[16px] text-tinta shadow-[0_8px_20px_-12px_rgb(0_0_0/0.5)] outline-none placeholder:text-gris" />
          {q && <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="absolute right-3 top-1/2 -translate-y-1/2 text-gris"><X size={18} /></button>}
        </label>
        {/* banner principal: foto grande de comida casera, caliente y recién hecha */}
        <div className="relative mt-4 flex min-h-[150px] items-stretch overflow-hidden rounded-[26px] bg-[#B80054]" data-testid="pizarra">
          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center p-4 pr-1">
            <div className="text-[11.5px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">Menú del día</div>
            <div className="mt-0.5 font-serif text-[21px] font-extrabold leading-[1.08]">Hoy se come rico, como en casa.</div>
            <div className="mt-1 text-[12.5px] text-white/90">{dishes ? `${dishes.filter((d) => d.available > 0).length} platitos de ${mamitas.length} mamitas` : 'Prendiendo el fogón…'} · {cierre.modo === 'abierto' ? 'abierto todo el día' : cierre.abierto ? `pide hasta las ${cierre.horaCierre} a. m.` : 'cerrado por hoy'}</div>
            <Link to="/comensal/monedas" className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-extrabold text-guinda">1.ª compra: +20 🪙 <ChevronRight size={14} /></Link>
          </div>
          <div className="relative w-[42%] max-w-[170px] shrink-0" aria-hidden>
            <img src={fotoBanner} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ maskImage: 'linear-gradient(90deg, transparent 0%, #000 32%)', WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 32%)' }} />
            <span className="vapor-banner left-[38%]" /><span className="vapor-banner left-[58%]" /><span className="vapor-banner left-[76%]" />
          </div>
        </div>
      </section>
      {esNavidad() && <SaludoNavidad rol="comensal" />}

      {/* categorías con íconos del mismo estilo */}
      <div className="no-scrollbar -mx-5 mt-4 flex gap-3 overflow-x-auto px-5 pb-1" role="tablist" aria-label="Categorías">
        {['Todos', ...CATEGORIAS].map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
            className={`flex w-[70px] shrink-0 flex-col items-center gap-1.5 text-[12px] font-bold ${cat === c ? 'text-guinda' : 'text-gris'}`}>
            <BurbujaIcono nombre={ICONO_CATEGORIA[c] ?? 'todos'} activo={cat === c} />{c}</button>
        ))}
      </div>

      {/* filtros como chips (seleccionado = coral) */}
      <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1" aria-label="Filtros">
        <ChipSelect label="Zona" value={zona} onChange={(v) => { setZona(v); setMamita('') }} options={[['', 'Todas'], ...zonas.map((z) => [z, z] as [string, string])]} />
        <ChipSelect label="Mamita" value={mamita} onChange={setMamita} options={[['', 'Todas'], ...mamitas.filter((m) => !zona || m.zone === zona).map((m) => [m.id, primerNombre(m.full_name)] as [string, string])]} />
        <ChipSelect label="Valoración" value={minRating ? String(minRating) : ''} onChange={(v) => setMinRating(Number(v || 0))} options={[['', 'Todas'], ['4', '4+ tenedores'], ['4.5', '4,5+ tenedores']]} />
        <Chip on={cerca} onClick={toggleCerca} disabled={locBusy}
          icon={locBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <MapPin size={15} />}>Cerca de mí</Chip>
        <Chip on={onlyFavs} onClick={() => setOnlyFavs(!onlyFavs)} icon={<Heart size={15} fill={onlyFavs ? 'currentColor' : 'none'} />}>Mis favoritos</Chip>
        {alergias.length > 0 && <Chip on={hideMine} onClick={() => setHideMine(!hideMine)} icon={<ShieldAlert size={15} />}>
          {hideMine ? `Ocultando ${ocultosPorAlergia} con tus alérgenos` : `Ocultar ${ocultosPorAlergia} con tus alérgenos`}</Chip>}
      </div>

      <button onClick={() => { if (!showMap) api.registrarInteraccion('ver_mapa'); setShowMap(!showMap) }} className="mt-3 flex w-full items-center gap-3 rounded-[20px] bg-white p-2.5 pr-4 text-left shadow-[0_8px_22px_-14px_rgb(70_25_25/0.45)]">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#FFF0EE]"><Icono3D nombre="mapa" className="h-8 w-8" /></span>
        <span className="flex-1"><b className="block text-sm text-tinta">{showMap ? 'Ocultar mapa' : 'Ver mapa'}</b><span className="text-[11.5px] text-gris">Mamitas y platitos cerca de ti</span></span>
        <ChevronRight size={18} className="text-gris" />
      </button>
      {showMap && <div className="mt-3"><MapView mamitas={mamitasMapa} dishes={(dishes ?? []).filter((d) => !zona || d.mamita_zone === zona)} favs={favs} onSelect={onSelectMap} onSelectDish={(id) => nav(`/comensal/plato/${id}`)} />
        <p className="mt-1.5 text-center text-[11px] text-gris">🍲 Cada ollita es la zona aproximada de una mamita; en “Platos” y “Favoritos” ves la comida en el mapa. Toca uno para ver más.</p>
        <button onClick={() => openMapsSearch({ query: zona || 'Puno' })} className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-borde bg-white py-3 text-sm font-bold text-cafe">
          <MapPin size={16} className="text-guinda" /> Abrir {zona || 'Puno'} en Google Maps
        </button></div>}

      <div className="mt-5"><BannersInicio /></div>

      {(dishes ?? []).some((d) => d.destacado) && (
        <section className="mt-2" data-testid="destacados">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-[21px] font-extrabold leading-tight text-tinta">⭐ Destacados por MAMAYS</h2>
          </div>
          <div className="no-scrollbar -mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-2">
            {(dishes ?? []).filter((d) => d.destacado).map((d) => (
              <Link key={d.id} to={`/comensal/plato/${d.id}`} className="tarjeta w-[170px] shrink-0 overflow-hidden">
                <DishPhoto src={d.photos[0]} alt={d.name} className="h-[104px] w-full" />
                <div className="p-2.5"><b className="line-clamp-1 text-[13.5px]">{d.name}</b>
                  <div className="flex items-center justify-between text-[12px]"><span className="truncate text-gris">{primerNombre(d.mamita_name)}</span><b className="text-guinda">{soles(d.price)}</b></div></div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {otraVez.length > 0 && (
        <section className="mt-6" data-testid="pide-otra-vez">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-[21px] font-extrabold leading-tight text-tinta">Pide otra vez</h2>
            <span className="pb-0.5 text-xs text-gris">Ya los probaste ❤️</span>
          </div>
          <div className="no-scrollbar -mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-2">
            {otraVez.map((d) => (
              <div key={d.id} className="tarjeta w-[150px] shrink-0 overflow-hidden">
                <Link to={`/comensal/plato/${d.id}`} className="block"><DishPhoto src={d.photos[0]} alt={d.name} className="h-[92px] w-full" /></Link>
                <div className="p-2.5">
                  <Link to={`/comensal/plato/${d.id}`} className="line-clamp-1 text-[13.5px] font-extrabold text-tinta">{d.name}</Link>
                  <div className="truncate text-[11px] text-gris">{primerNombre(d.mamita_name)}</div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <b className="text-[14px] text-guinda">{soles(d.price)}</b>
                    {cierre.abierto && d.available > 0 && <button onClick={() => (cart.qtyOf(d.id) ? cart.add(d.id, d.mamita_id, 1) : agregarRapido(d))} aria-label={`Pedir otra vez ${d.name}`}
                      className="grid h-8 w-8 place-items-center rounded-full bg-guinda text-white shadow-[0_6px_12px_-6px_rgb(216_0_98/0.9)]"><Plus size={17} /></button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <BannerEventos />

      <div className="mt-7 flex items-end justify-between">
        <div>
          <Eyebrow>Hecho hoy</Eyebrow>
          <h2 className="mt-0.5 font-serif text-[23px] font-extrabold leading-tight text-tinta">Platitos con sabor a casa</h2>
        </div>
        <span className="pb-1 text-xs text-gris">{filtered.length} opciones</span>
      </div>
      <div id="lista-platos" />

      {!dishes ? <Loading /> : filtered.length === 0 ? (
        <EmptyState icon={<CookingPot />} title="No encontramos platitos" text="Prueba con otra categoría, zona o quita algún filtro." />
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {filtered.map((d) => <DishCard key={d.id} d={d} fav={favs.includes(d.id)} onFav={() => toggle(d.id)} userAllergies={alergias} distancia={dist[d.mamita_id]}
            enCarrito={cart.qtyOf(d.id)} onAdd={cierre.abierto ? () => (cart.qtyOf(d.id) ? cart.add(d.id, d.mamita_id, 1) : agregarRapido(d)) : undefined} onRemove={() => cart.removeOne(d.id)} />)}
        </div>
      )}

      {cart.count > 0 && (
        <Link to="/comensal/carrito" data-testid="barra-carrito" data-flotante
          className="rise fixed inset-x-0 bottom-[78px] z-20 mx-auto flex w-[calc(100%-32px)] max-w-[448px] items-center gap-3 rounded-[20px] bg-guinda px-4 py-3 text-white shadow-[0_14px_30px_-12px_rgb(216_0_98/0.9)]">
          <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-white/15"><ShoppingBag size={19} />
            <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#FFE07A] px-1 text-[11px] font-extrabold text-tinta">{cart.count}</span></span>
          <span className="flex-1 text-sm leading-tight"><b>Ver carrito</b><span className="block text-[12px] text-white/75">
            {cart.count} {cart.count === 1 ? 'plato' : 'platos'}{resumenCarrito.mamitas > 1 ? ` · ${resumenCarrito.mamitas} mamitas` : ''}</span></span>
          <b className="whitespace-nowrap">{soles(resumenCarrito.total)}</b>
          <ChevronRight size={18} />
        </Link>
      )}
      {active && (
        <Link to={`/comensal/pedidos/${active.id}`}
          data-flotante className={`rise fixed inset-x-0 ${cart.count > 0 ? 'bottom-[148px]' : 'bottom-[78px]'} z-20 mx-auto flex w-[calc(100%-32px)] max-w-[448px] items-center gap-3 rounded-2xl bg-guinda px-4 py-3 text-white shadow-[0_12px_30px_-10px_rgb(216_0_98/0.8)]`}>
          <span className="relative flex h-3 w-3"><span className="absolute h-full w-full animate-ping rounded-full bg-white/70" /><span className="relative h-3 w-3 rounded-full bg-white" /></span>
          <span className="flex-1 text-sm"><b>Ver mi pedido</b> · {active.status === 'reservado' ? 'Falta completar el pago'
            : active.status === 'en_camino' && active.aviso_salida_at ? 'Ya salió · va en camino 🛵' : STATUS_LABEL[active.status]}</span>
          <ChevronRight size={18} />
        </Link>
      )}
      {(cart.count > 0 || active) && <div className={cart.count > 0 && active ? 'h-36' : 'h-16'} aria-hidden />}

      <Sheet open={!!rapido} onClose={() => setRapido(null)} title={rapido && rapido.allergens.some((a) => alergias.includes(a)) ? 'Confirma antes de agregar' : 'Alérgenos de este plato'}>
        {rapido && (() => {
          const mios = rapido.allergens.filter((a) => alergias.includes(a))
          return (
            <>
              <div className={`rounded-2xl p-3 text-sm ${mios.length ? 'border border-[#f0b4b4] bg-[#fde8e8] text-[#8f1f1f]' : 'bg-[#fff4ea] text-[#7a3d0c]'}`} role="alert">
                <b>{rapido.name}</b> contiene: {rapido.allergens.join(', ')}.
                {mios.length > 0 && <span className="mt-1 block font-bold">⚠️ Incluye tu alergia: {mios.join(', ')}.</span>}
              </div>
              {mios.length > 0 && (
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 h-5 w-5 accent-[#D80062]" checked={riesgo} onChange={(e) => setRiesgo(e.target.checked)} />
                  Entiendo el riesgo y confirmo que este pedido es seguro para quien lo va a comer.
                </label>
              )}
              <div className="mt-5 space-y-2">
                <Button disabled={mios.length > 0 && !riesgo} onClick={() => { cart.add(rapido.id, rapido.mamita_id, 1); setRapido(null) }}>
                  {mios.length ? 'Agregar de todos modos' : 'Entendido, agregar al carrito'}
                </Button>
                <Button variant="tertiary" onClick={() => setRapido(null)}>Mejor no</Button>
              </div>
            </>
          )
        })()}
      </Sheet>
    </Screen>
  )
}

/** Filtro como chip: «Zona ▾». Con algo elegido se pinta coral. */
function ChipSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const elegido = options.find(([v]) => v === value && v !== '')
  return (
    <label className={`relative inline-flex min-h-[38px] shrink-0 items-center rounded-full pl-3.5 pr-8 text-[13px] font-bold transition ${elegido ? 'bg-guinda text-white shadow-[0_6px_14px_-8px_rgb(216_0_98/0.9)]' : 'border border-guinda/25 bg-white text-gris'}`}>
      <span aria-hidden>{elegido ? elegido[1] : label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="absolute inset-0 cursor-pointer appearance-none opacity-0">
        {options.map(([v, l]) => <option key={v} value={v}>{v === '' ? `${label}: ${l}` : l}</option>)}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-2.5" />
    </label>
  )
}

/* ===================== DETALLE DE PLATO ===================== */
export function DishDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile } = useAuth()
  const cart = useCart()
  const { favs, toggle } = useFavorites()
  const [d, setD] = useState<DishView | null | undefined>(undefined)
  const [mamita, setMamita] = useState<MamitaPublic | null>(null)
  const [qty, setQty] = useState(1)
  const [photo, setPhoto] = useState(0)
  const [extras, setExtras] = useState<string[]>([])
  const [agregado, setAgregado] = useState(false)
  const [allergyOpen, setAllergyOpen] = useState(false)
  const [confirmAllergens, setConfirmAllergens] = useState(false)
  const [riskChecked, setRiskChecked] = useState(false)
  const [show3d, setShow3d] = useState(false)
  const [panel, setPanel] = useState<'ingredientes' | 'nutricion' | 'comentarios'>('ingredientes')
  const misAlergias = profile?.allergies ?? []
  const cierre = useCierre()
  useEffect(() => { if (id) api.registrarInteraccion('ver_plato', id) }, [id])

  useEffect(() => {
    api.getDish(id!).then((x) => {
      setD(x)
      if (x) api.getMamita(x.mamita_id).then(setMamita).catch(() => {})
    }).catch(() => setD(null))
  }, [id])
  // Al abrir un plato con alérgenos del usuario, aparece de inmediato la advertencia
  useEffect(() => {
    if (d && d.allergens.some((a) => misAlergias.includes(a))) setAllergyOpen(true)
  }, [d]) // eslint-disable-line react-hooks/exhaustive-deps

  if (d === undefined) return <Screen><Loading /></Screen>
  if (d === null) return <Screen><EmptyState icon={<X />} title="Este plato ya no está" text="Puede que la mamita lo haya retirado." action={<Button onClick={() => nav('/comensal')}>Volver al menú</Button>} /></Screen>

  const choque = d.allergens.filter((a) => misAlergias.includes(a))
  const agotado = d.available === 0
  const maxQty = Math.max(1, Math.min(d.available, 20))
  const modos = [d.delivery_mode !== 'recojo' && 'Delivery', d.delivery_mode !== 'delivery' && 'Recojo', d.dine_in && 'Comer en casa de mamita'].filter(Boolean).join(' · ')
  const extrasSel = d.extras.filter((x) => extras.includes(x.id))
  const unit = d.price + extrasSel.reduce((a, x) => a + x.price, 0)

  // Al pedir: SIEMPRE se muestran los alérgenos del plato (y con más fuerza si son del usuario)
  function pedir() {
    if (!cierre.abierto) return
    if (d!.allergens.length > 0) { setRiskChecked(false); setConfirmAllergens(true); return }
    agregar()
  }
  function agregar() {
    if (!d) return
    cart.add(d.id, d.mamita_id, qty, extras)
    // no hace falta ir plato por plato: puede seguir eligiendo (de esta u otras mamitas) y pagar todo junto
    setAgregado(true)
  }

  return (
    <Screen nav={false} className="!px-0 !pt-0">
      <div className="hero-coral rounded-b-[34px] px-4 pb-5 pt-4">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] bg-[#2b2023] shadow-[0_18px_36px_-18px_rgb(60_10_10/0.9)]">
        <DishPhoto src={d.photos[photo]} alt={d.name} className="h-full w-full object-cover" onClick={() => d.photos.length > 1 && setPhoto((photo + 1) % d.photos.length)} />
        <button onClick={() => nav(-1)} aria-label="Volver" className="absolute left-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/95 shadow"><ChevronLeft /></button>
        <Corazon on={favs.includes(d.id)} onToggle={() => toggle(d.id)} label="Favorito" size={24} className="absolute right-4 top-4 h-11 w-11 !text-guinda" />
        <button onClick={() => { api.registrarInteraccion('ver_3d', d.id); setShow3d(true) }} className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-[13px] font-extrabold text-guinda shadow-lg">
          <Rotate3d size={17} /> Ver en 3D
        </button>
        {d.photos.length > 1 && <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-[11px] text-white">Foto {photo + 1} de {d.photos.length}</span>}
        {agotado && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-guinda/75"><span className="rounded-full border border-white/70 px-4 py-1.5 font-extrabold tracking-[0.25em] text-white">AGOTADO</span></div>}
      </div>
      <FotoRef nombre={d.name} className="mt-2 text-center !text-[11.5px] !text-white/85" />
      </div>
      <div className="px-5 pb-40 pt-5">
        <CierreBanner className="mb-4" siempre />
        {choque.length > 0 && (
          <div className="mb-4 flex gap-3 rounded-2xl border border-[#f0b4b4] bg-[#fde8e8] p-3.5 text-sm text-[#8f1f1f]" role="alert">
            <ShieldAlert className="shrink-0" />
            <div><b>Ojo: contiene {choque.join(', ')}</b>, que marcaste en tus alergias. Consulta con la mamita antes de pedir.</div>
          </div>
        )}
        <Eyebrow>¡Mira qué rico se ve!</Eyebrow>
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <h1 className="font-serif text-[32px] font-bold leading-[1.05]">{d.name}</h1>
          <div className="whitespace-nowrap rounded-full bg-guinda-50 px-3 py-1 text-[21px] font-extrabold text-guinda">{soles(d.price)}</div>
        </div>
        <Link to={`/comensal/mamita/${d.mamita_id}`} className="mt-2 inline-flex items-center gap-2 text-[14px] text-gris">
          <Avatar name={d.mamita_name} url={mamita?.avatar_url} size={28} /> <span>Preparado por <b className="text-tinta">Mamita {primerNombre(d.mamita_name)}</b></span>
        </Link>
        <div className="mt-1 flex items-center gap-2 text-xs text-gris">
          <Tenedores value={d.rating} size={16} etiqueta />
          <button type="button" onClick={() => { setPanel('comentarios'); setTimeout(() => document.getElementById('panel-plato')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) }} className="font-semibold text-guinda underline">{d.review_count} {d.review_count === 1 ? 'comentario' : 'comentarios'}</button>
        </div>
        {d.description && <p className="mt-3 text-[15px] text-gris">{d.description}</p>}

        {/* alérgenos: bien visibles, en círculos, justo debajo del plato */}
        <section className={`mt-4 rounded-[24px] p-4 ${choque.length ? 'bg-[#FDECEC] ring-2 ring-[#E04848]/40' : 'bg-guinda-50'}`} data-testid="alergenos-plato" aria-label="Alérgenos del plato">
          <p className={`font-serif text-[17px] font-bold leading-tight ${choque.length ? 'text-[#B42323]' : 'text-tinta'}`}>
            {choque.length ? `¡Cuidado! Lleva ${choque.join(' y ').toLowerCase()}, que marcaste como alergia` : d.allergens.length ? 'Antes de pedir, mira lo que contiene 💗' : 'Este platito no declara alérgenos 💚'}
          </p>
          {d.allergens.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-3">
              {d.allergens.map((a) => {
                const mio = misAlergias.includes(a)
                return (
                  <li key={a} className="flex w-[66px] flex-col items-center gap-1 text-center">
                    <span className={`grid h-14 w-14 place-items-center rounded-full text-[26px] shadow-[0_6px_14px_-8px_rgb(0_0_0/0.4)] ${mio ? 'bg-[#E04848] ring-4 ring-[#E04848]/25' : 'bg-white ring-2 ring-guinda/25'}`} aria-hidden>{ICONO_OPCION[a] ?? '⚠️'}</span>
                    <span className={`text-[11.5px] font-extrabold leading-tight ${mio ? 'text-[#B42323]' : 'text-tinta'}`}>{a}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-3 text-[12.5px] leading-snug text-gris">Se cocina en una cocina de casa: puede haber contacto con otros alimentos. Si tienes alguna alergia, pregúntale a la mamita con confianza antes de pedir.</p>
        </section>

        {/* opciones en cuadros: lo que lleva · lo que te aporta · lo que dicen */}
        <div id="panel-plato" className="mt-4 grid scroll-mt-24 grid-cols-3 gap-2.5" role="tablist" aria-label="Conoce tu platito">
          {([['ingredientes', '🥕', 'Lo que lleva', 'Ingredientes'], ['nutricion', '💪', 'Lo que te aporta', 'Nutrición'], ['comentarios', '💬', 'Lo que dicen', `Comentarios (${d.review_count})`]] as const).map(([k, e, t, sub]) => (
            <button key={k} type="button" role="tab" aria-selected={panel === k} onClick={() => setPanel(k)} data-testid={`opcion-${k}`}
              className={`flex flex-col items-center gap-1 rounded-[20px] px-1 py-3 text-center transition ${panel === k ? 'bg-guinda text-white shadow-[0_12px_24px_-12px_rgb(216_0_98/0.9)]' : 'tarjeta text-tinta'}`}>
              <span className={`grid h-11 w-11 place-items-center rounded-2xl text-[24px] ${panel === k ? 'bg-white/20' : 'bg-guinda-50'}`} aria-hidden>{e}</span>
              <b className="text-[13px] leading-tight">{t}</b>
              <span className={`text-[10.5px] ${panel === k ? 'text-white/85' : 'text-gris'}`}>{sub}</span>
            </button>
          ))}
        </div>
        <div className="tarjeta mt-3 p-4" role="tabpanel">
          {panel === 'ingredientes' && <>
            <h2 className="font-serif text-[21px] font-bold">¿Qué lleva este platito?</h2>
            <p className="mb-3 text-[12.5px] text-gris">Todo lo que {primerNombre(d.mamita_name)} usó para prepararlo, con cariño.</p>
            <IngredientesIconos d={d} />
            <p className="mt-3 text-[12px] text-gris">Ingredientes: {d.ingredients}</p>
            <div className="mt-3 flex flex-wrap gap-2">{dishTags(d, misAlergias).map((t) => <Tag key={t.label} label={t.label} alert={t.alert} />)}</div>
          </>}
          {panel === 'nutricion' && <>
            <h2 className="font-serif text-[21px] font-bold">Lo que aporta este platito</h2>
            {tieneNutricion(d.nutrition) ? <>
              <p className="mb-3 text-[12.5px] text-gris">Por porción, según la mamita (aproximado). Para que comas rico y te cuides.</p>
              <LoQueAporta n={d.nutrition} />
            </> : <p className="mt-1 text-[13.5px] text-gris">{primerNombre(d.mamita_name)} aún no nos contó lo que aporta este platito. Si te interesa, pregúntale con confianza 💬</p>}
            <div className="mt-4"><GuiaNutricional /></div>
          </>}
          {panel === 'comentarios' && <DishComments dishId={d.id} />}
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-guinda-50 px-4 py-3 text-guinda" data-testid="horario-entrega">
          <Timer size={20} className="mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-bold">Horario de entrega: {horarioTexto(d.available_from, d.available_to)}</div>
            <div className="text-xs text-cafe">{primerNombre(d.mamita_name)} {d.delivery_mode === 'recojo' && !d.dine_in ? 'te espera para el recojo' : 'entrega tus pedidos'} en este horario.</div>
          </div>
        </div>

        {d.extras.length > 0 && (
          <fieldset className="tarjeta mt-5 p-4" data-testid="extras-plato">
            <legend className="sr-only">Agrega extras</legend>
            <p className="font-serif text-[19px] font-bold">Agrega extras</p>
            <p className="mb-3 text-xs text-gris">Acompañamientos que {primerNombre(d.mamita_name)} prepara para este platito</p>
            <div className="grid grid-cols-2 gap-2.5 min-[400px]:grid-cols-3">
              {d.extras.map((x) => {
                const on = extras.includes(x.id)
                return (
                  <button key={x.id} type="button" aria-pressed={on} onClick={() => setExtras(on ? extras.filter((e) => e !== x.id) : [...extras, x.id])}
                    className={`tile-ingrediente relative flex flex-col items-center gap-1 rounded-[18px] border-2 px-2 py-3 text-center transition ${on ? 'border-guinda bg-guinda-50 shadow-[0_10px_20px_-12px_rgb(216_0_98/0.9)]' : 'border-borde bg-white'}`}>
                    <span className={`grid h-12 w-12 place-items-center rounded-full text-[26px] ${on ? 'bg-white' : 'bg-crema-200'}`} aria-hidden>{iconoExtra(x.name)}</span>
                    <span className="text-[12.5px] font-bold leading-tight text-tinta">{x.name}</span>
                    <span className="text-[12.5px] font-extrabold text-guinda">+ {soles(x.price)}</span>
                    {on && <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-guinda text-white"><Check size={14} strokeWidth={3} /></span>}
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          {[['Categoría', d.category], ['Conservación', d.conservation || (d.tags.filter((t) => /recalentar|fresco/i.test(t)).join(' · ') || 'No declarada')], ['Entrega', modos + (d.delivery_mode !== 'recojo' && d.delivery_cost != null ? ` · delivery ${soles(d.delivery_cost)}` : '')]].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-borde bg-white p-3"><div className="text-[11px] text-gris">{k}</div><div className="mt-0.5 text-[13px] font-semibold leading-snug">{v}</div></div>
          ))}
        </div>

        <div className={`mt-4 rounded-[20px] border p-4 ${agotado ? 'border-borde bg-[#f6f1ef]' : 'border-borde bg-white'}`}>
          <div className="flex items-center justify-between">
            <span className={`text-sm font-extrabold tracking-wider ${agotado ? 'text-gris' : d.available === 1 ? 'text-naranja' : 'text-ok'}`}>
              {agotado ? 'AGOTADO' : d.available === 1 ? 'ÚLTIMA PORCIÓN' : 'DISPONIBLE'}
            </span>
            <span className="text-xs text-gris">Stock actual: {d.available} {d.available === 1 ? 'porción' : 'porciones'}</span>
          </div>
          <div className="mt-2.5"><StockBar available={d.available} portions={d.portions} /></div>
          {d.reserved > 0 && <p className="mt-2 text-[11px] text-gris">{d.reserved} reservada(s) por otros comensales en este momento.</p>}
        </div>

        <div className="mt-4 rounded-[20px] border border-borde bg-white p-4">
          <Link to={`/comensal/mamita/${d.mamita_id}`} className="flex items-center gap-3">
            <Avatar name={d.mamita_name} url={mamita?.avatar_url} size={52} />
            <div className="flex-1">
              <div className="text-[11px] text-gris">Conoce a quien lo preparó</div>
              <div className="font-bold">{d.mamita_name}</div>
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-gris"><Ollitas value={d.mamita_rating} compacto size={15} /> · {mamita?.public_zone_label || d.mamita_zone}</div>
            </div>
            <ChevronRight />
          </Link>
          <Link to={`/comensal/chat/${d.mamita_id}?plato=${d.id}`} className="mt-3 block"><Button variant="tertiary"><MessageCircle size={18} /> Hablar con la mamita</Button></Link>
        </div>
        <RouteCard className="mt-4" title={`¿A cuánto está la cocina de ${primerNombre(d.mamita_name)}?`}
          to={mamita?.lat != null && mamita.lng != null ? { lat: mamita.lat, lng: mamita.lng } : null}
          toLabel={`Zona de ${primerNombre(d.mamita_name)}`} approx googleDest={d.mamita_zone} />

      </div>

      <div data-flotante className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[480px] items-center gap-3 border-t border-borde bg-white px-5 py-3 safe-bottom">
        {cierre.abierto ? <>
          <Stepper value={qty} onChange={setQty} max={maxQty} />
          <Button onClick={pedir} disabled={agotado} className="flex-1">
            <span className="whitespace-nowrap">{agotado ? 'AGOTADO' : `Agregar · ${soles(unit * qty)}`}</span>
          </Button>
        </> : (
          <Button disabled className="flex-1" data-testid="agregar-cerrado"><Lock size={17} /> <span className="whitespace-nowrap">Pedidos cerrados · vuelve mañana</span></Button>
        )}
      </div>

      {show3d && (
        <Suspense fallback={<div className="fixed inset-0 z-[70] grid place-items-center bg-[#1c1416] text-sm text-white/80">Preparando la vista 3D…</div>}>
          <Dish3DViewer src={d.photos[0]} name={d.name} onClose={() => setShow3d(false)} />
        </Suspense>
      )}

      {allergyOpen && choque.length > 0 && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 px-6" role="alertdialog" aria-modal="true" aria-labelledby="alerta-alergia">
          <div className="rise w-full max-w-[380px] overflow-hidden rounded-[28px] bg-white shadow-2xl">
            <div className="bg-[#b42323] px-6 pb-5 pt-6 text-center text-white">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-white/15"><ShieldAlert size={34} /></div>
              <h2 id="alerta-alergia" className="mt-3 font-serif text-2xl font-bold">¡Alerta de alergia!</h2>
              <p className="mt-1 text-sm text-white/90">Este plato contiene algo que registraste como alergia</p>
            </div>
            <div className="p-6">
              <div className="flex flex-wrap justify-center gap-2">
                {choque.map((a) => <span key={a} className="rounded-full bg-[#fde8e8] px-3 py-1.5 text-sm font-extrabold text-[#a32020]">⚠ {a}</span>)}
              </div>
              <p className="mt-4 text-center text-sm text-gris">
                <b className="text-tinta">{d.name}</b> de {d.mamita_name} declara <b className="text-tinta">{d.allergens.join(', ')}</b>.
                Además, en una cocina casera puede haber contacto cruzado.
              </p>
              <div className="mt-5 space-y-2">
                <Button onClick={() => nav('/comensal')}>Volver al menú</Button>
                <Button variant="tertiary" onClick={() => setAllergyOpen(false)}>Ver el plato de todos modos</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Sheet open={confirmAllergens} onClose={() => setConfirmAllergens(false)} title={choque.length ? 'Confirma antes de agregar' : 'Alérgenos de este plato'}>
        <div className={`flex gap-3 rounded-2xl p-3.5 text-sm ${choque.length ? 'bg-[#fde8e8] text-[#8f1f1f]' : 'bg-[#fff4ea] text-[#7a3d0c]'}`}>
          <ShieldAlert className="shrink-0" />
          <div>
            <b>{d.name}</b> contiene: <b>{d.allergens.join(', ')}</b>.
            {choque.length > 0 ? <> Marcaste <b>{choque.join(', ')}</b> en tus alergias.</> : ' Si tú o quien lo comerá es alérgico a alguno, no lo pidas o consulta con la mamita.'}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">{d.allergens.map((a) => <Tag key={a} label={a} alert />)}</div>
        {choque.length > 0 && (
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[#D80062]" checked={riskChecked} onChange={(e) => setRiskChecked(e.target.checked)} />
            Entiendo el riesgo y confirmo que este pedido es seguro para quien lo va a comer (por ejemplo, es para otra persona).
          </label>
        )}
        <div className="mt-5 space-y-2">
          <Button disabled={choque.length > 0 && !riskChecked} onClick={() => { setConfirmAllergens(false); agregar() }}>
            {choque.length ? 'Agregar de todos modos' : 'Entendido, agregar al carrito'}
          </Button>
          <Button variant="tertiary" onClick={() => setConfirmAllergens(false)}>Mejor no</Button>
        </div>
      </Sheet>

      <Sheet open={agregado} onClose={() => setAgregado(false)} title="¡Agregado a tu carrito!">
        <div className="flex items-center gap-3 rounded-2xl bg-crema p-3">
          <DishPhoto src={d.photos[0]} alt={d.name} className="h-12 w-12 rounded-xl object-cover" />
          <div className="text-sm"><b>{qty} × {d.name}</b>{extrasSel.length > 0 && <span className="block text-xs text-gris">+ {extrasSel.map((x) => x.name).join(', ')}</span>}</div>
        </div>
        <p className="mt-3 text-sm text-gris">Puedes sumar más platos —de esta u otras mamitas— y pagar todo junto en un solo paso.</p>
        <div className="mt-4 space-y-2">
          <Button onClick={() => { setAgregado(false); nav('/comensal/carrito') }}>Ir al carrito · {cart.count} {cart.count === 1 ? 'plato' : 'platos'}</Button>
          <Button variant="tertiary" onClick={() => { setAgregado(false); nav('/comensal') }}>Seguir eligiendo platos</Button>
        </div>
      </Sheet>
    </Screen>
  )
}

/* ===================== PERFIL PÚBLICO DE LA MAMITA ===================== */
export function MamitaPublicPage() {
  const { id } = useParams()
  const { profile } = useAuth()
  const [m, setM] = useState<MamitaPublic | null | undefined>(undefined)
  const [dishes, setDishes] = useState<DishView[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const { favs, toggle } = useFavorites()
  useEffect(() => {
    api.registrarInteraccion('ver_mamita', id)
    api.getMamita(id!).then(setM).catch(() => setM(null))
    api.listDishes().then((ds) => setDishes(ds.filter((d) => d.mamita_id === id))).catch(() => {})
    api.listReviews({ mamitaId: id! }).then((r) => setReviews(r.filter((x) => x.kind === 'mamita'))).catch(() => {})
  }, [id])
  if (m === undefined) return <Screen><Loading /></Screen>
  if (!m) return <Screen><EmptyState icon={<X />} title="No encontramos a esta mamita" text="" /></Screen>
  const horario = dishes.length ? `${dishes.map((d) => d.available_from).sort()[0]}–${dishes.map((d) => d.available_to).sort().at(-1)}` : ''
  const modos = [dishes.some((d) => d.delivery_mode !== 'recojo') && '🛵 Delivery', dishes.some((d) => d.delivery_mode !== 'delivery') && '🛍️ Recojo', dishes.some((d) => d.dine_in) && '🏠 Comer en su casa'].filter(Boolean) as string[]
  return (
    <Screen className="!px-0 !pt-0">
      <div className="hero-coral rounded-b-[34px] px-5 pb-6 pt-5 text-white">
        <AdornosColgantes />
        <div className="relative z-[1] flex items-center gap-4">
          <div className="rounded-full ring-4 ring-white/40"><Avatar name={m.full_name} url={m.avatar_url} size={86} /></div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">Mamita de {m.zone}</p>
            <h1 className="font-serif text-[27px] font-extrabold leading-[1.05]">{m.full_name}</h1>
            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-white/90"><MapPin size={14} /> {m.public_zone_label || m.zone}</div>
          </div>
        </div>
        <div className="relative z-[1] mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-[18px] bg-white px-1 py-2.5 text-tinta"><Ollitas value={m.rating} compacto size={18} className="justify-center" /><div className="mt-0.5 text-[11px] text-gris">{m.rating_count} {m.rating_count === 1 ? 'opinión' : 'opiniones'}</div></div>
          <div className="rounded-[18px] bg-white px-1 py-2.5 text-tinta"><b className="text-[18px]">🍲 {dishes.length}</b><div className="mt-0.5 text-[11px] text-gris">platitos hoy</div></div>
          <div className="rounded-[18px] bg-white px-1 py-2.5 text-tinta"><b className="text-[15px]">🕐 {horario || '—'}</b><div className="mt-0.5 text-[11px] leading-tight text-gris">horario de entrega</div></div>
        </div>
      </div>
      <div className="px-5 pt-5">
        {m.bio && <div className="tarjeta p-4"><p className="text-[12px] font-extrabold uppercase tracking-wider text-guinda">Así cocino</p><p className="mt-1 text-[15px] text-tinta">{m.bio}</p></div>}
        {modos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{modos.map((x) => <span key={x} className="inline-flex items-center gap-1.5 rounded-full bg-guinda-50 px-3 py-1.5 text-[13px] font-bold text-guinda">{x}</span>)}</div>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href="#menu-mamita"><Button>Ver menú</Button></a>
          <Link to={`/comensal/chat/${m.id}`}><Button variant="tertiary"><MessageCircle size={18} /> Hablar con la mamita</Button></Link>
        </div>
        <RouteCard className="mt-4" title={`¿A cuánto está ${primerNombre(m.full_name)}?`}
          to={m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : null}
          toLabel={`Zona de ${primerNombre(m.full_name)}`} approx googleDest={m.zone} />
        {(m.house_rules ?? []).length > 0 && dishes.some((d) => d.dine_in) && (
          <Card className="mt-5 !border-[#f3d4bf]" >
            <div className="flex items-center gap-2 font-serif text-xl font-bold"><ScrollText size={20} className="text-guinda" /> Normas de mi casa</div>
            <p className="mt-0.5 text-xs text-gris">Si eliges <b>comer en el hogar</b> de {primerNombre(m.full_name)}, te pedimos respetar:</p>
            <ul className="mt-2 space-y-1.5" data-testid="normas-publicas">{m.house_rules!.map((r) => <li key={r} className="flex gap-2 text-sm"><span aria-hidden>🍽️</span>{r}</li>)}</ul>
          </Card>
        )}
        {(m.home_description || m.home_photos.length > 0) && (
          <Card tone="crema" className="mt-5">
            <div className="font-serif text-xl font-bold">Así es mi hogar</div>
            {m.home_description && <p className="mt-1 text-sm text-gris">{m.home_description}</p>}
            {m.home_photos.length > 0 && <div className="mt-3 flex gap-2 overflow-x-auto">{m.home_photos.map((p, i) => <img key={i} src={p} alt="Cocina" className="h-28 w-40 rounded-xl object-cover" />)}</div>}
          </Card>
        )}
        <section className="mt-7">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-2xl font-bold">Lo que dicen de {primerNombre(m.full_name)}</h2>
            <span className="pb-1 text-xs text-gris"><Stars value={m.rating} count={m.rating_count} /></span>
          </div>
          {reviews.length === 0 ? <p className="mt-2 text-sm text-gris">Aún no tiene opiniones. ¡Sé el primero en dejarle tus ollitas!</p>
            : <ComentariosOllitas reviews={reviews.slice(0, 6)} />}
        </section>
        <h2 id="menu-mamita" className="mt-7 scroll-mt-20 font-serif text-2xl font-bold">Sus platitos de hoy</h2>
        {dishes.length === 0 ? <p className="mt-2 text-sm text-gris">Hoy no tiene platos publicados.</p> : (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {dishes.map((d) => <DishCard key={d.id} d={d} fav={favs.includes(d.id)} onFav={() => toggle(d.id)} userAllergies={profile?.allergies ?? []} />)}
          </div>
        )}
      </div>
    </Screen>
  )
}

