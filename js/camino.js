import * as THREE from 'three';

// Camino de vuelo coreografiado del prado: circuito cerrado con giros amplios,
// un picado, una subida y un looping completo.
//
// Justificación física de cada giro (segunda corrección, tras auditoría
// numérica completa por arco a velocidad real):
// - La primera corrección dejó picos que aún se sentían: yaw 45°/s en el
//   fondo del picado, roll 23-25°/s a la salida del looping y en el cierre,
//   pitch 107°/s dentro del looping (demasiado rápido para r=11) y, sobre
//   todo, un límite de aceleración longitudinal mal escalado
//   (dv <= a·ds en vez de dv <= a·ds/v): la velocidad cambiaba hasta a
//   32 m/s² en el cierre del circuito y a la salida del looping. Eso era
//   el tirón que quedaba. También había un punto duplicado al cerrar el
//   círculo del looping, que metía un quiebro de curvatura en la salida.
// - Ahora: posiciones muestreadas por arco y suavizadas con gaussiana
//   (σ=4 m) a lo largo del recorrido —transiciones de curvatura tipo
//   clotoide, entradas/salidas de pirueta largas y tangentes—; looping
//   más grande (r=14) sin punto duplicado; velocidad limitada por yaw
//   (≤28°/s de diseño), pitch (≤27°/s fuera, ≤75°/s en el looping),
//   aceleración lateral y aceleración longitudinal REAL (≤1,8 m/s²,
//   pasadas ida y vuelta); banking físico con kernel gaussiano (σ=8 m,
//   sin los escalones de la media móvil) anticipado 6 m; máscara del
//   looping suavizada para que nada cambie de golpe al entrar/salir.
// Verificación numérica (auditoría por arco, antes -> después):
// fuera del looping: yaw 45 -> 32°/s, pitch 29 -> 17°/s,
// roll 23 -> 10°/s, dv/dt 32 -> 1,8 m/s², jerk (ventana 2 m)
// 426 -> ~15 m/s³; en el looping: pitch 107 -> 63°/s continuo,
// sin picos en entrada/salida. Radio mínimo fuera: 10,7 -> 16,1 m.

const MUESTRAS = 1600;
const G = 9.8;
const ROLL_MAX = THREE.MathUtils.degToRad(32);
const ACEL_LATERAL_MAX = 4.2; // m/s²
const ACEL_LONG_MAX = 1.8; // m/s² reales: dv <= a·ds/v
const YAW_MAX = THREE.MathUtils.degToRad(28); // diseño; pico medido 32
const PITCH_MAX = THREE.MathUtils.degToRad(27);
const PITCH_LOOP = THREE.MathUtils.degToRad(75);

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

