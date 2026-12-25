// Cola de elementos (preguntas, palabras...): baraja sin repetir y persiste lo ya jugado.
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
   * @param {object[]} pool elementos iniciales
   * @param {{get(k):string|null,set(k,v):void}|null} storage donde se guardan las claves ya jugadas
   * @param {() => Promise<object[]>|null} rellenar se llama cuando se agota el pool (p. ej. IA)
   * @param {string} campoClave campo que identifica a cada elemento (por defecto 'titulo')
   * @param {(q:object) => string[]} validar lista de errores; vacía = válido (por defecto todo es válido)
   */
  constructor(pool, { storage = null, clave = 'jugadas', rellenar = null, rnd = Math.random, campoClave = 'titulo', validar = () => [] } = {}) {
    this.pool = [];
    this.rnd = rnd;
    this.storage = storage;
    this.clave = clave;
    this.rellenar = rellenar;
    this.campoClave = campoClave;
    this.validar = validar;
    this.jugadas = new Set(this._leer());
    this.agregar(pool);
  }

  _leer() {
    try { return JSON.parse(this.storage?.get(this.clave) || '[]'); } catch { return []; }
  }
  _guardar() { this.storage?.set(this.clave, JSON.stringify([...this.jugadas])); }

  agregar(qs) {
    const k = this.campoClave;
    const existentes = new Set(this.pool.map(q => q[k]));
    for (const q of qs) if (!existentes.has(q[k]) && this.validar(q).length === 0) { this.pool.push(q); existentes.add(q[k]); }
  }

  pendientes() { return this.pool.filter(q => !this.jugadas.has(q[this.campoClave])); }

  async siguiente() {
    const k = this.campoClave;
    let libres = this.pendientes();
    if (!libres.length && this.rellenar) {
      try { this.agregar(await this.rellenar()); } catch { /* sin red: se reutiliza el banco */ }
      libres = this.pendientes();
    }
    if (!libres.length) {            // ciclo completo: reinicia sin repetir la última
      const ultima = this.ultima;
      this.jugadas.clear();
      libres = this.pool.filter(q => q[k] !== ultima?.[k]);
      if (!libres.length) libres = [...this.pool];
    }
    if (!libres.length) return null;
    const q = libres[Math.floor(this.rnd() * libres.length)];
    this.jugadas.add(q[k]);
    this.ultima = q;
    this._guardar();
    return q;
  }
}
