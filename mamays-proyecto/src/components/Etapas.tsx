/**
 * Íconos ilustrados y ANIMADOS de cada etapa del pedido (a todo color) y la escena del repartidor en moto.
 * Se usan en el seguimiento del pedido, en las notificaciones y en el historial de avisos.
 */
import type { CSSProperties, ReactNode } from 'react'
import type { AppNotification, OrderStatus } from '../lib/types'

export type Etapa = 'enviado' | 'aceptado' | 'preparando' | 'listo' | 'mesa' | 'en_camino' | 'llegada' | 'entregado'
  | 'rechazado' | 'monedas' | 'tenedores' | 'comentario' | 'nuevo' | 'premio' | 'aviso'

const Svg = ({ children, size, anim, gris, style }: { children: ReactNode; size: number; anim: boolean; gris?: boolean; style?: CSSProperties }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} className={gris ? 'ic-quieto' : anim ? 'ic-anim' : 'ic-sin'} style={style} aria-hidden>{children}</svg>
)

/** Dibujo de cada etapa. anim=false lo deja quieto; gris=true lo apaga (una etapa que aún no llega) */
export function IconoEtapa({ tipo, size = 44, anim = true, gris = false }: { tipo: Etapa; size?: number; anim?: boolean; gris?: boolean }) {
  const P = { size, anim, gris }
  switch (tipo) {
    case 'enviado': return ( // comanda escrita con lápiz
      <Svg {...P}>
        <rect x="12" y="8" width="34" height="46" rx="5" fill="#fff" stroke="#E2D6D0" strokeWidth="2" />
        <rect x="12" y="8" width="34" height="10" rx="5" fill="#E8137A" /><rect x="12" y="13" width="34" height="5" fill="#E8137A" />
        <circle cx="29" cy="13" r="2.4" fill="#fff" />
        {[25, 32, 39].map((y, i) => <rect key={y} x="18" y={y} width={[20, 16, 12][i]} height="3" rx="1.5" fill="#D9CCC6" />)}
        <g className="ic-lapiz"><g transform="rotate(35 46 40)">
          <rect x="42" y="22" width="8" height="26" rx="2" fill="#F6C945" /><rect x="42" y="22" width="8" height="5" rx="2" fill="#F48FB1" />
          <rect x="42" y="26" width="8" height="2" fill="#B8BEC6" /><path d="M42 48 L46 56 L50 48 Z" fill="#E8B07A" /><path d="M45 53.5 L46 56 L47 53.5 Z" fill="#4A3238" />
        </g></g>
      </Svg>)
    case 'aceptado': return ( // sello verde con check y chispitas
      <Svg {...P}>
        <g className="ic-pop" style={{ transformOrigin: '32px 34px' }}>
          <path d="M32 8l5 4 6-1 3 5 6 2-1 6 4 5-4 5 1 6-6 2-3 5-6-1-5 4-5-4-6 1-3-5-6-2 1-6-4-5 4-5-1-6 6-2 3-5 6 1z" fill="#2EAD6B" />
          <circle cx="32" cy="34" r="14" fill="#3CC47E" /><path d="M24 34l6 6 11-12" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {[[10, 12, 0], [54, 14, .4], [52, 54, .8]].map(([x, y, d]) => <path key={x} className="ic-brillo" style={{ animationDelay: `${d}s`, transformOrigin: `${x}px ${y}px` }} d={`M${x} ${y - 5}l1.4 3.6 3.6 1.4-3.6 1.4L${x} ${y + 5}l-1.4-3.6-3.6-1.4 3.6-1.4z`} fill="#F6C945" />)}
      </Svg>)
    case 'preparando': return ( // ollita cocinándose
      <Svg {...P}>
        <g fill="none" stroke="#B9C7D6" strokeWidth="3" strokeLinecap="round">
          <path className="ic-vapor" d="M24 18c-4-4 4-6 0-11" /><path className="ic-vapor" style={{ animationDelay: '.5s' }} d="M32 17c-4-4 4-6 0-12" /><path className="ic-vapor" style={{ animationDelay: '1s' }} d="M40 18c-4-4 4-6 0-11" />
        </g>
        {[22, 30, 38].map((x, i) => <path key={x} className="ic-llama" style={{ animationDelay: `${i * .15}s` }} d={`M${x} 62c-5-5-3-9 1-14 1 4 6 6 5 10-.5 2-3 4-6 4z`} fill={i === 1 ? '#F59E1B' : '#E8451F'} />)}
        <path d="M8 26h48" stroke="#7A321C" strokeWidth="0" />
        <path d="M10 28c-2 12 4 22 22 22s24-10 22-22Z" fill="#B4532E" /><path d="M14 30c0 8 4 15 12 17" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
        <path d="M10 31c-6 0-6 7 0 7M54 31c6 0 6 7 0 7" fill="none" stroke="#7A321C" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="32" cy="28" rx="23" ry="6" fill="#7A321C" /><ellipse cx="32" cy="28.5" rx="19" ry="3.6" fill="#F4B54C" />
        {[[24, 28], [34, 29], [41, 28]].map(([x, y], i) => <circle key={x} className="ic-burbuja" style={{ animationDelay: `${i * .3}s` }} cx={x} cy={y} r="2" fill="#FFE3A3" />)}
        <path d="M30 40q2 3 4 0" fill="none" stroke="#F2C14E" strokeWidth="2" strokeLinecap="round" />
      </Svg>)
    case 'listo': case 'mesa': return ( // plato con campana que se levanta
      <Svg {...P}>
        <g fill="none" stroke="#B9C7D6" strokeWidth="2.6" strokeLinecap="round"><path className="ic-vapor" d="M28 36c-3-3 3-5 0-8" /><path className="ic-vapor" style={{ animationDelay: '.6s' }} d="M36 36c-3-3 3-5 0-8" /></g>
        <ellipse cx="32" cy="50" rx="27" ry="6" fill="#E9DFDA" /><ellipse cx="32" cy="48.5" rx="22" ry="4" fill="#fff" />
        <ellipse cx="32" cy="46" rx="12" ry="3.5" fill={tipo === 'mesa' ? '#7FB069' : '#F4B54C'} />
        <g className="ic-campana" style={{ transformOrigin: '12px 46px' }}>
          <path d="M8 46c0-14 11-24 24-24s24 10 24 24Z" fill="#C9D2DA" /><path d="M14 42c1-9 8-15 16-16" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="6" y="44" width="52" height="4" rx="2" fill="#A9B4BE" /><circle cx="32" cy="20" r="4" fill="#A9B4BE" />
        </g>
        <path className="ic-brillo" style={{ transformOrigin: '54px 14px' }} d="M54 9l1.4 3.6 3.6 1.4-3.6 1.4L54 19l-1.4-3.6-3.6-1.4 3.6-1.4z" fill="#F6C945" />
      </Svg>)
    case 'en_camino': return ( // moto de reparto
      <Svg {...P}>
        <g className="ic-viento" stroke="#C9D6E3" strokeWidth="3" strokeLinecap="round"><path d="M2 30h9M0 38h8M4 46h7" /></g>
        <g className="ic-moto">
          <rect x="14" y="18" width="17" height="15" rx="3" fill="#D80062" /><rect x="14" y="23" width="17" height="3" fill="#fff" opacity=".8" />
          <circle cx="40" cy="14" r="6.5" fill="#E8382F" /><path d="M41 12h6v4h-6z" fill="#2E2326" opacity=".85" />
          <path d="M34 21c3-1 7 0 8 4l2 9h-9z" fill="#F26B3A" /><path d="M35 34l-3 10" stroke="#2E2326" strokeWidth="4" strokeLinecap="round" />
          <path d="M12 44c0-5 4-9 9-9h17l9-13" fill="none" stroke="#E8382F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M28 44h16c2-6-2-10-6-10" fill="#E8382F" /><path d="M45 21l5-1" stroke="#2E2326" strokeWidth="3" strokeLinecap="round" />
        </g>
        {[16, 48].map((x) => <g key={x} className="ic-rueda" style={{ transformOrigin: `${x}px 48px` }}><circle cx={x} cy="48" r="8" fill="#2E2326" /><circle cx={x} cy="48" r="3.5" fill="#C9D2DA" /><path d={`M${x - 6} 48h12M${x} 42v12`} stroke="#6B5A5E" strokeWidth="1.5" /></g>)}
      </Svg>)
    case 'llegada': return ( // casita con pin que rebota
      <Svg {...P}>
        <ellipse className="ic-onda" cx="32" cy="58" rx="16" ry="4" fill="#E8137A" opacity=".35" style={{ transformOrigin: '32px 58px' }} />
        <path d="M10 34L32 16l22 18v22H10Z" fill="#FFE3C2" /><path d="M6 36L32 14l26 22" fill="none" stroke="#C2452D" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="27" y="40" width="11" height="16" rx="2" fill="#8A5E33" /><circle cx="35" cy="48" r="1.2" fill="#F6C945" />
        <rect x="14" y="38" width="9" height="8" rx="1.5" fill="#8ED1F2" /><rect x="42" y="38" width="9" height="8" rx="1.5" fill="#8ED1F2" />
        <g className="ic-pin" style={{ transformOrigin: '32px 30px' }}>
          <path d="M32 2c-7 0-12 5-12 12 0 9 12 18 12 18s12-9 12-18c0-7-5-12-12-12z" fill="#E8137A" /><circle cx="32" cy="14" r="5" fill="#fff" />
        </g>
      </Svg>)
    case 'entregado': return ( // bolsa con comida, corazón y confeti
      <Svg {...P}>
        {[['#F6C945', 10, 16], ['#3CC47E', 52, 12], ['#4F8EF7', 8, 34], ['#FF5A7A', 56, 30], ['#B06BE0', 18, 6]].map(([c, x, y], i) => (
          <rect key={i} className="ic-confeti" style={{ animationDelay: `${i * .25}s` }} x={Number(x)} y={Number(y)} width="4" height="7" rx="1" fill={String(c)} transform={`rotate(${i * 37} ${x} ${y})`} />
        ))}
        <path d="M30 16c-2-6 2-9 6-7" fill="none" stroke="#5FB06A" strokeWidth="3" strokeLinecap="round" /><ellipse cx="25" cy="21" rx="6" ry="9" fill="#E9B65F" transform="rotate(-20 25 21)" />
        <rect x="35" y="12" width="7" height="16" rx="3" fill="#7A321C" />
        <path d="M14 26h36l-3 30H17Z" fill="#D9A066" /><path d="M14 26h36v5H14z" fill="#C48A52" />
        <path d="M24 34c0-4 6-4 8 0 2-4 8-4 8 0 0 5-8 9-8 9s-8-4-8-9z" fill="#FF5A7A" />
        <g className="ic-corazon" style={{ transformOrigin: '50px 20px' }}><path d="M46 16c0-3 4-3 5 0 1-3 5-3 5 0 0 4-5 7-5 7s-5-3-5-7z" fill="#FF5A7A" /></g>
      </Svg>)
    case 'rechazado': return (
      <Svg {...P}>
        <ellipse cx="32" cy="46" rx="26" ry="7" fill="#E9DFDA" /><ellipse cx="32" cy="44" rx="20" ry="4.5" fill="#fff" />
        <circle cx="32" cy="24" r="16" fill="#FDE2E2" /><path d="M25 17l14 14M39 17L25 31" stroke="#D80062" strokeWidth="5" strokeLinecap="round" />
      </Svg>)
    case 'monedas': return (
      <Svg {...P}>
        <g className="ic-moneda" style={{ transformOrigin: '32px 32px' }}>
          <circle cx="32" cy="32" r="22" fill="#E0A21A" /><circle cx="32" cy="32" r="18" fill="#F6C945" />
          <text x="32" y="40" textAnchor="middle" fontFamily="Baloo 2, sans-serif" fontWeight="800" fontSize="22" fill="#B07A12">M</text>
        </g>
        <path className="ic-brillo" style={{ transformOrigin: '52px 12px' }} d="M52 7l1.4 3.6 3.6 1.4-3.6 1.4L52 17l-1.4-3.6-3.6-1.4 3.6-1.4z" fill="#fff" stroke="#F6C945" strokeWidth="1" />
      </Svg>)
    case 'tenedores': return (
      <Svg {...P}>
        <circle cx="32" cy="32" r="26" fill="#E8F5EE" />
        <g className="ic-pop" style={{ transformOrigin: '32px 32px' }}><path d="M24 12h3v12h2V12h3v12h2V12h3v14c0 4-3 7-7 7.6L31 52a2.5 2.5 0 0 1-5 0l.9-18.4C23 33 20 30 20 26V12h3v12h1z" fill="#1F8A5B" transform="translate(4 0)" /></g>
      </Svg>)
    case 'comentario': return (
      <Svg {...P}>
        <g className="ic-pop" style={{ transformOrigin: '32px 30px' }}><path d="M8 14c0-4 3-6 6-6h36c4 0 6 2 6 6v24c0 4-2 6-6 6H26l-12 10v-10c-4 0-6-2-6-6z" fill="#4F8EF7" />
          {[22, 32, 42].map((x, i) => <circle key={x} className="ic-brillo" style={{ animationDelay: `${i * .2}s`, transformOrigin: `${x}px 26px` }} cx={x} cy="26" r="3.5" fill="#fff" />)}</g>
      </Svg>)
    case 'premio': return (
      <Svg {...P}>
        <g className="ic-pop" style={{ transformOrigin: '32px 38px' }}>
          <rect x="12" y="26" width="40" height="30" rx="4" fill="#E8137A" /><rect x="8" y="18" width="48" height="12" rx="3" fill="#FF7A6B" />
          <rect x="28" y="18" width="8" height="38" fill="#F6C945" /><path d="M32 18c-6-10-16-6-10 0zM32 18c6-10 16-6 10 0z" fill="#F6C945" />
        </g>
      </Svg>)
    case 'nuevo': case 'aviso': default: return ( // campanita que suena
      <Svg {...P}>
        <g className="ic-campanita" style={{ transformOrigin: '32px 8px' }}>
          <path d="M32 8c-10 0-16 8-16 18v10l-5 7h42l-5-7V26c0-10-6-18-16-18z" fill="#F6C945" /><path d="M22 24c1-6 5-9 9-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <circle cx="32" cy="50" r="5" fill="#E0A21A" /><circle cx="32" cy="7" r="3" fill="#E0A21A" />
        </g>
        <path className="ic-brillo" d="M52 16q4 6 0 12M12 16q-4 6 0 12" fill="none" stroke="#E8137A" strokeWidth="2.5" strokeLinecap="round" />
      </Svg>)
  }
}

