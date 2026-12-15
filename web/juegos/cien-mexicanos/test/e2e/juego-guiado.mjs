// Uso: node juego-guiado.mjs <URL del juego> <carpeta de capturas>
// Entrega 3: juego guiado. Anfitrión + TV por Supabase Realtime (sala en línea), con dos integrantes por familia.
//  A. Automático (3 rondas): turnos por integrante, acierto, ✗, tiempo agotado = strike, pausa y reinicio del reloj, 3 strikes -> robo con un integrante de la
//     otra familia -> cierre y resumen -> cuenta regresiva (pausar, "Siguiente ya", arranque solo con su cara a cara) -> "Dar puntos" manual -> última ronda
//     descubierta completa -> pantalla final sola.
//  B. Manual (2 rondas): el robo falla por tiempo, el resumen espera al botón "Siguiente ronda" y nunca avanza solo.
//  C. Modo libre (juego guiado apagado): nada corre ni se reparte solo.
//  D. Tiempo agotado sin strike (config): solo avisa "¡TIEMPO!" y el reloj vuelve a empezar.
// Los segundos del turno no bajan de 5 (límite de la configuración); el resumen dura 2 s para que la prueba sea rápida.
import { chromium } from 'playwright';
const BASE = process.argv[2] ?? 'http://127.0.0.1:8766/juegos/cien-mexicanos';
const OUT = process.argv[3] ?? '.';
const res = [], errores = [];
const ok = (n, c, x = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, x); };
const espera = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch();
const nuevo = async (opts, nombre) => {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errores.push(nombre + ': ' + m.text()); });
  p.on('pageerror', e => errores.push(nombre + ': ' + e.message));
  p.on('dialog', d => d.accept());
  p.ctx = ctx; return p;
};
const txt = async (p, s) => (await p.textContent(s)).trim();
const visible = (p, s) => p.locator(s).evaluate(e => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
const esperaTxt = (p, s, t, ms = 15000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [s, t], { timeout: ms });
const esperaVisible = (p, s, ms = 15000) => p.waitForSelector(`${s}:not([hidden])`, { timeout: ms });
const esperaOculto = (p, s, ms = 15000) => p.waitForFunction(s => { const e = document.querySelector(s); return !e || e.hidden || getComputedStyle(e).display === 'none'; }, s, { timeout: ms });
const strikes = p => p.locator('#strikes .x').count();
const puntos = (p, i) => p.textContent(`#familias .familia:nth-child(${i}) .pts`).then(t => Number(t.trim()));
const tv = async s => (await visible(tvPage, s)) ? txt(tvPage, s) : '';
let tvPage;

// Configura una partida nueva con 2 integrantes por familia (Ana y Beto / Luis y Carla) y deja host y TV en el cara a cara de la ronda 1.
async function nuevaPartida({ rondas, entre, guiado = true, registro = true, cara = 'cada', preparar = null }) {
  const host = await nuevo({ viewport: { width: 1280, height: 800 } }, 'host');
  tvPage = await nuevo({ viewport: { width: 1280, height: 720 } }, 'tv');
  await host.goto(`${BASE}/`);
  await host.click('#menu [data-ir="config"]');
  await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  await host.fill('input[name=segundos]', '5');
  await host.fill('input[name=rondas]', String(rondas));
  await host.selectOption('select[name=entreRondas]', entre);
  await host.fill('input[name=entreSeg]', '2');
  await host.selectOption('select[name=caraACara]', cara);
  if (!guiado) await host.uncheck('input[name=modoGuiado]');
  if (!registro) await host.uncheck('input[name=registro]');
  if (preparar) await preparar(host);
  await host.selectOption('select[name=pantalla]', 'linea');
  await host.click('#form-config button[type=submit]');
  if (registro) {
    await host.waitForSelector('#registro.activa'); await host.waitForSelector('#reg-codigo');
    const codigo = await txt(host, '#reg-codigo');
    const agregar = async (i, n) => { const inp = host.locator(`.reg-fam[data-fam="${i}"] .reg-add input`); await inp.fill(n); await inp.press('Enter'); };
    await agregar(0, 'Ana'); await agregar(0, 'Beto'); await agregar(1, 'Luis'); await agregar(1, 'Carla');
    await tvPage.goto(`${BASE}/publico.html?sala=${codigo}`); await tvPage.waitForSelector('#roster:not([hidden])', { timeout: 15000 });
    await host.click('#btn-empezar');
  } else {
    await host.waitForSelector('#sala-codigo'); const codigo = await txt(host, '#sala-codigo');
    await tvPage.goto(`${BASE}/publico.html?sala=${codigo}`); await tvPage.waitForSelector('#juego.activa', { timeout: 15000 });
  }
  await host.waitForSelector('#juego.activa');
  return host;
}
// Cara a cara: zumba `tecla` (a = familia 1, l = familia 2), el que zumba da la respuesta #1 y decide jugar o pasar.
async function caraACara(host, tecla, decision) {
  await host.waitForSelector('#cara:not([hidden])');
  await host.keyboard.press(tecla);
  await esperaTxt(host, '#cara-estado', 'Responde');
  await host.click('#tablero li:nth-child(1)');
  await esperaTxt(host, '#cara-estado', 'gana el control');
  await host.click(`#cara-acc button:has-text("${decision}")`);
  await host.waitForSelector('#cara', { state: 'hidden' });
}
const filas = host => host.locator('#tablero li').count();

// =====================================================================================================
// 0. valores por defecto de la configuración
// =====================================================================================================
{
  const p = await nuevo({ viewport: { width: 1280, height: 800 } }, 'cfg');
  await p.goto(`${BASE}/`); await p.click('#menu [data-ir="config"]');
  await p.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
  ok('configuración: "Juego guiado" viene activado y con su etiqueta clara', await p.isChecked('input[name=modoGuiado]') && (await txt(p, 'label:has(input[name=modoGuiado])')).includes('Juego guiado: relojes, strikes y puntos automáticos'));
  ok('configuración: siguiente ronda automática con 5 s por defecto y sin la nota "lo usará la siguiente entrega"',
    await p.inputValue('select[name=entreRondas]') === 'auto' && await p.inputValue('input[name=entreSeg]') === '5' && !(await p.textContent('#form-config')).includes('siguiente entrega'));
  ok('configuración: explica que el modo libre es todo manual', (await txt(p, '#form-config')).includes('modo libre: todo lo manejas a mano'));
  await p.ctx.close();
}

// =====================================================================================================
// A. AUTOMÁTICO
// =====================================================================================================
let host = await nuevaPartida({ rondas: 3, entre: 'auto' });
await caraACara(host, 'a', 'Jugar');
await esperaVisible(host, '#turno');
ok('A1 el turno empieza por quien jugó el cara a cara (Ana) y el panel dice quién sigue', (await txt(host, '#turno-quien')) === 'Turno de Ana (Familia 1)' && (await txt(host, '#turno-sigue')) === 'Sigue Beto (Familia 1)', `${await txt(host, '#turno-quien')} | ${await txt(host, '#turno-sigue')}`);
await esperaVisible(host, '#turno-reloj');
ok('A1 el reloj del turno arrancó solo (segundos configurados)', /^[45]$/.test(await txt(host, '#turno-reloj')), await txt(host, '#turno-reloj'));
await esperaVisible(tvPage, '#turno-pub'); await esperaVisible(tvPage, '#reloj');
ok('A1 la TV muestra el chip "Turno: Ana · Familia 1", el reloj y "qué sigue"', (await txt(tvPage, '#turno-pub .turno-et')) === 'Turno' && (await txt(tvPage, '#turno-pub .turno-nom')) === 'Ana' && (await txt(tvPage, '#turno-pub .turno-fam')) === 'Familia 1'
  && /^[0-5]$/.test(await txt(tvPage, '#reloj')) && /Turno de Ana \(Familia 1\)/.test(await txt(tvPage, '#que-sigue')), await txt(tvPage, '#que-sigue'));
ok('A1 el paso es "Juego" en el anfitrión y en la TV', await txt(host, '#pasos .paso.actual') === 'Juego' && await txt(tvPage, '#pasos .paso.actual') === 'Juego');
ok('A1 la familia en turno resalta en el marcador de la TV', await tvPage.locator('#familias .familia:nth-child(1).turno').count() === 1 && await tvPage.locator('#familias .familia:nth-child(2).turno').count() === 0);
await host.screenshot({ path: `${OUT}/guiado-01-host-turno.png` });
await tvPage.screenshot({ path: `${OUT}/guiado-02-tv-turno.png` });

// acierto: se revela, pasa Beto y el reloj vuelve a empezar
const bancoAntes = Number(await txt(host, '#banco'));
await host.click('#tablero li:nth-child(2)');
await esperaTxt(host, '#turno-quien', 'Turno de Beto (Familia 1)');
ok('A2 acertar revela la respuesta, suma al banco y pasa al siguiente integrante (Beto, y luego vuelve Ana)', Number(await txt(host, '#banco')) > bancoAntes && (await txt(host, '#turno-sigue')) === 'Sigue Ana (Familia 1)');
await esperaTxt(tvPage, '#turno-pub .turno-nom', 'Beto');
ok('A2 la TV cambia el chip a Beto', true, await txt(tvPage, '#que-sigue'));

// pausa: el reloj se detiene (host y TV) y no pasa nada mientras tanto; al seguir, el turno continúa
await host.click('#turno-pausa');
await esperaOculto(host, '#turno-reloj'); await esperaOculto(tvPage, '#reloj');
await espera(2500);
ok('A3 en pausa no hay strike ni cambio de turno', await strikes(host) === 0 && (await txt(host, '#turno-quien')).includes('Beto') && (await txt(host, '#turno-pausa')).includes('Seguir'));
await host.click('#turno-pausa');
await esperaVisible(host, '#turno-reloj'); await esperaVisible(tvPage, '#reloj');
ok('A3 "Seguir" reanuda el reloj en ambas pantallas', (await txt(host, '#turno-pausa')).includes('Pausar reloj'));
// el botón de reloj manual reinicia el reloj del turno
await espera(1200);
await host.click('#btn-timer');
await espera(150);
ok('A3 el botón de reloj reinicia con todos los segundos y no se duplica', /^[45]$/.test(await txt(host, '#turno-reloj')) && await strikes(host) === 0, await txt(host, '#turno-reloj'));

// fallo con el botón: strike y pasa el siguiente
await host.click('#turno-fallo');
await esperaTxt(host, '#turno-quien', 'Turno de Ana (Familia 1)');
ok('A4 respuesta incorrecta = strike y pasa a Ana', await strikes(host) === 1);
await esperaVisible(tvPage, '#aviso');
ok('A4 la TV muestra el strike a pantalla completa', (await txt(tvPage, '#aviso .aviso-x')).includes('✗'));
await tvPage.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 });

