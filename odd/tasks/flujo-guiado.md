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
- [ ] E3 Juego guiado: turnos por integrante, strikes por tiempo/error, robo, puntos y siguiente ronda (auto/manual).
- [ ] E4 Ronda final con jugadores elegidos del registro.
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
