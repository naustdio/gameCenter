// Ajustes de la partida (se guardan en el navegador del anfitrión).
import { store } from '../../../shared/almacen.js';
import { limpiarMiembros, limpiarCapitan, limpiarModalidades, limpiarModalidad, NIVELES, COLORES } from './engine.js';

const CLAVE = 'cg_config';

export const TEMAS = { azul: 'Azul clásico', rojo: 'Rojo', verde: 'Verde', noche: 'Noche' };

export const DEFAULTS = {
  equipos: [{ nombre: 'Equipo 1' }, { nombre: 'Equipo 2' }],
  // reglas
  segundos: 60, rondas: 3, bonoSeg: 10, penalizaSalto: false, entreTurnos: 'auto', entreSeg: 5, modoGuiado: true,
  // variantes (E3)
  modo: 'tiempo', finPor: 'rondas', meta: 20, rebote: false, reboteSeg: 10, modalidades: ['gestos'], modalidad: 'azar',
  // palabras
  categorias: [], niveles: [...NIVELES],
  // sonido y apariencia
  pantalla: 'local', volumen: 80, silencio: false, tema: 'azul', fuente: 100,
};

const num = (v, min, max, def) => {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), min), max) : def;
};

export function normalizar(c = {}) {
  const d = DEFAULTS;
  const equipos = (Array.isArray(c.equipos) ? c.equipos : d.equipos).slice(0, 2).map((e, i) => {
    const miembros = limpiarMiembros(e?.miembros);
    return { nombre: String(e?.nombre || `Equipo ${i + 1}`).slice(0, 20), color: e?.color || COLORES[i], miembros, capitan: limpiarCapitan(e?.capitan, miembros.length) };
  });
  while (equipos.length < 2) equipos.push({ nombre: `Equipo ${equipos.length + 1}`, color: COLORES[equipos.length], miembros: [], capitan: 0 });
  const niveles = Array.isArray(c.niveles) ? NIVELES.filter(n => c.niveles.includes(n)) : [];
  const modalidades = limpiarModalidades(c.modalidades);
  return {
    equipos,
    segundos: num(c.segundos, 5, 180, d.segundos), rondas: num(c.rondas, 1, 10, d.rondas), bonoSeg: num(c.bonoSeg, 0, 60, d.bonoSeg),
    penalizaSalto: !!c.penalizaSalto, entreTurnos: c.entreTurnos === 'manual' ? 'manual' : 'auto', entreSeg: num(c.entreSeg, 0, 30, d.entreSeg), modoGuiado: c.modoGuiado !== false,
    modo: c.modo === 'palabra' ? 'palabra' : 'tiempo', finPor: c.finPor === 'puntos' ? 'puntos' : 'rondas', meta: num(c.meta, 5, 200, d.meta),
    rebote: !!c.rebote, reboteSeg: num(c.reboteSeg, 3, 30, d.reboteSeg), modalidades, modalidad: limpiarModalidad(c.modalidad, modalidades),
    categorias: Array.isArray(c.categorias) ? c.categorias.map(String).filter(Boolean) : [],
    niveles: niveles.length ? niveles : [...NIVELES],
    pantalla: c.pantalla === 'linea' ? 'linea' : 'local',
    volumen: num(c.volumen, 0, 100, d.volumen), silencio: !!c.silencio,
    tema: c.tema in TEMAS ? c.tema : d.tema, fuente: num(c.fuente, 80, 160, d.fuente),
  };
}

export function cargarConfig() {
  try { return normalizar(JSON.parse(store.get(CLAVE) || '{}')); } catch { return normalizar(); }
}
export function guardarConfig(c) { store.set(CLAVE, JSON.stringify(c)); }
