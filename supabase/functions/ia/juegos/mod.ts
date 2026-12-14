import * as cien_mexicanos from './cien_mexicanos.ts';
// Un juego nuevo = un módulo con las mismas funciones (consultas, prompt, parsear, validar, guardar, contexto) registrado aquí.
export const juegos: Record<string, typeof cien_mexicanos> = { cien_mexicanos };
