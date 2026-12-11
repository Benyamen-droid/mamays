/**
 * MODO DEMO: misma lógica que supabase/schema.sql, pero guardada en el dispositivo (localStorage).
 * Sirve para probar la app sin configurar nada. Las reglas (stock, reserva de 15 min,
 * estados permitidos, precios calculados aquí y no en la pantalla) son las mismas.
 */
import type { Api, ImageKind } from './api'
import type {
  AdminDatos, AdminPedido, AppNotification, CierreModo, InteraccionTipo, Reputacion, Dish, DishView, Extra, MamitaPublic, MisMonedas, Order, OrderStatus, PayInput, PayResult, PlaceOrderInput, PlaceOrdersInput,
  PointsEntry, Profile, RankRow, Redemption, Review, ReviewsInput, Reward, Role, SignUpInput, Contacto, Mensaje, Conversacion, CotizacionDelivery, TramoTarifa, EstadoEvento, Evento, NuevoEvento,
  EstadoCuenta, Banner, SupervisorDatos, PedidoDetalle, AccionPlato, AccionResena, PremioAdmin, AccionAdmin, AdminCalificaciones, CalificacionAdmin, AdminReclamos, CategoriaReclamo, Reclamo, SolucionReclamo,
  PedidoListo, MiRuta, EntregaHist, PagoRecibido, ResumenRepartidor, AdminRepartidores, MotivoReporte, Ubicacion, RepartidorAdmin } from '../lib/types'
import { blobToDataUrl, codigoPedido, expValida, horarioTexto, luhn, sleep, uid } from '../lib/format'
import { CATEGORIAS_RECLAMO, MOTIVOS_PAGO, RESERVA_MINUTOS, SOLUCIONES_RECLAMO, ZONA_COORDS, comisionDe } from '../lib/constants'
import { haversineKm } from '../lib/route'
import { soles } from '../lib/format'
import { tarifaAliado } from '../lib/delivery'
import { responderLocal } from '../lib/ollitaSaber'
import { kitchenArt } from './demoArt'
import { PHOTOS, aFotoLocal, photoUrl, type RealPhoto } from './realPhotos'
import { ahoraConfiable, sincronizarReloj } from '../lib/reloj'

/** v7.1 · una calificación cuenta y se muestra solo si la administradora la aprobó (sin valor = datos antiguos, aprobados) */
const aprobada = (r: Review) => (r.moderacion ?? 'aprobado') === 'aprobado'

interface UserRow { profile: Profile; password: string }
type Ledger = PointsEntry & { user_id: string }
type Canje = Redemption & { user_id: string }
type CRating = { id: string; order_id: string; mamita_id: string; comensal_id: string; rating: number; body: string; created_at: string }
type Interaccion = { id: number; user_id: string | null; tipo: string; ref_id: string | null; detalle: Record<string, unknown>; created_at: string }
interface DB {
  v: number
  config: { comision_pct: number; cierre_modo: CierreModo; hora_cierre: string; comision_plato: number; contacto: Contacto; tarifa_delivery?: TramoTarifa[] }
  cotizaciones?: (CotizacionDelivery & { id: string; comensal_id: string; lat: number; lng: number; at: number })[]
  comensalRatings: CRating[]
  interactions: Interaccion[]
  points: Ledger[]
  redemptions: Canje[]
  users: UserRow[]
  dishes: Dish[]
  orders: Order[]
  notifications: AppNotification[]
  favorites: Record<string, string[]>
  reviews: Review[]
  /** v7.1 */
  reclamos?: Reclamo[]
  mensajes: Mensaje[]
  eventos?: Evento[]
  /** v6.0 · Supervisor */
  banners?: Banner[]
  adminLog?: AccionAdmin[]
  premios?: PremioAdmin[]
  monedas?: { por_sol: number; bono_primera: number }
  /** v7.0 · reportes de los repartidores */
  reportesReparto?: { id: number; order_id: string; repartidor_id: string; motivo: MotivoReporte; nota: string; resuelto: boolean; created_at: string }[]
  session: string | null
}

// Los datos del modo demo se guardan SIEMPRE con la misma clave: al actualizar la app se MIGRAN, no se borran
const KEY = 'mamays-demo'
const LEGACY_KEYS = ['mamays-demo-v5', 'mamays-demo-v4']
/** v7.0 · números con los que entran los repartidores (uno por servicio aliado) */
const NUMEROS_REPARTIDOR = ['924666206', '994323818']
const DB_V = 13
/** v7.0 · cada repartidor de ejemplo tiene SU contraseña (solo en la demo) */
const CLAVE_REPARTIDOR: Record<string, string> = { '994323818': 'deliboy994', '924666206': 'nodo924' }
const BANNER_DEMO: Banner = { id: 'b-inicio', titulo: 'Hoy se come rico, como en casa ❤️', texto: 'Platitos caseros de las mamitas de Puno, recién hechos.', imagen: '', boton: 'Ver platitos', destino: 'platos', publico: 'comensal', activo: true, orden: 1 }
/** v5.0: tabla de tarifas de delivery por km (igual que el servidor) */
const TARIFA_DEMO: TramoTarifa[] = [{ hasta_km: 1.5, costo: 3 }, { hasta_km: 3, costo: 4 }, { hasta_km: 5, costo: 5 }, { hasta_km: 8, costo: 7 }, { hasta_km: 12, costo: 9 }]

const mesLima = (ms: number) => new Date(ms - 5 * 3600_000).toISOString().slice(0, 7)
const nombreCorto = (n: string) => { const [a, b] = n.trim().split(/\s+/); return b ? `${a} ${b[0]}.` : a }

/* ---------- Monedas Mamays: mismos premios y niveles que el servidor ---------- */
export const REWARDS: Reward[] = [
  { id: 'dcto3', role: 'comensal', name: 'S/ 3 de descuento', description: 'Cupón para tu próximo pedido. Lo asume MAMAYS: la mamita cobra completo.', cost: 120, kind: 'descuento', value: 3, sort: 1 },
  { id: 'delivery', role: 'comensal', name: 'Delivery gratis', description: 'MAMAYS te devuelve el costo del delivery como descuento en tus platitos (el delivery se paga al aliado).', cost: 90, kind: 'delivery_gratis', value: 0, sort: 2 },
  { id: 'dcto5', role: 'comensal', name: 'S/ 5 de descuento', description: 'Cupón para tu próximo pedido.', cost: 190, kind: 'descuento', value: 5, sort: 3 },
  { id: 'tomatodo', role: 'comensal', name: 'Tomatodo MAMAYS', description: 'Obsequio: te contactamos para entregártelo en Puno.', cost: 400, kind: 'obsequio', value: 0, sort: 4 },
  { id: 'tapers', role: 'mamita', name: 'Kit de 50 tápers biodegradables', description: 'Obsequio para tus deliveries. Te lo llevamos a tu cocina.', cost: 300, kind: 'obsequio', value: 0, sort: 1 },
  { id: 'mandil', role: 'mamita', name: 'Mandil MAMAYS bordado', description: 'Con tu nombre bordado.', cost: 450, kind: 'obsequio', value: 0, sort: 2 },
  { id: 'bolsa', role: 'mamita', name: 'Bolsa térmica para delivery', description: 'Mantiene tus platos calientes hasta 2 horas.', cost: 600, kind: 'obsequio', value: 0, sort: 3 },
]
export function nivelDe(role: Role, n: number) {
  if (role === 'mamita') {
    if (n >= 30) return { nombre: 'Mamita de oro', mult: 1.5, siguiente: null, meta: null }
    if (n >= 10) return { nombre: 'Mamita estrella', mult: 1.25, siguiente: 'Mamita de oro', meta: 30 }
    return { nombre: 'Mamita', mult: 1, siguiente: 'Mamita estrella', meta: 10 }
  }
  if (n >= 15) return { nombre: 'Caserito de oro', mult: 1.5, siguiente: null, meta: null }
  if (n >= 5) return { nombre: 'Caserito frecuente', mult: 1.25, siguiente: 'Caserito de oro', meta: 15 }
  return { nombre: 'Caserito', mult: 1, siguiente: 'Caserito frecuente', meta: 5 }
}

/** Comensales de ejemplo del historial (tipos distintos para el panel del administrador) */
const HISTORIAL_CLIENTES: { n: string; email: string; zone: string; alergias: string[]; tipo: string; peso: number; cats: string[]; horas: number[]; modo: 'delivery' | 'recojo' | 'en_casa'; pagos: number[] }[] = [
  { n: 'Rocío Ticona', email: 'rocio@demo.pe', zone: 'Bellavista', alergias: [], tipo: 'estudiante', peso: 9, cats: ['Tradicional', 'Sopas'], horas: [12, 13], modo: 'delivery', pagos: [7, 1, 1, 1] },
  { n: 'Kevin Mamani', email: 'kevin@demo.pe', zone: 'Alto Puno', alergias: [], tipo: 'estudiante', peso: 8, cats: ['Tradicional'], horas: [12, 13, 17], modo: 'recojo', pagos: [8, 2, 0, 0] },
  { n: 'Hugo Quispe', email: 'hugo@demo.pe', zone: 'Puno Centro', alergias: ['Gluten'], tipo: 'oficina', peso: 7, cats: ['Sopas', 'Tradicional'], horas: [12, 13], modo: 'delivery', pagos: [3, 1, 5, 0] },
  { n: 'Lizbeth Condori', email: 'lizbeth@demo.pe', zone: 'Salcedo', alergias: ['Lactosa'], tipo: 'saludable', peso: 5, cats: ['Saludable', 'Vegano'], horas: [11, 16, 17], modo: 'delivery', pagos: [5, 1, 2, 0] },
  { n: 'Familia Apaza', email: 'apaza@demo.pe', zone: 'Bellavista', alergias: ['Maní'], tipo: 'familia', peso: 3, cats: ['Sopas', 'Tradicional'], horas: [13, 19], modo: 'en_casa', pagos: [2, 6, 0, 1] },
  { n: 'Yoselin Flores', email: 'yoselin@demo.pe', zone: 'Puno Centro', alergias: [], tipo: 'oficina', peso: 4, cats: ['Tradicional', 'Saludable'], horas: [12, 13], modo: 'recojo', pagos: [4, 2, 2, 0] },
  { n: 'Edwin Choque', email: 'edwin@demo.pe', zone: 'Salcedo', alergias: [], tipo: 'ocasional', peso: 2, cats: ['Tradicional'], horas: [18, 19], modo: 'delivery', pagos: [1, 4, 1, 1] },
  { n: 'Gladys Cutipa', email: 'gladys@demo.pe', zone: 'Alto Puno', alergias: ['Huevo'], tipo: 'familia', peso: 2, cats: ['Sopas'], horas: [12, 13], modo: 'recojo', pagos: [1, 5, 0, 2] },
  { n: 'Brayan Huanca', email: 'brayan@demo.pe', zone: 'Bellavista', alergias: [], tipo: 'estudiante', peso: 5, cats: ['Tradicional', 'Saludable'], horas: [9, 12, 13], modo: 'recojo', pagos: [7, 2, 0, 1] },
  { n: 'Nayeli Coaquira', email: 'nayeli@demo.pe', zone: 'Puno Centro', alergias: ['Soya'], tipo: 'ocasional', peso: 1.5, cats: ['Saludable'], horas: [11, 17], modo: 'delivery', pagos: [2, 1, 2, 0] },
]

/** Completa los campos nuevos de datos guardados por versiones anteriores (no se pierde nada) */
/** v4.0: lo que aporta cada platito de ejemplo (por porción) */
const NUTRI_DEMO: Record<string, Dish['nutrition']> = {
  'Arroz chaufa con cecina': { proteinas: 28, carbohidratos: 72, fibra: 3, grasas: 16, calorias: 560, minerales: true },
  'Cau cau': { proteinas: 22, carbohidratos: 58, fibra: 5, grasas: 12, calorias: 450, vitaminas: true },
  'Caldo de gallina': { proteinas: 30, carbohidratos: 40, fibra: 2, grasas: 14, calorias: 410, minerales: true },
  'Chairo puneño': { proteinas: 26, carbohidratos: 55, fibra: 8, grasas: 10, calorias: 430, vitaminas: true, minerales: true },
  'Kispiñas': { proteinas: 6, carbohidratos: 30, fibra: 4, grasas: 2, calorias: 160, minerales: true },
  'Jugo de quinua': { proteinas: 5, carbohidratos: 32, fibra: 3, grasas: 3, calorias: 180, vitaminas: true },
  'Olluquito con pollo': { proteinas: 27, carbohidratos: 60, fibra: 6, grasas: 9, calorias: 440, vitaminas: true },
}

function migrate(raw: unknown): DB | null {
  const db = raw as DB & Record<string, unknown>
  if (!db || typeof db !== 'object' || !Array.isArray(db.users) || !Array.isArray(db.dishes) || !Array.isArray(db.orders)) return null
  if ((db.v ?? 0) < 4) return null
  for (const u of db.users) u.profile = { ...blankProfile({}), ...u.profile }
  for (const d of db.dishes) { d.extras = d.extras ?? []; d.dine_in = d.dine_in ?? false; d.ingredient_icons = d.ingredient_icons ?? []; d.nutrition = d.nutrition ?? NUTRI_DEMO[d.name] ?? {} }
  db.mensajes = db.mensajes ?? []
  for (const o of db.orders) {
    Object.assign(o, {
      delivery_lat: o.delivery_lat ?? null, delivery_lng: o.delivery_lng ?? null, pickup_lat: o.pickup_lat ?? null, pickup_lng: o.pickup_lng ?? null,
      aviso_salida_at: o.aviso_salida_at ?? null, group_id: o.group_id ?? null, discount: o.discount ?? 0, coupon_id: o.coupon_id ?? null,
      guests: o.guests ?? 1, terms_accepted_at: o.terms_accepted_at ?? null,
    })
    for (const it of o.items) { it.extras = it.extras ?? []; it.extras_total = it.extras_total ?? 0 }
  }
  db.reviews = db.reviews ?? []; db.points = db.points ?? []; db.redemptions = db.redemptions ?? []
  db.favorites = db.favorites ?? {}; db.notifications = db.notifications ?? []
  if (db.config && db.config.comision_pct === 2) db.config.comision_pct = 15 // v7.0: MAMAYS retiene el 15 %
  db.config = Object.assign({ comision_pct: 15, cierre_modo: 'automatico', hora_cierre: '10:00', comision_plato: 3, contacto: { whatsapp: '', horario: '', nombre: '' } }, db.config ?? {})
  db.comensalRatings = db.comensalRatings ?? []; db.interactions = db.interactions ?? []
  // v2.8: las fotos de ejemplo ahora van dentro de la app
  for (const d of db.dishes) d.photos = (d.photos ?? []).map(aFotoLocal)
  for (const o of db.orders) for (const i of o.items ?? []) if (i.photo) i.photo = aFotoLocal(i.photo)
  if (!db.users.some((u) => u.profile.role === 'admin')) {
    db.users.push({ profile: blankProfile({ role: 'admin', full_name: 'Administrador MAMAYS', email: 'admin@demo.pe', onboarded: true }), password: 'demo123' })
  }
  // v6.0: supervisor (las cuentas que ya existían quedan activas)
  // v7.3: se quitó el anuncio de ejemplo «Hoy se come rico, como en casa» (también de las demos ya guardadas)
  db.banners = (db.banners ?? []).filter((b) => b.id !== BANNER_DEMO.id)
  db.adminLog = db.adminLog ?? []
  db.premios = db.premios ?? REWARDS.map((r) => ({ ...r, active: true }))
  db.monedas = db.monedas ?? { por_sol: 1, bono_primera: 20 }
  for (const d of db.dishes) { d.oculto_admin = d.oculto_admin ?? false; d.destacado = d.destacado ?? false; d.oculto_nota = d.oculto_nota ?? '' }
  for (const r of db.reviews) { r.oculta = r.oculta ?? false; r.reportada = r.reportada ?? false }
  // una mamita de ejemplo esperando su revisión (para probar «Aprobar» en el panel del supervisor)
  if (!db.users.some((u) => u.profile.email === 'rosa.revision@demo.pe')) {
    const foto = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F27BB0"/><stop offset="1" stop-color="#D80062"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><text x="60" y="76" text-anchor="middle" font-family="Arial" font-weight="700" font-size="44" fill="#fff">RC</text></svg>')
    const [la, ln] = ZONA_COORDS['Alto Puno'] ?? ZONA_COORDS['Puno Centro']
    db.users.push({ password: 'demo123', profile: blankProfile({ role: 'mamita', full_name: 'Rosa Condori Apaza', email: 'rosa.revision@demo.pe', phone: '955000555', zone: 'Alto Puno', avatar_url: foto,
      birth_date: '1968-03-14', bio: 'Cocino trucha frita, chairo y caldo de cabeza como me enseñó mi mamá en Chucuito.', home_description: 'Cocina amplia con fogón a gas, mesa para 4 y todo limpiecito.',
      yape_name: 'Rosa Condori A.', yape_phone: '955000555', house_rules: ['Lavarse las manos al llegar'], lat: la, lng: ln, onboarded: true, bienvenida_vista: true,
      estado_cuenta: 'en_revision', registro_enviado_at: new Date(Date.now() - 3 * 3600_000).toISOString() }) })
  }
  // v7.0 · repartidores aliados de ejemplo (DeliBoy y Nodo Delivery), ya aprobados
  if ((db.v ?? 0) < 12) db.users = db.users.filter((u) => u.profile.role !== 'repartidor' || NUMEROS_REPARTIDOR.includes(u.profile.phone))
  if (!db.users.some((u) => u.profile.role === 'repartidor')) {
    // entran con el número de su servicio y eligen su servicio al ingresar
    db.users.push({ password: CLAVE_REPARTIDOR['994323818'], profile: blankProfile({ role: 'repartidor', full_name: 'Repartidor DeliBoy', email: 'cel994323818@mamays.app', phone: '994323818', aliado: '', placa: '', onboarded: true, bienvenida_vista: false }) })
    db.users.push({ password: CLAVE_REPARTIDOR['924666206'], profile: blankProfile({ role: 'repartidor', full_name: 'Repartidor Nodo Delivery', email: 'cel924666206@mamays.app', phone: '924666206', aliado: '', placa: '', onboarded: true, bienvenida_vista: false }) })
  }
  // v13: las cuentas de ejemplo que aún tenían la clave común reciben su propia contraseña
  if ((db.v ?? 0) < 13) for (const u of db.users) if (u.profile.role === 'repartidor' && u.password === 'demo123' && CLAVE_REPARTIDOR[u.profile.phone]) u.password = CLAVE_REPARTIDOR[u.profile.phone]
  db.reportesReparto = db.reportesReparto ?? []
  db.v = DB_V
  return db
}
const limaDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Lima' })

function blankProfile(p: Partial<Profile>): Profile {
  return {
    id: uid(), role: 'comensal', full_name: '', email: '', phone: '', zone: 'Puno Centro', address: '',
    allergies: [], other_allergies: '', preferences: '', avoid_foods: '', public_zone_label: '', bio: '',
    home_description: '', show_home: false, home_photos: [], avatar_url: '', yape_name: '', yape_phone: '',
    lat: null, lng: null, home_lat: null, home_lng: null, house_rules: [], onboarded: false, bienvenida_vista: false, plin_name: '', plin_phone: '',
    estado_cuenta: 'activa', revision_nota: '', registro_enviado_at: null, aprobada_at: null, ...p,
  }
}

