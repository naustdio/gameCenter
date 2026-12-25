// Uso: node variantes.mjs <URL del juego> <carpeta de capturas>   (requiere el Game Center encendido: Realtime por Supabase local)
// Caras y Gestos, variantes de la entrega 3 con anfitrión + TV + celular de Ana (equipo 1, capitana, única integrante) + celular espectador:
//  A. Modo palabra + fin por puntos con desempate: una sola palabra por turno, ronda completa antes de decidir, empate en la meta = rondas de desempate, ganador.
//  B. Rebote en modo palabra: se acaba el tiempo, el otro equipo roba la palabra (mitad de puntos, juicio duplicado ignorado) y un rebote que nadie roba.
//  C. Rebote en modo tiempo: palabras normales y, al acabarse el tiempo, rebote que se resuelve con "Rendirse".
//  D. Modalidades: cada una fija (gestos, sonidos, una palabra, caras con emoji) y una partida al azar entre las cuatro, con la configuración del anfitrión.
//  (El celular espectador solo mira: no está registrado en ningún equipo.)
//  Privacidad en todas: lo que reciben la TV y el celular espectador (tramas de red) nunca trae la palabra (ni su emoji) mientras está en juego.
import { chromium, devices } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/caras-y-gestos';
const OUT = process.argv[3] ?? '.';
const res = [], errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();

const nuevo = async (opts, nombre, tramas = null) => {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errores.push(nombre + ': ' + m.text()); });
  p.on('pageerror', e => errores.push(nombre + ': ' + e.message));
  p.on('dialog', d => d.accept());
  if (tramas) p.on('websocket', ws => ws.on('framereceived', f => tramas.push({ t: Date.now(), d: String(f.payload) })));
  p.ctx = ctx; return p;
};
const txt = async (p, s) => (await p.textContent(s)).trim();
const visible = (p, s) => p.locator(s).evaluate(e => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
const esperaFn = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, arg, { timeout: ms });
const puntosEq = async (p, i) => Number((await txt(p, `#familias .familia:nth-child(${i}) .pts`)));
const BASE_PTS = { 'Fácil': 1, 'Media': 2, 'Difícil': 3 };
const base = nivel => BASE_PTS[nivel.split(' ·')[0]];

// Rellena el formulario de configuración. Orden: primero las casillas de modalidades, luego la modalidad fija.
async function llenar(host, cfg) {
  for (const [k, v] of Object.entries(cfg)) {
    if (k === 'modalidades') for (const m of ['gestos', 'sonidos', 'palabra', 'caras']) await host.setChecked(`#modalidades input[value=${m}]`, v.includes(m));
    else if (k === 'niveles') for (const n of ['facil', 'media', 'dificil']) await host.setChecked(`#niveles input[value=${n}]`, v.includes(n));
    else if (typeof v === 'boolean') await host.setChecked(`input[name=${k}]`, v);
    else if (['modo', 'finPor', 'modalidad', 'entreTurnos'].includes(k)) await host.selectOption(`select[name=${k}]`, v);
    else await host.fill(`input[name=${k}]`, String(v));
  }
}

