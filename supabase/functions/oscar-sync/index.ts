
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const API = "https://api.oscarbase.com";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

// Limita la frecuencia de solicitudes a OscarBase dentro de esta ejecución.
const MIN_REQUEST_INTERVAL_MS = 1_200;
let lastOscarBaseRequestAt = 0;

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function retryDelayMs(response: Response, attempt: number) {
  const retryAfter = response.headers.get("Retry-After");

  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateMs = Date.parse(retryAfter);
    const headerDelay = Number.isFinite(seconds)
      ? seconds * 1_000
      : Number.isFinite(dateMs)
        ? dateMs - Date.now()
        : 0;

    if (headerDelay > 0) {
      return Math.min(headerDelay, 30_000);
    }
  }

  // Espera progresiva: 2 s, 4 s, 8 s y como máximo 15 s.
  return Math.min(2_000 * (2 ** attempt), 15_000);
}

class OscarBaseRateLimitError extends Error {
  retryAfterMs: number;
  path: string;

  constructor(path: string, retryAfterMs: number) {
    super(`OscarBase ${path}: HTTP 429`);
    this.name = "OscarBaseRateLimitError";
    this.retryAfterMs = retryAfterMs;
    this.path = path;
  }
}

function getRetryAfterMs(response: Response) {
  const retryAfter = response.headers.get("Retry-After");
  if (!retryAfter) return 60_000;

  const seconds = Number(retryAfter);
  const dateMs = Date.parse(retryAfter);
  const delay = Number.isFinite(seconds)
    ? seconds * 1_000
    : Number.isFinite(dateMs)
      ? dateMs - Date.now()
      : 60_000;

  // No mantener la pestaña esperando más de cinco minutos.
  return Math.max(5_000, Math.min(delay > 0 ? delay : 60_000, 300_000));
}

async function apiGet(
  path: string,
  params: Record<string, string> = {},
) {
  const url = new URL(`${API}${path}`);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const maxAttempts = 4;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const elapsed = Date.now() - lastOscarBaseRequestAt;

    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await sleep(MIN_REQUEST_INTERVAL_MS - elapsed);
    }

    lastOscarBaseRequestAt = Date.now();
    const response = await fetch(url);

    if (response.ok) {
      return await response.json();
    }

    // Un 429 no se reintenta dentro de Edge Function: se devuelve al
    // navegador para pausar sin consumir tiempo de ejecución ni repetir
    // llamadas mientras OscarBase mantiene el límite activo.
    if (response.status === 429) {
      throw new OscarBaseRateLimitError(path, getRetryAfterMs(response));
    }

    const retryable =
      response.status === 500 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504;

    if (!retryable || attempt === maxAttempts - 1) {
      const retryAfter = response.headers.get("Retry-After");
      throw new Error(
        `OscarBase ${path}: HTTP ${response.status}` +
        (retryAfter ? ` (Retry-After: ${retryAfter})` : ""),
      );
    }

    const delay = retryDelayMs(response, attempt);
    console.warn(
      `OscarBase ${path}: HTTP ${response.status}. ` +
      `Reintento ${attempt + 1}/${maxAttempts - 1} en ${delay} ms.`,
    );
    await sleep(delay);
  }

  throw new Error(`OscarBase ${path}: se agotaron los reintentos.`);
}

function imagePath(value: string | null) {
  if (!value) return null;

  try {
    const url = new URL(value);
    const marker = "/t/p/";
    const index = url.pathname.indexOf(marker);

    if (index >= 0) {
      const rest = url.pathname.slice(
        index + marker.length,
      );

      const slash = rest.indexOf("/");

      return slash >= 0 ? rest.slice(slash) : null;
    }

    return value;
  } catch {
    return value;
  }
}

function awardYear(ceremony: any) {
  const years = String(
    ceremony.movies_eligible || "",
  ).match(/\b(?:19|20)\d{2}\b/g);

  if (years?.length) {
    return Number(years[years.length - 1]);
  }

  return Number(ceremony.ceremony_year) - 1;
}

