// Sonidos de Caras y Gestos; la lógica está en shared/audio.js. Los archivos son los mismos de 100 Mexicanos.
import { crearAudio } from '../../../shared/audio.js';

export const { configurarAudio, sonar, detener, prepararAudio } = crearAudio({
  sonidos: {
    correcto: 'mp3/correcto.mp3',
    incorrecto: 'mp3/incorrecto.mp3',
    ganador: 'mp3/ganador.mp3',
    inicio: 'mp3/Inicio.wav',
    timer: 'mp3/Timer.mp3',
    rebote: 'mp3/Inicio.wav',        // sonidos de las variantes: se reutilizan los de siempre
    robo: 'mp3/correcto.mp3',
    desempate: 'mp3/Inicio.wav',
  },
  factor: { incorrecto: 0.5 },
});
