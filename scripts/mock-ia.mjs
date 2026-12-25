// Proveedor de IA FALSO para pruebas locales (no gasta llaves). Habla formato OpenAI (/v1/chat/completions) y Anthropic (/v1/messages).
// Uso: [REQUIRE_SESSION=1] node scripts/mock-ia.mjs [puerto]   — llave esperada: sk-test-123
import http from 'node:http';
const PUERTO = Number(process.argv[2] ?? 55999);
const LLAVE = 'sk-test-123';
const q = (titulo, pts) => ({ titulo, tematica: 'comida', confianza: 'alta', nota: 'mock', fuentes: [],
  respuestas: pts.map((p, i) => ({ texto: ['Tamales', 'Tacos', 'Pozole', 'Elote', 'Mole'][i], puntos: p })) });

function respuesta(system, user) {
  if (system.includes('VERIFICADOR')) return JSON.stringify({ descartar: [{ indice: 1, motivo: 'ambigua (mock)' }] });
  if (system.includes('OK.')) return 'OK';
  const t = Date.now();
  if (system.includes('Caras y Gestos')) return '```json\n' + JSON.stringify({ palabras: [
    { texto: `Asombrado ${t}`, categoria: 'caras-y-emociones', dificultad: 'facil', tipo: 'cara', emoji: '😲', confianza: 'baja', nota: 'mock', fuentes: [] },
    { texto: `Pulpo bailarín ${t}`, categoria: 'animales', dificultad: 'media', tipo: 'general', emoji: null, confianza: 'baja', nota: 'mock', fuentes: [] },
    { texto: `Palabra sin categoría ${t}`, categoria: 'inventada', dificultad: 'facil', tipo: 'general', emoji: null, confianza: 'baja', nota: 'mock', fuentes: [] },
  ] }) + '\n```';
  return '```json\n' + JSON.stringify({ preguntas: [
    q(`Nombra algo que se come en Navidad (${t}-a)`, [40, 25, 15, 10, 5]),
    q(`Nombra algo que se come en una fiesta (${t}-b)`, [38, 24, 16, 12, 6]),
    q(`Pregunta con puntos mal sumados (${t}-c)`, [60, 40, 30, 20, 10]),
  ] }) + '\n```';
}

http.createServer((req, res) => {
  let cuerpo = '';
  req.on('data', d => { cuerpo += d; });
  req.on('end', () => {
    const anthropic = req.url.endsWith('/messages');
    const llave = anthropic ? req.headers['x-api-key'] : (req.headers.authorization ?? '').replace('Bearer ', '');
    if (llave !== LLAVE) { res.writeHead(401); return res.end('{"error":"llave inválida"}'); }
    // REQUIRE_SESSION=1 imita a OpenCode Go: exige x-opencode-session y un User-Agent propio.
    if (process.env.REQUIRE_SESSION && !anthropic && (!req.headers['x-opencode-session'] || /undici|node|deno/i.test(req.headers['user-agent'] ?? ''))) {
      console.log('rechazada; cabeceras:', JSON.stringify({ s: req.headers['x-opencode-session'], ua: req.headers['user-agent'] }));
      res.writeHead(400); return res.end('{"type":"error","error":{"type":"MissingSessionID","message":"Request is missing x-opencode-session"}}');
    }
    const b = JSON.parse(cuerpo || '{}');
    const system = anthropic ? b.system : b.messages.find(m => m.role === 'system')?.content ?? '';
    const user = b.messages.find(m => m.role === 'user')?.content ?? '';
    const texto = respuesta(system, user);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(anthropic ? { content: [{ type: 'text', text: texto }] } : { choices: [{ message: { content: texto } }] }));
  });
}).listen(PUERTO, '0.0.0.0', () => console.log('mock-ia en', PUERTO));
