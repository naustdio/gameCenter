# flujo-guiado (rama juego/cien-mexicanos-flujo)
Objetivo: que 100 Mexicanos Dijeron lleve un flujo y ritmo guiado (barra de pasos, relojes que corren solos), en lugar de depender de acciones manuales del anfitrión. "Modo libre" conserva el control manual.

## Decisiones del usuario
- Registro: dos modos (anfitrión en la computadora, o cada jugador desde su celular con el código de sala); nombres de integrantes y capitán por familia.
- Cara a cara: capitanes; quien zumba tiene 5 s; si falla o se acaba, el otro capitán 5 s; si nadie acierta, nadie suma y pasan los SIGUIENTES integrantes de cada familia con la misma pregunta (regla de Family Feud; configurable). Agotados los integrantes, el anfitrión decide.
- Entre rondas: configurable, automático (resumen 5 s + cuenta regresiva, con pausa/continuar) o manual (botón del anfitrión).
- Orden: 1 iconos, 2 registro + cara a cara guiado, 3 juego guiado (turnos por integrante, strikes automáticos, robo, puntos), 4 ronda final con jugadores del registro. Cada entrega la prueba el usuario antes de seguir.

## Tareas
- [x] E1 Iconos (Phosphor regular 2.1.1, sprite web/shared/iconos.svg; e2e 28+21+25+17+22+20, auditoría 0 hallazgos): librería de iconos de trazo uniforme, copiada al proyecto (sin internet), reemplaza ✗ ✓ ⏱ 📺 📱 🏆 🔔 etc. en todas las pantallas.
- [ ] E2 Registro con nombres + barra de pasos + cara a cara guiado con relojes de 5 s.
- [ ] E3 Juego guiado: turnos por integrante, strikes por tiempo/error, robo, puntos y siguiente ronda (auto/manual).
- [ ] E4 Ronda final con jugadores elegidos del registro.
Ruta: E1 delegada a un escritor (muchos archivos). Pruebas: auditoria-diseno.mjs 0 hallazgos + suites e2e en verde.
