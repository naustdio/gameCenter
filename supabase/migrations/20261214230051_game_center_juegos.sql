-- Catálogo de juegos del Game Center. Cualquiera ve los activos; solo el administrador los gestiona.
create table game_center.juegos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  descripcion text not null default '' check (length(descripcion) <= 300),
  ruta text not null check (ruta ~ '^[a-z0-9/_-]+/$'),            -- relativa al sitio, termina en "/": juegos/<slug>/
  imagen text check (imagen is null or imagen ~ '^[A-Za-z0-9/_.-]+$'),
  esquema text check (esquema is null or esquema ~ '^[a-z_]+$'),     -- esquema de Postgres del juego (informativo)
  activo boolean not null default true,
  orden integer not null default 0,
  created_at timestamptz not null default now()
);
create index juegos_activo_orden_idx on game_center.juegos (activo, orden);

alter table game_center.juegos enable row level security;

create policy juegos_lectura on game_center.juegos for select to anon, authenticated
  using (activo or (select game_center.es_admin()));
create policy juegos_insertar on game_center.juegos for insert to authenticated with check ((select game_center.es_admin()));
create policy juegos_actualizar on game_center.juegos for update to authenticated
  using ((select game_center.es_admin())) with check ((select game_center.es_admin()));
create policy juegos_borrar on game_center.juegos for delete to authenticated using ((select game_center.es_admin()));

-- El catálogo es público: el esquema debe ser visible para anon (las demás tablas de game_center siguen sin permiso para anon).
grant usage on schema game_center to anon;
grant select on game_center.juegos to anon, authenticated;
grant insert, update, delete on game_center.juegos to authenticated;
grant all on game_center.juegos to service_role;

insert into game_center.juegos (slug, nombre, descripcion, ruta, imagen, esquema, orden) values
  ('cien-mexicanos', '100 Mexicanos Dijeron',
   'El concurso familiar de encuestas: dos familias, cinco respuestas, tres strikes. Presencial, con pantalla pública para la TV.',
   'juegos/cien-mexicanos/', 'juegos/cien-mexicanos/img/logo-100.png', 'cien_mexicanos', 1);
