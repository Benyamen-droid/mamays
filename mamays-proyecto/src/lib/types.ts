export type Role = 'comensal' | 'mamita' | 'admin' | 'repartidor'
export const inicioDe = (r: Role) => (r === 'mamita' ? '/mamita' : r === 'admin' ? '/admin' : r === 'repartidor' ? '/repartidor' : '/comensal')

export type DeliveryMode = 'delivery' | 'recojo' | 'ambos'
export type OrderMode = 'delivery' | 'recojo' | 'en_casa'
/** yape = Yape en línea (celular + código) · tarjeta = con 3-D Secure · yape_manual / plin_manual = constancia a la mamita */
export type PaymentMethod = 'yape' | 'tarjeta' | 'yape_manual' | 'plin_manual' | 'efectivo'

export type OrderStatus =
  | 'reservado' // esperando constancia de Yape (15 min)
  | 'enviado' // llegó a la mamita, esperando su revisión
  | 'aceptado'
  | 'preparando'
  | 'listo' // listo para recojo
  | 'en_camino' // delivery en camino
  | 'entregado'
  | 'rechazado'
  | 'cancelado'
  | 'expirado'

export interface Profile {
  id: string
  role: Role
  full_name: string
  email: string
  phone: string
  zone: string
  address: string // privada
  // comensal
  allergies: string[]
  other_allergies: string
  preferences: string
  avoid_foods: string
  /** v7.0 · repartidor aliado: su aliado ('nodo' | 'deliboy') y la placa de su moto */
  aliado?: string
  placa?: string
  // mamita
  public_zone_label: string
  bio: string
  home_description: string
  show_home: boolean
  home_photos: string[]
  avatar_url: string
  yape_name: string
  yape_phone: string
  lat: number | null
  lng: number | null
  /** ubicación exacta de la cocina (privada; solo se comparte en pedidos aceptados) */
  home_lat: number | null
  home_lng: number | null
  /** normas de su casa para “comer en el hogar” (solo mamitas) */
  house_rules: string[]
  /** v4.0: fecha de nacimiento (para saludar y regalar monedas en su cumpleaños) */
  birth_date?: string | null
  /** v5.0: rango de edad del comensal (18-20, 21-25, …) */
  rango_edad?: string | null
  onboarded: boolean
  /** v3.0: la mamá ya vio el video y la guía de bienvenida (se guarda en su cuenta) */
  bienvenida_vista?: boolean
  /** v7.2 · día (AAAA-MM-DD, Perú) en que la mamita cerró sus pedidos; al día siguiente se abren solos */
  pedidos_cerrados_dia?: string | null
  /** v7.2 · enlace del video de presentación de la mamita (YouTube, TikTok o Facebook) */
  video_presentacion?: string
  plin_name?: string
  plin_phone?: string
  /** v6.0: estado de la cuenta (la mamá nueva pasa por una única revisión) */
  estado_cuenta?: EstadoCuenta
  revision_nota?: string
  registro_enviado_at?: string | null
  aprobada_at?: string | null
}
export type EstadoCuenta = 'en_registro' | 'en_revision' | 'activa' | 'observada' | 'suspendida'

export interface MamitaPublic {
  /** v7.2 */
  video_presentacion?: string
  cerro_hoy?: boolean
  id: string
  full_name: string
  zone: string
  public_zone_label: string
  bio: string
  home_description: string
  home_photos: string[]
  avatar_url: string
  yape_name: string
  yape_phone: string
  plin_name?: string
  plin_phone?: string
  lat: number | null
  lng: number | null
  house_rules: string[]
  rating: number | null
  rating_count: number
  dish_count: number
}

export interface Extra { id: string; name: string; price: number }

export interface Dish {
  /** v6.0: marcas del supervisor */
  oculto_admin?: boolean
  oculto_nota?: string
  destacado?: boolean
  id: string
  mamita_id: string
  name: string
  description: string
  category: string
  price: number
  portions: number // porciones del día (inicial)
  ingredients: string
  allergens: string[]
  tags: string[]
  delivery_mode: DeliveryMode
  delivery_cost: number | null
  available_from: string // "11:30"
  available_to: string // "14:30"
  conservation: string
  photos: string[]
  paused: boolean
  extras: Extra[]
  /** la mamita recibe comensales en su hogar para este plato */
  dine_in: boolean
  /** v4.0: ingredientes elegidos con íconos (arroz, papa, pollo…) */
  ingredient_icons: string[]
  /** v4.0: lo que aporta el platito (por porción) */
  nutrition: Nutricion
  created_at: string
}

