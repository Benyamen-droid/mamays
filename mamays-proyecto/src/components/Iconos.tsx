import { useId, type ReactNode } from 'react'

/* =====================================================================
   Íconos MAMAYS en un solo estilo (como las apps de delivery de referencia):
   dibujos "3D" suaves, con degradado, brillo arriba a la izquierda y sombra abajo.
   Paleta fija: coral MAMAYS, crema, barro, amarillo y verde. Todos miden 64 × 64.
   ===================================================================== */
export type NombreIcono =
  | 'todos' | 'tradicional' | 'vegetariano' | 'vegano' | 'saludable' | 'sopas' | 'postres'
  | 'ofertas' | 'delivery' | 'recojo' | 'casa' | 'favoritos' | 'mapa' | 'trofeo' | 'monedas' | 'cerca' | 'regalo' | 'reloj'

export const ICONO_CATEGORIA: Record<string, NombreIcono> = {
  Todos: 'todos', Tradicional: 'tradicional', Vegetariano: 'vegetariano', Vegano: 'vegano', Saludable: 'saludable', Sopas: 'sopas', Postres: 'postres',
}

export function Icono3D({ nombre, className = '', titulo }: { nombre: NombreIcono; className?: string; titulo?: string }) {
  const id = useId().replace(/:/g, '')
  const g = (n: string) => `url(#${n}-${id})`
  const defs = (
    <defs>
      <linearGradient id={`co-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF8F86" /><stop offset=".55" stopColor="#E8137A" /><stop offset="1" stopColor="#D80062" /></linearGradient>
      <linearGradient id={`cr-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#F1E5DA" /></linearGradient>
      <linearGradient id={`ba-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F09466" /><stop offset=".6" stopColor="#D2643A" /><stop offset="1" stopColor="#A8462A" /></linearGradient>
      <linearGradient id={`am-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE58F" /><stop offset="1" stopColor="#F2AE2E" /></linearGradient>
      <linearGradient id={`ve-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9BDB73" /><stop offset="1" stopColor="#3F9142" /></linearGradient>
      <linearGradient id={`na-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFB067" /><stop offset="1" stopColor="#EE6F1F" /></linearGradient>
      <linearGradient id={`gr-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6B5E62" /><stop offset="1" stopColor="#3A2F33" /></linearGradient>
    </defs>
  )
  const sombra = <ellipse cx="32" cy="58" rx="19" ry="3.2" fill="#5A1A1A" opacity=".14" />
  const brillo = (d: string) => <path d={d} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2.6" strokeLinecap="round" />
  const dibujos: Record<NombreIcono, ReactNode> = {
    todos: <>
      <ellipse cx="32" cy="38" rx="21" ry="14" fill={g('cr')} stroke="#E8D9CC" strokeWidth="1.2" />
      <ellipse cx="32" cy="37" rx="13.5" ry="8.5" fill="#F7EDE4" />
      <path d="M20 34 q12 -9 24 0 q-2 6 -12 6 q-10 0 -12 -6z" fill={g('na')} />
      <circle cx="27" cy="33" r="2.2" fill={g('ve')} /><circle cx="36" cy="32" r="2" fill={g('ve')} />
      <rect x="9" y="14" width="3.4" height="22" rx="1.7" fill={g('co')} /><path d="M7.5 14 v7 a3.2 3.2 0 0 0 6.4 0 v-7" fill="none" stroke="#E8137A" strokeWidth="1.6" />
      <rect x="51.6" y="14" width="3.4" height="22" rx="1.7" fill={g('co')} /><ellipse cx="53.3" cy="17" rx="3.4" ry="5" fill={g('co')} />
      {brillo('M17 31 q6 -6 14 -6.5')}
    </>,
    tradicional: <>
      <path d="M8 30 c-4 0 -4 8 1 8" fill="none" stroke="#B5502C" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M56 30 c4 0 4 8 -1 8" fill="none" stroke="#A3462A" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M10 28 c0 16 8 26 22 26 s22 -10 22 -26z" fill={g('ba')} />
      <ellipse cx="32" cy="28" rx="23" ry="7" fill="#E27E52" /><ellipse cx="32" cy="28.5" rx="19.5" ry="5.2" fill={g('am')} />
      <circle cx="24" cy="28" r="2.4" fill="#F7D58A" /><circle cx="38" cy="27.5" r="2.6" fill="#EFC07A" /><rect x="29" y="27" width="4" height="2.6" rx="1" fill="#F07A2A" />
      <circle cx="44" cy="29" r="1.5" fill="#5E9E36" /><circle cx="20" cy="29.5" r="1.4" fill="#5E9E36" />
      <path d="M22 18 c-3 -4 3 -6 0 -10 M32 17 c-3 -4 3 -6 0 -10 M42 18 c-3 -4 3 -6 0 -10" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".9" />
      {brillo('M15 35 c1 7 4 11 8 13')}
    </>,
    vegetariano: <>
      <path d="M41 13 c4 -5 10 -4 11 -1 c-4 1 -6 3 -7 7z" fill={g('ve')} /><path d="M40 14 c-1 -6 3 -10 6 -9 c-1 4 -2 7 -4 10z" fill="#62B04A" />
      <path d="M43 18 c3 3 3 8 0 11 L20 52 c-3 3 -9 3 -10 -1 c-1 -3 1 -6 3 -8 L34 19 c3 -3 6 -3 9 -1z" fill={g('na')} />
      <path d="M26 33 l4 4 M21 39 l4 4 M31 27 l4 4" stroke="#D45A14" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
      {brillo('M35 22 L16 42')}
    </>,
    vegano: <>
      <path d="M32 54 v-20" stroke="#3F9142" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M32 36 c-14 2 -20 -8 -20 -18 c10 -1 20 5 20 18z" fill={g('ve')} />
      <path d="M32 31 c10 3 18 -4 20 -14 c-10 -2 -20 3 -20 14z" fill="#7CC95C" />
      <path d="M32 35 c-6 -3 -11 -8 -14 -14 M33 30 c5 -2 10 -6 14 -11" fill="none" stroke="#2F7A35" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
      <ellipse cx="32" cy="54" rx="10" ry="3" fill="#A3462A" opacity=".6" />
      {brillo('M16 21 c4 0 8 2 11 6')}
    </>,
    saludable: <>
      <path d="M8 32 h48 c0 12 -10 21 -24 21 s-24 -9 -24 -21z" fill={g('cr')} stroke="#E8D9CC" strokeWidth="1.2" />
      <path d="M12 32 c2 -8 8 -12 14 -10 c3 -6 12 -6 15 0 c6 -1 11 4 11 10z" fill={g('ve')} />
      <circle cx="22" cy="28" r="4" fill="#E8137A" /><circle cx="40" cy="27" r="3.6" fill="#E8137A" /><circle cx="31" cy="25" r="3" fill="#FFD25E" />
      <path d="M8 32 h48" stroke="#D8C8BA" strokeWidth="1.4" />
      {brillo('M13 37 c2 6 7 10 13 12')}
    </>,
    sopas: <>
      <path d="M8 30 h48 c0 13 -10 22 -24 22 s-24 -9 -24 -22z" fill={g('co')} />
      <ellipse cx="32" cy="30" rx="24" ry="5.5" fill="#FF8F86" /><ellipse cx="32" cy="30.5" rx="20.5" ry="4" fill={g('am')} />
      <circle cx="25" cy="30" r="1.6" fill="#5E9E36" /><circle cx="37" cy="30.5" r="1.8" fill="#F07A2A" />
      <rect x="41" y="12" width="4" height="20" rx="2" fill="#C9C2BD" transform="rotate(28 43 22)" />
      <path d="M22 21 c-3 -4 3 -6 0 -10 M30 20 c-3 -4 3 -6 0 -10" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".9" />
      {brillo('M13 36 c2 6 6 10 12 12')}
    </>,
    postres: <>
      <ellipse cx="32" cy="50" rx="22" ry="5" fill={g('cr')} stroke="#E8D9CC" />
      <path d="M17 48 l4 -22 h22 l4 22z" fill={g('am')} />
      <path d="M21 26 h22 c1 4 -2 6 -4 6 c-1 4 -4 4 -5 1 c-2 4 -6 3 -6 -1 c-4 1 -8 -2 -7 -6z" fill="#B5601E" />
      <ellipse cx="32" cy="26" rx="11" ry="2.6" fill="#C8742E" />
      <circle cx="32" cy="20" r="3.4" fill={g('co')} /><path d="M32 17 q2 -4 5 -4" stroke="#3F9142" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {brillo('M23 35 l-2 10')}
    </>,
    ofertas: <>
      <path d="M32 6 l6 5 l8 -1 l2 8 l7 4 l-3 7 l3 7 l-7 4 l-2 8 l-8 -1 l-6 5 l-6 -5 l-8 1 l-2 -8 l-7 -4 l3 -7 l-3 -7 l7 -4 l2 -8 l8 1z" fill={g('co')} />
      <circle cx="25" cy="25" r="4" fill="#fff" /><circle cx="39" cy="39" r="4" fill="#fff" />
      <path d="M40 23 L24 41" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      {brillo('M18 17 c3 -3 6 -5 10 -6')}
    </>,
    delivery: <>
      <circle cx="17" cy="45" r="7" fill={g('gr')} /><circle cx="17" cy="45" r="3" fill="#C9C2BD" />
      <circle cx="47" cy="45" r="7" fill={g('gr')} /><circle cx="47" cy="45" r="3" fill="#C9C2BD" />
      <path d="M14 41 h20 l6 -12 h8 l4 12" fill="none" stroke="#3A2F33" strokeWidth="3" strokeLinejoin="round" />
      <path d="M22 41 c0 -8 6 -12 14 -12 l2 12z" fill={g('co')} />
      <rect x="8" y="20" width="18" height="15" rx="3.5" fill={g('co')} /><path d="M8 25 h18" stroke="#fff" strokeWidth="1.6" opacity=".7" />
      <circle cx="38" cy="17" r="5" fill="#FFD7B5" /><path d="M33 16 a5 5 0 0 1 10 0z" fill={g('co')} />
      {brillo('M11 23 h6')}
    </>,
    recojo: <>
      <path d="M14 22 h36 l-3 30 c-.3 2 -2 3 -4 3 h-22 c-2 0 -3.7 -1 -4 -3z" fill={g('co')} />
      <path d="M24 26 v-6 a8 8 0 0 1 16 0 v6" fill="none" stroke="#A8004C" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="32" cy="38" rx="8" ry="6" fill="#fff" opacity=".9" /><path d="M27 38 h10 M32 33 v10" stroke="#E8137A" strokeWidth="2" strokeLinecap="round" />
      {brillo('M18 27 l-1.5 18')}
    </>,
    casa: <>
      <path d="M10 30 L32 11 L54 30" fill="none" stroke="#A8004C" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 28 L32 14 L49 28 V52 H15z" fill={g('cr')} stroke="#E8D9CC" />
      <path d="M10 30 L32 11 L54 30 L50 32 L32 17 L14 32z" fill={g('co')} />
      <rect x="27" y="38" width="10" height="14" rx="2" fill={g('ba')} />
      <rect x="18" y="34" width="7" height="7" rx="1.5" fill="#8EC7F0" /><rect x="39" y="34" width="7" height="7" rx="1.5" fill="#8EC7F0" />
      {brillo('M19 30 L31 20')}
    </>,
    favoritos: <>
      <path d="M32 52 C18 43 8 35 8 24 c0 -7 5.5 -12 12 -12 c5 0 9 3 12 7 c3 -4 7 -7 12 -7 c6.5 0 12 5 12 12 c0 11 -10 19 -24 28z" fill={g('co')} />
      {brillo('M15 22 c0 -3 2.5 -5 5.5 -5')}
    </>,
    mapa: <>
      <path d="M32 54 c-10 -12 -16 -21 -16 -29 a16 16 0 0 1 32 0 c0 8 -6 17 -16 29z" fill={g('co')} />
      <circle cx="32" cy="25" r="6.5" fill="#fff" />
      {brillo('M21 19 c1.5 -4 5 -6.5 9 -7')}
    </>,
    trofeo: <>
      <path d="M16 14 h-6 c0 10 5 15 12 15 M48 14 h6 c0 10 -5 15 -12 15" fill="none" stroke="#E0A11F" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M16 10 h32 v8 c0 11 -7 18 -16 18 s-16 -7 -16 -18z" fill={g('am')} />
      <rect x="28" y="35" width="8" height="9" fill="#E0A11F" />
      <rect x="19" y="44" width="26" height="9" rx="3" fill={g('co')} />
      <path d="M32 15 l2.4 4.8 5.3 .8 -3.8 3.7 .9 5.3 -4.8 -2.5 -4.8 2.5 .9 -5.3 -3.8 -3.7 5.3 -.8z" fill="#fff" opacity=".9" />
      {brillo('M20 14 v6 c0 3 1 6 3 8')}
    </>,
    monedas: <>
      <ellipse cx="38" cy="44" rx="15" ry="6" fill="#D9961E" /><rect x="23" y="36" width="30" height="8" fill="#E9A92A" /><ellipse cx="38" cy="36" rx="15" ry="6" fill={g('am')} />
      <ellipse cx="25" cy="34" rx="15" ry="6" fill="#D9961E" /><rect x="10" y="22" width="30" height="12" fill="#E9A92A" /><ellipse cx="25" cy="22" rx="15" ry="6" fill={g('am')} />
      <text x="25" y="25.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#A7680C" fontFamily="system-ui, sans-serif">S/</text>
      {brillo('M14 21 c2 -2 6 -3 10 -3')}
    </>,
    cerca: <>
      <circle cx="32" cy="32" r="22" fill="#FFE3E1" /><circle cx="32" cy="32" r="14" fill="#FFC9C4" />
      <circle cx="32" cy="32" r="7" fill={g('co')} /><circle cx="32" cy="32" r="2.6" fill="#fff" />
      <path d="M32 6 v8 M32 50 v8 M6 32 h8 M50 32 h8" stroke="#E8137A" strokeWidth="3" strokeLinecap="round" />
    </>,
    regalo: <>
      <rect x="11" y="26" width="42" height="27" rx="4" fill={g('co')} />
      <rect x="8" y="19" width="48" height="10" rx="3" fill="#FF8F86" />
      <rect x="29" y="19" width="6" height="34" fill={g('am')} />
      <path d="M32 19 c-6 -9 -15 -7 -13 -2 c1 3 7 3 13 2z M32 19 c6 -9 15 -7 13 -2 c-1 3 -7 3 -13 2z" fill={g('am')} />
      {brillo('M15 31 v14')}
    </>,
    reloj: <>
      <circle cx="32" cy="33" r="21" fill={g('cr')} stroke="#E8D9CC" strokeWidth="1.2" />
      <circle cx="32" cy="33" r="17" fill="#fff" />
      <path d="M32 21 v12 l8 5" fill="none" stroke="#E8137A" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="27" y="7" width="10" height="5" rx="2" fill={g('co')} />
      {brillo('M18 26 c2 -5 6 -8 11 -9')}
    </>,
  }
  return (
    <svg viewBox="0 0 64 64" className={className} role={titulo ? 'img' : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true}>
      {defs}{sombra}{dibujos[nombre]}
    </svg>
  )
}

/** Burbuja redonda con el ícono (fila de categorías, accesos rápidos) */
export function BurbujaIcono({ nombre, activo = false, size = 62 }: { nombre: NombreIcono; activo?: boolean; size?: number }) {
  return (
    <span className={`grid place-items-center rounded-full transition ${activo ? 'bg-guinda-50 ring-2 ring-guinda' : 'bg-[#FFF0EE]'}`} style={{ width: size, height: size }}>
      <Icono3D nombre={nombre} className="h-[78%] w-[78%]" />
    </span>
  )
}