// tiempo agotado = strike (tiempoCuentaStrike activo)
await esperaTxt(tvPage, '#aviso .aviso-txt', 'TIEMPO', 12000);
ok('A5 al agotarse el reloj aparece "¡TIEMPO!" en la TV y cuenta como strike', await strikes(host) === 2);
await esperaTxt(host, '#turno-quien', 'Turno de Beto (Familia 1)');
ok('A5 y pasa al siguiente integrante', true);
await tvPage.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 });

// tercer strike: robo automático con el capitán de la otra familia
await host.click('#turno-fallo');
await esperaTxt(host, '#turno-quien', 'Robo: Luis (Familia 2)');
ok('A6 el tercer strike abre el robo con Luis (capitán de la otra familia) y su reloj arranca solo', await strikes(host) === 3 && await visible(host, '#turno-reloj'));
await tvPage.waitForSelector('#aviso', { state: 'hidden', timeout: 8000 });
await esperaVisible(tvPage, '#robo');
ok('A6 la TV anuncia el robo con el nombre de quien roba, el chip dice "Roba" y el paso es "Robo"', (await txt(tvPage, '#robo')).includes('Robo para Familia 2') && (await txt(tvPage, '#robo')).includes('Luis') && (await txt(tvPage, '#turno-pub .turno-et')) === 'Roba'
  && await txt(tvPage, '#pasos .paso.actual') === 'Robo' && await txt(host, '#pasos .paso.actual') === 'Robo', await txt(tvPage, '#robo'));
