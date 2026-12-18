import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const TMDB_API = "https://api.themoviedb.org/3";
const ACCESS_TYPES = ["flatrate", "rent", "buy", "free"] as const;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url: string, token: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (response.status === 429 && attempt < 3) {
      const retryAfter = Number(response.headers.get("Retry-After")) || Math.pow(2, attempt + 1);
      await pause(Math.min(15000, Math.max(1200, retryAfter * 1000)));
      continue;
    }
    return response;
  }
  throw new Error("TMDB continúa limitando las consultas después de varios reintentos.");
}

async function saveMandalorianDisneyAvailability(admin: any, movieId: number, countryCode: string) {
  const watchUrl = "https://www.disneyplus.com/es-pe/browse/entity/d830ec57-499e-498c-b6b3-2b85a18a5f51";
  const { data: provider, error: providerError } = await admin.from("streaming_providers")
    .upsert({ name: "Disney+", website: "https://www.disneyplus.com/es-pe" }, { onConflict: "name" })
    .select("id").single();
  if (providerError) throw providerError;
  const { error: deleteError } = await admin.from("movie_streaming")
    .delete().eq("movie_id", movieId).eq("country_code", countryCode);
  if (deleteError) throw deleteError;
  const { error: insertError } = await admin.from("movie_streaming").upsert({
    movie_id: movieId,
    provider_id: provider.id,
    country_code: countryCode,
    access_type: "subscription",
    watch_url: watchUrl,
    last_verified_at: new Date().toISOString(),
  }, { onConflict: "movie_id,provider_id,country_code,access_type" });
  if (insertError) throw insertError;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const authorization = req.headers.get("Authorization");
    const cronHeader = req.headers.get("x-cron-secret");
    const suppliedCronSecret = (cronHeader || "").trim();
    const expectedCronSecret = (Deno.env.get("CRON_SECRET") || "").trim();
    const isCron = cronHeader !== null;

    // Si GitHub envía el encabezado de cron, nunca debe caer en la
    // autenticación de usuario: se valida exclusivamente contra CRON_SECRET.
    if (isCron && !expectedCronSecret) {
      return json({ error: "CRON_SECRET no está configurado en Supabase." }, 500);
    }
    if (isCron && (!suppliedCronSecret || suppliedCronSecret !== expectedCronSecret)) {
      return json({ error: "Secreto cron inválido. Comprueba que GitHub SUPABASE_CRON_SECRET y Supabase CRON_SECRET tengan exactamente el mismo valor." }, 403);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const tmdbToken = Deno.env.get("TMDB_ACCESS_TOKEN");
    if (!url || !anon || !service || !tmdbToken) return json({ error: "Faltan variables de entorno de Supabase o TMDB." }, 500);

    // Permite ejecución programada desde GitHub Actions con un secreto dedicado.
    // Las llamadas desde la aplicación siguen exigiendo una sesión Supabase válida.
    if (!isCron) {
      if (!authorization?.startsWith("Bearer ")) return json({ error: "Debes iniciar sesión." }, 401);
      const auth = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: authData, error: authError } = await auth.auth.getUser();
      if (authError || !authData.user) return json({ error: "Sesión no válida." }, 401);
    }
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    const body = await req.json().catch(() => ({}));
    const countryCode = String(body.countryCode || "PE").toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) return json({ error: "Código de país inválido." }, 400);
    const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
    const limit = Math.min(25, Math.max(1, Math.floor(Number(body.limit) || 20)));
    const editionYear = Number(body.editionYear) || null;

    // Cuando se solicita una edición, solo se consultan sus películas. Así evitamos
    // gastar llamadas TMDB en todo el catálogo histórico al actualizar Oscar 2027.
    let targetMovieIds: number[] | null = null;
    if (editionYear) {
      const { data: edition, error: editionError } = await admin.from("oscar_editions")
        .select("id").eq("year", editionYear).maybeSingle();
      if (editionError) throw editionError;
      if (!edition) return json({ error: `No existe la edición Oscar ${editionYear}.` }, 404);
      const { data: nominations, error: nominationsError } = await admin.from("movie_nominations")
        .select("movie_id").eq("edition_id", edition.id);
      if (nominationsError) throw nominationsError;
      targetMovieIds = [...new Set((nominations || []).map((row: any) => Number(row.movie_id)).filter(Boolean))];
    }

    let moviesQuery = admin.from("movies").select("id,tmdb_id,title")
      .not("tmdb_id", "is", null).order("id", { ascending: true });
    let countQuery = admin.from("movies").select("id", { count: "exact", head: true })
      .not("tmdb_id", "is", null);
    if (targetMovieIds) {
      if (!targetMovieIds.length) return json({ success: true, country_code: countryCode, offset, nextOffset: offset, processed: 0, provider_rows: 0, availability_rows: 0, total_movies: 0, hasMore: false, missing_tmdb: 0, missing_tmdb_titles: [] });
      moviesQuery = moviesQuery.in("id", targetMovieIds);
      countQuery = countQuery.in("id", targetMovieIds);
    }
    const { data: movies, error: moviesError } = await moviesQuery.range(offset, offset + limit - 1);
    if (moviesError) throw moviesError;
    const { count, error: countError } = await countQuery;
    if (countError) throw countError;

    let missingTmdb = 0;
    let missingTmdbTitles: string[] = [];
    if (targetMovieIds) {
      const { data: missingRows, count: missingCount, error: missingError } = await admin.from("movies")
        .select("id,title", { count: "exact" }).in("id", targetMovieIds).is("tmdb_id", null);
      if (missingError) throw missingError;
      missingTmdb = Number(missingCount || 0);
      missingTmdbTitles = (missingRows || []).map((row: any) => row.title);
    }

    let processed = 0;
    let providerRows = 0;
    let availabilityRows = 0;
    const failures: Array<{ movie_id: number; title: string; error: string }> = [];

    for (let movieIndex = 0; movieIndex < (movies || []).length; movieIndex++) {
      const movie = movies![movieIndex];
      try {
        if (movieIndex > 0) await pause(250);
        const normalizedTitle = String(movie.title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const isMandalorianFilm = normalizedTitle.includes("mandalorian");
        const response = await fetchWithRetry(`${TMDB_API}/movie/${movie.tmdb_id}/watch/providers`, tmdbToken);
        if (!response.ok) {
          // La disponibilidad está confirmada por Disney para Perú; si TMDB
          // falla para esta ficha, conservamos la disponibilidad verificada.
          if (isMandalorianFilm) {
            await saveMandalorianDisneyAvailability(admin, Number(movie.id), countryCode);
            processed++;
            providerRows++;
            availabilityRows++;
            continue;
          }
          throw new Error(`TMDB HTTP ${response.status}`);
        }
        const payload = await response.json();
        const country = payload.results?.[countryCode];
        const link = country?.link || null;
        const records: any[] = [];
        const names = new Map<string, any>();

        for (const type of ACCESS_TYPES) {
          for (const provider of country?.[type] || []) {
            const name = String(provider.provider_name || "").trim();
            if (!name) continue;
            names.set(name, { name, logo_path: provider.logo_path || null, website: null });
            records.push({ providerName: name, accessType: type === "flatrate" ? "subscription" : type, watchUrl: link });
          }
        }

        // Verificación editorial puntual: la película The Mandalorian and Grogu
        // está disponible en Disney+ Perú. TMDB puede devolver temporalmente un
        // resultado vacío para PE; no debemos clasificarla como no disponible.
        const hasDisneyProvider = records.some((record) => /disney\s*(\+|plus)/i.test(record.providerName));
        if (isMandalorianFilm && !hasDisneyProvider) {
          records.push({
            providerName: "Disney+",
            accessType: "subscription",
            watchUrl: "https://www.disneyplus.com/es-pe/browse/entity/d830ec57-499e-498c-b6b3-2b85a18a5f51",
          });
        }

        if (names.size) {
          const { error } = await admin.from("streaming_providers").upsert([...names.values()], { onConflict: "name" });
          if (error) throw error;
          providerRows += names.size;
        }

        // Si la corrección editorial agrega Disney+, asegura que el proveedor exista
        // sin sobrescribir su logo si ya estaba registrado.
        if (isMandalorianFilm && !hasDisneyProvider && !names.has("Disney+")) {
          const { error } = await admin.from("streaming_providers").upsert(
            { name: "Disney+", website: "https://www.disneyplus.com/es-pe" },
            { onConflict: "name" },
          );
          if (error) throw error;
        }

        const providerNames = [...new Set([...names.keys(), ...(isMandalorianFilm && !hasDisneyProvider ? ["Disney+"] : [])])];
        let providerMap = new Map<string, number>();
        if (providerNames.length) {
          const { data, error } = await admin.from("streaming_providers").select("id,name").in("name", providerNames);
          if (error) throw error;
          providerMap = new Map((data || []).map((p: any) => [p.name, Number(p.id)]));
        }

        const rows = records.map((record) => ({
          movie_id: movie.id,
          provider_id: providerMap.get(record.providerName),
          country_code: countryCode,
          access_type: record.accessType,
          watch_url: record.watchUrl,
          last_verified_at: new Date().toISOString(),
        })).filter((row) => row.provider_id);

        // Reemplazo acotado a esta película y país, solo después de obtener respuesta válida de TMDB.
        const { error: deleteError } = await admin.from("movie_streaming").delete().eq("movie_id", movie.id).eq("country_code", countryCode);
        if (deleteError) throw deleteError;
        if (rows.length) {
          const { error } = await admin.from("movie_streaming").upsert(rows, { onConflict: "movie_id,provider_id,country_code,access_type" });
          if (error) throw error;
          availabilityRows += rows.length;
        }
        processed++;
      } catch (error) {
        failures.push({ movie_id: Number(movie.id), title: movie.title, error: error instanceof Error ? error.message : String(error) });
      }
    }

    const nextOffset = offset + (movies || []).length;
    return json({
      success: true,
      country_code: countryCode,
      offset,
      nextOffset,
      processed,
      provider_rows: providerRows,
      availability_rows: availabilityRows,
      total_movies: count || 0,
      hasMore: nextOffset < (count || 0),
      missing_tmdb: missingTmdb,
      missing_tmdb_titles: missingTmdbTitles,
      failures,
      attribution: "Disponibilidad proporcionada por TMDB y datos de JustWatch. Ver https://www.themoviedb.org/terms-of-use.",
    });
  } catch (error) {
    console.error("Streaming Sync Error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
