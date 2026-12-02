import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Api, ImageKind } from './api'
import type {
  AdminDatos, AppNotification, CierreModo, EstadoPedidos, InteraccionTipo, Dish, DishView, MamitaPublic, MisMonedas, Order, OrderStatus, PayInput, PayResult, PlaceOrderInput, PlaceOrdersInput, PointsEntry, Profile,
  RankRow, Redemption, Review, ReviewsInput, Reward, Role, SignUpInput, Contacto } from '../lib/types'
import { uid } from '../lib/format'

const num = (x: unknown) => (x == null ? 0 : Number(x))
const numOrNull = (x: unknown) => (x == null ? null : Number(x))

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

const DISH_FIELDS: (keyof Dish)[] = [
  'name', 'description', 'category', 'price', 'portions', 'ingredients', 'allergens', 'tags', 'delivery_mode',
  'delivery_cost', 'available_from', 'available_to', 'conservation', 'photos', 'paused', 'extras', 'dine_in',
]
const PROFILE_EDITABLE: (keyof Profile)[] = [
  'full_name', 'phone', 'zone', 'address', 'allergies', 'other_allergies', 'preferences', 'avoid_foods',
  'public_zone_label', 'bio', 'home_description', 'show_home', 'home_photos', 'avatar_url', 'yape_name', 'yape_phone', 'lat', 'lng',
  'onboarded', 'home_lat', 'home_lng', 'house_rules', 'bienvenida_vista', 'plin_name', 'plin_phone',
]

function mapDish(r: Record<string, unknown>): DishView {
  return {
    ...(r as unknown as DishView),
    price: num(r.price), portions: num(r.portions), delivery_cost: numOrNull(r.delivery_cost),
    sold: num(r.sold), reserved: num(r.reserved), available: num(r.available),
    mamita_rating: numOrNull(r.mamita_rating), rating: numOrNull(r.rating),
    allergens: (r.allergens as string[]) ?? [], tags: (r.tags as string[]) ?? [], photos: (r.photos as string[]) ?? [],
    extras: ((r.extras as DishView['extras']) ?? []).map((x) => ({ ...x, price: Number(x.price) })),
    dine_in: !!r.dine_in, review_count: num(r.review_count),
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
    delivery_lat: numOrNull(r.delivery_lat), delivery_lng: numOrNull(r.delivery_lng), pickup_lat: numOrNull(r.pickup_lat), pickup_lng: numOrNull(r.pickup_lng),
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
  async verificarCodigoRecuperacion(email: string, codigo: string) {
    const { error } = await this.sb.auth.verifyOtp({ email: email.trim(), token: codigo.replace(/\D/g, ''), type: 'recovery' })
    if (error) throw new Error(error.message)
  }
  async cambiarContrasena(nueva: string) {
    const { data } = await this.sb.auth.getSession()
    if (!data.session) throw new Error('SIN_SESION_RECUPERACION')
    const { error } = await this.sb.auth.updateUser({ password: nueva })
    if (error) throw new Error(error.message)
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
    const rows = check(await this.sb.from('dishes_view').select('*').eq('paused', false).order('created_at', { ascending: false }))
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
  async submitVoucher(orderId: string, ref: string) {
    check(await this.sb.rpc('submit_voucher', { p_order: orderId, p_voucher: ref }))
  }
  async listMyOrders() {
    await this.sb.rpc('expire_reservations')
    const rows = check(await this.sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(100))
    return (rows ?? []).map(mapOrder)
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
