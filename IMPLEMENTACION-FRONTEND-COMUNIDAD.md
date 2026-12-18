# OscarTracker — rediseño frontend y comunidades

## Cambios incluidos

- Se retiraron los botones manuales de actualización del catálogo, preselecciones, historial y plataformas. La sincronización continúa en segundo plano mediante el workflow programado de GitHub Actions.
- Se aumentó la legibilidad de títulos, metadatos y etiquetas de categorías de las tarjetas.
- Cuando una película tiene más de dos categorías, aparece `+N · Ver todas`; abre un popup con la lista completa y señala las categorías ganadoras.
- Se retiraron de las tarjetas el selector de estado y la puntuación. Junto al corazón hay un check para marcar una película como vista.
- El filtro de nominaciones ahora filtra por categoría concreta (por ejemplo, Mejor actor protagonista), no por preseleccionada/nominada.
- Se reforzó el diseño responsive, con tarjetas de dos columnas en móviles y controles táctiles más grandes.
- Se añadió acceso con Google mediante Supabase Auth.
- Se añadió Comunidad: crear grupos, agregar cuentas existentes por correo, quitar integrantes y marcar películas vistas de forma compartida. El progreso compartido se actualiza automáticamente cada 15 segundos mientras la comunidad está seleccionada.

## Migración de base de datos

Ejecutar una sola vez el contenido de `supabase/community-schema.sql` en Supabase → SQL Editor → New query → Run.

La migración crea:

- `profiles`: perfil mínimo asociado a cada usuario de Supabase Auth.
- `communities`: grupos creados por los usuarios.
- `community_members`: integrantes y rol de administrador.
- `community_movie_tracking`: películas marcadas como vistas por la comunidad.

También configura RLS y funciones RPC seguras para crear grupos, agregar y quitar integrantes.

## Configuración de Google OAuth

1. En Supabase → Authentication → Providers → Google, habilitar Google.
2. Configurar el OAuth Client ID y Client Secret de Google Cloud.
3. En Google Cloud, agregar como URI de redirección autorizada la URL callback que muestra Supabase para el proyecto.
4. En Supabase → Authentication → URL Configuration, agregar el dominio de producción de OscarTracker a Site URL / Redirect URLs. Agregar también `http://localhost:5173` para desarrollo.
5. Probar el inicio de sesión desde la pantalla de acceso.

El botón ya está implementado en el frontend, pero Google OAuth no funcionará hasta completar esta configuración externa.

## Uso de comunidades

- La persona debe registrarse o iniciar sesión primero.
- En la barra superior, abrir `Comunidad`.
- Crear una comunidad y agregar amigos usando el correo exacto con el que registraron su cuenta.
- Elegir la comunidad activa. El check de cada película representa el progreso de todo el grupo; cualquier integrante puede marcar o desmarcar una película.
- Elegir `Mi seguimiento personal` para volver al seguimiento individual. Los favoritos siguen siendo personales en ambos modos.

## Consideraciones

- El check compartido es por comunidad y edición de los Oscar; no altera los favoritos personales.
- La invitación es directa a cuentas existentes, no un sistema de invitaciones pendientes.
- No se ejecutó el SQL ni se desplegó OAuth en el proyecto remoto. Esos dos pasos requieren acceso al panel de Supabase y a la configuración de Google Cloud.
