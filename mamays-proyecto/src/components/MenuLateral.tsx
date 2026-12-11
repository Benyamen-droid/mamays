/* v7.4 · Barrita de opciones (menú ☰): botón rojo en la cabecera que abre un panel lateral con todas las
   opciones del comensal o de la mamita, para llegar a cualquier parte con un toque. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, LogOut, Menu, X } from 'lucide-react'

import { useAuth } from '../context/AppContext'
import { Avatar, Logo } from './ui'

export type Opcion = { e: string; t: string; to: string; sub?: string; id: string }
export type Grupo = { titulo: string; items: Opcion[] }

export const COMENSAL: Grupo[] = [
  { titulo: 'Mi cuenta', items: [
    { id: 'pedidos', e: '🧾', t: 'Mis pedidos', to: '/comensal/pedidos' },
    { id: 'favoritos', e: '❤️', t: 'Mis favoritos', to: '/comensal/favoritos' },
    { id: 'monedas', e: '🪙', t: 'Mis monedas', to: '/comensal/monedas' },
    { id: 'datos', e: '👤', t: 'Mis datos', to: '/comensal/perfil?ir=datos' },
    { id: 'preferencias', e: '🍲', t: 'Mis preferencias', to: '/comensal/perfil?ir=preferencias' },
    { id: 'alergias', e: '🛡️', t: 'Mis alergias', to: '/comensal/perfil?ir=alergias' },
  ] },
  { titulo: 'Más', items: [
    { id: 'mensajes', e: '💬', t: 'Mis mensajes', to: '/comensal/mensajes', sub: 'Tus charlas con las mamitas' },
    { id: 'eventos', e: '🎉', t: 'Mis eventos', to: '/comensal/eventos', sub: 'Cumpleaños, reuniones y graduaciones' },
    { id: 'direccion', e: '📍', t: 'Dirección de entrega', to: '/comensal/perfil?ir=direccion', sub: 'Dónde te llevamos tu almuerzo' },
    { id: 'mejores', e: '🏆', t: 'Mejores', to: '/comensal/mejores', sub: 'Las mamitas y platitos mejor calificados' },
    { id: 'ayuda', e: '🛟', t: 'Ayuda y soporte', to: '/comensal/ayuda', sub: 'Reclamos y política de atención' },
  ] },
]
export const MAMITA: Grupo[] = [
  { titulo: 'Mi cocina', items: [
    { id: 'publicar', e: '🍲', t: 'Publicar mi platito', to: '/mamita/platos/nuevo', sub: 'Cuéntanos qué cocinaste' },
    { id: 'pedidos', e: '📦', t: 'Mis pedidos', to: '/mamita/pedidos', sub: 'Quién espera tus delicias' },
    { id: 'ventas', e: '💰', t: 'Mis ventas', to: '/mamita/ventas', sub: 'Cuánto ganaste' },
    { id: 'desempeno', e: '🫕', t: 'Mi desempeño', to: '/mamita/perfil?tab=desempeno', sub: 'Tus ollitas y opiniones' },
    { id: 'monedas', e: '🪙', t: 'Mis monedas', to: '/mamita/monedas', sub: 'Premios para tu cocina' },
    { id: 'perfil', e: '👩', t: 'Mi perfil', to: '/mamita/perfil', sub: 'Tus datos y tu casa' },
  ] },
  { titulo: 'Más', items: [
    { id: 'platitos', e: '🎯', t: 'Mis platitos', to: '/mamita/platos', sub: 'Mira y administra lo que tienes publicado' },
    { id: 'eventos', e: '🎉', t: 'Pedidos para eventos', to: '/mamita/eventos', sub: 'Cumpleaños, reuniones y graduaciones' },
    { id: 'mensajes', e: '💬', t: 'Mensajes', to: '/mamita/mensajes', sub: 'Responde las dudas de tus comensales' },
    { id: 'bienvenida', e: '▶️', t: 'Bienvenida y tu guía', to: '/mamita/bienvenida?ver=1', sub: 'Vuelve a ver el video y tus tarjetas' },
    { id: 'guia', e: '📖', t: 'Guía de uso', to: '/mamita/guia', sub: 'Aprende paso a paso a usar MAMAYS' },
  ] },
]

export function BotonMenu() {
  const { profile, signOut } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const loc = useLocation()
  const nav = useNavigate()
  const panel = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  // se cierra solo al cambiar de pantalla
  useEffect(() => { setAbierto(false) }, [loc.pathname, loc.search])
  useEffect(() => {
    if (!abierto) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('keydown', tecla)
    setTimeout(() => panel.current?.querySelector<HTMLElement>('a,button')?.focus(), 30)
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', tecla); boton.current?.focus() }
  }, [abierto])
  if (!profile || (profile.role !== 'comensal' && profile.role !== 'mamita')) return null
  const grupos = profile.role === 'mamita' ? MAMITA : COMENSAL
  const actual = loc.pathname + loc.search
  const esActual = (to: string) => (to.includes('?') ? actual === to : loc.pathname === to && !loc.search)

  return (
    <>
      <button ref={boton} type="button" onClick={() => setAbierto(true)} aria-label="Abrir el menú de opciones" aria-expanded={abierto} aria-haspopup="dialog"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-[#F0405A] lg:hidden text-white shadow-[0_8px_16px_-8px_rgb(240_64_90/0.9)] active:scale-95" data-testid="boton-menu">
        <Menu size={22} strokeWidth={2.6} />
      </button>
      {abierto && createPortal(
        <div className="fixed inset-0 z-[1000]" data-testid="menu-lateral" data-rol={profile.role}>
          <button type="button" aria-label="Cerrar el menú" onClick={() => setAbierto(false)} className="absolute inset-0 bg-black/45 animate-[fadeIn_.15s_ease-out]" />
          <div ref={panel} role="dialog" aria-modal="true" aria-label="Menú de opciones"
            className="absolute inset-y-0 left-0 flex w-[86%] max-w-[340px] flex-col overflow-hidden rounded-r-[28px] bg-[#FFF8FA] shadow-2xl animate-[menuEntra_.2s_ease-out] safe-top">
            <div className="hero-coral relative px-5 pb-5 pt-5 text-white">
              <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar el menú" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/20" data-testid="cerrar-menu"><X size={20} /></button>
              <div className="flex items-center gap-3">
                <span className="rounded-full ring-4 ring-white/40"><Avatar name={profile.full_name} url={profile.avatar_url} size={54} /></span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-extrabold uppercase tracking-[.12em] text-[#FFE07A]">{profile.role === 'mamita' ? 'Mamita' : 'Comensal'}</p>
                  <p className="truncate font-serif text-[20px] font-extrabold leading-tight">{profile.full_name}</p>
                </div>
              </div>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-2" aria-label="Opciones">
              {grupos.map((g) => (
                <div key={g.titulo} className="mt-2">
                  <p className="px-2 pb-1 pt-2 text-[11.5px] font-extrabold uppercase tracking-[.12em] text-gris">{g.titulo}</p>
                  <ul className="space-y-1">
                    {g.items.map((o) => {
                      const on = esActual(o.to)
                      return (
                        <li key={o.id}>
                          <Link to={o.to} onClick={() => setAbierto(false)} aria-current={on ? 'page' : undefined} data-testid={`menu-${o.id}`}
                            className={`flex min-h-[54px] items-center gap-3 rounded-[18px] px-2.5 py-2 ${on ? 'bg-guinda text-white' : 'text-tinta active:bg-guinda-50'}`}>
                            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[14px] text-[21px] ${on ? 'bg-white/20' : 'bg-guinda-50'}`} aria-hidden>{o.e}</span>
                            <span className="min-w-0 flex-1 leading-tight">
                              <b className="block text-[15px]">{o.t}</b>
                              {o.sub && <span className={`block truncate text-[12px] ${on ? 'text-white/85' : 'text-gris'}`}>{o.sub}</span>}
                            </span>
                            <ChevronRight size={17} className={on ? 'text-white/80' : 'text-gris'} />
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="border-t border-borde p-3 safe-bottom">
              <button type="button" onClick={async () => { setAbierto(false); await signOut(); nav('/') }}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-guinda/30 bg-white text-[15px] font-extrabold text-guinda" data-testid="menu-salir">
                <LogOut size={18} /> Cerrar sesión
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

/* v7.5 · Página web (PC, ≥1024 px): la barrita queda FIJA a la izquierda, siempre visible */
export const ANCHO_MENU_PC = 280
export function MenuEscritorio() {
  const { profile, signOut } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()
  if (!profile || (profile.role !== 'comensal' && profile.role !== 'mamita')) return null
  const base = profile.role === 'mamita' ? '/mamita' : '/comensal'
  const grupos: Grupo[] = [
    { titulo: 'Principal', items: [
      { id: 'inicio', e: '🏠', t: 'Inicio', to: base },
      ...(profile.role === 'comensal' ? [{ id: 'perfil', e: '😊', t: 'Mi perfil', to: '/comensal/perfil' }] : []),
    ] },
    ...(profile.role === 'mamita' ? MAMITA : COMENSAL),
  ]
  const actual = loc.pathname + loc.search
  const esActual = (to: string) => (to.includes('?') ? actual === to : loc.pathname === to && !loc.search)
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[280px] flex-col border-r border-borde bg-white lg:flex" aria-label="Menú de opciones" data-testid="menu-escritorio">
      <div className="flex items-center gap-2 px-6 pb-3 pt-5"><a href={`#${base}`} aria-label="Ir al inicio de MAMAYS"><Logo small /></a></div>
      <div className="mx-4 flex items-center gap-3 rounded-[20px] bg-guinda-50 p-3">
        <Avatar name={profile.full_name} url={profile.avatar_url} size={44} />
        <div className="min-w-0 leading-tight">
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-guinda">{profile.role === 'mamita' ? 'Mamita' : 'Comensal'}</p>
          <p className="truncate text-[15px] font-extrabold text-tinta">{profile.full_name}</p>
        </div>
      </div>
      <nav className="mt-2 flex-1 overflow-y-auto px-3 pb-3" aria-label="Opciones">
        {grupos.map((g) => (
          <div key={g.titulo} className="mt-2">
            <p className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-[.12em] text-gris">{g.titulo}</p>
            <ul className="space-y-0.5">
              {g.items.map((o) => {
                const on = esActual(o.to)
                return (
                  <li key={o.id}>
                    <Link to={o.to} aria-current={on ? 'page' : undefined} data-testid={`pc-${o.id}`}
                      className={`flex items-center gap-3 rounded-[14px] px-3 py-2 text-[14.5px] font-bold transition ${on ? 'bg-guinda text-white shadow-[0_8px_18px_-10px_rgb(216_0_98/0.9)]' : 'text-tinta hover:bg-guinda-50'}`}>
                      <span className="w-6 text-center text-[18px]" aria-hidden>{o.e}</span>
                      <span className="truncate">{o.t}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-borde p-3">
        <button type="button" onClick={async () => { await signOut(); nav('/') }}
          className="flex w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-guinda/30 py-2.5 text-[14px] font-extrabold text-guinda hover:bg-guinda-50" data-testid="pc-salir">
          <LogOut size={17} /> Cerrar sesión
        </button>
      </div>
    </aside>
  )
}
