# flujo-guiado (rama juego/cien-mexicanos-flujo)
Objetivo: que 100 Mexicanos Dijeron lleve un flujo y ritmo guiado (barra de pasos, relojes que corren solos), en lugar de depender de acciones manuales del anfitrión. "Modo libre" conserva el control manual.

## Decisiones del usuario
- Registro: dos modos (anfitrión en la computadora, o cada jugador desde su celular con el código de sala); nombres de integrantes y capitán por familia.
- Cara a cara: capitanes; quien zumba tiene 5 s; si falla o se acaba, el otro capitán 5 s; si nadie acierta, nadie suma y pasan los SIGUIENTES integrantes de cada familia con la misma pregunta (regla de Family Feud; configurable). Agotados los integrantes, el anfitrión decide.
- Entre rondas: configurable, automático (resumen 5 s + cuenta regresiva, con pausa/continuar) o manual (botón del anfitrión).
- Orden: 1 iconos, 2 registro + cara a cara guiado, 3 juego guiado (turnos por integrante, strikes automáticos, robo, puntos), 4 ronda final con jugadores del registro. Cada entrega la prueba el usuario antes de seguir.

## Tareas
- [x] E1 Iconos (Phosphor regular 2.1.1, sprite web/shared/iconos.svg; e2e 28+21+25+17+22+20, auditoría 0 hallazgos): librería de iconos de trazo uniforme, copiada al proyecto (sin internet), reemplaza ✗ ✓ ⏱ 📺 📱 🏆 🔔 etc. en todas las pantallas.
- [x] E2 (61 unitarias; e2e 28+21+25+17+22+49+20; auditoría 106 estados, 0 hallazgos) Registro con nombres + barra de pasos + cara a cara guiado con relojes de 5 s.
- [x] E3 (91 unitarias; e2e 28+21+25+17+22+50+20+59; auditoría 128 estados 0 hallazgos) Juego guiado: turnos por integrante, strikes por tiempo/error, robo, puntos y siguiente ronda (auto/manual).
- [x] E4 (106 unitarias; ronda-final-pasar 36; auditoría 148 estados 0 hallazgos) Ronda final con jugadores elegidos del registro + "Pasar y volver" (si sobra tiempo se regresa a las preguntas pasadas).
Ruta: E1 delegada a un escritor (muchos archivos). Pruebas: auditoria-diseno.mjs 0 hallazgos + suites e2e en verde.

## E2 — Especificación (registro + barra de pasos + cara a cara guiado)
Compatibilidad: si una familia no tiene integrantes, todo funciona como hoy (cara a cara a nivel de familia). Los e2e actuales deben seguir en verde.

### Datos (motor, `js/engine.js` + `js/config.js`, funciones puras con pruebas en `test/engine.test.mjs`, RED antes de implementar)
- `familia.miembros: [{nombre}]`, `familia.capitan: indice` (por defecto 0). Orden de turnos de una familia: capitán primero, luego los demás en orden de registro (`ordenMiembros(f)`).
- Config nueva: `registro: true` (mostrar el paso de registro antes de la partida), `caraSeg: 5` (segundos por capitán en el cara a cara; 0 = sin reloj), `caraNulo: 'siguiente'|'repetir'` (si nadie acierta: pasan los siguientes integrantes con la misma pregunta, o se vuelven a abrir los zumbadores con los mismos), `entreRondas: 'auto'|'manual'` (solo se guarda y se muestra en configuración; lo usa E3), `entreSeg: 5`.
- `g.cara` suma `par: [i0, i1]` (posición en `ordenMiembros` de cada familia que está en el podio; empieza en [0,0] = los capitanes) y `agotado`. Tras `nulo` con `caraNulo==='siguiente'` y miembros: `siguientePar(g)` avanza ambos (módulo tamaño); si ambos recorrieron toda su lista → fase `agotado` (el anfitrión elige: dar el control a F1/F2, o reiniciar el cara a cara). Sin miembros se conserva el comportamiento actual (`nulo` → repetir/saltar).
- `tiempoAgotadoCara(g)`: equivale a `responderCara(g, null)` (cuenta como "no está"). Cada turno de respuesta tiene `caraSeg` segundos; el reloj lo corre el anfitrión (ver UI).
- `pasoActual(g, ui)`: devuelve uno de `'registro'|'cara'|'juego'|'robo'|'cierre'|'final'|'ronda-final'` y `queSigue(g)`: texto corto en español de lo que toca ahora (p. ej. "Esperando zumbido", "Responde Ana (Familia 1): le quedan 5 s"). Puro y probado.
- `channel.instantaneaPublica` incluye miembros, capitán, `par` y nada oculto.

