/* =====================================================================
   v7.1 · RECLAMOS DEL COMENSAL
   · «⚠️ Reportar un problema con mi pedido» (debajo de cada pedido Entregado en «Mis pedidos»)
     → ¿Qué pasó con tu pedido? (4 opciones grandes) → comentario corto + foto opcional → ENVIAR REPORTE
     → «💛 ¡Recibimos tu reporte!». No se pide pedido, nombre, mamita ni fecha: salen del pedido.
   · Perfil → Ayuda y soporte → 📄 Política de atención de reclamos
   ===================================================================== */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, FileText, HeartHandshake, LifeBuoy, ReceiptText, TriangleAlert } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useToast } from '../../context/AppContext'
import { CATEGORIAS_RECLAMO, HORA_RESPUESTA_RECLAMO, SOLUCIONES_RECLAMO } from '../../lib/constants'
import type { CategoriaReclamo, Order, Reclamo } from '../../lib/types'
import { fechaHora } from '../../lib/format'
import { Button, EmptyState, ImagePicker, Loading, PageTitle, Screen } from '../../components/ui'

/** ¿Ya pasaron las 6:00 p. m. (hora de Perú)? → entonces respondemos mañana */
function despuesDeLas6() {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', hour: 'numeric', hour12: false }).format(new Date())) % 24
  return h >= HORA_RESPUESTA_RECLAMO.h
}
export const textoPlazo = () => `Te responderemos ${despuesDeLas6() ? 'mañana' : 'hoy'} antes de las ${HORA_RESPUESTA_RECLAMO.texto}` // «p. m.» ya trae su punto

