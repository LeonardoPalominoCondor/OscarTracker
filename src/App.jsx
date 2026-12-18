import { useEffect, useMemo, useState } from 'react'
import {
  Film, LogOut, Heart, LoaderCircle, Search, Sparkles, CalendarDays, Clapperboard,
  Tv, ChevronRight, Award, CircleHelp, Users, UserPlus, X, Check, Plus,
} from 'lucide-react'
import { supabase } from './lib/supabase'
import Auth from './components/Auth'

const TMDB_IMAGE = 'https://image.tmdb.org/t/p/w500'
const TMDB_LOGO = 'https://image.tmdb.org/t/p/w92'
const COUNTRY = 'PE'

const PLATFORM_ORDER = [
  'Netflix', 'Prime Video', 'Disney+', 'Max', 'Apple TV+', 'MUBI',
  'Paramount+', 'Crunchyroll', 'Google TV', 'YouTube Movies',
]

const providerLabel = (provider) =>
  provider?.name || provider?.provider_name || provider?.title || 'Otra plataforma'

async function fetchAllRows(table, configure = (query) => query) {
  const pageSize = 1000
  let offset = 0
  const rows = []
  while (true) {
    let query = supabase.from(table).select('*').order('id', { ascending: true })
    query = configure(query)
    const { data, error } = await query.range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) break
    offset += pageSize
  }
  return rows
}

const CATALOG_CACHE_VERSION = 1
const catalogCacheKey = (userId) => `oscartracker:catalog:v${CATALOG_CACHE_VERSION}:${userId}`
const communityCacheKey = (userId) => `oscartracker:last-community:${userId}`

function readCatalogCache(userId) {
  if (!userId || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(catalogCacheKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.version !== CATALOG_CACHE_VERSION || !parsed?.data?.movies) return null
    return parsed.data
  } catch {
    return null
  }
}

function writeCatalogCache(userId, data) {
  if (!userId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(catalogCacheKey(userId), JSON.stringify({
      version: CATALOG_CACHE_VERSION,
      savedAt: Date.now(),
      data,
    }))
  } catch (error) {
    // Si el almacenamiento está lleno o deshabilitado, la aplicación sigue funcionando.
    console.warn('No se pudo guardar la caché local de OscarTracker:', error)
  }
}

const CATEGORY_TRANSLATIONS = {
  'best picture': 'Mejor película',
  'directing': 'Mejor dirección',
  'director': 'Mejor dirección',
  'actor in a leading role': 'Mejor actor protagonista',
  'actor': 'Mejor actor protagonista',
  'actress in a leading role': 'Mejor actriz protagonista',
  'actress': 'Mejor actriz protagonista',
  'actor in a supporting role': 'Mejor actor de reparto',
  'actress in a supporting role': 'Mejor actriz de reparto',
  'writing (original screenplay)': 'Mejor guion original',
  'original screenplay': 'Mejor guion original',
  'writing (adapted screenplay)': 'Mejor guion adaptado',
  'adapted screenplay': 'Mejor guion adaptado',
  'cinematography': 'Mejor fotografía',
  'film editing': 'Mejor montaje',
  'costume design': 'Mejor diseño de vestuario',
  'music (original score)': 'Mejor banda sonora original',
  'music (original song)': 'Mejor canción original',
  'animated feature film': 'Mejor película de animación',
  'international feature film': 'Mejor película internacional',
  'documentary feature film': 'Mejor largometraje documental',
  'documentary short film': 'Mejor cortometraje documental',
  'animated short film': 'Mejor cortometraje de animación',
  'live action short film': 'Mejor cortometraje de acción real',
  'casting': 'Mejor reparto',
  'art direction': 'Mejor dirección artística',
  'sound editing': 'Mejor edición de sonido',
  'sound mixing': 'Mejor mezcla de sonido',
  'original score': 'Mejor banda sonora original',
  'original song': 'Mejor canción original',
  'short subject (animated)': 'Mejor cortometraje de animación',
  'short subject (live action)': 'Mejor cortometraje de acción real',
  'short subject (documentary)': 'Mejor cortometraje documental',
  'documentary': 'Mejor largometraje documental',
  'foreign language film': 'Mejor película internacional',
  'foreign film': 'Mejor película internacional',
  'writing': 'Mejor guion',
  'screenplay': 'Mejor guion',
  'special visual effects': 'Mejores efectos visuales',
  'makeup': 'Mejor maquillaje',
  'animated feature': 'Mejor película de animación',
  'original musical': 'Mejor música original',
}

function translateCategory(name = '') {
  const original = String(name).trim()
  const key = original.toLowerCase().replace(/\s+/g, ' ').replace(/^best\s+/, '')
  if (CATEGORY_TRANSLATIONS[key]) return CATEGORY_TRANSLATIONS[key]
  if (key.includes('actress')) return key.includes('supporting') ? 'Mejor actriz de reparto' : 'Mejor actriz protagonista'
  if (key.includes('actor')) return key.includes('supporting') ? 'Mejor actor de reparto' : 'Mejor actor protagonista'
  if (key.includes('cinematograph')) return 'Mejor fotografía'
  if (key.includes('director')) return 'Mejor dirección'
  if (key.includes('editing')) return key.includes('sound') ? 'Mejor edición de sonido' : 'Mejor montaje'
  if (key.includes('sound')) return 'Mejor sonido'
  if (key.includes('visual effect')) return 'Mejores efectos visuales'
  if (key.includes('costume')) return 'Mejor diseño de vestuario'
  if (key.includes('makeup') || key.includes('hair')) return 'Mejor maquillaje y peluquería'
  if (key.includes('production design') || key.includes('art direction')) return 'Mejor diseño de producción'
  if (key.includes('documentary') && key.includes('short')) return 'Mejor cortometraje documental'
  if (key.includes('documentary')) return 'Mejor largometraje documental'
  if (key.includes('animated') && (key.includes('short') || key.includes('subject'))) return 'Mejor cortometraje de animación'
  if (key.includes('animated')) return 'Mejor película de animación'
  if (key.includes('live action') || key.includes('short subject')) return 'Mejor cortometraje de acción real'
  if (key.includes('international') || key.includes('foreign language') || key.includes('foreign film')) return 'Mejor película internacional'
  if (key.includes('original score')) return 'Mejor banda sonora original'
  if (key.includes('original song')) return 'Mejor canción original'
  if (key.includes('screenplay') || key.includes('writing')) return key.includes('adapted') || key.includes('based on') ? 'Mejor guion adaptado' : 'Mejor guion original'
  if (key.includes('picture') || key.includes('motion picture')) return 'Mejor película'
  if (key.includes('casting')) return 'Mejor reparto'
  return original
}

