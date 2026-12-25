// Uso: node admin.mjs <URL base del sitio> <carpeta de capturas>   (requiere el Game Center encendido y Mailpit)
// Recorre la administración de Caras y Gestos: acceso por enlace, listas con filtros, palabra nueva, aprobar/rechazar/borrar
// y generación con IA contra el proveedor falso scripts/mock-ia.mjs (lo enciende si no está corriendo y lo apaga al terminar).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8766').replace(/\/$/, '');
const OUT = process.argv[3] ?? '.';
const EMAIL = 'javier.enriquezrey@gmail.com';
const ADMIN = `${BASE}/juegos/caras-y-gestos/admin.html`;
const res = []; const errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const tag = Date.now().toString(36);

// Proveedor falso de IA (puerto 55999, llave sk-test-123)
let mock = null;
if (!(await fetch('http://127.0.0.1:55999/v1/models').then(() => true, () => false))) {
  mock = spawn('node', [fileURLToPath(new URL('../../../../../scripts/mock-ia.mjs', import.meta.url))], { stdio: 'ignore' });
  await espera(1200);
}

async function mailpit(ruta, metodo = 'GET') { const r = await fetch('http://127.0.0.1:55324' + ruta, { method: metodo }); return r.json().catch(() => ({})); }
const browser = await chromium.launch();

