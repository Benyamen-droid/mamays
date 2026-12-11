import { BotonMenu, MenuEscritorio } from './MenuLateral'
import { inicioDe } from '../lib/types'
import { MAMAYS_CORAL, MamaysLogo } from './Brand'
import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, ChefHat, ChevronLeft, Clock, CookingPot, DoorOpen, ImagePlus, Leaf, LogOut, Minus, Plus, ReceiptText, RotateCcw, Salad, ShoppingBag, Sparkles, Store, TriangleAlert, Truck, UserRound, Wallet, X,
} from 'lucide-react'
import { useAuth, useCart, useNotifications, useToast } from '../context/AppContext'
import { api } from '../data'
import type { ImageKind } from '../data/api'
import { comprimirImagen, primerNombre } from '../lib/format'
import { dishArt } from '../data/demoArt'
import { respaldoRemoto } from '../data/realPhotos'
import { Hirviendo, Ollitas } from './Cocina'
import { AdornosColgantes, Chullo, GorroNavidad, GuirnaldaNavidad, esNavidad } from './Navidad'

/* ---------------- Marca ---------------- */
/** Logo oficial de Mamays (vector). Coral sobre fondo claro; blanco sobre coral. */
export function Logo({ light = false, small = false }: { light?: boolean; small?: boolean }) {
  const logo = <MamaysLogo className={small ? 'h-7 w-auto' : 'h-12 w-auto'} tagline={!small} color={light ? '#fff' : MAMAYS_CORAL} />
  if (small || !esNavidad()) return logo
  return <span className="relative inline-block">{logo}<GorroNavidad className="gorro-logo-grande" /></span>
}

export const Eyebrow = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <div className={`eyebrow ${className}`}>{children}</div>

export function Avatar({ name, url, size = 44 }: { name: string; url?: string; size?: number }) {
  if (url) return <img src={url} alt={name} className="rounded-full object-cover border-2 border-white shadow" style={{ width: size, height: size }} />
  const ini = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'
  return (
    <div className="grid place-items-center rounded-full bg-guinda-50 text-guinda font-serif font-bold border-2 border-white shadow"
      style={{ width: size, height: size, fontSize: size * 0.38 }} aria-label={name}>{ini}</div>
  )
}

/** Calificación de las mamitas: en OLLITAS (el color cambia según sea baja, media o alta). Los platos van en tenedores. */
export function Stars({ value, count, className = '' }: { value: number | null; count?: number; className?: string }) {
  return <Ollitas value={value} count={count} size={14} className={`align-middle ${className}`} />
}

/* ---------------- Foto de plato con respaldo ---------------- */
const ARTS = ['arroz', 'queso', 'aji', 'trucha', 'sopa', 'quinua', 'verde', 'carne']
/** Muestra la foto real; si no carga (sin internet o enlace roto), pone una ilustración en su lugar */
/** Ilustración de respaldo de un plato (la misma en tarjetas, detalle y visor 3D) */
export function dishFallbackArt(name: string) {
  const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 0)
  return dishArt(ARTS[seed % ARTS.length], seed)
}

export function DishPhoto({ src, alt, className = '', onClick }: { src?: string; alt: string; className?: string; onClick?: () => void }) {
  // 1) foto incluida en la app → 2) la misma foto desde internet → 3) ilustración
  const [paso, setPaso] = useState(0)
  const remota = src ? respaldoRemoto(src) : null
  const actual = !src ? null : paso === 0 ? src : paso === 1 && remota ? remota : null
  const art = dishFallbackArt(alt)
  return <img src={actual ?? art} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={() => setPaso((x) => (x === 0 && remota ? 1 : 2))} onClick={onClick} className={className} />
}

/** Leyenda bajo cada foto de plato: es una foto de referencia */
export const FotoRef = ({ nombre, className = '' }: { nombre: string; className?: string }) =>
  <p className={`foto-ref ${className}`} data-testid="foto-ref">📷 Foto referencial · {nombre}</p>

