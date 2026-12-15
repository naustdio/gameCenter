// Audio de un juego: cada juego pasa su mapa de sonidos { nombre: ruta } (relativa a la página).
// 'zumbador' no lleva archivo: se sintetiza (el navegador exige un gesto del usuario antes de dejar sonar un AudioContext).
export function crearAudio({ sonidos: mapa = {}, factor = {} } = {}) {
  const mk = src => { const a = new Audio(src); a.preload = 'auto'; return a; };
  const sonidos = Object.fromEntries(Object.entries(mapa).map(([n, src]) => [n, mk(src)]));
  let volumen = 1, silencio = false, ctx = null;

  function configurarAudio({ volumen: v = 100, silencio: m = false } = {}) {
    volumen = Math.min(Math.max(v, 0), 100) / 100;
    silencio = m;
    for (const [n, a] of Object.entries(sonidos)) a.volume = volumen * (factor[n] ?? 1);
  }
  configurarAudio();

  function zumbidoSintetico() {
    try {
      ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      ctx.resume?.();
      const o = ctx.createOscillator(), amp = ctx.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(196, ctx.currentTime); o.frequency.linearRampToValueAtTime(147, ctx.currentTime + 0.4);
      amp.gain.setValueAtTime(0.3 * volumen, ctx.currentTime); amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      o.connect(amp).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5);
    } catch { /* sin audio */ }
  }
  function prepararAudio() { try { ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); ctx.resume?.(); } catch { /* sin audio */ } }

  function sonar(nombre) {
    if (nombre === 'zumbador') { if (!silencio) zumbidoSintetico(); return; }
    const a = sonidos[nombre];
    if (!a || silencio) return;
    a.currentTime = 0;
    a.play().catch(() => {});
  }
  function detener(nombre) { const a = sonidos[nombre]; if (a) { a.pause(); a.currentTime = 0; } }

  return { configurarAudio, sonar, detener, prepararAudio };
}
