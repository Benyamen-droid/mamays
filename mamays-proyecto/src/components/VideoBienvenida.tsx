/* =====================================================================
   v6.2 · VIDEO DE BIENVENIDA DE LA MAMITA — el video REAL de MAMAYS, PASO A PASO
   (personas reales y su audio original; ya no hay dibujos ni voz artificial)

   Cómo se reproduce, en este orden:
   1) Si el video viene DENTRO de la app (src/assets/video/bienvenida.mp4), se reproduce ahí mismo:
      funciona sin internet, en el APK y también en el .html abierto desde WhatsApp o la compu.
   2) Si no, y la app está en una página web o en el APK (https), con el reproductor de YouTube.
   3) Si YouTube no deja reproducirlo (archivo .html abierto desde el celular → «Error 153», o sin
      internet), se muestra su portada con el botón «Ver el video en YouTube» (abre la app de YouTube).
   v7.0: en 1) y 2) el video empieza SOLO y avanza por los 6 pasos sin que la mamá toque nada
   (cada cartilla se marca al pasar). Al terminar, si no se acuerda de algo, toca un paso y
   se repite SOLO ese paso.
   ===================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Play } from 'lucide-react'
import { VIDEO_BIENVENIDA_PASOS, VIDEO_BIENVENIDA_YT } from '../lib/constants'

/* ---------------------------- los 6 pasos ---------------------------- */
export interface Paso { n: number; emoji: string; titulo: string; texto: string; desde: number }
/** El video real de MAMAYS (1:45): «¡Hola, querida!» y luego 6 partes; cierra con «Bienvenida a casa ❤️» (97,3 s) */
export const GUION_SEGUNDOS = 104.7
const DESPEDIDA = 97.3
export const PASOS: Paso[] = [
  { n: 1, desde: 0, emoji: '👋', titulo: '¡Hola, querida!', texto: 'Bienvenida a MAMAYS: mamitas de Puno que cocinan platitos caseros con cariño.' },
  { n: 2, desde: 20, emoji: '💰', titulo: 'Lo que ganas', texto: 'Ingreso propio sin salir de casa, capacitaciones, horario flexible y cobro por Yape o Plin.' },
  { n: 3, desde: 35.9, emoji: '🤝', titulo: 'No estás sola', texto: 'Es muy sencillo: recibes pedidos y a las 11:30 a. m. la app te avisa para revisarlos.' },
  { n: 4, desde: 47.6, emoji: '🛵', titulo: 'Tus comensales', texto: 'Te tratan como familia y eligen delivery o ir a comer a tu casa. ¡Tu esfuerzo se recompensa!' },
  { n: 5, desde: 73.9, emoji: '✅', titulo: 'Tus compromisos', texto: 'Revisar tus pedidos a tiempo, entrega puntual, buena presentación del plato y cocina limpiecita.' },
  { n: 6, desde: 88.9, emoji: '📖', titulo: 'Todo en tu guía', texto: 'Horarios, cómo cobrar y contacto: lo tienes en la guía de la app.' },
]

/** Segundo en que empieza cada paso: los fijados a mano o, si no, los del video real (escalados si el video dura distinto) */
function inicios(dur: number) {
  const fijos = VIDEO_BIENVENIDA_PASOS
  if (fijos && fijos.length === PASOS.length + 1) return { pasos: fijos.slice(0, PASOS.length), final: fijos[PASOS.length] }
  const k = dur / GUION_SEGUNDOS
  return { pasos: PASOS.map((p) => p.desde * k), final: DESPEDIDA * k }
}

