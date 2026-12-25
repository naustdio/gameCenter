// Preguntas de 100 Mexicanos: validación y cola (la cola genérica está en shared/cola.js).
import { barajar, ColaPreguntas as ColaGenerica } from '../../../shared/cola.js';

export function validarPregunta(q) {
  const errores = [];
  if (!q || typeof q.titulo !== 'string' || !q.titulo.trim()) errores.push('Falta el título');
  const rs = q && q.respuestas;
  if (!Array.isArray(rs) || rs.length !== 5) errores.push('Debe tener exactamente 5 respuestas');
  else {
    rs.forEach((r, i) => {
      if (!r || typeof r.texto !== 'string' || !r.texto.trim()) errores.push(`Respuesta ${i + 1} vacía`);
      if (!r || !Number.isFinite(r.puntos) || r.puntos <= 0) errores.push(`Puntos inválidos en respuesta ${i + 1}`);
    });
    for (let i = 1; i < rs.length; i++) {
      if (rs[i] && rs[i - 1] && rs[i].puntos > rs[i - 1].puntos) { errores.push('Los puntos deben ir de mayor a menor'); break; }
    }
  }
  return errores;
}

export { barajar };

// La cola es la genérica (shared/cola.js) con la clave 'titulo' y la validación de preguntas de 100 Mexicanos.
export class ColaPreguntas extends ColaGenerica {
  constructor(pool, opts = {}) { super(pool, { campoClave: 'titulo', validar: validarPregunta, ...opts }); }
}
