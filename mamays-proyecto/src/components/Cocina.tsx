/**
 * Gráficos de cocina de MAMAYS: olla criolla hirviendo, ollitas y tenedores para calificar,
 * corazón animado de favoritos y cargador “hirviendo”.
 */
import { useEffect, useId, useState } from 'react'

/* ---------------- Olla criolla (SVG animado) ----------------
   Olla de barro con su guiso (pollo, papa, zanahoria, arvejas y culantro) hirviendo:
   burbujas que revientan, vapor que sube y el guiso que se mueve. Con `escena` se sirve
   sobre un aguayo con arroz, salsa criolla y limón, como en la mesa de una mamá. */
export function OllaCriolla({ apagada = false, escena = false, className = '' }: { apagada?: boolean; escena?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '')
  const u = (n: string) => `url(#${n}-${id})`
  const vivo = !apagada
  const arvejas: [number, number][] = [[78, 100], [92, 92], [118, 104], [124, 120], [150, 88], [160, 116], [176, 98], [188, 124], [206, 116], [222, 104], [100, 126], [138, 98], [212, 90], [170, 84], [86, 116]]
  return (
    <svg viewBox={escena ? '-6 -22 372 284' : '20 -18 260 258'} className={`h-auto w-full ${className}`} role="img" aria-label={apagada ? 'Olla de barro apagada' : 'Olla de barro con guiso hirviendo'}>
      <defs>
        <linearGradient id={`barro-${id}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#B4492A" /><stop offset=".28" stopColor="#E0784C" /><stop offset=".55" stopColor="#CC5E36" /><stop offset="1" stopColor="#8E3519" /></linearGradient>
        <linearGradient id={`sombra-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity="0" /><stop offset=".6" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".32" /></linearGradient>
        <linearGradient id={`borde-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#EE8A5C" /><stop offset="1" stopColor="#BF5430" /></linearGradient>
        <radialGradient id={`caldo-${id}`} cx=".45" cy=".4" r=".7"><stop offset="0" stopColor={apagada ? '#D9B36A' : '#F7C64C'} /><stop offset=".7" stopColor={apagada ? '#BF8F45' : '#E39A22'} /><stop offset="1" stopColor="#B86A17" /></radialGradient>
        <radialGradient id={`pollo-${id}`} cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#FBE2AE" /><stop offset=".55" stopColor="#EFB866" /><stop offset="1" stopColor="#CF8635" /></radialGradient>
        <linearGradient id={`papa-${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFEFA8" /><stop offset="1" stopColor="#E9C55A" /></linearGradient>
        <linearGradient id={`tapa-${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#EC8558" /><stop offset=".6" stopColor="#C9592F" /><stop offset="1" stopColor="#9C3D1D" /></linearGradient>
        <clipPath id={`boca-${id}`}><ellipse cx="150" cy="106" rx="95" ry="27" /></clipPath>
        <filter id={`difuso-${id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" /></filter>
      </defs>

      {escena && (
        <g>
          {/* aguayo (manta andina) sobre la mesa */}
          <path d="M-6 196 L366 176 L366 262 L-6 262 Z" fill="#7B2D8E" />
          {[['#E4337A', 0], ['#F2A33A', 9], ['#2E9C6A', 15], ['#E4337A', 21], ['#2F6FC0', 29], ['#F2A33A', 36], ['#E4337A', 44], ['#FFD45A', 52], ['#2E9C6A', 58]].map(([c, o]) => (
            <path key={o as number} d={`M-6 ${200 + (o as number)} L366 ${180 + (o as number)}`} stroke={c as string} strokeWidth="4" strokeDasharray={(o as number) % 2 ? '10 4' : '0'} />
          ))}
          {/* rombos andinos */}
          {Array.from({ length: 16 }, (_, k) => { const x = k * 24; const y = 222 - x * 20 / 372; return <path key={k} d={`M${x} ${y} l6 -5 l6 5 l-6 5 z`} fill="#FFF4D6" opacity=".9" /> })}
          {/* arroz con perejil (atrás) */}
          <ellipse cx="300" cy="100" rx="48" ry="15" fill="#B4492A" />
          <path d="M254 100 Q258 134 300 138 Q342 134 346 100 Z" fill={u('barro')} />
          <path d="M258 100 Q262 76 300 72 Q338 76 342 100 Z" fill="#FBFAF4" />
          {[[270, 94], [282, 88], [296, 84], [310, 87], [324, 92], [334, 97], [276, 98], [290, 94], [304, 96], [318, 98], [300, 77], [288, 80], [312, 80]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="2.6" ry="1.3" fill="#E6E1D2" transform={`rotate(${(i * 37) % 90 - 45} ${x} ${y})`} />)}
          {[[284, 84], [298, 79], [312, 86], [292, 92], [322, 94]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="#3E8E3A" />)}
          {/* salsa criolla (adelante) */}
          <ellipse cx="312" cy="176" rx="42" ry="13" fill="#B4492A" />
          <path d="M270 176 Q274 206 312 210 Q350 206 354 176 Z" fill={u('barro')} />
          <ellipse cx="312" cy="176" rx="36" ry="10" fill="#F4E3EE" />
          {[[296, 172], [304, 178], [318, 171], [328, 177], [312, 181]].map(([x, y], i) => <path key={i} d={`M${x - 8} ${y} q8 -6 16 0`} fill="none" stroke="#A23E8F" strokeWidth="2.4" strokeLinecap="round" />)}
          {[[300, 176], [320, 175], [310, 170]].map(([x, y], i) => <rect key={i} x={x - 4} y={y - 3} width="8" height="6" rx="2" fill="#E8392C" />)}
          {[[306, 174], [324, 180]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill="#3E8E3A" />)}
          {/* limón */}
          <path d="M236 226 a20 20 0 0 1 36 -10 l-18 10 z" fill="#B8D94A" stroke="#7DA62A" strokeWidth="2" />
          <path d="M240 225 a15 15 0 0 1 28 -8" fill="none" stroke="#E8F4B4" strokeWidth="2" />
        </g>
      )}

      {/* vapor que sube */}
      {vivo && (
        <g fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="9" opacity=".75" filter={`url(#difuso-${id})`}>
          {[96, 132, 168, 204].map((x, i) => (
            <path key={x} className="olla-vapor2" style={{ animationDelay: `${i * 0.55}s` }} d={`M${x} 84 C${x - 16} 64 ${x + 16} 48 ${x} 28 C${x - 12} 14 ${x + 10} 6 ${x} -8`} />
          ))}
        </g>
      )}

      {/* tapa apoyada atrás, a la izquierda */}
      <g transform="rotate(-24 70 70)">
        <ellipse cx="70" cy="86" rx="58" ry="14" fill="#8E3519" />
        <path d="M12 84 Q14 40 70 36 Q126 40 128 84 Z" fill={u('tapa')} />
        <ellipse cx="70" cy="34" rx="12" ry="6" fill="#C9592F" /><ellipse cx="70" cy="31" rx="9" ry="4" fill="#EC8558" />
        <path d="M28 70 Q40 48 66 44" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="5" strokeLinecap="round" />
      </g>

      {/* sombra en la mesa */}
      <ellipse cx="150" cy="224" rx="108" ry="12" fill="#000" opacity=".18" />

      {/* asas */}
      <path d="M50 128 C20 122 18 162 50 160" fill="none" stroke="#A9441F" strokeWidth="14" strokeLinecap="round" />
      <path d="M50 128 C26 124 24 158 50 156" fill="none" stroke="#E0784C" strokeWidth="5" strokeLinecap="round" opacity=".7" />
      <path d="M250 128 C280 122 282 162 250 160" fill="none" stroke="#8E3519" strokeWidth="14" strokeLinecap="round" />
      <path d="M250 128 C274 124 276 158 250 156" fill="none" stroke="#C25A33" strokeWidth="5" strokeLinecap="round" opacity=".7" />

      {/* cuerpo de barro */}
      <path d="M40 104 C36 164 70 220 150 222 C230 220 264 164 260 104 Z" fill={u('barro')} />
      <path d="M40 104 C36 164 70 220 150 222 C230 220 264 164 260 104 Z" fill={u('sombra')} />
      <path d="M62 132 C62 168 82 196 112 206" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="8" strokeLinecap="round" />

      {/* boca: borde grueso, pared interior y guiso */}
      <ellipse cx="150" cy="102" rx="113" ry="34" fill={u('borde')} />
      <ellipse cx="150" cy="104" rx="101" ry="29" fill="#7E2E15" />
      <ellipse cx="150" cy="106" rx="95" ry="27" fill={u('caldo')} />
      <g clipPath={`url(#boca-${id})`}>
        <g className={vivo ? 'olla-guiso' : ''}>
          {/* pollo */}
          {[[108, 98, -12], [168, 92, 10], [142, 116, 4], [198, 112, -8], [82, 112, 14]].map(([x, y, r], i) => (
            <g key={i} transform={`rotate(${r} ${x} ${y})`}>
              <path d={`M${x - 17} ${y + 2} C${x - 18} ${y - 9} ${x - 4} ${y - 13} ${x + 6} ${y - 10} C${x + 18} ${y - 8} ${x + 20} ${y + 4} ${x + 10} ${y + 9} C${x} ${y + 13} ${x - 14} ${y + 11} ${x - 17} ${y + 2} Z`} fill={u('pollo')} />
              {[[-6, -3], [3, -5], [8, 2], [-2, 4]].map(([dx, dy], k) => <circle key={k} cx={x + dx} cy={y + dy} r=".9" fill="#8A4F1C" opacity=".7" />)}
            </g>
          ))}
          {/* papas */}
          {[[128, 92], [216, 98], [96, 124], [180, 122], [236, 116], [60, 100]].map(([x, y], i) => (
            <g key={i}><rect x={x - 8} y={y - 6} width="16" height="13" rx="4" fill={u('papa')} /><rect x={x - 6} y={y - 5} width="7" height="3" rx="1.5" fill="#fff" opacity=".55" /></g>
          ))}
          {/* zanahorias */}
          {[[150, 100, 20], [92, 104, -18], [204, 92, 32], [124, 126, -6], [226, 126, 12]].map(([x, y, r], i) => (
            <rect key={i} x={x - 8} y={y - 5} width="16" height="10" rx="3" fill="#F2782A" transform={`rotate(${r} ${x} ${y})`} />
          ))}
          {/* arvejas */}
          {arvejas.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="3.6" fill="#5E9E36" /><circle cx={x - 1} cy={y - 1.2} r="1.2" fill="#CDE89A" /></g>)}
          {/* culantro */}
          {[[118, 96], [176, 108], [146, 90], [208, 104], [90, 118], [160, 124]].map(([x, y], i) => (
            <g key={i} fill="#2F8A34" transform={`rotate(${i * 40} ${x} ${y})`}>
              <circle cx={x} cy={y - 2.6} r="2.4" /><circle cx={x - 2.4} cy={y + 1.2} r="2.4" /><circle cx={x + 2.4} cy={y + 1.2} r="2.4" />
            </g>
          ))}
        </g>
        {/* burbujas que suben y revientan */}
        {vivo && [[74, 106, 4], [112, 110, 3], [134, 102, 5], [186, 102, 3.5], [214, 110, 4.5], [160, 108, 3], [98, 94, 3], [230, 98, 3]].map(([x, y, r], i) => (
          <circle key={i} className="olla-burbuja" style={{ animationDelay: `${i * 0.27}s` }} cx={x} cy={y} r={r} fill="#FFE7A6" fillOpacity=".55" stroke="#FFF4D2" strokeWidth="1.2" />
        ))}
        {/* brillo del caldo */}
        {vivo && <ellipse className="olla-brillo" cx="120" cy="100" rx="26" ry="5" fill="#fff" opacity=".25" />}
      </g>
      {/* brillo del borde */}
      <path d="M58 92 Q90 72 140 70" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

/* ---------------- Calificación: ollitas (mamitas) y tenedores (platos y comensales) ---------------- */
export type Nivel = { color: string; texto: 'Bajo' | 'Medio' | 'Alto' }
/** Color según el nivel: bajo (rojo), medio (ámbar) o alto (verde) */
export function nivel(v: number): Nivel {
  if (v >= 4) return { color: '#1F8A5B', texto: 'Alto' }
  if (v >= 2.5) return { color: '#C86A10', texto: 'Medio' }
  return { color: '#C62828', texto: 'Bajo' }
}
const VACIO = '#E6D9D5'

/** Íconos de calificación con aspecto real: olla de barro (mamita) y tenedor de metal (plato).
 *  La parte «llena» va a todo color; el resto queda en gris tenue (sirve para 4,5 · 3,7…). */
function Dibujo({ tipo, id }: { tipo: 'olla' | 'tenedor'; id: string }) {
  if (tipo === 'olla') return (
    <g>
      <defs>
        <linearGradient id={`${id}c`} x1="0" x2="1"><stop offset="0" stopColor="#8A3A1A" /><stop offset=".28" stopColor="#D9773F" /><stop offset=".55" stopColor="#C2602F" /><stop offset="1" stopColor="#7A3216" /></linearGradient>
        <linearGradient id={`${id}t`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#A9512A" /><stop offset="1" stopColor="#6B2A12" /></linearGradient>
      </defs>
      <g stroke="#B9B9B9" strokeWidth=".9" strokeLinecap="round" fill="none" opacity=".8">
        <path d="M9.4 5.6c-.9-.9.9-1.6 0-2.6" /><path d="M12 5.2c-.9-.9.9-1.6 0-2.6" /><path d="M14.6 5.6c-.9-.9.9-1.6 0-2.6" />
      </g>
      <rect x="10.7" y="6" width="2.6" height="1.8" rx=".9" fill="#5E240E" />
      <ellipse cx="12" cy="8.9" rx="7.6" ry="1.9" fill={`url(#${id}t)`} />
      <path d="M3.6 9.9h16.8c0 6.4-3.6 10.4-8.4 10.4S3.6 16.3 3.6 9.9Z" fill={`url(#${id}c)`} />
      <path d="M3.6 9.9h16.8c0 .8-.06 1.5-.17 2.2H3.77c-.11-.7-.17-1.4-.17-2.2Z" fill="#7A3216" opacity=".55" />
      <path d="M3.9 11.2c-2.1 0-2.1 3.3.3 3.3M20.1 11.2c2.1 0 2.1 3.3-.3 3.3" stroke="#6B2A12" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M5.4 14.2q6.6 2.6 13.2 0" stroke="#F1D3A8" strokeWidth=".8" fill="none" opacity=".85" />
      <ellipse cx="7.6" cy="14.6" rx="1" ry="2.6" fill="#fff" opacity=".28" transform="rotate(-12 7.6 14.6)" />
    </g>
  )
  return (
    <g transform="rotate(-22 12 12)">
      <defs>
        <linearGradient id={`${id}m`} x1="0" x2="1"><stop offset="0" stopColor="#4F5963" /><stop offset=".35" stopColor="#D5DBE2" /><stop offset=".62" stopColor="#8B95A1" /><stop offset="1" stopColor="#46505A" /></linearGradient>
      </defs>
      {[8.2, 10.3, 12.4, 14.5].map((x) => <rect key={x} x={x} y="1.8" width="1.3" height="7.4" rx=".65" fill={`url(#${id}m)`} stroke="#3E4750" strokeWidth=".3" />)}
      <path d="M8 8.4h7.8v1.3c0 2.3-1.4 3.4-2.6 3.7v7.3a1.2 1.2 0 0 1-2.4 0v-7.3C9.6 13.1 8 12 8 9.7Z" fill={`url(#${id}m)`} stroke="#3E4750" strokeWidth=".35" />
      <path d="M11.5 14.2v6" stroke="#fff" strokeWidth=".45" strokeLinecap="round" opacity=".75" />
    </g>
  )
}
export function Icono({ tipo, frac, size }: { tipo: 'olla' | 'tenedor'; frac: number; color?: string; size: number }) {
  const id = useId().replace(/:/g, '')
  const f = Math.max(0, Math.min(1, frac))
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="shrink-0" style={{ filter: 'drop-shadow(0 1px .6px rgb(0 0 0 / .18))' }}>
      <defs>
        <clipPath id={`${id}l`}><rect x="0" y="0" width={24 * f} height="24" /></clipPath>
        <clipPath id={`${id}v`}><rect x={24 * f} y="0" width={24 * (1 - f)} height="24" /></clipPath>
        <filter id={`${id}g`}><feColorMatrix type="saturate" values="0" /></filter>
      </defs>
      {f > 0 && <g clipPath={`url(#${id}l)`}><Dibujo tipo={tipo} id={`${id}a`} /></g>}
      {f < 1 && <g clipPath={`url(#${id}v)`} filter={`url(#${id}g)`} opacity=".28"><Dibujo tipo={tipo} id={`${id}b`} /></g>}
    </svg>
  )
}

function Puntaje({ tipo, value, count, size = 15, etiqueta = false, compacto = false, className = '' }: { tipo: 'olla' | 'tenedor'; value: number | null | undefined; count?: number; size?: number; etiqueta?: boolean; /** un solo ícono + número (tarjetas) */ compacto?: boolean; className?: string }) {
  const nombre = tipo === 'olla' ? 'ollitas' : 'tenedores'
  if (value == null || !Number.isFinite(value)) return <span className={`text-[12px] text-gris ${className}`}>{compacto ? 'Nuevo' : `Nuevo · sin ${nombre} aún`}</span>
  const n = nivel(value)
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-label={`${value.toFixed(1).replace('.', ',')} de 5 ${nombre}, nivel ${n.texto.toLowerCase()}${count != null ? `, ${count} calificaciones` : ''}`} data-testid={`puntaje-${tipo}`}>
      <span className="inline-flex items-center gap-[1px]">{(compacto ? [0] : [0, 1, 2, 3, 4]).map((i) => <Icono key={i} tipo={tipo} frac={compacto ? 1 : value - i} color={n.color} size={size} />)}</span>
      <b className="text-[12.5px]" style={{ color: n.color }}>{value.toFixed(1).replace('.', ',')}</b>
      {etiqueta && <span className="rounded-full px-1.5 py-px text-[10px] font-extrabold text-white" style={{ background: n.color }}>{n.texto}</span>}
      {count != null && <span className="text-[11.5px] text-gris">({count})</span>}
    </span>
  )
}
export const Ollitas = (p: Omit<Parameters<typeof Puntaje>[0], 'tipo'>) => <Puntaje tipo="olla" {...p} />
export const Tenedores = (p: Omit<Parameters<typeof Puntaje>[0], 'tipo'>) => <Puntaje tipo="tenedor" {...p} />

function PuntajeInput({ tipo, value, onChange, label }: { tipo: 'olla' | 'tenedor'; value: number; onChange: (n: number) => void; label: string }) {
  const nombre = tipo === 'olla' ? 'ollitas' : 'tenedores'
  const color = value ? nivel(value).color : VACIO
  const textos = ['Muy malo', 'Malo', 'Regular', 'Bueno', '¡Excelente!']
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((k) => (
          <button key={k} type="button" role="radio" aria-checked={value === k} aria-label={`${label}: ${k} ${k === 1 ? (tipo === 'olla' ? 'ollita' : 'tenedor') : nombre}`}
            onClick={() => onChange(k)} className={`grid h-10 w-10 place-items-center rounded-xl transition active:scale-90 ${value >= k ? 'bg-white shadow-sm' : ''}`}>
            <Icono tipo={tipo} frac={value >= k ? 1 : 0} color={color} size={26} />
          </button>
        ))}
      </div>
      {value > 0 && <span className="text-[12px] font-bold" style={{ color }}>{textos[value - 1]}</span>}
    </div>
  )
}
export const OllitasInput = (p: Omit<Parameters<typeof PuntajeInput>[0], 'tipo'>) => <PuntajeInput tipo="olla" {...p} />
export const TenedoresInput = (p: Omit<Parameters<typeof PuntajeInput>[0], 'tipo'>) => <PuntajeInput tipo="tenedor" {...p} />

/* ---------------- Corazón de favoritos con latido y chispas ---------------- */
export function Corazon({ on, onToggle, label, className = '', size = 18 }: { on: boolean; onToggle: () => void; label: string; className?: string; size?: number }) {
  const [anim, setAnim] = useState(0)
  useEffect(() => { if (!anim) return; const t = setTimeout(() => setAnim(0), 750); return () => clearTimeout(t) }, [anim])
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!on) setAnim(Date.now()); onToggle() }}
      aria-label={label} aria-pressed={on} data-testid="corazon"
      className={`grid place-items-center rounded-full bg-white/95 shadow ${on ? 'text-guinda' : 'text-[#b0919a]'} ${className}`}>
      <svg key={anim} viewBox="0 0 24 24" width={size} height={size} className={anim ? 'corazon-latido' : ''} aria-hidden>
        <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.2C19.5 16.4 12 21 12 21Z"
          fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      {anim > 0 && (
        <span className="pointer-events-none absolute inset-0" aria-hidden>
          {[0, 60, 120, 180, 240, 300].map((g) => <span key={g} className="corazon-chispa" style={{ ['--g' as string]: `${g}deg` }} />)}
        </span>
      )}
    </button>
  )
}