const KNOWN_CEREMONIES = {
  2027: { date: '2027-03-14', time: '18:00' }, // 7 p. m. EDT = 6 p. m. en Perú
  2028: { date: '2028-03-05', time: '19:00' }, // 7 p. m. EST = 7 p. m. en Perú
}

function secondSundayOfMarch(year) {
  const firstDay = new Date(year, 2, 1)
  const firstSunday = 1 + ((7 - firstDay.getDay()) % 7)
  const day = firstSunday + 7
  return `${year}-03-${String(day).padStart(2, '0')}`
}

function getUpcomingCeremony(editions, nowValue = Date.now()) {
  const now = nowValue
  const byYear = new Map()

  for (const item of editions) {
    if (!item.ceremony_date) continue
    const year = Number(item.year)
    const known = KNOWN_CEREMONIES[year]
    const date = String(item.ceremony_date).slice(0, 10)
    const time = known?.date === date ? known.time : '18:00'
    byYear.set(year, {
      year,
      date: new Date(`${date}T${time}:00-05:00`),
      estimated: false,
      timeEstimated: !known || known.date !== date,
      ceremonyNumber: item.ceremony_number || year - 1928,
    })
  }

  for (const [yearText, schedule] of Object.entries(KNOWN_CEREMONIES)) {
    const year = Number(yearText)
    if (!byYear.has(year)) {
      byYear.set(year, {
        year,
        date: new Date(`${schedule.date}T${schedule.time}:00-05:00`),
        estimated: false,
        timeEstimated: false,
        ceremonyNumber: year - 1928,
      })
    }
  }

  const futureCeremonies = [...byYear.values()]
    .filter((item) => !Number.isNaN(item.date.getTime()) && item.date.getTime() > now)
    .sort((a, b) => a.date - b.date)

  if (futureCeremonies.length) return futureCeremonies[0]

  const calendarYear = new Date(now).getFullYear()
  const nextEdition = editions
    .filter((item) => Number(item.year) >= calendarYear && item.status !== 'completed')
    .sort((a, b) => Number(a.year) - Number(b.year))[0]
  const year = nextEdition ? Number(nextEdition.year) : calendarYear + 1
  const estimate = KNOWN_CEREMONIES[year]
  return {
    year,
    date: new Date(`${estimate?.date || secondSundayOfMarch(year)}T${estimate?.time || '18:00'}:00-05:00`),
    estimated: !estimate,
    timeEstimated: !estimate,
    ceremonyNumber: nextEdition?.ceremony_number || year - 1928,
  }
}

function ordinalEdition(value) {
  const number = Number(value)
  return `${number}.ª EDICIÓN`
}

function useCountdown(target) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const remaining = Math.max(0, target.getTime() - now)
  return {
    finished: remaining <= 0,
    days: Math.floor(remaining / 86400000),
    hours: Math.floor((remaining % 86400000) / 3600000),
    minutes: Math.floor((remaining % 3600000) / 60000),
    seconds: Math.floor((remaining % 60000) / 1000),
  }
}

function Poster({ movie }) {
  return (
    <div className="poster-frame relative isolate overflow-hidden bg-zinc-900">
      {movie.poster_path ? (
        <img className="transition-transform duration-700 group-hover:scale-105" src={`${TMDB_IMAGE}${movie.poster_path}`} alt={movie.title} loading="lazy" />
      ) : (
        <div className="poster-placeholder grid h-full w-full place-items-center bg-[radial-gradient(circle_at_50%_35%,rgba(217,182,111,0.12),transparent_55%),linear-gradient(145deg,#18181b,#09090b)] text-amber-100/40"><Film size={34} /></div>
      )}
      <div className="poster-shade" />
      <span className="poster-year rounded-md border border-white/10 bg-black/45 px-2 py-1 font-semibold backdrop-blur-md">{movie.release_date?.slice(0, 4) || 'AÑO NO DISPONIBLE'}</span>
    </div>
  )
}

function MovieCard({ movie, nominations, tracking, saving, onSave, watched = false, onToggleSeen, accessTypes = [], watchUrl = null }) {
  const [showCategories, setShowCategories] = useState(false)
  const winningNominations = nominations.filter((n) => n.is_winner === true)
  const winner = winningNominations.length > 0
  const official = nominations.some((n) => n.nomination_status === 'official')
  const shownCategories = nominations.slice(0, 2)
  return (
    <article className={`movie-card group relative overflow-hidden rounded-2xl border bg-gradient-to-b from-zinc-900 via-zinc-950 to-black shadow-xl shadow-black/30 transition-all duration-500 hover:-translate-y-1 hover:shadow-2xl ${winner ? 'winner-card border-amber-300/70 shadow-amber-500/10 hover:shadow-amber-400/20' : 'border-white/10 hover:border-amber-300/40 hover:shadow-amber-950/20'}`}>
      {winner && <div className="winner-sheen" aria-hidden="true" />}
      <div className="movie-poster-wrap relative overflow-hidden">
        <Poster movie={movie} />
        <div className="movie-card-actions absolute right-2 top-2 z-10 flex gap-2">
          <button
            className={`favorite-button grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/60 text-white shadow-lg backdrop-blur-xl transition-all hover:scale-105 hover:bg-rose-500/20 ${tracking?.is_favorite ? 'is-favorite' : ''}`}
            onClick={() => onSave(movie, { is_favorite: !tracking?.is_favorite })}
            disabled={saving}
            aria-label={tracking?.is_favorite ? 'Quitar de favoritas' : 'Marcar favorita'}
            title={tracking?.is_favorite ? 'Quitar de favoritas' : 'Marcar favorita'}
          ><Heart size={18} fill={tracking?.is_favorite ? 'currentColor' : 'none'} /></button>
          <button
            className={`seen-button grid h-10 w-10 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition-all hover:scale-105 ${watched ? 'is-seen' : ''}`}
            onClick={() => onToggleSeen(movie)} disabled={saving}
            aria-label={watched ? 'Marcar como no vista' : 'Marcar como vista'}
            title={watched ? 'Vista' : 'Marcar como vista'}
          ><Check size={19} strokeWidth={3} /></button>
        </div>
        <span className={`nomination-badge ${winner ? 'winner' : official ? 'official' : 'shortlist'}`}>
          {winner ? '🏆 GANADORA' : official ? 'NOMINADA' : 'PRESELECCIONADA'}
        </span>
      </div>
      <div className="movie-info relative space-y-2 bg-gradient-to-b from-zinc-900/95 to-zinc-950 p-4">
        <h3 className="movie-title line-clamp-2 min-h-11 font-bold leading-snug tracking-tight text-zinc-50" title={movie.title}>{movie.title}</h3>
        <p className="movie-meta">{movie.release_date?.slice(0, 4) || 'Año no disponible'}{movie.runtime ? ` · ${movie.runtime} min` : ''}</p>
        <div className={`winner-categories${winner ? '' : ' is-empty'}`}>{winner ? <><Award size={14} /> Ganadora en {winningNominations.map((n) => n.categoryName).join(' · ')}</> : <span aria-hidden="true">&nbsp;</span>}</div>
        <div className="category-tags movie-nomination-tags flex min-h-8 flex-wrap gap-1.5">
          {shownCategories.map((nomination) => <span key={nomination.id}>{nomination.categoryName}</span>)}
          {nominations.length > 2 && <button className="categories-more" onClick={() => setShowCategories(true)}>+{nominations.length - 2} · Ver todas</button>}
        </div>
        <div className={`category-tags access-tags flex flex-wrap gap-1.5${accessTypes.length ? '' : ' is-empty'}`}>{accessTypes.length ? accessTypes.map((label) => <span key={label}>{label}</span>) : <span aria-hidden="true">&nbsp;</span>}</div>
        {watchUrl ? <a className="watch-link" href={watchUrl} target="_blank" rel="noreferrer">Ver opciones de reproducción ↗</a> : <span className="watch-link-placeholder" aria-hidden="true">&nbsp;</span>}
      </div>
      {showCategories && <div className="category-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCategories(false) }}>
        <section className="category-modal" role="dialog" aria-modal="true" aria-label={`Nominaciones de ${movie.title}`}>
          <button className="modal-close" onClick={() => setShowCategories(false)} aria-label="Cerrar"><X size={19} /></button>
          <span className="section-kicker">OSCAR · {movie.release_date?.slice(0, 4) || 'PELÍCULA'}</span>
          <h3>{movie.title}</h3>
          <p>{nominations.length} {nominations.length === 1 ? 'categoría' : 'categorías'} asociadas</p>
          <ul>{nominations.map((nomination) => <li key={nomination.id}><span>{nomination.categoryName}</span>{nomination.is_winner && <strong>GANADORA</strong>}</li>)}</ul>
        </section>
      </div>}
    </article>
  )
}

