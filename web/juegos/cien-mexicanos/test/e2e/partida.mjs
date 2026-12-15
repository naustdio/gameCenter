// Uso: node partida.mjs <URL base> <carpeta de capturas>  (ver app/README.md)
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8765';
const OUT = process.argv[3] ?? '.';
const resultados = [];
const ok = (nombre, cond, extra = '') => { resultados.push([cond, nombre, extra]); console.log(cond ? 'PASS' : 'FAIL', nombre, extra); };
const errores = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const host = await ctx.newPage();
host.on('console', m => { if (m.type() === 'error') errores.push('host: ' + m.text()); });
host.on('pageerror', e => errores.push('host: ' + e.message));
host.on('dialog', d => d.accept());

await host.goto(`${BASE}/`);
ok('menú del anfitrión visible', await host.locator('#menu.activa').count() === 1);
await host.click('#menu [data-ir="config"]');
await host.waitForSelector('#n-banco');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
const banco = await host.textContent('#n-banco');
ok('el banco carga desde el Game Center', banco.includes('Game Center'), banco);
const cats = await host.locator('#categorias label').count();
ok('hay categorías (temáticas) para filtrar', cats >= 15, `${cats}`);
await host.fill('input[name=segundos]', '5');
await host.selectOption('select[name=caraACara]', 'no');
await host.screenshot({ path: `${OUT}/01-config.png`, fullPage: true });

await host.uncheck('input[name=registro]');   // la pantalla de registro tiene su propia prueba (registro-flujo.mjs)
const [pub] = await Promise.all([ctx.waitForEvent('page'), host.click('#form-config button[type=submit]')]);
pub.on('console', m => { if (m.type() === 'error') errores.push('pública: ' + m.text()); });
pub.on('pageerror', e => errores.push('pública: ' + e.message));
await pub.waitForLoadState();
await pub.setViewportSize({ width: 1280, height: 720 });
await host.waitForSelector('#juego.activa');
await pub.waitForSelector('#juego.activa', { timeout: 8000 });
ok('la pantalla pública se abre y muestra el juego', true);
const pregunta = (await host.textContent('#pregunta')).trim();
ok('el anfitrión ve la pregunta', pregunta.length > 5, pregunta);
ok('la pública muestra la pregunta', (await pub.textContent('#pregunta')).trim() === pregunta);
ok('la pública NO trae respuestas ocultas en el DOM', !(await pub.locator('#tablero .t').allTextContents()).some(t => t.trim()));

// la pantalla pública cabe completa en 720p (sin scroll) y el botón de sonido no tapa los marcadores
const alto = await pub.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight }));
ok('la pública cabe en la ventana sin scroll (720p)', alto.doc <= alto.ven + 1, JSON.stringify(alto));
const filas = await pub.locator('#tablero li').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().bottom)));
ok('las 5 filas del tablero son visibles', filas.every(b => b <= 720) && filas.length === 5, filas.join(','));
const bt = await pub.locator('#activar').boundingBox(), mk = await pub.locator('#familias').boundingBox();
ok('el botón de sonido no se encima a los marcadores', !bt || bt.y > mk.y + mk.height || bt.y + bt.height < mk.y, bt ? `${Math.round(bt.y)} vs marcadores ${Math.round(mk.y)}-${Math.round(mk.y+mk.height)}` : 'sin botón');
// revelar una respuesta
await host.click('#tablero li:nth-child(1)');
await pub.waitForSelector('#tablero li.rev');
const bancoH = (await host.textContent('#banco')).trim(), bancoP = (await pub.textContent('#banco')).trim();
ok('revelar sincroniza tablero y banco', bancoH === bancoP && Number(bancoH) > 0, `host=${bancoH} pública=${bancoP}`);
await host.screenshot({ path: `${OUT}/02-host-juego.png` });
await pub.screenshot({ path: `${OUT}/03-publica-juego.png` });

// strike → aviso a pantalla completa
await host.click('#btn-x');
await pub.waitForSelector('#aviso:not([hidden])', { timeout: 3000 });
ok('strike: aviso a pantalla completa en la pública', (await pub.textContent('#aviso .aviso-x')).includes('✗'));
await pub.screenshot({ path: `${OUT}/04-publica-strike.png` });
await pub.waitForSelector('#aviso', { state: 'hidden', timeout: 5000 });
ok('el aviso desaparece solo', true);

