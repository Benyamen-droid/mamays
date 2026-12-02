import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Play, ShieldCheck, X } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { OllaCriolla } from '../../components/Cocina'
import { IconoEtapa } from '../../components/Etapas'
import { Button } from '../../components/ui'
import type { Contacto } from '../../lib/types'

/** Video de bienvenida para las mamás (YouTube) */
export const VIDEO_BIENVENIDA = 'm7S5BgL7g-w'
const ENLACE_VIDEO = `https://youtu.be/${VIDEO_BIENVENIDA}`

/* =====================================================================
   BIENVENIDA DE LA MAMÁ: 1) video  2) guía en tarjetas deslizables
   - Primera vez: aparece sola (bienvenida_vista = falso).
   - «Empezar» guarda bienvenida_vista = verdadero en SU CUENTA (sirve
     para cualquier celular o computadora) y la lleva al inicio.
   - Volver a verla: /mamita/bienvenida?ver=1 (desde su perfil o el inicio).
   ===================================================================== */
export function BienvenidaMama() {
  const { profile, setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const repaso = params.get('ver') === '1'
  const [fase, setFase] = useState<'video' | 'guia'>(params.get('paso') === 'guia' ? 'guia' : 'video')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.registrarInteraccion('ver_bienvenida', repaso ? 'repaso' : 'primera_vez') }, [repaso])

  async function empezar() {
    setBusy(true)
    try {
      const p = await api.updateProfile({ bienvenida_vista: true, onboarded: true })
      setProfile(p)
      api.registrarInteraccion('terminar_guia', repaso ? 'repaso' : 'primera_vez')
      nav('/mamita', { replace: true })
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  return (
    <div className="bienvenida-fondo flex min-h-dvh flex-col text-white safe-top" data-testid="bienvenida-mama">
      <div className="flex items-center justify-between px-5 pt-4">
        <span className="tiza text-[26px] leading-none">¡Hola, {(profile?.full_name ?? '').split(' ')[0] || 'mamita'}!</span>
        {repaso && (
          <button onClick={() => nav(-1)} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-white/20"><X size={20} /></button>
        )}
      </div>
      {fase === 'video'
        ? <VideoBienvenida siempreVisible={repaso} onContinuar={() => setFase('guia')} />
        : <GuiaCarrusel onEmpezar={empezar} busy={busy} />}
    </div>
  )
}

/* ------------------------------ VIDEO ------------------------------ */
type YTPlayer = { playVideo(): void; getCurrentTime(): number; getDuration(): number; destroy(): void }
type YTNamespace = { Player: new (el: HTMLElement, o: Record<string, unknown>) => YTPlayer; PlayerState: { ENDED: number; PLAYING: number } }
declare global { interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void } }

let apiYoutube: Promise<YTNamespace> | null = null
function cargarApiYoutube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiYoutube) return apiYoutube
  apiYoutube = new Promise((ok, mal) => {
    const previo = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { previo?.(); if (window.YT) ok(window.YT) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => { apiYoutube = null; mal(new Error('sin_youtube')) }
    document.head.appendChild(s)
  })
  return apiYoutube
}