function seed(): DB {
  const now = new Date()
  const iso = (msAgo = 0) => new Date(now.getTime() - msAgo).toISOString()
  const mk = (p: Partial<Profile>, email: string): UserRow => ({
    profile: blankProfile({ ...p, email, role: p.role ?? 'mamita', onboarded: true, bienvenida_vista: true }),
    password: 'demo123',
  })
  const jitter = (z: string, k: number): [number, number] => {
    const [la, ln] = ZONA_COORDS[z] ?? ZONA_COORDS['Puno Centro']
    return [la + (k % 3) * 0.0012, ln - (k % 2) * 0.0015]
  }
  const mamitas = [
    mk({ full_name: 'Juana Mamani', zone: 'Bellavista', public_zone_label: 'A dos cuadras del mercado Bellavista',
      bio: 'Cocino platos típicos caseros con ingredientes frescos y mucho cariño para la comunidad puneña.',
      home_description: 'Cocina familiar limpia y ordenada. Preparo cada porción al momento, separando bien los alimentos.',
      show_home: true, home_photos: [kitchenArt(1)], yape_name: 'Juana Mamani', yape_phone: '955 000 111',
      address: 'Jr. Ejemplo 101', phone: '955000111' }, 'juana@demo.pe'),
    mk({ full_name: 'Teodora Quispe', zone: 'Puno Centro', public_zone_label: 'Cerca al Parque Pino',
      bio: 'Me gusta cocinar comidas tradicionales de Puno: trucha, chairo y pesque.',
      home_description: 'Siempre manteniendo el orden y la limpieza.', show_home: true, home_photos: [kitchenArt(2)],
      yape_name: 'Teodora Quispe', yape_phone: '955 000 222', address: 'Av. Ejemplo 202', phone: '955000222' }, 'teodora@demo.pe'),
    mk({ full_name: 'Marta Condori', zone: 'Alto Puno', public_zone_label: 'Frente al colegio de Alto Puno',
      bio: 'Guisos de casa para recoger calientitos al mediodía.', yape_name: 'Marta Condori', yape_phone: '955 000 333',
      address: 'Jr. Ejemplo 303', phone: '955000333' }, 'marta@demo.pe'),
    mk({ full_name: 'Elena Apaza', zone: 'Salcedo', public_zone_label: 'Salcedo, por la UNA',
      bio: 'Comida saludable y postres de la abuela.', yape_name: 'Elena Apaza', yape_phone: '955 000 444',
      address: 'Pje. Ejemplo 404', phone: '955000444' }, 'elena@demo.pe'),
  ]
  mamitas.forEach((m, i) => {
    const [la, ln] = jitter(m.profile.zone, i); m.profile.lat = la; m.profile.lng = ln
    // ubicación exacta (privada) de la cocina: cerca de su zona, distinta del punto público
    m.profile.home_lat = Number((la + 0.0011 * (i % 2 ? 1 : -1)).toFixed(6)); m.profile.home_lng = Number((ln - 0.0008).toFixed(6))
  })
  const [juana, teo, marta, elena] = mamitas.map((m) => m.profile.id)

  const comensal = mk({ role: 'comensal', full_name: 'Comensal Demo', zone: 'Puno Centro', address: 'Av. El Sol 450',
    phone: '987654321', allergies: ['Maní'], rango_edad: '21-25' }, 'comensal@demo.pe')

  let n = 0
  const d = (mamita_id: string, name: string, price: number, portions: number, photo: RealPhoto, extra: Partial<Dish>): Dish => ({
    id: uid(), mamita_id, name, description: '', category: 'Tradicional', price, portions, ingredients: '',
    allergens: [], tags: [], delivery_mode: 'ambos', delivery_cost: 3, available_from: '11:30', available_to: '15:00',
    conservation: 'Consumir fresco', photos: [photoUrl(photo)], paused: false, extras: [], dine_in: false, ingredient_icons: [], nutrition: NUTRI_DEMO[name] ?? {}, created_at: iso(++n * 60000), ...extra,
  })
  const dishes: Dish[] = [
    d(juana, 'Arroz chaufa con cecina', 12, 4, PHOTOS.chaufa, { description: 'Chaufa al wok con cecina, huevo y plátano frito, como en casa.',
      ingredients: 'arroz, cecina, huevo, plátano, cebolla china, sillao, kion, ajo', allergens: ['Soya', 'Huevo'], tags: ['Se puede recalentar'], delivery_cost: 2.5,
      available_from: '12:00', available_to: '18:30',
      extras: [{ id: 'gel', name: 'Gelatina de fresa', price: 2 }, { id: 'chi', name: 'Chicha morada (vaso)', price: 2.5 }, { id: 'ens', name: 'Ensalada de pepino', price: 1.5 }] }),
    d(juana, 'Cau cau', 13, 3, PHOTOS.caucau, { description: 'Guiso criollo de mondongo y papa con palillo y hierbabuena.',
      ingredients: 'mondongo, papa amarilla, ají amarillo, palillo, hierbabuena, cebolla, ajo, arroz', allergens: [], tags: ['Se puede recalentar'],
      extras: [{ id: 'arr', name: 'Porción extra de arroz', price: 1.5 }, { id: 'maz', name: 'Mazamorra morada', price: 3 }] }),
    d(juana, 'Caldo de gallina', 12, 6, PHOTOS.caldo, { category: 'Sopas', description: 'Caldo bien concentrado con fideo, papa y huevo. Levanta muertos.',
      ingredients: 'gallina, fideos, papa, huevo, kion, cebolla china', allergens: ['Gluten', 'Huevo'], tags: ['Se puede recalentar'] }),
    d(teo, 'Pejerrey frito del Titicaca', 15, 1, PHOTOS.pejerrey, { description: 'Pejerrey del lago, crocante por fuera y jugoso por dentro, con papas y ensalada.',
      ingredients: 'pejerrey, harina, papa, arroz, limón, ensalada', allergens: ['Pescado', 'Gluten'], tags: ['Consumir fresco'], delivery_mode: 'delivery', delivery_cost: 3, available_from: '12:00', available_to: '15:30' }),
    d(teo, 'Chairo puneño', 13, 6, PHOTOS.chairo, { category: 'Sopas', description: 'Sopa contundente del altiplano con chuño, chalona y habas.',
      ingredients: 'carne de res, chalona, chuño, habas, trigo, papa, zapallo, hierbabuena', allergens: ['Gluten'], tags: ['Se puede recalentar'],
      dine_in: true, extras: [{ id: 'pan', name: 'Pan de Chuquibambilla', price: 1 }, { id: 'mat', name: 'Mate de muña', price: 1.5 }] }),
    d(teo, 'Kispiñas', 5, 10, PHOTOS.kispinas, { category: 'Saludable', description: 'Panecillos aymaras de harina de quinua cocidos al vapor. Ideales para el lonche.',
      ingredients: 'harina de quinua, cal, sal, agua', allergens: [], tags: ['Vegano', 'Saludable'], delivery_cost: 2,
      available_from: '12:00', available_to: '18:30', dine_in: true }),
    d(marta, 'Olluquito con pollo', 15, 5, PHOTOS.olluquitoPollo, { description: 'Guiso tradicional con olluco en tiritas y pollo, con su arroz blanco.',
      ingredients: 'olluco, pollo, ají panca, ajo, cebolla, arroz, perejil', allergens: [], tags: ['Se puede recalentar'], delivery_mode: 'recojo', delivery_cost: null, available_from: '12:00', available_to: '14:30' }),
    d(marta, 'Olluquito con cerdo', 15, 0, PHOTOS.olluquitoCerdo, { description: 'La versión serrana: olluco con cerdo y arroz graneadito.',
      ingredients: 'olluco, carne de cerdo, ají panca, ajo, cebolla, arroz', allergens: [], tags: ['Se puede recalentar'], delivery_mode: 'recojo', delivery_cost: null }),
    d(elena, 'Chairo de la casa', 12, 4, PHOTOS.chairo2, { category: 'Sopas', description: 'Chairo con chuño negro, charqui y mote. Receta de la abuela.',
      ingredients: 'charqui, chuño, mote, habas, papa, zanahoria, hierbabuena, maní tostado', allergens: ['Maní'], tags: ['Se puede recalentar', 'Consumir fresco'], delivery_cost: 2,
      dine_in: true }),
    d(elena, 'Jugo de quinua', 4, 12, PHOTOS.jugoQuinua, { category: 'Saludable', description: 'Bebida tibia de quinua con manzana y canela.',
      ingredients: 'quinua, manzana, canela, clavo, azúcar, leche', allergens: ['Lactosa'], tags: ['Vegetariano', 'Saludable'], delivery_cost: 2 }),
  ]

  // Un pedido de ayer ya entregado y valorado, para que haya historial y valoraciones
  const ayer = iso(26 * 3600 * 1000)
  const chaufa = dishes[0]
  const orders: Order[] = [{
    id: uid(), code: 'MAM-4069714', comensal_id: comensal.profile.id, comensal_name: comensal.profile.full_name,
    mamita_id: juana, mamita_name: 'Juana Mamani', status: 'entregado', mode: 'recojo', payment_method: 'yape',
    subtotal: 12, delivery_cost: 0, total: 12, delivery_address: '', pickup_address: 'Jr. Ejemplo 101',
    delivery_lat: null, delivery_lng: null, pickup_lat: null, pickup_lng: null, receiver_name: comensal.profile.full_name,
    receiver_phone: comensal.profile.phone, payer_name: comensal.profile.full_name, notes: '', voucher_url: '',
    payment_id: 'DEMO-YAPE-4069714', payment_detail: 'accredited', paid_at: ayer,
    reserved_until: null, history: ['enviado', 'aceptado', 'preparando', 'listo', 'entregado'].map((s, i) => ({ status: s as OrderStatus, at: new Date(new Date(ayer).getTime() + i * 600000).toISOString() })),
    rating: 5, review: '¡Sabor de casa de verdad!', items: [{ dish_id: chaufa.id, dish_name: chaufa.name, unit_price: 12, qty: 1, photo: chaufa.photos[0], extras: [], extras_total: 0 }],
    guests: 1, terms_accepted_at: null, aviso_salida_at: null, group_id: null, discount: 0, coupon_id: null, created_at: ayer,
  }]
  const cp = comensal.profile
  const rv = (kind: Review['kind'], dish: Dish | null, mamita_id: string, rating: number | null, body: string, author = cp, extra: Partial<Review> = {}): Review => ({
    id: uid(), kind, dish_id: dish?.id ?? null, mamita_id, order_id: kind === 'comment' ? null : orders[0].id, author_id: author.id,
    author_name: author.full_name, rating, body, verified: kind !== 'comment', reply: '', replied_at: null, created_at: ayer, ...extra,
  })
  const vecina = blankProfile({ full_name: 'Rocío Ticona' }), profe = blankProfile({ full_name: 'Prof. Hugo Q.' })
  const reviews: Review[] = [
    rv('mamita', null, juana, 5, '¡Sabor de casa de verdad! Muy puntual y amable.'),
    rv('dish', chaufa, juana, 5, 'El chaufa con cecina estuvo buenazo, porción generosa.', cp, { reply: '¡Gracias, hijito! Te espero la próxima semana 😊', replied_at: ayer }),
    rv('comment', dishes[4], teo, null, '¿El chairo lleva chalona de cordero o de alpaca?', vecina, { reply: 'De alpaca, como en Puno 🙂', replied_at: ayer }),
    rv('comment', dishes[3], teo, null, 'El pejerrey llega crocante aun en delivery, recomendado.', profe, { verified: true }),
    rv('comment', dishes[0], juana, null, 'La gelatina de fresa de extra es lo máximo.', vecina),
  ]

  // Historial del mes para que haya monedas y ranking desde el inicio
  const points: Ledger[] = []
  const historial: [string, string, number, number][] = [ // [comensal, mamita, total, díasAtrás]
    [cp.full_name, 'Teodora Quispe', 15, 2], [cp.full_name, 'Elena Apaza', 16, 3], [cp.full_name, 'Juana Mamani', 26, 4],
    [cp.full_name, 'Marta Condori', 15, 5],
  ]
  const mamitaId = (n: string) => mamitas.find((m) => m.profile.full_name === n)!.profile.id
  const plato = (mid: string, total: number) => {
    const d = dishes.find((x) => x.mamita_id === mid)!
    return { dish_id: d.id, dish_name: d.name, unit_price: total, qty: 1, photo: d.photos[0] ?? '', extras: [], extras_total: 0 }
  }
  historial.forEach(([quien, mam, total, dias], i) => {
    const at = iso(dias * 86400_000 + i * 3600_000)
    const esDemo = quien === cp.full_name
    orders.push({ ...orders[0], id: uid(), code: `MAM-${4100000 + i * 7311}`, comensal_id: esDemo ? cp.id : `historial-${quien}`, comensal_name: quien,
      mamita_id: mamitaId(mam), mamita_name: mam, subtotal: total, total, payment_id: '', payment_detail: '', paid_at: null, rating: 5, review: '',
      items: [plato(mamitaId(mam), total)], history: [{ status: 'entregado', at }], created_at: at })
    if (esDemo) points.push({ id: uid(), user_id: cp.id, delta: total, reason: 'compra', detail: 'Pedido entregado', order_id: null, created_at: at })
    points.push({ id: uid(), user_id: mamitaId(mam), delta: total, reason: 'venta', detail: 'Venta entregada', order_id: null, created_at: at })
  })
  // ---- Historial de ventas de ~2 meses (para el panel del administrador): comensales de ejemplo con hábitos distintos ----
  const clientes = HISTORIAL_CLIENTES.map((c) => ({ ...c, user: mk({ role: 'comensal', full_name: c.n, zone: c.zone, allergies: c.alergias, rango_edad: '26-30', phone: '9' + String(10000000 + c.n.length * 7919).slice(0, 8) }, c.email) }))
  let semilla = 20261126
  const rnd = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648 }
  const elegir = <T,>(xs: T[], pesos: number[]) => { let r = rnd() * pesos.reduce((a, b) => a + b, 0); for (let i = 0; i < xs.length; i++) { r -= pesos[i]; if (r <= 0) return xs[i] } return xs[xs.length - 1] }
  const hoyLima = Date.UTC(new Date(now.getTime() - 5 * 3600_000).getUTCFullYear(), new Date(now.getTime() - 5 * 3600_000).getUTCMonth(), new Date(now.getTime() - 5 * 3600_000).getUTCDate()) + 5 * 3600_000
  const FACTOR_DIA = [0.3, 1, 1, 1.1, 1.15, 1.35, 0.6] // dom..sáb
  let k = 0
  for (let dias = 62; dias >= 1; dias--) {
    const inicio = hoyLima - dias * 86400_000
    const fecha = new Date(inicio - 5 * 3600_000)
    const md = `${fecha.getUTCMonth() + 1}-${fecha.getUTCDate()}`
    // fechas especiales de Puno: Todos los Santos (bajas) y aniversario de Puno / Semana Jubilar (altas)
    const especial = md === '11-1' || md === '11-2' ? 0.25 : md === '11-4' || md === '11-5' ? 2.3 : md === '10-31' ? 1.6 : 1
    const media = 4.2 * FACTOR_DIA[fecha.getUTCDay()] * (0.65 + 0.7 * (62 - dias) / 62) * especial
    const cuantos = Math.max(0, Math.round(media + (rnd() - 0.5) * 2.4))
    for (let j = 0; j < cuantos; j++) {
      const c = elegir(clientes, clientes.map((x) => x.peso))
      const hora = elegir(c.horas, c.horas.map(() => 1)) + (rnd() < 0.3 ? 1 : 0)
      const at = new Date(inicio + hora * 3600_000 + Math.floor(rnd() * 59) * 60_000)
      const preferidos = dishes.filter((x) => c.cats.includes(x.category))
      const plato1 = rnd() < 0.72 && preferidos.length ? preferidos[Math.floor(rnd() * preferidos.length)] : dishes[Math.floor(rnd() * dishes.length)]
      const mismaMamita = dishes.filter((x) => x.mamita_id === plato1.mamita_id && x.id !== plato1.id)
      const sel = [plato1, ...(rnd() < 0.28 && mismaMamita.length ? [mismaMamita[Math.floor(rnd() * mismaMamita.length)]] : [])]
      const modosOk = (['delivery', 'recojo', 'en_casa'] as const).filter((m) => sel.every((x) => m === 'delivery' ? x.delivery_mode !== 'recojo' : m === 'recojo' ? x.delivery_mode !== 'delivery' : x.dine_in))
      const mode = modosOk.includes(c.modo) && rnd() < 0.75 ? c.modo : modosOk[Math.floor(rnd() * modosOk.length)] ?? 'recojo'
      const items = sel.map((x) => ({ dish_id: x.id, dish_name: x.name, unit_price: x.price, qty: c.tipo === 'familia' ? 2 + Math.floor(rnd() * 3) : 1 + (rnd() < 0.2 ? 1 : 0), photo: x.photos[0] ?? '', extras: [], extras_total: 0 }))
      const subtotal = items.reduce((a, i) => a + i.unit_price * i.qty, 0)
      const delivery_cost = mode === 'delivery' ? Math.max(...sel.map((x) => x.delivery_cost ?? 0)) : 0
      const status = elegir<OrderStatus>(['entregado', 'cancelado', 'rechazado', 'expirado'], [88, 5, 4, 3])
      const payment_method = elegir(['yape', 'efectivo', 'tarjeta', 'yape_manual'] as const, c.pagos)
      const m = mamitas.find((x) => x.profile.id === plato1.mamita_id)!.profile
      const total = subtotal + delivery_cost
      const id = uid()
      orders.push({ ...orders[0], id, code: `MAM-${5000000 + (k++) * 1373}`, comensal_id: c.user.profile.id, comensal_name: c.n, mamita_id: m.id, mamita_name: m.full_name,
        status, mode, payment_method, subtotal, delivery_cost, total, discount: 0, coupon_id: null, items, guests: mode === 'en_casa' ? (c.tipo === 'familia' ? 3 : 1) : 1,
        delivery_address: mode === 'delivery' ? 'Dirección de ejemplo' : '', pickup_address: mode === 'delivery' ? '' : m.address,
        payment_id: '', payment_detail: '', paid_at: null, rating: status === 'entregado' && rnd() < 0.6 ? (rnd() < 0.75 ? 5 : 4) : null, review: '',
        comision: status === 'entregado' ? comisionDe(subtotal) : null, history: [{ status, at: at.toISOString() }], created_at: at.toISOString(),
        terms_accepted_at: mode === 'en_casa' ? at.toISOString() : null, receiver_name: c.n, receiver_phone: '' })
      if (status === 'entregado') {
        points.push({ id: uid(), user_id: c.user.profile.id, delta: Math.floor(total), reason: 'compra', detail: 'Pedido entregado', order_id: id, created_at: at.toISOString() },
          { id: uid(), user_id: m.id, delta: Math.floor(subtotal), reason: 'venta', detail: 'Venta entregada', order_id: id, created_at: at.toISOString() })
      }
    }
  }
  const admin = mk({ role: 'admin', full_name: 'Administrador MAMAYS', zone: 'Puno Centro' }, 'admin@demo.pe')
  // Normas de la casa de las mamitas que reciben comensales en su hogar
  mamitas[1].profile.house_rules = ['No ensuciar la mesa ni el piso', 'No tocar los objetos ni adornos de la casa', 'Lavarse las manos al llegar', 'Respetar el horario acordado', 'No fumar ni traer bebidas alcohólicas']
  mamitas[3].profile.house_rules = ['Quitarse los zapatos en la entrada', 'No ingresar a la cocina sin permiso', 'Cuidar a los niños que vengan contigo', 'Avisar si llegas tarde']
  // Calificaciones de las mamitas a los comensales (tenedores)
  const comensalRatings: CRating[] = orders.filter((o) => o.status === 'entregado' && (rnd() < 0.55 || o.comensal_id === cp.id)).map((o) => ({
    id: uid(), order_id: o.id, mamita_id: o.mamita_id, comensal_id: o.comensal_id, created_at: o.created_at, body: '',
    rating: o.comensal_name === 'Edwin Choque' ? 2 + Math.floor(rnd() * 2) : o.comensal_name === 'Nayeli Coaquira' ? 3 : 4 + (rnd() < 0.6 ? 1 : 0),
  }))

  // Calificaciones en ollitas del historial: cada cocina con su propio nivel (alto, medio…)
  const notas: Record<string, number[]> = { [juana]: [5, 5, 5, 4, 5, 4], [teo]: [5, 4, 5, 5, 4, 4], [marta]: [4, 3, 3, 4, 2, 3], [elena]: [5, 4, 3, 4, 5, 4] }
  const frases = ['Riquísimo, como en casa', 'Buena sazón', 'Llegó calientito', 'Porción generosa', 'Le faltó sal', 'Demoró un poco', '']
  for (const o of orders) {
    if (!o.rating || o.comensal_id === cp.id || o.comensal_id.startsWith('historial-')) continue
    const lista = notas[o.mamita_id] ?? [4]
    const r = lista[Math.floor(rnd() * lista.length)]
    o.rating = r
    const autor = { id: o.comensal_id, full_name: o.comensal_name } as Profile
    const body = rnd() < 0.35 ? frases[Math.floor(rnd() * frases.length)] : ''
    reviews.push(rv('mamita', null, o.mamita_id, r, body, autor, { order_id: o.id, created_at: o.created_at }))
    for (const it of o.items) {
      const dish = dishes.find((x) => x.id === it.dish_id) ?? null
      reviews.push(rv('dish', dish, o.mamita_id, Math.max(1, Math.min(5, r + (rnd() < 0.2 ? -1 : rnd() < 0.15 ? 1 : 0))), '', autor, { order_id: o.id, created_at: o.created_at }))
    }
  }

  points.push({ id: uid(), user_id: cp.id, delta: 12, reason: 'compra', detail: 'Pedido MAM-4069714', order_id: orders[0].id, created_at: ayer },
    { id: uid(), user_id: cp.id, delta: 20, reason: 'primera_compra', detail: 'Bono de primera compra', order_id: orders[0].id, created_at: ayer },
    { id: uid(), user_id: cp.id, delta: 5, reason: 'resena', detail: 'Calificaste el pedido MAM-4069714', order_id: orders[0].id, created_at: ayer },
    { id: uid(), user_id: juana, delta: 12, reason: 'venta', detail: 'Venta MAM-4069714', order_id: orders[0].id, created_at: ayer },
    { id: uid(), user_id: juana, delta: 10, reason: 'cinco_estrellas', detail: '5 ollitas en el pedido MAM-4069714', order_id: orders[0].id, created_at: ayer })

  // Interacciones del historial (lo que en Supabase guardan los disparadores de la tabla interactions)
  const inter: Interaccion[] = []
  const ev = (user_id: string, tipo: string, ref_id: string, at: string, detalle: Record<string, unknown> = {}) => inter.push({ id: 0, user_id, tipo, ref_id, detalle, created_at: at })
  for (const o of orders) {
    const t0 = +new Date(o.created_at)
    ev(o.comensal_id, 'ver_plato', o.items[0].dish_id, new Date(t0 - 240_000).toISOString())
    ev(o.comensal_id, 'agregar_carrito', o.items[0].dish_id, new Date(t0 - 120_000).toISOString())
    ev(o.comensal_id, 'pedido_creado', o.id, o.created_at, { codigo: o.code, modalidad: o.mode, pago: o.payment_method })
    if (o.status !== 'expirado') ev(o.mamita_id, `pedido_${o.status}`, o.id, new Date(t0 + 3_600_000).toISOString(), { codigo: o.code })
  }
  for (const r of reviews) if (r.rating != null) ev(r.author_id, `calificacion_${r.kind}`, r.kind === 'dish' ? r.dish_id! : r.mamita_id, r.created_at, { valor: r.rating })
  for (const r of comensalRatings) ev(r.mamita_id, 'calificacion_comensal', r.comensal_id, r.created_at, { tenedores: r.rating })
  const interactions = inter.sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 2500).map((x, i, arr) => ({ ...x, id: arr.length - i }))

  return { v: DB_V, users: [...mamitas, comensal, ...clientes.map((c) => c.user), admin], dishes, orders, notifications: [], favorites: {}, reviews, points, redemptions: [], config: { comision_pct: 15, cierre_modo: 'automatico', hora_cierre: '10:00', comision_plato: 3, contacto: { whatsapp: '', horario: '', nombre: '' } }, comensalRatings, interactions, mensajes: [], session: null }
}

export class LocalApi implements Api {
  mode = 'demo' as const
  onlinePayments = 'demo' as const
  mercadoPagoPublicKey = ''
  private db: DB
  private challenges = new Map<string, { code: string; tries: number }>()

  private grupoActual: string | null = null

