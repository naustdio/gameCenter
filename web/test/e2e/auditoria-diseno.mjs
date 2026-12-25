// Auditoría de diseño: recorre las pantallas del Game Center y del juego en escritorio y celular,
// mide encimados, desbordes, texto recortado, espacios apretados y áreas táctiles pequeñas, y toma capturas.
// Uso: node auditoria-diseno.mjs <URL del sitio> <carpeta de salida>   (requiere el Game Center encendido)
import { chromium, devices } from 'playwright';
import fs from 'node:fs';

const SITIO = (process.argv[2] ?? 'http://127.0.0.1:8766').replace(/\/$/, '');
const OUT = process.argv[3] ?? './auditoria';
const JUEGOS = ['cien-mexicanos', 'caras-y-gestos'];   // juegos con administración propia que se auditan (la partida completa sigue siendo de 100 Mexicanos)
const JUEGO = `${SITIO}/juegos/${JUEGOS[0]}`;
const CARAS = `${SITIO}/juegos/${JUEGOS[1]}`;
const EMAIL = 'javier.enriquezrey@gmail.com';
fs.mkdirSync(OUT, { recursive: true });
const resultados = [];
let n = 0;

// ---------- medición dentro de la página ----------
function auditarEnPagina(movil) {
  const out = [], vw = innerWidth, vh = innerHeight;
  const id = e => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${(e.textContent || '').trim() ? ` «${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)}»` : ''}`;
  const visible = e => { const d = e.closest('details'); if (d && !d.open && !(e.tagName === 'SUMMARY' && e.parentElement === d)) return false;   // lo que está dentro de un <details> cerrado no se ve
    const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.05; };
  if (document.documentElement.scrollWidth > vw + 1) out.push(`DESBORDE horizontal de página: ${document.documentElement.scrollWidth}px > ${vw}px`);
  const sel = 'button, a.btn, input:not([type=checkbox]):not([type=radio]):not([hidden]), select, textarea, .tarjeta, .panel, h1, h2, h3, .familia, .banco, .cara-pub, .chip, .toast, .robo, .strikes, .centro, .zmsg, .aviso-pantalla, .reloj, .rf-reloj, #activar, .pregunta, .rf-cab, .rf-totales, .rf-msg, .juego-card, .zumbador-btn, summary, fieldset, .reg-fam, .roster-fam, .paso, .que-sigue, .zquien, .enlace-sin, .reg-fila, .turno-chip, .cierre-pub, .turno-panel, .cierre-panel, .chip-marcador, .cierre-cuenta, .turno-card, .revela, .cierre-pub, .palabra-caja, .juicio, .pildora, .pal, .e-tarjeta, .p-texto, .p-botones, .familias, .rev-tag, .rev-pts';
  const els = [...document.querySelectorAll(sel)].filter(visible).filter(e => !e.closest('.tablero li') && !e.closest('#confetti') && !e.closest('.aviso-pantalla'));   // el aviso a pantalla completa se encima por diseño
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j];
    if (a.contains(b) || b.contains(a)) continue;
    const A = a.getBoundingClientRect(), B = b.getBoundingClientRect();
    const w = Math.min(A.right, B.right) - Math.max(A.left, B.left), h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
    if (w > 6 && h > 6) out.push(`ENCIMADOS ${w | 0}×${h | 0}px: ${id(a)}  ↔  ${id(b)}`);
  }
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.right > vw + 2 || r.left < -2) out.push(`FUERA DE PANTALLA (horizontal): ${id(e)} [${r.left | 0}..${r.right | 0}] de ${vw}`);
    const c = getComputedStyle(e);
    if (c.position !== 'fixed' && e.scrollWidth > e.clientWidth + 2 && ['hidden', 'clip'].includes(c.overflowX) && !e.matches('.tablero *')) out.push(`TEXTO RECORTADO: ${id(e)} (${e.scrollWidth}px en ${e.clientWidth}px)`);
    if (movil && e.matches('button, a.btn, select, input') && r.height < 38) out.push(`ÁREA TÁCTIL PEQUEÑA: ${id(e)} ${r.width | 0}×${r.height | 0}px`);
  }
  // botones/campos hermanos pegados (menos de 6px de separación) dentro del mismo contenedor
  for (const padre of new Set(els.map(e => e.parentElement))) {
    const hijos = [...padre.children].filter(e => els.includes(e) && e.matches('button, a.btn, select, input, .chip'));
    for (let i = 0; i < hijos.length; i++) for (let j = i + 1; j < hijos.length; j++) {
      const A = hijos[i].getBoundingClientRect(), B = hijos[j].getBoundingClientRect();
      const solapaV = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top) > 4, solapaH = Math.min(A.right, B.right) - Math.max(A.left, B.left) > 4;
      const gapH = solapaV ? Math.max(B.left - A.right, A.left - B.right) : 99, gapV = solapaH ? Math.max(B.top - A.bottom, A.top - B.bottom) : 99;
      if ((gapH >= 0 && gapH < 6) || (gapV >= 0 && gapV < 6)) out.push(`PEGADOS (${Math.min(gapH, gapV) | 0}px): ${id(hijos[i])}  |  ${id(hijos[j])}`);
    }
  }
  // texto con poco margen contra el borde de su caja (padding < 6px) en paneles, tarjetas y botones
  for (const e of els.filter(e => e.matches('button, a.btn, .btn, .chip, .tarjeta, .panel'))) {
    const c = getComputedStyle(e), pl = parseFloat(c.paddingLeft), pr = parseFloat(c.paddingRight);
    if (e.children.length === 0 && (e.textContent || '').trim() && (pl < 6 || pr < 6) && !e.matches('.chip')) out.push(`SIN RELLENO LATERAL (${pl}/${pr}px): ${id(e)}`);
  }
  return [...new Set(out)];
}

async function marcar(page, vp, nombre, { completa = true } = {}) {
  await new Promise(r => setTimeout(r, 600));          // que terminen transiciones
  const problemas = await page.evaluate(auditarEnPagina, vp.movil).catch(e => ['ERROR AL MEDIR: ' + e.message]);
  const archivo = `${vp.nombre}-${String(++n).padStart(2, '0')}-${nombre.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  const alto = await page.evaluate(() => Math.min(document.documentElement.scrollHeight, 1800));
  await page.screenshot({ path: `${OUT}/${archivo}`, fullPage: completa, ...(completa ? { clip: { x: 0, y: 0, width: page.viewportSize().width, height: alto } } : {}) }).catch(() => {});
  resultados.push({ vp: vp.nombre, estado: nombre, archivo, problemas });
  console.log(`${problemas.length ? '⚠' : '✓'} [${vp.nombre}] ${nombre}${problemas.length ? ' (' + problemas.length + ')' : ''}`);
}
const intentar = async (nombre, fn) => { try { await fn(); } catch (e) { console.log(`✗ no se pudo recorrer "${nombre}": ${e.message.split('\n')[0]}`); resultados.push({ vp: '-', estado: nombre, archivo: '', problemas: ['NO SE PUDO RECORRER: ' + e.message.split('\n')[0]] }); } };

async function loginAdmin(page) {
  await fetch('http://127.0.0.1:55324/api/v1/messages', { method: 'DELETE' });
  await page.goto(`${SITIO}/admin/`);
  await page.waitForSelector('#acceso.activa');
  await page.fill('#form-login input[name=email]', EMAIL); await page.click('#form-login button');
  let msgs = [];
  for (let i = 0; i < 20 && !msgs.length; i++) { await new Promise(r => setTimeout(r, 500)); msgs = (await (await fetch('http://127.0.0.1:55324/api/v1/messages')).json()).messages; }
  const m = await (await fetch('http://127.0.0.1:55324/api/v1/message/' + msgs[0].ID)).json();
  await page.goto((m.HTML + m.Text).match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'));
  await page.waitForSelector('#panel.activa', { timeout: 15000 });
}

const browser = await chromium.launch();
const VPS = [
  { nombre: 'pc', movil: false, viewport: { width: 1280, height: 800 }, tv: { width: 1280, height: 720 } },
  { nombre: 'movil', movil: true, viewport: { width: 390, height: 844 }, tv: { width: 390, height: 844 } },
];

for (const vp of VPS) {
  const ctx = async (extra = {}) => { const c = await browser.newContext({ viewport: vp.viewport, hasTouch: vp.movil, ...extra }); return c; };

  // ---- 1. Páginas sin sesión
  await intentar(`${vp.nombre}: catálogo y menú`, async () => {
    const c = await ctx(); const p = await c.newPage();
    await p.goto(`${SITIO}/`); await p.waitForSelector('.juego-card'); await marcar(p, vp, 'catalogo');
    await p.goto(`${JUEGO}/`); await p.waitForSelector('#menu.activa'); await marcar(p, vp, 'juego-menu');
    await p.click('#menu [data-ir="config"]'); await p.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await p.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
    await marcar(p, vp, 'juego-configuracion-todo-abierto');
    await p.goto(`${JUEGO}/editor.html`); await marcar(p, vp, 'editor-local');
    await p.goto(`${SITIO}/admin/`); await p.waitForSelector('#acceso.activa'); await marcar(p, vp, 'admin-acceso');
    await p.goto(`${JUEGO}/zumbador.html`); await p.waitForSelector('#codigo.activa'); await marcar(p, vp, 'zumbador-codigo');
    await p.goto(`${JUEGO}/zumbador.html?sala=ABCD`); await p.waitForSelector('#familia.activa'); await marcar(p, vp, 'zumbador-familia');
    await p.goto(`${JUEGO}/zumbador.html?sala=ABCD&equipo=1`); await p.waitForSelector('#registro.activa'); await marcar(p, { ...vp, movil: true }, 'zumbador-formulario-nombre', { completa: false });
    await p.goto(`${JUEGO}/publico.html`); await p.waitForSelector('#codigo.activa'); await marcar(p, vp, 'publica-codigo');
    await c.close();
  });

  // ---- 2. Administraciones (con sesión)
  await intentar(`${vp.nombre}: administración`, async () => {
    const c = await ctx(); const p = await c.newPage(); await loginAdmin(p);
    await p.waitForSelector('#vista-juegos .tarjeta'); await marcar(p, vp, 'admin-hub-juegos');
    await p.click('[data-tab="ia"]'); await p.waitForSelector('#ia-lista'); await marcar(p, vp, 'admin-hub-ia');
    await p.goto(`${JUEGO}/admin.html`); await p.waitForSelector('#panel.activa', { timeout: 15000 });
    for (const t of ['pendiente', 'aprobada', 'rechazada', 'nueva', 'ia']) { await p.click(`[data-tab="${t}"]`); await new Promise(r => setTimeout(r, 900)); await marcar(p, vp, `admin-juego-${t}`); }
    await c.close();
  });

  // ---- 2b. Administración de Caras y Gestos: se crean dos palabras de prueba (una pendiente y otra rechazada) para medir las tarjetas con todos sus botones y se borran al final
  await intentar(`${vp.nombre}: administración de Caras y Gestos`, async () => {
    const c = await ctx(); const p = await c.newPage(); await loginAdmin(p);
    await p.goto(`${SITIO}/juegos/${JUEGOS[1]}/admin.html`); await p.waitForSelector('#panel.activa', { timeout: 15000 });
    const tocar = codigo => p.evaluate(async codigo => { const { crearDb } = await import('/shared/gc.js'); return new Function('db', `return (${codigo})(db)`)(await crearDb('caras_y_gestos')); }, codigo);   // ejecuta `async db => ...` en la página, con la sesión del administrador
    await tocar(`async db => { const { data: c } = await db.from('categorias').select('id').eq('slug', 'animales').single();
      await db.from('palabras').insert([
        { texto: 'Auditoría pendiente de revisar con un texto largo', categoria_id: c.id, dificultad: 'media', tipo: 'general', estado: 'pendiente', origen: 'ia', confianza: 'baja' },
        { texto: 'Auditoría rechazada', categoria_id: c.id, dificultad: 'dificil', tipo: 'cara', emoji: '🥹', estado: 'rechazada', origen: 'manual' }]); }`);
    try {
      for (const t of ['pendiente', 'aprobada', 'rechazada']) { await p.click(`[data-tab="${t}"]`); await new Promise(r => setTimeout(r, 900)); await marcar(p, vp, `admin-caras-${t}`); }
      await p.click('[data-tab="nueva"]'); await marcar(p, vp, 'admin-caras-nueva-palabra');
      await p.selectOption('#n-tipo', 'cara'); await marcar(p, vp, 'admin-caras-nueva-cara');
      await p.click('[data-tab="ia"]'); await p.waitForSelector('#gen-categorias input'); await marcar(p, vp, 'admin-caras-ia');
    } finally {
      await tocar(`async db => { await db.from('palabras').delete().like('texto', 'Auditoría %'); }`);
    }
    await c.close();
  });

  // ---- 3. Partida completa: anfitrión + TV (en línea) + celular
  await intentar(`${vp.nombre}: partida`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil }), cc = await browser.newContext({ ...devices['iPhone 13'] });
    const host = await ch.newPage(), tv = await ct.newPage(), cel = await cc.newPage();
    host.on('dialog', d => d.accept());
    await host.goto(`${JUEGO}/`); await host.click('#menu [data-ir="config"]');
    await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.uncheck('input[name=registro]');   // este recorrido es la partida sin registro; el registro tiene el suyo más abajo
    await host.fill('input[name=rondas]', '1'); await host.fill('input[name=segundos]', '6');
    await host.click('summary:has-text("Ronda final")'); await host.fill('input[name=finalSegJ1]', '8'); await host.fill('input[name=finalSegJ2]', '6'); await host.fill('input[name=finalPremio]', 'Una pizza familiar');
    await host.selectOption('select[name=pantalla]', 'linea');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#sala-codigo');
    const codigo = (await host.textContent('#sala-codigo')).trim();
    await marcar(host, vp, 'host-cara-a-cara-esperando-tv', { completa: false });
    await tv.goto(`${JUEGO}/publico.html?sala=${codigo}`); await tv.waitForSelector('#juego.activa', { timeout: 15000 });
    await cel.goto(`${JUEGO}/zumbador.html?sala=${codigo}&equipo=1`); await cel.waitForSelector('#registro.activa'); await cel.click('#zsin'); await cel.waitForSelector('#zumbador.activa');
    await host.waitForFunction(() => document.querySelector('#cara-celulares [data-listo]')?.dataset.listo === '1', null, { timeout: 15000 });
    await marcar(host, vp, 'host-cara-a-cara-abierto', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-a-cara-abierto'); await marcar(cel, { nombre: vp.nombre, movil: true }, 'celular-zumbador-abierto', { completa: false });
    await host.keyboard.press('l'); await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Familia 2'));
    await marcar(host, vp, 'host-cara-a-cara-responde', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-a-cara-zumbo'); await marcar(cel, { nombre: vp.nombre, movil: true }, 'celular-perdio', { completa: false });
    await host.click('#tablero li:nth-child(1)'); await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('gana el control'));
    await marcar(host, vp, 'host-cara-a-cara-decide', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-a-cara-decide');
    await host.click('#cara-acc button:has-text("Jugar")'); await host.waitForSelector('#cara', { state: 'hidden' });
    await host.click('#tablero li:nth-child(2)'); await marcar(host, vp, 'host-ronda', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-ronda');
    await host.click('#btn-x'); await tv.waitForSelector('#aviso:not([hidden])'); await marcar(tv, { ...vp, movil: false }, 'tv-strike-pantalla-completa');
    await tv.waitForSelector('#aviso', { state: 'hidden' }); await host.click('#btn-x'); await host.click('#btn-x');
    await tv.waitForSelector('#robo:not([hidden])'); await tv.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 });
    await marcar(host, vp, 'host-robo', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-robo');
    await host.click('#robo-ctl button.verde'); await host.click('#btn-sig');
    await host.waitForSelector('#final.activa'); await marcar(host, vp, 'host-final'); await marcar(tv, { ...vp, movil: false }, 'tv-final');
    await host.click('#btn-rf'); await host.waitForSelector('#rfinal.activa'); await marcar(host, vp, 'host-ronda-final-listo'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-lista');
    await host.click('#rf-acc button:has-text("Empezar jugador 1")'); await host.waitForSelector('#rf-turno:not([hidden])');
    await host.click('#rf-resp button:nth-child(1)'); await host.click('#rf-resp button:nth-child(2)');
    await marcar(host, vp, 'host-ronda-final-jugador1'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-jugador1');
    await host.click('#rf-acc button:has-text("Terminar turno")'); await host.click('#rf-acc button:has-text("Empezar jugador 2")');
    await host.click('#rf-resp button:nth-child(1)'); await host.click('#rf-resp button:nth-child(1)');
    await marcar(host, vp, 'host-ronda-final-repetida'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-jugador2');
    await host.click('#rf-acc button:has-text("Terminar turno")'); await host.click('#rf-acc button:has-text("Revelar")');
    await marcar(host, vp, 'host-ronda-final-resultado'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-resultado');
    await ch.close(); await ct.close(); await cc.close();
  });

  // ---- 4. Registro de integrantes y cara a cara guiado con reloj: anfitrión + TV + celular (registro activado, como viene por defecto)
  await intentar(`${vp.nombre}: registro y cara a cara guiado`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil }), cc = await browser.newContext({ ...devices['iPhone 13'] });
    const host = await ch.newPage(), tv = await ct.newPage(), cel = await cc.newPage();
    host.on('dialog', d => d.accept());
    await host.goto(`${JUEGO}/`); await host.click('#menu [data-ir="config"]');
    await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.fill('input[name=caraSeg]', '30');
    await host.selectOption('select[name=pantalla]', 'linea');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const codigo = (await host.textContent('#reg-codigo')).trim();
    await marcar(host, vp, 'host-registro-vacio');
    await tv.goto(`${JUEGO}/publico.html?sala=${codigo}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
    await agregar(0, 'Ana'); await agregar(0, 'Beto'); await agregar(0, 'Nombre de veinticuatro ch'); await agregar(1, 'Luis'); await agregar(1, 'Carla');
    await cel.goto(`${JUEGO}/zumbador.html?sala=${codigo}&equipo=1`); await cel.waitForSelector('#registro.activa');
    await marcar(cel, { nombre: vp.nombre, movil: true }, 'celular-registro-nombre', { completa: false });
    await cel.fill('#rnombre', 'Dani'); await cel.tap('#reg-boton'); await cel.waitForSelector('#zumbador.activa', { timeout: 15000 });
    await marcar(cel, { nombre: vp.nombre, movil: true }, 'celular-registrado', { completa: false });
    await host.waitForFunction(() => document.querySelectorAll('.reg-fam .reg-fila').length === 6, null, { timeout: 15000 });
    await host.click('.reg-fam[data-fam="1"] .reg-fila:nth-child(2) .reg-cap');
    await marcar(host, vp, 'host-registro-completo'); await marcar(tv, { ...vp, movil: false }, 'tv-registro-integrantes');
    await host.click('#btn-empezar'); await host.waitForSelector('#cara:not([hidden])');
    await marcar(host, vp, 'host-cara-integrantes-abierto', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-integrantes-abierto');
    await host.keyboard.press('a'); await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Ana'));
    await marcar(host, vp, 'host-cara-con-reloj', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-con-reloj');
    await host.click('#cara-acc button:has-text("No está")'); await host.click('#cara-acc button:has-text("No está")');
    await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Nadie acertó'));
    await marcar(host, vp, 'host-cara-nulo', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-nulo');
    for (let k = 0; k < 8 && !(await host.textContent('#cara-acc button.verde')).includes('Ya pasaron'); k++) {   // avanza par por par hasta el último
      await host.click('#cara-acc button.verde'); await host.keyboard.press('a');
      await host.click('#cara-acc button:has-text("No está")'); await host.click('#cara-acc button:has-text("No está")');
      await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Nadie acertó'));
    }
    await host.click('#cara-acc button.verde');
    await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('ya pasaron todos'), null, { timeout: 5000 });
    await marcar(host, vp, 'host-cara-agotado', { completa: false }); await marcar(tv, { ...vp, movil: false }, 'tv-cara-agotado');
    await ch.close(); await ct.close(); await cc.close();
  });

  // ---- 5. Juego guiado (entrega 3): turno con reloj, robo con quien roba y resumen de la ronda con cuenta regresiva; anfitrión + TV
  await intentar(`${vp.nombre}: juego guiado`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil });
    const host = await ch.newPage(), tv = await ct.newPage();
    host.on('dialog', d => d.accept());
    await host.goto(`${JUEGO}/`); await host.click('#menu [data-ir="config"]');
    await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.fill('input[name=caraSeg]', '30'); await host.fill('input[name=segundos]', '60'); await host.fill('input[name=entreSeg]', '30'); await host.fill('input[name=rondas]', '3');
    await host.selectOption('select[name=pantalla]', 'linea');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const codigo = (await host.textContent('#reg-codigo')).trim();
    await tv.goto(`${JUEGO}/publico.html?sala=${codigo}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
    await agregar(0, 'Ana'); await agregar(0, 'Beto'); await agregar(1, 'Luis'); await agregar(1, 'Carla');
    await host.click('#btn-empezar'); await host.waitForSelector('#cara:not([hidden])');
    await host.keyboard.press('a'); await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('Responde Ana'));
    await host.click('#tablero li:nth-child(1)'); await host.waitForFunction(() => document.querySelector('#cara-estado').textContent.includes('gana el control'));
    await host.click('#cara-acc button:has-text("Jugar")'); await host.waitForSelector('#turno:not([hidden])'); await tv.waitForSelector('#turno-pub:not([hidden])');
    await marcar(host, vp, 'host-guiado-turno'); await marcar(tv, { ...vp, movil: false }, 'tv-guiado-turno-con-reloj');
    await host.click('#tablero li:nth-child(2)'); await host.waitForFunction(() => document.querySelector('#turno-quien').textContent.includes('Beto'));
    await marcar(host, vp, 'host-guiado-siguiente-integrante', { completa: false });
    await host.click('#turno-pausa'); await marcar(host, vp, 'host-guiado-reloj-en-pausa', { completa: false }); await host.click('#turno-pausa');
    for (let k = 0; k < 3; k++) await host.click('#turno-fallo');
    await host.waitForFunction(() => document.querySelector('#turno-quien').textContent.includes('Robo: Luis')); await tv.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 }); await tv.waitForSelector('#robo:not([hidden])');
    await marcar(host, vp, 'host-guiado-robo'); await marcar(tv, { ...vp, movil: false }, 'tv-guiado-robo');
    await host.click('#tablero li:nth-child(3)'); await host.waitForSelector('#cierre:not([hidden])'); await tv.waitForSelector('#cierre-pub:not([hidden])');
    await marcar(host, vp, 'host-guiado-resumen-cuenta'); await marcar(tv, { ...vp, movil: false }, 'tv-guiado-resumen-cuenta');
    await host.click('#cierre-acc button:has-text("Pausar")'); await marcar(host, vp, 'host-guiado-resumen-pausa', { completa: false });
    await ch.close(); await ct.close();
  });

  // ---- 6. Juego guiado con la siguiente ronda manual: el resumen espera el botón principal
  await intentar(`${vp.nombre}: juego guiado manual`, async () => {
    const ch = await ctx();
    const host = await ch.newPage();
    host.on('dialog', d => d.accept());
    await host.goto(`${JUEGO}/`); await host.click('#menu [data-ir="config"]');
    await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.uncheck('input[name=registro]'); await host.selectOption('select[name=caraACara]', 'no'); await host.selectOption('select[name=entreRondas]', 'manual'); await host.fill('input[name=segundos]', '60');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#turno:not([hidden])');
    await marcar(host, vp, 'host-guiado-sin-integrantes');
    await host.click('#btn-todas'); await host.click('#dar button:has-text("Dar a Familia 1")'); await host.waitForSelector('#cierre:not([hidden])');
    await marcar(host, vp, 'host-guiado-resumen-manual');
    await ch.close();
  });

  // ---- 7. Ronda final (entrega 4): jugadores elegidos del registro y preguntas pasadas (pendientes); anfitrión + TV
  await intentar(`${vp.nombre}: ronda final con jugadores y pasadas`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil });
    const host = await ch.newPage(), tv = await ct.newPage();
    host.on('dialog', d => d.accept());
    await host.goto(`${JUEGO}/`); await host.click('#menu [data-ir="config"]');
    await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.uncheck('input[name=modoGuiado]'); await host.selectOption('select[name=caraACara]', 'no'); await host.fill('input[name=rondas]', '1');
    await host.click('summary:has-text("Ronda final")'); await host.fill('input[name=finalSegJ1]', '60'); await host.fill('input[name=finalSegJ2]', '60');
    await host.selectOption('select[name=pantalla]', 'linea');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const codigo = (await host.textContent('#reg-codigo')).trim();
    await tv.goto(`${JUEGO}/publico.html?sala=${codigo}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
    await agregar(0, 'Ana'); await agregar(0, 'Beto'); await agregar(1, 'Luis'); await agregar(1, 'Carla'); await agregar(1, 'Nombre de veinticuatro ch');
    await host.click('#btn-empezar'); await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa');
    await host.click('#tablero li:nth-child(1)'); await host.click('#dar button:has-text("Dar a Familia 2")'); await host.click('#btn-sig');
    await host.waitForSelector('#final.activa'); await host.click('#btn-rf'); await host.waitForSelector('#rfinal.activa'); await tv.waitForSelector('#rondafinal.activa', { timeout: 10000 });
    await host.selectOption('#rf-j2', '2');
    await tv.waitForFunction(() => document.querySelector('#rfp-jugador').textContent.includes('Nombre de'), null, { timeout: 8000 });
    await marcar(host, vp, 'host-ronda-final-eligiendo-jugadores'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-con-nombres-listo');
    await host.click('#rf-acc button:has-text("Empezar jugador 1")'); await host.waitForSelector('#rf-turno:not([hidden])');
    await host.click('#rf-pasar'); await host.click('#rf-resp button:nth-child(1)'); await host.click('#rf-pasar');
    await tv.waitForFunction(() => document.querySelectorAll('#rfp-tabla .rf-fila.pasada').length === 2, null, { timeout: 8000 });
    await marcar(host, vp, 'host-ronda-final-dos-pendientes'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-dos-pasadas');
    await host.click('#rf-resp button:nth-child(1)'); await host.click('#rf-resp button:nth-child(1)');
    await host.waitForFunction(() => document.querySelector('#rf-pregunta').textContent.includes('la pasaste antes'));
    await marcar(host, vp, 'host-ronda-final-volviendo-a-pasada'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-volviendo-a-pasada');
    await host.click('#rf-resp button:nth-child(1)'); await host.click('#rf-resp button:nth-child(1)');
    await host.waitForFunction(() => document.querySelector('#rf-estado').textContent.includes('terminó'));
    await host.click('#rf-acc button:has-text("Empezar jugador 2")'); await host.waitForSelector('#rf-turno:not([hidden])');
    await marcar(host, vp, 'host-ronda-final-jugador2-con-nombre'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-jugador2-con-nombre');
    await host.click('#rf-acc button:has-text("Terminar turno")'); await host.click('#rf-acc button:has-text("Revelar")');
    await tv.waitForFunction(() => document.querySelector('#rfp-totales').textContent.includes('TOTAL'), null, { timeout: 8000 });
    await marcar(host, vp, 'host-ronda-final-resultado-con-nombres'); await marcar(tv, { ...vp, movil: false }, 'tv-ronda-final-resultado-con-nombres');
    await ch.close(); await ct.close();
  });

  // ---- 8. Caras y Gestos: partida completa (menú, configuración, registro, turno, resumen y final) con anfitrión + TV + celular de Ana; páginas sueltas del celular
  await intentar(`${vp.nombre}: Caras y Gestos`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil }), cc = await browser.newContext({ ...devices['iPhone 13'] }), cs = await browser.newContext({ ...devices['iPhone 13'] });
    const host = await ch.newPage(), tv = await ct.newPage(), cel = await cc.newPage(), esp = await cs.newPage();
    host.on('dialog', d => d.accept());
    const cv = { nombre: vp.nombre, movil: true }, tvp = { ...vp, movil: false };
    await host.goto(`${CARAS}/`); await host.waitForSelector('#menu.activa'); await marcar(host, vp, 'caras-host-menu');
    await host.click('#menu [data-ir="config"]'); await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; })); await marcar(host, vp, 'caras-host-configuracion-todo-abierto');
    await host.fill('input[name=segundos]', '120'); await host.fill('input[name=rondas]', '1'); await host.selectOption('select[name=entreTurnos]', 'manual');
    await host.selectOption('select[name=pantalla]', 'linea');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const sala = (await host.textContent('#reg-codigo')).trim();
    await marcar(host, vp, 'caras-host-registro-vacio');
    await tv.goto(`${CARAS}/publico.html?sala=${sala}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    await marcar(tv, tvp, 'caras-tv-registro-vacio');
    // páginas del celular: código, equipo y nombre
    await cel.goto(`${CARAS}/jugador.html`); await cel.waitForSelector('#codigo.activa'); await marcar(cel, cv, 'caras-cel-codigo', { completa: false });
    await cel.goto(`${CARAS}/jugador.html?sala=${sala}`); await cel.waitForSelector('#equipo.activa'); await marcar(cel, cv, 'caras-cel-equipo', { completa: false });
    await cel.tap('#equipo [data-eq="0"]'); await cel.waitForSelector('#nombre.activa'); await marcar(cel, cv, 'caras-cel-nombre', { completa: false });
    await cel.fill('#rnombre', 'Ana'); await cel.tap('#n-boton'); await cel.waitForFunction(() => document.querySelector('#e-quien').textContent.includes('Registrado'), null, { timeout: 15000 });
    await marcar(cel, cv, 'caras-cel-registrado', { completa: false });
    const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
    await agregar(0, 'Beto'); await agregar(0, 'Nombre de veinticuatro ch'); await agregar(1, 'Luis'); await agregar(1, 'Carla');
    await agregar(1, 'luis');   // aviso de nombre repetido
    await tv.waitForFunction(() => document.querySelectorAll('#roster .roster-lista li').length === 5, null, { timeout: 10000 });
    await marcar(host, vp, 'caras-host-registro-completo'); await marcar(tv, tvp, 'caras-tv-registro-integrantes');
    await esp.goto(`${CARAS}/jugador.html?sala=${sala}&equipo=2`); await esp.waitForSelector('#nombre.activa'); await esp.tap('#n-sin'); await esp.waitForSelector('#espera.activa');
    await marcar(esp, cv, 'caras-cel-espectador-registro', { completa: false });
    await host.click('#btn-empezar'); await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa', { timeout: 10000 });
    await cel.waitForSelector('#v-prep:not([hidden])', { timeout: 10000 });
    await marcar(host, vp, 'caras-host-turno-listo'); await marcar(tv, tvp, 'caras-tv-turno-listo'); await marcar(cel, cv, 'caras-cel-preparacion', { completa: false }); await marcar(esp, cv, 'caras-cel-espectador-turno', { completa: false });
    await cel.tap('#btn-listo'); await cel.waitForSelector('#v-cuenta:not([hidden])'); await marcar(cel, cv, 'caras-cel-cuenta', { completa: false });
    await cel.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
    await host.click('#btn-ver');
    await marcar(cel, cv, 'caras-cel-palabra', { completa: false }); await marcar(host, vp, 'caras-host-turno-actuando-con-palabra'); await marcar(tv, tvp, 'caras-tv-adivinando');
    await cel.tap('#p-acierto'); await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada', null, { timeout: 8000 });
    await marcar(tv, tvp, 'caras-tv-palabra-acertada');
    await cel.waitForFunction(() => !document.querySelector('#p-acierto').disabled, null, { timeout: 8000 }); await cel.tap('#p-salto');
    await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'saltada', null, { timeout: 8000 }); await marcar(tv, tvp, 'caras-tv-palabra-saltada');
    for (let k = 0; k < 4; k++) { await cel.waitForFunction(() => !document.querySelector('#p-acierto').disabled, null, { timeout: 8000 }); await cel.tap('#p-acierto'); await new Promise(r => setTimeout(r, 400)); }
    await marcar(tv, tvp, 'caras-tv-varias-palabras'); await marcar(host, vp, 'caras-host-varias-palabras');
    await host.click('#btn-reloj'); await marcar(host, vp, 'caras-host-reloj-en-pausa', { completa: false }); await marcar(cel, cv, 'caras-cel-en-pausa', { completa: false }); await host.click('#btn-reloj');
    await host.click('#btn-terminar-turno'); await host.waitForSelector('#cierre:not([hidden])'); await tv.waitForSelector('#cierre-pub:not([hidden])'); await cel.waitForSelector('#v-fin:not([hidden])');
    await marcar(host, vp, 'caras-host-resumen'); await marcar(tv, tvp, 'caras-tv-resumen'); await marcar(cel, cv, 'caras-cel-resumen-del-turno', { completa: false }); await marcar(esp, cv, 'caras-cel-espectador-resumen', { completa: false });
    await host.click('#cierre-acc button'); await host.waitForSelector('#turno:not([hidden])');
    await host.click('#btn-empezar-turno'); await host.waitForSelector('#btn-acierto:not([disabled])'); await host.click('#btn-acierto');
    await marcar(host, vp, 'caras-host-turno-sin-celular', { completa: false });
    await host.click('#btn-terminar-turno'); await host.waitForSelector('#cierre:not([hidden])'); await host.click('#cierre-acc button');
    await host.waitForSelector('#final.activa'); await tv.waitForSelector('#final.activa', { timeout: 10000 }); await esp.waitForFunction(() => /Ganó|Empate/.test(document.querySelector('#e-info').textContent), null, { timeout: 8000 });
    await new Promise(r => setTimeout(r, 4500));   // sin confeti encima de la medición
    await marcar(host, vp, 'caras-host-final'); await marcar(tv, tvp, 'caras-tv-final'); await marcar(esp, cv, 'caras-cel-final', { completa: false });
    await ch.close(); await ct.close(); await cc.close(); await cs.close();
  });

  // ---- 9. Caras y Gestos, variantes: modo palabra + fin por puntos + rebote + modalidad "caras" (emoji); configuración con todo visible, rebote, robo y resumen
  await intentar(`${vp.nombre}: Caras y Gestos variantes`, async () => {
    const ch = await ctx(), ct = await browser.newContext({ viewport: vp.tv, hasTouch: vp.movil }), cc = await browser.newContext({ ...devices['iPhone 13'] });
    const host = await ch.newPage(), tv = await ct.newPage(), cel = await cc.newPage();
    host.on('dialog', d => d.accept());
    const cv = { nombre: vp.nombre, movil: true }, tvp = { ...vp, movil: false };
    await host.goto(`${CARAS}/`); await host.click('#menu [data-ir="config"]'); await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
    await host.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
    await host.selectOption('select[name=modo]', 'palabra'); await host.selectOption('select[name=finPor]', 'puntos'); await host.check('input[name=rebote]');
    for (const m of ['sonidos', 'palabra', 'caras']) await host.check(`#modalidades input[value=${m}]`);
    await host.selectOption('select[name=modalidad]', 'caras');
    await marcar(host, vp, 'caras-host-configuracion-variantes');
    await host.fill('input[name=segundos]', '5'); await host.fill('input[name=reboteSeg]', '30'); await host.fill('input[name=meta]', '5'); await host.fill('input[name=bonoSeg]', '0');
    await host.selectOption('select[name=pantalla]', 'linea'); await host.selectOption('select[name=entreTurnos]', 'manual');
    await host.click('#form-config button[type=submit]'); await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const sala = (await host.textContent('#reg-codigo')).trim();
    await tv.goto(`${CARAS}/publico.html?sala=${sala}`); await tv.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    await cel.goto(`${CARAS}/jugador.html?sala=${sala}&equipo=1`); await cel.waitForSelector('#nombre.activa');
    await cel.fill('#rnombre', 'Ana'); await cel.tap('#n-boton'); await cel.waitForFunction(() => document.querySelector('#e-quien').textContent.includes('Registrado'), null, { timeout: 15000 });
    await host.click('#btn-empezar'); await host.waitForSelector('#juego.activa'); await tv.waitForSelector('#juego.activa', { timeout: 10000 });
    await cel.waitForSelector('#v-prep:not([hidden])', { timeout: 10000 });
    await marcar(host, vp, 'caras-host-variantes-turno-listo'); await marcar(tv, tvp, 'caras-tv-variantes-turno-listo'); await marcar(cel, cv, 'caras-cel-variantes-preparacion', { completa: false });
    await cel.tap('#btn-listo'); await cel.waitForSelector('#v-palabra:not([hidden])', { timeout: 15000 });
    await host.click('#btn-ver');
    await marcar(cel, cv, 'caras-cel-variantes-palabra-con-emoji', { completa: false }); await marcar(host, vp, 'caras-host-variantes-actuando'); await marcar(tv, tvp, 'caras-tv-variantes-adivinando');
    await tv.waitForFunction(() => document.querySelector('#t-tag').textContent === 'Rebote', null, { timeout: 15000 });
    await tv.waitForFunction(() => document.querySelector('#aviso').hidden, null, { timeout: 8000 });     // pasó el aviso a pantalla completa
    await marcar(tv, tvp, 'caras-tv-rebote'); await marcar(host, vp, 'caras-host-rebote'); await marcar(cel, cv, 'caras-cel-rebote', { completa: false });
    await cel.tap('#p-acierto'); await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'robada', null, { timeout: 8000 });
    await marcar(tv, tvp, 'caras-tv-palabra-robada');
    await host.waitForSelector('#cierre:not([hidden])', { timeout: 10000 }); await tv.waitForSelector('#cierre-pub:not([hidden])'); await cel.waitForSelector('#v-fin:not([hidden])');
    await marcar(host, vp, 'caras-host-resumen-con-robo'); await marcar(tv, tvp, 'caras-tv-resumen-con-robo'); await marcar(cel, cv, 'caras-cel-resumen-con-robo', { completa: false });
    await ch.close(); await ct.close(); await cc.close();
  });
}
await browser.close();

fs.writeFileSync(`${OUT}/resultados.json`, JSON.stringify(resultados, null, 1));
const conProblemas = resultados.filter(r => r.problemas.length);
console.log(`\n${resultados.length} estados revisados, ${conProblemas.length} con problemas, ${conProblemas.reduce((a, r) => a + r.problemas.length, 0)} hallazgos en total`);
