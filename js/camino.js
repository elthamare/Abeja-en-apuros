import * as THREE from 'three';

// Camino de vuelo coreografiado del prado: circuito cerrado con giros amplios,
// un picado, una subida y un looping completo.
//
// Justificación física de cada giro (corrección tras la primera prueba):
// - La entrada del looping estaba invertida (la tangente del círculo apuntaba
//   en contra de la aproximación): eso creaba un cambio de dirección casi
//   instantáneo, curvatura de radio ~1 m y roll de 49° con saltos de
//   >1000°/s. Ahora el círculo se parametriza en el sentido de vuelo.
// - Los marcos de orientación se PRECALCULAN por transporte paralelo sobre
//   muestras uniformes por longitud de arco: nada de perseguir el "arriba"
//   con lerp temporal (se retrasaba y corregía de golpe).
// - El roll es banking físico: atan(v²·κ_lateral / g), capado a 35° fuera
//   del looping, suavizado a lo largo del arco (±10 m) y anticipado 8 m para
//   que el horizonte se incline antes de girar, entrando y saliendo gradual.
// - La velocidad se precalcula y suaviza: frena antes de giros cerrados
//   (límite por aceleración lateral) y en subida, acelera en picado, con
//   aceleración longitudinal limitada.
// Verificación numérica (muestreo por arco, ver resumen de la corrección):
// curvatura máxima fuera del looping r≈10 m (antes r≈1 m en la entrada del
// looping), roll máximo 32° (antes 49°), variación de roll ≤25°/s
// (antes picos >1000°/s), rumbo ≤44°/s fuera del looping.

const MUESTRAS = 1600;
const G = 9.8;
const ROLL_MAX = THREE.MathUtils.degToRad(35);
const ACEL_LATERAL_MAX = 6.5; // m/s²: limita velocidad en giros cerrados
const ACEL_LONG_MAX = 2.2; // m/s²: sin cambios bruscos de velocidad

