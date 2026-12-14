begin;
select plan(12);

-- datos de prueba (como propietario)
insert into cien_mexicanos.preguntas (id, titulo, estado)
values ('00000000-0000-0000-0000-0000000000a1', 'Pregunta pendiente de prueba', 'pendiente');

select ok((select count(*) from cien_mexicanos.preguntas where estado = 'aprobada') >= 100, 'el banco inicial está cargado y aprobado');
select ok((select count(*) from cien_mexicanos.tematicas) >= 15, 'hay temáticas base');

-- anónimo
set local role anon;
select is((select count(*)::int from cien_mexicanos.preguntas where estado <> 'aprobada'), 0, 'anon no ve preguntas no aprobadas');
select is((select count(*)::int from cien_mexicanos.respuestas where pregunta_id = '00000000-0000-0000-0000-0000000000a1'), 0, 'anon no ve respuestas de preguntas no aprobadas');
select ok((select count(*) from cien_mexicanos.preguntas) >= 100, 'anon lee las preguntas aprobadas');
select throws_ok($$insert into cien_mexicanos.preguntas (titulo) values ('Pregunta intrusa de anon')$$, '42501', null, 'anon no puede insertar');

-- autenticado sin rol admin (incluso con user_metadata falso)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{},"user_metadata":{"role":"admin"}}';
select throws_ok($$insert into cien_mexicanos.preguntas (titulo) values ('Pregunta de usuario normal')$$, '42501', null, 'usuario normal no inserta aunque user_metadata diga admin');
select is((select count(*)::int from cien_mexicanos.preguntas where estado <> 'aprobada'), 0, 'usuario normal no ve pendientes');
update cien_mexicanos.preguntas set estado = 'rechazada' where id = '00000000-0000-0000-0000-0000000000a1';
reset role;
select is((select estado from cien_mexicanos.preguntas where id = '00000000-0000-0000-0000-0000000000a1'), 'pendiente', 'usuario normal no modifica nada');

-- administrador (app_metadata.role = admin)
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{"role":"admin"}}';
select throws_ok($$update cien_mexicanos.preguntas set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000a1'$$, '23514', null, 'no se aprueba sin 5 respuestas');
insert into cien_mexicanos.respuestas (pregunta_id, orden, texto, puntos)
select '00000000-0000-0000-0000-0000000000a1', o, 'resp ' || o, 60 - o * 10 from generate_series(1, 5) o;
select lives_ok($$update cien_mexicanos.preguntas set estado = 'aprobada' where id = '00000000-0000-0000-0000-0000000000a1'$$, 'admin aprueba con 5 respuestas ordenadas');
select ok((select aprobada_at is not null from cien_mexicanos.preguntas where id = '00000000-0000-0000-0000-0000000000a1'), 'la aprobación registra la fecha');

select * from finish();
rollback;
