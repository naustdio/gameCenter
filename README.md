# Game Center

Plataforma que reúne todos los juegos: **un solo sitio** (`web/`), **una sola instancia de Supabase** (`supabase/`, un esquema de Postgres por juego), **un solo inicio de sesión** y una **administración común** (catálogo de juegos y proveedores de IA).

| Juego | Carpeta | Esquema |
|---|---|---|
| 100 Mexicanos Dijeron | `web/juegos/cien-mexicanos/` | `cien_mexicanos` |
| Caras y Gestos (jugable: registro, turnos con la palabra en el celular de quien actúa, TV y final; variantes: modo palabra, fin por puntos con desempate, rebote y modalidades) | `web/juegos/caras-y-gestos/` | `caras_y_gestos` |

## Estructura
    web/
      index.html            catálogo de juegos (lee game_center.juegos; si el servidor no responde muestra un respaldo)
      admin/                administración común: pestañas Juegos e IA (proveedores y buscador)
      shared/               gc.css (estilos azul y dorado), admin.css, env.js (conexión), gc.js (utilidades y acceso)
      juegos/<juego>/       cada juego con sus páginas, js, css, img y mp3

Piezas compartidas (`web/shared/`, módulos ES que cada juego importa; 100 Mexicanos las reexporta desde `js/`):
- `sala.js`: código de sala, canal local (BroadcastChannel) y en línea (Realtime) con presencia por rol, prefijo por juego (`mx`, `cg`) y canal privado por jugador (`crearCanalPrivado`, `idPrivado`).
- `audio.js` (`crearAudio` con el mapa de sonidos del juego), `confetti.js`, `cola.js` (`barajar`, `ColaPreguntas` con campo clave configurable) y `almacen.js` (`store` sobre localStorage).
- Pruebas: `node --test web/shared/test/*.test.mjs`.
    supabase/               migraciones, pruebas pgTAP y la función Edge `ia`

## Ver el sitio
    python3 ~/Proyectos/game-center/scripts/servir-web.py   # sin caché, puerto 8000
    # catálogo: http://localhost:8000/   ·   administración: http://localhost:8000/admin/
    # desde otro dispositivo de la red: http://<IP de esta computadora>:8000/  (el sitio deduce la dirección del Game Center del nombre con que se abre)

## Pruebas
- Lógica del juego: `cd web/juegos/cien-mexicanos && node --test test/engine.test.mjs`
- Lógica de la IA (100 Mexicanos y Caras y Gestos): `node --test test/ia.test.mjs`
- Seguridad de la base (pgTAP): ver "Pruebas de la base" abajo.
- Diseño: `web/test/e2e/auditoria-diseno.mjs <URL> <carpeta>` recorre todas las pantallas en escritorio y celular, mide encimados, desbordes y espacios apretados y guarda capturas (debe dar 0 hallazgos).
- Navegador real (Playwright): `web/test/e2e/gamecenter.mjs` (catálogo, acceso por enlace, administración), `web/juegos/cien-mexicanos/test/e2e/partida.mjs` (partida completa) y `.../sala-linea.mjs` (anfitrión y TV en navegadores aislados).

## Agregar un juego
1. Carpeta `web/juegos/<juego>/` con sus páginas; que enlacen `../../shared/gc.css` y usen `../../shared/gc.js` y `env.js`.
2. Migración `<juego>_esquema` con su esquema y RLS; añadir el esquema a `[api] schemas` en `supabase/config.toml`.
3. Una fila en `game_center.juegos` (migración o desde la administración) para que aparezca en el catálogo.
4. Si usa IA: un módulo en `supabase/functions/ia/juegos/` registrado en `mod.ts`.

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
Las pantallas `web/admin/` y `web/juegos/cien-mexicanos/admin.html` envían un enlace al correo; en local el correo se lee en Mailpit (puerto 55324). Para producción hay que configurar SMTP.