// Monta una partida: anfitrión + TV + Ana (equipo 1, por celular) [+ espectador Carlos]; el equipo 2 no tiene integrantes (lo lleva el anfitrión).
async function montar(cfg, { esp = false } = {}) {
  const T = { tv: [], esp: [], ana: [] };
  const host = await nuevo({ viewport: { width: 1280, height: 800 } }, 'host');
  const tv = await nuevo({ viewport: { width: 1280, height: 720 } }, 'tv', T.tv);
  const ana = await nuevo({ ...devices['iPhone 13'] }, 'ana', T.ana);
  const e = esp ? await nuevo({ ...devices['iPhone 13'] }, 'espectador', T.esp) : null;
  await host.goto(`${BASE}/`); await host.click('#menu [data-ir="config"]');
  await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  await host.fill('input[name=eq0]', 'Los Pumas'); await host.fill('input[name=eq1]', 'Las Águilas');
  await host.selectOption('select[name=pantalla]', 'linea');
  await llenar(host, cfg);
  await host.click('#form-config button[type=submit]');
  await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
  const sala = await txt(host, '#reg-codigo');
  await tv.goto(`${BASE}/publico.html?sala=${sala}`); await tv.waitForSelector('#espera.activa #roster:not([hidden])', { timeout: 15000 });
  const registrar = async (p, nombre) => {
    await p.goto(`${BASE}/jugador.html?sala=${sala}&equipo=1`); await p.waitForSelector('#nombre.activa');
    await p.fill('#rnombre', nombre); await p.tap('#n-boton');
    await p.waitForFunction(n => document.querySelector('#e-quien').textContent.includes(`Registrado: ${n}`), nombre, { timeout: 15000 });
  };
  await registrar(ana, 'Ana');
  if (e) {         // el espectador solo mira: no está registrado en ningún equipo, así que nunca actúa
    await e.goto(`${BASE}/jugador.html?sala=${sala}`); await e.waitForSelector('#equipo.activa'); await e.tap('#solo-mirar');
    await e.waitForSelector('#espera.activa');
  }
  await host.click('#btn-empezar');
  await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa', { timeout: 10000 });
  return { host, tv, ana, esp: e, sala, T, cerrar: async () => { for (const p of [host, tv, ana, e]) if (p) await p.ctx.close(); } };
}

// ---- Vigilancia de privacidad: cada palabra se anota con el momento en que apareció y en que se resolvió ----
const seguimiento = [];
const anotar = (texto, t0, t1, via, emoji = null) => seguimiento.push({ texto, t0, t1, via, emoji });
const fugas = (tramas, ignorar = null) => seguimiento.filter(s => s.via !== ignorar).flatMap(s => tramas.filter(f => f.t >= s.t0 && f.t < s.t1 && (f.d.includes(JSON.stringify(s.texto)) || (s.emoji && f.d.includes(s.emoji)))).map(f => `${s.texto} @${f.t - s.t0}ms`));
// Lee en el anfitrión la palabra en juego (la muestra si está oculta).
async function palabraHost(h) {
  await h.waitForFunction(() => !document.querySelector('#palabra-caja').hidden, null, { timeout: 10000 });
  if (await h.locator('#palabra.oculta').count()) await h.click('#btn-ver');
  return txt(h, '#palabra');
}
const empezarHost = async h => { await h.waitForSelector('#btn-empezar-turno:not([hidden])', { timeout: 25000 }); const t0 = Date.now(); await h.click('#btn-empezar-turno'); return t0; };
const bodyTv = tv => tv.evaluate(() => document.body.innerText);
const sinPalabrasEnJuego = async (cliente, w) => !(await bodyTv(cliente)).includes(w);

// ---------------------------------------------------------------------------------------------
// Configuración: lo que se ve y se oculta según las reglas elegidas
// ---------------------------------------------------------------------------------------------
{
  const h = await nuevo({ viewport: { width: 1280, height: 900 } }, 'host-config');
  await h.goto(`${BASE}/`); await h.click('#menu [data-ir="config"]');
  await h.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  ok('la configuración trae las variantes con los valores de siempre', await h.inputValue('select[name=modo]') === 'tiempo' && await h.inputValue('select[name=finPor]') === 'rondas' && await h.inputValue('input[name=meta]') === '20' && !(await h.isChecked('input[name=rebote]')) && await h.inputValue('input[name=reboteSeg]') === '10');
  ok('solo se ven las rondas, no la meta, ni los segundos del rebote', await visible(h, '#lbl-rondas') && !(await visible(h, '#lbl-meta')) && !(await visible(h, '#lbl-reboteSeg')));
  await h.selectOption('select[name=finPor]', 'puntos'); await h.check('input[name=rebote]'); await h.selectOption('select[name=modo]', 'palabra');
  ok('al elegir fin por puntos aparece la meta (y se va la rondas) y al marcar el rebote sus segundos', !(await visible(h, '#lbl-rondas')) && await visible(h, '#lbl-meta') && await visible(h, '#lbl-reboteSeg') && await visible(h, '#ayuda-fin'));
  ok('en modo palabra los segundos son para adivinar la palabra', (await txt(h, '#lbl-segundos')).includes('adivinar'));
  ok('hay 4 modalidades y solo "Gestos y cara" viene marcada', await h.locator('#modalidades input').count() === 4 && await h.locator('#modalidades input:checked').count() === 1 && await h.isChecked('#modalidades input[value=gestos]'));
  const deshabilitada = v => h.locator(`select[name=modalidad] option[value=${v}]`).evaluate(o => o.disabled);
  ok('la modalidad fija solo ofrece las marcadas', await deshabilitada('caras') && await deshabilitada('sonidos') && !(await deshabilitada('gestos')) && !(await deshabilitada('azar')));
  await h.check('#modalidades input[value=sonidos]'); await h.selectOption('select[name=modalidad]', 'sonidos');
  await h.uncheck('#modalidades input[value=sonidos]');
  ok('al desmarcar la modalidad fija vuelve a "al azar"', await h.inputValue('select[name=modalidad]') === 'azar');
  await h.selectOption('select[name=finPor]', 'rondas');
  ok('volver a fin por rondas oculta la meta', !(await visible(h, '#lbl-meta')) && await visible(h, '#lbl-rondas'));
  await h.screenshot({ path: `${OUT}/cg-v01-config.png`, fullPage: true });
  await h.ctx.close();
}

