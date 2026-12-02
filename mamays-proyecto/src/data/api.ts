import type {
  AdminDatos, AppNotification, CierreModo, EstadoPedidos, InteraccionTipo, Reputacion, Dish, DishView, MamitaPublic, MisMonedas, Order, OrderStatus, PayInput, PayResult, PlaceOrderInput, PlaceOrdersInput,
  PointsEntry, Profile, RankRow, Redemption, Review, ReviewsInput, Reward, Role, SignUpInput, Contacto } from '../lib/types'

export type ImageKind = 'dish' | 'avatar' | 'home' | 'voucher'

/** Contrato único: la app no sabe si habla con Supabase o con el modo demo. */
export interface Api {
  mode: 'demo' | 'supabase'
  /** Pagos en línea: demo (simulados), mercadopago (reales) o none (solo constancia/efectivo) */
  onlinePayments: 'demo' | 'mercadopago' | 'none'
  mercadoPagoPublicKey: string

  // Sesión
  currentProfile(): Promise<Profile | null>
  signIn(email: string, password: string): Promise<Profile>
  signUp(input: SignUpInput): Promise<{ profile: Profile | null; needsConfirmation: boolean }>
  signOut(): Promise<void>
  resetPassword(email: string): Promise<void>
  /** Recuperar contraseña con el CÓDIGO que llega al correo (funciona en el APK, en la web y en el archivo HTML) */
  verificarCodigoRecuperacion(email: string, codigo: string): Promise<void>
  /** Cambia la contraseña de la sesión actual (después del código o del enlace del correo) */
  cambiarContrasena(nueva: string): Promise<Profile>
  updateProfile(patch: Partial<Profile>): Promise<Profile>

  // Catálogo público
  listDishes(): Promise<DishView[]>
  getDish(id: string): Promise<DishView | null>
  listMamitas(): Promise<MamitaPublic[]>
  getMamita(id: string): Promise<MamitaPublic | null>

  // Mamita
  listMyDishes(): Promise<DishView[]>
  saveDish(d: Partial<Dish>): Promise<Dish>
  deleteDish(id: string): Promise<void>
  uploadImage(kind: ImageKind, blob: Blob): Promise<string>
  resolveImage(kind: ImageKind, ref: string): Promise<string>

  // Pedidos
  placeOrder(input: PlaceOrderInput): Promise<string>
  /** Varias mamitas a la vez: crea un pedido por mamita (todo o nada) y devuelve sus ids */
  placeOrders(input: PlaceOrdersInput): Promise<string[]>
  /** Todos los pedidos del mismo grupo (o solo ese pedido) */
  getOrderGroup(id: string): Promise<Order[]>
  submitVoucher(orderId: string, voucherRef: string): Promise<void>
  listMyOrders(): Promise<Order[]>
  getOrder(id: string): Promise<Order | null>
  setOrderStatus(id: string, status: OrderStatus, reason?: string): Promise<void>
  /** Calificación tras la entrega: mamita + cada plato (compra verificada) */
  submitReviews(orderId: string, input: ReviewsInput): Promise<void>

  // Comentarios y reseñas
  listReviews(filter: { dishId?: string; mamitaId?: string }): Promise<Review[]>
  addComment(dishId: string, body: string): Promise<void>
  deleteComment(id: string): Promise<void>
  replyReview(id: string, reply: string): Promise<void>

  // Pagos en línea (Yape con código de aprobación / tarjeta con 3-D Secure)
  payOnline(orderId: string, input: PayInput): Promise<PayResult>
  /** Tras la verificación 3-D Secure: en demo valida el código; con Mercado Pago consulta el estado */
  confirmChallenge(orderId: string, code?: string): Promise<PayResult>

  /** Hora OFICIAL del servidor (zona Perú) y si se puede pedir (cierre configurable) */
  estadoPedidos(): Promise<EstadoPedidos>
  /** Yape: pasar de “código de aprobación” a “subir constancia” (todo el grupo) */
  usarConstancia(orderId: string): Promise<void>
  /** La mamita califica al comensal (tenedores) tras entregar */
  calificarComensal(orderId: string, rating: number, body?: string): Promise<void>
  /** La mamita avisa que el delivery llegó a la dirección (solo después de la salida) */
  avisarLlegada(orderId: string): Promise<void>
  /** Tiempo real: llama a cb apenas llega algo nuevo para este usuario (aviso, cambio de estado…). Devuelve cómo dejar de escuchar. */
  suscribirCambios(cb: () => void): () => void
  /** Promedio de tenedores de comensales (para la mamita o el propio comensal) */
  reputacion(ids: string[]): Promise<Record<string, Reputacion>>
  /** Pedidos ya calificados por la mamita (tenedores) */
  misCalificacionesAComensales(): Promise<Record<string, number>>
  /** Guarda una interacción de la app (ver plato, agregar al carrito…) */
  registrarInteraccion(tipo: InteraccionTipo, ref?: string, detalle?: Record<string, unknown>): void