function VideoBienvenida({ onContinuar, siempreVisible }: { onContinuar: () => void; siempreVisible: boolean }) {
  const caja = useRef<HTMLDivElement>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'reproduciendo' | 'terminado' | 'falla'>('cargando')
  const [avance, setAvance] = useState(0)

  useEffect(() => {
    let vivo = true
    let player: YTPlayer | null = null
    let reloj: number | undefined
    // si YouTube no carga (sin internet o bloqueado), el botón «Continuar» queda siempre visible
    const plazo = window.setTimeout(() => { if (vivo) setEstado((e) => (e === 'cargando' ? 'falla' : e)) }, 7000)
    cargarApiYoutube().then((YT) => {
      if (!vivo || !caja.current) return
      player = new YT.Player(caja.current, {
        videoId: VIDEO_BIENVENIDA, width: '100%', height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
        events: {
          // se intenta reproducir solo; si el celular lo bloquea, empieza al tocar play
          onReady: (e: { target: YTPlayer }) => { window.clearTimeout(plazo); setEstado('listo'); try { e.target.playVideo() } catch { /* autoplay bloqueado */ } },
          onStateChange: (e: { data: number }) => {
            if (e.data === YT.PlayerState.ENDED) { setEstado('terminado'); setAvance(1) }
            else if (e.data === YT.PlayerState.PLAYING) setEstado('reproduciendo')
          },
          onError: () => { window.clearTimeout(plazo); setEstado('falla') },
        },
      })
      reloj = window.setInterval(() => {
        try { const d = player?.getDuration() ?? 0; if (d > 0) setAvance(Math.min(1, (player?.getCurrentTime() ?? 0) / d)) } catch { /* aún no listo */ }
      }, 500)
    }).catch(() => { if (vivo) { window.clearTimeout(plazo); setEstado('falla') } })
    return () => { vivo = false; window.clearTimeout(plazo); window.clearInterval(reloj); try { player?.destroy() } catch { /* nada */ } }
  }, [])

  const verBoton = siempreVisible || estado === 'terminado' || estado === 'falla'
  return (
    <div className="flex flex-1 flex-col px-5 pb-8">
      <div className="mt-4 flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 text-2xl" aria-hidden>🎬</span>
        <h1 className="font-serif text-[30px] font-bold leading-none">Te damos la bienvenida</h1>
      </div>
      <div className="relative mt-5 overflow-hidden rounded-[26px] border-4 border-white bg-black shadow-2xl" style={{ aspectRatio: '16 / 9' }}>
        <div ref={caja} className="absolute inset-0 h-full w-full" data-testid="video-bienvenida" />
        {estado === 'cargando' && (
          <div className="absolute inset-0 grid place-items-center bg-[#2b1b1d]">
            <span className="grid h-16 w-16 animate-pulse place-items-center rounded-full bg-white/90 text-guinda"><Play size={30} fill="currentColor" /></span>
          </div>
        )}
        {estado === 'falla' && (
          <a href={ENLACE_VIDEO} target="_blank" rel="noreferrer" className="absolute inset-0 grid place-items-center bg-[#2b1b1d] text-center text-white" data-testid="video-enlace">
            <span>
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-white text-guinda"><Play size={30} fill="currentColor" /></span>
              <span className="mt-2 block text-sm font-bold">Ver el video en YouTube</span>
            </span>
          </a>
        )}
      </div>
      {/* barra de avance del video */}
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/25" aria-hidden>
        <div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${Math.round(avance * 100)}%` }} />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center py-4">
        <OllaCriolla className="h-28 w-28 drop-shadow-xl" />
      </div>
      {verBoton ? (
        <Button variant="secondary" className="rise !text-lg" onClick={onContinuar} data-testid="video-continuar">Continuar <ChevronRight size={20} /></Button>
      ) : (
        <p className="text-center text-sm font-semibold text-white/85" data-testid="video-espera">▶ Mira el video: al terminar aparece «Continuar»</p>
      )}
    </div>
  )
}

/* --------------------------- GUÍA EN TARJETAS --------------------------- */
function GuiaCarrusel({ onEmpezar, busy }: { onEmpezar: () => void; busy: boolean }) {
  const pista = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const [contacto, setContacto] = useState<Contacto>({ whatsapp: '', horario: '', nombre: '' })
  useEffect(() => { api.contacto().then(setContacto).catch(() => {}) }, [])

  const tarjetas = TARJETAS(contacto, onEmpezar, busy)
  const total = tarjetas.length
  const ir = useCallback((n: number) => {
    const el = pista.current; if (!el) return
    const k = Math.max(0, Math.min(total - 1, n))
    el.scrollTo({ left: k * el.clientWidth, behavior: 'smooth' })
    setI(k)
  }, [total])
  function alDeslizar() {
    const el = pista.current; if (!el || !el.clientWidth) return
    setI(Math.round(el.scrollLeft / el.clientWidth))
  }

  return (
    <div className="flex flex-1 flex-col pb-6" data-testid="guia-carrusel">
      {/* puntitos de avance */}
      <div className="flex items-center justify-center gap-1.5 px-5 pt-3" role="tablist" aria-label={`Tarjeta ${i + 1} de ${total}`} data-testid="guia-puntos">
        {tarjetas.map((t, k) => (
          <button key={k} role="tab" aria-selected={k === i} aria-label={`Ir a la tarjeta ${k + 1}: ${t.titulo}`} onClick={() => ir(k)}
            className={`h-2.5 rounded-full transition-all ${k === i ? 'w-8 bg-white' : k < i ? 'w-2.5 bg-white/80' : 'w-2.5 bg-white/35'}`} />
        ))}
      </div>
      <div className="mt-1 text-center text-xs font-bold text-white/80" data-testid="guia-contador">{i + 1} de {total}</div>

      <div ref={pista} onScroll={alDeslizar} className="no-scrollbar mt-3 flex flex-1 snap-x snap-mandatory overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        {tarjetas.map((t, k) => (
          <section key={k} className="flex w-full shrink-0 snap-center snap-always px-5" aria-roledescription="tarjeta" aria-label={`${k + 1} de ${total}: ${t.titulo}`} data-testid={`tarjeta-${k + 1}`}>
            <div className="flex w-full flex-col overflow-y-auto rounded-[30px] bg-white px-5 pb-5 pt-5 text-tinta shadow-2xl">
              <div className="flex items-center justify-center gap-2">
                <span className="text-[28px] leading-none" aria-hidden>{t.emoji}</span>
                <h2 className="font-serif text-[25px] font-bold leading-tight text-guinda">{t.titulo}</h2>
              </div>
              {/* gráfico arriba y texto abajo, centrados como un solo bloque (simetría) */}
              <div className="flex flex-1 flex-col justify-center gap-6 py-2">
                {/* el gráfico se vuelve a animar cada vez que la tarjeta aparece */}
                <div key={k === i ? 'on' : 'off'} className="flex min-h-[150px] items-center justify-center">{k === i || Math.abs(k - i) === 1 ? t.grafico : null}</div>
                <div className="flex flex-col gap-2.5">{t.cuerpo}</div>
              </div>
            </div>
          </section>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between px-5">
        <button onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Tarjeta anterior"
          className="grid h-12 w-12 place-items-center rounded-full bg-white/20 disabled:opacity-0"><ChevronLeft size={24} /></button>
        <span className="text-sm font-semibold text-white/85">{i < total - 1 ? 'Desliza 👉' : ''}</span>
        <button onClick={() => ir(i + 1)} disabled={i === total - 1} aria-label="Siguiente tarjeta" data-testid="guia-siguiente"
          className="grid h-12 w-12 place-items-center rounded-full bg-white text-guinda shadow-lg disabled:opacity-0"><ChevronRight size={24} /></button>
      </div>
    </div>
  )
}

/* Una línea de texto con su ícono (letra grande, tono cálido) */
function Linea({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-3 rounded-2xl bg-crema px-3.5 py-3 text-[17px] leading-snug">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-guinda-50 text-lg" aria-hidden>{icono}</span>
      <span>{children}</span>
    </p>
  )
}

function Compromiso({ n, icono, titulo, texto }: { n: number; icono: string; titulo: string; texto: string }) {
  return (
    <div className="bv-entra flex items-center gap-3 rounded-2xl bg-crema px-3.5 py-3" style={{ animationDelay: `${(n - 1) % 3 * 0.15}s` }}>
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-guinda text-2xl text-white">
        <span aria-hidden>{icono}</span>
        <span className="absolute -left-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-tinta text-xs font-extrabold">{n}</span>
      </span>
      <p className="text-[17px] leading-snug">{n}. <b>{titulo}:</b> {texto}</p>
    </div>
  )
}

interface Tarjeta { emoji: string; titulo: string; grafico: ReactNode; cuerpo: ReactNode }

/** Contenido EXACTO de la guía (no inventar datos nuevos) */
function TARJETAS(c: Contacto, onEmpezar: () => void, busy: boolean): Tarjeta[] {
  const wa = c.whatsapp.replace(/\D/g, '')
  return [
    {
      emoji: '💛', titulo: 'Bienvenida',
      grafico: <GraficoBienvenida />,
      cuerpo: (
        <div className="text-center">
          <p className="font-serif text-[30px] font-bold leading-tight">¡Bienvenida a la familia, querida!</p>
          <p className="mt-2 text-[19px] leading-snug text-gris">Aquí tienes lo esencial para empezar con tranquilidad.</p>
        </div>
      ),
    },
    {
      emoji: '⏰', titulo: 'Horarios',
      grafico: <GraficoHorarios />,
      cuerpo: (
        <>
          <Linea icono="🛒"><b>Pedidos:</b> se reciben hasta las 10:00 a. m.</Linea>
          <Linea icono="🍲"><b>Almuerzo:</b> se entrega o se recibe a los comensales de 12:30 a 1:30 p. m.</Linea>
          <Linea icono="📅"><b>Tú organizas tu horario:</b> cocinas solo los días que puedas.</Linea>
        </>
      ),
    },
    {
      emoji: '🛵', titulo: 'Cómo reciben tus comensales',
      grafico: <GraficoComensales />,
      cuerpo: <p className="text-center font-serif text-[26px] font-bold leading-tight">Pueden pedir delivery o venir a comer a tu casa.</p>,
    },
    {
      emoji: '💰', titulo: 'Tus ganancias',
      grafico: <GraficoGanancias />,
      cuerpo: (
        <>
          <Linea icono="🍽️">Por cada plato, <b className="text-guinda">S/ 12 son tuyos</b>, completitos.</Linea>
          <Linea icono="🧾">El comensal paga S/ 15; S/ 3 son la comisión de MAMAYS.</Linea>
        </>
      ),
    },
    {
      emoji: '📲', titulo: 'Cómo cobrar',
      grafico: <GraficoCobro />,
      cuerpo: (
        <>
          <Linea icono={<ShieldCheck size={18} className="text-ok" />}>Cobras por <b>Yape</b> o <b>Plin</b>, de forma segura.</Linea>
          <Linea icono="✅">Cuando el comensal paga, tú verificas el pago en la app y aceptas el pedido.</Linea>
        </>
      ),
    },
    {
      emoji: '⭐', titulo: 'Tus 6 compromisos de calidad (parte 1)',
      grafico: <GraficoCompromisos parte={1} />,
      cuerpo: (
        <>
          <Compromiso n={1} icono="🕙" titulo="Pedidos" texto="se reciben hasta las 10:00 a. m." />
          <Compromiso n={2} icono="⏱️" titulo="Entregas puntuales" texto="entre 12:30 y 1:30 p. m." />
          <Compromiso n={3} icono="🍛" titulo="Buena presentación" texto="tan importante como el sabor." />
        </>
      ),
    },
    {
      emoji: '⭐', titulo: 'Tus 6 compromisos de calidad (parte 2)',
      grafico: <GraficoCompromisos parte={2} />,
      cuerpo: (
        <>
          <Compromiso n={4} icono="🧼" titulo="Limpieza" texto="cocina y utensilios impecables." />
          <Compromiso n={5} icono="📦" titulo="Envasado seguro" texto="empaques adecuados y bien sellados." />
          <Compromiso n={6} icono="🏷️" titulo="Etiqueta con cariño" texto="una nota con los ingredientes." />
        </>
      ),
    },
    {
      emoji: '🎓', titulo: 'Tu plan de capacitaciones que tendrás por delante',
      grafico: <GraficoCamino />,
      cuerpo: (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            ['🧤', 'Seguridad e higiene alimentaria'], ['📸', 'Presentación y fotografía de platos'],
            ['🤝', 'Atención al cliente y manejo de quejas'], ['⏳', 'Gestión del tiempo en la cocina'],
            ['👩‍🍳', 'Menú y creatividad con chef invitado'], ['🐷', 'Finanzas personales'],
          ].map(([e, t], k) => (
            <div key={t} className="bv-entra flex flex-col items-center gap-1 rounded-2xl bg-crema px-2 py-3 text-center" style={{ animationDelay: `${k * 0.1}s` }}>
              <span className="text-[28px] leading-none" aria-hidden>{e}</span>
              <span className="text-[15px] font-semibold leading-tight">{t}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      emoji: '📞', titulo: 'Contacto',
      grafico: <GraficoContacto />,
      cuerpo: (
        <>
          {/* cada dato aparece solo cuando el equipo lo llena en el panel del administrador */}
          {c.whatsapp && (
            <a href={`https://wa.me/${wa.length === 9 ? '51' + wa : wa}`} target="_blank" rel="noreferrer" data-testid="contacto-whatsapp"
              className="flex items-center gap-3 rounded-2xl bg-[#e7f8ee] px-3.5 py-3 text-[17px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#25D366] text-lg text-white" aria-hidden>💬</span>
              <span><b>WhatsApp de MAMAYS:</b> {c.whatsapp}</span>
            </a>
          )}
          {c.horario && <Linea icono="🕘"><b>Atención:</b> {c.horario}</Linea>}
          {c.nombre && <Linea icono="🙋‍♀️"><b>Nombre de contacto:</b> {c.nombre}</Linea>}
          <p className="mt-1 text-center font-serif text-[24px] font-bold leading-tight text-guinda" data-testid="frase-final">Aquí no estás sola. ¡Gracias por abrirnos la puerta de tu cocina!</p>
          <Button className="mt-2 !text-lg" loading={busy} onClick={onEmpezar} data-testid="guia-empezar">Empezar</Button>
        </>
      ),
    },
  ]
}