/* ---------------- Botones ---------------- */
/** Tres niveles MAMAYS: principal (coral sólido) · secundario (coral claro) · terciario (blanco con borde coral) */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'tertiary' | 'dark' | 'ghost' | 'danger'; loading?: boolean; full?: boolean }
export function Button({ variant = 'primary', loading, full = true, className = '', children, disabled, ...rest }: BtnProps) {
  const principal = 'bg-guinda text-white shadow-[0_10px_22px_-10px_rgb(216_0_98/0.75)] hover:bg-guinda-700 disabled:bg-[#F3A6C8] disabled:shadow-none'
  const styles = {
    primary: principal,
    dark: principal, // ya no hay botones oscuros: todo es coral MAMAYS
    secondary: 'bg-guinda-50 text-guinda hover:bg-[#F9D3E5] disabled:opacity-60',
    tertiary: 'bg-white text-guinda border-[1.5px] border-guinda/45 hover:bg-guinda-50 disabled:opacity-60',
    ghost: 'bg-transparent text-guinda hover:bg-guinda-50',
    danger: 'bg-white text-[#a32020] border border-[#f0c9c9] hover:bg-[#fff1f1]',
  }[variant]
  return (
    <button {...rest} disabled={disabled || loading}
      className={`${full ? 'w-full' : ''} inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[18px] px-5 py-3 text-[15.5px] font-extrabold transition active:scale-[.98] disabled:cursor-not-allowed ${styles} ${className}`}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  )
}

/** Chip de filtro: seleccionado = coral con texto blanco; sin seleccionar = blanco, borde coral suave, texto gris */
export function Chip({ on, onClick, children, icon, className = '', ...rest }: { on?: boolean; onClick?: () => void; children: ReactNode; icon?: ReactNode; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children'>) {
  return (
    <button type="button" {...rest} onClick={onClick} aria-pressed={on}
      className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold transition ${on ? 'bg-guinda text-white shadow-[0_6px_14px_-8px_rgb(216_0_98/0.9)]' : 'border border-guinda/25 bg-white text-gris hover:border-guinda/50'} ${className}`}>
      {icon}{children}
    </button>
  )
}

export function BackButton({ to, label = 'Volver' }: { to?: string; label?: string }) {
  const nav = useNavigate()
  return (
    <button onClick={() => (to ? nav(to) : nav(-1))} className="inline-flex items-center gap-1 text-sm font-bold text-guinda py-2 -ml-1">
      <ChevronLeft size={18} /> {label}
    </button>
  )
}

/* ---------------- Formularios ---------------- */
export function Field({ label, hint, error, children, optional }: { label: string; hint?: string; error?: string; children: ReactNode; optional?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold text-tinta">
        {label} {optional && <span className="font-normal text-gris">(opcional)</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs font-semibold text-[#b42323]">{error}</span>
        : hint ? <span className="mt-1 block text-xs text-gris">{hint}</span> : null}
    </label>
  )
}

/** Íconos de alergias y opciones (mismo estilo que los ingredientes) */
export const ICONO_OPCION: Record<string, string> = { Vegetariano: '🌱', Vegano: '🥬', Saludable: '💚', 'Bajo en sal': '🧂', 'Se puede recalentar': '♨️', 'Consumir fresco': '🍃', Gluten: '🌾', Lactosa: '🥛', 'Maní': '🥜', 'Frutos secos': '🌰', Huevo: '🥚', Mariscos: '🦐', Pescado: '🐟', Soya: '🫘', Ninguna: '✅', Sésamo: '🌱', Mostaza: '🌭' }
export function CheckGrid({ options, value, onChange, noneLabel }: { options: readonly string[]; value: string[]; onChange: (v: string[]) => void; noneLabel?: string }) {
  const toggle = (o: string) => {
    if (o === noneLabel) return onChange(value.includes(o) ? [] : [o])
    const base = value.filter((x) => x !== noneLabel)
    onChange(base.includes(o) ? base.filter((x) => x !== o) : [...base, o])
  }
  const all = noneLabel ? [...options, noneLabel] : options
  return (
    <div className="grid grid-cols-3 gap-2">
      {all.map((o) => {
        const on = value.includes(o)
        return (
          <button type="button" key={o} onClick={() => toggle(o)} aria-pressed={on} aria-label={o}
            className={`tile-ingrediente relative flex flex-col items-center gap-1 rounded-[18px] border-2 px-1.5 py-2.5 text-center text-[12.5px] font-bold transition ${on ? 'border-guinda bg-guinda-50 text-guinda' : 'border-transparent bg-white text-cafe shadow-[0_6px_16px_-12px_rgb(90_30_30/0.6)]'}`}>
            <span className="text-[26px] leading-none" aria-hidden>{ICONO_OPCION[o] ?? '🍽️'}</span>
            <span className="leading-tight">{o}</span>
            {on && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-guinda text-white"><svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2 6l3 3 5-6" stroke="currentColor" strokeWidth="2.2" fill="none" /></svg></span>}
          </button>
        )
      })}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; icon?: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button type="button" key={o.value} onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-[12.5px] font-bold leading-tight transition ${value === o.value ? 'border-guinda bg-guinda text-white shadow-[0_8px_18px_-8px_rgb(216_0_98/0.7)]' : 'border-borde bg-white text-gris'}`}>
          {o.icon && <span className={`grid h-9 w-9 place-items-center rounded-full ${value === o.value ? 'bg-white/20 text-white' : 'bg-guinda-50 text-guinda'}`} aria-hidden>{o.icon}</span>}{o.label}
        </button>
      ))}
    </div>
  )
}

