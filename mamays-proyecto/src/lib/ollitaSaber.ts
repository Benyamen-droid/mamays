/* =====================================================================
   v7.0 · OLLITA IA — lo que sabe la asistente de las mamitas.
   1) Si el servidor tiene la IA conectada (Edge Function «ollita-ia» con la clave de Anthropic),
      responde la IA con este mismo conocimiento como guía.
   2) Si no (sin internet, demo o sin clave), responde con esta base de conocimiento.
   ===================================================================== */
import { ALIADOS } from './delivery'
import { PAGO_MAMAYS } from './constants'

export interface Respuesta { texto: string; ir?: { texto: string; ruta: string } }
interface Tema { claves: string[]; texto: string; ir?: { texto: string; ruta: string } }

const nodo = ALIADOS.find((a) => a.id === 'nodo')!, deli = ALIADOS.find((a) => a.id === 'deliboy')!

/** Hechos de MAMAYS (también se le pasan a la IA del servidor) */
export const HECHOS_MAMAYS = [
  'MAMAYS es una app de Puno (Perú) donde mamitas venden platitos caseros a comensales.',
  `Pagos: TODOS los comensales pagan al único número de MAMAYS ${PAGO_MAMAYS.numeroTexto} (${PAGO_MAMAYS.titular}), por Yape o por Plin (es una cuenta Plin y desde Yape también se le puede enviar). El comensal adjunta la captura y el código de verificación. La mamita no registra su Yape ni su Plin: MAMAYS le entrega su parte.`,
  'Comisión de MAMAYS: retiene el 15 % del precio de los platitos; la mamita recibe el 85 %. Si el plato cuesta S/ 15, la mamita recibe S/ 12.75. El delivery del aliado se paga aparte, directo al aliado, y no entra en ese 15 % ni en el abono a la mamita.',
  'Los pedidos están abiertos todo el día. A las 11:30 a. m. la app avisa a la mamita para que revise sus pedidos.',
  'Stock: al publicar o editar un platito, la mamita elige cuántos platos ofrece. Cuando se venden todos sale «agotado». En «Mis platitos» puede subir o bajar el stock con + y −.',
  'Horario de entrega: en cada platito la mamita elige desde y hasta qué hora entrega.',
  `Delivery con aliados: ${nodo.nombre} (${nodo.telefonoTexto}, desde las 9:00 a. m.; Naranja S/ 7, Verde S/ 8, Azul S/ 9, Amarilla S/ 10) y ${deli.nombre} (${deli.telefonoTexto}, 24 horas; S/ 8 urbano, S/ 10 zonas altas, S/ 20 muy alejadas). El comensal elige el aliado y su zona, y le paga el delivery DIRECTO al aliado (Yape o Plin a su número); no pasa por MAMAYS ni es de la mamita. Cuando el pedido está listo, la mamita llama al aliado.`,
  'Estados del pedido: nuevo → aceptado → preparando → listo → en camino → entregado. La mamita revisa la constancia y el código antes de aceptar.',
  '«Comer en casa de mamita»: el comensal va a comer a su casa; acepta normas de seguridad y la dirección se comparte solo cuando la mamita acepta.',
  'Monedas MAMAYS: se ganan con ventas y se canjean por premios.',
  'Compromisos: revisar pedidos a tiempo, entregar puntual, buena presentación del plato y cocina limpia.',
]

