// Uso: node gamecenter.mjs <URL base del sitio> <carpeta de capturas>  (ver README.md del Game Center)
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766';
const OUT = process.argv[3] ?? '.';
const EMAIL = 'javier.enriquezrey@gmail.com';
const res = []; const errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const p = await ctx.newPage();
p.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
p.on('pageerror', e => errores.push(e.message));

// 1) Catálogo público
await p.goto(`${BASE}/`);
await p.waitForSelector('.juego-card');
// Cada juego se elige por su nombre (el catálogo tiene varias tarjetas y su orden puede cambiar)
const tarjetaDe = nombre => p.locator(`.juego-card:has(h2:has-text("${nombre}"))`);
ok('el catálogo muestra 100 Mexicanos Dijeron', await tarjetaDe('100 Mexicanos').count() === 1);
ok('el catálogo muestra Caras y Gestos', await tarjetaDe('Caras y Gestos').count() === 1);
await p.screenshot({ path: `${OUT}/gc-01-catalogo.png` });
await Promise.all([p.waitForURL('**/juegos/cien-mexicanos/'), tarjetaDe('100 Mexicanos').locator('a.btn').click()]);
ok('"Jugar" abre el juego', await p.locator('#menu.activa').count() === 1);
ok('el juego tiene enlace de regreso al Game Center', await p.locator('#menu a[href="../../"]').count() === 1);
await p.goto(`${BASE}/`);

// 2) Administración común: sin sesión no se ve el panel
await p.goto(`${BASE}/admin/`);
await p.waitForSelector('#acceso.activa');
ok('administración pide acceso', await p.locator('#panel.activa').count() === 0);

// 3) enlace por correo → entra como admin
async function mailpit(ruta, metodo = 'GET') { const r = await fetch('http://127.0.0.1:55324' + ruta, { method: metodo }); return r.json().catch(() => ({})); }
await mailpit('/api/v1/messages', 'DELETE');
await p.fill('#form-login input[name=email]', 'intruso@example.com'); await p.click('#form-login button');
await p.waitForFunction(() => document.querySelector('#login-msg').textContent.length > 0);
await new Promise(r => setTimeout(r, 1500));
ok('un correo no autorizado no recibe enlace', (await mailpit('/api/v1/messages')).messages.length === 0);
await p.fill('#form-login input[name=email]', EMAIL); await p.click('#form-login button');
let msgs = [];
for (let i = 0; i < 20 && !msgs.length; i++) { await new Promise(r => setTimeout(r, 500)); msgs = (await mailpit('/api/v1/messages')).messages; }
ok('el administrador recibe el enlace', msgs.length === 1);
const cuerpo = await mailpit('/api/v1/message/' + msgs[0].ID);
const enlace = (cuerpo.HTML + cuerpo.Text).match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&');
await p.goto(enlace);
await p.waitForSelector('#panel.activa', { timeout: 15000 });
ok('el enlace entra al panel común (redirección permitida)', p.url().startsWith(`${BASE}/admin/`), p.url().split('#')[0]);
await p.waitForSelector('#vista-juegos .tarjeta');
const juegosAdmin = (await p.locator('#vista-juegos h3').allTextContents()).join('|');
ok('pestaña Juegos lista el catálogo', juegosAdmin.includes('100 Mexicanos') && juegosAdmin.includes('Caras y Gestos'), juegosAdmin);
const tarjetaAdmin = nombre => p.locator(`#vista-juegos .tarjeta:has(h3:has-text("${nombre}"))`);
await p.screenshot({ path: `${OUT}/gc-02-admin-juegos.png` });
await p.click('[data-tab="ia"]');
await p.waitForSelector('#vista-ia:not([hidden])');
await p.waitForSelector('#ia-lista');
ok('pestaña IA muestra proveedores y buscador', await p.locator('#form-prov').count() === 1 && await p.locator('#form-bus').count() === 1);
ok('el formulario de nueva pregunta NO aparece aquí', await p.locator('#form-nueva').count() === 0);
await p.screenshot({ path: `${OUT}/gc-03-admin-ia.png`, fullPage: true });

