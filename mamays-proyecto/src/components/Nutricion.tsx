import { useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { INGREDIENTES, NUTRIENTES, PREFIJO_PROPIO, claveDeGaleria, iconosDe, ingrediente, ingredientePropio, normalizarPropio, tieneNutricion, type Ingrediente } from '../lib/ingredientes'
import type { Dish, Nutricion } from '../lib/types'

/** Ícono de ingrediente: el ícono es el protagonista, el texto va pequeño de apoyo */
function Tile({ i, on, onClick, size = 'md' }: { i: Ingrediente; on?: boolean; onClick?: () => void; size?: 'md' | 'sm' }) {
  const cuerpo = (
    <>
      {i.emoji
        ? <span className={`grid place-items-center rounded-2xl ${size === 'sm' ? 'h-12 w-12 text-[27px]' : 'h-14 w-14 text-[32px]'} ${on ? 'bg-white' : 'bg-guinda-50'}`} aria-hidden>{i.emoji}</span>
        : <IconoGenerado nombre={i.label} size={size} />}
      <span className="line-clamp-2 text-center text-[11px] font-bold leading-tight text-cafe">{i.label}</span>
      {on && <span className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-guinda text-white shadow"><Check size={14} strokeWidth={3} /></span>}
    </>
  )
  const cls = `tile-ingrediente relative flex flex-col items-center gap-1 rounded-[18px] p-2 ${on ? 'border-2 border-guinda bg-guinda-50' : onClick ? 'border-2 border-transparent bg-white shadow-[0_6px_16px_-12px_rgb(90_30_30/0.6)]' : ''}`
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={!!on} aria-label={i.label} className={cls}>{cuerpo}</button>
    : <div className={cls} role="listitem" aria-label={i.label}>{cuerpo}</div>
}

/** Ícono generado para un ingrediente que no tiene dibujo: su inicial sobre un círculo fucsia con un platito */
function IconoGenerado({ nombre, size }: { nombre: string; size: 'md' | 'sm' }) {
  const tono = [...nombre].reduce((a, c) => a + c.charCodeAt(0), 0) % 3
  const fondo = ['linear-gradient(145deg,#F27BB0,#D80062)', 'linear-gradient(145deg,#FFB38A,#E8137A)', 'linear-gradient(145deg,#C58BF2,#A8004C)'][tono]
  return (
    <span className={`relative grid place-items-center rounded-2xl text-white ${size === 'sm' ? 'h-12 w-12' : 'h-14 w-14'}`} style={{ background: fondo }} aria-hidden data-testid="icono-generado">
      <span className={`font-serif font-bold leading-none ${size === 'sm' ? 'text-[22px]' : 'text-[26px]'}`}>{nombre.charAt(0).toUpperCase()}</span>
      <span className="absolute bottom-1 right-1 text-[11px]">🥄</span>
    </span>
  )
}

/** Comensal: «¿Qué lleva este platito?» con los mismos íconos que eligió la mamita */
export function IngredientesIconos({ d }: { d: Pick<Dish, 'ingredients'> & { ingredient_icons?: string[] } }) {
  const lista = iconosDe(d)
  if (!lista.length) return null
  return (
    <div className="grid grid-cols-4 gap-2 min-[400px]:grid-cols-5" role="list" aria-label="Ingredientes" data-testid="ingredientes-iconos">
      {lista.map((i) => <Tile key={i.key} i={i} size="sm" />)}
    </div>
  )
}

/** Mamita: galería para elegir tocando + «¿No está? Escríbelo» (se le genera su ícono) */
export function IngredientePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [nuevo, setNuevo] = useState('')
  const propios = value.filter((k) => k.startsWith(PREFIJO_PROPIO))
  const vista = nuevo.trim().length >= 2 ? ingredientePropio(nuevo) : null
  function agregar() {
    const items = nuevo.split(/[,;]| y /).map((x) => x.trim()).filter((x) => x.length >= 2)
    if (!items.length) return
    const claves = items.map((x) => claveDeGaleria(x) ?? PREFIJO_PROPIO + normalizarPropio(x))
    onChange([...value, ...claves.filter((k, i) => !value.includes(k) && claves.indexOf(k) === i)].slice(0, 24))
    setNuevo('')
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2 min-[400px]:grid-cols-5" data-testid="picker-ingredientes">
        {INGREDIENTES.map((i) => {
          const on = value.includes(i.key)
          return <Tile key={i.key} i={i} on={on} onClick={() => onChange(on ? value.filter((k) => k !== i.key) : [...value, i.key])} />
        })}
        {propios.map((k) => {
          const i = ingrediente(k)!
          return (
            <div key={k} className="relative" data-testid="ingrediente-propio">
              <Tile i={i} on onClick={() => onChange(value.filter((x) => x !== k))} />
              <span className="pointer-events-none absolute -left-1 -top-1 rounded-full bg-tinta px-1.5 py-0.5 text-[9px] font-extrabold text-white">TUYO</span>
            </div>
          )
        })}
      </div>
      <div className="rounded-[18px] border-2 border-dashed border-guinda/40 bg-white p-3" data-testid="agregar-ingrediente">
        <label htmlFor="nuevo-ingrediente" className="block text-[13.5px] font-bold">¿No está tu ingrediente? Escríbelo</label>
        <p className="text-[11.5px] text-gris">Le creamos su ícono y el comensal lo verá junto a los demás. Puedes poner varios separados por comas.</p>
        <div className="mt-2 flex items-center gap-2">
          {vista && <span className="shrink-0" title="Así se verá" aria-hidden><Tile i={vista} size="sm" /></span>}
          <input id="nuevo-ingrediente" className="field-input flex-1" value={nuevo} maxLength={80} onChange={(e) => setNuevo(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar() } }} placeholder="Ej. kion, sillao, cebolla china" />
          <button type="button" onClick={agregar} disabled={!vista} aria-label="Añadir ingrediente"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-guinda text-white shadow disabled:opacity-40"><Plus size={22} /></button>
        </div>
      </div>
    </div>
  )
}

