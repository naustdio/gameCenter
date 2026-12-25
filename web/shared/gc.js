// Game Center · utilidades compartidas por el catálogo, la administración común y la administración de cada juego.
import { ENV } from './env.js';

export const $ = s => document.querySelector(s);
// El cliente de Supabase (v2.45.4, MIT) viaja dentro del proyecto: así también funciona sin internet, solo con la red local.
let cargando;
function cargarSupabase() {
  if (globalThis.supabase?.createClient) return Promise.resolve(globalThis.supabase);
  return cargando ??= new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor/supabase-2.45.4.umd.js', import.meta.url).href;
    s.onload = () => ok(globalThis.supabase);
    s.onerror = () => mal(new Error('No se pudo cargar el cliente de Supabase'));
    document.head.append(s);
  });
}
export async function crearDb(esquema = 'public') {
  const { createClient } = await cargarSupabase();
  return createClient(ENV.url, ENV.key, { db: { schema: esquema } });
}
export const esAdmin = s => s?.user?.app_metadata?.role === 'admin';   // solo app_metadata: user_metadata lo edita el usuario
export const slug = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function pantalla(id) { document.querySelectorAll('.pantalla').forEach(p => p.classList.toggle('activa', p.id === id)); }
export function msg(texto, tipo = '') { const m = $('#msg'); if (m) { m.textContent = texto; m.className = tipo; } }
// Íconos: Phosphor (MIT) en shared/iconos.svg; la URL sale de este módulo, así funciona desde cualquier carpeta.
const NS = 'http://www.w3.org/2000/svg';
export function icono(nombre, clase = '') {
  const svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
  svg.setAttribute('class', ('ico ' + clase).trim()); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', new URL('./iconos.svg#' + nombre, import.meta.url).href);
  svg.append(use); return svg;
}
// Texto precedido (o seguido, con `despues`) de un ícono decorativo.
export function conIcono(el, nombre, texto = '', despues = false) {
  const i = icono(nombre);
  el.replaceChildren(...(despues ? [texto, ' ', i] : texto ? [i, ' ' + texto] : [i]));
  return el;
}
// type=button: si el botón vive dentro de un <form> (p. ej. el resultado de generar con IA) no debe enviarlo otra vez.
export function boton(txt, clase, fn) { return Object.assign(document.createElement('button'), { type: 'button', className: 'btn ' + clase, textContent: txt, onclick: fn }); }

// Texto de ayuda con enlace (se arma con DOM, sin HTML interpolado).
export function ayudaLlave(el, texto, url, extra = '') {
  el.replaceChildren(texto);
  if (url) el.append(Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: url, style: 'color:var(--dorado)' }));
  if (extra) el.append(' ' + extra);
}

// Llama a la función Edge `ia` (solo administrador). Devuelve el JSON o lanza Error con el mensaje del servidor.
export async function llamarIA(db, body) {
  const { data, error } = await db.functions.invoke('ia', { body });
  if (error) {
    let m = error.message;
    try { m = (await error.context.json()).error || m; } catch { /* sin cuerpo */ }
    throw new Error(m);
  }
  return data;
}
export const accion = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) msg(okMsg, 'ok'); return r; } catch (e) { msg(e.message, 'error'); } };

// Acceso de administrador por enlace al correo (no se crean cuentas nuevas). `alSesion(session)` se llama solo con un admin.
export async function montarAcceso(db, { alSesion, redirigirA = location.origin + location.pathname } = {}) {
  $('#form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const email = new FormData(e.target).get('email').trim();
    const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirigirA } });
    $('#login-msg').textContent = error
      ? 'No se pudo enviar el enlace. Revisa el correo e inténtalo de nuevo.'
      : 'Si el correo está autorizado, recibirás un enlace para entrar. (En local, los correos se leen en http://127.0.0.1:55324)';
  });
  $('#btn-salir').onclick = () => db.auth.signOut();
  const entrar = async session => {
    if (!session) return pantalla('acceso');
    if (!esAdmin(session)) { await db.auth.signOut(); $('#login-msg').textContent = 'Esta cuenta no tiene permiso de administrador.'; return pantalla('acceso'); }
    $('#quien').textContent = session.user.email;
    pantalla('panel');
    await alSesion(session);
  };
  db.auth.onAuthStateChange((_evento, session) => { setTimeout(() => entrar(session), 0); });   // no llamar a Supabase dentro del callback
  const { data: { session } } = await db.auth.getSession();
  if (!session) pantalla('acceso');
}