function ceremonyNumber(title: string | null) {
  const match = String(title || "").match(/\b(\d+)(?:st|nd|rd|th)/i);

  return match ? Number(match[1]) : null;
}

function normalizeDate(value: string | null) {
  if (!value) return null;

  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return json({ error: "Método no permitido." }, 405);
  }

  try {
    // 1. Validar usuario o ejecución programada protegida por secreto.
    const authorization = req.headers.get("Authorization");
    const cronHeader = req.headers.get("x-cron-secret");
    const suppliedCronSecret = (cronHeader || "").trim();
    const expectedCronSecret = (Deno.env.get("CRON_SECRET") || "").trim();
    const isCron = cronHeader !== null;

    // Diagnóstico temporal: registra huellas SHA-256 truncadas, nunca los secretos.
    const fingerprint = async (value: string) => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 16);
    };
    if (isCron) {
      console.log(
        `[CRON DIAG] received_len=${suppliedCronSecret.length} received_sha256=${await fingerprint(suppliedCronSecret)} expected_len=${expectedCronSecret.length} expected_sha256=${await fingerprint(expectedCronSecret)}`,
      );
    }

    // Si GitHub envía el encabezado de cron, nunca debe caer en la
    // autenticación de usuario: se valida exclusivamente contra CRON_SECRET.
    if (isCron && !expectedCronSecret) {
      return json({ error: "CRON_SECRET no está configurado en Supabase." }, 500);
    }
    if (isCron && (!suppliedCronSecret || suppliedCronSecret !== expectedCronSecret)) {
      return json({ error: "Secreto cron inválido. Comprueba que GitHub SUPABASE_CRON_SECRET y Supabase CRON_SECRET tengan exactamente el mismo valor." }, 403);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!isCron) {
      if (!authorization?.startsWith("Bearer ")) {
        return json({ error: "Debes iniciar sesión." }, 401);
      }
      const authClient = createClient(
        supabaseUrl,
        anonKey,
        {
          global: { headers: { Authorization: authorization } },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      const { data: userData, error: authError } = await authClient.auth.getUser();
      if (authError || !userData.user) return json({ error: "Sesión no válida." }, 401);
    }

    const admin = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    // 2. Parámetros de sincronización
    const body = await req.json().catch(() => ({}));

    const startPage = Math.max(
      1,
      Math.floor(Number(body.startPage) || 1),
    );

    // Mantener cada invocación corta para evitar que Edge Runtime
    // corte el proceso antes de guardar las páginas históricas.
    const pages = Math.min(
      2,
      Math.max(1, Math.floor(Number(body.pages) || 1)),
    );

    // 3. Obtener ceremonias y categorías solo al iniciar la sincronización.
    // Las páginas siguientes reutilizan las ediciones ya registradas y
    // obtienen las categorías directamente de las nominaciones.
    let ceremonies: any[] = [];
    let sourceCategories: any[] = [];

    if (startPage === 1) {
      const ceremonyResponse = await apiGet("/api/ceremonies");
      ceremonies = ceremonyResponse.data || [];

      const categoryResponse = await apiGet("/api/categories");
      sourceCategories = categoryResponse.data || [];
    }

    // 4. Registrar ediciones
    const today = new Date().toISOString().slice(0, 10);

    const editionRows = ceremonies
      .filter((c: any) => Number(c.ceremony_year) > 0)
      .map((c: any) => {
        const date = normalizeDate(c.date);

        return {
          year: Number(c.ceremony_year),
          award_year: awardYear(c),
          ceremony_number: ceremonyNumber(c.show_title),
          ceremony_date: date,
          oscarbase_ceremony_id: c.id,
          status: date && date < today
            ? "completed"
            : "upcoming",
        };
      });

    if (editionRows.length) {
      const { error } = await admin
        .from("oscar_editions")
        .upsert(editionRows, {
          onConflict: "year",
        });

      if (error) throw error;
    }

    // 5. Procesar páginas de nominaciones
    let totalImported = 0;
    let totalCredits = 0;
    let totalSkipped = 0;
    let lastTotalPages = 0;
    let completedPages = 0;
    let lastPageCount = 0;

    for (
      let page = startPage;
      page < startPage + pages;
      page++
    ) {
      const response = await apiGet(
        "/api/nominations",
        {
          page: String(page),
          limit: "100",
        },
      );

      const nominations = response.data || [];
      lastPageCount = nominations.length;
      const pagination = response.pagination || {};

      lastTotalPages = Number(
        pagination.totalPages ||
        pagination.total_pages ||
        pagination.last_page ||
        (Number(pagination.total) > 0 ? Math.ceil(Number(pagination.total) / 100) : 0)
      );

      if (!nominations.length) break;

      // 6. Obtener películas relacionadas
      const movieIds = [
        ...new Set(
          nominations
            .map((n: any) => Number(n.movie_id))
            .filter((id: number) => id > 0),
        ),
      ];

      // Consultar primero qué películas ya están importadas. Así evitamos
      // volver a pedir a OscarBase fichas que ya existen en nuestra BD.
      const { data: knownMovies, error: knownMoviesError } = movieIds.length
        ? await admin
            .from("movies")
            .select("oscarbase_movie_id")
            .in("oscarbase_movie_id", movieIds)
        : { data: [], error: null };

      if (knownMoviesError) throw knownMoviesError;

      const knownMovieIds = new Set(
        (knownMovies || []).map((m: any) => Number(m.oscarbase_movie_id)),
      );
      const missingMovieIds = movieIds.filter((id: number) => !knownMovieIds.has(id));

      const movieResponse = missingMovieIds.length
        ? await apiGet("/api/movies", {
            ids: missingMovieIds.join(","),
          })
        : { data: [] };

      const sourceMovies = movieResponse.data || [];

      // Mantener todos los IDs de la página para recuperar también las
      // películas que ya estaban guardadas antes de esta sincronización.
      const sourceMovieIds = movieIds;

      const tmdbIds = sourceMovies
        .map((m: any) => Number(m.tmdb_id))
        .filter((id: number) => id > 0);

      const [existingSource, existingTmdb] =
        await Promise.all([
          sourceMovieIds.length
            ? admin
                .from("movies")
                .select("id,tmdb_id,oscarbase_movie_id")
                .in("oscarbase_movie_id", sourceMovieIds)
            : Promise.resolve({ data: [] }),

          tmdbIds.length
            ? admin
                .from("movies")
                .select("id,tmdb_id,oscarbase_movie_id")
                .in("tmdb_id", tmdbIds)
            : Promise.resolve({ data: [] }),
        ]);

      if (existingSource.error) throw existingSource.error;
      if (existingTmdb.error) throw existingTmdb.error;

      const bySource = new Map(
        (existingSource.data || []).map((m: any) => [
          Number(m.oscarbase_movie_id),
          m,
        ]),
      );

      const byTmdb = new Map(
        (existingTmdb.data || []).map((m: any) => [
          Number(m.tmdb_id),
          m,
        ]),
      );

      
      const updates: any[] = [];
      const insertsWithTmdb: any[] = [];
      const insertsWithoutTmdb: any[] = [];

      const processedSourceIds = new Set<number>();
      const pendingTmdbIds = new Set<number>();

      for (const movie of sourceMovies) {
        const sourceId = Number(movie.id);
        const tmdbId = Number(movie.tmdb_id) || null;

        // Evitar procesar dos veces el mismo registro de OscarBase.
        if (!sourceId || processedSourceIds.has(sourceId)) {
          continue;
        }

        processedSourceIds.add(sourceId);

        const existingSource = bySource.get(sourceId);

        if (existingSource) {
          continue;
        }

        const existingTmdb = tmdbId
          ? byTmdb.get(tmdbId)
          : null;

        // Si TMDB ya existe y todavía no tiene ID de OscarBase,
        // podemos asociarlo directamente.
        if (existingTmdb && !existingTmdb.oscarbase_movie_id) {
          updates.push({
            id: existingTmdb.id,
            oscarbase_movie_id: sourceId,
          });

          continue;
        }

        const record = {
          oscarbase_movie_id: sourceId,
          tmdb_id: tmdbId,
          title: movie.title,
          original_title: movie.title,
          overview: movie.overview || null,
          poster_path: imagePath(movie.poster_path),
          backdrop_path: imagePath(movie.backdrop_path),
          release_date: normalizeDate(movie.release_date),
          runtime: movie.runtime || null,
        };

        // Si otro registro ya utiliza ese TMDB ID, conservamos
        // la película de OscarBase con su propio registro,
        // pero sin repetir el TMDB ID único.
        const tmdbAlreadyUsed =
          tmdbId !== null &&
          (Boolean(existingTmdb) || pendingTmdbIds.has(tmdbId));

        if (tmdbAlreadyUsed) {
          insertsWithoutTmdb.push({
            ...record,
            tmdb_id: null,
          });

          console.warn(
            `TMDB duplicado ${tmdbId} en OscarBase. Película ${sourceId} guardada sin TMDB ID.`
          );
        } else {
          insertsWithTmdb.push(record);

          if (tmdbId) {
            pendingTmdbIds.add(tmdbId);
          }
        }
      

      }
      
      if (updates.length) {
        const { error } = await admin
          .from("movies")
          .upsert(updates, { onConflict: "id" });

        if (error) throw error;
      }

      if (insertsWithTmdb.length) {
        const { error } = await admin
          .from("movies")
          .upsert(insertsWithTmdb, {
            onConflict: "tmdb_id",
          });

        if (error) throw error;
      }

      if (insertsWithoutTmdb.length) {
        const { error } = await admin
          .from("movies")
          .upsert(insertsWithoutTmdb, {
            onConflict: "oscarbase_movie_id",
          });

        if (error) throw error;
      }

      // 8. Recuperar IDs internos de las películas
      const { data: dbMovies, error: dbMovieError } =
        await admin
          .from("movies")
          .select("id,oscarbase_movie_id")
          .in("oscarbase_movie_id", sourceMovieIds);

      if (dbMovieError) throw dbMovieError;

      const movieMap = new Map(
        (dbMovies || []).map((m: any) => [
          Number(m.oscarbase_movie_id),
          Number(m.id),
        ]),
      );

      // 9. Crear categorías utilizadas en esta página
      const categoryMap = new Map<number, any>();

      for (const category of sourceCategories) {
        categoryMap.set(Number(category.id), category);
      }

      for (const nomination of nominations) {
        const id = Number(nomination.category_id);

        if (!categoryMap.has(id)) {
          categoryMap.set(id, {
            id,
            category_name: nomination.category,
            category_group: null,
            definition: null,
            era: null,
          });
        }
      }

      const categoryRows = [...categoryMap.values()]
        .filter((c: any) => c.id > 0 && c.category_name)
        .map((c: any) => ({
          oscarbase_category_id: Number(c.id),
          name: c.category_name,
          description: c.definition || null,
          category_group: c.category_group || null,
          historical_era: c.era || null,
        }));

      if (categoryRows.length) {
        const { error } = await admin
          .from("oscar_categories")
          .upsert(categoryRows, {
            onConflict: "name",
          });

        if (error) throw error;
      }

      const categoryIds = categoryRows.map(
        (c: any) => c.oscarbase_category_id,
      );

      const { data: dbCategories, error: dbCategoryError } =
        await admin
          .from("oscar_categories")
          .select("id,oscarbase_category_id")
          .in("oscarbase_category_id", categoryIds);

      if (dbCategoryError) throw dbCategoryError;

      const dbCategoryMap = new Map(
        (dbCategories || []).map((c: any) => [
          Number(c.oscarbase_category_id),
          Number(c.id),
        ]),
      );

      // 10. Recuperar ediciones
      const editionYears = [
        ...new Set(
          nominations.map((n: any) =>
            Number(n.ceremony_year),
          ),
        ),
      ];

      const { data: dbEditions, error: dbEditionError } =
        await admin
          .from("oscar_editions")
          .select("id,year")
          .in("year", editionYears);

      if (dbEditionError) throw dbEditionError;

      const editionMap = new Map(
        (dbEditions || []).map((e: any) => [
          Number(e.year),
          Number(e.id),
        ]),
      );

      // 11. Agrupar nominaciones por película y categoría
      const grouped = new Map<string, any>();

      for (const n of nominations) {
        const movieId = movieMap.get(Number(n.movie_id));
        const categoryId = dbCategoryMap.get(
          Number(n.category_id),
        );
        const editionId = editionMap.get(
          Number(n.ceremony_year),
        );

        if (!movieId || !categoryId || !editionId) {
          totalSkipped++;
          continue;
        }

        const key = `${editionId}:${movieId}:${categoryId}`;

        if (!grouped.has(key)) {
          grouped.set(key, {
            edition_id: editionId,
            movie_id: movieId,
            category_id: categoryId,
            is_winner: false,
            nomination_status: "official",
          });
        }

        if (n.winner) {
          grouped.get(key).is_winner = true;
        }
      }

      const nominationRows = [...grouped.values()];

      if (!nominationRows.length) {
        completedPages++;
        continue;
      }

      // 12. Guardar nominaciones
      const { data: savedNominations, error: nominationError } =
        await admin
          .from("movie_nominations")
          .upsert(nominationRows, {
            onConflict: "edition_id,movie_id,category_id",
          })
          .select("id,edition_id,movie_id,category_id");

      if (nominationError) throw nominationError;

      const nominationMap = new Map(
        (savedNominations || []).map((n: any) => [
          `${n.edition_id}:${n.movie_id}:${n.category_id}`,
          Number(n.id),
        ]),
      );

      // 13. Guardar personas nominadas
      const credits = [];

      for (const n of nominations) {
        const movieId = movieMap.get(Number(n.movie_id));
        const categoryId = dbCategoryMap.get(
          Number(n.category_id),
        );
        const editionId = editionMap.get(
          Number(n.ceremony_year),
        );

        if (!movieId || !categoryId || !editionId) continue;

        const key = `${editionId}:${movieId}:${categoryId}`;
        const nominationId = nominationMap.get(key);

        if (!nominationId || !n.nominee) continue;

        credits.push({
          movie_nomination_id: nominationId,
          source_nomination_id: Number(n.id),
          source_nominee_id: n.nominee_id
            ? Number(n.nominee_id)
            : null,
          nominee_name: n.nominee,
          is_winner: Boolean(n.winner),
          is_song: Boolean(n.is_song),
          song_title: n.song_title || null,
          source: "oscarbase",
        });
      }

      if (credits.length) {
        const { error } = await admin
          .from("oscar_nomination_credits")
          .upsert(credits, {
            onConflict: "source_nomination_id",
          });

        if (error) throw error;
      }

      totalImported += nominationRows.length;
      totalCredits += credits.length;
      completedPages++;
    }

    return json({
      success: true,
      message: "Sincronización completada.",
      start_page: startPage,
      completed_pages: completedPages,
      next_page: startPage + completedPages,
      current_page: startPage + completedPages - 1,
      total_pages: lastTotalPages,
      has_more: lastTotalPages > 0
        ? (startPage + completedPages - 1) < lastTotalPages
        : lastPageCount === 100,
      nominations_processed: totalImported,
      nominee_credits_processed: totalCredits,
      skipped: totalSkipped,
    });

  } catch (error) {
    if (error instanceof OscarBaseRateLimitError) {
      console.warn(
        `OscarBase ${error.path}: HTTP 429. ` +
        `Sincronización pausada; se retomará desde la página solicitada. ` +
        `Espera ${error.retryAfterMs} ms.`,
      );

      // HTTP 200 para que supabase.functions.invoke pueda leer el estado
      // de pausa y el frontend programe la continuación sin tratarlo como
      // un error genérico de transporte.
      return json({
        success: true,
        paused: true,
        rate_limited: true,
        next_page: startPage,
        retry_after_ms: error.retryAfterMs,
        message: `OscarBase está limitando temporalmente las consultas. Se continuará desde la página ${startPage}.`,
      });
    }

    console.error("Oscar Sync Error:", error);

    return json({
      success: false,
      error: error instanceof Error
        ? error.message
        : String(error),
    }, 500);
  }
});
