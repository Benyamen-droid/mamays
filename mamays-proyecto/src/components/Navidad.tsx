/* =====================================================================
   v7.0 · TEMÁTICA NAVIDEÑA (se activa sola del 1 de diciembre al 6 de enero, hora de Perú)
   Nieve suave, guirnalda de luces en la cabecera, gorrito navideño en el logo
   y en la ollita, y un saludo de Navidad en el inicio.
   ===================================================================== */
import { useEffect, useRef, useState, type JSX } from 'react'
import { X } from 'lucide-react'

/** ¿Estamos en temporada navideña? (1 dic – 6 ene). En pruebas se puede forzar con ?navidad=1|0 o localStorage */
export function esNavidad(fecha = new Date()) {
  try {
    const f = new URLSearchParams(location.search).get('navidad') ?? localStorage.getItem('mamays-navidad')
    if (f === '1') return true
    if (f === '0') return false
  } catch { /* */ }
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', month: '2-digit', day: '2-digit' }).formatToParts(fecha)
  const mes = Number(p.find((x) => x.type === 'month')?.value), dia = Number(p.find((x) => x.type === 'day')?.value)
  return mes === 12 || (mes === 1 && dia <= 6)
}

export function useNavidad() {
  const [on] = useState(esNavidad)
  useEffect(() => {
    document.documentElement.classList.toggle('navidad', on)
    return () => document.documentElement.classList.remove('navidad')
  }, [on])
  return on
}

/** Nieve que cae despacito (no tapa nada: no recibe toques). Se puede apagar desde el saludo. */
export function NieveNavidad() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [apagada, setApagada] = useState(() => { try { return localStorage.getItem('mamays-nieve') === '0' } catch { return false } })
  useEffect(() => {
    const on = () => { try { setApagada(localStorage.getItem('mamays-nieve') === '0') } catch { /* */ } }
    window.addEventListener('mamays-nieve', on)
    return () => window.removeEventListener('mamays-nieve', on)
  }, [])
  useEffect(() => {
    if (apagada) return
    const c = ref.current
    if (!c) return
    const g = c.getContext('2d')
    if (!g) return
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let W = 0, H = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const medir = () => { W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0) }
    medir()
    const N = Math.round(Math.min(46, Math.max(18, W / 10)))
    const copos = Array.from({ length: N }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1.2 + Math.random() * 2.6, v: 0.25 + Math.random() * 0.55, f: Math.random() * Math.PI * 2, o: 0.45 + Math.random() * 0.45 }))
    let raf = 0, t = 0
    const pintar = () => {
      g.clearRect(0, 0, W, H)
      for (const k of copos) {
        g.beginPath(); g.fillStyle = `rgba(255,255,255,${k.o})`
        g.shadowColor = 'rgba(216,0,98,.25)'; g.shadowBlur = 3
        g.arc(k.x, k.y, k.r, 0, Math.PI * 2); g.fill()
      }
    }
    const paso = () => {
      t += 0.012
      for (const k of copos) {
        k.y += k.v; k.x += Math.sin(t + k.f) * 0.35
        if (k.y > H + 6) { k.y = -6; k.x = Math.random() * W }
      }
      pintar()
      raf = requestAnimationFrame(paso)
    }
    if (quieto) pintar(); else raf = requestAnimationFrame(paso)
    const vis = () => { cancelAnimationFrame(raf); if (document.visibilityState === 'visible' && !quieto) raf = requestAnimationFrame(paso) }
    window.addEventListener('resize', medir)
    document.addEventListener('visibilitychange', vis)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', medir); document.removeEventListener('visibilitychange', vis) }
  }, [apagada])
  if (apagada) return null
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[29] h-full w-full" aria-hidden data-testid="nieve" />
}

