import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Heart } from 'lucide-react'
import { useAuth } from '../../context/AppContext'
import { DishCard } from '../../components/DishCard'
import { api } from '../../data'
import type { DishView, MamitaPublic } from '../../lib/types'
import { soles } from '../../lib/format'
import { Ollitas, Tenedores } from '../../components/Cocina'
import { Avatar, Button, DishPhoto, EmptyState, Loading, PageTitle, Screen } from '../../components/ui'
import { Icono3D } from '../../components/Iconos'

/** Pestaña «Mejores»: las mamitas con más ollitas y los platitos con más tenedores de Puno */
export function MejoresPage() {
  const [tab, setTab] = useState<'mamitas' | 'platos'>('mamitas')
  const [ms, setMs] = useState<MamitaPublic[] | null>(null)
  const [ds, setDs] = useState<DishView[] | null>(null)
  useEffect(() => {
    api.listMamitas().then(setMs).catch(() => setMs([]))
    api.listDishes().then(setDs).catch(() => setDs([]))
  }, [])
  const topM = useMemo(() => (ms ?? []).filter((m) => m.rating != null && m.rating_count >= 1)
    .sort((a, b) => b.rating! - a.rating! || b.rating_count - a.rating_count).slice(0, 10), [ms])
  const topD = useMemo(() => (ds ?? []).filter((d) => d.rating != null)
    .sort((a, b) => b.rating! - a.rating! || b.review_count - a.review_count).slice(0, 10), [ds])

  return (
    <Screen>
      {/* cabecera coral, como el inicio */}
      <div className="relative -mx-5 -mt-5 overflow-hidden rounded-b-[32px] bg-guinda px-5 pb-8 pt-5 text-white">
        <div className="relative z-10 max-w-[62%]">
          <h1 className="font-serif text-[28px] font-bold leading-tight">Lo mejor de MAMAYS</h1>
          <p className="mt-1 text-[13.5px] text-white/90">Las cocinas y platitos que más quieren los comensales de Puno.</p>
        </div>
        <div className="absolute -right-2 bottom-0 w-[42%] max-w-[170px]"><Icono3D nombre="trofeo" className="w-full drop-shadow-xl" /></div>
      </div>

      <div>
        <div className="-mt-5 relative z-10 grid grid-cols-2 gap-1 rounded-full bg-white p-1 shadow-[0_8px_20px_-12px_rgb(70_25_25/0.45)]" role="tablist">
          {(['mamitas', 'platos'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`mejores-${t}`}
              className={`rounded-full py-2.5 text-sm font-extrabold transition ${tab === t ? 'bg-guinda text-white' : 'text-gris'}`}>
              {t === 'mamitas' ? 'Mamitas' : 'Platitos'}
            </button>
          ))}
        </div>

        {!ms || !ds ? <Loading /> : tab === 'mamitas' ? (
          <section className="mt-5" data-testid="top-mamitas">
            {topM.length === 0 ? <Vacio texto="Aún no hay mamitas calificadas. ¡Pide y califica con ollitas!" /> : (
              <>
                <Podio mamitas={topM.slice(0, 3)} />
                <ol className="mt-4 space-y-2.5">
                  {topM.slice(3).map((m, i) => (
                    <li key={m.id}><Link to={`/comensal/mamita/${m.id}`} className="flex items-center gap-3 rounded-[20px] bg-white p-3 shadow-[0_6px_18px_-14px_rgb(70_25_25/0.5)]">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-guinda-50 text-sm font-extrabold text-guinda">{i + 4}</span>
                      <Avatar name={m.full_name} url={m.avatar_url} size={44} />
                      <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{m.full_name}</b>
                        <span className="text-xs text-gris">{m.public_zone_label || m.zone}</span><Ollitas value={m.rating} count={m.rating_count} size={13} /></span>
                      <ChevronRight size={18} className="text-gris" />
                    </Link></li>
                  ))}
                </ol>
              </>
            )}
          </section>
        ) : (
          <section className="mt-5" data-testid="top-platos">
            {topD.length === 0 ? <Vacio texto="Aún no hay platitos calificados. ¡Califícalos con tenedores!" /> : (
              <div className="grid grid-cols-2 gap-3">
                {topD.map((d, i) => (
                  <Link key={d.id} to={`/comensal/plato/${d.id}`} className="overflow-hidden rounded-[20px] bg-white shadow-[0_6px_18px_-14px_rgb(70_25_25/0.5)]">
                    <div className="relative">
                      <DishPhoto src={d.photos[0]} alt={d.name} className="aspect-[4/3] w-full object-cover" />
                      <span className={`absolute left-2 top-2 grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-xs font-extrabold text-white ${i < 3 ? 'bg-[#E9A21F]' : 'bg-guinda'}`}>#{i + 1}</span>
                    </div>
                    <div className="p-2.5">
                      <b className="line-clamp-1 text-[13.5px]">{d.name}</b>
                      <div className="mt-0.5"><Tenedores value={d.rating} size={12} /></div>
                      <div className="mt-0.5 flex items-center justify-between text-[11.5px] text-gris"><span className="truncate">{d.mamita_name}</span><b className="text-guinda">{soles(d.price)}</b></div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </Screen>
  )
}

/** Podio de las 3 mejores mamitas (1.º al centro, más alto) */
function Podio({ mamitas }: { mamitas: MamitaPublic[] }) {
  const orden = [mamitas[1], mamitas[0], mamitas[2]]
  const alto = [92, 124, 74]
  const color = ['#B9C2CC', '#E9A21F', '#C98A55']
  return (
    <div className="flex items-end justify-center gap-2 pt-2" data-testid="podio">
      {orden.map((m, k) => m ? (
        <Link key={m.id} to={`/comensal/mamita/${m.id}`} className="flex w-[31%] flex-col items-center">
          <div className="relative">
            <Avatar name={m.full_name} url={m.avatar_url} size={k === 1 ? 68 : 56} />
            {k === 1 && <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xl" aria-hidden>👑</span>}
          </div>
          <b className="mt-1 line-clamp-1 text-center text-[13px]">{m.full_name.split(' ')[0]}</b>
          <Ollitas value={m.rating} compacto size={14} />
          <div className="mt-1 flex w-full items-start justify-center rounded-t-2xl pt-2 font-serif text-2xl font-bold text-white" style={{ height: alto[k], background: color[k] }}>
            {k === 1 ? 1 : k === 0 ? 2 : 3}
          </div>
        </Link>
      ) : <div key={k} className="w-[31%]" />)}
    </div>
  )
}

function Vacio({ texto }: { texto: string }) {
  return (
    <div className="mt-6 flex flex-col items-center rounded-[24px] bg-white p-6 text-center">
      <Icono3D nombre="trofeo" className="w-24 opacity-90" />
      <p className="mt-3 text-sm text-gris">{texto}</p>
    </div>
  )
}

/** «Mis favoritos ❤️»: platitos guardados y las mamitas que los cocinan */
export function FavoritosPage() {
  const { profile } = useAuth()
  const [tab, setTab] = useState<'platos' | 'mamitas'>('platos')
  const [favs, setFavs] = useState<string[] | null>(null)
  const [ds, setDs] = useState<DishView[]>([])
  const [ms, setMs] = useState<MamitaPublic[]>([])
  useEffect(() => {
    Promise.all([api.listFavorites(), api.listDishes(), api.listMamitas()]).then(([f, d, m]) => { setFavs(f); setDs(d); setMs(m) }).catch(() => setFavs([]))
  }, [])
  const platos = ds.filter((d) => favs?.includes(d.id))
  const mamitas = ms.filter((m) => platos.some((d) => d.mamita_id === m.id))
  async function quitar(id: string) { try { await api.toggleFavorite(id); setFavs((f) => (f ?? []).filter((x) => x !== id)) } catch { /* */ } }
  return (
    <Screen>
      <PageTitle eyebrow="Guardados con cariño" title="Mis favoritos ❤️" text="Tus platitos y mamitas preferidas, siempre a la mano." />
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-white p-1 sombra-suave" role="tablist">
        {(['platos', 'mamitas'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`fav-${t}`}
            className={`rounded-full py-2.5 text-sm font-extrabold transition ${tab === t ? 'bg-guinda text-white' : 'text-gris'}`}>{t === 'platos' ? `Platitos (${platos.length})` : `Mamitas (${mamitas.length})`}</button>
        ))}
      </div>
      {favs === null ? <Loading /> : tab === 'platos' ? (platos.length === 0
        ? <EmptyState icon={<Heart />} title="Aún no guardas platitos" text="Toca el corazón ❤️ de un platito para tenerlo aquí." action={<Link to="/comensal"><Button>Ver el menú</Button></Link>} />
        : <div className="grid grid-cols-2 gap-3" data-testid="favoritos-platos">{platos.map((d) => <DishCard key={d.id} d={d} fav onFav={() => quitar(d.id)} userAllergies={profile?.allergies ?? []} />)}</div>
      ) : (mamitas.length === 0
        ? <EmptyState icon={<Heart />} title="Aún no hay mamitas" text="Aparecen aquí las mamitas de tus platitos favoritos." />
        : <ul className="space-y-2.5" data-testid="favoritos-mamitas">{mamitas.map((m) => (
            <li key={m.id}><Link to={`/comensal/mamita/${m.id}`} className="tarjeta flex items-center gap-3 p-3">
              <Avatar name={m.full_name} url={m.avatar_url} size={52} />
              <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{m.full_name}</b><span className="text-xs text-gris">{m.public_zone_label || m.zone}</span>
                <Ollitas value={m.rating} count={m.rating_count} size={13} /></span>
              <Heart size={20} className="text-guinda" fill="currentColor" />
            </Link></li>))}</ul>
      )}
    </Screen>
  )
}
