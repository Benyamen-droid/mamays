import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, CircleCheck, Copy, DoorOpen, Plus, ScrollText, ShieldCheck, ShoppingBag, Store, Trash2, Truck, TriangleAlert, Users } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { lineKey, useAuth, useCart, useToast } from '../../context/AppContext'
import type { CartLine, DishView, MamitaPublic, Order, OrderMode, PaymentMethod, Redemption } from '../../lib/types'
import { celularValido, primerNombre, soles } from '../../lib/format'
import { OrderItems, OrderTotals, ReservaCountdown } from '../../components/orders'
import { BackButton, Button, Card, DishPhoto, EmptyState, Eyebrow, Field, ImagePicker, Loading, PageTitle, Screen, Segmented, Sheet, Stepper } from '../../components/ui'
import { OllitaCarita } from '../../components/OllitaAsistente'
import { iconoExtra, iconosDe } from '../../lib/ingredientes'
import { PAGO_MAMAYS, TERMINOS_HOGAR, TERMINOS_VERSION, ZONA_COORDS } from '../../lib/constants'
import { getMyLocation, type LatLng } from '../../lib/route'
import { DeliveryAliados, type ElegidoDelivery } from '../../components/DeliveryAliados'
import { aliadoPorId, tarifaAliado, zonaPorId } from '../../lib/delivery'
import { AdornosColgantes } from '../../components/Navidad'
import { PagoDeliveryAliado, deliveryDirecto } from '../../components/PagoDelivery'
import qrPlin from '../../assets/pago/plin-mamays.png'

