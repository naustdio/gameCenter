# 100 Mexicanos Dijeron

Juego presencial con anfitrión, rondas sin fin y dos vistas sincronizadas.

    cd ~/Proyectos/game-center/web && python3 -m http.server 8000
    # anfitrión: http://localhost:8000/juegos/cien-mexicanos/

- **Anfitrión** (`index.html`): ve todas las respuestas, controla strikes, robo, turno, temporizador y puntos.
- **Pantalla pública** (`publico.html?sala=XXXX`): se abre desde el botón "Pantalla pública" y se arrastra al proyector. Solo recibe lo ya revelado. Hay que hacer clic una vez en ella para activar el sonido.
- **Dos formas de conectar la pantalla pública** (se elige en la configuración, sección "Pantalla pública"; ambas usan la misma interfaz de `js/channel.js`):
  - **En esta computadora:** una ventana nueva que arrastras al proyector (BroadcastChannel; no necesita red).
  - **En otro dispositivo (TV, tablet):** sala en línea con código de 6 caracteres (Supabase Realtime). El anfitrión ve el código y el enlace; en la TV se abre `…/publico.html` y se escribe el código. Requiere el Game Center encendido y que ambos equipos lleguen a él (la misma red Wi‑Fi sirve, sin internet).
- Preguntas: el banco vive en el Game Center (Supabase, esquema `cien_mexicanos`); `data/preguntas.json` es solo el respaldo sin conexión. La IA se usa desde `admin.html` (pestaña Generar con IA).
- Pruebas: `node --test test/engine.test.mjs` (desde esta carpeta)

## Prueba de una partida completa (navegador real)
`test/e2e/partida.mjs` juega una partida con las dos ventanas (anfitrión y pública): banco desde el Game Center, revelar, strikes, robo, cronómetro, fin, y revisa que la pantalla pública quepa en 720p. Necesita Playwright instalado fuera del proyecto:

    mkdir /tmp/pw && cd /tmp/pw && npm init -y && npm i playwright && npx playwright install chromium
    node "<ruta>/web/juegos/cien-mexicanos/test/e2e/partida.mjs" http://127.0.0.1:8000/juegos/cien-mexicanos /tmp/pw/capturas

Requiere el servidor del juego (`python3 -m http.server 8000`) y el Game Center encendido.

## Sala en línea: cómo usarla
1. En el anfitrión: Jugar → "Pantalla pública" → *En otro dispositivo* → Comenzar. Aparece un **código de 6 caracteres** y el enlace.
2. En la TV o tablet abre el enlace y escribe el código (también sirve `publico.html?sala=CÓDIGO`).
3. Si abriste el juego como `localhost`, en la TV hay que usar la **IP de la computadora** (por ejemplo `192.168.1.20:8000`); el panel te lo recuerda. Abrir el juego directamente por esa IP también lo evita.
4. Haz un clic en la TV para activar el sonido (los navegadores lo exigen).
- Si la TV se cierra o se desconecta, el anfitrión lo ve ("Esperando la pantalla…") y al volver recupera el estado actual.
- **Límite conocido:** el código de sala es el único control de acceso; quien lo conozca puede enviar mensajes a esa sala. Es razonable para una sala familiar; cada partida genera un código nuevo.
- Prueba en navegador real con dos dispositivos aislados: `test/e2e/sala-linea.mjs`.
