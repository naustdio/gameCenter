# cara-a-cara (rama juego/cien-mexicanos)
Plan: ~/.claude/plans/revisa-los-archivos-que-recursive-simon.md. Decisiones: zumbadores en celulares + teclado + botones del anfitrión; cada ronda y configurable; solo 2 familias.

Entrega 1 — cara a cara con anfitrión y teclado
- [x] T1 Motor (`engine.js`): iniciarCara, zumbar, responderCara, decidirCara, repetirCara, saltarCara + pruebas
- [x] T2 Configuración `caraACara` (cada / primera / no)
- [x] T3 Panel del anfitrión, teclas A/L, controles bloqueados durante el cara a cara
- [x] T4 Banner en la pantalla pública + sonido de zumbador (WebAudio)
- [x] T5 Pruebas de navegador (cara-a-cara.mjs) y regresión
Entrega 2 — zumbadores en celulares
- [ ] T6 Presencia con roles, `zumbador.html`, indicador de celulares conectados
- [ ] T7 Prueba con dos celulares aislados y documentación

Evidencia entrega 1: `node --test` 31/31 (11 pruebas nuevas del cara a cara); navegador real `cara-a-cara.mjs` 25/25 (anfitrión + TV aislados); regresión partida 28/28, sala en línea 21/21, Game Center 20/20. La TV cabe en 720p con el banner.
