/* =====================================================================
   v7.0 · OLLITA IA — asistente de las mamitas con avatar animado:
   una ollita de barro alegre que mueve los ojitos (te sigue con la mirada),
   parpadea, sonríe y mueve la boca cuando habla (lee las respuestas en voz alta).
   ===================================================================== */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react'
import { api } from '../data'
import { PREGUNTAS_RAPIDAS } from '../lib/ollitaSaber'
import { callar, esNativo, hablarTexto } from '../lib/vozVibracion'
import { GorroNavidad, esNavidad } from './Navidad'

/* ------------------------------ avatar ------------------------------ */
export function OllitaAnimada({ hablando = false, pensando = false, size = 64, gorro = esNavidad(), className = '' }: { hablando?: boolean; pensando?: boolean; size?: number; gorro?: boolean; className?: string }) {
  const ref = useRef<SVGSVGElement>(null)
  const id = useId().replace(/:/g, '')
  const [ojo, setOjo] = useState({ x: 0, y: 0 })
  const [parpadeo, setParpadeo] = useState(false)
  const [boca, setBoca] = useState(0)
  const ultimoToque = useRef(0)

  // los ojitos siguen el dedo o el mouse; si nadie se mueve, miran a su alrededor
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      const r = ref.current?.getBoundingClientRect()
      if (!r) return
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.55)
      const d = Math.hypot(dx, dy) || 1
      const k = Math.min(1, d / 160)
      setOjo({ x: (dx / d) * 3.2 * k, y: (dy / d) * 2.6 * k })
      ultimoToque.current = Date.now()
    }
    window.addEventListener('pointermove', mover, { passive: true })
    window.addEventListener('pointerdown', mover, { passive: true })
    const vaga = setInterval(() => {
      if (Date.now() - ultimoToque.current < 2500) return
      const a = Math.random() * Math.PI * 2, k = Math.random() < 0.3 ? 0 : 0.5 + Math.random() * 0.5
      setOjo({ x: Math.cos(a) * 3 * k, y: Math.sin(a) * 2.2 * k })
    }, 1700)
    return () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerdown', mover); clearInterval(vaga) }
  }, [])
  // parpadea solita cada pocos segundos
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const ciclo = () => { t = setTimeout(() => { setParpadeo(true); setTimeout(() => setParpadeo(false), 140); ciclo() }, 2200 + Math.random() * 2800) }
    ciclo()
    return () => clearTimeout(t)
  }, [])
  // la boquita se abre y cierra mientras habla
  useEffect(() => {
    if (!hablando) { setBoca(0); return }
    const t = setInterval(() => setBoca(0.25 + Math.random() * 0.75), 110)
    return () => clearInterval(t)
  }, [hablando])

  const mira = pensando ? { x: 2.2, y: -2.6 } : ojo
  const ry = parpadeo ? 0.6 : 6.2
  return (
    <span className={`relative inline-block ${className}`} style={{ width: size, height: size }}>
      {gorro && <GorroNavidad className="gorro-ollita" />}
      <svg ref={ref} viewBox="0 0 100 100" width={size} height={size} className={`ollita-ia ${hablando ? 'habla' : ''}`} aria-hidden data-testid="ollita-animada" data-hablando={hablando ? '1' : '0'}>
        <defs>
          <radialGradient id={`cuerpo-${id}`} cx="40%" cy="35%" r="75%"><stop offset="0" stopColor="#E8875A" /><stop offset=".6" stopColor="#C8643B" /><stop offset="1" stopColor="#9C4524" /></radialGradient>
          <linearGradient id={`borde-${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#A5502D" /><stop offset="1" stopColor="#7A3418" /></linearGradient>
        </defs>
        {/* vapor */}
        <g fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".9">
          <path className="ollita-vapor" d="M36 20c-4-4 4-7 0-12" /><path className="ollita-vapor" style={{ animationDelay: '.5s' }} d="M50 18c-4-4 4-7 0-12" /><path className="ollita-vapor" style={{ animationDelay: '1s' }} d="M64 20c-4-4 4-7 0-12" />
        </g>
        {/* asas */}
        <path d="M14 46c-8-1-8 11 1 11M86 46c8-1 8 11-1 11" stroke="#7A3418" strokeWidth="4.5" fill="none" strokeLinecap="round" />
        {/* cuerpo */}
        <path d="M16 40h68c0 25-14 44-34 44S16 65 16 40Z" fill={`url(#cuerpo-${id})`} />
        <path d="M22 52q28 8 56 0" stroke="#F1D7A8" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity=".75" />
        {/* borde / tapa */}
        <ellipse cx="50" cy="38" rx="37" ry="8" fill={`url(#borde-${id})`} />
        <ellipse cx="50" cy="37" rx="30" ry="4.6" fill="#F4B54C" />
        {/* ojos (con brillito) */}
        <g>
          <ellipse cx="37" cy="58" rx="7.4" ry={ry + 1.2} fill="#fff" />
          <ellipse cx="63" cy="58" rx="7.4" ry={ry + 1.2} fill="#fff" />
          {!parpadeo && <>
            <circle cx={37 + mira.x} cy={58.5 + mira.y} r="4.1" fill="#2A1712" />
            <circle cx={63 + mira.x} cy={58.5 + mira.y} r="4.1" fill="#2A1712" />
            <circle cx={38.4 + mira.x} cy={57 + mira.y} r="1.4" fill="#fff" />
            <circle cx={64.4 + mira.x} cy={57 + mira.y} r="1.4" fill="#fff" />
          </>}
        </g>
        {/* cejitas felices */}
        <path d={hablando ? 'M30 47q7-5 14 0M56 47q7-5 14 0' : 'M30 48.5q7-3.5 14 0M56 48.5q7-3.5 14 0'} stroke="#5A2513" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        {/* cachetes */}
        <ellipse cx="28" cy="67" rx="5" ry="3" fill="#FF8A80" opacity=".85" />
        <ellipse cx="72" cy="67" rx="5" ry="3" fill="#FF8A80" opacity=".85" />
        {/* boca: sonrisa o hablando */}
        {boca > 0
          ? <g><ellipse cx="50" cy="71" rx={5 + boca * 2.2} ry={1.6 + boca * 4.4} fill="#5A1E14" /><ellipse cx="50" cy={72.6 + boca * 2} rx={3 + boca} ry={1 + boca * 1.4} fill="#FF7B7B" /></g>
          : <path d="M43 69q7 6 14 0" stroke="#3A1A12" strokeWidth="2.6" fill="none" strokeLinecap="round" />}
      </svg>
    </span>
  )
}

/* ------------------------------ voz ------------------------------ */
function vozEspanol(): SpeechSynthesisVoice | null {
  const vs = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []
  return vs.find((v) => /es[-_]PE/i.test(v.lang)) ?? vs.find((v) => /es[-_](US|MX|419)/i.test(v.lang)) ?? vs.find((v) => /^es/i.test(v.lang)) ?? null
}
/** Lee el texto en voz alta (sin emojis). Llama onInicio/onFin para mover la boca. */
function hablar(texto: string, onInicio: () => void, onFin: () => void) {
  const limpio = texto.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/S\/\s?(\d+)(?:\.00)?/g, '$1 soles').replace(/\+51\s?/g, '')
  // en el APK: voz nativa del celular (el WebView de Android no siempre trae voz)
  if (esNativo()) {
    let vivo = true
    onInicio()
    hablarTexto(limpio, { pitch: 1.45, rate: 1.02 }).then(() => { if (vivo) onFin() })
    return () => { vivo = false; callar(); onFin() }
  }
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
    onInicio(); const t = setTimeout(onFin, Math.min(9000, 600 + limpio.length * 55)); return () => clearTimeout(t)
  }
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(limpio)
  const v = vozEspanol()
  if (v) u.voice = v
  u.lang = v?.lang ?? 'es-PE'
  u.pitch = 1.45; u.rate = 1.02
  u.onstart = onInicio
  u.onend = onFin
  u.onerror = onFin
  // algunos celulares no avisan «onstart»: movemos la boca igual
  const t = setTimeout(onInicio, 250)
  u.onstart = () => { clearTimeout(t); onInicio() }
  speechSynthesis.speak(u)
  return () => { clearTimeout(t); speechSynthesis.cancel(); onFin() }
}

