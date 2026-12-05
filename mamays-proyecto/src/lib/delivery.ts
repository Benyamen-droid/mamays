/* =====================================================================
   v7.0 · DELIVERY CON ALIADOS (Nodo Delivery y DeliBoy) Y ZONAS DE PUNO
   El servidor cobra con la misma tabla (función tarifa_aliado): aquí solo se muestra y se elige.
   Las zonas siguen el mapa de zonificación de los aliados (Naranja = centro, Verde = intermedia,
   Azul = periferia, Amarilla = alta/alejada). Los bordes son aproximados: el comensal puede
   cambiar de zona si la detectada no es la suya, y la mamita ve las dos.
   ===================================================================== */
import logoNodo from '../assets/aliados/nodo.png'
import logoDeliboy from '../assets/aliados/deliboy.png'

export type ZonaId = 'naranja' | 'verde' | 'azul' | 'amarilla' | 'muy_alejada'
export type AliadoId = 'nodo' | 'deliboy'

export interface Zona { id: ZonaId; nombre: string; tramo: string; color: string; borde: string; ejemplos: string }
export const ZONAS: Zona[] = [
  { id: 'naranja', nombre: 'Zona Naranja', tramo: 'Tramo 1 · hasta 2 km (centro)', color: '#F4A06B', borde: '#D9622B', ejemplos: 'Parque Pino, Av. Floral, Plaza de Armas, Barrio Mañazo' },
  { id: 'verde', nombre: 'Zona Verde', tramo: 'Tramo 2 · de 2 a 4 km (intermedia)', color: '#9CD47B', borde: '#4E9A2E', ejemplos: 'Machallata, Vallecito, Av. El Ejército, Terminal' },
  { id: 'azul', nombre: 'Zona Azul', tramo: 'Tramo 3 · más de 4 km (periferia)', color: '#8EC2EE', borde: '#2F7FC4', ejemplos: 'Alto Puno, Llavini, San José, J. A. Encinas, Chanu Chanu' },
  { id: 'amarilla', nombre: 'Zona Amarilla', tramo: 'Tramo 3 · zonas altas / alejadas', color: '#F7DE6A', borde: '#C9A500', ejemplos: 'Cerros, Salcedo alto, salida a Juliaca' },
  { id: 'muy_alejada', nombre: 'Muy alejada', tramo: 'Fuera del mapa (ej. Jauja)', color: '#D7C3E6', borde: '#7E57A6', ejemplos: 'Jauja y lugares más allá del mapa' },
]
export const zonaPorId = (id: string) => ZONAS.find((z) => z.id === id)

export interface Aliado {
  id: AliadoId; nombre: string; telefono: string; telefonoTexto: string; horario: string; desdeHora: number | null
  logo: string; tarifas: Record<ZonaId, number | null>; nota: string
}
export const ALIADOS: Aliado[] = [
  {
    id: 'nodo', nombre: 'Nodo Delivery', telefono: '51924666206', telefonoTexto: '+51 924 666 206', horario: 'Desde las 9:00 a. m.', desdeHora: 9,
    logo: logoNodo,
    tarifas: { naranja: 7, verde: 8, azul: 9, amarilla: 10, muy_alejada: null },
    nota: 'La tarifa más económica en el centro. Cruces de límite de zona se coordinan antes.',
  },
  {
    id: 'deliboy', nombre: 'DeliBoy', telefono: '51994323818', telefonoTexto: '+51 994 323 818', horario: 'Abierto las 24 horas', desdeHora: null,
    logo: logoDeliboy,
    tarifas: { naranja: 8, verde: 8, azul: 10, amarilla: 10, muy_alejada: 20 },
    nota: 'Atiende las 24 horas: ideal para alta demanda, cerros y lugares muy alejados.',
  },
]
export const aliadoPorId = (id: string) => ALIADOS.find((a) => a.id === id)
/** Lo mismo que la función tarifa_aliado del servidor */
export const tarifaAliado = (a: string, z: string): number | null => aliadoPorId(a)?.tarifas[z as ZonaId] ?? null
/** ¿Atiende a esta hora (hora de Perú)? Nodo desde las 9:00 a. m.; DeliBoy siempre */
export function aliadoAtiendeAhora(a: Aliado, ahora = new Date()) {
  if (a.desdeHora == null) return true
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Lima' }).format(ahora))
  return h >= a.desdeHora
}

/* ---------- mapa de zonas (lat, lng) siguiendo el mapa de los aliados ---------- */
export const CENTRO_PUNO: [number, number] = [-15.8385, -70.0245]
export const POLIGONOS: Record<Exclude<ZonaId, 'muy_alejada'>, [number, number][]> = {
  naranja: [[-15.8300, -70.0262], [-15.8302, -70.0205], [-15.8330, -70.0160], [-15.8385, -70.0150], [-15.8440, -70.0180], [-15.8470, -70.0240], [-15.8465, -70.0315], [-15.8420, -70.0345], [-15.8365, -70.0335], [-15.8325, -70.0300]],
  verde: [[-15.8245, -70.0300], [-15.8240, -70.0215], [-15.8275, -70.0150], [-15.8330, -70.0115], [-15.8420, -70.0120], [-15.8500, -70.0150], [-15.8545, -70.0195], [-15.8540, -70.0260], [-15.8500, -70.0330], [-15.8450, -70.0375], [-15.8380, -70.0390], [-15.8310, -70.0360]],
  azul: [[-15.8140, -70.0390], [-15.8130, -70.0260], [-15.8150, -70.0130], [-15.8210, -70.0080], [-15.8330, -70.0070], [-15.8450, -70.0080], [-15.8560, -70.0080], [-15.8640, -70.0110], [-15.8650, -70.0200], [-15.8600, -70.0290], [-15.8530, -70.0380], [-15.8450, -70.0440], [-15.8350, -70.0450], [-15.8240, -70.0430]],
  amarilla: [[-15.8020, -70.0480], [-15.8000, -70.0250], [-15.8050, -70.0100], [-15.8150, -70.0020], [-15.8350, -70.0000], [-15.8550, -70.0000], [-15.8720, -69.9980], [-15.8800, -70.0080], [-15.8780, -70.0250], [-15.8680, -70.0380], [-15.8550, -70.0500], [-15.8380, -70.0560], [-15.8200, -70.0560]],
}

function dentro(lat: number, lng: number, poli: [number, number][]) {
  let c = false
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [yi, xi] = poli[i], [yj, xj] = poli[j]
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
const kmEntre = (a: [number, number], b: [number, number]) => {
  const R = 6371, r = (x: number) => (x * Math.PI) / 180
  const dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1])
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2))
}
/** Zona de un punto. null = demasiado lejos para cualquier aliado (más de 25 km del centro). */
export function zonaDe(lat: number, lng: number): ZonaId | null {
  for (const z of ['naranja', 'verde', 'azul', 'amarilla'] as const) if (dentro(lat, lng, POLIGONOS[z])) return z
  return kmEntre(CENTRO_PUNO, [lat, lng]) <= 25 ? 'muy_alejada' : null
}
