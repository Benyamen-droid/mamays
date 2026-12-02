import { useEffect, useMemo, useState } from 'react'
import { Award, Plus, ScrollText, Trash2, TrendingUp, UtensilsCrossed, X } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import type { Order, Review } from '../../lib/types'
import { Button, Card } from '../../components/ui'
import { Ollitas, TenedoresInput, Tenedores, nivel } from '../../components/Cocina'

/* ===================== MI DESEMPEÑO (calificación total en ollitas) ===================== */
export function MiDesempeno({ reviews, dishNames }: { reviews: Review[]; dishNames: Record<string, string> }) {
  const [orders, setOrders] = useState<Order[]>([])
  useEffect(() => { api.listMyOrders().then(setOrders).catch(() => {}) }, [])
  const d = useMemo(() => {
    const deMamita = reviews.filter((r) => r.kind === 'mamita' && r.rating != null)
    const dePlatos = reviews.filter((r) => r.kind === 'dish' && r.rating != null)
    const todas = [...deMamita]
    const prom = (xs: Review[]) => (xs.length ? xs.reduce((a, r) => a + r.rating!, 0) / xs.length : null)
    const dist = [5, 4, 3, 2, 1].map((k) => ({ k, n: deMamita.filter((r) => r.rating === k).length }))
    const porPlato = new Map<string, number[]>()
    for (const r of dePlatos) porPlato.set(r.dish_id!, [...(porPlato.get(r.dish_id!) ?? []), r.rating!])
    const platos = [...porPlato.entries()].map(([id, xs]) => ({ id, nombre: dishNames[id] ?? 'Plato', prom: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length }))
      .sort((a, b) => b.prom - a.prom || b.n - a.n)
    const entregados = orders.filter((o) => o.status === 'entregado')
    // últimos 30 días contra los 30 anteriores
    const ahora = Date.now(), dia = 864e5
    const p30 = prom(deMamita.filter((r) => ahora - +new Date(r.created_at) < 30 * dia))
    const p60 = prom(deMamita.filter((r) => { const t = ahora - +new Date(r.created_at); return t >= 30 * dia && t < 60 * dia }))
    return {
      general: prom(deMamita), platosProm: prom(dePlatos), total: todas.length, dist, max: Math.max(1, ...dist.map((x) => x.n)),
      altas: deMamita.length ? Math.round((deMamita.filter((r) => r.rating! >= 4).length / deMamita.length) * 100) : 0,
      platos, entregados: entregados.length, clientes: new Set(entregados.map((o) => o.comensal_id)).size, p30, p60,
    }
  }, [reviews, orders, dishNames])
  const n = d.general != null ? nivel(d.general) : null
  return (
    <section className="mt-6" aria-labelledby="desempeno" data-testid="desempeno">
      <h2 id="desempeno" className="flex items-center gap-2 font-serif text-2xl font-bold"><Award size={22} className="text-guinda" /> Mi desempeño</h2>
      <p className="text-xs text-gris">Tu calificación total en ollitas, según lo que dicen tus comensales</p>
      <Card className="mt-3 !p-0 overflow-hidden">
        <div className="flex items-center gap-4 p-4" style={{ background: n ? `${n.color}12` : undefined }}>
          <div className="text-center">
            <div className="font-serif text-[46px] font-bold leading-none" style={{ color: n?.color ?? '#6B5A5E' }} data-testid="desempeno-promedio">{d.general != null ? d.general.toFixed(1).replace('.', ',') : '—'}</div>
            <div className="text-[11px] font-bold text-gris">de 5 ollitas</div>
          </div>
          <div className="min-w-0 flex-1">
            <Ollitas value={d.general} size={22} etiqueta />
            <p className="mt-1 text-[12.5px] text-cafe">{d.general == null ? 'Aún no tienes calificaciones. ¡Tu primera ollita está por llegar!' : n!.texto === 'Alto' ? '¡Tu sazón conquista! Sigue así.' : n!.texto === 'Medio' ? 'Vas bien. Responde las opiniones y cuida la puntualidad.' : 'Lee las opiniones para saber qué mejorar.'}</p>
            {d.p30 != null && d.p60 != null && Math.abs(d.p30 - d.p60) >= 0.05 && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-bold" style={{ color: d.p30 >= d.p60 ? '#1F8A5B' : '#C62828' }}>
                <TrendingUp size={13} className={d.p30 >= d.p60 ? '' : 'rotate-180'} /> {d.p30 >= d.p60 ? '▲' : '▼'} {Math.abs(d.p30 - d.p60).toFixed(1).replace('.', ',')} frente al mes anterior
              </p>
            )}
          </div>
        </div>
        {/* distribución de ollitas: barras de un solo color, con su número */}
        <div className="space-y-1.5 border-t border-borde p-4" aria-label="Distribución de calificaciones">
          {d.dist.map(({ k, n: c }) => (
            <div key={k} className="flex items-center gap-2 text-[12px]">
              <span className="w-16 shrink-0 font-semibold text-cafe">{k} {k === 1 ? 'ollita' : 'ollitas'}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-crema-200"><span className="block h-full rounded-full bg-guinda" style={{ width: `${(c / d.max) * 100}%` }} /></span>
              <span className="w-7 text-right font-bold tabular-nums">{c}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-4 divide-x divide-borde border-t border-borde text-center">
          {[[String(d.total), 'calificaciones'], [`${d.altas}%`, 'con 4 o 5'], [String(d.entregados), 'entregados'], [String(d.clientes), 'comensales']].map(([v, l]) => (
            <div key={l} className="px-1 py-3"><div className="text-[17px] font-extrabold text-cafe">{v}</div><div className="text-[10.5px] leading-tight text-gris">{l}</div></div>
          ))}
        </div>
      </Card>
      {d.platos.length > 0 && (
        <Card className="mt-3">
          <div className="flex items-center justify-between"><b className="text-sm">Tus platitos con más tenedores</b>{d.platosProm != null && <span className="text-[11px] text-gris">promedio {d.platosProm.toFixed(1).replace('.', ',')}</span>}</div>
          <ol className="mt-2 space-y-1.5">
            {d.platos.slice(0, 5).map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 text-sm"><span className="w-5 text-center font-bold text-gris">{i + 1}</span><span className="min-w-0 flex-1 truncate">{p.nombre}</span><Tenedores value={p.prom} count={p.n} size={12} /></li>
            ))}
          </ol>
        </Card>
      )}
    </section>
  )
}

