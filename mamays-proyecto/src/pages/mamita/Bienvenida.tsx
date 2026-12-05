import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronRight, ShieldCheck, X } from 'lucide-react'
import { api, mensajeError } from '../../data'
import { useAuth, useToast } from '../../context/AppContext'
import { OllaCriolla } from '../../components/Cocina'
import { CarruselTikTok } from '../../components/CarruselTikTok'
import { VideoBienvenida } from '../../components/VideoBienvenida'
import { IconoEtapa } from '../../components/Etapas'
import { Button } from '../../components/ui'
import type { Contacto } from '../../lib/types'

/* =====================================================================
   BIENVENIDA DE LA MAMÁ (v7.0)
   - Mamá nueva (ya creó su cuenta): el video empieza solo y avanza por sus pasos →
     tarjetas en carrusel vertical (como TikTok, con puntitos) → «🍲 Ir a mi cocina» → su panel con su menú.
   - Mamá que vuelve a verla (?ver=1): igual, y puede saltar.
   «Comenzar» guarda bienvenida_vista = verdadero en SU CUENTA.
   ===================================================================== */
export function BienvenidaMama() {
  const { profile, setProfile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const repaso = params.get('ver') === '1'
  const [fase, setFase] = useState<'video' | 'guia'>(params.get('paso') === 'guia' ? 'guia' : 'video')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.registrarInteraccion('ver_bienvenida', repaso ? 'repaso' : 'primera_vez') }, [repaso])

  async function empezar() {
    setBusy(true)
    try {
      const p = await api.updateProfile({ bienvenida_vista: true, onboarded: true })
      setProfile(p)
      // ya vio su bienvenida completa: no se le muestra otra vez la pantalla de «¡Ya eres parte!»
      try { localStorage.setItem(`mamays-aprobada-vista-${p.id}`, '1') } catch { /* */ }
      api.registrarInteraccion('terminar_guia', repaso ? 'repaso' : 'primera_vez')
      nav(!repaso && ['en_registro', 'observada'].includes(p.estado_cuenta ?? 'activa') ? '/mamita/registro' : '/mamita', { replace: true })
    } catch (e) { toast(mensajeError(e), 'error') } finally { setBusy(false) }
  }

  return (
    <div className="bienvenida-fondo flex min-h-dvh flex-col text-white safe-top" data-testid="bienvenida-mama">
      <div className="flex items-center justify-between px-5 pt-4">
        <span className="tiza text-[26px] leading-none">¡Hola, {(profile?.full_name ?? '').split(' ')[0] || 'mamita'}!</span>
        {repaso && (
          <button onClick={() => nav(-1)} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-white/20"><X size={20} /></button>
        )}
      </div>
      {fase === 'video'
        ? <VideoBienvenida saltable={repaso} alTerminarTexto="Continuar" onTerminar={() => setFase('guia')} />
        : <GuiaCarrusel onEmpezar={empezar} busy={busy} />}
    </div>
  )
}

function GuiaCarrusel({ onEmpezar, busy }: { onEmpezar: () => void; busy: boolean }) {
  const [contacto, setContacto] = useState<Contacto>({ whatsapp: '', horario: '', nombre: '' })
  useEffect(() => { api.contacto().then(setContacto).catch(() => {}) }, [])
  return <CarruselTikTok tarjetas={TARJETAS(contacto, onEmpezar, busy)} />
}

/* Una línea de texto con su ícono (letra grande, tono cálido) */
function Linea({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-3 rounded-2xl bg-crema px-3.5 py-3 text-[17px] leading-snug">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-guinda-50 text-lg" aria-hidden>{icono}</span>
      <span>{children}</span>
    </p>
  )
}

function Compromiso({ n, icono, titulo, texto }: { n: number; icono: string; titulo: string; texto: string }) {
  return (
    <div className="bv-entra flex items-center gap-3 rounded-2xl bg-crema px-3.5 py-3" style={{ animationDelay: `${(n - 1) % 3 * 0.15}s` }}>
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-guinda text-2xl text-white">
        <span aria-hidden>{icono}</span>
        <span className="absolute -left-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-tinta text-xs font-extrabold">{n}</span>
      </span>
      <p className="text-[17px] leading-snug">{n}. <b>{titulo}:</b> {texto}</p>
    </div>
  )
}

interface Tarjeta { emoji: string; titulo: string; grafico: ReactNode; cuerpo: ReactNode }

