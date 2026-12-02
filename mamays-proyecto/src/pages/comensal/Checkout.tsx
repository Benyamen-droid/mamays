import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Banknote, Check, CircleCheck, Copy, CreditCard, DoorOpen, KeyRound, LocateFixed, Lock, Plus, ReceiptText, ScrollText, ShieldCheck, ShoppingBag, Smartphone, Store, Trash2, Truck, TriangleAlert, Upload, Users, Wallet } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { lineKey, useAuth, useCart, useToast } from '../../context/AppContext'
import type { CartLine, DishView, MamitaPublic, Order, OrderMode, PaymentMethod, PayResult, Redemption } from '../../lib/types'
import { celularValido, soles } from '../../lib/format'
import { OrderItems, OrderTotals, ReservaCountdown } from '../../components/orders'
import { BackButton, Button, Card, DishPhoto, EmptyState, Eyebrow, Field, ImagePicker, Loading, PageTitle, Screen, Segmented, Sheet, Stepper } from '../../components/ui'
import { CardPayForm, ThreeDSModal, YapeMark, YapePayForm } from '../../components/payments'
import { PAYMENT_LABEL, TERMINOS_HOGAR, TERMINOS_VERSION, ZONA_COORDS } from '../../lib/constants'
import { estimateRoute, fmtKm, getMyLocation, type LatLng } from '../../lib/route'
import { CierreBanner, mensajeCerrado, useCierre } from '../../context/Cierre'
import { RepartidorMoto } from '../../components/Etapas'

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
  const online = api.onlinePayments !== 'none'
  const [pay, setPay] = useState<PaymentMethod>(online ? 'yape' : 'yape_manual')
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
  const cierre = useCierre()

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
  useEffect(() => { if (varias && (pay === 'yape_manual' || pay === 'plin_manual')) setPay('efectivo') }, [varias, pay])

  const extrasDe = (d: DishView, ids: string[] = []) => d.extras.filter((x) => ids.includes(x.id))
  const unitPrice = (d: DishView, ids?: string[]) => d.price + extrasDe(d, ids).reduce((a, x) => a + x.price, 0)
  const subDe = (rs: Row[]) => rs.reduce((a, r) => a + unitPrice(r.d, r.line.extras) * r.line.qty, 0)
  const delivDe = (rs: Row[]) => (mode === 'delivery' ? Math.max(0, ...rs.map((r) => r.d.delivery_cost ?? 0)) : 0)
  const subtotal = subDe(valid)
  const deliveryCost = grupos.reduce((a, g) => a + delivDe(g.rows), 0)
  // el cupón se aplica al primer pedido (mismo cálculo que el servidor)
  const cup = cupones.find((c) => c.id === cupon)
  const descuento = !cup || !grupos[0] ? 0 : cup.kind === 'delivery_gratis' ? (mode === 'delivery' ? delivDe(grupos[0].rows) : 0) : Math.min(cup.value, subDe(grupos[0].rows))
  const total = subtotal + deliveryCost - descuento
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
    if (!cierre.abierto) return toast(mensajeCerrado(cierre.horaCierre), 'error')
    if (mode === 'delivery' && address.trim().length < 5) return toast('Escribe la dirección de entrega', 'error')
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
        terms_accepted: mode === 'en_casa' && termsOk, terms_version: TERMINOS_VERSION,
        delivery_address: address, receiver_name: forOther ? receiver.name : '', receiver_phone: forOther ? receiver.phone.replace(/\D/g, '') : '',
        payer_name: profile?.full_name ?? '', notes,
      })
      if (pay !== 'efectivo') nav(`/comensal/pago/${ids[0]}`)
      else { cart.clear(); nav(`/comensal/confirmado/${ids[0]}`, { replace: true }) }
    } catch (e) { toast(mensajeError(e), 'error'); cierre.refrescar() } finally { setBusy(false) }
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
      <CierreBanner className="mb-4" siempre />

      <div className="space-y-4">
        {grupos.map((g) => (
          <section key={g.mamita_id} aria-label={`Platos de ${nombreMamita(g.mamita_id)}`}>
            {varias && <div className="mb-2 flex items-center justify-between text-[13px]"><b className="text-cafe">{nombreMamita(g.mamita_id)}</b>
              <span className="text-gris">{soles(subDe(g.rows))}{mode === 'delivery' ? ` + delivery ${soles(delivDe(g.rows))}` : ''}</span></div>}
            <div className="space-y-3">
              {g.rows.map(({ line, d }) => (
                <Card key={lineKey(line)} className="flex items-center gap-3 !p-3">
                  <DishPhoto src={d.photos[0]} alt={d.name} className="h-16 w-16 rounded-2xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold leading-tight">{d.name}</div>
                    {extrasDe(d, line.extras).length > 0 && <div className="text-xs text-gris">+ {extrasDe(d, line.extras).map((x) => x.name).join(', ')}</div>}
                    <div className="text-sm font-semibold text-guinda">{soles(unitPrice(d, line.extras) * line.qty)}</div>
                    <Stepper value={line.qty} onChange={(n) => cart.setQty(lineKey(line), n)} max={Math.max(1, Math.min(20, d.available))} />
                  </div>
                  <button onClick={() => cart.setQty(lineKey(line), 0)} aria-label="Quitar" className="grid h-10 w-10 place-items-center rounded-full text-gris hover:bg-crema"><Trash2 size={18} /></button>
                </Card>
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
        ...(allowDelivery ? [{ value: 'delivery' as const, label: `Delivery · ${soles(grupos.reduce((a, g) => a + Math.max(0, ...g.rows.map((r) => r.d.delivery_cost ?? 0)), 0))}`, icon: <Truck size={20} /> }] : []),
        ...(allowRecojo ? [{ value: 'recojo' as const, label: 'Recojo · S/ 0.00', icon: <Store size={20} /> }] : []),
        ...(allowCasa ? [{ value: 'en_casa' as const, label: 'Comer en el hogar', icon: <DoorOpen size={20} /> }] : []),
      ]} />
      {!allowDelivery && !allowRecojo && !allowCasa && (
        <p className="mt-2 rounded-2xl bg-[#fde8e8] p-3 text-[13px] text-[#8f1f1f]">Algunos platos son solo para delivery y otros solo para recojo. Quita alguno para continuar.</p>
      )}
      {varias && mode === 'delivery' && <p className="mt-2 text-[12px] text-gris">Cada mamita envía su delivery por separado; el horario de llegada es el mismo.</p>}
      {varias && mode === 'recojo' && <p className="mt-2 text-[12px] text-gris">Recogerás en cada cocina. Las direcciones te llegan cuando cada mamita acepte.</p>}
      {mode === 'delivery' && (() => {
        const g0 = grupos[0] && mamitas[grupos[0].mamita_id]
        const zc = profile?.zone ? ZONA_COORDS[profile.zone] : undefined
        const dest = deliveryLoc ?? (zc ? { lat: zc[0], lng: zc[1] } : null)
        const r = g0 && g0.lat != null && g0.lng != null && dest ? estimateRoute({ lat: g0.lat, lng: g0.lng }, dest, 'car') : null
        return (
          <RepartidorMoto className="mt-3" abajo mensaje={<span data-testid="distancia-delivery">🛵 {varias ? <>Cada mamita envía su moto.</> : <>Tu almuerzo viajará{r ? <> <b>~{fmtKm(r.km)}</b> desde la cocina de <b>{nombreMamita(grupos[0].mamita_id).split(' ')[0]}</b> · <b>~{r.min} min</b> en moto</> : ' hasta tu puerta'}.</>}
            {!deliveryLoc && r ? <span className="block text-[11px] font-normal text-gris">Aprox. según tu zona. Comparte tu ubicación para más precisión.</span> : null}
            <span className="block text-[11px] font-normal text-gris">Podrás seguirlo en el mapa cuando salga.</span></span>} />
        )
      })()}
      {mode === 'delivery' && (
        <div className="mt-3">
          <Field label="Dirección de entrega"><input className="field-input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Av., jirón, número, referencia" /></Field>
          {deliveryLoc ? (
            <div className="mt-2 flex items-center gap-2 rounded-2xl bg-[#e8f5ee] px-3 py-2.5 text-[13px] text-[#1d6b41]">
              <LocateFixed size={16} className="shrink-0" />
              <span className="flex-1"><b>Ubicación compartida.</b> La mamita verá la ruta y cuánto tarda en llegar.
                {!varias && grupos[0] && mamitas[grupos[0].mamita_id]?.lat != null && <> Su cocina está a unos <b>{fmtKm(estimateRoute(deliveryLoc, { lat: mamitas[grupos[0].mamita_id]!.lat!, lng: mamitas[grupos[0].mamita_id]!.lng! }, 'car').km)}</b>.</>}</span>
              <button type="button" onClick={() => setDeliveryLoc(null)} className="text-xs font-bold underline">Quitar</button>
            </div>
          ) : (
            <button type="button" onClick={compartirUbicacion} disabled={locBusy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-guinda/50 bg-guinda-50 py-2.5 text-sm font-bold text-guinda">
              {locBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-guinda border-t-transparent" /> : <LocateFixed size={16} />}
              Compartir mi ubicación para el delivery (opcional)
            </button>
          )}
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
      <div className="space-y-2" role="radiogroup" aria-label="Medio de pago">
        {(online
          ? [
              { v: 'yape' as const, title: <YapeMark size="sm" />, text: 'Con tu celular y código de aprobación', icon: <Wallet size={20} /> },
              ...(varias ? [] : [{ v: 'plin_manual' as const, title: <PlinMark />, text: 'Plineas a su número y adjuntas la constancia', icon: <Smartphone size={20} /> }]),
              { v: 'tarjeta' as const, title: 'Tarjeta de crédito o débito', text: 'Visa, Mastercard · con verificación de tu banco', icon: <CreditCard size={20} /> },
              { v: 'efectivo' as const, title: 'Efectivo', text: varias ? 'Pagas a cada mamita al recibir' : 'Pagas al recibir tu pedido', icon: <Banknote size={20} /> },
            ]
          : [
              ...(varias ? [] : [{ v: 'yape_manual' as const, title: 'Yape a la mamita', text: 'Yapeas a su número y adjuntas la constancia', icon: <Wallet size={20} /> }]),
              ...(varias ? [] : [{ v: 'plin_manual' as const, title: <PlinMark />, text: 'Plineas a su número y adjuntas la constancia', icon: <Smartphone size={20} /> }]),
              { v: 'efectivo' as const, title: 'Efectivo', text: varias ? 'Pagas a cada mamita al recibir' : 'Pagas al recibir tu pedido', icon: <Banknote size={20} /> },
            ]
        ).map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={pay === o.v} aria-label={PAYMENT_LABEL[o.v]} onClick={() => setPay(o.v)}
            className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition ${pay === o.v ? 'border-guinda bg-guinda-50' : 'border-borde bg-white'}`}>
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${pay === o.v ? 'border-guinda' : 'border-[#cbb]'}`}>
              {pay === o.v && <span className="h-2.5 w-2.5 rounded-full bg-guinda" />}
            </span>
            <span className="flex-1">
              <span className="block text-sm font-bold">{o.title}</span>
              <span className="block text-xs text-gris">{o.text}</span>
            </span>
            <span className="text-gris">{o.icon}</span>
          </button>
        ))}
      </div>

      <Card className="mt-5">
        <div className="flex justify-between text-sm"><span className="text-gris">Platos</span><span>{soles(subtotal)}</span></div>
        <div className="mt-1 flex justify-between text-sm"><span className="text-gris">{mode === 'delivery' ? (varias ? `Delivery (${grupos.length} mamitas)` : 'Delivery') : mode === 'en_casa' ? `En el hogar · ${guests} ${guests === 1 ? 'persona' : 'personas'}` : 'Recojo'}</span><span>{soles(deliveryCost)}</span></div>
        {descuento > 0 && <div className="mt-1 flex justify-between text-sm text-[#8a6410]"><span>🪙 Cupón {cup?.reward_name}</span><span>− {soles(descuento)}</span></div>}
        <div className="mt-2 flex justify-between border-t border-borde pt-2 text-lg font-extrabold"><span>Total</span><span className="text-guinda">{soles(total)}</span></div>
      </Card>

      <div className="mt-5">
        <Button onClick={submit} loading={busy} disabled={problems.length > 0 || !grupos.length || !cierre.abierto} data-testid="boton-pedir">
          {!cierre.abierto ? <><Lock size={17} /> Pedidos cerrados por hoy</> : pay === 'efectivo' ? (varias ? `Enviar ${grupos.length} pedidos a las mamitas` : 'Enviar pedido a la mamita') : pay === 'yape_manual' ? 'Continuar para adjuntar constancia' : `Continuar al pago · ${soles(total)}`}
        </Button>
        {pay !== 'efectivo' && <p className="mt-2 text-center text-xs text-gris">Reservamos tus porciones por 15 minutos mientras pagas{varias ? ' (un solo pago para todo)' : ''}.</p>}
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
    <Sheet open={open} onClose={onClose} title="Comer en el hogar">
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
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#D33434]" checked={check} onChange={(e) => setCheck(e.target.checked)} />
        He leído y acepto los términos de seguridad y convivencia{normas.length ? ' y las normas de la casa' : ''} para comer en el hogar de la mamita.
      </label>
      <div className="mt-4 space-y-2">
        <Button disabled={!check} onClick={onAccept}>Aceptar términos</Button>
        <Button variant="secondary" onClick={onClose}>Volver</Button>
      </div>
      <p className="mt-2 text-center text-[11px] text-gris">Versión {TERMINOS_VERSION}. Tu aceptación queda registrada en el pedido.</p>
    </Sheet>
  )
}

/* ===================== PAGO (Yape en línea · Tarjeta 3-D Secure · Yape con constancia) ===================== */
export function PayPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const cart = useCart()
  const { toast } = useToast()
  const [grupo, setGrupo] = useState<Order[] | undefined>(undefined)
  const [m, setM] = useState<MamitaPublic | null>(null)
  const [challenge, setChallenge] = useState<Extract<PayResult, { status: 'challenge' }> | null>(null)
  const [rejected, setRejected] = useState('')
  const [yapeVia, setYapeVia] = useState<'codigo' | 'constancia'>('codigo')
  const [cambiando, setCambiando] = useState(false)
  const cierre = useCierre()

  const load = useCallback(async () => {
    const g = await api.getOrderGroup(id!).catch(() => [])
    setGrupo(g)
    if (g[0]) setM(await api.getMamita(g[0].mamita_id).catch(() => null))
  }, [id])
  // un solo pago para los pedidos de todas las mamitas del grupo
  const o: Order | null | undefined = grupo === undefined ? undefined : grupo.length === 0 ? null
    : { ...grupo.find((x) => x.id === id) ?? grupo[0], total: Math.round(grupo.reduce((a, x) => a + x.total, 0) * 100) / 100 }
  const varias = (grupo?.length ?? 0) > 1
  useEffect(() => { load() }, [load])

  const onResult = useCallback((r: PayResult) => {
    setChallenge(null)
    if (r.status === 'approved') {
      cart.clear()
      nav(`/comensal/confirmado/${id}`, { replace: true })
    } else if (r.status === 'challenge') {
      setRejected('')
      setChallenge(r)
    } else if (r.status === 'pending') {
      cart.clear()
      toast(r.message, 'info')
      nav(`/comensal/pedidos/${id}`, { replace: true })
    } else {
      setRejected(r.message)
      load()
    }
  }, [cart, id, load, nav, toast])

  if (o === undefined) return <Screen nav={false}><Loading /></Screen>
  if (!o) return <Screen nav={false}><EmptyState icon={<TriangleAlert />} title="Pedido no encontrado" text="" /></Screen>
  if (grupo!.some((x) => x.status !== 'reservado')) {
    const expired = grupo!.some((x) => x.status === 'expirado')
    return (
      <Screen nav={false}>
        {expired && !cierre.abierto ? (
          <EmptyState icon={<Lock />} title="Pedidos cerrados" text={`Ya no se puede pagar: el horario de pedidos cerró a las ${cierre.horaCierre} (hora de Perú). Tu reserva se liberó y no se hizo ningún cobro. Vuelve mañana antes de esa hora.`}
            action={<Button onClick={() => nav('/comensal')}>Ver el menú</Button>} />
        ) : (
        <EmptyState icon={expired ? <TriangleAlert /> : <CircleCheck />} title={expired ? 'Se venció la reserva' : 'Este pedido ya fue enviado'}
          text={expired ? 'Pasaron los 15 minutos. Tu carrito sigue guardado: vuelve a intentarlo.' : 'Puedes seguirlo en Mis pedidos.'}
          action={<Button onClick={() => nav(expired ? '/comensal/carrito' : `/comensal/pedidos/${o.id}`)}>{expired ? 'Volver al carrito' : 'Ver mi pedido'}</Button>} />
        )}
      </Screen>
    )
  }

  async function cancel() {
    try { for (const x of grupo!) await api.setOrderStatus(x.id, 'cancelado'); toast('Reserva cancelada', 'info'); nav('/comensal/carrito') } catch (e) { toast(mensajeError(e), 'error') }
  }

  const title = o.payment_method === 'tarjeta' ? 'Paga con tarjeta' : o.payment_method === 'yape' ? 'Paga con Yape' : o.payment_method === 'plin_manual' ? <>Plinea {soles(o.total)}</> : <>Yapea {soles(o.total)}</>
  return (
    <Screen nav={false}>
      <BackButton to="/comensal/carrito" label="Carrito" />
      <PageTitle eyebrow="Método de pago" title={title} text={varias ? `${grupo!.length} pedidos · un solo pago de ${soles(o.total)}` : `Pedido ${o.code} · Total ${soles(o.total)}`} />
      <ReservaCountdown until={o.reserved_until!} onExpire={load} />
      {rejected && (
        <div className="mt-4 flex gap-3 rounded-2xl border border-[#f0b4b4] bg-[#fde8e8] p-3.5 text-sm text-[#8f1f1f]" role="alert">
          <TriangleAlert className="shrink-0" size={20} /><div><b>Pago rechazado.</b> {rejected}</div>
        </div>
      )}
      {!cierre.abierto && !challenge ? (
        <div className="mt-4 space-y-3" data-testid="pago-bloqueado">
          <CierreBanner siempre />
          <p className="text-center text-sm text-gris">No se inició ningún cobro. Tus porciones se liberarán solas; vuelve mañana antes de las {cierre.horaCierre} a. m.</p>
        </div>
      ) : (
      <div className="mt-4">
        {o.payment_method === 'yape' && (
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-crema-200 p-1" role="tablist" aria-label="Cómo pagar con Yape">
            {([['codigo', 'Código de aprobación', <KeyRound key="k" size={15} />], ['constancia', 'Subir constancia', <Upload key="u" size={15} />]] as const).map(([k, t, ic]) => (
              <button key={k} role="tab" aria-selected={yapeVia === k} onClick={() => setYapeVia(k)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[13px] font-bold ${yapeVia === k ? 'bg-white text-[#742284] shadow-sm' : 'text-cafe'}`}>{ic}{t}</button>
            ))}
          </div>
        )}
        {o.payment_method === 'yape' && yapeVia === 'codigo' && <YapePayForm order={o} onResult={onResult} />}
        {o.payment_method === 'yape' && yapeVia === 'constancia' && (
          <Card className="space-y-3">
            <div className="flex items-center gap-2 font-bold"><ReceiptText size={18} className="text-[#742284]" /> Yapea y sube tu constancia</div>
            <p className="text-sm text-gris">Yapeas directo {varias ? 'a cada mamita' : `a ${m?.full_name ?? 'la mamita'}`} y subes la captura de la constancia. {varias ? 'Cada una' : 'Ella'} revisa la constancia y valida tu pago antes de cocinar.</p>
            <Button loading={cambiando} onClick={async () => {
              setCambiando(true)
              try { await api.usarConstancia(o.id); await load() } catch (e) { toast(mensajeError(e), 'error') } finally { setCambiando(false) }
            }}><Upload size={17} /> Pagar con constancia</Button>
          </Card>
        )}
        {o.payment_method === 'tarjeta' && <CardPayForm order={o} onResult={onResult} />}
        {o.payment_method === 'plin_manual' && <ManualYape order={o} mamita={m} onSent={() => { cart.clear(); nav(`/comensal/confirmado/${o.id}`, { replace: true }) }} onError={load} />}
        {o.payment_method === 'yape_manual' && (varias
          ? <ConstanciasGrupo grupo={grupo!} onSent={() => { cart.clear(); nav(`/comensal/confirmado/${o.id}`, { replace: true }) }} onError={load} />
          : <ManualYape order={o} mamita={m} onSent={() => { cart.clear(); nav(`/comensal/confirmado/${o.id}`, { replace: true }) }} onError={load} />)}
      </div>
      )}
      {varias ? (
        <Card className="mt-4 space-y-2">
          {grupo!.map((x) => (
            <div key={x.id} className="flex items-center justify-between text-sm"><span><b>{x.mamita_name}</b> <span className="font-mono text-[11px] text-gris">{x.code}</span></span><span className="font-semibold">{soles(x.total)}</span></div>
          ))}
          <div className="flex justify-between border-t border-borde pt-2 font-extrabold"><span>Total a pagar</span><span className="text-guinda">{soles(o.total)}</span></div>
        </Card>
      ) : <div className="mt-4"><OrderTotals o={o} /></div>}
      <Button variant="ghost" className="mt-3" onClick={cancel}>Cancelar reserva</Button>
      {challenge && <ThreeDSModal order={o} challenge={challenge} onResult={onResult} onCancel={() => { setChallenge(null); setRejected('Cancelaste la verificación de tu banco.') }} />}
    </Screen>
  )
}

/** Yape directo al número de la mamita + captura de la constancia (cuando no hay pasarela configurada) */
function ManualYape({ order, mamita, onSent, onError }: { order: Order; mamita: MamitaPublic | null; onSent: () => void; onError: () => void }) {
  const { toast } = useToast()
  const [voucher, setVoucher] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const plin = order.payment_method === 'plin_manual'
  const app = plin ? 'Plin' : 'Yape'
  const numero = (plin ? mamita?.plin_phone || mamita?.yape_phone : mamita?.yape_phone) ?? ''
  async function copy() {
    try { await navigator.clipboard.writeText(numero.replace(/\s/g, '')); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { toast('No se pudo copiar. Anótalo manualmente.', 'info') }
  }
  async function send() {
    if (!voucher[0]) return toast(`Adjunta la captura de tu ${app}`, 'error')
    setBusy(true)
    try { await api.submitVoucher(order.id, voucher[0]); onSent() } catch (e) { toast(mensajeError(e), 'error'); onError() } finally { setBusy(false) }
  }
  return (
    <>
      <Card>
        <div className="flex items-center justify-between"><div className="text-xs text-gris">{plin ? 'Plinea a' : 'Yapea a'}</div>{plin && <PlinMark />}</div>
        <div className="mt-0.5 text-lg font-bold">{(plin ? mamita?.plin_name || mamita?.yape_name : mamita?.yape_name) || mamita?.full_name}</div>
        <div className="mt-2 flex items-center justify-between rounded-2xl bg-crema px-4 py-3">
          <span className="font-mono text-xl font-bold tracking-wider" data-testid="numero-pago">{numero || '—'}</span>
          <button onClick={copy} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-guinda shadow-sm">
            {copied ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar</>}
          </button>
        </div>
        <ol className="mt-4 space-y-2 text-sm text-cafe">
          {[`Abre tu app de ${app}.`, `${plin ? 'Plinea' : 'Yapea'} exactamente ${soles(order.total)} a este número.`, 'Toma una captura de la constancia.', 'Adjúntala aquí y envía tu pedido.'].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-guinda-50 text-xs font-bold text-guinda">{i + 1}</span>{t}</li>
          ))}
        </ol>
      </Card>
      <h2 className="mb-2 mt-6 text-sm font-extrabold">Constancia de pago</h2>
      <ImagePicker images={voucher} onChange={setVoucher} max={1} kind="voucher" label="Adjuntar captura" />
      <Button className="mt-5" onClick={send} loading={busy} disabled={!voucher[0]}>Enviar constancia y pedido</Button>
    </>
  )
}

/** Constancias de Yape cuando el pedido junta platos de varias mamitas: un Yape y una captura por cada una */
function ConstanciasGrupo({ grupo, onSent, onError }: { grupo: Order[]; onSent: () => void; onError: () => void }) {
  const { toast } = useToast()
  const [ms, setMs] = useState<Record<string, MamitaPublic | null>>({})
  const [caps, setCaps] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    Promise.all(grupo.map(async (x) => [x.mamita_id, await api.getMamita(x.mamita_id).catch(() => null)] as const)).then((r) => setMs(Object.fromEntries(r)))
  }, [grupo])
  const listos = grupo.every((x) => caps[x.id]?.[0])
  async function send() {
    if (!listos) return toast('Adjunta la constancia de cada mamita', 'error')
    setBusy(true)
    try { for (const x of grupo) await api.submitVoucher(x.id, caps[x.id][0]); onSent() } catch (e) { toast(mensajeError(e), 'error'); onError() } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      {grupo.map((x, i) => (
        <Card key={x.id}>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-gris">Yape {i + 1} de {grupo.length}</div>
          <div className="mt-0.5 flex items-center justify-between gap-2"><b>{ms[x.mamita_id]?.yape_name || x.mamita_name}</b><b className="text-guinda">{soles(x.total)}</b></div>
          <div className="mt-1 font-mono text-lg font-bold tracking-wider">{ms[x.mamita_id]?.yape_phone || '—'}</div>
          <div className="mt-3"><ImagePicker images={caps[x.id] ?? []} onChange={(v) => setCaps({ ...caps, [x.id]: v })} max={1} kind="voucher" label={`Constancia para ${x.mamita_name.split(' ')[0]}`} /></div>
        </Card>
      ))}
      <Button onClick={send} loading={busy} disabled={!listos}>Enviar {grupo.length} constancias</Button>
    </div>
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
    <div className="min-h-dvh bg-gradient-to-b from-[#1F8A5B] to-[#16704a] px-6 pb-10 text-white safe-top">
      <div className="flex min-h-[80vh] flex-col items-center justify-center text-center">
        <div className="rise grid h-24 w-24 place-items-center rounded-full bg-white text-ok shadow-xl"><Check size={52} strokeWidth={3} /></div>
        <Eyebrow className="mt-6 !text-white/85">Pedido enviado</Eyebrow>
        <h1 className="mt-2 font-serif text-[34px] font-bold leading-tight">{varias ? `¡Listo! Tus ${grupo.length} pedidos fueron enviados a las mamitas` : '¡Listo! Tu pedido fue enviado a la mamita'}</h1>
        {grupo.length > 0 && <div className="mt-4 flex flex-wrap justify-center gap-2">{grupo.map((x) => <span key={x.id} className="rounded-full bg-white/15 px-5 py-2 font-mono text-lg font-bold tracking-wider">{x.code}</span>)}</div>}
        {o?.payment_id && <div className="mt-2 text-xs text-white/80">N.° de operación: {o.payment_id}</div>}
        <p className="mt-4 max-w-[300px] text-white/90">
          {o?.paid_at ? `Pago aprobado con ${o.payment_method === 'yape' ? 'Yape' : 'tarjeta'} ✓ La mamita ya recibió tu pedido.`
            : o?.payment_method === 'yape_manual' || o?.payment_method === 'plin_manual' ? 'Ella revisará tu constancia y te avisaremos cuando lo acepte.'
            : 'Ten listo el pago en efectivo al recibir tu pedido.'}
        </p>
        {grupo.map((x) => (
          <div key={x.id} className="mt-4 w-full rounded-3xl bg-white p-4 text-left text-tinta">
            {varias && <div className="mb-2 text-sm font-bold">{x.mamita_name} <span className="font-mono text-xs text-gris">{x.code}</span></div>}
            <OrderItems o={x} /><div className="mt-3"><OrderTotals o={x} /></div>
          </div>
        ))}
        <div className="mt-6 w-full space-y-2">
          <Link to={varias ? '/comensal/pedidos' : `/comensal/pedidos/${id}`}><Button variant="secondary">{varias ? 'Seguir mis pedidos' : 'Seguir mi pedido'}</Button></Link>
          <Link to="/comensal" className="block py-3 text-sm font-bold text-white/90">Volver al inicio</Link>
        </div>
      </div>
    </div>
  )
}

/** Marca de Plin (color celeste de la app) */
export function PlinMark() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-[#00b6d6] px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-white">Plin</span>
}
