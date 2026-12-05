import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ChevronRight, LocateFixed, Minus, Phone, Plus } from 'lucide-react'
import { api, mensajeError } from '../data'
import { useAuth, useToast } from '../context/AppContext'
import { COMISION_PCT, comisionDe, ZONAS } from '../lib/constants'
import { getMyLocation, type LatLng } from '../lib/route'
import { celularValido, primerNombre, soles } from '../lib/format'
import type { DishView, EstadoEvento, Evento, MamitaPublic, ResultadoDelivery, TipoEvento } from '../lib/types'
import { Avatar, Button, DishPhoto, EmptyState, Loading, PageTitle, Screen, Sheet } from '../components/ui'
import { VoucherImage } from '../components/orders'
import { Ollitas } from '../components/Cocina'
import { PagoPlinMamays } from './comensal/Checkout'

export const TIPOS_EVENTO: { k: TipoEvento; e: string; l: string }[] = [
  { k: 'cumpleanos', e: '🎂', l: 'Cumpleaños' }, { k: 'trabajo', e: '💼', l: 'Reunión de trabajo' },
  { k: 'graduacion', e: '🎓', l: 'Graduación' }, { k: 'otro', e: '🎉', l: 'Otro' },
]
const tipoDe = (k: TipoEvento) => TIPOS_EVENTO.find((t) => t.k === k)!
export const ESTADO_EVENTO: Record<EstadoEvento, { l: string; c: string }> = {
  solicitado: { l: 'Esperando a la mamita', c: 'bg-[#FFF4DA] text-[#8A5A00]' }, aceptado: { l: 'Aceptado · falta pagar', c: 'bg-guinda-50 text-guinda' },
  pago_enviado: { l: 'Pago enviado', c: 'bg-[#E8F0FF] text-[#2550A8]' }, pagado: { l: 'Pagado · ¡asegurado!', c: 'bg-[#E8F5EE] text-ok' },
  rechazado: { l: 'No aceptado', c: 'bg-[#F3F3F3] text-gris' }, cancelado: { l: 'Cancelado', c: 'bg-[#F3F3F3] text-gris' }, realizado: { l: 'Realizado 🎉', c: 'bg-[#E8F5EE] text-ok' },
}
const HORAS = Array.from({ length: 21 }, (_, i) => `${String(10 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const fechaBonita = (f: string) => new Date(f + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
const manana = () => { const d = new Date(Date.now() + 86_400_000); return d.toLocaleDateString('en-CA', { timeZone: 'America/Lima' }) }

function Pasos({ paso }: { paso: number }) {
  const ps = ['Tu evento', 'El menú', 'Dónde y cuándo']
  return (
    <ol className="mb-5 flex items-start" aria-label="Pasos">
      {ps.map((l, i) => (
        <li key={l} className="relative flex flex-1 flex-col items-center text-center" aria-current={i === paso ? 'step' : undefined}>
          {i > 0 && <span className={`absolute right-1/2 top-6 h-[3px] w-[calc(100%-56px)] -translate-x-7 rounded-full ${i <= paso ? 'bg-guinda' : 'bg-borde'}`} aria-hidden />}
          <span className={`relative z-[1] grid h-12 w-12 place-items-center rounded-full text-[18px] font-extrabold ${i < paso ? 'border-2 border-guinda bg-white text-guinda' : i === paso ? 'bg-guinda text-white shadow-[0_8px_18px_-6px_rgb(216_0_98/0.8)]' : 'border border-borde bg-white text-gris'}`}>
            {i < paso ? <Check size={20} strokeWidth={3} /> : i + 1}
          </span>
          <span className={`mt-1.5 text-[12px] font-bold ${i === paso ? 'text-guinda' : 'text-gris'}`}>{l}</span>
        </li>
      ))}
    </ol>
  )
}
const Caja = ({ icono, titulo, children }: { icono: string; titulo: string; children: React.ReactNode }) => (
  <section className="tarjeta p-4">
    <h2 className="mb-3 flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-[.08em] text-tinta"><span className="text-[18px]" aria-hidden>{icono}</span>{titulo}</h2>
    {children}
  </section>
)

/** Pedido para un EVENTO en 3 pasos: tu evento → el menú → dónde y cuándo */
export function EventoNuevo() {
  const { profile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [paso, setPaso] = useState(0)
  const [tipo, setTipo] = useState<TipoEvento | null>(null)
  const [tipoOtro, setTipoOtro] = useState('')
  const [personas, setPersonas] = useState(10)
  const [mamitas, setMamitas] = useState<MamitaPublic[]>([])
  const [platos, setPlatos] = useState<DishView[]>([])
  const [mamitaId, setMamitaId] = useState('')
  const [cat, setCat] = useState('Todos')
  const [menu, setMenu] = useState<Record<string, number>>({})
  const [zona, setZona] = useState(profile?.zone || 'Puno Centro')
  const [direccion, setDireccion] = useState(profile?.address ?? '')
  const [telefono, setTelefono] = useState(profile?.phone ?? '')
  const [fecha, setFecha] = useState(manana())
  const [hora, setHora] = useState('13:00')
  const [servicio, setServicio] = useState<'cocinera' | 'preparada'>('preparada')
  const [notas, setNotas] = useState('')
  const [loc, setLoc] = useState<LatLng | null>(null)
  const [cot, setCot] = useState<ResultadoDelivery | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { Promise.all([api.listMamitas(), api.listDishes()]).then(([m, d]) => { setMamitas(m); setPlatos(d) }).catch(() => {}) }, [])
  const deLaMamita = platos.filter((d) => d.mamita_id === mamitaId)
  const cats = ['Todos', ...new Set(deLaMamita.map((d) => d.category))]
  const elegidos = deLaMamita.filter((d) => menu[d.id])
  const totalPlatos = elegidos.reduce((a, d) => a + menu[d.id], 0)
  const subtotal = elegidos.reduce((a, d) => a + d.price * menu[d.id], 0)
  const mamita = mamitas.find((m) => m.id === mamitaId)

  // delivery / movilidad por distancia (misma tabla que los pedidos)
  useEffect(() => {
    if (paso !== 2 || !mamitaId || (!loc && direccion.trim().length < 5)) { setCot(null); return }
    let vivo = true
    const t = setTimeout(() => {
      api.cotizarDelivery({ mamita_ids: [mamitaId], lat: loc?.lat ?? null, lng: loc?.lng ?? null, direccion, zona }).then((r) => vivo && setCot(r)).catch(() => vivo && setCot(null))
    }, 700)
    return () => { vivo = false; clearTimeout(t) }
  }, [paso, mamitaId, loc?.lat, loc?.lng, direccion, zona])
  const c0 = cot?.cotizaciones[0]
  const movilidad = c0?.costo ?? 0
  const total = subtotal + movilidad

  function siguiente() {
    if (paso === 0) {
      if (!tipo) return toast('Elige qué tipo de evento es', 'error')
      if (tipo === 'otro' && tipoOtro.trim().length < 3) return toast('Cuéntanos qué celebras', 'error')
    }
    if (paso === 1) {
      if (!mamitaId) return toast('Elige la mamita que cocinará', 'error')
      if (totalPlatos < personas) return toast(`Faltan ${personas - totalPlatos} platitos para tus ${personas} invitados`, 'error')
    }
    setPaso(paso + 1); window.scrollTo(0, 0)
  }
  async function enviar() {
    if (direccion.trim().length < 5) return toast('Escribe la dirección del evento', 'error')
    if (!celularValido(telefono)) return toast('Celular de 9 dígitos que empiece en 9', 'error')
    if (c0?.fuera_de_zona) return toast(mensajeError(new Error('FUERA_DE_ZONA')), 'error')
    setBusy(true)
    try {
      const id = await api.crearEvento({
        mamita_id: mamitaId, tipo: tipo!, tipo_otro: tipoOtro, personas, servicio, menu: elegidos.map((d) => ({ dish_id: d.id, qty: menu[d.id] })),
        fecha, hora, zona, direccion, telefono: telefono.replace(/\D/g, ''), notas,
        lat: loc?.lat ?? cot?.lat ?? null, lng: loc?.lng ?? cot?.lng ?? null, cotizacion: c0?.cotizacion_id ?? null,
      })
      toast('¡Solicitud enviada! Te avisamos apenas la mamita responda 💗')
      nav(`/comensal/eventos?nuevo=${id}`, { replace: true })
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  return (
    <Screen nav={false} className="!pb-36">
      <Pasos paso={paso} />
      {paso === 0 && <>
        <h1 className="font-serif text-[30px] font-extrabold leading-tight">Cuéntanos sobre tu evento</h1>
        <p className="mb-4 text-gris">Dos preguntas, prometido 💗</p>
        <div className="space-y-4">
          <Caja icono="📋" titulo="¿Qué tipo de evento es?">
            <div className="grid grid-cols-2 gap-2.5" data-testid="tipos-evento">
              {TIPOS_EVENTO.map((t) => (
                <button key={t.k} type="button" aria-pressed={tipo === t.k} onClick={() => setTipo(t.k)}
                  className={`tile-ingrediente flex flex-col items-center gap-1.5 rounded-[18px] border-2 px-2 py-4 ${tipo === t.k ? 'border-guinda bg-guinda-50' : 'border-borde bg-white'}`}>
                  <span className="text-[30px]" aria-hidden>{t.e}</span><b className="text-[14px] text-tinta">{t.l}</b>
                </button>
              ))}
            </div>
            {tipo === 'otro' && <input className="field-input mt-3" placeholder="¿Qué celebras? Ej. bautizo, aniversario…" value={tipoOtro} onChange={(e) => setTipoOtro(e.target.value.slice(0, 60))} aria-label="¿Qué celebras?" />}
          </Caja>
          <Caja icono="👥" titulo="¿Para cuántas personas?">
            <div className="flex items-center gap-4">
              <button type="button" aria-label="Menos personas" onClick={() => setPersonas(Math.max(5, personas - 1))} className="grid h-12 w-12 place-items-center rounded-full bg-guinda-50 text-guinda"><Minus /></button>
              <input className="w-20 bg-transparent text-center text-[34px] font-extrabold text-tinta outline-none" inputMode="numeric" value={personas} aria-label="Número de personas"
                onChange={(e) => setPersonas(Math.min(200, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0)))} onBlur={() => setPersonas(Math.min(200, Math.max(5, personas)))} />
              <button type="button" aria-label="Más personas" onClick={() => setPersonas(Math.min(200, personas + 1))} className="grid h-12 w-12 place-items-center rounded-full bg-guinda text-white shadow-[0_8px_16px_-8px_rgb(216_0_98/0.9)]"><Plus /></button>
            </div>
            <p className="mt-2 text-[13px] text-gris">{personas} personas · de 5 a 200</p>
          </Caja>
        </div>
      </>}

      {paso === 1 && <>
        <h1 className="font-serif text-[30px] font-extrabold leading-tight">¿Qué vamos a cocinar?</h1>
        <p className="mb-4 text-gris">Armando el menú para {personas} personas · {tipo === 'otro' ? tipoOtro : tipoDe(tipo!).l}</p>
        <div className="space-y-4">
          <Caja icono="👩‍🍳" titulo="¿Qué mamita cocinará?">
            <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1" data-testid="mamitas-evento">
              {mamitas.map((m) => (
                <button key={m.id} type="button" aria-pressed={mamitaId === m.id} onClick={() => { setMamitaId(m.id); setMenu({}); setCat('Todos') }}
                  className={`flex w-[92px] shrink-0 flex-col items-center gap-1 rounded-[18px] border-2 p-2 ${mamitaId === m.id ? 'border-guinda bg-guinda-50' : 'border-transparent'}`}>
                  <Avatar name={m.full_name} url={m.avatar_url} size={56} />
                  <b className="line-clamp-1 text-[12.5px] text-tinta">{primerNombre(m.full_name)}</b>
                  <Ollitas value={m.rating} compacto size={13} />
                </button>
              ))}
            </div>
          </Caja>
          {mamitaId && (
            <section className="tarjeta p-4">
              <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
                {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}
                  className={`min-h-[40px] shrink-0 rounded-full px-4 text-[14px] font-bold ${cat === c ? 'bg-guinda text-white' : 'border border-borde bg-white text-tinta'}`}>{c}</button>)}
              </div>
              {deLaMamita.length === 0 ? <p className="text-sm text-gris">{primerNombre(mamita?.full_name ?? '')} aún no tiene platitos publicados.</p> : (
                <div className="grid grid-cols-2 gap-3" data-testid="menu-evento">
                  {deLaMamita.filter((d) => cat === 'Todos' || d.category === cat).map((d) => {
                    const q = menu[d.id] ?? 0
                    return (
                      <article key={d.id} className={`overflow-hidden rounded-[18px] border-2 bg-white ${q ? 'border-guinda' : 'border-borde'}`}>
                        <DishPhoto src={d.photos[0]} alt={d.name} className="h-24 w-full object-cover" />
                        <div className="p-2.5">
                          <b className="line-clamp-2 text-[13.5px] leading-tight text-tinta">{d.name}</b>
                          <div className="text-[12.5px] font-extrabold text-guinda">{soles(d.price)} <span className="font-normal text-gris">c/u</span></div>
                          {q ? (
                            <div className="mt-2 flex items-center justify-between">
                              <button type="button" aria-label={`Menos ${d.name}`} onClick={() => setMenu((m) => { const n = { ...m }; if (q <= 1) delete n[d.id]; else n[d.id] = q - 1; return n })} className="grid h-8 w-8 place-items-center rounded-full bg-guinda-50 text-guinda"><Minus size={15} /></button>
                              <input className="w-12 bg-transparent text-center text-[16px] font-extrabold outline-none" inputMode="numeric" value={q} aria-label={`Cantidad de ${d.name}`}
                                onChange={(e) => { const v = Math.min(300, Number(e.target.value.replace(/\D/g, '')) || 0); setMenu((m) => ({ ...m, [d.id]: v })) }} />
                              <button type="button" aria-label={`Más ${d.name}`} onClick={() => setMenu((m) => ({ ...m, [d.id]: Math.min(300, q + 1) }))} className="grid h-8 w-8 place-items-center rounded-full bg-guinda text-white"><Plus size={15} /></button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => setMenu((m) => ({ ...m, [d.id]: Math.max(1, personas - totalPlatos) }))} className="mt-2 w-full rounded-full border-2 border-guinda py-1.5 text-[13px] font-extrabold text-guinda">+ Agregar</button>
                          )}
                          {q > 0 && <p className="mt-1 text-center text-[11px] font-bold text-guinda">✓ Agregado</p>}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          )}
          {mamitaId && (
            <div className={`rounded-[18px] px-4 py-3 text-[14px] font-bold ${totalPlatos >= personas ? 'bg-[#E8F5EE] text-ok' : 'bg-guinda-50 text-guinda'}`} data-testid="cuenta-platos">
              {totalPlatos} de {personas} platitos · {soles(subtotal)}{totalPlatos < personas ? ` · faltan ${personas - totalPlatos}` : ' · ¡alcanza para todos! 🎉'}
            </div>
          )}
        </div>
      </>}

      {paso === 2 && <>
        <h1 className="font-serif text-[30px] font-extrabold leading-tight">Últimos datos</h1>
        <p className="mb-4 text-gris">¿Dónde y cuándo nos necesitas?</p>
        <div className="space-y-4">
          <Caja icono="📍" titulo="Ubicación y horario">
            <div className="space-y-2.5">
              <label className="block"><span className="mb-1 block text-[13px] font-bold">Distrito o zona</span>
                <select className="field-input" value={zona} onChange={(e) => setZona(e.target.value)}>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></label>
              <input className="field-input" placeholder="Ej: Jr. Lima 450, Puno" value={direccion} onChange={(e) => setDireccion(e.target.value)} aria-label="Dirección del evento" />
              <button type="button" onClick={async () => { try { setLoc(await getMyLocation()); toast('Ubicación lista 📍') } catch (e) { toast(mensajeError(e), 'error') } }}
                className="inline-flex items-center gap-1.5 text-[13px] font-bold text-guinda"><LocateFixed size={15} /> {loc ? 'Usando tu ubicación actual' : 'Usar mi ubicación actual'}</button>
              <div className="flex gap-2">
                <span className="grid w-16 shrink-0 place-items-center rounded-2xl bg-guinda-50 font-bold text-tinta">+51</span>
                <input className="field-input" inputMode="tel" placeholder="987123456" value={telefono} onChange={(e) => setTelefono(e.target.value)} aria-label="Celular de contacto" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" className="field-input" min={manana()} value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha del evento" />
                <select className="field-input" value={hora} onChange={(e) => setHora(e.target.value)} aria-label="Hora del evento">{HORAS.map((h) => <option key={h}>{h}</option>)}</select>
              </div>
            </div>
          </Caja>
          <Caja icono="🏠" titulo="¿Cómo prefieres el servicio?">
            <div className="space-y-2.5" data-testid="servicio-evento">
              {([['cocinera', '👩‍🍳', 'Cocinera a domicilio', 'La mamita va a tu local y cocina ahí, en el momento'], ['preparada', '📦', 'Comida ya preparada', 'Te entregamos los platos listos para servir']] as const).map(([k, e, t, sub]) => (
                <button key={k} type="button" aria-pressed={servicio === k} onClick={() => setServicio(k)}
                  className={`flex w-full flex-col items-center gap-1 rounded-[18px] border-2 px-3 py-4 text-center ${servicio === k ? 'border-guinda bg-guinda-50' : 'border-borde bg-white'}`}>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-[24px] shadow-sm" aria-hidden>{e}</span>
                  <b className="text-[15px] text-tinta">{t}</b><span className="text-[12.5px] text-gris">{sub}</span>
                </button>
              ))}
            </div>
          </Caja>
          <Caja icono="📝" titulo="¿Algo más que debamos saber?">
            <textarea className="field-input min-h-20" placeholder="Ej. 3 invitados son vegetarianos, sin ají para los niños…" value={notas} onChange={(e) => setNotas(e.target.value.slice(0, 500))} aria-label="Notas para la mamita" />
          </Caja>
          <section className="tarjeta p-4" data-testid="resumen-evento">
            <h2 className="font-serif text-[19px] font-bold">Tu evento con {primerNombre(mamita?.full_name ?? '')}</h2>
            <p className="text-[13px] text-gris">{tipo === 'otro' ? tipoOtro : tipoDe(tipo!).l} · {personas} personas · {fechaBonita(fecha)}, {hora}</p>
            <ul className="mt-2 space-y-0.5 text-[13.5px]">{elegidos.map((d) => <li key={d.id} className="flex justify-between"><span>{menu[d.id]} × {d.name}</span><span>{soles(d.price * menu[d.id])}</span></li>)}</ul>
            <div className="mt-2 flex justify-between border-t border-borde pt-2 text-[14px]"><span className="text-gris">{servicio === 'cocinera' ? 'Movilidad de la mamita' : 'Delivery'}{c0?.km != null ? ` · ${String(c0.km).replace('.', ',')} km` : ''}</span><span>{c0?.fuera_de_zona ? '—' : soles(movilidad)}</span></div>
            <div className="mt-2 flex items-center justify-between rounded-[16px] bg-guinda-50 px-3 py-2.5"><b>Total</b><b className="text-[22px] text-guinda" data-testid="total-evento">{soles(total)}</b></div>
            <p className={`mt-2 text-[12px] ${c0?.fuera_de_zona ? 'font-bold text-[#a32020]' : 'text-gris'}`}>{c0?.fuera_de_zona ? 'Esa dirección está fuera de la zona de la mamita.' : '💗 Aún no pagas nada: pagas el total UNA sola vez, cuando la mamita acepte tu evento.'}</p>
          </section>
        </div>
      </>}

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[480px] gap-3 border-t border-borde bg-white px-4 py-3 safe-bottom" data-flotante>
        <Button variant="tertiary" className="flex-1" onClick={() => (paso === 0 ? nav(-1) : (setPaso(paso - 1), window.scrollTo(0, 0)))}>← {paso === 0 ? 'Inicio' : 'Anterior'}</Button>
        {paso < 2
          ? <Button className="flex-1" onClick={siguiente}>Siguiente →</Button>
          : <Button className="flex-1" onClick={enviar} loading={busy}>Enviar solicitud</Button>}
      </div>
    </Screen>
  )
}

function TarjetaEvento({ e, children }: { e: Evento; children?: React.ReactNode }) {
  const t = tipoDe(e.tipo)
  return (
    <article className="tarjeta overflow-hidden" data-testid="evento">
      <div className="flex items-start gap-3 p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-[26px]" aria-hidden>{t.e}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><b className="text-[15px]">{e.tipo === 'otro' ? e.tipo_otro || 'Evento' : t.l}</b><span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${ESTADO_EVENTO[e.status].c}`}>{ESTADO_EVENTO[e.status].l}</span></div>
          <p className="text-[12.5px] text-gris">{fechaBonita(e.fecha)} · {e.hora} · {e.personas} personas · {e.servicio === 'cocinera' ? '👩‍🍳 Cocinera a domicilio' : '📦 Comida preparada'}</p>
          <p className="text-[12px] text-gris">{e.code}</p>
        </div>
      </div>
      <div className="border-t border-borde px-4 py-3 text-[13.5px]">
        <ul className="space-y-0.5">{e.menu.map((i) => <li key={i.dish_id} className="flex justify-between"><span>{i.qty} × {i.name}</span><span>{soles(i.unit_price * i.qty)}</span></li>)}</ul>
        <div className="mt-1 flex justify-between text-gris"><span>{e.servicio === 'cocinera' ? 'Movilidad' : 'Delivery'}{e.km != null ? ` · ${String(e.km).replace('.', ',')} km` : ''}</span><span>{soles(e.delivery_cost)}</span></div>
        <div className="mt-1 flex justify-between text-[15px] font-extrabold"><span>Total</span><span className="text-guinda">{soles(e.total)}</span></div>
        {e.motivo && <p className="mt-1 text-[12.5px] text-gris">Motivo: {e.motivo}</p>}
      </div>
      {children}
    </article>
  )
}

