
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

Deno.serve(async (req) => {
  // CORS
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
    // 1. Validar sesión
    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return json({ error: "Debes iniciar sesión." }, 401);
    }

    // 2. Obtener variables de entorno
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const tmdbToken = Deno.env.get("TMDB_ACCESS_TOKEN");

    if (!supabaseUrl || !anonKey || !serviceKey || !tmdbToken) {
      console.error("Faltan variables de entorno.");

      return json({
        error: "Configuración incompleta en Supabase Edge Functions.",
      }, 500);
    }

    // 3. Verificar identidad del usuario
    const authClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: userData,
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !userData.user) {
      console.error("Error de autenticación:", authError);

      return json({ error: "Sesión no válida." }, 401);
    }

    // 4. Validar TMDB ID
    const body = await req.json();
    const movieId = Number(body.tmdb_id);

    if (!Number.isSafeInteger(movieId) || movieId <= 0) {
      return json({ error: "TMDB ID inválido." }, 400);
    }

    // 5. Consultar detalles completos en TMDB
    const tmdbUrl = new URL(
      `https://api.themoviedb.org/3/movie/${movieId}`
    );

    tmdbUrl.searchParams.set("language", "es-PE");

    const tmdbResponse = await fetch(tmdbUrl, {
      headers: {
        Authorization: `Bearer ${tmdbToken}`,
        Accept: "application/json",
      },
    });

    if (!tmdbResponse.ok) {
      console.error("TMDB respondió:", tmdbResponse.status);

      return json({
        error: "No se encontraron los detalles de la película en TMDB.",
      }, 404);
    }

    const movie = await tmdbResponse.json();

    // 6. Preparar registro
    const record = {
      tmdb_id: movie.id,
      title: movie.title,
      original_title: movie.original_title,
      overview: movie.overview,
      poster_path: movie.poster_path,
      backdrop_path: movie.backdrop_path,
      release_date: movie.release_date || null,
      runtime: movie.runtime || null,
      tmdb_rating: movie.vote_average || null,
    };

    // 7. Guardar en Supabase usando permisos administrativos
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data,
      error: databaseError,
    } = await admin
      .from("movies")
      .upsert(record, {
        onConflict: "tmdb_id",
      })
      .select()
      .single();

    if (databaseError) {
      console.error("Error de base de datos:", databaseError);

      return json({
        error: "No se pudo guardar la película en la base de datos.",
        details: databaseError.message,
      }, 500);
    }

    // 8. Respuesta exitosa
    return json({
      success: true,
      message: "Película importada correctamente.",
      movie: data,
      user_id: userData.user.id,
    });

  } catch (error) {
    console.error("TMDB Import Error:", error);

    return json({
      error: "Ocurrió un error durante la importación.",
      details: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