// ---------------------------------------------------------------------------------------------
// A. Modo palabra + fin por puntos con desempate
// ---------------------------------------------------------------------------------------------
console.log('--- A. modo palabra y fin por puntos');
{
  const P = await montar({ modo: 'palabra', finPor: 'puntos', meta: 5, segundos: 30, bonoSeg: 0, niveles: ['facil'], entreSeg: 0 }, { esp: true });
  const { host, tv, ana, esp } = P;
  ok('la ronda dice la meta y el modo en el anfitrión y en la TV', (await txt(host, '#ronda')) === 'Ronda 1 · Meta 5 puntos · Turno 1' && (await txt(tv, '#ronda')) === 'Ronda 1 · Meta 5 puntos · Turno 1', await txt(host, '#ronda'));
  ok('el turno es de una sola palabra y el celular lo avisa', (await txt(host, '#turno-modalidad')).includes('una palabra'));
  await ana.waitForSelector('#v-prep:not([hidden])', { timeout: 10000 });
  ok('el celular de Ana avisa que es UNA sola palabra y su modalidad', (await txt(ana, '#v-prep-info')).includes('UNA sola palabra') && (await txt(ana, '#v-prep-mod')).includes('Gestos y cara'), await txt(ana, '#v-prep-info'));
  // turno 1 llevado desde el celular de Ana
  const t0 = Date.now();
  await ana.tap('#btn-listo'); await ana.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
  const w1 = await txt(ana, '#p-texto'), nivel1 = await txt(ana, '#p-nivel');
  ok('Ana ve su palabra con el botón "Rendirse" en vez de "Saltar"', w1.length >= 2 && await txt(ana, '#p-salto') === 'Rendirse' && base(nivel1) === 1, `${w1} (${nivel1})`);
  ok('la TV no muestra la palabra en juego', await sinPalabrasEnJuego(tv, w1) && (await txt(tv, '#aciertos')) === '0 puntos');
  const t1 = Date.now(); await ana.tap('#p-acierto'); anotar(w1, t0, t1, 'ana');
  await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada', null, { timeout: 8000 });
  ok('la TV revela la palabra con +1 y NO llega otra palabra al celular', (await txt(tv, '#rev-texto')) === w1 && (await txt(tv, '#rev-pts')) === '+1' && await visible(ana, '#v-palabra'));
  await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 });
  ok('pasados unos segundos el turno se cierra solo con 1 punto', (await txt(host, '#cierre-texto')) === 'Ana (Los Pumas) sumó 1 punto' && await puntosEq(host, 1) === 1 && await host.locator('#cierre-lista .pal').count() === 1, await txt(host, '#cierre-texto'));
  await tv.waitForSelector('#cierre-pub:not([hidden])', { timeout: 8000 });
  await ana.waitForSelector('#v-fin:not([hidden])', { timeout: 8000 });
  ok('la TV y el celular de Ana muestran el resumen de ese turno', (await txt(tv, '#cierre-pub .cierre-texto')).includes('1 punto') && (await txt(ana, '#f-titulo')).includes('1 punto'));
  // turnos siguientes llevados desde el anfitrión; objetivo: 5-5 al cerrar la ronda 5, 6-6 en el desempate y 7-6 al final
  let desempateVisto = false, avisoDesempate = false, tocaGanador = false;
  const jugarTurno = async (num, acierta) => {
    const via = num % 2 ? 'ana' : 'eq2';
    const t0 = await empezarHost(host);
    const w = await palabraHost(host); const rebasadas = await esperaFn(host, () => !document.querySelector('#btn-acierto').disabled, null, 10000).then(() => true);
    const t1 = Date.now();
    ok(`turno ${num}: la TV no muestra la palabra en juego`, rebasadas && await sinPalabrasEnJuego(tv, w), w);
    await host.click(acierta ? '#btn-acierto' : '#btn-salto'); anotar(w, t0, t1, via);
    if (acierta) await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada', null, { timeout: 8000 });
    else {
      await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'saltada', null, { timeout: 8000 });
      ok('rendirse en modo palabra: la TV dice "Se rindieron" y el turno suma 0', (await txt(tv, '#rev-tag')) === 'Se rindieron');
    }
    await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 });
  };
  const esperaSiguiente = () => host.waitForSelector('#btn-empezar-turno:not([hidden])', { timeout: 25000 });
  for (let turno = 2; turno <= 10; turno++) {
    await esperaSiguiente();
    if (turno === 2) ok('turno 2: el anfitrión lleva al equipo 2 y la ronda sigue en 1', (await txt(host, '#ronda')) === 'Ronda 1 · Meta 5 puntos · Turno 2');
    await jugarTurno(turno, true);
    if (turno === 9) {
      ok('a media ronda 5 el equipo 1 ya tiene 5 puntos (la meta) pero la partida sigue', await puntosEq(host, 1) === 5 && !(await txt(host, '#que-sigue')).includes('termina'), await txt(host, '#que-sigue'));
    }
  }
  ok('al cerrar la ronda 5 empatan 5 a 5: NO termina (no dice "la partida termina")', await puntosEq(host, 1) === 5 && await puntosEq(host, 2) === 5 && !(await txt(host, '#cierre-cuenta')).includes('termina') && (await txt(host, '#que-sigue')).includes('siguiente turno'), await txt(host, '#que-sigue'));
  // empieza el desempate
  await host.waitForFunction(() => document.querySelector('#ronda').textContent.startsWith('Desempate'), null, { timeout: 15000 });
  avisoDesempate = await tv.waitForFunction(() => { const a = document.querySelector('#aviso'); return !a.hidden && a.textContent.includes('DESEMPATE'); }, null, { timeout: 5000 }).then(() => true).catch(() => false);
  desempateVisto = (await txt(tv, '#ronda')).startsWith('Desempate · Ronda 6');
  ok('el empate en la meta abre una ronda de desempate (anuncio en la TV y en la ronda)', avisoDesempate && desempateVisto, await txt(tv, '#ronda'));
  ok('el anfitrión avisa del desempate', (await txt(host, '#toast')).toLowerCase().includes('desempate'));
  await tv.screenshot({ path: `${OUT}/cg-v02-tv-desempate.png` });
  ok('en el desempate el turno es de una palabra', (await txt(host, '#turno-modalidad')).includes('una palabra') && (await txt(host, '#que-sigue')).startsWith('Desempate:'), await txt(host, '#que-sigue'));
  await jugarTurno(11, true); await esperaSiguiente(); await jugarTurno(12, true);   // 6-6: otro empate
  ok('6 a 6 otra vez empatados: sigue otra ronda de desempate', await puntosEq(host, 1) === 6 && await puntosEq(host, 2) === 6 && !(await txt(host, '#cierre-cuenta')).includes('termina'));
  await esperaSiguiente(); await jugarTurno(13, true);
  await esperaSiguiente(); await jugarTurno(14, false);   // el equipo 2 se rinde: 7-6
  ok('el último turno avisa que la partida termina', (await txt(host, '#cierre-cuenta')).includes('La partida termina') && (await txt(tv, '#que-sigue')).includes('la partida termina'), await txt(host, '#cierre-cuenta'));
  await host.waitForSelector('#final.activa', { timeout: 10000 }); await tv.waitForSelector('#final.activa', { timeout: 10000 });
  ok('gana Los Pumas 7 a 6 con ronda de desempate', (await txt(host, '#ganador')) === 'Ganó Los Pumas' && (await txt(tv, '#ganador')) === 'Ganó Los Pumas' && await txt(host, '#resumen .familia:nth-child(1) .pts') === '7' && await txt(host, '#resumen .familia:nth-child(2) .pts') === '6');
  ok('el celular espectador ve al ganador', (await txt(esp, '#e-info')).includes('Ganó Los Pumas'), await txt(esp, '#e-info'));
  const fe = fugas(P.T.esp), ft = fugas(P.T.tv), fa = fugas(P.T.ana, 'ana');
  ok('privacidad: el espectador, la TV y Ana (en turnos ajenos) no recibieron ninguna palabra en juego', fe.length === 0 && ft.length === 0 && fa.length === 0 && P.T.esp.length > 20 && P.T.tv.length > 20, `esp ${P.T.esp.length} tramas, tv ${P.T.tv.length}; fugas: ${[...fe, ...ft, ...fa].join(', ') || 'ninguna'}`);
  await P.cerrar();
}

