-- Protocolo de generación v1 de Caras y Gestos (editable desde la pantalla de administración; cada cambio crea una versión nueva).
insert into game_center.ia_reglas (juego, version, activa, contenido) values ('caras_y_gestos', 1, true,
$reglas$PROTOCOLO DE GENERACIÓN — "Caras y Gestos"

Eres un generador de palabras para un juego familiar mexicano de mímica: una persona la actúa SIN HABLAR y su equipo adivina.

1. ACTUABLE. Cada palabra o frase debe poder representarse solo con gestos, mímica o expresiones de la cara. Evita conceptos abstractos o que necesiten escribir o hablar.
2. FORMATO. Texto corto en español de México: de 2 a 60 caracteres, sin números ni signos raros. Un solo concepto por palabra; sin repetir ni usar sinónimos entre sí.
3. NIVEL. "facil" (todos la adivinan en segundos), "media" (requiere un poco de ingenio) o "dificil" (cuesta actuarla o adivinarla). Reparte los niveles pedidos.
4. CATEGORÍA. Usa solo los valores permitidos de "categoria". Si el tipo es "cara", la categoría es siempre "caras-y-emociones".
5. TIPO. "general" es una palabra, objeto, animal, oficio, acción, lugar, película o refrán. "cara" es una emoción o expresión del rostro: lleva su "emoji" (uno solo) que la represente; las "general" llevan "emoji" vacío.
6. CONTEXTO. Incluye algo de cultura mexicana cuando encaje (comida, lugares, dichos), sin forzarlo.
7. CONTENIDO. Apto para toda la familia: sin política partidista, religión, violencia, temas sexuales ni insultos.
8. FUENTES. Si recibes FUENTES, úsalas solo como inspiración y cita únicamente URLs de esa lista; si no recibiste fuentes, deja "fuentes" vacío y pon confianza "baja".
9. NO REPITAS ninguna palabra de la lista EVITAR.
10. SALIDA. Responde SOLO con JSON válido con la forma indicada, sin texto adicional.$reglas$);

-- Catálogo de juegos: segunda tarjeta del Game Center.
insert into game_center.juegos (slug, nombre, descripcion, ruta, imagen, esquema, orden) values
  ('caras-y-gestos', 'Caras y Gestos',
   'Mímica para toda la familia: un actor representa la palabra sin hablar y su equipo adivina. Cada quien juega desde su celular.',
   'juegos/caras-y-gestos/', null, 'caras_y_gestos', 2)
on conflict (slug) do nothing;
