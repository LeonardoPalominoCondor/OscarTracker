# OscarTracker — automatización anual y actualización semanal

## Cambios de esta versión

- Filtro por tipo de nominación: preseleccionadas, nominadas oficialmente y ganadoras.
- Las películas con al menos una categoría ganada reciben un borde dorado animado y muestran las categorías ganadas. La marca se basa en `movie_nominations.is_winner`.
- La sincronización histórica de OscarBase ya actualiza `is_winner`; por eso el marco aparece cuando el resultado oficial llega a la base de datos.
- El contador usa `oscar_editions.ceremony_date` cuando existe una fecha futura oficial. Incluye las fechas oficiales conocidas de 2027 (14 de marzo) y 2028 (5 de marzo). Si todavía no se conoce la fecha de la próxima ceremonia, muestra una estimación (segundo domingo de marzo) claramente etiquetada como estimada.
- El catálogo se vuelve a consultar al abrir la pestaña y cada cinco minutos mientras está visible.
- El workflow semanal sincroniza primero ceremonias/nominaciones/ganadores y después la disponibilidad de plataformas en Perú para todas las películas que ya tengan `tmdb_id`.

## Configuración obligatoria para el cron semanal

1. Genera un secreto aleatorio largo. No lo escribas en el repositorio ni en el frontend.
2. Configúralo como secreto de Edge Functions en Supabase:

   ```powershell
   supabase secrets set CRON_SECRET="TU_SECRETO_ALEATORIO"
   ```

3. En GitHub, abre el repositorio → Settings → Secrets and variables → Actions → New repository secret. Crea:
   - `SUPABASE_URL`: URL del proyecto Supabase.
   - `SUPABASE_ANON_KEY`: clave pública anon del proyecto (no es la service role).
   - `SUPABASE_CRON_SECRET`: el mismo valor que `CRON_SECRET` configurado en Supabase.
4. Despliega las funciones actualizadas:

   ```powershell
   supabase functions deploy oscar-sync
   supabase functions deploy streaming-sync
   ```

5. Sube `.github/workflows/weekly-streaming-sync.yml` al repositorio principal. El workflow se ejecuta cada lunes a las 04:00, hora de Perú. También se puede lanzar manualmente desde GitHub → Actions → OscarTracker - Actualización semanal de plataformas → Run workflow.

## Seguridad

- El cron usa un secreto independiente y no expone `SUPABASE_SERVICE_ROLE_KEY` en GitHub.
- `oscar-sync` y `streaming-sync` validan ese secreto dentro de la Edge Function. Las llamadas desde la aplicación siguen validando la sesión del usuario.
- `verify_jwt` debe estar desactivado para esas dos funciones en la puerta de entrada de Supabase, porque la autenticación del cron se valida con `x-cron-secret`. `oscar-sync` ya estaba configurada así; `streaming-sync` queda incluida en `supabase/config.jsonc`.

## Límite real de las preselecciones futuras

El importador de preselecciones incluido en este proyecto contiene la lista oficial de Oscar 2027. OscarBase proporciona el historial de nominaciones y ganadores, pero su API pública documentada no ofrece un endpoint de preselecciones futuras. La Academia publica esas listas mediante comunicados oficiales. Por eso esta versión evita reutilizar accidentalmente los títulos de 2027 en otra temporada y permite que la interfaz cambie de edición, pero no inventa ni importa automáticamente las listas de 2028 antes de que exista una fuente oficial verificable e integrada.

Cuando se publique la siguiente shortlist, habrá que incorporar su comunicado oficial como fuente del importador anual (o integrar un proveedor que la exponga estructuradamente). Hasta entonces, la edición puede aparecer sin películas de preselección.

## Validación

Se validó la sintaxis de los archivos JSX/TypeScript y la estructura YAML. No se ejecutó el build completo ni se desplegaron funciones desde este entorno. Tras desplegar, ejecuta el workflow manualmente y comprueba los registros de Actions y Supabase.