/** «Lo que aporta este platito»: ícono + número + etiqueta */
export function LoQueAporta({ n }: { n?: Nutricion | null }) {
  if (!tieneNutricion(n)) return null
  const items = NUTRIENTES.filter((x) => (x.tipo === 'si' ? n![x.key] === true : typeof n![x.key] === 'number' && (n![x.key] as number) > 0))
  return (
    <div className="grid grid-cols-3 gap-2" data-testid="lo-que-aporta">
      {items.map((x) => (
        <div key={x.key} className="flex flex-col items-center rounded-[18px] bg-guinda-50 px-2 py-3 text-center">
          <span className="text-[26px] leading-none" aria-hidden>{x.emoji}</span>
          <b className="mt-1.5 text-[16px] leading-none text-tinta">{x.tipo === 'si' ? 'Sí' : `${n![x.key]} ${x.unidad}`}</b>
          <span className="mt-1 text-[11px] font-semibold leading-tight text-gris">{x.label}</span>
        </div>
      ))}
    </div>
  )
}

/** «Conoce lo que lleva tu platito»: guía corta en lenguaje familiar */
export function GuiaNutricional() {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="tarjeta overflow-hidden">
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="flex w-full items-center gap-3 p-4 text-left">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-guinda-50 text-[24px]" aria-hidden>🥗</span>
        <span className="flex-1"><b className="block text-[15px] text-tinta">Conoce lo que lleva tu platito</b><span className="text-[12px] text-gris">Una guía sencilla para comer rico y bien</span></span>
        <ChevronDown size={20} className={`text-guinda transition ${abierto ? 'rotate-180' : ''}`} />
      </button>
      {abierto && (
        <ul className="space-y-2.5 px-4 pb-4" data-testid="guia-nutricional">
          {NUTRIENTES.filter((x) => x.key !== 'calorias').map((x) => (
            <li key={x.key} className="flex gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-crema-200 text-[20px]" aria-hidden>{x.emoji}</span>
              <p className="text-[13px] leading-snug text-gris"><b className="text-tinta">{x.label}:</b> {x.explica}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Mamita: «Información nutricional» con botones de ícono (opcional) */
export function NutricionInput({ value, onChange }: { value: Nutricion; onChange: (n: Nutricion) => void }) {
  const set = (k: keyof Nutricion, v: number | boolean | undefined) => {
    const n = { ...value } as Record<string, unknown>
    if (v === undefined || v === false || (typeof v === 'number' && !(v > 0))) delete n[k]; else n[k] = v
    onChange(n as Nutricion)
  }
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="nutricion-input">
      {NUTRIENTES.map((x) => x.tipo === 'si' ? (
        <button key={x.key} type="button" aria-pressed={value[x.key] === true} onClick={() => set(x.key, value[x.key] !== true)}
          className={`flex items-center gap-2 rounded-[16px] p-2.5 text-left text-[13px] font-bold ${value[x.key] === true ? 'border-2 border-guinda bg-guinda-50 text-guinda' : 'border-2 border-transparent bg-white text-gris shadow-[0_6px_16px_-12px_rgb(90_30_30/0.6)]'}`}>
          <span className="text-[22px]" aria-hidden>{x.emoji}</span><span className="flex-1">Tiene {x.label.toLowerCase()}</span>{value[x.key] === true && <Check size={16} />}
        </button>
      ) : (
        <label key={x.key} className="flex items-center gap-2 rounded-[16px] bg-white p-2.5 shadow-[0_6px_16px_-12px_rgb(90_30_30/0.6)]">
          <span className="text-[22px]" aria-hidden>{x.emoji}</span>
          <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-gris">{x.label}</span>
            <span className="flex items-baseline gap-1"><input type="number" inputMode="decimal" min={0} max={2000} aria-label={`${x.label} (${x.unidad})`}
              value={typeof value[x.key] === 'number' ? String(value[x.key]) : ''} placeholder="0"
              onChange={(e) => set(x.key, e.target.value === '' ? undefined : Math.min(2000, Math.max(0, Number(e.target.value))))}
              className="w-full min-w-0 bg-transparent text-[16px] font-extrabold text-tinta outline-none" /><span className="text-[12px] text-gris">{x.unidad}</span></span></span>
        </label>
      ))}
    </div>
  )
}
