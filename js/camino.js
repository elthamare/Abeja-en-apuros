import * as THREE from 'three';

// Camino de vuelo del prado, rediseñado para la primera versión buena:
// MENOS giros y cada giro con justificación física y entrada larga.
//
// Circuito ovalado tipo estadio, enorme para que las curvas sean lentas:
// - Dos rectas largas (x=±58, z de -72 a 72) unidas por semicírculos de
//   radio 58 m: el rumbo cambia a ~12°/s, sin eses ni cambios de signo
//   de curvatura en todo el recorrido.
// - Una sola pirueta protagonista: el looping (r=17) en mitad de la recta
//   este, con 72 m de aproximación recta y 72 m de salida recta.
// - Un picado suave en la recta oeste (baja de 17 a 11 m y vuelve, en
//   116 m de recorrido): cabeceo máximo ~10°.
// Suavidad (contra los tirones que quedaban):
// - Posiciones suavizadas con gaussiana σ=9 m sobre el arco: la curvatura
//   entra y sale tipo clotoide en todas las transiciones, incluido el
//   cierre del circuito y la entrada/salida del looping.
// - Marcos por transporte paralelo precalculados; banking físico
//   atan(v²·κ/g) con gaussiana σ=13 m anticipada 9 m.
// - Velocidad limitada por yaw ≤17°/s de diseño, pitch ≤13°/s fuera del
//   looping (≤36°/s de diseño dentro), aceleración lateral ≤2,6 m/s² y
//   longitudinal real ≤1,1 m/s² de diseño.
// - Interpolación C1 entre muestras (Hermite en posición, squad en
//   cuaterniones, Catmull-Rom en escalares): la velocidad angular no
//   salta de muestra en muestra, que era un micro-tirón cada ~25 ms.
// Auditoría numérica por arco a velocidad real: ver README.

const MUESTRAS = 5400;
const G = 9.8;
const ROLL_MAX = THREE.MathUtils.degToRad(24);
const ACEL_LATERAL_MAX = 2.6; // m/s²
const ACEL_LONG_MAX = 1.1; // m/s² reales: dv <= a·ds/v
const YAW_MAX = THREE.MathUtils.degToRad(17); // diseño; límite pedido 20
const PITCH_MAX = THREE.MathUtils.degToRad(13); // diseño; límite pedido 15
const PITCH_LOOP = THREE.MathUtils.degToRad(36);

// Geometría del óvalo (la usa también prado.js para el pasillo libre).
export const OVALO = { semiancho: 58, semilargo: 72, altura: 17, loopZ: 0, loopR: 17 };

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

// Puntos densos del óvalo analítico (sin CatmullRom: la forma es exacta y
// el suavizado gaussiano posterior redondea las uniones).
function puntosDelOvalo() {
  const { semiancho: A, semilargo: L, altura: Y, loopZ, loopR: r } = OVALO;
  const puntos = [];
  const P = (x, y, z) => puntos.push(new THREE.Vector3(x, y, z));

  // Recta este, mitad sur: aproximación recta y larga al looping (+Z).
  for (let z = -L; z <= loopZ; z += 2) P(A, Y, z);
  // Looping completo en el plano YZ, entrada por abajo avanzando a +Z:
  // y = Y + r(1-cos θ), z = loopZ + r·sin θ. Sin duplicar el cierre.
  const N_LOOP = 72;
  for (let i = 1; i <= N_LOOP; i++) {
    const th = (i / N_LOOP) * Math.PI * 2;
    P(A, Y + r * (1 - Math.cos(th)), loopZ + r * Math.sin(th));
  }
  // Recta este, mitad norte: salida recta y larga.
  for (let z = loopZ + 2; z <= L; z += 2) P(A, Y, z);
  // Semicírculo norte (radio A): de la recta este a la oeste.
  const N_CURVA = 90;
  for (let i = 1; i <= N_CURVA; i++) {
    const phi = (i / N_CURVA) * Math.PI;
    P(A * Math.cos(phi), Y, L + A * Math.sin(phi));
  }
  // Recta oeste (-Z) con el picado suave: coseno de 116 m de largo,
  // baja 6 m en el centro y vuelve sin quiebros.
  for (let z = L - 2; z >= -L; z -= 2) {
    const bajada = Math.abs(z) < 58 ? 6 * (0.5 + 0.5 * Math.cos(Math.PI * z / 58)) : 0;
    P(-A, Y - bajada, z);
  }
  // Semicírculo sur: cierra el circuito enlazando con el primer punto.
  for (let i = 1; i < N_CURVA; i++) {
    const phi = Math.PI + (i / N_CURVA) * Math.PI;
    P(A * Math.cos(phi), Y, -L + A * Math.sin(phi));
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
    const q = qs[i], qPrev = qs[(i - 1 + M) % M], qNext = qs[(i + 1) % M];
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

export function crearCamino() {
  const { semiancho: A, altura: Y, loopZ, loopR: r } = OVALO;

  // --- Muestreo por arco + suavizado gaussiano de posiciones (σ=9 m) ---
  let { puntos: pos, longitud } = remuestrear(puntosDelOvalo(), MUESTRAS);
  pos = suavizarVectores(pos, 9 / (longitud / MUESTRAS));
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
    mascaraLoopBruta[i] =
      Math.abs(pos[i].x - A) < 7 && Math.abs(pos[i].z - loopZ) < r + 9 &&
      pos[i].y >= Y - 1 ? 1 : 0;
  }
  // Máscara del looping suavizada (σ=9 m): los límites cambian gradualmente.
  const mascaraLoop = suavizarEscalar(mascaraLoopBruta, 9 / ds);

  // --- Velocidad: base agradable + límites físicos estrictos ---
  let velocidad = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porPendiente = 12.5 - tan[i].y * 4; // picado acelera un poco
    const limYaw = YAW_MAX / Math.max(0.002, Math.abs(kappaLat[i]));
    const pitchLim = PITCH_MAX + (PITCH_LOOP - PITCH_MAX) * mascaraLoop[i];
    const limPitch = pitchLim / Math.max(0.002, Math.abs(kappaVert[i]));
    const limLat = Math.sqrt(ACEL_LATERAL_MAX / Math.max(0.002, Math.abs(kappaLat[i])));
    velocidad[i] = THREE.MathUtils.clamp(
      Math.min(porPendiente, limYaw, limPitch, limLat), 8, 13.5);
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
    const roll = Math.atan2(velocidad[i] * velocidad[i] * kappaLat[i], G) * fade;
    rollBruto[i] = THREE.MathUtils.clamp(roll, -ROLL_MAX, ROLL_MAX);
  }
  const rollSuave = suavizarEscalar(rollBruto, 13 / ds); // σ=13 m
  const anticipo = Math.round(9 / ds); // el horizonte se inclina 9 m antes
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
  const intensidadBruta = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porRoll = Math.abs(rollFinal[i]) / ROLL_MAX;
    const porVertical = THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.25) / 0.75, 0, 1);
    intensidadBruta[i] = THREE.MathUtils.clamp(Math.max(porRoll, porVertical), 0, 1);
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

  function intensidadEn(u) {
    const { i, f } = indice(u);
    return THREE.MathUtils.clamp(catmullEscalar(intensidad, i, f), 0, 1);
  }

  // Pose C1: Hermite en posición (tangentes por ds) y squad en orientación.
  // Continua en posición, dirección y velocidad angular: sin micro-tirones
  // entre muestras. dt se mantiene en la firma por compatibilidad.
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
    };
  }

  return { longitud, velocidadEn, poseEn, intensidadEn };
}
