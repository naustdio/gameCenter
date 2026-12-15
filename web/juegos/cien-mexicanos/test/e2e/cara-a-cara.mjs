// Uso: node cara-a-cara.mjs <URL del juego> <carpeta de capturas>
// Anfitrión y TV en contextos aislados (sala en línea). Entrega 1: teclado y botones del anfitrión.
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

// ---- arranque: en línea, con cara a cara en cada ronda
await host.goto(`${BASE}/`);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
ok('el cara a cara viene activado "en cada ronda" por defecto', await host.inputValue('select[name=caraACara]') === 'cada');
await host.selectOption('select[name=pantalla]', 'linea');
await host.uncheck('input[name=registro]');   // la pantalla de registro tiene su propia prueba (registro-flujo.mjs)
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#sala-codigo');
const codigo = await txt(host, '#sala-codigo');
await tv.goto(`${BASE}/publico.html?sala=${codigo}`);
await tv.waitForSelector('#juego.activa', { timeout: 15000 });
await host.waitForFunction(() => document.querySelector('#estado-publica').textContent.includes('conectada'));

// ---- ronda 1: teclado
await host.waitForSelector('#cara:not([hidden])');
ok('el panel de cara a cara aparece al empezar la ronda', (await txt(host, '#cara-estado')).includes('Zumbadores abiertos'));
ok('durante el cara a cara el strike y el reloj están bloqueados', await host.locator('#btn-x:disabled').count() === 1 && await host.locator('#btn-timer:disabled').count() === 1);
await tv.waitForSelector('#cara-pub:not([hidden])');
ok('la TV muestra el banner ¡CARA A CARA!', (await txt(tv, '#cara-pub .cara-titulo')).includes('CARA A CARA'));
ok('la TV muestra las dos familias', (await tv.locator('#cara-pub .cara-eq').allTextContents()).join('|') === 'Familia 1|Familia 2');
const alto = await tv.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight }));
ok('con el banner la TV sigue cabiendo en 720p', alto.doc <= alto.ven + 1, JSON.stringify(alto));
await tv.screenshot({ path: `${OUT}/ca-01-tv-abierto.png` });
await host.screenshot({ path: `${OUT}/ca-02-host-abierto.png` });

await host.keyboard.press('a');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Familia 1'));
ok('tecla A: zumba la familia 1', true);
await host.keyboard.press('l');
ok('el segundo zumbido queda bloqueado', (await txt(host, '#cara-estado')).includes('Responde Familia 1'));
await tv.waitForSelector('#cara-pub .cara-eq.zumbo');
ok('la TV resalta a quien zumbó', (await tv.locator('#cara-pub .cara-eq.zumbo').allTextContents()).join() === 'Familia 1' && await tv.locator('#familias .familia.zumbo').count() === 1);
await tv.screenshot({ path: `${OUT}/ca-03-tv-zumbo.png` });
await host.click('#tablero li:nth-child(1)');                                   // respuesta #1
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('gana el control'));
ok('la respuesta #1 gana el control al instante', (await txt(host, '#cara-estado')).includes('Familia 1'));
ok('lo revelado suma al banco', Number(await txt(host, '#banco')) > 0, await txt(host, '#banco'));
await tv.waitForFunction(() => document.querySelector('#cara-pub .cara-tag.gana')?.textContent.includes('Gana el control') && document.querySelector('#cara-pub .cara-msg').textContent.includes('jugar o pasar'));
ok('la TV anuncia al ganador del control y pregunta si juega o pasa', true, await txt(tv, '#cara-pub .cara-msg'));
await tv.screenshot({ path: `${OUT}/ca-04-tv-decide.png` });
const banco1 = await txt(host, '#banco');
await host.click('#cara-acc button:has-text("Jugar")');
await host.waitForSelector('#cara', { state: 'hidden' });
ok('"Jugar": termina el cara a cara y se conserva el banco', (await txt(host, '#banco')) === banco1);
await tv.waitForSelector('#cara-pub', { state: 'hidden' });
ok('la TV oculta el banner', true);
ok('el turno es de la familia que zumbó y jugó', await host.locator('#familias .familia:nth-child(1).turno').count() === 1 && await tv.locator('#familias .familia:nth-child(1).turno').count() === 1);
ok('la ronda normal se desbloquea', await host.locator('#btn-x:not(:disabled)').count() === 1);
await host.click('#btn-x');
ok('el strike funciona ya en la ronda', await host.locator('#strikes .x').count() === 1);

// ---- ronda 2: botones manuales, segundo intento y "Pasar"
await host.click('#btn-todas');
await host.click('#dar button:has-text("Dar a Familia 1")');
await host.click('#btn-sig');
await host.waitForSelector('#cara:not([hidden])');
ok('la ronda siguiente vuelve a empezar con cara a cara', true);
await host.click('#cara-acc button:has-text("Zumbó Familia 2")');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Familia 2'));
await host.click('#tablero li:nth-child(4)');                                    // 4ª respuesta: no gana al instante
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Familia 1'));
ok('si no es la #1 responde la otra familia (segundo intento)', true);
await host.click('#tablero li:nth-child(2)');                                    // la otra da la 2ª → más popular
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('gana el control'));
ok('gana la respuesta más popular', (await txt(host, '#cara-estado')).includes('Familia 1'), await txt(host, '#cara-estado'));
await host.click('#cara-acc button:has-text("Pasar")');
await host.waitForSelector('#cara', { state: 'hidden' });
ok('"Pasar": juega la otra familia', await host.locator('#familias .familia:nth-child(2).turno').count() === 1);

// ---- ronda 3: nadie acierta → repetir; saltar
await host.click('#btn-todas'); await host.click('#dar button:has-text("Dar a Familia 2")'); await host.click('#btn-sig');
await host.waitForSelector('#cara:not([hidden])');
await host.keyboard.press('l');
await host.click('#cara-acc button:has-text("No está")');
await host.click('#cara-acc button:has-text("No está")');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Nadie acertó'));
ok('nadie acierta: se avisa', true);
await tv.waitForFunction(() => document.querySelector('#cara-pub .cara-msg').textContent.includes('Nadie'));
await host.click('#cara-acc button:has-text("Repetir")');
await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Zumbadores abiertos'));
ok('repetir reabre los zumbadores', true);
await host.click('#cara-acc button:has-text("Saltar")');
await host.waitForSelector('#cara', { state: 'hidden' });
ok('saltar el cara a cara devuelve el control al anfitrión', await host.locator('#btn-x:not(:disabled)').count() === 1);

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