// 4) ocultar y mostrar el juego en el catálogo
await p.click('[data-tab="juegos"]');
await p.waitForSelector('#vista-juegos .tarjeta');
await tarjetaAdmin('100 Mexicanos').locator('button:has-text("Ocultar del catálogo")').click();
await tarjetaAdmin('100 Mexicanos').locator('button:has-text("Mostrar en el catálogo")').waitFor();
const anon = await ctx.newPage();
await anon.goto(`${BASE}/`); await anon.waitForSelector('#catalogo');
await new Promise(r => setTimeout(r, 500));
const visibles = await anon.locator('.juego-card').count();
ok('un juego oculto desaparece del catálogo público (el otro sigue)', visibles === 1 && await anon.locator('.juego-card:has(h2:has-text("100 Mexicanos"))').count() === 0 && (await anon.textContent('#catalogo')).includes('Caras y Gestos'), `tarjetas=${visibles}`);
await tarjetaAdmin('100 Mexicanos').locator('button:has-text("Mostrar en el catálogo")').click();
await tarjetaAdmin('100 Mexicanos').locator('button:has-text("Ocultar del catálogo")').waitFor();
ok('se vuelve a mostrar', true);

// 5) administración del juego comparte la sesión
await p.goto(`${BASE}/juegos/cien-mexicanos/admin.html?v=${Date.now()}`);
await p.waitForSelector('#panel.activa', { timeout: 15000 });
ok('la sesión se comparte con la administración del juego', true);
await p.waitForSelector('#lista .tarjeta, #conteo');
ok('pendientes/lista carga', (await p.textContent('#conteo')).includes('pregunta'), (await p.textContent('#conteo')).trim());
await p.click('[data-tab="aprobada"]'); await p.waitForFunction(() => Number((document.querySelector('#conteo').textContent.match(/\d+/) || [0])[0]) > 100);
ok('aprobadas carga el banco', Number((await p.textContent('#conteo')).match(/\d+/)[0]) > 100, (await p.textContent('#conteo')).trim());
await p.click('[data-tab="ia"]');
await p.waitForSelector('#vista-ia:not([hidden])');
await p.waitForFunction(() => document.querySelectorAll('#gen-prov option').length > 0);
ok('Generar con IA lista los proveedores del Game Center', (await p.locator('#gen-prov option').allTextContents()).join('|').length > 0, (await p.locator('#gen-prov option').allTextContents()).join('|'));
ok('no están duplicados los formularios de proveedor en el juego', await p.locator('#form-prov').count() === 0);
await p.screenshot({ path: `${OUT}/gc-04-juego-admin-ia.png`, fullPage: true });
await p.click('[data-tab="nueva"]');
ok('Nueva pregunta aparece solo en su pestaña', await p.locator('#form-nueva:visible').count() === 1 && await p.locator('#vista-ia:visible').count() === 0);

// 5b) la administración de Caras y Gestos también comparte la sesión y carga su banco
await p.goto(`${BASE}/juegos/caras-y-gestos/admin.html?v=${Date.now()}`);
await p.waitForSelector('#panel.activa', { timeout: 15000 });
await p.click('[data-tab="aprobada"]'); await p.waitForFunction(() => Number((document.querySelector('#conteo').textContent.match(/\d+/) || [0])[0]) > 150);
ok('Caras y Gestos: la sesión se comparte y carga su banco', Number((await p.textContent('#conteo')).match(/\d+/)[0]) >= 180, (await p.textContent('#conteo')).trim());

// 6) salir
await p.click('#btn-salir');
await p.waitForSelector('#acceso.activa');
ok('salir devuelve a la pantalla de acceso', true);
ok('sin errores de consola/JS', errores.filter(e => !/401|403|Failed to load resource/.test(e)).length === 0, errores.join(' || ').slice(0, 400));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
