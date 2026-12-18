import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const TMDB_API = "https://api.themoviedb.org/3";

// Listas transcritas de la publicación oficial de la Academia del 15-12-2026.
// En Original Song se asocia cada canción con su película, no se crea una película por canción.
const SHORTLISTS: Record<string, string[]> = {
  "Animated Short Film": ["Apart", "Because Today Is Saturday", "Danse Macabre", "Daughters of the Late Colonel", "18 Months", "The End", "Gauze", "God Is Shy", "Living with a Visionary", "Paper Trail", "Pigeons", "Please", "Saba", "The Undying Pain of Existence", "When the Sea Was Calm"],
  "Casting": ["Being Heumann", "Clarissa", "Club Kid", "The Debut", "Elsinore", "Fjord", "I Play Rocky", "La Bola Negra", "The Odyssey", "Wild Horse Nine"],
  "Cinematography": ["All of a Sudden", "The Bride!", "Digger", "Disclosure Day", "Dune: Part Three", "Fatherland", "Fjord", "The Further Mis-Adventures of Cliff Booth", "La Bola Negra", "The Odyssey", "Paper Tiger", "Primetime", "Project Hail Mary", "Queen at Sea", "Rose", "Werwulf", "Wild Horse Nine", "Wildwood", "You Can See Everything", "Your Mother Your Mother Your Mother"],
  "Documentary Feature Film": ["American Doctor", "Ask E. Jean", "The Bend in the River", "Birds of War", "14th", "A Fox under a Pink Moon", "Musk", "NAZA", "Once upon a Time in Harlem", "One in a Million", "Rehearsals for a Revolution", "Remake", "Steal This Story, Please!", "To Hold a Mountain", "You Can See Everything"],
  "Documentary Short Film": ["Allies in Exile", "The Baddest Speechwriter of All", "The Boys and the Bees", "A Derailment", "Free Joan Little", "The Hotline", "Listen", "A Month in Minnesota", "One Last Order", "An Open Field", "Outposts: Nothing Here Is Yours", "Some Kind of Refuge", "They're Here", "The Tuners", "Water Cooler"],
  "International Feature Film": ["Adult Supervision", "All of a Sudden", "Ben’Imana", "Coward", "The Dreamed Adventure", "Fatherland", "Filipiñana", "Fjord", "La Bola Negra", "Minotaur", "Once upon a Time in the Middle East", "Possible Love", "Rehearsals for a Revolution", "Rose", "Woman Unknown"],
  "Live Action Short Film": ["Agapito", "Agnès", "Callback", "Close Your Eyes Hind", "Coyotes", "The Dragon Letter", "A Family Woman", "Flesh Impact", "For the Opponents", "Getar Hero", "I Will Be Alright", "Jazz Infernal", "Kiloran Bay", "Trio", "We Were Here"],
  "Makeup and Hairstyling": ["The Bride!", "Digger", "Dune: Part Three", "Ebenezer", "Fatherland", "The Further Mis-Adventures of Cliff Booth", "Michael", "The Odyssey", "Werwulf", "Wicker"],
  "Music (Original Score)": ["Artificial", "Coyote vs. Acme", "The Debut", "Digger", "Disclosure Day", "Dune: Part Three", "The Eyes of Ghana", "The Invite", "La Bola Negra", "Obsession", "The Odyssey", "Project Hail Mary", "Tenzing", "Toy Story 5", "Wicker", "Wild Horse Nine", "Wildwood", "Wuthering Heights", "You Can See Everything", "Your Mother Your Mother Your Mother"],
  "Music (Original Song)": ["Artificial", "Behemoth!", "By Any Means", "The Debut", "The Devil Wears Prada 2", "Gregg Allman: The Music of My Soul", "The Hunger Games: Sunrise on the Reaping", "La Bola Negra", "Linda Perry: Let It Die Here", "Maserati: The Brothers", "The Odyssey", "Toy Story 5", "Wildwood", "Wuthering Heights", "Your Mother Your Mother Your Mother"],
  "Sound": ["Behemoth!", "Digger", "Disclosure Day", "Dune: Part Three", "The Further Mis-Adventures of Cliff Booth", "Michael", "The Odyssey", "Project Hail Mary", "Spider-Man: Brand New Day", "Tuner"],
  "Visual Effects": ["Digger", "Dune: Part Three", "Godzilla Minus Zero", "Heart of the Beast", "The Odyssey", "Project Hail Mary", "The Sheep Detectives", "Spider-Man: Brand New Day", "Star Wars: The Mandalorian and Grogu", "Wildwood"],
};

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const chunks = async <T, R>(items: T[], size: number, fn: (item: T) => Promise<R>) => {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return json({ error: "Debes iniciar sesión." }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    // TMDB es opcional para importar las listas: si no hay token o TMDB
    // limita las búsquedas, se guardan igualmente los títulos oficiales.
    const tmdbToken = Deno.env.get("TMDB_ACCESS_TOKEN") || null;
    if (!url || !anon || !service) return json({ error: "Faltan variables de entorno de Supabase." }, 500);

    const auth = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await auth.auth.getUser();
    if (authError || !authData.user) return json({ error: "Sesión no válida." }, 401);
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const editionYear = Math.max(1900, Math.min(2100, Number(body.editionYear) || 2027));

    let { data: edition, error: editionError } = await admin.from("oscar_editions").select("id,year").eq("year", editionYear).maybeSingle();
    if (editionError) throw editionError;
    if (!edition) {
      const { data, error } = await admin.from("oscar_editions").insert({ year: editionYear, award_year: editionYear - 1, status: "upcoming" }).select("id,year").single();
      if (error) throw error;
      edition = data;
    }

    const categoryNames = Object.keys(SHORTLISTS);
    const categoryRows = categoryNames.map((name) => ({ name, description: `Lista de preselección oficial de los 99.º Premios de la Academia (${editionYear}).` }));
    const { error: categoryUpsertError } = await admin.from("oscar_categories").upsert(categoryRows, { onConflict: "name" });
    if (categoryUpsertError) throw categoryUpsertError;
    const { data: dbCategories, error: categoryReadError } = await admin.from("oscar_categories").select("id,name").in("name", categoryNames);
    if (categoryReadError) throw categoryReadError;
    const categoryId = new Map((dbCategories || []).map((row: any) => [row.name, Number(row.id)]));

    const uniqueTitles = [...new Set(Object.values(SHORTLISTS).flat())];
    const existingMovies: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("movies").select("id,title,tmdb_id").order("id", { ascending: true }).range(from, from + 999);
      if (error) throw error;
      existingMovies.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const existingByTitle = new Map(existingMovies.map((m: any) => [normalize(m.title), m]));
    const movieIdByTitle = new Map<string, number>();
    const missing = uniqueTitles.filter((title) => !existingByTitle.has(normalize(title)));
    const tmdbFailures: string[] = [];

    const found = tmdbToken
      ? await chunks(missing, 5, async (title) => {
          try {
            const searchUrl = new URL(`${TMDB_API}/search/movie`);
            searchUrl.searchParams.set("query", title);
            searchUrl.searchParams.set("language", "en-US");
            searchUrl.searchParams.set("include_adult", "false");
            const response = await fetch(searchUrl, { headers: { Authorization: `Bearer ${tmdbToken}`, Accept: "application/json" } });
            if (!response.ok) {
              tmdbFailures.push(`${title} (HTTP ${response.status})`);
              console.warn(`TMDB no disponible para ${title}: HTTP ${response.status}. Se importará sin ficha TMDB.`);
              return { title, candidate: null };
            }
            const payload = await response.json();
            const results = payload.results || [];
            const exactMatches = results.filter((m: any) => normalize(m.title || m.original_title || "") === normalize(title));
            const candidate = exactMatches.find((m: any) => String(m.release_date || "").startsWith("2026")) || exactMatches[0] || null;
            return { title, candidate };
          } catch (error) {
            tmdbFailures.push(`${title} (error de conexión)`);
            console.warn(`No se pudo consultar TMDB para ${title}. Se importará sin ficha TMDB.`, error);
            return { title, candidate: null };
          }
        })
      : missing.map((title) => ({ title, candidate: null }));

    const candidateByTitle = new Map(found.map((item) => [item.title, item.candidate]));
    const usedTmdbIds = new Set<number>(existingMovies.map((movie: any) => Number(movie.tmdb_id)).filter((id: number) => id > 0));
    const movieRecords: any[] = [];
    for (const title of uniqueTitles) {
      const existing = existingByTitle.get(normalize(title));
      if (existing) {
        movieIdByTitle.set(title, Number(existing.id));
        continue;
      }
      const result = candidateByTitle.get(title);
      const candidateTmdbId = Number(result?.id) || null;
      // Evita enviar dos filas con el mismo TMDB ID en un único upsert.
      // El segundo título se conserva como película independiente sin ese ID.
      const safeTmdbId = candidateTmdbId && !usedTmdbIds.has(candidateTmdbId) ? candidateTmdbId : null;
      if (safeTmdbId) usedTmdbIds.add(safeTmdbId);
      movieRecords.push({
        // Conservamos el título publicado por la Academia para poder asociar
        // de forma determinista la película con sus categorías.
        title,
        original_title: result?.original_title || title,
        tmdb_id: safeTmdbId,
        overview: result?.overview || null,
        poster_path: result?.poster_path || null,
        backdrop_path: result?.backdrop_path || null,
        release_date: /^\d{4}-\d{2}-\d{2}$/.test(result?.release_date || "") ? result.release_date : null,
      });
    }

    // Inserta primero las películas identificadas por TMDB y después las que aún no tienen ficha TMDB.
    const withTmdb = movieRecords.filter((m) => m.tmdb_id);
    const withoutTmdb = movieRecords.filter((m) => !m.tmdb_id);
    if (withTmdb.length) {
      const { error } = await admin.from("movies").upsert(withTmdb, { onConflict: "tmdb_id" });
      if (error) throw error;
    }
    if (withoutTmdb.length) {
      const { error } = await admin.from("movies").insert(withoutTmdb);
      if (error) throw error;
    }

    const allMovies: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("movies").select("id,title,tmdb_id").order("id", { ascending: true }).range(from, from + 999);
      if (error) throw error;
      allMovies.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const moviesByNormalizedTitle = new Map(allMovies.map((m: any) => [normalize(m.title), m]));
    for (const title of uniqueTitles) {
      const movie = moviesByNormalizedTitle.get(normalize(title));
      if (movie?.id) movieIdByTitle.set(title, Number(movie.id));
    }

    const wantedRows: any[] = [];
    for (const [category, titles] of Object.entries(SHORTLISTS)) {
      const catId = categoryId.get(category);
      if (!catId) continue;
      for (const title of titles) {
        const movieId = movieIdByTitle.get(title);
        if (!movieId) continue;
        wantedRows.push({ edition_id: edition.id, movie_id: movieId, category_id: catId, is_winner: false, nomination_status: "shortlist" });
      }
    }

    // No degradar una nominación oficial existente a shortlist.
    const { data: currentRows, error: currentError } = await admin.from("movie_nominations").select("edition_id,movie_id,category_id,nomination_status").eq("edition_id", edition.id);
    if (currentError) throw currentError;
    const currentKeys = new Set((currentRows || []).map((r: any) => `${r.movie_id}:${r.category_id}`));
    const inserts = wantedRows.filter((r) => !currentKeys.has(`${r.movie_id}:${r.category_id}`));
    if (inserts.length) {
      const { error } = await admin.from("movie_nominations").upsert(inserts, { onConflict: "edition_id,movie_id,category_id", ignoreDuplicates: true });
      if (error) throw error;
    }

    const withoutTmdbTitles = uniqueTitles.filter((title) => {
      const movie = moviesByNormalizedTitle.get(normalize(title));
      return !movie?.tmdb_id;
    });
    const unmatched = uniqueTitles.filter((title) => !movieIdByTitle.has(title));
    return json({ success: true, edition_year: editionYear, categories: categoryNames.length, unique_titles: uniqueTitles.length, associations: wantedRows.length, imported: inserts.length, existing_preserved: wantedRows.length - inserts.length, unmatched: unmatched.length, unmatched_titles: unmatched, without_tmdb: withoutTmdbTitles.length, without_tmdb_titles: withoutTmdbTitles, tmdb_failures: tmdbFailures.length, tmdb_failure_titles: tmdbFailures, tmdb_lookup_enabled: Boolean(tmdbToken), source: "Academy Press Office · 2026-12-15" });
  } catch (error) {
    console.error("Shortlist Sync Error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
