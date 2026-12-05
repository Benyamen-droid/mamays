/** v4.0 · Ingredientes con íconos y lo que aporta el platito.
 *  La mamita elige tocando los íconos; el comensal ve EXACTAMENTE los mismos. */
import type { Dish, Nutricion } from './types'

export interface Ingrediente { key: string; emoji: string; label: string; claves: string[]; propio?: boolean }

export const INGREDIENTES: Ingrediente[] = [
  { key: 'arroz', emoji: '🍚', label: 'Arroz', claves: ['arroz'] },
  { key: 'papa', emoji: '🥔', label: 'Papa', claves: ['papa', 'chuño', 'chuno'] },
  { key: 'pollo', emoji: '🍗', label: 'Pollo', claves: ['pollo', 'gallina'] },
  { key: 'carne', emoji: '🥩', label: 'Carne', claves: ['carne', 'res', 'cecina', 'charqui', 'chalona', 'cerdo', 'mondongo', 'alpaca', 'cordero'] },
  { key: 'pescado', emoji: '🐟', label: 'Pescado', claves: ['pescado', 'pejerrey', 'trucha', 'ispi', 'carachi'] },
  { key: 'huevo', emoji: '🥚', label: 'Huevo', claves: ['huevo'] },
  { key: 'zanahoria', emoji: '🥕', label: 'Zanahoria', claves: ['zanahoria'] },
  { key: 'verduras', emoji: '🥬', label: 'Verduras', claves: ['verdura', 'lechuga', 'ensalada', 'espinaca', 'acelga', 'zapallo', 'pepino', 'col '] },
  { key: 'tomate', emoji: '🍅', label: 'Tomate', claves: ['tomate'] },
  { key: 'palta', emoji: '🥑', label: 'Palta', claves: ['palta'] },
  { key: 'cebolla', emoji: '🧅', label: 'Cebolla', claves: ['cebolla'] },
  { key: 'choclo', emoji: '🌽', label: 'Choclo', claves: ['choclo', 'maíz', 'maiz', 'mote'] },
  { key: 'ajo', emoji: '🧄', label: 'Ajo', claves: ['ajo '] },
  { key: 'aji', emoji: '🌶️', label: 'Ají', claves: ['ají', 'aji ', 'rocoto'] },
  { key: 'fideos', emoji: '🍝', label: 'Fideos', claves: ['fideo', 'tallarín', 'tallarin'] },
  { key: 'quinua', emoji: '🌾', label: 'Quinua y granos', claves: ['quinua', 'trigo', 'harina', 'cañihua', 'avena'] },
  { key: 'menestras', emoji: '🫘', label: 'Habas y menestras', claves: ['haba', 'frejol', 'fréjol', 'lenteja', 'menestra', 'arveja'] },
  { key: 'queso', emoji: '🧀', label: 'Queso', claves: ['queso'] },
  { key: 'leche', emoji: '🥛', label: 'Leche', claves: ['leche'] },
  { key: 'camote', emoji: '🍠', label: 'Olluco, oca y camote', claves: ['olluco', 'oca', 'camote', 'yuca'] },
  { key: 'platano', emoji: '🍌', label: 'Plátano', claves: ['plátano', 'platano'] },
  { key: 'fruta', emoji: '🍎', label: 'Fruta', claves: ['manzana', 'fresa', 'piña', 'durazno', 'membrillo'] },
  { key: 'limon', emoji: '🍋', label: 'Limón', claves: ['limón', 'limon'] },
  { key: 'hierbas', emoji: '🌿', label: 'Hierbas', claves: ['hierbabuena', 'perejil', 'culantro', 'muña', 'huacatay', 'palillo', 'orégano'] },
  { key: 'mani', emoji: '🥜', label: 'Maní', claves: ['maní', 'mani '] },
  { key: 'pan', emoji: '🍞', label: 'Pan', claves: ['pan '] },
]
const POR_KEY = new Map(INGREDIENTES.map((i) => [i.key, i]))

/* v5.1 · Ingredientes PROPIOS: si no está en la galería, la mamita lo escribe y se le crea su ícono.
   Se guardan en ingredient_icons como «+nombre» (p. ej. «+kion»); el comensal los ve igual que los demás. */
