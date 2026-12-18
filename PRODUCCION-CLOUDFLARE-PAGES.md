# Publicar OscarTracker gratis con Cloudflare Pages

Esta guía publica la aplicación Vite/React en una dirección gratuita `*.pages.dev`. Es un subdominio proporcionado por Cloudflare; no es un dominio propio como `.com`.

## 1. Preparar el proyecto

1. Descomprime el proyecto y abre la carpeta `OscarTracker`.
2. En PowerShell ejecuta `npm install` y después `npm run build`.
3. Comprueba que se genere la carpeta `dist`.
4. No subas `.env.local`, claves privadas, `service_role`, secretos de cron ni el Client Secret de Google a GitHub.
5. El frontend solo necesita `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. La publishable key (o la antigua anon public key) está diseñada para usarse desde el navegador y debe estar protegida por las políticas RLS de Supabase. Nunca uses la `service_role` en Vite.

## 2. Subir a GitHub

1. Crea o abre el repositorio de OscarTracker.
2. Sube el contenido de la carpeta `OscarTracker` a la rama principal (`main` o la rama predeterminada).
3. Verifica que `package.json`, `src/`, `index.html` y `vite.config.js` estén en la raíz del repositorio.
4. Conserva `.github/workflows/weekly-streaming-sync.yml` para la sincronización semanal.

Si mantienes la carpeta `OscarTracker` dentro de otra carpeta del repositorio, luego tendrás que indicar `OscarTracker` como Root directory en Cloudflare Pages.

## 3. Crear el sitio en Cloudflare Pages

1. Entra en https://dash.cloudflare.com/ y crea una cuenta si todavía no tienes una.
2. Abre **Workers & Pages**.
3. Pulsa **Create application** y elige **Pages**.
4. Selecciona **Connect to Git** y autoriza el acceso al repositorio de GitHub.
5. Elige el repositorio de OscarTracker.
6. Configura el build:
   - Framework preset: **Vite** (si aparece).
   - Production branch: `main` (o tu rama predeterminada).
   - Root directory: `/` si `package.json` está en la raíz; `OscarTracker` si está dentro de esa carpeta.
   - Build command: `npm run build`.
   - Build output directory: `dist`.
7. Antes del primer despliegue, configura las variables de compilación (Build variables):
   - `NODE_VERSION` = `22`.
   - `VITE_SUPABASE_URL` = `https://xfobgwdiiiwvslpuhbqf.supabase.co` (confirma el Project URL en Supabase).
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = la Publishable key de Supabase. En proyectos antiguos puede aparecer como `anon` / `anon public`; usa esa clave pública solo si es la que corresponde a este proyecto.
8. Guarda y pulsa **Save and Deploy**.
9. Espera a que el build termine. Cloudflare asignará una dirección como `https://oscartracker-nombre.pages.dev`. Elige un nombre de proyecto disponible y guarda la URL final.

Cada `git push` a la rama de producción ejecutará una nueva compilación y publicará la versión nueva.

## 4. Configurar Supabase Auth para producción

En Supabase Dashboard → **Authentication → URL Configuration**:

1. **Site URL**: establece la URL final `https://TU-SITIO.pages.dev`.
2. En **Redirect URLs**, agrega la URL exacta `https://TU-SITIO.pages.dev` y conserva `http://localhost:5173` para desarrollo. Si luego agregas rutas de autenticación, autoriza únicamente las rutas que realmente uses.
3. Guarda los cambios.

El código de Google OAuth devuelve al navegador a `window.location.origin`, por eso el origen publicado debe estar en la lista de Redirect URLs.

## 5. Actualizar Google OAuth

En Google Cloud → **Google Auth Platform → Clients** → cliente web de OscarTracker:

1. En **Authorized JavaScript origins**, agrega `https://TU-SITIO.pages.dev`.
2. Conserva `http://localhost:5173` mientras sigas probando localmente.
3. En **Authorized redirect URIs**, conserva la URL callback de Supabase, que normalmente tiene esta forma: `https://xfobgwdiiiwvslpuhbqf.supabase.co/auth/v1/callback`. Comprueba la dirección exacta en Supabase → Authentication → Providers → Google. No reemplaces este callback por la URL de Pages.
4. Guarda.

En Google Auth Platform → **Audience**, cambia el estado de **Testing** a **In production** cuando quieras permitir el acceso general. La app usa inicio de sesión básico con Google; si más adelante solicitas scopes sensibles o restringidos, Google puede exigir verificación.

## 6. Pruebas antes de anunciarlo

- Abre la URL `pages.dev` en una ventana privada.
- Prueba registro e inicio de sesión con correo.
- Prueba **Continuar con Google** con una cuenta distinta a la propietaria.
- Comprueba que el usuario aparezca en Supabase → Authentication → Users.
- Crea una comunidad de prueba, invita a otra cuenta registrada y prueba marcar una película como vista.
- Comprueba que favoritos personales no se mezclen con el progreso comunitario.
- Prueba desde un teléfono y desde un navegador de escritorio.
- Revisa en GitHub → Actions que el workflow semanal siga ejecutándose.

## 7. Seguridad y operación

- En Supabase, revisa que RLS esté habilitado en todas las tablas accesibles desde el navegador y que las políticas limiten los datos a sus propietarios o integrantes de la comunidad correspondiente.
- Nunca incluyas `service_role`, secretos de cron, claves privadas de TMDB ni el Client Secret de Google en variables `VITE_*`. Todo valor `VITE_*` termina dentro del código enviado al navegador.
- Mantén `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_CRON_SECRET` en GitHub Actions → Settings → Secrets and variables → Actions, según el workflow existente.
- Revisa los límites y políticas vigentes de los planes gratuitos de Cloudflare y Supabase antes de abrir la aplicación a muchos usuarios.

## 8. Sobre el dominio gratuito

Cloudflare Pages proporciona un subdominio gratuito `*.pages.dev`. Es suficiente para lanzar y probar OscarTracker con HTTPS. Un dominio propio como `oscartracker.com` normalmente se compra y renueva por año; no confundas un subdominio gratuito del hosting con ser propietario de un dominio registrado.