function CommunityModal({ open, onClose, communities, selectedCommunityId, onSelect, onRefresh, userId }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [members, setMembers] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const active = communities.find((item) => item.id === selectedCommunityId)
  const isOwner = active?.owner_id === userId

  useEffect(() => {
    if (!open || !active) { setMembers([]); return }
    let cancelled = false
    async function loadMembers() {
      const { data, error } = await supabase.from('community_members')
        .select('user_id, role, profiles(display_name,email)')
        .eq('community_id', active.id).order('joined_at', { ascending: true })
      if (!cancelled) {
        if (error) setMessage(error.message)
        else setMembers(data || [])
      }
    }
    loadMembers()
    return () => { cancelled = true }
  }, [open, active?.id])

  if (!open) return null

  async function createCommunity(event) {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      const { data, error } = await supabase.rpc('create_community', { p_name: name.trim() })
      if (error) throw error
      setName(''); await onRefresh(); onSelect(data); setMessage('Comunidad creada. Ya puedes invitar a tus amigos.')
    } catch (error) { setMessage(error.message || 'No se pudo crear la comunidad.') }
    finally { setBusy(false) }
  }
  async function addMember(event) {
    event.preventDefault(); if (!active) return
    setBusy(true); setMessage('')
    try {
      const { error } = await supabase.rpc('add_community_member', { p_community_id: active.id, p_email: email.trim() })
      if (error) throw error
      setEmail(''); setMessage('Integrante agregado correctamente.');
      const { data } = await supabase.from('community_members').select('user_id,role,profiles(display_name,email)').eq('community_id', active.id).order('joined_at')
      setMembers(data || []); await onRefresh()
    } catch (error) { setMessage(error.message || 'No se pudo agregar el integrante.') }
    finally { setBusy(false) }
  }
  async function removeMember(memberId) {
    if (!active || !window.confirm('¿Quitar a esta persona de la comunidad?')) return
    setBusy(true); setMessage('')
    try {
      const { error } = await supabase.rpc('remove_community_member', { p_community_id: active.id, p_user_id: memberId })
      if (error) throw error
      setMembers((previous) => previous.filter((member) => member.user_id !== memberId)); setMessage('Integrante eliminado.')
    } catch (error) { setMessage(error.message || 'No se pudo quitar el integrante.') }
    finally { setBusy(false) }
  }

  return <div className="community-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="community-dialog" role="dialog" aria-modal="true" aria-labelledby="community-title">
      <button className="modal-close" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
      <span className="section-kicker">OSCARTRACKER SOCIAL</span>
      <h2 id="community-title">Tu comunidad</h2>
      <p className="community-intro">Crea un grupo y comparte el progreso: cuando alguien marque una película como vista, se actualizará para todos.</p>
      <label className="community-field"><span>Comunidad activa</span><select value={selectedCommunityId || ''} onChange={(event) => onSelect(event.target.value || null)}><option value="">Mi seguimiento personal</option>{communities.map((community) => <option key={community.id} value={community.id}>{community.name}</option>)}</select></label>
      {active && <div className="community-members"><div className="community-members-heading"><strong>Integrantes</strong><span>{members.length} personas</span></div>{members.map((member) => <div className="community-member" key={member.user_id}><div className="member-avatar">{(member.profiles?.display_name || member.profiles?.email || '?').slice(0,1).toUpperCase()}</div><div><strong>{member.profiles?.display_name || 'Usuario'}</strong><small>{member.profiles?.email || 'Cuenta vinculada'}{member.role === 'owner' ? ' · Administrador' : ''}</small></div>{isOwner && member.user_id !== userId && <button onClick={() => removeMember(member.user_id)} disabled={busy} aria-label="Quitar integrante"><X size={16} /></button>}</div>)}
        {isOwner && <form className="community-add-form" onSubmit={addMember}><label>Agregar amigo por correo</label><div><input type="email" required placeholder="amigo@correo.com" value={email} onChange={(event) => setEmail(event.target.value)} /><button disabled={busy}><UserPlus size={16} /> Agregar</button></div><small>La persona debe haber creado primero su cuenta en OscarTracker.</small></form>}
      </div>}
      <form className="community-create-form" onSubmit={createCommunity}><label>Crear una comunidad nueva</label><div><input minLength="2" maxLength="60" required placeholder="Ej. Amigos cinéfilos" value={name} onChange={(event) => setName(event.target.value)} /><button disabled={busy}><Plus size={16} /> Crear</button></div></form>
      {message && <p className="community-message" role="status">{message}</p>}
      <button className="community-done" onClick={onClose}>Listo</button>
    </section>
  </div>
}

