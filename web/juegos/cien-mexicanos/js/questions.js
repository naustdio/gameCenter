// Cola de preguntas: baraja sin repetir y persiste lo ya jugado.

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

export function barajar(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class ColaPreguntas {
  /**
   * @param {object[]} pool preguntas iniciales
   * @param {{get(k):string|null,set(k,v):void}|null} storage donde se guardan los títulos ya jugados
   * @param {() => Promise<object[]>|null} rellenar se llama cuando se agota el pool (p. ej. IA)
   */
  constructor(pool, { storage = null, clave = 'jugadas', rellenar = null, rnd = Math.random } = {}) {
    this.pool = [];
    this.rnd = rnd;
    this.storage = storage;
    this.clave = clave;
    this.rellenar = rellenar;
    this.jugadas = new Set(this._leer());
    this.agregar(pool);
  }

  _leer() {
    try { return JSON.parse(this.storage?.get(this.clave) || '[]'); } catch { return []; }
  }
  _guardar() { this.storage?.set(this.clave, JSON.stringify([...this.jugadas])); }

  agregar(qs) {
    const existentes = new Set(this.pool.map(q => q.titulo));
    for (const q of qs) if (!existentes.has(q.titulo) && validarPregunta(q).length === 0) { this.pool.push(q); existentes.add(q.titulo); }
  }

  pendientes() { return this.pool.filter(q => !this.jugadas.has(q.titulo)); }

  async siguiente() {
    let libres = this.pendientes();
    if (!libres.length && this.rellenar) {
      try { this.agregar(await this.rellenar()); } catch { /* sin red: se reutiliza el banco */ }
      libres = this.pendientes();
    }
    if (!libres.length) {            // ciclo completo: reinicia sin repetir la última
      const ultima = this.ultima;
      this.jugadas.clear();
      libres = this.pool.filter(q => q.titulo !== ultima?.titulo);
      if (!libres.length) libres = [...this.pool];
    }
    if (!libres.length) return null;
    const q = libres[Math.floor(this.rnd() * libres.length)];
    this.jugadas.add(q.titulo);
    this.ultima = q;
    this._guardar();
    return q;
  }
}
