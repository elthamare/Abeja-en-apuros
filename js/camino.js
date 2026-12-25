import * as THREE from 'three';

// Camino de vuelo de la zona base, ampliado a un viaje de ~3 minutos:
// prado y casa actual -> looping -> casa de piedra -> molino -> tractor ->
// cobertizo -> estanque con puente -> vuelta a casa. Cada hito se rodea
// o se pasa cerca con una curva amplísima; sin eses bruscas ni cambios
// de dirección sin justificación física. Además del looping hay un
// tonel (barrel roll) suave en la recta oeste, entre el molino y el
// tractor: la otra pirueta del viaje, a media vuelta del looping.
// Suavidad (contra los tirones):
// - Posiciones suavizadas con gaussiana sobre el arco: la curvatura entra
//   y sale tipo clotoide en todas las transiciones, incluido el cierre
//   del circuito y la entrada/salida del looping.
// - Marcos por transporte paralelo precalculados; banking físico
//   atan(v²·κ/g) con gaussiana anticipada.
// - Velocidad limitada por yaw/pitch de diseño más estrictos que en la
//   versión anterior, aceleración lateral y longitudinal reales.
// - Interpolación C1 entre muestras (Hermite + squad): la velocidad
//   angular no salta de muestra en muestra.
// Auditoría numérica por arco a velocidad real: ver README.

const MUESTRAS = 12000;
const G = 9.8;
const ROLL_MAX = THREE.MathUtils.degToRad(34);
const ACEL_LATERAL_MAX = 2.4; // m/s²
const ACEL_LONG_MAX = 1.0; // m/s² reales: dv <= a·ds/v
const YAW_MAX = THREE.MathUtils.degToRad(9.5); // diseño: el máximo real queda ~12 °/s
const PITCH_MAX = THREE.MathUtils.degToRad(9); // diseño, más suave que antes
const PITCH_LOOP = THREE.MathUtils.degToRad(36);

// Hitos de la zona base (los usa prado.js para colocar la escenografía y
// main.js para el zumbido/cartel al pasar junto a cada uno).
export const HITOS = [
  { nombre: 'La casa del prado', x: 24, z: 34, rutaX: 72, rutaZ: 34 },
  { nombre: 'El looping', x: 72, z: 80, rutaX: 72, rutaZ: 80 },
  { nombre: 'La casa de piedra', x: 165, z: 335, rutaX: 245, rutaZ: 335 },
  { nombre: 'El molino', x: -45, z: 385, rutaX: -45, rutaZ: 465 },
  { nombre: 'El tractor', x: -205, z: 145, rutaX: -270, rutaZ: 145 },
  { nombre: 'El cobertizo', x: -160, z: -145, rutaX: -212, rutaZ: -145 },
  { nombre: 'El estanque', x: 10, z: -205, rutaX: 10, rutaZ: -262 },
];

// Puntos de control del viaje (x, altura, z), empezando justo después del
// looping y terminando justo antes de entrar en él. Rectas largas y
// curvas de radio enorme alrededor de cada hito; alturas que suben hacia
// el molino y bajan en un picado suave sobre el estanque.
const CONTROL = [
  [72, 17, 97], [72, 17, 160], [82, 18, 205], [115, 19, 245],
  [165, 20, 265], [215, 20, 285], [245, 21, 335], [235, 22, 390],
  [185, 23, 425], [110, 23, 440], [30, 24, 435], [-45, 24, 465],
  [-125, 23, 450], [-195, 22, 405], [-240, 21, 330], [-265, 20, 240],
  [-270, 19, 145], [-255, 18, 55], [-220, 17, -15], [-225, 16, -100],
  [-200, 15, -185], [-130, 13, -235], [-35, 12, -260], [60, 12, -255],
  [140, 14, -225], [185, 15, -165], [188, 16, -90], [168, 16, -35],
  [132, 17, -5], [98, 17, 12], [78, 17, 28], [72, 17, 45],
];
const LOOP = { x: 72, y: 17, z: 80, r: 17 };
// Tonel: centro en la recta oeste (la más recta del viaje: rumbo casi
// constante y banking ~-5° durante todo el tramo, v=13,4 m/s), entre
// el molino y el tractor. Se entra unos 140 m antes de pasar junto al
// tractor y se sale ya derecho justo al llegar a él. Sentido -1: sigue
// girando hacia el mismo lado que el banking de la recta. La recta este
// tras el looping se descartó: el banking ya va por 20° a los 100 m y
// quedaría pegado al looping (dos piruetas seguidas).
const TONEL = { x: -269, z: 202, largo: 140, sentido: -1 };

