import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { HelpCircle, LifeBuoy, MessageCircle, PackageSearch, Salad, CookingPot, ShoppingBag, BookOpen, X } from 'lucide-react'
import { useAuth, useCart } from '../context/AppContext'
import { api } from '../data'
import { OllitaAnimada, OllitaChat } from './OllitaIA'

/** La ollita MAMAYS: tierna, con carita y vapor */
export function OllitaCarita({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <g fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".9">
        <path className="ollita-vapor" d="M24 14c-3-3 3-5 0-8" />
        <path className="ollita-vapor" d="M32 13c-3-3 3-5 0-8" />
        <path className="ollita-vapor" d="M40 14c-3-3 3-5 0-8" />
      </g>
      <ellipse cx="32" cy="22" rx="17" ry="4" fill="#8E3B22" />
      <rect x="29" y="15.5" width="6" height="4" rx="2" fill="#8E3B22" />
      <path d="M11 26h42c0 15-8 26-21 26S11 41 11 26Z" fill="#C8643B" />
      <path d="M11 26h42c0 3-.4 5.6-1 8H12c-.6-2.4-1-5-1-8Z" fill="#B3532E" />
      <path d="M8 29c-3 0-3 6 1 6M56 29c3 0 3 6-1 6" stroke="#8E3B22" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M14 33q18 6 36 0" stroke="#F1D7A8" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".8" />
      <circle cx="25" cy="40" r="2.6" fill="#3A2420" /><circle cx="39" cy="40" r="2.6" fill="#3A2420" />
      <circle cx="25.8" cy="39.2" r=".9" fill="#fff" /><circle cx="39.8" cy="39.2" r=".9" fill="#fff" />
      <ellipse cx="20.5" cy="45" rx="3" ry="1.8" fill="#FF8A80" opacity=".8" /><ellipse cx="43.5" cy="45" rx="3" ry="1.8" fill="#FF8A80" opacity=".8" />
      <path d="M28 45.5q4 3.5 8 0" stroke="#3A2420" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/** Mide las barras fijas de abajo (navegación, carrito, pedido en curso) para no taparlas */
function useAlturaLibre() {
  const [abajo, setAbajo] = useState(88)
  useEffect(() => {
    const medir = () => {
      let max = 16
      document.querySelectorAll<HTMLElement>('[data-flotante]').forEach((el) => {
        const r = el.getBoundingClientRect()
        if (r.height > 0 && r.top < window.innerHeight) max = Math.max(max, window.innerHeight - r.top + 12)
      })
      setAbajo((a) => (Math.abs(a - max) > 2 ? max : a))
    }
    medir()
    const t = setInterval(medir, 450)
    window.addEventListener('resize', medir)
    return () => { clearInterval(t); window.removeEventListener('resize', medir) }
  }, [])
  return abajo
}

type Opcion = { icon: React.ReactNode; texto: string; sub?: string; ir: () => void }

/** Asistente flotante (esquina inferior derecha): ayuda rápida, hablar con la mamita, ver pedido… */
export function OllitaAsistente() {
  const { profile } = useAuth()
  const cart = useCart()
  const loc = useLocation()
  const nav = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [duda, setDuda] = useState(false)
  const [saluda, setSaluda] = useState(false)
  const [wa, setWa] = useState('')
  const [chat, setChat] = useState(false)
  const [invita, setInvita] = useState(false)
  const abajo = useAlturaLibre()
  useEffect(() => { setAbierto(false); setDuda(false) }, [loc.pathname])
  // la ollita invita a preguntarle de vez en cuando (solo a la mamita)
  useEffect(() => {
    if (profile?.role !== 'mamita') return
    const t0 = setTimeout(() => setInvita(true), 2500)
    const t = setInterval(() => setInvita(true), 45_000)
    return () => { clearTimeout(t0); clearInterval(t) }
  }, [profile?.role])
  useEffect(() => { if (!invita) return; const t = setTimeout(() => setInvita(false), 4500); return () => clearTimeout(t) }, [invita])
  useEffect(() => { if (abierto && !wa) api.contacto().then((c) => setWa(c.whatsapp)).catch(() => {}) }, [abierto, wa])

  const rol = profile?.role
  const p = loc.pathname
  // v7.0: para la mamita, Ollita IA está SIEMPRE a la vista (menos durante el video de bienvenida)
  const oculto = !rol || rol === 'admin' || (rol === 'mamita' ? /\/bienvenida\b/.test(p) || !p.startsWith('/mamita')
    : /\/(chat|pago|bienvenida|confirmado|registro|estado)\b|\/eventos\/nuevo/.test(p) || !p.startsWith('/comensal'))
  if (oculto) return null

  const platoActual = p.match(/^\/comensal\/plato\/([^/]+)/)?.[1]
  const mamitaActual = p.match(/^\/comensal\/mamita\/([^/]+)/)?.[1]
  const ayuda = () => { const n = wa.replace(/\D/g, ''); if (n) window.open(`https://wa.me/${n.length === 9 ? '51' + n : n}`, '_blank'); else nav(rol === 'mamita' ? '/mamita/guia' : '/comensal/avisos') }

  async function hablarConMamita() {
    if (mamitaActual) return nav(`/comensal/chat/${mamitaActual}`)
    if (platoActual) {
      const d = await api.getDish(platoActual).catch(() => null)
      if (d) return nav(`/comensal/chat/${d.mamita_id}?plato=${d.id}`)
    }
    if (cart.mamitaIds.length === 1) return nav(`/comensal/chat/${cart.mamitaIds[0]}`)
    nav('/comensal/mensajes')
  }

  const opciones: Opcion[] = rol === 'mamita' ? [
    { icon: <CookingPot size={20} />, texto: 'Publicar mi platito', ir: () => nav('/mamita/platos/nuevo') },
    { icon: <ShoppingBag size={20} />, texto: 'Ver mis pedidos', ir: () => nav('/mamita/pedidos') },
    { icon: <MessageCircle size={20} />, texto: 'Mensajes de comensales', ir: () => nav('/mamita/mensajes') },
    { icon: <BookOpen size={20} />, texto: 'Ver la guía MAMAYS', ir: () => nav('/mamita/guia') },
    { icon: <LifeBuoy size={20} />, texto: 'Necesito ayuda', sub: 'Te atiende el equipo MAMAYS', ir: ayuda },
  ] : [
    { icon: <MessageCircle size={20} />, texto: 'Hablar con la mamita', sub: 'Pregúntale antes de pagar', ir: hablarConMamita },
    { icon: <PackageSearch size={20} />, texto: 'Ayuda con mi pedido', ir: () => nav('/comensal/pedidos') },
    { icon: <HelpCircle size={20} />, texto: 'Tengo una duda', ir: () => setDuda(true) },
    { icon: <Salad size={20} />, texto: 'Ver ingredientes', ir: () => { if (platoActual) document.querySelector('[data-testid="ingredientes-iconos"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); else nav('/comensal') } },
    { icon: <LifeBuoy size={20} />, texto: 'Necesito ayuda', sub: 'Te atiende el equipo MAMAYS', ir: ayuda },
  ]
  const nombre = (profile?.full_name ?? '').split(' ')[0]

  if (rol === 'mamita') return (
    <>
      {chat && <OllitaChat nombre={nombre} onClose={() => setChat(false)} />}
      {!chat && invita && (
        <button onClick={() => { setInvita(false); setChat(true) }} className="globito-ollita fixed right-[82px] z-[45] max-w-[190px] rounded-2xl rounded-br-sm bg-white px-3 py-2 text-left text-[13px] font-bold text-tinta shadow-[0_10px_24px_-10px_rgb(60_10_10/0.5)]" style={{ bottom: abajo + 22 }}>
          ¿Tienes una duda, mamita? ¡Pregúntame! 💬
        </button>
      )}
      {!chat && (
        <button onClick={() => { setInvita(false); setChat(true) }} aria-label="Ollita, tu asistente IA: pregúntame tus dudas" data-testid="ollita-asistente"
          className="fixed right-3 z-[45] grid h-[66px] w-[66px] place-items-center rounded-full bg-white shadow-[0_12px_26px_-10px_rgb(216_0_98/0.95)] ring-4 ring-guinda transition-[bottom] duration-300"
          style={{ bottom: abajo }}>
          <OllitaAnimada size={56} />
          <span className="absolute -left-1 -top-1 rounded-full bg-guinda px-1.5 py-0.5 text-[10px] font-extrabold text-white ring-2 ring-white">IA</span>
        </button>
      )}
    </>
  )

  return (
    <>
      {abierto && <button className="fixed inset-0 z-[44] bg-black/25" aria-label="Cerrar ayuda" onClick={() => setAbierto(false)} />}
      {abierto && (
        <div role="dialog" aria-label="Asistente MAMAYS" data-testid="asistente-menu"
          className="rise fixed right-3 z-[46] w-[min(320px,calc(100vw-24px))] overflow-hidden rounded-[26px] bg-white shadow-[0_24px_50px_-20px_rgb(60_10_10/0.6)]"
          style={{ bottom: abajo + 74 }}>
          <div className="hero-coral px-4 pb-4 pt-4 text-white">
            <div className="relative z-[1] flex items-start gap-2">
              <p className="flex-1 font-serif text-[19px] font-extrabold leading-tight">¿Te ayudo con tu pedido?</p>
              <button onClick={() => setAbierto(false)} aria-label="Cerrar" className="grid h-8 w-8 place-items-center rounded-full bg-white/20"><X size={16} /></button>
            </div>
          </div>
          {duda ? (
            <div className="space-y-2 p-4 text-[13.5px] text-tinta">
              <p><b>¿Hasta qué hora puedo pedir?</b> Los pedidos están abiertos todo el día, mientras haya porciones.</p>
              <p><b>¿Cómo pago?</b> Un solo pago por Yape o Plin al número de MAMAYS (+51 982 377 173) y adjuntas la captura con su código de verificación.</p>
              <p><b>¿Y si tengo una alergia?</b> Márcala en tu perfil: te avisamos en cada plato.</p>
              <button onClick={() => setDuda(false)} className="mt-1 text-[13px] font-bold text-guinda">← Volver</button>
            </div>
          ) : (
            <ul className="p-2">
              {opciones.map((o) => (
                <li key={o.texto}><button onClick={() => { o.ir() }} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-guinda-50">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-guinda-50 text-guinda">{o.icon}</span>
                  <span className="flex-1"><b className="block text-[14.5px] text-tinta">{o.texto}</b>{o.sub && <span className="text-[11.5px] text-gris">{o.sub}</span>}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <button onClick={() => { setSaluda(true); setTimeout(() => setSaluda(false), 1300); setAbierto(!abierto) }} aria-label="Asistente MAMAYS: ¿te ayudo?" aria-expanded={abierto}
        data-testid="ollita-asistente"
        className="fixed right-3 z-[45] grid h-[60px] w-[60px] place-items-center rounded-full bg-guinda shadow-[0_12px_26px_-10px_rgb(216_0_98/0.95)] ring-4 ring-white transition-[bottom] duration-300"
        style={{ bottom: abajo }}>
        <span className={`ollita-asistente ${saluda ? 'saluda' : ''}`}><OllitaAnimada size={50} /></span>
      </button>
    </>
  )
}
