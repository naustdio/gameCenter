// Uso: node zumbadores.mjs <URL del juego> <carpeta de capturas>
// Anfitrión + TV + DOS celulares, cada uno en un contexto aislado (todo viaja por Supabase Realtime).
import { chromium, devices } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/cien-mexicanos';
const OUT = process.argv[3] ?? '.';
const res = [], errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };

const browser = await chromium.launch();
const nuevo = async (opts, nombre) => { const ctx = await browser.newContext(opts); const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errores.push(nombre + ': ' + m.text()); }); p.on('pageerror', e => errores.push(nombre + ': ' + e.message)); return p; };
const host = await nuevo({ viewport: { width: 1280, height: 800 } }, 'host');
const tv = await nuevo({ viewport: { width: 1280, height: 720 } }, 'tv');
const cel0 = await nuevo({ ...devices['iPhone 13'] }, 'cel0');
const cel1 = await nuevo({ ...devices['Pixel 7'] }, 'cel1');
host.on('dialog', d => d.accept());
const txt = async (p, s) => (await p.textContent(s)).trim();

// ---- arranque en línea
await host.goto(`${BASE}/`);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
await host.selectOption('select[name=pantalla]', 'linea');
await host.uncheck('input[name=registro]');   // la pantalla de registro tiene su propia prueba (registro-flujo.mjs)
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#sala-codigo');
const codigo = await txt(host, '#sala-codigo');
await tv.goto(`${BASE}/publico.html?sala=${codigo}`);
await tv.waitForSelector('#juego.activa', { timeout: 15000 });
await host.waitForSelector('#cara:not([hidden])');
ok('el panel de cara a cara explica cómo conectar celulares', await host.locator('#cel-enlaces:not([hidden])').count() === 1 && await host.locator('#cara-celulares [data-listo="0"]').count() === 2, await txt(host, '#cara-celulares'));
ok('los botones de enlace llevan el nombre de cada familia', (await host.locator('#cel-enlaces button').allTextContents()).join('|') === 'Copiar enlace Familia 1|Copiar enlace Familia 2');

// ---- celular 1: enlace directo con familia; celular 2: escribe el código y elige familia
await cel0.goto(`${BASE}/zumbador.html?sala=${codigo}&equipo=1`);
await cel0.waitForSelector('#registro.activa'); await cel0.click('#zsin');   // sin nombre: el flujo anterior al registro
await cel0.waitForSelector('#zumbador.activa');
await cel1.goto(`${BASE}/zumbador.html`);
await cel1.waitForSelector('#codigo.activa');
await cel1.fill('input[name=sala]', 'x'); await cel1.click('#form-codigo button');
ok('celular: código inválido muestra ayuda', await cel1.locator('#codigo-msg:not([hidden])').count() === 1);
await cel1.fill('input[name=sala]', codigo.toLowerCase()); await cel1.click('#form-codigo button');
await cel1.waitForSelector('#familia.activa');
ok('celular: sin familia en la URL pregunta cuál es', true);
await cel1.click('#familia [data-eq="2"]');
await cel1.waitForSelector('#registro.activa'); await cel1.click('#zsin');
await cel1.waitForSelector('#zumbador.activa');

await host.waitForFunction(() => document.querySelectorAll('#cara-celulares [data-listo="1"]').length === 2, null, { timeout: 15000 });
ok('el anfitrión ve conectados los dos celulares', true, await txt(host, '#cara-celulares'));
await cel0.waitForFunction(() => !document.querySelector('#gran').disabled, null, { timeout: 15000 });
await cel1.waitForFunction(() => !document.querySelector('#gran').disabled, null, { timeout: 15000 });
ok('con los zumbadores abiertos los dos botones se habilitan', await txt(cel0, '#gran') === '¡ZUMBA!' && await txt(cel1, '#gran') === '¡ZUMBA!');
ok('cada celular muestra el nombre de su familia', await txt(cel0, '#znombre') === 'Familia 1' && await txt(cel1, '#znombre') === 'Familia 2');
const sinScroll = await cel0.evaluate(() => ({ w: document.documentElement.scrollWidth, v: innerWidth, h: document.documentElement.scrollHeight, vh: innerHeight }));
ok('el celular no se desplaza (cabe en pantalla)', sinScroll.w <= sinScroll.v && sinScroll.h <= sinScroll.vh + 1, JSON.stringify(sinScroll));
await cel0.screenshot({ path: `${OUT}/zu-01-celular-abierto.png` });

// ---- los dos zumban "a la vez": solo gana uno
await Promise.all([cel0.tap('#gran'), cel1.tap('#gran')]);
await host.waitForFunction(() => /Responde Familia [12]/.test(document.querySelector('#cara-estado').textContent), null, { timeout: 10000 });
const quien = (await txt(host, '#cara-estado')).includes('Familia 1') ? 0 : 1;
const [ganador, perdedor] = quien === 0 ? [cel0, cel1] : [cel1, cel0];
ok('zumbidos simultáneos: el anfitrión registra solo uno', true, `ganó la familia ${quien + 1}`);
await tv.waitForSelector('#cara-pub .cara-eq.zumbo');
ok('la TV resalta a la misma familia', (await tv.locator('#cara-pub .cara-eq.zumbo').allTextContents()).join() === `Familia ${quien + 1}`);
await ganador.waitForFunction(() => document.querySelector('#zmsg').textContent.includes('Zumbaste primero'), null, { timeout: 8000 });
await perdedor.waitForFunction(() => document.querySelector('#zmsg').textContent.includes('fue más rápido'), null, { timeout: 8000 });
ok('el celular ganador y el perdedor ven el resultado correcto', await ganador.locator('#gran:disabled').count() === 1 && await perdedor.locator('#gran:disabled').count() === 1, await txt(perdedor, '#zmsg'));
await cel1.screenshot({ path: `${OUT}/zu-02-celular-resultado.png` });
await host.screenshot({ path: `${OUT}/zu-03-host-celulares.png` });

// ---- sigue el flujo normal: #1 → decide → Jugar; los celulares esperan
await host.click('#tablero li:nth-child(1)');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('gana el control'));
await host.click('#cara-acc button:has-text("Jugar")');
await host.waitForSelector('#cara', { state: 'hidden' });
await cel0.waitForFunction(() => document.querySelector('#zmsg').textContent.includes('Espera'), null, { timeout: 8000 });
ok('terminado el cara a cara los celulares quedan en espera', await cel0.locator('#gran:disabled').count() === 1);

// ---- siguiente ronda: se reabren; "Repetir zumbadores" también los reabre
await host.click('#btn-todas'); await host.click('#dar button:has-text("Dar a Familia 1")'); await host.click('#btn-sig');
await host.waitForSelector('#cara:not([hidden])');
await cel1.waitForFunction(() => !document.querySelector('#gran').disabled, null, { timeout: 10000 });
ok('en la ronda siguiente los zumbadores vuelven a abrirse', true);
await cel1.tap('#gran');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Familia 2'), null, { timeout: 8000 });
ok('un solo celular también funciona', true);
await host.click('#cara-acc button:has-text("Repetir")');
await cel0.waitForFunction(() => !document.querySelector('#gran').disabled, null, { timeout: 8000 });
ok('"Repetir zumbadores" reabre los botones de los celulares', true);

// ---- un celular se va
await cel1.close();
await host.waitForFunction(() => document.querySelectorAll('#cara-celulares [data-listo]')[1]?.dataset.listo === '0', null, { timeout: 20000 });
ok('al cerrar un celular el anfitrión lo ve desconectado', true, await txt(host, '#cara-celulares'));

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
