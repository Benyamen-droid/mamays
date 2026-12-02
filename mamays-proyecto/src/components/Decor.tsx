/**
 * Decoración de cocina de MAMAYS: stickers (ají, choclo, papa, cubiertos, cuchara de palo, gorro de chef…),
 * franja de aguayo puneño, títulos subrayados a mano y el “plato servido” sobre mantel a cuadros.
 */
import type { CSSProperties, ReactNode } from 'react'
import { DishPhoto } from './ui'

type StickerProps = { className?: string; style?: CSSProperties; size?: number }
const S = ({ children, vb = '0 0 64 64', className = '', style, size = 44 }: StickerProps & { children: ReactNode; vb?: string }) => (
  <svg viewBox={vb} width={size} height={size} className={`sticker ${className}`} style={style} aria-hidden>
    <g strokeLinejoin="round" strokeLinecap="round">{children}</g>
  </svg>
)

/** Ají rojo con su tallito */
export const Aji = (p: StickerProps) => (
  <S {...p}><path d="M14 22c10-2 30 2 38 18 4 8-4 14-10 10C32 44 22 34 14 22Z" fill="#E8382F" stroke="#fff" strokeWidth="4" paintOrder="stroke" />
    <path d="M22 26c8 1 18 6 24 14" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="3" />
    <path d="M14 22c-3-2-4-6-2-10 3 0 6 2 7 6" fill="#3E9B4F" stroke="#fff" strokeWidth="3" paintOrder="stroke" /></S>
)
/** Choclo andino */
export const Choclo = (p: StickerProps) => (
  <S {...p}><path d="M32 6c9 0 14 12 13 26S38 58 32 58 18 46 19 32 23 6 32 6Z" fill="#F6C945" stroke="#fff" strokeWidth="4" paintOrder="stroke" />
    {[14, 22, 30, 38, 46].map((y) => [26, 32, 38].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill="#E0A21A" />))}
    <path d="M32 58C20 54 12 40 14 26c6 8 12 18 18 32Z" fill="#6DB35A" stroke="#fff" strokeWidth="3" paintOrder="stroke" />
    <path d="M32 58c12-4 20-18 18-32-6 8-12 18-18 32Z" fill="#4E9A45" stroke="#fff" strokeWidth="3" paintOrder="stroke" /></S>
)
/** Papa nativa */
export const Papa = (p: StickerProps) => (
  <S {...p}><path d="M10 34c0-12 12-22 26-20s20 10 18 20-12 18-26 16S10 44 10 34Z" fill="#C8955A" stroke="#fff" strokeWidth="4" paintOrder="stroke" />
    <circle cx="24" cy="28" r="2" fill="#8A5E33" /><circle cx="40" cy="24" r="1.8" fill="#8A5E33" /><circle cx="36" cy="40" r="2.2" fill="#8A5E33" /><circle cx="20" cy="40" r="1.5" fill="#8A5E33" />
    <path d="M18 24c4-4 10-6 16-5" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" /></S>
)
/** Tenedor y cuchillo cruzados */
export const Cubiertos = (p: StickerProps) => (
  <S {...p}>
    <g stroke="#fff" strokeWidth="9"><path d="M18 8v12c0 4 3 6 6 6l22 30M14 8v12M22 8v12" /><path d="M46 8c-6 6-8 16-4 22L18 56" /></g>
    <g stroke="#8E9AA6" strokeWidth="4.5"><path d="M18 8v12c0 4 3 6 6 6l22 30M14 8v12M22 8v12" /></g>
    <path d="M46 8c-6 6-8 16-4 22L18 56" stroke="#B7C0C8" strokeWidth="5.5" fill="none" />
  </S>
)
/** Cuchara de palo */
export const Cuchara = (p: StickerProps) => (
  <S {...p}><path d="M44 8c7 2 10 10 6 16s-12 6-14 3L14 56" fill="none" stroke="#fff" strokeWidth="10" />
    <path d="M36 27L14 56" stroke="#B07A45" strokeWidth="5" /><ellipse cx="44" cy="17" rx="8" ry="11" transform="rotate(35 44 17)" fill="#C48A52" stroke="#fff" strokeWidth="3" paintOrder="stroke" /></S>
)
/** Gorro de chef */
export const Gorro = (p: StickerProps) => (
  <S {...p}><path d="M18 40c-8-2-10-14-2-18 0-8 10-12 16-7 6-6 18-2 16 7 8 4 6 16-2 18v10H18Z" fill="#fff" stroke="#E7D3CB" strokeWidth="2.5" />
    <rect x="18" y="44" width="28" height="8" rx="2" fill="#F4E8E2" stroke="#E7D3CB" strokeWidth="2" /></S>
)
/** Hojita de hierbabuena */
export const Hoja = (p: StickerProps) => (
  <S {...p}><path d="M10 52C10 28 28 10 54 10c0 26-18 44-44 42Z" fill="#5FB06A" stroke="#fff" strokeWidth="4" paintOrder="stroke" />
    <path d="M14 48C26 36 36 26 48 16" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.5" /></S>
)
/** Ollita de barro chiquita */
export const Ollita = (p: StickerProps) => (
  <S {...p}><g fill="none" stroke="#fff" strokeWidth="3"><path className="steam" d="M26 16c-4-4 4-6 0-11" /><path className="steam" style={{ animationDelay: '.6s' }} d="M38 16c-4-4 4-6 0-11" /></g>
    <path d="M10 26c-2 12 4 28 22 28s24-16 22-28Z" fill="#B4532E" stroke="#fff" strokeWidth="4" paintOrder="stroke" />
    <ellipse cx="32" cy="26" rx="23" ry="6" fill="#7A321C" stroke="#fff" strokeWidth="3" paintOrder="stroke" /><ellipse cx="32" cy="26.5" rx="18" ry="3.4" fill="#F4B54C" />
    <path d="M14 38q18 8 36 0" fill="none" stroke="#F2C14E" strokeWidth="2.5" strokeDasharray="1 5" /></S>
)

