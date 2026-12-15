# auditoria-diseno (rama plataforma/diseno)
Petición: revisar la consistencia de diseño y los componentes encimados o sin espacio, en todo el Game Center.
Método: `web/test/e2e/auditoria-diseno.mjs` recorre 78 estados (catálogo, administraciones, juego, pantalla pública, zumbador, ronda final) en escritorio (1280×800, TV 1280×720) y celular (390×844); mide encimados, desbordes, texto recortado, botones pegados (<6 px), relleno lateral y áreas táctiles (<38 px); toma capturas.

Hallazgos de la primera ronda (69) y su corrección:
- Barras de acciones de las dos administraciones: botones pegados a 3 px en escritorio y encimados/cortados en celular → `.barra-admin` (flex con separación y ajuste de línea).
- Pantalla pública: el botón "Haz clic para activar el sonido" tapaba la fila de strikes → espacio reservado abajo.
- Relojes de la pantalla pública (`#reloj`, `#rfp-reloj`) flotaban encima del total y del mensaje → ahora van dentro del diseño (centro / encabezado).
- Tablero del anfitrión: número y respuesta se montaban sobre el borde → una sola línea, filas más altas en celular.
- Configuración: el `gap` de grid no aplica dentro de `<details>`, por lo que los campos quedaban pegados → separación explícita; leyenda de `fieldset`, selector de color y rango alineados.
- Áreas táctiles de 44 px en celular; etiquetas de selectores acortadas para que no se corten.
- Tabla del anfitrión en la ronda final compacta en celular.

Resultado: 2.ª ronda 78 estados / 0 hallazgos; regresión: partida 28, sala en línea 21, cara a cara 25, zumbadores 17, ronda final 22, Game Center 20; `node --test` 40/40.
Pendiente (no se tocó, decisión de diseño): los iconos son símbolos de texto (✗ ✓ ⏱ 📺 📱 🏆 🔔); una librería de iconos daría un trazo uniforme.