ok('A6 el marcador resalta a la familia que roba', await tvPage.locator('#familias .familia:nth-child(2).turno').count() === 1);
ok('A6 los botones manuales del robo siguen disponibles', await host.locator('#robo-ctl button').count() === 2);
await host.screenshot({ path: `${OUT}/guiado-03-host-robo.png` });
await tvPage.screenshot({ path: `${OUT}/guiado-04-tv-robo.png` });

// robo acertado: el banco se lleva a la otra familia y se cierra la ronda sola
const banco = Number(await txt(host, '#banco')), p3 = Number(await txt(host, '#tablero li:nth-child(3) .p'));
await host.click('#tablero li:nth-child(3)');
await esperaVisible(host, '#cierre'); await esperaVisible(tvPage, '#cierre-pub');
const esperado = banco + p3;
ok('A7 robo acertado: la otra familia suma el banco y la ronda cierra sola', await puntos(host, 2) === esperado && await puntos(host, 1) === 0 && await puntos(tvPage, 2) === esperado, `${esperado}`);
ok('A7 el resumen del anfitrión y de la TV dicen lo mismo', (await txt(host, '#cierre-texto')) === `Familia 2 suman ${esperado} puntos` && (await txt(tvPage, '#cierre-pub .cierre-texto')) === `Familia 2 suman ${esperado} puntos`
  && (await txt(host, '#cierre-detalle')).includes('Robo exitoso') && (await txt(tvPage, '#cierre-pub .cierre-detalle')).includes('Robo exitoso'), await txt(host, '#cierre-detalle'));
