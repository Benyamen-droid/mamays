/* =====================================================================
   v7.2 · ALERTA DE LAS 11:30 a. m. — SOLO a la hora exacta (11:30:00 a 11:31:59, hora de Perú),
   SOLO para mamitas y comensales (nunca a la administradora ni al repartidor).
   Al aparecer, el celular vibra y la voz lee el aviso SOLA, sin tocar nada.
   A la mamita le deja decidir: «Seguir recibiendo pedidos» o «Cerrar mis pedidos de hoy».
   Si la app está cerrada, a las 11:30 llega como notificación del celular.
   ===================================================================== */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BellRing, Volume2 } from 'lucide-react'
import { useAuth, useToast } from '../context/AppContext'
import { api, mensajeError } from '../data'
import { HORA_ALERTA_PEDIDOS } from '../lib/constants'
import { cancelarAlertaRevision, escucharToquesNotificacion, programarAlertaRevision } from '../lib/notificaciones'
import { OllitaCarita } from './OllitaAsistente'
import { avisarConVozYVibracion, callar, hablarTexto } from '../lib/vozVibracion'

/** segundos desde las 0:00 en Perú y el día (AAAA-MM-DD) */
function ahoraLima() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date())
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '0'
  return { seg: (Number(v('hour')) % 24) * 3600 + Number(v('minute')) * 60 + Number(v('second')), dia: `${v('year')}-${v('month')}-${v('day')}` }
}
/** la alerta solo puede aparecer dentro de estos 2 minutos: 11:30:00 – 11:31:59 */
export const VENTANA_ALERTA_SEG = 120
export function enVentanaAlerta() {
  const ini = (HORA_ALERTA_PEDIDOS.h * 60 + HORA_ALERTA_PEDIDOS.m) * 60
  const { seg } = ahoraLima()
  return seg >= ini && seg < ini + VENTANA_ALERTA_SEG
}
const PENDIENTES = ['enviado', 'aceptado', 'preparando', 'listo']