const TEMAS: Tema[] = [
  { claves: ['publicar', 'subir plato', 'nuevo plato', 'platito nuevo', 'agregar plato', 'crear plato', 'publico'], texto: 'Para publicar un platito: toca «Publicar mi platito», pon una foto bonita, el nombre, el precio, cuántos platos vas a ofrecer (tu stock), lo que lleva y tu horario de entrega. ¡Y listo, ya lo ven los comensales!', ir: { texto: 'Publicar un platito', ruta: '/mamita/platos/nuevo' } },
  { claves: ['stock', 'porciones', 'cuantos platos', 'cantidad', 'agotado', 'se acabo', 'mas platos'], texto: 'Tu stock es cuántos platos ofreces. Lo eliges al publicar, y en «Mis platitos» lo subes o bajas con + y −. Cuando se venden todos, sale «agotado» solito.', ir: { texto: 'Ir a mis platitos', ruta: '/mamita/platos' } },
  { claves: ['pago', 'pagan', 'cobro', 'cobrar', 'plin', 'yape', 'dinero', 'plata', 'numero', 'deposito', 'mi parte'], texto: `Todos los comensales pagan por Yape o Plin al número de MAMAYS ${PAGO_MAMAYS.numeroTexto}. Tú no necesitas poner tu Yape ni tu Plin. En cada pedido ves la captura y el código de verificación, y MAMAYS te entrega tu parte: el 85 % del precio de tus platitos. El delivery lo paga el comensal directo al aliado.` },
  { claves: ['codigo', 'verificacion', 'constancia', 'captura', 'comprobante', 'voucher'], texto: 'En cada pedido nuevo toca «Ver constancia»: ahí está la captura del Plin y el código de verificación. Si todo está bien, acepta el pedido. Si algo no cuadra, recházalo y explica el motivo.', ir: { texto: 'Ver mis pedidos', ruta: '/mamita/pedidos' } },
  { claves: ['comision', 'cuanto gano', 'cuanto me queda', 'ganancia', 'precio'], texto: 'De cada platito, el 85 % es tuyo y MAMAYS retiene el 15 %. Si tu plato cuesta S/ 15, para ti son S/ 12.75. El delivery lo paga el comensal directo al aliado, aparte. Cuando pones el precio, la app te muestra el cálculo.' },
  { claves: ['delivery', 'reparto', 'repartidor', 'moto', 'nodo', 'deliboy', 'envio', 'llevar'], texto: `El delivery lo hacen nuestros aliados: ${nodo.nombre} (${nodo.telefonoTexto}, desde las 9 a. m.) y ${deli.nombre} (${deli.telefonoTexto}, las 24 horas). El comensal elige uno y le paga el delivery directo, según su zona. Cuando tu pedido esté listo, llama al aliado que eligió: su número sale en el pedido.` },
  { claves: ['zona', 'tarifa', 'naranja', 'verde', 'azul', 'amarilla', 'cuanto cuesta el delivery'], texto: `Las tarifas van por zonas del mapa. ${nodo.nombre}: Naranja S/ 7, Verde S/ 8, Azul S/ 9, Amarilla S/ 10. ${deli.nombre}: S/ 8 en la ciudad, S/ 10 en zonas altas y S/ 20 en zonas muy alejadas.` },
  { claves: ['horario', 'hora', 'entrega', 'entregar', 'a que hora'], texto: 'Los pedidos entran todo el día. En cada platito eliges tu horario de entrega (por ejemplo, de 12:30 a 1:30 p. m.). A las 11:30 a. m. te aviso para que revises tus pedidos.' },
  { claves: ['11:30', 'alerta', 'aviso', 'notificacion', 'campana'], texto: 'Todos los días a las 11:30 a. m. te aparece un aviso para revisar tus pedidos. Tócalo y verás los pendientes para aceptarlos y prepararlos a tiempo.', ir: { texto: 'Ver mis pedidos', ruta: '/mamita/pedidos' } },
  { claves: ['aceptar', 'rechazar', 'pedido nuevo', 'estado', 'preparando', 'listo', 'entregado', 'en camino', 'pedidos'], texto: 'Cuando llega un pedido: revisa la constancia y el código, y toca «Aceptar». Luego márcalo «Preparando», «Listo», y si es delivery, «En camino». Al final, «Entregado». Si no puedes atenderlo, recházalo con el motivo.', ir: { texto: 'Ver mis pedidos', ruta: '/mamita/pedidos' } },
  { claves: ['foto', 'fotos', 'imagen', 'camara'], texto: 'Toma la foto con luz natural, cerquita y desde arriba o un poquito de lado. Limpia el borde del plato. ¡Una foto bonita hace que te pidan más! Al ver tu platito en 3D, se ve igual de nítido que tu foto.' },
  { claves: ['3d', 'tres d', 'girar'], texto: 'En el detalle de cada platito hay un botón «Ver en 3D»: el comensal ve tu plato servido y lo puede girar. Mientras mejor la foto, más nítido se ve.' },
  { claves: ['casa', 'comer en casa', 'mesa', 'visitas', 'normas'], texto: 'Con «Comer en casa de mamita» el comensal viene a comer a tu mesa. Antes acepta normas de seguridad y convivencia, y tu dirección se comparte solo cuando tú aceptas el pedido. Puedes escribir tus propias normas en tu perfil.', ir: { texto: 'Ir a mi perfil', ruta: '/mamita/perfil' } },
  { claves: ['ventas', 'cuanto vendi', 'ganado', 'reporte'], texto: 'En «Ventas» ves lo que vas ganando hoy, en 7 días y en 30 días, tus días con más ventas y tus platitos más vendidos.', ir: { texto: 'Ver mis ventas', ruta: '/mamita/ventas' } },
  { claves: ['monedas', 'premio', 'puntos', 'canjear'], texto: 'Con cada venta ganas monedas MAMAYS. Las canjeas por premios en la sección de monedas. ¡Mientras más vendes, más ganas!' },
  { claves: ['perfil', 'mis datos', 'direccion', 'celular', 'contrasena', 'clave'], texto: 'En «Mi perfil» cambias tu foto, tu presentación, tu cocina y tu ubicación. Si olvidaste tu contraseña, en el inicio toca «¿Olvidaste tu contraseña?».', ir: { texto: 'Ir a mi perfil', ruta: '/mamita/perfil' } },
  { claves: ['mensaje', 'chat', 'hablar con', 'comensal pregunta'], texto: 'Los comensales te pueden escribir antes de pedir. Mira tus mensajes y respóndeles con cariño: eso da confianza.', ir: { texto: 'Ver mensajes', ruta: '/mamita/mensajes' } },
  { claves: ['alergia', 'alergeno', 'gluten', 'lactosa', 'mani'], texto: 'Marca siempre los alérgenos de tu platito (gluten, lactosa, maní, mariscos…). Si un comensal tiene esa alergia, la app le avisa antes de pedir.' },
  { claves: ['calificacion', 'opiniones', 'resena', 'estrellas', 'comentario'], texto: 'Tu calificación sube con platitos ricos, entregas puntuales y buena presentación. En «Mi desempeño» ves lo que opinan de ti. Si un comentario es ofensivo, puedes reportarlo.' },
  { claves: ['evento', 'cumpleanos', 'reunion', 'graduacion'], texto: 'Los comensales te pueden pedir platitos para eventos. Te llega la solicitud: acéptala si puedes, y el comensal paga todo por Yape o Plin a MAMAYS.' },
  { claves: ['limpieza', 'higiene', 'limpia', 'cocina limpia'], texto: 'Cocina limpia, manos lavadas, cabello recogido y envases bien cerrados. Es uno de tus compromisos de calidad y los comensales lo notan.' },
  { claves: ['envase', 'tapper', 'empaque', 'presentacion'], texto: 'Usa envases que cierren bien y que no derramen. Pon el plato bonito: la presentación es tan importante como el sabor.' },
  { claves: ['ayuda', 'soporte', 'problema', 'error', 'no funciona', 'equipo'], texto: 'Si algo no funciona, escribe al equipo MAMAYS por WhatsApp desde «Necesito ayuda» o revisa la guía de mamitas.', ir: { texto: 'Ver la guía', ruta: '/mamita/guia' } },
  { claves: ['hola', 'buenas', 'buenos dias', 'buenas tardes'], texto: '¡Hola, mamita! Soy Ollita, tu asistente. Pregúntame lo que quieras sobre MAMAYS: cómo publicar, cobrar, el delivery, tus pedidos… ¡Aquí estoy! 🍲' },
  { claves: ['gracias', 'muchas gracias'], texto: '¡De nada, mamita! Para eso estoy. Cocina rico y con cariño ❤️' },
  { claves: ['navidad', 'navideno', 'navidena', 'fiestas'], texto: '¡Feliz Navidad, mamita! 🎄 Es buen momento para ofrecer tu platito especial de fiestas (pavo al horno, lechón, cuy o tu sazón de siempre). Publícalo con una foto bonita.', ir: { texto: 'Publicar un platito', ruta: '/mamita/platos/nuevo' } },
]