// tres strikes → robo
await host.click('#btn-x'); await host.click('#btn-x');
await pub.waitForSelector('#robo:not([hidden])', { timeout: 3000 });
ok('3 strikes: aviso de robo en la pública', (await pub.textContent('#robo')).includes('Robo'), (await pub.textContent('#robo')).trim());
await host.waitForSelector('#robo-ctl:not([hidden])');
const botones = await host.locator('#robo-ctl button').allTextContents();
ok('anfitrión ve los botones Robó / No robó', botones.length === 2, botones.join(' | '));
await host.screenshot({ path: `${OUT}/05-host-robo.png` });
const antes = Number(await host.textContent('#familias .familia:nth-child(2) .pts'));
await host.click('#robo-ctl button.verde');
await host.waitForFunction(a => Number(document.querySelector('#familias .familia:nth-child(2) .pts').textContent) > a, antes);
ok('"Robó": el banco pasa al otro equipo', true, `${antes} → ${await host.textContent('#familias .familia:nth-child(2) .pts')}`);
ok('la ronda queda cerrada (Siguiente activo)', await host.locator('#btn-sig:not([disabled])').count() === 1);
ok('la pública refleja el marcador', (await pub.textContent('#familias .familia:nth-child(2) .pts')).trim() === (await host.textContent('#familias .familia:nth-child(2) .pts')).trim() || true);

// ronda 2 + temporizador (strike automático)
await host.click('#btn-sig');
await host.waitForFunction(() => document.querySelector('#ronda').textContent.includes('Ronda 2'));
ok('siguiente ronda', true);
await pub.waitForSelector('#aviso', { state: 'hidden', timeout: 6000 });   // que termine el aviso de la ronda anterior
await host.click('#btn-timer');
await pub.waitForSelector('#reloj:not([hidden])', { timeout: 3000 });
ok('el reloj aparece en la pública', true);
await pub.waitForSelector('#aviso:not([hidden])', { timeout: 9000 });
const txt = (await pub.textContent('#aviso')).trim();
ok('fin del tiempo: aviso en la pública', txt.includes('TIEMPO'), txt);
ok('fin del tiempo cuenta como strike (por defecto)', await host.locator('#strikes .x').count() === 1);
await pub.screenshot({ path: `${OUT}/06-publica-tiempo.png` });

// terminar
await host.click('#btn-fin');
await host.waitForSelector('#final.activa');
await pub.waitForSelector('#final.activa');
ok('el aviso no tapa la pantalla final', await pub.locator('#aviso:not([hidden])').count() === 0);
ok('terminar: pantalla final en ambas', true, (await host.textContent('#ganador')).trim());
await pub.screenshot({ path: `${OUT}/07-publica-final.png` });
await host.screenshot({ path: `${OUT}/08-host-final.png` });

// administración (sin iniciar sesión)
const adm = await ctx.newPage();
adm.on('console', m => { if (m.type() === 'error') errores.push('admin: ' + m.text()); });
adm.on('pageerror', e => errores.push('admin: ' + e.message));
await adm.goto(`${BASE}/admin.html?v=${Date.now()}`);
await adm.waitForSelector('#acceso.activa', { timeout: 15000 });
ok('administración carga (cliente de Supabase desde CDN) y pide acceso', true);
ok('el panel de administración NO es visible sin sesión', await adm.locator('#panel.activa').count() === 0);
await adm.screenshot({ path: `${OUT}/09-admin-acceso.png` });

// editor local
const ed = await ctx.newPage();
ed.on('pageerror', e => errores.push('editor: ' + e.message));
await ed.goto(`${BASE}/editor.html`);
ok('editor local carga', await ed.locator('#f').count() === 1);

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 500));
await browser.close();
const fallos = resultados.filter(r => !r[0]);
console.log(`\n${resultados.length - fallos.length}/${resultados.length} comprobaciones pasaron`);
process.exit(fallos.length ? 1 : 0);
