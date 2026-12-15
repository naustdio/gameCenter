// Conexión al Game Center (Supabase). La clave publicable es pública por diseño: la protección está en las políticas RLS.
// En desarrollo la URL sale del nombre con que abres el sitio (localhost o la IP de tu red), para que otros dispositivos
// (TV, tablet) también lleguen al servidor. En producción, cambia `produccion` (nunca pongas aquí la service_role).
const host = globalThis.location?.hostname ?? '127.0.0.1';
const esDesarrollo = host === 'localhost' || host.endsWith('.local') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
const produccion = null;   // p. ej. 'https://xxxx.supabase.co'

export const ENV = {
  url: esDesarrollo || !produccion ? `${globalThis.location?.protocol ?? 'http:'}//${host}:55321` : produccion,
  key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',   // clave publicable LOCAL de `supabase status` (vacío = solo datos locales)
  timeoutMs: 4000,
};