const ESTADO: Record<Reclamo['estado'], [string, string]> = {
  pendiente: ['🟠 Pendiente', 'bg-[#FFF1E0] text-[#9a4f00]'],
  respondido: ['🔵 Respondido', 'bg-[#E7F1FB] text-[#1757a6]'],
  cerrado: ['🟢 Cerrado', 'bg-[#E6F7EE] text-[#1d6b41]'],
}
export function ChipReclamo({ estado }: { estado: Reclamo['estado'] }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-extrabold ${ESTADO[estado][1]}`} data-testid="estado-reclamo" data-estado={estado}>{ESTADO[estado][0]}</span>
}

/** Debajo de un pedido Entregado en «Mis pedidos»: el botón para reportar, o el estado del reporte ya enviado */
export function BotonReportar({ o, reclamo }: { o: Order; reclamo?: Reclamo }) {
  if (o.status !== 'entregado') return null
  if (reclamo) return (
    <Link to={`/comensal/pedidos/${o.id}/reportar`} className="mt-2 flex items-center gap-2 rounded-2xl border border-borde bg-white px-4 py-3 text-[14px] font-bold text-cafe" data-testid="reporte-enviado">
      <TriangleAlert size={18} className="shrink-0 text-[#c46a00]" /> <span className="flex-1">Reporte enviado</span> <ChipReclamo estado={reclamo.estado} /> <ChevronRight size={18} className="text-gris" />
    </Link>
  )
  return (
    <Link to={`/comensal/pedidos/${o.id}/reportar`} className="mt-2 flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-[#F2B36B] bg-[#FFF6EB] px-4 text-[15px] font-extrabold text-[#9a4f00]" data-testid="reportar-problema">
      ⚠️ Reportar un problema con mi pedido
    </Link>
  )
}

/* ---------------------- PANTALLA 1 y 2: reportar → confirmación ---------------------- */
export function ReportarProblema() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const [o, setO] = useState<Order | null | undefined>(undefined)
  const [previo, setPrevio] = useState<Reclamo | null | undefined>(undefined)
  const [cat, setCat] = useState<CategoriaReclamo | null>(null)
  const [comentario, setComentario] = useState('')
  const [foto, setFoto] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [enviado, setEnviado] = useState(false)
  useEffect(() => {
    api.getOrder(id!).then(setO).catch(() => setO(null))
    api.misReclamos().then((rs) => setPrevio(rs.find((r) => r.order_id === id) ?? null)).catch(() => setPrevio(null))
  }, [id])

  if (o === undefined || previo === undefined) return <Screen><Loading /></Screen>
  if (!o) return <Screen><EmptyState icon={<ReceiptText />} title="Pedido no encontrado" text="" /></Screen>

  // ---------- PANTALLA 2 · Confirmación ----------
  if (enviado) return (
    <Screen nav={false}>
      <div className="mx-auto flex min-h-[70vh] max-w-[420px] flex-col items-center justify-center text-center" data-testid="reporte-recibido">
        <div className="grid h-28 w-28 place-items-center rounded-full bg-[#FFF3C4] text-[60px] shadow-[0_16px_40px_-18px_rgb(216_0_98/0.6)]">💛</div>
        <h1 className="mt-6 font-serif text-[32px] font-extrabold leading-tight text-tinta">¡Recibimos tu reporte!</h1>
        <p className="mt-3 text-[19px] leading-snug text-cafe" data-testid="plazo-respuesta">{textoPlazo()}</p>
        <p className="mt-2 text-[14px] text-gris">Pedido {o.code} · {o.mamita_name}</p>
        <Button className="mt-8 !min-h-[58px] !text-[18px]" onClick={() => nav('/comensal/pedidos')} data-testid="volver-mis-pedidos">Volver a mis pedidos</Button>
      </div>
    </Screen>
  )

  // ---------- Ya lo reportó: estado y respuesta de MAMAYS ----------
  if (previo) {
    const c = CATEGORIAS_RECLAMO.find((x) => x.k === previo.categoria)!
    const s = SOLUCIONES_RECLAMO.find((x) => x.k === previo.solucion)
    return (
      <Screen>
        <PageTitle eyebrow="Mis pedidos" title="Tu reporte" text={`Pedido ${o.code} · ${o.mamita_name}`} />
        <div className="mt-4 space-y-3" data-testid="mi-reporte">
          <div className="tarjeta p-4">
            <div className="flex items-center justify-between gap-2"><p className="text-[18px] font-extrabold text-tinta">{c.emoji} {c.t}</p><ChipReclamo estado={previo.estado} /></div>
            {previo.comentario && <p className="mt-2 text-[15px] text-cafe">“{previo.comentario}”</p>}
            <p className="mt-2 text-[13px] text-gris">Enviado: {fechaHora(previo.created_at)}{previo.foto_url ? ' · 📷 con foto' : ''}</p>
          </div>
          {previo.respuesta ? (
            <div className="tarjeta border-2 border-[#9CC3EE] p-4" data-testid="respuesta-mamays">
              <p className="flex items-center gap-2 text-[16px] font-extrabold text-[#1757a6]"><HeartHandshake size={20} /> Respuesta de MAMAYS</p>
              <p className="mt-2 text-[15.5px] text-tinta">{previo.respuesta}</p>
              {s && <p className="mt-2 inline-flex rounded-full bg-[#E7F1FB] px-3 py-1 text-[13.5px] font-bold text-[#1757a6]">Solución: {s.t}{previo.solucion_detalle ? ` · ${previo.solucion_detalle}` : ''}</p>}
              <p className="mt-2 text-[12.5px] text-gris">Respondido: {fechaHora(previo.respondido_at!)}{previo.cerrado_at ? ` · cerrado ${fechaHora(previo.cerrado_at)}` : ''}</p>
            </div>
          ) : (
            <p className="rounded-2xl bg-[#FFF6EB] p-4 text-[15px] font-bold text-[#9a4f00]">⏳ Estamos revisando tu pedido. {textoPlazo()}</p>
          )}
          <Button variant="tertiary" onClick={() => nav('/comensal/pedidos')}>Volver a mis pedidos</Button>
        </div>
      </Screen>
    )
  }

  if (o.status !== 'entregado') return <Screen><EmptyState icon={<TriangleAlert />} title="Aún no puedes reportar" text="Podrás reportar un problema cuando tu pedido figure como «Entregado»." /></Screen>

  // ---------- PANTALLA 1 · Reportar un problema ----------
  const otro = cat === 'otro'
  const puedeEnviar = !!cat && (!otro || comentario.trim().length >= 3)
  async function enviar() {
    if (!cat) return toast('Elige qué pasó con tu pedido', 'error')
    if (otro && comentario.trim().length < 3) return toast('Cuéntanos brevemente qué pasó', 'error')
    setBusy(true)
    try { await api.reportarProblema(o!.id, cat, comentario, foto[0] ?? ''); setEnviado(true); window.scrollTo(0, 0) }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Screen nav={false}>
      <button onClick={() => nav(-1)} className="mb-2 inline-flex items-center gap-1 text-[15px] font-bold text-guinda"><ChevronLeft size={20} /> Volver</button>
      <div data-testid="reportar-pantalla">
        <h1 className="font-serif text-[30px] font-extrabold leading-tight text-tinta">¿Qué pasó con tu pedido?</h1>
        <p className="mt-1 text-[14px] text-gris" data-testid="pedido-automatico">Pedido {o.code} · {o.mamita_name} · {fechaHora(o.created_at)}</p>
        <div className="mt-5 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Qué pasó con tu pedido">
          {CATEGORIAS_RECLAMO.map((c) => {
            const on = cat === c.k
            return (
              <button key={c.k} type="button" role="radio" aria-checked={on} onClick={() => setCat(c.k)} data-testid={`problema-${c.k}`}
                className={`flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-[22px] border-2 px-2 text-center transition active:scale-[0.97] ${on ? 'border-guinda bg-guinda-50 shadow-[0_10px_24px_-14px_rgb(216_0_98/0.8)]' : 'border-borde bg-white'}`}>
                <span className="text-[38px] leading-none">{c.emoji}</span>
                <span className={`text-[16.5px] font-extrabold leading-tight ${on ? 'text-guinda' : 'text-tinta'}`}>{c.t}</span>
              </button>
            )
          })}
        </div>

        {cat && (
          <div className="rise mt-5 space-y-3" data-testid="detalle-problema">
            <label htmlFor="comentario-reclamo" className="block text-[17px] font-extrabold text-tinta">{otro ? 'Cuéntanos brevemente qué pasó' : '¿Quieres contarnos algo más?'}</label>
            <textarea id="comentario-reclamo" className="field-input min-h-24 text-[16px]" maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)}
              placeholder="Escribe un comentario corto..." data-testid="comentario-reclamo" />
            <div data-testid="foto-reclamo"><ImagePicker images={foto} onChange={setFoto} max={1} kind="voucher" label="📷 Agregar foto (opcional)" /></div>
          </div>
        )}

        <Button className="mt-6 !min-h-[60px] !text-[18px] tracking-wide" onClick={enviar} loading={busy} disabled={!puedeEnviar} data-testid="enviar-reporte">ENVIAR REPORTE</Button>
        <p className="mt-3 text-center text-[12.5px] text-gris">Solo eliges qué pasó: el pedido, tu nombre, la mamita y la fecha los tomamos del pedido.</p>
      </div>
    </Screen>
  )
}

/* ---------------------- Perfil → Ayuda y soporte ---------------------- */
export function AyudaSoporte() {
  return (
    <Screen>
      <PageTitle eyebrow="Mi perfil" title="Ayuda y soporte" text="Estamos para ayudarte con tus pedidos." icon={<LifeBuoy />} />
      <div className="mt-4 space-y-3" data-testid="ayuda-soporte">
        <Link to="/comensal/ayuda/reclamos" className="tarjeta flex min-h-[72px] items-center gap-3 p-4" data-testid="ir-politica-reclamos">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-[24px]">📄</span>
          <span className="flex-1 text-[17px] font-extrabold text-tinta">Política de atención de reclamos</span>
          <ChevronRight size={22} className="text-gris" />
        </Link>
        <Link to="/comensal/pedidos" className="tarjeta flex min-h-[72px] items-center gap-3 p-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#FFF6EB] text-[24px]">⚠️</span>
          <span className="flex-1"><span className="block text-[17px] font-extrabold text-tinta">Reportar un problema con un pedido</span><span className="text-[13px] text-gris">En «Mis pedidos», debajo de un pedido entregado</span></span>
          <ChevronRight size={22} className="text-gris" />
        </Link>
      </div>
    </Screen>
  )
}

/* ---------------------- Política de atención de reclamos ---------------------- */
function Bloque({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <section className="tarjeta p-5" aria-labelledby={`pol-${n}`}>
      <h2 id={`pol-${n}`} className="flex items-start gap-3 text-[19px] font-extrabold leading-snug text-tinta">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-guinda text-[15px] text-white">{n}</span>{titulo}
      </h2>
      <div className="mt-3 space-y-2 text-[16.5px] leading-relaxed text-cafe">{children}</div>
    </section>
  )
}
export function PoliticaReclamos() {
  return (
    <Screen>
      <div data-testid="politica-reclamos">
        <PageTitle eyebrow="Ayuda y soporte" title="Política de atención de reclamos" text="En MAMAYS queremos escucharte, responderte y mejorar nuestro servicio." icon={<FileText />} />
        <div className="mt-5 space-y-4">
          <Bloque n={1} titulo="¿Cuándo puedo reportar un problema?">
            <p>Puedes reportar si tu pedido:</p>
            <ul className="space-y-1.5 pl-1">
              <li>🕐 Llegó tarde.</li><li>🥶 Llegó frío.</li><li>📦 Llegó incompleto.</li><li>❓ Tuvo otro problema.</li>
            </ul>
            <p>Puedes agregar un comentario breve y, si deseas, una fotografía.</p>
          </Bloque>
          <Bloque n={2} titulo="¿Cuándo responderemos?">
            <p>Te responderemos el mismo día, antes de las <b>6:00 p. m.</b></p>
            <p>Revisaremos tu pedido y nos comunicaremos contigo para informarte la solución.</p>
          </Bloque>
          <Bloque n={3} titulo="¿Qué solución podemos ofrecer?">
            <p>La solución dependerá del problema:</p>
            <dl className="space-y-2.5">
              <div><dt className="font-extrabold text-tinta">Pedido tardío</dt><dd>Disculpa y revisión del caso. Cuando corresponda, podrá ofrecerse un beneficio para un próximo pedido.</dd></div>
              <div><dt className="font-extrabold text-tinta">Pedido frío</dt><dd>Disculpa y evaluación de una devolución parcial o total, según el caso.</dd></div>
              <div><dt className="font-extrabold text-tinta">Pedido incompleto</dt><dd>Verificación de lo faltante y devolución parcial o total, según corresponda.</dd></div>
              <div><dt className="font-extrabold text-tinta">Otro problema</dt><dd>Revisión del caso y definición de una solución adecuada.</dd></div>
            </dl>
          </Bloque>
          <Bloque n={4} titulo="¿Quién asume el costo?">
            <p>Cuando el problema corresponda a una falla del servicio gestionado por MAMAYS, la compensación será asumida por MAMAYS, procurando no afectar directamente las ganancias de la mamita.</p>
            <p>Si el problema corresponde a otro participante del proceso, MAMAYS revisará el caso antes de determinar cómo se asumirá el costo.</p>
          </Bloque>
          <Bloque n={5} titulo="¿Qué pasa con la mamita?">
            <p>La primera vez que ocurra un problema, MAMAYS acompañará a la mamita y revisará qué ocurrió.</p>
            <p>Si el problema se repite, se realizará seguimiento y se establecerán acciones correctivas para evitar que vuelva a suceder.</p>
          </Bloque>
          <Bloque n={6} titulo="¿Qué haremos para evitar que vuelva a ocurrir?">
            <p>Según la causa identificada, podremos:</p>
            <ul className="list-disc space-y-1 pl-6">
              <li>Mejorar el empaque.</li><li>Revisar la ruta de entrega.</li><li>Avisar cuando el pedido haya salido.</li>
              <li>Mejorar la coordinación entre preparación, recojo y entrega.</li><li>Revisar los horarios de preparación y cierre.</li>
            </ul>
          </Bloque>
          <section className="rounded-[26px] bg-gradient-to-br from-[#FFF3C4] to-[#FCE7F1] p-5" aria-labelledby="pol-compromiso">
            <h2 id="pol-compromiso" className="text-[20px] font-extrabold text-tinta">💛 Nuestro compromiso</h2>
            <div className="mt-2 space-y-2 text-[16.5px] leading-relaxed text-cafe">
              <p>Cada reclamo será registrado, revisado y atendido.</p>
              <p>Queremos solucionar el problema, aprender de lo ocurrido y mejorar nuestro servicio.</p>
              <p className="font-serif text-[18px] font-extrabold text-guinda">MAMAYS: escuchamos, respondemos y mejoramos.</p>
            </div>
          </section>
          <Link to="/comensal/ayuda" className="flex min-h-[56px] items-center justify-center gap-2 rounded-full border-[1.5px] border-guinda/45 bg-white text-[17px] font-extrabold text-guinda" data-testid="volver-ayuda">← Volver a Ayuda y soporte</Link>
        </div>
      </div>
    </Screen>
  )
}