/** Fondo de color suave de cada etapa (para la burbuja del ícono) */
export const COLOR_ETAPA: Record<Etapa, string> = {
  enviado: '#FFF1EC', aceptado: '#E6F7EE', preparando: '#FFF3E2', listo: '#EEF3F8', mesa: '#EEF7EA', en_camino: '#FCE7F1', llegada: '#FCE7F1', entregado: '#FDEFF6',
  rechazado: '#FDE8E8', monedas: '#FFF7DC', tenedores: '#E8F5EE', comentario: '#EAF1FE', nuevo: '#FFF7DC', premio: '#FFF1EC', aviso: '#FFF7DC',
}

/** Qué ícono le toca a una notificación (por su tipo; si es antigua, por su texto) */
export function etapaDeAviso(n: Pick<AppNotification, 'title' | 'body'> & { kind?: string }): Etapa {
  const k = n.kind ?? ''
  if (k === 'llegada' || k === 'repartidor_llego') return 'llegada'
  // v7.1: el pago del delivery y las confirmaciones de entrega tienen su propio ícono (no el de «llegó»)
  if (k === 'delivery_pagado') return 'aceptado'
  if (k === 'comensal_recibio' || k === 'mamita_confirmo') return 'entregado'
  if (k.startsWith('estado_')) {
    const s = k.slice(7) as OrderStatus
    if (s === 'listo' && /mesa|te esperamos/i.test(n.title + n.body)) return 'mesa'
    return (['aceptado', 'preparando', 'listo', 'en_camino', 'entregado', 'rechazado'] as string[]).includes(s) ? (s as Etapa) : 'aviso'
  }
  const t = `${n.title} ${n.body}`.toLowerCase()
  if (/llegó/.test(t)) return 'llegada'
  if (/ya salió|en camino/.test(t)) return 'en_camino'
  if (/mesa está lista|te esperamos/.test(t)) return 'mesa'
  if (/listo/.test(t)) return 'listo'
  if (/preparando|cocinando|preparación/.test(t)) return 'preparando'
  if (/aceptó|aceptado/.test(t)) return 'aceptado'
  if (/entregado|buen provecho/.test(t)) return 'entregado'
  if (/rechaz|no pudo aceptar|no aceptado|cancel/.test(t)) return 'rechazado'
  if (/moneda|🪙|puesto/.test(t)) return 'monedas'
  if (/tenedor/.test(t)) return 'tenedores'
  if (/comentario|respondió/.test(t)) return 'comentario'
  if (/canjeaste|🎁/.test(t)) return 'premio'
  if (/nuevo pedido/.test(t)) return 'nuevo'
  return 'aviso'
}

