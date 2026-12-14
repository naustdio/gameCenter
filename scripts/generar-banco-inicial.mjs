// Genera la migración con el banco inicial a partir de data/cien_mexicanos/preguntas.json.
// Uso: node scripts/generar-banco-inicial.mjs supabase/migrations/<ts>_cien_mexicanos_banco_inicial.sql
import fs from 'node:fs';

const MAPA = { alimentos: 'comida', comida: 'comida', 'alimentación': 'comida', animales: 'animales', cuerpo: 'cuerpo-salud',
  cultura: 'cultura-general', deporte: 'deportes', entretenimiento: 'cine-tv', 'música': 'musica', historia: 'historia',
  hogar: 'hogar', infraestructura: 'vida-cotidiana', naturaleza: 'naturaleza', preferencias: 'vida-cotidiana',
  'estilo de vida': 'vida-cotidiana', relaciones: 'familia', transporte: 'transporte', turismo: 'turismo',
  'tecnología': 'tecnologia', 'economía': 'economia' };
const REGLAS = [
  [/f[uú]tbol|mundial de f/i, 'futbol'], [/deporte|ol[ií]mpic|tenis|b[eé]isbol|baloncesto/i, 'deportes'],
  [/comida|bebida|platillo|fruta|verdura|alimento|caf[eé]|pescado|queso/i, 'comida'],
  [/m[uú]sica|canci[oó]n|cantante|instrumento/i, 'musica'], [/pel[ií]cula|serie|actor|cine/i, 'cine-tv'],
  [/animal|mam[ií]fero|ave\b/i, 'animales'], [/pa[ií]s|ciudad|continente|oc[eé]ano|r[ií]o|monta[nñ]a|capital/i, 'geografia'],
  [/tecnolog|internet|red social|computadora|celular|software/i, 'tecnologia'], [/moneda|econom[ií]a|banco|dinero/i, 'economia'],
  [/energ[ií]a|planeta|elemento|metal|clima|[aá]rbol|naturaleza/i, 'naturaleza'], [/pareja|familia|amigo|relaci[oó]n/i, 'familia'],
  [/historia|invento|inventor|guerra|revoluci[oó]n|presidente/i, 'historia'],
];
const tematica = q => MAPA[q.categoria] ?? REGLAS.find(([re]) => re.test(q.titulo))?.[1] ?? 'cultura-general';

const [salida] = process.argv.slice(2);
const preguntas = JSON.parse(fs.readFileSync(new URL('../data/cien_mexicanos/preguntas.json', import.meta.url), 'utf8'))
  .map(q => ({ titulo: q.titulo, tematica: tematica(q), respuestas: q.respuestas }));
const json = JSON.stringify(preguntas).replaceAll('$json$', '');
const sql = `-- Banco inicial (generado por scripts/generar-banco-inicial.mjs). Se importa como aprobado, origen 'migracion'.
do $$
declare
  q jsonb;
  r jsonb;
  pid uuid;
  i smallint;
begin
  for q in select * from jsonb_array_elements($json$${json}$json$::jsonb) loop
    insert into cien_mexicanos.preguntas (titulo, estado, origen, aprobada_at)
    values (q->>'titulo', 'aprobada', 'migracion', now())
    on conflict (lower(btrim(titulo))) do nothing
    returning id into pid;
    continue when pid is null;
    i := 0;
    for r in select * from jsonb_array_elements(q->'respuestas') loop
      i := i + 1;
      insert into cien_mexicanos.respuestas (pregunta_id, orden, texto, puntos) values (pid, i, r->>'texto', (r->>'puntos')::int);
    end loop;
    insert into cien_mexicanos.pregunta_tematica (pregunta_id, tematica_id)
      select pid, t.id from cien_mexicanos.tematicas t where t.slug = q->>'tematica';
    pid := null;
  end loop;
end $$;
`;
fs.writeFileSync(salida, sql);
const cuenta = {}; preguntas.forEach(p => { cuenta[p.tematica] = (cuenta[p.tematica] || 0) + 1; });
console.log(preguntas.length, 'preguntas', JSON.stringify(cuenta));
