# Arreglo: GitHub Actions devuelve «Sesión no válida»

El workflow envía `x-cron-secret`. Las funciones `oscar-sync` y `streaming-sync` ahora reconocen ese encabezado como ejecución programada y validan el valor contra `CRON_SECRET` de Supabase, sin intentar validar la clave anon como una sesión de usuario.

## 1. Verifica los secretos

En Supabase (proyecto correcto):

```powershell
supabase secrets set CRON_SECRET="EL_MISMO_VALOR_QUE_EN_GITHUB"
```

En GitHub → Settings → Secrets and variables → Actions, `SUPABASE_CRON_SECRET` debe tener exactamente el mismo valor. Evita espacios o comillas adicionales al copiarlo. No publiques el valor en logs ni en el repositorio.

También deben existir `SUPABASE_URL` y `SUPABASE_ANON_KEY` en GitHub.

## 2. Despliega las funciones corregidas

Desde la raíz del proyecto:

```powershell
supabase functions deploy oscar-sync --no-verify-jwt
supabase functions deploy streaming-sync --no-verify-jwt
```

`--no-verify-jwt` es necesario porque estas funciones admiten dos vías de autenticación propias: sesión de usuario para la aplicación y secreto cron para GitHub Actions. La función valida el secreto cron internamente.

## 3. Ejecuta el workflow

GitHub → Actions → OscarTracker - Actualización semanal de plataformas → Run workflow.

Si el secreto no coincide, ahora el log mostrará `Secreto cron inválido` (403). Si falta en Supabase, mostrará `CRON_SECRET no está configurado en Supabase` (500). Si vuelve a aparecer `Sesión no válida`, comprueba que el despliegue haya terminado correctamente y que GitHub esté llamando al proyecto Supabase correcto.

## Seguridad

No uses `service_role` como `SUPABASE_ANON_KEY` ni lo guardes en GitHub para este workflow. La clave de servicio permanece en los secretos internos de Supabase y solo la Edge Function la utiliza para escribir en la base de datos.
