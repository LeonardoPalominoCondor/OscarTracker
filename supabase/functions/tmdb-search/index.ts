const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json(
      { error: "Método no permitido" },
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    const { query } = await req.json();

    if (
      typeof query !== "string" ||
      query.trim().length < 2 ||
      query.trim().length > 100
    ) {
      return Response.json(
        { error: "Escribe un título válido." },
        { status: 400, headers: corsHeaders }
      );
    }

    const token = Deno.env.get("TMDB_ACCESS_TOKEN");

    if (!token) {
      throw new Error("TMDB_ACCESS_TOKEN no configurado.");
    }

    const tmdbUrl = new URL(
      "https://api.themoviedb.org/3/search/movie"
    );

    tmdbUrl.searchParams.set("query", query.trim());
    tmdbUrl.searchParams.set("include_adult", "false");
    tmdbUrl.searchParams.set("language", "es-PE");

    const response = await fetch(tmdbUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Error TMDB: ${response.status}`);
    }

    const data = await response.json();

    const results = data.results.map((movie: any) => ({
      tmdb_id: movie.id,
      title: movie.title,
      original_title: movie.original_title,
      overview: movie.overview,
      poster_path: movie.poster_path,
      backdrop_path: movie.backdrop_path,
      release_date: movie.release_date || null,
      tmdb_rating: movie.vote_average,
    }));

    return Response.json(
      {
        success: true,
        total_results: data.total_results,
        results,
      },
      { headers: corsHeaders }
    );

  } catch (error) {
    console.error("TMDB Search Error:", error);

    return Response.json(
      { error: "No se pudo consultar TMDB." },
      { status: 500, headers: corsHeaders }
    );
  }
});
