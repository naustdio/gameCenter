// Almacén local (localStorage) que nunca lanza: en modo privado o sin permiso simplemente no guarda.
export const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } },
};
