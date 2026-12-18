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
const ACADEMY_NEWS = ["https://www.oscars.org/news", "https://press.oscars.org/news"];
const normalize = (value: string) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const chunks = async <T, R>(items: T[], size: number, fn: (item: T) => Promise<R>) => {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CATEGORY_NAMES = [
  "Animated Short Film", "Casting", "Cinematography", "Documentary Feature Film",
  "Documentary Short Film", "International Feature Film", "Live Action Short Film",
  "Makeup and Hairstyling", "Music (Original Score)", "Music (Original Song)", "Sound", "Visual Effects",
];
const CATEGORY_BY_KEY = new Map(CATEGORY_NAMES.map((name) => [normalize(name), name]));

function htmlDecode(value: string) {
  return value
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&rsquo;/gi, "’").replace(/&lsquo;/gi, "‘")
    .replace(/&rdquo;/gi, "”").replace(/&ldquo;/gi, "“").replace(/&ndash;/gi, "–").replace(/&mdash;/gi, "—")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)));
}
function stripTags(html: string) {
  return html.replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(?:p|li|h[1-6]|div|section|article|br|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
    .split(/\r?\n/).map((line) => htmlDecode(line).replace(/\s+/g, " ").trim()).filter(Boolean);
}
function ordinal(value: number) {
  const mod100 = value % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[value % 10] || "th";
  return `${value}${suffix}`;
}
function extractArticleLinks(html: string, ceremony: number, baseUrl: string) {
  const links: { url: string; label: string }[] = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const url = match[1].trim();
    const label = stripTags(match[2]).join(" ");
    const haystack = normalize(`${label} ${url}`);
    if (haystack.includes("shortlists") && haystack.includes(normalize(ordinal(ceremony)))) {
      try { links.push({ url: new URL(url, baseUrl).toString(), label }); } catch { /* ignore malformed links */ }
    }
  }
  return links;
}
async function findOfficialShortlistArticle(editionYear: number) {
  const ceremony = editionYear - 1928;
  if (ceremony < 1) throw new Error(`Año de ceremonia inválido: ${editionYear}.`);
  const failures: string[] = [];
  for (const newsUrl of ACADEMY_NEWS) {
    try {
      const response = await fetch(newsUrl, { headers: { "User-Agent": "OscarTracker/1.0 (official shortlist importer)", "Accept": "text/html" } });
      if (!response.ok) { failures.push(`${newsUrl}: HTTP ${response.status}`); continue; }
      const links = extractArticleLinks(await response.text(), ceremony, newsUrl);
      for (const link of links) {
        const articleResponse = await fetch(link.url, { headers: { "User-Agent": "OscarTracker/1.0", "Accept": "text/html" } });
        if (!articleResponse.ok) continue;
        const html = await articleResponse.text();
        const text = normalize(stripTags(html).join(" "));
        const ceremonyKey = normalize(`${ordinal(ceremony)} Oscars`);
        if (text.includes(ceremonyKey) && text.includes("shortlists") && text.includes("academy awards")) {
          return { url: link.url, html, title: link.label || `${ordinal(ceremony)} Oscars shortlists` };
        }
      }
    } catch (error) {
      failures.push(`${newsUrl}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // Fallback verificable para la edición que ya fue publicada al preparar esta versión.
  if (editionYear === 2027) {
    const url = "https://press.oscars.org/news/99th-oscarsr-shortlists-12-award-categories-announced";
    const response = await fetch(url, { headers: { "User-Agent": "OscarTracker/1.0", "Accept": "text/html" } });
    if (response.ok) {
      const html = await response.text();
      const text = normalize(stripTags(html).join(" "));
      if (text.includes("99th oscars") && text.includes("shortlists")) return { url, html, title: "99th Oscars shortlists" };
    }
  }
  return { url: null, html: null, title: null, diagnostic: failures.join(" | ") || "La Academia aún no ha publicado la shortlist de esta edición." };
}
function parseOfficialShortlists(html: string) {
  const lines = stripTags(html);
  const shortlists: Record<string, string[]> = {};
  let activeCategory: string | null = null;
  for (const line of lines) {
    const category = CATEGORY_BY_KEY.get(normalize(line));
    if (category) {
      activeCategory = category;
      shortlists[category] ||= [];
      continue;
    }
    if (!activeCategory || !/[“”"]/.test(line)) continue;
    const quoted = [...line.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1].trim()).filter(Boolean);
    if (!quoted.length) continue;
    // En Original Song la Academia publica "canción" from "película".
    // El catálogo registra la película en la categoría; no crea películas llamadas como canciones.
    const title = activeCategory === "Music (Original Song)" ? quoted[1] : quoted[0];
    if (!title) continue;
    const cleaned = title.replace(/^['“”\s]+|['“”\s]+$/g, "").trim();
    if (cleaned && !shortlists[activeCategory].some((item) => normalize(item) === normalize(cleaned))) shortlists[activeCategory].push(cleaned);
  }
  const parsedCategories = Object.keys(shortlists).filter((key) => shortlists[key].length >= 10);
  if (parsedCategories.length !== CATEGORY_NAMES.length) {
    const detail = CATEGORY_NAMES.map((name) => `${name}: ${shortlists[name]?.length || 0}`).join("; ");
    throw new Error(`La publicación oficial no se pudo interpretar con seguridad. Categorías detectadas: ${parsedCategories.length}/12. ${detail}`);
  }
  return shortlists;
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
    const tmdbToken = Deno.env.get("TMDB_ACCESS_TOKEN") || null;
    if (!url || !anon || !service) return json({ error: "Faltan variables de entorno de Supabase." }, 500);
    if (!isCron) {
      if (!authorization?.startsWith("Bearer ")) return json({ error: "Debes iniciar sesión." }, 401);
      const auth = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: authData, error: authError } = await auth.auth.getUser();
      if (authError || !authData.user) return json({ error: "Sesión no válida." }, 401);
    }
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const editionYear = Math.max(1900, Math.min(2100, Number(body.editionYear) || new Date().getUTCFullYear() + 1));

    const article = await findOfficialShortlistArticle(editionYear);
    if (!article.html || !article.url) {
      return json({ success: true, published: false, edition_year: editionYear, message: `La Academia todavía no ha publicado las preselecciones oficiales de la edición ${editionYear}.`, diagnostic: article.diagnostic || null });
    }
    const shortlists = parseOfficialShortlists(article.html);
    const categoryNames = Object.keys(shortlists);
    const uniqueTitles = [...new Set(Object.values(shortlists).flat())];

    let { data: edition, error: editionError } = await admin.from("oscar_editions").select("id,year").eq("year", editionYear).maybeSingle();
    if (editionError) throw editionError;
    if (!edition) {
      const { data, error } = await admin.from("oscar_editions").insert({ year: editionYear, award_year: editionYear - 1, status: "upcoming" }).select("id,year").single();
      if (error) throw error;
      edition = data;
    }

    const categoryRows = categoryNames.map((name) => ({ name, description: `Lista de preselección oficial de los ${ordinal(editionYear - 1928)} Premios de la Academia (${editionYear}), según la publicación oficial.` }));
    const { error: categoryUpsertError } = await admin.from("oscar_categories").upsert(categoryRows, { onConflict: "name" });
    if (categoryUpsertError) throw categoryUpsertError;
    const { data: dbCategories, error: categoryReadError } = await admin.from("oscar_categories").select("id,name").in("name", categoryNames);
    if (categoryReadError) throw categoryReadError;
    const categoryId = new Map((dbCategories || []).map((row: any) => [row.name, Number(row.id)]));

    const existingMovies: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("movies").select("id,title,tmdb_id").order("id", { ascending: true }).range(from, from + 999);
      if (error) throw error;
      existingMovies.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const existingByTitle = new Map(existingMovies.map((movie: any) => [normalize(movie.title), movie]));
    const movieIdByTitle = new Map<string, number>();
    const missing = uniqueTitles.filter((title) => !existingByTitle.has(normalize(title)));
    const tmdbFailures: string[] = [];
    const found = tmdbToken ? await chunks(missing, 4, async (title) => {
      try {
        const searchUrl = new URL(`${TMDB_API}/search/movie`);
        searchUrl.searchParams.set("query", title);
        searchUrl.searchParams.set("language", "en-US");
        searchUrl.searchParams.set("include_adult", "false");
        const response = await fetch(searchUrl, { headers: { Authorization: `Bearer ${tmdbToken}`, Accept: "application/json" } });
        if (response.status === 429) {
          tmdbFailures.push(`${title} (TMDB HTTP 429)`);
          return { title, candidate: null };
        }
        if (!response.ok) { tmdbFailures.push(`${title} (TMDB HTTP ${response.status})`); return { title, candidate: null }; }
        const payload = await response.json();
        const exact = (payload.results || []).filter((movie: any) => normalize(movie.title || movie.original_title || "") === normalize(title));
        const candidate = exact.find((movie: any) => String(movie.release_date || "").startsWith(String(editionYear - 1))) || exact[0] || null;
        return { title, candidate };
      } catch (error) {
        tmdbFailures.push(`${title} (${error instanceof Error ? error.message : String(error)})`);
        return { title, candidate: null };
      }
    }) : missing.map((title) => ({ title, candidate: null }));
    const candidateByTitle = new Map(found.map((item) => [item.title, item.candidate]));
    const usedTmdbIds = new Set<number>(existingMovies.map((movie: any) => Number(movie.tmdb_id)).filter((id: number) => id > 0));
    const movieRecords: any[] = [];
    for (const title of uniqueTitles) {
      const existing = existingByTitle.get(normalize(title));
      if (existing) { movieIdByTitle.set(title, Number(existing.id)); continue; }
      const candidate = candidateByTitle.get(title);
      const candidateTmdbId = Number(candidate?.id) || null;
      const safeTmdbId = candidateTmdbId && !usedTmdbIds.has(candidateTmdbId) ? candidateTmdbId : null;
      if (safeTmdbId) usedTmdbIds.add(safeTmdbId);
      movieRecords.push({
        title, original_title: candidate?.original_title || title, tmdb_id: safeTmdbId,
        overview: candidate?.overview || null, poster_path: candidate?.poster_path || null,
        backdrop_path: candidate?.backdrop_path || null,
        release_date: /^\d{4}-\d{2}-\d{2}$/.test(candidate?.release_date || "") ? candidate.release_date : null,
      });
    }
    const withTmdb = movieRecords.filter((movie) => movie.tmdb_id);
    const withoutTmdb = movieRecords.filter((movie) => !movie.tmdb_id);
    if (withTmdb.length) { const { error } = await admin.from("movies").upsert(withTmdb, { onConflict: "tmdb_id" }); if (error) throw error; }
    if (withoutTmdb.length) { const { error } = await admin.from("movies").insert(withoutTmdb); if (error) throw error; }

    const allMovies: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("movies").select("id,title,tmdb_id").order("id", { ascending: true }).range(from, from + 999);
      if (error) throw error;
      allMovies.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const moviesByNormalizedTitle = new Map(allMovies.map((movie: any) => [normalize(movie.title), movie]));
    for (const title of uniqueTitles) {
      const movie = moviesByNormalizedTitle.get(normalize(title));
      if (movie?.id) movieIdByTitle.set(title, Number(movie.id));
    }

    const wantedRows: any[] = [];
    for (const [category, titles] of Object.entries(shortlists)) {
      const catId = categoryId.get(category);
      if (!catId) continue;
      for (const title of titles) {
        const movieId = movieIdByTitle.get(title);
        if (movieId) wantedRows.push({ edition_id: edition.id, movie_id: movieId, category_id: catId, is_winner: false, nomination_status: "shortlist" });
      }
    }
    const { data: currentRows, error: currentError } = await admin.from("movie_nominations")
      .select("edition_id,movie_id,category_id,nomination_status").eq("edition_id", edition.id);
    if (currentError) throw currentError;
    const currentKeys = new Set((currentRows || []).map((row: any) => `${row.movie_id}:${row.category_id}`));
    const inserts = wantedRows.filter((row) => !currentKeys.has(`${row.movie_id}:${row.category_id}`));
    if (inserts.length) {
      const { error } = await admin.from("movie_nominations").upsert(inserts, { onConflict: "edition_id,movie_id,category_id", ignoreDuplicates: true });
      if (error) throw error;
    }
    const withoutTmdbTitles = uniqueTitles.filter((title) => !moviesByNormalizedTitle.get(normalize(title))?.tmdb_id);
    const unmatched = uniqueTitles.filter((title) => !movieIdByTitle.has(title));
    return json({
      success: true, published: true, edition_year: editionYear, ceremony_number: editionYear - 1928,
      source: article.url, categories: categoryNames.length, unique_titles: uniqueTitles.length,
      associations: wantedRows.length, imported: inserts.length, existing_preserved: wantedRows.length - inserts.length,
      unmatched: unmatched.length, unmatched_titles: unmatched, without_tmdb: withoutTmdbTitles.length,
      without_tmdb_titles: withoutTmdbTitles, tmdb_failures: tmdbFailures.length, tmdb_failure_titles: tmdbFailures,
      tmdb_lookup_enabled: Boolean(tmdbToken),
    });
  } catch (error) {
    console.error("Shortlist Sync Error:", error);
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