  constructor() {
    let db: DB | null = null
    try {
      // 1) datos actuales; 2) si no hay, los de una versión anterior (se migran, no se borran)
      for (const k of [KEY, ...LEGACY_KEYS]) {
        const raw = localStorage.getItem(k)
        if (raw) { db = migrate(JSON.parse(raw)); if (db) break }
      }
    } catch { db = null }
    this.db = db ?? migrate(seed())!
    void sincronizarReloj()
    // Tiempo real en el modo demo: si otra pestaña/ventana de la app cambia algo (por ejemplo, la mamita
    // marca “salió”), esta se entera AL INSTANTE (evento storage del navegador) y avisa a la pantalla.
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY || !e.newValue) return
      try { const d = migrate(JSON.parse(e.newValue)); if (d) { this.db = d; this.avisarCambio() } } catch { /* */ }
    })
    try {
      localStorage.setItem(KEY, JSON.stringify(this.db))
      for (const k of LEGACY_KEYS) localStorage.removeItem(k)
    } catch { /* sin almacenamiento: funciona en memoria */ }
  }

  private oyentes = new Set<() => void>()
  private esperaCambio: ReturnType<typeof setTimeout> | undefined
  private avisarCambio() {
    clearTimeout(this.esperaCambio)
    this.esperaCambio = setTimeout(() => this.oyentes.forEach((f) => f()), 60)
  }
  /** Avisa cuando llegan datos nuevos desde otra sesión (notificaciones, estados de pedidos…) */
  suscribirCambios(cb: () => void) { this.oyentes.add(cb); return () => { this.oyentes.delete(cb) } }
  /** Sesión de ESTA pestaña (así, en la demo, la mamita y el comensal pueden estar abiertos a la vez) */
  private get sesion(): string | null {
    try { const s = sessionStorage.getItem('mamays-sesion'); if (s !== null) return s || null } catch { /* */ }
    return this.db.session
  }
  private set sesion(id: string | null) {
    this.db.session = id
    try { sessionStorage.setItem('mamays-sesion', id ?? '') } catch { /* */ }
  }
  private save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.db)) }
    catch (e) {
      if (e instanceof DOMException && /quota/i.test(e.name + e.message)) {
        throw new Error('El almacenamiento del teléfono está lleno. Usa fotos más livianas o borra pedidos antiguos.')
      }
    }
  }
  private delay<T>(v: T, ms = 120): Promise<T> { return new Promise((r) => setTimeout(() => r(structuredClone(v)), ms)) }
  private me(): Profile {
    const u = this.db.users.find((x) => x.profile.id === this.sesion)
    if (!u) throw new Error('NO_AUTENTICADO')
    return u.profile
  }
  private notify(user_id: string, title: string, body: string, order_id: string | null, kind = '') {
    this.db.notifications.unshift({ id: uid(), user_id, title, body, order_id, read: false, created_at: new Date().toISOString(), kind })
  }
  private expire() {
    const now = Date.now()
    // A la hora de cierre, las reservas sin pagar se liberan (no se puede empezar a pagar después de las 10:00).
    // Solo sigue la que tiene un pago YA EN CURSO (verificación del banco iniciada antes del cierre).
    const cerrado = !this.abierto()
    for (const o of this.db.orders) {
      const vencida = o.reserved_until && new Date(o.reserved_until).getTime() < now
      if (o.status === 'reservado' && (vencida || (cerrado && !this.challenges.has(o.id)))) {
        o.status = 'expirado'
        o.history.push({ status: 'expirado', at: new Date().toISOString() })
        this.devolverCupon(o)
      }
    }
  }
  /** Cierre de pedidos en hora de Perú (UTC−5). En modo demo no hay servidor propio: se usa la hora de internet
   *  (o, sin internet, la más avanzada que ya vio el celular), nunca la que el usuario ponga a mano. */
  private abierto() {
    // v7.0: los pedidos están abiertos todo el tiempo
    return true
  }
  private log(user_id: string | null, tipo: string, ref_id: string | null = null, detalle: Record<string, unknown> = {}) {
    const ult = this.db.interactions[0]?.id ?? 0
    this.db.interactions.unshift({ id: ult + 1, user_id, tipo, ref_id, detalle, created_at: new Date().toISOString() })
    if (this.db.interactions.length > 3000) this.db.interactions.length = 3000
  }
  private devolverCupon(o: Order) {
    const c = this.db.redemptions.find((r) => r.id === o.coupon_id && r.status === 'usado')
    if (c) { c.status = 'activo'; c.order_id = null; c.used_at = null }
  }
  private abonar(user_id: string, delta: number, reason: string, detail: string, order_id: string | null) {
    if (order_id && this.db.points.some((p) => p.user_id === user_id && p.reason === reason && p.order_id === order_id)) return false
    this.db.points.unshift({ id: uid(), user_id, delta, reason, detail, order_id, created_at: new Date().toISOString() })
    return true
  }
  private abonarMonedasPedido(o: Order) {
    const entregados = (f: (x: Order) => boolean) => this.db.orders.filter((x) => x.status === 'entregado' && x.id !== o.id && f(x)).length
    const cc = entregados((x) => x.comensal_id === o.comensal_id)
    const tasa = this.db.monedas?.por_sol ?? 1, bono = this.db.monedas?.bono_primera ?? 20
    const pc = Math.floor(o.total * tasa * nivelDe('comensal', cc).mult)
    if (pc > 0 && this.abonar(o.comensal_id, pc, 'compra', `Pedido ${o.code}`, o.id)) {
      this.notify(o.comensal_id, `🪙 +${pc} monedas Mamays`, `Ganaste ${pc} monedas por tu pedido ${o.code}. ¡Canjéalas por premios!`, o.id)
    }
    if (cc === 0 && bono > 0) this.abonar(o.comensal_id, bono, 'primera_compra', 'Bono de primera compra', o.id)
    const cm = entregados((x) => x.mamita_id === o.mamita_id)
    const pm = Math.floor(o.subtotal * tasa * nivelDe('mamita', cm).mult)
    if (pm > 0 && this.abonar(o.mamita_id, pm, 'venta', `Venta ${o.code}`, o.id)) {
      this.notify(o.mamita_id, `🪙 +${pm} monedas Mamays`, `Ganaste ${pm} monedas por tu venta ${o.code}.`, o.id)
    }
  }
  private counts(dishId: string) {
    const today = limaDate(new Date())
    let sold = 0, reserved = 0
    for (const o of this.db.orders) {
      if (['rechazado', 'cancelado', 'expirado'].includes(o.status)) continue
      if (o.status === 'reservado' && o.reserved_until && new Date(o.reserved_until).getTime() < Date.now()) continue
      if (limaDate(o.created_at) !== today) continue
      for (const it of o.items) if (it.dish_id === dishId) o.status === 'reservado' ? (reserved += it.qty) : (sold += it.qty)
    }
    return { sold, reserved }
  }
  private avg(xs: number[]) { return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null }
  private view(d: Dish): DishView {
    const { sold, reserved } = this.counts(d.id)
    const m = this.db.users.find((u) => u.profile.id === d.mamita_id)!.profile
    const mr = this.db.reviews.filter((r) => r.kind === 'mamita' && r.mamita_id === d.mamita_id && aprobada(r)).map((r) => r.rating!)
    const dr = this.db.reviews.filter((r) => r.kind === 'dish' && r.dish_id === d.id && aprobada(r)).map((r) => r.rating!)
    const cerro = this.cerroHoy(m)
    return { ...d, extras: d.extras ?? [], dine_in: !!d.dine_in, sold, reserved, available: cerro ? 0 : Math.max(d.portions - sold - reserved, 0), mamita_cerro_hoy: cerro, mamita_name: m.full_name,
      mamita_zone: m.zone, mamita_rating: this.avg(mr), rating: this.avg(dr),
      review_count: this.db.reviews.filter((r) => r.dish_id === d.id && aprobada(r)).length }
  }
  private pub(p: Profile): MamitaPublic {
    const r = this.db.reviews.filter((x) => x.kind === 'mamita' && x.mamita_id === p.id && aprobada(x)).map((x) => x.rating!)
    return {
      id: p.id, full_name: p.full_name, zone: p.zone, public_zone_label: p.public_zone_label, bio: p.bio,
      home_description: p.show_home ? p.home_description : '', home_photos: p.show_home ? p.home_photos : [],
      avatar_url: p.avatar_url, yape_name: p.yape_name, yape_phone: p.yape_phone, plin_name: p.plin_name ?? '', plin_phone: p.plin_phone ?? '', lat: p.lat, lng: p.lng, house_rules: p.house_rules ?? [],
      rating: this.avg(r), rating_count: r.length,
      dish_count: this.db.dishes.filter((d) => d.mamita_id === p.id && !d.paused).length,
      video_presentacion: p.video_presentacion ?? '', cerro_hoy: this.cerroHoy(p),
    }
  }
  /** v7.2 · DEMO: pedidos de ejemplo para que el repartidor practique (listo para recoger, en preparación o ya entregado) */
  readonly demo = true
  async demoPedidoRepartidor(pasos: 'listo' | 'preparando' | 'entregado' | ('listo' | 'preparando' | 'entregado')[]) {
    const yo = this.repartidorYo()
    // varios pedidos de ejemplo se guardan de una sola vez (para no pisar lo que otra pestaña de la demo esté guardando)
    for (const paso of Array.isArray(pasos) ? pasos : [pasos]) this.crearPedidoDemo(yo, paso)
    this.save(); await this.delay(null)
  }
  private crearPedidoDemo(yo: Profile, paso: 'listo' | 'preparando' | 'entregado') {
    if (!yo.aliado) throw new Error('ELIGE_SERVICIO')
    const com = this.db.users.find((u) => u.profile.email === 'comensal@demo.pe')?.profile ?? this.db.users.find((u) => u.profile.role === 'comensal')!.profile
    const mamitas = this.db.users.map((u) => u.profile).filter((p) => p.role === 'mamita' && p.estado_cuenta === 'activa' && (p.home_lat ?? p.lat) != null && this.db.dishes.some((d) => d.mamita_id === p.id && !d.paused))
    const ya = this.db.orders.filter((o) => o.code.startsWith('DEMO-')).length
    const m = mamitas[ya % mamitas.length]
    const d = this.db.dishes.find((x) => x.mamita_id === m.id && !x.paused)!
    const base = this.db.orders[0]
    const lat0 = (m.home_lat ?? m.lat)!, lng0 = (m.home_lng ?? m.lng)!
    const destinos: [number, number, string, string][] = [[0.0085, -0.0072, 'Jr. Lima 452, Puno Centro', 'verde'], [-0.0068, 0.0059, 'Av. El Sol 1210, Barrio Bellavista', 'naranja'], [0.0112, 0.0041, 'Jr. Deza 318, Puno', 'verde'], [-0.0041, -0.0093, 'Av. Floral 980, Puno', 'azul']]
    const [dla, dln, dir, zona] = destinos[ya % destinos.length]
    // los entregados de ejemplo son de días anteriores (2 y 3 días atrás), entregados entre 12:30 y 1:30 p. m.
    const diasAtras = paso === 'entregado' ? 2 + (ya % 2) : 0
    const hoyL = this.hoyLima().split('-').map(Number)
    const mediodia = Date.UTC(hoyL[0], hoyL[1] - 1, hoyL[2] - diasAtras, 17, 30 + (ya % 3) * 7) // ~12:30 p. m. de Perú
    const ahora = paso === 'entregado' ? mediodia : Date.now(), iso = (min: number) => new Date(ahora - min * 60_000).toISOString()
    const ayer = 0
    const tramo = this.tramoDe(zona), tarifa = tramo === 1 ? 5 : tramo === 2 ? 7 : 9
    const qty = 1 + (ya % 2), sub = d.price * qty
    const hist: { status: OrderStatus; at: string; reason?: string }[] = [{ status: 'enviado', at: iso(ayer + 70) }, { status: 'aceptado', at: iso(ayer + 64) }, { status: 'preparando', at: iso(ayer + 55) }]
    if (paso !== 'preparando') hist.push({ status: 'listo', at: iso(ayer + 6) })
    const o: Order = {
      ...base, id: uid(), code: `DEMO-${String(4200 + ya).padStart(4, '0')}`, comensal_id: com.id, comensal_name: com.full_name, mamita_id: m.id, mamita_name: m.full_name,
      items: [{ dish_id: d.id, dish_name: d.name, unit_price: d.price, qty, photo: d.photos[0] ?? '', extras: [], extras_total: 0 }],
      subtotal: sub, total: sub, discount: 0, mode: 'delivery', payment_method: 'plin_manual', status: paso === 'preparando' ? 'preparando' : 'listo', history: hist,
      created_at: iso(ayer + 70), delivery_address: dir, delivery_lat: lat0 + dla, delivery_lng: lng0 + dln, delivery_aliado: yo.aliado, delivery_zona: zona,
      receiver_name: com.full_name, receiver_phone: com.phone || '951000000', payer_name: com.full_name, notes: ya % 2 ? 'Tocar el timbre del 2.º piso' : '',
      tramo, tarifa_delivery: tarifa, delivery_cost: tarifa, codigo_pago: `D${4200 + ya}`, rating: null, review: '',
      repartidor_id: null, repartidor_nombre: '', tomado_at: null, hora_recojo: null, ubicacion_recojo: null, hora_entrega: null, ubicacion_entrega: null, hora_listo: paso === 'preparando' ? null : iso(ayer + 6),
      llegada_at: null, recibido_comensal_at: null, entrega_mamita_at: null, foto_entrega_url: '', foto_entrega_at: null, repartidor_lat: null, repartidor_lng: null, posicion_at: null,
      delivery_voucher_url: '', delivery_codigo_pago: ya % 2 ? '' : `OP${77100 + ya}`, delivery_pagado_at: ya % 2 ? null : iso(ayer + 5),
    } as Order
    if (paso === 'entregado') {
      o.status = 'entregado'; o.repartidor_id = yo.id; o.repartidor_nombre = yo.full_name; o.tomado_at = iso(ayer + 5); o.hora_recojo = iso(ayer); o.llegada_at = iso(ayer - 14); o.hora_entrega = iso(ayer - 15)
      o.delivery_codigo_pago = `OP${77100 + ya}`; o.delivery_pagado_at = iso(ayer + 5); o.recibido_comensal_at = iso(ayer - 16); o.entrega_mamita_at = iso(ayer - 18)
      o.history.push({ status: 'en_camino', at: iso(ayer) }, { status: 'entregado', at: iso(ayer - 15), reason: `Entregado por ${yo.full_name}` })
    }
    this.db.orders.unshift(o)
    if (paso === 'listo') this.notify(yo.id, `🛵 Pedido listo para recoger · ${o.code}`, `${this.seudonimo(m.full_name)} terminó el pedido. Tarifa: ${soles(tarifa)}. ¡Tómalo en «Pedidos»!`, o.id, 'pedido_listo')
  }
  /** v7.2 · día de hoy en Perú (AAAA-MM-DD) */
  private hoyLima() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) }
  private cerroHoy(p: Profile) { return !!p.pedidos_cerrados_dia && p.pedidos_cerrados_dia === this.hoyLima() }
  async mamitaCerrarPedidos(cerrar: boolean) {
    const me = this.me()
    if (me.role !== 'mamita') throw new Error('SOLO_MAMITAS')
    me.pedidos_cerrados_dia = cerrar ? this.hoyLima() : null
    this.save(); await this.delay(null)
  }
  /** cierre del pedido como «Entregado» cuando el repartidor no lo marcó */
  private cerrarComoEntregado(o: Order, motivo: string) {
    const now = new Date().toISOString()
    o.status = 'entregado'; o.hora_entrega = now; o.llegada_at = o.llegada_at ?? now
    o.history.push({ status: 'entregado', at: now, reason: motivo })
    o.comision = comisionDe(o.subtotal, this.db.config.comision_pct)
    this.abonarMonedasPedido(o)
    this.notify(o.mamita_id, `✅ Pedido entregado · ${o.code}`, `${motivo}. Confírmalo tocando «Pedido entregado».`, o.id, 'repartidor_entrego')
    if (o.repartidor_id) this.notify(o.repartidor_id, `✅ El pedido ${o.code} quedó como entregado`, `${motivo}. Recuerda marcar «Recogí» y «Entregué» en la app.`, o.id, 'comensal_recibio')
  }
  async adminMarcarEntregado(orderId: string, nota = '') {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    if (!['listo', 'en_camino'].includes(o.status)) throw new Error('ESTADO_INVALIDO')
    const n = nota.trim().slice(0, 200), antes = o.status
    this.cerrarComoEntregado(o, `Marcado como entregado por la administradora${n ? ` (${n})` : ''}`)
    this.notify(o.comensal_id, `🎉 ¡Pedido entregado! · ${o.code}`, 'MAMAYS registró la entrega de tu pedido. ¡Buen provecho! Cuéntanos qué tal estuvo.', o.id, 'estado_entregado')
    this.logAdmin('pedido_marcar_entregado', `${o.code} · ${o.mamita_name}`, { nota: n, estado_anterior: antes })
    this.save(); await this.delay(null)
  }

  // ---------- Sesión ----------
  async currentProfile() { const u = this.db.users.find((x) => x.profile.id === this.sesion); return this.delay(u ? u.profile : null, 0) }
  async signIn(email: string, password: string) {
    // las mamás entran con su celular: «mamayspuno+cel955000111@…» → se busca por su número
    const cel = email.match(/\+cel(9\d{8})@/i)?.[1]
    const u = this.db.users.find((x) => x.profile.email.toLowerCase() === email.trim().toLowerCase())
      ?? (cel ? this.db.users.find((x) => x.profile.role === 'mamita' && x.profile.phone.replace(/\D/g, '') === cel) : undefined)
    if (!u || u.password !== password) throw new Error('Invalid login credentials')
    this.sesion = u.profile.id; this.save()
    return this.delay(u.profile)
  }
  async signUp(input: SignUpInput) {
    const email = input.email.trim().toLowerCase()
    if (this.db.users.some((x) => x.profile.email === email)) throw new Error('User already registered')
    if (input.password.length < 6) throw new Error('Password should be at least 6 characters')
    // una mamita por celular (como en el servidor)
    const cel = (input.profile.phone ?? '').replace(/\D/g, '')
    if (input.role === 'mamita' && cel && this.db.users.some((x) => x.profile.role === 'mamita' && x.profile.phone.replace(/\D/g, '') === cel)) throw new Error('Database error saving new user')
    // como en el servidor: al registrarse solo se puede ser comensal o mamita (nunca admin)
    // v7.0: el repartidor entra con el número de su servicio (Nodo Delivery o DeliBoy)
    const celRep = (input.profile.phone ?? '').replace(/\D/g, '').slice(-9)
    if (input.role === 'repartidor' && !NUMEROS_REPARTIDOR.includes(celRep)) throw new Error('REPARTIDOR_NUMERO_NO_AUTORIZADO')
    if (input.role === 'repartidor' && this.db.users.some((x) => x.profile.role === 'repartidor' && x.profile.phone.replace(/\D/g, '') === celRep)) throw new Error('Database error saving new user')
    const rol: Role = input.role === 'mamita' ? 'mamita' : input.role === 'repartidor' ? 'repartidor' : 'comensal'
    const profile = blankProfile({ ...input.profile, role: rol, email })
    // v7.0 · repartidor aliado: su aliado y la placa; queda «en revisión» hasta que el supervisor lo apruebe
    if (rol === 'repartidor') { profile.phone = celRep; profile.aliado = ''; profile.bienvenida_vista = false; profile.placa = (input.profile.placa ?? '').trim().toUpperCase().slice(0, 10); profile.estado_cuenta = 'en_revision' }
    const [la, ln] = ZONA_COORDS[profile.zone] ?? ZONA_COORDS['Puno Centro']
    if (profile.role === 'mamita') { profile.lat = la; profile.lng = ln; profile.estado_cuenta = 'en_registro' }
    this.db.users.push({ profile, password: input.password })
    this.sesion = profile.id; this.save()
    return this.delay({ profile, needsConfirmation: false })
  }
  async signOut() { this.sesion = null; this.save() }
  // Demo: el código de recuperación siempre es 123456 (no se envían correos)
  private recuperando: string | null = null
  // v4.1 · mamita con celular (en el demo se busca por su número)
  private mamitaPorCelular(celular: string) {
    const cel = celular.replace(/\D/g, '')
    return this.db.users.find((x) => (x.profile.role === 'mamita' || x.profile.role === 'repartidor') && (x.profile.phone.replace(/\D/g, '') === cel || x.profile.email.includes(`+cel${cel}@`)))
  }
  async ingresarConCelular(celular: string, clave: string) {
    const u = this.mamitaPorCelular(celular)
    if (!u || u.password !== clave) throw new Error('Invalid login credentials')
    this.sesion = u.profile.id; this.save()
    return this.delay(u.profile)
  }
  async recuperarPorCelular(celular: string) {
    const u = this.mamitaPorCelular(celular)
    if (!u) return this.delay({ modo: 'no_existe' as const }, 200)
    if (/\+cel9\d{8}@/i.test(u.profile.email)) return this.delay({ modo: 'whatsapp' as const }, 200)
    const [a, d] = u.profile.email.split('@')
    return this.delay({ modo: 'correo' as const, pista: `${a.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(6, a.length - 1)))}@${d}` }, 300)
  }
  async verificarCodigoCelular(celular: string, codigo: string) {
    const u = this.mamitaPorCelular(celular)
    if (!u || codigo.replace(/\D/g, '') !== '123456') throw new Error('CODIGO_INVALIDO')
    this.recuperando = u.profile.id
    return this.delay(undefined, 200)
  }
  // v4.2 · en el demo el «SMS» siempre trae el código 123456
  async enviarCodigoSms(celular: string) {
    return this.delay(this.mamitaPorCelular(celular) ? 'enviado' as const : 'no_existe' as const, 300)
  }
  async verificarCodigoSms(celular: string, codigo: string) { return this.verificarCodigoCelular(celular, codigo) }
  async verificarCodigoRecuperacion(email: string, codigo: string) {
    const u = this.db.users.find((x) => x.profile.email === email.trim().toLowerCase())
    if (!u || codigo.replace(/\D/g, '') !== '123456') throw new Error('CODIGO_INVALIDO')
    this.recuperando = u.profile.id
    return this.delay(undefined, 200)
  }
  async cambiarContrasena(nueva: string) {
    const id = this.recuperando ?? this.sesion
    const u = this.db.users.find((x) => x.profile.id === id)
    if (!u) throw new Error('SIN_SESION_RECUPERACION')
    if (nueva.length < 6) throw new Error('Password should be at least 6 characters')
    u.password = nueva; this.recuperando = null; this.sesion = u.profile.id; this.save()
    return this.delay(u.profile)
  }
  async resetPassword(email: string) {
    if (!this.db.users.some((x) => x.profile.email === email.trim().toLowerCase())) return this.delay(undefined, 300)
    return this.delay(undefined, 300) // en modo demo no se envían correos
  }
  async updateProfile(patch: Partial<Profile>) {
    const me = this.me()
    const { id: _i, role: _r, email: _e, estado_cuenta: _ec, revision_nota: _rn, registro_enviado_at: _re, aprobada_at: _ap, ...rest } = patch
    void _i; void _r; void _e; void _ec; void _rn; void _re; void _ap
    if (rest.house_rules) {
      const r = rest.house_rules.map((x) => x.trim()).filter(Boolean)
      if (r.length > 12 || r.some((x) => x.length < 3 || x.length > 120)) throw new Error('NORMAS_INVALIDAS')
      rest.house_rules = r
    }
    Object.assign(me, rest)
    if (me.role === 'mamita' && patch.zone && (me.lat == null || patch.zone)) {
      const [la, ln] = ZONA_COORDS[me.zone] ?? ZONA_COORDS['Puno Centro']; me.lat = la; me.lng = ln
    }
    this.save(); return this.delay(me)
  }

  // ---------- Catálogo ----------
  private mamitaActiva(id: string) { return this.db.users.find((u) => u.profile.id === id)?.profile.estado_cuenta === 'activa' }
  async listDishes() { this.expire(); return this.delay(this.db.dishes.filter((d) => !d.paused && !d.oculto_admin && this.mamitaActiva(d.mamita_id)).map((d) => this.view(d))) }
  async getDish(id: string) { this.expire(); const d = this.db.dishes.find((x) => x.id === id); return this.delay(d ? this.view(d) : null) }
  async listMamitas() { return this.delay(this.db.users.filter((u) => u.profile.role === 'mamita' && u.profile.estado_cuenta === 'activa').map((u) => this.pub(u.profile))) }
  async getMamita(id: string) { const u = this.db.users.find((x) => x.profile.id === id && x.profile.role === 'mamita' && x.profile.estado_cuenta === 'activa'); return this.delay(u ? this.pub(u.profile) : null) }

  // ---------- Mamita ----------
  async listMyDishes() { const me = this.me(); this.expire(); return this.delay(this.db.dishes.filter((d) => d.mamita_id === me.id).map((d) => this.view(d))) }
  async saveDish(input: Partial<Dish>) {
    const me = this.me()
    if (me.role !== 'mamita') throw new Error('Solo las mamitas pueden publicar platos.')
    if (!input.id && me.estado_cuenta !== 'activa') throw new Error('new row violates row-level security policy for table "dishes"')
    if (!input.ingredients || input.ingredients.trim().length < 3) throw new Error('Los ingredientes son obligatorios.')
    if (input.ingredient_icons && input.ingredient_icons.length > 24) throw new Error('Elige hasta 24 ingredientes.')
    if (input.nutrition && Object.values(input.nutrition).some((v) => typeof v === 'number' && !(v >= 0 && v <= 2000))) throw new Error('Revisa lo que aporta tu platito: números entre 0 y 2000.')
    if (input.delivery_mode !== 'recojo' && (input.delivery_cost == null || input.delivery_cost < 0)) throw new Error('Indica un costo de delivery válido.')
    if (input.extras && (input.extras.length > 10 || input.extras.some((x) => x.name.trim().length < 2 || !(x.price >= 0 && x.price <= 50)))) {
      throw new Error('Revisa los extras: nombre de al menos 2 letras y precio entre S/ 0 y S/ 50.')
    }
    let d: Dish | undefined = input.id ? this.db.dishes.find((x) => x.id === input.id) : undefined
    if (d && d.mamita_id !== me.id) throw new Error('No puedes editar platos de otra mamita.')
    if (!d) {
      d = { id: uid(), mamita_id: me.id, name: '', description: '', category: 'Tradicional', price: 0, portions: 0, ingredients: '',
        allergens: [], tags: [], delivery_mode: 'ambos', delivery_cost: null, available_from: '11:30', available_to: '15:00',
        conservation: '', photos: [], paused: false, extras: [], dine_in: false, ingredient_icons: [], nutrition: {}, created_at: new Date().toISOString() }
      this.db.dishes.unshift(d)
      this.log(me.id, 'plato_publicado', d.id, { nombre: input.name, precio: input.price })
    } else if (input.paused !== undefined && input.paused !== d.paused) this.log(me.id, input.paused ? 'plato_pausado' : 'plato_activado', d.id)
    const dish: Dish = d
    Object.assign(dish, input, { mamita_id: me.id, delivery_cost: input.delivery_mode === 'recojo' ? null : input.delivery_cost ?? dish.delivery_cost })
    this.save(); return this.delay(dish)
  }
  async deleteDish(id: string) {
    const me = this.me()
    this.db.dishes = this.db.dishes.filter((d) => !(d.id === id && d.mamita_id === me.id))
    this.save()
  }
  async uploadImage(_k: ImageKind, blob: Blob) { void _k; return blobToDataUrl(blob) }
  async resolveImage(_k: ImageKind, ref: string) { void _k; return ref }

  // ---------- Pedidos ----------
  async placeOrder(input: PlaceOrderInput) {
    const id = this.crearPedido(input)
    this.save(); return this.delay(id)
  }
  async placeOrders(input: PlaceOrdersInput) {
    const { groups, ...comun } = input
    if (!groups.length) throw new Error('CARRITO_VACIO')
    if (groups.length > 5) throw new Error('DEMASIADAS_MAMITAS')
    if (new Set(groups.map((g) => g.mamita_id)).size !== groups.length) throw new Error('MAMITA_REPETIDA')
    if (groups.length > 1 && comun.mode === 'en_casa') throw new Error('EN_CASA_UNA_MAMITA')
    // todo o nada: si una mamita falla (stock, cierre…), no se crea ningún pedido
    const copia = structuredClone(this.db)
    try {
      this.grupoActual = groups.length > 1 ? uid() : null
      const ids = groups.map((g, i) => this.crearPedido({ ...comun, coupon: i === 0 ? comun.coupon : null, mamita_id: g.mamita_id, items: g.items, cotizacion: g.cotizacion ?? null } as PlaceOrderInput))
      this.save()
      return this.delay(ids)
    } catch (e) { this.db = copia; throw e } finally { this.grupoActual = null }
  }
  async getOrderGroup(id: string) {
    const me = this.me(); this.expire()
    const o = this.db.orders.find((x) => x.id === id && (x.comensal_id === me.id || x.mamita_id === me.id))
    if (!o) return this.delay([])
    return this.delay(o.group_id ? this.db.orders.filter((x) => x.group_id === o.group_id && x.comensal_id === me.id).reverse() : [o])
  }
  private crearPedido(input: PlaceOrderInput): string {
    const me = this.me()
    if (me.role !== 'comensal') throw new Error('SOLO_COMENSALES')
    if (!this.abierto()) throw new Error('PEDIDOS_CERRADOS')
    this.expire()
    const mamita = this.db.users.find((u) => u.profile.id === input.mamita_id && u.profile.role === 'mamita')?.profile
    if (!mamita) throw new Error('MAMITA_NO_EXISTE')
    if (mamita.estado_cuenta !== 'activa') throw new Error('MAMITA_NO_DISPONIBLE')
    if (this.cerroHoy(mamita)) throw new Error('MAMITA_CERRO_HOY')
    if (me.estado_cuenta === 'suspendida') throw new Error('CUENTA_SUSPENDIDA')
    for (const it of input.items) { const dd = this.db.dishes.find((x) => x.id === it.dish_id); if (dd?.oculto_admin) throw new Error(`PLATO_PAUSADO:${dd.name}`) }
    if (!input.items.length) throw new Error('CARRITO_VACIO')
    if (!['delivery', 'recojo', 'en_casa'].includes(input.mode)) throw new Error('MODALIDAD_INVALIDA')
    if (input.mode === 'delivery' && input.delivery_address.trim().length < 5) throw new Error('FALTA_DIRECCION')
    const guests = input.mode === 'en_casa' ? Math.round(input.guests ?? 1) : 1
    if (input.mode === 'en_casa') {
      if (!input.terms_accepted) throw new Error('TERMINOS_REQUERIDOS')
      if (guests < 1 || guests > 6) throw new Error('COMENSALES_INVALIDOS')
    }
    let subtotal = 0, delivery = 0
    const items = input.items.map((l) => {
      const d = this.db.dishes.find((x) => x.id === l.dish_id)
      if (!d) throw new Error('PLATO_NO_EXISTE')
      if (d.mamita_id !== mamita.id) throw new Error('PLATOS_DE_OTRA_MAMITA')
      if (d.paused) throw new Error(`PLATO_PAUSADO:${d.name}`)
      if (input.mode === 'delivery' && d.delivery_mode === 'recojo') throw new Error(`SOLO_RECOJO:${d.name}`)
      if (input.mode === 'recojo' && d.delivery_mode === 'delivery') throw new Error(`SOLO_DELIVERY:${d.name}`)
      if (input.mode === 'en_casa' && !d.dine_in) throw new Error(`SIN_COMER_EN_CASA:${d.name}`)
      const extras: Extra[] = []
      for (const id of new Set(l.extras ?? [])) {
        const x = (d.extras ?? []).find((e) => e.id === id)
        if (!x) throw new Error(`EXTRA_INVALIDO:${d.name}`)
        extras.push({ ...x })
      }
      const extrasTotal = extras.reduce((a, x) => a + x.price, 0)
      const { sold, reserved } = this.counts(d.id)
      if (l.qty < 1 || l.qty > 20) throw new Error('CANTIDAD_INVALIDA')
      if (l.qty > d.portions - sold - reserved) throw new Error(`SIN_STOCK:${d.name}`)
      subtotal += (d.price + extrasTotal) * l.qty
      if (input.mode === 'delivery') delivery = Math.max(delivery, d.delivery_cost ?? 0)
      return { dish_id: d.id, dish_name: d.name, unit_price: d.price, qty: l.qty, photo: d.photos[0] ?? '', extras, extras_total: extrasTotal }
    })
    const now = new Date()
    if (!['yape', 'tarjeta', 'yape_manual', 'plin_manual', 'efectivo'].includes(input.payment_method)) throw new Error('PAGO_INVALIDO')
    // v7.0: todos los pagos llegan al Plin de MAMAYS
    if (input.payment_method !== 'plin_manual') throw new Error('PAGO_SOLO_PLIN_MAMAYS')
    const aliado = input.aliado ?? '', zona = input.zona ?? ''
    if (input.mode === 'delivery') {
      if (!['nodo', 'deliboy'].includes(aliado)) throw new Error('ELIGE_ALIADO_DELIVERY')
      if (!['naranja', 'verde', 'azul', 'amarilla', 'muy_alejada'].includes(zona)) throw new Error('ELIGE_ZONA_DELIVERY')
      const t = tarifaAliado(aliado, zona)
      if (t == null) throw new Error('ALIADO_SIN_COBERTURA')
      delivery = t
    }
    const dl = input.delivery_lat ?? null, dg = input.delivery_lng ?? null
    if ((dl == null) !== (dg == null) || (dl != null && !(dl >= -18.6 && dl <= 0.1 && dg! >= -81.5 && dg! <= -68.5))) throw new Error('UBICACION_INVALIDA')
    // v5.0: delivery por distancia (cotización vigente para esa dirección; si no, cálculo propio)
    let delivery_km: number | null = null
    if (input.mode === 'delivery' && dl != null && dg != null && mamita.lat != null && mamita.lng != null) {
      delivery_km = Math.round(haversineKm({ lat: mamita.lat, lng: mamita.lng }, { lat: dl, lng: dg }) * 1.35 * 10) / 10
    }
    const status: OrderStatus = 'reservado' // v7.0: siempre se paga antes (Plin a MAMAYS)
    // cupón de monedas Mamays
    let discount = 0
    const cupon = input.coupon ? this.db.redemptions.find((r) => r.id === input.coupon && r.user_id === me.id) : undefined
    if (input.coupon) {
      if (!cupon || cupon.status !== 'activo' || !['descuento', 'delivery_gratis'].includes(cupon.kind)) throw new Error('CUPON_INVALIDO')
      if (cupon.kind === 'delivery_gratis') {
        if (input.mode !== 'delivery') throw new Error('CUPON_SOLO_DELIVERY')
        // v7.0: el delivery se paga directo al aliado; MAMAYS devuelve ese monto como descuento en los platitos
        discount = Math.min(delivery, subtotal)
      } else discount = Math.min(cupon.value, subtotal)
    }
    const o: Order = {
      id: uid(), code: codigoPedido(), comensal_id: me.id, comensal_name: me.full_name, mamita_id: mamita.id,
      mamita_name: mamita.full_name, status, mode: input.mode, payment_method: input.payment_method, subtotal,
      delivery_cost: delivery, delivery_km, total: subtotal - discount + (input.mode === 'delivery' ? 0 : delivery), discount, delivery_pago_directo: input.mode === 'delivery',
      // v7.0: tramo y tarifa del delivery en columnas aparte (no entran al 15 % ni al 85 %)
      tramo: input.mode === 'delivery' ? this.tramoDe(zona) : null, tarifa_delivery: input.mode === 'delivery' ? delivery : 0,
      repartidor_id: null, repartidor_nombre: '', tomado_at: null, hora_recojo: null, ubicacion_recojo: null, hora_entrega: null, ubicacion_entrega: null, coupon_id: cupon?.id ?? null, group_id: this.grupoActual, aviso_salida_at: null, delivery_address: input.mode === 'delivery' ? input.delivery_address.trim() : '', pickup_address: '',
      delivery_lat: input.mode === 'delivery' ? input.delivery_lat ?? null : null, delivery_lng: input.mode === 'delivery' ? input.delivery_lng ?? null : null,
      pickup_lat: null, pickup_lng: null,
      receiver_name: input.receiver_name.trim() || me.full_name, receiver_phone: input.receiver_phone.trim() || me.phone,
      payer_name: input.payer_name.trim() || me.full_name, notes: input.notes.slice(0, 300), voucher_url: '',
      payment_id: '', payment_detail: '', paid_at: null,
      reserved_until: status === 'reservado' ? new Date(now.getTime() + RESERVA_MINUTOS * 60000).toISOString() : null,
      history: [{ status, at: now.toISOString() }], rating: null, review: '', items, created_at: now.toISOString(),
      guests, terms_accepted_at: input.mode === 'en_casa' ? now.toISOString() : null,
      codigo_pago: '', delivery_aliado: input.mode === 'delivery' ? aliado : '', delivery_zona: input.mode === 'delivery' ? zona : '',
      delivery_zona_detectada: input.mode === 'delivery' ? input.zona_detectada ?? '' : '',
    }
    this.db.orders.unshift(o)
    if (cupon) { cupon.status = 'usado'; cupon.order_id = o.id; cupon.used_at = now.toISOString() }
    if (input.mode === 'en_casa') o.house_rules = [...(mamita.house_rules ?? [])]
    this.log(me.id, 'pedido_creado', o.id, { codigo: o.code, mamita: mamita.id, modalidad: o.mode, pago: o.payment_method, grupo: o.group_id })
    return o.id
  }
  /* ---------- v7.0 · Repartidor aliado (igual que el servidor) ---------- */
  private repartidorYo() {
    const me = this.me()
    if (me.role !== 'repartidor') throw new Error('SOLO_REPARTIDOR')
    if (me.estado_cuenta !== 'activa') throw new Error('REPARTIDOR_NO_ACTIVO')
    return me
  }
  private seudonimo(nombre: string) {
    const [a, b] = nombre.trim().split(/\s+/)
    return `Mamá ${a ?? ''}${b ? ` ${b[0]}.` : ''}`
  }
  private aTiempo(iso: string | null | undefined) {
    if (!iso) return false
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso))
    const m = Number(p.find((x) => x.type === 'hour')?.value) * 60 + Number(p.find((x) => x.type === 'minute')?.value)
    return m >= 12 * 60 + 30 && m <= 13 * 60 + 30
  }
  private kmAprox(a: number | null, b: number | null, c: number | null, d: number | null) {
    if (a == null || b == null || c == null || d == null) return null
    return Math.round(haversineKm({ lat: a, lng: b }, { lat: c, lng: d }) * 1.35 * 10) / 10
  }
  async repartidorElegirAliado(aliado: 'nodo' | 'deliboy') {
    const v = this.me()
    if (v.role !== 'repartidor') throw new Error('SOLO_REPARTIDOR')
    if (!['nodo', 'deliboy'].includes(aliado)) throw new Error('ALIADO_INVALIDO')
    if (v.aliado) { if (v.aliado === aliado) return this.delay({ ...v }); throw new Error('ALIADO_YA_ELEGIDO') }
    const debe = v.phone.replace(/\D/g, '').slice(-9) === '924666206' ? 'nodo' : v.phone.replace(/\D/g, '').slice(-9) === '994323818' ? 'deliboy' : ''
    if (debe && debe !== aliado) throw new Error(`ALIADO_NO_CORRESPONDE:${debe}`)
    v.aliado = aliado; this.save()
    return this.delay({ ...v })
  }
  async repartidorPosicion(lat: number, lng: number) {
    const yo = this.repartidorYo()
    if (!this.ubic({ lat, lng })) throw new Error('UBICACION_INVALIDA')
    let res: 'ok' | 'llego' = 'ok'
    for (const o of this.db.orders) if (o.repartidor_id === yo.id && ['listo', 'en_camino'].includes(o.status)) {
      o.repartidor_lat = lat; o.repartidor_lng = lng; o.posicion_at = new Date().toISOString()
      // v7.3: ya recogido, se guarda el recorrido (un punto cada ~15 m, máx. 400)
      if (o.status === 'en_camino') {
        const rec = o.recorrido ?? [], u = rec[rec.length - 1]
        if (!u || haversineKm({ lat, lng }, { lat: u[0], lng: u[1] }) * 1000 >= 15) o.recorrido = [...rec, [Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6] as [number, number]].slice(-400)
      }
      // v7.1: a ~100 m del destino el GPS marca la llegada solo
      if (o.status === 'en_camino' && !o.llegada_at && o.delivery_lat != null && o.delivery_lng != null && haversineKm({ lat, lng }, { lat: o.delivery_lat, lng: o.delivery_lng }) * 1000 <= 100) {
        if (this.marcarLlegadaReparto(o)) res = 'llego'
      }
    }
    this.save()
    return this.delay(res, 30)
  }
  /** v7.1 · llegada del repartidor: aviso (con vibración) al comensal y a la mamita, una sola vez */
  private marcarLlegadaReparto(o: Order) {
    if (o.status !== 'en_camino' || o.llegada_at) return false
    o.llegada_at = new Date().toISOString()
    const quien = o.repartidor_nombre || 'El repartidor'
    this.notify(o.comensal_id, `📍 ¡Tu pedido llegó! · ${o.code}`, `${quien} ya está en tu dirección con tu almuerzo de ${o.mamita_name}. ¡Sal a recibirlo! Cuando lo tengas, toca «Ya me entregaron».`, o.id, 'llegada')
    this.notify(o.mamita_id, '📍 El repartidor llegó donde el comensal', `${quien} ya está en la dirección del pedido ${o.code}.`, o.id, 'repartidor_llego')
    return true
  }
  async repartidorLlegue(orderId: string, u: Ubicacion) {
    const yo = this.repartidorYo()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.repartidor_id !== yo.id) throw new Error('NO_ES_TU_PEDIDO')
    if (o.status !== 'en_camino') throw new Error('PRIMERO_RECOGI')
    const p = this.ubic(u)
    if (p) { o.repartidor_lat = p.lat; o.repartidor_lng = p.lng; o.posicion_at = new Date().toISOString() }
    this.marcarLlegadaReparto(o)
    this.save()
    await this.delay(null)
  }
  async comensalPagarDelivery(orderId: string, ref: string, codigo: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.comensal_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.mode !== 'delivery' || !o.delivery_aliado) throw new Error('SIN_DELIVERY_ALIADO')
    if (['reservado', 'cancelado', 'rechazado', 'expirado'].includes(o.status)) throw new Error('ESTADO_INVALIDO')
    if (o.delivery_pagado_at) throw new Error('DELIVERY_YA_PAGADO')
    if (!ref || ref.length < 5) throw new Error('FALTA_CONSTANCIA')
    const cod = codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (cod.length < 3 || cod.length > 20) throw new Error('FALTA_CODIGO_PAGO')
    o.delivery_voucher_url = ref; o.delivery_codigo_pago = cod; o.delivery_pagado_at = new Date().toISOString()
    if (o.repartidor_id) this.notify(o.repartidor_id, `💸 ¡Te llegó el pago del delivery! · ${o.code}`, `${o.comensal_name.split(' ')[0]} te pagó ${soles(o.tarifa_delivery ?? o.delivery_cost)} por Yape/Plin. Código: ${cod}. Mira la constancia en «En ruta».`, o.id, 'delivery_pagado')
    this.save()
    await this.delay(null)
  }
  async comensalConfirmarRecibido(orderId: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.comensal_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.mode !== 'delivery') throw new Error('SIN_DELIVERY_ALIADO')
    if (o.recibido_comensal_at) throw new Error('YA_CONFIRMADO')
    if (!['listo', 'en_camino', 'entregado'].includes(o.status)) throw new Error('AUN_NO_LLEGA')
    o.recibido_comensal_at = new Date().toISOString()
    const nombre = o.comensal_name.split(' ')[0]
    if (o.status !== 'entregado') {
      // v7.2 · el repartidor no marcó «Entregué»: la confirmación del comensal cierra el pedido
      this.cerrarComoEntregado(o, `Entrega confirmada por ${nombre}`)
      this.notify(o.comensal_id, `🎉 ¡Pedido entregado! · ${o.code}`, 'Confirmaste que recibiste tu pedido. ¡Buen provecho! Cuéntanos qué tal estuvo.', o.id, 'estado_entregado')
      this.save(); await this.delay(null); return
    }
    this.notify(o.mamita_id, `🙋 ${nombre} ya recibió su pedido · ${o.code}`, `El comensal confirmó que le entregaron el pedido ${o.code}.`, o.id, 'comensal_recibio')
    if (o.repartidor_id) this.notify(o.repartidor_id, `🙋 El comensal confirmó que recibió el pedido · ${o.code}`, `${nombre} ya tiene su almuerzo.`, o.id, 'comensal_recibio')
    this.save()
    await this.delay(null)
  }
  /** «05/12/2026 a las 12:55 p. m.» */
  private fechaHoraLima(d = new Date()) {
    const f = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
    const h = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true }).format(d).replace('AM', 'a. m.').replace('PM', 'p. m.')
    return `${f} a las ${h}`
  }
  async repartidorFotoEntrega(orderId: string, ref: string) {
    const yo = this.repartidorYo()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.repartidor_id !== yo.id) throw new Error('NO_ES_TU_PEDIDO')
    if (!['en_camino', 'entregado'].includes(o.status)) throw new Error('PRIMERO_RECOGI')
    if (o.status === 'entregado' && o.hora_entrega && Date.now() - Date.parse(o.hora_entrega) > 86400_000) throw new Error('FOTO_FUERA_DE_TIEMPO')
    if (!ref || ref.length < 5) throw new Error('FALTA_FOTO')
    o.foto_entrega_url = ref; o.foto_entrega_at = new Date().toISOString()
    const cuando = this.fechaHoraLima()
    this.notify(o.comensal_id, `📸 Foto de entrega · ${o.code}`, `${yo.full_name} dejó tu pedido el ${cuando} Toca para ver la foto.`, o.id, 'foto_entrega')
    this.notify(o.mamita_id, `📸 Foto de entrega · ${o.code}`, `${yo.full_name} entregó tu pedido ${o.code} el ${cuando} Toca para ver la foto.`, o.id, 'foto_entrega')
    for (const a of this.db.users.filter((x) => x.profile.role === 'admin')) this.notify(a.profile.id, `📸 Foto de entrega · ${o.code}`, `${yo.full_name} (${yo.aliado === 'nodo' ? 'Nodo Delivery' : 'DeliBoy'}) entregó el pedido ${o.code} de ${o.mamita_name} a ${o.comensal_name.split(' ')[0]} el ${cuando}`, o.id, 'foto_entrega')
    this.save()
    await this.delay(null)
  }
  async mamitaConfirmarEntrega(orderId: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.mamita_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.status !== 'entregado') throw new Error('AUN_NO_ENTREGADO')
    if (o.entrega_mamita_at) throw new Error('YA_CONFIRMADO')
    o.entrega_mamita_at = new Date().toISOString()
    this.notify(o.comensal_id, `✅ ${o.mamita_name.split(' ')[0]} confirmó la entrega · ${o.code}`, 'La mamita también marcó tu pedido como entregado. ¡Gracias por pedir en MAMAYS! ❤️', o.id, 'mamita_confirmo')
    this.save()
    await this.delay(null)
  }
  private tramoDe(zona?: string) { return zona === 'naranja' ? 1 : zona === 'verde' ? 2 : zona === 'azul' || zona === 'amarilla' ? 3 : zona === 'muy_alejada' ? 4 : null }
  private ubic(u: Ubicacion) { return u && Math.abs(u.lat) <= 90 && Math.abs(u.lng) <= 180 ? { lat: Math.round(u.lat * 1e6) / 1e6, lng: Math.round(u.lng * 1e6) / 1e6 } : null }
  async repartidorListos() {
    const yo = this.repartidorYo()
    const out: PedidoListo[] = this.db.orders
      .filter((o) => ['aceptado', 'preparando', 'listo'].includes(o.status) && o.mode === 'delivery' && !o.repartidor_id && o.delivery_aliado === yo.aliado)
      .sort((a, b) => Number(b.status === 'listo') - Number(a.status === 'listo') || a.created_at.localeCompare(b.created_at))
      .map((o) => {
        const m = this.db.users.find((u) => u.profile.id === o.mamita_id)?.profile
        const c = this.db.users.find((u) => u.profile.id === o.comensal_id)?.profile
        return {
          id: o.id, code: o.code, mamita: this.seudonimo(o.mamita_name), zona_recojo: m?.public_zone_label || m?.zone || '',
          zona_comensal: o.delivery_zona ?? '', zona_comensal_texto: c?.zone ?? '', tramo: o.tramo ?? this.tramoDe(o.delivery_zona),
          tarifa: o.tarifa_delivery ?? o.delivery_cost, hora_limite: '12:30 a 1:30 p. m.', platos: o.items.reduce((a, i) => a + i.qty, 0),
          listo_at: o.hora_listo ?? [...o.history].reverse().find((h) => h.status === 'listo')?.at ?? null,
          estado: o.status, puede_tomar: o.status === 'listo', delivery_pagado: !!o.delivery_pagado_at,
          km: this.kmAprox(m?.home_lat ?? m?.lat ?? null, m?.home_lng ?? m?.lng ?? null, o.delivery_lat ?? null, o.delivery_lng ?? null),
          cocina_aprox: (m?.home_lat ?? m?.lat) != null ? { lat: Math.round((m!.home_lat ?? m!.lat)! * 1000) / 1000, lng: Math.round((m!.home_lng ?? m!.lng)! * 1000) / 1000 } : null,
          destino_aprox: o.delivery_lat != null && o.delivery_lng != null ? { lat: Math.round(o.delivery_lat * 100) / 100, lng: Math.round(o.delivery_lng * 100) / 100 } : null,
        }
      })
    return this.delay(out)
  }
  async repartidorTomar(orderId: string) {
    const yo = this.repartidorYo()
    if (this.db.orders.some((o) => o.repartidor_id === yo.id && ['listo', 'en_camino'].includes(o.status))) throw new Error('YA_TIENES_PEDIDO')
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    if (o.repartidor_id) throw new Error('PEDIDO_YA_TOMADO')
    if (o.status !== 'listo' || o.mode !== 'delivery' || o.delivery_aliado !== yo.aliado) throw new Error('PEDIDO_NO_DISPONIBLE')
    o.repartidor_id = yo.id; o.repartidor_nombre = yo.full_name; o.tomado_at = new Date().toISOString()
    this.notify(o.mamita_id, '🛵 Un repartidor va por tu pedido', `${yo.full_name} (${yo.aliado === 'nodo' ? 'Nodo Delivery' : 'DeliBoy'}) recogerá el pedido ${o.code}.`, o.id, 'repartidor_tomo')
    if (o.delivery_pagado_at) this.notify(yo.id, `💸 El pago del delivery ya llegó · ${o.code}`, `El comensal ya te pagó ${soles(o.tarifa_delivery ?? o.delivery_cost)} (código ${o.delivery_codigo_pago}). Mira la constancia en «En ruta».`, o.id, 'delivery_pagado')
    this.save()
    await this.delay(null)
  }
  async repartidorMiRuta() {
    const yo = this.repartidorYo()
    const o = this.db.orders.filter((x) => x.repartidor_id === yo.id && ['listo', 'en_camino'].includes(x.status)).sort((a, b) => (b.tomado_at ?? '').localeCompare(a.tomado_at ?? ''))[0]
    if (!o) return this.delay(null)
    const m = this.db.users.find((u) => u.profile.id === o.mamita_id)?.profile
    const r: MiRuta = {
      id: o.id, code: o.code, status: o.status, mamita: this.seudonimo(o.mamita_name), mamita_direccion: m?.address ?? '', mamita_telefono: m?.phone ?? '',
      zona_recojo: m?.public_zone_label || m?.zone || '', cocina_lat: m?.home_lat ?? m?.lat ?? null, cocina_lng: m?.home_lng ?? m?.lng ?? null,
      comensal: (o.receiver_name || '').split(/\s+/)[0] ?? '', comensal_telefono: o.receiver_phone, comensal_direccion: o.delivery_address,
      comensal_lat: o.delivery_lat ?? null, comensal_lng: o.delivery_lng ?? null, zona_comensal: o.delivery_zona ?? '', notas: o.notes,
      tramo: o.tramo ?? this.tramoDe(o.delivery_zona), tarifa: o.tarifa_delivery ?? o.delivery_cost, tomado_at: o.tomado_at ?? null, hora_recojo: o.hora_recojo ?? null,
      platos: o.items.reduce((a, i) => a + i.qty, 0),
      delivery_pagado_at: o.delivery_pagado_at ?? null, delivery_codigo_pago: o.delivery_codigo_pago ?? '', delivery_voucher: o.delivery_voucher_url ?? '',
      llegada_at: o.llegada_at ?? null, recibido_comensal_at: o.recibido_comensal_at ?? null,
      foto_entrega: o.foto_entrega_url ?? '', foto_entrega_at: o.foto_entrega_at ?? null,
    }
    return this.delay(r)
  }
  async repartidorRecogi(orderId: string, u: Ubicacion) {
    const yo = this.repartidorYo()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.repartidor_id !== yo.id) throw new Error('NO_ES_TU_PEDIDO')
    if (o.status !== 'listo') throw new Error('TRANSICION_NO_PERMITIDA')
    const now = new Date().toISOString()
    o.status = 'en_camino'; o.hora_recojo = now; o.ubicacion_recojo = this.ubic(u)
    o.history.push({ status: 'en_camino', at: now, reason: `Recogido por ${yo.full_name}` })
    if (!o.aviso_salida_at) {
      o.aviso_salida_at = now
      this.notify(o.comensal_id, `🛵 ¡Tu pedido ya salió! · ${o.code}`, `${yo.full_name} (${yo.aliado === 'nodo' ? 'Nodo Delivery' : 'DeliBoy'}) ya recogió tu pedido de ${o.mamita_name}. Llega dentro de su horario de entrega.`, o.id, 'estado_en_camino')
      this.notify(o.mamita_id, '🛵 El repartidor recogió el pedido', `${yo.full_name} ya va en camino con el pedido ${o.code}.`, o.id, 'repartidor_recogio')
    }
    this.save()
    await this.delay(null)
  }
  async repartidorEntregue(orderId: string, u: Ubicacion) {
    const yo = this.repartidorYo()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.repartidor_id !== yo.id) throw new Error('NO_ES_TU_PEDIDO')
    if (o.status === 'entregado') { o.ubicacion_entrega = o.ubicacion_entrega ?? this.ubic(u); this.save(); await this.delay(null); return } // v7.2: el comensal ya confirmó
    if (o.status !== 'en_camino' || !o.hora_recojo) throw new Error('PRIMERO_RECOGI')
    const now = new Date().toISOString()
    o.status = 'entregado'; o.hora_entrega = now; o.ubicacion_entrega = this.ubic(u); o.llegada_at = o.llegada_at ?? now
    o.history.push({ status: 'entregado', at: now, reason: `Entregado por ${yo.full_name}` })
    o.comision = comisionDe(o.subtotal, this.db.config.comision_pct)
    this.abonarMonedasPedido(o)
    this.notify(o.comensal_id, `🎉 ¡Pedido entregado! · ${o.code}`, `${yo.full_name} marcó tu pedido como entregado. ¡Buen provecho! Cuéntanos qué tal estuvo: califica a ${o.mamita_name}.`, o.id, 'estado_entregado')
    this.notify(o.mamita_id, `✅ El repartidor entregó el pedido · ${o.code}`, `${yo.full_name} entregó el pedido ${o.code}. Confírmalo tocando «Pedido entregado».`, o.id, 'repartidor_entrego')
    this.save()
    await this.delay(null)
  }
  async repartidorReportar(orderId: string, motivo: MotivoReporte, nota: string) {
    const yo = this.repartidorYo()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.repartidor_id !== yo.id) throw new Error('NO_ES_TU_PEDIDO')
    if (!['no_responde', 'direccion_incorrecta', 'no_esta_listo', 'otro'].includes(motivo)) throw new Error('MOTIVO_INVALIDO')
    const lista = (this.db.reportesReparto = this.db.reportesReparto ?? [])
    lista.unshift({ id: (lista[0]?.id ?? 0) + 1, order_id: o.id, repartidor_id: yo.id, motivo, nota: nota.trim().slice(0, 300), resuelto: false, created_at: new Date().toISOString() })
    const txt = { no_responde: 'el comensal no responde', direccion_incorrecta: 'la dirección es incorrecta', no_esta_listo: 'el pedido no está listo', otro: 'otro problema' }[motivo]
    for (const a of this.db.users.filter((x) => x.profile.role === 'admin')) this.notify(a.profile.id, `⚠️ Problema en un delivery · ${o.code}`, `${yo.full_name}: ${txt}${nota.trim() ? ' · ' + nota.trim().slice(0, 120) : ''}`, o.id, 'reporte_reparto')
    this.save()
    await this.delay(null)
  }
  async repartidorPagos(dias: number) {
    const yo = this.repartidorYo()
    const desde = Date.now() - Math.max(1, Math.min(dias, 90)) * 86400_000
    const out: PagoRecibido[] = this.db.orders
      .filter((o) => o.repartidor_id === yo.id && o.delivery_pagado_at && Date.parse(o.delivery_pagado_at) >= desde)
      .sort((a, b) => (b.delivery_pagado_at ?? '').localeCompare(a.delivery_pagado_at ?? ''))
      .map((o) => ({ id: o.id, code: o.code, comensal: o.receiver_name?.trim() || 'Comensal', monto: o.tarifa_delivery ?? o.delivery_cost ?? 0, codigo: o.delivery_codigo_pago ?? '', pagado_at: o.delivery_pagado_at!, voucher: o.delivery_voucher_url ?? '', status: o.status, zona: o.delivery_zona ?? '' }))
    return this.delay(out)
  }
  async repartidorHistorial(dias: number) {
    const yo = this.repartidorYo()
    const desde = Date.now() - Math.max(1, Math.min(dias, 60)) * 86400_000
    const out: EntregaHist[] = this.db.orders
      .filter((o) => o.repartidor_id === yo.id && o.status === 'entregado' && o.hora_entrega && Date.parse(o.hora_entrega) >= desde)
      .sort((a, b) => (b.hora_entrega ?? '').localeCompare(a.hora_entrega ?? ''))
      .map((o) => ({ id: o.id, code: o.code, mamita: this.seudonimo(o.mamita_name), zona_comensal: o.delivery_zona ?? '', hora_recojo: o.hora_recojo ?? null, hora_entrega: o.hora_entrega ?? null, tarifa: o.tarifa_delivery ?? o.delivery_cost, tramo: o.tramo ?? null, a_tiempo: this.aTiempo(o.hora_entrega), pagado: !!o.delivery_pagado_at, comensal_confirmo: !!o.recibido_comensal_at, mamita_confirmo: !!o.entrega_mamita_at }))
    return this.delay(out)
  }
  async repartidorResumen() {
    const yo = this.repartidorYo()
    const es = this.db.orders.filter((o) => o.repartidor_id === yo.id && o.status === 'entregado')
    const at = es.filter((o) => this.aTiempo(o.hora_entrega)).length
    const r: ResumenRepartidor = { entregas: es.length, total_tarifas: Math.round(es.reduce((a, o) => a + (o.tarifa_delivery ?? o.delivery_cost), 0) * 100) / 100, a_tiempo: at, puntualidad: es.length ? Math.round((100 * at) / es.length) : null }
    return this.delay(r)
  }
  async adminRepartidores() {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    const reps: RepartidorAdmin[] = this.db.users.filter((u) => u.profile.role === 'repartidor').map(({ profile: p }) => {
      const es = this.db.orders.filter((o) => o.repartidor_id === p.id && o.status === 'entregado')
      return {
        id: p.id, full_name: p.full_name, phone: p.phone, aliado: p.aliado ?? '', placa: p.placa ?? '', estado_cuenta: p.estado_cuenta ?? 'activa', created_at: '',
        entregas: es.length, a_tiempo: es.filter((o) => this.aTiempo(o.hora_entrega)).length, tarifas: es.reduce((a, o) => a + (o.tarifa_delivery ?? o.delivery_cost), 0),
        activo: this.db.orders.find((o) => o.repartidor_id === p.id && ['listo', 'en_camino'].includes(o.status))?.code ?? null,
      }
    })
    const ent = this.db.orders.filter((o) => o.status === 'entregado' && o.hora_entrega)
    const r: AdminRepartidores = {
      repartidores: reps,
      reportes: (this.db.reportesReparto ?? []).map((x) => ({ id: x.id, code: this.db.orders.find((o) => o.id === x.order_id)?.code ?? '', motivo: x.motivo, nota: x.nota, resuelto: x.resuelto, repartidor: this.db.users.find((u) => u.profile.id === x.repartidor_id)?.profile.full_name ?? '', created_at: x.created_at })),
      entregas_aliados: ent.length, entregas_a_tiempo: ent.filter((o) => this.aTiempo(o.hora_entrega)).length,
      fotos_entrega: this.db.orders.filter((o) => o.foto_entrega_url && o.foto_entrega_at).sort((a, b) => (b.foto_entrega_at ?? '').localeCompare(a.foto_entrega_at ?? '')).map((o) => ({
        id: o.id, code: o.code, foto: o.foto_entrega_url!, foto_at: o.foto_entrega_at!, hora_entrega: o.hora_entrega ?? null, repartidor: o.repartidor_nombre ?? '', aliado: o.delivery_aliado ?? '',
        mamita: o.mamita_name, comensal: o.comensal_name, direccion: o.delivery_address, recibido_comensal_at: o.recibido_comensal_at ?? null, entrega_mamita_at: o.entrega_mamita_at ?? null,
      })),
    }
    return this.delay(r)
  }
  async adminRepartidorEstado(id: string, estado: 'activa' | 'suspendida', nota = '') {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    const u = this.db.users.find((x) => x.profile.id === id && x.profile.role === 'repartidor')
    if (!u) throw new Error('CUENTA_NO_EXISTE')
    if (estado === 'suspendida' && nota.trim().length < 5) throw new Error('FALTA_MOTIVO')
    const antes = u.profile.estado_cuenta
    u.profile.estado_cuenta = estado; u.profile.revision_nota = estado === 'activa' ? '' : nota.trim()
    this.logAdmin(estado === 'activa' ? 'aprobar_repartidor' : 'suspender_cuenta', `${u.profile.full_name} (repartidor)`, { antes, ahora: estado, nota })
    this.notify(id, estado === 'activa' ? '🛵 ¡Tu cuenta de repartidor está activa!' : 'Tu cuenta fue suspendida', estado === 'activa' ? 'Ya puedes tomar pedidos listos para recoger.' : nota, null, 'cuenta_' + estado)
    this.save()
    await this.delay(null)
  }
  async adminReporteResuelto(id: number) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    const r = (this.db.reportesReparto ?? []).find((x) => x.id === id)
    if (r) { r.resuelto = true; this.save() }
    await this.delay(null)
  }
  async preguntarOllita(pregunta: string) {
    return this.delay({ ...responderLocal(pregunta), fuente: 'local' as const }, 500)
  }
  async submitVoucher(orderId: string, ref: string, codigo = '') {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId && x.comensal_id === me.id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    this.expire()
    if (o.status === 'expirado') { this.save(); throw new Error('RESERVA_VENCIDA') }
    if (o.status !== 'reservado' || !['yape_manual', 'plin_manual'].includes(o.payment_method)) throw new Error('ESTADO_INVALIDO')
    if (!this.abierto()) throw new Error('PEDIDOS_CERRADOS')
    if (!ref) throw new Error('FALTA_CONSTANCIA')
    const cod = codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (cod.length < 3 || cod.length > 20) throw new Error('FALTA_CODIGO_PAGO')
    o.voucher_url = ref; o.codigo_pago = cod; o.status = 'enviado'; o.reserved_until = null
    o.history.push({ status: 'enviado', at: new Date().toISOString() })
    this.notify(o.mamita_id, '¡Nuevo pedido!', `${o.comensal_name} pagó a MAMAYS (Yape/Plin) S/ ${o.total.toFixed(2)} (${o.code}). Código de operación: ${cod}. Revisa la constancia.`, o.id)
    this.save()
  }
  async listMyOrders() {
    const me = this.me(); this.expire(); this.save()
    return this.delay(this.db.orders.filter((o) => (me.role === 'mamita' ? o.mamita_id : o.comensal_id) === me.id && !(me.role === 'comensal' && o.oculto_comensal)).sort((a, b) => b.created_at.localeCompare(a.created_at)))
  }
  // ---------- v5.0 · Delivery por distancia (en el demo: línea recta × 1,35, igual que el servidor sin ruta) ----------
  private tarifas(): TramoTarifa[] { return this.db.config.tarifa_delivery ?? TARIFA_DEMO }
  private costoKm(km: number) { return [...this.tarifas()].sort((a, b) => a.hasta_km - b.hasta_km).find((t) => km <= t.hasta_km)?.costo ?? null }
  async cotizarDelivery(input: { mamita_ids: string[]; lat?: number | null; lng?: number | null; direccion?: string; zona?: string }) {
    const me = this.me()
    let lat = input.lat ?? null, lng = input.lng ?? null, fuente = 'gps'
    if (lat == null || lng == null) {
      if (!input.direccion || input.direccion.trim().length < 5) return this.delay(null, 50)
      // «geocodificación» del demo: centro de la zona + un corrimiento fijo según el texto de la dirección
      const [zl, zg] = ZONA_COORDS[input.zona || me.zone] ?? ZONA_COORDS['Puno Centro']
      const h = [...input.direccion].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 1000, 7)
      lat = zl + ((h % 40) - 20) / 2000; lng = zg + (((h / 40) | 0) % 40 - 20) / 2000; fuente = 'osm'
    }
    this.db.cotizaciones = (this.db.cotizaciones ?? []).filter((c) => Date.now() - c.at < 30 * 60_000)
    const cotizaciones = input.mamita_ids.map((id) => {
      const m = this.db.users.find((u) => u.profile.id === id)?.profile
      if (!m || m.lat == null || m.lng == null) return { mamita_id: id, cotizacion_id: null, km: null, costo: null, fuera_de_zona: false, fuente: null }
      const km = Math.round(haversineKm({ lat: m.lat, lng: m.lng }, { lat: lat!, lng: lng! }) * 1.35 * 10) / 10
      const costo = this.costoKm(km)
      const q = { id: uid(), mamita_id: id, comensal_id: me.id, lat: lat!, lng: lng!, at: Date.now(), cotizacion_id: '', km, costo, fuera_de_zona: costo == null, fuente: 'osrm' as const }
      q.cotizacion_id = q.id
      this.db.cotizaciones!.push(q)
      return { mamita_id: id, cotizacion_id: q.id, km, costo, fuera_de_zona: costo == null, fuente: q.fuente }
    })
    this.save()
    return this.delay({ lat: lat!, lng: lng!, fuente_ubicacion: fuente, cotizaciones }, 250)
  }
  async tarifaDelivery() { return this.delay(this.tarifas(), 30) }
  async adminSetTarifaDelivery(tabla: TramoTarifa[]) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (!tabla.length || tabla.length > 10 || tabla.some((t, i) => !(t.hasta_km > (i ? tabla[i - 1].hasta_km : 0) && t.hasta_km <= 50 && t.costo >= 0 && t.costo <= 50))) throw new Error('TARIFA_INVALIDA')
    this.logAdmin('config', 'Configuración de MAMAYS', { tarifa_delivery: { antes: this.db.config.tarifa_delivery ?? TARIFA_DEMO, ahora: tabla } })
    this.db.config.tarifa_delivery = tabla; this.save()
    return this.delay(undefined, 80)
  }
  // ---------- v5.0 · Pedidos para eventos (mismas reglas que el servidor) ----------
  async crearEvento(e: NuevoEvento) {
    const me = this.me()
    if (me.role !== 'comensal') throw new Error('SOLO_COMENSALES')
    const m = this.db.users.find((u) => u.profile.id === e.mamita_id && u.profile.role === 'mamita')?.profile
    if (!m) throw new Error('MAMITA_NO_EXISTE')
    if (m.estado_cuenta !== 'activa') throw new Error('MAMITA_NO_DISPONIBLE')
    if (me.estado_cuenta === 'suspendida') throw new Error('CUENTA_SUSPENDIDA')
    const hoy = limaDate(new Date())
    const dias = (Date.parse(e.fecha) - Date.parse(hoy)) / 86_400_000
    if (!(dias >= 1 && dias <= 90)) throw new Error('FECHA_EVENTO_INVALIDA')
    if (!e.menu.length) throw new Error('EVENTO_SIN_MENU')
    if (!(e.personas >= 5 && e.personas <= 200)) throw new Error('PERSONAS_INVALIDAS')
    if (!/^9\d{8}$/.test(e.telefono.replace(/\D/g, ''))) throw new Error('Celular de 9 dígitos que empiece en 9.')
    if (e.direccion.trim().length < 5) throw new Error('FALTA_DIRECCION')
    let sub = 0, n = 0
    const menu = e.menu.map((it) => {
      const d = this.db.dishes.find((x) => x.id === it.dish_id)
      if (!d || d.mamita_id !== m.id) throw new Error('PLATOS_DE_OTRA_MAMITA')
      if (!(it.qty >= 1 && it.qty <= 300)) throw new Error('CANTIDAD_INVALIDA')
      sub += d.price * it.qty; n += it.qty
      return { dish_id: d.id, name: d.name, unit_price: d.price, qty: it.qty, photo: d.photos[0] ?? '' }
    })
    if (n < e.personas) throw new Error('PLATOS_INSUFICIENTES')
    let deliv = 0, km: number | null = null
    if (e.lat != null && e.lng != null && m.lat != null && m.lng != null) {
      const q = (this.db.cotizaciones ?? []).find((c) => c.id === e.cotizacion && c.comensal_id === me.id && c.mamita_id === m.id)
      km = q ? q.km : Math.round(haversineKm({ lat: m.lat, lng: m.lng }, { lat: e.lat, lng: e.lng }) * 1.35 * 10) / 10
      const c = q ? q.costo : this.costoKm(km!)
      if (c == null) throw new Error('FUERA_DE_ZONA')
      deliv = c
    }
    const ev: Evento = {
      id: uid(), code: 'EVT-' + Math.random().toString(36).slice(2, 8).toUpperCase(), comensal_id: me.id, comensal_name: me.full_name, mamita_id: m.id, mamita_name: m.full_name,
      tipo: e.tipo, tipo_otro: e.tipo_otro ?? '', personas: e.personas, servicio: e.servicio, menu, fecha: e.fecha, hora: e.hora, zona: e.zona, direccion: e.direccion.trim(),
      telefono: e.telefono.replace(/\D/g, ''), notas: e.notas, lat: e.lat ?? null, lng: e.lng ?? null, km, subtotal: sub, delivery_cost: deliv,
      comision: comisionDe(sub, this.db.config.comision_pct), total: sub + deliv, status: 'solicitado', motivo: '', payment_method: '', voucher_url: '', paid_at: null, created_at: new Date().toISOString(),
    }
    this.db.eventos = [ev, ...(this.db.eventos ?? [])]
    this.notify(m.id, '🎉 ¡Te piden para un evento!', `${me.full_name} quiere ${n} platitos para el ${e.fecha.slice(8, 10)}/${e.fecha.slice(5, 7)}. Revísalo y acepta si puedes.`, null, 'evento')
    this.save(); this.avisarCambio()
    return this.delay(ev.id, 250)
  }
  async misEventos() {
    const me = this.me()
    return this.delay((this.db.eventos ?? []).filter((e) => e.comensal_id === me.id || e.mamita_id === me.id || me.role === 'admin'), 60)
  }
  async eventoEstado(id: string, status: EstadoEvento, extra: { motivo?: string; payment_method?: 'yape_manual' | 'plin_manual'; voucher?: string; codigo?: string } = {}) {
    const me = this.me()
    const e = (this.db.eventos ?? []).find((x) => x.id === id)
    if (!e) throw new Error('EVENTO_NO_EXISTE')
    let ok = false
    if (e.mamita_id === me.id) ok = (e.status === 'solicitado' && ['aceptado', 'rechazado'].includes(status)) || (['aceptado', 'pago_enviado'].includes(e.status) && status === 'pagado') || (e.status === 'pagado' && status === 'realizado')
    else if (e.comensal_id === me.id) ok = (['solicitado', 'aceptado'].includes(e.status) && status === 'cancelado') || (e.status === 'aceptado' && status === 'pago_enviado')
    if (!ok) throw new Error('TRANSICION_NO_PERMITIDA')
    if (status === 'pago_enviado') {
      if (!extra.payment_method || !extra.voucher || extra.voucher.length < 5) throw new Error('FALTA_CONSTANCIA')
      if (extra.payment_method !== 'plin_manual') throw new Error('PAGO_SOLO_PLIN_MAMAYS')
      const cod = (extra.codigo ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      if (cod.length < 3 || cod.length > 20) throw new Error('FALTA_CODIGO_PAGO')
      e.payment_method = extra.payment_method; e.voucher_url = extra.voucher; e.codigo_pago = cod
    }
    if (status === 'rechazado' || status === 'cancelado') e.motivo = (extra.motivo ?? '').slice(0, 200)
    if (status === 'pagado') e.paid_at = new Date().toISOString()
    e.status = status
    const msg: Partial<Record<EstadoEvento, string>> = {
      aceptado: `¡${e.mamita_name} aceptó tu evento! Ya puedes pagar el total: S/ ${e.total.toFixed(2)}.`, rechazado: `${e.mamita_name} no podrá atender tu evento esta vez. ${e.motivo}`,
      pagado: 'La mamita confirmó tu pago. ¡Tu evento está asegurado! 🎉', realizado: '¡Gracias por celebrar con MAMAYS! ❤️',
    }
    if (status === 'cancelado' || status === 'pago_enviado') this.notify(e.mamita_id, status === 'cancelado' ? 'Evento cancelado' : '💸 Te enviaron el pago de un evento', `${e.comensal_name} ${status === 'cancelado' ? 'canceló el evento' : 'envió la constancia del evento'} ${e.code}.`, null, 'evento')
    else if (msg[status]) this.notify(e.comensal_id, `🎉 Tu evento ${e.code}`, msg[status]!, null, 'evento')
    this.save(); this.avisarCambio()
    return this.delay(undefined, 120)
  }
  async ocultarPedido(id: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === id && x.comensal_id === me.id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    if (!['entregado', 'cancelado', 'rechazado', 'expirado'].includes(o.status)) throw new Error('PEDIDO_EN_CURSO')
    o.oculto_comensal = true; this.save()
    return this.delay(undefined, 80)
  }
  async getOrder(id: string) {
    const me = this.me(); this.expire()
    const o = this.db.orders.find((x) => x.id === id && (x.comensal_id === me.id || x.mamita_id === me.id))
    return this.delay(o ?? null)
  }
  async setOrderStatus(id: string, status: OrderStatus, reason = '') {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    let ok = false
    if (o.mamita_id === me.id) {
      ok = (o.status === 'enviado' && ['aceptado', 'rechazado'].includes(status))
        || (o.status === 'aceptado' && ['preparando', 'rechazado'].includes(status))
        || (o.status === 'preparando' && (status === 'listo' || (o.mode === 'delivery' && status === 'en_camino')))
        || (o.status === 'listo' && status === (o.mode === 'delivery' ? 'en_camino' : 'entregado'))
        || (o.status === 'en_camino' && status === 'entregado')
    } else if (o.comensal_id === me.id) {
      ok = ['reservado', 'enviado', 'aceptado'].includes(o.status) && status === 'cancelado'
    }
    if (!ok) throw new Error('TRANSICION_NO_PERMITIDA')
    // v7.0: si un repartidor aliado tomó el pedido, solo él marca «En camino» y «Entregado»
    if (o.repartidor_id && ['en_camino', 'entregado'].includes(status) && me.id !== o.repartidor_id) throw new Error('LO_LLEVA_EL_REPARTIDOR')
    const prev = o.status
    o.status = status
    // v7.0: un solo estado para los 3 roles; se guardan hora_listo y hora_entrega
    if (status === 'listo') o.hora_listo = o.hora_listo ?? new Date().toISOString()
    if (status === 'entregado') o.hora_entrega = o.hora_entrega ?? new Date().toISOString()
    // al confirmarse (aceptado) un delivery de aliado: «Pedido con delivery en camino a prepararse»
    if (status === 'aceptado' && o.mode === 'delivery' && o.delivery_aliado) {
      for (const r of this.db.users.filter((u) => u.profile.role === 'repartidor' && u.profile.estado_cuenta === 'activa' && u.profile.aliado === o.delivery_aliado))
        this.notify(r.profile.id, '🍳 Pedido con delivery en camino a prepararse', `${o.code} · ${this.seudonimo(o.mamita_name)} · aún no se puede recoger`, o.id, 'pedido_preparandose')
    }
    // pedido de aliado «Listo para recoger» → aviso a los repartidores activos de ese aliado
    if (status === 'listo' && o.mode === 'delivery' && o.delivery_aliado && !o.repartidor_id) {
      for (const r of this.db.users.filter((u) => u.profile.role === 'repartidor' && u.profile.estado_cuenta === 'activa' && u.profile.aliado === o.delivery_aliado))
        this.notify(r.profile.id, '📦 Pedido listo para recoger', `${o.code} · ${this.seudonimo(o.mamita_name)} · tarifa S/ ${(o.tarifa_delivery ?? o.delivery_cost).toFixed(2)}`, o.id, 'pedido_listo')
    }
    if (status === 'aceptado' && (o.mode === 'recojo' || o.mode === 'en_casa')) {
      const mp = this.db.users.find((u) => u.profile.id === o.mamita_id)?.profile
      o.pickup_address = mp?.address ?? ''
      o.pickup_lat = mp?.home_lat ?? mp?.lat ?? null; o.pickup_lng = mp?.home_lng ?? mp?.lng ?? null
    }
    o.history.push({ status, at: new Date().toISOString() })
    this.log(me.id, `pedido_${status}`, o.id, { codigo: o.code, antes: prev, total: o.total })
    const msg: Partial<Record<OrderStatus, string>> = {
      aceptado: '¡La mamita aceptó tu pedido! Ya verificó tu pago.',
      preparando: 'Tu almuerzo se está preparando con mucho cariño.',
      listo: o.mode === 'en_casa' ? `¡Listo, te esperamos! ${o.mamita_name} ya tiene tu mesa servida. Toca «Cómo llegar» para ir a su casa.` : o.mode === 'delivery' ? (o.delivery_aliado ? 'Tu pedido está listo, esperando repartidor 🛵. Te avisamos cuando lo recoja.' : 'Tu pedido está listo y en un ratito sale hacia tu dirección 🛵') : 'Tu pedido está listo para recojo.',
      en_camino: (() => {
        const ds = o.items.map((i) => this.db.dishes.find((x) => x.id === i.dish_id)).filter(Boolean) as Dish[]
        const desde = ds.map((x) => x.available_from).filter(Boolean).sort()[0]
        const hasta = ds.map((x) => x.available_to).filter(Boolean).sort().at(-1)
        return `Tu pedido de ${o.mamita_name} ya salió. Llega dentro de su horario de entrega${desde && hasta ? ` (${horarioTexto(desde, hasta)})` : ''}.`
      })(),
      entregado: '¡Buen provecho! Cuéntanos qué tal estuvo.',
      rechazado: `La mamita no pudo aceptar tu pedido. ${reason}`.trim(),
    }
    // “Ya salió”: una sola vez por pedido; queda guardado en el pedido
    if (status === 'en_camino') {
      if (o.aviso_salida_at) delete msg.en_camino
      o.aviso_salida_at = o.aviso_salida_at ?? new Date().toISOString()
    }
    if (status === 'cancelado' || status === 'rechazado') this.devolverCupon(o)
    if (status === 'entregado') { o.comision = comisionDe(o.subtotal, this.db.config.comision_pct); this.abonarMonedasPedido(o) }
    if (status === 'cancelado') {
      if (prev === 'enviado' || prev === 'aceptado') this.notify(o.mamita_id, 'Pedido cancelado', `${o.comensal_name} canceló el pedido ${o.code}.${prev === 'aceptado' ? ' Aún no lo empezabas a cocinar. Si ya te pagó, devuélvele el pago, por favor.' : ''}`, o.id)
    } else if (msg[status]) {
      const titulo: Partial<Record<OrderStatus, string>> = {
        aceptado: '✅ ¡Pedido aceptado!', preparando: '🍲 ¡Tu almuerzo se está cocinando!',
        listo: o.mode === 'en_casa' ? '🍽️ ¡Listo, te esperamos!' : '🔔 ¡Tu pedido está listo!',
        en_camino: '🛵 ¡Tu pedido ya salió!', entregado: '🎉 ¡Pedido entregado!', rechazado: '😔 Pedido no aceptado',
      }
      this.notify(o.comensal_id, `${titulo[status] ?? ''} · ${o.code}`, msg[status]!, o.id, `estado_${status}`)
    }
    this.save()
  }
  async submitReviews(id: string, input: ReviewsInput) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === id && x.comensal_id === me.id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    if (o.status !== 'entregado') throw new Error('AUN_NO_ENTREGADO')
    if (o.rating) throw new Error('YA_VALORADO')
    const ok = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5
    if (!ok(input.mamita.rating) || input.dishes.some((d) => !ok(d.rating))) throw new Error('VALORACION_INVALIDA')
    if (input.dishes.some((d) => !o.items.some((i) => i.dish_id === d.dish_id))) throw new Error('PLATO_NO_ESTA_EN_EL_PEDIDO')
    const now = new Date().toISOString()
    const base = { mamita_id: o.mamita_id, order_id: o.id, author_id: me.id, author_name: me.full_name, verified: true, reply: '', replied_at: null, created_at: now, moderacion: 'pendiente' as const }
    this.db.reviews.unshift({ ...base, id: uid(), kind: 'mamita', dish_id: null, rating: input.mamita.rating, body: input.mamita.body.slice(0, 500) },
      ...input.dishes.map((d) => ({ ...base, id: uid(), kind: 'dish' as const, dish_id: d.dish_id, rating: d.rating, body: d.body.slice(0, 500) })))
    o.rating = input.mamita.rating; o.review = input.mamita.body.slice(0, 400)
    // v7.1: queda PENDIENTE DE APROBACIÓN; a la mamita se le avisa cuando la administradora la aprueba
    const cuerpo = input.mamita.body.trim()
    for (const a of this.db.users.filter((u) => u.profile.role === 'admin')) this.notify(a.profile.id, `🍲 Nueva calificación por aprobar · ${o.code}`,
      `${o.comensal_name} calificó con ${o.rating} ${o.rating === 1 ? 'ollita' : 'ollitas'} a ${o.mamita_name}${cuerpo ? `: «${cuerpo.slice(0, 80)}»` : '.'}`, o.id, 'resena_pendiente')
    this.log(me.id, 'calificacion_mamita', o.mamita_id, { valor: input.mamita.rating, pedido: o.id })
    for (const d of input.dishes) this.log(me.id, 'calificacion_dish', d.dish_id, { valor: d.rating, pedido: o.id })
    this.abonar(me.id, 5, 'resena', `Calificaste el pedido ${o.code}`, o.id)
    if (o.rating === 5) this.abonar(o.mamita_id, 10, 'cinco_estrellas', `5 ollitas en el pedido ${o.code}`, o.id)
    this.save()
  }
  async listReviews(f: { dishId?: string; mamitaId?: string }) {
    let yo: Profile | null = null; try { yo = this.me() } catch { /* visitante */ }
    const r = this.db.reviews.filter((x) => (f.dishId ? x.dish_id === f.dishId : true) && (f.mamitaId ? x.mamita_id === f.mamitaId : true)
      && ((!x.oculta && aprobada(x)) || x.author_id === yo?.id || yo?.role === 'admin'))
    return this.delay([...r].sort((a, b) => b.created_at.localeCompare(a.created_at)), 60)
  }
  async addComment(dishId: string, body: string) {
    const me = this.me()
    if (me.role !== 'comensal') throw new Error('SOLO_COMENSALES')
    if (me.estado_cuenta === 'suspendida') throw new Error('CUENTA_SUSPENDIDA')
    const d = this.db.dishes.find((x) => x.id === dishId)
    if (!d) throw new Error('PLATO_NO_EXISTE')
    if (body.trim().length < 2) throw new Error('COMENTARIO_VACIO')
    const hoy = this.db.reviews.filter((r) => r.author_id === me.id && r.kind === 'comment' && Date.now() - new Date(r.created_at).getTime() < 86400000)
    if (hoy.length >= 10) throw new Error('DEMASIADOS_COMENTARIOS')
    const verified = this.db.orders.some((o) => o.comensal_id === me.id && o.status === 'entregado' && o.items.some((i) => i.dish_id === dishId))
    this.db.reviews.unshift({ id: uid(), kind: 'comment', dish_id: dishId, mamita_id: d.mamita_id, order_id: null, author_id: me.id,
      author_name: me.full_name, rating: null, body: body.trim().slice(0, 500), verified, reply: '', replied_at: null, created_at: new Date().toISOString(), moderacion: 'pendiente' })
    for (const a of this.db.users.filter((u) => u.profile.role === 'admin')) this.notify(a.profile.id, '💬 Nuevo comentario por aprobar', `${me.full_name} en ${d.name}: «${body.trim().slice(0, 80)}»`, null, 'resena_pendiente')
    this.log(me.id, 'comentario', dishId)
    this.save()
  }
  async deleteComment(id: string) {
    const me = this.me()
    this.db.reviews = this.db.reviews.filter((r) => !(r.id === id && r.author_id === me.id && r.kind === 'comment'))
    this.save()
  }
  async replyReview(id: string, reply: string) {
    const me = this.me()
    const r = this.db.reviews.find((x) => x.id === id && x.mamita_id === me.id)
    if (!r) throw new Error('RESENA_NO_EXISTE')
    r.reply = reply.trim().slice(0, 500); r.replied_at = new Date().toISOString()
    if (r.reply) this.notify(r.author_id, 'La mamita respondió tu comentario', r.reply.slice(0, 120), r.order_id)
    this.save()
  }

  // ---------- Pagos en línea (SIMULADOS en modo demo: no se cobra nada) ----------
  private grupo(o: Order) { return o.group_id ? this.db.orders.filter((x) => x.group_id === o.group_id) : [o] }
  private markPaid(lead: Order, paymentId: string) { for (const o of this.grupo(lead)) this.markPaidOne(o, paymentId) }
  private markPaidOne(o: Order, paymentId: string) {
    if (o.paid_at) return
    const now = new Date().toISOString()
    o.status = 'enviado'; o.paid_at = now; o.reserved_until = null
    o.payment_id = paymentId; o.payment_detail = 'accredited'
    o.history.push({ status: 'enviado', at: now })
    this.notify(o.mamita_id, '¡Nuevo pedido pagado!',
      `${o.comensal_name} pagó S/ ${o.total.toFixed(2)} con ${o.payment_method === 'yape' ? 'Yape' : 'tarjeta'} (${o.code}).`, o.id)
    this.save()
  }
  private payableOrder(orderId: string): Order | PayResult {
    const me = this.me()
    this.expire()
    const o = this.db.orders.find((x) => x.id === orderId && x.comensal_id === me.id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    const g = this.grupo(o)
    if (g.some((x) => x.status === 'expirado')) return { status: 'rejected', message: 'Pasaron los 15 minutos de reserva. Vuelve a hacer tu pedido.' }
    if (g.some((x) => x.status !== 'reservado')) return { status: 'rejected', message: 'Este pedido ya no está esperando pago.' }
    return o
  }
  async payOnline(orderId: string, input: PayInput): Promise<PayResult> {
    const o = this.payableOrder(orderId)
    if ('status' in o && !('code' in o)) return o as PayResult
    const order = o as Order
    if (!this.abierto()) return { status: 'rejected', message: `Pedidos cerrados: el horario de pedidos cerró a las ${this.db.config.hora_cierre} a. m. Vuelve mañana antes de esa hora.` }
    await sleep(1100)
    if (order.payment_method === 'yape') {
      const phone = (input.phone ?? '').replace(/\D/g, '')
      const otp = input.otp ?? ''
      if (!/^\d{9}$/.test(phone)) return { status: 'rejected', message: 'Ingresa tu celular Yape de 9 dígitos.' }
      if (!/^\d{6}$/.test(otp)) return { status: 'rejected', message: 'El código de aprobación tiene 6 dígitos.' }
      // Mismos números de prueba que publica Mercado Pago para Yape
      const PRUEBA: Record<string, string> = {
        '111111112': 'cc_rejected_call_for_authorize', '111111113': 'cc_amount_rate_limit_exceeded',
        '111111114': 'cc_unsupported_unsupported', '111111115': 'cc_rejected_card_type_not_allowed',
        '111111116': 'cc_rejected_max_attempts', '111111117': 'cc_rejected_bad_filled_security_code', '111111118': 'cc_rejected_form_error',
      }
      if (PRUEBA[phone]) return { status: 'rejected', message: MOTIVOS_PAGO[PRUEBA[phone]] }
      if (otp === '000000') return { status: 'rejected', message: MOTIVOS_PAGO.cc_rejected_bad_filled_security_code }
      this.markPaid(order, `DEMO-YAPE-${Date.now().toString().slice(-8)}`)
      return { status: 'approved' }
    }
    if (order.payment_method === 'tarjeta') {
      const c = input.card
      if (!c || !luhn(c.number)) return { status: 'rejected', message: 'El número de tarjeta no es válido.' }
      if (!expValida(c.exp)) return { status: 'rejected', message: 'La tarjeta está vencida o la fecha es incorrecta.' }
      if (!/^\d{3,4}$/.test(c.cvv)) return { status: 'rejected', message: 'El CVV debe tener 3 o 4 dígitos.' }
      const titular = c.name.trim().toUpperCase()
      if (titular.length < 2) return { status: 'rejected', message: 'Escribe el nombre como figura en la tarjeta.' }
      if (titular === 'OTHE') return { status: 'rejected', message: MOTIVOS_PAGO.cc_rejected_other_reason }
      if (titular === 'FUND') return { status: 'rejected', message: MOTIVOS_PAGO.cc_rejected_insufficient_amount }
      if (titular === 'SECU') return { status: 'rejected', message: MOTIVOS_PAGO.cc_rejected_bad_filled_security_code }
      // 3-D Secure: el "banco" envía un código de verificación
      const code = String(Math.floor(100000 + Math.random() * 900000))
      this.challenges.set(order.id, { code, tries: 0 })
      for (const x of this.grupo(order)) x.reserved_until = new Date(Math.max(Date.now() + 10 * 60000, new Date(x.reserved_until ?? 0).getTime())).toISOString()
      this.save()
      const me = this.me()
      return { status: 'challenge', demoCode: code, maskedPhone: `*** *** ${me.phone.slice(-3) || '000'}` }
    }
    throw new Error('PAGO_INVALIDO')
  }
  async confirmChallenge(orderId: string, code?: string): Promise<PayResult> {
    const o = this.payableOrder(orderId)
    if ('status' in o && !('code' in o)) return o as PayResult
    const ch = this.challenges.get(orderId)
    if (!ch) return { status: 'rejected', message: 'La verificación expiró. Intenta pagar de nuevo.' }
    await sleep(700)
    if ((code ?? '').trim() !== ch.code) {
      ch.tries++
      if (ch.tries >= 3) { this.challenges.delete(orderId); return { status: 'rejected', message: MOTIVOS_PAGO.cc_rejected_3ds_challenge } }
      throw new Error(`CODIGO_INCORRECTO:${3 - ch.tries}`)
    }
    this.challenges.delete(orderId)
    this.markPaid(o as Order, `DEMO-CARD-${Date.now().toString().slice(-8)}`)
    return { status: 'approved' }
  }

  // ---------- Cierre, constancia, tenedores, interacciones ----------
  async estadoPedidos() {
    // hora confiable: de internet si hay; si no, la más avanzada ya vista (atrasar el celular no sirve)
    await Promise.race([sincronizarReloj(), sleep(1500)])
    const c = this.db.config
    const t = ahoraConfiable()
    return this.delay({ ahora: new Date(t).toISOString(), abierto: this.abierto(), modo: c.cierre_modo, hora_cierre: c.hora_cierre,
      hora_peru: new Date(t - 5 * 3600_000).toISOString().slice(11, 19) }, 0)
  }
  async usarConstancia(orderId: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId && x.comensal_id === me.id)
    if (!o) throw new Error('PEDIDO_NO_EXISTE')
    if (o.status !== 'reservado' || !['yape', 'yape_manual'].includes(o.payment_method)) throw new Error('ESTADO_INVALIDO')
    for (const x of this.db.orders) if (x.status === 'reservado' && x.comensal_id === me.id && (x.id === o.id || (o.group_id && x.group_id === o.group_id))) x.payment_method = 'yape_manual'
    this.save()
  }
  // ---------- v4.0 · Chat comensal ↔ mamita y cumpleaños ----------
  async misConversaciones() {
    const me = this.me()
    const mias = this.db.mensajes.filter((m) => m.comensal_id === me.id || m.mamita_id === me.id)
    const por = new Map<string, Mensaje[]>()
    for (const m of mias) { const o = m.comensal_id === me.id ? m.mamita_id : m.comensal_id; por.set(o, [...(por.get(o) ?? []), m]) }
    const out: Conversacion[] = [...por.entries()].map(([otro, ms]) => {
      const u = this.db.users.find((x) => x.profile.id === otro)?.profile
      const ult = ms.reduce((a, b) => (a.created_at > b.created_at ? a : b))
      return { otro_id: otro, otro_nombre: u?.full_name ?? 'MAMAYS', otro_avatar: u?.avatar_url ?? '', ultimo: ult.body, ultimo_at: ult.created_at, sin_leer: ms.filter((m) => !m.leido && m.autor_id !== me.id).length }
    })
    return this.delay(out.sort((a, b) => b.ultimo_at.localeCompare(a.ultimo_at)), 60)
  }
  async listMensajes(comensalId: string, mamitaId: string) {
    const me = this.me()
    if (me.id !== comensalId && me.id !== mamitaId) return this.delay([] as Mensaje[])
    return this.delay(this.db.mensajes.filter((m) => m.comensal_id === comensalId && m.mamita_id === mamitaId).sort((a, b) => a.created_at.localeCompare(b.created_at)), 40)
  }
  async enviarMensaje(m: { comensal_id: string; mamita_id: string; body: string; dish_id?: string | null }) {
    const me = this.me()
    const body = m.body.trim()
    if (!body || body.length > 500) throw new Error('Escribe un mensaje (hasta 500 letras).')
    if (me.id !== m.comensal_id && me.id !== m.mamita_id) throw new Error('CHAT_INVALIDO')
    const rol = (id: string) => this.db.users.find((u) => u.profile.id === id)?.profile.role
    if (rol(m.comensal_id) !== 'comensal' || rol(m.mamita_id) !== 'mamita') throw new Error('CHAT_INVALIDO')
    const para = me.id === m.comensal_id ? m.mamita_id : m.comensal_id
    if (!this.db.mensajes.some((x) => x.autor_id === me.id && x.comensal_id === m.comensal_id && x.mamita_id === m.mamita_id && !x.leido)) {
      this.notify(para, `Nuevo mensaje de ${me.full_name}`, body.slice(0, 120), null, 'mensaje')
    }
    this.db.mensajes.push({ id: uid(), comensal_id: m.comensal_id, mamita_id: m.mamita_id, autor_id: me.id, dish_id: m.dish_id ?? null, body, leido: false, created_at: new Date().toISOString() })
    this.save(); this.avisarCambio()
    return this.delay(undefined, 60)
  }
  async marcarLeidos(otroId: string) {
    const me = this.me()
    let n = 0
    for (const m of this.db.mensajes) if (!m.leido && m.autor_id === otroId && (m.comensal_id === me.id || m.mamita_id === me.id)) { m.leido = true; n++ }
    if (n) this.save()
    return this.delay(undefined, 20)
  }
  suscribirMensajes(cb: () => void) { return this.suscribirCambios(cb) }
  async regaloCumpleanos() {
    const me = this.me()
    const hoy = limaDate(new Date())
    if (!me.birth_date || me.birth_date.slice(5, 10) !== hoy.slice(5, 10)) return this.delay(false, 20)
    const anio = hoy.slice(0, 4)
    if (!this.db.points.some((l) => l.user_id === me.id && l.reason === 'cumpleanos' && l.detail === anio)) {
      this.db.points.unshift({ id: uid(), user_id: me.id, delta: 20, reason: 'cumpleanos', detail: anio, order_id: null, created_at: new Date().toISOString() })
      this.notify(me.id, `¡Feliz cumpleaños, ${me.full_name.split(' ')[0]}! 🎂`, 'MAMAYS te regala 20 monedas para celebrar contigo ❤️', null, 'cumpleanos')
      this.save()
    }
    return this.delay(true, 20)
  }
  async avisarLlegada(orderId: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.mamita_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.mode !== 'delivery' || o.status !== 'en_camino' || !o.aviso_salida_at) throw new Error('AUN_NO_SALE')
    if (o.llegada_at) throw new Error('YA_AVISADO')
    o.llegada_at = new Date().toISOString()
    this.notify(o.comensal_id, `📍 ¡Tu pedido llegó! · ${o.code}`,
      `El almuerzo de ${o.mamita_name} ya está en tu dirección${o.delivery_address ? ` (${o.delivery_address})` : ''}. ¡Sal a recibirlo! 🍲`, o.id, 'llegada')
    this.log(me.id, 'pedido_llegada', o.id, { codigo: o.code })
    this.save()
  }
  async calificarComensal(orderId: string, rating: number, body = '') {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.mamita_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.status !== 'entregado') throw new Error('AUN_NO_ENTREGADO')
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('VALORACION_INVALIDA')
    if (this.db.comensalRatings.some((r) => r.order_id === orderId)) throw new Error('YA_VALORADO')
    this.db.comensalRatings.unshift({ id: uid(), order_id: o.id, mamita_id: me.id, comensal_id: o.comensal_id, rating, body: body.slice(0, 300), created_at: new Date().toISOString() })
    this.notify(o.comensal_id, `🍴 Te calificaron con ${rating} tenedores`, `${o.mamita_name} calificó tu pedido ${o.code}.`, o.id)
    this.log(me.id, 'calificacion_comensal', o.comensal_id, { tenedores: rating, pedido: o.id })
    this.save()
  }
  async reputacion(ids: string[]) {
    const me = this.me()
    const out: Record<string, Reputacion> = {}
    for (const id of ids) {
      if (me.role === 'comensal' && id !== me.id) continue
      const rs = this.db.comensalRatings.filter((r) => r.comensal_id === id)
      if (rs.length) out[id] = { promedio: Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10, total: rs.length }
    }
    return this.delay(out, 0)
  }
  async misCalificacionesAComensales() {
    const me = this.me()
    return this.delay(Object.fromEntries(this.db.comensalRatings.filter((r) => r.mamita_id === me.id).map((r) => [r.order_id, r.rating])), 0)
  }
  registrarInteraccion(tipo: InteraccionTipo, ref?: string, detalle: Record<string, unknown> = {}) {
    try { this.log(this.me().id, tipo, ref ?? null, detalle); this.save() } catch { /* sin sesión */ }
  }
  async adminSetCierre(modo: CierreModo, hora?: string) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (!['automatico', 'abierto', 'cerrado'].includes(modo)) throw new Error('MODO_INVALIDO')
    if (hora != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error('HORA_INVALIDA')
    this.logAdmin('config', 'Configuración de MAMAYS', { cierre_modo: { antes: this.db.config.cierre_modo, ahora: modo }, ...(hora ? { hora_cierre: { antes: this.db.config.hora_cierre, ahora: hora } } : {}) })
    this.db.config.cierre_modo = modo
    if (hora) this.db.config.hora_cierre = hora
    this.save()
    return this.estadoPedidos()
  }

  // ---------- Administrador ----------
  async adminDatos(desde: string, hasta: string): Promise<AdminDatos> {
    const me = this.me()
    if (me.role !== 'admin') throw new Error('SOLO_ADMIN')
    const pct = this.db.config.comision_pct
    const cat = new Map(this.db.dishes.map((d) => [d.id, d.category]))
    const perfiles = new Map(this.db.users.map((u) => [u.profile.id, u.profile]))
    const pedidos: AdminPedido[] = this.db.orders.filter((o) => o.created_at >= desde && o.created_at < hasta).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((o) => {
      const c = perfiles.get(o.comensal_id)
      return {
        id: o.id, code: o.code, created_at: o.created_at, status: o.status, mode: o.mode, payment_method: o.payment_method, subtotal: o.subtotal,
        delivery_cost: o.delivery_cost, discount: o.discount ?? 0, total: o.total, guests: o.guests, rating: o.rating, group_id: o.group_id,
        comision: o.status === 'entregado' ? o.comision ?? comisionDe(o.subtotal, this.db.config.comision_pct) : 0, delivery_pago_directo: !!o.delivery_pago_directo,
        comensal_id: o.comensal_id, comensal_name: o.comensal_name, mamita_id: o.mamita_id, mamita_name: o.mamita_name,
        comensal_zone: c?.zone ?? null, comensal_allergies: c?.allergies ?? [], comensal_desde: null,
        items: o.items.map((i) => ({ dish_id: i.dish_id, dish_name: i.dish_name, qty: i.qty, unit_price: i.unit_price, extras_total: i.extras_total ?? 0, category: cat.get(i.dish_id) ?? 'Otros' })),
      }
    })
    const n = (r: string) => this.db.users.filter((u) => u.profile.role === r).length
    const interacciones: Record<string, number> = {}
    for (const x of this.db.interactions) if (x.created_at >= desde && x.created_at < hasta) interacciones[x.tipo] = (interacciones[x.tipo] ?? 0) + 1
    const cierre = await this.estadoPedidos()
    return this.delay({ comision_pct: pct, comision_plato: this.db.config.comision_plato, contacto: { ...this.db.config.contacto }, cierre, interacciones, usuarios: { comensales: n('comensal'), mamitas: n('mamita'), platos: this.db.dishes.filter((d) => !d.paused).length }, pedidos })
  }
  async adminSetComision(pct: number) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (!(pct >= 2)) throw new Error('COMISION_MINIMA')
    if (pct > 30) throw new Error('COMISION_MAXIMA')
    this.logAdmin('config', 'Configuración de MAMAYS', { comision_pct: { antes: this.db.config.comision_pct, ahora: Math.round(pct * 100) / 100 } })
    this.db.config.comision_pct = Math.round(pct * 100) / 100; this.save()
    return this.delay(this.db.config.comision_pct)
  }
  async comisionPct() { return this.delay(this.db.config.comision_pct, 0) }
  async comisionPlato() { return this.delay(this.db.config.comision_plato, 0) }
  async adminSetComisionPlato(monto: number) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (!(monto >= 0 && monto <= 20)) throw new Error('COMISION_INVALIDA')
    this.logAdmin('config', 'Configuración de MAMAYS', { comision_plato: { antes: this.db.config.comision_plato, ahora: Math.round(monto * 100) / 100 } })
    this.db.config.comision_plato = Math.round(monto * 100) / 100; this.save()
    return this.delay(this.db.config.comision_plato)
  }

  // ---------- v6.0 · Alta de mamitas y Supervisor (mismas reglas que el servidor) ----------
  private soloAdmin() { const me = this.me(); if (me.role !== 'admin') throw new Error('SOLO_ADMIN'); return me }
  private logAdmin(accion: string, objetivo: string, detalle: Record<string, unknown> = {}) {
    const me = this.me()
    const log = this.db.adminLog ?? (this.db.adminLog = [])
    log.unshift({ id: (log[0]?.id ?? 0) + 1, admin_id: me.id, admin_nombre: me.full_name, accion, objetivo, detalle, created_at: new Date().toISOString() })
  }
  async enviarRegistroMamita(): Promise<EstadoCuenta> {
    const v = this.me()
    if (v.role !== 'mamita') throw new Error('SOLO_MAMITAS')
    if (!['en_registro', 'observada'].includes(v.estado_cuenta ?? 'activa')) throw new Error('REGISTRO_YA_ENVIADO')
    const hoy = limaDate(new Date())
    const anios = v.birth_date ? (Date.parse(hoy) - Date.parse(v.birth_date)) / (365.2425 * 86_400_000) : NaN
    const falta = v.full_name.trim().length < 5 ? 'nombre' : !v.birth_date || anios > 100 ? 'fecha_nacimiento' : null
    if (falta) throw new Error(`REGISTRO_INCOMPLETO:${falta}`)
    if (anios < 18) throw new Error('MAMITA_MENOR_DE_EDAD')
    const f2 = !v.zone ? 'zona' : (v.bio ?? '').trim().length < 20 ? 'presentacion'
      : (v.home_description ?? '').trim().length < 10 ? 'cocina' : null
    if (f2) throw new Error(`REGISTRO_INCOMPLETO:${f2}`)
    // v7.0: sin espera — la cuenta queda ACTIVA al crearla (el equipo la ve y puede suspenderla)
    const ahora = new Date().toISOString()
    v.estado_cuenta = 'activa'; v.registro_enviado_at = ahora; v.aprobada_at = ahora; v.revision_nota = ''
    for (const a of this.db.users.filter((u) => u.profile.role === 'admin')) this.notify(a.profile.id, '👩‍🍳 Nueva mamita en MAMAYS', `${v.full_name} creó su cuenta. Puedes ver su perfil en «Mamitas».`, null, 'admin_revision')
    this.save()
    return this.delay('activa' as EstadoCuenta)
  }
  async bannersActivos(publico: 'comensal' | 'mamita' = 'comensal') {
    return this.delay((this.db.banners ?? []).filter((b) => b.activo && b.publico === publico).sort((a, b) => a.orden - b.orden), 0)
  }
  async reportarResena(id: string, motivo: string) {
    this.me()
    if (motivo.trim().length < 3) throw new Error('FALTA_MOTIVO')
    const r = this.db.reviews.find((x) => x.id === id && !x.oculta)
    if (!r) throw new Error('RESENA_NO_EXISTE')
    r.reportada = true; (r as Review & { motivo_reporte?: string }).motivo_reporte = motivo.trim().slice(0, 200); this.save()
  }
  async adminSupervisor(): Promise<SupervisorDatos> {
    this.soloAdmin(); this.expire()
    const ent = (o: Order) => o.status === 'entregado'
    const prom = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)
    const perfiles = new Map(this.db.users.map((u) => [u.profile.id, u.profile]))
    const nombres = new Map(this.db.dishes.map((d) => [d.id, d.name]))
    const mamitas = this.db.users.filter((u) => u.profile.role === 'mamita').map(({ profile: p }) => {
      const rs = this.db.reviews.filter((r) => r.kind === 'mamita' && r.mamita_id === p.id).map((r) => r.rating!)
      const os = this.db.orders.filter((o) => o.mamita_id === p.id)
      return {
        id: p.id, full_name: p.full_name, email: p.email, phone: p.phone, zone: p.zone, avatar_url: p.avatar_url, birth_date: p.birth_date ?? null, bio: p.bio,
        home_description: p.home_description, home_photos: p.home_photos ?? [], public_zone_label: p.public_zone_label, address: p.address, house_rules: p.house_rules ?? [], yape_name: p.yape_name, yape_phone: p.yape_phone, plin_name: p.plin_name ?? null, plin_phone: p.plin_phone ?? null,
        estado_cuenta: p.estado_cuenta ?? 'activa', revision_nota: p.revision_nota ?? '', registro_enviado_at: p.registro_enviado_at ?? null, aprobada_at: p.aprobada_at ?? null,
        created_at: (p as Profile & { created_at?: string }).created_at ?? '2026-01-01T12:00:00Z', lat: p.lat, lng: p.lng, rating: prom(rs), rating_count: rs.length,
        platos: this.db.dishes.filter((d) => d.mamita_id === p.id && !d.oculto_admin).length,
        pedidos: os.filter((o) => !['reservado', 'expirado'].includes(o.status)).length, ventas: os.filter(ent).reduce((a, o) => a + o.subtotal, 0),
      }
    })
    const comensales = this.db.users.filter((u) => u.profile.role === 'comensal').map(({ profile: p }) => {
      const os = this.db.orders.filter((o) => o.comensal_id === p.id)
      return {
        id: p.id, full_name: p.full_name, email: p.email, phone: p.phone, zone: p.zone, address: p.address, rango_edad: p.rango_edad ?? null, allergies: p.allergies ?? [],
        estado_cuenta: p.estado_cuenta ?? 'activa', revision_nota: p.revision_nota ?? '', created_at: (p as Profile & { created_at?: string }).created_at ?? '2026-01-01T12:00:00Z',
        pedidos: os.filter(ent).length, cancelados: os.filter((o) => ['cancelado', 'rechazado'].includes(o.status)).length, gastado: os.filter(ent).reduce((a, o) => a + o.total, 0),
        favoritos: (this.db.favorites[p.id] ?? []).length, monedas: this.db.points.filter((x) => x.user_id === p.id).reduce((a, x) => a + x.delta, 0),
      }
    })
    const platos = this.db.dishes.map((d) => ({
      id: d.id, name: d.name, mamita_id: d.mamita_id, mamita_name: perfiles.get(d.mamita_id)?.full_name ?? '', price: d.price, photo: d.photos[0] ?? '', category: d.category,
      paused: d.paused, oculto_admin: !!d.oculto_admin, oculto_nota: d.oculto_nota ?? '', destacado: !!d.destacado, created_at: d.created_at,
      rating: prom(this.db.reviews.filter((r) => r.kind === 'dish' && r.dish_id === d.id).map((r) => r.rating!)),
      vendidos: this.db.orders.filter(ent).flatMap((o) => o.items).filter((i) => i.dish_id === d.id).reduce((a, i) => a + i.qty, 0),
    }))
    const resenas = [...this.db.reviews].filter(aprobada).sort((a, b) => Number(!!b.reportada) - Number(!!a.reportada) || b.created_at.localeCompare(a.created_at)).slice(0, 300).map((r) => ({
      id: r.id, kind: r.kind, rating: r.rating, body: r.body, reply: r.reply, author_name: r.author_name, mamita_name: perfiles.get(r.mamita_id)?.full_name ?? '',
      dish_name: r.dish_id ? nombres.get(r.dish_id) ?? null : null, verified: r.verified, oculta: !!r.oculta, reportada: !!r.reportada,
      motivo_reporte: (r as Review & { motivo_reporte?: string }).motivo_reporte ?? '', created_at: r.created_at,
    }))
    return this.delay({ mamitas, comensales, platos, resenas, banners: this.db.banners ?? [], premios: this.db.premios ?? [], monedas: this.db.monedas ?? { por_sol: 1, bono_primera: 20 }, log: (this.db.adminLog ?? []).slice(0, 200) })
  }
  async adminPedidosDetalle(desde: string, hasta: string): Promise<PedidoDetalle[]> {
    this.soloAdmin()
    return this.delay(this.db.orders.filter((o) => o.created_at >= desde && o.created_at < hasta).map((o) => {
      const m = this.db.users.find((u) => u.profile.id === o.mamita_id)?.profile
      return {
        id: o.id, delivery_km: o.delivery_km ?? null, delivery_address: o.delivery_address, delivery_lat: o.delivery_lat ?? null, delivery_lng: o.delivery_lng ?? null,
        receiver_name: o.receiver_name, receiver_phone: o.receiver_phone, paid_at: o.paid_at ?? null, payment_id: o.payment_id ?? '', voucher: !!o.voucher_url,
        history: o.history, notes: o.notes, mamita_lat: m?.lat ?? null, mamita_lng: m?.lng ?? null, aviso_salida_at: o.aviso_salida_at ?? null, llegada_at: o.llegada_at ?? null,
        codigo_pago: o.codigo_pago ?? '', delivery_aliado: o.delivery_aliado ?? '', delivery_zona: o.delivery_zona ?? '', delivery_zona_detectada: o.delivery_zona_detectada ?? '',
      }
    }))
  }
  async adminCuentaEstado(id: string, estado: 'activa' | 'observada' | 'suspendida', nota = '') {
    this.soloAdmin()
    const v = this.db.users.find((u) => u.profile.id === id)?.profile
    if (!v || v.role === 'admin') throw new Error('CUENTA_NO_EXISTE')
    if (!['activa', 'observada', 'suspendida'].includes(estado) || (v.role === 'comensal' && estado === 'observada')) throw new Error('ESTADO_INVALIDO')
    const n = nota.trim().slice(0, 300)
    if (estado !== 'activa' && n.length < 5) throw new Error('FALTA_MOTIVO')
    const antes = v.estado_cuenta ?? 'activa'
    if (estado === 'activa' && v.role === 'mamita' && antes === 'en_registro') throw new Error('REGISTRO_SIN_ENVIAR')
    v.estado_cuenta = estado; v.revision_nota = estado === 'activa' ? '' : n
    if (estado === 'activa' && v.role === 'mamita' && !v.aprobada_at) v.aprobada_at = new Date().toISOString()
    const accion = estado === 'activa' ? (['en_revision', 'observada'].includes(antes) ? 'aprobar_mamita' : 'reactivar_cuenta') : estado === 'observada' ? 'pedir_correcciones' : 'suspender_cuenta'
    this.logAdmin(accion, `${v.full_name} (${v.role})`, { antes, ahora: estado, nota: n })
    if (estado === 'activa' && v.role === 'mamita' && ['en_revision', 'observada'].includes(antes)) this.notify(v.id, '🎉 ¡Ya eres parte de MAMAYS!', 'Tu cuenta está activa. Publica tu primer platito 🍲', null, 'cuenta_aprobada')
    else if (estado === 'activa') this.notify(v.id, 'Tu cuenta está activa otra vez', '¡Qué bueno tenerte de vuelta!', null, 'cuenta_activa')
    else if (estado === 'observada') this.notify(v.id, '✏️ Falta un detallito en tu registro', n, null, 'cuenta_observada')
    else this.notify(v.id, 'Tu cuenta fue suspendida', `${n} Si crees que es un error, escríbenos.`, null, 'cuenta_suspendida')
    this.save()
  }
  async adminPlato(id: string, accion: AccionPlato, nota = '') {
    this.soloAdmin()
    const d = this.db.dishes.find((x) => x.id === id)
    if (!d) throw new Error('PLATO_NO_EXISTE')
    const n = nota.trim().slice(0, 200)
    const objetivo = `${d.name} · ${this.db.users.find((u) => u.profile.id === d.mamita_id)?.profile.full_name ?? ''}`
    if (accion === 'ocultar') {
      if (n.length < 5) throw new Error('FALTA_MOTIVO')
      d.oculto_admin = true; d.oculto_nota = n; d.destacado = false
      this.notify(d.mamita_id, `MAMAYS ocultó tu platito «${d.name}»`, n, null, 'plato_oculto')
    } else if (accion === 'mostrar') {
      d.oculto_admin = false; d.oculto_nota = ''
      this.notify(d.mamita_id, `Tu platito «${d.name}» ya se ve otra vez`, '¡A cocinar! 🍲', null, 'plato_visible')
    } else if (accion === 'destacar') {
      if (d.oculto_admin) throw new Error('PLATO_OCULTO')
      d.destacado = true
      this.notify(d.mamita_id, `⭐ ¡Tu platito «${d.name}» está destacado!`, 'Ahora aparece en «Destacados» del inicio.', null, 'plato_destacado')
    } else if (accion === 'quitar_destacado') d.destacado = false
    else if (accion === 'eliminar') {
      if (this.db.orders.some((o) => o.items.some((i) => i.dish_id === id))) throw new Error('PLATO_CON_PEDIDOS')
      this.db.dishes = this.db.dishes.filter((x) => x.id !== id)
    } else throw new Error('ACCION_INVALIDA')
    this.logAdmin(`plato_${accion}`, objetivo, { nota: n })
    this.save()
  }
  async adminCalificaciones(): Promise<AdminCalificaciones> {
    this.soloAdmin()
    const nombre = (id: string) => this.db.users.find((u) => u.profile.id === id)?.profile.full_name ?? ''
    const items: CalificacionAdmin[] = this.db.reviews.filter((r) => r.kind === 'mamita' || r.kind === 'comment').map((r) => ({
      id: r.id, kind: r.kind as 'mamita' | 'comment', rating: r.rating, body: r.body, author_name: r.author_name, mamita_name: nombre(r.mamita_id),
      dish_name: r.dish_id ? this.db.dishes.find((d) => d.id === r.dish_id)?.name ?? null : null,
      order_code: r.order_id ? this.db.orders.find((o) => o.id === r.order_id)?.code ?? null : null, created_at: r.created_at,
      moderacion: r.moderacion ?? 'aprobado', moderado_at: r.moderado_at ?? null, motivo_rechazo: r.motivo_rechazo ?? '',
      platos: r.kind === 'mamita' && r.order_id ? this.db.reviews.filter((x) => x.kind === 'dish' && x.order_id === r.order_id).map((x) => ({ dish_name: this.db.dishes.find((d) => d.id === x.dish_id)?.name ?? '', rating: x.rating ?? 0, body: x.body })) : [],
    })).sort((a, b) => Number(b.moderacion === 'pendiente') - Number(a.moderacion === 'pendiente') || b.created_at.localeCompare(a.created_at)).slice(0, 300)
    const ms = this.db.reviews.filter((r) => r.kind === 'mamita')
    const ap = ms.filter(aprobada)
    const dist: Record<string, number> = {}
    for (let k = 1; k <= 5; k++) dist[String(k)] = ap.filter((r) => r.rating === k).length
    return this.delay({ items, resumen: {
      promedio: ap.length ? Math.round((ap.reduce((a, r) => a + (r.rating ?? 0), 0) / ap.length) * 100) / 100 : null,
      aprobadas: ap.length, pendientes: this.db.reviews.filter((r) => (r.kind === 'mamita' || r.kind === 'comment') && r.moderacion === 'pendiente').length,
      rechazadas: ms.filter((r) => r.moderacion === 'rechazado').length, distribucion: dist } })
  }
  async adminModerarResena(id: string, decision: 'aprobar' | 'rechazar', motivo = '') {
    this.soloAdmin()
    if (!['aprobar', 'rechazar'].includes(decision)) throw new Error('ACCION_INVALIDA')
    const v = this.db.reviews.find((x) => x.id === id)
    if (!v) throw new Error('RESENA_NO_EXISTE')
    const estado = decision === 'aprobar' ? 'aprobado' : 'rechazado'
    const m = motivo.trim().slice(0, 200) || (estado === 'rechazado' ? 'No cumple las normas de la comunidad de MAMAYS.' : '')
    const now = new Date().toISOString()
    for (const r of this.db.reviews.filter((x) => x.id === id || (v.kind === 'mamita' && v.order_id && x.order_id === v.order_id && x.kind === 'dish'))) {
      r.moderacion = estado; r.moderado_at = now; r.motivo_rechazo = estado === 'rechazado' ? m : ''
    }
    const code = v.order_id ? this.db.orders.find((o) => o.id === v.order_id)?.code : undefined
    this.logAdmin(`resena_${decision}`, `${v.author_name}${code ? ` · ${code}` : ''}: «${v.body.slice(0, 60)}»`, { estrellas: v.rating, motivo: m })
    if (estado === 'aprobado') {
      this.notify(v.author_id, '✅ Tu comentario fue aprobado', v.rating != null ? `Tu calificación de ${v.rating} ${v.rating === 1 ? 'ollita' : 'ollitas'} ya se ve en MAMAYS. ¡Gracias por compartir tu experiencia!` : 'Tu comentario ya se ve en MAMAYS. ¡Gracias por compartir tu experiencia!', v.order_id, 'resena_aprobada')
      const plato = v.dish_id ? this.db.dishes.find((d) => d.id === v.dish_id)?.name : undefined
      this.notify(v.mamita_id, v.kind === 'comment' ? `Nuevo comentario en ${plato ?? 'tu platito'}` : `Nueva calificación: ${v.rating} ollitas`,
        v.kind === 'comment' ? `${v.author_name}: ${v.body.slice(0, 80)}` : `${v.author_name} calificó su pedido${code ? ` ${code}` : ''}.`, v.order_id, 'resena_publicada')
    } else this.notify(v.author_id, 'Tu comentario no fue publicado', m, v.order_id, 'resena_rechazada')
    this.save()
    await this.delay(null)
  }
  async adminAlertaRevisarAhora() {
    this.soloAdmin()
    const destino = this.db.users.filter((u) => ['comensal', 'mamita'].includes(u.profile.role) && (u.profile.estado_cuenta ?? 'activa') === 'activa')
    for (const u of destino) this.notify(u.profile.id, '⏰ ¡Revisa tus pedidos!', u.profile.role === 'mamita'
      ? 'Aviso de MAMAYS: revisa tus pedidos y organiza la preparación. Los pedidos siguen abiertos.'
      : 'Aviso de MAMAYS: revisa tus pedidos. Los pedidos siguen abiertos: aún puedes pedir tu almuerzo.', null, 'alerta_1130')
    this.logAdmin('alerta_1130_enviar', 'Alerta «¡Revisa tus pedidos!»', { personas: destino.length })
    this.save(); return this.delay(destino.length)
  }
  /* ---------- v7.1 · reclamos ---------- */
  private get reclamos(): Reclamo[] { return (this.db.reclamos ??= []) }
  async reportarProblema(orderId: string, categoria: CategoriaReclamo, comentario: string, fotoRef: string) {
    const me = this.me()
    const o = this.db.orders.find((x) => x.id === orderId)
    if (!o || o.comensal_id !== me.id) throw new Error('PEDIDO_NO_EXISTE')
    if (o.status !== 'entregado') throw new Error('AUN_NO_ENTREGADO')
    if (!['tarde', 'frio', 'incompleto', 'otro'].includes(categoria)) throw new Error('ELIGE_PROBLEMA')
    const com = comentario.trim().slice(0, 500)
    if (categoria === 'otro' && com.length < 3) throw new Error('FALTA_COMENTARIO')
    if (this.reclamos.some((r) => r.order_id === orderId)) throw new Error('RECLAMO_YA_ENVIADO')
    const r: Reclamo = { id: uid(), order_id: o.id, order_code: o.code, comensal_id: me.id, comensal_name: o.comensal_name, mamita_id: o.mamita_id, mamita_name: o.mamita_name,
      categoria, comentario: com, foto_url: fotoRef || '', estado: 'pendiente', respuesta: '', solucion: '', solucion_detalle: '', respondido_at: null, cerrado_at: null, created_at: new Date().toISOString() }
    this.reclamos.unshift(r)
    const cat = CATEGORIAS_RECLAMO.find((c) => c.k === categoria)!
    for (const a of this.db.users.filter((u) => u.profile.role === 'admin')) this.notify(a.profile.id, `⚠️ Nuevo reclamo · ${o.code}`,
      `${o.comensal_name}: ${cat.emoji} ${cat.t}${com ? ` — «${com.slice(0, 80)}»` : ''}. Respóndele hoy antes de las 6:00 p. m.`, o.id, 'reclamo_nuevo')
    this.save()
    return this.delay(r.id)
  }
  async misReclamos() { const me = this.me(); return this.delay(this.reclamos.filter((r) => r.comensal_id === me.id)) }
  async adminReclamos(): Promise<AdminReclamos> {
    this.soloAdmin()
    const items = [...this.reclamos].sort((a, b) => Number(b.estado === 'pendiente') - Number(a.estado === 'pendiente') || b.created_at.localeCompare(a.created_at))
    return this.delay({ items, resumen: { pendientes: items.filter((r) => r.estado === 'pendiente').length, respondidos: items.filter((r) => r.estado === 'respondido').length, cerrados: items.filter((r) => r.estado === 'cerrado').length, total: items.length } })
  }
  async adminResponderReclamo(id: string, respuesta: string, solucion: SolucionReclamo, detalle: string) {
    this.soloAdmin()
    const r = this.reclamos.find((x) => x.id === id)
    if (!r) throw new Error('RECLAMO_NO_EXISTE')
    if (r.estado === 'cerrado') throw new Error('RECLAMO_CERRADO')
    const resp = respuesta.trim().slice(0, 800), det = detalle.trim().slice(0, 300)
    if (resp.length < 5) throw new Error('FALTA_RESPUESTA')
    if (!SOLUCIONES_RECLAMO.some((s) => s.k === solucion)) throw new Error('ELIGE_SOLUCION')
    if (solucion === 'otra' && det.length < 3) throw new Error('FALTA_DETALLE_SOLUCION')
    Object.assign(r, { estado: 'respondido', respuesta: resp, solucion, solucion_detalle: det, respondido_at: new Date().toISOString() })
    const st = SOLUCIONES_RECLAMO.find((s) => s.k === solucion)!.t
    this.notify(r.comensal_id, `💛 MAMAYS respondió tu reporte · ${r.order_code}`, `${resp} · Solución: ${st}${det ? ` (${det})` : ''}`, r.order_id, 'reclamo_respuesta')
    this.logAdmin('reclamo_responder', `${r.order_code} · ${r.comensal_name}`, { solucion, respuesta: resp })
    this.save(); await this.delay(null)
  }
  async adminCerrarReclamo(id: string) {
    this.soloAdmin()
    const r = this.reclamos.find((x) => x.id === id)
    if (!r) throw new Error('RECLAMO_NO_EXISTE')
    if (r.estado === 'cerrado') throw new Error('RECLAMO_CERRADO')
    if (r.estado !== 'respondido') throw new Error('RESPONDE_PRIMERO')
    r.estado = 'cerrado'; r.cerrado_at = new Date().toISOString()
    this.notify(r.comensal_id, `✅ Tu reclamo fue atendido · ${r.order_code}`, 'Cerramos tu reporte. Gracias por ayudarnos a mejorar. MAMAYS: escuchamos, respondemos y mejoramos.', r.order_id, 'reclamo_cerrado')
    this.logAdmin('reclamo_cerrar', `${r.order_code} · ${r.comensal_name}`, { solucion: r.solucion })
    this.save(); await this.delay(null)
  }
  async miCalificacion(orderId: string) {
    const me = this.me()
    return this.delay(this.db.reviews.find((r) => r.order_id === orderId && r.kind === 'mamita' && r.author_id === me.id) ?? null)
  }
  async adminResena(id: string, accion: AccionResena) {
    this.soloAdmin()
    const r = this.db.reviews.find((x) => x.id === id) as (Review & { motivo_reporte?: string }) | undefined
    if (!r) throw new Error('RESENA_NO_EXISTE')
    const motivo = r.motivo_reporte ?? ''
    if (accion === 'ocultar') { r.oculta = true; r.reportada = false }
    else if (accion === 'mostrar') r.oculta = false
    else if (accion === 'descartar') { r.reportada = false; r.motivo_reporte = '' }
    else throw new Error('ACCION_INVALIDA')
    this.logAdmin(`resena_${accion}`, `${r.author_name}: «${r.body.slice(0, 60)}»`, { motivo })
    this.save()
  }
  async adminGuardarBanner(b: Partial<Banner>) {
    this.soloAdmin()
    const titulo = (b.titulo ?? '').trim()
    if (titulo.length < 3 || titulo.length > 70) throw new Error('banners_titulo_check')
    if ((b.texto ?? '').length > 140) throw new Error('banners_texto_check')
    const lista = this.db.banners ?? (this.db.banners = [])
    const datos = { titulo, texto: (b.texto ?? '').trim(), imagen: b.imagen ?? '', boton: (b.boton ?? '').trim() || 'Ver platitos', destino: b.destino ?? 'platos',
      publico: b.publico ?? 'comensal', activo: b.activo ?? true, orden: b.orden ?? 0 } as Omit<Banner, 'id'>
    let id = b.id
    if (id) { const x = lista.find((y) => y.id === id); if (!x) throw new Error('BANNER_NO_EXISTE'); Object.assign(x, datos) }
    else { id = uid(); lista.push({ id, ...datos, created_at: new Date().toISOString() }) }
    this.logAdmin('banner_guardar', titulo, { ...datos, imagen: undefined })
    this.save(); return this.delay(id)
  }
  async adminBorrarBanner(id: string) {
    this.soloAdmin()
    const b = (this.db.banners ?? []).find((x) => x.id === id)
    if (!b) throw new Error('BANNER_NO_EXISTE')
    this.db.banners = (this.db.banners ?? []).filter((x) => x.id !== id)
    this.logAdmin('banner_borrar', b.titulo); this.save()
  }
  async adminGuardarPremio(p: Partial<PremioAdmin>) {
    this.soloAdmin()
    const cost = Math.round(Number(p.cost))
    if ((p.name ?? '').trim().length < 3 || !(cost >= 1 && cost <= 10000) || !['descuento', 'delivery_gratis', 'obsequio'].includes(p.kind ?? '') || !['comensal', 'mamita'].includes(p.role ?? '')) throw new Error('PREMIO_INVALIDO')
    if (p.kind === 'descuento' && !(Number(p.value) >= 1 && Number(p.value) <= 50)) throw new Error('PREMIO_INVALIDO')
    const lista = this.db.premios ?? (this.db.premios = [])
    const id = (p.id ?? '').trim() || `p${Math.random().toString(16).slice(2, 10)}`
    const datos: PremioAdmin = { id, role: p.role!, name: p.name!.trim(), description: (p.description ?? '').trim(), cost, kind: p.kind!, value: p.kind === 'descuento' ? Number(p.value) : 0, active: p.active ?? true, sort: p.sort ?? 9 }
    const i = lista.findIndex((x) => x.id === id)
    if (i >= 0) lista[i] = datos; else lista.push(datos)
    this.logAdmin('premio_guardar', datos.name, { ...datos })
    this.save(); return this.delay(id)
  }
  async adminSetMonedas(porSol: number, bono: number) {
    this.soloAdmin()
    if (!(porSol >= 0 && porSol <= 10) || !(bono >= 0 && bono <= 500)) throw new Error('REGLA_MONEDAS_INVALIDA')
    const antes = { ...(this.db.monedas ?? { por_sol: 1, bono_primera: 20 }) }
    this.db.monedas = { por_sol: porSol, bono_primera: Math.round(bono) }
    this.logAdmin('config', 'Configuración de MAMAYS', { monedas_por_sol: { antes: antes.por_sol, ahora: porSol }, bono_primera_compra: { antes: antes.bono_primera, ahora: Math.round(bono) } })
    this.save()
  }
  async adminEnviarAviso(publico: 'comensal' | 'mamita' | 'todos', titulo: string, cuerpo: string) {
    this.soloAdmin()
    if (!['comensal', 'mamita', 'todos'].includes(publico)) throw new Error('PUBLICO_INVALIDO')
    if (titulo.trim().length < 3 || titulo.length > 80 || cuerpo.length > 300) throw new Error('AVISO_INVALIDO')
    const destino = this.db.users.filter((u) => ['comensal', 'mamita'].includes(u.profile.role) && (publico === 'todos' || u.profile.role === publico) && u.profile.estado_cuenta !== 'suspendida')
    for (const u of destino) this.notify(u.profile.id, `📢 ${titulo.trim()}`, cuerpo.trim(), null, 'aviso_mamays')
    this.logAdmin('aviso_enviar', titulo.trim(), { publico, personas: destino.length, texto: cuerpo })
    this.save(); return this.delay(destino.length)
  }
  async adminRestablecerClave(dato: string, nueva: string) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (nueva.length < 6) throw new Error('CLAVE_CORTA')
    const d = dato.trim().toLowerCase()
    const cel = d.replace(/\D/g, '').slice(-9)
    const u = d.includes('@') ? this.db.users.find((x) => x.profile.email === d)
      : this.db.users.find((x) => x.profile.email === `mamays2005+cel${cel}@gmail.com`) ?? this.db.users.find((x) => x.profile.phone === cel)
    if (!u) throw new Error(d.includes('@') || /^9\d{8}$/.test(cel) ? 'CUENTA_NO_EXISTE' : 'DATO_INVALIDO')
    u.password = nueva; this.logAdmin('restablecer_clave', `${u.profile.full_name} (${u.profile.role})`); this.save()
    return this.delay({ nombre: u.profile.full_name, rol: u.profile.role, ingresa_con: u.profile.email.includes('+cel') ? 'celular' : u.profile.email })
  }
  async contacto() { return this.delay({ ...this.db.config.contacto }, 0) }
  async adminSetContacto(c: Contacto) {
    if (this.me().role !== 'admin') throw new Error('SOLO_ADMIN')
    if (c.whatsapp.length > 20 || c.horario.length > 80 || c.nombre.length > 60) throw new Error('CONTACTO_INVALIDO')
    this.logAdmin('config', 'Contacto para las mamás', { antes: this.db.config.contacto, ahora: c })
    this.db.config.contacto = { whatsapp: c.whatsapp.trim(), horario: c.horario.trim(), nombre: c.nombre.trim() }; this.save()
  }

  // ---------- Monedas Mamays ----------
  /** Premio del ranking del mes anterior (top 3: +100, +60, +30). En el servidor lo hace pg_cron. */
  private premiarMesAnterior() {
    const hoy = mesLima(Date.now())
    const [y, m] = hoy.split('-').map(Number)
    const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`
    for (const role of ['comensal', 'mamita'] as Role[]) {
      for (const r of this.rankingDe(role, prev).slice(0, 3)) {
        if (!r.id || !this.db.users.some((u) => u.profile.id === r.id)) continue
        const detail = `Ranking ${prev} · puesto ${r.pos}`
        if (this.db.points.some((p) => p.user_id === r.id && p.reason === 'ranking' && p.detail === detail)) continue
        const pts = [100, 60, 30][r.pos - 1]
        this.abonar(r.id, pts, 'ranking', detail, null)
        this.notify(r.id, `🏆 ¡Puesto ${r.pos} del mes!`, `Ganaste ${pts} monedas Mamays por el ranking de ${prev}.`, null)
      }
    }
  }
  private rankingDe(role: Role, mes: string) {
    const m = new Map<string, { id: string; nombre: string; pedidos: number; monto: number }>()
    for (const o of this.db.orders) {
      if (o.status !== 'entregado' || mesLima(new Date(o.created_at).getTime()) !== mes) continue
      const id = role === 'mamita' ? o.mamita_id : o.comensal_id
      const r = m.get(id) ?? { id, nombre: role === 'mamita' ? o.mamita_name : o.comensal_name, pedidos: 0, monto: 0 }
      r.pedidos++; r.monto += role === 'mamita' ? o.subtotal : o.total
      m.set(id, r)
    }
    return [...m.values()].sort((a, b) => b.pedidos - a.pedidos || b.monto - a.monto || a.nombre.localeCompare(b.nombre)).map((r, i) => ({ ...r, pos: i + 1 }))
  }
  async misMonedas(): Promise<MisMonedas> {
    const me = this.me()
    this.premiarMesAnterior(); this.save()
    const mios = this.db.points.filter((p) => p.user_id === me.id)
    const n = this.db.orders.filter((o) => o.status === 'entregado' && (me.role === 'mamita' ? o.mamita_id : o.comensal_id) === me.id).length
    const mes = mesLima(Date.now())
    return this.delay({
      saldo: mios.reduce((a, p) => a + p.delta, 0),
      ganadas_mes: mios.filter((p) => p.delta > 0 && mesLima(new Date(p.created_at).getTime()) === mes).reduce((a, p) => a + p.delta, 0),
      pedidos: n, nivel: nivelDe(me.role, n),
    }, 0)
  }
  async listPoints() { const me = this.me(); return this.delay(this.db.points.filter((p) => p.user_id === me.id).slice(0, 100), 0) }
  async listRewards() { const me = this.me(); return this.delay((this.db.premios ?? []).filter((r) => r.role === me.role && r.active).sort((a, b) => a.sort - b.sort), 0) }
  async listRedemptions() { const me = this.me(); return this.delay(this.db.redemptions.filter((r) => r.user_id === me.id), 0) }
  async redeemReward(rewardId: string) {
    const me = this.me()
    const r = (this.db.premios ?? []).find((x) => x.id === rewardId && x.active)
    if (!r || r.role !== me.role) throw new Error('PREMIO_NO_EXISTE')
    const saldo = this.db.points.filter((p) => p.user_id === me.id).reduce((a, p) => a + p.delta, 0)
    if (saldo < r.cost) throw new Error('SALDO_INSUFICIENTE')
    let code = ''
    do { code = 'MMY-' + Math.random().toString(16).slice(2, 8).toUpperCase().padEnd(6, '0') } while (this.db.redemptions.some((x) => x.code === code))
    const c: Canje = { id: uid(), user_id: me.id, reward_id: r.id, reward_name: r.name, kind: r.kind, value: r.value, cost: r.cost, code,
      status: r.kind === 'obsequio' ? 'pendiente_entrega' : 'activo', order_id: null, created_at: new Date().toISOString(), used_at: null }
    this.db.redemptions.unshift(c)
    this.abonar(me.id, -r.cost, 'canje', `Canje: ${r.name}`, null)
    this.log(me.id, 'canje', r.id, { codigo: code })
    this.notify(me.id, `🎁 Canjeaste: ${r.name}`, r.kind === 'obsequio' ? `Código ${code}. Te contactaremos para coordinar la entrega.` : `Código ${code}. Ya puedes usarlo en tu carrito.`, null)
    this.save()
    return this.delay(c)
  }
  async ranking(role: Role): Promise<RankRow[]> {
    const me = this.me()
    const rows = this.rankingDe(role, mesLima(Date.now()))
    const mes = mesLima(Date.now())
    return this.delay(rows.filter((r) => r.pos <= 10 || r.id === me.id).map((r) => ({
      pos: r.pos, nombre: nombreCorto(r.nombre), pedidos: r.pedidos, es_yo: r.id === me.id,
      monedas: this.db.points.filter((p) => p.user_id === r.id && p.delta > 0 && ['compra', 'venta'].includes(p.reason) && mesLima(new Date(p.created_at).getTime()) === mes).reduce((a, p) => a + p.delta, 0),
    })), 0)
  }

  // ---------- Avisos y favoritos ----------
  async listNotifications() { const me = this.me(); return this.delay(this.db.notifications.filter((n) => n.user_id === me.id).slice(0, 50), 0) }
  async markNotificationsRead() { const me = this.me(); this.db.notifications.forEach((n) => { if (n.user_id === me.id) n.read = true }); this.save() }
  async listFavorites() { const me = this.me(); return this.delay(this.db.favorites[me.id] ?? [], 0) }
  async toggleFavorite(dishId: string) {
    const me = this.me()
    const set = new Set(this.db.favorites[me.id] ?? [])
    const on = !set.has(dishId)
    on ? set.add(dishId) : set.delete(dishId)
    this.log(me.id, on ? 'favorito_agregado' : 'favorito_quitado', dishId)
    this.db.favorites[me.id] = [...set]; this.save()
    return on
  }
}
