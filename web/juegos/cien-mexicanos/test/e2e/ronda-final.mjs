// Uso: node ronda-final.mjs <URL del juego> <carpeta de capturas>
// Anfitrión y TV en contextos aislados (sala en línea). Ronda final: ganar el premio y no alcanzar la meta.
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/cien-mexicanos';
const OUT = process.argv[3] ?? '.';
const res = [], errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };

const browser = await chromium.launch();
const ctxHost = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const ctxTv = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const host = await ctxHost.newPage(), tv = await ctxTv.newPage();
for (const [n, p] of [['host', host], ['tv', tv]]) { p.on('console', m => { if (m.type() === 'error') errores.push(n + ': ' + m.text()); }); p.on('pageerror', e => errores.push(n + ': ' + e.message)); }
host.on('dialog', d => d.accept());
const txt = async (p, s) => (await p.textContent(s)).trim();
const cabe = async (p) => { await new Promise(r => setTimeout(r, 700)); const a = await p.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight })); return [a.doc <= a.ven + 1, JSON.stringify(a)]; };

// ---- una partida corta (1 ronda) que gana la Familia 2
await host.goto(`${BASE}/`);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
await host.selectOption('select[name=caraACara]', 'no');
await host.fill('input[name=rondas]', '1');
await host.click('summary:has-text("Ronda final")');                       // la sección empieza plegada
await host.fill('input[name=finalSegJ1]', '8'); await host.fill('input[name=finalSegJ2]', '6');
await host.fill('input[name=finalMeta]', '100'); await host.fill('input[name=finalPremio]', 'Una pizza familiar');
await host.selectOption('select[name=pantalla]', 'linea');
await host.uncheck('input[name=registro]');   // la pantalla de registro tiene su propia prueba (registro-flujo.mjs)
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#sala-codigo');
const codigo = await txt(host, '#sala-codigo');
await tv.goto(`${BASE}/publico.html?sala=${codigo}`);
await tv.waitForSelector('#juego.activa', { timeout: 15000 });
await host.click('#tablero li:nth-child(1)');
await host.click('#dar button:has-text("Dar a Familia 2")');
await host.click('#btn-sig');                                    // "Ver resultado" (última ronda)
await host.waitForSelector('#final.activa');
ok('al terminar la partida aparece el botón "Ronda final"', await host.locator('#btn-rf:not([hidden])').count() === 1);
await host.screenshot({ path: `${OUT}/rf-01-final.png` });

// ---- ronda final 1: se gana el premio
await host.click('#btn-rf');
await host.waitForSelector('#rfinal.activa');
ok('la familia ganadora viene preseleccionada', await host.inputValue('#rf-familia') === '1');
await tv.waitForSelector('#rondafinal.activa', { timeout: 10000 });
ok('la TV muestra la pantalla de ronda final', (await txt(tv, '.rf-cab')).includes('RONDA FINAL') && (await txt(tv, '#rfp-familia')) === 'Familia 2');
ok('la TV tiene 5 filas con las preguntas', await tv.locator('#rfp-tabla .rf-fila').count() === 5);
await host.click('#rf-acc button:has-text("Empezar jugador 1")');
await tv.waitForSelector('#rfp-reloj:not([hidden])', { timeout: 8000 });
ok('el reloj corre en la TV', true, await txt(tv, '#rfp-reloj'));
await host.waitForSelector('#rf-turno:not([hidden])');
ok('el anfitrión ve la pregunta y las 5 respuestas', await host.locator('#rf-resp button').count() === 5, (await txt(host, '#rf-pregunta')).slice(0, 60));
await host.click('#rf-resp button:nth-child(1)');
await host.click('#rf-resp button:nth-child(1)');
await tv.waitForFunction(() => document.querySelectorAll('#rfp-tabla .rf-c.visible').length === 2, null, { timeout: 8000 });
ok('la TV va mostrando las respuestas del jugador que juega', true);
ok('solo se ve la columna del jugador 1', await tv.locator('#rfp-tabla .rf-fila:nth-child(1) .rf-c:nth-child(2).visible').count() === 1 && await tv.locator('#rfp-tabla .rf-c:nth-child(3).visible').count() === 0);
const [cabe1, d1] = await cabe(tv); ok('la TV cabe en 720p durante la ronda final', cabe1, d1);
await tv.screenshot({ path: `${OUT}/rf-02-tv-j1.png` });
for (let i = 0; i < 3; i++) await host.click('#rf-resp button:nth-child(1)');
await host.waitForFunction(() => document.querySelector('#rf-estado').textContent.includes('jugador 1 terminó'));
ok('contestar las 5 termina el turno del jugador 1 solo', await tv.locator('#rfp-reloj:not([hidden])').count() === 0);
ok('con el turno terminado la TV no enseña las respuestas del jugador 1', await tv.locator('#rfp-tabla .rf-c.visible').count() === 0);

