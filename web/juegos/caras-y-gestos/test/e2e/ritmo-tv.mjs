// Mide los huecos y el desborde de la pantalla pública de Caras y Gestos en 7 tamaños y guarda capturas.
// Uso: node ritmo-tv.mjs <URL del juego> <prefijo de capturas>   (requiere el Game Center encendido)
// Por tamaño y estado imprime { huecos, scroll, fuera, anchos }: `huecos` = bloques de #juego a menos de 10 px entre sí, `scroll` = lo que sobra de alto,
// `fuera` = bloques que pasan del borde inferior, `anchos` = marcador, tarjeta del turno y revelado/resumen deben medir lo mismo.
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/caras-y-gestos', OUT = process.argv[3] ?? './cg-ritmo';
const b = await chromium.launch();
const host = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
let tv = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
host.on('dialog', d => d.accept());
await host.goto(`${BASE}/`); await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
await host.fill('input[name=segundos]', '180'); await host.fill('input[name=rondas]', '1'); await host.selectOption('select[name=entreTurnos]', 'manual');
await host.selectOption('select[name=pantalla]', 'linea'); await host.click('#form-config button[type=submit]');
await host.waitForSelector('#reg-codigo'); const cod = (await host.textContent('#reg-codigo')).trim();
const add = async (f, n) => { const i = host.locator(`.reg-fam[data-fam="${f}"] .reg-add input`); await i.fill(n); await i.press('Enter'); };
await add(0, 'Juan Carlos'); await add(0, 'Julián'); await add(1, 'Óscar'); await add(1, 'Jaky');
await tv.goto(`${BASE}/publico.html?sala=${cod}`); await tv.waitForSelector('#espera.activa #roster:not([hidden])', { timeout: 15000 });

const medir = () => tv.evaluate(() => {
  const out = [], m = document.querySelector('.pantalla.activa');
  const vis = [...m.children].filter(e => { const r = e.getBoundingClientRect(); return r.height > 2 && getComputedStyle(e).display !== 'none'; });
  for (let i = 1; i < vis.length; i++) { const g = vis[i].getBoundingClientRect().top - vis[i - 1].getBoundingClientRect().bottom; if (g < 10) out.push(`${vis[i - 1].className || vis[i - 1].id} → ${vis[i].className || vis[i].id}: ${g | 0}px`); }
  for (const id of ['#cierre-pub', '#revela', '#turno-card']) {       // dentro de cada tarjeta los bloques tampoco se pegan
    const cp = document.querySelector(id); if (!cp || cp.hidden) continue;
    const k = [...cp.children].filter(e => e.getBoundingClientRect().height > 2);
    for (let i = 1; i < k.length; i++) {                          // bloques apilados: >= 4 px de aire; bloques en la misma fila: >= 8 px de separación lateral
      const A = k[i - 1].getBoundingClientRect(), B = k[i].getBoundingClientRect(), enFila = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top) > 2;
      const aire = enFila ? Math.max(B.left - A.right, A.left - B.right) : B.top - A.bottom;
      if (aire < (enFila ? 8 : 4)) out.push(`${id.slice(1)} ${k[i - 1].className}→${k[i].className}: ${aire | 0}px`);
    }
    for (const e of k) { const r = e.getBoundingClientRect(), c = cp.getBoundingClientRect(); if (r.bottom > c.bottom + 1 || r.right > c.right + 1) out.push(`${id.slice(1)}: ${e.className || e.id} se sale de su tarjeta`); }
  }
  const fuera = vis.filter(e => e.getBoundingClientRect().bottom > innerHeight + 1).map(e => `${e.className || e.id}: ${e.getBoundingClientRect().bottom | 0}>${innerHeight}`);
  const anchos = ['.marcador', '.turno-card', '.revela', '.cierre-pub'].map(s => document.querySelector(s)).filter(e => e && e.getBoundingClientRect().height > 2).map(e => Math.round(e.getBoundingClientRect().width));
  if (new Set(anchos).size > 1) out.push(`ANCHOS distintos: ${anchos.join('/')}`);
  return { huecos: out, scroll: document.documentElement.scrollHeight - innerHeight, fuera, anchos };
});
const TAMANOS = [[1280, 720], [1920, 1080], [877, 908], [877, 780], [1024, 768], [800, 600], [1790, 1790]];
let problemas = 0;
async function recorrer(estado) {
  for (const [w, h] of TAMANOS) {
    await tv.setViewportSize({ width: w, height: h }); await new Promise(r => setTimeout(r, 500));
    const r = await medir(); if (r.huecos.length || r.scroll || r.fuera.length) problemas++;
    console.log(estado + ' ' + w + 'x' + h, JSON.stringify(r));
    await tv.screenshot({ path: `${OUT}-${estado.replace(/ /g, '')}-${w}x${h}.png` });
  }
}
await tv.setViewportSize({ width: 1280, height: 720 });
await recorrer('registro');
await host.click('#btn-empezar'); await tv.waitForSelector('#juego.activa');
await recorrer('listo');
await host.click('#btn-empezar-turno'); await host.waitForSelector('#btn-acierto:not([disabled])');
await recorrer('adivinando');
await host.click('#btn-acierto'); await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'acertada');
await recorrer('acertada');
await host.waitForFunction(() => !document.querySelector('#btn-salto').disabled); await host.click('#btn-salto');
await tv.waitForFunction(() => document.querySelector('#revela').dataset.estado === 'saltada');
await recorrer('saltada');
for (let i = 0; i < 7; i++) { await host.waitForFunction(() => !document.querySelector('#btn-acierto').disabled); await host.click('#btn-acierto'); await new Promise(r => setTimeout(r, 250)); }
await tv.waitForFunction(() => document.querySelectorAll('#rev-lista .pal').length >= 6);
await recorrer('muchaspalabras');
await host.click('#btn-terminar-turno'); await tv.waitForSelector('#cierre-pub:not([hidden])');
await recorrer('resumen');
await host.click('#cierre-acc button'); await host.waitForSelector('#turno:not([hidden])');
await host.click('#btn-empezar-turno'); await host.waitForSelector('#btn-acierto:not([disabled])'); await host.click('#btn-acierto');
await host.click('#btn-terminar-turno'); await host.waitForSelector('#cierre:not([hidden])'); await host.click('#cierre-acc button');
await tv.waitForSelector('#final.activa'); await new Promise(r => setTimeout(r, 4500));   // el confeti ya terminó
await recorrer('final');

