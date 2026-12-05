import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Activity, BadgePercent, Bike, X, ChefHat, Download, KeyRound, Lightbulb, Phone, ReceiptText, ShoppingBag, TrendingDown, TrendingUp, Users, Wallet } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useToast } from '../../context/AppContext'
import type { AdminDatos } from '../../lib/types'
import { analizar, fechaCorta, pedidosCSV } from '../../lib/analitica'
import { soles } from '../../lib/format'
import { ALIADOS, ZONAS } from '../../lib/delivery'
import { Button, Eyebrow, Loading, Screen } from '../../components/ui'
import { useConfirmar } from '../../components/Confirmar'

const PERIODOS = [{ d: 7, t: '7 días' }, { d: 30, t: '30 días' }, { d: 90, t: '90 días' }, { d: 365, t: '1 año' }]
const TABS = [['resumen', 'Resumen'], ['ventas', 'Ventas'], ['comensales', 'Comensales'], ['platos', 'Platos'], ['mamitas', 'Mamitas']] as const
type Tab = (typeof TABS)[number][0]
const pct = (x: number) => `${Math.round(x * 100)} %`
const solesCorto = (v: number) => (v >= 1000 ? `S/ ${(v / 1000).toFixed(1).replace('.', ',')} mil` : `S/ ${Math.round(v)}`)