export function Stepper({ value, onChange, min = 1, max = 20, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label?: string }) {
  return (
    <div className="inline-flex items-center rounded-2xl border border-borde bg-white">
      <button type="button" aria-label="Quitar" disabled={value <= min} onClick={() => onChange(value - 1)} className="grid h-11 w-11 place-items-center text-guinda disabled:opacity-30"><Minus size={18} /></button>
      <span className="min-w-8 text-center font-bold">{value}{label && <span className="ml-1 text-xs font-semibold text-gris">{label}</span>}</span>
      <button type="button" aria-label="Agregar" disabled={value >= max} onClick={() => onChange(value + 1)} className="grid h-11 w-11 place-items-center text-guinda disabled:opacity-30"><Plus size={18} /></button>
    </div>
  )
}

/* ---------------- Etiquetas ---------------- */
const TAG_ICON: Record<string, ReactNode> = {
  Vegetariano: <Leaf size={13} />, Vegano: <Leaf size={13} />, Saludable: <Salad size={13} />, 'Bajo en sal': <Sparkles size={13} />,
  'Se puede recalentar': <RotateCcw size={13} />, 'Consumir fresco': <Clock size={13} />, Delivery: <Truck size={13} />, Recojo: <Store size={13} />,
  'Comer en casa de mamita': <DoorOpen size={13} />,
}
export function Tag({ label, alert, icon, sm }: { label: string; alert?: boolean; icon?: ReactNode; sm?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-semibold ${sm ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'} ${
      alert ? 'border-[#f3c9a4] bg-[#fff4ea] text-[#9a4b0f]' : 'border-borde bg-white text-cafe'}`}>
      {icon ?? (alert ? <TriangleAlert size={13} /> : TAG_ICON[label])}{label}
    </span>
  )
}

export function StockBar({ available, portions }: { available: number; portions: number }) {
  const pct = portions > 0 ? Math.round((available / portions) * 100) : 0
  const color = available === 0 ? '#c9b8bb' : available === 1 ? '#D9822B' : '#1F8A5B'
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#efe7e3]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="relative mb-4">
        <svg viewBox="0 0 60 22" className="absolute -top-5 left-1/2 w-12 -translate-x-1/2 text-guinda/40" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path className="steam" d="M16 20c-4-5 4-8 0-14" /><path className="steam" style={{ animationDelay: '.5s' }} d="M30 20c-4-5 4-8 0-16" /><path className="steam" style={{ animationDelay: '1s' }} d="M44 20c-4-5 4-8 0-14" />
        </svg>
        <div className="grid h-16 w-16 place-items-center rounded-full border-[3px] border-white bg-guinda-50 text-guinda shadow-[0_0_0_2px_#F8C9DE]">{icon}</div>
      </div>
      <div className="font-serif text-xl font-bold text-cafe">{title}</div>
      <p className="mt-1 max-w-[280px] text-sm text-gris">{text}</p>
      {action && <div className="mt-5 w-full max-w-[260px]">{action}</div>}
    </div>
  )
}

export function Loading({ text = 'Cargando…' }: { text?: string }) {
  return (
    <div className="py-6"><Hirviendo texto={text} /></div>
  )
}

export function Card({ children, className = '', tone = 'white' }: { children: ReactNode; className?: string; tone?: 'white' | 'crema' | 'rosa' }) {
  const bg = tone === 'crema' ? 'bg-crema-200 border-[#F7D3E3]' : tone === 'rosa' ? 'bg-guinda-50 border-[#F8C9DE]' : 'bg-white border-borde'
  return <div className={`rounded-[20px] border p-4 ${bg} ${className}`}>{children}</div>
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 lg:items-center lg:p-8" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="rise w-full max-w-[480px] rounded-t-[28px] bg-white p-5 pb-8 lg:max-w-[560px] lg:rounded-[28px] safe-bottom max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div className="font-serif text-xl font-bold">{title}</div>
          <button onClick={onClose} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full bg-crema"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

/* ---------------- Fotos ---------------- */
export function ImagePicker({ images, onChange, max = 4, kind, label = 'Agregar foto', camara = false }: { images: string[]; onChange: (imgs: string[]) => void; max?: number; kind: ImageKind; label?: string; /** abre directo la cámara trasera del celular */ camara?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()
  async function pick(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      const out: string[] = []
      for (const f of Array.from(files).slice(0, max - images.length)) {
        if (!f.type.startsWith('image/')) continue
        const blob = kind === 'dish' ? await comprimirImagen(f, 1600, 0.86) : await comprimirImagen(f, kind === 'voucher' ? 1400 : 1000)
        out.push(await api.uploadImage(kind, blob))
      }
      onChange([...images, ...out])
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo subir la foto', 'error')
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ''
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      {images.map((src, i) => (
        <div key={src + i} className="relative h-24 w-24 overflow-hidden rounded-2xl border border-borde bg-crema">
          <img src={src} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
          <button type="button" aria-label="Quitar foto" onClick={() => onChange(images.filter((_, j) => j !== i))}
            className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white"><X size={14} /></button>
        </div>
      ))}
      {images.length < max && (
        <button type="button" onClick={() => ref.current?.click()} disabled={busy}
          className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[#F4CFCB] bg-guinda-50/50 text-xs font-semibold text-guinda">
          {busy ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-guinda border-t-transparent" /> : <ImagePlus size={22} />}
          {busy ? 'Subiendo…' : label}
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" multiple={max > 1} hidden capture={camara ? 'environment' : undefined} onChange={(e) => pick(e.target.files)} />
    </div>
  )
}

/* ---------------- Estructura de pantalla ---------------- */
export function Header() {
  const { profile, signOut } = useAuth()
  const { unread } = useNotifications()
  const { count } = useCart()
  const nav = useNavigate()
  const navidad = esNavidad()
  if (!profile) return null
  const base = inicioDe(profile.role)
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur safe-top">
      <div className="flex items-center justify-between px-4 py-2.5 lg:px-10">
        <div className="flex items-center gap-2.5">
          <BotonMenu />
          <Link to={base} aria-label="Ir al inicio de MAMAYS" className={`relative ${profile.role !== 'admin' ? 'lg:hidden' : ''}`}>{navidad && <GorroNavidad className="gorro-logo" />}<Logo small /></Link>
          {profile.role !== 'admin' && <TituloPC />}
        </div>
        <div className="flex items-center gap-1.5">
          {profile.role === 'mamita' && <span className="mr-1 hidden text-sm font-semibold text-cafe min-[380px]:inline">{primerNombre(profile.full_name)}</span>}
          {profile.role !== 'admin' && <button onClick={() => nav(`${base}/avisos`)} aria-label={`Avisos${unread ? `, ${unread} sin leer` : ''}`}
            className="relative grid h-10 w-10 place-items-center rounded-full bg-crema-200 text-guinda">
            <Bell size={19} />
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-guinda px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
          </button>}
          {profile.role === 'comensal' && (
            <button onClick={() => nav('/comensal/carrito')} aria-label={`Carrito, ${count} platos`}
              className="relative grid h-10 w-10 place-items-center rounded-full bg-crema-200 text-guinda">
              <ShoppingBag size={19} />
              {count > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-guinda px-1 text-[10px] font-bold text-white">{count}</span>}
            </button>
          )}
          {profile.role !== 'admin' && <Link to={`${base}/perfil`} aria-label="Mi cuenta" className="relative grid h-10 w-10 place-items-center rounded-full"><span className="grid h-10 w-10 place-items-center overflow-hidden rounded-full ring-2 ring-guinda-50"><Avatar name={profile.full_name} url={profile.avatar_url} size={40} /></span>{navidad && <Chullo className="chullo-avatar" />}</Link>}
          {/* v7.5: para comensal y mamita, «Cerrar sesión» está en la barrita ☰ (en el celular no cabía) */}
          {profile.role === 'admin' && <button onClick={async () => { await signOut(); nav('/') }} aria-label="Salir"
            className="ml-0.5 grid h-10 w-10 place-items-center rounded-full text-gris hover:bg-crema"><LogOut size={18} /></button>}
        </div>
      </div>
      {navidad ? <GuirnaldaNavidad /> : <div className="aguayo h-[10px] w-full" aria-hidden />}
    </header>
  )
}

/** v7.5 · En PC, la barra de arriba dice en qué parte estás */
const TITULOS_PC: [RegExp, string][] = [
  [/^\/comensal\/?$/, 'Platitos de hoy'], [/^\/comensal\/pedidos\/./, 'Detalle de mi pedido'], [/^\/comensal\/pedidos/, 'Mis pedidos'],
  [/^\/comensal\/perfil/, 'Mi perfil'], [/^\/comensal\/carrito/, 'Mi carrito'], [/^\/comensal\/favoritos/, 'Mis favoritos'],
  [/^\/comensal\/monedas/, 'Mis monedas'], [/^\/comensal\/mejores/, 'Mejores'], [/^\/comensal\/ayuda/, 'Ayuda y soporte'],
  [/^\/comensal\/eventos/, 'Mis eventos'], [/^\/comensal\/mensajes|\/chat/, 'Mensajes'], [/^\/comensal\/plato/, 'Platito'],
  [/^\/comensal\/mamita/, 'Cocina de la mamita'], [/^\/comensal\/mapa/, 'Mapa'], [/avisos/, 'Avisos'],
  [/^\/mamita\/?$/, 'Mi cocina'], [/^\/mamita\/pedidos/, 'Mis pedidos'], [/^\/mamita\/ventas/, 'Mis ventas'], [/^\/mamita\/perfil/, 'Mi perfil'],
  [/^\/mamita\/platos\/nuevo/, 'Publicar mi platito'], [/^\/mamita\/platos/, 'Mis platitos'], [/^\/mamita\/monedas/, 'Mis monedas'],
  [/^\/mamita\/eventos/, 'Pedidos para eventos'], [/^\/mamita\/mensajes/, 'Mensajes'], [/^\/mamita\/guia/, 'Guía de uso'],
]
function TituloPC() {
  const { pathname } = useLocation()
  const t = TITULOS_PC.find(([r]) => r.test(pathname))?.[1]
  return t ? <h2 className="hidden font-serif text-[22px] font-extrabold text-tinta lg:block" data-testid="titulo-pc">{t}</h2> : null
}

export function BottomNav() {
  const { profile } = useAuth()
  const loc = useLocation()
  if (!profile || profile.role === 'admin') return null
  const items = profile.role === 'mamita'
    ? [
        { to: '/mamita', label: 'Inicio', icon: <CookingPot size={21} /> },
        { to: '/mamita/pedidos', label: 'Pedidos', icon: <ShoppingBag size={21} /> },
        { to: '/mamita/ventas', label: 'Ventas', icon: <Wallet size={21} /> },
        { to: '/mamita/perfil', label: 'Mi perfil', icon: <ChefHat size={21} /> },
      ]
    : [
        { to: '/comensal', label: 'Inicio', icon: <CookingPot size={21} /> },
        { to: '/comensal/pedidos', label: 'Mis pedidos', icon: <ReceiptText size={21} /> },
        // v7.4: «Mejores» y «Monedas» ahora están en la barrita ☰
        { to: '/comensal/perfil', label: 'Mi perfil', icon: <UserRound size={21} /> },
      ]
  const active = (to: string) => (to === '/comensal' ? loc.pathname === to : to === '/mamita' ? loc.pathname === to || loc.pathname.startsWith('/mamita/platos') || loc.pathname.startsWith('/mamita/monedas') : loc.pathname.startsWith(to))
  return (
    <nav data-flotante className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] rounded-t-[22px] lg:hidden bg-white shadow-[0_-8px_24px_-12px_rgb(70_25_25/0.35)] safe-bottom" aria-label="Navegación principal">
      <div className="flex px-1">
        {items.map((it) => (
          <Link key={it.to} to={it.to} aria-current={active(it.to) ? 'page' : undefined}
            className={`relative flex min-h-[58px] flex-1 flex-col items-center justify-center gap-0.5 pb-2 pt-2 text-[11px] font-bold ${active(it.to) ? 'text-guinda' : 'text-[#9A9A9A]'}`}>
            <span className={`grid h-8 w-12 place-items-center rounded-full transition ${active(it.to) ? 'bg-guinda text-white shadow-[0_6px_12px_-6px_rgb(216_0_98/0.9)]' : ''}`}>{it.icon}</span>
            {it.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}

export function Screen({ children, nav = true, header = true, className = '' }: { children: ReactNode; nav?: boolean; header?: boolean; className?: string }) {
  const { profile } = useAuth()
  const conMenu = profile?.role === 'comensal' || profile?.role === 'mamita'
  return (
    <div className={`min-h-full ${conMenu ? 'escritorio-con-menu lg:pl-[280px]' : ''}`}>
      {conMenu && <MenuEscritorio />}
      {header && <Header />}
      <main className={`px-5 pt-5 ${nav ? 'pb-40' : 'pb-24'} lg:px-10 lg:pb-16 lg:pt-8 ${className}`}><div className="pantalla-pc mx-auto w-full lg:max-w-[1180px]">{children}</div></main>
      {nav && <BottomNav />}
    </div>
  )
}

/** Cabecera coral (fondo coral → tarjetas blancas debajo). Se usa en todas las pantallas internas. */
export function PageTitle({ eyebrow, title, text, icon, children }: { eyebrow: string; title: ReactNode; text?: ReactNode; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className="hero-coral -mx-5 -mt-5 mb-5 rounded-b-[30px] px-5 pb-7 pt-6 text-white lg:mx-0 lg:mt-0 lg:mb-7 lg:rounded-[30px] lg:px-10 lg:pb-9 lg:pt-8">
      <AdornosColgantes />
      <div className="relative z-[1] flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">{eyebrow}</p>
          <h1 className="mt-1 font-serif text-[28px] font-extrabold leading-[1.08]">{title}</h1>
          {text && <p className="mt-2 text-[14.5px] leading-snug text-white/90">{text}</p>}
        </div>
        {icon && <div className="shrink-0">{icon}</div>}
      </div>
      {children && <div className="relative z-[1] mt-4">{children}</div>}
    </div>
  )
}

export function DemoBanner() {
  if (api.mode !== 'demo') return null
  return (
    <div className="bg-cafe px-4 py-1.5 text-center text-[11px] font-semibold text-white">
      MODO DEMO · los datos se guardan solo en este dispositivo
    </div>
  )
}

