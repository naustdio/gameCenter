begin;
select plan(24);

-- datos de prueba (como propietario)
insert into caras_y_gestos.categorias (id, slug, nombre) values ('00000000-0000-0000-0000-0000000000c1', 'prueba-cg', 'Prueba');
insert into caras_y_gestos.palabras (id, texto, categoria_id, dificultad, tipo, estado)
values ('00000000-0000-0000-0000-0000000000b1', 'Palabra pendiente de prueba', '00000000-0000-0000-0000-0000000000c1', 'facil', 'general', 'pendiente');
insert into caras_y_gestos.palabras (id, texto, dificultad, tipo, estado)
values ('00000000-0000-0000-0000-0000000000b2', 'Palabra sin categoría', 'media', 'general', 'pendiente');
insert into caras_y_gestos.palabras (id, texto, categoria_id, dificultad, tipo, estado)
values ('00000000-0000-0000-0000-0000000000b3', 'Cara pendiente sin emoji', '00000000-0000-0000-0000-0000000000c1', 'facil', 'cara', 'pendiente');

-- banco inicial (migración)
select ok((select count(*) from caras_y_gestos.palabras where estado = 'aprobada' and origen = 'migracion' and tipo = 'general') >= 150, 'el banco inicial tiene al menos 150 palabras generales aprobadas');
select ok((select count(*) from caras_y_gestos.palabras where estado = 'aprobada' and origen = 'migracion' and tipo = 'cara' and emoji is not null) >= 30, 'el banco inicial tiene al menos 30 caras con emoji');
select ok((select count(*) from caras_y_gestos.categorias) >= 8, 'hay al menos 8 categorías');
select ok((select min(n) >= 40 from (select count(*) n from caras_y_gestos.palabras where estado = 'aprobada' and tipo = 'general' group by dificultad) x), 'las tres dificultades están balanceadas (al menos 40 cada una)');
select is((select count(*)::int from game_center.juegos where slug = 'caras-y-gestos' and esquema = 'caras_y_gestos' and ruta = 'juegos/caras-y-gestos/'), 1, 'el juego está en el catálogo');
select is((select count(*)::int from game_center.ia_reglas where juego = 'caras_y_gestos' and activa and version = 1), 1, 'hay reglas de IA activas v1');

-- anónimo
set local role anon;
select is((select count(*)::int from caras_y_gestos.palabras where estado <> 'aprobada'), 0, 'anon no ve palabras no aprobadas');
select ok((select count(*) from caras_y_gestos.palabras) >= 180, 'anon lee las palabras aprobadas');
select ok((select count(*) from caras_y_gestos.categorias) >= 8, 'anon lee las categorías');
select throws_ok($$insert into caras_y_gestos.palabras (texto, dificultad) values ('Palabra intrusa', 'facil')$$, '42501', null, 'anon no puede insertar palabras');
select throws_ok($$insert into caras_y_gestos.categorias (slug, nombre) values ('intrusa', 'Intrusa')$$, '42501', null, 'anon no puede insertar categorías');

-- autenticado sin rol admin (incluso con user_metadata falso)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{},"user_metadata":{"role":"admin"}}';
select throws_ok($$insert into caras_y_gestos.palabras (texto, dificultad) values ('Palabra de usuario normal', 'facil')$$, '42501', null, 'usuario normal no inserta aunque user_metadata diga admin');
select is((select count(*)::int from caras_y_gestos.palabras where estado <> 'aprobada'), 0, 'usuario normal no ve pendientes');
update caras_y_gestos.palabras set estado = 'rechazada' where id = '00000000-0000-0000-0000-0000000000b1';
reset role;
select is((select estado from caras_y_gestos.palabras where id = '00000000-0000-0000-0000-0000000000b1'), 'pendiente', 'usuario normal no modifica nada');

-- administrador (app_metadata.role = admin)
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{"role":"admin"}}';
select is((select count(*)::int from caras_y_gestos.palabras where estado = 'pendiente'), 3, 'admin ve las pendientes');
select throws_ok($$update caras_y_gestos.palabras set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000b2'$$, '23514', null, 'no se aprueba una palabra sin categoría');
select throws_ok($$update caras_y_gestos.palabras set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000b3'$$, '23514', null, 'no se aprueba una cara sin emoji');
select throws_ok($$insert into caras_y_gestos.palabras (texto, dificultad, tipo, emoji) values ('Palabra con emoji', 'facil', 'general', '😀')$$, '23514', null, 'una palabra general no lleva emoji');
select throws_ok($$insert into caras_y_gestos.palabras (texto, dificultad) values ('x', 'facil')$$, '23514', null, 'el texto necesita al menos 2 caracteres');
select throws_ok($$insert into caras_y_gestos.palabras (texto, dificultad) values ('  PALABRA pendiente DE prueba ', 'facil')$$, '23505', null, 'no se repite una palabra (sin importar mayúsculas ni espacios)');
select lives_ok($$update caras_y_gestos.palabras set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000b1'$$, 'admin aprueba una palabra completa');
select ok((select aprobada_at is not null from caras_y_gestos.palabras where id = '00000000-0000-0000-0000-0000000000b1'), 'la aprobación registra la fecha');
update caras_y_gestos.palabras set emoji = '😮', tipo = 'cara' where id = '00000000-0000-0000-0000-0000000000b3';
select lives_ok($$update caras_y_gestos.palabras set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000b3'$$, 'admin aprueba una cara con emoji');
select lives_ok($$insert into caras_y_gestos.categorias (slug, nombre) values ('otra-prueba', 'Otra')$$, 'admin crea categorías');

select * from finish();
rollback;
