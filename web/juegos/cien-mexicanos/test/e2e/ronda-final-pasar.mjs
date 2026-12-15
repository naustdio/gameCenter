// Uso: node ronda-final-pasar.mjs <URL del juego> <carpeta de capturas>
// Entrega 4: ronda final con "Pasar (volver después)" y jugadores elegidos del registro. Anfitrión + TV por Supabase Realtime.
//  A. Familia 2 registrada (Luis, Carla, Dani): se eligen Carla y Dani; el 1 pasa la P1, contesta P2..P5 y vuelve a la P1 (el turno termina solo);
//     el 2 repite una respuesta del 1 al volver (no cuenta). La TV marca la pasada y muestra los nombres.
//  B. Tiempo agotado con preguntas pasadas: valen 0.
//  C. Familia sin integrantes: no hay selectores y todo sigue como "jugador 1/2".
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/cien-mexicanos';
const OUT = process.argv[3] ?? '.';
const res = [], errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };

const browser = await chromium.launch();
let host, tv;
async function paginas() {       // contextos nuevos: la configuración (y los integrantes registrados) viven en el navegador
  const ch = await browser.newContext({ viewport: { width: 1280, height: 800 } }), ct = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  host = await ch.newPage(); tv = await ct.newPage();
  for (const [n, p] of [['host', host], ['tv', tv]]) { p.on('console', m => { if (m.type() === 'error') errores.push(n + ': ' + m.text()); }); p.on('pageerror', e => errores.push(n + ': ' + e.message)); }
  host.on('dialog', d => d.accept());
  return [ch, ct];
}
let ctxs = await paginas();
const txt = async (p, s) => (await p.textContent(s)).trim();
const esperaTxt = (p, s, t, ms = 15000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [s, t], { timeout: ms });
const cabe = async p => { await new Promise(r => setTimeout(r, 700)); const a = await p.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight })); return [a.doc <= a.ven + 1, JSON.stringify(a)]; };
// puntos que muestra el anfitrión por jugador y pregunta (null = sin respuesta)
const celdas = () => host.evaluate(() => [...document.querySelectorAll('#rf-tabla tbody tr')].map(tr => [2, 3].map(c => { const m = tr.cells[c].textContent.match(/· (\d+)$/); return m ? +m[1] : null; })));
const suma = (m, j) => m.reduce((a, f) => a + (f[j] ?? 0), 0);
const pend = () => host.locator('#rf-pend .rf-pend-chip').allTextContents().then(l => l.map(t => t.trim()));
const preguntaN = async () => Number((await txt(host, '#rf-pregunta')).match(/Pregunta (\d)/)[1]);