/* ------------------------------ chat ------------------------------ */
type Msg = { rol: 'mamita' | 'ollita'; texto: string; ir?: { texto: string; ruta: string }; fuente?: 'ia' | 'local' }
const CLAVE = 'mamays-ollita-chat'

type Reconocedor = { lang: string; interimResults: boolean; maxAlternatives: number; start: () => void; stop: () => void; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }
const Reconocimiento = (): (new () => Reconocedor) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function OllitaChat({ nombre, onClose }: { nombre: string; onClose: () => void }) {
  const nav = useNavigate()
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try { const g = sessionStorage.getItem(CLAVE); if (g) return JSON.parse(g) as Msg[] } catch { /* */ }
    return [{ rol: 'ollita', texto: `¡Hola, mamita ${nombre}! Soy Ollita, tu asistente 🍲 Pregúntame lo que quieras: cómo publicar, el stock, los pagos por Yape o Plin, el delivery o tus pedidos.` }]
  })
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [hablando, setHablando] = useState(false)
  const [voz, setVoz] = useState(() => { try { return localStorage.getItem('mamays-ollita-voz') !== '0' } catch { return true } })
  const [escuchando, setEscuchando] = useState(false)
  const parar = useRef<(() => void) | null>(null)
  const fin = useRef<HTMLDivElement>(null)
  const rec = useRef<Reconocedor | null>(null)

  useEffect(() => { try { sessionStorage.setItem(CLAVE, JSON.stringify(msgs.slice(-30))) } catch { /* */ } fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [msgs, pensando])
  const decir = useCallback((t: string) => {
    parar.current?.()
    if (!voz) return
    parar.current = hablar(t, () => setHablando(true), () => setHablando(false))
  }, [voz])
  // saluda al abrir (si es la primera vez en esta visita)
  useEffect(() => {
    if (msgs.length === 1) decir(msgs[0].texto)
    return () => { parar.current?.(); try { speechSynthesis.cancel() } catch { /* */ } }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function preguntar(q: string) {
    const p = q.trim()
    if (!p || pensando) return
    setTexto('')
    const historial = msgs.slice(-8).map((m) => ({ rol: m.rol, texto: m.texto }))
    setMsgs((m) => [...m, { rol: 'mamita', texto: p }])
    setPensando(true)
    try {
      const r = await api.preguntarOllita(p, historial)
      setMsgs((m) => [...m, { rol: 'ollita', texto: r.texto, ir: r.ir, fuente: r.fuente }])
      decir(r.texto)
    } catch {
      setMsgs((m) => [...m, { rol: 'ollita', texto: 'Uy, no pude responder ahora. Inténtalo otra vez en un ratito, mamita.' }])
    } finally { setPensando(false) }
  }
  function alternarVoz() {
    const v = !voz; setVoz(v)
    try { localStorage.setItem('mamays-ollita-voz', v ? '1' : '0') } catch { /* */ }
    if (!v) { parar.current?.(); setHablando(false) }
  }
  function dictar() {
    const R = Reconocimiento()
    if (!R) return
    if (escuchando) { rec.current?.stop(); return }
    parar.current?.()
    const r = new R(); rec.current = r
    r.lang = 'es-PE'; r.interimResults = false; r.maxAlternatives = 1
    r.onresult = (e) => { const t = e.results[0]?.[0]?.transcript ?? ''; if (t) preguntar(t) }
    r.onend = () => setEscuchando(false)
    r.onerror = () => setEscuchando(false)
    setEscuchando(true)
    try { r.start() } catch { setEscuchando(false) }
  }
  const puedeDictar = !!Reconocimiento()

  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/35" role="dialog" aria-modal="true" aria-label="Ollita, tu asistente IA" data-testid="ollita-chat">
      <button className="absolute inset-0" aria-label="Cerrar asistente" onClick={onClose} />
      <div className="rise relative mx-auto flex h-[88dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[30px] bg-crema shadow-2xl">
        <div className="hero-coral relative shrink-0 px-4 pb-3 pt-3 text-white">
          <div className="relative z-[1] flex items-center gap-3">
            <div className="grid h-[86px] w-[86px] shrink-0 place-items-center rounded-full bg-white/95 shadow-xl"><OllitaAnimada size={74} hablando={hablando} pensando={pensando} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#FFE07A]">Asistente IA · MAMAYS</p>
              <p className="font-serif text-[22px] font-extrabold leading-tight">Ollita</p>
              <p className="text-[12.5px] text-white/90">{pensando ? 'Pensando…' : hablando ? 'Hablando…' : escuchando ? 'Te escucho…' : 'Resuelvo tus dudas, mamita'}</p>
            </div>
            <button onClick={alternarVoz} aria-label={voz ? 'Silenciar la voz de Ollita' : 'Activar la voz de Ollita'} aria-pressed={voz} className="grid h-10 w-10 place-items-center rounded-full bg-white/20" data-testid="ollita-voz">{voz ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
            <button onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-white/20"><X size={18} /></button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {msgs.map((m, i) => m.rol === 'ollita' ? (
            <div key={i} className="flex items-end gap-2" data-testid="msg-ollita">
              <OllitaAnimada size={34} gorro={false} className="shrink-0" />
              <div className="max-w-[82%] rounded-[20px] rounded-bl-md bg-white px-3.5 py-2.5 text-[14.5px] leading-snug text-tinta shadow-sm">
                {m.texto}
                {m.ir && <button onClick={() => { onClose(); nav(m.ir!.ruta) }} className="mt-2 block rounded-full bg-guinda-50 px-3 py-1.5 text-[13px] font-bold text-guinda">{m.ir.texto} →</button>}
                <span className="mt-1 flex items-center gap-2 text-[10.5px] text-gris">
                  <button onClick={() => decir(m.texto)} className="font-bold text-guinda" aria-label="Escuchar esta respuesta">🔊 Escuchar</button>
                  {m.fuente && <span>{m.fuente === 'ia' ? '✨ Respondido con IA' : '📚 Guía MAMAYS'}</span>}
                </span>
              </div>
            </div>
          ) : (
            <div key={i} className="flex justify-end" data-testid="msg-mamita"><div className="max-w-[82%] rounded-[20px] rounded-br-md bg-guinda px-3.5 py-2.5 text-[14.5px] leading-snug text-white">{m.texto}</div></div>
          ))}
          {pensando && <div className="flex items-end gap-2"><OllitaAnimada size={34} gorro={false} pensando /><div className="rounded-[20px] bg-white px-4 py-3 shadow-sm"><span className="puntitos" aria-label="Ollita está pensando"><i /><i /><i /></span></div></div>}
          <div ref={fin} />
        </div>

        <div className="shrink-0 border-t border-borde bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">
          <div className="no-scrollbar -mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3" aria-label="Preguntas rápidas">
            {PREGUNTAS_RAPIDAS.map((q) => <button key={q} onClick={() => preguntar(q)} disabled={pensando} className="shrink-0 rounded-full border border-guinda/30 bg-guinda-50 px-3 py-1.5 text-[12.5px] font-bold text-guinda">{q}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); preguntar(texto) }} className="flex items-center gap-2">
            {puedeDictar && <button type="button" onClick={dictar} aria-label={escuchando ? 'Dejar de escuchar' : 'Preguntar con la voz'} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${escuchando ? 'animate-pulse bg-guinda text-white' : 'bg-guinda-50 text-guinda'}`}>{escuchando ? <MicOff size={19} /> : <Mic size={19} />}</button>}
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta, mamita…" className="field-input !rounded-full flex-1" aria-label="Tu pregunta para Ollita" data-testid="ollita-input" maxLength={400} />
            <button type="submit" disabled={!texto.trim() || pensando} aria-label="Enviar pregunta" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-guinda text-white disabled:opacity-40" data-testid="ollita-enviar"><Send size={18} /></button>
          </form>
        </div>
      </div>
    </div>
  )
}