/* ---------------- gráficos (una sola serie, un solo color, tooltip al tocar/pasar) ---------------- */
type Barra = { key: string; eje: string; titulo: string; valor: number; detalle?: string; marca?: 'alto' | 'bajo' }
function BarrasV({ datos, formato, etiqueta, alto = 150, cadaEje = 1, testid }: { datos: Barra[]; formato: (v: number) => string; etiqueta: string; alto?: number; cadaEje?: number; testid?: string }) {
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(1, ...datos.map((d) => d.valor))
  const activo = sel != null ? datos[sel] : null
  return (
    <figure className="m-0" aria-label={etiqueta} data-testid={testid}>
      <div className="mb-1 flex h-9 items-end justify-between text-[11px] text-gris">
        {activo ? (
          <div className="rounded-lg bg-tinta px-2.5 py-1 text-[12px] text-white" role="status"><b>{activo.titulo}</b> · {formato(activo.valor)}{activo.detalle ? ` · ${activo.detalle}` : ''}</div>
        ) : <span>Toca una barra para ver el detalle</span>}
        <span>máx. {formato(max)}</span>
      </div>
      <div className="relative flex items-end gap-[2px] border-b border-borde" style={{ height: alto }} onMouseLeave={() => setSel(null)}>
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-borde/80" aria-hidden />
        {datos.map((d, i) => (
          <button key={d.key} type="button" onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}
            aria-label={`${d.titulo}: ${formato(d.valor)}${d.detalle ? `, ${d.detalle}` : ''}${d.marca === 'alto' ? ', de las más altas' : d.marca === 'bajo' ? ', de las más bajas' : ''}`}
            className="relative flex h-full min-w-0 flex-1 items-end justify-center">
            {d.marca && <span className="absolute text-[9px] font-extrabold text-tinta" style={{ bottom: `calc(${(d.valor / max) * 100}% + 2px)` }} aria-hidden>{d.marca === 'alto' ? '▲' : '▼'}</span>}
            <span className={`block w-full max-w-[28px] rounded-t-[4px] transition ${sel === i ? 'bg-guinda-700' : 'bg-guinda'}`} style={{ height: `${Math.max(d.valor ? 2 : 0, (d.valor / max) * 100)}%` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[9.5px] text-gris" aria-hidden>
        {datos.map((d, i) => <span key={d.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{i % cadaEje === 0 ? d.eje : ''}</span>)}
      </div>
    </figure>
  )
}
function BarrasH({ filas, formato, etiqueta }: { filas: { clave: string; valor: number; detalle?: string }[]; formato: (v: number) => string; etiqueta: string }) {
  const max = Math.max(1, ...filas.map((f) => f.valor))
  return (
    <ul className="space-y-2" aria-label={etiqueta}>
      {filas.map((f) => (
        <li key={f.clave} className="text-[13px]">
          <div className="flex justify-between gap-2"><span className="truncate font-semibold">{f.clave}</span><span className="whitespace-nowrap font-bold">{formato(f.valor)}</span></div>
          <div className="mt-1 h-2 rounded-full bg-guinda-50"><div className="h-2 rounded-full bg-guinda" style={{ width: `${(f.valor / max) * 100}%` }} /></div>
          {f.detalle && <div className="mt-0.5 text-[11.5px] text-gris">{f.detalle}</div>}
        </li>
      ))}
    </ul>
  )
}
const Card = ({ titulo, icon, children, extra }: { titulo: string; icon?: ReactNode; children: ReactNode; extra?: ReactNode }) => (
  <section className="rounded-[20px] border border-borde bg-white p-4" aria-label={titulo}>
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold">{icon}{titulo}</h2>{extra}</div>
    {children}
  </section>
)
const Kpi = ({ label, valor, nota, testid }: { label: string; valor: string; nota?: string; testid?: string }) => (
  <div className="rounded-2xl border border-borde bg-white p-3">
    <div className="text-[11px] font-semibold text-gris">{label}</div>
    <div className="mt-0.5 text-lg font-extrabold text-tinta" data-testid={testid}>{valor}</div>
    {nota && <div className="text-[11px] text-gris">{nota}</div>}
  </div>
)

/* ---------------- panel ---------------- */
export function AdminPanel({ modo = 'todo' }: { modo?: 'todo' | 'reportes' | 'config' }) {
  const { toast } = useToast()
  const [dias, setDias] = useState(30)
  const [tab, setTab] = useState<Tab>('resumen')
  const [datos, setDatos] = useState<AdminDatos | null>(null)
  const [rango, setRango] = useState({ desde: 0, hasta: 0 })
  const [pctNuevo, setPctNuevo] = useState('')
  const [contacto, setContacto] = useState({ whatsapp: '', horario: '', nombre: '' })
  const [guardandoContacto, setGuardandoContacto] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [verTabla, setVerTabla] = useState(false)

  const load = useCallback(async () => {
    const hasta = Date.now() + 86400_000
    const desde = Date.now() - dias * 86400_000
    setDatos(null)
    try {
      const d = await api.adminDatos(new Date(desde).toISOString(), new Date(hasta).toISOString())
      setRango({ desde, hasta: Date.now() }); setDatos(d); setPctNuevo(String(d.comision_pct ?? 15)); if (d.contacto) setContacto(d.contacto)
    } catch (e) { toast(mensajeError(e), 'error') }
  }, [dias, toast])
  useEffect(() => { load() }, [load])
  const a = useMemo(() => (datos ? analizar(datos, rango.desde, rango.hasta) : null), [datos, rango])

  const [confirmacion, confirmar] = useConfirmar()
  function guardarComision() {
    const n = Number(pctNuevo.replace(',', '.'))
    confirmar({
      titulo: 'Cambiar la comisión de MAMAYS',
      detalle: <>La comisión pasa del <b>{datos?.comision_pct ?? 15} %</b> al <b>{n} %</b> del precio de los platitos (la mamá recibe el {100 - n} %). Se aplica a los pedidos que se entreguen desde ahora.</>,
      accion: async () => {
        setGuardando(true)
        try { const p = await api.adminSetComision(n); toast(`Comisión actualizada al ${p} %. Se aplica a los próximos pedidos entregados.`); load() }
        catch (e) { toast(mensajeError(e), 'error') } finally { setGuardando(false) }
      },
    })
  }
  async function guardarContacto() {
    setGuardandoContacto(true)
    try { await api.adminSetContacto(contacto); toast('Contacto guardado. Las mamás ya lo ven en su guía.'); load() }
    catch (e) { toast(mensajeError(e), 'error') } finally { setGuardandoContacto(false) }
  }
  function descargar() {
    if (!datos) return
    const blob = new Blob([pedidosCSV(datos.pedidos)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const el = document.createElement('a'); el.href = url; el.download = `mamays-pedidos-${dias}dias.csv`; el.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const configCards = datos && (
    <>
              <Card titulo="Comisión de MAMAYS" icon={<BadgePercent size={17} className="text-guinda" />}>
        <p className="text-[13px] text-gris"><b>Porcentaje del precio de los platitos</b> que retiene MAMAYS; la mamá recibe el resto. El delivery no entra: se paga directo al aliado. Ejemplo con 15 %: plato de S/ 15 → MAMAYS S/ 2.25 y la mamá S/ 12.75. El cambio se aplica a los pedidos que se entreguen desde ahora.</p>
        <div className="mt-3 flex items-center gap-2">
          <label className="relative flex-1"><span className="sr-only">Comisión de MAMAYS en porcentaje</span>
            <input className="field-input !pr-10" inputMode="decimal" value={pctNuevo} onChange={(e) => setPctNuevo(e.target.value)} aria-label="Comisión de MAMAYS en porcentaje" data-testid="comision-pct" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-gris">%</span></label>
          <Button full={false} onClick={guardarComision} loading={guardando} disabled={!(Number(pctNuevo.replace(',', '.')) >= 2 && Number(pctNuevo.replace(',', '.')) <= 30) || Number(pctNuevo.replace(',', '.')) === (datos.comision_pct ?? 15)}>Guardar</Button>
        </div>
        {!(Number(pctNuevo.replace(',', '.')) >= 2 && Number(pctNuevo.replace(',', '.')) <= 30) && <p className="mt-1 text-xs font-semibold text-[#b42323]">La comisión debe estar entre 2 % y 30 %.</p>}
      </Card>

      <Card titulo="Delivery con aliados" icon={<Bike size={17} className="text-guinda" />}>
        <p className="text-[13px] text-gris">El delivery lo hacen los aliados para todas las mamitas. El costo sale de la zona de entrega (se detecta sola y el comensal puede cambiarla).</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="aliados-config">
          {ALIADOS.map((a) => (
            <div key={a.id} className="rounded-2xl border border-borde p-3 text-[13px]">
              <div className="flex items-center gap-2"><img src={a.logo} alt="" className="h-8 w-8 rounded-lg object-contain" /><b>{a.nombre}</b></div>
              <p className="mt-1 text-gris">{a.telefonoTexto} · {a.horario}</p>
              <p className="mt-1">{ZONAS.filter((z) => a.tarifas[z.id] != null).map((z) => `${z.nombre} ${soles(a.tarifas[z.id]!)}`).join(' · ')}</p>
            </div>
          ))}
        </div>
      </Card>

      <AyudaClave />

      <Card titulo="Contacto para las mamás" icon={<Phone size={17} className="text-guinda" />}>
        <p className="text-[13px] text-gris">Aparece en la última tarjeta de la guía de bienvenida. Si dejas un dato vacío, esa línea no se muestra.</p>
        <div className="mt-3 space-y-2">
          <input className="field-input" inputMode="tel" placeholder="WhatsApp de MAMAYS (ej. 951 234 567)" value={contacto.whatsapp} onChange={(e) => setContacto({ ...contacto, whatsapp: e.target.value })} aria-label="WhatsApp de MAMAYS" data-testid="contacto-wa" />
          <input className="field-input" placeholder="Atención (ej. lunes a sábado, 8:00 a. m. a 6:00 p. m.)" value={contacto.horario} onChange={(e) => setContacto({ ...contacto, horario: e.target.value })} aria-label="Días y horas de atención" data-testid="contacto-horario" />
          <input className="field-input" placeholder="Nombre de contacto (persona del equipo)" value={contacto.nombre} onChange={(e) => setContacto({ ...contacto, nombre: e.target.value })} aria-label="Nombre de contacto" data-testid="contacto-nombre" />
        </div>
        <Button className="mt-3" onClick={guardarContacto} loading={guardandoContacto} data-testid="guardar-contacto">Guardar contacto</Button>
      </Card>
    </>
  )
  if (modo === 'config') return !datos ? <Loading /> : <div className="space-y-4" data-testid="config-mamays">{configCards}{confirmacion}</div>
  const cuerpo = (
    <>

      <div className="mt-4 flex gap-1.5" role="radiogroup" aria-label="Periodo">
        {PERIODOS.map((p) => (
          <button key={p.d} role="radio" aria-checked={dias === p.d} onClick={() => setDias(p.d)}
            className={`flex-1 rounded-full border py-1.5 text-[13px] font-bold ${dias === p.d ? 'border-guinda bg-guinda text-white' : 'border-borde bg-white text-cafe'}`}>{p.t}</button>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4" role="tablist">
        {TABS.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-[13px] font-bold ${tab === k ? 'bg-guinda text-white' : 'bg-crema-200 text-cafe'}`}>{t}</button>
        ))}
      </div>

      {!a || !datos ? <Loading /> : (
        <div className="mt-4 space-y-4">
          {tab === 'resumen' && (
            <>
              <section className="rounded-[24px] bg-gradient-to-br from-coral to-guinda p-5 text-white" aria-label="Ingreso de MAMAYS">
                <div className="text-[12px] font-semibold text-white/85">MAMAYS recibe ({a.kpis.pctComision} % del precio de cada plato vendido)</div>
                <div className="mt-0.5 text-[38px] font-extrabold leading-none" data-testid="ingreso-mamays">{soles(a.kpis.comision)}</div>
                <div className="mt-2 text-[12.5px] text-white/90">de {soles(a.kpis.ventasPlatos)} en platos · ingreso neto {soles(a.kpis.neto)} (descuentos de monedas: {soles(a.kpis.descuentos)})</div>
              </section>
              <div className="grid grid-cols-2 gap-2.5">
                <Kpi label="Ventas totales (cobrado)" valor={soles(a.kpis.cobrado)} nota={a.kpis.deliveryAliados > 0 ? `aparte: ${soles(a.kpis.deliveryAliados)} de delivery pagado directo a los aliados` : `incluye ${soles(a.kpis.delivery)} de delivery`} testid="ventas-totales" />
                <Kpi label="Pedidos entregados" valor={String(a.kpis.pedidos)} nota={`${a.kpis.enCurso} en curso · ${pct(a.kpis.tasaPerdidos)} perdidos`} testid="pedidos-entregados" />
                <Kpi label="Ticket promedio" valor={soles(a.kpis.ticket)} nota={`${a.kpis.platosVendidos} platos vendidos`} />
                <Kpi label="Para las mamitas" valor={soles(a.kpis.paraMamitas)} nota="platos − comisión + delivery" />
                <Kpi label="Comensales activos" valor={String(a.kpis.comensalesActivos)} nota={`de ${datos.usuarios.comensales} registrados`} />
                <Kpi label="Mamitas que vendieron" valor={String(a.kpis.mamitasActivas)} nota={`de ${datos.usuarios.mamitas} · ${datos.usuarios.platos} platos activos`} />
              </div>

              <Card titulo="Ventas por día" icon={<TrendingUp size={17} className="text-guinda" />}
                extra={<button onClick={() => setVerTabla(!verTabla)} className="text-xs font-bold text-guinda underline">{verTabla ? 'Ver gráfico' : 'Ver tabla'}</button>}>
                {verTabla ? (
                  <div className="max-h-72 overflow-y-auto"><table className="w-full text-[12.5px]"><thead><tr className="text-left text-gris"><th className="py-1">Día</th><th>Pedidos</th><th className="text-right">Ventas</th></tr></thead>
                    <tbody>{[...a.porDia].reverse().map((d) => <tr key={d.dia} className="border-t border-borde"><td className="py-1">{fechaCorta(d.dia)}</td><td>{d.pedidos}</td><td className="text-right">{soles(d.ventas)}</td></tr>)}</tbody></table></div>
                ) : (
                  <BarrasV testid="grafico-dias" etiqueta="Ventas por día" formato={soles} cadaEje={Math.ceil(a.porDia.length / 7)}
                    datos={a.porDia.map((d) => ({ key: d.dia, eje: fechaCorta(d.dia).split(' ')[1], titulo: fechaCorta(d.dia), valor: d.ventas, detalle: `${d.pedidos} pedidos`,
                      marca: a.altos.some((x) => x.dia === d.dia) ? 'alto' as const : a.bajos.some((x) => x.dia === d.dia) ? 'bajo' as const : undefined }))} />
                )}
                <p className="mt-2 text-[12px] text-gris">Promedio: {soles(a.promedioDia)} por día. ▲ días más altos · ▼ días más bajos.</p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-[#e8f5ee] p-3 text-[12.5px] text-[#1d6b41]" data-testid="dias-altos"><div className="flex items-center gap-1 font-bold"><TrendingUp size={14} /> Ventas altas</div>
                    {a.altos.map((d) => <div key={d.dia}>{fechaCorta(d.dia)} · <b>{soles(d.ventas)}</b></div>)}</div>
                  <div className="rounded-2xl bg-[#fde8e8] p-3 text-[12.5px] text-[#8f1f1f]" data-testid="dias-bajos"><div className="flex items-center gap-1 font-bold"><TrendingDown size={14} /> Ventas bajas</div>
                    {a.bajos.map((d) => <div key={d.dia}>{fechaCorta(d.dia)} · <b>{soles(d.ventas)}</b></div>)}</div>
                </div>
              </Card>

              {a.hallazgos.length > 0 && (
                <Card titulo="Lo más importante" icon={<Lightbulb size={17} className="text-guinda" />}>
                  <ul className="space-y-1.5 text-[13.5px]" data-testid="hallazgos">{a.hallazgos.map((h) => <li key={h} className="flex gap-2"><span aria-hidden>•</span><span>{h}</span></li>)}</ul>
                </Card>
              )}

              {datos.interacciones && Object.keys(datos.interacciones).length > 0 && (
                <Card titulo="Interacciones registradas" icon={<Activity size={17} className="text-guinda" />}>
                  <p className="mb-2 text-[12.5px] text-gris">Todo lo que pasa en la app queda guardado en la base de datos (tabla <code>interactions</code>).</p>
                  <BarrasH etiqueta="Interacciones por tipo" formato={(v) => `${v}`} filas={Object.entries(datos.interacciones).sort((x, y) => y[1] - x[1]).slice(0, 8)
                    .map(([k, v]) => ({ clave: k.replace(/_/g, ' '), valor: v, detalle: '' }))} />
                </Card>
              )}

              {modo === 'todo' && configCards}
              <button onClick={descargar} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-borde bg-white py-3 text-sm font-bold text-cafe"><Download size={16} /> Descargar pedidos (CSV para Excel)</button>
            </>
          )}

          {tab === 'ventas' && (
            <>
              <Card titulo="Por día de la semana (promedio)" icon={<ReceiptText size={17} className="text-guinda" />}>
                <BarrasV testid="grafico-semana" etiqueta="Ventas promedio por día de la semana" formato={soles} alto={130}
                  datos={a.semana.map((d) => ({ key: d.dia, eje: d.dia, titulo: `Los ${d.largo}`, valor: d.promedio, detalle: `${d.pedidos} pedidos en total` }))} />
              </Card>
              <Card titulo="¿A qué hora piden?" icon={<ShoppingBag size={17} className="text-guinda" />}>
                <BarrasV testid="grafico-horas" etiqueta="Pedidos por hora del día" formato={(v) => `${v} pedidos`} alto={120} cadaEje={2}
                  datos={a.porHora.filter((h) => h.hora >= 7 && h.hora <= 21).map((h) => ({ key: String(h.hora), eje: `${h.hora}h`, titulo: `${h.hora}:00 – ${h.hora + 1}:00`, valor: h.pedidos, detalle: soles(h.ventas) }))} />
                <div className="mt-3"><BarrasH etiqueta="Pedidos por franja horaria" formato={(v) => `${v} pedidos`} filas={a.porFranja.map((f) => ({ clave: f.clave, valor: f.pedidos, detalle: soles(f.ventas) }))} /></div>
              </Card>
              <Card titulo="Medios de pago" icon={<Wallet size={17} className="text-guinda" />}>
                <BarrasH etiqueta="Pedidos por medio de pago" formato={(v) => `${v} pedidos`} filas={a.pagos.map((p) => ({ clave: p.clave, valor: p.pedidos, detalle: `${soles(p.ventas)} · ${pct(p.pedidos / Math.max(1, a.kpis.pedidos))}` }))} />
              </Card>
              <Card titulo="Cómo reciben su pedido" icon={<ShoppingBag size={17} className="text-guinda" />}>
                <BarrasH etiqueta="Pedidos por modalidad" formato={(v) => `${v} pedidos`} filas={a.modos.map((p) => ({ clave: p.clave, valor: p.pedidos, detalle: `${soles(p.ventas)} · ${pct(p.pedidos / Math.max(1, a.kpis.pedidos))}` }))} />
              </Card>
            </>
          )}

          {tab === 'comensales' && (
            <>
              <Card titulo="Los que más piden" icon={<Users size={17} className="text-guinda" />}>
                <ol className="divide-y divide-borde" data-testid="top-comensales">
                  {a.comensales.slice(0, 10).map((c, i) => (
                    <li key={c.id} className="py-2.5 text-[13px]">
                      <div className="flex items-center gap-2"><span className="w-5 font-extrabold text-gris">{i + 1}</span><b className="flex-1">{c.nombre}</b><b>{c.pedidos} pedidos</b></div>
                      <div className="pl-7 text-[12px] text-gris">{soles(c.gasto)} gastado · ticket {soles(c.ticket)} · {c.segmento}</div>
                      <div className="pl-7 text-[12px] text-gris">Le gusta: {c.platoFavorito} ({c.categoriaFavorita}) · {c.franjaFavorita.split(' (')[0].toLowerCase()} · {c.modoFavorito.toLowerCase()} · {c.pagoFavorito}{c.alergias.length ? ` · alergia: ${c.alergias.join(', ')}` : ''}</div>
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-[12px] text-gris">El 20 % de comensales que más compra genera el {pct(a.pareto)} de las ventas.</p>
              </Card>
              {([['Por frecuencia de compra', a.tipos.frecuencia], ['Por horario en que piden', a.tipos.horario], ['Por tipo de comida favorita', a.tipos.gusto],
                ['Por cómo reciben', a.tipos.modalidad], ['Por alergias', a.tipos.alergias], ['Por zona', a.tipos.zona]] as const).map(([t, g]) => (
                <Card key={t} titulo={`Tipos de comensales: ${t.toLowerCase()}`} icon={<Users size={17} className="text-guinda" />}>
                  <BarrasH etiqueta={t} formato={(v) => `${v} ${v === 1 ? 'comensal' : 'comensales'}`}
                    filas={g.map((x) => ({ clave: x.clave, valor: x.extra ?? 0, detalle: `${x.pedidos} pedidos · ${soles(x.ventas)} (${pct(x.ventas / Math.max(1, a.kpis.cobrado))} de las ventas)` }))} />
                </Card>
              ))}
            </>
          )}

          {tab === 'platos' && (
            <>
              <Card titulo="Tipos de platos que más se venden" icon={<ChefHat size={17} className="text-guinda" />}>
                <BarrasH etiqueta="Ventas por categoría" formato={soles}
                  filas={a.categorias.map((c) => ({ clave: c.clave, valor: c.ventas, detalle: `${c.extra} platos · ${pct(c.ventas / Math.max(1, a.kpis.ventasPlatos))} de las ventas` }))} />
              </Card>
              <Card titulo="Platos más pedidos" icon={<ChefHat size={17} className="text-guinda" />}>
                <ol className="divide-y divide-borde" data-testid="top-platos">
                  {a.topPlatos.slice(0, 10).map((p, i) => (
                    <li key={p.clave} className="flex items-center gap-2 py-2 text-[13px]"><span className="w-5 font-extrabold text-gris">{i + 1}</span>
                      <span className="flex-1"><b>{p.clave}</b><span className="block text-[11.5px] text-gris">{p.categoria}</span></span>
                      <span className="text-right"><b>{p.extra} und.</b><span className="block text-[11.5px] text-gris">{soles(p.ventas)}</span></span></li>
                  ))}
                </ol>
              </Card>
            </>
          )}

          {tab === 'mamitas' && (
            <Card titulo="Ventas por mamita" icon={<ChefHat size={17} className="text-guinda" />}>
              <ul className="divide-y divide-borde" data-testid="tabla-mamitas">
                {a.mamitas.map((m) => (
                  <li key={m.id} className="py-2.5 text-[13px]">
                    <div className="flex justify-between"><b>{m.nombre}</b><b>{soles(m.ventas)}</b></div>
                    <div className="text-[12px] text-gris">{m.pedidos} pedidos · {m.rating ? `★ ${m.rating.toFixed(1)}` : 'sin calificar'} · {m.cancelados} perdidos</div>
                    <div className="text-[12px] text-gris">Para ella: <b className="text-cafe">{soles(m.paraElla)}</b> · comisión MAMAYS: <b className="text-cafe">{soles(m.comision)}</b></div>
                  </li>
                ))}
              </ul>
              <div className="mt-3"><BarrasH etiqueta="Ventas de platos por mamita" formato={solesCorto} filas={a.mamitas.map((m) => ({ clave: m.nombre, valor: m.ventas }))} /></div>
            </Card>
          )}
          {datos.pedidos.length === 0 && <p className="text-center text-sm text-gris">No hay pedidos en este periodo.</p>}
        </div>
      )}
    </>
  )
  if (modo === 'reportes') return <div data-testid="reportes-mamays">{cuerpo}{confirmacion}</div>
  return (
    <Screen nav={false}>
      <Eyebrow>Administrador</Eyebrow>
      <h1 className="mt-1 font-serif text-[30px] font-bold leading-tight">Panel de ventas</h1>
      <p className="text-sm text-gris">Cómo se está vendiendo en MAMAYS y cuánto recibe la app.</p>
      {cuerpo}
      {confirmacion}
    </Screen>
  )
}

/** El admin pone una contraseña nueva a quien la olvidó (mamá con celular o comensal con correo) */
/** v5.0 · Tabla de tarifas de delivery por distancia (la usa la app para calcular el delivery sola) */
export function TarifasDelivery() {
  const { toast } = useToast()
  const [confirmacion, confirmar] = useConfirmar()
  const [t, setT] = useState<{ hasta_km: string; costo: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.tarifaDelivery().then((x) => setT(x.map((r) => ({ hasta_km: String(r.hasta_km), costo: String(r.costo) })))).catch(() => setT([])) }, [])
  const num = (v: string) => Number(v.replace(',', '.'))
  function guardar() {
    const tabla = t!.map((r) => ({ hasta_km: num(r.hasta_km), costo: num(r.costo) }))
    confirmar({
      titulo: 'Cambiar las tarifas de delivery',
      detalle: <><p>Desde ahora el delivery se cobrará así:</p><ul className="mt-2 space-y-1">{tabla.map((r, i) => <li key={i}>• {i === 0 ? '0' : tabla[i - 1].hasta_km}–{r.hasta_km} km: <b>{soles(r.costo)}</b></li>)}</ul></>,
      accion: async () => {
        setBusy(true)
        try { await api.adminSetTarifaDelivery(tabla); toast('Tarifas de delivery guardadas') }
        catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
      },
    })
  }
  return (
    <Card titulo="Delivery por distancia" icon={<Bike size={17} className="text-guinda" />}>
      <p className="text-[13px] text-gris">La app mide la distancia por calles entre la zona de la mamita y la dirección del comensal, y cobra según esta tabla. Más lejos del último tramo: <b>fuera de zona</b>.</p>
      {!t ? <p className="mt-2 text-sm text-gris">Cargando…</p> : (
        <div className="mt-3 space-y-2" data-testid="tarifas-delivery">
          {t.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="w-12 shrink-0 text-gris">{i === 0 ? 'Hasta' : 'hasta'}</span>
              <label className="relative flex-1"><input className="field-input !pr-10" inputMode="decimal" value={r.hasta_km} aria-label={`Tramo ${i + 1}: hasta km`} onChange={(e) => setT(t.map((x, k) => (k === i ? { ...x, hasta_km: e.target.value } : x)))} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-gris">km</span></label>
              <label className="relative flex-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-gris">S/</span><input className="field-input !pl-10" inputMode="decimal" value={r.costo} aria-label={`Tramo ${i + 1}: costo`} onChange={(e) => setT(t.map((x, k) => (k === i ? { ...x, costo: e.target.value } : x)))} /></label>
              <button type="button" aria-label={`Quitar tramo ${i + 1}`} disabled={t.length === 1} onClick={() => setT(t.filter((_, k) => k !== i))} className="grid h-10 w-10 place-items-center rounded-full text-gris disabled:opacity-30"><X size={16} /></button>
            </div>
          ))}
          {t.length < 10 && <button type="button" onClick={() => setT([...t, { hasta_km: String((num(t.at(-1)?.hasta_km ?? '0') || 0) + 3), costo: String((num(t.at(-1)?.costo ?? '0') || 0) + 2) }])} className="text-sm font-bold text-guinda">+ Agregar tramo</button>}
          <Button onClick={guardar} loading={busy}>Guardar tarifas</Button>
        </div>
      )}
      {confirmacion}
    </Card>
  )
}

function AyudaClave() {
  const { toast } = useToast()
  const [dato, setDato] = useState('')
  const [nueva, setNueva] = useState('')
  const [busy, setBusy] = useState(false)
  const [hecho, setHecho] = useState<{ nombre: string; rol: string; ingresa_con: string; clave: string } | null>(null)
  async function guardar() {
    setBusy(true); setHecho(null)
    try { const r = await api.adminRestablecerClave(dato, nueva); setHecho({ ...r, clave: nueva }); setNueva('') }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <Card titulo="Ayudar a entrar (olvidó su contraseña)" icon={<KeyRound size={17} className="text-guinda" />}>
      <p className="text-[13px] text-gris">Escribe el <b>celular</b> de la mamá o el <b>correo</b> del comensal y una contraseña nueva. Luego díctasela por WhatsApp o llamada.</p>
      <div className="mt-3 space-y-2">
        <input className="field-input" placeholder="Celular (9XX XXX XXX) o correo" value={dato} onChange={(e) => setDato(e.target.value)} aria-label="Celular o correo de la cuenta" data-testid="ayuda-dato" />
        <input className="field-input" placeholder="Contraseña nueva (mínimo 6)" value={nueva} onChange={(e) => setNueva(e.target.value)} aria-label="Contraseña nueva" data-testid="ayuda-clave" />
      </div>
      <Button className="mt-3" onClick={guardar} loading={busy} disabled={!dato.trim() || nueva.length < 6} data-testid="ayuda-guardar">Poner contraseña nueva</Button>
      {hecho && (
        <p className="mt-3 rounded-xl bg-[#e8f5ee] px-3 py-2 text-sm text-cafe" data-testid="ayuda-listo">
          ✅ Listo: <b>{hecho.nombre}</b> ({hecho.rol}) ya puede entrar con {hecho.ingresa_con === 'celular' ? 'su celular' : <b>{hecho.ingresa_con}</b>} y la contraseña <b>{hecho.clave}</b>.
        </p>
      )}
    </Card>
  )
}
