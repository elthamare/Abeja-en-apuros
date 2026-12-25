import { crearPrado } from './prado.js';
import { crearCastillo } from './mundo-castillo.js';
import { crearNieve } from './mundo-nieve.js';

// Definición de los tres mundos: escenario, camino (control, looping,
// tonel, hitos, zonas lentas), dianas por zona y ambiente. El mundo 1
// (prado) usa los valores por defecto de camino.js/dianas.js; los
// mundos 2 y 3 se definen aquí con las mismas guías: vuelo suave,
// ~3 minutos, 24 globos (6 zonas x 4: 3 de un golpe + 1 de tres,
// 2 rosa + 2 cian por zona), algunas móviles.

// --- Mundo 2: castillo al anochecer ---
// Ruta: salida al sur -> looping sobre el camino -> picado al foso ->
// rodeo amplio de murallas (este, norte, oeste) -> entrada por la
// ventana oeste de la sala -> sala de armaduras -> espiral interior
// de la torre (1,5 vueltas, r=17) -> salida entre gárgolas -> tonel
// bajando por el este -> regreso al sur.
function controlCastillo() {
  const puntos = [
    [0, 30, 172], [22, 28, 148], [62, 28, 136], [112, 29, 128],
    [158, 31, 100], [184, 33, 45], [188, 34, -25], [170, 35, -92],
    [122, 36, -140], [55, 37, -162], [-18, 37, -166], [-92, 36, -150],
    [-152, 35, -108], [-186, 34, -58], [-192, 35, 12], [-174, 37, 50],
    [-140, 38, 40], [-106, 38, 15], [-74, 38, 3], [-58, 38, 0], // ventana
    [-30, 36, 0], [0, 35, -2], [28, 35, -8], [42, 36, -18],
    // Salida por el centro del hueco este (58,38,-30), pasillo entre
    // la esquina NE de la sala y la torre, y entrada alineada con el
    // hueco oeste de la torre (puntos densos: el suavizado gaussiano
    // cortaba la esquina y la ruta cortaba el muro fuera del hueco;
    // auditado con raycast contra las mallas visuales).
    [54, 37, -27], [62, 38, -36], [61, 39, -52], [59, 40, -68],
    [71, 40, -68],
  ];
  // Espiral interior: centro (88,-68), r=17, de y40 a y92 en 1,5
  // vueltas (ángulo de pi a 4pi; sale por el este rumbo sur).
  for (let i = 1; i <= 12; i++) {
    const a = Math.PI + (i / 12) * Math.PI * 3;
    puntos.push([
      88 + 17 * Math.cos(a),
      40 + (i / 12) * 52,
      -68 + 17 * Math.sin(a),
    ]);
  }
  puntos.push(
    [122, 94, -54], [142, 92, -18], [150, 88, 38], // entre gárgolas
    [144, 78, 98], [118, 60, 152], [88, 44, 205], [92, 36, 252],
    [62, 31, 292], [18, 30, 302], [-14, 30, 272], [-8, 30, 240],
    // vuelta amplia al sur y aproximación recta al looping (z=222)
  );
  return puntos;
}

