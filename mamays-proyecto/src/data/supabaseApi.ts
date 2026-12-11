import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Api, ImageKind } from './api'
import type {
  AdminDatos, AppNotification, CierreModo, EstadoPedidos, InteraccionTipo, Dish, DishView, MamitaPublic, MisMonedas, Order, OrderStatus, PayInput, PayResult, PlaceOrderInput, PlaceOrdersInput, PointsEntry, Profile,
  RankRow, Redemption, Review, ReviewsInput, Reward, Role, SignUpInput, Contacto , Mensaje, Conversacion, ResultadoDelivery, TramoTarifa, EstadoEvento, Evento, EventoItem, NuevoEvento,
  EstadoCuenta, Banner, SupervisorDatos, PedidoDetalle, AccionPlato, AccionResena, PremioAdmin, AdminCalificaciones, AdminReclamos, CategoriaReclamo, Reclamo, SolucionReclamo,
  PedidoListo, MiRuta, EntregaHist, PagoRecibido, ResumenRepartidor, AdminRepartidores, MotivoReporte, Ubicacion } from '../lib/types'
import { HECHOS_MAMAYS, responderLocal } from '../lib/ollitaSaber'
import { correoDeCelular, uid } from '../lib/format'

const num = (x: unknown) => (x == null ? 0 : Number(x))
const numOrNull = (x: unknown) => (x == null ? null : Number(x))

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

const DISH_FIELDS: (keyof Dish)[] = [
  'name', 'description', 'category', 'price', 'portions', 'ingredients', 'allergens', 'tags', 'delivery_mode',
  'delivery_cost', 'available_from', 'available_to', 'conservation', 'photos', 'paused', 'extras', 'dine_in', 'ingredient_icons', 'nutrition',
]
const PROFILE_EDITABLE: (keyof Profile)[] = [
  'full_name', 'phone', 'zone', 'address', 'allergies', 'other_allergies', 'preferences', 'avoid_foods',
  'public_zone_label', 'bio', 'home_description', 'show_home', 'home_photos', 'avatar_url', 'yape_name', 'yape_phone', 'lat', 'lng',
  'onboarded', 'home_lat', 'home_lng', 'house_rules', 'bienvenida_vista', 'plin_name', 'plin_phone', 'birth_date', 'rango_edad', 'video_presentacion',
]

function mapDish(r: Record<string, unknown>): DishView {
  return {
    ...(r as unknown as DishView),
    price: num(r.price), portions: num(r.portions), delivery_cost: numOrNull(r.delivery_cost),
    sold: num(r.sold), reserved: num(r.reserved), available: num(r.available),
    mamita_rating: numOrNull(r.mamita_rating), rating: numOrNull(r.rating),
    allergens: (r.allergens as string[]) ?? [], tags: (r.tags as string[]) ?? [], photos: (r.photos as string[]) ?? [],
    extras: ((r.extras as DishView['extras']) ?? []).map((x) => ({ ...x, price: Number(x.price) })),
    dine_in: !!r.dine_in, review_count: num(r.review_count), oculto_admin: !!r.oculto_admin, destacado: !!r.destacado, oculto_nota: String(r.oculto_nota ?? ''),
    ingredient_icons: (r.ingredient_icons as string[]) ?? [], nutrition: (r.nutrition as DishView['nutrition']) ?? {},
  }
}

function mapOrder(r: Record<string, unknown>): Order {
  const items = ((r.order_items as Record<string, unknown>[]) ?? []).map((i) => ({
    dish_id: String(i.dish_id ?? ''), dish_name: String(i.dish_name), unit_price: num(i.unit_price), qty: num(i.qty), photo: String(i.photo ?? ''),
    extras: ((i.extras as { id: string; name: string; price: number }[]) ?? []).map((x) => ({ ...x, price: Number(x.price) })),
    extras_total: num(i.extras_total),
  }))
  let status = r.status as OrderStatus
  if (status === 'reservado' && r.reserved_until && new Date(String(r.reserved_until)).getTime() < Date.now()) status = 'expirado'
  return {
    ...(r as unknown as Order), status, items,
    subtotal: num(r.subtotal), delivery_cost: num(r.delivery_cost), total: num(r.total), rating: numOrNull(r.rating),
    history: (r.history as Order['history']) ?? [], guests: num(r.guests) || 1,
    discount: num(r.discount), comision: numOrNull(r.comision),
    tarifa_delivery: num(r.tarifa_delivery), repartidor_lat: numOrNull(r.repartidor_lat), repartidor_lng: numOrNull(r.repartidor_lng),
    delivery_km: numOrNull(r.delivery_km), delivery_lat: numOrNull(r.delivery_lat), delivery_lng: numOrNull(r.delivery_lng), pickup_lat: numOrNull(r.pickup_lat), pickup_lng: numOrNull(r.pickup_lng),
  }
}

