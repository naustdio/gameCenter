begin;
select plan(8);

insert into game_center.juegos (slug, nombre, ruta, activo) values ('inactivo-prueba', 'Juego inactivo', 'juegos/inactivo-prueba/', false);

set local role anon;
select ok((select count(*) from game_center.juegos where activo) >= 1, 'anon ve los juegos activos');
select is((select count(*)::int from game_center.juegos where not activo), 0, 'anon no ve juegos inactivos');
select throws_ok($$insert into game_center.juegos (slug, nombre, ruta) values ('intruso','x','juegos/intruso/')$$, '42501', null, 'anon no inserta');
select throws_ok($$select * from game_center.ia_proveedores$$, '42501', null, 'anon sigue sin ver la configuración de IA');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{},"user_metadata":{"role":"admin"}}';
select throws_ok($$insert into game_center.juegos (slug, nombre, ruta) values ('intruso2','x','juegos/intruso2/')$$, '42501', null, 'usuario normal no inserta aunque user_metadata diga admin');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{"role":"admin"}}';
select is((select count(*)::int from game_center.juegos where not activo), 1, 'admin ve también los inactivos');
select lives_ok($$update game_center.juegos set activo = true where slug = 'inactivo-prueba'$$, 'admin actualiza');
select throws_ok($$insert into game_center.juegos (slug, nombre, ruta) values ('Mala Ruta','x','sin-barra')$$, '23514', null, 'la base valida el formato de slug y ruta');

select * from finish();
rollback;