// Puntos densos del recorrido sin el looping (para el pasillo libre y la
// hierba cercana en prado.js): muestreo de la curva de control.
export const RUTA = (() => {
  const curva = new THREE.CatmullRomCurve3(
    CONTROL.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  const puntos = curva.getSpacedPoints(420);
  return puntos.map((p, i) => {
    const q = puntos[Math.min(i + 1, puntos.length - 1)];
    const dx = q.x - p.x, dz = q.z - p.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: p.x, z: p.z, tx: dx / l, tz: dz / l };
  });
})();

// Suavizado gaussiano periódico sobre un array de escalares.
function suavizarEscalar(valores, sigmaMuestras) {
  const M = valores.length;
  const radio = Math.ceil(sigmaMuestras * 3);
  const kernel = [];
  let suma = 0;
  for (let k = -radio; k <= radio; k++) {
    const w = Math.exp(-(k * k) / (2 * sigmaMuestras * sigmaMuestras));
    kernel.push(w); suma += w;
  }
  const salida = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    let acc = 0;
    for (let k = -radio; k <= radio; k++) {
      acc += valores[(i + k + M) % M] * kernel[k + radio];
    }
    salida[i] = acc / suma;
  }
  return salida;
}

// Suavizado gaussiano periódico sobre un array de Vector3.
function suavizarVectores(vectores, sigmaMuestras) {
  const M = vectores.length;
  const radio = Math.ceil(sigmaMuestras * 3);
  const kernel = [];
  let suma = 0;
  for (let k = -radio; k <= radio; k++) {
    const w = Math.exp(-(k * k) / (2 * sigmaMuestras * sigmaMuestras));
    kernel.push(w); suma += w;
  }
  const salida = [];
  for (let i = 0; i < M; i++) {
    const acc = new THREE.Vector3();
    for (let k = -radio; k <= radio; k++) {
      acc.addScaledVector(vectores[(i + k + M) % M], kernel[k + radio] / suma);
    }
    salida.push(acc);
  }
  return salida;
}

// Re-muestreo uniforme por longitud de arco de una polilínea cerrada.
function remuestrear(puntos, M) {
  const n = puntos.length;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    cum.push(cum[i] + puntos[i].distanceTo(puntos[(i + 1) % n]));
  }
  const longitud = cum[n];
  const salida = [];
  let seg = 0;
  for (let i = 0; i < M; i++) {
    const objetivo = (i / M) * longitud;
    while (seg < n - 1 && cum[seg + 1] < objetivo) seg++;
    const tramo = cum[seg + 1] - cum[seg] || 1;
    const f = (objetivo - cum[seg]) / tramo;
    salida.push(puntos[seg].clone().lerp(puntos[(seg + 1) % n], f));
  }
  return { puntos: salida, longitud };
}

