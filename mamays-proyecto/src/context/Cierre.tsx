import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Clock, Lock, X } from 'lucide-react'
import { api } from '../data'
import type { CierreModo, DishView } from '../lib/types'
import { MamaysIcon } from '../components/Brand'
import { DishPhoto } from '../components/ui'
import { Aji, Cubiertos } from '../components/Decor'
import { OllaCriolla } from '../components/Cocina'

/**
 * Cierre de pedidos (por defecto 10:00 a. m., hora de Perú UTC−5). Lo configura el administrador:
 * automático / siempre abierto / cerrado. La HORA la da el SERVIDOR: guardamos la diferencia con el
 * reloj del celular, así cambiar la hora del teléfono no sirve. Igual, quien decide al confirmar es el servidor.
 */
const horaTxt = (h: string) => { const [hh, mm] = h.split(':').map(Number); return `${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, '0')} ${hh >= 12 ? 'p. m.' : 'a. m.'}` }
export const mensajeCerrado = (hora = '10:00') => `Pedidos cerrados. Vuelve mañana antes de las ${horaTxt(hora)}`
const segPeru = (ms: number) => { const d = new Date(ms - 5 * 3600_000); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() }

interface CierreCtx { abierto: boolean; minutosRestantes: number; modo: CierreModo; horaCierre: string; refrescar: () => void; listo: boolean; offset: number }
const Ctx = createContext<CierreCtx>({ abierto: true, minutosRestantes: 999, modo: 'automatico', horaCierre: '10:00', refrescar: () => {}, listo: false, offset: 0 })
export const useCierre = () => useContext(Ctx)