/* ------------------------- GRÁFICOS ANIMADOS ------------------------- */
function GraficoBienvenida() {
  return (
    <div className="relative grid h-[150px] w-[150px] place-items-center">
      <span className="bv-latido absolute inset-0 rounded-full bg-guinda-50" />
      <OllaCriolla className="relative h-28 w-28" />
      {['💛', '✨', '🌸', '✨'].map((e, k) => (
        <span key={k} className="bv-flota absolute text-2xl" style={{ left: `${[2, 80, 84, 8][k]}%`, top: `${[8, 4, 70, 72][k]}%`, animationDelay: `${k * 0.4}s` }} aria-hidden>{e}</span>
      ))}
    </div>
  )
}

function GraficoHorarios() {
  // línea del día: 6:00 → 15:00; pedidos hasta 10:00; almuerzo 12:30 – 13:30
  const pos = (h: number) => `${((h - 6) / 9) * 100}%`
  const dias = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
  return (
    <div className="w-full" aria-hidden>
      <div className="relative mx-1 h-12">
        <div className="absolute inset-x-0 top-5 h-3 rounded-full bg-crema-200" />
        <div className="bv-llena absolute top-5 h-3 rounded-full bg-guinda" style={{ left: 0, width: pos(10) }} />
        <div className="bv-entra absolute top-5 h-3 rounded-full bg-naranja" style={{ left: pos(12.5), width: `${(1 / 9) * 100}%`, animationDelay: '.6s' }} />
        <span className="absolute -top-0.5 -translate-x-1/2 rounded-full bg-guinda px-2 py-0.5 text-xs font-extrabold text-white" style={{ left: pos(10) }}>10:00</span>
        <span className="bv-entra absolute -top-0.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-naranja px-2 py-0.5 text-xs font-extrabold text-white" style={{ left: pos(13), animationDelay: '.6s' }}>12:30 – 1:30</span>
        <span className="absolute top-9 text-[11px] font-bold text-gris" style={{ left: 0 }}>🌅</span>
        <span className="absolute top-9 -translate-x-1/2 text-[13px]" style={{ left: pos(13) }}>🍲</span>
        <span className="absolute right-0 top-9 text-[11px] font-bold text-gris">☀️</span>
      </div>
      <div className="mt-4 flex justify-center gap-1.5">
        {dias.map((d, k) => (
          <span key={k} className={`bv-dia grid h-9 w-9 place-items-center rounded-xl text-sm font-extrabold ${[0, 2, 3, 5].includes(k) ? 'bv-dia-on' : ''}`} style={{ animationDelay: `${0.3 + k * 0.12}s` }}>{d}</span>
        ))}
      </div>
    </div>
  )
}

