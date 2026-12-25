import * as THREE from 'three';

// Camino de vuelo coreografiado del prado: circuito cerrado con giros suaves,
// un picado, una subida y un looping completo. La curva se construye con
// puntos de control; el looping se inserta como puntos de un círculo vertical
// tangente a la dirección de vuelo para que CatmullRom lo suavice sin tirones.

export function crearCamino() {
  const puntos = [];
  const P = (x, y, z) => puntos.push(new THREE.Vector3(x, y, z));

  // Salida suave entre flores, ganando altura.
  P(0, 9, 58);
  P(-16, 10, 38);
  P(-30, 12, 14);
  // Curva amplia a la izquierda (banking progresivo).
  P(-38, 14, -14);
  P(-30, 16, -40);
  P(-8, 15, -56);
  // Picado hacia el suelo entre la hierba.
  P(14, 11, -62);
  P(30, 5.5, -52);
  // Subida fuerte.
  P(42, 12, -34);
  P(46, 20, -14);
  // Aproximación al looping: recto y nivelado hacia -Z... el looping se
  // hace en el plano YZ avanzando hacia el norte de la escena.
  const cx = 44, cz = 6, r = 11; // centro y radio del looping
  P(cx, 20, cz - r - 14);
  // Círculo vertical completo (entrada por abajo, salida por abajo).
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (i / N) * Math.PI * 2; // empieza abajo
    P(cx, 20 + r + Math.sin(a) * r, cz + Math.cos(a) * r * -1 + r);
  }
  // Salida del looping y curva de vuelta a casa.
  P(38, 18, 34);
  P(24, 13, 52);
  P(10, 10, 60);

  const curva = new THREE.CatmullRomCurve3(puntos, true, 'centripetal', 0.5);
  const longitud = curva.getLength();

  // Velocidad variable: más rápido en picado, más lento arriba del looping.
  // Se calcula por altura y pendiente en cada punto.
  function velocidadEn(u) {
    const p = curva.getPointAt(u);
    const tangente = curva.getTangentAt(u);
    const base = 13;
    const porPendiente = -tangente.y * 7; // picado acelera, subida frena
    return THREE.MathUtils.clamp(base + porPendiente, 7.5, 21);
  }

  // Orientación del rig: mira según tangente, con roll anticipado en giros
  // (el horizonte se inclina antes de girar: anti-mareo) y roll completo
  // durante el looping gracias al vector "arriba" transportado.
  const _pos = new THREE.Vector3(), _tan = new THREE.Vector3(),
    _tanFuturo = new THREE.Vector3(), _arriba = new THREE.Vector3(),
    _derecha = new THREE.Vector3(), _mat = new THREE.Matrix4(),
    _q = new THREE.Quaternion();
  let arribaSuave = new THREE.Vector3(0, 1, 0);

  function poseEn(u, dt) {
    curva.getPointAt(u, _pos);
    curva.getTangentAt(u, _tan);
    // Anticipación: tangente un poco más adelante para inclinar antes.
    curva.getTangentAt((u + 0.012) % 1, _tanFuturo);
    const giro = new THREE.Vector3().crossVectors(_tan, _tanFuturo).y;
    const rollAnticipado = THREE.MathUtils.clamp(giro * 6.5, -0.85, 0.85);

    // Arriba transportado: en el looping, "arriba" gira con la curva.
    // Se aproxima con la normal del plano de giro local.
    _derecha.crossVectors(_tan, arribaSuave).normalize();
    if (_derecha.lengthSq() < 0.001) _derecha.set(1, 0, 0);
    _arriba.crossVectors(_derecha, _tan).normalize();
    // Suavizado temporal para evitar tirones (más rápido en looping).
    const k = 1 - Math.exp(-dt * 7);
    arribaSuave.lerp(_arriba, k).normalize();

    // Base de orientación con roll anticipado aplicado sobre el eje de vuelo.
    _derecha.crossVectors(_tan, arribaSuave).normalize();
    _arriba.crossVectors(_derecha, _tan).normalize();
    const cos = Math.cos(rollAnticipado), sin = Math.sin(rollAnticipado);
    const derechaFinal = _derecha.clone().multiplyScalar(cos).addScaledVector(_arriba, sin);
    const arribaFinal = _arriba.clone().multiplyScalar(cos).addScaledVector(_derecha, -sin);
    _mat.makeBasis(derechaFinal, arribaFinal, _tan.clone().negate());
    _q.setFromRotationMatrix(_mat);
    return { posicion: _pos.clone(), cuaternion: _q.clone(), roll: rollAnticipado };
  }

  // Intensidad de maniobra (0..1) para la viñeta anti-mareo.
  function intensidadEn(u) {
    const tan = curva.getTangentAt(u);
    const futuro = curva.getTangentAt((u + 0.01) % 1);
    const cambio = tan.angleTo(futuro);
    return THREE.MathUtils.clamp(cambio * 4.2, 0, 1);
  }

  return { curva, longitud, velocidadEn, poseEn, intensidadEn };
}
