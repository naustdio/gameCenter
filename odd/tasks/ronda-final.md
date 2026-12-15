# ronda-final (rama juego/cien-mexicanos)
Decisiones: la familia ganadora manda 2 jugadores a las mismas 5 preguntas (20 s y 25 s, meta 200, configurables); el anfitrión toca las respuestas; el jugador 2 no puede repetir las del 1; la TV oculta la columna del jugador 1 mientras juega el 2 y se revela todo al final; botón opcional "Ronda final" al terminar la partida.

- [x] T1 Motor (`engine.js`): iniciarFinal, empezarTurnoFinal, responderFinal, terminarTurnoFinal, revelarFinal, totalesFinal, saltarFinal + pruebas
- [x] T2 Configuración (ronda final sí/no, segundos J1/J2, meta, premio)
- [x] T3 Panel del anfitrión (pantalla `rfinal`), reloj del turno, botón en la pantalla final
- [x] T4 Pantalla pública: columnas por jugador, reloj, resultado; instantánea sin filtrar respuestas ocultas
- [x] T5 Pruebas de navegador (ronda-final.mjs) y regresión; documentación

Evidencia: `node --test` 40/40 (14 pruebas nuevas de la ronda final y la instantánea pública); navegador real `ronda-final.mjs` 22/22 (anfitrión + TV aislados, ganar el premio y no llegar a la meta); regresión: cara a cara 25, zumbadores 17, sala en línea 21, partida 28, Game Center 20. La TV cabe en 720p en todas las fases.
Sin probar: una TV física.