### UI
- Registro (host `index.html` + `host.js`): pantalla `#registro` tras "Comenzar" cuando `config.registro` y hay 2 familias o más: tarjeta por familia con lista de integrantes (agregar, quitar, marcar capitán con icono de estrella), nombre editable; si la sala es en línea muestra el código y el enlace "Registro" para celulares (`zumbador.html?sala=X`), y los registros que llegan por celular aparecen en vivo. Botón "Empezar partida" (permite continuar con familias sin integrantes).
- Celular (`zumbador.html` + `js/zumbador.js`): tras elegir familia, pide el nombre del jugador y envía `{t:'registro', equipo, nombre}` (reintenta; el anfitrión responde con el estado y el celular muestra "Registrado: Ana"). Si ya se registró, va directo al zumbador. Mantener el flujo actual con `&equipo=` en la URL (sin nombre = zumbador sin registro).
- Pública (`publico.html` + `js/publico.js`): en espera/registro muestra las familias con sus integrantes (capitán con estrella); en cara a cara muestra los dos capitanes por nombre ("Ana vs. Luis"), quién responde y el reloj (reusar `relojPintar`).
- Barra de pasos (`#pasos`) en anfitrión y pública, derivada de `pasoActual`: Registro → Cara a cara → Juego → Robo → Cierre (Ronda final al final); el paso actual resaltado; bajo ella una línea grande "qué sigue" con `queSigue`. En celular de ancho 390 la barra cabe sin desbordar (scroll interno no; abreviar con iconos + texto del paso actual).
- Cara a cara en el host: al zumbar arranca el reloj de `caraSeg` s (suena el tic en los últimos 3 s, ya existe sonido de reloj); al llegar a 0 se aplica `tiempoAgotadoCara`; el botón principal de la fase siempre es la acción siguiente; se conserva el control manual (botones actuales).
- Configuración: campos nuevos `caraSeg`, `caraNulo`, `registro`, `entreRondas`, `entreSeg` en sus secciones (Reglas de la ronda / Equipos).
- Iconos del set existente (`icono`, `conIcono`); sin nuevos símbolos de texto. Sin encimados: `web/test/e2e/auditoria-diseno.mjs` debe seguir en 0 hallazgos (ampliarlo con los estados nuevos: registro, cara a cara con reloj, agotado).

### Pruebas
- Unitarias (engine): par, siguientePar, agotado, tiempoAgotadoCara, pasoActual, queSigue, normalización de config.
- e2e nuevo `web/juegos/cien-mexicanos/test/e2e/registro-flujo.mjs`: host + TV + 2 celulares (contextos aislados, Realtime): registro desde celular y desde host, capitanes en la TV, cara a cara con reloj de 5 s (esperar el tiempo agotado), segundo capitán, nulo → siguientes integrantes, agotado, barra de pasos en 390 px y en TV 1280×720.


## E3 — Especificación (juego guiado: turnos por integrante, strikes automáticos, robo, puntos y siguiente ronda)
Idea: tras el cara a cara el juego "se lleva solo": cada integrante de la familia que juega responde en orden con su reloj; el anfitrión solo juzga (toca la respuesta del tablero o la ✗). Todo lo que hoy se hace a mano (reloj, strike por tiempo, pasar al robo, repartir puntos, empezar la siguiente ronda) pasa solo, con "modo libre" para controlarlo a mano.

### Reglas del flujo
1. **Turno por integrante** (si la familia tiene integrantes): el primero en responder es quien jugó el cara a cara (el capitán, o quien haya ganado el control); luego los demás en el orden de `ordenMiembros`, dando vuelta. Cada turno de respuesta arranca solo con el reloj `segundos` (ya existe en config). Sin integrantes: mismo reloj, a nivel familia.
2. **Respuesta correcta**: se revela, el reloj se reinicia y pasa el siguiente integrante. **Incorrecta (✗ del anfitrión) o tiempo agotado**: strike (si la config `tiempoCuentaStrike` es verdadera el tiempo agotado cuenta; si no, solo avisa "¡TIEMPO!" y pasa al siguiente) y pasa el siguiente integrante.
3. **Tercer strike** (o `maxStrikes`): arranca el **robo** automáticamente (si `robo` está activo): la otra familia elige a UN integrante (el siguiente en su orden de turno, o su capitán la primera vez) con su reloj; correcta = se queda el banco; incorrecta o tiempo = el banco se queda con la familia original. Sin robo configurado: la ronda cierra y los puntos van a la familia que jugaba.
4. **Cierre de ronda automático**: si se revelan todas las respuestas o termina el robo, los puntos (banco × multiplicador) se asignan solos a la familia que corresponde y se muestra un resumen ("Los Reyes suman 120 puntos").
5. **Entre rondas** (config `entreRondas`): `'auto'` = tras `entreSeg` segundos con cuenta regresiva visible empieza sola la siguiente ronda (empezando por su cara a cara), con botones "Pausar/Continuar" y "Siguiente ya"; `'manual'` = el resumen espera el botón "Siguiente ronda" del anfitrión.
6. **Modo libre** (config `modoGuiado`, por defecto `true`): si es `false` todo vuelve a ser manual como hoy (relojes, strikes, repartir y siguiente por botón). Los botones manuales siguen disponibles también en modo guiado como correcciones (deshacer: "Quitar último strike" ya existe o se agrega si hace falta).
7. Fin de partida y ronda final: sin cambios; al terminar la última ronda se pasa a la pantalla final como hoy.

