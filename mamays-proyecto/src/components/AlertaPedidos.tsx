/* =====================================================================
   v7.0 · ALERTA DE LAS 11:30 a. m.: dentro de la app, la mamita, el
   comensal (y el supervisor) ven un aviso para revisar sus pedidos.
   Una vez por día. Al aparecer el celular VIBRA y una voz lee el aviso.
   En el APK además llega como notificación del celular (con vibración).
   ===================================================================== */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BellRing, Volume2 } from 'lucide-react'
import { useAuth } from '../context/AppContext'
import { api } from '../data'
import { HORA_ALERTA_PEDIDOS } from '../lib/constants'
import { escucharToquesNotificacion, programarAlertaRevision } from '../lib/notificaciones'
import { OllitaCarita } from './OllitaAsistente'
import { avisarConVozYVibracion, callar, hablarTexto } from '../lib/vozVibracion'

/** minutos desde las 0:00 en Perú y el día (AAAA-MM-DD) */
function ahoraLima() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date())
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '0'
  return { min: Number(v('hour')) % 24 * 60 + Number(v('minute')), dia: `${v('year')}-${v('month')}-${v('day')}` }
}
const PENDIENTES = ['enviado', 'aceptado', 'preparando', 'listo']

export function AlertaRevisarPedidos() {
  const { profile } = useAuth()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const rol = profile?.role
  const activo = rol === 'admin' || (rol === 'mamita' && profile?.estado_cuenta === 'activa') || (rol === 'comensal' && profile?.estado_cuenta !== 'suspendida')
  const [hablando, setHablando] = useState(false)
  const yaAviso = useRef(false)
  const cancelarVoz = useRef<(() => void) | null>(null)
  const [mostrar, setMostrar] = useState(false)
  const [n, setN] = useState<number | null>(null)
  const clave = (dia: string) => `mamays-alerta-1130-${profile?.id}-${dia}`

  useEffect(() => { escucharToquesNotificacion() }, [])
  useEffect(() => { if (activo && rol) programarAlertaRevision(rol) }, [activo, rol])
  useEffect(() => {
    if (!activo) return
    const revisar = () => {
      const { min, dia } = ahoraLima()
      let visto = false
      try {
        visto = localStorage.getItem(clave(dia)) === '1'
        // en pruebas automáticas (navegador controlado) solo aparece si la prueba lo pide
        if (navigator.webdriver && localStorage.getItem('mamays-alerta-pruebas') !== '1') visto = true
      } catch { /* */ }
      if (min >= HORA_ALERTA_PEDIDOS.h * 60 + HORA_ALERTA_PEDIDOS.m && !visto) setMostrar(true)
    }
    revisar()
    const t = setInterval(revisar, 20_000)
    return () => clearInterval(t)
  }, [activo, profile?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // al aparecer: cuenta los pedidos pendientes, vibra el celular y lo lee en voz alta (una vez)
  useEffect(() => {
    if (!mostrar || !rol) return
    let vivo = true
    const pendientes = rol === 'admin' ? Promise.resolve(null) : api.listMyOrders().then((os) => os.filter((o) => PENDIENTES.includes(o.status)).length).catch(() => null)
    pendientes.then((k) => {
      if (!vivo) return
      setN(k)
      if (yaAviso.current) return
      yaAviso.current = true
      // automático: vibra y la voz lee el aviso (en la web, si el navegador aún no lo permite, en el primer toque)
      setTimeout(() => { if (vivo) cancelarVoz.current = avisarConVozYVibracion(textoVoz(k), { onHablando: setHablando }) }, 500)
    })
    return () => { vivo = false }
  }, [mostrar, rol]) // eslint-disable-line react-hooks/exhaustive-deps

  const nombre = (profile?.full_name ?? '').split(/\s+/)[0] ?? ''
  const textoVoz = (k: number | null) => {
    const hola = rol === 'mamita' ? `Hola, mamita ${nombre}.` : rol === 'comensal' ? `Hola, ${nombre}.` : 'Hola.'
    const pedidos = k == null ? '' : k === 0 ? (rol === 'comensal' ? ' Aún estás a tiempo de pedir tu almuerzo casero.' : ' Por ahora no tienes pedidos pendientes.') : ` Tienes ${k === 1 ? 'un pedido' : `${k} pedidos`} ${rol === 'comensal' ? 'en curso' : 'pendientes'}.`
    return `${hola} Son las once y media de la mañana. ¡Revisa tus pedidos en MAMAYS!${pedidos}`
  }
  async function leer(k: number | null = n) {
    setHablando(true)
    await hablarTexto(textoVoz(k))
    setHablando(false)
  }

  if (!mostrar || !activo || /\/(bienvenida|registro|estado)\b/.test(pathname)) return null
  const cerrar = () => { cancelarVoz.current?.(); callar(); try { localStorage.setItem(clave(ahoraLima().dia), '1') } catch { /* */ } setMostrar(false) }
  const destino = rol === 'admin' ? '/admin?s=pedidos' : rol === 'mamita' ? '/mamita/pedidos' : n === 0 ? '/comensal' : '/comensal/pedidos'
  const ir = () => { cerrar(); nav(destino) }
  return (
    <div className="fixed inset-0 z-[92] grid place-items-center bg-black/55 px-5" role="alertdialog" aria-modal="true" aria-labelledby="alerta-1130-t" data-testid="alerta-1130">
      <div className="rise w-full max-w-[360px] overflow-hidden rounded-[30px] bg-white text-center shadow-2xl">
        <div className="hero-coral relative px-6 pb-5 pt-6 text-white">
          <div className="relative z-[1] mx-auto grid h-24 w-24 place-items-center rounded-full bg-white shadow-xl">
            <OllitaCarita className="ollita-asistente h-20 w-20" />
            <span className="campana absolute -right-1 -top-1 grid h-10 w-10 place-items-center rounded-full bg-[#FFE07A] text-guinda ring-4 ring-white"><BellRing size={20} /></span>
          </div>
          <p className="relative z-[1] mt-3 text-[13px] font-extrabold uppercase tracking-[0.16em] text-[#FFE07A]">Son las {HORA_ALERTA_PEDIDOS.texto}</p>
        </div>
        <div className="px-6 pb-6 pt-4">
          <h2 id="alerta-1130-t" className="font-serif text-[25px] font-extrabold leading-tight text-tinta">¡Revisa tus pedidos!</h2>
          <p className="mt-1 text-[14.5px] text-cafe">
            {rol === 'admin' ? 'Revisa los pedidos del día y los pagos por verificar.'
              : rol === 'comensal' ? (n == null || n === 0 ? 'Aún estás a tiempo: pide tu almuerzo casero de hoy 🍲' : <>Tienes <b className="text-guinda">{n} {n === 1 ? 'pedido en curso' : 'pedidos en curso'}</b>. Mira cómo va tu almuerzo.</>)
              : n == null ? 'Mira los pedidos nuevos, acéptalos y prepara tus platitos a tiempo.'
              : n === 0 ? 'Por ahora no tienes pedidos pendientes. Revisa que tus platitos tengan stock 🍲'
              : <>Tienes <b className="text-guinda">{n} {n === 1 ? 'pedido pendiente' : 'pedidos pendientes'}</b>. Acéptalos y prepáralos a tiempo.</>}
          </p>
          <button onClick={ir} className="mt-4 w-full rounded-full bg-guinda py-3.5 text-[16px] font-extrabold text-white shadow-[0_10px_20px_-10px_rgb(216_0_98/0.9)]" data-testid="alerta-ver-pedidos">{rol === 'comensal' && n === 0 ? 'Ver el menú de hoy' : 'Ver mis pedidos'}</button>
          <button type="button" onClick={() => leer()} disabled={hablando} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-guinda-50 px-4 py-2 text-[13.5px] font-bold text-guinda" data-testid="alerta-escuchar">
            <Volume2 size={16} className={hablando ? 'animate-pulse' : ''} /> {hablando ? 'Hablando…' : 'Escuchar el aviso'}
          </button>
          <button onClick={cerrar} className="mt-1 w-full py-2 text-[14px] font-bold text-gris">Más tarde</button>
        </div>
      </div>
    </div>
  )
}