/** Guirnalda de luces de colores (debajo de la cabecera) con botitas, bastones y dulces colgando */
export function GuirnaldaNavidad() {
  const colores = ['#FF3B3B', '#FFD23F', '#2ECC71', '#3FA7FF', '#FF7AC8']
  const colgantes = [<Bota key="b" className="h-[15px] w-[13px]" />, <Baston key="c" className="h-[16px] w-[9px]" />, <Dulce key="d" className="h-[9px] w-[18px]" color="#D7263D" />, <Esfera key="e" className="h-[13px] w-[11px]" color="#1F9A4E" />]
  return (
    <div className="guirnalda relative h-[26px] w-full overflow-hidden" aria-hidden data-testid="guirnalda">
      <svg viewBox="0 0 400 18" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[18px] w-full"><path d="M0 3 Q 20 12 40 3 T 80 3 T 120 3 T 160 3 T 200 3 T 240 3 T 280 3 T 320 3 T 360 3 T 400 3" fill="none" stroke="#2F6B3A" strokeWidth="1.6" /></svg>
      <div className="absolute inset-0 flex justify-around px-1">
        {Array.from({ length: 14 }, (_, i) => (
          i % 3 === 1
            ? <span key={i} className="colgante mt-[4px] block" style={{ animationDelay: `${(i % 4) * 0.3}s` }}>{colgantes[(i / 3 | 0) % colgantes.length]}</span>
            : <span key={i} className="foco mt-[5px] block h-[9px] w-[6px] rounded-b-full rounded-t-[3px]" style={{ background: colores[i % colores.length], animationDelay: `${(i % 5) * 0.35}s`, color: colores[i % colores.length] }} />
        ))}
      </div>
    </div>
  )
}

/** Gorrito de Papá Noel (para el logo y la ollita) */
export function GorroNavidad({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 48" className={className} aria-hidden>
      <path d="M8 38 C12 18 28 6 46 8 C54 9 58 16 56 24 C52 20 46 20 42 24 C38 28 36 34 36 38 Z" fill="#D7263D" />
      <path d="M46 8 C54 9 58 16 56 24" fill="none" stroke="#A3162A" strokeWidth="2" opacity=".5" />
      <rect x="4" y="34" width="40" height="11" rx="5.5" fill="#fff" />
      <circle cx="56" cy="26" r="6" fill="#fff" />
    </svg>
  )
}

/** Saludo de Navidad en el inicio (se puede cerrar) */
export function SaludoNavidad({ rol }: { rol: 'comensal' | 'mamita' }) {
  const [cerrado, setCerrado] = useState(() => { try { return sessionStorage.getItem('mamays-saludo-navidad') === '1' } catch { return false } })
  const [nieve, setNieve] = useState(() => { try { return localStorage.getItem('mamays-nieve') !== '0' } catch { return true } })
  if (cerrado) return null
  const cerrar = () => { try { sessionStorage.setItem('mamays-saludo-navidad', '1') } catch { /* */ } setCerrado(true) }
  const alternarNieve = () => { const v = !nieve; setNieve(v); try { localStorage.setItem('mamays-nieve', v ? '1' : '0') } catch { /* */ } window.dispatchEvent(new Event('mamays-nieve')) }
  return (
    <section className="navidad-banner relative mt-3 overflow-hidden rounded-[24px] p-4 text-white" aria-label="Feliz Navidad" data-testid="saludo-navidad">
      <div className="relative z-[1] flex items-start gap-3">
        <span className="arbolito relative grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/15" aria-hidden><PapaNoel className="h-14 w-14" /></span>
        <div className="flex-1">
          <p className="text-[11.5px] font-extrabold uppercase tracking-[0.16em] text-[#FFE07A]">Navidad en MAMAYS</p>
          <p className="font-serif text-[20px] font-extrabold leading-tight">¡Feliz Navidad! 🎅</p>
          <p className="mt-0.5 text-[13px] text-white/90">{rol === 'mamita' ? 'Esta Navidad tu sazón llega a más mesas de Puno. ¡Gracias por cocinar con cariño!' : 'Esta Navidad, comparte el sabor de casa con los platitos de las mamitas de Puno.'}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
            <button type="button" onClick={alternarNieve} className="rounded-full bg-white/15 px-3 py-1 text-[12px] font-bold" data-testid="alternar-nieve">{nieve ? '❄️ Quitar la nieve' : '❄️ Poner nieve'}</button>
            <span className="pointer-events-none flex items-end gap-1" aria-hidden><Bota className="h-7 w-6" /><Baston className="h-8 w-4" /><Dulce className="h-4 w-8" /><Chullo className="h-7 w-8" /></span>
          </div>
        </div>
        <button type="button" onClick={cerrar} aria-label="Cerrar saludo de Navidad" className="grid h-8 w-8 place-items-center rounded-full bg-white/15"><X size={16} /></button>
      </div>
      <span className="absolute -right-3 -top-2 text-[54px] opacity-25" aria-hidden>❄️</span>
    </section>
  )
}

