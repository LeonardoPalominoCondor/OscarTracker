# OscarTracker — automatización de preselecciones y metadatos

## Qué se incorporó

### 1. Metadatos TMDB dentro de GitHub Actions

El workflow semanal ahora ejecuta esta secuencia:

1. Sincroniza el historial, nominaciones y ganadores desde OscarBase.
2. Consulta la publicación oficial de preselecciones de la siguiente ceremonia.
3. Si la Academia ya publicó la lista, importa las 12 categorías y sus películas.
4. Ejecuta `shortlist-metadata-sync` por lotes para completar los identificadores TMDB y los datos básicos de cada película.
5. Actualiza la disponibilidad de streaming para Perú.

La identificación TMDB no detiene la importación de una película: si TMDB no encuentra una coincidencia o limita temporalmente las consultas, la película permanece en el catálogo y se informa como pendiente de revisión.

### 2. Importación desde la fuente oficial

`shortlist-sync` ya no depende de un arreglo de títulos fijo para 2027. Busca en las páginas de noticias oficiales de la Academy el comunicado de shortlists correspondiente al número de ceremonia solicitado y analiza las categorías y títulos publicados.

- Comprueba que el comunicado corresponde a la ceremonia solicitada.
- Valida que se hayan detectado las 12 categorías esperadas y al menos 10 títulos por categoría antes de escribir datos.
- En Original Song, relaciona la canción con la película indicada por la Academia; no crea una película con el nombre de la canción.
- Conserva las nominaciones finales ya existentes y registra las preselecciones con `nomination_status = shortlist`.
- Si la Academia todavía no publicó el comunicado, devuelve `published=false`, no crea una edición vacía y no reutiliza títulos de otra ceremonia.
- La edición objetivo del workflow se calcula como el año UTC actual + 1, porque las shortlists se publican durante el año anterior a la ceremonia.

Para la ceremonia 99 (2027), la fuente oficial es el comunicado del 15 de diciembre de 2026. La Academia anunció las shortlists en 12 categorías.

## Archivos principales modificados

- `.github/workflows/weekly-streaming-sync.yml`
- `supabase/functions/shortlist-sync/index.ts`
- `supabase/functions/shortlist-metadata-sync/index.ts`
- `supabase/config.jsonc`
- `src/App.jsx`

## Despliegue en PowerShell

Desde la carpeta raíz del proyecto:

```powershell
supabase functions deploy shortlist-sync --no-verify-jwt
supabase functions deploy shortlist-metadata-sync --no-verify-jwt
```

Después reemplaza el workflow en GitHub con el incluido en este paquete y sube los cambios a la rama predeterminada del repositorio. No necesitas crear secretos nuevos: se reutilizan `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_CRON_SECRET` en GitHub, y `CRON_SECRET`, `TMDB_ACCESS_TOKEN` y las variables habituales de Supabase en Edge Functions.

Ejecuta una vez **Actions → OscarTracker - Actualización semanal de premios y plataformas → Run workflow** para probarlo. Revisa los pasos de importación de shortlist y metadatos.

## Comportamiento esperado

- Si la shortlist ya existe: se importa o reconcilia de forma idempotente y se completan metadatos TMDB pendientes.
- Si aún no existe: el paso informa que la Academia no publicó la lista y el workflow continúa con la sincronización de plataformas.
- Si la fuente oficial cambia su estructura y no se pueden validar las 12 categorías: la importación falla sin guardar una lista parcial.
- Los títulos que TMDB no identifica quedan visibles en el catálogo y aparecen en el resumen como pendientes; no se asigna una ficha aproximada automáticamente.

## Nota de alcance

La automatización depende de que la Academia publique un comunicado de shortlists en su sitio oficial y de que la página mantenga una estructura reconocible. No importa listas especulativas ni listas de elegibilidad previas a la shortlist. La primera ejecución debe verificarse en GitHub Actions y en el catálogo Supabase del proyecto.