/** Comensal: mis eventos, pagar cuando la mamita acepta, cancelar */
export function MisEventos() {
  const { toast } = useToast()
  const [params] = useSearchParams()
  const [es, setEs] = useState<Evento[] | null>(null)
  const [pagar, setPagar] = useState<Evento | null>(null)
  const cargar = () => api.misEventos().then(setEs).catch(() => setEs([]))
  useEffect(() => { cargar(); const t = setInterval(cargar, 15000); return () => clearInterval(t) }, [])
  const nuevo = params.get('nuevo')
  return (
    <Screen>
      <PageTitle eyebrow="Celebra con MAMAYS" title="Mis eventos 🎉" text="Cumpleaños, reuniones y graduaciones con comida de casa.">
        <Link to="/comensal/eventos/nuevo" className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-[13.5px] font-extrabold text-guinda">+ Pedir para un evento</Link>
      </PageTitle>
      {nuevo && <p className="mb-3 rounded-2xl bg-[#E8F5EE] p-3 text-[13.5px] text-ok">✅ Tu solicitud llegó a la mamita. Te avisamos apenas responda; recién ahí pagas.</p>}
      {es === null ? <Loading /> : es.length === 0 ? (
        <EmptyState icon={<span className="text-[34px]">🎉</span>} title="Aún no tienes eventos" text="Pide comida casera para tu cumpleaños, reunión o graduación." action={<Link to="/comensal/eventos/nuevo"><Button>Pedir para un evento</Button></Link>} />
      ) : (
        <div className="space-y-3">{es.map((e) => (
          <TarjetaEvento key={e.id} e={e}>
            {(e.status === 'aceptado' || e.status === 'solicitado') && (
              <div className="flex gap-2 border-t border-borde p-3">
                {e.status === 'aceptado' && <Button className="flex-1" onClick={() => setPagar(e)} data-testid="pagar-evento">Pagar {soles(e.total)}</Button>}
                <Button variant="tertiary" className={e.status === 'aceptado' ? '!w-auto' : 'flex-1'} onClick={async () => { try { await api.eventoEstado(e.id, 'cancelado'); toast('Evento cancelado', 'info'); cargar() } catch (x) { toast(mensajeError(x), 'error') } }}>Cancelar</Button>
              </div>
            )}
          </TarjetaEvento>
        ))}</div>
      )}
      {pagar && <PagarEvento e={pagar} onClose={() => setPagar(null)} onListo={() => { setPagar(null); cargar() }} />}
    </Screen>
  )
}

