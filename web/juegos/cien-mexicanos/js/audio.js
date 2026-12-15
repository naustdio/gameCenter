const mk = src => { const a = new Audio(src); a.preload = 'auto'; return a; };
const sonidos = {
  correcto: mk('mp3/correcto.mp3'),
  incorrecto: mk('mp3/incorrecto.mp3'),
  ganador: mk('mp3/ganador.mp3'),
  inicio: mk('mp3/Inicio.wav'),
  timer: mk('mp3/Timer.mp3'),
};
const factor = { incorrecto: 0.5 };   // el original ya lo bajaba a mano
let volumen = 1, silencio = false;

export function configurarAudio({ volumen: v = 100, silencio: m = false } = {}) {
  volumen = Math.min(Math.max(v, 0), 100) / 100;
  silencio = m;
  for (const [n, a] of Object.entries(sonidos)) a.volume = volumen * (factor[n] ?? 1);
}
configurarAudio();

let ctx = null;
// Zumbador sintetizado: sin archivo de audio. El navegador exige un gesto del usuario antes de dejar sonar un AudioContext.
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
export function prepararAudio() { try { ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); ctx.resume?.(); } catch { /* sin audio */ } }

export function sonar(nombre) {
  if (nombre === 'zumbador') { if (!silencio) zumbidoSintetico(); return; }
  const a = sonidos[nombre];
  if (!a || silencio) return;
  a.currentTime = 0;
  a.play().catch(() => {});
}
export function detener(nombre) { const a = sonidos[nombre]; if (a) { a.pause(); a.currentTime = 0; } }