export const PREFIJO_PROPIO = '+'
const sinTilde = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const normalizarPropio = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 30)
const MAS_EMOJIS: [RegExp, string][] = [
  [/\bkion|jengibre/, '🫚'], [/sillao|soya|salsa de soya|tofu/, '🍶'], [/cebolla china|cebollita|poro|puerro/, '🧅'], [/pimiento|pimenton/, '🫑'],
  [/brocoli|coliflor/, '🥦'], [/champi|hongo|seta/, '🍄'], [/aceituna|aceite/, '🫒'], [/coco\b/, '🥥'], [/\buva|pasa/, '🍇'], [/mango|papaya/, '🥭'],
  [/naranja|mandarina|tangelo|toronja/, '🍊'], [/tocino|panceta|chicharron|cerdo|chancho/, '🥓'], [/salchicha|hot ?dog|chorizo/, '🌭'],
  [/camaron|langostino/, '🦐'], [/pulpo/, '🐙'], [/calamar|marisco|choro|concha/, '🦑'], [/cangrejo/, '🦀'], [/mantequilla|margarina/, '🧈'],
  [/\bsal\b|pimienta|comino|sazonador|condimento/, '🧂'], [/azucar|miel|chancaca/, '🍯'], [/chocolate|cacao/, '🍫'],
  [/nuez|nueces|almendra|pecana|castana|avellana|pistacho|canela/, '🌰'], [/pepino/, '🥒'], [/berenjena/, '🍆'], [/frijol|frejol|garbanzo|lenteja/, '🫘'],
  [/vino/, '🍷'], [/cerveza/, '🍺'], [/yogur|crema de leche|nata|manjar|leche/, '🥛'], [/tortilla|tortita|wantan/, '🫓'], [/galleta/, '🍪'],
  [/kiwi/, '🥝'], [/pera\b/, '🍐'], [/cereza|guinda/, '🍒'], [/sandia/, '🍉'], [/melon/, '🍈'], [/pina\b/, '🍍'], [/durazno|melocoton/, '🍑'],
  [/fresa|frutilla/, '🍓'], [/arandano/, '🫐'], [/agua\b/, '💧'], [/mayonesa|mostaza|ketchup|salsa/, '🥫'], [/sopa|caldo|chupe/, '🍲'],
  [/trucha|pejerrey|atun|bonito|sardina|salmon|anchoveta|ispi|carachi/, '🐟'], [/gallina|pavo|pato/, '🍗'], [/alpaca|cordero|chalona|cecina|charqui|res\b|lomo/, '🥩'],
]
/** El ícono que «genera» MAMAYS para un ingrediente escrito: primero los de la galería, luego un diccionario amplio. */
export function emojiPara(nombre: string): string {
  const t = sinTilde(normalizarPropio(nombre))
  const deGaleria = deducirIconos(t + ' ')
  if (deGaleria.length) return POR_KEY.get(deGaleria[0])!.emoji
  return MAS_EMOJIS.find(([r]) => r.test(t))?.[1] ?? ''
}
export function ingredientePropio(nombre: string): Ingrediente {
  const n = normalizarPropio(nombre)
  return { key: PREFIJO_PROPIO + n, emoji: emojiPara(n), label: n.charAt(0).toUpperCase() + n.slice(1), claves: [], propio: true }
}
export const ingrediente = (k: string) => (k.startsWith(PREFIJO_PROPIO) ? ingredientePropio(k.slice(1)) : POR_KEY.get(k))
/** Si lo escrito ES un ícono de la galería (p. ej. «arroz»), devuelve su clave; si no, null. */
export function claveDeGaleria(nombre: string): string | null {
  const t = sinTilde(normalizarPropio(nombre))
  return INGREDIENTES.find((i) => sinTilde(i.label.toLowerCase()) === t || i.key === t || i.claves.some((c) => sinTilde(c.trim()) === t && t === sinTilde(i.label.toLowerCase())))?.key ?? null
}

/** Alérgenos que se deducen de lo que lleva el platito (se marcan solos; la mamita puede corregir). */
const ALERGENO_DE: [RegExp, string][] = [
  [/trigo|harina|\bpan\b|fideo|tallarin|sillao|cebada|galleta|queque|keke|wantan|cerveza|tortilla de harina|sémola|semola/, 'Gluten'],
  [/leche|queso|mantequilla|yogur|crema de leche|nata|manjar/, 'Lactosa'], [/\bmani\b/, 'Maní'],
  [/nuez|nueces|almendra|pecana|castana|avellana|pistacho/, 'Frutos secos'], [/huevo|mayonesa|merengue/, 'Huevo'],
  [/camaron|langostino|pulpo|calamar|concha|choro|marisco|cangrejo/, 'Mariscos'],
  [/pescado|trucha|pejerrey|atun|bonito|sardina|ispi|carachi|anchoveta|salmon/, 'Pescado'], [/sillao|soya|tofu/, 'Soya'],
]
export function alergenosDe(nombres: string[]): string[] {
  const t = sinTilde(nombres.join(' , ').toLowerCase())
  return [...new Set(ALERGENO_DE.filter(([r]) => r.test(t)).map(([, a]) => a))]
}
/** Convierte el texto antiguo («arroz, kion, sillao») en claves: de galería si existe, propias si no. */
export function claveParaTexto(item: string): string | null {
  const n = normalizarPropio(item)
  if (n.length < 2) return null
  return claveDeGaleria(n) ?? PREFIJO_PROPIO + n
}

