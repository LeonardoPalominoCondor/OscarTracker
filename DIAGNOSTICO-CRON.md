# Diagnóstico temporal del secreto CRON

Esta versión registra únicamente la longitud y los primeros 16 caracteres hexadecimales de SHA-256 del secreto recibido y del secreto configurado en Supabase. Nunca registra el secreto original.

1. Reemplaza los archivos del proyecto con este ZIP.
2. Despliega la función: `supabase functions deploy oscar-sync --no-verify-jwt`.
3. Ejecuta el workflow de GitHub Actions.
4. En los logs de GitHub busca `[CRON DIAG] GitHub secret`.
5. En Supabase abre Edge Functions > oscar-sync > Logs y busca `[CRON DIAG] received`.
6. Compara los dos valores `sha256` y las longitudes. Si difieren, el valor que llega desde GitHub no es el mismo que Supabase tiene cargado. Si coinciden y aun así aparece 403, probablemente no está respondiendo la versión de función recién desplegada o se está llamando a otro endpoint.

Después del diagnóstico, elimina estas líneas temporales de logging. No compartas secretos originales. Puedes compartir únicamente las dos huellas SHA-256 truncadas y las longitudes.
