-- Game Center · configuración de IA compartida por todos los juegos.
-- Las llaves de API NUNCA se guardan aquí: van cifradas en Supabase Vault y solo las lee el servidor (service_role).
-- Las tablas solo se leen con rol admin; todas las escrituras pasan por la función Edge `ia` (que verifica al admin).

create schema if not exists game_center;

create function game_center.es_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) $$;

create table game_center.ia_proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(btrim(nombre)) between 1 and 40),
  tipo text not null check (tipo in ('openai_compat', 'anthropic')),
  base_url text not null check (base_url ~ '^https?://'),
  modelo text not null check (length(btrim(modelo)) between 1 and 100),
  secret_id uuid,                                   -- id del secreto en vault.secrets (no es la llave)
  activo boolean not null default true,
  predeterminado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ia_proveedores_un_predeterminado on game_center.ia_proveedores (predeterminado) where predeterminado;

create table game_center.ia_buscadores (
  id uuid primary key default gen_random_uuid(),
  tipo text not null unique check (tipo in ('tavily', 'brave')),
  secret_id uuid,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table game_center.ia_reglas (
  id uuid primary key default gen_random_uuid(),
  juego text not null check (juego ~ '^[a-z_]+$'),
  version integer not null check (version > 0),
  contenido text not null check (length(contenido) between 50 and 8000),
  activa boolean not null default false,
  created_at timestamptz not null default now(),
  unique (juego, version)
);
create unique index ia_reglas_una_activa on game_center.ia_reglas (juego) where activa;

create table game_center.ia_generaciones (
  id uuid primary key default gen_random_uuid(),
  juego text not null,
  proveedor text,
  modelo text,
  buscador text,
  pedidas integer not null default 0,
  creadas integer not null default 0,
  error text,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index ia_generaciones_juego_fecha_idx on game_center.ia_generaciones (juego, created_at);
create index ia_generaciones_user_idx on game_center.ia_generaciones (user_id);

alter table game_center.ia_proveedores enable row level security;
alter table game_center.ia_buscadores enable row level security;
alter table game_center.ia_reglas enable row level security;
alter table game_center.ia_generaciones enable row level security;

create policy ia_proveedores_admin on game_center.ia_proveedores for select to authenticated using ((select game_center.es_admin()));
create policy ia_buscadores_admin on game_center.ia_buscadores for select to authenticated using ((select game_center.es_admin()));
create policy ia_reglas_admin on game_center.ia_reglas for select to authenticated using ((select game_center.es_admin()));
create policy ia_generaciones_admin on game_center.ia_generaciones for select to authenticated using ((select game_center.es_admin()));

-- Acceso a secretos: solo service_role. SECURITY DEFINER con EXECUTE revocado a todos los demás roles.
create function game_center.guardar_secreto(p_nombre text, p_valor text, p_descripcion text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_nombre;
  if v_id is null then
    v_id := vault.create_secret(p_valor, p_nombre, p_descripcion);
  else
    perform vault.update_secret(v_id, p_valor, p_nombre, p_descripcion);
  end if;
  return v_id;
end $$;

create function game_center.leer_secreto(p_id uuid) returns text
language sql security definer stable set search_path = ''
as $$ select decrypted_secret from vault.decrypted_secrets where id = p_id $$;

create function game_center.borrar_secreto(p_id uuid) returns void
language sql security definer set search_path = ''
as $$ delete from vault.secrets where id = p_id $$;

revoke all on function game_center.guardar_secreto(text, text, text) from public, anon, authenticated;
revoke all on function game_center.leer_secreto(uuid) from public, anon, authenticated;
revoke all on function game_center.borrar_secreto(uuid) from public, anon, authenticated;
grant execute on function game_center.guardar_secreto(text, text, text) to service_role;
grant execute on function game_center.leer_secreto(uuid) to service_role;
grant execute on function game_center.borrar_secreto(uuid) to service_role;

grant usage on schema game_center to authenticated, service_role;
grant select on all tables in schema game_center to authenticated;
grant all on all tables in schema game_center to service_role;
