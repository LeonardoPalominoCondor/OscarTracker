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
const normalize = (value: string) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function searchMovie(title: string, token: string, eligibleYear: number) {
  const url = new URL(`${TMDB_API}/search/movie`);
  url.searchParams.set("query", title);
  url.searchParams.set("language", "en-US");
  url.searchParams.set("include_adult", "false");

  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (response.status === 429 && attempt < 2) {
      const retrySeconds = Number(response.headers.get("Retry-After")) || (attempt + 1) * 2;
      await pause(Math.min(12000, Math.max(1500, retrySeconds * 1000)));
      continue;
    }
    if (!response.ok) throw new Error(`TMDB HTTP ${response.status}`);
    const payload = await response.json();
    const exact = (payload.results || []).filter((candidate: any) =>
      normalize(candidate.title) === normalize(title) || normalize(candidate.original_title) === normalize(title)
    );
    if (!exact.length) return null;
    // Prioriza el año de elegibilidad de la edición seleccionada, luego popularidad.
    exact.sort((a: any, b: any) => {
      const aYear = String(a.release_date || "").slice(0, 4) === String(eligibleYear) ? 1 : 0;
      const bYear = String(b.release_date || "").slice(0, 4) === String(eligibleYear) ? 1 : 0;
      return bYear - aYear || Number(b.popularity || 0) - Number(a.popularity || 0);
    });
    return exact[0];
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    const cronHeader = req.headers.get("x-cron-secret");
    const expectedCronSecret = (Deno.env.get("CRON_SECRET") || "").trim();
    const isCron = cronHeader !== null;
    if (isCron && !expectedCronSecret) return json({ error: "CRON_SECRET no está configurado en Supabase." }, 500);
    if (isCron && (cronHeader || "").trim() !== expectedCronSecret) return json({ error: "Secreto cron inválido." }, 403);
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const tmdbToken = Deno.env.get("TMDB_ACCESS_TOKEN");
    if (!url || !anon || !service || !tmdbToken) return json({ error: "Faltan variables de entorno de Supabase o TMDB_ACCESS_TOKEN." }, 500);

    if (!isCron) {
      if (!authorization?.startsWith("Bearer ")) return json({ error: "Debes iniciar sesión." }, 401);
      const auth = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: authData, error: authError } = await auth.auth.getUser();
      if (authError || !authData.user) return json({ error: "Sesión no válida." }, 401);
    }
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    const body = await req.json().catch(() => ({}));
    const editionYear = Math.max(1900, Math.min(2100, Number(body.editionYear) || 2027));
    const afterId = Math.max(0, Math.floor(Number(body.afterId) || 0));
    const limit = Math.min(8, Math.max(1, Math.floor(Number(body.limit) || 6)));

    const { data: edition, error: editionError } = await admin.from("oscar_editions")
      .select("id,year,award_year").eq("year", editionYear).maybeSingle();
    if (editionError) throw editionError;
    if (!edition) return json({ error: `No existe la edición Oscar ${editionYear}.` }, 404);

    const { data: nominationRows, error: nominationError } = await admin.from("movie_nominations")
      .select("movie_id").eq("edition_id", edition.id);
    if (nominationError) throw nominationError;
    const movieIds = [...new Set((nominationRows || []).map((row: any) => Number(row.movie_id)).filter(Boolean))];
    if (!movieIds.length) return json({ success: true, processed: 0, matched: 0, hasMore: false, totalPending: 0, pendingTitles: [] });

    const pendingQuery = admin.from("movies").select("id,title,tmdb_id", { count: "exact" })
      .in("id", movieIds).is("tmdb_id", null).gt("id", afterId).order("id", { ascending: true }).limit(limit);
    const { data: pending, error: pendingError } = await pendingQuery;
    if (pendingError) throw pendingError;

    const { count: totalPending, error: countError } = await admin.from("movies")
      .select("id", { count: "exact", head: true }).in("id", movieIds).is("tmdb_id", null);
    if (countError) throw countError;

    let matched = 0;
    const unmatchedTitles: string[] = [];
    const conflicts: string[] = [];
    for (let index = 0; index < (pending || []).length; index++) {
      const movie: any = pending![index];
      if (index > 0) await pause(350);
      try {
        const candidate = await searchMovie(movie.title, tmdbToken, Number(edition.award_year) || editionYear - 1);
        if (!candidate?.id) {
          unmatchedTitles.push(movie.title);
          continue;
        }
        const { data: duplicate, error: duplicateError } = await admin.from("movies")
          .select("id,title").eq("tmdb_id", candidate.id).neq("id", movie.id).maybeSingle();
        if (duplicateError) throw duplicateError;
        if (duplicate) {
          conflicts.push(`${movie.title} (TMDB ${candidate.id} ya asociado a ${duplicate.title})`);
          continue;
        }
        const update = {
          tmdb_id: candidate.id,
          original_title: candidate.original_title || movie.title,
          overview: candidate.overview || null,
          poster_path: candidate.poster_path || null,
          backdrop_path: candidate.backdrop_path || null,
          release_date: /^\d{4}-\d{2}-\d{2}$/.test(candidate.release_date || "") ? candidate.release_date : null,
          tmdb_rating: Number(candidate.vote_average) || null,
        };
        const { error: updateError } = await admin.from("movies").update(update).eq("id", movie.id);
        if (updateError) throw updateError;
        matched++;
      } catch (error) {
        unmatchedTitles.push(`${movie.title} (${error instanceof Error ? error.message : String(error)})`);
      }
    }

    const nextAfterId = (pending || []).length ? Number(pending![pending!.length - 1].id) : afterId;
    const { count: remainingAfterCursor, error: remainingError } = await admin.from("movies")
      .select("id", { count: "exact", head: true }).in("id", movieIds).is("tmdb_id", null).gt("id", nextAfterId);
    if (remainingError) throw remainingError;

    return json({
      success: true,
      edition_year: editionYear,
      processed: (pending || []).length,
      matched,
      nextAfterId,
      hasMore: Number(remainingAfterCursor || 0) > 0,
      totalPending: Number(totalPending || 0),
      remainingAfterCursor: Number(remainingAfterCursor || 0),
      unmatched_titles: unmatchedTitles,
      conflicts,
    });
  } catch (error) {
    console.error("Shortlist Metadata Sync Error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