/* ---------------- Cargador “hirviendo” ---------------- */
export function Hirviendo({ texto = 'Cocinando…' }: { texto?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10" role="status" aria-live="polite">
      <div className="w-20"><OllaCriolla /></div>
      {texto && <p className="text-sm font-semibold text-gris">{texto}</p>}
    </div>
  )
}

/** Separador tipo mantel a cuadros */
export const Mantel = ({ className = '' }: { className?: string }) => <div className={`mantel h-2 w-full ${className}`} aria-hidden />

/** El platito servido sobre una mesita de madera: plato redondo, mantelito y cubiertos */
export function PlatoMesa({ src, alt, className = '', plato = 72 }: { src?: string; alt: string; className?: string; /** tamaño del plato en % del ancho */ plato?: number }) {
  return (
    <div className={`mesita relative overflow-hidden ${className}`} data-testid="plato-mesa">
      <div className="mesita-mantel" aria-hidden />
      <svg viewBox="0 0 20 80" className="absolute left-[3%] top-1/2 h-[62%] -translate-y-1/2" aria-hidden>
        <g fill="#E3E7EC" stroke="#9AA3AD" strokeWidth=".6"><rect x="5" y="2" width="1.6" height="18" rx=".8" /><rect x="9.2" y="2" width="1.6" height="18" rx=".8" /><rect x="13.4" y="2" width="1.6" height="18" rx=".8" /><path d="M4.6 18h11v3c0 4-2.5 6-4 6.6V76a1.5 1.5 0 0 1-3 0V27.6C7 27 4.6 25 4.6 21Z" /></g>
      </svg>
      <svg viewBox="0 0 20 80" className="absolute right-[3%] top-1/2 h-[62%] -translate-y-1/2" aria-hidden>
        <g fill="#E3E7EC" stroke="#9AA3AD" strokeWidth=".6"><path d="M8 3c5 2 7 12 7 26v6H8Z" /><rect x="7.6" y="35" width="3.2" height="42" rx="1.6" fill="#8A5A3B" stroke="#6B4129" /></g>
      </svg>
      <div className="absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-[3.5%] shadow-[0_14px_26px_-10px_rgb(60_30_10/0.65)]" style={{ width: `${plato}%`, maxHeight: '92%' }}>
        <div className="h-full w-full overflow-hidden rounded-full ring-1 ring-black/5">
          {src ? <img src={src} alt={alt} className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center bg-crema-200 text-[40px]" aria-label={alt}>🍲</div>}
        </div>
      </div>
    </div>
  )
}