export const PREGUNTAS_RAPIDAS = ['¿Cómo publico un platito?', '¿Cómo me pagan?', '¿Cómo funciona el delivery?', '¿Cómo cambio mi stock?', '¿Qué hago con un pedido nuevo?', '¿Cuánto gano por plato?']

const limpiar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿?¡!.,;:()]/g, ' ').replace(/\s+/g, ' ').trim()

/** Respuesta local (sin internet): busca el tema que más coincide */
export function responderLocal(pregunta: string): Respuesta {
  const q = ` ${limpiar(pregunta)} `
  let mejor: Tema | null = null, puntos = 0
  for (const t of TEMAS) {
    let p = 0
    for (const c of t.claves) { const k = limpiar(c); if (q.includes(` ${k} `) || (k.length > 4 && q.includes(k))) p += k.split(' ').length + (k.length > 6 ? 0.5 : 0) }
    if (p > puntos) { puntos = p; mejor = t }
  }
  if (mejor) return { texto: mejor.texto, ir: mejor.ir }
  return { texto: 'Esa todavía no la sé, mamita 🙈. Prueba preguntarme sobre cómo publicar, el stock, los pagos por Yape o Plin, el delivery o tus pedidos. Y si es urgente, el equipo MAMAYS te ayuda por WhatsApp desde «Necesito ayuda».', ir: { texto: 'Ver la guía', ruta: '/mamita/guia' } }
}