export function AlertaRevisarPedidos() {
  const { profile, refresh } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const rol = profile?.role
  // SOLO mamitas activas y comensales: ni la administradora ni el repartidor reciben esta alerta
  const activo = (rol === 'mamita' && profile?.estado_cuenta === 'activa') || (rol === 'comensal' && profile?.estado_cuenta !== 'suspendida')
  const [hablando, setHablando] = useState(false)
  const yaAviso = useRef(false)
  const cancelarVoz = useRef<(() => void) | null>(null)
  const [mostrar, setMostrar] = useState(false)
  const [n, setN] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const clave = (dia: string) => `mamays-alerta-1130-${profile?.id}-${dia}`

  useEffect(() => { escucharToquesNotificacion() }, [])
  useEffect(() => { if (activo && (rol === 'mamita' || rol === 'comensal')) programarAlertaRevision(rol); else if (rol) cancelarAlertaRevision() }, [activo, rol])
  useEffect(() => {
    if (!activo) return
    const revisar = () => {
      if (!enVentanaAlerta()) return
      const { dia } = ahoraLima()
      try {
        if (localStorage.getItem(clave(dia)) === '1') return
        // en pruebas automáticas (navegador controlado) solo aparece si la prueba lo pide
        if (navigator.webdriver && localStorage.getItem('mamays-alerta-pruebas') !== '1') return
        localStorage.setItem(clave(dia), '1') // una sola vez al día
      } catch { /* */ }
      setMostrar(true)
    }
    revisar()
    const t = setInterval(revisar, 2_000) // revisa cada 2 s para salir a las 11:30 en punto
    return () => clearInterval(t)
  }, [activo, profile?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // al aparecer: cuenta los pedidos pendientes, vibra y la voz lo lee SOLA (una vez)
  useEffect(() => {
    if (!mostrar || !rol) return
    let vivo = true
    api.listMyOrders().then((os) => os.filter((o) => PENDIENTES.includes(o.status)).length).catch(() => null).then((k) => {
      if (!vivo) return
      setN(k)
      if (yaAviso.current) return
      yaAviso.current = true
      cancelarVoz.current = avisarConVozYVibracion(textoVoz(k), { onHablando: setHablando })
    })
    return () => { vivo = false }
  }, [mostrar, rol]) // eslint-disable-line react-hooks/exhaustive-deps

  const nombre = (profile?.full_name ?? '').split(/\s+/)[0] ?? ''
  const textoVoz = (k: number | null) => {
    const hola = rol === 'mamita' ? `Hola, mamita ${nombre}.` : `Hola, ${nombre}.`
    const pedidos = k == null ? '' : k === 0 ? (rol === 'comensal' ? ' Aún estás a tiempo de pedir tu almuerzo casero.' : ' Por ahora no tienes pedidos pendientes.') : ` Tienes ${k === 1 ? 'un pedido' : `${k} pedidos`} ${rol === 'comensal' ? 'en curso' : 'pendientes'}.`
    const fin = rol === 'mamita' ? ' Decide si sigues recibiendo pedidos o cierras por hoy.' : ' Los pedidos siguen abiertos.'
    return `${hola} Son las once y media de la mañana. ¡Revisa tus pedidos en MAMAYS!${pedidos}${fin}`
  }
  async function leer(k: number | null = n) { setHablando(true); await hablarTexto(textoVoz(k)); setHablando(false) }

  if (!mostrar || !activo || /\/(bienvenida|registro|estado)\b/.test(pathname)) return null
  const cerrar = () => { cancelarVoz.current?.(); callar(); setMostrar(false) }
  const destino = rol === 'mamita' ? '/mamita/pedidos' : n === 0 ? '/comensal' : '/comensal/pedidos'
  const ir = () => { cerrar(); nav(destino) }
  async function decidir(cerrarHoy: boolean) {
    setBusy(true)
    try {
      await api.mamitaCerrarPedidos(cerrarHoy); await refresh?.()
      toast(cerrarHoy ? '🔴 Cerraste tus pedidos de hoy. Mañana se abren solos.' : '🟢 Sigues recibiendo pedidos')
      cerrar(); nav('/mamita/pedidos')
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[92] grid place-items-center bg-black/55 px-5" role="alertdialog" aria-modal="true" aria-labelledby="alerta-1130-t" data-testid="alerta-1130">
      <div className="rise w-full max-w-[360px] overflow-hidden rounded-[30px] bg-white text-center shadow-2xl">
        <div className="hero-coral relative px-6 pb-5 pt-6 text-white">
          <div className="relative z-[1] mx-auto grid h-24 w-24 place-items-center rounded-full bg-white shadow-xl">
            <OllitaCarita className="ollita-asistente h-20 w-20" />
            <span className="campana absolute -right-1 -top-1 grid h-10 w-10 place-items-center rounded-full bg-[#FFE07A] text-guinda ring-4 ring-white"><BellRing size={20} /></span>
          </div>
          <p className="relative z-[1] mt-3 text-[13px] font-extrabold uppercase tracking-[0.16em] text-[#FFE07A]" data-testid="alerta-origen">Son las {HORA_ALERTA_PEDIDOS.texto}</p>
        </div>
        <div className="px-6 pb-6 pt-4">
          <h2 id="alerta-1130-t" className="font-serif text-[25px] font-extrabold leading-tight text-tinta">¡Revisa tus pedidos!</h2>
          <p className="mt-1 text-[14.5px] text-cafe">
            {rol === 'comensal' ? (n == null || n === 0 ? 'Aún estás a tiempo: pide tu almuerzo casero de hoy 🍲' : <>Tienes <b className="text-guinda">{n} {n === 1 ? 'pedido en curso' : 'pedidos en curso'}</b>. Mira cómo va tu almuerzo.</>)
              : n == null ? 'Mira los pedidos nuevos, acéptalos y prepara tus platitos a tiempo.'
              : n === 0 ? 'Por ahora no tienes pedidos pendientes.'
              : <>Tienes <b className="text-guinda">{n} {n === 1 ? 'pedido pendiente' : 'pedidos pendientes'}</b>. Acéptalos y prepáralos a tiempo.</>}
          </p>
          {rol === 'mamita' ? (
            <div className="mt-4 space-y-2" data-testid="alerta-decision-mamita">
              <p className="text-[14px] font-extrabold text-tinta">¿Sigues recibiendo pedidos hoy?</p>
              <button disabled={busy} onClick={() => decidir(false)} className="w-full rounded-full bg-[#1D9A5B] py-3.5 text-[16px] font-extrabold text-white" data-testid="alerta-seguir-recibiendo">🟢 Seguir recibiendo pedidos</button>
              <button disabled={busy} onClick={() => decidir(true)} className="w-full rounded-full border-2 border-[#C8352E] bg-white py-3 text-[15.5px] font-extrabold text-[#C8352E]" data-testid="alerta-cerrar-hoy">🔴 Cerrar mis pedidos de hoy</button>
            </div>
          ) : (
            <>
              <p className="mt-2 inline-flex rounded-full bg-[#E6F7EE] px-3 py-1 text-[12.5px] font-extrabold text-[#1d6b41]" data-testid="alerta-pedidos-abiertos">🟢 Los pedidos siguen abiertos</p>
              <button onClick={ir} className="mt-4 w-full rounded-full bg-guinda py-3.5 text-[16px] font-extrabold text-white shadow-[0_10px_20px_-10px_rgb(216_0_98/0.9)]" data-testid="alerta-ver-pedidos">{n === 0 ? 'Ver el menú de hoy' : 'Ver mis pedidos'}</button>
            </>
          )}
          <button type="button" onClick={() => leer()} disabled={hablando} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-guinda-50 px-4 py-2 text-[13.5px] font-bold text-guinda" data-testid="alerta-escuchar">
            <Volume2 size={16} className={hablando ? 'animate-pulse' : ''} /> {hablando ? 'Hablando…' : 'Escuchar otra vez'}
          </button>
          <button onClick={rol === 'mamita' ? ir : cerrar} className="mt-1 w-full py-2 text-[14px] font-bold text-gris">{rol === 'mamita' ? 'Ver mis pedidos' : 'Cerrar'}</button>
        </div>
      </div>
    </div>
  )
}
