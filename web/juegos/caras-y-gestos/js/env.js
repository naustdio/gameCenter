// Conexión al Game Center: los valores comunes viven en shared/env.js; aquí solo el esquema de este juego.
import { ENV as BASE } from '../../../shared/env.js';
export const ENV = { ...BASE, esquema: 'caras_y_gestos' };