ok('A7 el resumen trae el marcador de las dos familias', (await tvPage.locator('#cierre-pub .chip-marcador').allTextContents()).map(t => t.trim()).join('|') === `Familia 1 0|Familia 2 ${esperado}`);
ok('A7 se descubre todo el tablero y se detienen los relojes', await tvPage.locator('#tablero li.rev').count() === await filas(host) && await host.locator('#turno').isHidden() && await visible(tvPage, '#reloj') === false);
ok('A7 el paso es "Cierre"', await txt(tvPage, '#pasos .paso.actual') === 'Cierre' && await txt(host, '#pasos .paso.actual') === 'Cierre');
await host.screenshot({ path: `${OUT}/guiado-05-host-resumen.png` });
await tvPage.screenshot({ path: `${OUT}/guiado-06-tv-resumen.png` });

// cuenta regresiva: pausar no deja avanzar; "Siguiente ya" adelanta
ok('A8 hay cuenta regresiva visible con Pausar y "Siguiente ya"', /Siguiente ronda en \d s/.test(await txt(host, '#cierre-cuenta')) && (await host.locator('#cierre-acc button').allTextContents()).map(t => t.trim()).join('|') === 'Pausar|Siguiente ya', await txt(host, '#cierre-cuenta'));
await host.click('#cierre-acc button:has-text("Pausar")');
await esperaTxt(host, '#cierre-cuenta', 'en pausa');
await esperaTxt(tvPage, '#cierre-pub .cierre-cuenta', 'en pausa');
await espera(3000);
ok('A8 en pausa la ronda 1 no avanza (host y TV)', (await txt(host, '#ronda')).includes('Ronda 1') && await visible(host, '#cierre') && await visible(tvPage, '#cierre-pub'));
await host.click('#cierre-acc button:has-text("Siguiente ya")');
await esperaTxt(host, '#ronda', 'Ronda 2');
ok('A8 "Siguiente ya" empieza la ronda 2 al instante, con su cara a cara', await visible(host, '#cara') && await host.locator('#cierre').isHidden());
await esperaVisible(tvPage, '#cara-pub');
ok('A8 la TV sale del resumen y muestra el cara a cara', await tvPage.locator('#cierre-pub').isHidden());

// ronda 2: la familia 2 gana el control, se da puntos a mano y la siguiente ronda arranca sola
await caraACara(host, 'l', 'Jugar');
await esperaTxt(host, '#turno-quien', 'Turno de Luis (Familia 2)');
ok('A9 ronda 2: juega la familia 2 empezando por su capitán (Luis)', (await txt(host, '#turno-sigue')) === 'Sigue Carla (Familia 2)');
await host.click('#dar button:has-text("Dar a Familia 2")');
await esperaVisible(host, '#cierre'); await esperaVisible(tvPage, '#cierre-pub');
ok('A9 "Dar puntos" manual cierra la ronda, detiene el reloj y muestra el resumen', await host.locator('#turno').isHidden() && await tvPage.locator('#reloj').isHidden() && /suman/.test(await txt(host, '#cierre-texto')) && (await txt(tvPage, '#cierre-pub .cierre-texto')).startsWith('Familia 2 suman'));
const seg0 = await txt(tvPage, '#cierre-pub .cierre-cuenta');
ok('A9 la TV muestra la cuenta regresiva', /Siguiente ronda en \d s/.test(seg0), seg0);
await esperaTxt(host, '#ronda', 'Ronda 3', 12000);
ok('A9 al llegar a 0 la ronda 3 empieza sola, con su cara a cara', await visible(host, '#cara') && await host.locator('#cierre').isHidden());
await esperaVisible(tvPage, '#cara-pub');
ok('A9 el resumen no queda en la TV', await tvPage.locator('#cierre-pub').isHidden());

