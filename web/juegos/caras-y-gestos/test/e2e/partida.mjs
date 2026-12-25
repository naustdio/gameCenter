// Uso: node partida.mjs <URL del juego> <carpeta de capturas>   (requiere el Game Center encendido: Realtime por Supabase local)
// Caras y Gestos, partida completa: anfitrión + TV + celular de Ana (equipo 1) + celular de Beto (equipo 2) + celular ESPECTADOR (Carlos, equipo 1).
//  A. Juego guiado con resumen automático (2 rondas, 7 s por turno, bono a los 3 s):
//     registro desde celulares y desde el anfitrión, capitán y nombres en la TV, turno 1 con la palabra solo en el celular de Ana (acertar con puntos por
//     dificultad + bono, juicio duplicado ignorado, tiempo agotado = palabra perdida), turno 2 llevado por el anfitrión (mostrar/ocultar, saltar, acertar,
//     terminar turno), turno 3 con pausa, turno 4 en el celular de Beto (saltar y acertar desde el celular) y final con ganador.
//     Privacidad: lo que recibe el celular espectador (tramas de la sala) nunca trae la palabra en juego, y la TV tampoco la muestra antes de acertarla.
//  B. Modo manual (juego guiado apagado, resumen con botón): reloj con botón, tiempo agotado sin cierre solo, resumen que espera, guardar y continuar.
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
  if (tramas) p.on('websocket', ws => ws.on('framereceived', f => tramas.push({ t: Date.now(), d: String(f.payload) })));   // todo lo que recibe este celular, a nivel de red
  p.ctx = ctx; return p;
};
const txt = async (p, s) => (await p.textContent(s)).trim();
const esperaTxt = (p, s, t, ms = 15000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [s, t], { timeout: ms });
const esperaVisible = (p, s, ms = 15000) => p.waitForSelector(`${s}:not([hidden])`, { timeout: ms });
const esperaOculto = (p, s, ms = 15000) => p.waitForFunction(s => { const e = document.querySelector(s); return !e || e.hidden || getComputedStyle(e).display === 'none'; }, s, { timeout: ms });
const visible = (p, s) => p.locator(s).evaluate(e => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
const puntosEq = async (p, i) => Number((await txt(p, `#familias .familia:nth-child(${i}) .pts`)));
const BASE_PTS = { 'Fácil': 1, 'Media': 2, 'Difícil': 3 };
const base = nivel => BASE_PTS[nivel.split(' ·')[0]];

// ---------------------------------------------------------------------------------------------
// A. Partida guiada
// ---------------------------------------------------------------------------------------------
const tramasEsp = [], tramasAna = [], tramasBeto = [];
const host = await nuevo({ viewport: { width: 1280, height: 800 } }, 'host');
const tv = await nuevo({ viewport: { width: 1280, height: 720 } }, 'tv');
const ana = await nuevo({ ...devices['iPhone 13'] }, 'ana', tramasAna);
const beto = await nuevo({ ...devices['Pixel 7'] }, 'beto', tramasBeto);
const esp = await nuevo({ ...devices['iPhone 13'] }, 'espectador', tramasEsp);

await host.goto(`${BASE}/`);
ok('el menú ofrece administrar palabras y volver al catálogo', await host.locator('#menu a[href="admin.html"]').count() === 1 && await host.locator('#menu a[href="../../"]').count() === 1);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
ok('la configuración trae los valores por defecto del juego', await host.inputValue('input[name=segundos]') === '60' && await host.inputValue('input[name=rondas]') === '3' && await host.inputValue('select[name=entreTurnos]') === 'auto' && await host.isChecked('input[name=modoGuiado]'));
ok('hay casillas de categorías y de dificultad', await host.locator('#categorias input').count() >= 5 && await host.locator('#niveles input:checked').count() === 3);
await host.fill('input[name=segundos]', '12'); await host.fill('input[name=rondas]', '2'); await host.fill('input[name=bonoSeg]', '4'); await host.fill('input[name=entreSeg]', '2');
await host.fill('input[name=eq0]', 'Los Pumas'); await host.fill('input[name=eq1]', 'Las Águilas');
await host.selectOption('select[name=pantalla]', 'linea');
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
const sala = await txt(host, '#reg-codigo');
const PARAM = `sala=${sala}`;
ok('el registro muestra código de 6 caracteres y el enlace de celulares jugador.html', /^[A-Z0-9]{6}$/.test(sala) && (await txt(host, '#reg-url-cel')).includes(`jugador.html?sala=${sala}`), sala);
ok('la barra de pasos marca Registro y dice qué sigue', await txt(host, '#pasos .paso.actual') === 'Registro' && (await txt(host, '#que-sigue')).includes('Registren'));

await tv.goto(`${BASE}/publico.html?${PARAM}`);
await tv.waitForSelector('#espera.activa #roster:not([hidden])', { timeout: 15000 });
ok('la TV muestra los equipos durante el registro', (await tv.locator('#roster .roster-fam h3').allTextContents()).join('|') === 'Los Pumas|Las Águilas');

// celular de Ana: entra con el enlace del equipo 1 y se registra
await ana.goto(`${BASE}/jugador.html?${PARAM}&equipo=1`);
await ana.waitForSelector('#nombre.activa');
await ana.fill('#rnombre', 'Ana'); await ana.tap('#n-boton');
await ana.waitForFunction(() => document.querySelector('#espera.activa') && document.querySelector('#e-quien').textContent.includes('Registrado: Ana'), null, { timeout: 15000 });
ok('el celular de Ana queda registrado y sabe que es la capitana', (await txt(ana, '#e-quien')).includes('Eres el capitán'), await txt(ana, '#e-quien'));
await host.waitForFunction(() => document.querySelector('.reg-fam[data-fam="0"] .reg-fila.capitan input')?.value === 'Ana', null, { timeout: 8000 });
ok('el anfitrión ve a Ana en el equipo 1 como capitana (registro desde celular)', true);
// celular de Beto: elige el equipo en la pantalla
await beto.goto(`${BASE}/jugador.html?${PARAM}`);
await beto.waitForSelector('#equipo.activa');
await beto.waitForFunction(() => document.querySelector('#equipo [data-eq="1"]').textContent === 'Las Águilas', null, { timeout: 15000 });
ok('el celular muestra los nombres de los equipos para elegir', await txt(beto, '#equipo [data-eq="0"]') === 'Los Pumas');
await beto.tap('#equipo [data-eq="1"]'); await beto.waitForSelector('#nombre.activa');
await beto.fill('#rnombre', 'Beto'); await beto.tap('#n-boton');
await beto.waitForFunction(() => document.querySelector('#e-quien').textContent.includes('Registrado: Beto'), null, { timeout: 15000 });
// el anfitrión agrega a Dora (equipo 1) y a Eli (equipo 2) y hace capitán a Eli
const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
await agregar(0, 'Dora'); await agregar(1, 'Eli');
await agregar(0, 'dora');
ok('un nombre repetido en el mismo equipo se rechaza con aviso', (await txt(host, '#reg-aviso')).includes('ya está registrado') && await host.locator('.reg-fam[data-fam="0"] .reg-fila').count() === 2, await txt(host, '#reg-aviso'));
await host.click('.reg-fam[data-fam="1"] .reg-fila:nth-child(2) .reg-cap');
// el espectador (Carlos, equipo 1) se registra desde su celular; un segundo "Ana" desde otro celular sería rechazado
await esp.goto(`${BASE}/jugador.html?${PARAM}&equipo=1`);
await esp.waitForSelector('#nombre.activa');
await esp.fill('#rnombre', 'ana'); await esp.tap('#n-boton');
await esp.waitForFunction(() => document.querySelector('#e-aviso:not([hidden])')?.textContent.includes('ya está registrado'), null, { timeout: 15000 });
ok('un celular con un nombre ya tomado en su equipo es rechazado y puede cambiarlo', await esp.locator('#e-cambiar:not([hidden])').count() === 1);
await esp.tap('#e-cambiar'); await esp.waitForSelector('#nombre.activa');
await esp.fill('#rnombre', 'Carlos'); await esp.tap('#n-boton');
await esp.waitForFunction(() => document.querySelector('#e-quien').textContent.includes('Registrado: Carlos'), null, { timeout: 15000 });
ok('el anfitrión ve a los 5 integrantes', await host.locator('.reg-fam .reg-fila').count() === 5);
await tv.waitForFunction(() => document.querySelectorAll('#roster .roster-lista li').length === 5, null, { timeout: 10000 });
const rosterTv = await tv.locator('#roster .roster-fam').evaluateAll(es => es.map(e => ({ cap: e.querySelector('li.cap')?.textContent.trim(), n: e.querySelectorAll('li').length })));
ok('la TV muestra a los capitanes con estrella (Ana y Eli) y los integrantes', rosterTv[0].cap === 'Ana' && rosterTv[1].cap === 'Eli' && rosterTv[0].n === 3 && rosterTv[1].n === 2, JSON.stringify(rosterTv));
await host.screenshot({ path: `${OUT}/cg-01-host-registro.png` }); await tv.screenshot({ path: `${OUT}/cg-02-tv-registro.png` });
await ana.screenshot({ path: `${OUT}/cg-03-cel-registrado.png` });

// ---- empieza la partida: el orden es Ana (capitana), Eli (capitán), Dora, Beto
await host.click('#btn-empezar');
await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa', { timeout: 10000 });
ok('turno 1 preparado: la barra marca "Turno" y el celular de Ana pide estar listo', await txt(host, '#pasos .paso.actual') === 'Turno' && (await txt(host, '#que-sigue')).includes('Ana (Los Pumas)'), await txt(host, '#que-sigue'));
await ana.waitForSelector('#turno.activa #v-prep:not([hidden])', { timeout: 10000 });
ok('la TV muestra a Ana con la etiqueta "Se prepara" y los marcadores en 0', await txt(tv, '#t-actor') === 'Ana' && await txt(tv, '#t-tag') === 'Se prepara' && await puntosEq(tv, 1) === 0);
ok('los celulares que no actúan (Beto y Carlos) siguen en espera', await beto.locator('#espera.activa').count() === 1 && await esp.locator('#espera.activa').count() === 1);
ok('el anfitrión ofrece "Empezar turno" y no muestra palabra ni botones de juicio', await visible(host, '#btn-empezar-turno') && !(await visible(host, '#palabra-caja')) && !(await visible(host, '#juicio')));
await host.screenshot({ path: `${OUT}/cg-04-host-turno-listo.png` }); await tv.screenshot({ path: `${OUT}/cg-05-tv-turno-listo.png` });

// ---- turno 1: Ana actúa desde su celular
// juicio duplicado: un "inyector" con el mismo jugadorId manda el mismo juicio varias veces junto con el toque real de Ana
const inyector = async (page, id) => {
  await page.evaluate(async ([sala, id]) => {
    const { crearDb } = await import('/shared/gc.js'); const { crearCanalJugador } = await import('/juegos/caras-y-gestos/js/red.js');
    window.__inj = { msgs: [], canal: null };
    window.__inj.canal = crearCanalJugador(await crearDb(), sala, id);
    window.__inj.canal.alRecibir(m => window.__inj.msgs.push(m));
  }, [sala, id]);
  await page.waitForTimeout(1500);
};
const idAna = JSON.parse(await ana.evaluate(([s]) => sessionStorage.getItem(`cg_jugador_${s}`), [sala])).id;
await inyector(ana, idAna);
const inicioT1 = Date.now();
await ana.tap('#btn-listo');
await ana.waitForSelector('#v-cuenta:not([hidden])');
ok('el celular hace la cuenta 3-2-1 antes de pedir la palabra', ['3', '2', '1'].includes(await txt(ana, '#cuenta-num')));
await ana.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
const seguimiento = [];     // palabras en juego: { texto, t0, t1, via }
const palabraAna = async () => ({ texto: await txt(ana, '#p-texto'), nivel: await txt(ana, '#p-nivel') });
let w = await palabraAna(); const reg1 = { texto: w.texto, t0: Date.now(), t1: null, via: 'ana' };
ok('el celular de Ana muestra la palabra gigante, su dificultad y los botones de 56 px o más', w.texto.length >= 2 && /Fácil|Media|Difícil/.test(w.nivel) && (await ana.locator('#p-acierto').boundingBox()).height >= 56 && (await ana.locator('#p-salto').boundingBox()).height >= 56, `${w.texto} (${w.nivel})`);
await tv.waitForSelector('#reloj:not([hidden])', { timeout: 8000 });
ok('el reloj de la TV corre desde que Ana está lista y el paso sigue en "Turno"', await visible(tv, '#reloj') && await txt(tv, '#t-tag') === 'Actúa ahora' && await txt(tv, '#pasos .paso.actual') === 'Turno');
// privacidad: ni la TV ni el celular espectador ni el de Beto tienen la palabra
const bodyTv = () => tv.evaluate(() => document.body.innerText);
ok('la TV no muestra la palabra en juego', !(await bodyTv()).includes(w.texto) && await txt(tv, '#rev-tag') === '¡Adivinen la palabra!');
ok('el anfitrión la tiene oculta por defecto (••••) y "Mostrar" la revela', await txt(host, '#palabra') === '••••••••' && !(await host.evaluate(() => document.body.innerText)).includes(w.texto));
await host.click('#btn-ver');
ok('al tocar Mostrar el anfitrión ve la misma palabra que el celular', await txt(host, '#palabra') === w.texto);
await host.click('#btn-ver');
ok('al tocar Ocultar vuelve a taparla', await txt(host, '#palabra') === '••••••••');
ok('los celulares que no actúan no muestran ninguna palabra', !(await esp.evaluate(() => document.body.innerText)).includes(w.texto) && !(await beto.evaluate(() => document.body.innerText)).includes(w.texto));

await ana.waitForFunction(() => window.__inj.msgs.some(m => m.t === 'palabra'), null, { timeout: 8000 });
const turnoP = await ana.evaluate(() => window.__inj.msgs.filter(m => m.t === 'palabra').at(-1));
ok('el canal privado de Ana trae la palabra con su identificador', turnoP.palabra.texto === w.texto && !!turnoP.palabra.id && !!turnoP.turnoId);
reg1.t1 = Date.now();
await ana.tap('#p-acierto');           // el toque real va primero; enseguida llegan los duplicados (mismo turno, misma palabra)
await ana.evaluate(([t, p]) => { for (let i = 0; i < 3; i++) window.__inj.canal.enviar({ t: 'juicio', turnoId: t, palabraId: p, accion: 'acertada' }); window.__inj.canal.enviar({ t: 'juicio', turnoId: t, palabraId: p, accion: 'saltada' }); }, [turnoP.turnoId, turnoP.palabra.id]);
seguimiento.push(reg1);
await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada', null, { timeout: 8000 });
const pts1 = Number((await txt(tv, '#rev-pts')).replace('+', ''));
ok('la TV revela la palabra acertada con sus puntos (dificultad + 1 de bono por responder rápido)', (await txt(tv, '#rev-texto')) === w.texto && pts1 === base(w.nivel) + 1, `${w.texto} ${w.nivel} -> +${pts1}`);
ok('la TV marca "¡Correcto y rapidísimo!" y la píldora cuenta 1 acierto', (await txt(tv, '#rev-tag')).includes('Correcto') && (await txt(tv, '#aciertos')).startsWith('1 acierto ·'));
await tv.screenshot({ path: `${OUT}/cg-06-tv-revelado.png` });
// siguiente palabra: llega sola al celular y el duplicado no se la comió
await ana.waitForFunction(t => document.querySelector('#v-palabra:not([hidden])') && document.querySelector('#p-texto').textContent !== t && !document.querySelector('#p-acierto').disabled, w.texto, { timeout: 8000 });
await espera(600);
ok('el juicio repetido (3 aciertos + 1 salto sobre la misma palabra) cuenta una sola vez', await host.locator('#turno-lista .pal').count() === 1 && await host.locator('#turno-lista .pal.acertada').count() === 1, `${await host.locator('#turno-lista .pal').count()} palabras`);
ok('el duplicado tampoco gastó la palabra siguiente', (await txt(ana, '#p-texto')) !== w.texto && await visible(ana, '#v-palabra'));
// segunda palabra: se espera más que el bono (3 s) y se acierta -> solo puntos base
w = await palabraAna(); const reg2 = { texto: w.texto, t0: Date.now(), t1: null, via: 'ana' };
ok('la segunda palabra tampoco está en la TV', !(await bodyTv()).includes(w.texto));
await ana.waitForTimeout(4600);
reg2.t1 = Date.now(); await ana.tap('#p-acierto'); seguimiento.push(reg2);
await tv.waitForFunction(t => document.querySelector('#rev-texto').textContent === t && document.querySelector('#revela').dataset.estado === 'acertada', w.texto, { timeout: 8000 });
const pts2 = Number((await txt(tv, '#rev-pts')).replace('+', ''));
ok('sin bono: acertar pasados 4 s da solo los puntos de la dificultad', pts2 === base(w.nivel), `${w.texto} ${w.nivel} -> +${pts2}`);
ok('la TV muestra el contador de aciertos y la palabra anterior en la lista', (await txt(tv, '#aciertos')).startsWith('2 aciertos ·') && await tv.locator('#rev-lista .pal').count() === 1);
// tercera palabra: se deja correr el tiempo
await ana.waitForFunction(t => document.querySelector('#v-palabra:not([hidden])') && document.querySelector('#p-texto').textContent !== t && !document.querySelector('#p-acierto').disabled, w.texto, { timeout: 8000 });
w = await palabraAna(); const reg3 = { texto: w.texto, t0: Date.now(), t1: null, via: 'ana', hastaFin: true };
await host.screenshot({ path: `${OUT}/cg-07-host-turno-actuando.png` }); await esp.screenshot({ path: `${OUT}/cg-08-cel-espectador-turno.png` }); await ana.screenshot({ path: `${OUT}/cg-09-cel-actor-palabra.png` });
ok('el celular espectador sabe quién actúa pero no ve palabras', (await txt(esp, '#e-info')).includes('Ana (Los Pumas)') && !(await esp.evaluate(() => document.body.innerText)).includes(w.texto), await txt(esp, '#e-info'));
await host.waitForSelector('#cierre:not([hidden])', { timeout: 15000 });
reg3.fin = Date.now(); seguimiento.push(reg3);
const totalT1 = pts1 + pts2;
ok('al llegar el reloj a cero el turno se cierra solo y suma los puntos', (await txt(host, '#cierre-texto')) === `Ana (Los Pumas) sumó ${totalT1} puntos`, await txt(host, '#cierre-texto'));
ok('la palabra que quedó en juego cuenta como perdida (0 puntos)', await host.locator('#cierre-lista .pal.perdida').count() === 1 && (await txt(host, '#cierre-detalle')).includes('1 perdida'), await txt(host, '#cierre-detalle'));
await tv.waitForSelector('#cierre-pub:not([hidden])', { timeout: 8000 });
ok('la TV muestra el resumen con la palabra perdida y la barra pasa a "Resumen"', await txt(tv, '#pasos .paso.actual') === 'Resumen' && await tv.locator('#cierre-pub .pal.perdida').count() === 1 && (await txt(tv, '#cierre-pub .cierre-texto')).includes(`${totalT1} puntos`));
ok('el marcador del equipo 1 sumó los puntos del turno', await puntosEq(tv, 1) === totalT1 && await puntosEq(host, 1) === totalT1);
await tv.screenshot({ path: `${OUT}/cg-10-tv-resumen.png` }); await host.screenshot({ path: `${OUT}/cg-11-host-resumen.png` });
await ana.waitForSelector('#v-fin:not([hidden])', { timeout: 8000 });
ok('el celular de Ana muestra su resumen y el espectador la lista del turno', (await txt(ana, '#f-titulo')).includes(`${totalT1} puntos`) && await esp.locator('#e-lista .pal').count() === 3);
await ana.screenshot({ path: `${OUT}/cg-12-cel-actor-fin.png` }); await esp.screenshot({ path: `${OUT}/cg-13-cel-espectador-resumen.png` });
ok('la cuenta regresiva del resumen se ve en la TV y en la barra', /Siguiente turno en \d s/.test(await txt(tv, '#cierre-pub .cierre-cuenta')) || /siguiente turno en \d s/.test(await txt(tv, '#que-sigue')), await txt(tv, '#cierre-pub .cierre-cuenta'));

// ---- turno 2: Eli (capitán de Las Águilas) sin celular: lo lleva el anfitrión
await host.waitForFunction(() => document.querySelector('#turno-quien')?.textContent.includes('Eli') && !document.querySelector('#turno').hidden, null, { timeout: 10000 });
ok('el resumen pasó solo al siguiente turno (equipo 2, Eli)', (await txt(host, '#ronda')).startsWith('Ronda 1 de 2 · Turno 2 de 4') && await txt(tv, '#t-actor') === 'Eli');
ok('Eli no tiene celular: el anfitrión lo avisa', (await txt(host, '#turno-estado')).includes('no tiene celular'));
await host.click('#btn-empezar-turno');
await host.waitForSelector('#palabra-caja:not([hidden])');
await host.click('#btn-ver');
let wh = await txt(host, '#palabra'); const regE1 = { texto: wh, t0: Date.now(), t1: null, via: 'host' };
ok('la TV no muestra la palabra que el anfitrión tiene a la vista', !(await bodyTv()).includes(wh));
await host.waitForTimeout(400);
regE1.t1 = Date.now(); await host.click('#btn-salto'); seguimiento.push(regE1);
await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'saltada', null, { timeout: 8000 });
ok('saltar desde el anfitrión: la TV muestra la palabra en gris, sin puntos', (await txt(tv, '#rev-texto')) === wh && !(await visible(tv, '#rev-pts')) && (await txt(tv, '#rev-tag')) === 'Saltada');
await tv.screenshot({ path: `${OUT}/cg-14-tv-saltada.png` });
await host.waitForFunction(w0 => document.querySelector('#palabra-caja:not([hidden])') && document.querySelector('#palabra').textContent !== w0 && document.querySelector('#palabra').textContent !== '••••••••', wh, { timeout: 8000 });
wh = await txt(host, '#palabra'); const regE2 = { texto: wh, t0: Date.now(), t1: null, via: 'host' };
ok('el anfitrión conserva "Mostrar" activo en el resto del turno', wh.length >= 2 && await txt(host, '#btn-ver') === 'Ocultar');
regE2.t1 = Date.now(); await host.click('#btn-acierto'); seguimiento.push(regE2);
await tv.waitForFunction(t => document.querySelector('#rev-texto').textContent === t && document.querySelector('#revela').dataset.estado === 'acertada', wh, { timeout: 8000 });
const ptsE = Number((await txt(tv, '#rev-pts')).replace('+', ''));
ok('acertar desde el anfitrión suma los puntos de la palabra', ptsE >= 1 && ptsE <= 4, `+${ptsE}`);
await host.waitForFunction(w0 => document.querySelector('#palabra').textContent !== w0, wh, { timeout: 8000 });
await host.click('#btn-terminar-turno');
await host.waitForSelector('#cierre:not([hidden])');
ok('"Terminar turno" cierra el turno antes de tiempo: la palabra en curso queda perdida y se suman los puntos', (await txt(host, '#cierre-texto')) === `Eli (Las Águilas) sumó ${ptsE} ${ptsE === 1 ? 'punto' : 'puntos'}` && await host.locator('#cierre-lista .pal').count() === 3, await txt(host, '#cierre-texto'));
ok('el equipo 2 tiene los puntos de Eli y la saltada no resta (sin penalización)', await puntosEq(tv, 2) === ptsE && await host.locator('#cierre-lista .pal.saltada').count() === 1);
await host.screenshot({ path: `${OUT}/cg-15-host-resumen-eli.png` });

