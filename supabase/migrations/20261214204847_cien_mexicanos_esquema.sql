-- Game Center · juego "100 Mexicanos Dijeron" (esquema cien_mexicanos)
-- Lectura pública solo de preguntas aprobadas; escritura solo para quien tenga app_metadata.role = 'admin'.

create schema if not exists cien_mexicanos;

create table cien_mexicanos.tematicas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  nombre text not null check (length(btrim(nombre)) > 0),
  created_at timestamptz not null default now()
);

create table cien_mexicanos.preguntas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) between 5 and 300),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  origen text not null default 'manual' check (origen in ('manual', 'ia', 'migracion')),
  fuentes jsonb not null default '[]'::jsonb check (jsonb_typeof(fuentes) = 'array'),
  creada_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  aprobada_at timestamptz
);
create unique index preguntas_titulo_unico on cien_mexicanos.preguntas (lower(btrim(titulo)));
create index preguntas_estado_idx on cien_mexicanos.preguntas (estado);
create index preguntas_creada_por_idx on cien_mexicanos.preguntas (creada_por);

create table cien_mexicanos.respuestas (
  id uuid primary key default gen_random_uuid(),
  pregunta_id uuid not null references cien_mexicanos.preguntas (id) on delete cascade,
  orden smallint not null check (orden between 1 and 5),
  texto text not null check (length(btrim(texto)) between 1 and 80),
  puntos integer not null check (puntos > 0),
  unique (pregunta_id, orden)
);

create table cien_mexicanos.pregunta_tematica (
  pregunta_id uuid not null references cien_mexicanos.preguntas (id) on delete cascade,
  tematica_id uuid not null references cien_mexicanos.tematicas (id) on delete cascade,
  primary key (pregunta_id, tematica_id)
);
create index pregunta_tematica_tematica_idx on cien_mexicanos.pregunta_tematica (tematica_id);

-- Autorización: solo app_metadata (nunca user_metadata, que el usuario puede editar).
create function cien_mexicanos.es_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) $$;

-- Aprobar exige 5 respuestas con puntos de mayor a menor.
create function cien_mexicanos.validar_aprobacion() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  n integer;
  en_orden boolean;
begin
  if new.estado = 'aprobada' and old.estado is distinct from 'aprobada' then
    select count(*), coalesce(bool_and(prev is null or puntos <= prev), true)
      into n, en_orden
      from (select puntos, lag(puntos) over (order by orden) as prev
              from cien_mexicanos.respuestas where pregunta_id = new.id) r;
    if n <> 5 or not en_orden then
      raise exception 'Para aprobar, la pregunta necesita 5 respuestas con puntos de mayor a menor' using errcode = 'check_violation';
    end if;
    new.aprobada_at := now();
  end if;
  return new;
end $$;

create trigger preguntas_validar_aprobacion
  before update of estado on cien_mexicanos.preguntas
  for each row execute function cien_mexicanos.validar_aprobacion();

-- RLS
alter table cien_mexicanos.tematicas enable row level security;
alter table cien_mexicanos.preguntas enable row level security;
alter table cien_mexicanos.respuestas enable row level security;
alter table cien_mexicanos.pregunta_tematica enable row level security;

-- Una sola política de lectura por tabla (el administrador también ve lo no aprobado) y políticas de
-- escritura separadas, para evitar políticas permisivas duplicadas sobre SELECT.
create policy tematicas_lectura on cien_mexicanos.tematicas for select to anon, authenticated using (true);
create policy tematicas_insertar on cien_mexicanos.tematicas for insert to authenticated with check ((select cien_mexicanos.es_admin()));
create policy tematicas_actualizar on cien_mexicanos.tematicas for update to authenticated
  using ((select cien_mexicanos.es_admin())) with check ((select cien_mexicanos.es_admin()));
create policy tematicas_borrar on cien_mexicanos.tematicas for delete to authenticated using ((select cien_mexicanos.es_admin()));

create policy preguntas_lectura on cien_mexicanos.preguntas for select to anon, authenticated
  using (estado = 'aprobada' or (select cien_mexicanos.es_admin()));
create policy preguntas_insertar on cien_mexicanos.preguntas for insert to authenticated with check ((select cien_mexicanos.es_admin()));
create policy preguntas_actualizar on cien_mexicanos.preguntas for update to authenticated
  using ((select cien_mexicanos.es_admin())) with check ((select cien_mexicanos.es_admin()));
create policy preguntas_borrar on cien_mexicanos.preguntas for delete to authenticated using ((select cien_mexicanos.es_admin()));

create policy respuestas_lectura on cien_mexicanos.respuestas for select to anon, authenticated
  using ((select cien_mexicanos.es_admin())
         or exists (select 1 from cien_mexicanos.preguntas p where p.id = pregunta_id and p.estado = 'aprobada'));
create policy respuestas_insertar on cien_mexicanos.respuestas for insert to authenticated with check ((select cien_mexicanos.es_admin()));
create policy respuestas_actualizar on cien_mexicanos.respuestas for update to authenticated
  using ((select cien_mexicanos.es_admin())) with check ((select cien_mexicanos.es_admin()));
create policy respuestas_borrar on cien_mexicanos.respuestas for delete to authenticated using ((select cien_mexicanos.es_admin()));

create policy pregunta_tematica_lectura on cien_mexicanos.pregunta_tematica for select to anon, authenticated
  using ((select cien_mexicanos.es_admin())
         or exists (select 1 from cien_mexicanos.preguntas p where p.id = pregunta_id and p.estado = 'aprobada'));
create policy pregunta_tematica_insertar on cien_mexicanos.pregunta_tematica for insert to authenticated with check ((select cien_mexicanos.es_admin()));
create policy pregunta_tematica_actualizar on cien_mexicanos.pregunta_tematica for update to authenticated
  using ((select cien_mexicanos.es_admin())) with check ((select cien_mexicanos.es_admin()));
create policy pregunta_tematica_borrar on cien_mexicanos.pregunta_tematica for delete to authenticated using ((select cien_mexicanos.es_admin()));

-- Permisos de la API de datos (RLS decide qué filas)
grant usage on schema cien_mexicanos to anon, authenticated, service_role;
grant select on all tables in schema cien_mexicanos to anon, authenticated;
grant insert, update, delete on all tables in schema cien_mexicanos to authenticated;
grant all on all tables in schema cien_mexicanos to service_role;
