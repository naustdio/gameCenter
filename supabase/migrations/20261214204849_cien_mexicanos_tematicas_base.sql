insert into cien_mexicanos.tematicas (slug, nombre) values
  ('futbol', 'Fútbol'), ('deportes', 'Deportes'), ('comida', 'Comida y bebida'), ('musica', 'Música'),
  ('cine-tv', 'Cine y TV'), ('historia', 'Historia'), ('geografia', 'Geografía'), ('naturaleza', 'Naturaleza'),
  ('animales', 'Animales'), ('tecnologia', 'Tecnología'), ('hogar', 'Hogar'), ('familia', 'Familia y relaciones'),
  ('vida-cotidiana', 'Vida cotidiana'), ('economia', 'Economía'), ('cuerpo-salud', 'Cuerpo y salud'),
  ('transporte', 'Transporte'), ('turismo', 'Turismo'), ('cultura-general', 'Cultura general')
on conflict (slug) do nothing;
