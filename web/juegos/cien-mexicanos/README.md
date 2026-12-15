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

## Cara a cara
Al empezar cada ronda (configurable: cada ronda / solo la primera / desactivado; solo con 2 familias) un jugador de cada familia zumba:
1. **Zumbadores abiertos.** El primero en zumbar bloquea al otro: tecla **A** (familia 1), tecla **L** (familia 2) o los botones "Zumbó …" del anfitrión.
2. **Responde quien zumbó.** El anfitrión toca esa respuesta en el tablero, o "No está en el tablero". Si es la #1, gana el control al instante; si no, responde la otra familia.
3. **Gana la respuesta más popular** y esa familia decide **Jugar** o **Pasar** (eso fija quién juega la ronda). Si nadie acierta: "Repetir zumbadores" o "Saltar cara a cara".
La pantalla pública muestra el banner ¡CARA A CARA!, quién zumbó y quién gana el control. Durante el cara a cara el strike, el reloj y "Dar a…" están bloqueados.
### Zumbadores en celulares (sala en línea)
- Cada jugador abre `zumbador.html?sala=CÓDIGO&equipo=1` (o `equipo=2`), o abre `zumbador.html`, escribe el código y elige su familia. El panel "¡Cara a cara!" del anfitrión tiene botones para copiar el enlace de cada familia y muestra qué celulares están conectados (✓/✗).
- El botón gigante del color de su familia se habilita cuando los zumbadores están abiertos; el primer zumbido que **llegue al anfitrión** gana y bloquea al otro. El celular ganador se ve dorado; el otro muestra qué familia fue más rápida.
- Solo con la pantalla pública "en otro dispositivo" (sala en línea). El teclado (A/L) y los botones del anfitrión siguen funcionando siempre.
- Límite conocido: el orden se decide por la llegada al anfitrión (diferencias de unos milisegundos de red); el código de sala es el único control de acceso.
- Pruebas: `test/engine.test.mjs` (reglas), `test/canal.test.mjs` (presencia con roles), `test/e2e/cara-a-cara.mjs` y `test/e2e/zumbadores.mjs` (navegador real).

## Ronda final (dinero rápido)
Al terminar la partida, la pantalla final ofrece el botón **Ronda final** (se puede desactivar en la configuración, sección "Ronda final", donde también se ajustan los segundos de cada jugador, la meta de puntos y un texto de premio).
1. La **familia ganadora** juega (se puede cambiar si hay empate). Se toman 5 preguntas del banco.
2. **Jugador 1** tiene 20 s (configurable): el anfitrión lee cada pregunta y toca la respuesta que dé (o "No sabe / pasar"); al tocar pasa solo a la siguiente.
3. **Jugador 2** (que no debe haber escuchado al primero) tiene 25 s con las mismas preguntas y **no puede repetir** las respuestas del jugador 1: si lo intenta suena el error y el panel marca la respuesta repetida.
4. El anfitrión pulsa **Revelar resultado**: la TV muestra las dos columnas y la suma. Si llega a la meta (200 por defecto) es **premio mayor** con confeti; si no, se dice cuántos puntos faltaron.
- En la TV, mientras juega el jugador 2 **no se ven** las respuestas del jugador 1; el anfitrión sí ve todo.
- Pruebas: `test/engine.test.mjs` (reglas) y `test/e2e/ronda-final.mjs` (navegador real).