export function CierreProvider({ children }: { children: ReactNode }) {
  const [offset, setOffset] = useState(0)           // hora del servidor − hora del celular (ms)
  const [cfg, setCfg] = useState<{ modo: CierreModo; hora: string; abiertoServidor: boolean } | null>(null)
  const [, setTick] = useState(0)
  const offsetRef = useRef(0)
  offsetRef.current = offset
  const refrescar = useCallback(() => {
    const t0 = Date.now()
    api.estadoPedidos().then((e) => {
      const t1 = Date.now()
      setOffset(new Date(e.ahora).getTime() - (t0 + t1) / 2)
      setCfg({ modo: e.modo, hora: e.hora_cierre, abiertoServidor: e.abierto })
    }).catch(() => { /* sin conexión: el servidor igual valida al confirmar */ })
  }, [])
  // Cada segundo: el botón de pago se desactiva justo a las 10:00:00 (hora del servidor)
  const ultimo = useRef<string>('')
  useEffect(() => {
    refrescar()
    const r = setInterval(refrescar, 60_000)
    const t = setInterval(() => {
      const k = String(segPeru(Date.now() + offsetRef.current))
      if (k !== ultimo.current) { ultimo.current = k; setTick((x) => x + 1) }
    }, 1000)
    const vis = () => { if (document.visibilityState === 'visible') refrescar() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(r); clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [refrescar])

  const modo = cfg?.modo ?? 'automatico'
  const hora = (cfg?.hora ?? '10:00').slice(0, 5)
  const [hh, mm] = hora.split(':').map(Number)
  const limite = hh * 3600 + mm * 60
  const s = segPeru(Date.now() + offset)
  const abierto = modo === 'abierto' ? true : modo === 'cerrado' ? false : s < limite
  const minutosRestantes = modo === 'automatico' ? Math.max(0, Math.ceil((limite - s) / 60)) : 999
  const listo = cfg != null
  const value = useMemo(() => ({ abierto, minutosRestantes, modo, horaCierre: hora, refrescar, listo, offset }), [abierto, minutosRestantes, modo, hora, refrescar, listo, offset])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Banner del horario de pedidos (menú, carrito y pago) */
export function CierreBanner({ className = '', siempre = false }: { className?: string; siempre?: boolean }) {
  const { abierto, minutosRestantes, modo, horaCierre } = useCierre()
  if (modo === 'abierto') return null
  if (!abierto) {
    return (
      <div role="alert" data-testid="pedidos-cerrados" className={`flex items-start gap-3 rounded-2xl border border-[#f0b4b4] bg-[#fde8e8] p-3.5 text-[#8f1f1f] ${className}`}>
        <Lock size={20} className="mt-0.5 shrink-0" />
        <div className="text-sm"><b className="block">{mensajeCerrado(horaCierre)}</b>
          <span className="text-[12.5px]">Puedes mirar el menú. Los pedidos para el almuerzo se reciben hasta las {horaTxt(horaCierre)} (hora de Perú).</span></div>
      </div>
    )
  }
  if (minutosRestantes > 90 && !siempre) return null
  const h = Math.floor(minutosRestantes / 60), m = minutosRestantes % 60
  return (
    <div data-testid="pedidos-abiertos" className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] ${minutosRestantes <= 30 ? 'bg-[#fff4ea] text-[#9a4b0f]' : 'bg-crema-200 text-cafe'} ${className}`}>
      <Clock size={17} className="shrink-0" />
      <span>Pide antes de las <b>{horaTxt(horaCierre)}</b> · {minutosRestantes <= 90 ? <>quedan <b>{h ? `${h} h ${m} min` : `${m} min`}</b></> : 'pedidos abiertos'}</span>
    </div>
  )
}

/** Aviso con forma de NOTIFICACIÓN DEL CELULAR que baja desde arriba de la pantalla */
export function NotiCelular({ titulo, texto, onClose, onOpen, testid, icono, fondo }: { titulo: string; texto: string; onClose: () => void; onOpen?: () => void; testid?: string; icono?: ReactNode; fondo?: string }) {
  useEffect(() => { const t = setTimeout(onClose, 8000); return () => clearTimeout(t) }, [onClose])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[95] mx-auto max-w-[480px] px-2.5 pt-[max(8px,env(safe-area-inset-top))]">
      <div role="status" aria-live="assertive" data-testid={testid}
        className="noti-baja pointer-events-auto flex w-full items-center gap-3 rounded-[24px] bg-white/97 p-3 text-left shadow-[0_14px_34px_-8px_rgb(40_10_10/0.5)] ring-1 ring-black/5 backdrop-blur">
        <button onClick={() => { onOpen?.(); onClose() }} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          {icono ? <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px]" style={{ background: fondo ?? '#FFF1EC' }}>{icono}</span>
            : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-coral"><MamaysIcon className="h-6 w-6" /></span>}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[11.5px] text-gris"><span className="grid h-4 w-4 place-items-center rounded-[5px] bg-coral"><MamaysIcon className="h-2.5 w-2.5" /></span><b className="text-tinta">MAMAYS</b> · ahora</span>
            <b className="block text-[15px] leading-tight text-tinta">{titulo}</b>
            <span className="line-clamp-2 block text-[13px] leading-snug text-cafe">{texto}</span>
          </span>
        </button>
        <button onClick={onClose} aria-label="Cerrar aviso" className="self-start p-1 text-gris"><X size={16} /></button>
      </div>
    </div>
  )
}

/** Notificaciones dentro de la app (y en el APK también las del sistema, ver lib/notificaciones) */
export function NotisCierre() {
  const { abierto, modo, horaCierre, minutosRestantes, listo } = useCierre()
  const ses = (k: string) => { try { return sessionStorage.getItem(k) === '1' } catch { return false } }
  const marca = (k: string) => { try { sessionStorage.setItem(k, '1') } catch { /* */ } }
  const [cerrada, setCerrada] = useState(() => ses('mamays-noti-cierre'))
  const [porCerrar, setPorCerrar] = useState(() => ses('mamays-noti-30'))
  const cerrarA = useCallback(() => { marca('mamays-noti-cierre'); setCerrada(true) }, [])
  const cerrarB = useCallback(() => { marca('mamays-noti-30'); setPorCerrar(true) }, [])
  if (!listo || modo === 'abierto') return null
  if (!abierto && !cerrada) return <NotiCelular testid="noti-cierre" titulo="🔒 Pedidos cerrados" texto={`${mensajeCerrado(horaCierre)} 🍲`} onClose={cerrarA} />
  if (abierto && modo === 'automatico' && minutosRestantes <= 30 && !porCerrar)
    return <NotiCelular testid="noti-30" titulo={`⏰ ¡${minutosRestantes === 1 ? 'Queda 1 minuto' : `Quedan ${minutosRestantes} minutos`} para pedir!`} texto={`Los pedidos del almuerzo cierran a las ${horaTxt(horaCierre)} (hora de Perú).`} onClose={cerrarB} />
  return null
}

/** Aviso al entrar después de la hora de cierre (una vez por apertura). Antes de la hora no aparece. */
export function AvisoCierre() {
  const { abierto, modo, horaCierre } = useCierre()
  const [visto, setVisto] = useState(() => { try { return sessionStorage.getItem('mamays-aviso-cierre') === '1' } catch { return false } })
  const [platos, setPlatos] = useState<DishView[]>([])
  const mostrar = !abierto && !visto && modo !== 'abierto'
  useEffect(() => { if (mostrar) api.listDishes().then((d) => setPlatos(d.filter((x) => x.photos[0]).slice(0, 3))).catch(() => {}) }, [mostrar])
  if (!mostrar) return null
  const cerrar = () => { try { sessionStorage.setItem('mamays-aviso-cierre', '1') } catch { /* */ } setVisto(true) }
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/55 px-5" role="alertdialog" aria-modal="true" aria-labelledby="aviso-cierre-titulo" data-testid="aviso-cierre">
      <div className="rise w-full max-w-[370px] overflow-hidden rounded-[30px] bg-white text-center shadow-2xl">
        <div className="relative bg-gradient-to-b from-coral to-guinda-700 pb-3 pt-0 text-white">
          <div className="aguayo h-3 w-full" aria-hidden />
          <Cubiertos size={40} className="flotar absolute left-3 top-6" style={{ ['--r' as string]: '-14deg' }} />
          <Aji size={36} className="flotar absolute right-4 top-7" style={{ ['--r' as string]: '20deg', animationDelay: '.6s' }} />
          <div className="relative mx-auto mt-3 w-36">
            <OllaCriolla apagada />
            {/* letrero de madera colgando de la olla */}
            <div className="letrero absolute left-1/2 top-[38%] -ml-[46px] w-[92px]" aria-hidden>
              <svg viewBox="0 0 92 46" className="w-full"><path d="M30 2 L46 14 L62 2" fill="none" stroke="#5B3A22" strokeWidth="2" />
                <rect x="4" y="13" width="84" height="30" rx="6" fill="#B9773F" stroke="#7A4A22" strokeWidth="2.5" />
                <text x="46" y="34" textAnchor="middle" fontFamily="Baloo 2, sans-serif" fontWeight="800" fontSize="17" fill="#fff">CERRADO</text></svg>
            </div>
            <span className="absolute -right-6 bottom-2 grid h-14 w-14 place-items-center rounded-full border-4 border-white bg-[#FFF4D6] text-[13px] font-extrabold leading-none text-cafe shadow-lg">
              <span><Clock size={15} className="mx-auto mb-0.5 text-guinda" />{horaCierre}</span>
            </span>
          </div>
        </div>
        <div className="px-6 pb-6 pt-4">
          <h2 id="aviso-cierre-titulo" className="font-serif text-[26px] font-extrabold leading-tight text-tinta">¡Ya apagamos el fogón!</h2>
          <p className="mt-1 text-[15.5px] font-bold text-guinda">{mensajeCerrado(horaCierre)}</p>
          <p className="mt-1 text-[13px] text-gris">Los pedidos del almuerzo se reciben hasta las {horaTxt(horaCierre)} (hora de Perú). Puedes mirar el menú y elegir tus favoritos para mañana.</p>
          {platos.length > 0 && (
            <div className="mt-4 flex items-end justify-center gap-2" aria-hidden>
              {platos.map((d, i) => (
                <div key={d.id} className="plato" style={{ width: i === 1 ? 74 : 58, height: i === 1 ? 74 : 58 }}>
                  <DishPhoto src={d.photos[0]} alt="" className="h-full w-full rounded-full object-cover" />
                </div>
              ))}
            </div>
          )}
          <button onClick={cerrar} className="mt-5 w-full rounded-2xl bg-guinda py-3.5 font-bold text-white shadow-[0_8px_20px_-8px_rgb(211_52_52/0.7)]">Entendido, ver el menú</button>
        </div>
      </div>
    </div>
  )
}
