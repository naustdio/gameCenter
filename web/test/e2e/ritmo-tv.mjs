// Mide los huecos verticales de la pantalla pública (cara a cara) en varios tamaños y guarda capturas: node ritmo-tv.mjs <prefijo de capturas>
// Además recorre el juego guiado (turno, robo y resumen de ronda) y mide lo mismo; `fuera` lista lo que queda más abajo del borde de la ventana.
import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:8766/juegos/cien-mexicanos', OUT = process.argv[2] ?? './r';
const b = await chromium.launch();
const host = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const tv = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
host.on('dialog', d => d.accept());
await host.goto(`${BASE}/`); await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
await host.selectOption('select[name=pantalla]', 'linea'); await host.click('#form-config button[type=submit]');
await host.waitForSelector('#reg-codigo'); const cod = (await host.textContent('#reg-codigo')).trim();
const add = async (f, n) => { const i = host.locator(`.reg-fam[data-fam="${f}"] .reg-add input`); await i.fill(n); await i.press('Enter'); };
await add(0, 'Juan'); await add(0, 'Julian'); await add(1, 'Oscar'); await add(1, 'Jaky');
await tv.goto(`${BASE}/publico.html?sala=${cod}`); await tv.waitForSelector('#juego.activa, #espera.activa, .pantalla.activa');
await host.click('#btn-empezar'); await host.waitForSelector('#cara:not([hidden])');
await host.keyboard.press('a'); await host.click('#cara-acc button.rojo'); await host.click('#cara-acc button.rojo');
await tv.waitForFunction(() => /Nadie acert/.test(document.querySelector('#cara-pub .cara-msg').textContent));
const medir = () => tv.evaluate(() => {
  const out = [], m = document.querySelector('#juego');
  const vis = [...m.children].filter(e => { const r = e.getBoundingClientRect(); return r.height > 2 && getComputedStyle(e).display !== 'none'; });
  for (let i = 1; i < vis.length; i++) { const g = vis[i].getBoundingClientRect().top - vis[i - 1].getBoundingClientRect().bottom; if (g < 10) out.push(`${vis[i - 1].className || vis[i - 1].id} → ${vis[i].className || vis[i].id}: ${g | 0}px`); }
  for (const id of ['#cara-pub', '#cierre-pub']) {      // dentro de cada banner los bloques tampoco se pegan
    const cp = document.querySelector(id); if (!cp || cp.hidden) continue;
    const k = [...cp.children].filter(e => e.getBoundingClientRect().height > 2);
    for (let i = 1; i < k.length; i++) { const g = k[i].getBoundingClientRect().top - k[i - 1].getBoundingClientRect().bottom; if (g < 4) out.push(`${id.slice(1)} ${k[i - 1].className}→${k[i].className}: ${g | 0}px`); }
  }
  const fuera = vis.filter(e => e.getBoundingClientRect().bottom > innerHeight + 1).map(e => `${e.className || e.id}: ${e.getBoundingClientRect().bottom | 0}>${innerHeight}`);
  return { huecos: out, scroll: document.documentElement.scrollHeight - innerHeight, fuera };
});
const TAMANOS = [[1280, 720], [1920, 1080], [877, 908], [877, 780], [1024, 768], [800, 600], [1790, 1790]];
async function recorrer(estado) {
  for (const [w, h] of TAMANOS) {
    await tv.setViewportSize({ width: w, height: h }); await new Promise(r => setTimeout(r, 500));
    console.log(estado + w + 'x' + h, JSON.stringify(await medir()));
    await tv.screenshot({ path: `${OUT}${estado ? '-' + estado.replace(/ /g, '') : ''}-${w}x${h}.png` });
  }
}
await recorrer('');
// juego guiado: pasan los siguientes (Julian vs Jaky), ganan el control, juegan, fallan hasta el robo y roban; el resumen se pausa para medirlo
await tv.setViewportSize({ width: 1280, height: 720 });
await host.click('#cara-acc button.verde'); await host.keyboard.press('a'); await host.click('#tablero li:nth-child(1)'); await host.click('#cara-acc button:has-text("Jugar")');
await tv.waitForSelector('#turno-pub:not([hidden])');
await recorrer('turno ');
await host.click('#turno-fallo'); await host.click('#turno-fallo'); await host.click('#turno-fallo');
await tv.waitForSelector('#robo:not([hidden])'); await tv.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 });
await recorrer('robo ');
await host.click('#tablero li:nth-child(3)'); await tv.waitForSelector('#cierre-pub:not([hidden])');
await host.click('#cierre-acc button:has-text("Pausar")');
await recorrer('resumen ');
await b.close();
