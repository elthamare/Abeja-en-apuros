// Altura del terreno de la zona base, compartida por el suelo, la
// escenografía, los insectos que caminan y las manchas de pintura.
// Antes el suelo tenía relieve pero todo se colocaba a y=0, así que los
// elementos flotaban o se enterraban según la onda. Ahora cada objeto
// se asienta en alturaSuelo(x, z) con un pequeño enterrado.
//
// Relieve suave de prado con explanadas aplanadas (a cota 0) donde hay
// edificios, el estanque y el charco, para que las bases grandes no
// queden en cuesta.

function suavizar01(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// Explanadas: [x, z, radioInterior, radioExterior]. Dentro del radio
// interior la cota es 0; entre ambos se funde con el relieve.
const EXPLANADAS = [
  [24, 34, 34, 62], // casa del prado
  [-160, -145, 26, 50], // cobertizo
  [165, 335, 36, 66], // casa de piedra
  [-45, 385, 28, 54], // molino
  [-205, 145, 34, 64], // tractor y remolque
  [10, -205, 62, 96], // estanque y puente
  [-16, -58, 16, 34], // charco
];

function relieveBase(x, z) {
  // Ondulación amplia y baja del prado (periodo ~140 m, amplitud ~1,5 m).
  const dCentro = Math.hypot(x, z - 90);
  const cerca = suavizar01(dCentro / 70);
  let h = (Math.sin(x * 0.045) * Math.cos((z - 90) * 0.05) * 1.35
    + Math.sin(x * 0.013 + 1.7) * Math.cos(z * 0.017 - 0.6) * 0.85) * cerca;
  // Caída lejana hacia las colinas, para que el borde no se lea como mesa.
  h -= Math.max(0, dCentro - 520) * 0.05;
  return h;
}

export function alturaSuelo(x, z) {
  let h = relieveBase(x, z);
  for (const [ex, ez, rInt, rExt] of EXPLANADAS) {
    const d = Math.hypot(x - ex, z - ez);
    if (d < rExt) {
      const f = suavizar01((d - rInt) / (rExt - rInt));
      h = h * f; // cota 0 en la explanada
    }
  }
  return h;
}

// Normal aproximada del terreno (para manchas y sombras que se pegan).
export function normalSuelo(x, z) {
  const e = 1.5;
  const dx = alturaSuelo(x + e, z) - alturaSuelo(x - e, z);
  const dz = alturaSuelo(x, z + e) - alturaSuelo(x, z - e);
  const inv = 1 / Math.hypot(dx, 2 * e, dz);
  return { x: -dx * inv, y: 2 * e * inv, z: -dz * inv };
}