## IA (proveedor intercambiable)
Se configura desde `web/admin/` → pestaña **IA** (solo administrador); cada juego tiene su pestaña **Generar con IA**: OpenAI, Anthropic, DeepSeek, OpenRouter, OpenCode Go (`https://opencode.ai/inference/go/v1`; exige la cabecera `x-opencode-session`, que la función envía sola) o cualquier servicio compatible con OpenAI. Hay dos tipos de API: `openai_compat` y `anthropic`.
- Las llaves se guardan **cifradas en Supabase Vault**; solo la función Edge `ia` (con `service_role`) las lee. Ninguna ruta las devuelve al navegador.
- Buscador web opcional (Tavily o Brave) independiente del proveedor: sus resultados se entregan a la IA como FUENTES y el servidor rechaza cualquier pregunta que cite otra cosa.
- Reglas de generación por juego, editables y versionadas (`game_center.ia_reglas`); el servidor además valida el formato (5 respuestas distintas, puntos ordenados, suma 85-100) y hace una pasada de verificación.
- Todo lo generado entra como **pendiente** (`origen = 'ia'`) hasta que el administrador lo apruebe. Límite diario: `IA_LIMITE_DIARIO` (50 preguntas por juego).
- Para un juego nuevo: añadir un módulo en `supabase/functions/ia/juegos/` que cumpla la interfaz `ModuloJuego` de `mod.ts` (`consultas`, `contexto`, `prompt`, `parsear`, `validar`, `systemVerificador`, `promptVerificacion`, `guardar`, `resumen`, `etiqueta`, `esquema`, `maxN`) y registrarlo allí. `generar` acepta `opciones` propias del juego (p. ej. `{dificultad, tipo}` en Caras y Gestos).
- Caras y Gestos: banco inicial de ~180 palabras y caras (`data/caras_y_gestos/palabras.json`, importado como aprobado con origen `migracion` para revisarlo en su administración `web/juegos/caras-y-gestos/admin.html`). e2e de su administración: `web/juegos/caras-y-gestos/test/e2e/admin.mjs` (enciende `scripts/mock-ia.mjs` si hace falta).
- Caras y Gestos, partida (entrega 2): anfitrión `index.html`, pantalla pública `publico.html` y celular `jugador.html?sala=CÓDIGO` (registro, palabra privada del actor, juicio Acertaron/Saltar). La palabra en juego solo viaja por el canal privado del actor (`crearCanalPrivado`); la TV y los demás celulares reciben la instantánea pública, que nunca la trae. Pruebas: `node --test web/juegos/caras-y-gestos/test/*.test.mjs` (39) y e2e `web/juegos/caras-y-gestos/test/e2e/partida.mjs` (anfitrión + TV + 3 celulares, vigila las tramas de red del celular espectador) y `ritmo-tv.mjs` (huecos y desborde de la TV en 7 tamaños). Limitación conocida: el `jugadorId` de cada celular viaja una vez por la sala al registrarse (así lo define el diseño); quien esté conectado a la sala en ese instante podría suscribirse a ese canal privado.
- Caras y Gestos, variantes (entrega 3): en la configuración del anfitrión se elige el **modo** (varias palabras en el tiempo del turno, o una sola palabra por turno con su reloj), el **final** (por rondas o cuando un equipo llega a la **meta** de puntos, 20 por defecto: se decide al cerrar una ronda completa y, si empatan arriba, hay rondas de desempate de una palabra por equipo), el **rebote** (al acabarse el tiempo con una palabra en curso, el otro equipo tiene `reboteSeg` segundos para robarla por la mitad de sus puntos, redondeo hacia arriba y sin bono), el **bono de rapidez** (`bonoSeg`) y las **modalidades** (gestos y cara, solo sonidos, una palabra de pista y caras/emojis con las palabras de tipo `cara`), al azar entre las marcadas o fija. La modalidad se muestra a quien actúa y a la TV; la palabra (y su emoji) sigue viajando solo por el canal privado del actor. Pruebas: `node --test web/juegos/caras-y-gestos/test/*.test.mjs` (72) y e2e `web/juegos/caras-y-gestos/test/e2e/variantes.mjs` (modo palabra, fin por puntos con desempate, rebote, cada modalidad y privacidad por tramas de red); `ritmo-tv.mjs` mide también la TV con los estados nuevos (rebote, robo, caras, desempate, resumen con robo) y la auditoría de diseño cubre las pantallas nuevas.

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

## Pruebas de la base
    docker exec supabase_db_game-center psql -U postgres -q -c "create extension if not exists pgtap with schema extensions"
    docker exec -i supabase_db_game-center psql -U postgres -X -q -t -A -c "set search_path to public, extensions" -f - < supabase/tests/database/<archivo>.test.sql
(`supabase test db` falla con este entorno de Docker; por eso se ejecutan directo con psql.)

## Publicar en internet (gratis)
Ver `docs/DESPLIEGUE.md` (Cloudflare Pages + Supabase en la nube).