// Puntos densos del viaje: curva de control abierta (del final del
// looping a su entrada) + el círculo vertical del looping cerrando el
// circuito. Sin CatmullRom cerrado: la forma es la coreografiada y el
// suavizado gaussiano posterior redondea las uniones.
function puntosDelRecorrido(control, loop) {
  const curva = new THREE.CatmullRomCurve3(
    control.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  const puntos = curva.getSpacedPoints(2400);
  if (!loop) return puntos;
  // Recta de aproximación al looping y círculo vertical completo en la
  // dirección de vuelo (dirX, dirZ), entrada por abajo, sin duplicar
  // el cierre. El control empieza justo después del looping y termina
  // justo antes de su entrada.
  const dirX = loop.dirX ?? 0, dirZ = loop.dirZ ?? 1;
  puntos.push(new THREE.Vector3(loop.x - dirX * loop.r, loop.y, loop.z - dirZ * loop.r));
  const N_LOOP = 96;
  for (let i = 1; i < N_LOOP; i++) {
    const th = (i / N_LOOP) * Math.PI * 2;
    puntos.push(new THREE.Vector3(
      loop.x + dirX * loop.r * Math.sin(th),
      loop.y + loop.r * (1 - Math.cos(th)),
      loop.z + dirZ * loop.r * Math.sin(th)));
  }
  return puntos;
}

// --- Squad: interpolación C1 de cuaterniones (Shoemake) ---
function qLog(q) {
  const s = Math.sqrt(Math.max(0, 1 - q.w * q.w));
  if (s < 1e-6) return new THREE.Vector3(q.x, q.y, q.z);
  const a = Math.acos(THREE.MathUtils.clamp(q.w, -1, 1)) / s;
  return new THREE.Vector3(q.x * a, q.y * a, q.z * a);
}
function qExp(v) {
  const a = v.length();
  if (a < 1e-6) return new THREE.Quaternion(v.x, v.y, v.z, 1).normalize();
  const s = Math.sin(a) / a;
  return new THREE.Quaternion(v.x * s, v.y * s, v.z * s, Math.cos(a));
}
function puntosSquad(qs) {
  const M = qs.length;
  const salida = [];
  for (let i = 0; i < M; i++) {
    const q = qs[i];
    let qPrev = qs[(i - 1 + M) % M], qNext = qs[(i + 1) % M];
    // Representante con el signo alineado a q: tras una vuelta completa
    // (looping/tonel) el cuaternión continuo vuelve con el signo
    // cambiado al cerrar el circuito (q y -q, misma orientación), y sin
    // alinear, el logaritmo relativo daría ~360° y el punto squad del
    // cierre saldría disparado (salto auditado de ~15° en el wrap).
    if (qPrev.dot(q) < 0) qPrev = qPrev.clone().set(-qPrev.x, -qPrev.y, -qPrev.z, -qPrev.w);
    if (qNext.dot(q) < 0) qNext = qNext.clone().set(-qNext.x, -qNext.y, -qNext.z, -qNext.w);
    const inv = q.clone().invert();
    const a = qLog(inv.clone().multiply(qNext));
    const b = qLog(inv.clone().multiply(qPrev));
    const suma = a.add(b).multiplyScalar(-0.25);
    salida.push(q.clone().multiply(qExp(suma)));
  }
  return salida;
}
function squad(q0, q1, s0, s1, f) {
  const a = q0.clone().slerp(q1, f);
  const b = s0.clone().slerp(s1, f);
  return a.slerp(b, 2 * f * (1 - f));
}
// Catmull-Rom escalar periódico (C1) para velocidad/intensidad/roll.
function catmullEscalar(valores, i, f) {
  const M = valores.length;
  const p0 = valores[(i - 1 + M) % M], p1 = valores[i];
  const p2 = valores[(i + 1) % M], p3 = valores[(i + 2) % M];
  const f2 = f * f, f3 = f2 * f;
  return 0.5 * ((2 * p1) + (-p0 + p2) * f +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

// config opcional para otros mundos: { control, loop, tonel, hitos,
// velocidadBase, velocidadMin, velocidadMax, zonasLentas: [{x,z,radio,
// velocidad}], puntosInteres: [[x,z],...] (globos: lejos de ellos y en
// recta, turbo) }. Sin config, el viaje del prado de siempre.
export function crearCamino(config = {}) {
  const control = config.control || CONTROL;
  const loop = config.loop === undefined ? LOOP : config.loop;
  const tonelCfg = config.tonel === undefined ? TONEL : config.tonel;
  const hitosCfg = config.hitos || HITOS;
  const velBase = config.velocidadBase ?? 13.4;
  const velMin = config.velocidadMin ?? 6.5;
  const velMax = config.velocidadMax ?? 14.5;
  const zonasLentas = config.zonasLentas || [];
  const puntosInteres = config.puntosInteres || [];
  const loopX = loop ? loop.x : 1e9, loopY = loop ? loop.y : 0;
  const loopZ = loop ? loop.z : 1e9, loopR = loop ? loop.r : 0;

  // --- Muestreo por arco + suavizado gaussiano de posiciones (σ=9 m) ---
  let { puntos: pos, longitud } = remuestrear(puntosDelRecorrido(control, loop), MUESTRAS);
  pos = suavizarVectores(pos, 8 / (longitud / MUESTRAS));
  ({ puntos: pos, longitud } = remuestrear(pos, MUESTRAS));
  const ds = longitud / MUESTRAS;

  // --- Tangentes y curvatura (suavizada, σ=3 m) ---
  const tan = [];
  for (let i = 0; i < MUESTRAS; i++) {
    const a = pos[(i - 1 + MUESTRAS) % MUESTRAS];
    const b = pos[(i + 1) % MUESTRAS];
    tan.push(b.clone().sub(a).divideScalar(2 * ds).normalize());
  }
  // Tangentes suavizadas (σ=2 m): sin ruido muestra a muestra en la
  // orientación, que se notaba como micro-tirón en lo alto del looping.
  const tanSuave = suavizarVectores(tan, 2 / ds);
  for (let i = 0; i < MUESTRAS; i++) tan[i] = tanSuave[i].normalize();
  let dT = [];
  for (let i = 0; i < MUESTRAS; i++) {
    const a = tan[(i - 1 + MUESTRAS) % MUESTRAS];
    const b = tan[(i + 1) % MUESTRAS];
    dT.push(b.clone().sub(a).divideScalar(2 * ds));
  }
  dT = suavizarVectores(dT, 3 / ds);

  const kappaLat = new Float32Array(MUESTRAS); // >0 girando a la izquierda
  const kappaVert = new Float32Array(MUESTRAS); // curvatura de pitch
  const mascaraLoopBruta = new Float32Array(MUESTRAS);
  const arribaMundo = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < MUESTRAS; i++) {
    kappaLat[i] = tan[i].z * dT[i].x - tan[i].x * dT[i].z;
    const derecha = new THREE.Vector3().crossVectors(tan[i], arribaMundo);
    if (derecha.lengthSq() < 1e-6) derecha.set(1, 0, 0);
    derecha.normalize();
    const arribaRef = new THREE.Vector3().crossVectors(derecha, tan[i]);
    kappaVert[i] = dT[i].dot(arribaRef);
    mascaraLoopBruta[i] = loop &&
      Math.hypot(pos[i].x - loopX, pos[i].z - loopZ) < loopR + 9 &&
      pos[i].y >= loopY - 1 ? 1 : 0;
  }
  // Máscara del looping suavizada (σ=9 m): los límites cambian gradualmente.
  const mascaraLoop = suavizarEscalar(mascaraLoopBruta, 9 / ds);

  // --- Velocidad: base agradable + límites físicos estrictos ---
  let velocidad = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porPendiente = velBase - tan[i].y * 4; // picado acelera un poco
    const limYaw = YAW_MAX / Math.max(0.002, Math.abs(kappaLat[i]));
    const pitchLim = PITCH_MAX + (PITCH_LOOP - PITCH_MAX) * mascaraLoop[i];
    const limPitch = pitchLim / Math.max(0.002, Math.abs(kappaVert[i]));
    const limLat = Math.sqrt(ACEL_LATERAL_MAX / Math.max(0.002, Math.abs(kappaLat[i])));
    let v = Math.min(porPendiente, limYaw, limPitch, limLat);
    // Zonas lentas coreografiadas (ventana del castillo, gruta...):
    // techo de velocidad que entra y sale con la gaussiana posterior.
    for (const z of zonasLentas) {
      const d = Math.hypot(pos[i].x - z.x, pos[i].z - z.z);
      if (d < z.radio) v = Math.min(v, z.velocidad +
        (velBase - z.velocidad) * (d / z.radio) ** 2);
    }
    velocidad[i] = THREE.MathUtils.clamp(v, velMin, velMax);
  }
  // --- Turbo en tramos rectos de espera ---
  // Lejos de cualquier globo (>~60 m), con curvatura baja y fuera del
  // looping/zonas lentas, la velocidad sube hasta x1,55 con entrada y
  // salida gaussianas (sigma 26 m) y la aceleración longitudinal de
  // siempre: se siente como un empujón suave, sin tirón, y se frena
  // solo al acercarse a la siguiente zona de globos.
  const turboBruto = new Float32Array(MUESTRAS);
  if (puntosInteres.length) {
    for (let i = 0; i < MUESTRAS; i++) {
      let distMin = Infinity;
      for (const [gx, gz] of puntosInteres) {
        const d = Math.hypot(pos[i].x - gx, pos[i].z - gz);
        if (d < distMin) distMin = d;
      }
      const lejos = THREE.MathUtils.smoothstep(distMin, 34, 72);
      const recto = 1 - THREE.MathUtils.clamp(
        (Math.abs(kappaLat[i]) - 0.0025) / 0.005, 0, 1);
      const sinLoop = 1 - mascaraLoop[i];
      let enLenta = 0;
      for (const z of zonasLentas) {
        if (Math.hypot(pos[i].x - z.x, pos[i].z - z.z) < z.radio) enLenta = 1;
      }
      const cercaTonel = tonelCfg &&
        Math.hypot(pos[i].x - tonelCfg.x, pos[i].z - tonelCfg.z) < tonelCfg.largo * 0.75;
      turboBruto[i] = lejos * recto * sinLoop * (1 - enLenta) * (cercaTonel ? 0 : 1);
    }
  }
  const turbo = suavizarEscalar(turboBruto, 26 / ds);
  for (let i = 0; i < MUESTRAS; i++) {
    // El tonel no es tramo de espera: sin turbo mientras gira.
    velocidad[i] = Math.min(
      velocidad[i] * (1 + 0.6 * turbo[i]), velMax * 1.58);
  }
  velocidad = suavizarEscalar(velocidad, 7 / ds);
  // Aceleración longitudinal REAL: dv <= a·dt = a·ds/v, pasadas ida/vuelta.
  for (let pasada = 0; pasada < 8; pasada++) {
    for (let k = 0; k < 2 * MUESTRAS; k++) {
      const i = k < MUESTRAS ? k : 2 * MUESTRAS - 1 - k;
      const j = (i + 1) % MUESTRAS;
      const dvMax = ACEL_LONG_MAX * ds / Math.max(velocidad[i], velocidad[j]);
      if (velocidad[j] > velocidad[i] + dvMax) velocidad[j] = velocidad[i] + dvMax;
      if (velocidad[i] > velocidad[j] + dvMax) velocidad[i] = velocidad[j] + dvMax;
    }
  }

  // --- Banking físico: atan(v²·κ_lateral/g), gaussiano y anticipado ---
  const rollBruto = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    let fade = 1 - THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.25) / 0.45, 0, 1);
    fade *= 1 - mascaraLoop[i];
    // Banking amplificado x2,8 respecto al físico puro: en las curvas
    // amplísimas del viaje el atan(v²κ/g) apenas llegaba a 12° y la
    // cámara parecía girar en un solo eje. Con x2,8 la inclinación se
    // lee con ganas en las curvas amplias (máx. auditado ~32°, tope
    // ROLL_MAX=34°) y sigue entrando/saliendo suave por la gaussiana
    // σ=14 m anticipada: el roll rate en curva queda ~16°/s, sin picos.
    const roll = Math.atan2(velocidad[i] * velocidad[i] * kappaLat[i], G) * 2.8 * fade;
    rollBruto[i] = THREE.MathUtils.clamp(roll, -ROLL_MAX, ROLL_MAX);
  }
  const rollSuave = suavizarEscalar(rollBruto, 14 / ds); // σ=14 m
  const anticipo = Math.round(10 / ds); // el horizonte se inclina 10 m antes
  const rollFinal = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    rollFinal[i] = rollSuave[(i + anticipo) % MUESTRAS];
  }

  // --- Tonel: giro completo sobre el eje de vuelo en la recta oeste ---
  // Perfil smoothstep cúbico sobre el arco (derivada cero al entrar y
  // al salir: el roll rate nace y muere sin tirón) repartido en 140 m
  // (~10,4 s a 13,4 m/s; pico analítico 360·1,5/10,4 ≈ 52°/s en el
  // centro, ya boca abajo). Se suma al banking como un ángulo más
  // sobre el mismo eje: fuera de la ventana el perfil vale 0 y el
  // salto de 360° al salir es la misma orientación (cos/sin), así que
  // los cuaterniones quedan continuos y el squad C1 no se entera.
  let iTonel = 0, mejorDTonel = Infinity;
  for (let i = 0; i < MUESTRAS; i++) {
    const d = tonelCfg ? (pos[i].x - tonelCfg.x) ** 2 + (pos[i].z - tonelCfg.z) ** 2 : Infinity;
    if (d < mejorDTonel) { mejorDTonel = d; iTonel = i; }
  }
  const tonelPerfil = new Float32Array(MUESTRAS); // 0..1 dentro, 0 fuera
  const tonelDeriv = new Float32Array(MUESTRAS); // derivada normalizada 0..1
  const rollTotal = new Float32Array(MUESTRAS); // banking + tonel
  for (let i = 0; i < MUESTRAS; i++) {
    let di = i - iTonel;
    if (di > MUESTRAS / 2) di -= MUESTRAS;
    if (di < -MUESTRAS / 2) di += MUESTRAS;
    const d = di * ds;
    if (tonelCfg && Math.abs(d) < tonelCfg.largo / 2) {
      const f = (d + tonelCfg.largo / 2) / tonelCfg.largo;
      tonelPerfil[i] = f * f * (3 - 2 * f); // smoothstep
      tonelDeriv[i] = 4 * f * (1 - f); // 6f(1-f) / 1,5
    }
    rollTotal[i] = rollFinal[i] + (tonelCfg ? tonelCfg.sentido : 1) * Math.PI * 2 * tonelPerfil[i];
  }

  // --- Marcos por transporte paralelo (sin torsión innecesaria) ---
  const arriba = [new THREE.Vector3(0, 1, 0)];
  {
    arriba[0].addScaledVector(tan[0], -arriba[0].dot(tan[0])).normalize();
    const q = new THREE.Quaternion();
    for (let i = 1; i < MUESTRAS; i++) {
      q.setFromUnitVectors(tan[i - 1], tan[i]);
      arriba.push(arriba[i - 1].clone().applyQuaternion(q));
      arriba[i].addScaledVector(tan[i], -arriba[i].dot(tan[i])).normalize();
    }
    // Torsión residual al cerrar, repartida gradualmente por todo el arco.
    q.setFromUnitVectors(tan[MUESTRAS - 1], tan[0]);
    const arribaCierre = arriba[MUESTRAS - 1].clone().applyQuaternion(q);
    const derecha0 = new THREE.Vector3().crossVectors(tan[0], arriba[0]).normalize();
    const residuo = Math.atan2(arribaCierre.dot(derecha0), arribaCierre.dot(arriba[0]));
    if (Math.abs(residuo) > 1e-4) {
      const eje = new THREE.Quaternion();
      for (let i = 0; i < MUESTRAS; i++) {
        eje.setFromAxisAngle(tan[i], (-residuo * i) / MUESTRAS);
        arriba[i].applyQuaternion(eje);
      }
    }
  }

  // --- Cuaterniones finales: marco transportado + banking/tonel ---
  const cuaterniones = [];
  {
    const derecha = new THREE.Vector3(), arribaF = new THREE.Vector3();
    const derechaR = new THREE.Vector3(), arribaR = new THREE.Vector3();
    const mat = new THREE.Matrix4();
    for (let i = 0; i < MUESTRAS; i++) {
      derecha.crossVectors(tan[i], arriba[i]).normalize();
      arribaF.crossVectors(derecha, tan[i]).normalize();
      const cos = Math.cos(rollTotal[i]), sin = Math.sin(rollTotal[i]);
      derechaR.copy(derecha).multiplyScalar(cos).addScaledVector(arribaF, sin);
      arribaR.copy(arribaF).multiplyScalar(cos).addScaledVector(derecha, -sin);
      mat.makeBasis(derechaR, arribaR, tan[i].clone().negate());
      cuaterniones.push(new THREE.Quaternion().setFromRotationMatrix(mat));
    }
  }
  // Continuidad de hemisferio: q y -q son la misma rotación, pero squad
  // necesita signos coherentes entre muestras vecinas o salta.
  for (let i = 1; i < MUESTRAS; i++) {
    if (cuaterniones[i].dot(cuaterniones[i - 1]) < 0) {
      const q = cuaterniones[i];
      q.set(-q.x, -q.y, -q.z, -q.w);
    }
  }
  const cuaternionesSquad = puntosSquad(cuaterniones);

  // --- Intensidad de maniobra suavizada para la viñeta anti-mareo ---
  // Incluye el tonel: su derivada normalizada (0 al entrar/salir, 1
  // boca abajo) con raíz para que la viñeta ya esté puesta cuando el
  // giro coge velocidad; la gaussiana σ=8 m la anticipa unos metros.
  const intensidadBruta = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    // Denominador 36° (antes 28°): con el banking nuevo (~33° máx) la
    // intensidad saturaba a 1 en todas las curvas amplias.
    const porRoll = Math.abs(rollFinal[i]) / THREE.MathUtils.degToRad(36);
    const porVertical = THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.25) / 0.75, 0, 1);
    const porTonel = 0.92 * Math.sqrt(tonelDeriv[i]);
    intensidadBruta[i] = THREE.MathUtils.clamp(
      Math.max(porRoll, porVertical, porTonel), 0, 1);
  }
  const intensidad = suavizarEscalar(intensidadBruta, 8 / ds);

  function indice(u) {
    const x = ((u % 1) + 1) % 1 * MUESTRAS;
    const i = Math.floor(x) % MUESTRAS;
    return { i, j: (i + 1) % MUESTRAS, f: x - Math.floor(x) };
  }

  function velocidadEn(u) {
    const { i, f } = indice(u);
    return catmullEscalar(velocidad, i, f);
  }

  // Factor turbo 0..1 en u (para estelas, viñeta y viento).
  function turboEn(u) {
    const { i, f } = indice(u);
    return THREE.MathUtils.clamp(catmullEscalar(turbo, i, f), 0, 1);
  }

  function intensidadEn(u) {
    const { i, f } = indice(u);
    return THREE.MathUtils.clamp(catmullEscalar(intensidad, i, f), 0, 1);
  }

  // Fase del tonel (0 fuera, 0..1 dentro) calculada analíticamente
  // sobre el arco: interpolar el array con Catmull-Rom mezclaría el
  // 1 de la salida con el 0 de fuera y la fase retrocedería.
  function tonelEn(u) {
    let d = (((u % 1) + 1) % 1) * longitud - iTonel * ds;
    if (d > longitud / 2) d -= longitud;
    if (d < -longitud / 2) d += longitud;
    if (!tonelCfg || Math.abs(d) >= tonelCfg.largo / 2) return 0;
    const f = (d + tonelCfg.largo / 2) / tonelCfg.largo;
    return f * f * (3 - 2 * f);
  }

  // Pose C1: Hermite en posición (tangentes por ds) y squad en orientación.
  // Continua en posición, dirección y velocidad angular: sin micro-tirones
  // entre muestras. dt se mantiene en la firma por compatibilidad.
  // roll = banking (sin el tonel); tonel = fase 0..1 de la pirueta.
  function poseEn(u, _dt) {
    const { i, j, f } = indice(u);
    const f2 = f * f, f3 = f2 * f;
    const h00 = 2 * f3 - 3 * f2 + 1, h10 = f3 - 2 * f2 + f;
    const h01 = -2 * f3 + 3 * f2, h11 = f3 - f2;
    const posicion = pos[i].clone().multiplyScalar(h00)
      .addScaledVector(tan[i], h10 * ds)
      .addScaledVector(pos[j], h01)
      .addScaledVector(tan[j], h11 * ds);
    return {
      posicion,
      cuaternion: squad(cuaterniones[i], cuaterniones[j],
        cuaternionesSquad[i], cuaternionesSquad[j], f),
      roll: catmullEscalar(rollFinal, i, f),
      tonel: tonelEn(u),
    };
  }

  // Posición (u) de cada hito sobre el circuito y punto de salida junto
  // a la casa del prado, para empezar el viaje desde ahí.
  const hitos = hitosCfg.map((h) => {
    let mejor = 0, mejorD = Infinity;
    for (let i = 0; i < MUESTRAS; i++) {
      const d = (pos[i].x - h.rutaX) ** 2 + (pos[i].z - h.rutaZ) ** 2;
      if (d < mejorD) { mejorD = d; mejor = i; }
    }
    return { nombre: h.nombre, u: mejor / MUESTRAS };
  });
  const inicioU = hitos[0].u;

  const ruta = [];
  for (let i = 0; i < MUESTRAS; i += 24) {
    ruta.push({ x: pos[i].x, y: pos[i].y, z: pos[i].z });
  }
  return {
    longitud, velocidadEn, poseEn, intensidadEn, turboEn, hitos, inicioU, ruta,
    tonel: tonelCfg ? { u: iTonel / MUESTRAS, largo: tonelCfg.largo } : null,
  };
}