const DIANAS_CASTILLO = [
  { zona: 'El foso', dianas: [
    { nombre: 'puente oeste', color: 'rosa', multiple: true, pos: [-30, 36, 178], radio: 2.8, soporte: { tipo: 'poste', base: [-30, -1, 178] } },
    { nombre: 'camino sur', color: 'rosa', pos: [32, 38, 222], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'foso este', color: 'cian', pos: [58, 34, 118], radio: 2.3, soporte: { tipo: 'poste', base: [58, -1, 118] } },
    { nombre: 'roble del camino', color: 'cian', pos: [-38, 42, 205], radio: 2.4, soporte: { tipo: 'cuerda', ancla: [-44, 52, 198] } },
  ] },
  { zona: 'Las murallas', dianas: [
    { nombre: 'torre noreste', color: 'cian', multiple: true, pos: [168, 44, -88], radio: 2.8, soporte: { tipo: 'ninguno' } },
    { nombre: 'muralla este', color: 'rosa', pos: [196, 40, 30], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'muralla norte', color: 'rosa', pos: [30, 46, -178], radio: 2.4, soporte: { tipo: 'poste' } },
    { nombre: 'muralla oeste', color: 'cian', pos: [-192, 42, -60], radio: 2.3, soporte: { tipo: 'poste' } },
  ] },
  { zona: 'La ventana', dianas: [
    { nombre: 'estandarte oeste', color: 'rosa', multiple: true, pos: [-128, 46, 30], radio: 2.8, soporte: { tipo: 'ninguno' },
      movil: { tipo: 'vaiven', eje: [0, 0, 1], amplitud: 6, periodo: 7 } },
    { nombre: 'aproximación norte', color: 'cian', pos: [-168, 44, -18], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'junto a la ventana', color: 'cian', pos: [-78, 46, -26], radio: 2.2, soporte: { tipo: 'ninguno' } },
    { nombre: 'tejado oeste', color: 'rosa', pos: [-96, 52, 34], radio: 2.4, soporte: { tipo: 'ninguno' } },
  ] },
  { zona: 'La sala de armaduras', dianas: [
    { nombre: 'escudo del fondo', color: 'cian', multiple: true, pos: [38, 32, -30], radio: 2.8, soporte: { tipo: 'ninguno' }, mira: [0, 35, 0] },
    { nombre: 'armadura norte', color: 'rosa', pos: [-32, 30, -30], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [0, 35, 0] },
    { nombre: 'estandarte sur', color: 'rosa', pos: [4, 40, 30], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [0, 35, 0],
      movil: { tipo: 'vaiven', eje: [1, 0, 0], amplitud: 5, periodo: 8 } },
    { nombre: 'chimenea', color: 'cian', pos: [24, 30, 30], radio: 2.2, soporte: { tipo: 'ninguno' }, mira: [0, 35, 0] },
  ] },
  { zona: 'La torre', dianas: [
    { nombre: 'ventana alta', color: 'rosa', multiple: true, pos: [66, 80, -68], radio: 2.8, soporte: { tipo: 'ninguno' }, mira: [88, 80, -68] },
    { nombre: 'muro este', color: 'cian', pos: [110, 54, -68], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [88, 54, -68] },
    { nombre: 'muro sur', color: 'cian', pos: [88, 67, -46], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [88, 67, -68] },
    { nombre: 'muro norte', color: 'rosa', pos: [88, 60, -90], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [88, 60, -68] },
  ] },
  { zona: 'Las gárgolas', dianas: [
    { nombre: 'cuervo mensajero', color: 'cian', multiple: true, pos: [164, 96, 10], radio: 2.8, soporte: { tipo: 'ninguno' },
      movil: { tipo: 'trayecto', desde: [164, 96, -42], hasta: [164, 96, 62], periodo: 20 } },
    { nombre: 'gárgola de la salida', color: 'rosa', pos: [128, 100, -78], radio: 2.3, soporte: { tipo: 'ninguno' } },
    { nombre: 'tejado este', color: 'rosa', pos: [122, 66, 128], radio: 2.4, soporte: { tipo: 'poste' } },
    { nombre: 'regreso sur', color: 'cian', pos: [66, 50, 205], radio: 2.3, soporte: { tipo: 'poste' } },
  ] },
];

// --- Mundo 3: nieve al amanecer ---
// Ruta: cima -> descenso en eslalon suave por la pista -> tonel sobre
// la pista -> gruta de hielo -> valle con looping -> regreso subiendo
// por el flanco oeste entre pinos y la cabaña -> cima.
const CONTROL_NIEVE = [
  // Tras el looping del valle, regreso por el oeste subiendo.
  [-8, 40, -578], [-78, 42, -568], [-142, 46, -522], [-186, 53, -442],
  [-206, 63, -342], [-210, 75, -222], [-196, 87, -92], [-166, 99, 40],
  [-122, 109, 150], [-62, 115, 226], [-16, 117, 264], // cima
  // Descenso de la pista (eslalon amplio y suave).
  [24, 113, 236], [56, 105, 176], [34, 97, 106], [70, 89, 36],
  [46, 81, -34], [74, 73, -104], [54, 65, -174], [30, 57, -238],
  [13, 51, -298], [1, 47, -360], [-7, 45, -420], // gruta
  [-14, 43, -480], [10, 41, -526], [62, 40, -540], [112, 40, -556],
  [124, 40, -592], [100, 40, -622], [72, 40, -602], [56, 40, -584],
  // Vuelta amplia en el valle y aproximación al looping (x=46, oeste).
];