// ---------------------------------------------------------------------------------------------
// B. Rebote en modo palabra
// ---------------------------------------------------------------------------------------------
console.log('--- B. rebote en modo palabra');
{
  const P = await montar({ modo: 'palabra', segundos: 5, rondas: 1, bonoSeg: 0, rebote: true, reboteSeg: 6, entreTurnos: 'manual' }, { esp: true });
  const { host, tv, ana, esp } = P;
  await ana.waitForSelector('#v-prep:not([hidden])');
  const t0 = Date.now();
  await ana.tap('#btn-listo'); await ana.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
  const w = await txt(ana, '#p-texto'), nivel = await txt(ana, '#p-nivel'), pts = base(nivel);
  const esperado = Math.ceil(pts / 2);
  // se acaba el tiempo con la palabra en curso -> rebote
  await tv.waitForFunction(() => document.querySelector('#t-tag').textContent === 'Rebote', null, { timeout: 15000 });
  ok('al acabarse el tiempo la TV anuncia el rebote del otro equipo', (await txt(tv, '#t-actor')) === 'Las Águilas' && (await txt(tv, '#t-equipo')).includes('Roba la palabra') && (await txt(tv, '#rev-tag')).includes('Rebote'), await txt(tv, '#t-equipo'));
  ok('la TV muestra un aviso a pantalla completa de ¡REBOTE!', await tv.waitForFunction(() => { const a = document.querySelector('#aviso'); return !a.hidden && a.textContent.includes('REBOTE'); }, null, { timeout: 3000 }).then(() => true).catch(() => false));
  await tv.screenshot({ path: `${OUT}/cg-v03-tv-rebote.png` });
  ok('el reloj del rebote corre desde los segundos del rebote y la palabra sigue oculta en la TV', await tv.waitForFunction(() => { const r = document.querySelector('#reloj'); return !r.hidden && Number(r.textContent.trim()) > 0 && Number(r.textContent.trim()) <= 6; }, null, { timeout: 4000 }).then(() => true).catch(() => false) && await sinPalabrasEnJuego(tv, w) && (await txt(tv, '#revela .rev-texto')) === '• • •');
  ok('el anfitrión muestra el rebote y el celular de Ana la nota', (await txt(host, '#turno-quien')).includes('Rebote: Las Águilas') && (await txt(ana, '#p-nota')).includes('Rebote') && await txt(ana, '#p-salto') === 'Rendirse', await txt(host, '#turno-quien'));
  ok('el celular espectador ve el rebote en su "qué sigue" pero no la palabra', (await txt(esp, '#e-info')).includes('Rebote') && !(await esp.evaluate(() => document.body.innerText)).includes(w), await txt(esp, '#e-info'));
  await host.screenshot({ path: `${OUT}/cg-v04-host-rebote.png` });
  ok('la palabra en rebote sigue en el celular de Ana', (await txt(ana, '#p-texto')) === w);
  // Ana acierta desde su celular y el anfitrión repite el juicio: cuenta una sola vez
  const t1 = Date.now(); await ana.tap('#p-acierto'); await host.click('#btn-acierto').catch(() => {}); anotar(w, t0, t1, 'ana');
  await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'robada', null, { timeout: 8000 });
  ok('la TV marca la palabra como robada por Las Águilas con la mitad de puntos (redondeo arriba)', (await txt(tv, '#rev-tag')) === '¡Robada por Las Águilas!' && (await txt(tv, '#rev-pts')) === `+${esperado}` && (await txt(tv, '#rev-texto')) === w, `${nivel} -> +${esperado}`);
  await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 });
  await espera(500);
  ok('el turno cierra: Los Pumas 0, Las Águilas ' + esperado, await puntosEq(host, 1) === 0 && await puntosEq(host, 2) === esperado && await puntosEq(tv, 2) === esperado, `${await puntosEq(host, 1)}-${await puntosEq(host, 2)}`);
  ok('el resumen dice quién robó y la palabra va como robada', (await txt(host, '#cierre-texto')) === 'Ana (Los Pumas) sumó 0 puntos' && (await txt(host, '#cierre-detalle')).includes(`Las Águilas robó ${esperado} ${esperado === 1 ? 'punto' : 'puntos'}`) && await host.locator('#cierre-lista .pal.robada').count() === 1, await txt(host, '#cierre-detalle'));
  await tv.waitForSelector('#cierre-pub:not([hidden])'); await tv.screenshot({ path: `${OUT}/cg-v05-tv-resumen-robo.png` });
  ok('el celular de Ana muestra el resumen con lo robado', (await txt(ana, '#f-detalle')).includes('robó'), await txt(ana, '#f-detalle'));
  // turno 2 (Las Águilas, sin celular): se acaba el tiempo, rebote que nadie roba
  await host.click('#cierre-acc button');
  await host.waitForSelector('#btn-empezar-turno:not([hidden])');
  const t20 = await empezarHost(host);
  const w2 = await palabraHost(host);
  await host.waitForFunction(() => document.querySelector('#turno-quien').textContent.startsWith('Rebote: Los Pumas'), null, { timeout: 15000 });
  ok('turno 2: el rebote es del otro equipo (Los Pumas) y la palabra sigue disponible al anfitrión', (await txt(tv, '#t-actor')) === 'Los Pumas' && await host.locator('#palabra-caja:not([hidden])').count() === 1);
  anotar(w2, t20, Date.now() + 1, 'eq2');
  await host.waitForSelector('#cierre:not([hidden])', { timeout: 15000 });
  ok('si nadie roba, el rebote acaba, la palabra queda perdida y nadie suma', await host.locator('#cierre-lista .pal.perdida').count() === 1 && (await txt(host, '#cierre-detalle')).includes('1 perdida') && await puntosEq(host, 1) === 0 && await puntosEq(host, 2) === esperado, await txt(host, '#cierre-detalle'));
  await host.click('#cierre-acc button');
  await host.waitForSelector('#final.activa', { timeout: 10000 });
  ok(esperado ? 'final: gana Las Águilas con lo robado' : 'final', (await txt(host, '#ganador')) === 'Ganó Las Águilas', await txt(host, '#ganador'));
  const fe = fugas(P.T.esp), ft = fugas(P.T.tv);
  ok('privacidad: ni el espectador ni la TV recibieron la palabra mientras estuvo en juego (incluido el rebote)', fe.length === 0 && ft.length === 0, `fugas: ${[...fe, ...ft].join(', ') || 'ninguna'}`);
  await P.cerrar();
}