  // Administrador (panel de ventas)
  adminSetCierre(modo: CierreModo, hora?: string): Promise<EstadoPedidos>
  adminDatos(desde: string, hasta: string): Promise<AdminDatos>
  adminSetComision(pct: number): Promise<number>
  /** % de comisión de MAMAYS (mínimo 2 %) */
  comisionPct(): Promise<number>
  /** v3.0: comisión fija por plato (S/ 3 por defecto) */
  comisionPlato(): Promise<number>
  adminSetComisionPlato(monto: number): Promise<number>
  /** contacto del equipo para la guía de las mamás */
  contacto(): Promise<Contacto>
  adminSetContacto(c: Contacto): Promise<void>
  /** El admin pone una contraseña nueva a una cuenta (busca por correo o por celular) */
  adminRestablecerClave(dato: string, nueva: string): Promise<{ nombre: string; rol: string; ingresa_con: string }>

  // Monedas Mamays
  misMonedas(): Promise<MisMonedas>
  listPoints(): Promise<PointsEntry[]>
  listRewards(): Promise<Reward[]>
  redeemReward(rewardId: string): Promise<Redemption>
  listRedemptions(): Promise<Redemption[]>
  ranking(role: Role): Promise<RankRow[]>

  // Avisos y favoritos
  listNotifications(): Promise<AppNotification[]>
  markNotificationsRead(): Promise<void>
  listFavorites(): Promise<string[]>
  toggleFavorite(dishId: string): Promise<boolean>
}