// ronda 3 (última): pasa el control, se aciertan todas las respuestas con turnos alternados y la partida termina sola
await caraACara(host, 'l', 'Pasar');
await esperaTxt(host, '#turno-quien', 'Turno de Ana (Familia 1)');
ok('A10 si el ganador pasa, juega la otra familia desde su integrante del podio (Ana)', true);
const n = await filas(host), nombres = [];
for (let i = 2; i <= n; i++) {
  nombres.push((await txt(host, '#turno-quien')).replace('Turno de ', '').split(' ')[0]);
  await host.click(`#tablero li:nth-child(${i})`);
}
ok('A10 cada acierto pasa al siguiente integrante (Ana, Beto, Ana, Beto…)', nombres.every((x, i) => x === (i % 2 ? 'Beto' : 'Ana')), nombres.join(','));
await esperaVisible(host, '#cierre');
ok('A10 con todo el tablero descubierto la ronda cierra sola y los puntos van a la familia que jugaba', (await txt(host, '#cierre-detalle')).includes('Se descubrió todo el tablero') && (await txt(host, '#cierre-texto')).startsWith('Familia 1 suman'), await txt(host, '#cierre-texto'));
ok('A10 en la última ronda la cuenta dice que la partida termina', /La partida termina en \d s/.test(await txt(host, '#cierre-cuenta')) && (await host.locator('#cierre-acc button').allTextContents()).join().includes('Ver resultado ya'), await txt(host, '#cierre-cuenta'));
await host.waitForSelector('#final.activa', { timeout: 12000 });
await tvPage.waitForSelector('#final.activa', { timeout: 10000 });
ok('A10 al terminar la cuenta pasan solas a la pantalla final (anfitrión y TV)', true);
await espera(3500);
ok('A10 sin relojes sueltos: nada cambia después del final', await host.locator('#final.activa').count() === 1 && await tvPage.locator('#final.activa').count() === 1);
await host.ctx.close(); await tvPage.ctx.close();

// =====================================================================================================
// B. MANUAL
// =====================================================================================================
host = await nuevaPartida({ rondas: 2, entre: 'manual' });
await caraACara(host, 'a', 'Jugar');
await esperaVisible(host, '#turno');
await host.click('#turno-fallo'); await host.click('#turno-fallo'); await host.click('#turno-fallo');
await esperaTxt(host, '#turno-quien', 'Robo: Luis (Familia 2)');
ok('B1 tres ✗ seguidos abren el robo con Luis', await strikes(host) === 3);
ok('B1 el robo corre con su reloj; si se agota, el banco se queda con la familia que jugaba', await visible(host, '#turno-reloj'));
await esperaVisible(host, '#cierre', 12000);
const bancoB = await puntos(host, 1);
ok('B2 robo fallido por tiempo: el banco se queda con la familia original', bancoB > 0 && await puntos(host, 2) === 0 && (await txt(host, '#cierre-detalle')).includes('no logró robar'), await txt(host, '#cierre-detalle'));
await esperaVisible(tvPage, '#cierre-pub');
ok('B2 no hay strike extra por el tiempo del robo y la TV muestra el resumen', await strikes(host) === 3 && (await txt(tvPage, '#cierre-pub .cierre-texto')).startsWith('Familia 1 suman'));
ok('B3 en manual el resumen espera el botón "Siguiente ronda" (principal, sin cuenta regresiva)', (await txt(host, '#cierre-cuenta')).includes('Cuando estés listo') && (await host.locator('#cierre-acc button').allTextContents()).map(t => t.trim()).join('|') === 'Siguiente ronda'
  && await host.locator('#btn-sig.pulso').count() === 1 && await tvPage.locator('#cierre-pub .cierre-cuenta').isHidden());
