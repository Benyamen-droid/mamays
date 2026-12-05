import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Banknote, Camera, Check, ChevronDown, Coins, ChevronRight, CircleHelp, DoorOpen, MessageCircle, Pause, Plus,
  ShoppingBag, Sparkles,
} from 'lucide-react'
import { useAuth } from '../../context/AppContext'
import { BackButton, Button, PageTitle, Screen } from '../../components/ui'

/* ===================== PRIMEROS PASOS (tarjeta del inicio) ===================== */
export function PrimerosPasos({ dishCount }: { dishCount: number }) {
  const { profile } = useAuth()
  const items = [
    { ok: !!profile?.avatar_url, t: 'Pon tu foto de perfil', to: '/mamita/perfil' },
    { ok: (profile?.home_description ?? '').length > 10, t: 'Cuenta cómo es tu cocina', to: '/mamita/perfil' },
    { ok: dishCount > 0, t: 'Publica tu primer platito', to: '/mamita/platos/nuevo' },
  ]
  const done = items.filter((i) => i.ok).length
  if (done === items.length) return null
  return (
    <section className="mb-5 rounded-[22px] border border-[#F8C9DE] bg-guinda-50 p-4" aria-label="Primeros pasos">
      <div className="flex items-center justify-between">
        <div className="font-serif text-lg font-bold">Primeros pasos</div>
        <span className="text-xs font-bold text-guinda">{done}/{items.length}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-guinda" style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <ul className="mt-3 space-y-1.5">
        {items.map((i) => (
          <li key={i.t}>
            <Link to={i.to} className="flex items-center gap-2.5 text-sm">
              <span className={`grid h-5 w-5 place-items-center rounded-full ${i.ok ? 'bg-ok text-white' : 'border-2 border-[#F2B3AF] bg-white'}`}>{i.ok && <Check size={12} strokeWidth={3} />}</span>
              <span className={i.ok ? 'text-gris line-through' : 'font-semibold'}>{i.t}</span>
              {!i.ok && <ChevronRight size={15} className="ml-auto text-guinda" />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ===================== GUÍA DE USO PARA MAMÁS ===================== */
type Paso = { t: string; d: string }
const GUIA: { id: string; icon: ReactNode; title: string; intro: string; pasos: Paso[]; cta?: { label: string; to: string } }[] = [
  {
    id: 'publicar', icon: <Plus />, title: 'Publicar un platito', intro: 'Así tu plato aparece en el menú del día de los comensales.',
    pasos: [
      { t: 'Toca “Mis platos” → “Publicar un nuevo platito”', d: 'Está en la barra de abajo.' },
      { t: 'Sube 1 a 4 fotos', d: 'De día, cerca de una ventana y con el plato servido. La primera foto es la portada.' },
      { t: 'Nombre, precio y porciones de hoy', d: 'Las porciones se descuentan solas con cada pedido.' },
      { t: 'Ingredientes y alérgenos', d: 'Es obligatorio y protege a quienes tienen alergias. Marca maní, gluten, lactosa, etc.' },
      { t: 'Extras (opcional)', d: 'Agrega acompañamientos con su precio: gelatina, mazamorra, ensalada, chicha…' },
      { t: 'Horario', d: 'Elige Almuerzo, Toda la tarde, Lonche, Cena o Todo el día, o pon tus propias horas.' },
      { t: 'Cómo entregas', d: 'Delivery (con su costo), recojo en tu casa y, si quieres, “comer en mi hogar”.' },
    ],
    cta: { label: 'Publicar ahora', to: '/mamita/platos/nuevo' },
  },
  {
    id: 'porciones', icon: <Pause />, title: 'Porciones del día y pausar', intro: 'Cada mañana, revisa cuántas porciones tienes.',
    pasos: [
      { t: 'En “Mis platos”, usa los botones − y +', d: 'Ves cuántas vendiste, cuántas están reservadas y cuántas quedan.' },
      { t: '“Pausar” oculta el plato', d: 'Úsalo si se te acabaron los ingredientes o no cocinarás ese día.' },
      { t: 'Al llegar a 0, sale “AGOTADO”', d: 'Nadie puede pedir porciones que no tienes.' },
    ],
    cta: { label: 'Ir a mis platos', to: '/mamita/platos' },
  },
  {
    id: 'pedidos', icon: <ShoppingBag />, title: 'Recibir y atender pedidos', intro: 'Te avisamos con la campana y en tu inicio.',
    pasos: [
      { t: 'Revisa el pedido', d: 'Quién pide, qué platos y extras, si es delivery, recojo o para comer en tu hogar, y cómo pagó.' },
      { t: 'Acepta o rechaza', d: 'Si no puedes atenderlo, recházalo con un motivo amable. El comensal recibe el aviso.' },
      { t: 'Marca cada paso', d: 'Empezar a preparar → Listo (o Salió para delivery) → Entregado. El comensal lo ve al instante.' },
      { t: '“Salió para delivery” avisa solo', d: 'El comensal recibe: “Tu pedido ya salió. Llega dentro de su horario de entrega”, con el horario que elegiste en tu platito. No necesitas escribirle.' },
      { t: 'Delivery: abre la ruta', d: 'Toca “Ruta en Google Maps” para llegar a la dirección.' },
    ],
    cta: { label: 'Ver mis pedidos', to: '/mamita/pedidos' },
  },
  {
    id: 'cobros', icon: <Banknote />, title: 'Cobros', intro: 'Todos los pagos llegan al número de MAMAYS (Yape o Plin).',
    pasos: [
      { t: 'Un solo número', d: 'El comensal paga por Yape o Plin al +51 982 377 173 (MAMAYS). Tú no necesitas registrar tu Yape ni tu Plin.' },
      { t: 'Constancia y código', d: 'En cada pedido ves la captura y el código de verificación del pago. Tócalo en “Ver constancia”.' },
      { t: 'Tu parte', d: 'MAMAYS te entrega lo de tus platitos (menos la comisión por plato). El delivery es del aliado.' },
    ],
  },
  {
    id: 'hogar', icon: <DoorOpen />, title: 'Comensales en tu hogar (opcional)', intro: 'Puedes recibir comensales para que coman en tu casa.',
    pasos: [
      { t: 'Actívalo en cada plato', d: 'En el formulario del plato marca “Recibo comensales en mi hogar”.' },
      { t: 'Ellos aceptan normas obligatorias', d: 'Puntualidad, solo las personas indicadas, respeto, sin alcohol y tu derecho de admisión.' },
      { t: 'Tu dirección se comparte al aceptar', d: 'Ves cuántas personas van. Marca “Mesa lista” cuando los esperes.' },
    ],
  },
  {
    id: 'resenas', icon: <MessageCircle />, title: 'Calificaciones y comentarios', intro: 'Tu reputación es tu mejor publicidad.',
    pasos: [
      { t: 'Te califican a ti y a cada plato', d: 'Solo quien recibió su pedido puede calificar (compra verificada).' },
      { t: 'Responde con cariño', d: 'En “Mi perfil → Lo que dicen de ti” toca “Responder”. Tu respuesta se ve en público.' },
    ],
    cta: { label: 'Ver mis reseñas', to: '/mamita/perfil' },
  },
  {
    id: 'perfil', icon: <Camera />, title: 'Tu perfil y tu foto', intro: 'Un perfil completo da confianza.',
    pasos: [
      { t: 'Cambia tu foto', d: 'En “Mi perfil”, toca el ícono de cámara sobre tu foto.' },
      { t: 'Cuenta cómo es tu cocina', d: 'Agrega fotos de tu cocina limpia y ordenada. Tú decides si se muestra.' },
      { t: 'Tus pagos', d: 'No registras ningún número: los comensales pagan por Yape o Plin al número de MAMAYS y MAMAYS te entrega tu parte.' },
    ],
    cta: { label: 'Ir a mi perfil', to: '/mamita/perfil' },
  },
  {
    id: 'monedas', icon: <Coins />, title: 'Monedas Mamays', intro: 'Mientras más vendes, más premios.',
    pasos: [
      { t: '1 moneda por cada S/ 1 vendido', d: 'Se abonan cuando marcas un pedido como entregado. Con 5 estrellas ganas +10.' },
      { t: 'Sube de nivel', d: 'Con 10 ventas eres Mamita estrella (×1,25) y con 30, Mamita de oro (×1,5).' },
      { t: 'Canjea premios', d: 'Tápers biodegradables, mandil bordado o bolsa térmica. Los descuentos de los comensales los paga MAMAYS: tú cobras completo.' },
    ],
    cta: { label: 'Ver mis monedas', to: '/mamita/monedas' },
  },
  {
    id: 'consejos', icon: <Sparkles />, title: 'Consejos para vender más', intro: 'Lo que más valoran los comensales.',
    pasos: [
      { t: 'Fotos reales y apetitosas', d: 'Con luz natural y el plato tal como lo entregas.' },
      { t: 'Puntualidad', d: 'Cumple el horario que publicaste. Si te retrasas, avisa por WhatsApp.' },
      { t: 'Higiene visible', d: 'Envases cerrados, bolsa limpia y alérgenos bien declarados.' },
      { t: 'Ofrece “Toda la tarde”', d: 'Los estudiantes piden entre clases: un horario amplio te trae más pedidos.' },
    ],
  },
]

export function MamitaGuide() {
  const [open, setOpen] = useState<string>('publicar')
  useEffect(() => { window.scrollTo(0, 0) }, [])
  return (
    <Screen>
      <BackButton to="/mamita" label="Inicio" />
      <PageTitle eyebrow="Guía de uso" title="Aprende a usar MAMAYS" text="Paso a paso y a tu ritmo. Puedes volver aquí cuando quieras." />
      <div className="space-y-3">
        {GUIA.map((g, gi) => {
          const isOpen = open === g.id
          return (
            <section key={g.id} className={`overflow-hidden rounded-[22px] border bg-white ${isOpen ? 'border-guinda/40 shadow-[0_10px_24px_-16px_rgb(216_0_98/0.7)]' : 'border-borde'}`}>
              <button onClick={() => setOpen(isOpen ? '' : g.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 p-4 text-left">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-guinda-50 text-guinda">{g.icon}</span>
                <span className="flex-1"><span className="block text-[11px] font-bold text-gris">PASO {gi + 1}</span><span className="block font-bold">{g.title}</span></span>
                <ChevronDown className={`text-gris transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="rise border-t border-borde px-4 pb-4 pt-3">
                  <p className="text-sm text-gris">{g.intro}</p>
                  <ol className="relative mt-3 space-y-3">
                    {g.pasos.map((p, i) => (
                      <li key={p.t} className="relative flex gap-3">
                        {i < g.pasos.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-12px)] w-0.5 bg-guinda-50" />}
                        <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-guinda text-xs font-bold text-white">{i + 1}</span>
                        <span><b className="block text-sm">{p.t}</b><span className="text-[13px] text-gris">{p.d}</span></span>
                      </li>
                    ))}
                  </ol>
                  {g.cta && <Link to={g.cta.to} className="mt-4 block"><Button>{g.cta.label}</Button></Link>}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <div className="mt-6 flex items-center gap-3 rounded-[20px] bg-crema-200 p-4 text-sm">
        <CircleHelp className="shrink-0 text-guinda" />
        <span>¿Algo no queda claro? Pídele ayuda a tu hijo, hija o nieto: esta guía es para leerla juntos 💛</span>
      </div>
    </Screen>
  )
}