const DIANAS_NIEVE = [
  { zona: 'La pista', dianas: [
    { nombre: 'salida de la cima', color: 'rosa', multiple: true, pos: [8, 112, 212], radio: 2.8, soporte: { tipo: 'poste' } },
    { nombre: 'banderines este', color: 'cian', pos: [88, 98, 128], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'curva oeste', color: 'cian', pos: [2, 92, 52], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'recta del tonel', color: 'rosa', pos: [92, 80, -52], radio: 2.4, soporte: { tipo: 'poste' } },
  ] },
  { zona: 'El telesilla', dianas: [
    { nombre: 'silla que sube', color: 'cian', multiple: true, pos: [112, 84, 60], radio: 2.8, soporte: { tipo: 'ninguno' },
      movil: { tipo: 'trayecto', desde: [112, 98, 168], hasta: [112, 68, -64], periodo: 40 } },
    { nombre: 'silla que baja', color: 'rosa', pos: [100, 70, -120], radio: 2.3, soporte: { tipo: 'ninguno' },
      movil: { tipo: 'trayecto', desde: [100, 58, -214], hasta: [100, 82, -28], periodo: 40, fase: 0.5 } },
    { nombre: 'torre del telesilla', color: 'rosa', pos: [92, 64, -168], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'muñeco de nieve', color: 'cian', pos: [16, 58, -212], radio: 2.3, soporte: { tipo: 'poste' } },
  ] },
  { zona: 'La gruta de hielo', dianas: [
    { nombre: 'cristal mayor', color: 'rosa', multiple: true, pos: [-15, 46, -392], radio: 2.8, soporte: { tipo: 'ninguno' }, mira: [0, 46, -392] },
    { nombre: 'entrada de la gruta', color: 'cian', pos: [16, 52, -326], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [0, 50, -330] },
    { nombre: 'estalactita', color: 'cian', pos: [13, 54, -438], radio: 2.2, soporte: { tipo: 'ninguno' }, mira: [0, 45, -438],
      movil: { tipo: 'vaiven', eje: [0, 1, 0], amplitud: 2.2, periodo: 6 } },
    { nombre: 'salida de la gruta', color: 'rosa', pos: [-16, 48, -462], radio: 2.3, soporte: { tipo: 'ninguno' }, mira: [0, 44, -462] },
  ] },
  { zona: 'El valle', dianas: [
    { nombre: 'sobre el looping', color: 'cian', multiple: true, pos: [30, 62, -600], radio: 2.8, soporte: { tipo: 'poste' } },
    { nombre: 'pinos del valle', color: 'rosa', pos: [-52, 50, -548], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'lago helado', color: 'rosa', pos: [72, 46, -528], radio: 2.4, soporte: { tipo: 'poste' } },
    { nombre: 'salida oeste', color: 'cian', pos: [-104, 52, -556], radio: 2.3, soporte: { tipo: 'poste' } },
  ] },
  { zona: 'La cabaña', dianas: [
    { nombre: 'tejado de la cabaña', color: 'rosa', multiple: true, pos: [-132, 60, -478], radio: 2.8, soporte: { tipo: 'ninguno' } },
    { nombre: 'leñera', color: 'cian', pos: [-178, 66, -404], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'pino solitario', color: 'cian', pos: [-188, 82, -292], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'muñeco del regreso', color: 'rosa', pos: [-172, 94, -150], radio: 2.3, soporte: { tipo: 'poste' },
      movil: { tipo: 'vaiven', eje: [1, 0, 0], amplitud: 4, periodo: 9 } },
  ] },
  { zona: 'La montaña', dianas: [
    { nombre: 'cresta oeste', color: 'cian', multiple: true, pos: [-104, 114, 178], radio: 2.8, soporte: { tipo: 'poste' } },
    { nombre: 'pinos altos', color: 'rosa', pos: [-152, 106, 66], radio: 2.3, soporte: { tipo: 'poste' } },
    { nombre: 'cima norte', color: 'rosa', pos: [-34, 124, 292], radio: 2.4, soporte: { tipo: 'poste' } },
    { nombre: 'amanecer este', color: 'cian', pos: [64, 118, 274], radio: 2.3, soporte: { tipo: 'poste' } },
  ] },
];

