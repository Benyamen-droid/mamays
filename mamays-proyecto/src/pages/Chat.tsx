import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, MessageCircle, Send } from 'lucide-react'
import { api, mensajeError } from '../data'
import { useAuth, useToast } from '../context/AppContext'
import type { Conversacion, DishView, Mensaje } from '../lib/types'
import { haceCuanto, primerNombre } from '../lib/format'
import { Avatar, DishPhoto, EmptyState, Loading, PageTitle, Screen } from '../components/ui'

const SUGERENCIAS = ['Hola mamita, ¿viene con arroz?', '¿Tiene picante?', '¿A qué hora estará listo?', '¿Puede ser sin cebolla?']

/** Chat comensal ↔ mamita: burbujas coral (yo) y blancas (la otra persona), en tiempo real */
export function ChatPage() {
  const { id: otroId } = useParams()
  const [params] = useSearchParams()
  const platoId = params.get('plato')
  const { profile } = useAuth()
  const { toast } = useToast()
  const nav = useNavigate()
  const [msgs, setMsgs] = useState<Mensaje[] | null>(null)
  const [otro, setOtro] = useState<{ nombre: string; avatar: string }>({ nombre: '', avatar: '' })
  const [plato, setPlato] = useState<DishView | null>(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const fin = useRef<HTMLDivElement>(null)
  const soyComensal = profile?.role === 'comensal'
  const comensalId = soyComensal ? profile!.id : otroId!
  const mamitaId = soyComensal ? otroId! : profile!.id

  const cargar = useCallback(async () => {
    try {
      const m = await api.listMensajes(comensalId, mamitaId)
      setMsgs(m)
      if (m.some((x) => !x.leido && x.autor_id === otroId)) await api.marcarLeidos(otroId!)
    } catch (e) { toast(mensajeError(e), 'error'); setMsgs([]) }
  }, [comensalId, mamitaId, otroId, toast])

  useEffect(() => {
    cargar()
    const quitar = api.suscribirMensajes(cargar)
    const t = setInterval(cargar, 10000)
    return () => { quitar(); clearInterval(t) }
  }, [cargar])
  useEffect(() => {
    if (soyComensal) api.getMamita(otroId!).then((m) => m && setOtro({ nombre: m.full_name, avatar: m.avatar_url })).catch(() => {})
    else api.misConversaciones().then((cs) => { const c = cs.find((x) => x.otro_id === otroId); if (c) setOtro({ nombre: c.otro_nombre, avatar: c.otro_avatar }) }).catch(() => {})
  }, [otroId, soyComensal])
  useEffect(() => { if (platoId) api.getDish(platoId).then(setPlato).catch(() => {}) }, [platoId])
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }) }, [msgs?.length])

  async function enviar(body = texto) {
    if (!body.trim() || enviando) return
    setEnviando(true)
    try {
      await api.enviarMensaje({ comensal_id: comensalId, mamita_id: mamitaId, body, dish_id: platoId })
      setTexto(''); await cargar()
    } catch (e) { toast(mensajeError(e), 'error') } finally { setEnviando(false) }
  }

  const nombre = otro.nombre ? (soyComensal ? `Mamita ${primerNombre(otro.nombre)}` : otro.nombre) : '…'
  return (
    <div className="flex min-h-full flex-col bg-crema">
      <header className="hero-coral sticky top-0 z-30 rounded-b-[26px] px-3 pb-3 pt-3 text-white safe-top">
        <div className="relative z-[1] flex items-center gap-3">
          <button onClick={() => nav(-1)} aria-label="Volver" className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><ChevronLeft /></button>
          <div className="rounded-full ring-2 ring-white/50"><Avatar name={otro.nombre || '?'} url={otro.avatar} size={42} /></div>
          <div className="min-w-0 flex-1 leading-tight">
            <b className="block truncate text-[16px]">{nombre}</b>
            <span className="text-[12px] text-white/85">{soyComensal ? 'Te responde desde su cocina' : 'Comensal'}</span>
          </div>
        </div>
      </header>

      {plato && (
        <Link to={`/comensal/plato/${plato.id}`} className="tarjeta mx-4 mt-3 flex items-center gap-3 p-2.5">
          <DishPhoto src={plato.photos[0]} alt={plato.name} className="h-12 w-12 rounded-xl" />
          <span className="min-w-0 flex-1 text-[13px] text-gris">Preguntando por<b className="block truncate text-[14px] text-tinta">{plato.name}</b></span>
          <ChevronRight size={18} className="text-gris" />
        </Link>
      )}

      <main className="flex-1 space-y-2 px-4 pb-40 pt-4" aria-live="polite" data-testid="chat-mensajes">
        {msgs === null ? <Loading /> : msgs.length === 0 ? (
          <div className="mx-auto mt-6 max-w-[300px] text-center">
            <div className="text-[44px]" aria-hidden>🍲</div>
            <p className="mt-1 font-serif text-[19px] font-bold text-tinta">{soyComensal ? '¿Tienes una duda sobre el platito?' : 'Aún no hay mensajes'}</p>
            <p className="mt-1 text-[13.5px] text-gris">{soyComensal ? 'Escríbele con confianza, la mamita te responde.' : 'Cuando un comensal te escriba, lo verás aquí.'}</p>
          </div>
        ) : msgs.map((m) => {
          const mio = m.autor_id === profile?.id
          return (
            <div key={m.id} className={`burbuja-chat flex items-end gap-2 ${mio ? 'justify-end' : 'justify-start'}`}>
              {!mio && <Avatar name={otro.nombre || '?'} url={otro.avatar} size={30} />}
              <div className={`max-w-[78%] px-3.5 py-2.5 text-[14.5px] leading-snug ${mio ? 'rounded-[20px] rounded-br-md bg-guinda text-white' : 'rounded-[20px] rounded-bl-md bg-white text-tinta shadow-[0_6px_16px_-12px_rgb(90_30_30/0.6)]'}`}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <span className={`mt-0.5 block text-right text-[10.5px] ${mio ? 'text-white/75' : 'text-gris'}`}>{haceCuanto(m.created_at)}{mio && m.leido ? ' · visto' : ''}</span>
              </div>
            </div>
          )
        })}
        <div ref={fin} />
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] bg-white/95 px-3 pb-3 pt-2 shadow-[0_-8px_24px_-14px_rgb(70_25_25/0.35)] backdrop-blur safe-bottom">
        {soyComensal && (msgs?.length ?? 0) === 0 && (
          <div className="no-scrollbar -mx-3 mb-2 flex gap-2 overflow-x-auto px-3">
            {SUGERENCIAS.map((s) => <button key={s} onClick={() => enviar(s)} className="shrink-0 rounded-full border border-guinda/30 bg-white px-3 py-1.5 text-[12.5px] font-bold text-guinda">{s}</button>)}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); enviar() }} className="flex items-end gap-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 500))} rows={1} aria-label="Escribe tu mensaje"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }}
            placeholder={soyComensal ? 'Escribe a la mamita…' : 'Responde al comensal…'}
            className="max-h-28 min-h-[48px] flex-1 resize-none rounded-[22px] border border-borde bg-crema px-4 py-3 text-[16px] outline-none focus:border-guinda" />
          <button type="submit" disabled={!texto.trim() || enviando} aria-label="Enviar mensaje"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-guinda text-white shadow-[0_8px_18px_-8px_rgb(216_0_98/0.9)] disabled:bg-[#F3A6C8]">
            {enviando ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Send size={19} />}
          </button>
        </form>
      </div>
    </div>
  )
}

