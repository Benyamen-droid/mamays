/* =====================================================================
   v7.0 · ROL REPARTIDOR ALIADO — pensado para el celular y para usar con una mano.
   Menú inferior de 4 pestañas (solo este rol las ve): Pedidos · En ruta · Historial · Mi cuenta.
   Fucsia MAMAYS (#D80062) con blanco y gris suave; botones grandes con ícono y una palabra.
   ===================================================================== */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { CarruselTikTok, type TarjetaTikTok } from '../../components/CarruselTikTok'
import { AlertTriangle, Bike, CheckCircle2, ChevronRight, Clock, Eye, EyeOff, LogOut, MapPin, Navigation, Package, PackageCheck, Phone, RefreshCw, User, XCircle } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { Button, Field, Loading, Logo, Sheet } from '../../components/ui'
import { AvanceRuta, RutaReparto, enlaceMaps, fmtKm, resumenRuta } from '../../components/RutaReparto'
import { ALIADOS, ZONAS as ZONAS_DELIVERY, aliadoPorId, zonaPorId } from '../../lib/delivery'
import { correoDeCelular, soles } from '../../lib/format'
import { getMyLocation, type LatLng } from '../../lib/route'
import { vibrar } from '../../lib/vozVibracion'
import type { EntregaHist, MiRuta, MotivoReporte, PedidoListo, ResumenRepartidor } from '../../lib/types'

/** Números con los que entran los repartidores: uno por servicio aliado */
const NUMEROS_SERVICIO = ['924666206', '994323818']
const aliadoDeNumero = (cel: string) => ({ '924666206': 'nodo', '994323818': 'deliboy' } as Record<string, string>)[cel.replace(/\D/g, '').slice(-9)] ?? ''

const TRAMO_TXT: Record<number, string> = { 1: 'Tramo 1 · hasta 2 km', 2: 'Tramo 2 · de 2 a 4 km', 3: 'Tramo 3 · más de 4 km', 4: 'Muy alejada' }
const tramoTxt = (t: number | null) => (t ? TRAMO_TXT[t] ?? `Tramo ${t}` : 'Tramo —')
const zonaTxt = (z: string) => zonaPorId(z)?.nombre ?? (z || '—')
const hora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }) : '—')
const pt = (lat: number | null | undefined, lng: number | null | undefined): LatLng | null => (lat != null && lng != null ? { lat, lng } : null)

/** Ubicación del celular (pide permiso). Si no se puede, sigue sin ubicación. */
async function ubicacionDelCelular(): Promise<LatLng | null> {
  try { return await getMyLocation() } catch { return null }
}