export default function App() {
  const [session, setSession] = useState(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [catalogLoaded, setCatalogLoaded] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [movies, setMovies] = useState([])
  const [editions, setEditions] = useState([])
  const [nominations, setNominations] = useState([])
  const [categories, setCategories] = useState([])
  const [providers, setProviders] = useState([])
  const [streaming, setStreaming] = useState([])
  const [tracking, setTracking] = useState([])
  const [communities, setCommunities] = useState([])
  const [selectedCommunityId, setSelectedCommunityId] = useState(null)
  const [communityTracking, setCommunityTracking] = useState([])
  const [showCommunity, setShowCommunity] = useState(false)
  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [selectedEdition, setSelectedEdition] = useState('2027')
  const [editionManuallySelected, setEditionManuallySelected] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState('all')
  const [selectedPlatform, setSelectedPlatform] = useState('all')
  const [showFavorites, setShowFavorites] = useState(false)
  const [search, setSearch] = useState('')
  const [savingMovie, setSavingMovie] = useState(null)
  const [calendarNow, setCalendarNow] = useState(() => Date.now())
  const upcomingCeremony = useMemo(() => getUpcomingCeremony(editions, calendarNow), [editions, calendarNow])
  const accountName = session?.user?.user_metadata?.full_name
    || session?.user?.user_metadata?.name
    || session?.user?.user_metadata?.given_name
    || session?.user?.email?.split('@')[0]
    || 'cinéfilo'
  const greetingName = String(accountName).trim().split(/\s+/)[0]
  const countdown = useCountdown(upcomingCeremony.date)
  const ceremonyDateLabel = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Lima' }).format(upcomingCeremony.date)

  useEffect(() => {
    const clock = window.setInterval(() => setCalendarNow(Date.now()), 60 * 1000)
    return () => window.clearInterval(clock)
  }, [])

  useEffect(() => {
    let mounted = true
    async function initialize() {
      const { data } = await supabase.auth.getSession()
      if (mounted) {
        setSession(data.session)
        setLoadingSession(false)
      }
    }
    initialize()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!session?.user) { setCommunities([]); setSelectedCommunityId(null); setCommunityTracking([]); return }
    loadCommunities()
  }, [session?.user?.id])

  async function loadCommunities() {
    const userId = session?.user?.id
    const { data, error } = await supabase.from('communities').select('id,name,owner_id,created_at').order('created_at', { ascending: true })
    if (error) { console.error('No se pudieron cargar las comunidades:', error); return }
    const available = data || []
    setCommunities(available)
    let savedId = null
    try { savedId = window.localStorage.getItem(communityCacheKey(userId)) } catch {}
    setSelectedCommunityId((current) => {
      const preferred = current && available.some((item) => String(item.id) === String(current))
        ? current
        : available.find((item) => String(item.id) === String(savedId))?.id || null
      return preferred
    })
  }

  function selectCommunity(communityId) {
    setSelectedCommunityId(communityId || null)
    const userId = session?.user?.id
    if (!userId) return
    try {
      if (communityId) window.localStorage.setItem(communityCacheKey(userId), String(communityId))
      else window.localStorage.removeItem(communityCacheKey(userId))
    } catch {}
  }

  useEffect(() => {
    if (!session?.user) {
      setMovies([]); setEditions([]); setNominations([]); setCategories([])
      setProviders([]); setStreaming([]); setTracking([])
      setCatalogLoaded(false); setLoadingCatalog(false)
      return
    }

    // Recupera el último catálogo de esta cuenta inmediatamente y actualiza en segundo plano.
    const cached = readCatalogCache(session.user.id)
    if (cached) {
      setMovies(cached.movies || [])
      setEditions(cached.editions || [])
      setNominations(cached.nominations || [])
      setCategories(cached.categories || [])
      setProviders(cached.providers || [])
      setStreaming(cached.streaming || [])
      setTracking(cached.tracking || [])
      setCatalogLoaded(true)
      setLoadingCatalog(false)
    } else {
      setMovies([]); setEditions([]); setNominations([]); setCategories([])
      setProviders([]); setStreaming([]); setTracking([])
      setCatalogLoaded(false)
      setLoadingCatalog(true)
    }

    loadCatalog({ silent: Boolean(cached), updatePreferredEdition: true })
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadCatalog({ silent: true, updatePreferredEdition: false })
    }, 5 * 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadCatalog({ silent: true, updatePreferredEdition: false })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(refreshTimer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // El catálogo no depende de la edición seleccionada: cambiar de año solo filtra datos ya cargados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id])

  async function loadCatalog({ silent = false, updatePreferredEdition = false } = {}) {
    if (!silent && !catalogLoaded) setLoadingCatalog(true)
    setCatalogError('')
    try {
      const [movieRows, editionRows, nominationRows, categoryRows, providerRows, streamingRows, trackingRows] = await Promise.all([
        fetchAllRows('movies', (query) => query.order('title')),
        fetchAllRows('oscar_editions', (query) => query.order('year', { ascending: false })),
        fetchAllRows('movie_nominations'),
        fetchAllRows('oscar_categories'),
        fetchAllRows('streaming_providers'),
        fetchAllRows('movie_streaming', (query) => query.eq('country_code', COUNTRY)),
        fetchAllRows('user_movie_tracking', (query) => query.eq('user_id', session.user.id)),
      ])
      const snapshot = { movies: movieRows, editions: editionRows, nominations: nominationRows, categories: categoryRows, providers: providerRows, streaming: streamingRows, tracking: trackingRows }
      setMovies(movieRows)
      setEditions(editionRows)
      setNominations(nominationRows)
      setCategories(categoryRows)
      setProviders(providerRows)
      setStreaming(streamingRows)
      setTracking(trackingRows)
      setCatalogLoaded(true)
      writeCatalogCache(session.user.id, snapshot)

      if (updatePreferredEdition) {
        const selectedEditionRow = editionRows.find((item) => String(item.year) === String(selectedEdition))
        const preferredEdition = editionRows
          .filter((item) => item.ceremony_date
            ? new Date(`${String(item.ceremony_date).slice(0, 10)}T23:59:59-05:00`).getTime() >= Date.now()
            : item.status !== 'completed')
          .sort((a, b) => Number(b.year) - Number(a.year))[0]
        const nextSeasonYear = Number(preferredEdition?.year || getUpcomingCeremony(editionRows).year)
        const selectedCeremonyPassed = selectedEditionRow && (
          selectedEditionRow.status === 'completed'
          || (selectedEditionRow.ceremony_date && new Date(`${String(selectedEditionRow.ceremony_date).slice(0, 10)}T23:59:59-05:00`).getTime() < Date.now())
        )
        if (!editionManuallySelected && (!selectedEditionRow || (selectedCeremonyPassed && nextSeasonYear > Number(selectedEditionRow.year)))) {
          setSelectedEdition(String(nextSeasonYear))
        }
      }
    } catch (error) {
      console.error('Error cargando OscarTracker:', error)
      if (!silent && !catalogLoaded) setCatalogError('No se pudo cargar el catálogo. Comprueba las tablas y permisos de Supabase.')
    } finally {
      setLoadingCatalog(false)
    }
  }

  const edition = editions.find((item) => String(item.year) === selectedEdition)
  useEffect(() => {
    if (!selectedCommunityId || !edition?.id) { setCommunityTracking([]); return }
    setCommunityTracking([])
    let cancelled = false
    const refreshSharedTracking = async () => {
      const { data, error } = await supabase.from('community_movie_tracking').select('*')
        .eq('community_id', selectedCommunityId).eq('edition_id', edition.id)
      if (!cancelled) {
        if (error) console.error('No se pudo actualizar el progreso compartido:', error)
        else setCommunityTracking(data || [])
      }
    }
    refreshSharedTracking()
    const timer = window.setInterval(refreshSharedTracking, 15000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [selectedCommunityId, edition?.id])

  const isPlaceholderEdition = !edition && Number(selectedEdition) === upcomingCeremony.year
  const editionOptions = useMemo(() => {
    const options = [...editions]
    if (!options.some((item) => Number(item.year) === upcomingCeremony.year)) {
      options.push({ id: `future-${upcomingCeremony.year}`, year: upcomingCeremony.year, award_year: upcomingCeremony.year - 1, status: 'upcoming', is_placeholder: true })
    }
    return options.sort((a, b) => Number(b.year) - Number(a.year))
  }, [editions, upcomingCeremony.year])
  const editionDisplayLabel = edition
    ? `Oscar ${edition.year} · películas elegibles ${edition.award_year ?? edition.year - 1}`
    : `Oscar ${selectedEdition} · esperando publicación oficial`
  const categoryById = useMemo(() => Object.fromEntries(categories.map((item) => [item.id, translateCategory(item.name)])), [categories])
  const editionCategoryOptions = useMemo(() => { const ids = new Set(nominations.filter((row) => row.edition_id === edition?.id).map((row) => String(row.category_id))); return categories.filter((item) => ids.has(String(item.id))).sort((a,b) => translateCategory(a.name).localeCompare(translateCategory(b.name), 'es')) }, [categories, nominations, edition?.id])
  const providerById = useMemo(() => Object.fromEntries(providers.map((item) => [item.id, item])), [providers])
  useEffect(() => { if (selectedCategoryId !== 'all' && !editionCategoryOptions.some((item) => String(item.id) === String(selectedCategoryId))) setSelectedCategoryId('all') }, [selectedCategoryId, editionCategoryOptions])

  const editionMovies = useMemo(() => {
    if (!edition) return []
    const rows = nominations.filter((item) => item.edition_id === edition.id)
    const movieIds = new Set(rows.map((item) => item.movie_id))
    return movies.filter((movie) => movieIds.has(movie.id)).map((movie) => {
      const movieNominations = rows.filter((row) => row.movie_id === movie.id).map((row) => ({
        ...row,
        categoryName: categoryById[row.category_id] || 'Categoría',
      }))
      return { ...movie, nominations: movieNominations }
    })
  }, [edition, nominations, movies, categoryById])

  const visibleMovies = useMemo(() => editionMovies.filter((movie) => {
    const item = tracking.find((row) => String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition?.id))
    const effectiveStatus = selectedCommunityId ? (communityTracking.some((row) => String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition?.id)) ? 'seen' : 'pending') : (item?.status || 'pending')
    const statusMatch = selectedStatus === 'all' || effectiveStatus === selectedStatus
    const favoriteMatch = !showFavorites || item?.is_favorite === true
    const searchMatch = !search.trim() || movie.title.toLowerCase().includes(search.trim().toLowerCase())
    const nominationMatch = selectedCategoryId === 'all'
      || movie.nominations.some((row) => String(row.category_id) === String(selectedCategoryId))
    return statusMatch && favoriteMatch && searchMatch && nominationMatch
  }), [editionMovies, tracking, communityTracking, selectedCommunityId, edition?.id, selectedStatus, selectedCategoryId, showFavorites, search])

  const platformGroups = useMemo(() => {
    const groups = new Map()
    const groupLogos = new Map()
    const assigned = new Set()
    const accessLabels = { subscription: 'Suscripción', rent: 'Alquiler', buy: 'Compra', free: 'Gratis' }
    for (const row of streaming) {
      const movie = visibleMovies.find((item) => item.id === row.movie_id)
      if (!movie) continue
      const provider = providerById[row.provider_id]
      const name = providerLabel(provider)
      if (!groups.has(name)) groups.set(name, new Map())
      if (!groupLogos.has(name) && provider?.logo_path) groupLogos.set(name, provider.logo_path)
      const providerMovies = groups.get(name)
      if (!providerMovies.has(movie.id)) providerMovies.set(movie.id, { movie, accessTypes: new Set(), watchUrl: row.watch_url || null })
      const entry = providerMovies.get(movie.id)
      if (accessLabels[row.access_type]) entry.accessTypes.add(accessLabels[row.access_type])
      if (!entry.watchUrl && row.watch_url) entry.watchUrl = row.watch_url
      assigned.add(movie.id)
    }
    const orderedNames = [...groups.keys()].sort((a, b) => {
      const ai = PLATFORM_ORDER.findIndex((name) => name.toLowerCase() === a.toLowerCase())
      const bi = PLATFORM_ORDER.findIndex((name) => name.toLowerCase() === b.toLowerCase())
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.localeCompare(b)
    })
    const pendingMetadata = visibleMovies.filter((movie) => !movie.tmdb_id)
    const unavailable = visibleMovies.filter((movie) => Boolean(movie.tmdb_id) && !assigned.has(movie.id))
    return {
      groups: orderedNames.map((name) => ({ name, logoPath: groupLogos.get(name) || null, movies: [...groups.get(name).values()].map((entry) => ({ ...entry, accessTypes: [...entry.accessTypes] })) })),
      unavailable,
      pendingMetadata,
    }
  }, [streaming, visibleMovies, providerById])

  const platformOptions = useMemo(() => [
    ...platformGroups.groups.map((group) => group.name),
    ...(platformGroups.unavailable.length ? ['Sin disponibilidad confirmada'] : []),
    ...(platformGroups.pendingMetadata.length ? ['Pendiente de ficha TMDB'] : []),
  ], [platformGroups])
  const displayedPlatformGroups = selectedPlatform === 'all'
    ? platformGroups.groups
    : platformGroups.groups.filter((group) => group.name === selectedPlatform)
  const displayedUnavailable = selectedPlatform === 'all' || selectedPlatform === 'Sin disponibilidad confirmada'
    ? platformGroups.unavailable
    : []
  const displayedPendingMetadata = selectedPlatform === 'all' || selectedPlatform === 'Pendiente de ficha TMDB'
    ? platformGroups.pendingMetadata
    : []

  const editionTracking = tracking.filter((item) => item.edition_id === edition?.id)
  const seenCount = selectedCommunityId ? communityTracking.length : editionTracking.filter((item) => item.status === 'seen').length
  const stats = {
    total: editionMovies.length,
    seen: seenCount,
    watching: editionTracking.filter((item) => item.status === 'watching').length,
    favorites: editionTracking.filter((item) => item.is_favorite).length,
  }
  const progress = stats.total ? Math.round((stats.seen / stats.total) * 100) : 0

  function getTracking(movieId) {
    return tracking.find((item) => item.movie_id === movieId && item.edition_id === edition?.id)
  }

  async function saveTracking(movie, changes) {
    if (!session?.user || !edition) return
    setSavingMovie(movie.id)
    try {
      const current = getTracking(movie.id)
      const record = {
        user_id: session.user.id,
        movie_id: movie.id,
        edition_id: edition.id,
        status: current?.status || 'pending',
        rating: current?.rating ?? null,
        is_favorite: current?.is_favorite ?? false,
        notes: current?.notes ?? '',
        ...changes,
      }
      const { data, error } = await supabase.from('user_movie_tracking')
        .upsert(record, { onConflict: 'user_id,movie_id,edition_id' }).select().single()
      if (error) throw error
      setTracking((previous) => {
        const next = [...previous.filter((row) => !(String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition.id))), data]
        writeCatalogCache(session.user.id, { movies, editions, nominations, categories, providers, streaming, tracking: next })
        return next
      })
    } catch (error) {
      console.error(error)
      alert(error.message || 'No se pudo guardar tu seguimiento.')
    } finally {
      setSavingMovie(null)
    }
  }

  function isMovieWatched(movieId) {
    if (selectedCommunityId) return communityTracking.some((row) => String(row.movie_id) === String(movieId) && String(row.edition_id) === String(edition?.id))
    return getTracking(movieId)?.status === 'seen'
  }

  async function toggleMovieSeen(movie) {
    if (!edition || !session?.user) return
    setSavingMovie(movie.id)
    try {
      if (selectedCommunityId) {
        const existing = communityTracking.find((row) => String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition.id))
        if (existing) {
          const { error } = await supabase.from('community_movie_tracking').delete().eq('community_id', selectedCommunityId).eq('movie_id', String(movie.id)).eq('edition_id', String(edition.id))
          if (error) throw error
          setCommunityTracking((rows) => rows.filter((row) => !(String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition.id))))
        } else {
          const record = { community_id: selectedCommunityId, movie_id: String(movie.id), edition_id: String(edition.id), marked_by: session.user.id }
          const { error } = await supabase.from('community_movie_tracking').upsert(record, { onConflict: 'community_id,movie_id,edition_id', ignoreDuplicates: true })
          if (error) throw error
          const { data, error: readError } = await supabase.from('community_movie_tracking').select('*').eq('community_id', selectedCommunityId).eq('movie_id', String(movie.id)).eq('edition_id', String(edition.id)).single()
          if (readError) throw readError
          setCommunityTracking((rows) => [...rows.filter((row) => !(String(row.movie_id) === String(movie.id) && String(row.edition_id) === String(edition.id))), data])
        }
      } else {
        const current = getTracking(movie.id)
        await saveTracking(movie, { status: current?.status === 'seen' ? 'pending' : 'seen' })
      }
    } catch (error) { console.error(error); alert(error.message || 'No se pudo actualizar el seguimiento compartido.') }
    finally { setSavingMovie(null) }
  }

  async function logout() { await supabase.auth.signOut() }

  if (loadingSession) return <main className="loading-screen"><LoaderCircle className="animate-spin" size={34} /></main>
  if (!session) return <Auth />

  const hasOfficial = editionMovies.some((movie) => movie.nominations.some((row) => row.nomination_status === 'official'))
  const hasShortlist = editionMovies.some((movie) => movie.nominations.some((row) => row.nomination_status === 'shortlist'))

  return (
    <main className="app-shell min-h-screen overflow-hidden bg-[#07080d] text-zinc-100 selection:bg-amber-300/30">
      <header className="topbar sticky top-0 z-50 border-b border-white/10 bg-zinc-950/75 shadow-2xl shadow-black/20 backdrop-blur-2xl">
        <a className="brand group" href="#inicio">
          <span className="brand-mark grid h-11 w-11 place-items-center rounded-2xl border border-amber-200/30 bg-gradient-to-br from-amber-200 via-amber-400 to-amber-700 text-zinc-950 shadow-lg shadow-amber-950/30"><Film size={22} /></span>
          <span><strong className="tracking-[0.2em]">OSCAR<span>TRACKER</span></strong><small>THE ROAD TO THE OSCARS</small></span>
        </a>
        <div className="topbar-actions">
          <span className="edition-pill rounded-full border border-amber-200/20 bg-amber-200/[0.045] px-4 py-2 text-[10px] font-bold text-amber-100 shadow-lg shadow-amber-950/10"><span className="live-dot" /> TEMPORADA {upcomingCeremony.year}</span>
          <button className={`community-nav ${selectedCommunityId ? 'active' : ''}`} onClick={() => setShowCommunity(true)}><Users size={17} /><span>Comunidad</span>{selectedCommunityId && <i />}</button>
          <button className="logout-button rounded-xl border border-white/10 px-3 py-2 transition-all hover:border-white/20 hover:bg-white/[0.06]" onClick={logout}><LogOut size={16} /><span>Salir</span></button>
        </div>
      </header>

      <section id="inicio" className="hero-countdown relative isolate overflow-hidden border-b border-white/10 bg-[radial-gradient(ellipse_at_50%_40%,rgba(217,170,82,0.18),transparent_42%),linear-gradient(135deg,#09090b_0%,#111016_48%,#070709_100%)]">
        <div className="hero-glow pointer-events-none" /><div className="hero-orbit pointer-events-none" aria-hidden="true" />
        <div className="hero-content relative z-10 mx-auto max-w-5xl px-4">
          <p className="welcome-greeting">¡Hola, <strong>{greetingName}</strong>! Qué bueno tenerte aquí.</p>
          <div className="eyebrow mx-auto inline-flex items-center rounded-full border border-amber-300/20 bg-amber-300/[0.06] px-4 py-2 text-[10px] font-bold tracking-[0.28em] text-amber-200 shadow-lg shadow-amber-950/20 backdrop-blur-xl"><Sparkles size={14} /> {ordinalEdition(upcomingCeremony.ceremonyNumber || upcomingCeremony.year - 1928)} · ACADEMY AWARDS</div>
          <h1 className="drop-shadow-[0_12px_45px_rgba(0,0,0,0.65)]">THE FINAL<br /><em className="bg-gradient-to-r from-amber-100 via-yellow-300 to-amber-600 bg-clip-text text-transparent">COUNTDOWN</em></h1>
          <p className="hero-copy mx-auto max-w-2xl text-base leading-8 text-zinc-300 sm:text-lg">Cada película cuenta. Prepárate para la noche más importante del cine.</p>
          <div className="countdown mx-auto mt-10 max-w-4xl rounded-[2rem] border border-amber-100/10 bg-black/20 px-4 py-7 shadow-2xl shadow-black/30 backdrop-blur-xl sm:px-10 sm:py-9" aria-live="off">
            {countdown.finished ? <div className="countdown-finished">¡LA CEREMONIA HA COMENZADO!</div> : <>
              <div className="count-unit days"><strong>{String(countdown.days).padStart(3, '0')}</strong><span>DÍAS</span></div>
              <div className="count-separator">:</div>
              <div className="count-unit"><strong>{String(countdown.hours).padStart(2, '0')}</strong><span>HORAS</span></div>
              <div className="count-separator">:</div>
              <div className="count-unit"><strong>{String(countdown.minutes).padStart(2, '0')}</strong><span>MIN</span></div>
              <div className="count-separator">:</div>
              <div className="count-unit"><strong>{String(countdown.seconds).padStart(2, '0')}</strong><span>SEG</span></div>
            </>}
          </div>
          <div className="ceremony-date mx-auto inline-flex rounded-full border border-amber-200/15 bg-amber-200/[0.045] px-5 py-3 backdrop-blur-xl"><CalendarDays size={16} /> {ceremonyDateLabel.toLocaleUpperCase('es-PE')} · HORA DE PERÚ{upcomingCeremony.estimated ? ' · FECHA ESTIMADA' : upcomingCeremony.timeEstimated ? ' · HORA ESTIMADA' : ''}</div>
          <p className="timezone-note">Cuenta regresiva hasta el inicio de la transmisión oficial.</p>
        </div>
        <div className="hero-side-note">AND THE OSCAR GOES TO...</div>
      </section>

      <section className="dashboard-section relative mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-12">
        <div className="section-heading flex flex-col items-start justify-between gap-5 xl:flex-row xl:items-end"><div><span className="section-kicker">TU TEMPORADA</span><h2>Tu carrera hacia los Oscar</h2></div>

        </div>
        <div className="stats-grid grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          <div className="stat-card group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-zinc-900/90 to-black p-6 shadow-xl shadow-black/20 transition-all duration-300 hover:-translate-y-1 hover:border-amber-200/25"><span>PELÍCULAS EN LISTA</span><strong>{stats.total}</strong><small>{editionDisplayLabel}</small></div>
          <div className="stat-card group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-zinc-900/90 to-black p-6 shadow-xl shadow-black/20 transition-all duration-300 hover:-translate-y-1 hover:border-amber-200/25"><span>PELÍCULAS VISTAS</span><strong>{stats.seen}</strong><small>{selectedCommunityId ? `Progreso de ${communities.find((item) => item.id === selectedCommunityId)?.name || 'la comunidad'}` : 'Tu colección completada'}</small></div>
          <div className="stat-card group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-zinc-900/90 to-black p-6 shadow-xl shadow-black/20 transition-all duration-300 hover:-translate-y-1 hover:border-amber-200/25"><span>VIENDO</span><strong>{stats.watching}</strong><small>Actualmente en reproducción</small></div>
          <div className="stat-card group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-zinc-900/90 to-black p-6 shadow-xl shadow-black/20 transition-all duration-300 hover:-translate-y-1 hover:border-amber-200/25"><span>PROGRESO</span><strong>{progress}<i>%</i></strong><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>
        </div>
      </section>

      <section className="catalog-section relative mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-12" id="catalogo">
        <div className="catalog-title-row flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end">
          <div><span className="section-kicker">DESCUBRE Y ORGANIZA</span><h2>Tu mapa cinematográfico</h2><p>El año del Oscar es el de la ceremonia; el año de películas corresponde al periodo de elegibilidad. La temporada y la cuenta regresiva avanzan según las ediciones registradas. Las películas ganadoras se destacan automáticamente cuando se sincronizan los resultados oficiales. Filtra por plataforma o categoría específica de nominación para explorar cada catálogo.</p></div>
          <label className="edition-select-wrap rounded-xl border border-white/10 bg-zinc-950/80 px-4 py-3 shadow-xl shadow-black/20 transition-colors hover:border-amber-200/30"><Award size={16} /><select value={selectedEdition} onChange={(event) => { setEditionManuallySelected(true); setSelectedEdition(event.target.value) }}>
            {editionOptions.map((item) => <option key={item.id} value={item.year}>Oscar {item.year} · películas {item.award_year ?? item.year - 1}{item.is_placeholder ? ' · próxima temporada' : ''}</option>)}
          </select></label>
        </div>

        <div className="catalog-toolbar flex flex-wrap gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3 shadow-2xl shadow-black/20 backdrop-blur-xl">
          <label className="catalog-search min-w-[220px] rounded-xl border border-white/10 bg-black/30 transition-all focus-within:border-amber-300/50 focus-within:ring-4 focus-within:ring-amber-300/10"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar película en esta edición..." /></label>
          <select className="filter-select rounded-xl border border-white/10 bg-zinc-950/80 transition-all hover:border-amber-300/30 focus:border-amber-300/50 focus:outline-none focus:ring-4 focus:ring-amber-300/10" value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value)}>
            <option value="all">Todos los estados</option><option value="pending">Pendientes</option><option value="watching">Viendo</option><option value="seen">Vistas</option>
          </select>
          <select className="filter-select rounded-xl border border-white/10 bg-zinc-950/80 transition-all hover:border-amber-300/30 focus:border-amber-300/50 focus:outline-none focus:ring-4 focus:ring-amber-300/10" value={selectedCategoryId} onChange={(event) => setSelectedCategoryId(event.target.value)} aria-label="Filtrar por categoría de nominación">
            <option value="all">Todas las categorías</option>
            {editionCategoryOptions.map((category) => <option key={category.id} value={category.id}>{translateCategory(category.name)}</option>)}
          </select>
          <select className="filter-select rounded-xl border border-white/10 bg-zinc-950/80 transition-all hover:border-amber-300/30 focus:border-amber-300/50 focus:outline-none focus:ring-4 focus:ring-amber-300/10" value={selectedPlatform} onChange={(event) => setSelectedPlatform(event.target.value)}>
            <option value="all">Todas las plataformas</option>
            {platformOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button className={`favorites-filter rounded-xl border border-white/10 px-4 py-3 transition-all duration-300 hover:border-rose-300/30 hover:bg-rose-400/10 ${showFavorites ? 'active' : ''}`} onClick={() => setShowFavorites((value) => !value)}><Heart size={15} /> Favoritas</button>
        </div>

        {catalogError && <div className="catalog-message error-message rounded-2xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200">{catalogError}</div>}
        {loadingCatalog ? <div className="catalog-loading flex min-h-64 flex-col items-center justify-center gap-4 text-amber-200"><LoaderCircle className="animate-spin" /> Cargando catálogo...</div> : editionMovies.length === 0 ? (
          <div className="empty-state rounded-3xl border border-dashed border-amber-200/20 bg-gradient-to-br from-zinc-900/80 to-black px-6 py-16 text-center shadow-2xl shadow-black/30"><Clapperboard size={34} /><h3>{isPlaceholderEdition ? `Oscar ${selectedEdition}: próxima temporada` : 'La cartelera se está preparando'}</h3><p>{isPlaceholderEdition ? 'La temporada ya está preparada en el selector. Las películas aparecerán cuando la Academia publique las listas oficiales y se incorporen a la base de datos.' : 'El catálogo se actualizará automáticamente cuando se publiquen nuevos datos oficiales.'}</p></div>
        ) : visibleMovies.length === 0 ? (
          <div className="empty-state rounded-3xl border border-dashed border-amber-200/20 bg-gradient-to-br from-zinc-900/80 to-black px-6 py-16 text-center shadow-2xl shadow-black/30"><CircleHelp size={32} /><h3>No encontramos películas</h3><p>Prueba cambiando los filtros o el texto de búsqueda.</p></div>
        ) : <>
          <div className="list-status-legend flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 backdrop-blur-xl">
            {editionMovies.some((movie) => movie.nominations.some((row) => row.is_winner === true)) && <span className="legend-winner"><i /> Película ganadora</span>}
            {hasOfficial && <span className="legend-official"><i /> Nominación oficial</span>}
            {hasShortlist && <span className="legend-shortlist"><i /> Lista de preselección</span>}
            <span className="country-label"><Tv size={14} /> DISPONIBILIDAD EN PERÚ</span>
          </div>
          {displayedPlatformGroups.length === 0 && displayedUnavailable.length === 0 && displayedPendingMetadata.length === 0 && <div className="catalog-message">No hay plataformas registradas para esta edición. La disponibilidad se consulta automáticamente cada semana.</div>}
          {displayedPlatformGroups.map((group) => (
            <section className="platform-section rounded-3xl border border-white/[0.06] bg-gradient-to-br from-white/[0.025] via-zinc-950/30 to-transparent p-3 shadow-2xl shadow-black/20 sm:p-5" key={group.name}>
              <div className="platform-heading flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 backdrop-blur-xl"><div className="platform-icon grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl border border-amber-200/20 bg-gradient-to-br from-amber-200/15 to-orange-500/[0.04] text-amber-100 shadow-lg shadow-amber-950/10">{group.logoPath ? <img src={`${TMDB_LOGO}${group.logoPath}`} alt="" className="h-8 w-8 object-contain" loading="lazy" /> : <Tv size={18} />}</div><div><h3>{group.name}</h3><p>{group.movies.length} {group.movies.length === 1 ? 'película' : 'películas'} disponibles</p></div><span className="platform-line" /><a href={`#plataforma-${group.name.replace(/[^a-z0-9]/gi, '-')}`}>EXPLORAR <ChevronRight size={14} /></a></div>
              <div className="movies-grid grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5" id={`plataforma-${group.name.replace(/[^a-z0-9]/gi, '-')}`}>
                {group.movies.map((entry) => <MovieCard key={`${group.name}-${entry.movie.id}`} movie={entry.movie} nominations={entry.movie.nominations} tracking={getTracking(entry.movie.id)} saving={savingMovie === entry.movie.id} onSave={saveTracking} watched={isMovieWatched(entry.movie.id)} onToggleSeen={toggleMovieSeen} accessTypes={entry.accessTypes} watchUrl={entry.watchUrl} />)}
              </div>
            </section>
          ))}
          {displayedPendingMetadata.length > 0 && <section className="platform-section pending-metadata-section rounded-3xl border border-dashed border-amber-200/15 bg-gradient-to-br from-amber-300/[0.035] to-transparent p-3 sm:p-5">
            <div className="platform-heading flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 backdrop-blur-xl"><div className="platform-icon muted grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.035] text-zinc-400"><CircleHelp size={18} /></div><div><h3>Pendiente de ficha TMDB</h3><p>{displayedPendingMetadata.length} {displayedPendingMetadata.length === 1 ? 'película aún no tiene identificación' : 'películas aún no tienen identificación'} en TMDB; no se puede consultar su disponibilidad hasta resolverla.</p></div><span className="platform-line" /></div>
            <div className="movies-grid grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">{displayedPendingMetadata.map((movie) => <MovieCard key={`pending-tmdb-${movie.id}`} movie={movie} nominations={movie.nominations} tracking={getTracking(movie.id)} saving={savingMovie === movie.id} onSave={saveTracking} watched={isMovieWatched(movie.id)} onToggleSeen={toggleMovieSeen} />)}</div>
          </section>}
          {displayedUnavailable.length > 0 && <section className="platform-section unavailable-section rounded-3xl border border-white/[0.06] bg-gradient-to-br from-white/[0.02] to-transparent p-3 sm:p-5">
            <div className="platform-heading flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 backdrop-blur-xl"><div className="platform-icon muted grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.035] text-zinc-400"><CircleHelp size={18} /></div><div><h3>Sin disponibilidad confirmada</h3><p>{displayedUnavailable.length} {displayedUnavailable.length === 1 ? 'película' : 'películas'} sin plataforma confirmada en Perú</p></div><span className="platform-line" /></div>
            <div className="movies-grid grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">{displayedUnavailable.map((movie) => <MovieCard key={`unavailable-${movie.id}`} movie={movie} nominations={movie.nominations} tracking={getTracking(movie.id)} saving={savingMovie === movie.id} onSave={saveTracking} watched={isMovieWatched(movie.id)} onToggleSeen={toggleMovieSeen} />)}</div>
          </section>}
        </>}
      </section>

      <CommunityModal open={showCommunity} onClose={() => setShowCommunity(false)} communities={communities} selectedCommunityId={selectedCommunityId} onSelect={selectCommunity} onRefresh={loadCommunities} userId={session.user.id} />
      <footer className="app-footer border-t border-white/10 bg-gradient-to-b from-zinc-950 to-black px-5 py-14 text-center"><div className="footer-brand"><Film size={17} /> OSCARTRACKER</div><p>Una temporada. Todas las películas. Tu propia historia.</p><small>Disponibilidad en Perú: TMDB · JustWatch. Datos de películas: TMDB.</small><a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">Este producto utiliza la API de TMDB, pero no está respaldado ni certificado por TMDB.</a></footer>
    </main>
  )
}