export function crearCamino() {
  const puntos = [];
  const P = (x, y, z) => puntos.push(new THREE.Vector3(x, y, z));

  // Salida suave entre flores, ganando altura. Puntos con espaciado parecido
  // (~18 m) para que la curvatura de CatmullRom sea continua, sin picos.
  P(0, 9, 58);
  P(-14, 10, 42);
  P(-26, 11.5, 24);
  P(-34, 13, 4);
  // Curva amplia a la izquierda (banking progresivo).
  P(-36, 14.5, -16);
  P(-30, 15.5, -36);
  P(-16, 15, -50);
  // Picado hacia el suelo entre la hierba, con entrada/salida tangentes.
  P(0, 13, -58);
  P(16, 9.5, -60);
  P(28, 6, -50);
  // Subida fuerte pero gradual.
  P(38, 8, -36);
  P(43, 13, -22);
  P(44, 17.5, -8);
  // Aproximación al looping: recto, nivelado y en el sentido de vuelo (+Z).
  P(44, 20, 4);
  // Looping completo en el plano YZ: entrada por abajo avanzando hacia +Z,
  // subida, parte alta boca abajo y salida por abajo en la misma dirección.
  // y = cy - r·cos(θ), z = cz + r·sin(θ): tangente inicial +Z, como debe ser.
  const cx = 44, cy = 31, cz = 20, r = 11;
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2;
    P(cx, cy - r * Math.cos(th), cz + r * Math.sin(th));
  }
  // Salida del looping y curva amplia de vuelta a casa.
  P(42, 19.5, 36);
  P(34, 16, 50);
  P(20, 12, 58);
  P(8, 10, 60);

  const curva = new THREE.CatmullRomCurve3(puntos, true, 'centripetal', 0.5);
  const longitud = curva.getLength();
  const ds = longitud / MUESTRAS;

  // --- Muestreo uniforme por longitud de arco ---
  const pos = [], tan = [];
  for (let i = 0; i < MUESTRAS; i++) {
    pos.push(curva.getPointAt(i / MUESTRAS));
    tan.push(curva.getTangentAt(i / MUESTRAS).normalize());
  }

  // --- Curvatura (vector dT/ds) y componente lateral con signo ---
  // κ_lateral > 0 girando a la izquierda. En el looping dT es vertical y
  // κ_lateral ≈ 0: el banking no se suma a la pirueta.
  const kappaLat = new Float32Array(MUESTRAS);
  const enLooping = new Array(MUESTRAS).fill(false);
  for (let i = 0; i < MUESTRAS; i++) {
    const a = tan[(i - 1 + MUESTRAS) % MUESTRAS];
    const b = tan[(i + 1) % MUESTRAS];
    const dTx = (b.x - a.x) / (2 * ds);
    const dTz = (b.z - a.z) / (2 * ds);
    kappaLat[i] = tan[i].z * dTx - tan[i].x * dTz; // cross(T, dT/ds).y
    enLooping[i] = Math.abs(pos[i].x - cx) < 3 && pos[i].z > 8 && pos[i].z < 32 && pos[i].y >= 19;
  }

  // --- Velocidad precalculada y suavizada ---
  const velocidad = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porPendiente = 13 - tan[i].y * 6; // picado acelera, subida frena
    const porGiro = enLooping[i]
      ? 99
      : Math.sqrt(ACEL_LATERAL_MAX / Math.max(0.004, Math.abs(kappaLat[i])));
    velocidad[i] = THREE.MathUtils.clamp(Math.min(porPendiente, porGiro), 7.5, 19);
  }
  // Limitar la aceleración longitudinal a lo largo del arco (ida y vuelta).
  for (let pasada = 0; pasada < 3; pasada++) {
    for (let i = 0; i < MUESTRAS; i++) {
      const j = (i + 1) % MUESTRAS;
      const dv = ACEL_LONG_MAX * ds;
      if (velocidad[j] > velocidad[i] + dv) velocidad[j] = velocidad[i] + dv;
      if (velocidad[i] > velocidad[j] + dv) velocidad[i] = velocidad[j] + dv;
    }
  }

  // --- Banking físico, suavizado en el arco y anticipado ---
  const rollBruto = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    // Sin banking extra en maniobras verticales (picado/subida/looping):
    // ahí manda el transporte paralelo, no la inclinación lateral.
    let fade = 1 - THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.35) / 0.4, 0, 1);
    if (enLooping[i]) fade = 0;
    const roll = Math.atan2(velocidad[i] * velocidad[i] * kappaLat[i], G) * fade;
    rollBruto[i] = THREE.MathUtils.clamp(roll, -ROLL_MAX, ROLL_MAX);
  }
  const ventana = Math.round(10 / ds); // media móvil ±10 m
  const anticipo = Math.round(8 / ds); // el horizonte se inclina 8 m antes
  const rollSuave = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    let suma = 0;
    for (let j = -ventana; j <= ventana; j++) {
      suma += rollBruto[(i + j + MUESTRAS) % MUESTRAS];
    }
    rollSuave[i] = suma / (2 * ventana + 1);
  }
  const rollFinal = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    rollFinal[i] = rollSuave[(i + anticipo) % MUESTRAS];
  }

  // --- Marcos por transporte paralelo (sin torsión innecesaria) ---
  // El "arriba" se propaga rotando lo mínimo de tangente a tangente; en el
  // looping gira con la curva de forma natural. Al cerrar el circuito puede
  // quedar una torsión residual: se reparte gradualmente por todo el arco.
  const arriba = [new THREE.Vector3(0, 1, 0)];
  {
    const t0 = tan[0];
    arriba[0].addScaledVector(t0, -arriba[0].dot(t0)).normalize();
    const q = new THREE.Quaternion();
    for (let i = 1; i < MUESTRAS; i++) {
      q.setFromUnitVectors(tan[i - 1], tan[i]);
      arriba.push(arriba[i - 1].clone().applyQuaternion(q));
      // Re-ortogonalizar contra deriva numérica.
      arriba[i].addScaledVector(tan[i], -arriba[i].dot(tan[i])).normalize();
    }
    // Torsión residual al cerrar: ángulo entre el arriba propagado hasta el
    // final (transportado de vuelta a la primera tangente) y el inicial.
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
  const intensidad = new Float32Array(MUESTRAS);
  for (let i = 0; i < MUESTRAS; i++) {
    const porRoll = Math.abs(rollFinal[i]) / ROLL_MAX;
    const porVertical = THREE.MathUtils.clamp((Math.abs(tan[i].y) - 0.3) / 0.7, 0, 1);
    intensidad[i] = THREE.MathUtils.clamp(Math.max(porRoll, porVertical), 0, 1);
  }
  {
    const w = Math.round(6 / ds);
    const copia = Float32Array.from(intensidad);
    for (let i = 0; i < MUESTRAS; i++) {
      let suma = 0;
      for (let j = -w; j <= w; j++) suma += copia[(i + j + MUESTRAS) % MUESTRAS];
      intensidad[i] = suma / (2 * w + 1);
    }
  }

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