/** Contenido EXACTO de la guía (no inventar datos nuevos) */
function TARJETAS(c: Contacto, onEmpezar: () => void, busy: boolean): Tarjeta[] {
  const wa = c.whatsapp.replace(/\D/g, '')
  return [
    {
      emoji: '💛', titulo: 'Bienvenida',
      grafico: <GraficoBienvenida />,
      cuerpo: (
        <div className="text-center">
          <p className="font-serif text-[30px] font-bold leading-tight">¡Bienvenida a la familia, querida!</p>
          <p className="mt-2 text-[19px] leading-snug text-gris">Aquí tienes lo esencial para empezar con tranquilidad.</p>
        </div>
      ),
    },
    {
      emoji: '⏰', titulo: 'Horarios',
      grafico: <GraficoHorarios />,
      cuerpo: (
        <>
          <Linea icono="🛒"><b>Pedidos:</b> se reciben todo el día. A las 11:30 a. m. la app te avisa para que revises tus pedidos.</Linea>
          <Linea icono="🛵"><b>Entrega:</b> tú eliges tu horario de entrega en cada platito (por ejemplo, de 12:30 a 1:30 p. m.).</Linea>
          <Linea icono="📅"><b>Tú organizas tu horario:</b> cocinas solo los días que puedas.</Linea>
        </>
      ),
    },
    {
      emoji: '🛵', titulo: 'Cómo reciben tus comensales',
      grafico: <GraficoComensales />,
      cuerpo: <p className="text-center font-serif text-[26px] font-bold leading-tight">Pueden pedir delivery o venir a comer a tu casa.</p>,
    },
    {
      emoji: '💰', titulo: 'Tus ganancias',
      grafico: <GraficoGanancias />,
      cuerpo: (
        <>
          <Linea icono="🍽️">De cada plato, <b className="text-guinda">el 85 % es tuyo</b>.</Linea>
          <Linea icono="🧾">Si tu plato cuesta S/ 15: S/ 12.75 para ti y S/ 2.25 (15 %) para MAMAYS. El delivery lo cobra el aliado aparte.</Linea>
        </>
      ),
    },
    {
      emoji: '📲', titulo: 'Cómo cobrar',
      grafico: <GraficoCobro />,
      cuerpo: (
        <>
          <Linea icono={<ShieldCheck size={18} className="text-ok" />}>El comensal paga a <b>MAMAYS</b> por <b>Yape</b> o <b>Plin</b>, con su captura y código.</Linea>
          <Linea icono="✅">Revisas el pago en la app y aceptas el pedido; MAMAYS te deposita tu parte.</Linea>
        </>
      ),
    },
    {
      emoji: '⭐', titulo: 'Tus 6 compromisos de calidad (parte 1)',
      grafico: <GraficoCompromisos parte={1} />,
      cuerpo: (
        <>
          <Compromiso n={1} icono="🕙" titulo="Revisar pedidos" texto="atiende el aviso de las 11:30 a. m. y responde a tiempo." />
          <Compromiso n={2} icono="⏱️" titulo="Entregas puntuales" texto="dentro del horario de entrega que tú eliges." />
          <Compromiso n={3} icono="🍛" titulo="Buena presentación" texto="tan importante como el sabor." />
        </>
      ),
    },
    {
      emoji: '⭐', titulo: 'Tus 6 compromisos de calidad (parte 2)',
      grafico: <GraficoCompromisos parte={2} />,
      cuerpo: (
        <>
          <Compromiso n={4} icono="🧼" titulo="Limpieza" texto="cocina y utensilios impecables." />
          <Compromiso n={5} icono="📦" titulo="Envasado seguro" texto="empaques adecuados y bien sellados." />
          <Compromiso n={6} icono="🏷️" titulo="Etiqueta con cariño" texto="una nota con los ingredientes." />
        </>
      ),
    },
    {
      emoji: '🎓', titulo: 'Tu plan de capacitaciones que tendrás por delante',
      grafico: <GraficoCamino />,
      cuerpo: (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            ['🧤', 'Seguridad e higiene alimentaria'], ['📸', 'Presentación y fotografía de platos'],
            ['🤝', 'Atención al cliente y manejo de quejas'], ['⏳', 'Gestión del tiempo en la cocina'],
            ['👩‍🍳', 'Menú y creatividad con chef invitado'], ['🐷', 'Finanzas personales'],
          ].map(([e, t], k) => (
            <div key={t} className="bv-entra flex flex-col items-center gap-1 rounded-2xl bg-crema px-2 py-3 text-center" style={{ animationDelay: `${k * 0.1}s` }}>
              <span className="text-[28px] leading-none" aria-hidden>{e}</span>
              <span className="text-[15px] font-semibold leading-tight">{t}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      emoji: '📞', titulo: 'Contacto',
      grafico: <GraficoContacto />,
      cuerpo: (
        <>
          {/* cada dato aparece solo cuando el equipo lo llena en el panel del administrador */}
          {c.whatsapp && (
            <a href={`https://wa.me/${wa.length === 9 ? '51' + wa : wa}`} target="_blank" rel="noreferrer" data-testid="contacto-whatsapp"
              className="flex items-center gap-3 rounded-2xl bg-[#e7f8ee] px-3.5 py-3 text-[17px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#25D366] text-lg text-white" aria-hidden>💬</span>
              <span><b>WhatsApp de MAMAYS:</b> {c.whatsapp}</span>
            </a>
          )}
          {c.horario && <Linea icono="🕘"><b>Atención:</b> {c.horario}</Linea>}
          {c.nombre && <Linea icono="🙋‍♀️"><b>Nombre de contacto:</b> {c.nombre}</Linea>}
          <p className="mt-1 text-center font-serif text-[24px] font-bold leading-tight text-guinda" data-testid="frase-final">Aquí no estás sola. ¡Gracias por abrirnos la puerta de tu cocina!</p>
          <Button className="mt-2 !text-lg" loading={busy} onClick={onEmpezar} data-testid="guia-empezar">🍲 Ir a mi cocina</Button>
        </>
      ),
    },
  ]
}

/* ------------------------- GRÁFICOS ANIMADOS ------------------------- */
function GraficoBienvenida() {
  return (
    <div className="relative grid h-[150px] w-[150px] place-items-center">
      <span className="bv-latido absolute inset-0 rounded-full bg-guinda-50" />
      <OllaCriolla className="relative h-28 w-28" />
      {['💛', '✨', '🌸', '✨'].map((e, k) => (
        <span key={k} className="bv-flota absolute text-2xl" style={{ left: `${[2, 80, 84, 8][k]}%`, top: `${[8, 4, 70, 72][k]}%`, animationDelay: `${k * 0.4}s` }} aria-hidden>{e}</span>
      ))}
    </div>
  )
}

function GraficoHorarios() {
  // línea del día: 6:00 → 15:00; pedidos todo el día; aviso a las 11:30; entrega: la elige la mamita (ejemplo 12:30 – 13:30)
  const pos = (h: number) => `${((h - 6) / 9) * 100}%`
  const dias = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
  return (
    <div className="w-full" aria-hidden>
      <div className="relative mx-1 h-12">
        <div className="absolute inset-x-0 top-5 h-3 rounded-full bg-crema-200" />
        <div className="bv-llena absolute top-5 h-3 rounded-full bg-guinda" style={{ left: 0, width: '100%' }} />
        <div className="bv-entra absolute top-5 h-3 rounded-full bg-naranja" style={{ left: pos(12.5), width: `${(1 / 9) * 100}%`, animationDelay: '.6s' }} />
        <span className="absolute -top-0.5 -translate-x-1/2 rounded-full bg-guinda px-2 py-0.5 text-xs font-extrabold text-white" style={{ left: pos(11.5) }}>⏰ 11:30</span>
        <span className="bv-entra absolute -top-0.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-naranja px-2 py-0.5 text-xs font-extrabold text-white" style={{ left: pos(13), animationDelay: '.6s' }}>Tu entrega</span>
        <span className="absolute top-9 text-[11px] font-bold text-gris" style={{ left: 0 }}>🌅</span>
        <span className="absolute top-9 -translate-x-1/2 text-[13px]" style={{ left: pos(13) }}>🍲</span>
        <span className="absolute right-0 top-9 text-[11px] font-bold text-gris">☀️</span>
      </div>
      <div className="mt-4 flex justify-center gap-1.5">
        {dias.map((d, k) => (
          <span key={k} className={`bv-dia grid h-9 w-9 place-items-center rounded-xl text-sm font-extrabold ${[0, 2, 3, 5].includes(k) ? 'bv-dia-on' : ''}`} style={{ animationDelay: `${0.3 + k * 0.12}s` }}>{d}</span>
        ))}
      </div>
    </div>
  )
}

function GraficoComensales() {
  return (
    <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2" aria-hidden>
      <div className="bv-entra flex flex-col items-center gap-1.5">
        <span className="grid h-28 w-28 place-items-center rounded-[30px] bg-guinda-50"><IconoEtapa tipo="en_camino" size={84} /></span>
        <b className="text-sm">Delivery</b>
      </div>
      <span className="font-serif text-2xl font-bold text-gris">o</span>
      <div className="bv-entra flex flex-col items-center gap-1.5" style={{ animationDelay: '.25s' }}>
        <span className="grid h-28 w-28 place-items-center rounded-[30px] bg-crema-200"><IconoEtapa tipo="mesa" size={84} /></span>
        <b className="text-sm">En tu casa</b>
      </div>
    </div>
  )
}

function GraficoGanancias() {
  // 20 monedas (cada una 5 %): 17 de la mamá (85 %) y 3 de MAMAYS (15 %)
  return (
    <div className="w-full" aria-hidden>
      <div className="flex items-end justify-center gap-4">
        <div className="text-center">
          <div className="bv-cuenta font-serif text-[46px] font-bold leading-none text-guinda">85 %</div>
          <div className="text-xs font-bold text-gris">para ti</div>
        </div>
        <div className="pb-1 text-center">
          <div className="font-serif text-2xl font-bold leading-none text-gris">15 %</div>
          <div className="text-xs font-bold text-gris">MAMAYS</div>
        </div>
      </div>
      <div className="mx-auto mt-3 grid w-fit grid-cols-5 gap-1.5">
        {Array.from({ length: 20 }, (_, k) => (
          <span key={k} className={`bv-moneda grid h-7 w-7 place-items-center rounded-full border-2 text-[11px] font-extrabold ${k < 17 ? 'border-[#e6a321] bg-[#ffd55a] text-[#8a5a00]' : 'border-[#c9bfc1] bg-[#ece6e7] text-gris'}`}
            style={{ animationDelay: `${k * 0.07}s` }}>S/</span>
        ))}
      </div>
      <div className="mt-2 text-center text-xs font-bold text-gris">Plato de S/ 15 → S/ 12.75 para ti</div>
    </div>
  )
}

function GraficoCobro() {
  const pasos: [string, string][] = [['📱', 'Paga'], ['🔍', 'Verificas'], ['✅', 'Aceptas']]
  return (
    <div className="w-full" aria-hidden>
      <div className="flex items-center justify-center gap-2.5">
        <span className="rounded-full bg-[#742284] px-4 py-1.5 text-base font-extrabold text-white">Yape</span>
        <span className="rounded-full bg-[#00b6d6] px-4 py-1.5 text-base font-extrabold text-white">Plin</span>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e8f5ee] text-ok"><ShieldCheck size={20} /></span>
      </div>
      <div className="mt-4 flex items-center justify-center gap-1">
        {pasos.map(([e, t], k) => (
          <div key={t} className="flex items-center gap-1">
            <div className="bv-paso flex w-[74px] flex-col items-center gap-1 rounded-2xl bg-crema px-1 py-2" style={{ animationDelay: `${k * 0.7}s` }}>
              <span className="text-2xl leading-none">{e}</span>
              <span className="text-xs font-bold">{t}</span>
            </div>
            {k < pasos.length - 1 && <ChevronRight size={18} className="text-guinda" />}
          </div>
        ))}
      </div>
    </div>
  )
}

function GraficoCompromisos({ parte }: { parte: 1 | 2 }) {
  return (
    <div className="text-center" aria-hidden>
      <div className="flex justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((n) => {
          const activa = parte === 1 ? n <= 3 : n >= 4
          const hecha = parte === 2 && n <= 3
          return (
            <span key={n} className={`bv-estrella grid h-10 w-10 place-items-center rounded-full text-lg ${activa ? 'bg-guinda text-white' : hecha ? 'bg-guinda-50 text-guinda' : 'bg-crema-200 text-gris'}`}
              style={{ animationDelay: activa ? `${(n - 1) % 3 * 0.15}s` : '0s' }}>★</span>
          )
        })}
      </div>
      <div className="mt-2 text-sm font-bold text-gris">{parte === 1 ? '1 · 2 · 3' : '4 · 5 · 6'} de 6</div>
    </div>
  )
}

function GraficoCamino() {
  return (
    <div className="relative flex w-full items-center justify-between px-2" aria-hidden>
      <div className="absolute inset-x-6 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-crema-200" />
      <div className="bv-llena absolute left-6 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-guinda" style={{ width: 'calc(100% - 3rem)' }} />
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <span key={n} className="bv-moneda relative grid h-9 w-9 place-items-center rounded-full border-[3px] border-white bg-guinda text-sm font-extrabold text-white shadow" style={{ animationDelay: `${n * 0.15}s` }}>{n}</span>
      ))}
      <span className="bv-flota absolute -top-7 right-0 text-3xl">🎓</span>
    </div>
  )
}

function GraficoContacto() {
  return (
    <div className="relative grid h-[120px] w-[120px] place-items-center" aria-hidden>
      <span className="bv-onda absolute inset-0 rounded-full border-4 border-guinda/30" />
      <span className="bv-onda absolute inset-0 rounded-full border-4 border-guinda/30" style={{ animationDelay: '.8s' }} />
      <span className="grid h-20 w-20 place-items-center rounded-full bg-guinda text-4xl text-white shadow-lg">🤗</span>
    </div>
  )
}
