# Game Center

Una sola instancia de Supabase para todos los juegos; **cada juego vive en su propio esquema** de Postgres y con sus propias políticas de seguridad (RLS).

| Juego | Esquema | Carpeta del juego |
|---|---|---|
| 100 Mexicanos Dijeron | `cien_mexicanos` | `../100 Mexicanos/100-Mexicanos-Dijeron` |

> **Ubicación:** este proyecto vive en `~/Proyectos/game-center` (no en el disco externo) porque Colima solo comparte la carpeta de usuario con Docker; en `/Volumes/...` las funciones Edge y `supabase test db` no ven los archivos.

## Uso local (Docker)

    colima start --cpu 4 --memory 6 --disk 40      # una vez por sesión
    supabase start -x imgproxy,logflare,vector,supavisor,storage-api
    supabase status                                # URL y claves locales
    supabase stop

Estudio (panel): http://127.0.0.1:55323 · API: http://127.0.0.1:55321 · Correos de prueba (Mailpit): http://127.0.0.1:55324

## Agregar un juego
1. `supabase migration new <juego>_esquema` y crear el esquema `<juego>` con RLS.
2. Añadir el esquema a `[api] schemas` en `supabase/config.toml`.
3. Dar permisos a `anon` / `authenticated` solo sobre lo necesario.

## Administrador del banco
    scripts/crear-admin.sh correo@dominio.com      # crea el usuario con app_metadata.role = admin (tras un `db reset` hay que repetirlo)
La pantalla `app/admin.html` del juego envía un enlace al correo; en local el correo se lee en Mailpit (puerto 55324). Para producción hay que configurar SMTP.

## IA (proveedor intercambiable)
Se configura desde `app/admin.html` → pestaña **IA** (solo administrador): OpenAI, Anthropic, DeepSeek, OpenRouter, OpenCode Go (`https://opencode.ai/inference/go/v1`; exige la cabecera `x-opencode-session`, que la función envía sola) o cualquier servicio compatible con OpenAI. Hay dos tipos de API: `openai_compat` y `anthropic`.
- Las llaves se guardan **cifradas en Supabase Vault**; solo la función Edge `ia` (con `service_role`) las lee. Ninguna ruta las devuelve al navegador.
- Buscador web opcional (Tavily o Brave) independiente del proveedor: sus resultados se entregan a la IA como FUENTES y el servidor rechaza cualquier pregunta que cite otra cosa.
- Reglas de generación por juego, editables y versionadas (`game_center.ia_reglas`); el servidor además valida el formato (5 respuestas distintas, puntos ordenados, suma 85-100) y hace una pasada de verificación.
- Todo lo generado entra como **pendiente** (`origen = 'ia'`) hasta que el administrador lo apruebe. Límite diario: `IA_LIMITE_DIARIO` (50 preguntas por juego).
- Para un juego nuevo: añadir un módulo en `supabase/functions/ia/juegos/` y registrarlo en `mod.ts`.

Pruebas: `node --test test/ia.test.mjs` (lógica), `node scripts/mock-ia.mjs` (proveedor falso, llave `sk-test-123`, URL base desde Docker `http://host.docker.internal:55999/v1`).

## Seguridad
- El registro abierto está desactivado (`enable_signup = false`): las cuentas las crea el administrador.
- Autorización de escritura solo por `app_metadata.role = 'admin'` (nunca `user_metadata`).
- La clave `service_role` nunca va en el navegador.

## Pasar a un servidor
Las migraciones de `supabase/migrations/` son portables: se aplican con `supabase db push` o `psql` a una instancia autoalojada.

## Notas operativas
- Tras editar el código de `supabase/functions/`, reinicia el contenedor de funciones para que cargue los cambios: `docker restart supabase_edge_runtime_game-center` (la recarga automática no siempre ocurre en Colima).
- `REQUIRE_SESSION=1 node scripts/mock-ia.mjs` imita a OpenCode Go (rechaza peticiones sin `x-opencode-session` ni `User-Agent` propio).