/* ===================== NORMAS DE MI CASA (para quienes comen en el hogar) ===================== */
const SUGERENCIAS = ['No ensuciar la mesa ni el piso', 'No tocar los objetos ni adornos de la casa', 'Lavarse las manos al llegar', 'Respetar el horario acordado',
  'No fumar ni traer bebidas alcohólicas', 'Quitarse los zapatos en la entrada', 'No ingresar a la cocina sin permiso', 'Cuidar a los niños que vengan contigo', 'Avisar si llegas tarde', 'Hablar en voz baja, hay vecinos']

export function NormasCasa() {
  const { profile, setProfile } = useAuth()
  const { toast } = useToast()
  const [normas, setNormas] = useState<string[]>(profile?.house_rules ?? [])
  const [nueva, setNueva] = useState('')
  const [busy, setBusy] = useState(false)
  const cambio = JSON.stringify(normas) !== JSON.stringify(profile?.house_rules ?? [])
  const agregar = (t: string) => {
    const x = t.trim().replace(/\s+/g, ' ')
    if (x.length < 3) return toast('Escribe una norma un poco más larga', 'error')
    if (x.length > 120) return toast('Máximo 120 letras por norma', 'error')
    if (normas.length >= 12) return toast('Puedes tener hasta 12 normas', 'error')
    if (normas.some((n) => n.toLowerCase() === x.toLowerCase())) return
    setNormas([...normas, x]); setNueva('')
  }
  async function guardar() {
    setBusy(true)
    try { const p = await api.updateProfile({ house_rules: normas }); setProfile(p); toast('Normas de tu casa guardadas') }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <section className="mt-6" aria-labelledby="normas" data-testid="normas-editor">
      <h2 id="normas" className="flex items-center gap-2 font-serif text-2xl font-bold"><ScrollText size={22} className="text-guinda" /> Normas de mi casa</h2>
      <p className="text-xs text-gris">Las verá el comensal que elija <b>comer en tu hogar</b>, y debe aceptarlas antes de pedir. Puedes cambiarlas cuando quieras.</p>
      <Card className="mt-3 !border-[#f3d4bf] !bg-[#fffaf5]">
        {normas.length === 0 ? <p className="text-sm text-gris">Aún no pusiste normas. Elige alguna sugerencia o escribe la tuya.</p> : (
          <ul className="space-y-2">
            {normas.map((r, i) => (
              <li key={r} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-sm">
                <span aria-hidden>🍽️</span><span className="flex-1">{r}</span>
                <button onClick={() => setNormas(normas.filter((_, k) => k !== i))} aria-label={`Quitar norma: ${r}`} className="grid h-8 w-8 place-items-center rounded-full text-gris hover:bg-crema"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex gap-2">
          <input className="field-input" value={nueva} onChange={(e) => setNueva(e.target.value)} maxLength={120} placeholder="Ej. No tocar las plantas del patio" aria-label="Nueva norma"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(nueva) } }} />
          <button onClick={() => agregar(nueva)} aria-label="Agregar norma" className="grid w-12 shrink-0 place-items-center rounded-[14px] bg-guinda text-white"><Plus size={20} /></button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGERENCIAS.filter((x) => !normas.includes(x)).slice(0, 6).map((x) => (
            <button key={x} onClick={() => agregar(x)} className="rounded-full border border-dashed border-guinda/40 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-guinda">+ {x}</button>
          ))}
        </div>
        {cambio && (
          <div className="mt-3 flex gap-2">
            <Button onClick={guardar} loading={busy} className="flex-1">Guardar normas</Button>
            <Button variant="secondary" full={false} onClick={() => setNormas(profile?.house_rules ?? [])} aria-label="Deshacer cambios"><X size={17} /></Button>
          </div>
        )}
      </Card>
    </section>
  )
}

/* ===================== CALIFICAR AL COMENSAL CON TENEDORES ===================== */
export function CalificarComensal({ o, yaDado, onDone }: { o: Order; yaDado?: number; onDone: (n: number) => void }) {
  const { toast } = useToast()
  const [v, setV] = useState(0)
  const [busy, setBusy] = useState(false)
  if (yaDado) return <div className="mt-3 flex items-center gap-2 rounded-2xl bg-crema-200 px-3 py-2 text-[13px]"><UtensilsCrossed size={15} className="text-cafe" /> Le diste <Tenedores value={yaDado} size={14} /></div>
  async function enviar() {
    setBusy(true)
    try { await api.calificarComensal(o.id, v); toast(`Gracias. Calificaste a ${o.comensal_name.split(' ')[0]} con ${v} ${v === 1 ? 'tenedor' : 'tenedores'}`); onDone(v) }
    catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-borde bg-[#fffaf5] p-3" data-testid="calificar-comensal">
      <div className="text-[13px] font-bold">¿Qué tal fue {o.comensal_name.split(' ')[0]} como comensal?</div>
      <p className="text-[11.5px] text-gris">Puntualidad, trato y cuidado {o.mode === 'en_casa' ? 'de tu hogar' : 'al recibir'}. Lo verán otras mamitas.</p>
      <div className="mt-1.5"><TenedoresInput value={v} onChange={setV} label={`Tenedores para ${o.comensal_name}`} /></div>
      {v > 0 && <Button className="mt-2" onClick={enviar} loading={busy}>Enviar {v} {v === 1 ? 'tenedor' : 'tenedores'}</Button>}
    </div>
  )
}