// jugador 2: no puede repetir
await host.click('#rf-acc button:has-text("Empezar jugador 2")');
await host.waitForSelector('#rf-turno:not([hidden])');
ok('el panel marca la respuesta que ya dijo el jugador 1', (await host.locator('#rf-resp button:nth-child(1)').textContent()).includes('ya la dijo'));
await host.click('#rf-resp button:nth-child(1)');
ok('repetir una respuesta del jugador 1 no cuenta', (await txt(host, '#rf-estado')).includes('ya la dijo') && (await txt(host, '#rf-pregunta')).includes('Pregunta 1 de 5'));
await host.click('#rf-resp button:nth-child(2)');
await tv.waitForFunction(() => document.querySelectorAll('#rfp-tabla .rf-c.visible').length === 1, null, { timeout: 8000 });
ok('mientras juega el jugador 2 la TV oculta la columna del jugador 1', await tv.locator('#rfp-tabla .rf-c:nth-child(2).visible').count() === 0 && await tv.locator('#rfp-tabla .rf-c:nth-child(3).visible').count() === 1);
// se acaba el tiempo del jugador 2 (6 s)
await host.waitForFunction(() => document.querySelector('#rf-estado').textContent.includes('jugador 2 terminó'), null, { timeout: 15000 });
ok('al acabarse el tiempo el turno del jugador 2 se cierra', true);
await tv.waitForFunction(() => document.querySelector('#rfp-msg').textContent.includes('cuánto sumaron'), null, { timeout: 8000 });
ok('la TV todavía no revela el resultado', await tv.locator('#rfp-tabla .rf-c.visible').count() === 0);

await host.click('#rf-acc button:has-text("Revelar resultado")');
await tv.waitForFunction(() => document.querySelector('#rfp-msg').textContent.includes('PREMIO MAYOR'), null, { timeout: 8000 });
ok('se revelan las dos columnas', await tv.locator('#rfp-tabla .rf-c.visible').count() === 10);
ok('el resultado muestra premio y total', (await txt(tv, '#rfp-msg')).includes('Una pizza familiar') && (await txt(tv, '#rfp-totales')).includes('TOTAL'), (await txt(tv, '#rfp-totales')));
const [cabe2, d2] = await cabe(tv); ok('el resultado cabe en 720p', cabe2, d2);
await tv.screenshot({ path: `${OUT}/rf-03-tv-resultado.png` });
await host.screenshot({ path: `${OUT}/rf-04-host-resultado.png` });

// ---- ronda final 2 (sin meta): no sabe ×5 y se acaba el turno del 2 → "faltaron"
await host.click('#rf-acc button:has-text("Volver a la pantalla final")');
await host.waitForSelector('#final.activa');
await tv.waitForSelector('#final.activa', { timeout: 8000 });
ok('volver a la pantalla final también cambia la TV', true);
await host.click('#btn-rf'); await host.waitForSelector('#rfinal.activa');
await host.click('#rf-acc button:has-text("Empezar jugador 1")');
for (let i = 0; i < 5; i++) await host.click('#rf-nosabe');
await host.click('#rf-acc button:has-text("Empezar jugador 2")');
await host.click('#rf-acc button:has-text("Terminar turno ahora")');
await host.click('#rf-acc button:has-text("Revelar resultado")');
await tv.waitForFunction(() => document.querySelector('#rfp-msg').textContent.includes('faltaron'), null, { timeout: 8000 });
ok('sin llegar a la meta se avisa cuánto faltó', (await txt(tv, '#rfp-msg')).includes('faltaron 100'), await txt(tv, '#rfp-msg'));
await host.click('#rf-acc button:has-text("Volver a la pantalla final")');
await tv.waitForSelector('#final.activa', { timeout: 8000 });

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
