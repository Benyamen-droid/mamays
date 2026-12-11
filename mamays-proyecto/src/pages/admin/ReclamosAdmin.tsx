/* =====================================================================
   v7.1 · ADMINISTRADOR → GESTIÓN DE RECLAMOS («Reclamos de comensales»)
   Cliente reporta → MAMAYS recibe → Administrador revisa → Responde al cliente → Registra solución → Cierra
   · Indicadores: Pendientes · Respondidos · Cerrados · Total
   · Filtros por estado y problema, búsqueda; tabla (computadora/tablet) o tarjetas (celular)
   · Detalle: datos automáticos del pedido + «Atención del reclamo» (respuesta, solución, cerrar)
   ===================================================================== */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useToast } from '../../context/AppContext'
import { CATEGORIAS_RECLAMO, HORA_RESPUESTA_RECLAMO, SOLUCIONES_RECLAMO } from '../../lib/constants'
import type { AdminReclamos, CategoriaReclamo, EstadoReclamo, Reclamo, SolucionReclamo } from '../../lib/types'
import { fechaHora } from '../../lib/format'
import { Button, Loading } from '../../components/ui'
import { VoucherImage } from '../../components/orders'

const ESTADO: Record<EstadoReclamo, { t: string; c: string }> = {
  pendiente: { t: '🟠 Pendiente', c: 'bg-[#FFF1E0] text-[#9a4f00] ring-[#F5C08A]' },
  respondido: { t: '🔵 Respondido', c: 'bg-[#E7F1FB] text-[#1757a6] ring-[#9CC3EE]' },
  cerrado: { t: '🟢 Cerrado', c: 'bg-[#E6F7EE] text-[#1d6b41] ring-[#9AD7B3]' },
}
const cat = (k: CategoriaReclamo) => CATEGORIAS_RECLAMO.find((c) => c.k === k)!
const sol = (k: string) => SOLUCIONES_RECLAMO.find((s) => s.k === k)?.t ?? ''
const Estado = ({ e }: { e: EstadoReclamo }) => <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-extrabold ring-1 ${ESTADO[e].c}`} data-testid="estado-reclamo" data-estado={e}>{ESTADO[e].t}</span>

/** plazo: el mismo día del reporte antes de las 6:00 p. m. (si llegó después de las 6, al día siguiente) */
function plazo(r: Reclamo) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date(r.created_at))
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value)
  const dia = Date.UTC(v('year'), v('month') - 1, v('day') + (v('hour') % 24 >= HORA_RESPUESTA_RECLAMO.h ? 1 : 0), HORA_RESPUESTA_RECLAMO.h + 5) // 18:00 Lima = 23:00 UTC
  const fin = r.respondido_at ? Date.parse(r.respondido_at) : Date.now()
  return { limite: dia, vencido: fin > dia }
}

const PASOS = ['Cliente reporta problema', 'MAMAYS recibe el reporte', 'Administrador revisa', 'Responde al cliente', 'Registra solución', 'Cierra el reclamo']
function Flujo({ r }: { r?: Reclamo }) {
  const hecho = !r ? -1 : r.estado === 'cerrado' ? 5 : r.estado === 'respondido' ? 4 : 2
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold" aria-label="Flujo del reclamo" data-testid="flujo-reclamo">
      {PASOS.map((p, i) => (
        <li key={p} className="flex items-center gap-1.5">
          <span className={`rounded-full px-2.5 py-1 ${r ? (i <= hecho ? 'bg-guinda text-white' : 'bg-crema-200 text-gris') : 'bg-white text-cafe ring-1 ring-borde'}`}>{i + 1}. {p}</span>
          {i < PASOS.length - 1 && <span className="text-gris" aria-hidden>→</span>}
        </li>
      ))}
    </ol>
  )
}

export function ReclamosAdmin({ abrir }: { abrir?: string }) {
  const { toast } = useToast()
  const [d, setD] = useState<AdminReclamos | null>(null)
  const [fe, setFe] = useState<'todos' | EstadoReclamo>('pendiente')
  const [fc, setFc] = useState<'todos' | CategoriaReclamo>('todos')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(abrir ?? null)
  const cargar = useCallback(() => api.adminReclamos().then((x) => { setD(x); if (!x.items.some((r) => r.estado === 'pendiente')) setFe((f) => (f === 'pendiente' ? 'todos' : f)) }).catch((e) => toast(mensajeError(e), 'error')), [toast])
  useEffect(() => { cargar(); const t = setInterval(cargar, 20_000); return () => clearInterval(t) }, [cargar])
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (d?.items ?? []).filter((r) => (fe === 'todos' || r.estado === fe) && (fc === 'todos' || r.categoria === fc)
      && (!t || [r.order_code, r.comensal_name, r.mamita_name, r.comentario].some((x) => x.toLowerCase().includes(t))))
  }, [d, fe, fc, q])
  if (!d) return <Loading text="Cargando reclamos…" />
  const r = d.resumen
  const actual = d.items.find((x) => x.id === sel) ?? null
  const kpis: { k: 'todos' | EstadoReclamo; e: string; t: string; n: number; c: string }[] = [
    { k: 'pendiente', e: '🟠', t: 'Pendientes', n: r.pendientes, c: 'border-[#F5C08A]' },
    { k: 'respondido', e: '🔵', t: 'Respondidos', n: r.respondidos, c: 'border-[#9CC3EE]' },
    { k: 'cerrado', e: '🟢', t: 'Cerrados', n: r.cerrados, c: 'border-[#9AD7B3]' },
    { k: 'todos', e: '📋', t: 'Total de reclamos', n: r.total, c: 'border-borde' },
  ]
  return (
    <div className="space-y-4" data-testid="sup-reclamos">
      <div>
        <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-guinda">Gestión de reclamos</p>
        <h2 className="font-serif text-[28px] font-extrabold leading-tight text-tinta">Reclamos de comensales</h2>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="kpis-reclamos">
        {kpis.map((x) => (
          <button key={x.t} onClick={() => setFe(x.k)} aria-pressed={fe === x.k} className={`rounded-[22px] border-2 bg-white p-4 text-left transition ${x.c} ${fe === x.k ? 'shadow-[0_12px_26px_-16px_rgb(216_0_98/0.7)] ring-2 ring-guinda/30' : ''}`} data-testid={`kpi-reclamos-${x.k}`}>
            <span className="text-[22px]">{x.e}</span>
            <p className="mt-1 font-serif text-[34px] font-extrabold leading-none text-tinta">{x.n}</p>
            <p className="mt-1 text-[13px] font-bold text-cafe">{x.t}</p>
          </button>
        ))}
      </div>
      <div className="rounded-[22px] bg-white p-3 ring-1 ring-borde"><Flujo /></div>

      {/* filtros */}
      <div className="flex flex-wrap items-center gap-2" data-testid="filtros-reclamos">
        {(['todos', 'pendiente', 'respondido', 'cerrado'] as const).map((k) => (
          <button key={k} onClick={() => setFe(k)} aria-pressed={fe === k} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-bold ${fe === k ? 'border-guinda bg-guinda text-white' : 'border-borde bg-white text-cafe'}`}>
            {k === 'todos' ? 'Todos' : ESTADO[k].t}
          </button>
        ))}
        <select value={fc} onChange={(e) => setFc(e.target.value as typeof fc)} className="field-input !w-auto !py-1.5 text-[13px]" aria-label="Filtrar por problema" data-testid="filtro-problema">
          <option value="todos">Todos los problemas</option>
          {CATEGORIAS_RECLAMO.map((c) => <option key={c.k} value={c.k}>{c.emoji} {c.corto}</option>)}
        </select>
        <label className="relative ml-auto min-w-[220px] flex-1 md:max-w-[300px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field-input !py-2 !pl-9 text-[13.5px]" placeholder="Buscar pedido, cliente o mamita" aria-label="Buscar reclamos" />
        </label>
      </div>

      {lista.length === 0 ? <p className="rounded-[22px] bg-crema-200 p-6 text-center text-[14px] text-gris">{fe === 'pendiente' ? 'No hay reclamos pendientes de atención ✓' : 'No hay reclamos con este filtro.'}</p> : (
        <>
          {/* computadora / tablet: tabla */}
          <div className="hidden overflow-x-auto rounded-[22px] bg-white ring-1 ring-borde md:block">
            <table className="w-full min-w-[860px] text-left text-[12.5px]" data-testid="tabla-reclamos">
              <thead className="bg-crema-200 text-[11.5px] font-extrabold uppercase tracking-wider text-gris">
                <tr>{['N.º de pedido', 'Cliente', 'Mamita', 'Problema', 'Comentario', 'Foto', 'Reporte', 'Respuesta', 'Solución', 'Estado'].map((h) => <th key={h} className="px-2.5 py-2.5">{h}</th>)}</tr>
              </thead>
              <tbody>
                {lista.map((x) => {
                  const pz = plazo(x)
                  return (
                    <tr key={x.id} onClick={() => setSel(x.id)} className={`cursor-pointer border-t border-borde align-top hover:bg-guinda-50/50 ${x.estado === 'pendiente' ? 'bg-[#FFFAF3]' : ''}`} data-testid="fila-reclamo">
                      <td className="px-2.5 py-3 font-mono font-bold text-tinta">{x.order_code}</td>
                      <td className="px-2.5 py-3">{x.comensal_name}</td>
                      <td className="px-2.5 py-3">{x.mamita_name}</td>
                      <td className="whitespace-nowrap px-2.5 py-3 font-bold">{cat(x.categoria).emoji} {cat(x.categoria).corto}</td>
                      <td className="max-w-[170px] px-2.5 py-3 text-cafe">{x.comentario ? <span className="line-clamp-2">“{x.comentario}”</span> : <span className="text-gris">—</span>}</td>
                      <td className="whitespace-nowrap px-2.5 py-3">{x.foto_url ? '📷 Foto adjunta' : <span className="text-gris">Sin foto</span>}</td>
                      <td className="px-2.5 py-3">{fechaHora(x.created_at)}</td>
                      <td className="px-2.5 py-3">{x.respondido_at ? fechaHora(x.respondido_at) : <span className={`font-bold ${pz.vencido ? 'text-[#a32020]' : 'text-[#9a4f00]'}`}>{pz.vencido ? '⏰ Fuera de plazo' : 'Pendiente de respuesta'}</span>}</td>
                      <td className="px-2.5 py-3">{x.solucion ? sol(x.solucion) : <span className="text-gris">—</span>}</td>
                      <td className="px-2.5 py-3"><Estado e={x.estado} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {/* celular: tarjetas */}
          <div className="space-y-3 md:hidden">
            {lista.map((x) => (
              <button key={x.id} onClick={() => setSel(x.id)} className="w-full rounded-[22px] bg-white p-4 text-left ring-1 ring-borde" data-testid="tarjeta-reclamo">
                <div className="flex items-center justify-between gap-2"><b className="font-mono text-tinta">{x.order_code}</b><Estado e={x.estado} /></div>
                <p className="mt-1 text-[15px] font-extrabold">{cat(x.categoria).emoji} {cat(x.categoria).corto}</p>
                <p className="text-[13px] text-gris">{x.comensal_name} · {x.mamita_name} · {fechaHora(x.created_at)}</p>
                {x.comentario && <p className="mt-1 text-[13.5px] text-cafe">“{x.comentario}”</p>}
                <p className="mt-1 text-[12.5px] text-gris">{x.foto_url ? '📷 Foto adjunta' : 'Sin foto'} · {x.respondido_at ? `Respondido ${fechaHora(x.respondido_at)}` : 'Pendiente de respuesta'}</p>
              </button>
            ))}
          </div>
        </>
      )}
      {actual && <DetalleReclamo r={actual} onClose={() => setSel(null)} onCambio={cargar} />}
    </div>
  )
}

/* ---------------------- Detalle del reclamo ---------------------- */
function DetalleReclamo({ r, onClose, onCambio }: { r: Reclamo; onClose: () => void; onCambio: () => void }) {
  const { toast } = useToast()
  const c = cat(r.categoria)
  const sugerida = `Hola ${r.comensal_name.split(' ')[0]}, lamentamos lo ocurrido con tu pedido ${r.order_code} (${c.t.toLowerCase()}). `
  const [resp, setResp] = useState(r.respuesta || sugerida)
  const [solucion, setSolucion] = useState<SolucionReclamo | ''>(r.solucion)
  const [detalle, setDetalle] = useState(r.solucion_detalle)
  const [busy, setBusy] = useState<'' | 'responder' | 'cerrar'>('')
  const [verFoto, setVerFoto] = useState(false)
  useEffect(() => { setResp(r.respuesta || sugerida); setSolucion(r.solucion); setDetalle(r.solucion_detalle); setVerFoto(false) }, [r.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const cerrado = r.estado === 'cerrado'
  const pz = plazo(r)
  async function responder() {
    if (resp.trim().length < 5) return toast('Escribe la respuesta para el cliente', 'error')
    if (!solucion) return toast('Elige la solución ofrecida', 'error')
    setBusy('responder')
    try { await api.adminResponderReclamo(r.id, resp, solucion, detalle); toast('💬 Respuesta enviada al cliente'); onCambio() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }
  async function cerrar() {
    setBusy('cerrar')
    try { await api.adminCerrarReclamo(r.id); toast('✅ Reclamo cerrado'); onCambio() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy('') }
  }
  const Dato = ({ l, children, testid }: { l: string; children: React.ReactNode; testid?: string }) => (
    <div className="rounded-2xl bg-crema-200 px-3 py-2.5" data-testid={testid}><dt className="text-[11.5px] font-extrabold uppercase tracking-wider text-gris">{l}</dt><dd className="mt-0.5 text-[14.5px] font-bold text-tinta">{children}</dd></div>
  )
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose} role="dialog" aria-modal="true" aria-label="Detalle del reclamo">
      <div className="rise h-full w-full max-w-[620px] overflow-y-auto bg-white p-5 shadow-2xl lg:p-7" onClick={(e) => e.stopPropagation()} data-testid="detalle-reclamo">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-guinda">Reclamos de comensales</p>
            <h3 className="font-serif text-[26px] font-extrabold leading-tight">Detalle del reclamo</h3>
          </div>
          <div className="flex items-center gap-2"><Estado e={r.estado} /><button onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-crema"><X size={18} /></button></div>
        </div>
        <div className="mt-3"><Flujo r={r} /></div>
        <dl className="mt-4 grid grid-cols-2 gap-2">
          <Dato l="Cliente" testid="det-cliente">{r.comensal_name}</Dato>
          <Dato l="Pedido" testid="det-pedido"><span className="font-mono">#{r.order_code}</span></Dato>
          <Dato l="Mamita" testid="det-mamita">{r.mamita_name}</Dato>
          <Dato l="Problema" testid="det-problema">{c.emoji} {c.corto}</Dato>
          <Dato l="Fecha y hora" testid="det-fecha">{fechaHora(r.created_at)}</Dato>
          <Dato l="Plazo de respuesta">{new Date(pz.limite).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: 'short' })} antes de las {HORA_RESPUESTA_RECLAMO.texto}{pz.vencido && !r.respondido_at ? <span className="block text-[12.5px] text-[#a32020]">⏰ Fuera de plazo</span> : null}</Dato>
        </dl>
        <div className="mt-2 rounded-2xl bg-crema-200 px-3 py-2.5"><p className="text-[11.5px] font-extrabold uppercase tracking-wider text-gris">Comentario</p><p className="mt-0.5 text-[15px] text-tinta" data-testid="det-comentario">{r.comentario ? `“${r.comentario}”` : <span className="text-gris">(sin comentario)</span>}</p></div>
        <div className="mt-2 rounded-2xl bg-crema-200 px-3 py-2.5">
          <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-gris">Foto</p>
          {r.foto_url ? (verFoto ? <div className="mt-2" data-testid="det-foto"><VoucherImage ref_={r.foto_url} /></div>
            : <button onClick={() => setVerFoto(true)} className="mt-1 rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-guinda shadow-sm" data-testid="ver-foto-reclamo">📷 Ver foto</button>)
            : <p className="mt-0.5 text-[14px] text-gris">Sin foto</p>}
        </div>

        <section className="mt-5 rounded-[22px] border-2 border-guinda/20 p-4" aria-labelledby="atencion-t" data-testid="atencion-reclamo">
          <h4 id="atencion-t" className="text-[18px] font-extrabold text-tinta">Atención del reclamo</h4>
          <p className="mt-2 text-[13px] font-bold text-gris">Fecha y hora de respuesta</p>
          <p className="text-[15px] font-bold text-tinta" data-testid="det-fecha-respuesta">{r.respondido_at ? fechaHora(r.respondido_at) : <span className="text-[#9a4f00]">Pendiente de respuesta · se registra sola al responder</span>}</p>
          <label className="mt-3 block text-[13px] font-bold text-gris" htmlFor="resp-reclamo">Respuesta enviada al cliente</label>
          <textarea id="resp-reclamo" className="field-input mt-1 min-h-28 text-[14.5px]" maxLength={800} value={resp} onChange={(e) => setResp(e.target.value)} disabled={cerrado} data-testid="respuesta-reclamo" />
          <p className="mt-3 text-[13px] font-bold text-gris">Solución ofrecida</p>
          <div className="mt-1 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Solución ofrecida">
            {SOLUCIONES_RECLAMO.map((s) => (
              <button key={s.k} type="button" role="radio" aria-checked={solucion === s.k} disabled={cerrado} onClick={() => setSolucion(s.k)} data-testid={`solucion-${s.k}`}
                className={`rounded-2xl border-2 px-3 py-2.5 text-left text-[14px] font-bold ${solucion === s.k ? 'border-guinda bg-guinda-50 text-guinda' : 'border-borde bg-white text-cafe'} disabled:opacity-70`}>
                {solucion === s.k ? '◉' : '○'} {s.t}
              </button>
            ))}
          </div>
          {(solucion === 'otra' || detalle) && (
            <input className="field-input mt-2 text-[14px]" maxLength={300} value={detalle} onChange={(e) => setDetalle(e.target.value)} disabled={cerrado}
              placeholder={solucion === 'otra' ? 'Describe la solución' : 'Detalle (opcional)'} aria-label="Detalle de la solución" data-testid="detalle-solucion" />
          )}
          {!cerrado ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Button onClick={responder} loading={busy === 'responder'} data-testid="responder-cliente">💬 {r.respondido_at ? 'Actualizar respuesta' : 'Responder al cliente'}</Button>
              <Button variant="secondary" onClick={cerrar} loading={busy === 'cerrar'} disabled={r.estado !== 'respondido'} data-testid="cerrar-reclamo">✅ Marcar como cerrado</Button>
            </div>
          ) : <p className="mt-4 rounded-2xl bg-[#E6F7EE] p-3 text-[14px] font-bold text-[#1d6b41]" data-testid="reclamo-cerrado">🟢 Cerrado el {fechaHora(r.cerrado_at!)} · Solución: {sol(r.solucion)}{r.solucion_detalle ? ` (${r.solucion_detalle})` : ''}</p>}
          {r.estado === 'pendiente' && <p className="mt-2 text-[12px] text-gris">Para cerrarlo, primero responde al cliente y registra la solución.</p>}
        </section>
      </div>
    </div>
  )
}
