// Uso: node registro-flujo.mjs <URL del juego> <carpeta de capturas>
// Entrega 2: registro de integrantes (anfitrión y celulares), capitanes en la TV, barra de pasos y cara a cara guiado con reloj.
// Anfitrión + TV + 2 celulares, cada uno en un contexto aislado (todo viaja por Supabase Realtime). Usa la configuración por defecto
// (registro activado) y solo baja los segundos del cara a cara a 2 para que la prueba sea rápida.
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
const cel1 = await nuevo({ ...devices['iPhone 13'] }, 'cel1');
const cel2 = await nuevo({ ...devices['Pixel 7'] }, 'cel2');
host.on('dialog', d => d.accept());
const txt = async (p, s) => (await p.textContent(s)).trim();
const textos = (p, s) => p.locator(s).allTextContents().then(a => a.map(t => t.trim()));
const esperaTxt = (p, s, t, ms = 15000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [s, t], { timeout: ms });
const sinDesborde = p => p.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth, pasos: document.querySelector('#pasos').scrollWidth, pasosAncho: document.querySelector('#pasos').clientWidth }));

// ---- 1. arranque con la configuración por defecto: el registro viene activado
await host.goto(`${BASE}/`);
await host.click('#menu [data-ir="config"]');
await host.waitForFunction(() => document.querySelector('#n-banco').textContent.includes('·'));
ok('por defecto: registro activado, cara a cara de 5 s y "pasan los siguientes"', await host.isChecked('input[name=registro]') && await host.inputValue('input[name=caraSeg]') === '5' && await host.inputValue('select[name=caraNulo]') === 'siguiente' && await host.inputValue('select[name=entreRondas]') === 'auto' && await host.inputValue('input[name=entreSeg]') === '5');
await host.fill('input[name=caraSeg]', '2');
await host.selectOption('select[name=pantalla]', 'linea');
await host.click('#form-config button[type=submit]');
await host.waitForSelector('#registro.activa');
ok('"Comenzar" lleva a la pantalla de registro (no a la partida)', await host.locator('#juego.activa').count() === 0);
await host.waitForSelector('#reg-codigo');
const codigo = await txt(host, '#reg-codigo');
ok('la sala en línea muestra código y enlace de registro para celulares', /^[A-Z0-9]{6}$/.test(codigo) && (await txt(host, '#reg-url-cel')).includes(`zumbador.html?sala=${codigo}`), codigo);
ok('la barra de pasos marca "Registro" y dice qué sigue', await txt(host, '#pasos .paso.actual') === 'Registro' && (await txt(host, '#que-sigue')).includes('Registren'), await txt(host, '#que-sigue'));
ok('hay un cuadro por familia con campo para agregar y botón "Empezar partida"', await host.locator('.reg-fam').count() === 2 && await host.locator('#btn-empezar').count() === 1);

// ---- 2. la TV se conecta durante el registro
await tv.goto(`${BASE}/publico.html?sala=${codigo}`);
await tv.waitForSelector('#espera.activa #roster:not([hidden])', { timeout: 15000 });
ok('la TV muestra las familias mientras se registran', (await textos(tv, '#roster .roster-fam h3')).join('|') === 'Familia 1|Familia 2');
ok('la TV marca el paso "Registro"', await txt(tv, '#pasos .paso.actual') === 'Registro' && (await txt(tv, '#que-sigue')).includes('Registren'));