function GraficoComensales() {
  return (
    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2" aria-hidden>
      <div className="bv-entra flex flex-col items-center gap-1.5">
        <span className="grid h-28 w-28 place-items-center rounded-[30px] bg-guinda-50"><IconoEtapa tipo="en_camino" size={84} /></span>
        <b className="text-sm">Delivery</b>
      </div>
      <span className="font-serif text-2xl font-bold text-gris">o</span>
      <div className="bv-entra flex flex-col items-center gap-1.5" style={{ animationDelay: '.25s' }}>
        <span className="grid h-28 w-28 place-items-center rounded-[30px] bg-crema-200"><IconoEtapa tipo="mesa" size={84} /></span>
        <b className="text-sm">En tu casa</b>
      </div>
    </div>
  )
}

function GraficoGanancias() {
  // 15 monedas: 12 de la mamá y 3 de MAMAYS
  return (
    <div className="w-full" aria-hidden>
      <div className="flex items-end justify-center gap-4">
        <div className="text-center">
          <div className="bv-cuenta font-serif text-[46px] font-bold leading-none text-guinda">S/ 12</div>
          <div className="text-xs font-bold text-gris">para ti</div>
        </div>
        <div className="pb-1 text-center">
          <div className="font-serif text-2xl font-bold leading-none text-gris">S/ 3</div>
          <div className="text-xs font-bold text-gris">MAMAYS</div>
        </div>
      </div>
      <div className="mx-auto mt-3 grid w-fit grid-cols-5 gap-1.5">
        {Array.from({ length: 15 }, (_, k) => (
          <span key={k} className={`bv-moneda grid h-7 w-7 place-items-center rounded-full border-2 text-[11px] font-extrabold ${k < 12 ? 'border-[#e6a321] bg-[#ffd55a] text-[#8a5a00]' : 'border-[#c9bfc1] bg-[#ece6e7] text-gris'}`}
            style={{ animationDelay: `${k * 0.07}s` }}>S/</span>
        ))}
      </div>
      <div className="mt-2 text-center text-xs font-bold text-gris">S/ 15 = 1 plato</div>
    </div>
  )
}