/* ===================== CARRITO ===================== */
type Row = { line: CartLine; d: DishView }
export function CartPage() {
  const { profile } = useAuth()
  const cart = useCart()
  const nav = useNavigate()
  const { toast } = useToast()
  const [dishes, setDishes] = useState<Record<string, DishView | null>>({})
  const [mamitas, setMamitas] = useState<Record<string, MamitaPublic | null>>({})
  const [mode, setMode] = useState<OrderMode>('delivery')
  // v7.0: todos los pagos van al número de MAMAYS (por Yape o Plin)
  const pay: PaymentMethod = 'plin_manual'
  const [address, setAddress] = useState(profile?.address ?? '')
  const [deliveryLoc, setDeliveryLoc] = useState<LatLng | null>(null)
  const [locBusy, setLocBusy] = useState(false)
  async function compartirUbicacion() {
    setLocBusy(true)
    try { setDeliveryLoc(await getMyLocation()) } catch (e) { toast(mensajeError(e), 'error') } finally { setLocBusy(false) }
  }
  const [forOther, setForOther] = useState(false)
  const [receiver, setReceiver] = useState({ name: '', phone: '' })
  const [notes, setNotes] = useState('')
  const [guests, setGuests] = useState(1)
  const [termsOk, setTermsOk] = useState(false)
  const [termsOpen, setTermsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [cupones, setCupones] = useState<Redemption[]>([])
  const [cupon, setCupon] = useState('')
  const [entrega, setEntrega] = useState<ElegidoDelivery>({ aliado: '', zona: '', zonaDetectada: '' })
  // sin GPS, la zona se adivina con el barrio del perfil (el comensal puede ajustarla en el mapa)
  const zonaPerfil = profile?.zone ? ZONA_COORDS[profile.zone] : undefined
  const punto: LatLng | null = deliveryLoc ?? (zonaPerfil ? { lat: zonaPerfil[0], lng: zonaPerfil[1] } : null)

  useEffect(() => { api.listRedemptions().then((r) => setCupones(r.filter((c) => c.status === 'activo' && c.kind !== 'obsequio'))).catch(() => {}) }, [])
  useEffect(() => {
    let on = true
    ;(async () => {
      const entries = await Promise.all(cart.lines.map(async (l) => [l.dish_id, await api.getDish(l.dish_id).catch(() => null)] as const))
      if (!on) return
      const ds = Object.fromEntries(entries)
      setDishes(ds)
      const ids = [...new Set(entries.map(([, d]) => d?.mamita_id).filter((x): x is string => !!x))]
      const ms = await Promise.all(ids.map(async (id) => [id, await api.getMamita(id).catch(() => null)] as const))
      if (!on) return
      setMamitas(Object.fromEntries(ms))
      setLoaded(true)
    })()
    return () => { on = false }
    // solo al entrar o al cambiar los platos del carrito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.lines.map((l) => l.dish_id).join()])

  const rows = cart.lines.map((l) => ({ line: l, d: dishes[l.dish_id] }))
  const valid = rows.filter((r) => r.d) as Row[]
  // Un grupo por mamita (cada una prepara y entrega lo suyo); el orden es el del carrito
  const grupos = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of valid) m.set(r.d.mamita_id, [...(m.get(r.d.mamita_id) ?? []), r])
    return [...m.entries()].map(([mamita_id, rs]) => ({ mamita_id, rows: rs }))
  }, [valid])
  const varias = grupos.length > 1
  const allowDelivery = valid.every((r) => r.d.delivery_mode !== 'recojo')
  const allowRecojo = valid.every((r) => r.d.delivery_mode !== 'delivery')
  const allowCasa = !varias && valid.length > 0 && valid.every((r) => r.d.dine_in)
  useEffect(() => {
    const ok = { delivery: allowDelivery, recojo: allowRecojo, en_casa: allowCasa }
    if (!ok[mode]) setMode(allowDelivery ? 'delivery' : allowRecojo ? 'recojo' : 'en_casa')
  }, [allowDelivery, allowRecojo, allowCasa, mode])

  const extrasDe = (d: DishView, ids: string[] = []) => d.extras.filter((x) => ids.includes(x.id))
  const unitPrice = (d: DishView, ids?: string[]) => d.price + extrasDe(d, ids).reduce((a, x) => a + x.price, 0)
  const subDe = (rs: Row[]) => rs.reduce((a, r) => a + unitPrice(r.d, r.line.extras) * r.line.qty, 0)
  // v7.0: el delivery lo hace un aliado (Nodo Delivery o DeliBoy) y se cobra según la zona; cada pedido (mamita) lleva el suyo
  const delivDe = (rs: Row[]) => (mode !== 'delivery' || !rs.length || !entrega.aliado || !entrega.zona ? 0 : tarifaAliado(entrega.aliado, entrega.zona) ?? 0)
  const subtotal = subDe(valid)
  const deliveryCost = grupos.reduce((a, g) => a + delivDe(g.rows), 0)
  // el cupón se aplica al primer pedido (mismo cálculo que el servidor)
  const cup = cupones.find((c) => c.id === cupon)
  // v7.0: con «delivery gratis», MAMAYS devuelve el costo del delivery como descuento en los platitos (el delivery se paga al aliado)
  const descuento = !cup || !grupos[0] ? 0 : cup.kind === 'delivery_gratis' ? (mode === 'delivery' ? Math.min(delivDe(grupos[0].rows), subDe(grupos[0].rows)) : 0) : Math.min(cup.value, subDe(grupos[0].rows))
  // v7.0: lo que se paga a MAMAYS son solo los platitos; el delivery se paga DIRECTO al aliado
  const deliveryDirectoCarrito = mode === 'delivery'
  const total = subtotal - descuento + (deliveryDirectoCarrito ? 0 : deliveryCost)
  const problems = useMemo(() => rows.flatMap((r) => {
    if (!r.d) return ['Un plato de tu carrito ya no existe.']
    if (r.d.available < r.line.qty) return [r.d.available === 0 ? `${r.d.name} se agotó.` : `De ${r.d.name} solo quedan ${r.d.available}.`]
    return []
  }), [rows])
  const alergias = profile?.allergies ?? []
  const choques = valid.flatMap((r) => r.d.allergens.filter((a) => alergias.includes(a)).map((a) => `${r.d.name}: ${a}`))
  const alergenosPedido = valid.filter((r) => r.d.allergens.length).map((r) => ({ name: r.d.name, list: r.d.allergens }))
  const nombreMamita = (id: string) => mamitas[id]?.full_name ?? valid.find((r) => r.d.mamita_id === id)?.d.mamita_name ?? 'Mamita'

  async function submit() {
    if (!grupos.length) return
    if (mode === 'delivery' && address.trim().length < 5) return toast('Escribe la dirección de entrega', 'error')
    if (mode === 'delivery' && !entrega.zona) return toast(mensajeError(new Error('ELIGE_ZONA_DELIVERY')), 'error')
    if (mode === 'delivery' && !entrega.aliado) return toast(mensajeError(new Error('ELIGE_ALIADO_DELIVERY')), 'error')
    if (forOther && (receiver.name.trim().length < 3 || !celularValido(receiver.phone))) return toast('Completa nombre y celular de quien recibe', 'error')
    if (!allowDelivery && !allowRecojo && !allowCasa) return toast('Estos platos no comparten modalidad de entrega. Quita alguno o pídelos por separado.', 'error')
    if (cup?.kind === 'delivery_gratis' && mode !== 'delivery') return toast('El cupón “Delivery gratis” solo sirve con delivery', 'error')
    if (mode === 'en_casa' && !termsOk) { setTermsOpen(true); return toast('Acepta los términos de seguridad para comer en el hogar', 'error') }
    setBusy(true)
    try {
      const ids = await api.placeOrders({
        groups: grupos.map((g) => ({ mamita_id: g.mamita_id, items: g.rows.map((r) => ({ dish_id: r.d.id, qty: r.line.qty, extras: r.line.extras ?? [] })) })),
        mode, payment_method: pay, coupon: cup?.id ?? null,
        guests: mode === 'en_casa' ? guests : 1,
        delivery_lat: mode === 'delivery' ? deliveryLoc?.lat ?? null : null, delivery_lng: mode === 'delivery' ? deliveryLoc?.lng ?? null : null,
        aliado: mode === 'delivery' ? entrega.aliado : '', zona: mode === 'delivery' ? entrega.zona : '', zona_detectada: mode === 'delivery' ? entrega.zonaDetectada : '',
        terms_accepted: mode === 'en_casa' && termsOk, terms_version: TERMINOS_VERSION,
        delivery_address: address, receiver_name: forOther ? receiver.name : '', receiver_phone: forOther ? receiver.phone.replace(/\D/g, '') : '',
        payer_name: profile?.full_name ?? '', notes,
      })
      nav(`/comensal/pago/${ids[0]}`)
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }
  const normas = mode === 'en_casa' && grupos[0] ? mamitas[grupos[0].mamita_id]?.house_rules ?? [] : []

  if (cart.lines.length === 0) return (
    <Screen><BackButton />
      <EmptyState icon={<ShoppingBag />} title="Tu carrito está vacío" text="Elige uno o varios platitos del menú del día y aparecerán aquí." action={<Link to="/comensal"><Button>Ver el menú del día</Button></Link>} />
    </Screen>
  )
  if (!loaded) return <Screen><Loading /></Screen>

  return (
    <Screen nav={false}>
      <BackButton />
      <PageTitle eyebrow="Tu carrito" title="¡Ya casi tienes tu almuerzo!"
        text={varias ? <>Platos de <b>{grupos.length} mamitas</b>: se crea un pedido para cada cocina y pagas todo junto.</>
          : grupos[0] ? <>Cocina de <b>{nombreMamita(grupos[0].mamita_id)}</b> · {mamitas[grupos[0].mamita_id]?.zone}</> : undefined} />

      <div className="space-y-4">
        {grupos.map((g) => (
          <section key={g.mamita_id} aria-label={`Platos de ${nombreMamita(g.mamita_id)}`}>
            {varias && <div className="mb-2 flex items-center justify-between text-[13px]"><b className="text-cafe">{nombreMamita(g.mamita_id)}</b>
              <span className="text-gris">{soles(subDe(g.rows))}{mode === 'delivery' ? ` + delivery ${soles(delivDe(g.rows))}` : ''}</span></div>}
            <div className="space-y-3">
              {g.rows.map(({ line, d }) => (
                <article key={lineKey(line)} className="tarjeta overflow-hidden" data-testid="item-carrito">
                  {/* el platito listo para pagar: arco fucsia + plato redondo, como en la mesa */}
                  <div className="relative h-24 rounded-b-[50%_38px] bg-guinda">
                    <span className="absolute left-4 top-3 max-w-[55%] truncate text-[12px] font-bold text-white/85">{d.category}</span>
                    <button onClick={() => cart.setQty(lineKey(line), 0)} aria-label="Quitar" className="absolute right-3 top-2.5 grid h-9 w-9 place-items-center rounded-full bg-white/20 text-white"><Trash2 size={17} /></button>
                    <div className="absolute left-1/2 top-[38%] h-[116px] w-[116px] -translate-x-1/2 rounded-full bg-white p-1.5 shadow-[0_14px_26px_-10px_rgb(60_10_30/0.6)]">
                      <DishPhoto src={d.photos[0]} alt={d.name} className="h-full w-full rounded-full object-cover" />
                    </div>
                  </div>
                  <div className="px-4 pb-4 pt-[74px] text-center">
                    <div className="font-serif text-[19px] font-bold leading-tight">{d.name}</div>
                    <div className="text-[12px] text-gris">de Mamita {primerNombre(d.mamita_name)}</div>
                    {extrasDe(d, line.extras).length > 0 && <div className="mt-1 text-xs text-gris">+ {extrasDe(d, line.extras).map((x) => `${iconoExtra(x.name)} ${x.name}`).join(', ')}</div>}
                    <div className="mt-3 flex items-center justify-center gap-3">
                      <span className="rounded-full bg-guinda-50 px-3.5 py-1.5 text-[15px] font-extrabold text-guinda">{soles(unitPrice(d, line.extras) * line.qty)}</span>
                      <Stepper value={line.qty} onChange={(n) => cart.setQty(lineKey(line), n)} max={Math.max(1, Math.min(20, d.available))} />
                    </div>
                    {iconosDe(d).length > 0 && (
                      <div className="mt-3 text-left">
                        <p className="text-[12px] font-extrabold text-tinta">Lo que lleva</p>
                        <div className="no-scrollbar mt-1.5 flex gap-2 overflow-x-auto">{iconosDe(d).map((i) => (
                          <span key={i.key} className="flex shrink-0 flex-col items-center gap-0.5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-guinda-50 text-[20px]" aria-hidden>{i.emoji}</span><span className="text-[10px] text-gris">{i.label.split(' ')[0]}</span></span>
                        ))}</div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
        {rows.filter((r) => !r.d).map(({ line }) => (
          <Card key={lineKey(line)} className="flex items-center gap-3 !p-3"><div className="flex-1 font-bold">Plato no disponible</div>
            <button onClick={() => cart.setQty(lineKey(line), 0)} aria-label="Quitar" className="grid h-10 w-10 place-items-center rounded-full text-gris"><Trash2 size={18} /></button></Card>
        ))}
      </div>
      <Link to="/comensal" className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-guinda/50 py-3 text-sm font-bold text-guinda">
        <Plus size={16} /> Agregar más platos
      </Link>
      {problems.length > 0 && <div className="mt-3 rounded-2xl bg-[#fde8e8] p-3 text-sm font-semibold text-[#a32020]" role="alert">{problems.join(' ')}</div>}
      {alergenosPedido.length > 0 && (
        <div className={`mt-3 rounded-2xl p-3 text-sm ${choques.length ? 'border border-[#f0b4b4] bg-[#fde8e8] text-[#8f1f1f]' : 'bg-[#fff4ea] text-[#7a3d0c]'}`} role="note" aria-label="Alérgenos de tu pedido">
          <div className="flex items-center gap-2 font-bold"><TriangleAlert size={17} /> Alérgenos de tu pedido</div>
          <ul className="mt-1 space-y-0.5 pl-6">
            {alergenosPedido.map((a) => <li key={a.name}><b>{a.name}:</b> {a.list.map((x) => alergias.includes(x) ? `${x} (tu alergia)` : x).join(', ')}</li>)}
          </ul>
        </div>
      )}

      <h2 className="mb-2 mt-6 text-sm font-extrabold">¿Cómo lo recibes?</h2>
      <Segmented value={mode} onChange={setMode} options={[
        ...(allowDelivery ? [{ value: 'delivery' as const, label: entrega.aliado && entrega.zona ? `Delivery · ${soles(tarifaAliado(entrega.aliado, entrega.zona) ?? 0)}` : 'Delivery · desde S/ 7.00', icon: <Truck size={20} /> }] : []),
        ...(allowRecojo ? [{ value: 'recojo' as const, label: 'Recojo · S/ 0.00', icon: <Store size={20} /> }] : []),
        ...(allowCasa ? [{ value: 'en_casa' as const, label: 'Comer en casa de mamita', icon: <DoorOpen size={20} /> }] : []),
      ]} />
      {!allowDelivery && !allowRecojo && !allowCasa && (
        <p className="mt-2 rounded-2xl bg-[#fde8e8] p-3 text-[13px] text-[#8f1f1f]">Algunos platos son solo para delivery y otros solo para recojo. Quita alguno para continuar.</p>
      )}
      {varias && mode === 'delivery' && <p className="mt-2 text-[12px] text-gris">Cada mamita envía su pedido por separado con el delivery que elijas (se cobra uno por mamita).</p>}
      {varias && mode === 'recojo' && <p className="mt-2 text-[12px] text-gris">Recogerás en cada cocina. Las direcciones te llegan cuando cada mamita acepte.</p>}
      {mode === 'delivery' && (
        <div className="mt-3">
          <Field label="Dirección de entrega"><input className="field-input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Av., jirón, número, referencia" /></Field>
          <DeliveryAliados punto={punto} onPunto={setDeliveryLoc} onGps={compartirUbicacion} gpsBusy={locBusy} valor={entrega} onCambio={setEntrega} pedidos={grupos.length} />
        </div>
      )}
      {mode === 'recojo' && !varias && grupos[0] && (
        <p className="mt-2 rounded-2xl bg-crema-200 p-3 text-[13px] text-cafe">Recoges en la zona <b>{mamitas[grupos[0].mamita_id]?.public_zone_label || mamitas[grupos[0].mamita_id]?.zone}</b>. La dirección exacta te llega cuando la mamita acepte tu pedido.</p>
      )}
      {mode === 'en_casa' && grupos[0] && (
        <div className="mt-3 space-y-3 rounded-[20px] border border-borde bg-white p-4">
          <p className="text-[13px] text-cafe">Comerás en el hogar de <b>{nombreMamita(grupos[0].mamita_id)}</b>, en la zona <b>{mamitas[grupos[0].mamita_id]?.public_zone_label || mamitas[grupos[0].mamita_id]?.zone}</b>. La dirección exacta te llega cuando ella acepte tu pedido.</p>
          {normas.length > 0 && (
            <div className="rounded-2xl border border-[#f3d4bf] bg-[#fff8f2] p-3" data-testid="normas-carrito">
              <div className="flex items-center gap-2 text-sm font-bold text-cafe"><ScrollText size={16} className="text-guinda" /> Normas de la casa de {nombreMamita(grupos[0].mamita_id).split(' ')[0]}</div>
              <ul className="mt-1.5 space-y-1">{normas.map((r) => <li key={r} className="flex gap-2 text-[13px]"><span aria-hidden>🍽️</span>{r}</li>)}</ul>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">¿Cuántas personas van?</span>
            <Stepper value={guests} onChange={setGuests} min={1} max={6} label="pers." />
          </div>
          <div className={`rounded-2xl border p-3 ${termsOk ? 'border-ok bg-[#e8f5ee]' : 'border-[#f0b4b4] bg-[#fff6f6]'}`}>
            <div className="flex items-center gap-2 text-sm font-bold"><ShieldCheck size={17} className={termsOk ? 'text-ok' : 'text-[#b42323]'} /> Términos de seguridad y convivencia</div>
            <p className="mt-1 text-xs text-gris">{termsOk ? 'Aceptaste los términos. ¡Gracias por cuidar este espacio!' : 'Es obligatorio leerlos y aceptarlos para comer en un hogar.'}</p>
            <button type="button" onClick={() => setTermsOpen(true)} className="mt-2 text-sm font-bold text-guinda underline">{termsOk ? 'Ver términos' : 'Leer y aceptar'}</button>
          </div>
        </div>
      )}

      <button type="button" onClick={() => setForOther(!forOther)} aria-pressed={forOther}
        className={`mt-4 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left ${forOther ? 'border-guinda bg-guinda-50' : 'border-borde bg-white'}`}>
        <Users className="text-guinda" size={22} />
        <span className="flex-1 text-sm"><b>Es para otra persona</b><br /><span className="text-gris">Pagas tú y lo recibe tu hijo/a, familiar o amigo.</span></span>
        <span className={`grid h-5 w-5 place-items-center rounded border ${forOther ? 'border-guinda bg-guinda text-white' : 'border-[#cbb]'}`}>{forOther && <Check size={14} />}</span>
      </button>
      {forOther && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="¿Quién recibe?"><input className="field-input" value={receiver.name} onChange={(e) => setReceiver({ ...receiver, name: e.target.value })} /></Field>
          <Field label="Su celular"><input className="field-input" inputMode="tel" value={receiver.phone} onChange={(e) => setReceiver({ ...receiver, phone: e.target.value })} /></Field>
        </div>
      )}
      <div className="mt-3"><Field label={varias ? 'Nota para las mamitas' : 'Nota para la mamita'} optional><input className="field-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. sin cebolla, paso a la 1 p. m." maxLength={300} /></Field></div>

      {cupones.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 flex items-center gap-1.5 text-sm font-extrabold">🪙 Tus cupones</h2>
          <div className="space-y-2" role="radiogroup" aria-label="Cupón">
            {[{ id: '', reward_name: 'No usar cupón', code: '' } as Redemption, ...cupones].map((c) => {
              const no = c.kind === 'delivery_gratis' && mode !== 'delivery'
              return (
                <button key={c.id || 'no'} type="button" role="radio" aria-checked={cupon === c.id} disabled={no} onClick={() => setCupon(c.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left text-sm disabled:opacity-50 ${cupon === c.id ? 'border-[#d9a52a] bg-[#fff8e6]' : 'border-borde bg-white'}`}>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${cupon === c.id ? 'border-[#b98612]' : 'border-[#cbb]'}`}>{cupon === c.id && <span className="h-2.5 w-2.5 rounded-full bg-[#b98612]" />}</span>
                  <span className="flex-1"><b>{c.reward_name}</b>{c.code && <span className="block font-mono text-[11px] text-gris">{c.code}{no ? ' · solo con delivery' : ''}</span>}</span>
                </button>
              )
            })}
          </div>
        </>
      )}

      <h2 className="mb-2 mt-6 text-sm font-extrabold">¿Cómo pagas?</h2>
      <div className="flex items-center gap-3 rounded-2xl border border-guinda bg-guinda-50 p-3.5" data-testid="pago-plin-mamays">
        <img src={qrPlin} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-0.5" />
        <span className="flex-1">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">Yape o Plin a MAMAYS <YapeTag /><PlinMark /></span>
          <span className="block text-xs text-gris">Un solo pago al {PAGO_MAMAYS.numeroTexto} ({PAGO_MAMAYS.titular}) desde Yape o Plin. Luego adjuntas la captura y el código de verificación.</span>
        </span>
      </div>

      <Card className="mt-5">
        <div className="flex justify-between text-sm"><span className="text-gris">Platos</span><span>{soles(subtotal)}</span></div>
        <div className="mt-1 flex justify-between text-sm" data-testid="linea-delivery"><span className="text-gris">{mode === 'delivery' ? <>
            {varias ? `Delivery (${grupos.length} mamitas)` : 'Delivery'}
            {entrega.aliado && entrega.zona ? <span className="ml-1 text-[12px]">· {aliadoPorId(entrega.aliado)?.nombre} · {zonaPorId(entrega.zona)?.nombre}</span> : null}
          </> : mode === 'en_casa' ? `Comer en casa de mamita · ${guests} ${guests === 1 ? 'persona' : 'personas'}` : 'Recojo'}</span><span>{soles(deliveryCost)}</span></div>
        {mode === 'delivery' && entrega.aliado && entrega.zona && <p className="mt-0.5 text-right text-[11.5px] font-semibold text-[#B2541A]" data-testid="delivery-aparte">El delivery se paga aparte, directo a {aliadoPorId(entrega.aliado)?.nombre} ({aliadoPorId(entrega.aliado)?.telefonoTexto})</p>}
        {mode === 'delivery' && !(entrega.aliado && entrega.zona) && <p className="mt-1 text-[11.5px] text-gris" data-testid="nota-delivery">Marca tu ubicación o elige tu zona y el servicio de delivery.</p>}
        {descuento > 0 && <div className="mt-1 flex justify-between text-sm text-[#8a6410]"><span>🪙 Cupón {cup?.reward_name}</span><span>− {soles(descuento)}</span></div>}
        <div className="mt-3 flex items-center justify-between rounded-[18px] bg-guinda-50 px-4 py-3 font-extrabold" data-testid="total-carrito"><span className="text-[16px] text-tinta">{mode === 'delivery' ? 'Pagas a MAMAYS' : 'Total'}</span><span className="text-[24px] text-guinda">{soles(total)}</span></div>
        {mode === 'delivery' && deliveryCost > 0 && <p className="mt-2 text-center text-[12px] text-cafe">+ {soles(deliveryCost)} de delivery que le pagas directo al aliado al recibir tu pedido.</p>}
      </Card>

      <div className="mt-5">
        <Button onClick={submit} loading={busy} disabled={problems.length > 0 || !grupos.length} data-testid="boton-pedir">
          Continuar al pago · Yape o Plin · {soles(total)}
        </Button>
        <p className="mt-2 text-center text-xs text-gris">Reservamos tus porciones por 15 minutos mientras pagas{varias ? ' (un solo pago para todo)' : ''}.</p>
      </div>
      <TermsSheet open={termsOpen} onClose={() => setTermsOpen(false)} accepted={termsOk} onAccept={() => { setTermsOk(true); setTermsOpen(false) }}
        normas={normas} mamita={grupos[0] ? nombreMamita(grupos[0].mamita_id) : ''} />
    </Screen>
  )
}

/** Términos de seguridad y convivencia para comer en el hogar de una mamita (aceptación obligatoria) */
function TermsSheet({ open, onClose, accepted, onAccept, normas = [], mamita = '' }: { open: boolean; onClose: () => void; accepted: boolean; onAccept: () => void; normas?: string[]; mamita?: string }) {
  const [check, setCheck] = useState(accepted)
  useEffect(() => { if (open) setCheck(accepted) }, [open, accepted])
  return (
    <Sheet open={open} onClose={onClose} title="Comer en casa de mamita">
      {normas.length > 0 && (
        <div className="mb-4 rounded-2xl border-2 border-dashed border-[#e7b98f] bg-[#fff8f2] p-3.5" data-testid="normas-terminos">
          <div className="flex items-center gap-2 font-serif text-lg font-bold"><ScrollText size={18} className="text-guinda" /> Normas de la casa de {mamita.split(' ')[0]}</div>
          <p className="text-xs text-gris">Las puso la propia mamita para su hogar:</p>
          <ul className="mt-2 space-y-1.5">{normas.map((r) => <li key={r} className="flex gap-2 text-sm"><span aria-hidden>🍽️</span><b className="font-semibold">{r}</b></li>)}</ul>
        </div>
      )}
      <p className="text-sm text-gris">Vas a ser recibido en una casa de familia. Para que sea seguro y agradable para todos:</p>
      <ol className="mt-3 space-y-2.5">
        {TERMINOS_HOGAR.map((t, i) => (
          <li key={t.t} className="flex gap-3 text-sm">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-guinda-50 text-xs font-bold text-guinda">{i + 1}</span>
            <span><b>{t.t}.</b> {t.d}</span>
          </li>
        ))}
      </ol>
      <label className="mt-4 flex items-start gap-3 rounded-2xl bg-crema p-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#D80062]" checked={check} onChange={(e) => setCheck(e.target.checked)} />
        He leído y acepto los términos de seguridad y convivencia{normas.length ? ' y las normas de la casa' : ''} para comer en el hogar de la mamita.
      </label>
      <div className="mt-4 space-y-2">
        <Button disabled={!check} onClick={onAccept}>Aceptar términos</Button>
        <Button variant="tertiary" onClick={onClose}>Volver</Button>
      </div>
      <p className="mt-2 text-center text-[11px] text-gris">Versión {TERMINOS_VERSION}. Tu aceptación queda registrada en el pedido.</p>
    </Sheet>
  )
}

/* ===================== PAGO · v7.0: un solo Plin al número de MAMAYS + captura + código de verificación ===================== */
export function PayPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const cart = useCart()
  const { toast } = useToast()
  const [grupo, setGrupo] = useState<Order[] | undefined>(undefined)

  const load = useCallback(async () => {
    const g = await api.getOrderGroup(id!).catch(() => [])
    setGrupo(g)
  }, [id])
  // un solo pago para los pedidos de todas las mamitas del grupo
  const o: Order | null | undefined = grupo === undefined ? undefined : grupo.length === 0 ? null
    : { ...grupo.find((x) => x.id === id) ?? grupo[0], total: Math.round(grupo.reduce((a, x) => a + x.total, 0) * 100) / 100 }
  const varias = (grupo?.length ?? 0) > 1
  useEffect(() => { load() }, [load])

  if (o === undefined) return <Screen nav={false}><Loading /></Screen>
  if (!o) return <Screen nav={false}><EmptyState icon={<TriangleAlert />} title="Pedido no encontrado" text="" /></Screen>
  if (grupo!.some((x) => x.status !== 'reservado')) {
    const expired = grupo!.some((x) => x.status === 'expirado')
    return (
      <Screen nav={false}>
        <EmptyState icon={expired ? <TriangleAlert /> : <CircleCheck />} title={expired ? 'Se venció la reserva' : 'Este pedido ya fue enviado'}
          text={expired ? 'Pasaron los 15 minutos. Tu carrito sigue guardado: vuelve a intentarlo.' : 'Puedes seguirlo en Mis pedidos.'}
          action={<Button onClick={() => nav(expired ? '/comensal/carrito' : `/comensal/pedidos/${o.id}`)}>{expired ? 'Volver al carrito' : 'Ver mi pedido'}</Button>} />
      </Screen>
    )
  }

  async function cancel() {
    try { for (const x of grupo!) await api.setOrderStatus(x.id, 'cancelado'); toast('Reserva cancelada', 'info'); nav('/comensal/carrito') } catch (e) { toast(mensajeError(e), 'error') }
  }

  return (
    <Screen nav={false}>
      <BackButton to="/comensal/carrito" label="Carrito" />
      <PageTitle eyebrow="Pago con Yape o Plin" title={<>Paga {soles(o.total)} a MAMAYS</>} text={`${varias ? `${grupo!.length} pedidos · un solo pago de ${soles(o.total)}` : `Pedido ${o.code} · Total ${soles(o.total)}`}${grupo!.some(deliveryDirecto) ? ' (solo los platitos; el delivery va aparte)' : ''}`} />
      <ReservaCountdown until={o.reserved_until!} onExpire={load} />
      {grupo!.some(deliveryDirecto) && <div className="mt-4"><PagoDeliveryAliado pedidos={grupo!} /></div>}
      <div className="mt-4">
        <PagoPlinMamays total={o.total} pedidos={grupo!} onSent={() => { cart.clear(); nav(`/comensal/confirmado/${o.id}`, { replace: true }) }} onError={load} />
      </div>
      {varias ? (
        <Card className="mt-4 space-y-2">
          {grupo!.map((x) => (
            <div key={x.id} className="flex items-center justify-between text-sm"><span><b>{x.mamita_name}</b> <span className="font-mono text-[11px] text-gris">{x.code}</span></span><span className="font-semibold">{soles(x.total)}</span></div>
          ))}
          <div className="flex justify-between border-t border-borde pt-2 font-extrabold"><span>Total a pagar</span><span className="text-guinda">{soles(o.total)}</span></div>
        </Card>
      ) : <div className="mt-4"><OrderTotals o={o} /></div>}
      <Button variant="ghost" className="mt-3" onClick={cancel}>Cancelar reserva</Button>
    </Screen>
  )
}

/** El único número de pago de MAMAYS (Plin) con su QR, y el envío de la captura + el código de verificación */
export function PagoPlinMamays({ total, pedidos, onSent, onError, enviar }: {
  total: number; pedidos: Order[]; onSent: () => void; onError: () => void
  /** para eventos: cómo se envía (por defecto, la constancia de cada pedido) */
  enviar?: (voucher: string, codigo: string) => Promise<void>
}) {
  const { toast } = useToast()
  const [voucher, setVoucher] = useState<string[]>([])
  const [codigo, setCodigo] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [qrGrande, setQrGrande] = useState(false)
  const codLimpio = codigo.replace(/[^A-Za-z0-9]/g, '')
  async function copy() {
    try { await navigator.clipboard.writeText(PAGO_MAMAYS.numero); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { toast('No se pudo copiar. Anótalo manualmente.', 'info') }
  }
  async function send() {
    if (!voucher[0]) return toast('Adjunta la captura de tu Yape o Plin', 'error')
    if (codLimpio.length < 3) return toast(mensajeError(new Error('FALTA_CODIGO_PAGO')), 'error')
    setBusy(true)
    try {
      if (enviar) await enviar(voucher[0], codLimpio)
      else for (const x of pedidos) await api.submitVoucher(x.id, voucher[0], codLimpio)
      onSent()
    } catch (e) { toast(mensajeError(e), 'error'); onError() } finally { setBusy(false) }
  }
  return (
    <>
      <div data-testid="cuenta-plin-mamays"><Card>
        <div className="flex items-center justify-between"><div className="text-xs text-gris">Yapea o plinea a MAMAYS</div><span className="flex gap-1"><YapeTag /><PlinMark /></span></div>
        <div className="mt-0.5 text-lg font-bold">{PAGO_MAMAYS.titular}</div>
        <div className="mt-2 flex items-center justify-between rounded-2xl bg-crema px-4 py-3">
          <span className="font-mono text-xl font-bold tracking-wider" data-testid="numero-pago">{PAGO_MAMAYS.numeroTexto}</span>
          <button onClick={copy} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-guinda shadow-sm">
            {copied ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar</>}
          </button>
        </div>
        <button type="button" onClick={() => setQrGrande(true)} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#bfeaf3] bg-[#f0fbfe] p-2.5 text-left" data-testid="qr-plin">
          <img src={qrPlin} alt="Código QR de Plin de MAMAYS" className="h-24 w-24 shrink-0 rounded-xl bg-white object-contain" />
          <span className="text-[13px] text-cafe"><b className="block text-tinta">O escanea el QR de Plin</b>Desde la app de Plin o de tu banco (BBVA, Interbank, Scotiabank, BanBif…). Toca para verlo grande.</span>
        </button>
        <p className="mt-2 rounded-xl bg-[#f4ecfb] px-3 py-2 text-[12px] font-semibold text-[#5b2a78]" data-testid="nota-yape-plin">💜 ¿Tienes Yape? También puedes yapear a este número: Yape lo envía a la cuenta Plin de MAMAYS y llega igual.</p>
        <ol className="mt-4 space-y-2 text-sm text-cafe">
          {[`Abre tu Yape, tu Plin o la app de tu banco.`, `Envía exactamente ${soles(total)} a ${PAGO_MAMAYS.numeroTexto}.`, 'Toma una captura de la constancia.', 'Escribe el código de verificación (o n.° de operación) que aparece en la constancia y envía.'].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-guinda-50 text-xs font-bold text-guinda">{i + 1}</span>{t}</li>
          ))}
        </ol>
      </Card></div>
      <h2 className="mb-2 mt-6 text-sm font-extrabold">Constancia de pago</h2>
      <ImagePicker images={voucher} onChange={setVoucher} max={1} kind="voucher" label="Adjuntar captura" />
      <div className="mt-3">
        <Field label="Código de verificación de la constancia" hint="Aparece en tu constancia como «Código de verificación», «Código de seguridad» o «N.° de operación».">
          <input className="field-input font-mono tracking-widest" value={codigo} onChange={(e) => setCodigo(e.target.value.slice(0, 24))} inputMode="text" autoComplete="off" placeholder="Ej. 123456" data-testid="codigo-pago" />
        </Field>
      </div>
      <Button className="mt-5" onClick={send} loading={busy} disabled={!voucher[0] || codLimpio.length < 3}>{enviar ? 'Enviar constancia de pago' : 'Enviar constancia y pedido'}</Button>
      {qrGrande && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-5" role="dialog" aria-label="QR de Plin de MAMAYS" onClick={() => setQrGrande(false)}>
          <img src={qrPlin} alt="Código QR de Plin de MAMAYS" className="max-h-[80vh] w-full max-w-[380px] rounded-3xl bg-white p-2" />
        </div>
      )}
    </>
  )
}

/* ===================== CONFIRMACIÓN ===================== */
export function ConfirmedPage() {
  const { id } = useParams()
  const [grupo, setGrupo] = useState<Order[]>([])
  useEffect(() => { api.getOrderGroup(id!).then(setGrupo).catch(() => {}) }, [id])
  const o = grupo.find((x) => x.id === id) ?? grupo[0] ?? null
  const varias = grupo.length > 1
  return (
    <div className="hero-coral min-h-dvh px-6 pb-10 text-white safe-top">
        <AdornosColgantes />
      <div className="relative z-[1] flex min-h-[80vh] flex-col items-center justify-center text-center">
        <div className="rise relative grid h-32 w-32 place-items-center rounded-full bg-white shadow-xl">
          <OllitaCarita className="ollita-asistente h-24 w-24" />
          <span className="absolute -bottom-1 -right-1 grid h-10 w-10 place-items-center rounded-full bg-ok text-white ring-4 ring-white"><Check size={22} strokeWidth={3} /></span>
        </div>
        <Eyebrow className="mt-6 !text-[#FFE07A]">Pedido enviado a {varias ? 'las mamitas' : 'la mamita'}</Eyebrow>
        <h1 className="mt-2 font-serif text-[36px] font-extrabold leading-tight">¡Pedido realizado!</h1>
        <p className="mt-1 text-[16px] text-white/95">Gracias por confiar en MAMAYS ❤️</p>
        {grupo.length > 0 && <div className="mt-4 flex flex-wrap justify-center gap-2">{grupo.map((x) => <span key={x.id} className="rounded-full bg-white/15 px-5 py-2 font-mono text-lg font-bold tracking-wider">{x.code}</span>)}</div>}
        {o?.payment_id && <div className="mt-2 text-xs text-white/80">N.° de operación: {o.payment_id}</div>}
        <p className="mt-4 max-w-[300px] text-white/90">
          {o?.paid_at ? 'Pago aprobado ✓ La mamita ya recibió tu pedido.'
            : `Recibimos tu constancia de pago${o?.codigo_pago ? ` (código ${o.codigo_pago})` : ''}. Te avisaremos cuando ${varias ? 'las mamitas lo acepten' : 'la mamita lo acepte'}.`}
        </p>
        {grupo.some(deliveryDirecto) && <div className="mt-4 w-full text-left text-tinta"><PagoDeliveryAliado pedidos={grupo} /></div>}
        {grupo.map((x) => (
          <div key={x.id} className="mt-4 w-full rounded-3xl bg-white p-4 text-left text-tinta">
            {varias && <div className="mb-2 text-sm font-bold">{x.mamita_name} <span className="font-mono text-xs text-gris">{x.code}</span></div>}
            <OrderItems o={x} /><div className="mt-3"><OrderTotals o={x} /></div>
          </div>
        ))}
        <div className="mt-6 w-full space-y-2.5">
          <Link to={varias ? '/comensal/pedidos' : `/comensal/pedidos/${id}`} className="block"><Button className="!bg-white !text-guinda">{varias ? 'Seguir mis pedidos' : 'Seguir mi pedido'}</Button></Link>
          <Link to="/comensal" className="block"><Button variant="ghost" className="!text-white ring-2 ring-white/60 hover:!bg-white/10">Volver al inicio</Button></Link>
        </div>
      </div>
    </div>
  )
}

/** Marca de Yape (morado de la app) */
export function YapeTag() {
  return <span className="inline-flex items-center rounded-full bg-[#742284] px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-white">Yape</span>
}

/** Marca de Plin (color celeste de la app) */
export function PlinMark() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-[#00b6d6] px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-white">Plin</span>
}
