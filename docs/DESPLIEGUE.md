# Publicar el Game Center gratis (Cloudflare Pages + Supabase en la nube)

El sitio es HTML/CSS/JavaScript estático (carpeta `web/`, sin build): **no es Python** (Python solo sirve el sitio en desarrollo con `scripts/servir-web.py`). Lo único con servidor es Supabase (Postgres, Auth, Realtime y la función Edge `ia`).

| Pieza | Dónde vive | Costo |
|---|---|---|
| Páginas (`web/`) | Cloudflare Pages, conectado a GitHub `naustdio/gameCenter` | gratis |
| Base de datos, login, tiempo real, función `ia` | Supabase en la nube (cuenta nueva) | gratis (2 proyectos, 500 MB; se pausa tras 7 días sin uso) |

Nunca pegues llaves en el chat ni las guardes en el repositorio. La clave **publicable** (`sb_publishable_…`) sí es pública por diseño; la `service_role`/secret jamás va en `web/`.

## 1. Supabase (nube)
1. Crea el proyecto `game-center` en tu cuenta nueva (región cercana). Guarda la contraseña de la base.
2. En tu terminal (una sola vez): `supabase login` y `supabase link --project-ref <ref>` (el `<ref>` está en la URL del panel).
3. Migraciones: `supabase db push` (crea los esquemas `cien_mexicanos` y `game_center`, políticas de seguridad, el banco inicial de preguntas y el catálogo).
4. Panel → **Integrations/Data API → Settings → Exposed schemas**: agrega `cien_mexicanos` y `game_center`.
5. Panel → **Authentication → Sign In / Providers**: deja **Email** activado y **desactiva "Allow new users to sign up"**.
6. Panel → **Authentication → URL Configuration**: *Site URL* = `https://<tu-proyecto>.pages.dev`, y en *Redirect URLs* agrega `https://<tu-proyecto>.pages.dev/**`.
7. Panel → **Authentication → Users → Add user → Create new user** (tu correo, con *Auto Confirm User*). Luego `scripts/crear-admin-nube.sh tu@correo.com` lo vuelve administrador.
8. Función de IA: `supabase functions deploy ia`. Las llaves de los proveedores de IA se capturan después en `/admin/` (se guardan cifradas en Vault de la nube).
9. Revisión: `supabase db advisors --linked` (sin alertas críticas).

## 2. Cloudflare Pages
1. Cloudflare → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → repositorio `gameCenter`, rama `main`.
2. *Build command*: vacío. *Build output directory*: `web`. Publica.
3. Anota la URL `https://<tu-proyecto>.pages.dev` (úsala en el paso 1.6).

## 3. Conectar el sitio con Supabase
En `web/shared/env.js` rellena `produccion = { url: 'https://<ref>.supabase.co', key: 'sb_publishable_…' }` (Supabase → Project Settings → API Keys → *Publishable key*). Haz commit y push a `main`: Cloudflare publica solo.

## 4. Que no se pause
En GitHub → repositorio → *Settings → Secrets and variables → Actions → Variables*: crea `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. El flujo `.github/workflows/keepalive.yml` hace una petición ligera lunes y jueves. Si el proyecto se pausa igual, se reactiva con un clic desde el panel de Supabase.

## 5. Publicar cambios después
- Código del sitio: `git push` a `main` (Cloudflare publica en ~1 minuto).
- Cambios en la base: nueva migración en `supabase/migrations/` y `supabase db push`.
- Función `ia`: `supabase functions deploy ia`.
- Respaldo manual (el plan gratis no trae respaldos): `supabase db dump --linked -f respaldo.sql` (no subir el archivo al repositorio).

## 6. Probar en producción
Con la URL pública: `node partida.mjs https://<tu-proyecto>.pages.dev/juegos/cien-mexicanos ./capturas` (y las demás suites de `web/**/test/e2e/`; las que leen Mailpit solo corren en local). Prueba real: TV y celulares con datos móviles, `/admin/` con el enlace mágico, y generar una pregunta con IA.