function PagarEvento({ e, onClose, onListo }: { e: Evento; onClose: () => void; onListo: () => void }) {
  const { toast } = useToast()
  return (
    <Sheet open onClose={onClose} title={`Pagar tu evento · ${soles(e.total)}`}>
      <p className="mb-3 text-[13.5px] text-gris">Un solo pago por Yape o Plin a MAMAYS por todo: platitos {soles(e.subtotal)} + {e.servicio === 'cocinera' ? 'movilidad' : 'delivery'} {soles(e.delivery_cost)}.</p>
      <PagoPlinMamays total={e.total} pedidos={[]} onError={() => {}}
        enviar={(voucher, codigo) => api.eventoEstado(e.id, 'pago_enviado', { payment_method: 'plin_manual', voucher, codigo })}
        onSent={() => { toast('¡Pago enviado! La mamita lo confirmará 💗'); onListo() }} />
    </Sheet>
  )
}

/** Mamita: solicitudes de eventos — aceptar, confirmar pago, marcar realizado */
export function MamitaEventos() {
  const { toast } = useToast()
  const [es, setEs] = useState<Evento[] | null>(null)
  const [rechazar, setRechazar] = useState<Evento | null>(null)
  const [motivo, setMotivo] = useState('')
  const [com, setCom] = useState(COMISION_PCT)
  const cargar = () => api.misEventos().then(setEs).catch(() => setEs([]))
  useEffect(() => { cargar(); api.comisionPct().then((p) => setCom(p > 2 ? p : COMISION_PCT)).catch(() => {}); const t = setInterval(cargar, 15000); return () => clearInterval(t) }, [])
  const accion = async (e: Evento, s: EstadoEvento, extra?: { motivo?: string }) => {
    try { await api.eventoEstado(e.id, s, extra); toast(s === 'aceptado' ? '¡Aceptaste el evento! Le avisamos al comensal para que pague.' : s === 'pagado' ? 'Pago confirmado ✅' : s === 'realizado' ? '¡Evento realizado! 🎉' : 'Listo', s === 'rechazado' ? 'info' : 'ok'); cargar() }
    catch (x) { toast(mensajeError(x), 'error') }
  }
  const pendientes = useMemo(() => (es ?? []).filter((e) => ['solicitado', 'pago_enviado'].includes(e.status)).length, [es])
  return (
    <Screen>
      <PageTitle eyebrow="Pedidos para eventos" title="Celebraciones con tu sazón 🎉" text={pendientes ? `Tienes ${pendientes} por revisar.` : 'Cumpleaños, reuniones y graduaciones que te piden.'} />
      {es === null ? <Loading /> : es.length === 0 ? (
        <EmptyState icon={<span className="text-[34px]">🎉</span>} title="Aún no te piden eventos" text="Cuando un comensal te elija para su evento, aparecerá aquí." />
      ) : (
        <div className="space-y-3">{es.map((e) => {
          return (
            <TarjetaEvento key={e.id} e={e}>
              <div className="border-t border-borde px-4 py-3 text-[13px]">
                <p><b>{e.comensal_name}</b> · {e.zona}</p>
                <p className="text-gris">{e.direccion}</p>
                <a href={`tel:+51${e.telefono}`} className="mt-1 inline-flex items-center gap-1 font-bold text-guinda"><Phone size={14} /> {e.telefono.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}</a>
                {e.notas && <p className="mt-1 rounded-xl bg-crema-200 px-3 py-2">“{e.notas}”</p>}
                <p className="mt-2 rounded-xl bg-guinda-50 px-3 py-2">Platitos {soles(e.subtotal)} · MAMAYS ({com} %) − {soles(e.comision || comisionDe(e.subtotal, com))} · <b className="text-guinda">para ti {soles(e.subtotal - (e.comision || comisionDe(e.subtotal, com)) + e.delivery_cost)}</b></p>
                {e.voucher_url && <div className="mt-2"><p className="mb-1 font-bold">Constancia de pago ({e.payment_method === 'plin_manual' ? 'Plin a MAMAYS' : 'Yape'}){e.codigo_pago ? <> · código <span className="font-mono tracking-wider">{e.codigo_pago}</span></> : null}</p><VoucherImage ref_={e.voucher_url} /></div>}
              </div>
              <div className="flex gap-2 border-t border-borde p-3">
                {e.status === 'solicitado' && <><Button className="flex-1" onClick={() => accion(e, 'aceptado')} data-testid="aceptar-evento">Aceptar</Button><Button variant="tertiary" className="flex-1" onClick={() => { setRechazar(e); setMotivo('') }}>No puedo</Button></>}
                {(e.status === 'pago_enviado' || e.status === 'aceptado') && <Button className="flex-1" variant={e.status === 'aceptado' ? 'secondary' : 'primary'} onClick={() => accion(e, 'pagado')} data-testid="confirmar-pago-evento">{e.status === 'aceptado' ? 'Ya me pagó (confirmar)' : 'Confirmar pago'}</Button>}
                {e.status === 'pagado' && <Button className="flex-1" variant="secondary" onClick={() => accion(e, 'realizado')}>Marcar como realizado</Button>}
              </div>
            </TarjetaEvento>
          )
        })}</div>
      )}
      <Sheet open={!!rechazar} onClose={() => setRechazar(null)} title="¿No puedes atender este evento?">
        <p className="text-sm text-gris">Cuéntale con cariño por qué (opcional). Le avisamos al comensal.</p>
        <textarea className="field-input mt-3 min-h-20" placeholder="Ej. ese día ya tengo otro evento" value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" />
        <div className="mt-4 space-y-2">
          <Button variant="danger" onClick={() => { const e = rechazar!; setRechazar(null); accion(e, 'rechazado', { motivo }) }}>No puedo atenderlo</Button>
          <Button variant="tertiary" onClick={() => setRechazar(null)}>Volver</Button>
        </div>
      </Sheet>
    </Screen>
  )
}

/** Tarjeta de invitación en el inicio del comensal */
export function BannerEventos() {
  return (
    <Link to="/comensal/eventos/nuevo" className="tarjeta mt-4 flex items-center gap-3 p-4" data-testid="banner-eventos">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-[30px]" aria-hidden>🎉</span>
      <span className="min-w-0 flex-1"><b className="block font-serif text-[17px] leading-tight text-tinta">¿Tienes un evento?</b><span className="text-[12.5px] text-gris">Cumpleaños, reunión o graduación: una mamita cocina para todos.</span></span>
      <ChevronRight className="text-guinda" />
    </Link>
  )
}
