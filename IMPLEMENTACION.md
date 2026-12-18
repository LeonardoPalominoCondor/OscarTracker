# OscarTracker — corrección de historial y separación por plataforma

## Qué se corrigió en esta versión

### 1. Historial de ediciones
- La sincronización histórica trabaja ahora en lotes de **2 páginas por invocación** de `oscar-sync`, para reducir el riesgo de que Supabase Edge Runtime corte una invocación larga.
- La respuesta incluye `has_more`; el frontend continúa hasta terminar y ya no depende únicamente de que OscarBase devuelva `totalPages`.
- Si alcanza el límite de seguridad, la interfaz muestra un error y permite volver a pulsar **Sincronizar premios** en vez de aparentar que terminó.
- El selector ahora distingue el año de la ceremonia del año de elegibilidad: por ejemplo, **Oscar 2026 · películas 2025**. Esto evita confundir el año de entrega con el año de estreno/elegibilidad.

### 2. Separación por plataforma
- Las películas se muestran en secciones independientes por proveedor: Netflix, Prime Video, Disney+, Max, etc., según lo que TMDB informe para Perú.
- Se agregó el filtro **Todas las plataformas** para elegir un proveedor específico.
- Una película puede aparecer en más de una plataforma si TMDB informa más de una opción de acceso.
- Las películas sin proveedor confirmado quedan en una sección separada.
- Si todavía no existen filas en `movie_streaming`, la interfaz explica que se debe ejecutar **Actualizar plataformas**.

### 3. Fuentes y límites
- OscarBase documenta `page`, `limit` (máximo 100) y el objeto de paginación `totalPages` para `/api/nominations`.
- TMDB Watch Providers proporciona disponibilidad por país. Solo se pueden agrupar películas que tengan `tmdb_id` y para las que TMDB devuelva disponibilidad en Perú.
- No se modificó el esquema de la base de datos ni se ejecutaron escrituras en producción desde este entorno.

## Archivos actualizados
- `src/App.jsx`
- `supabase/functions/oscar-sync/index.ts`

Se mantienen las funciones `shortlist-sync` y `streaming-sync` incluidas en la versión anterior.

## Despliegue
Desde la carpeta del proyecto, ejecutar:

```powershell
supabase functions deploy oscar-sync
supabase functions deploy shortlist-sync
supabase functions deploy streaming-sync
```

A continuación:
1. Abre OscarTracker e inicia sesión.
2. Pulsa **Sincronizar premios** y espera a que indique que terminó. Si la conexión se interrumpe y muestra el aviso de límite, vuelve a pulsarlo; continuará desde el lote siguiente.
3. Selecciona una edición anterior en el desplegable. El texto mostrará tanto el año del Oscar como el año de películas elegibles.
4. Pulsa **Actualizar plataformas** y espera a que termine.
5. Usa el filtro **Todas las plataformas** para seleccionar Netflix, Prime Video u otro proveedor disponible.

## Importante sobre las plataformas
La separación visual no puede inventar disponibilidad: depende de que `streaming-sync` esté desplegada, de que exista el secreto `TMDB_ACCESS_TOKEN` en Supabase y de que TMDB tenga datos de JustWatch para Perú. Si no hay disponibilidad confirmada, las películas se muestran en su sección correspondiente en lugar de asignarlas arbitrariamente a una plataforma.

## Validación
Se revisó el código y la estructura de la base de datos compartida. No fue posible ejecutar `npm run build` en este entorno porque el ZIP no incluye `node_modules` y no hay acceso a internet para instalar dependencias. Tampoco se desplegaron funciones ni se ejecutó una sincronización en producción.


## Importación prioritaria de Oscar 2027
La versión actualizada importa primero las shortlists oficiales de 2027 mediante `shortlist-sync`, independientemente del proceso de paginación histórica de OscarBase. También hay un botón separado **Actualizar shortlists 2027**. Despliega `shortlist-sync` además de `oscar-sync`; un HTTP 429 del histórico ya no debe bloquear la carga de la temporada 2027.

La carga de shortlists no requiere `TMDB_ACCESS_TOKEN` para registrar los títulos. Si TMDB no está disponible, las películas se guardan con su título oficial y pueden completarse sus metadatos después.