// ---- turno 3: Dora (sin celular), con pausa del reloj
await host.waitForFunction(() => document.querySelector('#turno-quien')?.textContent.includes('Dora') && !document.querySelector('#turno').hidden, null, { timeout: 10000 });
ok('ronda 2, turno 3: actúa Dora (segunda integrante del equipo 1)', (await txt(host, '#ronda')).startsWith('Ronda 2 de 2 · Turno 3 de 4') && await txt(tv, '#t-actor') === 'Dora');
await host.click('#btn-empezar-turno');
await host.waitForSelector('#btn-reloj:not([hidden])');
await host.click('#btn-reloj');
await esperaTxt(host, '#btn-reloj', 'Continuar');
await tv.waitForFunction(() => document.querySelector('#reloj use')?.getAttribute('href').endsWith('#pause'), null, { timeout: 5000 });
ok('al pausar, la TV muestra el reloj en pausa y los botones de juicio se bloquean', await host.isDisabled('#btn-acierto') && await host.isDisabled('#btn-salto'));
await host.waitForTimeout(1500);
const restPausa = await txt(host, '#turno-reloj');
await host.waitForTimeout(1500);
ok('en pausa el reloj no avanza', await txt(host, '#turno-reloj') === restPausa, restPausa);
await host.click('#btn-reloj');
await host.waitForTimeout(1200);
ok('al continuar el reloj vuelve a correr', Number(await txt(host, '#turno-reloj')) < Number(restPausa));
await host.click('#btn-ver');
wh = await txt(host, '#palabra'); const regD = { texto: wh, t0: Date.now(), t1: null, via: 'host' };
regD.t1 = Date.now(); await host.click('#btn-acierto'); seguimiento.push(regD);
await host.click('#btn-terminar-turno');
await host.waitForSelector('#cierre:not([hidden])');
await host.waitForFunction(() => document.querySelector('#turno-quien')?.textContent.includes('Beto'), null, { timeout: 10000 });