export const MUNDOS = [
  {
    id: 'prado',
    nombre: 'El prado al atardecer',
    subtitulo: 'Globos rosa izquierda · cian derecha',
    crearEscenario: crearPrado,
    camino: null, // valores por defecto de camino.js
    dianas: null, // valores por defecto de dianas.js
    ambiente: { fondo: 0xf2a56b, niebla: 0xf2a56b, nieblaCerca: 60, nieblaLejos: 560, exposicion: 1.12,
      solDireccion: [-0.55, 0.28, -0.79], solColor: 0xffc98a,
      focosLuz: [
        { pos: [24, 16, 34], color: 0xffb36b, radio: 70 },   // casa del prado
        { pos: [10, 8, -205], color: 0xffe0b0, radio: 90 },  // reflejo estanque
        { pos: [-45, 30, 385], color: 0xffd9a0, radio: 80 }, // molino
      ],
      destellos: { centro: [10, 14, -205], radio: 90, color: 0xffe9b8, n: 220 } },
  },
  {
    id: 'castillo',
    nombre: 'El castillo al anochecer',
    subtitulo: 'Por la ventana, la sala y la torre',
    crearEscenario: crearCastillo,
    camino: {
      control: controlCastillo(),
      loop: { x: 0, y: 30, z: 205, r: 17, dirX: 0, dirZ: -1 },
      tonel: { x: 148, z: 66, largo: 130, sentido: 1 },
      velocidadBase: 14.6, velocidadMin: 5.2, velocidadMax: 16,
      zonasLentas: [
        { x: -58, z: 0, radio: 85, velocidad: 7.2 }, // ventana y sala
        { x: 88, z: -68, radio: 70, velocidad: 6.4 }, // espiral de la torre
      ],
      hitos: [
        { nombre: 'El foso', x: 0, z: 160, rutaX: 18, rutaZ: 302 },
        { nombre: 'Las murallas', x: 128, z: 0, rutaX: 188, rutaZ: -25 },
        { nombre: 'La ventana', x: -58, z: 0, rutaX: -122, rutaZ: 7 },
        { nombre: 'La sala de armaduras', x: 0, z: 0, rutaX: 0, rutaZ: -2 },
        { nombre: 'La torre', x: 88, z: -68, rutaX: 88, rutaZ: -85 },
        { nombre: 'Las gárgolas', x: 114, z: -68, rutaX: 142, rutaZ: -18 },
      ],
    },
    dianas: DIANAS_CASTILLO,
    ambiente: { fondo: 0x232c52, niebla: 0x2c3763, nieblaCerca: 55, nieblaLejos: 540, exposicion: 1.06,
      solDireccion: [-0.55, 0.42, -0.72], solColor: 0xaec6ff, // la luna
      focosLuz: [
        { pos: [-58, 38, 0], color: 0xffc98a, radio: 95 },   // ventana oeste
        { pos: [-42, 20, 34], color: 0xff8a3c, radio: 60 },  // chimenea sala
        { pos: [0, 30, 0], color: 0xffb36b, radio: 75 },     // antorchas sala
        { pos: [88, 66, -68], color: 0xffc98a, radio: 70 },  // torre
        { pos: [0, 4, 150], color: 0xaec6ff, radio: 110 },   // reflejo foso
      ],
      destellos: { centro: [0, 34, 0], radio: 55, color: 0xffd9a0, n: 200 } },
  },
  {
    id: 'nieve',
    nombre: 'La nieve al amanecer',
    subtitulo: 'Pista, gruta de hielo y montaña',
    crearEscenario: crearNieve,
    camino: {
      control: CONTROL_NIEVE,
      loop: { x: 30, y: 40, z: -575, r: 16, dirX: -1, dirZ: 0 },
      tonel: { x: 58, z: -2, largo: 125, sentido: -1 },
      velocidadBase: 15.2, velocidadMin: 6, velocidadMax: 16.4,
      zonasLentas: [
        { x: 0, z: -385, radio: 110, velocidad: 8.2 }, // gruta
      ],
      hitos: [
        { nombre: 'La pista', x: 40, z: 120, rutaX: -16, rutaZ: 264 },
        { nombre: 'El telesilla', x: 110, z: -60, rutaX: 74, rutaZ: -104 },
        { nombre: 'La gruta de hielo', x: 0, z: -385, rutaX: 1, rutaZ: -360 },
        { nombre: 'El valle', x: 30, z: -575, rutaX: -78, rutaZ: -568 },
        { nombre: 'La cabaña', x: -150, z: -500, rutaX: -142, rutaZ: -522 },
        { nombre: 'La montaña', x: -180, z: 0, rutaX: -166, rutaZ: 40 },
      ],
    },
    dianas: DIANAS_NIEVE,
    ambiente: { fondo: 0xf4c6b4, niebla: 0xecc9c4, nieblaCerca: 70, nieblaLejos: 680, exposicion: 1.14,
      solDireccion: [0.72, 0.24, 0.65], solColor: 0xffd9b0, // amanecer este
      focosLuz: [
        { pos: [0, 47, -385], color: 0x7fd8ff, radio: 95 },   // cristales gruta
        { pos: [-150, 58, -500], color: 0xffb36b, radio: 85 },// cabaña
        { pos: [30, 42, -575], color: 0xffe0c0, radio: 110 }, // valle/lago helado
      ],
      destellos: { centro: [0, 48, -385], radio: 70, color: 0xbfeaff, n: 260 } },
  },
];