/** Escena grande: repartidor en moto llevando el almuerzo por Puno (con ruedas, nubes y pista en movimiento) */
export function RepartidorMoto({ className = '', mensaje, abajo = false }: { className?: string; mensaje?: ReactNode; abajo?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-[24px] bg-gradient-to-b from-[#FFF4EE] to-[#FFE1D6] ${className}`} data-testid="repartidor">
      <svg viewBox="0 0 360 190" className="block h-auto w-full" role="img" aria-label="Repartidor en moto llevando tu almuerzo">
        {/* sol, nubes y cerros con el lago */}
        <circle cx="300" cy="44" r="22" fill="#FFD27A" opacity=".8" />
        <g className="esc-nube" fill="#fff" opacity=".9"><ellipse cx="80" cy="36" rx="26" ry="9" /><ellipse cx="96" cy="30" rx="16" ry="9" /></g>
        <g className="esc-nube" style={{ animationDelay: '-6s' }} fill="#fff" opacity=".85"><ellipse cx="230" cy="24" rx="22" ry="7" /><ellipse cx="244" cy="19" rx="12" ry="7" /></g>
        <path d="M0 110 C40 70 80 78 120 96 S200 66 250 88 320 72 360 96 V130 H0Z" fill="#FFC7B8" />
        <path d="M0 118 h360 v12 H0z" fill="#9FD3F0" opacity=".7" />
        <g fill="#FFB3A1">{[[200, 70, 22, 50], [226, 84, 18, 36], [248, 62, 24, 58], [276, 80, 18, 40], [298, 70, 22, 50]].map(([x, y, w, h]) => <rect key={x} x={x} y={y} width={w} height={h} rx="2" />)}</g>
        <g fill="#FFD9CF">{[204, 252, 302].map((x) => <rect key={x} x={x} y="80" width="5" height="6" />)}</g>
        {/* pista */}
        <rect x="0" y="128" width="360" height="62" fill="#F2E6E1" />
        <g className="esc-pista" stroke="#fff" strokeWidth="5" strokeLinecap="round">{[0, 60, 120, 180, 240, 300, 360].map((x) => <path key={x} d={`M${x} 168h30`} />)}</g>
        {/* pin y bolsa del pedido */}
        <g className="ic-pin" style={{ transformOrigin: '70px 110px' }}><path d="M70 66c-9 0-15 6-15 15 0 11 15 22 15 22s15-11 15-22c0-9-6-15-15-15z" fill="#E8137A" /><circle cx="70" cy="81" r="6" fill="#fff" /></g>
        <path d="M24 122 l6 -16 h34 l6 16 z" fill="#C98B4A" /><rect x="22" y="122" width="50" height="28" rx="3" fill="#D9A066" />
        <ellipse cx="38" cy="104" rx="6" ry="14" fill="#E9B65F" transform="rotate(-18 38 104)" /><path d="M50 98c4-8 12-6 12 0-4 2-8 2-12 0z" fill="#5FB06A" /><rect x="54" y="98" width="7" height="22" rx="3" fill="#7A321C" />
        {/* moto y repartidor */}
        <g className="esc-moto">
          <g className="esc-viento" stroke="#E8C6BC" strokeWidth="4" strokeLinecap="round"><path d="M116 112h26M108 126h28M120 140h20" /></g>
          <rect x="150" y="76" width="54" height="40" rx="7" fill="#E8382F" /><rect x="150" y="76" width="54" height="10" rx="5" fill="#C62828" />
          <path d="M162 96h30" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".85" />
          <path d="M214 70c8-4 18 0 20 10l6 30h-30z" fill="#F26B3A" />
          <circle cx="232" cy="56" r="17" fill="#E8382F" /><path d="M236 50h16c1 4 1 9-2 12h-14z" fill="#2E2326" opacity=".85" /><path d="M222 46c4-6 12-8 18-6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" />
          <path d="M238 84l18 10" stroke="#F26B3A" strokeWidth="9" strokeLinecap="round" /><circle cx="258" cy="95" r="5" fill="#F5C7A9" />
          <path d="M214 110l-6 28h12" fill="none" stroke="#2E2326" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M140 142c0-14 10-24 24-24h52l22-30" fill="none" stroke="#E8382F" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M196 146h60c6-18-6-30-20-30h-20z" fill="#E8382F" /><path d="M262 84l12-4" stroke="#2E2326" strokeWidth="6" strokeLinecap="round" />
          <circle cx="268" cy="112" r="6" fill="#FFE07A" />
        </g>
        {[[160, 150], [258, 150]].map(([x, y]) => (
          <g key={x} className="ic-rueda" style={{ transformOrigin: `${x}px ${y}px` }}>
            <circle cx={x} cy={y} r="21" fill="#2E2326" /><circle cx={x} cy={y} r="10" fill="#D7DEE5" />
            <path d={`M${x - 17} ${y}h34M${x} ${y - 17}v34`} stroke="#8E9AA6" strokeWidth="2.5" />
          </g>
        ))}
      </svg>
      {mensaje && (abajo
        ? <div className="border-t border-white/70 bg-white/90 px-4 py-2.5 text-[13px] font-semibold leading-snug text-cafe">{mensaje}</div>
        : <div className="absolute left-3 top-3 max-w-[58%] rounded-2xl bg-white/95 px-3 py-2 text-[12.5px] font-semibold leading-snug text-cafe shadow">{mensaje}</div>)}
    </div>
  )
}