// Partida corta (1 ronda, modo libre) que gana la Familia 2; `registrar` = integrantes de la Familia 2.
async function hastaRondaFinal(registrar, { segJ1 = 10, segJ2 = 8, meta = 100 } = {}) {
  await host.goto(`${BASE}/`);
  await host.click('#menu [data-ir="config"]');
  await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  await host.selectOption('select[name=caraACara]', 'no');
  await host.fill('input[name=rondas]', '1');
  await host.uncheck('input[name=modoGuiado]');
  if (!registrar) await host.uncheck('input[name=registro]');
  await host.click('summary:has-text("Ronda final")');
  await host.fill('input[name=finalSegJ1]', String(segJ1)); await host.fill('input[name=finalSegJ2]', String(segJ2)); await host.fill('input[name=finalMeta]', String(meta));
  await host.selectOption('select[name=pantalla]', 'linea');
  await host.click('#form-config button[type=submit]');
  let codigo;
  if (registrar) {
    await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    codigo = await txt(host, '#reg-codigo');
    for (const n of ['Luis', 'Carla', 'Dani']) { const inp = host.locator('.reg-fam[data-fam="1"] .reg-add input'); await inp.fill(n); await inp.press('Enter'); }
    await tv.goto(`${BASE}/publico.html?sala=${codigo}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    await host.click('#btn-empezar');
  } else {
    await host.waitForSelector('#sala-codigo'); codigo = await txt(host, '#sala-codigo');
    await tv.goto(`${BASE}/publico.html?sala=${codigo}`);
  }
  await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa', { timeout: 15000 });
  await host.click('#tablero li:nth-child(1)');
  await host.click('#dar button:has-text("Dar a Familia 2")');
  await host.click('#btn-sig');
  await host.waitForSelector('#final.activa');
  await host.click('#btn-rf'); await host.waitForSelector('#rfinal.activa');
  await tv.waitForSelector('#rondafinal.activa', { timeout: 10000 });
}

// =====================================================================================================
// A. Pasar y volver con jugadores elegidos
// =====================================================================================================
await hastaRondaFinal(true);
ok('A1 los selectores de jugadores traen por defecto a los dos primeros (capitán primero)', await host.inputValue('#rf-j1') === '0' && await host.inputValue('#rf-j2') === '1'
  && (await host.locator('#rf-j1 option:checked').textContent()) === 'Luis' && (await host.locator('#rf-j2 option:checked').textContent()) === 'Carla');
ok('A1 los selectores traen a los 3 integrantes', await host.locator('#rf-j1 option').count() === 3);
await host.selectOption('#rf-j1', '1');            // Carla como jugador 1: Luis pasa a jugador 2 (se intercambian, no se repite)
ok('A2 elegir al mismo que el otro jugador los intercambia', await host.inputValue('#rf-j1') === '1' && await host.inputValue('#rf-j2') === '0');
await host.selectOption('#rf-j2', '2');            // Dani como jugador 2
ok('A2 se eligen Carla (1) y Dani (2)', await host.inputValue('#rf-j1') === '1' && await host.inputValue('#rf-j2') === '2');
ok('A2 el estado y el botón nombran a los elegidos', (await txt(host, '#rf-estado')).includes('Carla') && (await txt(host, '#rf-estado')).includes('Dani') && (await host.locator('#rf-acc button.grande').first().textContent()).includes('Carla'));
await tv.waitForFunction(() => document.querySelector('#rfp-jugador').textContent.includes('Carla'), null, { timeout: 8000 });
ok('A2 la TV muestra los nombres desde "listo" (Carla y Dani)', (await txt(tv, '#rfp-jugador')) === 'Carla y Dani', await txt(tv, '#rfp-jugador'));
await host.screenshot({ path: `${OUT}/pasar-01-host-listo.png` });
await tv.screenshot({ path: `${OUT}/pasar-02-tv-listo.png` });

await host.click('#rf-acc button:has-text("Empezar jugador 1")');
await host.waitForSelector('#rf-turno:not([hidden])');
ok('A3 el panel tiene "Pasar (volver después)" y "No sabe (0 puntos)" con 44 px o más', await host.locator('#rf-pasar').textContent() === 'Pasar (volver después)' && await host.locator('#rf-nosabe').textContent() === 'No sabe (0 puntos)'
  && (await host.locator('#rf-pasar').boundingBox()).height >= 44 && (await host.locator('#rf-nosabe').boundingBox()).height >= 44);
ok('A3 el estado dice que juega Carla', (await txt(host, '#rf-estado')).includes('Carla (jugador 1)'));
await tv.waitForFunction(() => document.querySelector('#rfp-jugador').textContent === 'Carla', null, { timeout: 8000 });
ok('A3 la TV encabeza con Carla', true);
await host.click('#rf-pasar');
ok('A4 pasar la P1 salta a la P2 y la deja pendiente', await preguntaN() === 2 && (await pend()).length === 1 && (await pend())[0].includes('Pregunta 1'), (await pend()).join('|'));
await tv.waitForSelector('#rfp-tabla .rf-fila.pasada', { timeout: 8000 });
ok('A4 la TV marca la fila 1 como pasada y la fila activa es la 2', await tv.locator('#rfp-tabla .rf-fila:nth-child(1).pasada .rf-pasada:not([hidden])').count() === 1 && await tv.locator('#rfp-tabla .rf-fila:nth-child(2).actual').count() === 1);
ok('A4 la etiqueta de la TV dice "Pasada" y el total avisa 1 pendiente', (await txt(tv, '#rfp-tabla .rf-fila:nth-child(1) .rf-pasada')) === 'Pasada' && (await txt(tv, '#rfp-totales')).includes('1 pendiente'), await txt(tv, '#rfp-totales'));
await host.screenshot({ path: `${OUT}/pasar-03-host-pendiente.png` });
await tv.screenshot({ path: `${OUT}/pasar-04-tv-pendiente.png` });
const [cabe1, d1] = await cabe(tv); ok('A4 la TV con una pasada cabe en 720p', cabe1, d1);
for (let i = 0; i < 4; i++) await host.click('#rf-resp button:nth-child(1)');          // P2..P5
await esperaTxt(host, '#rf-pregunta', 'Pregunta 1 de 5 (la pasaste antes)');
ok('A5 tras la última se regresa a la P1 y el turno sigue abierto', (await host.locator('#rf-turno:not([hidden])').count()) === 1 && await tv.locator('#rfp-reloj:not([hidden])').count() === 1);
await tv.waitForFunction(() => document.querySelector('#rfp-tabla .rf-fila:nth-child(1).actual.pasada'), null, { timeout: 8000 });
ok('A5 en la TV la fila activa volvió a la P1 pasada', true);
ok('A5 "Pasar" queda desactivado: es la única que falta', await host.locator('#rf-pasar').isDisabled());
await host.click('#rf-resp button:nth-child(1)');                                         // P1
await esperaTxt(host, '#rf-estado', 'Carla terminó');
ok('A6 contestar la última pendiente termina el turno solo (sin reloj ni botón de terminar)', await tv.locator('#rfp-reloj:not([hidden])').count() === 0 && await host.locator('#rf-acc button:has-text("Terminar turno")').count() === 0);
let m = await celdas();
ok('A6 las 5 respuestas del jugador 1 quedaron registradas', m.every(f => f[0] !== null) && suma(m, 0) > 0, JSON.stringify(m.map(f => f[0])));
const j1 = suma(m, 0);

await host.click('#rf-acc button:has-text("Empezar jugador 2")');
await host.waitForSelector('#rf-turno:not([hidden])');
ok('A7 el panel nombra a Dani y marca la respuesta de Carla', (await txt(host, '#rf-estado')).includes('Dani (jugador 2)') && (await host.locator('#rf-resp button:nth-child(1)').textContent()).includes('ya la dijo Carla'));
await host.click('#rf-pasar');                                                           // pasa la P1
for (let i = 0; i < 4; i++) await host.click('#rf-resp button:nth-child(2)');             // P2..P5 con la respuesta 2 (el 1 dijo la 1)
await esperaTxt(host, '#rf-pregunta', 'Pregunta 1 de 5');
await host.click('#rf-resp button:nth-child(1)');                                         // repite lo que dijo Carla en la P1
ok('A8 al volver, repetir la respuesta de Carla no cuenta y sigue en la P1', (await txt(host, '#rf-estado')).includes('ya la dijo Carla') && await preguntaN() === 1 && (await celdas())[0][1] === null);
await host.screenshot({ path: `${OUT}/pasar-05-host-repetida.png` });
await host.click('#rf-resp button:nth-child(3)');
await esperaTxt(host, '#rf-estado', 'Dani terminó');
m = await celdas(); const j2 = suma(m, 1);
ok('A8 otra respuesta sí cuenta y el turno 2 termina solo', m.every(f => f[1] !== null) && j2 > 0, JSON.stringify(m.map(f => f[1])));
await host.click('#rf-acc button:has-text("Revelar resultado")');
await tv.waitForFunction(() => document.querySelector('#rfp-totales').textContent.includes('TOTAL'), null, { timeout: 8000 });
ok('A9 la TV suma bien y muestra los nombres en los totales', (await txt(tv, '#rfp-totales')) === `Carla: ${j1} · Dani: ${j2} · TOTAL ${j1 + j2}`, await txt(tv, '#rfp-totales'));
ok('A9 el resultado se compara con la meta (100)', (await txt(tv, '#rfp-msg')).length > 0 && (j1 + j2 >= 100) === (await tv.locator('#rfp-msg.gano').count() === 1));
const [cabe2, d2] = await cabe(tv); ok('A9 el resultado cabe en 720p', cabe2, d2);
await tv.screenshot({ path: `${OUT}/pasar-06-tv-resultado.png` });
await host.screenshot({ path: `${OUT}/pasar-07-host-resultado.png` });

// =====================================================================================================
// B. Tiempo agotado con preguntas pasadas
// =====================================================================================================
await host.click('#rf-acc button:has-text("Volver a la pantalla final")');
await host.waitForSelector('#final.activa');
await host.click('#btn-rf'); await host.waitForSelector('#rfinal.activa');
ok('B1 la ronda nueva vuelve a traer los dos primeros por defecto', await host.inputValue('#rf-j1') === '0' && await host.inputValue('#rf-j2') === '1');
await host.click('#rf-acc button:has-text("Empezar jugador 1")'); await host.waitForSelector('#rf-turno:not([hidden])');
await host.click('#rf-pasar');                              // pasa P1
await host.click('#rf-resp button:nth-child(1)');           // contesta P2
await host.click('#rf-pasar');                              // pasa P3
ok('B2 hay dos pendientes (P1 y P3) y se está en la P4', (await pend()).length === 2 && await preguntaN() === 4, (await pend()).join('|'));
await esperaTxt(host, '#rf-estado', 'Luis terminó');       // se acaba el tiempo del jugador 1 (10 s)
m = await celdas();
ok('B2 al acabarse el tiempo lo pasado y lo que faltaba vale 0 y solo cuenta la P2', m.every(f => f[0] !== null) && m[0][0] === 0 && m[2][0] === 0 && m[3][0] === 0 && m[4][0] === 0 && m[1][0] > 0 && suma(m, 0) === m[1][0], JSON.stringify(m.map(f => f[0])));
ok('B2 el turno terminó: sin pendientes ni reloj', await tv.locator('#rfp-reloj:not([hidden])').count() === 0 && await host.locator('#rf-pend:not([hidden])').count() === 0);
await tv.waitForFunction(() => !document.querySelector('#rfp-tabla .rf-fila.pasada'), null, { timeout: 8000 });
ok('B2 la TV ya no marca preguntas pasadas', true);
await host.click('#rf-acc button:has-text("Empezar jugador 2")'); await host.waitForSelector('#rf-turno:not([hidden])');
await host.click('#rf-pasar');
await host.click('#rf-acc button:has-text("Terminar turno ahora")');
m = await celdas();
ok('B3 terminar el turno con una pregunta pasada la deja en 0', m.every(f => f[1] === 0));
await host.click('#rf-acc button:has-text("Revelar resultado")');
await tv.waitForFunction(() => document.querySelector('#rfp-totales').textContent.includes('TOTAL'), null, { timeout: 8000 });
ok('B3 la TV muestra solo los puntos de la P2', (await txt(tv, '#rfp-totales')).includes(`Luis: ${m.length && (await celdas())[1][0]}`), await txt(tv, '#rfp-totales'));
await host.click('#rf-acc button:has-text("Volver a la pantalla final")'); await host.waitForSelector('#final.activa');

// =====================================================================================================
// C. Familia sin integrantes: igual que antes
// =====================================================================================================
for (const c of ctxs) await c.close();
ctxs = await paginas();
await hastaRondaFinal(false);
ok('C1 sin integrantes no hay selectores de jugadores', await host.locator('#rf-j1-lbl:not([hidden])').count() === 0 && await host.locator('#rf-j2-lbl:not([hidden])').count() === 0);
await tv.waitForFunction(() => document.querySelector('#rfp-jugador').textContent === 'preparándose', null, { timeout: 8000 });
await host.click('#rf-acc button:has-text("Empezar jugador 1")'); await host.waitForSelector('#rf-turno:not([hidden])');
ok('C2 se sigue hablando del "jugador 1" y también se puede pasar', (await txt(host, '#rf-estado')).includes('jugador 1') && await host.locator('#rf-pasar').isEnabled());
await tv.waitForFunction(() => document.querySelector('#rfp-jugador').textContent === 'jugador 1', null, { timeout: 8000 });
ok('C2 la TV dice "jugador 1"', true);
await host.click('#rf-pasar'); await tv.waitForSelector('#rfp-tabla .rf-fila.pasada', { timeout: 8000 });
ok('C2 la TV marca la pasada también sin nombres', true);

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