// ---------------------------------------------------------------------------------------------
// C. Rebote en modo tiempo (varias palabras)
// ---------------------------------------------------------------------------------------------
console.log('--- C. rebote en modo tiempo');
{
  const P = await montar({ modo: 'tiempo', segundos: 12, rondas: 1, bonoSeg: 0, rebote: true, reboteSeg: 5, entreTurnos: 'manual' }, { esp: true });
  const { host, tv, ana, esp } = P;
  await ana.waitForSelector('#v-prep:not([hidden])');
  const t0 = Date.now();
  await ana.tap('#btn-listo'); await ana.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
  const w1 = await txt(ana, '#p-texto'), pts1 = base(await txt(ana, '#p-nivel'));
  const t1 = Date.now(); await ana.tap('#p-acierto'); anotar(w1, t0, t1, 'ana');
  await ana.waitForFunction(t => document.querySelector('#p-texto').textContent !== t && !document.querySelector('#p-acierto').disabled, w1, { timeout: 8000 });
  const w2 = await txt(ana, '#p-texto'), t20 = Date.now() - 500;
  ok('en modo tiempo llega una segunda palabra y el botón sigue diciendo "Saltar"', w2 !== w1 && await txt(ana, '#p-salto') === 'Saltar');
  await host.waitForFunction(() => document.querySelector('#turno-quien').textContent.startsWith('Rebote'), null, { timeout: 15000 });
  await tv.waitForFunction(() => document.querySelector('#t-tag').textContent === 'Rebote', null, { timeout: 8000 });
  ok('al terminar el tiempo con la 2.ª palabra en curso se abre el rebote (el aciertos ya sumados no se pierden)', (await txt(tv, '#t-tag')) === 'Rebote' && (await txt(tv, '#aciertos')).startsWith('1 acierto'), await txt(tv, '#aciertos'));
  const tr = Date.now(); await host.click('#btn-salto');       // "Rendirse": nadie roba la palabra
  anotar(w2, t20, tr, 'ana');
  await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 });
  ok('rendirse en el rebote cierra el turno con la palabra saltada y los puntos del turno intactos', (await txt(host, '#cierre-texto')) === `Ana (Los Pumas) sumó ${pts1} ${pts1 === 1 ? 'punto' : 'puntos'}` && await host.locator('#cierre-lista .pal.saltada').count() === 1 && await puntosEq(host, 2) === 0, await txt(host, '#cierre-texto'));
  const fe = fugas(P.T.esp), ft = fugas(P.T.tv);
  ok('privacidad: el espectador y la TV no recibieron las palabras en juego', fe.length === 0 && ft.length === 0, `fugas: ${[...fe, ...ft].join(', ') || 'ninguna'}`);
  await P.cerrar();
}