/** Si un plato antiguo no tiene íconos, se deducen de su texto de ingredientes */
export function iconosDe(d: Pick<Dish, 'ingredients'> & { ingredient_icons?: string[] }): Ingrediente[] {
  if (d.ingredient_icons?.length) return d.ingredient_icons.map((k) => ingrediente(k)).filter((x): x is Ingrediente => !!x)
  return deducirIconos(d.ingredients ?? '').map((k) => POR_KEY.get(k)!)
}
export function deducirIconos(texto: string): string[] {
  const palabras = texto.toLowerCase().split(/[^a-záéíóúñü]+/).filter(Boolean)
  // «pan » (con espacio) = palabra exacta; sin espacio = palabra que empieza así (pollo → pollito)
  const hay = (c: string) => c.endsWith(' ') ? palabras.includes(c.trim()) : palabras.some((w) => w.startsWith(c))
  return INGREDIENTES.filter((i) => i.claves.some(hay)).map((i) => i.key)
}

export interface Nutriente { key: keyof Nutricion; emoji: string; label: string; unidad: string; tipo: 'num' | 'si'; explica: string }
export const NUTRIENTES: Nutriente[] = [
  { key: 'proteinas', emoji: '💪', label: 'Proteínas', unidad: 'g', tipo: 'num', explica: 'Te dan fuerza y ayudan a reparar tus músculos. Están en el pollo, la carne, el pescado, el huevo y las menestras.' },
  { key: 'carbohidratos', emoji: '🌾', label: 'Carbohidratos', unidad: 'g', tipo: 'num', explica: 'Son tu energía para el día. Los encuentras en el arroz, la papa, la quinua y el pan.' },
  { key: 'fibra', emoji: '🌿', label: 'Fibra', unidad: 'g', tipo: 'num', explica: 'Ayuda a tu barriguita a hacer bien la digestión. Está en las verduras, las habas y las frutas.' },
  { key: 'grasas', emoji: '🥑', label: 'Grasas buenas', unidad: 'g', tipo: 'num', explica: 'En su justa medida cuidan tu corazón. La palta, el maní y el pescado tienen grasas buenas.' },
  { key: 'calorias', emoji: '🔥', label: 'Energía', unidad: 'kcal', tipo: 'num', explica: 'Es toda la energía que te da el platito.' },
  { key: 'vitaminas', emoji: '🍊', label: 'Vitaminas', unidad: '', tipo: 'si', explica: 'Te protegen de resfríos y te mantienen activo. Vienen en frutas y verduras de colores.' },
  { key: 'minerales', emoji: '💧', label: 'Minerales', unidad: '', tipo: 'si', explica: 'Como el hierro y el calcio: fortalecen tu sangre y tus huesos.' },
]
export const tieneNutricion = (n?: Nutricion | null) => !!n && Object.values(n).some((v) => v === true || (typeof v === 'number' && v > 0))

/** Ícono de un extra/acompañamiento según su nombre (gelatina 🍮, chicha 🥤, ensalada 🥗…) */
const EXTRAS: [RegExp, string][] = [
  [/gelatina|flan|mazamorra|arroz con leche/i, '🍮'], [/chicha|gaseosa|inca|refresco|emoliente/i, '🥤'], [/jugo|limonada|maracuy/i, '🧃'],
  [/caf[eé]/i, '☕'], [/\bt[eé]\b|mate|an[ií]s|manzanilla|infusi/i, '🍵'], [/ensalada|pepino|lechuga|verdura/i, '🥗'],
  [/papa|frita|camote/i, '🍟'], [/arroz/i, '🍚'], [/huevo/i, '🍳'], [/pan\b|pan |tostada|torta de/i, '🍞'],
  [/torta|queque|keke|pastel|postre|alfajor/i, '🍰'], [/helado/i, '🍨'], [/fruta|manzana|fresa|pi[ñn]a/i, '🍎'],
  [/pl[aá]tano|maduro/i, '🍌'], [/queso/i, '🧀'], [/aj[ií]|rocoto|salsa|crema|huanca[ií]na/i, '🌶️'], [/sopa|caldo|chupe/i, '🍲'],
  [/choclo|ma[ií]z|cancha/i, '🌽'], [/palta/i, '🥑'], [/carne|presa|pollo|cecina/i, '🍗'], [/agua/i, '💧'],
]
export const iconoExtra = (nombre: string) => EXTRAS.find(([r]) => r.test(nombre))?.[1] ?? '🍽️'
