// Mide los huecos verticales de la pantalla pública (cara a cara) en varios tamaños y guarda capturas: node ritmo-tv.mjs <prefijo de capturas>
// Mide los huecos verticales de la pantalla pública (cara a cara) en 4 tamaños y guarda capturas: node ritmo-tv.mjs <prefijo de capturas>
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
  const cp = document.querySelector('#cara-pub'); const k = [...cp.children];
  for (let i = 1; i < k.length; i++) { const g = k[i].getBoundingClientRect().top - k[i - 1].getBoundingClientRect().bottom; if (g < 4) out.push(`cara-pub ${k[i - 1].className}→${k[i].className}: ${g | 0}px`); }
  return { huecos: out, scroll: document.documentElement.scrollHeight - innerHeight };
});
for (const [w, h] of [[1280, 720], [1920, 1080], [877, 908], [877, 780], [1024, 768], [800, 600], [1790, 1790]]) {
  await tv.setViewportSize({ width: w, height: h }); await new Promise(r => setTimeout(r, 500));
  console.log(w + 'x' + h, JSON.stringify(await medir()));
  await tv.screenshot({ path: `${OUT}-${w}x${h}.png` });
}
await b.close();
