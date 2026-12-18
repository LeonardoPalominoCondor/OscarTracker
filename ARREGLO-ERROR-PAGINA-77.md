# Corrección de oscar-sync: ReferenceError startPage no está definido

## Causa
Cuando OscarBase devuelve HTTP 429, `apiGet` lanza `OscarBaseRateLimitError`. El bloque `catch` intenta devolver `next_page: startPage`, pero `startPage` estaba declarado con `const` dentro del `try`, por lo que no existía en el ámbito del `catch`. Esto provocaba un `ReferenceError` y terminaba convirtiendo la pausa por límite de solicitudes en HTTP 500.

## Corrección
`startPage` ahora se declara antes del `try` y se actualiza después de leer el cuerpo de la solicitud. Así, el `catch` puede devolver `paused: true`, `rate_limited: true` y `next_page` correctamente. El workflow ya sabe esperar `retry_after_ms` y reintentar la misma página.

También se retiró el registro temporal de huellas SHA-256 del secreto CRON. La autenticación no cambia.

## Despliegue
Desde la raíz del proyecto:

```powershell
supabase link --project-ref xfobgwdiiiwvslpuhbqf
supabase functions deploy oscar-sync --no-verify-jwt
```

No hace falta cambiar los secretos de GitHub ni Supabase. Luego vuelve a ejecutar el workflow.