export class SupabaseApi implements Api {
  mode = 'supabase' as const
  onlinePayments: 'mercadopago' | 'none'
  mercadoPagoPublicKey: string
  private sb: SupabaseClient
  private uidCache: string | null = null

  constructor(url: string, key: string, mpPublicKey = '') {
    this.mercadoPagoPublicKey = mpPublicKey
    this.onlinePayments = mpPublicKey ? 'mercadopago' : 'none'
    this.sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  }

  private async myId(): Promise<string> {
    const { data } = await this.sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('NO_AUTENTICADO')
    this.uidCache = id
    return id
  }

  // ---------- Sesión ----------
  async currentProfile(): Promise<Profile | null> {
    const { data } = await this.sb.auth.getSession()
    if (!data.session) return null
    const r = await this.sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle()
    return (check(r) as Profile) ?? null
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw new Error(error.message)
    const p = await this.currentProfile()
    if (!p) throw new Error('No encontramos tu perfil. Escríbenos para ayudarte.')
    return p
  }
  async signUp(input: SignUpInput) {
    const res = await this.sb.auth.signUp({
      email: input.email.trim(), password: input.password,
      options: { data: { ...input.profile, role: input.role }, emailRedirectTo: location.origin + location.pathname },
    })
    if (res.error) throw new Error(res.error.message)
    if (!res.data.session) return { profile: null, needsConfirmation: true }
    return { profile: await this.currentProfile(), needsConfirmation: false }
  }
  async signOut() { await this.sb.auth.signOut(); this.uidCache = null }
  async resetPassword(email: string) {
    // el enlace del correo debe llevar a una página web real: desde el APK (https://localhost) o un archivo HTML
    // no hay dirección pública, así que se usa la web publicada (config.js → webUrl) o, si no hay, la "Site URL" de Supabase
    const cfg = window.MAMAYS_CONFIG?.webUrl?.trim()
    const publica = /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    const redirectTo = cfg || (publica ? location.origin + location.pathname : undefined)
    check(await this.sb.auth.resetPasswordForEmail(email.trim(), redirectTo ? { redirectTo } : {}))
  }
  // ---------- v4.1 · Mamita con celular (Edge Function «mamita-celular») ----------
  private async callCelular(body: Record<string, unknown>) {
    const { data, error } = await this.sb.functions.invoke('mamita-celular', { body })
    if (error) {
      let msg = error.message
      try { const j = await (error as unknown as { context: Response }).context.json(); msg = j.error || j.message || msg } catch { /* sin cuerpo */ }
      throw new Error(msg)
    }
    if (data?.error) throw new Error(data.error)
    return data as Record<string, string>
  }
  async ingresarConCelular(celular: string, clave: string) {
    // 1) cuenta creada con celular (rápido, sin servidor intermedio)
    const { error } = await this.sb.auth.signInWithPassword({ email: correoDeCelular(celular), password: clave })
    if (error) {
      if (!/invalid login credentials|invalid_credentials/i.test(error.message)) throw new Error(error.message)
      // 2) mamita que se registró con su correo: el servidor busca su cuenta por el celular
      const s = await this.callCelular({ accion: 'ingresar', celular, clave })
      check(await this.sb.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token }))
    }
    this.uidCache = null
    const p = await this.currentProfile()
    if (!p) throw new Error('No encontramos tu perfil. Escríbenos para ayudarte.')
    return p
  }
  async recuperarPorCelular(celular: string) {
    const r = await this.callCelular({ accion: 'recuperar', celular })
    return { modo: r.modo as 'correo' | 'whatsapp' | 'no_existe', pista: r.pista }
  }
  async verificarCodigoCelular(celular: string, codigo: string) {
    const s = await this.callCelular({ accion: 'verificar', celular, codigo })
    check(await this.sb.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token }))
    this.uidCache = null
  }
  // ---------- v4.2 · SMS ----------
  async enviarCodigoSms(celular: string) {
    const phone = '+51' + celular.replace(/\D/g, '').slice(-9)
    const { error } = await this.sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: false, channel: 'sms' } })
    if (!error) return 'enviado' as const
    const m = `${error.message} ${(error as { code?: string }).code ?? ''}`
    if (/signups? not allowed|otp_disabled|user not found/i.test(m)) return 'no_existe' as const
    if (/provider|sms_send_failed|phone_provider_disabled|unsupported phone/i.test(m)) return 'sin_sms' as const
    if (/only request this after|rate limit|over_sms_send_rate_limit/i.test(m)) throw new Error('SMS_ESPERA')
    throw new Error(error.message)
  }
  async verificarCodigoSms(celular: string, codigo: string) {
    const phone = '+51' + celular.replace(/\D/g, '').slice(-9)
    const { error } = await this.sb.auth.verifyOtp({ phone, token: codigo.replace(/\D/g, ''), type: 'sms' })
    if (error) throw new Error('CODIGO_INVALIDO')
    this.uidCache = null
  }
  async verificarCodigoRecuperacion(email: string, codigo: string) {
    const { error } = await this.sb.auth.verifyOtp({ email: email.trim(), token: codigo.replace(/\D/g, ''), type: 'recovery' })
    if (error) throw new Error(error.message)
  }
  async cambiarContrasena(nueva: string) {
    const { data } = await this.sb.auth.getSession()
    if (!data.session) throw new Error('SIN_SESION_RECUPERACION')
    const { error } = await this.sb.auth.updateUser({ password: nueva })
    // si escribió la MISMA contraseña que ya tenía, no es un error: el código ya la dejó entrar
    if (error && !/different from the old password|same_password/i.test(error.message + ((error as { code?: string }).code ?? ''))) throw new Error(error.message)
    this.uidCache = null
    const p = await this.currentProfile()
    if (!p) throw new Error('No encontramos tu perfil. Escríbenos para ayudarte.')
    return p
  }
  /** Aviso cuando alguien entra por el enlace «restablecer contraseña» del correo */
  alRecuperar(cb: () => void) {
    const { data } = this.sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') cb() })
    return () => data.subscription.unsubscribe()
  }
  async updateProfile(patch: Partial<Profile>) {
    const id = await this.myId()
    const clean: Record<string, unknown> = {}
    for (const k of PROFILE_EDITABLE) if (k in patch) clean[k] = patch[k]
    return check(await this.sb.from('profiles').update(clean).eq('id', id).select('*').single()) as Profile
  }

  // ---------- Catálogo ----------
  async listDishes() {
    const rows = check(await this.sb.from('dishes_view').select('*').eq('paused', false).eq('oculto_admin', false).eq('mamita_estado', 'activa').order('created_at', { ascending: false }))
    return (rows ?? []).map(mapDish)
  }
  async getDish(id: string) {
    const r = check(await this.sb.from('dishes_view').select('*').eq('id', id).maybeSingle())
    return r ? mapDish(r) : null
  }
  async listMamitas() {
    const rows = check(await this.sb.from('mamitas_public').select('*'))
    return (rows ?? []).map((r) => ({ ...r, rating: numOrNull(r.rating) })) as MamitaPublic[]
  }
  async getMamita(id: string) {
    const r = check(await this.sb.from('mamitas_public').select('*').eq('id', id).maybeSingle())
    return r ? ({ ...r, rating: numOrNull(r.rating) } as MamitaPublic) : null
  }

  // ---------- Mamita ----------
  async listMyDishes() {
    const id = await this.myId()
    const rows = check(await this.sb.from('dishes_view').select('*').eq('mamita_id', id).order('created_at', { ascending: false }))
    return (rows ?? []).map(mapDish)
  }
  async saveDish(d: Partial<Dish>) {
    const id = await this.myId()
    const row: Record<string, unknown> = {}
    for (const k of DISH_FIELDS) if (k in d) row[k] = d[k]
    if (d.delivery_mode === 'recojo') row.delivery_cost = null
    row.updated_at = new Date().toISOString()
    const q = d.id
      ? this.sb.from('dishes').update(row).eq('id', d.id).eq('mamita_id', id).select('*').single()
      : this.sb.from('dishes').insert({ ...row, mamita_id: id }).select('*').single()
    return check(await q) as Dish
  }
  async deleteDish(id: string) { check(await this.sb.from('dishes').delete().eq('id', id)) }
  async uploadImage(kind: ImageKind, blob: Blob) {
    const id = await this.myId()
    const bucket = kind === 'voucher' ? 'vouchers' : 'public-images'
    const path = `${id}/${kind}-${uid()}.jpg`
    check(await this.sb.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: false }))
    if (bucket === 'vouchers') return path
    return this.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl
  }
  async resolveImage(kind: ImageKind, ref: string) {
    if (kind !== 'voucher' || !ref || ref.startsWith('http') || ref.startsWith('data:')) return ref
    const r = check(await this.sb.storage.from('vouchers').createSignedUrl(ref, 3600))
    return r?.signedUrl ?? ''
  }

  // ---------- Pedidos ----------
  async placeOrder(input: PlaceOrderInput) {
    return check(await this.sb.rpc('place_order', { p: input })) as string
  }
  async submitVoucher(orderId: string, ref: string, codigo = '') {
    check(await this.sb.rpc('submit_voucher', { p_order: orderId, p_voucher: ref, p_codigo: codigo }))
  }
  async listMyOrders() {
    await this.sb.rpc('expire_reservations')
    const rows = check(await this.sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(100))
    const yo = await this.myId()
    return (rows ?? []).map(mapOrder).filter((o) => !(o.comensal_id === yo && o.oculto_comensal))
  }
  async getOrder(id: string) {
    const r = check(await this.sb.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle())
    return r ? mapOrder(r) : null
  }
  async placeOrders(input: PlaceOrdersInput) {
    return (check(await this.sb.rpc('place_orders', { p: input })) as string[]) ?? []
  }
  async getOrderGroup(id: string) {
    const o = await this.getOrder(id)
    if (!o) return []
    if (!o.group_id) return [o]
    const rows = check(await this.sb.from('orders').select('*, order_items(*)').eq('group_id', o.group_id).order('created_at'))
    return (rows ?? []).map(mapOrder)
  }

  // ---------- Cierre, constancia, tenedores, interacciones ----------
  async estadoPedidos() {
    const r = check(await this.sb.rpc('estado_pedidos')) as EstadoPedidos
    return { ...r, abierto: !!r.abierto }
  }
  async usarConstancia(orderId: string) { check(await this.sb.rpc('usar_constancia', { p_order: orderId })) }
  /** Supabase Realtime: cada aviso nuevo del usuario llega al instante (la seguridad RLS filtra solo los suyos) */
  suscribirCambios(cb: () => void) {
    const ch = this.sb.channel(`avisos-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => cb())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => cb())
      .subscribe()
    return () => { void this.sb.removeChannel(ch) }
  }
  // ---------- v4.0 · Chat y cumpleaños ----------
  async misConversaciones() {
    const rows = check(await this.sb.rpc('mis_conversaciones')) as Conversacion[] | null
    return rows ?? []
  }
  async listMensajes(comensalId: string, mamitaId: string) {
    const rows = check(await this.sb.from('mensajes').select('*').eq('comensal_id', comensalId).eq('mamita_id', mamitaId).order('created_at', { ascending: true }).limit(300))
    return (rows ?? []) as Mensaje[]
  }
  async enviarMensaje(m: { comensal_id: string; mamita_id: string; body: string; dish_id?: string | null }) {
    const id = await this.myId()
    check(await this.sb.from('mensajes').insert({ ...m, dish_id: m.dish_id ?? null, body: m.body.trim(), autor_id: id }))
  }
  async marcarLeidos(otroId: string) { check(await this.sb.rpc('marcar_leidos', { p_otro: otroId })) }
  suscribirMensajes(cb: () => void) {
    const ch = this.sb.channel(`chat-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes' }, () => cb())
      .subscribe()
    return () => { void this.sb.removeChannel(ch) }
  }
  async regaloCumpleanos() {
    const { data, error } = await this.sb.rpc('regalo_cumpleanos')
    return !error && data === true
  }
  // ---------- v5.0 · Delivery por distancia (Edge Function «delivery») ----------
  async cotizarDelivery(input: { mamita_ids: string[]; lat?: number | null; lng?: number | null; direccion?: string; zona?: string }) {
    const { data, error } = await this.sb.functions.invoke('delivery', { body: input })
    if (!error && data && !data.error) return data as ResultadoDelivery
    // sin la función: el servidor igual calcula la distancia al crear el pedido (si hay ubicación)
    if (input.lat == null || input.lng == null) return null
    const cot = await Promise.all(input.mamita_ids.map(async (id) => {
      const r = check(await this.sb.rpc('costo_delivery_pedido', { p_mamita: id, p_lat: input.lat, p_lng: input.lng })) as { km: number | null; costo: number | null; fuente: string | null; fuera: boolean }[]
      const x = r?.[0]
      return { mamita_id: id, cotizacion_id: null, km: x?.km != null ? Number(x.km) : null, costo: x?.costo != null ? Number(x.costo) : null, fuera_de_zona: !!x?.fuera, fuente: (x?.fuente ?? null) as 'aprox' | null }
    }))
    return { lat: input.lat, lng: input.lng, fuente_ubicacion: 'gps', cotizaciones: cot }
  }
  async tarifaDelivery() { return ((check(await this.sb.rpc('tarifa_delivery_tabla')) as TramoTarifa[]) ?? []).map((t) => ({ hasta_km: Number(t.hasta_km), costo: Number(t.costo) })) }
  async adminSetTarifaDelivery(tabla: TramoTarifa[]) { check(await this.sb.rpc('admin_set_tarifa_delivery', { p_tabla: tabla })) }
  // ---------- v5.0 · Eventos ----------
  async crearEvento(e: NuevoEvento) { return String(check(await this.sb.rpc('crear_evento', { p: e }))) }
  async misEventos() {
    const rows = check(await this.sb.from('eventos').select('*').order('created_at', { ascending: false }).limit(100)) as Record<string, unknown>[] | null
    return (rows ?? []).map((r) => ({ ...(r as unknown as Evento), subtotal: num(r.subtotal), delivery_cost: num(r.delivery_cost), comision: num(r.comision), total: num(r.total), km: numOrNull(r.km),
      menu: ((r.menu as EventoItem[]) ?? []).map((i) => ({ ...i, unit_price: Number(i.unit_price), qty: Number(i.qty) })) }))
  }
  async eventoEstado(id: string, status: EstadoEvento, extra: Record<string, string> = {}) { check(await this.sb.rpc('evento_estado', { p_id: id, p_status: status, p_extra: extra })) }
  async ocultarPedido(id: string) { check(await this.sb.rpc('ocultar_pedido', { p_order: id })) }
  /* ---------- v7.0 · Repartidor aliado ---------- */
  async repartidorListos() {
    const r = check(await this.sb.rpc('repartidor_pedidos_listos')) as PedidoListo[] | null
    return (r ?? []).map((x) => ({ ...x, tarifa: Number(x.tarifa), platos: Number(x.platos), km: x.km == null ? null : Number(x.km) }))
  }
  async repartidorTomar(orderId: string) { check(await this.sb.rpc('repartidor_tomar', { p_order: orderId })) }
  async repartidorMiRuta() {
    const r = check(await this.sb.rpc('repartidor_mi_ruta')) as MiRuta | null
    return r ? { ...r, tarifa: Number(r.tarifa), platos: Number(r.platos) } : null
  }
  async repartidorRecogi(orderId: string, u: Ubicacion) { check(await this.sb.rpc('repartidor_recogi', { p_order: orderId, p_lat: u?.lat ?? null, p_lng: u?.lng ?? null })) }
  async repartidorEntregue(orderId: string, u: Ubicacion) { check(await this.sb.rpc('repartidor_entregue', { p_order: orderId, p_lat: u?.lat ?? null, p_lng: u?.lng ?? null })) }
  async repartidorReportar(orderId: string, motivo: MotivoReporte, nota: string) { check(await this.sb.rpc('repartidor_reportar', { p_order: orderId, p_motivo: motivo, p_nota: nota })) }
  async repartidorElegirAliado(aliado: 'nodo' | 'deliboy') {
    check(await this.sb.rpc('repartidor_elegir_aliado', { p_aliado: aliado }))
    return (await this.currentProfile())!
  }
  async repartidorPosicion(lat: number, lng: number) { return (check(await this.sb.rpc('repartidor_posicion', { p_lat: lat, p_lng: lng })) === 'llego' ? 'llego' : 'ok') as 'ok' | 'llego' }
  async repartidorLlegue(orderId: string, u: Ubicacion) { check(await this.sb.rpc('repartidor_llegue', { p_order: orderId, p_lat: u?.lat ?? null, p_lng: u?.lng ?? null })) }
  async comensalPagarDelivery(orderId: string, ref: string, codigo: string) { check(await this.sb.rpc('comensal_pagar_delivery', { p_order: orderId, p_voucher: ref, p_codigo: codigo })) }
  async comensalConfirmarRecibido(orderId: string) { check(await this.sb.rpc('comensal_confirmar_recibido', { p_order: orderId })) }
  async mamitaConfirmarEntrega(orderId: string) { check(await this.sb.rpc('mamita_confirmar_entrega', { p_order: orderId })) }
  async repartidorFotoEntrega(orderId: string, ref: string) { check(await this.sb.rpc('repartidor_foto_entrega', { p_order: orderId, p_foto: ref })) }
  async repartidorPagos(dias: number) {
    return ((check(await this.sb.rpc('repartidor_pagos', { p_dias: dias })) as PagoRecibido[] | null) ?? []).map((p) => ({ ...p, monto: Number(p.monto) }))
  }
  async repartidorHistorial(dias: number) {
    const r = check(await this.sb.rpc('repartidor_historial', { p_dias: dias })) as EntregaHist[] | null
    return (r ?? []).map((x) => ({ ...x, tarifa: Number(x.tarifa) }))
  }
  async repartidorResumen() {
    const r = check(await this.sb.rpc('repartidor_resumen')) as ResumenRepartidor
    return { entregas: Number(r.entregas), total_tarifas: Number(r.total_tarifas), a_tiempo: Number(r.a_tiempo), puntualidad: r.puntualidad == null ? null : Number(r.puntualidad) }
  }
  async adminRepartidores() {
    const r = check(await this.sb.rpc('admin_repartidores')) as AdminRepartidores
    return { ...r, repartidores: r.repartidores.map((x) => ({ ...x, tarifas: Number(x.tarifas), entregas: Number(x.entregas), a_tiempo: Number(x.a_tiempo) })), entregas_aliados: Number(r.entregas_aliados), entregas_a_tiempo: Number(r.entregas_a_tiempo) }
  }
  async adminRepartidorEstado(id: string, estado: 'activa' | 'suspendida', nota = '') { check(await this.sb.rpc('admin_repartidor_estado', { p_id: id, p_estado: estado, p_nota: nota })) }
  async adminReporteResuelto(id: number) { check(await this.sb.rpc('admin_reporte_resuelto', { p_id: id })) }
  async preguntarOllita(pregunta: string, historial: { rol: 'mamita' | 'ollita'; texto: string }[]) {
    const local = responderLocal(pregunta)
    try {
      const r = await Promise.race([
        this.sb.functions.invoke('ollita-ia', { body: { pregunta, historial, hechos: HECHOS_MAMAYS } }),
        new Promise<never>((_, mal) => setTimeout(() => mal(new Error('TIEMPO')), 15_000)),
      ])
      const texto = (r.data as { respuesta?: string } | null)?.respuesta
      if (!r.error && texto) return { texto, ir: local.ir, fuente: 'ia' as const }
    } catch { /* sin internet o sin IA: respuestas guardadas */ }
    return { ...local, fuente: 'local' as const }
  }
  async avisarLlegada(orderId: string) {
    check(await this.sb.rpc('avisar_llegada', { p_order: orderId }))
  }
  async calificarComensal(orderId: string, rating: number, body = '') {
    check(await this.sb.rpc('calificar_comensal', { p_order: orderId, p_rating: rating, p_body: body }))
  }
  async reputacion(ids: string[]) {
    if (!ids.length) return {}
    const rows = (check(await this.sb.rpc('reputacion_comensales', { p_ids: ids })) ?? []) as { comensal_id: string; promedio: number; total: number }[]
    return Object.fromEntries(rows.map((r) => [r.comensal_id, { promedio: Number(r.promedio), total: Number(r.total) }]))
  }
  async misCalificacionesAComensales() {
    const rows = (check(await this.sb.from('comensal_ratings').select('order_id, rating').eq('mamita_id', await this.myId())) ?? []) as { order_id: string; rating: number }[]
    return Object.fromEntries(rows.map((r) => [r.order_id, r.rating]))
  }
  registrarInteraccion(tipo: InteraccionTipo, ref?: string, detalle: Record<string, unknown> = {}) {
    void this.sb.rpc('registrar_interaccion', { p_tipo: tipo, p_ref: ref ?? null, p_detalle: detalle }).then(() => {}, () => {})
  }
  async adminSetCierre(modo: CierreModo, hora?: string) {
    const r = check(await this.sb.rpc('admin_set_cierre', { p_modo: modo, p_hora: hora ?? null })) as EstadoPedidos
    return { ...r, abierto: !!r.abierto }
  }

  // ---------- Administrador ----------
  async adminDatos(desde: string, hasta: string) {
    const r = check(await this.sb.rpc('admin_datos', { p_desde: desde, p_hasta: hasta })) as AdminDatos
    return {
      comision_pct: Number(r.comision_pct), comision_plato: Number(r.comision_plato ?? 3), contacto: r.contacto, usuarios: r.usuarios, cierre: r.cierre, interacciones: r.interacciones ?? {},
      pedidos: (r.pedidos ?? []).map((o) => ({
        ...o, subtotal: Number(o.subtotal), delivery_cost: Number(o.delivery_cost), discount: Number(o.discount ?? 0), total: Number(o.total),
        comision: Number(o.comision ?? 0), comensal_allergies: o.comensal_allergies ?? [],
        items: (o.items ?? []).map((i) => ({ ...i, unit_price: Number(i.unit_price), extras_total: Number(i.extras_total ?? 0) })),
      })),
    }
  }
  async adminSetComision(pct: number) { return Number(check(await this.sb.rpc('admin_set_comision', { p_pct: pct }))) }

  // ---------- v6.0 · Alta de mamitas y Supervisor ----------
  async enviarRegistroMamita() { return check(await this.sb.rpc('enviar_registro_mamita')) as EstadoCuenta }
  async bannersActivos(publico: 'comensal' | 'mamita' = 'comensal') { return (check(await this.sb.rpc('banners_activos', { p_publico: publico })) ?? []) as Banner[] }
  async reportarResena(id: string, motivo: string) { check(await this.sb.rpc('reportar_resena', { p_id: id, p_motivo: motivo })) }
  async adminSupervisor() {
    const r = check(await this.sb.rpc('admin_supervisor')) as SupervisorDatos
    const n = (x: unknown) => (x == null ? null : Number(x))
    return {
      ...r,
      mamitas: r.mamitas.map((m) => ({ ...m, rating: n(m.rating), ventas: Number(m.ventas), house_rules: m.house_rules ?? [], home_photos: m.home_photos ?? [] })),
      comensales: r.comensales.map((c) => ({ ...c, gastado: Number(c.gastado), monedas: Number(c.monedas), allergies: c.allergies ?? [] })),
      platos: r.platos.map((p) => ({ ...p, price: Number(p.price), rating: n(p.rating), vendidos: Number(p.vendidos) })),
      premios: r.premios.map((p) => ({ ...p, value: Number(p.value) })),
      monedas: { por_sol: Number(r.monedas?.por_sol ?? 1), bono_primera: Number(r.monedas?.bono_primera ?? 20) },
    }
  }
  async adminPedidosDetalle(desde: string, hasta: string) {
    return ((check(await this.sb.rpc('admin_pedidos_detalle', { p_desde: desde, p_hasta: hasta })) ?? []) as PedidoDetalle[]).map((d) => ({ ...d, delivery_km: d.delivery_km == null ? null : Number(d.delivery_km) }))
  }
  async adminCuentaEstado(id: string, estado: 'activa' | 'observada' | 'suspendida', nota = '') { check(await this.sb.rpc('admin_cuenta_estado', { p_id: id, p_estado: estado, p_nota: nota })) }
  async adminPlato(id: string, accion: AccionPlato, nota = '') { check(await this.sb.rpc('admin_plato', { p_id: id, p_accion: accion, p_nota: nota })) }
  async adminResena(id: string, accion: AccionResena) { check(await this.sb.rpc('admin_resena', { p_id: id, p_accion: accion })) }
  async adminCalificaciones() { return check(await this.sb.rpc('admin_calificaciones')) as AdminCalificaciones }
  async adminModerarResena(id: string, decision: 'aprobar' | 'rechazar', motivo = '') { check(await this.sb.rpc('admin_moderar_resena', { p_id: id, p_decision: decision, p_motivo: motivo })) }
  async mamitaCerrarPedidos(cerrar: boolean) { check(await this.sb.rpc('mamita_cerrar_pedidos', { p_cerrar: cerrar })) }
  async adminMarcarEntregado(orderId: string, nota = '') { check(await this.sb.rpc('admin_marcar_entregado', { p_order: orderId, p_nota: nota })) }
  async adminAlertaRevisarAhora() { return Number(check(await this.sb.rpc('admin_alerta_revisar_ahora'))) }
  async reportarProblema(orderId: string, categoria: CategoriaReclamo, comentario: string, fotoRef: string) {
    return String(check(await this.sb.rpc('comensal_reportar_problema', { p_order: orderId, p_categoria: categoria, p_comentario: comentario, p_foto: fotoRef })))
  }
  async misReclamos() { return (check(await this.sb.from('reclamos').select('*').order('created_at', { ascending: false })) ?? []) as Reclamo[] }
  async adminReclamos() { return check(await this.sb.rpc('admin_reclamos')) as AdminReclamos }
  async adminResponderReclamo(id: string, respuesta: string, solucion: SolucionReclamo, detalle: string) {
    check(await this.sb.rpc('admin_responder_reclamo', { p_id: id, p_respuesta: respuesta, p_solucion: solucion, p_detalle: detalle }))
  }
  async adminCerrarReclamo(id: string) { check(await this.sb.rpc('admin_cerrar_reclamo', { p_id: id })) }
  async miCalificacion(orderId: string) {
    return (check(await this.sb.from('reviews').select('*').eq('order_id', orderId).eq('kind', 'mamita').maybeSingle()) as Review | null) ?? null
  }
  async adminGuardarBanner(b: Partial<Banner>) { return String(check(await this.sb.rpc('admin_guardar_banner', { p: b }))) }
  async adminBorrarBanner(id: string) { check(await this.sb.rpc('admin_borrar_banner', { p_id: id })) }
  async adminGuardarPremio(p: Partial<PremioAdmin>) { return String(check(await this.sb.rpc('admin_guardar_premio', { p }))) }
  async adminSetMonedas(porSol: number, bono: number) { check(await this.sb.rpc('admin_set_monedas', { p_por_sol: porSol, p_bono: bono })) }
  async adminEnviarAviso(publico: 'comensal' | 'mamita' | 'todos', titulo: string, cuerpo: string) { return Number(check(await this.sb.rpc('admin_enviar_aviso', { p_publico: publico, p_titulo: titulo, p_cuerpo: cuerpo }))) }
  async comisionPlato() { return Number(check(await this.sb.rpc('comision_plato'))) }
  async adminSetComisionPlato(monto: number) { return Number(check(await this.sb.rpc('admin_set_comision_plato', { p_monto: monto }))) }
  async adminRestablecerClave(dato: string, nueva: string) {
    return check(await this.sb.rpc('admin_restablecer_clave', { p_dato: dato, p_nueva: nueva })) as { nombre: string; rol: string; ingresa_con: string }
  }
  async contacto(): Promise<Contacto> {
    const r = check(await this.sb.from('app_config').select('contacto_whatsapp, contacto_horario, contacto_nombre').eq('id', 1).maybeSingle()) as Record<string, string> | null
    return { whatsapp: r?.contacto_whatsapp ?? '', horario: r?.contacto_horario ?? '', nombre: r?.contacto_nombre ?? '' }
  }
  async adminSetContacto(c: Contacto) { check(await this.sb.rpc('admin_set_contacto', { p_whatsapp: c.whatsapp, p_horario: c.horario, p_nombre: c.nombre })) }
  async comisionPct() { return Number(check(await this.sb.rpc('comision_pct'))) }

  // ---------- Monedas Mamays ----------
  async misMonedas() {
    const r = check(await this.sb.rpc('mis_monedas')) as MisMonedas
    return { ...r, saldo: Number(r.saldo), ganadas_mes: Number(r.ganadas_mes), pedidos: Number(r.pedidos), nivel: { ...r.nivel, mult: Number(r.nivel.mult) } }
  }
  async listPoints() {
    const uid = await this.myId()
    return (check(await this.sb.from('points_ledger').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(100)) ?? []) as PointsEntry[]
  }
  async listRewards() {
    const me = await this.currentProfile()
    const rows = (check(await this.sb.from('rewards').select('*').eq('role', me?.role ?? 'comensal').order('sort')) ?? []) as Reward[]
    return rows.map((r) => ({ ...r, value: Number(r.value) }))
  }
  async redeemReward(rewardId: string) {
    const r = check(await this.sb.rpc('canjear_premio', { p_reward: rewardId })) as Redemption
    return { ...r, value: Number(r.value) }
  }
  async listRedemptions() {
    const uid = await this.myId()
    const rows = (check(await this.sb.from('redemptions').select('*').eq('user_id', uid).order('created_at', { ascending: false })) ?? []) as Redemption[]
    return rows.map((r) => ({ ...r, value: Number(r.value) }))
  }
  async ranking(role: Role) {
    return (check(await this.sb.rpc('ranking_mes', { p_role: role })) ?? []) as RankRow[]
  }

  async setOrderStatus(id: string, status: OrderStatus, reason = '') {
    check(await this.sb.rpc('set_order_status', { p_order: id, p_status: status, p_reason: reason }))
  }
  async submitReviews(id: string, input: ReviewsInput) {
    check(await this.sb.rpc('submit_reviews', { p_order: id, p: input }))
  }
  async listReviews(f: { dishId?: string; mamitaId?: string }) {
    let q = this.sb.from('reviews').select('*').order('created_at', { ascending: false }).limit(100)
    if (f.dishId) q = q.eq('dish_id', f.dishId)
    if (f.mamitaId) q = q.eq('mamita_id', f.mamitaId)
    return ((check(await q) ?? []) as Review[])
  }
  async addComment(dishId: string, body: string) {
    check(await this.sb.rpc('add_comment', { p_dish: dishId, p_body: body }))
  }
  async deleteComment(id: string) {
    check(await this.sb.from('reviews').delete().eq('id', id))
  }
  async replyReview(id: string, reply: string) {
    check(await this.sb.rpc('reply_review', { p_review: id, p_reply: reply }))
  }


  // ---------- Pagos en línea: la Edge Function "pagar" habla con Mercado Pago ----------
  private async callPagar(body: Record<string, unknown>): Promise<PayResult> {
    const { data, error } = await this.sb.functions.invoke('pagar', { body })
    if (error) {
      let msg = error.message
      try { const j = await (error as unknown as { context: Response }).context.json(); msg = j.error || j.message || msg } catch { /* sin cuerpo */ }
      throw new Error(msg)
    }
    if (data?.error) throw new Error(data.error)
    return data as PayResult
  }
  async payOnline(orderId: string, input: PayInput) {
    return this.callPagar({ action: 'pay', order_id: orderId, token: input.token, payment_method_id: input.payment_method_id,
      issuer_id: input.issuer_id, installments: input.installments ?? 1, identification: input.identification })
  }
  async confirmChallenge(orderId: string) {
    return this.callPagar({ action: 'status', order_id: orderId })
  }

  // ---------- Avisos y favoritos ----------
  async listNotifications() {
    return (check(await this.sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)) ?? []) as AppNotification[]
  }
  async markNotificationsRead() {
    const id = this.uidCache ?? (await this.myId())
    check(await this.sb.from('notifications').update({ read: true }).eq('user_id', id).eq('read', false))
  }
  async listFavorites() {
    return ((check(await this.sb.from('favorites').select('dish_id')) ?? []) as { dish_id: string }[]).map((r) => r.dish_id)
  }
  async toggleFavorite(dishId: string) {
    const id = await this.myId()
    const exists = check(await this.sb.from('favorites').select('dish_id').eq('dish_id', dishId).maybeSingle())
    if (exists) { check(await this.sb.from('favorites').delete().eq('user_id', id).eq('dish_id', dishId)); return false }
    check(await this.sb.from('favorites').insert({ user_id: id, dish_id: dishId }))
    return true
  }
}
