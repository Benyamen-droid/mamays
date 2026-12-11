import { Capacitor } from '@capacitor/core'
import type {
  AdminDatos, AppNotification, CierreModo, EstadoPedidos, InteraccionTipo, Reputacion, Dish, DishView, MamitaPublic, MisMonedas, Order, OrderStatus, PayInput, PayResult, PlaceOrderInput, PlaceOrdersInput,
  PointsEntry, Profile, RankRow, Redemption, Review, ReviewsInput, Reward, Role, SignUpInput, Contacto, Mensaje, Conversacion, ResultadoDelivery, TramoTarifa, EstadoEvento, Evento, NuevoEvento,
  EstadoCuenta, Banner, SupervisorDatos, PedidoDetalle, AccionPlato, AccionResena, PremioAdmin, AdminCalificaciones, AdminReclamos, CategoriaReclamo, Reclamo, SolucionReclamo,
  PedidoListo, MiRuta, EntregaHist, PagoRecibido, ResumenRepartidor, AdminRepartidores, MotivoReporte, Ubicacion } from '../lib/types'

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
  submitVoucher(orderId: string, voucherRef: string, codigo?: string): Promise<void>
  listMyOrders(): Promise<Order[]>
  getOrder(id: string): Promise<Order | null>
  setOrderStatus(id: string, status: OrderStatus, reason?: string): Promise<void>
  /** v5.0: quitar un pedido terminado del historial del comensal */
  ocultarPedido(id: string): Promise<void>
  // v5.0 · Pedidos para eventos
  crearEvento(e: NuevoEvento): Promise<string>
  misEventos(): Promise<Evento[]>
  eventoEstado(id: string, status: EstadoEvento, extra?: { motivo?: string; payment_method?: 'yape_manual' | 'plin_manual'; voucher?: string; codigo?: string }): Promise<void>
  /** v5.0: costo de delivery por distancia (ruta real); null si no se puede calcular */
  cotizarDelivery(input: { mamita_ids: string[]; lat?: number | null; lng?: number | null; direccion?: string; zona?: string }): Promise<ResultadoDelivery | null>
  tarifaDelivery(): Promise<TramoTarifa[]>
  adminSetTarifaDelivery(tabla: TramoTarifa[]): Promise<void>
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
  /** v7.0 · Ollita IA: responde dudas de la mamita (IA del servidor si está conectada; si no, respuestas guardadas) */
  /* ---------- v7.0 · Repartidor aliado ---------- */
  /** Pestaña «Pedidos»: listos para recoger de su aliado, que nadie tomó (sin teléfono ni dirección del comensal) */
  repartidorListos(): Promise<PedidoListo[]>
  /** «Tomar pedido»: se asigna a este repartidor y desaparece para los demás */
  repartidorTomar(orderId: string): Promise<void>
  /** Pestaña «En ruta»: el pedido que tomó (con dirección y teléfono mientras esté activo) */
  repartidorMiRuta(): Promise<MiRuta | null>
  /** «Recogí»: hora + ubicación → En camino (aviso de salida al comensal, una vez) */
  repartidorRecogi(orderId: string, ubicacion: Ubicacion): Promise<void>
  /** «Entregué»: hora + ubicación → Entregado (habilita la calificación). Solo después de «Recogí» */
  repartidorEntregue(orderId: string, ubicacion: Ubicacion): Promise<void>
  /** «Reportar problema»: alerta al equipo */
  repartidorReportar(orderId: string, motivo: MotivoReporte, nota: string): Promise<void>
  /** Mientras va «En camino», la app manda la ubicación del repartidor (comensal y mamá ven el avance) */
  repartidorPosicion(lat: number, lng: number): Promise<'ok' | 'llego'>
  /** v7.1 · «Llegué»: avisa al comensal y a la mamita (con vibración); el GPS lo hace solo a ~100 m del destino */
  repartidorLlegue(orderId: string, ubicacion: Ubicacion): Promise<void>
  /** v7.1 · el comensal le envía al repartidor la constancia del pago del delivery */
  comensalPagarDelivery(orderId: string, voucherRef: string, codigo: string): Promise<void>
  /** v7.1 · «Ya me entregaron el pedido» (comensal) */
  comensalConfirmarRecibido(orderId: string): Promise<void>
  /** v7.1 · «Pedido entregado» (mamita), después de que el repartidor lo entregó */
  mamitaConfirmarEntrega(orderId: string): Promise<void>
  /** v7.1 · foto de evidencia de la entrega (le llega al comensal, a la mamita y al equipo con fecha y hora) */
  repartidorFotoEntrega(orderId: string, fotoRef: string): Promise<void>
  repartidorHistorial(dias: number): Promise<EntregaHist[]>
  /** v7.3 · constancias de pago del delivery que le mandaron los comensales (más recientes primero) */
  repartidorPagos(dias: number): Promise<PagoRecibido[]>
  /** El repartidor elige su servicio (una sola vez): el número de Nodo solo puede ser Nodo y el de DeliBoy solo DeliBoy */
  repartidorElegirAliado(aliado: 'nodo' | 'deliboy'): Promise<Profile>
  repartidorResumen(): Promise<ResumenRepartidor>
  adminRepartidores(): Promise<AdminRepartidores>
  adminRepartidorEstado(id: string, estado: 'activa' | 'suspendida', nota?: string): Promise<void>
  adminReporteResuelto(id: number): Promise<void>
  preguntarOllita(pregunta: string, historial: { rol: 'mamita' | 'ollita'; texto: string }[]): Promise<{ texto: string; ir?: { texto: string; ruta: string }; fuente: 'ia' | 'local' }>
  /** Tiempo real: llama a cb apenas llega algo nuevo para este usuario (aviso, cambio de estado…). Devuelve cómo dejar de escuchar. */
  suscribirCambios(cb: () => void): () => void
  /** Promedio de tenedores de comensales (para la mamita o el propio comensal) */
  reputacion(ids: string[]): Promise<Record<string, Reputacion>>
  /** Pedidos ya calificados por la mamita (tenedores) */
  misCalificacionesAComensales(): Promise<Record<string, number>>
  // v4.1 · La mamita entra con su CELULAR aunque se haya registrado con correo (y recupera con el código de SU correo)
  ingresarConCelular(celular: string, clave: string): Promise<Profile>
  recuperarPorCelular(celular: string): Promise<{ modo: 'correo' | 'whatsapp' | 'no_existe'; pista?: string }>
  verificarCodigoCelular(celular: string, codigo: string): Promise<void>
  // v4.2 · Código por SMS al celular de la mamita (lo envía Supabase con su proveedor de SMS)
  /** 'enviado' = SMS en camino · 'no_existe' = ese celular no es de una mamita · 'sin_sms' = aún no hay proveedor de SMS configurado */
  enviarCodigoSms(celular: string): Promise<'enviado' | 'no_existe' | 'sin_sms'>
  verificarCodigoSms(celular: string, codigo: string): Promise<void>
  // v4.0 · Chat comensal ↔ mamita y cumpleaños
  misConversaciones(): Promise<Conversacion[]>
  listMensajes(comensalId: string, mamitaId: string): Promise<Mensaje[]>
  enviarMensaje(m: { comensal_id: string; mamita_id: string; body: string; dish_id?: string | null }): Promise<void>
  marcarLeidos(otroId: string): Promise<void>
  /** Tiempo real: avisa apenas llega un mensaje nuevo */
  suscribirMensajes(cb: () => void): () => void
  /** Si hoy es su cumpleaños (hora de Perú) regala 20 monedas una vez al año */
  regaloCumpleanos(): Promise<boolean>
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
  // v6.0 · Alta de mamitas y Supervisor MAMAYS
  /** La mamita envía su registro completo para la única revisión inicial */
  enviarRegistroMamita(): Promise<EstadoCuenta>
  /** Banners activos del inicio */
  bannersActivos(publico?: 'comensal' | 'mamita'): Promise<Banner[]>
  reportarResena(id: string, motivo: string): Promise<void>
  adminSupervisor(): Promise<SupervisorDatos>
  adminPedidosDetalle(desde: string, hasta: string): Promise<PedidoDetalle[]>
  adminCuentaEstado(id: string, estado: 'activa' | 'observada' | 'suspendida', nota?: string): Promise<void>
  adminPlato(id: string, accion: AccionPlato, nota?: string): Promise<void>
  adminResena(id: string, accion: AccionResena): Promise<void>
  /** v7.1 · calificaciones pendientes/revisadas y promedio de satisfacción */
  adminCalificaciones(): Promise<AdminCalificaciones>
  /** v7.1 · aprobar o rechazar una calificación o comentario */
  adminModerarResena(id: string, decision: 'aprobar' | 'rechazar', motivo?: string): Promise<void>
  /** v7.1 · la administradora envía AHORA la alerta «¡Revisa tus pedidos!» (además de la automática de las 11:30) */
  adminAlertaRevisarAhora(): Promise<number>
  /** v7.2 · solo en la DEMO (sin Supabase): pedidos de ejemplo para practicar la cuenta del repartidor */
  readonly demo?: boolean
  demoPedidoRepartidor?(paso: 'listo' | 'preparando' | 'entregado' | ('listo' | 'preparando' | 'entregado')[]): Promise<void>
  /** v7.2 · la mamita cierra sus pedidos de hoy (true) o sigue recibiendo (false) */
  mamitaCerrarPedidos(cerrar: boolean): Promise<void>
  /** v7.2 · la administradora cierra como «Entregado» un pedido que el repartidor no marcó */
  adminMarcarEntregado(orderId: string, nota?: string): Promise<void>
  /** v7.1 · la calificación que el comensal dejó en su pedido (con su estado de aprobación) */
  miCalificacion(orderId: string): Promise<Review | null>
  /** v7.1 · reclamos: el comensal reporta un problema de un pedido entregado (los datos del pedido se toman solos) */
  reportarProblema(orderId: string, categoria: CategoriaReclamo, comentario: string, fotoRef: string): Promise<string>
  misReclamos(): Promise<Reclamo[]>
  adminReclamos(): Promise<AdminReclamos>
  adminResponderReclamo(id: string, respuesta: string, solucion: SolucionReclamo, detalle: string): Promise<void>
  adminCerrarReclamo(id: string): Promise<void>
  adminGuardarBanner(b: Partial<Banner>): Promise<string>
  adminBorrarBanner(id: string): Promise<void>
  adminGuardarPremio(p: Partial<PremioAdmin>): Promise<string>
  adminSetMonedas(porSol: number, bono: number): Promise<void>
  adminEnviarAviso(publico: 'comensal' | 'mamita' | 'todos', titulo: string, cuerpo: string): Promise<number>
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
  const espera = raw.match(/only request this after (\d+) seconds/i)
  if (espera) return `Por seguridad, espera ${espera[1]} segundos antes de pedir otro código.`
  if (/Password should contain at least one character/i.test(raw)) return 'La contraseña debe tener al menos una letra minúscula, una MAYÚSCULA y un número (ej. Olla2026).'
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
    'Password should contain at least one character of each': 'La contraseña debe tener al menos una letra minúscula, una MAYÚSCULA y un número (ej. Olla2026).',
    CLAVE_CORTA: 'La contraseña nueva necesita mínimo 6 caracteres.',
    DATO_INVALIDO: 'Escribe un correo o un celular de 9 dígitos.',
    CUENTA_NO_EXISTE: 'No hay ninguna cuenta con ese correo o celular.',
    VARIAS_CUENTAS: 'Hay varias cuentas con ese celular: búscala por su correo.',
    SMS_ESPERA: 'Ya te enviamos un SMS hace poco. Espera un minuto antes de pedir otro.',
    PERSONAS_INVALIDAS: 'El evento es para 5 a 200 personas.',
    eventos_personas_check: 'El evento es para 5 a 200 personas.',
    PLATOS_INSUFICIENTES: 'Agrega platitos para todas las personas del evento.',
    FECHA_EVENTO_INVALIDA: 'Elige una fecha desde mañana y hasta 3 meses más.',
    EVENTO_SIN_MENU: 'Elige al menos un platito para tu evento.',
    EVENTO_NO_EXISTE: 'No encontramos ese evento.',
    REGISTRO_INCOMPLETO: ({ nombre: 'Escribe tu nombre completo.', foto: 'Sube una foto tuya.', fecha_nacimiento: 'Escribe tu fecha de nacimiento.', zona: 'Elige tu zona.',
      presentacion: 'Cuéntanos un poquito de ti (al menos 20 letras).', cobro: 'Escribe tu número de Yape o Plin (9 dígitos).', titular: 'Escribe el nombre del titular de tu Yape o Plin.',
      cocina: 'Cuéntanos cómo es tu cocina (al menos 10 letras).' } as Record<string, string>)[extra ?? ''] ?? 'Completa todos tus datos.',
    MAMITA_MENOR_DE_EDAD: 'Para vender en MAMAYS debes ser mayor de edad.',
    REGISTRO_YA_ENVIADO: 'Tu registro ya está en revisión. Te avisaremos apenas lo aprueben.',
    MAMITA_NO_DISPONIBLE: 'Esta mamita no está recibiendo pedidos por ahora.',
    SOLO_REPARTIDOR: 'Esta pantalla es solo para repartidores aliados.',
    REPARTIDOR_NUMERO_NO_AUTORIZADO: 'Usa el número de tu servicio: Nodo Delivery 924 666 206 o DeliBoy 994 323 818.',
    ALIADO_NO_CORRESPONDE: `Este número es de ${extra === 'nodo' ? 'Nodo Delivery' : 'DeliBoy'}. Elige ese servicio.`,
    ALIADO_YA_ELEGIDO: 'Ya elegiste tu servicio. Si te equivocaste, escribe al equipo MAMAYS.',
    ALIADO_INVALIDO: 'Elige Nodo Delivery o DeliBoy.',
    REPARTIDOR_NO_ACTIVO: 'Tu cuenta de repartidor aún no está activa. El equipo MAMAYS la revisará pronto.',
    YA_TIENES_PEDIDO: 'Ya tienes un pedido en ruta. Entrégalo primero para tomar otro.',
    PEDIDO_YA_TOMADO: 'Otro repartidor ya tomó este pedido.',
    PEDIDO_NO_DISPONIBLE: 'Este pedido ya no está disponible.',
    NO_ES_TU_PEDIDO: 'Este pedido no está a tu nombre.',
    PRIMERO_RECOGI: 'Primero marca «Recogí» cuando tengas el pedido en tus manos.',
    LO_LLEVA_EL_REPARTIDOR: 'Un repartidor aliado ya tomó este pedido: él marca «En camino» y «Entregado».',
    MOTIVO_INVALIDO: 'Elige un motivo.',
    PAGO_SOLO_PLIN_MAMAYS: 'Ahora todos los pagos se hacen por Yape o Plin al número de MAMAYS. Actualiza la app e inténtalo otra vez.',
    ELIGE_ALIADO_DELIVERY: 'Elige quién te lleva el pedido: Nodo Delivery o DeliBoy.',
    ELIGE_ZONA_DELIVERY: 'Elige la zona de tu dirección para calcular el delivery.',
    ALIADO_SIN_COBERTURA: 'Ese servicio de delivery no llega a tu zona. Elige DeliBoy u otra zona.',
    FALTA_CODIGO_PAGO: 'Escribe el código de verificación (o número de operación) que aparece en tu constancia de Yape o Plin.',
    CUENTA_SUSPENDIDA: 'Tu cuenta está suspendida. Escríbenos si crees que es un error.',
    FALTA_MOTIVO: 'Escribe el motivo (al menos 5 letras).',
    ESTADO_INVALIDO: 'Ese cambio de estado no es posible.',
    REGISTRO_SIN_ENVIAR: 'Esta mamita aún no termina su registro.',
    PLATO_CON_PEDIDOS: 'Este platito ya tiene pedidos: mejor ocúltalo (no se puede borrar).',
    PLATO_OCULTO: 'Primero vuelve a mostrar el platito.',
    PREMIO_INVALIDO: 'Revisa el premio: nombre, costo en monedas (1 a 10 000) y, si es descuento, de S/ 1 a S/ 50.',
    REGLA_MONEDAS_INVALIDA: 'Las monedas por sol van de 0 a 10, y el bono de 0 a 500.',
    AVISO_INVALIDO: 'El título va de 3 a 80 letras y el mensaje hasta 300.',
    RESENA_NO_EXISTE: 'Esa opinión ya no existe.',
    BANNER_NO_EXISTE: 'Ese banner ya no existe.',
    banners_titulo_check: 'El título del banner va de 3 a 70 letras.',
    banners_texto_check: 'El texto del banner va hasta 140 letras.',
    FUERA_DE_ZONA: 'Esa dirección está fuera de la zona de delivery de la mamita. Prueba con recojo o con otra dirección.',
    TARIFA_INVALIDA: 'Revisa la tabla: los km deben ir de menos a más y los precios entre S/ 0 y S/ 50.',
    PEDIDO_EN_CURSO: 'Ese pedido aún está en curso: puedes cancelarlo, pero no quitarlo del historial.',
    rango_edad_valido: 'Elige tu rango de edad.',
    CHAT_INVALIDO: 'El chat es solo entre un comensal y su mamita.',
    nutricion_valida: 'Revisa lo que aporta tu platito: números entre 0 y 2000.',
    birth_date_valida: 'Revisa tu fecha de nacimiento.',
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
    EN_CASA_UNA_MAMITA: 'Comer en casa de mamita es con una sola mamita. Deja en el carrito solo sus platos.',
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
    SIN_DELIVERY_ALIADO: 'Este pedido no es con delivery de un aliado.',
    DELIVERY_YA_PAGADO: 'Ya enviaste el pago del delivery de este pedido.',
    AUN_NO_LLEGA: 'Podrás confirmar cuando tu pedido esté listo o en camino.',
    MAMITA_CERRO_HOY: 'Esta mamita ya cerró sus pedidos por hoy. ¡Vuelve mañana! 🍲',
    SOLO_MAMITAS: 'Solo las mamitas pueden hacer esto.',
    YA_CONFIRMADO: 'Ya confirmaste esta entrega.',
    ELIGE_PROBLEMA: 'Elige qué pasó con tu pedido.',
    FALTA_COMENTARIO: 'Cuéntanos brevemente qué pasó.',
    RECLAMO_YA_ENVIADO: 'Ya enviaste un reporte de este pedido.',
    RECLAMO_NO_EXISTE: 'Ese reclamo ya no existe.',
    RECLAMO_CERRADO: 'Este reclamo ya está cerrado.',
    RESPONDE_PRIMERO: 'Primero responde al cliente y registra la solución.',
    FALTA_RESPUESTA: 'Escribe la respuesta para el cliente.',
    ELIGE_SOLUCION: 'Elige la solución ofrecida.',
    FALTA_DETALLE_SOLUCION: 'Describe la otra solución.',
    FALTA_FOTO: 'Toma o elige la foto del pedido entregado.',
    FOTO_FUERA_DE_TIEMPO: 'Ya pasó más de un día desde la entrega: no se puede agregar la foto.',
    NORMAS_INVALIDAS: 'Revisa tus normas: hasta 12, y cada una entre 3 y 120 letras.',
    VALORACION_INVALIDA: 'Elige de 1 a 5.',
    HORA_INVALIDA: 'Escribe la hora como HH:MM (por ejemplo 10:00).',
    MODO_INVALIDO: 'Opción de cierre no válida.',
    SOLO_ADMIN: 'Esta sección es solo para el administrador.',
    COMISION_MINIMA: 'La comisión no puede ser menor a 2 %.',
    COMISION_MAXIMA: 'La comisión no puede ser mayor a 30 %.',
    SALDO_INSUFICIENTE: 'Aún no tienes monedas suficientes para este premio.',
    PREMIO_NO_EXISTE: 'Ese premio ya no está disponible.',
    UBICACION_DENEGADA: Capacitor.isNativePlatform() ? 'Te abrimos los ajustes: toca «Permisos» → «Ubicación» → «Permitir» y vuelve a MAMAYS.' : 'No diste permiso de ubicación: toca el candado 🔒 junto a la dirección → «Ubicación» → «Permitir».',
    UBICACION_INSEGURA: 'Abriste MAMAYS como archivo y así el celular no da la ubicación. Ábrela desde su enlace web (https://…) o la app instalada.',
    UBICACION_NO_DISPONIBLE: Capacitor.isNativePlatform() ? 'Tu GPS está apagado: te abrimos los ajustes, activa «Usar ubicación» y vuelve.' : 'No pudimos obtener tu ubicación. Activa el GPS e inténtalo de nuevo.',
    UBICACION_INVALIDA: 'La ubicación no es válida. Vuelve a marcarla.',
    CODIGO_INCORRECTO: `Código incorrecto.${extra ? ` Te quedan ${extra} intentos.` : ''}`,
  }
  for (const k of Object.keys(map)) if (raw.includes(k) || code === k) return map[k]
  if (/Password should be at least/i.test(raw)) return 'La contraseña debe tener al menos 6 caracteres.'
  if (/rate limit/i.test(raw)) return 'Demasiados intentos. Espera un minuto.'
  return raw || 'Ocurrió un error inesperado.'
}