/* ------------------------------ estructura ------------------------------ */
function TabRep({ to, icon, label, testid }: { to: string; icon: ReactNode; label: string; testid: string }) {
  return (
    <NavLink to={to} end className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 rounded-[18px] py-2 text-[13px] font-extrabold transition ${isActive ? 'bg-guinda text-white shadow-[0_8px_18px_-8px_rgb(216_0_98/0.8)]' : 'text-[#7A6F72]'}`} data-testid={testid}>
      <span className="grid h-7 place-items-center">{icon}</span>{label}
    </NavLink>
  )
}

export function RepartidorShell({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) {
  const { profile } = useAuth()
  const al = aliadoPorId(profile?.aliado ?? '')
  return (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-[#F6F3F4] pb-[110px]" data-testid="app-repartidor">
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-white px-4 pb-3 pt-3 shadow-[0_6px_18px_-14px_rgb(0_0_0/0.4)] safe-top">
        <Logo small />
        <span className="ml-auto flex items-center gap-2 rounded-full bg-guinda-50 py-1 pl-1 pr-3 text-[13px] font-extrabold text-guinda">
          {al && <img src={al.logo} alt="" className="h-7 w-7 rounded-full bg-white object-contain" />}{al?.nombre ?? 'Repartidor'}
        </span>
      </header>
      <div className="flex items-center justify-between px-4 pt-4">
        <h1 className="font-serif text-[27px] font-extrabold leading-tight text-tinta">{titulo}</h1>
        {accion}
      </div>
      <main className="px-4 pt-3">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-[480px] gap-1.5 rounded-t-[24px] bg-white px-2.5 pb-3 pt-2.5 shadow-[0_-8px_24px_-12px_rgb(70_25_25/0.35)] safe-bottom" aria-label="Menú del repartidor">
        <TabRep to="/repartidor" icon={<Package size={26} />} label="Pedidos" testid="tab-pedidos" />
        <TabRep to="/repartidor/ruta" icon={<Bike size={26} />} label="En ruta" testid="tab-ruta" />
        <TabRep to="/repartidor/historial" icon={<Clock size={26} />} label="Historial" testid="tab-historial" />
        <TabRep to="/repartidor/cuenta" icon={<User size={26} />} label="Mi cuenta" testid="tab-cuenta" />
      </nav>
    </div>
  )
}

function BotonGrande({ icon, children, onClick, disabled, loading, tono = 'fucsia', testid }: { icon: ReactNode; children: ReactNode; onClick?: () => void; disabled?: boolean; loading?: boolean; tono?: 'fucsia' | 'verde' | 'suave'; testid?: string }) {
  const c = tono === 'verde' ? 'bg-[#1F9A4E] text-white shadow-[0_10px_22px_-10px_rgb(31_154_78/0.8)]' : tono === 'suave' ? 'bg-white text-guinda border-2 border-guinda/30' : 'bg-guinda text-white shadow-[0_10px_22px_-10px_rgb(216_0_98/0.8)]'
  return (
    <button type="button" onClick={onClick} disabled={disabled || loading} data-testid={testid}
      className={`flex min-h-[68px] w-full items-center justify-center gap-3 rounded-[22px] px-4 text-[21px] font-extrabold transition active:scale-[.98] disabled:cursor-not-allowed disabled:bg-[#E3DCDE] disabled:text-[#A79DA0] disabled:shadow-none ${c}`}>
      {loading ? <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-current border-t-transparent" /> : icon}{children}
    </button>
  )
}

function Dato({ k, v }: { k: string; v: ReactNode }) {
  return <div className="rounded-[16px] bg-[#F6F3F4] px-3 py-2"><div className="text-[11.5px] font-bold uppercase tracking-wide text-gris">{k}</div><div className="text-[16px] font-extrabold leading-tight text-tinta">{v}</div></div>
}

/* ------------------------------ PESTAÑA 1 · PEDIDOS ------------------------------ */
export function PedidosRepartidor() {
  const { toast } = useToast()
  const nav = useNavigate()
  const [lista, setLista] = useState<PedidoListo[] | null>(null)
  const [verRuta, setVerRuta] = useState<string | null>(null)
  const [tomando, setTomando] = useState('')
  const listos = useRef(0)
  const cargar = useCallback(() => api.repartidorListos().then((l) => {
    const n = l.filter((x) => x.puede_tomar).length
    if (n > listos.current) vibrar([250, 120, 250])
    listos.current = n
    setLista(l)
  }).catch((e) => { toast(mensajeError(e), 'error'); setLista([]) }), [toast])
  useEffect(() => { cargar(); const t = setInterval(cargar, 8000); return () => clearInterval(t) }, [cargar])

  async function tomar(p: PedidoListo) {
    setTomando(p.id)
    try { await api.repartidorTomar(p.id); vibrar([120]); toast('¡Pedido tomado! Ve por él 🛵'); nav('/repartidor/ruta') }
    catch (e) { toast(mensajeError(e), 'error'); cargar() } finally { setTomando('') }
  }

  return (
    <RepartidorShell titulo="Pedidos" accion={<button onClick={cargar} aria-label="Actualizar" className="grid h-11 w-11 place-items-center rounded-full bg-white text-guinda shadow"><RefreshCw size={20} /></button>}>
      {!lista ? <Loading /> : lista.length === 0 ? (
        <div className="mt-8 rounded-[26px] bg-white p-6 text-center" data-testid="sin-pedidos">
          <Package size={46} className="mx-auto text-guinda/40" />
          <p className="mt-3 text-[19px] font-extrabold text-tinta">Sin pedidos por ahora</p>
          <p className="mt-1 text-[15px] text-gris">Te avisamos cuando una mamá marque «Listo para recoger».</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((p) => {
            const r = resumenRuta(p.cocina_aprox, p.destino_aprox, null)
            return (
              <li key={p.id} className={`overflow-hidden rounded-[26px] bg-white shadow-[0_10px_24px_-18px_rgb(0_0_0/0.5)] ${p.puede_tomar ? 'ring-2 ring-guinda/25' : 'opacity-90'}`} data-testid="tarjeta-pedido-listo">
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <b className="font-mono text-[18px] tracking-wide text-tinta">{p.code}</b>
                    <span className={`rounded-full px-3 py-1 text-[13px] font-extrabold ${p.puede_tomar ? 'bg-[#E6F7EE] text-[#1d6b41]' : 'bg-[#FFF3E2] text-[#9a5b0f]'}`} data-testid="estado-pedido-listo">{p.puede_tomar ? '✅ Listo para recoger' : '🍳 En preparación'}</span>
                  </div>
                  <div className="mt-3 space-y-2 text-[16px]">
                    <p className="flex items-start gap-2"><span className="text-[20px]">🍲</span><span><b>{p.mamita}</b><span className="block text-[14px] text-gris">Recojo: {p.zona_recojo || '—'}</span></span></p>
                    <p className="flex items-start gap-2"><span className="text-[20px]">🏠</span><span><b>{zonaTxt(p.zona_comensal)}</b>{p.zona_comensal_texto && <span className="block text-[14px] text-gris">{p.zona_comensal_texto}</span>}</span></p>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <Dato k="Hora límite" v={<span className="text-[14px]">{p.hora_limite}</span>} />
                    <Dato k="Tramo" v={<span className="text-[14px]">{tramoTxt(p.tramo).split(' · ')[0]}{p.km != null ? ` · ${fmtKm(p.km)}` : ''}</span>} />
                    <Dato k="Tarifa" v={<span className="text-guinda" data-testid="tarifa-pedido">{soles(p.tarifa)}</span>} />
                  </div>
                  {(p.cocina_aprox && p.destino_aprox) && (
                    <button type="button" onClick={() => setVerRuta(verRuta === p.id ? null : p.id)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-[16px] bg-guinda-50 py-2.5 text-[15px] font-extrabold text-guinda" data-testid="ver-ruta-previa">
                      <MapPin size={18} /> {verRuta === p.id ? 'Ocultar ruta' : `Ruta previa${r.min ? ` · ~${r.min} min` : ''}`}
                    </button>
                  )}
                  {verRuta === p.id && <div className="mt-2"><RutaReparto cocina={p.cocina_aprox} destino={p.destino_aprox} previa alto={190} /><p className="mt-1 text-center text-[12px] text-gris">Ruta aproximada: la dirección exacta se ve al tomar el pedido.</p></div>}
                  <div className="mt-3">
                    <BotonGrande icon={<PackageCheck size={26} />} onClick={() => tomar(p)} disabled={!p.puede_tomar} loading={tomando === p.id} testid="tomar-pedido">{p.puede_tomar ? 'Tomar pedido' : 'Aún no'}</BotonGrande>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </RepartidorShell>
  )
}

/* ------------------------------ PESTAÑA 2 · EN RUTA ------------------------------ */
const MOTIVOS: { k: MotivoReporte; t: string; e: string }[] = [
  { k: 'no_responde', t: 'Comensal no responde', e: '📵' },
  { k: 'direccion_incorrecta', t: 'Dirección incorrecta', e: '📍' },
  { k: 'no_esta_listo', t: 'Pedido no está listo', e: '⏳' },
  { k: 'otro', t: 'Otro problema', e: '❓' },
]

export function EnRutaRepartidor() {
  const { toast } = useToast()
  const [r, setR] = useState<MiRuta | null | undefined>(undefined)
  const [yo, setYo] = useState<LatLng | null>(null)
  const [busy, setBusy] = useState<'' | 'recogi' | 'entregue' | 'reporte'>('')
  const [reporte, setReporte] = useState(false)
  const [motivo, setMotivo] = useState<MotivoReporte | ''>('')
  const [nota, setNota] = useState('')
  const cargar = useCallback(() => api.repartidorMiRuta().then(setR).catch((e) => { toast(mensajeError(e), 'error'); setR(null) }), [toast])
  useEffect(() => { cargar(); const t = setInterval(cargar, 10000); return () => clearInterval(t) }, [cargar])

  // En camino: manda su ubicación cada 20 s → comensal y mamá ven el tramo recorrido y el que falta
  const enCamino = r?.status === 'en_camino'
  useEffect(() => {
    if (!enCamino) return
    let vivo = true
    const mandar = async () => {
      const p = await ubicacionDelCelular()
      if (!vivo || !p) return
      setYo(p)
      api.repartidorPosicion(p.lat, p.lng).catch(() => {})
    }
    mandar()
    const t = setInterval(mandar, 20000)
    return () => { vivo = false; clearInterval(t) }
  }, [enCamino])

  async function recogi() {
    if (!r) return
    setBusy('recogi')
    const p = await ubicacionDelCelular()
    try {
      await api.repartidorRecogi(r.id, p)
      if (p) { setYo(p); api.repartidorPosicion(p.lat, p.lng).catch(() => {}) }
      vibrar([150, 80, 150]); toast(p ? '¡Recogido! Ahora estás «En camino» 🛵' : 'Recogido. No pudimos leer tu ubicación: actívala para el seguimiento.', p ? undefined : 'info')
      cargar()
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }
  async function entregue() {
    if (!r) return
    setBusy('entregue')
    const p = await ubicacionDelCelular()
    try { await api.repartidorEntregue(r.id, p); vibrar([300]); toast('¡Entregado! Gracias 💗'); cargar() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }
  async function enviarReporte() {
    if (!r || !motivo) return
    setBusy('reporte')
    try { await api.repartidorReportar(r.id, motivo, nota); toast('Avisamos al equipo MAMAYS. Te ayudarán pronto.'); setReporte(false); setMotivo(''); setNota('') }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }

  if (r === undefined) return <RepartidorShell titulo="En ruta"><Loading /></RepartidorShell>
  if (!r) return (
    <RepartidorShell titulo="En ruta">
      <div className="mt-8 rounded-[26px] bg-white p-6 text-center" data-testid="sin-ruta">
        <Bike size={48} className="mx-auto text-guinda/40" />
        <p className="mt-3 text-[19px] font-extrabold text-tinta">No tienes un pedido en ruta</p>
        <p className="mt-1 text-[15px] text-gris">Toma uno en la pestaña «Pedidos».</p>
        <Link to="/repartidor" className="mt-4 block"><BotonGrande icon={<Package size={24} />}>Pedidos</BotonGrande></Link>
      </div>
    </RepartidorShell>
  )

  const cocina = pt(r.cocina_lat, r.cocina_lng)
  const destino = pt(r.comensal_lat, r.comensal_lng)
  const maps = enCamino ? enlaceMaps(destino, yo, r.comensal_direccion) : enlaceMaps(cocina, yo, r.mamita_direccion)
  return (
    <RepartidorShell titulo="En ruta">
      <section className="rounded-[26px] bg-white p-4 shadow-[0_10px_24px_-18px_rgb(0_0_0/0.5)]" data-testid="mi-ruta">
        <div className="flex items-center justify-between">
          <b className="font-mono text-[18px] tracking-wide">{r.code}</b>
          <span className={`rounded-full px-3 py-1 text-[14px] font-extrabold ${enCamino ? 'bg-guinda text-white' : 'bg-[#E6F7EE] text-[#1d6b41]'}`} data-testid="estado-ruta">{enCamino ? '🛵 En camino' : '📦 Ve a recoger'}</span>
        </div>
        <div className="mt-3"><RutaReparto cocina={cocina} destino={destino} moto={enCamino ? yo : null} previa={!enCamino} alto={220} /></div>
        {enCamino ? <AvanceRuta cocina={cocina} destino={destino} moto={yo} /> : (
          <p className="mt-2 text-center text-[13px] font-bold text-gris">{tramoTxt(r.tramo)} · {fmtKm(resumenRuta(cocina, destino, null).total)} · tarifa <span className="text-guinda">{soles(r.tarifa)}</span></p>
        )}
        <a href={maps} target="_blank" rel="noreferrer" className="mt-3 flex min-h-[56px] items-center justify-center gap-2 rounded-[20px] bg-[#1A73E8] text-[18px] font-extrabold text-white" data-testid="abrir-maps"><Navigation size={22} /> Abrir en Maps</a>

        <div className="mt-4 space-y-2.5 text-[16px]">
          <div className={`rounded-[18px] p-3 ${!enCamino ? 'bg-guinda-50 ring-2 ring-guinda/30' : 'bg-[#F6F3F4]'}`}>
            <p className="text-[12px] font-extrabold uppercase tracking-wide text-gris">1 · Recoge en</p>
            <p className="font-extrabold">🍲 {r.mamita} · {r.zona_recojo}</p>
            <p className="text-[15px] text-cafe">{r.mamita_direccion || 'Dirección no registrada'}</p>
            {r.mamita_telefono && <a href={`tel:+51${r.mamita_telefono}`} className="mt-1 inline-flex items-center gap-1.5 font-extrabold text-guinda"><Phone size={16} /> Llamar a la mamá</a>}
          </div>
          <div className={`rounded-[18px] p-3 ${enCamino ? 'bg-guinda-50 ring-2 ring-guinda/30' : 'bg-[#F6F3F4]'}`} data-testid="datos-comensal">
            <p className="text-[12px] font-extrabold uppercase tracking-wide text-gris">2 · Entrega a</p>
            <p className="font-extrabold">🏠 {r.comensal || 'Comensal'} · {zonaTxt(r.zona_comensal)}</p>
            <p className="text-[15px] text-cafe">{r.comensal_direccion}</p>
            {r.notas && <p className="mt-1 rounded-xl bg-white px-2 py-1 text-[14px]">“{r.notas}”</p>}
            {r.comensal_telefono && <a href={`tel:+51${r.comensal_telefono}`} className="mt-1 inline-flex items-center gap-1.5 font-extrabold text-guinda" data-testid="telefono-comensal"><Phone size={16} /> {r.comensal_telefono.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}</a>}
          </div>
          <p className="text-center text-[13px] text-gris">⏰ Hora límite: 12:30 a 1:30 p. m.{r.hora_recojo ? ` · Recogido ${hora(r.hora_recojo)}` : ''}</p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <BotonGrande icon={<PackageCheck size={26} />} onClick={recogi} disabled={enCamino} loading={busy === 'recogi'} testid="boton-recogi">Recogí</BotonGrande>
          <BotonGrande icon={<CheckCircle2 size={26} />} onClick={entregue} disabled={!enCamino} loading={busy === 'entregue'} tono="verde" testid="boton-entregue">Entregué</BotonGrande>
        </div>
        <button type="button" onClick={() => setReporte(true)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-[18px] border-2 border-[#F0C9C9] bg-white py-3 text-[16px] font-extrabold text-[#a32020]" data-testid="reportar-problema">
          <AlertTriangle size={20} /> Reportar problema
        </button>
      </section>

      <Sheet open={reporte} onClose={() => setReporte(false)} title="¿Qué pasó?">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Motivo">
          {MOTIVOS.map((m) => (
            <button key={m.k} type="button" role="radio" aria-checked={motivo === m.k} onClick={() => setMotivo(m.k)} data-testid={`motivo-${m.k}`}
              className={`flex min-h-[78px] flex-col items-center justify-center gap-1 rounded-[18px] border-2 px-2 text-[15px] font-extrabold ${motivo === m.k ? 'border-guinda bg-guinda-50 text-guinda' : 'border-borde text-tinta'}`}>
              <span className="text-[24px]">{m.e}</span>{m.t}
            </button>
          ))}
        </div>
        <textarea className="field-input mt-3 min-h-[80px]" placeholder="Cuéntanos un poquito (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
        <Button className="mt-3" onClick={enviarReporte} disabled={!motivo} loading={busy === 'reporte'} data-testid="enviar-reporte">Avisar al equipo</Button>
      </Sheet>
    </RepartidorShell>
  )
}

/* ------------------------------ PESTAÑA 3 · HISTORIAL ------------------------------ */
export function HistorialRepartidor() {
  const { toast } = useToast()
  const [dias, setDias] = useState<1 | 7>(1)
  const [xs, setXs] = useState<EntregaHist[] | null>(null)
  useEffect(() => { setXs(null); api.repartidorHistorial(dias).then(setXs).catch((e) => { toast(mensajeError(e), 'error'); setXs([]) }) }, [dias, toast])
  const total = (xs ?? []).reduce((a, x) => a + x.tarifa, 0)
  const aTiempo = (xs ?? []).filter((x) => x.a_tiempo).length
  return (
    <RepartidorShell titulo="Historial">
      <div className="grid grid-cols-2 gap-2 rounded-[20px] bg-white p-1.5" role="radiogroup" aria-label="Periodo">
        {([[1, 'Hoy'], [7, 'Semana']] as const).map(([d, t]) => (
          <button key={d} type="button" role="radio" aria-checked={dias === d} onClick={() => setDias(d)} className={`rounded-[16px] py-3 text-[17px] font-extrabold ${dias === d ? 'bg-guinda text-white' : 'text-gris'}`}>{t}</button>
        ))}
      </div>
      {!xs ? <Loading /> : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Dato k="Entregas" v={xs.length} />
            <Dato k="A tiempo" v={`${aTiempo}/${xs.length}`} />
            <Dato k="Tarifas" v={<span className="text-guinda">{soles(total)}</span>} />
          </div>
          {xs.length === 0 ? <p className="mt-8 text-center text-[16px] text-gris">Aún no tienes entregas {dias === 1 ? 'hoy' : 'esta semana'}.</p> : (
            <ul className="mt-3 space-y-2.5" data-testid="historial-entregas">
              {xs.map((x) => (
                <li key={x.id} className="rounded-[22px] bg-white p-4" data-testid="entrega-hist">
                  <div className="flex items-center justify-between"><b className="font-mono text-[16px]">{x.code}</b><b className="text-[17px] text-guinda">{soles(x.tarifa)}</b></div>
                  <p className="text-[14px] text-gris">{x.mamita} → {zonaTxt(x.zona_comensal)}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] font-bold">
                    <span className="rounded-full bg-[#F6F3F4] px-2.5 py-1">📦 Recojo {hora(x.hora_recojo)}</span>
                    <span className="rounded-full bg-[#F6F3F4] px-2.5 py-1">🏠 Entrega {hora(x.hora_entrega)}</span>
                    <span className={`rounded-full px-2.5 py-1 ${x.a_tiempo ? 'bg-[#E6F7EE] text-[#1d6b41]' : 'bg-[#fde8e8] text-[#a32020]'}`} data-testid="a-tiempo">{x.a_tiempo ? '✅ A tiempo' : '⏰ Fuera de hora'}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-center text-[12.5px] text-gris">«A tiempo» = entregado entre 12:30 y 1:30 p. m.</p>
        </>
      )}
    </RepartidorShell>
  )
}

/* ------------------------------ PESTAÑA 4 · MI CUENTA ------------------------------ */
export function CuentaRepartidor() {
  const { profile, signOut } = useAuth()
  const nav = useNavigate()
  const [res, setRes] = useState<ResumenRepartidor | null>(null)
  useEffect(() => { api.repartidorResumen().then(setRes).catch(() => setRes({ entregas: 0, total_tarifas: 0, a_tiempo: 0, puntualidad: null })) }, [])
  const al = aliadoPorId(profile?.aliado ?? '')
  const p = res?.puntualidad
  return (
    <RepartidorShell titulo="Mi cuenta">
      <section className="rounded-[26px] bg-white p-5 text-center">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-guinda text-[30px] font-extrabold text-white">{(profile?.full_name ?? '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</div>
        <p className="mt-2 font-serif text-[23px] font-extrabold">{profile?.full_name}</p>
        <p className="text-[15px] text-gris">📞 {profile?.phone}{profile?.placa ? ` · 🏍️ ${profile.placa}` : ''}</p>
        {al && <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-guinda-50 px-3 py-1.5 text-[14px] font-extrabold text-guinda"><img src={al.logo} alt="" className="h-6 w-6 rounded-full bg-white object-contain" /> {al.nombre}</p>}
      </section>
      <div className="mt-3 grid grid-cols-2 gap-2.5" data-testid="resumen-repartidor">
        <div className="rounded-[22px] bg-guinda p-4 text-white"><div className="text-[13px] font-bold text-white/85">Tarifas acumuladas</div><div className="font-serif text-[28px] font-extrabold" data-testid="total-tarifas">{soles(res?.total_tarifas ?? 0)}</div><div className="text-[12px] text-white/80">{res?.entregas ?? 0} entregas</div></div>
        <div className="rounded-[22px] bg-white p-4">
          <div className="text-[13px] font-bold text-gris">Puntualidad</div>
          <div className={`font-serif text-[28px] font-extrabold ${p == null ? 'text-gris' : p >= 80 ? 'text-[#1F9A4E]' : p >= 50 ? 'text-[#C98A00]' : 'text-[#a32020]'}`} data-testid="puntualidad">{p == null ? '—' : `${p} %`}</div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#EDE7E9]"><div className="h-full rounded-full bg-[#1F9A4E]" style={{ width: `${p ?? 0}%` }} /></div>
          <div className="mt-1 text-[12px] text-gris">{res?.a_tiempo ?? 0} a tiempo (12:30–1:30)</div>
        </div>
      </div>
      <p className="mt-3 rounded-[18px] bg-white px-4 py-3 text-[14px] text-cafe">💡 La tarifa del delivery te la paga el comensal <b>directo a tu aliado</b> por Yape o Plin; no pasa por MAMAYS.</p>
      <div className="mt-4"><BotonGrande icon={<LogOut size={24} />} tono="suave" onClick={async () => { await signOut(); nav('/', { replace: true }) }} testid="cerrar-sesion-repartidor">Cerrar sesión</BotonGrande></div>
    </RepartidorShell>
  )
}

/* ------------------------------ ALTA Y ESTADO DE LA CUENTA ------------------------------ */
export function RegistroRepartidor() {
  const { setProfile, profile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [f, setF] = useState({ full_name: '', phone: '', password: '', placa: '' })
  const [show, setShow] = useState(false)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  if (profile) return <Navigate to={profile.role === 'repartidor' ? '/repartidor' : '/'} replace />
  async function enviar(e: FormEvent) {
    e.preventDefault()
    const er: Record<string, string> = {}
    if (f.full_name.trim().split(/\s+/).length < 2) er.full_name = 'Escribe tu nombre y apellido.'
    if (!NUMEROS_SERVICIO.includes(f.phone.replace(/\D/g, '').slice(-9))) er.phone = 'Usa el número de tu servicio: Nodo Delivery 924 666 206 o DeliBoy 994 323 818.'
    if (f.password.length < 6) er.password = 'Mínimo 6 caracteres.'
    setErrs(er)
    if (Object.keys(er).length) return
    setBusy(true)
    try {
      const cel = f.phone.replace(/\D/g, '').slice(-9)
      const r = await api.signUp({ role: 'repartidor', email: correoDeCelular(cel), password: f.password, profile: { full_name: f.full_name.trim(), phone: cel, placa: f.placa.trim().toUpperCase() } })
      if (r.profile) setProfile(r.profile)
      toast('¡Listo! El equipo MAMAYS revisará tu cuenta.')
      nav('/repartidor/estado', { replace: true })
    } catch (e) {
      const m = mensajeError(e)
      toast(/already|ya existe|database error|repartidor_celular/i.test(m + String(e)) ? 'Ese número ya tiene una cuenta. Ingresa con el número y tu contraseña.' : m, 'error')
    } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-white px-5 pb-10 safe-top" data-testid="registro-repartidor">
      <div className="pt-4"><Link to="/" className="text-[15px] font-bold text-guinda">‹ Volver</Link></div>
      <div className="mt-3"><Logo /></div>
      <p className="mt-6 text-[13px] font-extrabold uppercase tracking-[0.14em] text-guinda">Repartidor aliado</p>
      <h1 className="font-serif text-[31px] font-extrabold leading-tight">Crea tu cuenta</h1>
      <p className="mt-1 text-[15px] text-gris">Entras con el <b>número de tu servicio</b>. Luego eliges si eres Nodo Delivery o DeliBoy.</p>
      <form onSubmit={enviar} className="mt-5 space-y-4" noValidate>
        <Field label="Número de tu servicio (con él ingresas)" error={errs.phone} hint="Nodo Delivery: 924 666 206 · DeliBoy: 994 323 818">
          <input className="field-input !text-[17px]" inputMode="tel" placeholder="Ej. 994 323 818" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="rep-celular" />
        </Field>
        <Field label="Nombre del responsable" error={errs.full_name}><input className="field-input !text-[17px]" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="name" data-testid="rep-nombre" /></Field>
        <Field label="Placa de tu moto" optional><input className="field-input !text-[17px] uppercase" value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} maxLength={10} data-testid="rep-placa" /></Field>
        <Field label="Contraseña" error={errs.password}>
          <div className="relative">
            <input className="field-input !text-[17px] pr-12" type={show ? 'text' : 'password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" data-testid="rep-clave" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="absolute right-3 top-1/2 -translate-y-1/2 text-gris">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
        </Field>
        <Button type="submit" loading={busy} data-testid="rep-crear">Crear mi cuenta</Button>
        <p className="text-center text-[14px]">¿Ya tienes cuenta? <Link to="/ingresar/repartidor" className="font-extrabold text-guinda">Ingresar</Link></p>
      </form>
    </div>
  )
}

export function EstadoRepartidor() {
  const { profile, refresh, signOut } = useAuth()
  const nav = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => { const t = setInterval(() => { refresh() }, 15000); return () => clearInterval(t) }, [refresh])
  if (profile?.estado_cuenta === 'activa' && pathname === '/repartidor/estado') return <Navigate to="/repartidor" replace />
  const susp = profile?.estado_cuenta === 'suspendida'
  return (
    <div className="mx-auto grid min-h-dvh max-w-[480px] place-items-center bg-white px-6 text-center" data-testid="estado-repartidor">
      <div>
        <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-guinda-50 text-guinda">{susp ? <XCircle size={48} /> : <Clock size={48} />}</div>
        <h1 className="mt-4 font-serif text-[28px] font-extrabold">{susp ? 'Tu cuenta está suspendida' : '¡Gracias! Estamos revisando tu cuenta'}</h1>
        <p className="mt-2 text-[16px] text-gris">{susp ? (profile?.revision_nota || 'Escríbenos para ayudarte.') : 'Cuando el equipo MAMAYS la apruebe, podrás ver los pedidos listos para recoger. Te avisaremos.'}</p>
        <div className="mt-6 space-y-2.5">
          <BotonGrande icon={<RefreshCw size={22} />} tono="suave" onClick={() => refresh()}>Revisar</BotonGrande>
          <button type="button" onClick={async () => { await signOut(); nav('/', { replace: true }) }} className="w-full py-2 text-[15px] font-bold text-gris">Cerrar sesión</button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ ELEGIR SERVICIO (al ingresar por primera vez) ------------------------------ */
export function ElegirServicio() {
  const { profile, setProfile, signOut } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [busy, setBusy] = useState('')
  if (profile?.aliado) return <Navigate to={profile.bienvenida_vista === false ? '/repartidor/bienvenida' : '/repartidor'} replace />
  const debe = aliadoDeNumero(profile?.phone ?? '')
  async function elegir(id: 'nodo' | 'deliboy') {
    setBusy(id)
    try { setProfile(await api.repartidorElegirAliado(id)); vibrar([120]); nav('/repartidor/bienvenida', { replace: true }) }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-[#F6F3F4] px-5 pb-8 safe-top" data-testid="elegir-servicio">
      <div className="flex items-center justify-between pt-4"><Logo small /><button onClick={async () => { await signOut(); nav('/', { replace: true }) }} className="text-[14px] font-bold text-gris">Salir</button></div>
      <p className="mt-8 text-[13px] font-extrabold uppercase tracking-[0.14em] text-guinda">Repartidor aliado</p>
      <h1 className="font-serif text-[31px] font-extrabold leading-tight">¿Qué servicio eres?</h1>
      <p className="mt-1 text-[16px] text-gris">Toca tu servicio. Solo verás los pedidos que los comensales piden con él.</p>
      <div className="mt-6 space-y-3" role="radiogroup" aria-label="Servicio de delivery">
        {ALIADOS.map((a) => {
          const no = !!debe && debe !== a.id
          return (
            <button key={a.id} type="button" role="radio" aria-checked={false} disabled={no || !!busy} onClick={() => elegir(a.id as 'nodo' | 'deliboy')} data-testid={`servicio-${a.id}`}
              className={`flex w-full items-center gap-4 rounded-[26px] border-2 bg-white p-4 text-left transition active:scale-[.98] ${no ? 'border-transparent opacity-45' : 'border-guinda/25 shadow-[0_12px_26px_-18px_rgb(216_0_98/0.8)]'}`}>
              <img src={a.logo} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-contain" />
              <span className="min-w-0 flex-1">
                <b className="block text-[22px] font-extrabold leading-tight text-tinta">{a.nombre}</b>
                <span className="block text-[14px] text-gris">{a.telefonoTexto} · {a.horario}</span>
                {no && <span className="mt-1 block text-[13px] font-bold text-gris">Tu número no es de este servicio</span>}
              </span>
              {busy === a.id ? <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-guinda border-t-transparent" /> : !no && <ChevronRight size={28} className="text-guinda" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ------------------------------ BIENVENIDA: todo lo que tiene que hacer ------------------------------ */
function PasoRep({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return <div className="flex items-start gap-3 rounded-2xl bg-[#F6F3F4] px-3.5 py-3 text-[17px] leading-snug"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-guinda text-white">{icono}</span><span>{children}</span></div>
}
export function BienvenidaRepartidor() {
  const { profile, setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const al = aliadoPorId(profile?.aliado ?? '')
  if (!profile?.aliado) return <Navigate to="/repartidor/servicio" replace />
  async function comenzar() {
    setBusy(true)
    try { setProfile(await api.updateProfile({ bienvenida_vista: true, onboarded: true })); nav('/repartidor', { replace: true }) }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  const tarifas = al ? ZONAS_DELIVERY.filter((z) => al.tarifas[z.id] != null).map((z) => `${z.nombre}: ${soles(al.tarifas[z.id]!)}`).join(' · ') : ''
  const tarjetas: TarjetaTikTok[] = [
    { emoji: '🛵', titulo: '¡Bienvenido!', grafico: al ? <img src={al.logo} alt="" className="h-28 w-28 rounded-3xl object-contain" /> : undefined,
      cuerpo: <div className="text-center"><p className="font-serif text-[28px] font-bold leading-tight">Eres parte de MAMAYS con {al?.nombre}</p><p className="mt-2 text-[18px] text-gris">Llevas el almuerzo casero de las mamitas de Puno. Te contamos todo en 6 tarjetas.</p></div> },
    { emoji: '📦', titulo: 'Pedidos', grafico: <Package size={90} className="text-guinda" />,
      cuerpo: <><PasoRep icono={<Package size={18} />}>Cuando la mamá toca <b>«Listo para recoger»</b>, el pedido aparece en <b>Pedidos</b> y te llega un aviso.</PasoRep><PasoRep icono="🍳">Los que dicen <b>«En preparación»</b> aún no se pueden tomar.</PasoRep><PasoRep icono={<PackageCheck size={18} />}>Toca <b>«Tomar pedido»</b>: es tuyo y desaparece para los demás.</PasoRep></> },
    { emoji: '📍', titulo: 'En ruta', grafico: <MapPin size={90} className="text-guinda" />,
      cuerpo: <><PasoRep icono={<Navigation size={18} />}>Ves la ruta y el botón <b>«Abrir en Maps»</b>. Al tomarlo ves la dirección y el teléfono del comensal.</PasoRep><PasoRep icono={<PackageCheck size={18} />}>Al recibir el pedido de la mamá, toca <b>«Recogí»</b>. Acepta el permiso de ubicación.</PasoRep><PasoRep icono={<CheckCircle2 size={18} />}>Al dejarlo en manos del comensal, toca <b>«Entregué»</b>.</PasoRep></> },
    { emoji: '⏰', titulo: 'A tiempo', grafico: <Clock size={90} className="text-guinda" />,
      cuerpo: <><PasoRep icono="🕧">La hora de entrega es de <b>12:30 a 1:30 p. m.</b></PasoRep><PasoRep icono="✅">Cada entrega a tiempo sube tu <b>puntualidad</b> (la ves en «Mi cuenta»).</PasoRep></> },
    { emoji: '💸', titulo: 'Tu tarifa', grafico: <span className="font-serif text-[64px] font-extrabold text-guinda">S/</span>,
      cuerpo: <><PasoRep icono="💜">El comensal te paga el delivery <b>directo a tu número</b> por Yape o Plin. No pasa por MAMAYS.</PasoRep>{tarifas && <PasoRep icono="🗺️">Tus tarifas por zona: <b>{tarifas}</b>.</PasoRep>}</> },
    { emoji: '⚠️', titulo: 'Si algo pasa', grafico: <AlertTriangle size={90} className="text-guinda" />,
      cuerpo: <><PasoRep icono={<AlertTriangle size={18} />}>¿El comensal no responde, la dirección está mal o el pedido no está listo? Toca <b>«Reportar problema»</b> y el equipo te ayuda.</PasoRep>
        <Button className="mt-2 !text-lg" loading={busy} onClick={comenzar} data-testid="rep-comenzar">✨ Comenzar</Button></> },
  ]
  return (
    <div className="bienvenida-fondo mx-auto flex h-dvh max-w-[480px] flex-col text-white safe-top" data-testid="bienvenida-repartidor">
      <div className="px-5 pt-4"><span className="tiza text-[26px] leading-none">¡Hola, {(profile.full_name ?? '').split(' ')[0] || 'repartidor'}!</span></div>
      <CarruselTikTok tarjetas={tarjetas} testid="guia-repartidor" />
    </div>
  )
}