// ---- turno 4: Beto actúa desde su celular (saltar y acertar con el pulgar)
ok('turno 4 (equipo 2): le toca a Beto y su celular pasó a la vista del actor', (await txt(host, '#ronda')).includes('Turno 4 de 4') && await txt(tv, '#t-actor') === 'Beto');
await beto.waitForSelector('#turno.activa #v-prep:not([hidden])', { timeout: 10000 });
ok('el celular de Ana ya no es actor y el de Carlos sigue sin palabra', await ana.locator('#espera.activa').count() === 1 && await esp.locator('#espera.activa').count() === 1);
await host.click('#btn-empezar-turno');                    // el anfitrión también puede empezar si Beto tarda: su celular recibe la palabra igual
await beto.waitForSelector('#v-palabra:not([hidden])', { timeout: 10000 });
w = { texto: await txt(beto, '#p-texto'), nivel: await txt(beto, '#p-nivel') }; const regB1 = { texto: w.texto, t0: Date.now(), t1: null, via: 'beto' };
ok('empezar desde el anfitrión entrega la palabra al celular del actor', w.texto.length >= 2);
await beto.waitForTimeout(300);
regB1.t1 = Date.now(); await beto.tap('#p-salto'); seguimiento.push(regB1);
await tv.waitForFunction(t => document.querySelector('#rev-texto').textContent === t && document.querySelector('#revela').dataset.estado === 'saltada', w.texto, { timeout: 8000 });
await beto.waitForFunction(t => document.querySelector('#p-texto').textContent !== t && !document.querySelector('#p-acierto').disabled, w.texto, { timeout: 8000 });
w = { texto: await txt(beto, '#p-texto'), nivel: await txt(beto, '#p-nivel') }; const regB2 = { texto: w.texto, t0: Date.now(), t1: null, via: 'beto' };
await beto.waitForTimeout(300);
regB2.t1 = Date.now(); await beto.tap('#p-acierto'); seguimiento.push(regB2);
await tv.waitForFunction(t => document.querySelector('#rev-texto').textContent === t && document.querySelector('#revela').dataset.estado === 'acertada', w.texto, { timeout: 8000 });
const ptsB = Number((await txt(tv, '#rev-pts')).replace('+', ''));
ok('Beto acertó desde su celular y la TV suma por dificultad más bono', ptsB === base(w.nivel) + 1, `${w.nivel} -> +${ptsB}`);
await beto.screenshot({ path: `${OUT}/cg-16-cel-beto-palabra.png` });
await beto.waitForFunction(t => document.querySelector('#p-texto').textContent !== t, w.texto, { timeout: 8000 });
const wb3 = await txt(beto, '#p-texto'); const regB3 = { texto: wb3, t0: Date.now(), t1: null, via: 'beto', hastaFin: true };
await host.waitForSelector('#cierre:not([hidden])', { timeout: 15000 });
regB3.fin = Date.now(); seguimiento.push(regB3);
const totalPumas = totalT1;
ok('el resumen del último turno dice que la partida termina', (await txt(host, '#que-sigue')).includes('la partida termina') && (await txt(host, '#cierre-cuenta')).includes('La partida termina'), await txt(host, '#que-sigue'));
// ---- final
await host.waitForSelector('#final.activa', { timeout: 10000 });
await tv.waitForSelector('#final.activa', { timeout: 10000 });
const pumas = await txt(host, '#resumen .familia:nth-child(1) .pts'), aguilas = await txt(host, '#resumen .familia:nth-child(2) .pts');
const gan = Number(pumas) === Number(aguilas) ? '¡Empate!' : Number(pumas) > Number(aguilas) ? 'Ganó Los Pumas' : 'Ganó Las Águilas';
ok('el final muestra el ganador según los puntos (anfitrión y TV)', (await txt(host, '#ganador')) === gan && (await txt(tv, '#ganador')) === gan, `${pumas} a ${aguilas}: ${await txt(tv, '#ganador')}`);
ok('los puntos finales suman lo jugado', Number(pumas) >= totalPumas && Number(aguilas) >= ptsE + ptsB, `${pumas}/${aguilas}`);
ok('la barra de pasos marca "Final" y los celulares muestran al ganador', await txt(tv, '#pasos .paso.actual') === 'Final' && (await txt(esp, '#e-info')).length > 0 && /Ganó|Empate/.test(await txt(esp, '#e-info')), await txt(esp, '#e-info'));
await tv.waitForTimeout(800);
ok('la TV lanza confeti en el final', await tv.evaluate(() => { const c = document.querySelector('#confetti'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }));
await tv.screenshot({ path: `${OUT}/cg-17-tv-final.png` }); await host.screenshot({ path: `${OUT}/cg-18-host-final.png` });

// ---- privacidad: lo que recibieron los celulares que NO actuaban
const enJuego = t => seguimiento.filter(s => s.via !== t);
const fugas = (tramas, ignorar) => seguimiento.filter(s => s.via !== ignorar).flatMap(s => tramas.filter(f => f.t >= s.t0 && f.t < (s.hastaFin ? s.fin - 1800 : s.t1) && f.d.includes(JSON.stringify(s.texto))).map(f => `${s.texto} @${f.t - s.t0}ms`));
ok('el celular ESPECTADOR no recibió ninguna palabra en juego (tramas de red)', fugas(tramasEsp, null).length === 0 && tramasEsp.length > 20, `${tramasEsp.length} tramas; fugas: ${fugas(tramasEsp, null).join(', ') || 'ninguna'}`);
ok('el celular de Ana no recibió las palabras de Beto en juego', fugas(tramasAna, 'ana').length === 0, fugas(tramasAna, 'ana').join(', '));
ok('el celular de Beto no recibió las palabras de Ana en juego', fugas(tramasBeto, 'beto').length === 0, fugas(tramasBeto, 'beto').join(', '));
const palabrasSeguidas = seguimiento.length;
ok('se vigilaron las palabras de los 4 turnos', palabrasSeguidas >= 9, String(palabrasSeguidas));
// las palabras ya acertadas SÍ son públicas: el espectador las recibe después (prueba de que la vigilancia detecta tramas con palabras)
ok('después de juzgadas, las palabras sí llegan al espectador (la vigilancia sí detecta palabras)', tramasEsp.some(f => f.d.includes(JSON.stringify(reg1.texto))));
await host.close(); await tv.close(); await ana.close(); await beto.close(); await esp.close();
for (const p of [host, tv, ana, beto, esp]) await p.ctx.close();

// ---------------------------------------------------------------------------------------------
// B. Modo manual: reloj con botón, resumen con botón y guardar/continuar
// ---------------------------------------------------------------------------------------------
{
  const h = await nuevo({ viewport: { width: 1280, height: 800 } }, 'host2');
  const t = await nuevo({ viewport: { width: 1280, height: 720 } }, 'tv2');
  await h.goto(`${BASE}/`);
  ok('sin partida guardada no se ofrece continuar (se limpió al terminar la anterior)', !(await visible(h, '#btn-continuar')));
  await h.click('#menu [data-ir="config"]');
  await h.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  await h.uncheck('input[name=modoGuiado]'); await h.fill('input[name=segundos]', '5'); await h.fill('input[name=rondas]', '1');
  await h.selectOption('select[name=entreTurnos]', 'manual'); await h.check('input[name=penalizaSalto]');
  await h.selectOption('select[name=pantalla]', 'linea');
  await h.click('#form-config button[type=submit]');
  await h.waitForSelector('#registro.activa'); await h.waitForSelector('#reg-codigo');
  const sala2 = await txt(h, '#reg-codigo');
  await t.goto(`${BASE}/publico.html?sala=${sala2}`); await t.waitForSelector('#espera.activa');
  await h.click('#btn-empezar'); await h.waitForSelector('#juego.activa'); await t.waitForSelector('#juego.activa', { timeout: 10000 });
  ok('equipos sin integrantes: actúa el equipo completo', (await txt(h, '#turno-quien')) === 'Actúa Equipo 1', await txt(h, '#turno-quien'));
  await t.evaluate(() => { window.__aviso = false; new MutationObserver(() => { if (!document.querySelector('#aviso').hidden) window.__aviso = true; }).observe(document.querySelector('#aviso'), { attributes: true }); });
  await h.click('#btn-empezar-turno'); await h.waitForSelector('#btn-reloj:not([hidden])');
  ok('modo manual: el reloj no corre solo y ofrece "Iniciar reloj"', (await txt(h, '#btn-reloj')) === 'Iniciar reloj' && await txt(h, '#turno-reloj') === '5');
  await h.waitForTimeout(1500);
  ok('pasado un momento sigue en 5 s (nadie lo inició)', await txt(h, '#turno-reloj') === '5' && await txt(t, '#reloj') === '5');
  await h.click('#btn-saltar, #btn-salto');
  await h.waitForFunction(() => document.querySelector('#turno-lista .pal.saltada'), null, { timeout: 8000 });
  await h.click('#btn-reloj');
  await esperaTxt(h, '#turno-estado', 'Se acabó el tiempo', 12000);
  ok('al llegar a cero en modo manual el turno NO se cierra solo: el anfitrión decide', await visible(h, '#turno') && !(await visible(h, '#cierre')) && await txt(h, '#turno-reloj') === '0');
  ok('la TV avisa ¡TIEMPO! a pantalla completa', await t.evaluate(() => window.__aviso));
  await h.click('#btn-terminar-turno'); await h.waitForSelector('#cierre:not([hidden])');
  const pts0 = await txt(h, '#cierre-texto');
  ok('con "Saltar resta 1" el turno nunca baja de 0 puntos', pts0.includes('sumó 0 puntos'), pts0);
  ok('resumen manual: no hay cuenta regresiva, solo el botón "Siguiente turno"', (await txt(h, '#cierre-acc button')) === 'Siguiente turno' && (await txt(h, '#cierre-cuenta')).includes('pulsa'));
  await h.waitForTimeout(3500);
  ok('el resumen manual espera: sigue ahí después de varios segundos', await visible(h, '#cierre') && await visible(t, '#cierre-pub'));
  // guardar y continuar: se recarga el anfitrión en pleno resumen
  await h.reload(); await h.waitForSelector('#menu.activa'); await h.waitForFunction(() => !document.querySelector('#btn-continuar').hidden, null, { timeout: 5000 }).catch(() => {});
  ok('con partida a medias el menú ofrece "Continuar partida"', await visible(h, '#btn-continuar'));
  await h.click('#btn-continuar'); await h.waitForSelector('#juego.activa'); await h.waitForSelector('#cierre:not([hidden])');
  ok('continuar restaura el resumen y los puntos', (await txt(h, '#cierre-texto')) === pts0 && (await txt(h, '#ronda')).includes('Turno 1 de 2'));
  await h.click('#cierre-acc button');
  await h.waitForSelector('#turno:not([hidden])');
  ok('"Siguiente turno" pasa al equipo 2', (await txt(h, '#turno-quien')).includes('Equipo 2') && await txt(t, '#t-actor') === 'Equipo 2');
  await h.click('#btn-empezar-turno'); await h.waitForSelector('#palabra-caja:not([hidden])');
  await h.click('#btn-ver'); const wm = await txt(h, '#palabra');
  await h.click('#btn-acierto');
  await h.waitForFunction(w0 => document.querySelector('#palabra').textContent !== w0, wm, { timeout: 8000 });
  await h.click('#btn-terminar-turno'); await h.waitForSelector('#cierre:not([hidden])');
  ok('último turno manual: el botón dice "Ver resultado"', (await txt(h, '#cierre-acc button')) === 'Ver resultado');
  await h.click('#cierre-acc button');
  await h.waitForSelector('#final.activa'); await t.waitForSelector('#final.activa', { timeout: 10000 });
  ok('final: gana el equipo 2 (el único que sumó)', (await txt(h, '#ganador')).includes('Ganó Equipo 2') && (await txt(t, '#ganador')).includes('Ganó Equipo 2'), await txt(t, '#ganador'));
  ok('terminada la partida ya no se ofrece continuarla', await h.evaluate(() => localStorage.getItem('cg_partida')) === null);
  await h.close(); await t.close(); await h.ctx.close(); await t.ctx.close();
}

await browser.close();
ok('sin errores de consola ni de página', errores.length === 0, errores.slice(0, 5).join(' | '));
const pasaron = res.filter(Boolean).length;
console.log(`\n${pasaron}/${res.length} pruebas pasaron`);
process.exit(pasaron === res.length ? 0 : 1);