export interface Nutricion { proteinas?: number; carbohidratos?: number; fibra?: number; grasas?: number; calorias?: number; vitaminas?: boolean; minerales?: boolean }

export interface DishStock {
  sold: number
  reserved: number
  available: number
}

export type DishView = Dish & DishStock & {
  mamita_name: string
  mamita_zone: string
  mamita_rating: number | null
  rating: number | null
  review_count: number
  /** v7.2 · la mamita cerró sus pedidos por hoy */
  mamita_cerro_hoy?: boolean
}

export interface OrderItem {
  dish_id: string
  dish_name: string
  unit_price: number
  qty: number
  photo?: string
  extras: Extra[]
  extras_total: number
}

export interface StatusEvent {
  status: OrderStatus
  at: string
  reason?: string
}

export interface Order {
  /** v5.0: distancia del delivery en km */
  delivery_km?: number | null
  /** v5.0: el comensal lo quitó de su historial */
  oculto_comensal?: boolean
  id: string
  code: string
  comensal_id: string
  comensal_name: string
  mamita_id: string
  mamita_name: string
  status: OrderStatus
  mode: OrderMode
  payment_method: PaymentMethod
  subtotal: number
  delivery_cost: number
  total: number
  delivery_address: string
  pickup_address: string
  /** punto de entrega compartido por el comensal (delivery) */
  delivery_lat: number | null
  delivery_lng: number | null
  /** punto exacto de recojo / hogar (se revela al aceptar) */
  pickup_lat: number | null
  pickup_lng: number | null
  receiver_name: string
  receiver_phone: string
  payer_name: string
  notes: string
  voucher_url: string
  /** v7.0: código de verificación/operación de la constancia de Plin */
  codigo_pago?: string
  /** v7.0: aliado y zona del delivery */
  delivery_aliado?: string
  delivery_zona?: string
  delivery_zona_detectada?: string
  /** v7.0: el delivery del aliado se paga DIRECTO al aliado (no está en `total`, que es lo que se paga a MAMAYS) */
  delivery_pago_directo?: boolean
  /** v7.0 · Repartidor aliado: quién lo tomó, hora y ubicación de recojo y de entrega, tramo y tarifa (columnas aparte) */
  repartidor_id?: string | null
  repartidor_nombre?: string
  tomado_at?: string | null
  hora_recojo?: string | null
  ubicacion_recojo?: { lat: number; lng: number } | null
  hora_entrega?: string | null
  ubicacion_entrega?: { lat: number; lng: number } | null
  tramo?: number | null
  tarifa_delivery?: number
  /** 'delivery' | 'casa' | 'recojo' (sale de la modalidad) */
  tipo_entrega?: 'delivery' | 'casa' | 'recojo'
  hora_listo?: string | null
  /** última ubicación del repartidor mientras va «En camino» (ruta en vivo) */
  repartidor_lat?: number | null
  repartidor_lng?: number | null
  posicion_at?: string | null
  /** v7.3 · recorrido del repartidor desde «Recogí»: [[lat, lng], …] */
  recorrido?: [number, number][] | null
  /** v7.1 · el comensal le paga el delivery DIRECTO al repartidor y le envía la constancia */
  delivery_voucher_url?: string
  delivery_codigo_pago?: string
  delivery_pagado_at?: string | null
  /** v7.1 · entrega confirmada por los tres: comensal («Ya me entregaron»), repartidor (hora_entrega) y mamita («Pedido entregado») */
  recibido_comensal_at?: string | null
  entrega_mamita_at?: string | null
  /** v7.1 · foto de evidencia que sube el repartidor (la ven el comensal, la mamita y el equipo) */
  foto_entrega_url?: string
  foto_entrega_at?: string | null
  payment_id: string
  payment_detail: string
  paid_at: string | null
  reserved_until: string | null
  guests: number
  terms_accepted_at: string | null
  /** cuándo se avisó “tu almuerzo ya salió” (una sola vez) */
  aviso_salida_at: string | null
  /** v2.9: cuándo avisó la mamita que el delivery llegó a la dirección */
  llegada_at?: string | null
  /** pedidos de varias mamitas hechos juntos (un solo pago) */
  group_id: string | null
  /** descuento por cupón de monedas Mamays (lo asume MAMAYS) */
  discount: number
  coupon_id: string | null
  /** normas de la casa que el comensal aceptó (comer en el hogar) */
  house_rules?: string[]
  /** comisión de MAMAYS guardada al entregar (mínimo 2 %) */
  comision?: number | null
  history: StatusEvent[]
  rating: number | null
  review: string
  items: OrderItem[]
  created_at: string
}

