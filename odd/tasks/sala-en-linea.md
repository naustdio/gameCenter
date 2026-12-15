# sala-en-linea (rama juego/cien-mexicanos)
Objetivo: la pantalla pública de 100 Mexicanos Dijeron en OTRO dispositivo (TV, tablet) con un código de sala, sin depender de que esté en la misma computadora.

Decisiones: transporte Supabase Realtime (broadcast + presence) detrás de la misma interfaz de canal que ya usa el juego; el cliente de Supabase se guarda en `shared/vendor/` para que funcione solo con la red local; código de sala de 6 caracteres (las salas locales siguen con 4 letras).

- [x] T1 `shared/env.js` deriva la URL del servidor del nombre con que se abre el sitio (localhost, IP de la red) y `shared/gc.js` carga el cliente desde `vendor/`
- [x] T2 `channel.js`: canal Realtime + presencia + estado de conexión; el canal local pasa a usar la misma API
- [x] T3 Anfitrión: opción "Pantalla pública: en esta computadora / en otro dispositivo", panel con código y enlace
- [x] T4 Pantalla pública: entrar con código, estado de conexión, reconexión
- [x] T5 Pruebas: unitarias del código de sala; navegador con DOS contextos aislados (prueba que viaja por Realtime y no por BroadcastChannel)
- [x] T6 Documentación

Límite conocido: el código de sala es el único control de acceso; quien lo conozca puede enviar mensajes a esa sala. Es aceptable para una sala familiar; se documenta.

Evidencia: `node --test` 20/20 (engine + canal); navegador real con DOS contextos aislados 21/21, por `127.0.0.1` y por la IP de la red (`192.168.x.x`); regresión: partida local 28/28 y Game Center 20/20.
Hallazgos corregidos en el camino: (1) en Realtime el anfitrión debe registrarse en la presencia o nunca recibe el estado inicial; (2) `crypto.randomUUID` y el portapapeles no existen en `http://IP` (contexto no seguro); (3) el giro 3D de las respuestas desborda unos px al animar, la pantalla pública no se desplaza.
Sin probar: una TV física real (solo la misma computadora por IP de red).
