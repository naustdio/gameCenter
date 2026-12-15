// Canal entre la vista del anfitrión y la pública. Misma interfaz para cualquier transporte:
//   enviar(msg)            manda un mensaje a la otra vista
//   alRecibir(fn)          recibe los mensajes de la otra vista
//   anunciar(rol)          avisa quién es: 'publica' (la TV), 'zumbador-0' / 'zumbador-1' (celulares de cada familia)
//   alPresencia(fn)        el anfitrión se entera de quién está conectado: fn(hayPantallaPublica, [roles])
//   alEstado(fn)           fn('conectado' | 'error'): estado de la conexión (solo importa en línea)
//   cerrar()
// Transportes: ventanas del mismo navegador (BroadcastChannel) y en línea (Supabase Realtime, para otro dispositivo).

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin 0/O/1/I para leerlo bien en una TV
export const LARGO_LOCAL = 4, LARGO_LINEA = 6;

export function codigoSala(largo = LARGO_LOCAL) {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, b => ABC[b % ABC.length]).join('');
}
// Solo letras y números de la tabla de arriba; devuelve '' si no es un código válido.
export function limpiarSala(texto) {
  const t = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [LARGO_LOCAL, LARGO_LINEA].includes(t.length) && [...t].every(c => ABC.includes(c)) ? t : '';
}
export const esSalaEnLinea = sala => sala.length === LARGO_LINEA;

export function crearCanalLocal(sala) {
  const bc = new BroadcastChannel('mx-' + sala);
  let recibir = null, presencia = null, miRol = null;
  const roles = new Map();                 // rol → cuántas vistas con ese rol están abiertas
  const avisar = () => presencia?.(roles.has('publica'), [...roles.keys()]);
  const decir = on => bc.postMessage({ t: '_pres', rol: miRol, on });
  bc.onmessage = e => {
    const m = e.data;
    if (m?.t === '_pres') { roles.set(m.rol, (roles.get(m.rol) ?? 0) + (m.on ? 1 : -1)); if (roles.get(m.rol) <= 0) roles.delete(m.rol); avisar(); }
    else if (m?.t === '_quien') { if (miRol) decir(true); }          // un anfitrión nuevo pregunta quién está conectado
    else recibir?.(m);
  };
  return {
    enviar: msg => bc.postMessage(msg),
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; roles.clear(); bc.postMessage({ t: '_quien' }); },
    alEstado: fn => fn('conectado'),
    anunciar: rol => { miRol = rol; decir(true); globalThis.addEventListener?.('beforeunload', () => decir(false)); },
    anunciarPublica() { this.anunciar('publica'); },
    cerrar: () => bc.close(),
  };
}

// `db` es un cliente de supabase-js (shared/gc.js → crearDb()). Los mensajes viajan por Broadcast y la presencia por Presence.
// crypto.randomUUID() no existe al abrir la página por http://IP (contexto no seguro: justo el caso de la TV); getRandomValues sí.
const idAleatorio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function crearCanalRealtime(db, sala) {
  const id = idAleatorio();
  const ch = db.channel('mx-sala-' + sala, { config: { broadcast: { self: false }, presence: { key: id } } });
  let recibir = null, presencia = null, estado = null, listo = false, rol = null;
  const roles = () => Object.values(ch.presenceState()).flat().map(p => p.rol);
  const avisar = () => { const r = roles(); presencia?.(r.includes('publica'), r); };
  ch.on('broadcast', { event: 'm' }, ({ payload }) => recibir?.(payload));
  ch.on('presence', { event: 'sync' }, avisar);
  ch.subscribe(async status => {
    // Todos se registran (el anfitrión también): sin eso Realtime no le entrega el estado inicial de la presencia y nunca se entera de quién entra.
    if (status === 'SUBSCRIBED') { listo = true; estado?.('conectado'); await ch.track({ rol: rol ?? 'anfitrion' }); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { listo = false; estado?.('error'); }
  });
  return {
    enviar: msg => { if (listo) ch.send({ type: 'broadcast', event: 'm', payload: msg }); },
    alRecibir: fn => { recibir = fn; },
    alPresencia: fn => { presencia = fn; if (listo) avisar(); },
    alEstado: fn => { estado = fn; if (listo) fn('conectado'); },
    anunciar: r => { rol = r; if (listo) ch.track({ rol }); },
    anunciarPublica() { this.anunciar('publica'); },
    cerrar: () => { ch.unsubscribe(); db.removeChannel(ch); },
  };
}

import { totalesFinal, pendientesFinal, jugadorActual, jugadorSiguiente, resumenRonda } from './engine.js';

// Ronda final: la TV solo ve la columna del jugador que está jugando; las dos se revelan al final.
function instantaneaFinal(g) {
  const f = g.final;
  if (!f) return null;
  const activa = f.fase === 'j1' ? 0 : f.fase === 'j2' ? 1 : null;
  const revelado = f.fase === 'resultado';
  const columna = p => f.preguntas.map((_, i) => { const r = f.resp[p][i]; return r && (revelado || p === activa) ? { texto: r.texto, puntos: r.puntos } : null; });
  const t = totalesFinal(f);
  return {
    fase: f.fase, familia: g.familias[f.familia]?.nombre ?? '', color: g.familias[f.familia]?.color ?? '#fff',
    jugador: f.jugador, idx: f.idx, nombres: [f.jugadores?.[0] ?? null, f.jugadores?.[1] ?? null], pendientes: pendientesFinal(f), meta: f.meta, premio: f.premio, segJ1: f.segJ1, segJ2: f.segJ2,
    titulos: f.preguntas.map(q => q.titulo), columnas: [columna(0), columna(1)],
    parcial: activa === null ? null : t.jugador[activa],
    jugadores: revelado ? t.jugador : null, total: revelado ? t.total : null, gano: revelado ? t.gano : null,
  };
}

// Lo que ve el público: las respuestas ocultas nunca salen de la vista del anfitrión.
export function instantaneaPublica(g, ui) {
  return {
    g: {
      familias: g.familias.map(f => ({ nombre: f.nombre, color: f.color, puntos: f.puntos, miembros: f.miembros ?? [], capitan: f.capitan ?? 0 })), turno: g.turno, ronda: g.ronda, rondasMax: g.rondasMax, objetivo: g.objetivo,
      final: instantaneaFinal(g),
      cara: g.cara ? { fase: g.cara.fase, buzz: g.cara.buzz, ganador: g.cara.ganador, intentos: g.cara.intentos, par: g.cara.par ?? [0, 0], agotado: !!g.cara.agotado } : null,
      banco: g.banco, mult: g.mult, strikes: g.strikes, maxStrikes: g.maxStrikes, enRobo: g.enRobo, cerrada: g.cerrada,
      // juego guiado: quién responde (y quién sigue) y, al cerrar la ronda, el resumen; solo nombres y puntos ya públicos
      turnoJ: g.turnoJ ? { ...g.turnoJ } : null, roboJ: g.roboJ ? { ...g.roboJ } : null,
      jugador: jugadorActual(g) && { ...jugadorActual(g), siguiente: jugadorSiguiente(g) }, resumen: resumenRonda(g),
      titulo: ui.verPregunta && g.pregunta ? g.pregunta.titulo : '',
      respuestas: g.pregunta ? g.pregunta.respuestas.map((r, i) => g.reveladas[i] ? { texto: r.texto, puntos: r.puntos } : null) : [],
    },
    ui,
  };
}
