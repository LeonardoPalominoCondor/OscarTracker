# Corrección adicional para HTTP 429 de OscarBase

## Qué cambia
- Cuando OscarBase responde HTTP 429, `oscar-sync` ya no termina con HTTP 500.
- La función devuelve un estado de pausa, el número de página pendiente y el tiempo de espera indicado por `Retry-After` (o 60 segundos si no existe ese encabezado).
- El navegador espera ese tiempo y reintenta la misma página. Tras tres pausas en una misma ejecución, detiene el ciclo y conserva la página pendiente para que el usuario pueda continuar con el botón.
- La página pendiente se guarda en `localStorage`, por lo que se conserva aunque se recargue la aplicación.
- Antes de consultar `/api/movies`, se comprueba qué películas ya están registradas en Supabase y solo se solicitan las fichas que faltan.
- Cada llamada procesa una página para limitar el trabajo por invocación.

## Corrección de Oscar 2027 (shortlists)
- `shortlist-sync` contiene las 12 listas oficiales anunciadas por la Academia el 15 de diciembre de 2026: 170 asociaciones película-categoría y 118 títulos únicos.
- La importación ya no depende de que exista `TMDB_ACCESS_TOKEN`: si falta o TMDB limita una búsqueda, el título de la Academia se guarda igualmente, aunque quede temporalmente sin póster, sin sinopsis o sin ficha de TMDB.
- La importación de estas listas ahora se ejecuta **antes** de consultar el historial de OscarBase. Por eso, un HTTP 429 en el histórico ya no impide cargar las películas de 2027.
- Se agregó el botón independiente **Actualizar shortlists 2027**, para importar la temporada actual sin esperar a que termine la sincronización histórica.
- El catálogo se recarga inmediatamente después de guardar las shortlists.

## Despliegue
Reemplaza los archivos del proyecto por los de este ZIP y ejecuta ambos despliegues:

```powershell
supabase functions deploy shortlist-sync
supabase functions deploy oscar-sync
```

Después reconstruye y publica el frontend con el procedimiento habitual del proyecto. En la página, pulsa primero **Actualizar shortlists 2027**. No necesitas esperar a que OscarBase complete el historial.

## Notas
- No se modifican tablas ni restricciones de la base de datos.
- Las escrituras de páginas completadas son idempotentes mediante los `upsert` existentes.
- Si OscarBase mantiene el bloqueo, la sincronización se pausa; no se fuerza ni se intenta eludir el límite del proveedor.
- Debe probarse en el entorno del usuario, porque no se ha ejecutado una sincronización real contra OscarBase desde este entorno.


## Alcance de los datos 2027
A fecha de 17 de diciembre de 2026, la Academia ha publicado las preselecciones (shortlists) de 12 categorías, no las nominaciones finales. La aplicación las registra con `nomination_status = shortlist`; no se presentan como nominaciones oficiales. La Academia tiene previsto anunciar las nominaciones el 21 de enero de 2027.

## Actualización posterior

La importación fija de 2027 fue reemplazada por detección del comunicado oficial de cada ceremonia. Consulta `IMPLEMENTACION-AUTOMATIZACION-PRESELECCIONES.md` para el nuevo proceso y los comandos de despliegue. El workflow semanal también ejecuta `shortlist-metadata-sync` automáticamente cuando detecta una shortlist publicada.
