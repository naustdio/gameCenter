// Confetti mínimo sobre un canvas, sin dependencias.
export function confetti(canvas, ms = 4000) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width = innerWidth, H = canvas.height = innerHeight;
  const colores = ['#f4c430', '#e63946', '#2a9d8f', '#457b9d', '#ff9ff3', '#90be6d'];
  const ps = Array.from({ length: 160 }, () => ({
    x: Math.random() * W, y: -Math.random() * H, r: 4 + Math.random() * 6,
    vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3, c: colores[Math.floor(Math.random() * colores.length)], a: Math.random() * 6,
  }));
  const fin = performance.now() + ms;
  (function paso(t) {
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.y += p.vy; p.x += p.vx + Math.sin((p.a += 0.05)); if (p.y > H) p.y = -10;
      ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.r, p.r * 1.6);
    }
    if (t < fin) requestAnimationFrame(paso); else ctx.clearRect(0, 0, W, H);
  })(performance.now());
}