// ---- 3. el anfitrión registra a Ana (F1) y a Luis (F2)
const agregar = async (fam, nombre) => { const i = fam.locator('.reg-add input'); await i.fill(nombre); await i.press('Enter'); };
await agregar(host.locator('.reg-fam[data-fam="0"]'), 'Ana');
await agregar(host.locator('.reg-fam[data-fam="1"]'), 'Luis');
await host.locator('.reg-fam[data-fam="0"] .reg-fam-nombre').fill('Los Pérez'); await host.locator('.reg-fam[data-fam="0"] .reg-fam-nombre').press('Enter'); await host.locator('.reg-fam[data-fam="1"] .reg-fam-nombre').click();
ok('el anfitrión cambia el nombre de la familia en el registro y la TV lo muestra', await host.locator('.reg-fam[data-fam="0"] .reg-fam-nombre').inputValue() === 'Los Pérez' && await tv.waitForFunction(() => document.body.textContent.includes('Los Pérez'), null, { timeout: 8000 }).then(() => true, () => false));
await host.locator('.reg-fam[data-fam="0"] .reg-fam-nombre').fill('Familia 1'); await host.locator('.reg-fam[data-fam="0"] .reg-fam-nombre').press('Enter');   // se devuelve el nombre para el resto de la prueba
ok('el anfitrión agrega integrantes (el primero queda de capitán)', (await host.locator('.reg-fam[data-fam="0"] .reg-fila.capitan input').inputValue()) === 'Ana' && await host.locator('.reg-fam[data-fam="1"] .reg-fila').count() === 1);
await agregar(host.locator('.reg-fam[data-fam="0"]'), 'ana');
ok('un nombre repetido en la misma familia se rechaza con aviso', (await txt(host, '#reg-aviso')).includes('ya está registrado') && await host.locator('.reg-fam[data-fam="0"] .reg-fila').count() === 1, await txt(host, '#reg-aviso'));
await host.screenshot({ path: `${OUT}/reg-01-host-registro.png` });

// ---- 4. celulares: enlace con familia (celular 1) y elegir familia (celular 2)
await cel1.goto(`${BASE}/zumbador.html?sala=${codigo}&equipo=1`);
await cel1.waitForSelector('#registro.activa');
ok('el celular pide el nombre (con etiqueta visible, límite de 24 y enlace "Entrar sin nombre")',
  (await txt(cel1, 'label[for=rnombre]')).includes('Tu nombre') && await cel1.getAttribute('#rnombre', 'maxlength') === '24' && (await txt(cel1, '#zsin')) === 'Entrar sin nombre' && (await txt(cel1, '#reg-boton')) === 'Registrarme');
await cel1.screenshot({ path: `${OUT}/reg-02-cel-nombre.png` });
await cel1.fill('#rnombre', 'Beto'); await cel1.tap('#reg-boton');
await cel1.waitForSelector('#zumbador.activa', { timeout: 15000 });
ok('el celular muestra "Registrado: Beto" al verse en la lista y pasa al zumbador', (await txt(cel1, '#zquien')).includes('Registrado: Beto'), await txt(cel1, '#zquien'));
await cel1.screenshot({ path: `${OUT}/reg-03-cel-registrado.png` });

await cel2.goto(`${BASE}/zumbador.html`);
await cel2.waitForSelector('#codigo.activa');
await cel2.fill('input[name=sala]', codigo); await cel2.click('#form-codigo button');
await cel2.waitForSelector('#familia.activa');
await cel2.click('#familia [data-eq="2"]');
await cel2.waitForSelector('#registro.activa');
ok('tras elegir familia el celular también pide el nombre', true);
await cel2.fill('#rnombre', 'Carla'); await cel2.tap('#reg-boton');
await cel2.waitForSelector('#zumbador.activa', { timeout: 15000 });
ok('celular 2 registrado: se queda guardado el nombre en la pestaña', (await txt(cel2, '#zquien')).includes('Registrado: Carla') && await cel2.evaluate(() => sessionStorage.length) >= 1);
await cel2.reload();
await cel2.waitForSelector('#zumbador.activa');
ok('al recargar el celular va directo al zumbador (ya tiene nombre)', (await cel2.locator('#registro.activa').count()) === 0);

// el anfitrión y la TV ven los registros de los celulares en vivo
await host.waitForFunction(() => document.querySelectorAll('.reg-fam .reg-fila').length === 4, null, { timeout: 15000 });
ok('el anfitrión ve en vivo a Beto y Carla (sin duplicados tras recargar)', (await host.locator('.reg-fam[data-fam="0"] .reg-nombre').evaluateAll(a => a.map(i => i.value))).join() === 'Ana,Beto' && (await host.locator('.reg-fam[data-fam="1"] .reg-nombre').evaluateAll(a => a.map(i => i.value))).join() === 'Luis,Carla');
await tv.waitForFunction(() => document.querySelectorAll('#roster .roster-lista li').length === 4, null, { timeout: 15000 });
ok('la TV muestra a todos con el capitán de cada familia marcado con estrella', (await textos(tv, '#roster .roster-lista .cap')).join('|') === 'Ana|Luis' && await tv.locator('#roster .roster-lista .cap svg').count() === 2);