/** Franja de aguayo (tejido andino) */
export const Aguayo = ({ className = '', alto = 10 }: { className?: string; alto?: number }) =>
  <div className={`aguayo w-full ${className}`} style={{ height: alto }} aria-hidden />

/** Título con subrayado hecho “a mano” y un sticker opcional */
export function Titulo({ children, sticker, className = '', as: Tag = 'h2' }: { children: ReactNode; sticker?: ReactNode; className?: string; as?: 'h1' | 'h2' | 'h3' }) {
  return (
    <Tag className={`relative inline-flex items-end gap-2 font-serif font-extrabold leading-[1.05] text-tinta ${className}`}>
      <span className="relative">
        {children}
        <svg viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-2.5 w-full text-coral/70" aria-hidden>
          <path d="M3 8 C40 2, 70 11, 105 6 S170 3, 197 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </span>
      {sticker}
    </Tag>
  )
}

/** El plato servido sobre mantel a cuadros, con su tenedor y cuchillo */
export function PlatoServido({ src, alt, className = '', apagado = false }: { src?: string; alt: string; className?: string; apagado?: boolean }) {
  return (
    <div className={`mantel-cuadros relative grid h-full w-full place-items-center overflow-hidden ${className}`}>
      <svg viewBox="0 0 12 80" className="absolute left-[6%] top-1/2 h-[66%] -translate-y-1/2" aria-hidden>
        <path d="M3 2v18M6 2v18M9 2v18M2.5 20c0 4 2 6 3.5 6s3.5-2 3.5-6M6 26v52" fill="none" stroke="#9AA4AE" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <div className={`plato absolute left-1/2 top-1/2 aspect-square h-[86%] -translate-x-1/2 -translate-y-1/2 ${apagado ? 'grayscale-[60%]' : ''}`}>
        <DishPhoto src={src} alt={alt} className="h-full w-full rounded-full object-cover" />
      </div>
      <svg viewBox="0 0 12 80" className="absolute right-[6%] top-1/2 h-[66%] -translate-y-1/2" aria-hidden>
        <path d="M5 2c5 6 5 22 1 30v46" fill="none" stroke="#B7C0C8" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  )
}

/** Emoji de cada categoría (adorno; el nombre de la categoría va como texto) */
export const EMOJI_CATEGORIA: Record<string, string> = { Todos: '🍽️', Tradicional: '🥘', Vegetariano: '🥕', Vegano: '🌱', Saludable: '🥗', Sopas: '🍲', Postres: '🍮' }