export interface AppNotification {
  id: string
  user_id: string
  title: string
  body: string
  order_id: string | null
  read: boolean
  created_at: string
  /** tipo de aviso (estado_aceptado, estado_preparando, estado_listo, estado_en_camino, llegada…) */
  kind?: string
}

export interface CartLine {
  dish_id: string
  qty: number
  extras?: string[]
  /** mamita del plato (el carrito puede tener platos de varias mamitas) */
  mamita_id?: string
}

/** Pedido de varias mamitas: un grupo de platos por mamita, mismo pago y entrega */
export interface PlaceOrdersInput extends Omit<PlaceOrderInput, 'mamita_id' | 'items'> {
  groups: { mamita_id: string; items: CartLine[]; /** v5.0: cotización de delivery por distancia */ cotizacion?: string | null }[]
}

/** v5.0 · Delivery automático por distancia */
export interface TramoTarifa { hasta_km: number; costo: number }
export interface CotizacionDelivery { mamita_id: string; cotizacion_id: string | null; km: number | null; costo: number | null; fuera_de_zona: boolean; fuente: 'google' | 'osrm' | 'aprox' | null }
export interface ResultadoDelivery { lat: number; lng: number; fuente_ubicacion: string; cotizaciones: CotizacionDelivery[] }

/* ---------- Monedas Mamays ---------- */
export interface Nivel { nombre: string; mult: number; siguiente: string | null; meta: number | null }
export interface MisMonedas { saldo: number; ganadas_mes: number; pedidos: number; nivel: Nivel }
export interface PointsEntry { id: string; delta: number; reason: string; detail: string; order_id: string | null; created_at: string }
export interface Reward { id: string; role: Role; name: string; description: string; cost: number; kind: 'descuento' | 'delivery_gratis' | 'obsequio'; value: number; sort: number }
export interface Redemption {
  id: string; reward_id: string; reward_name: string; kind: Reward['kind']; value: number; cost: number; code: string
  status: 'activo' | 'usado' | 'pendiente_entrega' | 'entregado'; order_id: string | null; created_at: string; used_at: string | null
}
/* ---------- Administrador ---------- */
export interface AdminItem { dish_id: string; dish_name: string; qty: number; unit_price: number; extras_total: number; category: string }
export interface AdminPedido {
  id: string; code: string; created_at: string; status: OrderStatus; mode: OrderMode; payment_method: PaymentMethod
  subtotal: number; delivery_cost: number; discount: number; total: number; comision: number; guests: number; rating: number | null
  group_id: string | null; comensal_id: string; comensal_name: string; mamita_id: string; mamita_name: string
  comensal_zone: string | null; comensal_allergies: string[]; comensal_desde: string | null; items: AdminItem[]
  /** v7.0: delivery de aliado pagado directo al aliado (no está en `total`) */
  delivery_pago_directo?: boolean
}
export type CierreModo = 'automatico' | 'abierto' | 'cerrado'
export interface EstadoPedidos { ahora: string; abierto: boolean; modo: CierreModo; hora_cierre: string; hora_peru?: string }
export interface AdminDatos {
  comision_pct: number; comision_plato?: number; contacto?: Contacto; usuarios: { comensales: number; mamitas: number; platos: number }; pedidos: AdminPedido[]
  cierre?: EstadoPedidos; interacciones?: Record<string, number>
}
/** reputación de un comensal en tenedores (la califican las mamitas) */
export interface Reputacion { promedio: number; total: number }
export type InteraccionTipo = 'ver_plato' | 'agregar_carrito' | 'quitar_carrito' | 'buscar' | 'ver_mapa' | 'ver_mamita' | 'ver_ruta' | 'ver_3d' | 'abrir_app' | 'ver_bienvenida' | 'terminar_guia'