async function recorrido(nombre, viewport, movil) {
  const ctx = await browser.newContext({ viewport, hasTouch: movil });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => d.accept());
  const pre = `${OUT}/cg-admin-${nombre}`;

  // 1) Acceso por enlace
  await p.goto(ADMIN); await p.waitForSelector('#acceso.activa');
  ok(`[${nombre}] sin sesión solo se ve el acceso`, await p.locator('#panel.activa').count() === 0);
  await mailpit('/api/v1/messages', 'DELETE');
  await p.fill('#form-login input[name=email]', 'intruso@example.com'); await p.click('#form-login button');
  await p.waitForFunction(() => document.querySelector('#login-msg').textContent.length > 0); await espera(1200);
  ok(`[${nombre}] un correo no autorizado no recibe enlace`, (await mailpit('/api/v1/messages')).messages.length === 0);
  await p.fill('#form-login input[name=email]', EMAIL); await p.click('#form-login button');
  let msgs = [];
  for (let i = 0; i < 20 && !msgs.length; i++) { await espera(500); msgs = (await mailpit('/api/v1/messages')).messages; }
  ok(`[${nombre}] el administrador recibe el enlace`, msgs.length === 1);
  const cuerpo = await mailpit('/api/v1/message/' + msgs[0].ID);
  await p.goto((cuerpo.HTML + cuerpo.Text).match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'));
  await p.waitForSelector('#panel.activa', { timeout: 15000 });
  ok(`[${nombre}] el enlace entra al panel del juego`, p.url().startsWith(ADMIN), p.url().split('#')[0]);
  await p.waitForFunction(() => /palabra/.test(document.querySelector('#conteo').textContent));
  await p.screenshot({ path: `${pre}-1-pendientes.png`, fullPage: true });

  // 2) Aprobadas: banco inicial, filtros
  await p.click('[data-tab="aprobada"]');
  await p.waitForFunction(() => Number((document.querySelector('#conteo').textContent.match(/\d+/) || [0])[0]) > 150);
  const total = Number((await p.textContent('#conteo')).match(/\d+/)[0]);
  ok(`[${nombre}] aprobadas carga el banco inicial`, total >= 180, `${total}`);
  await p.screenshot({ path: `${pre}-2-aprobadas.png`, fullPage: true });
  await p.selectOption('#f-tipo', 'cara'); await p.waitForFunction(() => Number(document.querySelector('#conteo').textContent.match(/\d+/)[0]) < 60);
  const caras = await p.locator('#lista .tarjeta h3').allTextContents();
  ok(`[${nombre}] filtrar por "caras" deja solo caras con su emoji`, caras.length >= 30 && caras.every(t => /\p{Extended_Pictographic}/u.test(t)), `${caras.length}`);
  await p.selectOption('#f-tipo', ''); await p.selectOption('#f-dificultad', 'dificil');
  const dificiles = await p.locator('#lista .tarjeta .chip:has-text("Difícil")').count();
  ok(`[${nombre}] filtrar por dificultad`, dificiles > 40 && dificiles === await p.locator('#lista .tarjeta').count(), `${dificiles}`);
  await p.selectOption('#f-dificultad', ''); await p.selectOption('#f-categoria', 'animales');
  const animales = await p.locator('#lista .tarjeta .chip:has-text("Animales")').count();
  ok(`[${nombre}] filtrar por categoría`, animales > 10 && animales === await p.locator('#lista .tarjeta').count(), `${animales}`);
  await p.selectOption('#f-categoria', ''); await p.fill('#f-texto', 'pulpo');
  ok(`[${nombre}] buscar por texto`, await p.locator('#lista .tarjeta h3:has-text("Pulpo")').count() >= 1 && await p.locator('#lista .tarjeta').count() <= 3);
  await p.fill('#f-texto', '');

  // 3) Nueva palabra
  await p.click('[data-tab="nueva"]');
  ok(`[${nombre}] el formulario "Nueva" aparece solo en su pestaña`, await p.locator('#form-nueva:visible').count() === 1 && await p.locator('#vista-lista:visible').count() === 0);
  ok(`[${nombre}] el emoji solo se pide para las caras`, await p.locator('#n-emoji-l:visible').count() === 0);
  await p.selectOption('#n-tipo', 'cara'); ok(`[${nombre}] al elegir "cara" aparece el emoji`, await p.locator('#n-emoji-l:visible').count() === 1);
  await p.screenshot({ path: `${pre}-3-nueva-cara.png`, fullPage: true });
  await p.fill('#form-nueva input[name=texto]', `Cara sin emoji ${tag}`); await p.click('#form-nueva button.grande');
  await p.waitForFunction(() => document.querySelector('#msg').className === 'error');
  ok(`[${nombre}] una cara sin emoji no se guarda`, (await p.textContent('#msg')).includes('emoji'));
  const texto = `Palabra e2e ${tag}`;
  await p.selectOption('#n-tipo', 'general');
  await p.fill('#form-nueva input[name=texto]', texto); await p.selectOption('#form-nueva select[name=dificultad]', 'media'); await p.selectOption('#n-categoria', { label: 'Animales' });
  await p.click('#form-nueva button.grande'); await p.waitForFunction(() => document.querySelector('#msg').className === 'ok');
  ok(`[${nombre}] guarda y aprueba una palabra`, (await p.textContent('#msg')).includes('aprobada'));
  await p.fill('#form-nueva input[name=texto]', texto); await p.click('#form-nueva button.grande');
  await p.waitForFunction(() => document.querySelector('#msg').className === 'error');
  ok(`[${nombre}] una palabra repetida avisa que ya existe`, (await p.textContent('#msg')).includes('ya existe'));
  // cara pendiente con categoría nueva
  const cara = `Cara e2e ${tag}`;
  await p.selectOption('#n-tipo', 'cara'); await p.fill('#form-nueva input[name=texto]', cara); await p.fill('#n-emoji', '🤯');
  await p.fill('#form-nueva input[name=nueva_categoria]', `Prueba ${tag}`); await p.uncheck('#form-nueva input[name=aprobar]');
  await p.click('#form-nueva button.grande'); await p.waitForFunction(() => document.querySelector('#msg').className === 'ok' && document.querySelector('#msg').textContent.includes('pendiente'));
  ok(`[${nombre}] guarda una cara pendiente con categoría nueva`, true);

  // 4) Pendientes: aprobar / rechazar / recuperar / borrar
  await p.click('[data-tab="pendiente"]'); await p.waitForSelector(`#lista .tarjeta h3:has-text("${cara}")`);
  ok(`[${nombre}] la cara aparece en Pendientes con su emoji`, (await p.locator(`#lista .tarjeta:has(h3:has-text("${cara}")) h3`).textContent()).includes('🤯'));
  const tcara = () => p.locator(`#lista .tarjeta:has(h3:has-text("${cara}"))`);
  await tcara().locator('button:has-text("Rechazar")').click(); await p.waitForFunction(() => document.querySelector('#msg').textContent.includes('rechazada'));
  await p.click('[data-tab="rechazada"]'); await p.waitForSelector(`#lista .tarjeta h3:has-text("${cara}")`);
  await p.screenshot({ path: `${pre}-4-rechazadas.png`, fullPage: true });
  await tcara().locator('button:has-text("Volver a pendiente")').click(); await p.waitForFunction(() => document.querySelector('#msg').textContent.includes('pendiente'));
  await p.click('[data-tab="pendiente"]'); await p.waitForSelector(`#lista .tarjeta h3:has-text("${cara}")`);
  await tcara().locator('button:has-text("Aprobar")').click(); await p.waitForFunction(() => document.querySelector('#msg').textContent.includes('aprobada'));
  ok(`[${nombre}] rechazar, volver a pendiente y aprobar`, await tcara().count() === 0);
  await p.click('[data-tab="aprobada"]'); await p.fill('#f-texto', tag);
  await p.waitForFunction(() => Number(document.querySelector('#conteo').textContent.match(/\d+/)[0]) === 2);
  for (const t of [cara, texto]) { await p.locator(`#lista .tarjeta:has(h3:has-text("${t}")) button:has-text("Borrar")`).click(); await p.waitForSelector(`#lista .tarjeta h3:has-text("${t}")`, { state: 'detached' }); }
  await p.waitForFunction(() => Number(document.querySelector('#conteo').textContent.match(/\d+/)[0]) === 0);
  ok(`[${nombre}] borrar las palabras de prueba`, true);
  await p.fill('#f-texto', '');
  // la categoría de prueba se borra con la sesión del navegador
  await p.evaluate(async t => {
    const { crearDb } = await import('/shared/gc.js'); const db = await crearDb('caras_y_gestos');
    await db.from('categorias').delete().eq('slug', 'prueba-' + t);
  }, tag);

  // 5) Generar con IA (proveedor falso)
  const provId = 'dddddddd-0000-4000-8000-0000000000e2';
  const llamarIA = (b) => p.evaluate(async b => { const { crearDb, llamarIA } = await import('/shared/gc.js'); return llamarIA(await crearDb('caras_y_gestos'), b); }, b);
  await llamarIA({ accion: 'guardar_proveedor', id: provId, nombre: 'Mock e2e', tipo: 'openai_compat', base_url: 'http://host.docker.internal:55999/v1', modelo: 'mock', api_key: 'sk-test-123', predeterminado: false });
  await p.click('[data-tab="ia"]'); await p.waitForFunction(() => [...document.querySelectorAll('#gen-prov option')].some(o => o.textContent.includes('Mock e2e')));
  ok(`[${nombre}] Generar con IA muestra las reglas del juego`, (await p.inputValue('#form-reglas textarea')).includes('Caras y Gestos') && (await p.textContent('#reglas-version')).includes('versión activa'));
  await p.selectOption('#gen-prov', provId); await p.fill('#form-gen input[name=n]', '3'); await p.selectOption('#form-gen select[name=dificultad]', 'media');
  await p.locator('#gen-categorias input[value="animales"]').check();
  await p.screenshot({ path: `${pre}-5-ia.png`, fullPage: true });
  await p.click('#gen-btn'); await p.waitForSelector('#gen-res .tarjeta', { timeout: 60000 });
  ok(`[${nombre}] la generación crea palabras pendientes`, (await p.textContent('#gen-res')).includes('Se crearon 1 palabra'));
  ok(`[${nombre}] la tarjeta generada muestra el emoji de la cara`, (await p.locator('#gen-res .tarjeta h3').first().textContent()).includes('😲'));
  ok(`[${nombre}] se listan las descartadas con su motivo`, (await p.textContent('#gen-res')).includes('categoría desconocida'));
  await p.screenshot({ path: `${pre}-6-ia-resultado.png`, fullPage: true });
  await p.click('#gen-res button:has-text("Aprobar y guardar")'); await p.waitForSelector('#gen-res strong:has-text("Aprobada")');
  ok(`[${nombre}] aprobar desde el resultado de la IA`, true);
  // limpieza: borra lo generado y el proveedor falso
  await p.click('[data-tab="aprobada"]'); await p.fill('#f-texto', 'Asombrado'); await p.waitForSelector('#lista .tarjeta');
  const nGen = await p.locator('#lista .tarjeta').count();
  for (let i = 0; i < nGen; i++) { await p.locator('#lista .tarjeta button:has-text("Borrar")').first().click(); await p.waitForFunction(k => document.querySelectorAll('#lista .tarjeta').length === k, nGen - i - 1); }
  await llamarIA({ accion: 'borrar_proveedor', id: provId });
  ok(`[${nombre}] limpieza del proveedor y de lo generado`, true);

  // 6) Salir
  await p.click('#btn-salir'); await p.waitForSelector('#acceso.activa');
  ok(`[${nombre}] salir devuelve al acceso`, true);
  await ctx.close();
}

await recorrido('pc', { width: 1280, height: 800 }, false);
await recorrido('movil', { width: 390, height: 844 }, true);
ok('sin errores de consola/JS', errores.filter(e => !/401|403|Failed to load resource/.test(e)).length === 0, errores.join(' || ').slice(0, 400));
await browser.close(); mock?.kill();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