// ---------------------------------------------------------------------------------------------
// D. Modalidades
// ---------------------------------------------------------------------------------------------
console.log('--- D. modalidades');
const NOMBRE = { gestos: 'Gestos y cara', sonidos: 'Solo sonidos', palabra: 'Una palabra', caras: 'Caras y emojis' };
const REGLA = { gestos: 'Solo gestos y cara', sonidos: 'Solo sonidos', palabra: 'UNA sola palabra', caras: 'Imita con tu cara' };
for (const m of ['gestos', 'sonidos', 'palabra', 'caras']) {
  const P = await montar({ modo: 'tiempo', segundos: 30, rondas: 1, bonoSeg: 0, modalidades: ['gestos', 'sonidos', 'palabra', 'caras'], modalidad: m, entreTurnos: 'manual' }, { esp: false });
  const { host, tv, ana } = P;
  ok(`${m}: el anfitrión y la TV muestran la modalidad fija desde el principio`, (await txt(host, '#turno-modalidad')).includes(NOMBRE[m]) && (await txt(tv, '#modalidad')).includes(NOMBRE[m]), await txt(tv, '#modalidad'));
  await ana.waitForSelector('#v-prep:not([hidden])', { timeout: 10000 });
  ok(`${m}: a Ana le explican la modalidad antes de empezar`, (await txt(ana, '#v-prep-mod')).includes(NOMBRE[m]) && (await txt(ana, '#v-prep-regla')).includes(REGLA[m]), await txt(ana, '#v-prep-regla'));
  const t0 = Date.now();
  await ana.tap('#btn-listo'); await ana.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
  const w = await txt(ana, '#p-palabra'), emoji = (await txt(ana, '#p-emoji')) || null, nivel = await txt(ana, '#p-nivel');
  ok(`${m}: ` + (m === 'caras' ? 'la palabra trae su emoji grande' : 'la palabra no trae emoji'), m === 'caras' ? !!emoji && await visible(ana, '#p-emoji') : !emoji && !(await visible(ana, '#p-emoji')), `${emoji ?? ''} ${w}`);
  ok(`${m}: el recordatorio de la regla está bajo la palabra`, (await txt(ana, '#p-regla')).includes(REGLA[m]));
  const cuerpoTv = await bodyTv(tv);
  ok(`${m}: la TV no muestra la palabra ni el emoji en juego`, !cuerpoTv.includes(w) && (!emoji || !cuerpoTv.includes(emoji)));
  await ana.screenshot({ path: `${OUT}/cg-v06-cel-${m}.png` });
  const t1 = Date.now(); await ana.tap('#p-acierto'); anotar(w, t0, t1, 'ana', emoji);
  await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada', null, { timeout: 8000 });
  const rev = await txt(tv, '#rev-texto');
  ok(`${m}: la TV revela la palabra acertada` + (m === 'caras' ? ' con su emoji' : ''), m === 'caras' ? rev === `${emoji} ${w}` : rev === w, rev);
  if (m === 'caras') await tv.screenshot({ path: `${OUT}/cg-v07-tv-revela-cara.png` });
  ok(`${m}: puntos de la dificultad (${nivel.split(' ·')[0]})`, (await txt(tv, '#rev-pts')) === `+${base(nivel)}`);
  const ft = fugas(P.T.tv);
  ok(`${m}: privacidad en la TV (tramas de red)`, ft.length === 0 && P.T.tv.length > 10, ft.join(', '));
  await P.cerrar();
}
{
  // al azar entre las cuatro: 2 rondas = 4 turnos; lo que ve cada pantalla debe coincidir y ser una de las habilitadas
  const P = await montar({ modo: 'tiempo', segundos: 30, rondas: 2, bonoSeg: 0, modalidades: ['gestos', 'sonidos', 'palabra', 'caras'], modalidad: 'azar', entreTurnos: 'auto', entreSeg: 0 }, { esp: false });
  const { host, tv, ana } = P;
  const vistas = [];
  for (let turno = 1; turno <= 4; turno++) {
    await host.waitForSelector('#btn-empezar-turno:not([hidden])', { timeout: 25000 });
    const nombreH = (await txt(host, '#turno-modalidad')).replace(' · una palabra', '');
    await tv.waitForFunction(n => document.querySelector('#modalidad').textContent.includes(n), nombreH, { timeout: 8000 });
    const deAna = turno % 2 === 1 ? (await ana.waitForSelector('#v-prep:not([hidden])', { timeout: 8000 }).then(() => txt(ana, '#v-prep-mod'))) : null;
    vistas.push({ turno, nombreH, tv: await txt(tv, '#modalidad'), ana: deAna });
    await host.click('#btn-empezar-turno');
    await host.waitForFunction(() => !document.querySelector('#btn-acierto').disabled, null, { timeout: 10000 });
    const w = await palabraHost(host);
    if (nombreH === NOMBRE.caras) ok('al azar salió "Caras y emojis": la palabra del anfitrión lleva emoji', /\p{Extended_Pictographic}/u.test(w), w);
    await host.click('#btn-terminar-turno');
    await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 });
  }
  ok('al azar: en cada turno el anfitrión, la TV y el celular de Ana muestran la misma modalidad, una de las 4', vistas.every(v => Object.values(NOMBRE).includes(v.nombreH) && v.tv.includes(v.nombreH) && (!v.ana || v.ana.includes(v.nombreH))), JSON.stringify(vistas.map(v => v.nombreH)));
  await host.waitForSelector('#final.activa', { timeout: 15000 });
  await P.cerrar();
}

ok('sin errores de consola ni de página', errores.length === 0, errores.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${res.filter(Boolean).length}/${res.length} pruebas pasaron`);
process.exit(res.every(Boolean) ? 0 : 1);