// ---- Variantes de la entrega 3: estados fabricados con el motor real y enviados a una TV por BroadcastChannel (misma sala local), con nombres largos ----
await tv.context().close();
const ctxSim = await b.newContext({ viewport: { width: 1280, height: 720 } });
const sim = await ctxSim.newPage(); await sim.goto(`${BASE}/css/juego.css`);
tv = await ctxSim.newPage(); await tv.goto(`${BASE}/publico.html?sala=ZZZZ`); await tv.waitForSelector('#espera.activa');
const publicar = escenario => sim.evaluate(async escenario => {
  const E = await import('/juegos/caras-y-gestos/js/engine.js'), C = await import('/juegos/caras-y-gestos/js/canal.js');
  const bc = new BroadcastChannel('cg-ZZZZ');
  const g = E.nuevaPartida({
    equipos: [{ nombre: 'Los Pumas de la Montaña', miembros: [{ nombre: 'Juan Carlos Alberto' }] }, { nombre: 'Las Águilas Reales Doradas', miembros: [{ nombre: 'Óscar' }] }],
    modo: escenario === 'palabra' ? 'palabra' : 'tiempo', finPor: 'puntos', meta: 200, rebote: true, bonoSeg: 10,
    modalidades: ['gestos', 'sonidos', 'palabra', 'caras'], modalidad: escenario === 'sonidos' ? 'sonidos' : 'caras',
  });
  E.iniciarPartida(g);
  g.equipos[0].puntos = 145; g.equipos[1].puntos = 139; g.ronda = 12; g.turnoNum = 23;
  if (escenario === 'desempate') g.desempate = true;
  const larga = { id: 'a', texto: 'Una palabra bastante larga de verdad', dificultad: 'dificil', categoria: 'x', emoji: '😮' };
  E.empezarTurno(g, larga);
  const ui = { tema: 'azul', fuente: 100, volumen: 80, silencio: true };
  if (escenario === 'rebote') { E.abrirRebote(g); E.ponerRestante(g, 7); }
  if (escenario === 'robada' || escenario === 'resumen-robo') { E.abrirRebote(g); E.acertar(g, 'a', 1); }
  if (escenario === 'resumen-robo') { E.cerrarTurno(g); ui.entre = { seg: 3, pausa: false }; }
  if (escenario === 'cara') E.acertar(g, 'a', 2);
  if (escenario === 'desempate') { E.acertar(g, 'a', 2); }
  bc.postMessage({ t: 'estado', ...C.instantaneaPublica(g, ui) });
  if (g.turno.fase !== 'resumen') bc.postMessage({ t: 'reloj', seg: g.turno.restante });
  if (escenario === 'resumen-robo') bc.postMessage({ t: 'entre', seg: 3, pausa: false });
  bc.close();
}, escenario);
for (const esc of ['palabra', 'sonidos', 'rebote', 'robada', 'cara', 'desempate', 'resumen-robo']) {
  await publicar(esc); await tv.waitForSelector('#juego.activa'); await new Promise(r => setTimeout(r, 600));
  await recorrer('v-' + esc);
}
await ctxSim.close();
console.log(problemas ? `\n${problemas} combinaciones con problemas` : '\nSin huecos, sin desplazamiento y sin desbordes en los 7 tamaños');
await b.close();
process.exit(problemas ? 1 : 0);
