import { recortar } from './util.ts';

export type Proveedor = { tipo: 'openai_compat' | 'anthropic'; base_url: string; modelo: string };

async function leer(r: Response) {
  const texto = await r.text();
  if (!r.ok) throw new Error(`El proveedor respondió ${r.status}: ${recortar(texto)}`);
  try { return JSON.parse(texto); } catch { throw new Error('El proveedor devolvió una respuesta no válida'); }
}

// Una sola interfaz para cualquier proveedor: OpenAI, DeepSeek, OpenRouter, OpenCode Go... (openai_compat) o Anthropic.
// Cabeceras que algunos proveedores piden o agradecen (OpenCode Go exige x-opencode-session; el resto las ignora):
// - x-opencode-session: identificador ESTABLE por conversación (se reutiliza entre la generación y su verificación).
// - User-Agent propio, no el genérico de la librería HTTP.
const AGENTE = 'game-center/1.0';

export async function llamar(p: Proveedor, llave: string, system: string, user: string, timeoutMs = 90_000, sesion: string = crypto.randomUUID()): Promise<string> {
  const base = p.base_url.replace(/\/+$/, '');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    if (p.tipo === 'anthropic') {
      const d = await leer(await fetch(`${base}/messages`, {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': llave, 'anthropic-version': '2023-06-01', 'user-agent': AGENTE },
        body: JSON.stringify({ model: p.modelo, max_tokens: 4000, system, messages: [{ role: 'user', content: user }] }),
      }));
      return (d.content ?? []).map((b: { text?: string }) => b.text ?? '').join('');
    }
    const d = await leer(await fetch(`${base}/chat/completions`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${llave}`, 'x-opencode-session': sesion, 'user-agent': AGENTE },
      body: JSON.stringify({ model: p.modelo, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    }));
    return d.choices?.[0]?.message?.content ?? '';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('El proveedor tardó demasiado en responder');
    throw e;
  } finally { clearTimeout(t); }
}
