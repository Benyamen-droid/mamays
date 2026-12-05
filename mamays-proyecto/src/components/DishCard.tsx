import { Link } from 'react-router-dom'
import type React from 'react'
import { Bike, ChevronRight, Clock3, Footprints, Home, MapPin, Minus, Plus, TriangleAlert } from 'lucide-react'
import type { DishView } from '../lib/types'
import { horarioCorto, soles } from '../lib/format'
import { horarioPreset } from '../lib/constants'
import { DishPhoto, FotoRef, Tag } from './ui'
import { Corazon, Tenedores } from './Cocina'

export function dishTags(d: DishView, alergiasUsuario: string[] = []) {
  const tags: { label: string; alert?: boolean }[] = []
  if (d.allergens.length === 0) tags.push({ label: 'Sin alérgenos declarados' })
  for (const a of d.allergens) tags.push({ label: a, alert: true })
  for (const t of d.tags) tags.push({ label: t })
  if (d.delivery_mode !== 'recojo') tags.push({ label: 'Delivery' })
  if (d.delivery_mode !== 'delivery') tags.push({ label: 'Recojo' })
  if (d.dine_in) tags.push({ label: 'Comer en casa de mamita' })
  if (d.extras?.length) tags.push({ label: `${d.extras.length} extras` })
  // primero las alergias del usuario, luego "Comer en casa de mamita" (es una modalidad que conviene ver de un vistazo)
  const prio = (t: { label: string }) => (alergiasUsuario.includes(t.label) ? 2 : t.label === 'Comer en casa de mamita' ? 1 : 0)
  return tags.sort((a, b) => prio(b) - prio(a))
}

export function DishCard({ d, fav, onFav, userAllergies = [], distancia, enCarrito = 0, onAdd, onRemove }: {
  d: DishView; fav: boolean; onFav: () => void; userAllergies?: string[]; distancia?: { km: string; min: string }
  /** porciones de este plato ya en el carrito */
  enCarrito?: number
  /** agregar 1 porción sin salir del menú (elegir varios platos a la vez) */
  onAdd?: () => void
  onRemove?: () => void
}) {
  const agotado = d.available === 0
  const ultima = d.available === 1
  const tags = dishTags(d, userAllergies)
  const shown = tags.slice(0, 3)
  const choque = d.allergens.filter((a) => userAllergies.includes(a))
  return (
    <article className="rise flex flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_8px_22px_-14px_rgb(70_25_25/0.45)]">
      <div className="relative">
        <Link to={`/comensal/plato/${d.id}`} className="relative block aspect-[4/3] overflow-hidden" aria-label={`Ver ${d.name}`}>
          <DishPhoto src={d.photos[0]} alt={d.name} className={`h-full w-full object-cover transition duration-500 hover:scale-105 ${agotado ? 'grayscale' : ''}`} />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/25 to-transparent" aria-hidden />
          {agotado && (
            <div className="absolute inset-0 grid place-items-center bg-guinda/75">
              <span className="rounded-full border border-white/60 px-3 py-1 text-xs font-extrabold tracking-[0.2em] text-white">AGOTADO</span>
            </div>
          )}
          {/* insignias, como en las apps de delivery */}
          <span className="absolute left-2 top-2 flex max-w-[78%] flex-col items-start gap-1">
            {choque.length > 0 && <Insignia rojo><TriangleAlert size={11} /> Tu alergia</Insignia>}
            {ultima && <Insignia naranja>Última porción</Insignia>}
            {!agotado && !ultima && d.available <= 3 && <Insignia>Quedan {d.available}</Insignia>}
            {d.dine_in && <Insignia><Home size={11} /> Comer en casa</Insignia>}
            {d.delivery_mode !== 'recojo' && d.delivery_cost === 0 && <Insignia><Bike size={11} /> Delivery gratis</Insignia>}
          </span>
        </Link>
        <Corazon on={fav} onToggle={onFav} label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'} className="absolute right-2 top-2 h-9 w-9" />
      </div>
      <div className="flex flex-1 flex-col px-3 pb-3 pt-2.5">
        <div className="flex items-start justify-between gap-1.5">
          <Link to={`/comensal/plato/${d.id}`} className="line-clamp-2 text-[15px] font-extrabold leading-[1.15] text-tinta">{d.name}</Link>
          <Tenedores value={d.rating} count={d.review_count || undefined} compacto size={13} className="mt-0.5 shrink-0" />
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-gris">{d.mamita_name} · {d.category}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-cafe">
          {d.available_from && (
            <span className="inline-flex items-center gap-1 text-gris" title="Horario de entrega" aria-label={`Horario de entrega ${horarioCorto(d.available_from, d.available_to)}`}>
              <Clock3 size={12} /> {horarioPreset(d.available_from, d.available_to)?.id === 'tarde' ? 'Toda la tarde · ' : ''}{horarioCorto(d.available_from, d.available_to)}
            </span>
          )}
          {d.delivery_mode !== 'recojo' && d.delivery_cost != null && d.delivery_cost > 0 && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap"><Bike size={12} className="text-guinda" /> {soles(d.delivery_cost)}</span>
          )}
          {distancia && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap" data-testid="distancia-card">
              <MapPin size={12} className="text-guinda" /> {distancia.km} · <Footprints size={12} /> {distancia.min}
            </span>
          )}
        </div>
        <div className="mb-2 mt-2 flex flex-wrap gap-1">
          {shown.map((t) => <Tag key={t.label} label={t.label} alert={t.alert} sm />)}
          {tags.length > shown.length && <Link to={`/comensal/plato/${d.id}`} className="self-center whitespace-nowrap text-[10px] font-bold text-guinda">+{tags.length - shown.length} más</Link>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-1 pt-1">
          <span className="whitespace-nowrap text-[17px] font-extrabold text-guinda">{soles(d.price)}</span>
          {onAdd && !agotado ? (
            enCarrito > 0 ? (
              <span className="inline-flex items-center rounded-full bg-guinda text-white shadow" data-testid="stepper-card">
                <button onClick={onRemove} aria-label={`Quitar una porción de ${d.name}`} className="grid h-8 w-8 place-items-center"><Minus size={15} /></button>
                <span className="min-w-4 text-center text-sm font-extrabold" aria-label={`${enCarrito} en el carrito`}>{enCarrito}</span>
                <button onClick={onAdd} aria-label={`Agregar otra porción de ${d.name}`} className="grid h-8 w-8 place-items-center"><Plus size={15} /></button>
              </span>
            ) : (
              <button onClick={onAdd} aria-label={`Agregar ${d.name} al carrito`} className="grid h-9 w-9 place-items-center rounded-full bg-guinda text-white shadow-[0_6px_14px_-6px_rgb(216_0_98/0.8)]"><Plus size={18} /></button>
            )
          ) : (
            <Link to={`/comensal/plato/${d.id}`} className="inline-flex items-center whitespace-nowrap text-[11px] font-bold text-cafe">Ver <ChevronRight size={13} /></Link>
          )}
        </div>
        <FotoRef nombre={d.name} className="mt-1.5 truncate !text-[9px] text-gris/80" />
      </div>
    </article>
  )
}

/** Insignia coral sobre la foto (como «20% off» de las apps de referencia) */
function Insignia({ children, rojo, naranja }: { children: React.ReactNode; rojo?: boolean; naranja?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[3px] text-[10.5px] font-bold text-white shadow-[0_3px_8px_-3px_rgb(0_0_0/0.35)] ${rojo ? 'bg-[#b42323]' : naranja ? 'bg-naranja' : 'bg-guinda'}`}>{children}</span>
  )
}
