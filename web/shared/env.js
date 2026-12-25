// Conexión al Game Center (Supabase). La clave publicable es pública por diseño: la protección está en las políticas RLS.
// En desarrollo la URL sale del nombre con que abres el sitio (localhost o la IP de tu red), para que otros dispositivos
// (TV, tablet) también lleguen al servidor. En producción, cambia `produccion` (nunca pongas aquí la service_role).
const host = globalThis.location?.hostname ?? '127.0.0.1';
const esDesarrollo = host === 'localhost' || host.endsWith('.local') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
// En producción pega aquí la URL y la clave PUBLICABLE (sb_publishable_…) del proyecto en la nube (Supabase → Project Settings → API Keys).
// La clave publicable es pública por diseño; la service_role / secret key jamás va en este archivo.
const produccion = { url: 'https://rdilttkbhsskcydetklu.supabase.co', key: 'sb_publishable_oVBtWA8rUpgZ30Rb2a9LnQ_pB59fd1l' };   // clave publicable: pública por diseño

const local = { url: `${globalThis.location?.protocol ?? 'http:'}//${host}:55321`, key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH' };   // clave publicable LOCAL de `supabase status`
const usaLocal = esDesarrollo || !produccion;

export const ENV = {
  url: usaLocal ? local.url : produccion.url,
  key: usaLocal ? local.key : produccion.key,
  timeoutMs: 4000,
};