/** Traduce los códigos de error del servidor a mensajes para el usuario */
export function mensajeError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e ?? '')
  if (raw.includes('profiles_house_rules')) return 'Revisa tus normas: hasta 12, y cada una entre 3 y 120 letras.'
  const [code, extra] = raw.split(':').map((x) => x.trim())
  const map: Record<string, string> = {
    SIN_STOCK: `Ya no quedan porciones suficientes de ${extra ?? 'ese plato'}.`,
    PLATO_PAUSADO: `${extra ?? 'El plato'} está pausado por la mamita.`,
    SOLO_RECOJO: `${extra ?? 'Este plato'} solo está disponible para recojo.`,
    SOLO_DELIVERY: `${extra ?? 'Este plato'} solo está disponible por delivery.`,
    PLATOS_DE_OTRA_MAMITA: 'Tu carrito solo puede tener platos de una misma mamita.',
    FALTA_DIRECCION: 'Indica la dirección de entrega para el delivery.',
    CARRITO_VACIO: 'Tu carrito está vacío.',
    RESERVA_VENCIDA: 'Pasaron los 15 minutos de reserva. Vuelve a hacer tu pedido.',
    FALTA_CONSTANCIA: 'Adjunta la captura de tu pago.',
    TRANSICION_NO_PERMITIDA: 'Ese cambio de estado ya no es posible.',
    YA_VALORADO: 'Ya valoraste este pedido.',
    SOLO_COMENSALES: 'Solo las cuentas de comensal pueden hacer pedidos.',
    NO_AUTENTICADO: 'Tu sesión terminó. Vuelve a ingresar.',
    'Invalid login credentials': 'Correo o contraseña incorrectos.',
    'Token has expired or is invalid': 'El código no es correcto o ya venció. Pide uno nuevo.',
    'New password should be different from the old password.': 'La nueva contraseña debe ser distinta a la anterior.',
    'email rate limit exceeded': 'Supabase ya envió el máximo de correos de esta hora (plan gratis). Pide ayuda al equipo MAMAYS o intenta en 1 hora.',
    over_email_send_rate_limit: 'Supabase ya envió el máximo de correos de esta hora (plan gratis). Pide ayuda al equipo MAMAYS o intenta en 1 hora.',
    CLAVE_CORTA: 'La contraseña nueva necesita mínimo 6 caracteres.',
    DATO_INVALIDO: 'Escribe un correo o un celular de 9 dígitos.',
    CUENTA_NO_EXISTE: 'No hay ninguna cuenta con ese correo o celular.',
    VARIAS_CUENTAS: 'Hay varias cuentas con ese celular: búscala por su correo.',
    CODIGO_INVALIDO: 'El código no es correcto o ya venció. Pide uno nuevo.',
    SIN_SESION_RECUPERACION: 'Primero escribe el código que te llegó al correo.',
    'User already registered': 'Ya existe una cuenta con ese correo.',
    'Email not confirmed': 'Confirma tu correo antes de ingresar (revisa tu bandeja de entrada).',
    'Failed to fetch': 'Sin conexión. Revisa tu internet e inténtalo otra vez.',
    PAGO_INVALIDO: 'Ese medio de pago no está disponible.',
    TERMINOS_REQUERIDOS: 'Para comer en el hogar de la mamita debes aceptar los términos de seguridad y convivencia.',
    SIN_COMER_EN_CASA: `${extra ?? 'Este plato'} no está disponible para comer en el hogar de la mamita.`,
    COMENSALES_INVALIDOS: 'Pueden ir de 1 a 6 personas.',
    EXTRA_INVALIDO: `Uno de los extras de ${extra ?? 'tu plato'} ya no está disponible.`,
    COMENTARIO_VACIO: 'Escribe tu comentario.',
    DEMASIADOS_COMENTARIOS: 'Ya comentaste mucho hoy. Inténtalo mañana.',
    PLATO_NO_ESTA_EN_EL_PEDIDO: 'Ese plato no estaba en tu pedido.',
    AUN_NO_ENTREGADO: 'Podrás calificar cuando el pedido esté entregado.',
    EN_CASA_UNA_MAMITA: 'Comer en el hogar es con una sola mamita. Deja en el carrito solo sus platos.',
    YAPE_MANUAL_UNA_MAMITA: 'Yape con constancia se paga a una sola mamita. Elige Yape en línea, tarjeta o efectivo.',
    DEMASIADAS_MAMITAS: 'Puedes pedir a 5 mamitas como máximo a la vez.',
    MAMITA_REPETIDA: 'Hay un problema con tu carrito. Vuelve a intentarlo.',
    CUPON_INVALIDO: 'Ese cupón ya no está disponible.',
    CUPON_SOLO_DELIVERY: 'El cupón “Delivery gratis” solo sirve para pedidos con delivery.',
    PEDIDOS_CERRADOS: 'Pedidos cerrados. Vuelve mañana antes de las 10:00 a. m.',
    COMISION_INVALIDA: 'La comisión por plato debe estar entre S/ 0 y S/ 20.',
    CONTACTO_INVALIDO: 'Revisa el contacto: textos más cortos.',
    AUN_NO_SALE: 'Primero marca que el pedido salió; luego podrás avisar la llegada.',
    YA_AVISADO: 'Ya avisaste la llegada de este pedido.',
    NORMAS_INVALIDAS: 'Revisa tus normas: hasta 12, y cada una entre 3 y 120 letras.',
    VALORACION_INVALIDA: 'Elige de 1 a 5.',
    HORA_INVALIDA: 'Escribe la hora como HH:MM (por ejemplo 10:00).',
    MODO_INVALIDO: 'Opción de cierre no válida.',
    SOLO_ADMIN: 'Esta sección es solo para el administrador.',
    COMISION_MINIMA: 'La comisión no puede ser menor a 2 %.',
    COMISION_MAXIMA: 'La comisión no puede ser mayor a 30 %.',
    SALDO_INSUFICIENTE: 'Aún no tienes monedas suficientes para este premio.',
    PREMIO_NO_EXISTE: 'Ese premio ya no está disponible.',
    UBICACION_DENEGADA: 'No diste permiso de ubicación. Actívalo en Ajustes → Apps → MAMAYS → Permisos → Ubicación.',
    UBICACION_NO_DISPONIBLE: 'No pudimos obtener tu ubicación. Activa el GPS e inténtalo de nuevo.',
    UBICACION_INVALIDA: 'La ubicación no es válida. Vuelve a marcarla.',
    CODIGO_INCORRECTO: `Código incorrecto.${extra ? ` Te quedan ${extra} intentos.` : ''}`,
  }
  for (const k of Object.keys(map)) if (raw.includes(k) || code === k) return map[k]
  if (/Password should be at least/i.test(raw)) return 'La contraseña debe tener al menos 6 caracteres.'
  if (/rate limit/i.test(raw)) return 'Demasiados intentos. Espera un minuto.'
  return raw || 'Ocurrió un error inesperado.'
}
