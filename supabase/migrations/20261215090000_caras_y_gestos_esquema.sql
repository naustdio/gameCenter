-- Game Center · juego "Caras y Gestos" (esquema caras_y_gestos)
-- Lectura pública solo de palabras aprobadas; escritura solo para quien tenga app_metadata.role = 'admin'.

create schema if not exists caras_y_gestos;

create table caras_y_gestos.categorias (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  nombre text not null check (length(btrim(nombre)) > 0),
  created_at timestamptz not null default now()
);

create table caras_y_gestos.palabras (
  id uuid primary key default gen_random_uuid(),
  texto text not null check (length(btrim(texto)) between 2 and 60),
  categoria_id uuid references caras_y_gestos.categorias (id) on delete restrict,   -- obligatoria para aprobar (lo valida el trigger)
  dificultad text not null check (dificultad in ('facil', 'media', 'dificil')),
  tipo text not null default 'general' check (tipo in ('general', 'cara')),
  emoji text check (emoji is null or length(btrim(emoji)) between 1 and 16),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  origen text not null default 'manual' check (origen in ('manual', 'ia', 'migracion')),
  fuentes jsonb not null default '[]'::jsonb check (jsonb_typeof(fuentes) = 'array'),
  confianza text check (confianza in ('alta', 'media', 'baja')),
  nota text check (length(nota) <= 500),
  creada_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  aprobada_at timestamptz,
  check (tipo = 'cara' or emoji is null)   -- solo las caras llevan emoji
);
create unique index palabras_texto_unico on caras_y_gestos.palabras (lower(btrim(texto)));
create index palabras_estado_idx on caras_y_gestos.palabras (estado);
create index palabras_categoria_idx on caras_y_gestos.palabras (categoria_id);
create index palabras_creada_por_idx on caras_y_gestos.palabras (creada_por);

-- Autorización: solo app_metadata (nunca user_metadata, que el usuario puede editar).
create function caras_y_gestos.es_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) $$;

-- Aprobar exige categoría y, si es una cara, su emoji; registra la fecha.
create function caras_y_gestos.validar_aprobacion() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.estado = 'aprobada' and old.estado is distinct from 'aprobada' then
    if new.categoria_id is null then
      raise exception 'Para aprobar, la palabra necesita una categoría' using errcode = 'check_violation';
    end if;
    if new.tipo = 'cara' and (new.emoji is null or length(btrim(new.emoji)) = 0) then
      raise exception 'Para aprobar, una cara necesita su emoji' using errcode = 'check_violation';
    end if;
    new.aprobada_at := now();
  end if;
  return new;
end $$;

create trigger palabras_validar_aprobacion
  before update of estado on caras_y_gestos.palabras
  for each row execute function caras_y_gestos.validar_aprobacion();

-- RLS
alter table caras_y_gestos.categorias enable row level security;
alter table caras_y_gestos.palabras enable row level security;

-- Una sola política de lectura por tabla (el administrador también ve lo no aprobado) y políticas de
-- escritura separadas, para evitar políticas permisivas duplicadas sobre SELECT.
create policy categorias_lectura on caras_y_gestos.categorias for select to anon, authenticated using (true);
create policy categorias_insertar on caras_y_gestos.categorias for insert to authenticated with check ((select caras_y_gestos.es_admin()));
create policy categorias_actualizar on caras_y_gestos.categorias for update to authenticated
  using ((select caras_y_gestos.es_admin())) with check ((select caras_y_gestos.es_admin()));
create policy categorias_borrar on caras_y_gestos.categorias for delete to authenticated using ((select caras_y_gestos.es_admin()));

create policy palabras_lectura on caras_y_gestos.palabras for select to anon, authenticated
  using (estado = 'aprobada' or (select caras_y_gestos.es_admin()));
create policy palabras_insertar on caras_y_gestos.palabras for insert to authenticated with check ((select caras_y_gestos.es_admin()));
create policy palabras_actualizar on caras_y_gestos.palabras for update to authenticated
  using ((select caras_y_gestos.es_admin())) with check ((select caras_y_gestos.es_admin()));
create policy palabras_borrar on caras_y_gestos.palabras for delete to authenticated using ((select caras_y_gestos.es_admin()));

-- Permisos de la API de datos (RLS decide qué filas)
grant usage on schema caras_y_gestos to anon, authenticated, service_role;
grant select on all tables in schema caras_y_gestos to anon, authenticated;
grant insert, update, delete on all tables in schema caras_y_gestos to authenticated;
grant all on all tables in schema caras_y_gestos to service_role;