/* ------------------- ¿el video viene dentro de la app? ------------------- */
const mp4s = import.meta.glob('../assets/video/bienvenida.mp4', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const MP4 = Object.values(mp4s)[0] ?? ''
const portadas = import.meta.glob('../assets/video/portada.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const PORTADA_PROPIA = Object.values(portadas)[0] ?? ''
const PORTADA_YT = `https://i.ytimg.com/vi/${VIDEO_BIENVENIDA_YT}/hqdefault.jpg`
const ENLACE_YT = `https://www.youtube.com/watch?v=${VIDEO_BIENVENIDA_YT}`

type Modo = 'mp4' | 'youtube' | 'enlace'
function modoInicial(): Modo {
  try { const m = sessionStorage.getItem('mamays-video-modo'); if (m === 'mp4' || m === 'youtube' || m === 'enlace') return m } catch { /* */ }
  if (MP4) return 'mp4'
  // YouTube solo funciona dentro de una página web o del APK (https); en un archivo abierto desde el celular da «Error 153»
  if (!/^https?:$/.test(location.protocol)) return 'enlace'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'enlace'
  return 'youtube'
}

/* ---------------- reproductor común (video propio o YouTube) ---------------- */
interface Reproductor { play(): void; pause(): void; seek(s: number): void; tiempo(): number; duracion(): number; destruir(): void }
interface Eventos { listo(): void; estado(e: 'jugando' | 'pausa' | 'fin'): void; falla(): void; silencio?(): void; bloqueado?(): void }
type Montar = (caja: HTMLDivElement, ev: Eventos) => Reproductor | Promise<Reproductor>

const montarMp4: Montar = (caja, ev) => {
  let intento = 0
  const v = document.createElement('video')
  v.src = MP4
  v.controls = true
  v.playsInline = true
  v.preload = 'auto'
  v.setAttribute('playsinline', '')
  v.className = 'h-full w-full bg-black object-contain'
  v.dataset.testid = 'video-propio'
  if (PORTADA_PROPIA) v.poster = PORTADA_PROPIA
  v.addEventListener('loadedmetadata', () => ev.listo())
  v.addEventListener('play', () => ev.estado('jugando'))
  v.addEventListener('pause', () => { if (!v.ended) ev.estado('pausa') })
  v.addEventListener('ended', () => ev.estado('fin'))
  v.addEventListener('error', () => ev.falla())
  caja.appendChild(v)
  return {
    // si el celular no deja empezar con sonido, empieza en silencio y se avisa para activarlo con un toque
    play: () => { const n = ++intento; void v.play().catch(() => { if (n !== intento) return; v.muted = true; void v.play().then(() => ev.silencio?.()).catch(() => ev.bloqueado?.()) }) },
    pause: () => v.pause(), seek: (s) => { v.currentTime = s },
    tiempo: () => v.currentTime, duracion: () => (Number.isFinite(v.duration) ? v.duration : GUION_SEGUNDOS), destruir: () => { v.pause(); v.removeAttribute('src'); v.load(); v.remove() },
  }
}

interface YTPlayer { playVideo(): void; pauseVideo(): void; seekTo(s: number, permitir: boolean): void; getCurrentTime(): number; getDuration(): number; destroy(): void }
interface YTApi { Player: new (el: HTMLElement, o: Record<string, unknown>) => YTPlayer }
declare global { interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void } }
let cargandoYT: Promise<YTApi> | null = null
function cargarYouTube(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (cargandoYT) return cargandoYT
  cargandoYT = new Promise<YTApi>((ok, mal) => {
    const antes = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { antes?.(); if (window.YT) ok(window.YT) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => { cargandoYT = null; s.remove(); mal(new Error('SIN_YOUTUBE')) }
    document.head.appendChild(s)
    setTimeout(() => mal(new Error('SIN_YOUTUBE')), 10_000)
  })
  return cargandoYT
}
const montarYouTube: Montar = async (caja, ev) => {
  const YT = await cargarYouTube()
  const el = document.createElement('div')
  caja.appendChild(el)
  let p: YTPlayer | null = null
  p = new YT.Player(el, {
    videoId: VIDEO_BIENVENIDA_YT,
    host: 'https://www.youtube-nocookie.com',
    width: '100%', height: '100%',
    playerVars: { rel: 0, playsinline: 1, modestbranding: 1, controls: 1, fs: 1, hl: 'es', origin: location.origin },
    events: {
      onReady: () => ev.listo(),
      onError: () => ev.falla(),
      onStateChange: (e: { data: number }) => { if (e.data === 1) ev.estado('jugando'); else if (e.data === 2) ev.estado('pausa'); else if (e.data === 0) ev.estado('fin') },
    },
  })
  return {
    play: () => p?.playVideo(), pause: () => p?.pauseVideo(), seek: (s) => p?.seekTo(s, true),
    tiempo: () => p?.getCurrentTime() ?? 0, duracion: () => p?.getDuration() || GUION_SEGUNDOS, destruir: () => { try { p?.destroy() } catch { /* */ } p = null },
  }
}

/* ------------------------------ pantalla ------------------------------ */
type Props = { onTerminar: () => void; alTerminarTexto?: string; saltable?: boolean }

export function VideoBienvenida(props: Props) {
  const [modo, setModo] = useState<Modo>(modoInicial)
  // si el video propio falla, se intenta YouTube (o su enlace); si YouTube falla, su enlace
  const falla = useCallback(() => setModo((m) => (m === 'mp4' && /^https?:$/.test(location.protocol) ? 'youtube' : 'enlace')), [])
  if (modo === 'enlace') return <VideoEnlace {...props} />
  return <VideoPasos key={modo} {...props} montar={modo === 'mp4' ? montarMp4 : montarYouTube} fuente={modo} onFalla={falla} />
}

function VideoPasos({ onTerminar, alTerminarTexto = '✨ Comenzar', saltable = false, montar, fuente, onFalla }: Props & { montar: Montar; fuente: Modo; onFalla: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const rep = useRef<Reproductor | null>(null)
  const marcas = useRef<ReturnType<typeof inicios> | null>(null)
  const falla = useRef(onFalla)
  falla.current = onFalla
  /** paso que se está mirando (−1 = bienvenida, 6 = despedida) */
  const [paso, setPaso] = useState(-1)
  const pasoRef = useRef(-1)
  const [listo, setListo] = useState(false)
  const [jugando, setJugando] = useState(false)
  /** al repasar: el paso que se repite solo (al terminarlo, el video se detiene) */
  const [solo, setSolo] = useState<number | null>(null)
  const soloRef = useRef<number | null>(null)
  const [silencio, setSilencio] = useState(false)
  const [bloqueado, setBloqueado] = useState(false)
  const [vistos, setVistos] = useState<Set<number>>(new Set())
  const [terminado, setTerminado] = useState(false)
  const [empezado, setEmpezado] = useState(false)

  const pasoEn = useCallback((t: number) => {
    const m = marcas.current
    if (!m) return -1
    if (t >= m.final) return PASOS.length
    let i = -1
    m.pasos.forEach((s, k) => { if (t >= s - 0.05) i = k })
    return i
  }, [])

  useEffect(() => {
    let vivo = true
    let r: Reproductor | null = null
    // si el reproductor no está listo en 12 s (p. ej. YouTube muestra «Error 153»), se pasa al plan B
    const espera = setTimeout(() => { if (vivo && !marcas.current) falla.current() }, 12_000)
    Promise.resolve(montar(caja.current!, {
      listo: () => { if (!vivo || !r) return; marcas.current = inicios(r.duracion()); setListo(true) },
      falla: () => { if (vivo) falla.current() },
      silencio: () => { if (vivo) setSilencio(true) },
      bloqueado: () => { if (vivo) setBloqueado(true) },
      estado: (e) => {
        if (!vivo) return
        setJugando(e === 'jugando')
        if (e === 'jugando') { setEmpezado(true); setBloqueado(false) }
        if (e === 'fin') { setTerminado(true); setVistos(new Set(PASOS.map((_, k) => k))); setPaso(PASOS.length); pasoRef.current = PASOS.length }
      },
    })).then((x) => {
      r = x
      if (!vivo) { x.destruir(); return }
      rep.current = x
      // el video propio puede estar listo antes de tener la referencia
      if (!marcas.current && x.duracion() && fuente === 'mp4' && caja.current?.querySelector('video')?.readyState) { marcas.current = inicios(x.duracion()); setListo(true) }
    }).catch(() => { if (vivo) falla.current() })
    return () => { vivo = false; clearTimeout(espera); r?.destruir(); rep.current = null }
  }, [montar, fuente])

  // vigila el avance: el video sigue SOLO de un paso al otro y marca cada cartilla al pasar;
  // al repasar un paso, se detiene cuando ese paso termina
  useEffect(() => {
    if (!jugando) return
    const id = setInterval(() => {
      const p = rep.current, m = marcas.current
      if (!p || !m) return
      const actual = pasoEn(p.tiempo())
      if (actual === pasoRef.current) return
      const anterior = pasoRef.current
      if (anterior >= 0 && anterior < PASOS.length && actual > anterior) setVistos((v) => new Set(v).add(anterior))
      if (soloRef.current != null && anterior === soloRef.current && actual === anterior + 1) {
        p.pause()
        soloRef.current = null
        setSolo(null)
        return
      }
      pasoRef.current = actual
      setPaso(actual)
    }, 200)
    return () => clearInterval(id)
  }, [jugando, pasoEn])

  const irA = useCallback((k: number, soloEse = false) => {
    const p = rep.current, m = marcas.current
    if (!p || !m) return
    const s = k < 0 ? 0 : k >= PASOS.length ? m.final : m.pasos[k]
    pasoRef.current = k
    setPaso(k)
    soloRef.current = soloEse && k >= 0 && k < PASOS.length ? k : null
    setSolo(soloRef.current)
    p.seek(s + 0.05)
    p.play()
  }, [])

  // empieza SOLO apenas el video está listo (sin que la mamá toque nada)
  const arrancado = useRef(false)
  useEffect(() => {
    if (!listo || arrancado.current) return
    arrancado.current = true
    const t = setTimeout(() => irA(-1), 350)
    return () => clearTimeout(t)
  }, [listo, irA])

  const activarSonido = () => {
    const v = caja.current?.querySelector('video')
    if (v) { v.muted = false; void v.play().catch(() => {}) }
    setSilencio(false)
  }

  const verBoton = terminado || saltable
  const numero = Math.min(PASOS.length, Math.max(0, paso + 1))

  return (
    <div className="flex flex-1 flex-col px-5 pb-6" data-testid="video-pasos" data-fuente={fuente}>
      <div className="mt-3 flex items-center justify-between text-[13px] font-bold text-white/90">
        <span>🎬 Video de bienvenida</span>
        <span data-testid="video-paso-n">{paso < 0 ? 'Bienvenida' : paso >= PASOS.length ? '¡Listo!' : `Paso ${numero} de ${PASOS.length}`}</span>
      </div>

      <div className="relative mt-2 overflow-hidden rounded-[24px] border-4 border-white bg-black shadow-2xl" style={{ aspectRatio: '16 / 9' }}>
        <div ref={caja} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
        {!listo && (
          <div className="absolute inset-0 grid place-items-center bg-black">
            <img src={fuente === 'mp4' && PORTADA_PROPIA ? PORTADA_PROPIA : PORTADA_YT} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" onError={(e) => { e.currentTarget.style.display = 'none' }} />
            <span className="relative rounded-full bg-black/50 px-3 py-1.5 text-sm font-semibold text-white">Cargando el video…</span>
          </div>
        )}
        {silencio && (
          <button onClick={activarSonido} className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-[14px] font-extrabold text-guinda shadow-xl" data-testid="video-activar-sonido">🔊 Toca para escuchar</button>
        )}
        {listo && !empezado && !terminado && bloqueado && (
          <button onClick={() => irA(-1)} className="absolute inset-0 grid place-items-center bg-black/25" aria-label="Ver el video de bienvenida" data-testid="video-play">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-guinda shadow-2xl"><Play size={38} fill="currentColor" /></span>
          </button>
        )}
      </div>

      {solo != null && (
        <p className="mt-2 text-center text-[13px] font-bold text-white" data-testid="video-repaso" role="status">🔁 Repasando el paso {solo + 1}: {PASOS[solo].titulo}</p>
      )}

      <Cartillas paso={paso} vistos={vistos} onElegir={listo ? (k) => irA(k, terminado) : undefined} />

      <div className="mt-auto pt-4">
        {verBoton ? (
          <button onClick={onTerminar} className="rise w-full rounded-full bg-white py-4 text-[19px] font-extrabold text-guinda shadow-xl" data-testid="video-comenzar">{alTerminarTexto}</button>
        ) : (
          <p className="text-center text-sm font-semibold text-white/85" data-testid="video-espera">▶ El video avanza solo por los 6 pasos. Al terminar aparece «{alTerminarTexto.replace(/^✨ /, '')}»</p>
        )}
        {terminado && <p className="mt-2 text-center text-[13px] font-semibold text-white/90" data-testid="video-repasar-ayuda">¿No te acuerdas de algo? Toca ese paso y se repite solo.</p>}
      </div>
    </div>
  )
}

/** Las 6 cartillas del video: se marcan al verlas y se puede volver a cualquiera */
function Cartillas({ paso, vistos, onElegir }: { paso: number | null; vistos: Set<number>; onElegir?: (k: number) => void }) {
  return (
    <ol className="mt-3 grid grid-cols-2 gap-2 min-[420px]:grid-cols-3" aria-label="Pasos del video" data-testid="video-cartillas">
      {PASOS.map((p, k) => {
        const visto = vistos.has(k)
        const ahora = k === paso
        const contenido = (
          <>
            <span className="flex w-full items-center justify-between">
              <span className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-extrabold ${ahora || visto ? 'bg-guinda text-white' : 'bg-white text-guinda'}`}>{visto && !ahora ? <Check size={15} strokeWidth={3} /> : p.n}</span>
              <span className="text-[20px]" aria-hidden>{p.emoji}</span>
            </span>
            <span className="mt-1.5 text-[13.5px] font-extrabold leading-tight">{p.titulo}</span>
            <span className={`mt-0.5 text-[11.5px] leading-snug ${ahora || visto ? 'text-cafe' : 'text-white/85'}`}>{p.texto}</span>
          </>
        )
        const clase = `flex h-full w-full flex-col items-start rounded-[18px] p-2.5 text-left transition ${ahora ? 'bg-white text-tinta ring-4 ring-[#FFE07A]' : visto ? 'bg-white text-tinta' : 'bg-white/15 text-white'}`
        return (
          <li key={p.n}>
            {onElegir
              ? <button onClick={() => onElegir(k)} aria-current={ahora ? 'step' : undefined} className={clase} data-testid={`cartilla-${p.n}`} data-estado={ahora ? 'actual' : visto ? 'visto' : 'pendiente'}>{contenido}</button>
              : <div className={clase} data-testid={`cartilla-${p.n}`}>{contenido}</div>}
          </li>
        )
      })}
    </ol>
  )
}

/** Plan B: no se puede reproducir aquí → portada del video y botón para verlo en la app de YouTube (audio original) */
function VideoEnlace({ onTerminar, alTerminarTexto = '✨ Comenzar', saltable = false }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [portada, setPortada] = useState(true)
  return (
    <div className="flex flex-1 flex-col px-5 pb-6" data-testid="video-enlace">
      <div className="mt-3 text-[13px] font-bold text-white/90">🎬 Video de bienvenida</div>
      <a href={ENLACE_YT} target="_blank" rel="noreferrer" onClick={() => setAbierto(true)} data-testid="video-abrir-youtube"
        className="relative mt-2 block overflow-hidden rounded-[24px] border-4 border-white bg-[#A8004C] shadow-2xl" style={{ aspectRatio: '16 / 9' }}
        aria-label="Ver el video de bienvenida en YouTube">
        {portada && <img src={PORTADA_YT} alt="" className="absolute inset-0 h-full w-full object-cover" onError={() => setPortada(false)} />}
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <span className="grid h-16 w-[86px] place-items-center rounded-[18px] bg-[#FF0000] text-white shadow-2xl"><Play size={34} fill="currentColor" /></span>
        </span>
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-4 pb-3 pt-8 text-left text-[15px] font-extrabold text-white">▶ Ver el video en YouTube</span>
      </a>
      <p className="mt-2 text-center text-[12.5px] font-semibold text-white/85">Se abre en YouTube con su audio. Luego vuelve aquí y toca «{alTerminarTexto.replace(/^✨ /, '')}».</p>
      <Cartillas paso={null} vistos={new Set()} />
      <div className="mt-auto pt-4">
        {abierto || saltable ? (
          <button onClick={onTerminar} className="rise w-full rounded-full bg-white py-4 text-[19px] font-extrabold text-guinda shadow-xl" data-testid="video-comenzar">{alTerminarTexto}</button>
        ) : (
          <p className="text-center text-sm font-semibold text-white/85" data-testid="video-espera">▶ Mira el video: luego aparece «{alTerminarTexto.replace(/^✨ /, '')}»</p>
        )}
      </div>
    </div>
  )
}