export interface RankRow { pos: number; nombre: string; pedidos: number; monedas: number; es_yo: boolean }

export interface PlaceOrderInput {
  mamita_id: string
  items: CartLine[]
  mode: OrderMode
  payment_method: PaymentMethod
  delivery_address: string
  receiver_name: string
  receiver_phone: string
  payer_name: string
  notes: string
  guests?: number
  delivery_lat?: number | null
  delivery_lng?: number | null
  /** id del cupón (canje de monedas) */
  coupon?: string | null
  /** v7.0 · delivery con aliados */
  aliado?: 'nodo' | 'deliboy' | ''
  zona?: string
  zona_detectada?: string
  terms_accepted?: boolean
  terms_version?: string
}

export interface SignUpInput {
  role: Role
  email: string
  password: string
  profile: Partial<Profile>
}

/** Datos de una tarjeta SOLO para el modo demo (nunca se guardan). Con Mercado Pago se usan campos seguros. */
export interface DemoCard { number: string; name: string; exp: string; cvv: string }

export interface PayInput {
  /** token de Mercado Pago (Yape o tarjeta) */
  token?: string
  payment_method_id?: string
  issuer_id?: string
  installments?: number
  identification?: { type: string; number: string }
  /** solo modo demo */
  phone?: string
  otp?: string
  card?: DemoCard
}

export type PayResult =
  | { status: 'approved'; payment_id?: string }
  | { status: 'rejected'; message: string }
  | { status: 'pending'; message: string }
  | { status: 'challenge'; url?: string; creq?: string; demoCode?: string; maskedPhone?: string }

export interface Review {
  oculta?: boolean
  reportada?: boolean
  /** v7.1 · aprobación de la administradora (sin valor = aprobado, para datos antiguos) */
  moderacion?: 'pendiente' | 'aprobado' | 'rechazado'
  moderado_at?: string | null
  motivo_rechazo?: string
  id: string
  kind: 'dish' | 'mamita' | 'comment'
  dish_id: string | null
  mamita_id: string
  order_id: string | null
  author_id: string
  author_name: string
  rating: number | null
  body: string
  verified: boolean
  reply: string
  replied_at: string | null
  created_at: string
}

/** v7.1 · calificaciones para aprobar o rechazar (panel de la administradora) */
export interface CalificacionAdmin {
  id: string; kind: 'mamita' | 'comment'; rating: number | null; body: string; author_name: string; mamita_name: string; dish_name: string | null
  order_code: string | null; created_at: string; moderacion: 'pendiente' | 'aprobado' | 'rechazado'; moderado_at: string | null; motivo_rechazo: string
  platos: { dish_name: string; rating: number; body: string }[]
}
export interface AdminCalificaciones {
  items: CalificacionAdmin[]
  resumen: { promedio: number | null; aprobadas: number; pendientes: number; rechazadas: number; distribucion: Record<string, number> }
}

/** v7.1 · reclamos de comensales */
export type CategoriaReclamo = 'tarde' | 'frio' | 'incompleto' | 'otro'
export type EstadoReclamo = 'pendiente' | 'respondido' | 'cerrado'
export type SolucionReclamo = 'disculpa' | 'beneficio' | 'devolucion_parcial' | 'devolucion_total' | 'otra'
export interface Reclamo {
  id: string; order_id: string; order_code: string; comensal_id: string; comensal_name: string; mamita_id: string; mamita_name: string
  categoria: CategoriaReclamo; comentario: string; foto_url: string; estado: EstadoReclamo
  respuesta: string; solucion: SolucionReclamo | ''; solucion_detalle: string
  respondido_at: string | null; cerrado_at: string | null; created_at: string
}
export interface AdminReclamos { items: Reclamo[]; resumen: { pendientes: number; respondidos: number; cerrados: number; total: number } }

export interface ReviewsInput {
  mamita: { rating: number; body: string }
  dishes: { dish_id: string; rating: number; body: string }[]
}

/** Contacto del equipo MAMAYS que ven las mamás en su guía (lo llena el administrador) */
export interface Contacto { whatsapp: string; horario: string; nombre: string }

