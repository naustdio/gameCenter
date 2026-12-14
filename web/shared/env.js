// Conexión al Game Center (Supabase). La clave publicable es pública por diseño: la protección está en las políticas RLS.
// Para otro servidor, cambia estos valores (nunca pongas aquí la service_role).
export const ENV = {
  url: 'http://127.0.0.1:55321',
  key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',   // clave publicable LOCAL de `supabase status` (vacío = solo datos locales)
  timeoutMs: 4000,
};