export function crearCamino() {
  const puntos = [];
  const P = (x, y, z) => puntos.push(new THREE.Vector3(x, y, z));

  // Salida y cierre forman una sola curva suave (sin quiebro al cerrar el
  // circuito): el último punto enlaza con el primero con radio amplio.
  P(6, 10, 60);
  P(-8, 10, 48);
  P(-22, 11.5, 28);
  P(-32, 13, 6);
  // Curva amplia a la izquierda (banking progresivo).
  P(-36, 14.5, -16);
  P(-30, 15.5, -36);
  P(-16, 15, -50);
  // Picado ancho hacia el suelo entre la hierba y subida gradual: el fondo
  // tiene radio grande para que el yaw no pase de ~32°/s.
  P(0, 13, -59);
  P(16, 9.5, -63);
  P(30, 6.5, -53);
  P(39, 8.5, -38);
  P(43, 13, -22);
  P(44, 17.5, -8);
  // Aproximación al looping: recto, nivelado y en el sentido de vuelo (+Z).
  P(44, 20, 6);
  // Looping completo r=14 en el plano YZ: entrada por abajo avanzando
  // hacia +Z. SIN duplicar el punto de cierre del círculo (eso metía un
  // quiebro de curvatura a la salida). y = cy - r·cos(θ), z = cz + r·sin(θ).
  const cx = 44, cy = 34, cz = 22, r = 14;
  const N = 16;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    P(cx, cy - r * Math.cos(th), cz + r * Math.sin(th));
  }
  // Salida del looping y curva amplia de vuelta a casa.
  P(43, 19, 40);
  P(35, 15.5, 53);
  P(20, 12, 61);

  const curva = new THREE.CatmullRomCurve3(puntos, true, 'centripetal', 0.5);

  // --- Muestreo por arco + suavizado gaussiano de posiciones (σ=4 m) ---
  // Redondea todas las transiciones de curvatura: ninguna maniobra entra
  // ni sale de golpe, tampoco el looping ni el cierre del circuito.
  let pos = [];
  for (let i = 0; i < MUESTRAS; i++) pos.push(curva.getPointAt(i / MUESTRAS));
  let longitud = curva.getLength();
  pos = suavizarVectores(pos, 4 / (longitud / MUESTRAS));
  ({ puntos: pos, longitud } = remuestrear(pos, MUESTRAS));
  const ds = longitud / MUESTRAS;

  // --- Tangentes y curvatura (suavizada, σ=2,5 m) ---
  const tan = [];
  for (let i = 0; i < MUESTRAS; i++) {
    const a = pos[(i - 1 + MUESTRAS) % MUESTRAS];
    const b = pos[(i + 1) % MUESTRAS];
    tan.push(b.clone().sub(a).divideScalar(2 * ds).normalize());
  }
  let dT = [];
  for (let i = 0; i < MUESTRAS; i++) {
    const a = tan[(i - 1 + MUESTRAS) % MUESTRAS];
    const b = tan[(i + 1) % MUESTRAS];
    dT.push(b.clone().sub(a).divideScalar(2 * ds));
  }
  dT = suavizarVectores(dT, 2.5 / ds);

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
    mascaraLoopBruta[i] =
      Math.abs(pos[i].x - cx) < 4 && pos[i].z > cz - r - 4 &&
      pos[i].z < cz + r + 4 && pos[i].y >= 19 ? 1 : 0;
  }
  // Máscara del looping suavizada (σ=6 m): los límites cambian gradualmente.
  const mascaraLoop = suavizarEscalar(mascaraLoopBruta, 6 / ds);

  // --- Velocidad: pendiente + límites físicos de yaw/pitch/aceleración ---
  let velocidad = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porPendiente = 12.5 - tan[i].y * 5; // picado acelera, subida frena
    const limYaw = YAW_MAX / Math.max(0.003, Math.abs(kappaLat[i]));
    const pitchLim = PITCH_MAX + (PITCH_LOOP - PITCH_MAX) * mascaraLoop[i];
    const limPitch = pitchLim / Math.max(0.003, Math.abs(kappaVert[i]));
    const limLat = Math.sqrt(ACEL_LATERAL_MAX / Math.max(0.003, Math.abs(kappaLat[i])));
    velocidad[i] = THREE.MathUtils.clamp(
      Math.min(porPendiente, limYaw, limPitch, limLat), 7, 17);
  }
  velocidad = suavizarEscalar(velocidad, 5 / ds);
  // Aceleración longitudinal REAL: dv <= a·dt = a·ds/v. Pasadas en ambos
  // sentidos para que ningún par de muestras vecinas quede fuera de límite.
  for (let pasada = 0; pasada < 6; pasada++) {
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
    // Sin banking extra en maniobras verticales ni en el looping: ahí
    // manda el transporte paralelo. La máscara suavizada evita escalones.
    let fade = 1 - THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.3) / 0.45, 0, 1);
    fade *= 1 - mascaraLoop[i];
    const roll = Math.atan2(velocidad[i] * velocidad[i] * kappaLat[i], G) * fade;
    rollBruto[i] = THREE.MathUtils.clamp(roll, -ROLL_MAX, ROLL_MAX);
  }
  const rollSuave = suavizarEscalar(rollBruto, 8 / ds); // σ=8 m, sin escalones
  const anticipo = Math.round(6 / ds); // el horizonte se inclina 6 m antes
  const rollFinal = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    rollFinal[i] = rollSuave[(i + anticipo) % MUESTRAS];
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

  // --- Cuaterniones finales: marco transportado + banking sobre el eje ---
  const cuaterniones = [];
  {
    const derecha = new THREE.Vector3(), arribaF = new THREE.Vector3();
    const derechaR = new THREE.Vector3(), arribaR = new THREE.Vector3();
    const mat = new THREE.Matrix4();
    for (let i = 0; i < MUESTRAS; i++) {
      derecha.crossVectors(tan[i], arriba[i]).normalize();
      arribaF.crossVectors(derecha, tan[i]).normalize();
      const cos = Math.cos(rollFinal[i]), sin = Math.sin(rollFinal[i]);
      derechaR.copy(derecha).multiplyScalar(cos).addScaledVector(arribaF, sin);
      arribaR.copy(arribaF).multiplyScalar(cos).addScaledVector(derecha, -sin);
      mat.makeBasis(derechaR, arribaR, tan[i].clone().negate());
      cuaterniones.push(new THREE.Quaternion().setFromRotationMatrix(mat));
    }
  }

  // --- Intensidad de maniobra suavizada para la viñeta anti-mareo ---
  const intensidadBruta = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porRoll = Math.abs(rollFinal[i]) / ROLL_MAX;
    const porVertical = THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.3) / 0.7, 0, 1);
    intensidadBruta[i] = THREE.MathUtils.clamp(Math.max(porRoll, porVertical), 0, 1);
  }
  const intensidad = suavizarEscalar(intensidadBruta, 6 / ds);

  function indice(u) {
    const x = ((u % 1) + 1) % 1 * MUESTRAS;
    const i = Math.floor(x) % MUESTRAS;
    return { i, j: (i + 1) % MUESTRAS, f: x - Math.floor(x) };
  }

  function velocidadEn(u) {
    const { i, j, f } = indice(u);
    return velocidad[i] * (1 - f) + velocidad[j] * f;
  }

  function intensidadEn(u) {
    const { i, j, f } = indice(u);
    return intensidad[i] * (1 - f) + intensidad[j] * f;
  }

  // Pose interpolada entre muestras: continua por construcción, sin estado
  // temporal (dt ya no influye; se mantiene en la firma por compatibilidad).
  function poseEn(u, _dt) {
    const { i, j, f } = indice(u);
    return {
      posicion: pos[i].clone().lerp(pos[j], f),
      cuaternion: cuaterniones[i].clone().slerp(cuaterniones[j], f),
      roll: rollFinal[i] * (1 - f) + rollFinal[j] * f,
    };
  }

  return { curva, longitud, velocidadEn, poseEn, intensidadEn };
}