/** Lista de conversaciones (comensal y mamita) */
export function MensajesPage() {
  const { profile } = useAuth()
  const [cs, setCs] = useState<Conversacion[] | null>(null)
  const base = profile?.role === 'mamita' ? '/mamita' : '/comensal'
  const cargar = useCallback(() => { api.misConversaciones().then(setCs).catch(() => setCs([])) }, [])
  useEffect(() => { cargar(); const q = api.suscribirMensajes(cargar); return q }, [cargar])
  return (
    <Screen>
      <PageTitle eyebrow="Mensajes" title={profile?.role === 'mamita' ? 'Te escriben tus comensales' : 'Tus charlas con las mamitas'}
        text={profile?.role === 'mamita' ? 'Responde sus dudas: así confían más en tu sazón.' : 'Pregunta lo que quieras antes de pedir.'} />
      {cs === null ? <Loading /> : cs.length === 0 ? (
        <EmptyState icon={<MessageCircle />} title="Aún no hay mensajes" text={profile?.role === 'mamita' ? 'Cuando un comensal te escriba, aparecerá aquí.' : 'Abre un platito y toca «Hablar con la mamita».'} />
      ) : (
        <ul className="space-y-2.5" data-testid="lista-conversaciones">
          {cs.map((c) => (
            <li key={c.otro_id}>
              <Link to={`${base}/chat/${c.otro_id}`} className="tarjeta flex items-center gap-3 p-3">
                <Avatar name={c.otro_nombre} url={c.otro_avatar} size={48} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[15px] text-tinta">{profile?.role === 'comensal' ? `Mamita ${primerNombre(c.otro_nombre)}` : c.otro_nombre}</b>
                  <span className={`block truncate text-[13px] ${c.sin_leer ? 'font-bold text-tinta' : 'text-gris'}`}>{c.ultimo}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-[11px] text-gris">{haceCuanto(c.ultimo_at)}</span>
                  {c.sin_leer > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-guinda px-1.5 text-[11px] font-extrabold text-white">{c.sin_leer}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  )
}