await host.screenshot({ path: `${OUT}/guiado-07-host-resumen-manual.png` });
await tvPage.screenshot({ path: `${OUT}/guiado-08-tv-resumen-manual.png` });
await espera(4500);
ok('B3 pasados más segundos que entreSeg la ronda 1 sigue cerrada (no avanza sola)', (await txt(host, '#ronda')).includes('Ronda 1') && await visible(host, '#cierre'));
await host.click('#cierre-acc button');
await esperaTxt(host, '#ronda', 'Ronda 2');
ok('B4 el botón empieza la ronda 2 con su cara a cara y quita el resumen', await visible(host, '#cara') && await host.locator('#cierre').isHidden());
await esperaVisible(tvPage, '#cara-pub');
// doble toque de "Siguiente": no se salta una pregunta
await caraACara(host, 'a', 'Jugar');
await host.click('#btn-todas'); await host.click('#dar button:has-text("Dar a Familia 1")');
await esperaVisible(host, '#cierre');
ok('B5 última ronda en manual: el botón dice "Ver resultado"', (await host.locator('#cierre-acc button').allTextContents()).join().includes('Ver resultado') && (await txt(host, '#cierre-cuenta')).includes('Ver resultado'));
await host.dblclick('#cierre-acc button');
await host.waitForSelector('#final.activa', { timeout: 8000 });
ok('B5 "Ver resultado" lleva a la pantalla final', true);
await host.ctx.close(); await tvPage.ctx.close();

// =====================================================================================================
// C. MODO LIBRE (guiado apagado): todo manual, como antes
// =====================================================================================================
host = await nuevaPartida({ rondas: 1, entre: 'auto', guiado: false, registro: false, cara: 'no' });
await esperaTxt(host, '#ronda', 'Ronda 1');
await espera(6500);
ok('C1 sin juego guiado no hay panel de turno, ni reloj, ni strike por tiempo', await host.locator('#turno').isHidden() && await strikes(host) === 0 && await tvPage.locator('#reloj').isHidden() && await tvPage.locator('#turno-pub').isHidden());
await host.click('#tablero li:nth-child(1)');
await espera(300);
ok('C1 tocar una respuesta solo la revela (sin turnos)', Number(await txt(host, '#banco')) > 0 && await host.locator('#turno').isHidden() && await tvPage.locator('#turno-pub').isHidden());
ok('C1 la barra de la TV usa el texto de siempre', !(await txt(tvPage, '#que-sigue')).includes('Turno de'), await txt(tvPage, '#que-sigue'));
await host.click('#btn-x');
ok('C1 el botón de strike suma un strike a mano', await strikes(host) === 1 && await host.locator('#turno').isHidden());
await host.click('#btn-timer'); await esperaVisible(tvPage, '#reloj');
ok('C1 el reloj manual se activa a mano', true);
await host.click('#btn-timer');
await host.click('#dar button:has-text("Dar a Familia 1")');
await espera(3500);
ok('C2 al repartir a mano no hay resumen ni cuenta regresiva y la ronda no avanza sola (entreSeg 2 s)', await host.locator('#cierre').isHidden() && await tvPage.locator('#cierre-pub').isHidden() && (await txt(host, '#ronda')).includes('Ronda 1') && await host.locator('#btn-sig:not([disabled])').count() === 1 && await host.locator('#btn-sig.pulso').count() === 0);
await host.ctx.close(); await tvPage.ctx.close();

// =====================================================================================================
// D. Tiempo agotado sin strike (tiempoCuentaStrike apagado): solo avisa y el reloj vuelve a empezar
// =====================================================================================================
host = await nuevaPartida({ rondas: 1, entre: 'manual', registro: false, cara: 'no', preparar: async h => { await h.uncheck('input[name=tiempoCuentaStrike]'); } });
await esperaTxt(tvPage, '#aviso .aviso-txt', 'TIEMPO', 12000);
ok('D1 con "tiempo agotado no cuenta strike" la TV avisa "¡TIEMPO!" sin tachas y no hay strike', await strikes(host) === 0 && (await txt(tvPage, '#aviso .aviso-x')) === '');
await esperaVisible(host, '#turno-reloj'); await esperaVisible(tvPage, '#reloj');
ok('D1 y el reloj del turno vuelve a correr', /^[0-5]$/.test(await txt(host, '#turno-reloj')), await txt(host, '#turno-reloj'));
await host.ctx.close(); await tvPage.ctx.close();

ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 500));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
