// Uso: node sala-linea.mjs <URL del juego> <carpeta de capturas>
// Anfitrión y TV en CONTEXTOS AISLADOS: no comparten BroadcastChannel, así que todo viaja por Supabase Realtime.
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

// 1) El anfitrión elige "otro dispositivo"
await host.goto(`${BASE}/`);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
await host.selectOption('select[name=pantalla]', 'linea');
await host.fill('input[name=segundos]', '5');
await host.selectOption('select[name=caraACara]', 'no');
await host.uncheck('input[name=registro]');   // la pantalla de registro tiene su propia prueba (registro-flujo.mjs)
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#juego.activa');
await host.waitForSelector('#sala-linea:not([hidden])', { timeout: 15000 });
const codigo = (await host.textContent('#sala-codigo')).trim();
ok('modo en línea: el anfitrión muestra un código de 6 caracteres', /^[A-HJ-NP-Z2-9]{6}$/.test(codigo), codigo);
ok('no se abrió ventana nueva (la pantalla va en otro dispositivo)', ctxHost.pages().length === 1);
ok('el panel muestra el enlace de la pantalla pública', (await host.textContent('#sala-url')).endsWith('/publico.html'), (await host.textContent('#sala-url')).trim());
const usaLocalhost = /\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE);
ok('avisa que "localhost" no sirve en la TV solo cuando se abrió así', (await host.locator('#sala-aviso:not([hidden])').count() === 1) === usaLocalhost, usaLocalhost ? 'localhost: con aviso' : 'por IP: sin aviso');
ok('estado: esperando la pantalla', (await host.textContent('#estado-publica')).includes('Esperando'), (await host.textContent('#estado-publica')).trim());
await host.screenshot({ path: `${OUT}/sl-01-host-esperando.png` });

// 2) La TV entra con el código
await tv.goto(`${BASE}/publico.html`);
await tv.waitForSelector('#codigo.activa');
await tv.fill('input[name=sala]', 'zz');
await tv.click('#form-codigo button');
ok('código inválido: mensaje de ayuda', await tv.locator('#codigo-msg:not([hidden])').count() === 1);
await tv.screenshot({ path: `${OUT}/sl-02-tv-codigo.png` });
await tv.fill('input[name=sala]', codigo.toLowerCase());
await Promise.all([tv.waitForURL(`**/publico.html?sala=${codigo}`), tv.click('#form-codigo button')]);
await tv.waitForSelector('#juego.activa', { timeout: 15000 });
ok('la TV recibe el juego en curso al entrar (estado inicial por presencia)', true);
await host.waitForFunction(() => document.querySelector('#estado-publica').textContent.includes('conectada'), null, { timeout: 15000 });
ok('el anfitrión ve "pantalla conectada"', true, (await host.textContent('#estado-publica')).trim());
ok('el panel de sala se oculta al conectarse', await host.locator('#sala-linea:not([hidden])').count() === 0);

// 3) Sincronización
const pregunta = (await host.textContent('#pregunta')).trim();
ok('la TV muestra la misma pregunta', (await tv.textContent('#pregunta')).trim() === pregunta);
ok('la TV no trae respuestas ocultas en el DOM', !(await tv.locator('#tablero .t').allTextContents()).some(t => t.trim()));
await host.click('#tablero li:nth-child(1)');
await tv.waitForSelector('#tablero li.rev', { timeout: 8000 });
ok('revelar en el anfitrión se ve en la TV', (await tv.textContent('#banco')).trim() === (await host.textContent('#banco')).trim());
await host.click('#btn-x');
await tv.waitForSelector('#aviso:not([hidden])', { timeout: 8000 });
ok('strike: aviso a pantalla completa en la TV', (await tv.textContent('#aviso .aviso-x')).includes('✗'));
await tv.screenshot({ path: `${OUT}/sl-03-tv-strike.png` });
await tv.waitForSelector('#aviso', { state: 'hidden', timeout: 6000 });
await host.click('#btn-timer');
await tv.waitForSelector('#reloj:not([hidden])', { timeout: 8000 });
ok('el reloj corre en la TV', true);
await host.click('#btn-timer');   // detener
await host.click('#btn-todas'); await host.click('#familias .familia:nth-child(2)');
await tv.waitForFunction(() => document.querySelector('#familias .familia:nth-child(2)').classList.contains('turno'), null, { timeout: 8000 });
ok('cambiar el turno en el anfitrión se ve en la TV', true);

// 4) La TV se cierra y el anfitrión se entera; vuelve a entrar y recupera el estado
await tv.close();
await host.waitForFunction(() => document.querySelector('#estado-publica').textContent.includes('Esperando'), null, { timeout: 20000 });
ok('al cerrar la TV, el anfitrión vuelve a "esperando"', true);
const tv2 = await ctxTv.newPage();
tv2.on('pageerror', e => errores.push('tv2: ' + e.message));
await tv2.setViewportSize({ width: 1280, height: 720 });
await tv2.goto(`${BASE}/publico.html?sala=${codigo}`);
await tv2.waitForSelector('#juego.activa', { timeout: 15000 });
ok('al reconectar la TV recupera el estado actual', (await tv2.textContent('#pregunta')).trim() === pregunta && await tv2.locator('#tablero li.rev').count() >= 1);
await new Promise(r => setTimeout(r, 900));   // que termine la animación de giro
const alto = await tv2.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight, desborda: getComputedStyle(document.body).overflow }));
ok('la TV cabe en 720p también en línea y nunca se desplaza', alto.doc <= alto.ven + 1 && alto.desborda === 'hidden', JSON.stringify(alto));

// 5) Fin de partida
await host.click('#btn-fin');
await tv2.waitForSelector('#final.activa', { timeout: 8000 });
ok('terminar: pantalla final en la TV', true, (await tv2.textContent('#ganador')).trim());
await tv2.screenshot({ path: `${OUT}/sl-04-tv-final.png` });

// 6) Sala sin anfitrión
const solo = await ctxTv.newPage(); solo.on('pageerror', e => errores.push('solo: ' + e.message));
await solo.goto(`${BASE}/publico.html?sala=QQQQQQ`);
await solo.waitForSelector('#espera.activa');
await new Promise(r => setTimeout(r, 1500));
ok('sala sin anfitrión: queda esperando (no muestra datos)', await solo.locator('#espera.activa').count() === 1 && (await solo.textContent('#sala')).trim() === 'QQQQQQ');

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