/* ----------------------- adornos navideños (SVG propios) ----------------------- */
/** Chullo andino navideño: con orejeras, pompón y franjas de rombos rojo, blanco y verde */
export function Chullo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 60" className={className} aria-hidden>
      <circle cx="32" cy="7" r="6" fill="#fff" stroke="#E9E2DA" strokeWidth="1" />
      <path d="M8 40 C8 20 18 11 32 11 C46 11 56 20 56 40 Z" fill="#C8102E" />
      <path d="M10 30 H54 V36 H10 Z" fill="#fff" />
      <path d="M12 30 l4 3 -4 3 M20 30 l4 3 -4 3 M28 30 l4 3 -4 3 M36 30 l4 3 -4 3 M44 30 l4 3 -4 3" fill="none" stroke="#1F7A3E" strokeWidth="1.8" />
      <path d="M14 22 h36" stroke="#1F7A3E" strokeWidth="2.2" strokeDasharray="3 3" />
      <path d="M8 38 C8 46 9 51 14 52 C16 46 16 42 16 38 Z M56 38 C56 46 55 51 50 52 C48 46 48 42 48 38 Z" fill="#C8102E" />
      <path d="M14 52 v4 M50 52 v4" stroke="#fff" strokeWidth="1.6" />
      <circle cx="14" cy="57.5" r="2.4" fill="#fff" /><circle cx="50" cy="57.5" r="2.4" fill="#fff" />
      <path d="M8 40 H56" stroke="#8E0B20" strokeWidth="2" />
    </svg>
  )
}
/** Bota navideña */
export function Bota({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 48" className={className} aria-hidden>
      <path d="M10 10 H28 V30 C28 30 36 30 36 38 C36 44 30 46 24 46 H14 C9 46 8 42 9 38 L10 30 Z" fill="#D7263D" />
      <rect x="8" y="4" width="22" height="9" rx="3" fill="#fff" />
      <path d="M14 22 h8 M14 28 h8" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" />
      <circle cx="30" cy="40" r="2" fill="#FFD23F" />
    </svg>
  )
}
/** Bastón de caramelo */
export function Baston({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 56" className={className} aria-hidden>
      <defs><pattern id="rayas-baston" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="8" height="8" fill="#fff" /><rect width="4" height="8" fill="#D7263D" /></pattern></defs>
      <path d="M18 54 V16 C18 8 6 8 6 16" fill="none" stroke="#9E1A2B" strokeWidth="9" strokeLinecap="round" />
      <path d="M18 54 V16 C18 8 6 8 6 16" fill="none" stroke="url(#rayas-baston)" strokeWidth="7" strokeLinecap="round" />
    </svg>
  )
}
/** Dulce navideño envuelto */
export function Dulce({ className = '', color = '#1F9A4E' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 56 28" className={className} aria-hidden>
      <path d="M2 4 L14 14 L2 24 Z M54 4 L42 14 L54 24 Z" fill={color} opacity=".85" />
      <ellipse cx="28" cy="14" rx="15" ry="11" fill={color} />
      <path d="M18 6 C24 12 24 16 18 22 M28 3 C34 10 34 18 28 25 M38 6 C44 12 44 16 38 22" stroke="#fff" strokeWidth="2.4" fill="none" opacity=".85" />
    </svg>
  )
}
/** Esfera navideña */
export function Esfera({ className = '', color = '#D7263D' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 30 36" className={className} aria-hidden>
      <rect x="11" y="2" width="8" height="6" rx="1.5" fill="#E8B92F" />
      <circle cx="15" cy="21" r="13" fill={color} />
      <path d="M4 19 q11 6 22 0" stroke="#fff" strokeWidth="2" fill="none" opacity=".7" />
      <circle cx="10" cy="15" r="3" fill="#fff" opacity=".5" />
    </svg>
  )
}
/** Papá Noel (carita) */
export function PapaNoel({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 84" className={className} aria-hidden>
      <path d="M12 34 C14 12 34 2 52 6 C62 8 68 16 66 26 C60 20 52 22 48 28 Z" fill="#D7263D" />
      <circle cx="68" cy="27" r="6" fill="#fff" />
      <rect x="10" y="30" width="58" height="11" rx="5.5" fill="#fff" />
      <ellipse cx="39" cy="50" rx="21" ry="15" fill="#F6C9A8" />
      <circle cx="31" cy="48" r="2.6" fill="#2A1712" /><circle cx="47" cy="48" r="2.6" fill="#2A1712" />
      <ellipse cx="25" cy="55" rx="4" ry="2.4" fill="#FF8A80" opacity=".8" /><ellipse cx="53" cy="55" rx="4" ry="2.4" fill="#FF8A80" opacity=".8" />
      <path d="M16 54 C16 74 28 82 39 82 C50 82 62 74 62 54 C56 62 48 60 39 60 C30 60 22 62 16 54 Z" fill="#fff" />
      <path d="M30 60 C34 56 44 56 48 60 C44 63 34 63 30 60 Z" fill="#fff" stroke="#E9E2DA" strokeWidth="1.2" />
      <circle cx="39" cy="54" r="3.4" fill="#E46B6B" />
      <path d="M35 66 q4 3 8 0" stroke="#B5444A" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/** Adornos que cuelgan desde arriba de las cabeceras (esfera, bota, bastón, dulce) y se mecen */
export function AdornosColgantes({ className = '' }: { className?: string }) {
  if (!esNavidad()) return null
  const items: { x: number; largo: number; el: JSX.Element; d: number }[] = [
    { x: 0, largo: 8, el: <Esfera className="h-6 w-5" />, d: 0 },
    { x: 34, largo: 18, el: <Bota className="h-8 w-7" />, d: 0.4 },
    { x: 70, largo: 4, el: <Baston className="h-9 w-[18px]" />, d: 0.8 },
    { x: 96, largo: 14, el: <Esfera className="h-6 w-5" color="#1F9A4E" />, d: 1.2 },
  ]
  return (
    <div className={`pointer-events-none absolute right-3 top-0 z-0 h-16 w-[124px] opacity-90 ${className}`} aria-hidden data-testid="adornos-colgantes">
      {items.map((it, i) => (
        <span key={i} className="colgante absolute top-0 flex flex-col items-center" style={{ left: it.x, animationDelay: `${it.d}s` }}>
          <span className="block w-px bg-[#FFE07A]/80" style={{ height: it.largo }} />
          {it.el}
        </span>
      ))}
    </div>
  )
}

/** Papá Noel se asoma desde un costado de vez en cuando, con un regalito */
export function PapaNoelAsoma({ nombre = '' }: { nombre?: string }) {
  const [ver, setVer] = useState(false)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const mostrar = () => { setVer(true); setTimeout(() => setVer(false), 5200) }
    const t0 = setTimeout(mostrar, 9000)
    const t = setInterval(mostrar, 75_000)
    return () => { clearTimeout(t0); clearInterval(t) }
  }, [])
  if (!ver) return null
  return (
    <div className="papanoel-asoma pointer-events-none fixed bottom-[104px] left-0 z-[44] flex items-end" aria-hidden data-testid="papanoel">
      <PapaNoel className="h-20 w-20 drop-shadow-lg" />
      <span className="mb-12 -ml-2 rounded-2xl rounded-bl-sm bg-white px-3 py-1.5 text-[13px] font-extrabold text-[#C8102E] shadow-lg">¡Jo, jo, jo!{nombre ? ` Feliz Navidad, ${nombre}` : ' ¡Feliz Navidad!'} 🎁</span>
    </div>
  )
}