/** v4.0 · Chat comensal ↔ mamita */
export interface Mensaje { id: string; comensal_id: string; mamita_id: string; autor_id: string; dish_id: string | null; body: string; leido: boolean; created_at: string }
export interface Conversacion { otro_id: string; otro_nombre: string; otro_avatar: string; ultimo: string; ultimo_at: string; sin_leer: number }

/* ---------- v5.0 · Pedidos para eventos ---------- */
export type TipoEvento = 'cumpleanos' | 'trabajo' | 'graduacion' | 'otro'
export type EstadoEvento = 'solicitado' | 'aceptado' | 'pago_enviado' | 'pagado' | 'rechazado' | 'cancelado' | 'realizado'
export interface EventoItem { dish_id: string; name: string; unit_price: number; qty: number; photo: string }
export interface Evento {
  id: string; code: string; comensal_id: string; comensal_name: string; mamita_id: string; mamita_name: string
  tipo: TipoEvento; tipo_otro: string; personas: number; servicio: 'cocinera' | 'preparada'; menu: EventoItem[]
  fecha: string; hora: string; zona: string; direccion: string; telefono: string; notas: string
  lat: number | null; lng: number | null; km: number | null
  subtotal: number; delivery_cost: number; comision: number; total: number
  status: EstadoEvento; motivo: string; payment_method: '' | 'yape_manual' | 'plin_manual' | 'efectivo'; voucher_url: string; codigo_pago?: string; paid_at: string | null; created_at: string
}
export interface NuevoEvento {
  mamita_id: string; tipo: TipoEvento; tipo_otro?: string; personas: number; servicio: 'cocinera' | 'preparada'
  menu: { dish_id: string; qty: number }[]; fecha: string; hora: string; zona: string; direccion: string; telefono: string; notas: string
  lat?: number | null; lng?: number | null; cotizacion?: string | null
}

/* ---------- v6.0 · Supervisor MAMAYS ---------- */
export interface SupMamita {
  id: string; full_name: string; email: string; phone: string; zone: string; avatar_url: string; birth_date: string | null; bio: string
  home_description: string; home_photos: string[]; house_rules: string[]; public_zone_label: string; address: string
  yape_name: string; yape_phone: string; plin_name: string | null; plin_phone: string | null
  estado_cuenta: EstadoCuenta; revision_nota: string; registro_enviado_at: string | null; aprobada_at: string | null; created_at: string
  lat: number | null; lng: number | null; rating: number | null; rating_count: number; platos: number; pedidos: number; ventas: number
}
export interface SupComensal {
  id: string; full_name: string; email: string; phone: string; zone: string; address: string; rango_edad: string | null; allergies: string[]
  estado_cuenta: EstadoCuenta; revision_nota: string; created_at: string; pedidos: number; cancelados: number; gastado: number; favoritos: number; monedas: number
}
export interface SupPlato {
  id: string; name: string; mamita_id: string; mamita_name: string; price: number; photo: string; category: string; paused: boolean
  oculto_admin: boolean; oculto_nota: string; destacado: boolean; created_at: string; rating: number | null; vendidos: number
}
export interface SupResena {
  id: string; kind: Review['kind']; rating: number | null; body: string; reply: string; author_name: string; mamita_name: string; dish_name: string | null
  verified: boolean; oculta: boolean; reportada: boolean; motivo_reporte: string; created_at: string
}
export type DestinoBanner = 'platos' | 'eventos' | 'monedas' | 'favoritos'
export interface Banner { id: string; titulo: string; texto: string; imagen: string; boton: string; destino: DestinoBanner; publico: 'comensal' | 'mamita'; activo: boolean; orden: number; created_at?: string }
export interface PremioAdmin extends Reward { active: boolean }
export interface AccionAdmin { id: number; admin_id: string | null; admin_nombre: string; accion: string; objetivo: string; detalle: Record<string, unknown>; created_at: string }
export interface SupervisorDatos {
  mamitas: SupMamita[]; comensales: SupComensal[]; platos: SupPlato[]; resenas: SupResena[]; banners: Banner[]; premios: PremioAdmin[]
  monedas: { por_sol: number; bono_primera: number }; log: AccionAdmin[]
}
export interface PedidoDetalle {
  id: string; delivery_km: number | null; delivery_address: string; delivery_lat: number | null; delivery_lng: number | null; receiver_name: string; receiver_phone: string
  paid_at: string | null; payment_id: string; voucher: boolean; history: { status: OrderStatus; at: string; reason?: string }[]; notes: string
  mamita_lat: number | null; mamita_lng: number | null; aviso_salida_at: string | null; llegada_at: string | null
  codigo_pago?: string; delivery_aliado?: string; delivery_zona?: string; delivery_zona_detectada?: string
}
export type AccionPlato = 'ocultar' | 'mostrar' | 'destacar' | 'quitar_destacado' | 'eliminar'
export type AccionResena = 'ocultar' | 'mostrar' | 'descartar'