function GraficoCobro() {
  const pasos: [string, string][] = [['📱', 'Paga'], ['🔍', 'Verificas'], ['✅', 'Aceptas']]
  return (
    <div className="w-full" aria-hidden>
      <div className="flex items-center justify-center gap-2.5">
        <span className="rounded-full bg-[#742284] px-4 py-1.5 text-base font-extrabold text-white">Yape</span>
        <span className="rounded-full bg-[#00b6d6] px-4 py-1.5 text-base font-extrabold text-white">Plin</span>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e8f5ee] text-ok"><ShieldCheck size={20} /></span>
      </div>
      <div className="mt-4 flex items-center justify-center gap-1">
        {pasos.map(([e, t], k) => (
          <div key={t} className="flex items-center gap-1">
            <div className="bv-paso flex w-[74px] flex-col items-center gap-1 rounded-2xl bg-crema px-1 py-2" style={{ animationDelay: `${k * 0.7}s` }}>
              <span className="text-2xl leading-none">{e}</span>
              <span className="text-xs font-bold">{t}</span>
            </div>
            {k < pasos.length - 1 && <ChevronRight size={18} className="text-guinda" />}
          </div>
        ))}
      </div>
    </div>
  )
}

function GraficoCompromisos({ parte }: { parte: 1 | 2 }) {
  return (
    <div className="text-center" aria-hidden>
      <div className="flex justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((n) => {
          const activa = parte === 1 ? n <= 3 : n >= 4
          const hecha = parte === 2 && n <= 3
          return (
            <span key={n} className={`bv-estrella grid h-10 w-10 place-items-center rounded-full text-lg ${activa ? 'bg-guinda text-white' : hecha ? 'bg-guinda-50 text-guinda' : 'bg-crema-200 text-gris'}`}
              style={{ animationDelay: activa ? `${(n - 1) % 3 * 0.15}s` : '0s' }}>★</span>
          )
        })}
      </div>
      <div className="mt-2 text-sm font-bold text-gris">{parte === 1 ? '1 · 2 · 3' : '4 · 5 · 6'} de 6</div>
    </div>
  )
}

function GraficoCamino() {
  return (
    <div className="relative flex w-full items-center justify-between px-2" aria-hidden>
      <div className="absolute inset-x-6 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-crema-200" />
      <div className="bv-llena absolute left-6 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-guinda" style={{ width: 'calc(100% - 3rem)' }} />
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <span key={n} className="bv-moneda relative grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-guinda text-sm font-extrabold text-white shadow" style={{ animationDelay: `${n * 0.15}s` }}>{n}</span>
      ))}
      <span className="bv-flota absolute -top-7 right-0 text-3xl">🎓</span>
    </div>
  )
}

function GraficoContacto() {
  return (
    <div className="relative grid h-[120px] w-[120px] place-items-center" aria-hidden>
      <span className="bv-onda absolute inset-0 rounded-full border-4 border-guinda/30" />
      <span className="bv-onda absolute inset-0 rounded-full border-4 border-guinda/30" style={{ animationDelay: '.8s' }} />
      <span className="grid h-20 w-20 place-items-center rounded-full bg-guinda text-4xl text-white shadow-lg">🤗</span>
    </div>
  )
}
