# OscarTracker – caché, disponibilidad de Mandalorian y comunidad

## Cambios incluidos

1. **Caché local del catálogo (por usuario):** guarda películas, ediciones, nominaciones, categorías, plataformas y seguimiento en `localStorage`. Al volver a abrir OscarTracker se muestran primero los datos guardados y la consulta a Supabase se realiza en segundo plano. Cambiar de edición ya no dispara una descarga completa del catálogo. La actualización automática en segundo plano se conserva.
2. **The Mandalorian:** `streaming-sync` aplica una disponibilidad verificada de Disney+ Perú para la ficha cuyo título contiene “Mandalorian”, incluso si TMDB devuelve una respuesta sin proveedores o un error HTTP para esa ficha. Se guarda el enlace oficial de Disney+ Perú.
3. **Última comunidad:** la comunidad activa se guarda por usuario en el navegador. Al volver a iniciar sesión se restaura si el usuario todavía pertenece a ella. Elegir “Mi seguimiento personal” elimina esa preferencia guardada.

## Despliegue

### Frontend

```powershell
npm install
npm run build
```

Sube los cambios a la rama principal de GitHub. Si Cloudflare Pages está conectado al repositorio, publicará automáticamente la nueva versión.

### Función de streaming

Desde la carpeta raíz del proyecto:

```powershell
supabase functions deploy streaming-sync --no-verify-jwt
```

Después, entra a GitHub → Actions, selecciona el workflow semanal de OscarTracker y pulsa **Run workflow** para actualizar inmediatamente la disponibilidad de Perú. No se necesita una migración SQL nueva.

## Consideraciones

- La caché es local a cada navegador y cuenta; no sustituye a Supabase como fuente oficial de datos.
- Al iniciar la aplicación con caché, el contenido aparece de inmediato y se refresca en segundo plano. Si se usa otro dispositivo o navegador, se creará su propia caché.
- La disponibilidad de Disney+ para The Mandalorian está respaldada por la página oficial de Disney+ Perú: https://www.disneyplus.com/es-pe/browse/entity/d830ec57-499e-498c-b6b3-2b85a18a5f51