// ---- 5. capitán: el anfitrión cambia el de la familia 2 a Carla
await host.click('.reg-fam[data-fam="1"] .reg-fila:nth-child(2) .reg-cap');
await tv.waitForFunction(() => document.querySelector('#roster .roster-fam:nth-child(2) .cap')?.textContent.includes('Carla'), null, { timeout: 15000 });
ok('cambiar la estrella cambia al capitán en la TV (Carla pasa al primer lugar)', (await textos(tv, '#roster .roster-lista .cap')).join('|') === 'Ana|Carla' && (await textos(tv, '#roster .roster-fam:nth-child(2) li'))[0] === 'Carla');
await cel2.waitForFunction(() => document.querySelector('#zquien').textContent.includes('Eres el capitán'), null, { timeout: 15000 });
ok('el celular de Carla sabe que es la capitana', true, await txt(cel2, '#zquien'));
await host.screenshot({ path: `${OUT}/reg-04-host-registro-completo.png` });
await tv.screenshot({ path: `${OUT}/reg-05-tv-registro.png` });

// ---- 6. barra de pasos: cabe en 390 px y en la TV de 720p
for (const [nombre, p] of [['anfitrión', host], ['TV', tv]]) {
  const vp = p.viewportSize();
  await p.setViewportSize({ width: 390, height: 844 });
  await new Promise(r => setTimeout(r, 400));
  const d = await sinDesborde(p), conTexto = await p.locator('#pasos .paso-txt').evaluateAll(a => a.filter(e => e.offsetWidth > 0).map(e => e.textContent));
  ok(`${nombre} a 390 px: la barra no se desborda y solo el paso actual muestra texto`, d.doc <= d.vw + 1 && d.pasos <= d.pasosAncho + 1 && conTexto.join() === 'Registro', JSON.stringify({ ...d, conTexto }));
  await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/reg-06-${nombre === 'TV' ? 'tv' : 'host'}-390-registro.png` });
  await p.setViewportSize(vp);
}
const altoTv = await tv.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight }));
ok('la TV de 1280×720 con la barra y el registro cabe sin desplazarse', altoTv.doc <= altoTv.ven + 1, JSON.stringify(altoTv));

// ---- 7. empezar la partida: el registro se cierra y queda solo para verse
await host.click('#btn-empezar');
await host.waitForSelector('#cara:not([hidden])', { timeout: 15000 });
ok('"Empezar partida" arranca la primera ronda con el cara a cara', await host.locator('#juego.activa').count() === 1);
ok('el anfitrión ve a los dos que están en el podio por nombre (capitanes)', (await txt(host, '#cara-estado')).includes('Ana (Familia 1) contra Carla (Familia 2)'), await txt(host, '#cara-estado'));
await tv.waitForSelector('#cara-pub:not([hidden])');
ok('la TV muestra a los capitanes: "Ana" vs. "Carla", cada uno con su familia', (await textos(tv, '#cara-pub .cara-eq .cj')).join('|') === 'Ana|Carla' && (await textos(tv, '#cara-pub .cara-eq .cf')).join('|') === 'Familia 1|Familia 2');
ok('la TV marca el paso "Cara a cara" y dice qué sigue', await txt(tv, '#pasos .paso.actual') === 'Cara a cara' && (await txt(tv, '#que-sigue')).includes('Esperando zumbido'), await txt(tv, '#que-sigue'));
ok('el anfitrión sigue viendo a las familias con sus integrantes (solo lectura)', await host.locator('#roster-juego:not([hidden])').count() === 1 && await host.locator('#roster-juego-lista input').count() === 0 && await host.locator('#roster-juego-lista .roster-lista li').count() === 4);
const alto2 = await tv.evaluate(() => ({ doc: document.documentElement.scrollHeight, ven: innerHeight }));
ok('con barra, banner del cara a cara y tablero la TV sigue cabiendo en 720p', alto2.doc <= alto2.ven + 1, JSON.stringify(alto2));
await tv.screenshot({ path: `${OUT}/reg-07-tv-cara-abierto.png` });

// el registro ya cerró: un celular nuevo no puede entrar a la lista
const cel3 = await nuevo({ ...devices['iPhone 13'] }, 'cel3');
await cel3.goto(`${BASE}/zumbador.html?sala=${codigo}&equipo=1`);
await cel3.waitForSelector('#registro.activa');
await cel3.fill('#rnombre', 'Tarde'); await cel3.tap('#reg-boton');
await cel3.waitForFunction(() => document.querySelector('#reg-msg').textContent.includes('ya cerró'), null, { timeout: 15000 });
await new Promise(r => setTimeout(r, 1500));
ok('registro cerrado: un celular que llega tarde no se agrega y se le avisa', (await textos(host, '#roster-juego-lista .roster-lista li')).every(t => t !== 'Tarde') && await cel3.locator('#zsin').count() === 1, await txt(cel3, '#reg-msg'));
await cel3.close();

// ---- 8. cara a cara guiado: zumba el celular de la familia 1, 2 s para Ana, luego 2 s para Carla
await cel1.waitForFunction(() => !document.querySelector('#gran').disabled, null, { timeout: 15000 });
ok('el celular de Beto sabe que quien está en el podio es Ana', (await txt(cel1, '#zquien')).includes('En el cara a cara: Ana'), await txt(cel1, '#zquien'));
await cel1.tap('#gran');
await esperaTxt(host, '#cara-estado', 'Responde Ana (Familia 1)');
ok('al zumbar responde el capitán por nombre y arranca el reloj en el anfitrión', await host.locator('#cara-reloj:not([hidden])').count() === 1);
await tv.waitForSelector('#reloj:not([hidden])', { timeout: 10000 });
ok('la TV muestra el reloj del turno', /^[012]$/.test(await txt(tv, '#reloj')), await txt(tv, '#reloj'));
ok('la TV dice quién responde y la línea "qué sigue" incluye los segundos', (await textos(tv, '#cara-pub .cara-tag')).join('|').includes('Responde ahora') && /Responde Ana \(Familia 1\): le quedan \d s/.test(await txt(tv, '#que-sigue')), await txt(tv, '#que-sigue'));
await tv.screenshot({ path: `${OUT}/reg-08-tv-cara-reloj.png` });
await host.screenshot({ path: `${OUT}/reg-09-host-cara-reloj.png` });
await esperaTxt(host, '#cara-estado', 'Responde Carla (Familia 2)', 8000);
ok('al agotarse los 2 s de Ana pasa a la capitana de la otra familia (Carla)', true);
await tv.waitForFunction(() => [...document.querySelectorAll('#cara-pub .cara-col')].map(c => c.textContent).join('|').includes('Carla') && document.querySelectorAll('#cara-pub .cara-col')[1].querySelector('.cara-tag').textContent.includes('Responde ahora'), null, { timeout: 8000 });
ok('la TV anuncia el segundo turno y reinicia el reloj', await tv.locator('#reloj:not([hidden])').count() === 1);
await esperaTxt(host, '#cara-estado', 'Nadie acertó', 8000);
ok('si los dos capitanes se quedan sin tiempo nadie suma (nulo)', Number(await txt(host, '#banco')) === 0);
ok('en "nulo" el botón principal pasa a los siguientes integrantes', (await txt(host, '#cara-acc button')) === 'Pasan los siguientes integrantes', (await textos(host, '#cara-acc button')).join('|'));
await tv.waitForFunction(() => document.querySelector('#reloj').hidden, null, { timeout: 5000 });
ok('el reloj de la TV desaparece en el nulo', true);
ok('la TV avisa de los siguientes y la línea "qué sigue" nombra al próximo par', (await txt(tv, '#cara-pub .cara-msg')).includes('Pasan los siguientes') && (await txt(tv, '#que-sigue')).includes('Beto (Familia 1) y Luis (Familia 2)'), await txt(tv, '#que-sigue'));
await host.screenshot({ path: `${OUT}/reg-10-host-nulo.png` });
await host.click('#cara-acc button:has-text("Pasan los siguientes")');
await esperaTxt(host, '#cara-estado', 'Beto (Familia 1) contra Luis (Familia 2)');
await tv.waitForFunction(() => [...document.querySelectorAll('#cara-pub .cara-eq .cj')].map(e => e.textContent).join('|') === 'Beto|Luis', null, { timeout: 8000 });
ok('pasan los siguientes integrantes con la misma pregunta: Beto vs. Luis', true);

// segunda vuelta: ahora zumba el teclado (L = familia 2) y se agotan los dos turnos
await host.keyboard.press('l');
await esperaTxt(host, '#cara-estado', 'Responde Luis (Familia 2)');
await esperaTxt(host, '#cara-estado', 'Responde Beto (Familia 1)', 8000);
await esperaTxt(host, '#cara-estado', 'Nadie acertó', 8000);
ok('segundo nulo: ya pasaron todos y el botón lo dice', (await txt(host, '#cara-acc button')) === 'Ya pasaron todos: continuar', (await textos(host, '#cara-acc button')).join('|'));
await host.click('#cara-acc button:has-text("Ya pasaron todos")');
await esperaTxt(host, '#cara-estado', 'ya pasaron todos');
ok('agotado: dar el control a cada familia o reiniciar el cara a cara', (await textos(host, '#cara-acc button')).join('|') === 'Dar el control a Familia 1|Dar el control a Familia 2|Reiniciar cara a cara', (await textos(host, '#cara-acc button')).join('|'));
await tv.waitForFunction(() => document.querySelector('#cara-pub .cara-msg').textContent.includes('Ya pasaron todos'), null, { timeout: 8000 });
ok('la TV avisa que el anfitrión decide', true, await txt(tv, '#que-sigue'));
await host.screenshot({ path: `${OUT}/reg-11-host-agotado.png` });
await tv.screenshot({ path: `${OUT}/reg-12-tv-agotado.png` });
await host.click('#cara-acc button:has-text("Reiniciar cara a cara")');
await esperaTxt(host, '#cara-estado', 'Ana (Familia 1) contra Carla (Familia 2)');
ok('"Reiniciar cara a cara" vuelve a empezar con los capitanes', true);

// ---- 9. con una respuesta el reloj se detiene y el flujo sigue
await host.keyboard.press('a');
await esperaTxt(host, '#cara-estado', 'Responde Ana (Familia 1)');
await host.click('#tablero li:nth-child(1)');
await esperaTxt(host, '#cara-estado', 'gana el control');
ok('al responder la #1 el reloj del anfitrión se detiene', await host.locator('#cara-reloj[hidden]').count() === 1);
await tv.waitForFunction(() => document.querySelector('#reloj').hidden, null, { timeout: 5000 });
ok('y desaparece de la TV', true);
await new Promise(r => setTimeout(r, 2500));
ok('pasados los segundos no ocurre nada (sin relojes sueltos): sigue en "decide"', (await txt(host, '#cara-estado')).includes('gana el control'));
await host.click('#cara-acc button:has-text("Jugar")');
await host.waitForSelector('#cara', { state: 'hidden' });
ok('"Jugar" cierra el cara a cara y la barra pasa a "Juego"', await txt(host, '#pasos .paso.actual') === 'Juego' && await txt(tv, '#pasos .paso.actual') === 'Juego');

// ---- 10. el registro quedó guardado para la próxima partida
const guardado = await host.evaluate(() => JSON.parse(localStorage.getItem('mx_config')).equipos.map(e => ({ m: e.miembros.map(x => x.nombre), c: e.capitan })));
ok('los integrantes y el capitán quedan guardados en la configuración', JSON.stringify(guardado) === JSON.stringify([{ m: ['Ana', 'Beto'], c: 0 }, { m: ['Luis', 'Carla'], c: 1 }]), JSON.stringify(guardado));
ok('sin errores de consola/JS', errores.length === 0, errores.join(' || ').slice(0, 500));
await browser.close();
const f = res.filter(x => !x).length;
console.log(`\n${res.length - f}/${res.length} comprobaciones pasaron`); process.exit(f ? 1 : 0);