/* ===================== v7.0 · REPARTIDOR ALIADO ===================== */
export type MotivoReporte = 'no_responde' | 'direccion_incorrecta' | 'no_esta_listo' | 'otro'
/** Tarjeta de «Pedidos listos» (sin teléfono ni dirección del comensal) */
export interface PedidoListo {
  id: string; code: string; mamita: string; zona_recojo: string; zona_comensal: string; zona_comensal_texto: string
  tramo: number | null; tarifa: number; hora_limite: string; platos: number; listo_at: string | null
  /** 'aceptado' | 'preparando' = «En preparación» (aún no se puede tomar) · 'listo' = se puede tomar */
  estado: OrderStatus; puede_tomar: boolean
  /** ruta previa aproximada (sin la dirección exacta del comensal) */
  km: number | null; cocina_aprox: { lat: number; lng: number } | null; destino_aprox: { lat: number; lng: number } | null
  /** v7.1 · el comensal ya pagó el delivery */
  delivery_pagado?: boolean
}
/** El pedido que el repartidor tomó: aquí sí van la dirección y el teléfono (mientras esté activo) */
export interface MiRuta {
  id: string; code: string; status: OrderStatus; mamita: string; mamita_direccion: string; mamita_telefono: string; zona_recojo: string
  cocina_lat: number | null; cocina_lng: number | null; comensal: string; comensal_telefono: string; comensal_direccion: string
  comensal_lat: number | null; comensal_lng: number | null; zona_comensal: string; notas: string
  tramo: number | null; tarifa: number; tomado_at: string | null; hora_recojo: string | null; platos: number
  /** v7.1 · pago del delivery (constancia), llegada y confirmación del comensal */
  delivery_pagado_at?: string | null; delivery_codigo_pago?: string; delivery_voucher?: string
  llegada_at?: string | null; recibido_comensal_at?: string | null
  foto_entrega?: string; foto_entrega_at?: string | null
}
/** v7.3 · pago del delivery que le llegó al repartidor */
export interface PagoRecibido { id: string; code: string; comensal: string; monto: number; codigo: string; pagado_at: string; voucher: string; status: OrderStatus; zona: string }
export interface EntregaHist { id: string; code: string; mamita: string; zona_comensal: string; hora_recojo: string | null; hora_entrega: string | null; tarifa: number; tramo: number | null; a_tiempo: boolean; pagado?: boolean; comensal_confirmo?: boolean; mamita_confirmo?: boolean }
export interface ResumenRepartidor { entregas: number; total_tarifas: number; a_tiempo: number; puntualidad: number | null }
export interface RepartidorAdmin {
  id: string; full_name: string; phone: string; aliado: string; placa: string; estado_cuenta: EstadoCuenta; created_at: string
  entregas: number; a_tiempo: number; tarifas: number; activo: string | null
}
export interface ReporteReparto { id: number; code: string; motivo: MotivoReporte; nota: string; resuelto: boolean; repartidor: string; created_at: string }
/** v7.1 · registro de fotos de entrega para el supervisor */
export interface FotoEntregaAdmin { id: string; code: string; foto: string; foto_at: string; hora_entrega: string | null; repartidor: string; aliado: string; mamita: string; comensal: string; direccion: string; recibido_comensal_at: string | null; entrega_mamita_at: string | null }
export interface AdminRepartidores { repartidores: RepartidorAdmin[]; reportes: ReporteReparto[]; entregas_aliados: number; entregas_a_tiempo: number; fotos_entrega?: FotoEntregaAdmin[] }
export type Ubicacion = { lat: number; lng: number } | null
