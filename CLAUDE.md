# Game Center — contexto para quien retome el proyecto

Plataforma que reúne juegos en **un solo sitio** (`web/`), **una instancia de Supabase** (`supabase/`, un esquema por juego) y una **administración común**. Primer juego: **100 Mexicanos Dijeron** (`web/juegos/cien-mexicanos/`, esquema `cien_mexicanos`). Lee `README.md` y `web/juegos/cien-mexicanos/README.md` para el detalle; el historial de decisiones está en `odd/tasks/*.md`.

## Estado (completo y publicado en `main`)
Catálogo + administración común (juegos e IA) · banco de preguntas por temáticas con aprobación · IA con proveedor intercambiable (llaves cifradas en Vault, función Edge `ia`) · sala en línea para la TV (Supabase Realtime) · cara a cara con zumbadores (teclado, botones y celulares) · ronda final.
Flujo guiado de 100 Mexicanos (publicado): registro de integrantes y capitanes (anfitrión o celulares), barra de pasos con "qué sigue", cara a cara con reloj de 5 s y siguientes integrantes si nadie acierta, turnos por integrante con reloj, strike por tiempo, robo y cierre automáticos, siguiente ronda auto/manual, modo libre (`modoGuiado:false`), ronda final con "pasar y volver" y jugadores del registro. Detalle y decisiones en `odd/tasks/flujo-guiado.md`. Pruebas: `node --test web/juegos/cien-mexicanos/test/*.test.mjs` (106) y los e2e de `web/juegos/cien-mexicanos/test/e2e/` + `web/test/e2e/` (Playwright solo en el scratchpad de la sesión).
Caras y Gestos (rama `juego/caras-y-gestos`, sin unir a `main`): datos, IA y administración (E1), juego base (E2: registro, turnos de tiempo con palabra privada en el celular del actor, juez doble, TV con revelado, fin por rondas) y variantes (E3: modo palabra, fin por puntos con desempate, rebote, modalidades con caras/emojis, bono ajustable y sonidos reutilizados); detalle en `odd/tasks/caras-y-gestos.md`. Falta probarlo con TV y celulares físicos y decidir la unión a `main`.
Ideas pendientes: sembrar más preguntas de encuesta con la IA; **Basta digital** (otro juego, rama y carpeta propias); probar con TV/celulares físicos en cada cambio grande.

## Despliegue
Plan y pasos en `docs/DESPLIEGUE.md` (Cloudflare Pages para `web/` + Supabase en la nube; `web/shared/env.js` tiene `produccion`; `scripts/crear-admin-nube.sh`; keep-alive en `.github/workflows/`). El usuario hace login del CLI y crea cuentas; nunca se pegan llaves en el chat.

## Cómo ejecutarlo
- Docker vía Colima: `colima start --cpu 4 --memory 6 --disk 40`, luego `supabase start -x imgproxy,logflare,vector,supavisor,storage-api` (puertos **55xxx**; el proyecto POS-LCDG de la misma Mac usa los 543xx: no tocarlo).
- Sitio: `python3 scripts/servir-web.py` (puerto 8000, sin caché; `cd web && python3 -m http.server 8000` también sirve pero el navegador guarda archivos viejos); desde otro dispositivo usar `http://<IP de la Mac>:8000/` (no `localhost`).
- Administrador local: `scripts/crear-admin.sh <correo>`; el enlace de acceso llega a Mailpit (`http://127.0.0.1:55324`).
- Tras editar `supabase/functions/`: `docker restart supabase_edge_runtime_game-center`.
- Diseño: tras cambios de interfaz correr `web/test/e2e/auditoria-diseno.mjs` (0 hallazgos esperado: sin encimados ni botones pegados, áreas táctiles de 44 px en celular). Los estilos comunes están en `web/shared/gc.css` y `admin.css`; `details` no respeta `gap` de grid (se separa a mano).
- Piezas genéricas en `web/shared/` (`sala.js` con prefijo por juego y canal privado, `audio.js`, `confetti.js`, `cola.js`, `almacen.js`); 100 Mexicanos las reexporta desde sus `js/` con las mismas rutas. Pruebas: `node --test web/shared/test/*.test.mjs`.
- Pruebas: `node --test web/juegos/cien-mexicanos/test/*.test.mjs`, `node --test test/ia.test.mjs`, pgTAP con `docker exec` + psql (ver README), y navegador real con Playwright (`test/e2e/*.mjs`; instalar Playwright fuera del proyecto, ver README).

## Reglas de trabajo acordadas con el usuario
- **Una rama por juego** (`juego/<slug>`); se une a `main` y se publica **solo cuando el usuario lo aprueba** tras probarlo. Cambios de base de datos: una rama a la vez.
- Antes de construir algo grande: explicar el diseño y confirmar; probar en navegador real y revisar capturas (diseño consistente azul/dorado, `shared/gc.css`).
- Mensajes en español, claros y sin jerga, con tres partes: **qué hice / qué necesito de ti / qué sigue**.
- Pedir confirmación antes de acciones externas (publicar, borrar, crear servicios de pago) y de usar credenciales. Nunca guardar llaves en el repositorio.

## Seguridad y trampas conocidas
- Autorización de escritura solo por `app_metadata.role = 'admin'` (nunca `user_metadata`); RLS en todo; la `service_role` jamás en el navegador; llaves de IA solo en Vault.
- Colima solo comparte `$HOME` con Docker: el proyecto vive en `~/Proyectos/game-center` (no en `/Volumes`).
- `supabase test db` falla en este entorno; `crypto.randomUUID` y el portapapeles no existen en `http://IP` (contexto no seguro).
- Remoto: `git@github.com:naustdio/gameCenter.git` por SSH (llave `~/.ssh/id_ed25519`, sin frase). Los ajustes de permisos impiden que el agente lea `~/.ssh`.
- `/Volumes/Javier/Proyectos/100 Mexicanos/` es el proyecto anterior (archivo histórico, repositorio ajeno de otra persona): no se usa ni se publica.
