import * as cien_mexicanos from './cien_mexicanos.ts';
import * as caras_y_gestos from './caras_y_gestos.ts';

// Contrato común de un módulo de juego. Un juego nuevo = un módulo que lo cumpla, registrado abajo.
// `any` en los elementos: cada juego define su propia forma (pregunta, palabra...) y `index.ts` solo la transporta.
export interface ModuloJuego {
  esquema: string;                                                        // esquema de Postgres donde se guardan los elementos
  maxN: number;                                                           // máximo de elementos por petición
  consultas(tematicas: string[], opciones?: unknown): string[];           // búsquedas web que alimentan las FUENTES
  contexto(db: any): Promise<{ existentes: string[]; slugs: string[] }>;  // qué evitar y qué categorías existen
  prompt(o: { n: number; tematicas: string[]; fuentes: any[]; existentes: string[]; slugs: string[]; opciones?: unknown }): string;
  parsear(texto: string): unknown[];
  validar(x: any, permitidas: Set<string> | null, slugs: Set<string>, opciones?: unknown): { ok: true; q: any } | { ok: false; motivo: string };
  systemVerificador(hayFuentes: boolean): string;
  promptVerificacion(items: any[], fuentes: any[]): string;
  guardar(db: any, items: any[], userId: string): Promise<any[]>;        // siempre como pendiente; devuelve las creadas
  resumen(q: any): unknown;                                               // forma que `generar` devuelve al navegador por elemento
  etiqueta(x: any): string;                                               // nombre corto para la lista de descartadas
}

export const juegos: Record<string, ModuloJuego> = { cien_mexicanos, caras_y_gestos };
