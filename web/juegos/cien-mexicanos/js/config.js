import { store } from './sources.js';
import { limpiarMiembros, limpiarCapitan } from './engine.js';

const CLAVE = 'mx_config';

export const TEMAS = { azul: 'Azul clásico', rojo: 'Rojo', verde: 'Verde', noche: 'Noche' };

export const DEFAULTS = {
  equipos: [{ nombre: 'Familia 1' }, { nombre: 'Familia 2' }],
  // reglas
  strikes: 3, segundos: 20, robo: true, caraACara: 'cada', rondaFinal: 'si', finalSegJ1: 20, finalSegJ2: 25, finalMeta: 200, finalPremio: '', tiempoCuentaStrike: true, modo: 'rondas', rondas: 0, objetivo: 300, mult: 1, multFinal: 1,
  // registro y cara a cara guiado
  registro: true, caraSeg: 5, caraNulo: 'siguiente', entreRondas: 'auto', entreSeg: 5,
  // juego guiado (E3): false = modo libre, todo a mano
  modoGuiado: true,
  // preguntas
  banco: true, custom: false, categorias: [], verPregunta: true,
  // sonido y apariencia
  pantalla: 'local', volumen: 80, silencio: false, donde: 'auto', tema: 'azul', fuente: 100, avisoSeg: 2.5,
};

const dec = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def; };
const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : def; };

export function normalizar(c = {}) {
  const d = DEFAULTS;
  const equipos = (Array.isArray(c.equipos) ? c.equipos : d.equipos).slice(0, 4)
    .map((e, i) => {
      const miembros = limpiarMiembros(e?.miembros);
      return { nombre: String(e?.nombre || `Familia ${i + 1}`).slice(0, 20), color: e?.color, miembros, capitan: limpiarCapitan(e?.capitan, miembros.length) };
    });
  while (equipos.length < 2) equipos.push({ nombre: `Familia ${equipos.length + 1}`, miembros: [], capitan: 0 });
  const modo = c.modo === 'puntos' ? 'puntos' : 'rondas';
  return {
    equipos,
    registro: c.registro !== false, modoGuiado: c.modoGuiado !== false, caraSeg: num(c.caraSeg, 0, 30, d.caraSeg), entreSeg: num(c.entreSeg, 0, 30, d.entreSeg),
    caraNulo: c.caraNulo === 'repetir' ? 'repetir' : 'siguiente', entreRondas: c.entreRondas === 'manual' ? 'manual' : 'auto',
    rondaFinal: c.rondaFinal === 'no' ? 'no' : 'si',
    finalSegJ1: num(c.finalSegJ1, 5, 60, d.finalSegJ1), finalSegJ2: num(c.finalSegJ2, 5, 90, d.finalSegJ2),
    finalMeta: num(c.finalMeta, 50, 1000, d.finalMeta), finalPremio: String(c.finalPremio ?? '').trim().slice(0, 60),
    caraACara: ['cada', 'primera', 'no'].includes(c.caraACara) ? c.caraACara : 'cada',
    strikes: num(c.strikes, 1, 5, d.strikes), segundos: num(c.segundos, 5, 120, d.segundos), robo: c.robo !== false, tiempoCuentaStrike: c.tiempoCuentaStrike ?? d.tiempoCuentaStrike,
    modo, rondas: num(c.rondas, 0, 50, d.rondas), objetivo: num(c.objetivo, 50, 5000, d.objetivo),
    mult: num(c.mult, 1, 3, 1), multFinal: num(c.multFinal, 1, 3, 1),
    banco: c.banco !== false, custom: !!c.custom,
    categorias: Array.isArray(c.categorias) ? c.categorias.map(String) : [], verPregunta: c.verPregunta !== false,
    pantalla: c.pantalla === 'linea' ? 'linea' : 'local',
    volumen: num(c.volumen, 0, 100, d.volumen), silencio: !!c.silencio,
    donde: ['auto', 'anfitrion', 'publico', 'ambos'].includes(c.donde) ? c.donde : d.donde,
    tema: c.tema in TEMAS ? c.tema : d.tema, fuente: num(c.fuente, 80, 160, d.fuente), avisoSeg: dec(c.avisoSeg, 2, 5, d.avisoSeg),
  };
}

export function cargarConfig() {
  try { return normalizar(JSON.parse(store.get(CLAVE) || '{}')); } catch { return normalizar(); }
}
export function guardarConfig(c) { store.set(CLAVE, JSON.stringify(c)); }
