begin;
select plan(7);

insert into game_center.ia_proveedores (id, nombre, tipo, base_url, modelo)
values ('00000000-0000-0000-0000-0000000000b1', 'Proveedor de prueba', 'openai_compat', 'https://api.example.com/v1', 'm');

-- anónimo: sin acceso
set local role anon;
select throws_ok($$select * from game_center.ia_proveedores$$, '42501', null, 'anon no lee proveedores');
select throws_ok($$select game_center.leer_secreto('00000000-0000-0000-0000-000000000000')$$, '42501', null, 'anon no puede leer secretos');

-- usuario normal: ve cero filas y no lee secretos
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{},"user_metadata":{"role":"admin"}}';
select is((select count(*)::int from game_center.ia_proveedores), 0, 'usuario normal no ve proveedores (aunque user_metadata diga admin)');
select throws_ok($$select game_center.leer_secreto('00000000-0000-0000-0000-000000000000')$$, '42501', null, 'usuario normal no lee secretos');
select throws_ok($$insert into game_center.ia_proveedores (nombre, tipo, base_url, modelo) values ('x','anthropic','https://a.b','m')$$, '42501', null, 'usuario normal no escribe');

-- administrador: puede leer la configuración pero tampoco los secretos directamente
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{"role":"admin"}}';
select ok(exists (select 1 from game_center.ia_proveedores where id = '00000000-0000-0000-0000-0000000000b1'), 'admin ve los proveedores');
select throws_ok($$select game_center.leer_secreto('00000000-0000-0000-0000-000000000000')$$, '42501', null, 'ni el admin lee secretos desde el navegador (solo el servidor)');

select * from finish();
rollback;