### Motor (funciones puras, RED primero)
`jugadorActual(g)` -> {equipo, familia, jugador|null, posicion}; `avanzarJugador(g)`; el turno del jugador se guarda en `g.turnoJ = {equipo, pos}` y se reinicia al terminar el cara a cara (`decidirCara` fija la familia que juega y el jugador inicial) y al abrir el robo (`g.robo = {equipo, pos}`); `tiempoAgotado(g)` (strike por tiempo en turno normal o fallo del robo); `cerrarRondaAuto(g)` -> {equipo, puntos} o null; `resumenRonda(g)`; extender `pasoActual`/`queSigue` con jugador, segundos y resumen. Compatibilidad: sin integrantes todo funciona a nivel familia.

### UI
- Host: el reloj de turno corre solo (misma infraestructura de reloj del cara a cara; broadcast a la TV con `reloj`), muestra "Turno de Ana (Los Reyes)" y el siguiente; botones de juicio grandes; botón principal contextual; resumen de ronda con cuenta regresiva y Pausar/Continuar/Siguiente ya; config: `modoGuiado`, `entreRondas`, `entreSeg` (ya existen los dos últimos) con textos claros.
- TV: jugador en turno resaltado junto al marcador (reusar el estilo de tarjetas del podio), reloj en la píldora, banner de resumen de ronda y cuenta regresiva; strike y robo con los avisos existentes; barra de pasos y "qué sigue" actualizados.
- Celulares: sin cambios obligatorios (opcional: "Es tu turno" al jugador en turno si se registró desde ese celular).
- Diseño: sin encimados (auditoría 0), espacios generosos, TV 720p sin scroll; iconos del set existente.

### Pruebas
- Unitarias de todo lo del motor. e2e nuevo `web/juegos/cien-mexicanos/test/e2e/juego-guiado.mjs`: ronda completa guiada (turnos por integrante, tiempo agotado = strike, 3 strikes -> robo -> cierre -> resumen -> siguiente ronda automática y manual), modo libre sin automatismos, tiempos cortos configurados para que sea rápido. Los e2e existentes deben pasar (poner `modoGuiado:false` o `entreRondas:'manual'` en ellos solo si es necesario y explicarlo).


## E4 — Especificación (ronda final: jugadores del registro y "pasar y volver")
Petición del usuario (probando E3): "en la ronda final, si le queda tiempo, ¿puede regresar a la pregunta que pasó?". Hoy "No sabe/pasar" fija 0 puntos y avanza sin volver.
- **Pasar y volver:** nuevo botón "Pasar (volver después)": la pregunta queda pendiente (`f.resp[jugador][i]` sin definir) y el turno sigue con la siguiente sin responder; tras la última, si hay pendientes y queda tiempo, se regresa a la primera pendiente (en orden) y así hasta que no queden o se acabe el tiempo (lo pendiente suma 0). "No sabe (0 puntos)" se conserva como respuesta definitiva en 0. La regla del jugador 2 (no repetir la respuesta del 1 en la misma pregunta) se mantiene. Cuando ya no hay pendientes el turno termina solo.
- **Jugadores desde el registro:** al ofrecer la ronda final la familia ganadora elige sus 2 jugadores de su lista de integrantes (por defecto los dos primeros del orden, capitán primero); el anfitrión puede cambiarlos con selectores en la pantalla "listo"; sin integrantes sigue como "jugador 1/2". La TV y el anfitrión muestran sus nombres ("Ana" / "Beto") en lugar de "jugador 1/2".
- **TV:** las preguntas pasadas se marcan como pendientes (ícono/etiqueta "pasada") y la fila actual salta de nuevo a ellas; el reloj sigue igual.
- Pruebas: unitarias del motor primero (RED), e2e nuevo `ronda-final-pasar.mjs` (pasar, volver, repetida del jugador 2, tiempo agotado con pendientes en 0, nombres elegidos) y los existentes (ronda-final 22) en verde; auditoría de diseño 0 hallazgos (agregar estados).
