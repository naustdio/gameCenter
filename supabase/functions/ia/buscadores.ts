export type Resultado = { titulo: string; url: string; texto: string };
export type TipoBuscador = 'tavily' | 'brave';

// Búsqueda web independiente del proveedor de IA: los resultados se le entregan al modelo como FUENTES.
export async function buscar(tipo: TipoBuscador, llave: string, consulta: string, max = 5): Promise<Resultado[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20_000);
  try {
    if (tipo === 'tavily') {
      const r = await fetch('https://api.tavily.com/search', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${llave}` },
        body: JSON.stringify({ query: consulta, max_results: max, search_depth: 'basic' }),
      });
      if (!r.ok) throw new Error(`Tavily respondió ${r.status}`);
      const d = await r.json();
      return (d.results ?? []).map((x: any) => ({ titulo: String(x.title ?? ''), url: String(x.url ?? ''), texto: String(x.content ?? '') }));
    }
    const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(consulta)}&count=${max}`, {
      signal: ctl.signal, headers: { Accept: 'application/json', 'X-Subscription-Token': llave },
    });
    if (!r.ok) throw new Error(`Brave respondió ${r.status}`);
    const d = await r.json();
    return (d.web?.results ?? []).map((x: any) => ({ titulo: String(x.title ?? ''), url: String(x.url ?? ''), texto: String(x.description ?? '') }));
  } finally { clearTimeout(t); }
}
