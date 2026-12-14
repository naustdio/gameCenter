# 100 Mexicanos Dijeron

Juego presencial con anfitrión, rondas sin fin y dos vistas sincronizadas.

    cd ~/Proyectos/game-center/web && python3 -m http.server 8000
    # anfitrión: http://localhost:8000/juegos/cien-mexicanos/

- **Anfitrión** (`index.html`): ve todas las respuestas, controla strikes, robo, turno, temporizador y puntos.
- **Pantalla pública** (`publico.html?sala=XXXX`): se abre desde el botón "Pantalla pública" y se arrastra al proyector. Solo recibe lo ya revelado. Hay que hacer clic una vez en ella para activar el sonido.
- Hoy la sincronización es entre ventanas del mismo navegador (`js/channel.js`). La sala en línea reutilizará la misma interfaz.
- Preguntas: el banco vive en el Game Center (Supabase, esquema `cien_mexicanos`); `data/preguntas.json` es solo el respaldo sin conexión. La IA se usa desde `admin.html` (pestaña Generar con IA).
- Pruebas: `node --test test/engine.test.mjs` (desde esta carpeta)

## Prueba de una partida completa (navegador real)
`test/e2e/partida.mjs` juega una partida con las dos ventanas (anfitrión y pública): banco desde el Game Center, revelar, strikes, robo, cronómetro, fin, y revisa que la pantalla pública quepa en 720p. Necesita Playwright instalado fuera del proyecto:

    mkdir /tmp/pw && cd /tmp/pw && npm init -y && npm i playwright && npx playwright install chromium
    node "<ruta>/web/juegos/cien-mexicanos/test/e2e/partida.mjs" http://127.0.0.1:8000/juegos/cien-mexicanos /tmp/pw/capturas

Requiere el servidor del juego (`python3 -m http.server 8000`) y el Game Center encendido.
