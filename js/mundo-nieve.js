import * as THREE from 'three';

// Mundo 3: montaña nevada al amanecer (rosa/azul). Descenso de esquí
// hacia el norte entre pinos, telesilla en movimiento al este, gruta de
// hielo, valle norte con looping y regreso subiendo por el flanco oeste
// junto a una cabaña. Todo procedural: texturas de canvas, instancing
// masivo (pinos, cristales, sillas, muñecos...) y sombras falsas, sin
// sombras dinámicas, pensado para Quest. El cielo y la luna los pone
// main; aquí solo van las luces del amanecer.
//
// Ruta con la que encaja el escenario (la define otro módulo):
// descenso (0,116,262) -> eslalon x 25..75, z 235..-240, y 112->56;
// entrada a la gruta (12,50,-300); gruta hasta (-15,42,-480); valle
// con looping en (30,40,-575); regreso por x -140..-210, z -520..225,
// y 45->114, junto a la cabaña de (-150,-500).

function aleatorioSemilla(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Suave 0->1 entre a y b (admite a > b para rampas "hacia el norte").
function suave(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Centro aproximado de la pista de esquí (eslalon x 25..75).
function centroPista(z) {
  return 50 + 25 * Math.sin((235 - z) * 0.011);
}
// Centro aproximado del regreso oeste (x -210..-140).
function centroRegreso(z) {
  return -175 + 35 * Math.sin(z * 0.008 + 1.0);
}
// Eje de la gruta: entra en x=12 y sale en x=-15.
function centroGrutaX(z) {
  return lerp(12, -15, clamp((-300 - z) / 180, 0, 1));
}

// Altura del suelo: LA función con la que se desplaza el suelo visual
// y se asienta todo el escenario.
//   base = 18 + 78 * clamp((z+300)/620, 0, 1)^1.15
//     (z=300 -> 96 arriba de la pista; z=-260 -> ~21 abajo)
//   + ondulación suave de colinas (±3), salvo en el corredor de la
//     pista y en la gruta.
//   Gruta (|x|<30, -480<z<-300): hielo a 34 - (-300-z)*0.06
//     (34 en la entrada, ~23 en la salida), sin ondulación, con
//     rampas de acceso suaves antes de la entrada y tras la salida
//     para que el suelo no dé un escalón en las bocas.
//   Valle norte (z<-480): la base baja de 18 hacia ~14.
function alturaSuelo(x, z) {
  let base = 18 + 78 * Math.pow(clamp((z + 300) / 620, 0, 1), 1.15);
  if (z < -480) base = 14 + 4 * Math.exp((z + 480) / 90);
  const ondulacion = 0.9 * (
    1.6 * Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017 - 0.6)
    + 1.1 * Math.sin((x + z) * 0.011)
    + 0.6 * Math.sin(x * 0.045 - z * 0.03));
  let factorOndulacion = 1;
  if (z > -275 && z < 285) {
    // Corredor de la pista pisada: sin ondulación en el centro.
    factorOndulacion = suave(17, 44, Math.abs(x - centroPista(z)));
  }
  let suelo = base + ondulacion * factorOndulacion;
  // Gruta de hielo y sus rampas de acceso/salida.
  let fLong = 0;
  if (z < -235 && z >= -300) fLong = suave(-235, -300, z);
  else if (z < -300 && z >= -480) fLong = 1;
  else if (z < -480 && z >= -545) fLong = 1 - suave(-480, -545, z);
  if (fLong > 0) {
    const fLat = 1 - suave(30, 62, Math.abs(x));
    const f = fLong * fLat;
    if (f > 0) {
      const hielo = 34 - (-300 - z) * 0.06;
      suelo = lerp(suelo, hielo, f);
    }
  }
  return suelo;
}

// Normal del suelo por diferencias finitas de alturaSuelo.
function normalSuelo(x, z) {
  const e = 1.2;
  const dx = alturaSuelo(x + e, z) - alturaSuelo(x - e, z);
  const dz = alturaSuelo(x, z + e) - alturaSuelo(x, z - e);
  return new THREE.Vector3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
}

export function crearNieve() {
  const grupo = new THREE.Group();
  const rand = aleatorioSemilla(20261226);
  const animables = []; // funciones (t, dt, posRig) => void
  const uniformesTiempo = { uTiempo: { value: 0 } };

  // Colisionables aproximados para impactoPintura (ver al final).
  const colPinos = [];    // {x, z, base, altura, radio}
  const colCristales = []; // {centro: Vector3, radio}
  const colMunecos = [];   // {centro: Vector3, radio}
  const colTorres = [];    // {x, z, base, cima}
  let colCabana = null;    // {x, z, base, giro, mitadX, alto, mitadZ}

  // Sombras falsas: discos alargados hacia el oeste-noroeste (el sol
  // amanece bajo por el este). Se recogen y se instancian al final;
  // las de los pinos van aparte para poder recortarlas con la calidad.
  const sombrasPinosDatos = [];
  const sombrasRestoDatos = [];
  function sombraFalsa(datos, x, z, radio, altura) {
    datos.push([x, z, radio, altura]);
  }

  // --- Texturas procedurales (canvas) ---
  function texturaCanvas(ancho, alto, dibujar, repX = 1, repY = 1) {
    const c = document.createElement('canvas');
    c.width = ancho; c.height = alto;
    dibujar(c.getContext('2d'), ancho, alto);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // Nieve de amanecer: base azul pálido, manchas rosas y azules de
  // deriva, y miles de destellos (puntos brillantes) en la textura.
  const texNieve = texturaCanvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#dbe7f6'; g.fillRect(0, 0, w, h);
    const tonos = ['#c9dcf2', '#e8eefb', '#f3dfe9', '#bcd2ee', '#e2d9f2', '#f7e8e2'];
    for (let i = 0; i < 700; i++) {
      g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
      g.globalAlpha = 0.10 + rand() * 0.26;
      const r = 14 + rand() * 90;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * (0.3 + rand() * 0.5), rand() * 3, 0, 7);
      g.fill();
    }
    // Aristas de deriva: arcos claros con sombra azul debajo.
    for (let i = 0; i < 260; i++) {
      const x = rand() * w, y = rand() * h, r = 18 + rand() * 55;
      g.globalAlpha = 0.20;
      g.strokeStyle = '#a9c2e4'; g.lineWidth = 3 + rand() * 4;
      g.beginPath(); g.arc(x, y + 3, r, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      g.globalAlpha = 0.35;
      g.strokeStyle = '#ffffff'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
    // Grano y destellos de cristal de hielo.
    for (let i = 0; i < 9000; i++) {
      g.globalAlpha = 0.12 + rand() * 0.3;
      g.fillStyle = rand() < 0.5 ? '#ffffff' : '#b7cdea';
      g.fillRect(rand() * w, rand() * h, 2, 2);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * w, y = rand() * h;
      g.globalAlpha = 0.55 + rand() * 0.45;
      g.fillStyle = ['#ffffff', '#c8f2ff', '#ffd9ec'][Math.floor(rand() * 3)];
      g.beginPath(); g.arc(x, y, 0.9 + rand() * 1.5, 0, 7); g.fill();
      if (rand() < 0.3) { // crucecita de destello
        g.globalAlpha *= 0.7;
        g.fillRect(x - 4, y - 0.7, 8, 1.4);
        g.fillRect(x - 0.7, y - 4, 1.4, 8);
      }
    }
    g.globalAlpha = 1;
  }, 42, 54);

  // Pista pisada: nieve compactada más clara, cordoncillo (rayas
  // transversales), dos huellas de esquí serpenteantes y bordes.
  const texPista = texturaCanvas(256, 512, (g, w, h) => {
    g.fillStyle = '#eef3fc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      g.globalAlpha = 0.08 + rand() * 0.16;
      g.fillStyle = rand() < 0.5 ? '#d7e4f6' : '#f9eef2';
      const r = 8 + rand() * 40;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * 0.4, 0, 0, 7);
      g.fill();
    }
    g.globalAlpha = 0.16; g.strokeStyle = '#b9cde9'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 7) { // cordoncillo de la pisanieves
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
    // Huellas de esquí: dos surcos que ondulan a lo largo (eje v).
    [-26, 26].forEach((desplaza) => {
      g.globalAlpha = 0.5; g.strokeStyle = '#9db9dd'; g.lineWidth = 5;
      g.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const x = w / 2 + desplaza + Math.sin(y * 0.02 + desplaza) * 17;
        if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      g.globalAlpha = 0.65; g.strokeStyle = '#ffffff'; g.lineWidth = 1.8;
      g.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const x = w / 2 + desplaza + 4 + Math.sin(y * 0.02 + desplaza) * 17;
        if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    });
    // Marcas de canto y montoncitos laterales.
    for (let i = 0; i < 130; i++) {
      g.globalAlpha = 0.25 + rand() * 0.4;
      g.strokeStyle = rand() < 0.6 ? '#a8c2e2' : '#ffffff';
      g.lineWidth = 2 + rand() * 3;
      const x = 18 + rand() * (w - 36), y = rand() * h;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + (rand() - 0.5) * 22, y + 14, x + (rand() - 0.5) * 30, y + 30);
      g.stroke();
    }
    // Bordes de pista teñidos de azul.
    const borde = g.createLinearGradient(0, 0, w, 0);
    borde.addColorStop(0, 'rgba(90,140,205,0.55)');
    borde.addColorStop(0.09, 'rgba(90,140,205,0)');
    borde.addColorStop(0.91, 'rgba(90,140,205,0)');
    borde.addColorStop(1, 'rgba(90,140,205,0.55)');
    g.globalAlpha = 1; g.fillStyle = borde; g.fillRect(0, 0, w, h);
  }, 1, 46);

  // Hielo de la gruta (suelo): azul profundo con grietas claras.
  const texHieloSuelo = texturaCanvas(512, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#7fc3e8'); grad.addColorStop(0.5, '#a8dcf2');
    grad.addColorStop(1, '#6fb2dd');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      g.globalAlpha = 0.10 + rand() * 0.22;
      g.fillStyle = rand() < 0.5 ? '#e6f7ff' : '#4d93c4';
      const r = 10 + rand() * 60;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * 0.45, rand() * 3, 0, 7);
      g.fill();
    }
    // Grietas ramificadas.
    for (let i = 0; i < 46; i++) {
      let x = rand() * w, y = rand() * h;
      g.globalAlpha = 0.55; g.strokeStyle = '#eaf9ff';
      g.lineWidth = 1 + rand() * 2;
      g.beginPath(); g.moveTo(x, y);
      const pasos = 4 + Math.floor(rand() * 6);
      for (let p = 0; p < pasos; p++) {
        x += (rand() - 0.5) * 90; y += (rand() - 0.5) * 90;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // Burbujas atrapadas.
    for (let i = 0; i < 700; i++) {
      g.globalAlpha = 0.25 + rand() * 0.5;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(rand() * w, rand() * h, 0.8 + rand() * 2.2, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, 2, 10);

  // Pared interior de la gruta: roca azulada con vetas de hielo.
  const texParedGruta = texturaCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#39506e'; g.fillRect(0, 0, w, h);
    const tonos = ['#2c405c', '#476384', '#55779c', '#33496a', '#6b8fb4'];
    for (let i = 0; i < 520; i++) {
      g.globalAlpha = 0.16 + rand() * 0.34;
      g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
      const r = 10 + rand() * 55;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * (0.4 + rand() * 0.7), rand() * 3, 0, 7);
      g.fill();
    }
    // Estratos inclinados.
    for (let y = -40; y < h + 40; y += 26 + rand() * 22) {
      g.globalAlpha = 0.28; g.strokeStyle = '#1e3049'; g.lineWidth = 3 + rand() * 5;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + 16, w * 0.7, y - 12, w, y + 8);
      g.stroke();
    }
    // Vetas y chorretones de hielo brillante.
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      g.globalAlpha = 0.20 + rand() * 0.4;
      g.strokeStyle = rand() < 0.6 ? '#bfe9ff' : '#7fd4f2';
      g.lineWidth = 1.5 + rand() * 4;
      g.beginPath(); g.moveTo(x, rand() * h * 0.5);
      g.quadraticCurveTo(x + (rand() - 0.5) * 26, h * 0.6, x + (rand() - 0.5) * 14, h);
      g.stroke();
    }
    for (let i = 0; i < 500; i++) {
      g.globalAlpha = 0.3 + rand() * 0.6;
      g.fillStyle = '#dff6ff';
      g.beginPath(); g.arc(rand() * w, rand() * h, 0.8 + rand() * 1.8, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, 7, 2);

  // Roca del macizo (clara: el color de vértice la tiñe de nieve
  // arriba y de roca azulada en los flancos).
  const texRoca = texturaCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#aebdd2'; g.fillRect(0, 0, w, h);
    const tonos = ['#93a6c0', '#c3d0e2', '#8296b2', '#d5e0ee', '#768aa6'];
    for (let i = 0; i < 620; i++) {
      g.globalAlpha = 0.16 + rand() * 0.36;
      g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
      const r = 9 + rand() * 52;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * (0.35 + rand() * 0.6), rand() * 3, 0, 7);
      g.fill();
    }
    for (let y = 0; y < h; y += 20 + rand() * 26) {
      g.globalAlpha = 0.30; g.strokeStyle = '#5d708c'; g.lineWidth = 2.5 + rand() * 4;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + 12, w * 0.7, y - 10, w, y + 6);
      g.stroke();
    }
    for (let i = 0; i < 70; i++) { // grietas verticales
      let x = rand() * w, y = rand() * h * 0.6;
      g.globalAlpha = 0.4; g.strokeStyle = '#4c5e78'; g.lineWidth = 1.4 + rand() * 2;
      g.beginPath(); g.moveTo(x, y);
      for (let p = 0; p < 5; p++) { x += (rand() - 0.5) * 22; y += 22 + rand() * 30; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  }, 6, 3);

  // Troncos de la cabaña: filas horizontales con veta y nieve entre
  // juntas; corteza de pino para troncos de árbol.
  const texTroncos = texturaCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#5d3d22'; g.fillRect(0, 0, w, h);
    const altoFila = 46;
    for (let y = 0; y < h; y += altoFila) {
      const grad = g.createLinearGradient(0, y, 0, y + altoFila);
      grad.addColorStop(0, '#8a5f36'); grad.addColorStop(0.35, '#a97644');
      grad.addColorStop(0.8, '#6e4a28'); grad.addColorStop(1, '#402812');
      g.fillStyle = grad; g.fillRect(0, y, w, altoFila);
      for (let v = 0; v < 26; v++) {
        g.globalAlpha = 0.25 + rand() * 0.35;
        g.strokeStyle = rand() < 0.7 ? '#54371c' : '#c08d55';
        g.lineWidth = 1 + rand() * 1.6;
        const vy = y + 5 + rand() * (altoFila - 10);
        g.beginPath(); g.moveTo(0, vy);
        g.bezierCurveTo(w * 0.3, vy + (rand() - 0.5) * 6, w * 0.7, vy + (rand() - 0.5) * 6, w, vy);
        g.stroke();
      }
      if (rand() < 0.8) { // nudo
        const nx = rand() * w, ny = y + altoFila / 2;
        for (let r = 7; r > 1; r -= 2) {
          g.globalAlpha = 0.7; g.strokeStyle = '#452a12'; g.lineWidth = 1.6;
          g.beginPath(); g.ellipse(nx, ny, r * 1.4, r, 0, 0, 7); g.stroke();
        }
      }
      // Nieve posada en la junta superior.
      g.globalAlpha = 0.85; g.fillStyle = '#eef4fd';
      g.beginPath();
      g.ellipse(rand() * w, y + 2, 40 + rand() * 90, 4.5, 0, 0, 7);
      g.fill();
      g.globalAlpha = 0.9; g.fillStyle = '#2e1c0c';
      g.fillRect(0, y + altoFila - 3, w, 3);
    }
    g.globalAlpha = 1;
  }, 2, 1);

  const texCorteza = texturaCanvas(128, 256, (g, w, h) => {
    g.fillStyle = '#4a3319'; g.fillRect(0, 0, w, h);
    for (let x = -8; x < w; x += 15) {
      const anchoP = 11 + rand() * 7;
      g.fillStyle = ['#6b4c2a', '#7a5834', '#5d4226', '#86643c'][Math.floor(rand() * 4)];
      g.beginPath(); g.roundRect(x + 1.5, -6, anchoP, h + 12, 6); g.fill();
      g.fillStyle = 'rgba(255,222,175,0.18)'; g.fillRect(x + 3, 0, 2.4, h);
      g.fillStyle = 'rgba(20,12,5,0.75)'; g.fillRect(x + anchoP - 1, 0, 3.4, h);
      // Nieve pegada en las fisuras.
      for (let i = 0; i < 7; i++) {
        g.fillStyle = 'rgba(238,245,253,0.55)';
        g.beginPath();
        g.ellipse(x + 3 + rand() * anchoP, rand() * h, 2.5, 5 + rand() * 9, 0, 0, 7);
        g.fill();
      }
    }
  }, 2, 3);

  // Ventana cálida de la cabaña con escarcha en las esquinas.
  const texVentana = texturaCanvas(128, 160, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe9b0'); grad.addColorStop(1, '#ff8f30');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const foco = g.createRadialGradient(w * 0.6, h * 0.42, 4, w * 0.6, h * 0.42, 54);
    foco.addColorStop(0, 'rgba(255,252,230,0.95)');
    foco.addColorStop(1, 'rgba(255,252,230,0)');
    g.fillStyle = foco; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(178,66,58,0.9)'; // cortinas
    [0, w].forEach((borde) => {
      const s = borde === 0 ? 1 : -1;
      g.beginPath();
      g.moveTo(borde, 0);
      g.quadraticCurveTo(borde + s * 30, h * 0.3, borde + s * 19, h * 0.72);
      g.quadraticCurveTo(borde + s * 11, h, borde, h);
      g.closePath(); g.fill();
    });
    // Escarcha en esquinas.
    [[0, 0], [w, 0], [0, h], [w, h]].forEach(([cx, cy]) => {
      const esc = g.createRadialGradient(cx, cy, 2, cx, cy, 46);
      esc.addColorStop(0, 'rgba(240,250,255,0.95)');
      esc.addColorStop(1, 'rgba(240,250,255,0)');
      g.fillStyle = esc; g.fillRect(0, 0, w, h);
    });
    g.fillStyle = 'rgba(80,48,20,0.95)';
    g.fillRect(w / 2 - 4, 0, 8, h);
    g.fillRect(0, h / 2 - 4, w, 8);
    g.strokeStyle = 'rgba(80,48,20,0.95)'; g.lineWidth = 11;
    g.strokeRect(0, 0, w, h);
  });

  // Señal de pista: tabla con flecha y círculo de dificultad.
  function texturaSenal(colorCirculo) {
    return texturaCanvas(256, 128, (g, w, h) => {
      g.fillStyle = '#7a5834'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        g.fillStyle = ['#8a653c', '#6e4e2c', '#966f42'][Math.floor(rand() * 3)];
        g.fillRect(0, y, w, 30);
        g.fillStyle = 'rgba(40,24,10,0.8)'; g.fillRect(0, y + 30, w, 2);
      }
      g.fillStyle = '#f4ead5';
      g.beginPath(); // flecha a la derecha
      g.moveTo(96, 44); g.lineTo(176, 44); g.lineTo(176, 26);
      g.lineTo(228, 64); g.lineTo(176, 102); g.lineTo(176, 84);
      g.lineTo(96, 84); g.closePath(); g.fill();
      g.fillStyle = colorCirculo;
      g.beginPath(); g.arc(48, 64, 30, 0, 7); g.fill();
      g.strokeStyle = '#f4ead5'; g.lineWidth = 5;
      g.beginPath(); g.arc(48, 64, 30, 0, 7); g.stroke();
      g.fillStyle = 'rgba(238,245,253,0.9)'; // nieve en el borde alto
      g.fillRect(0, 0, w, 7);
    });
  }

  const texSombra = texturaCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(38,58,104,0.55)');
    grad.addColorStop(0.55, 'rgba(38,58,104,0.30)');
    grad.addColorStop(1, 'rgba(38,58,104,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });

  // Plumaje moteado del búho nival.
  const texBuho = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#f2f4f7'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      g.globalAlpha = 0.25 + rand() * 0.45;
      g.fillStyle = '#5a6472';
      const x = rand() * w, y = rand() * h;
      g.beginPath();
      g.ellipse(x, y, 3 + rand() * 6, 1.8 + rand() * 2.6, (rand() - 0.5) * 0.7, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }, 2, 2);

  // --- Materiales compartidos ---
  const matNieve = new THREE.MeshStandardMaterial({
    map: texNieve, roughness: 0.92, envMapIntensity: 0.35,
  });
  const matNieveLisa = new THREE.MeshStandardMaterial({
    color: 0xe9f1fc, roughness: 0.95, envMapIntensity: 0.3,
  });
  const matMadera = new THREE.MeshStandardMaterial({
    map: texTroncos, bumpMap: texTroncos, bumpScale: 0.6, roughness: 0.95,
  });
  const matMaderaOscura = new THREE.MeshStandardMaterial({
    color: 0x5d3d22, roughness: 0.95,
  });
  const matCorteza = new THREE.MeshStandardMaterial({
    map: texCorteza, bumpMap: texCorteza, bumpScale: 1.2, roughness: 1,
  });
  const matRoca = new THREE.MeshStandardMaterial({
    map: texRoca, bumpMap: texRoca, bumpScale: 0.9, roughness: 1,
    vertexColors: true, side: THREE.DoubleSide,
  });
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0x8b98a8, roughness: 0.45, metalness: 0.75, envMapIntensity: 0.9,
  });
  const matMetalOscuro = new THREE.MeshStandardMaterial({
    color: 0x3c4654, roughness: 0.55, metalness: 0.7, envMapIntensity: 0.7,
  });

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
    _e = new THREE.Euler(), _v = new THREE.Vector3(),
    _esc = new THREE.Vector3(), _col = new THREE.Color();
  // Coloca una instancia de un objeto con base (x,y,z) y giro Y,
  // con desplazamiento/escala/rotación locales.
  function ponerInstancia(mesh, i, x, y, z, giroY, lx, ly, lz, rx, ry, rz, sx, sy, sz) {
    const cos = Math.cos(giroY), sin = Math.sin(giroY);
    _e.set(rx, giroY + ry, rz, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(
      _v.set(x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos),
      _q, _esc.set(sx, sy, sz));
    mesh.setMatrixAt(i, _m);
  }
  function caja(padre, mat, sx, sy, sz, x, y, z, ry = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z); mesh.rotation.y = ry;
    padre.add(mesh);
    return mesh;
  }

  // --- Luces del amanecer: sol cálido bajo por el este + hemisferio
  // azul/rosa (cielo rosa, rebote de nieve azulada). ---
  const sol = new THREE.DirectionalLight(0xffb37a, 2.9);
  sol.position.set(420, 170, 60);
  sol.target.position.set(-60, 30, -220);
  grupo.add(sol, sol.target);
  grupo.add(new THREE.HemisphereLight(0xf2b8c6, 0x5d7fb8, 0.95));
  const rebote = new THREE.DirectionalLight(0x8fb4e8, 0.4);
  rebote.position.set(-260, 200, -320);
  grupo.add(rebote);

  // --- Suelo nevado grande, desplazado con alturaSuelo ---
  const sueloGeo = new THREE.PlaneGeometry(1040, 1280, 156, 192);
  sueloGeo.rotateX(-Math.PI / 2);
  sueloGeo.translate(0, 0, -190); // cubre x -520..520, z -830..450
  {
    const pos = sueloGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, alturaSuelo(pos.getX(i), pos.getZ(i)));
    }
    sueloGeo.computeVertexNormals();
  }
  const suelo = new THREE.Mesh(sueloGeo, matNieve);
  grupo.add(suelo);

  // Disco lejano de nieve que sigue al rig: tapa el borde del suelo
  // principal hasta el horizonte (como en el prado).
  const discoLejano = new THREE.Mesh(
    new THREE.CircleGeometry(920, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc7d6ee, fog: true }));
  discoLejano.position.set(0, 6, -190);
  discoLejano.frustumCulled = false;
  discoLejano.renderOrder = -1;
  grupo.add(discoLejano);
  animables.push((t, dt, posRig) => {
    if (posRig) discoLejano.position.set(posRig.x, 6, posRig.z);
  });

  // Picos lejanos nevados en el borde del mundo (instanciados, con
  // degradado roca->nieve por color de vértice).
  {
    const picoGeo = new THREE.ConeGeometry(1, 1, 7, 4);
    picoGeo.translate(0, 0.5, 0);
    const pos = picoGeo.attributes.position;
    const colores = new Float32Array(pos.count * 3);
    const roca = new THREE.Color(0x5d708c), nieveC = new THREE.Color(0xf3dfe9);
    for (let i = 0; i < pos.count; i++) {
      const f = suave(0.32, 0.78, pos.getY(i));
      _col.copy(roca).lerp(nieveC, f);
      colores.set([_col.r, _col.g, _col.b], i * 3);
    }
    picoGeo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
    const N_PICOS = 52;
    const picos = new THREE.InstancedMesh(picoGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 1, flatShading: true,
      }), N_PICOS);
    picos.frustumCulled = false;
    for (let i = 0; i < N_PICOS; i++) {
      let x, z;
      const lado = i % 4;
      if (lado === 0) { x = -430 - rand() * 110; z = -760 + rand() * 1150; }
      else if (lado === 1) { x = 430 + rand() * 110; z = -760 + rand() * 1150; }
      else if (lado === 2) { x = -520 + rand() * 1040; z = -740 - rand() * 110; }
      else { x = -520 + rand() * 1040; z = 380 + rand() * 90; }
      const alto = 110 + rand() * 130;
      const radio = 95 + rand() * 85;
      _e.set(0, rand() * Math.PI, 0); _q.setFromEuler(_e);
      _m.compose(
        _v.set(x, alturaSuelo(x, z) - 26, z), _q,
        _esc.set(radio, alto, radio * (0.8 + rand() * 0.45)));
      picos.setMatrixAt(i, _m);
      _col.setHSL(0.62 + rand() * 0.05, 0.32, 0.82 + rand() * 0.16);
      picos.setColorAt(i, _col);
    }
    grupo.add(picos);
  }

  // --- Cintas sobre el terreno (pista, regreso, hielo de la gruta) ---
  function cinta(puntos, ancho, yExtra, material) {
    // puntos: [{x, z, ancho?}] de sur a norte; la cinta se asienta con
    // alturaSuelo en cada vértice, un pelo por encima del suelo.
    const posiciones = [], uvs = [], indices = [];
    puntos.forEach((p, i) => {
      const a = p.ancho || ancho;
      const sig = puntos[Math.min(i + 1, puntos.length - 1)];
      const ant = puntos[Math.max(i - 1, 0)];
      let dx = sig.x - ant.x, dz = sig.z - ant.z;
      const largo = Math.hypot(dx, dz) || 1;
      dx /= largo; dz /= largo;
      const px = -dz, pz = dx; // perpendicular horizontal
      [-1, 1].forEach((lado) => {
        const x = p.x + px * lado * a / 2;
        const z = p.z + pz * lado * a / 2;
        posiciones.push(x, alturaSuelo(x, z) + yExtra, z);
        uvs.push(lado < 0 ? 0 : 1, i / (puntos.length - 1));
      });
      if (i > 0) {
        const b = i * 2;
        indices.push(b - 2, b, b - 1, b - 1, b, b + 1);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 1;
    grupo.add(mesh);
    return mesh;
  }

  // Pista de esquí: franja pisada siguiendo el eslalon, estrechándose
  // hacia la boca de la gruta.
  {
    const puntos = [];
    for (let z = 258; z >= -292; z -= 7) {
      let x = centroPista(z);
      if (z < -238) x = lerp(x, 12, suave(-238, -292, z));
      const ancho = lerp(27, 19, suave(-200, -292, z));
      puntos.push({ x, z, ancho });
    }
    cinta(puntos, 27, 0.22, new THREE.MeshStandardMaterial({
      map: texPista, roughness: 0.75, envMapIntensity: 0.45,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
  }
  // Huella tenue del regreso oeste (mismo dibujo, semitransparente).
  {
    const puntos = [];
    for (let z = 232; z >= -522; z -= 9) {
      puntos.push({ x: centroRegreso(z), z, ancho: 11 });
    }
    cinta(puntos, 11, 0.18, new THREE.MeshStandardMaterial({
      map: texPista, roughness: 0.85, transparent: true, opacity: 0.5,
      polygonOffset: true, polygonOffsetFactor: -1, depthWrite: false,
    }));
  }
  // Suelo de hielo pulido dentro de la gruta.
  {
    const puntos = [];
    for (let z = -286; z >= -496; z -= 7) {
      puntos.push({ x: centroGrutaX(z), z, ancho: 50 });
    }
    cinta(puntos, 50, 0.2, new THREE.MeshStandardMaterial({
      map: texHieloSuelo, roughness: 0.14, metalness: 0,
      envMapIntensity: 1.25, emissive: 0x14405e, emissiveIntensity: 0.35,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
  }

  // Banderines de colores a ambos lados de la pista (instanciados).
  {
    const posicionesBand = [];
    for (let z = 242; z >= -236; z -= 19) {
      const cx = centroPista(z);
      posicionesBand.push([cx - 16.5, z], [cx + 16.5, z]);
    }
    const N = posicionesBand.length;
    const paloGeo = new THREE.CylinderGeometry(0.09, 0.11, 5.6, 6);
    paloGeo.translate(0, 2.8, 0);
    const palos = new THREE.InstancedMesh(paloGeo,
      new THREE.MeshStandardMaterial({ color: 0xd84a3a, roughness: 0.6 }), N);
    // Triángulo de banderín (pivote en el palo, punta hacia +X).
    const banderaGeo = new THREE.BufferGeometry();
    banderaGeo.setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0, 2.5, -0.55, 0, 0, -1.25, 0], 3));
    banderaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(
      [0, 1, 1, 0.5, 0, 0], 2));
    banderaGeo.setIndex([0, 1, 2]);
    banderaGeo.computeVertexNormals();
    const banderas = new THREE.InstancedMesh(banderaGeo,
      new THREE.MeshStandardMaterial({
        roughness: 0.7, side: THREE.DoubleSide,
        emissive: 0xffffff, emissiveIntensity: 0.08,
      }), N);
    const coloresBandera = [0xe63946, 0x2a7fd4, 0xff9f1c, 0x2ec46b, 0xc77dff];
    palos.frustumCulled = banderas.frustumCulled = false;
    posicionesBand.forEach(([x, z], i) => {
      const y = alturaSuelo(x, z);
      _q.identity();
      _m.compose(_v.set(x, y - 0.2, z), _q, _esc.set(1, 1, 1));
      palos.setMatrixAt(i, _m);
      // La bandera apunta hacia la pista con un leve giro del viento.
      const haciaPista = x < centroPista(z) ? 0 : Math.PI;
      _e.set(0, haciaPista + (rand() - 0.5) * 0.7, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(x, y + 5.35, z), _q, _esc.set(1, 1, 1));
      banderas.setMatrixAt(i, _m);
      banderas.setColorAt(i, _col.setHex(coloresBandera[i % coloresBandera.length]));
    });
    grupo.add(palos, banderas);
  }

  // --- Pinos nevados instanciados (cientos) ---
  // Tronco instanciado + 4 conos de copa instanciados con degradado
  // verde oscuro -> nieve en las puntas por color de vértice. Se
  // ordenan de más cercano a la ruta a más lejano para que setCalidad
  // recorte primero los lejanos. Dejan pasillo libre en la pista, el
  // regreso oeste, el telesilla, la gruta y el looping del valle.
  const arbolesDesignados = [
    // [x, z, altura] — búho y ardillas viven en estos.
    [-4, -150, 27],   // búho nival, oeste de la pista baja
    [42, 90, 24],     // ardilla, oeste de la pista alta
    [82, -60, 25],    // ardilla, este de la pista (antes del telesilla)
    [-112, 140, 24],  // ardilla, junto al regreso alto
    [-172, -380, 23], // ardilla, junto al regreso bajo
  ];
  let troncosPino, copasPino, totalPinos = 0;
  {
    const lista = arbolesDesignados.map(([x, z, altura]) => ({
      x, z, altura, prioridad: -1,
    }));
    const N_OBJETIVO = 880;
    let intentos = 0;
    while (lista.length < N_OBJETIVO && intentos < N_OBJETIVO * 30) {
      intentos++;
      const zona = rand();
      let x, z;
      if (zona < 0.45) { x = -420 + rand() * 840; z = -270 + rand() * 610; }
      else if (zona < 0.70) { x = -430 + rand() * 360; z = -560 + rand() * 860; }
      else if (zona < 0.85) { x = 90 + rand() * 340; z = -500 + rand() * 800; }
      else { x = -420 + rand() * 840; z = -720 + rand() * 250; }
      // Pasillos libres.
      if (z > -285 && z < 285 && Math.abs(x - centroPista(z)) < 31) continue;
      if (z > -285 && z < 285 && Math.abs(x - 115) < 15) continue; // telesilla
      if (z > -545 && z < 255 && Math.abs(x - centroRegreso(z)) < 29) continue;
      if (Math.abs(x) < 98 && z < -278 && z > -508) continue; // macizo/gruta
      if (Math.abs(x - 12) < 46 && z <= -278 && z > -330) continue; // boca entrada
      if (Math.hypot(x - 30, z + 575) < 78) continue; // looping del valle
      if (Math.hypot(x + 150, z + 500) < 30) continue; // cabaña
      if (Math.hypot(x, z - 262) < 34) continue; // salida del descenso
      // Prioridad = distancia al pasillo más cercano (para la calidad).
      let prioridad = 999;
      if (z > -285 && z < 285) {
        prioridad = Math.min(prioridad,
          Math.abs(x - centroPista(z)), Math.abs(x - 115) + 18);
      }
      if (z > -545 && z < 255) {
        prioridad = Math.min(prioridad, Math.abs(x - centroRegreso(z)));
      }
      prioridad = Math.min(prioridad, Math.hypot(x - 30, z + 575) - 40);
      const altura = 13 + Math.pow(rand(), 1.35) * 17;
      lista.push({ x, z, altura, prioridad });
    }
    lista.sort((a, b) => a.prioridad - b.prioridad);
    totalPinos = lista.length;

    const troncoGeo = new THREE.CylinderGeometry(0.62, 1, 1, 7);
    troncoGeo.translate(0, 0.5, 0);
    troncosPino = new THREE.InstancedMesh(troncoGeo, matCorteza, totalPinos);
    // Cono de copa unitario con nieve en la punta (color de vértice).
    const copaGeo = new THREE.ConeGeometry(1, 1, 9, 4);
    copaGeo.translate(0, 0.5, 0);
    {
      const pos = copaGeo.attributes.position;
      const colores = new Float32Array(pos.count * 3);
      const verde = new THREE.Color(0x173d2c);
      const verdeClaro = new THREE.Color(0x2a5d40);
      const nieveC = new THREE.Color(0xeef4fd);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const ruido = Math.sin(ang * 5 + y * 9) * 0.09;
        _col.copy(verde).lerp(verdeClaro, suave(0, 0.55, y));
        _col.lerp(nieveC, suave(0.52, 0.97, y + ruido));
        colores.set([_col.r, _col.g, _col.b], i * 3);
      }
      copaGeo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
    }
    copasPino = new THREE.InstancedMesh(copaGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.95, envMapIntensity: 0.25,
      }), totalPinos * 4);
    troncosPino.frustumCulled = copasPino.frustumCulled = false;

    lista.forEach((arbol, i) => {
      const { x, z, altura } = arbol;
      const base = alturaSuelo(x, z);
      const radio = altura * 0.215;
      const giro = rand() * Math.PI * 2;
      const inclinacion = (rand() - 0.5) * 0.045;
      _e.set(inclinacion, giro, inclinacion * 0.7); _q.setFromEuler(_e);
      const altoTronco = altura * 0.30;
      _m.compose(_v.set(x, base - 0.6, z), _q,
        _esc.set(0.42 + altura * 0.016, altoTronco + 0.6, 0.42 + altura * 0.016));
      troncosPino.setMatrixAt(i, _m);
      // Tinte por árbol: verdes azulados variados, alguno más nevado.
      const tinte = _col.setHSL(0.38 + rand() * 0.05, 0.32, 0.86 + rand() * 0.2).clone();
      for (let capa = 0; capa < 4; capa++) {
        const f = capa / 3;
        const radioCapa = radio * (1 - f * 0.62);
        const altoCapa = altura * 0.36;
        const yCapa = base + altura * (0.16 + f * 0.60);
        _m.compose(_v.set(x, yCapa, z), _q, _esc.set(radioCapa, altoCapa, radioCapa));
        copasPino.setMatrixAt(i * 4 + capa, _m);
        copasPino.setColorAt(i * 4 + capa, tinte);
      }
      sombraFalsa(sombrasPinosDatos, x, z, radio * 1.05, altura);
      // Colisionables: pinos grandes cercanos a la ruta.
      if (altura > 21 && arbol.prioridad < 80 && colPinos.length < 170) {
        colPinos.push({ x, z, base, altura, radio });
      }
    });
    grupo.add(troncosPino, copasPino);
  }

  // Montículos de nieve y rocas nevadas dispersos (instanciados).
  {
    const N_MONT = 150, N_ROCAS = 90;
    const monticulos = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 12, 8), matNieveLisa, N_MONT);
    const rocaGeo = new THREE.DodecahedronGeometry(1, 0);
    const rocas = new THREE.InstancedMesh(rocaGeo,
      new THREE.MeshStandardMaterial({
        color: 0x7d90ac, roughness: 1, flatShading: true,
      }), N_ROCAS);
    monticulos.frustumCulled = rocas.frustumCulled = false;
    let puestosM = 0, puestosR = 0, intentos = 0;
    while ((puestosM < N_MONT || puestosR < N_ROCAS) && intentos < 4000) {
      intentos++;
      const x = -400 + rand() * 800, z = -700 + rand() * 1040;
      if (z > -285 && z < 285 && Math.abs(x - centroPista(z)) < 24) continue;
      if (z > -545 && z < 255 && Math.abs(x - centroRegreso(z)) < 20) continue;
      if (Math.abs(x) < 80 && z < -285 && z > -500) continue;
      if (Math.hypot(x - 30, z + 575) < 55) continue;
      const y = alturaSuelo(x, z);
      if (puestosM < N_MONT) {
        const r = 2.5 + rand() * 6;
        _e.set(0, rand() * Math.PI, 0); _q.setFromEuler(_e);
        _m.compose(_v.set(x, y - r * 0.18, z), _q,
          _esc.set(r, r * (0.32 + rand() * 0.2), r * (0.8 + rand() * 0.4)));
        monticulos.setMatrixAt(puestosM++, _m);
      } else {
        const r = 1.2 + rand() * 3.2;
        _e.set(rand() * 3, rand() * 3, rand() * 3); _q.setFromEuler(_e);
        _m.compose(_v.set(x, y + r * 0.25, z), _q,
          _esc.set(r, r * 0.75, r));
        rocas.setMatrixAt(puestosR++, _m);
        rocas.setColorAt(puestosR - 1,
          _col.setHSL(0.6, 0.18 + rand() * 0.15, 0.55 + rand() * 0.3));
        sombraFalsa(sombrasRestoDatos, x, z, r * 1.1, r * 1.6);
      }
    }
    monticulos.count = puestosM;
    rocas.count = puestosR;
    grupo.add(monticulos, rocas);
  }

  // --- Telesilla paralelo a la pista por el este (x=115) ---
  // Torres instanciadas, dos cables (tubos finos con comba entre
  // torres), estaciones con rueda motriz y sillas instanciadas por
  // piezas que suben por un lado y bajan por el otro en bucle continuo.
  const sillasTelesilla = [];
  {
    const X_TELESILLA = 115, Z_NORTE = -230, Z_SUR = 230;
    const SEPARACION = 3.2; // semidistancia entre cables
    const alturaCable = (z) => {
      const frac = ((Z_SUR - z) % 57.5) / 57.5;
      const comba = 1.25 * Math.sin(Math.PI * clamp(frac, 0, 1));
      return alturaSuelo(X_TELESILLA, z) + 26 - comba;
    };

    // Torres cada 57,5 m siguiendo la pendiente.
    const torresZ = [];
    for (let z = Z_SUR; z >= Z_NORTE; z -= 57.5) torresZ.push(z);
    const N_TORRES = torresZ.length;
    const posteGeo = new THREE.CylinderGeometry(0.55, 0.95, 1, 10);
    posteGeo.translate(0, 0.5, 0);
    const postes = new THREE.InstancedMesh(posteGeo, matMetal, N_TORRES);
    const travesanos = new THREE.InstancedMesh(
      new THREE.BoxGeometry(9.6, 0.85, 1.1), matMetal, N_TORRES);
    const basesTorre = new THREE.InstancedMesh(
      new THREE.BoxGeometry(4.6, 2.2, 4.6),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b8, roughness: 0.95 }),
      N_TORRES);
    const ruedasTorre = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.95, 0.2, 8, 18), matMetalOscuro, N_TORRES * 2);
    const nieveTravesano = new THREE.InstancedMesh(
      new THREE.BoxGeometry(9.8, 0.45, 1.35), matNieveLisa, N_TORRES);
    [postes, travesanos, basesTorre, ruedasTorre, nieveTravesano]
      .forEach((mesh) => { mesh.frustumCulled = false; grupo.add(mesh); });
    torresZ.forEach((z, i) => {
      const base = alturaSuelo(X_TELESILLA, z);
      const cima = alturaCable(z);
      _q.identity();
      _m.compose(_v.set(X_TELESILLA, base - 1, z), _q,
        _esc.set(1, cima - base - 0.2, 1));
      postes.setMatrixAt(i, _m);
      _m.compose(_v.set(X_TELESILLA, cima - 0.55, z), _q, _esc.set(1, 1, 1));
      travesanos.setMatrixAt(i, _m);
      _m.compose(_v.set(X_TELESILLA, cima - 0.02, z), _q, _esc.set(1, 1, 1));
      nieveTravesano.setMatrixAt(i, _m);
      _m.compose(_v.set(X_TELESILLA, base + 0.4, z), _q, _esc.set(1, 1, 1));
      basesTorre.setMatrixAt(i, _m);
      [-SEPARACION, SEPARACION].forEach((dx, j) => {
        _e.set(0, Math.PI / 2, 0); _q.setFromEuler(_e);
        _m.compose(_v.set(X_TELESILLA + dx, cima - 0.95, z), _q, _esc.set(1, 1, 1));
        ruedasTorre.setMatrixAt(i * 2 + j, _m);
      });
      sombraFalsa(sombrasRestoDatos, X_TELESILLA, z, 3.4, cima - base);
      colTorres.push({ x: X_TELESILLA, z, base, cima });
    });

    // Cables: tubos finos siguiendo la comba entre torres.
    [-SEPARACION, SEPARACION].forEach((dx) => {
      const puntosCable = [];
      for (let z = Z_SUR + 4; z >= Z_NORTE - 4; z -= 8) {
        puntosCable.push(new THREE.Vector3(
          X_TELESILLA + dx, alturaCable(clamp(z, Z_NORTE, Z_SUR)), z));
      }
      const curva = new THREE.CatmullRomCurve3(puntosCable);
      const cable = new THREE.Mesh(
        new THREE.TubeGeometry(curva, 150, 0.1, 5), matMetalOscuro);
      cable.frustumCulled = false;
      grupo.add(cable);
    });

    // Estaciones (arriba y abajo): plataforma, tejadillo nevado y
    // rueda motriz horizontal que gira.
    const ruedasMotrices = [];
    [Z_SUR + 7, Z_NORTE - 7].forEach((zEst) => {
      const est = new THREE.Group();
      const base = alturaSuelo(X_TELESILLA, zEst);
      const cima = alturaCable(clamp(zEst, Z_NORTE, Z_SUR));
      est.position.set(X_TELESILLA, base, zEst);
      caja(est, matMaderaOscura, 17, 1.6, 15, 0, 0.8, 0); // plataforma
      caja(est, matNieveLisa, 17.4, 0.5, 15.4, 0, 1.8, 0);
      [[-7.5, -6], [7.5, -6], [-7.5, 6], [7.5, 6]].forEach(([px, pz]) => {
        const poste = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.5, cima - base + 2.2, 8), matMetal);
        poste.position.set(px, (cima - base + 2.2) / 2, pz);
        est.add(poste);
      });
      // Tejadillo a dos aguas con nieve.
      [-1, 1].forEach((lado) => {
        const faldon = caja(est, matMadera, 10.5, 0.5, 16.5,
          lado * 4.4, cima - base + 3.4, 0);
        faldon.rotation.z = -lado * 0.42;
        const nieveF = caja(est, matNieveLisa, 10.7, 0.55, 16.7,
          lado * 4.4, cima - base + 3.75, 0);
        nieveF.rotation.z = -lado * 0.42;
      });
      const rueda = new THREE.Group();
      const aroRueda = new THREE.Mesh(
        new THREE.TorusGeometry(SEPARACION, 0.42, 10, 28), matMetalOscuro);
      aroRueda.rotation.x = Math.PI / 2;
      rueda.add(aroRueda);
      for (let r = 0; r < 3; r++) { // radios: se ve girar
        const radioRueda = new THREE.Mesh(
          new THREE.BoxGeometry(SEPARACION * 2, 0.34, 0.5), matMetal);
        radioRueda.rotation.y = r * Math.PI / 3;
        rueda.add(radioRueda);
      }
      rueda.position.set(0, cima - base, zEst > 0 ? -7 : 7);
      est.add(rueda);
      ruedasMotrices.push(rueda);
      // Brazo central que sostiene la rueda.
      const brazo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.65, cima - base - 1.5, 8), matMetal);
      brazo.position.set(0, (cima - base) / 2, zEst > 0 ? -7 : 7);
      est.add(brazo);
      grupo.add(est);
      sombraFalsa(sombrasRestoDatos, X_TELESILLA, zEst, 10, cima - base);
    });

    // Sillas: piezas instanciadas (brazo, asiento, respaldo, barra,
    // reposapiés). Local: mirando hacia +Z, origen en el cable.
    const N_SILLAS = 18;
    const coloresSilla = [0xd84a3a, 0x2a7fd4, 0x1fa8a0, 0xf2a81d];
    const matSilla = new THREE.MeshStandardMaterial({
      roughness: 0.55, metalness: 0.25, envMapIntensity: 0.6,
    });
    const piezasSilla = [
      { geo: new THREE.CylinderGeometry(0.1, 0.1, 3.5, 6), mat: matMetalOscuro,
        desplaza: [0, -1.75, 0], escala: [1, 1, 1] },
      { geo: new THREE.BoxGeometry(3.5, 0.3, 1.6), mat: matSilla,
        desplaza: [0, -3.65, 0.1], escala: [1, 1, 1], color: true },
      { geo: new THREE.BoxGeometry(3.5, 1.9, 0.26), mat: matSilla,
        desplaza: [0, -2.75, -0.72], escala: [1, 1, 1], color: true },
      { geo: new THREE.BoxGeometry(3.3, 0.13, 0.13), mat: matMetal,
        desplaza: [0, -2.55, 0.95], escala: [1, 1, 1] },
      { geo: new THREE.BoxGeometry(3.1, 0.12, 0.5), mat: matMetalOscuro,
        desplaza: [0, -4.85, 0.95], escala: [1, 1, 1] },
      { geo: new THREE.BoxGeometry(3.6, 0.34, 0.4), mat: matNieveLisa,
        desplaza: [0, -1.72, -0.72], escala: [1, 1, 1] }, // nieve en el respaldo
    ];
    piezasSilla.forEach((pieza) => {
      pieza.mesh = new THREE.InstancedMesh(pieza.geo, pieza.mat, N_SILLAS);
      pieza.mesh.frustumCulled = false;
      pieza.matrizLocal = new THREE.Matrix4().compose(
        new THREE.Vector3(...pieza.desplaza),
        new THREE.Quaternion(),
        new THREE.Vector3(...pieza.escala));
      if (pieza.color) {
        for (let i = 0; i < N_SILLAS; i++) {
          pieza.mesh.setColorAt(i, _col.setHex(coloresSilla[i % coloresSilla.length]));
        }
      }
      grupo.add(pieza.mesh);
    });
    for (let i = 0; i < N_SILLAS; i++) {
      sillasTelesilla.push({ posicion: new THREE.Vector3() });
    }

    // Bucle: sube por el oeste (x-3,2) hacia el sur, gira en la
    // estación, baja por el este y gira abajo. Longitud por distancia.
    const largoLado = Math.hypot(Z_SUR - Z_NORTE,
      alturaCable(Z_SUR) - alturaCable(Z_NORTE));
    const largoGiro = Math.PI * SEPARACION;
    const largoTotal = 2 * largoLado + 2 * largoGiro;
    const _posSilla = new THREE.Vector3(), _posSilla2 = new THREE.Vector3();
    function posicionEnBucle(d, destino) {
      d = ((d % largoTotal) + largoTotal) % largoTotal;
      if (d < largoLado) { // subiendo hacia el sur (+Z)
        const f = d / largoLado;
        const z = lerp(Z_NORTE, Z_SUR, f);
        destino.set(X_TELESILLA - SEPARACION, alturaCable(z), z);
      } else if (d < largoLado + largoGiro) { // giro en la estación alta
        const a = Math.PI + ((d - largoLado) / largoGiro) * Math.PI;
        destino.set(X_TELESILLA + Math.cos(a) * SEPARACION,
          alturaCable(Z_SUR), Z_SUR + Math.abs(Math.sin(a)) * SEPARACION);
      } else if (d < 2 * largoLado + largoGiro) { // bajando hacia el norte
        const f = (d - largoLado - largoGiro) / largoLado;
        const z = lerp(Z_SUR, Z_NORTE, f);
        destino.set(X_TELESILLA + SEPARACION, alturaCable(z), z);
      } else { // giro en la estación baja
        const a = ((d - 2 * largoLado - largoGiro) / largoGiro) * Math.PI;
        destino.set(X_TELESILLA + Math.cos(a) * SEPARACION,
          alturaCable(Z_NORTE), Z_NORTE - Math.abs(Math.sin(a)) * SEPARACION);
      }
      return destino;
    }
    const _matSilla = new THREE.Matrix4(), _matPieza = new THREE.Matrix4();
    animables.push((t) => {
      const velocidad = 7; // m/s, regular
      for (let i = 0; i < N_SILLAS; i++) {
        const d = (i / N_SILLAS) * largoTotal + t * velocidad;
        posicionEnBucle(d, _posSilla);
        posicionEnBucle(d + 1.2, _posSilla2);
        const giroY = Math.atan2(
          _posSilla2.x - _posSilla.x, _posSilla2.z - _posSilla.z);
        // Balanceo suave de la silla colgando del cable.
        const balanceo = Math.sin(t * 1.15 + i * 1.7) * 0.045;
        const cabeceo = Math.sin(t * 0.9 + i * 2.3) * 0.03;
        _e.set(cabeceo, giroY, balanceo, 'YXZ'); _q.setFromEuler(_e);
        _matSilla.compose(_posSilla, _q, _esc.set(1, 1, 1));
        piezasSilla.forEach((pieza) => {
          _matPieza.multiplyMatrices(_matSilla, pieza.matrizLocal);
          pieza.mesh.setMatrixAt(i, _matPieza);
        });
        sillasTelesilla[i].posicion.set(
          _posSilla.x, _posSilla.y - 3.65, _posSilla.z);
      }
      piezasSilla.forEach((pieza) => {
        pieza.mesh.instanceMatrix.needsUpdate = true;
      });
      ruedasMotrices.forEach((rueda, i) => {
        rueda.rotation.y = (i === 0 ? 1 : -1) * t * velocidad / SEPARACION;
      });
    });
  }

  // --- Gruta de hielo (z -300..-480) ---
  // Macizo rocoso/nevado sobre el corredor con túnel interior: cáscara
  // exterior, pared interior, anillos de roca, cristales emisivos
  // instanciados, estalactitas y arcos de hielo en las bocas. El eje
  // sigue la ruta (x 12 -> -15) con radio libre >= 20 en todo el túnel
  // (radio interior 29, cristales y rocas no bajan de ~21 del eje).
  let destellosGrutaGeo = null;
  {
    const Z_ENTRADA = -300, Z_SALIDA = -480;
    const RADIO_TUNEL = 29;
    const centroY = (z) => alturaSuelo(centroGrutaX(z), z) + 17;

    // Pared interior del túnel (superficie paramétrica que sigue el eje).
    function superficieTunel(zDesde, zHasta, segZ, segA, aDesde, aHasta, punto) {
      const posiciones = [], uvs = [], indices = [], colores = [];
      for (let i = 0; i <= segZ; i++) {
        const fz = i / segZ;
        const z = lerp(zDesde, zHasta, fz);
        for (let j = 0; j <= segA; j++) {
          const fa = j / segA;
          const a = lerp(aDesde, aHasta, fa);
          const [x, y, color] = punto(z, fz, a, fa);
          posiciones.push(x, y, z);
          uvs.push(fa, fz);
          if (color) colores.push(color.r, color.g, color.b);
        }
      }
      for (let i = 0; i < segZ; i++) {
        for (let j = 0; j < segA; j++) {
          const b = i * (segA + 1) + j;
          indices.push(b, b + segA + 1, b + 1, b + 1, b + segA + 1, b + segA + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      if (colores.length) {
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3));
      }
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    const paredInterior = new THREE.Mesh(
      superficieTunel(Z_ENTRADA + 2, Z_SALIDA - 2, 40, 24, -0.62, Math.PI + 0.62,
        (z, fz, a) => [
          centroGrutaX(z) + Math.cos(a) * RADIO_TUNEL,
          centroY(z) + Math.sin(a) * RADIO_TUNEL,
        ]),
      new THREE.MeshStandardMaterial({
        map: texParedGruta, bumpMap: texParedGruta, bumpScale: 1.1,
        roughness: 0.6, envMapIntensity: 0.5,
        emissive: 0x0d3350, emissiveIntensity: 0.5,
        side: THREE.DoubleSide,
      }));
    paredInterior.frustumCulled = false;
    grupo.add(paredInterior);

    // Cáscara exterior del macizo: roca en los flancos, nieve arriba
    // (color de vértice), con ruido para que no sea un tubo perfecto.
    const colorRoca = new THREE.Color(0x7186a4);
    const colorNieveMacizo = new THREE.Color(0xf6e3ec);
    const macizo = new THREE.Mesh(
      superficieTunel(Z_ENTRADA + 9, Z_SALIDA - 9, 38, 26, -0.16, Math.PI + 0.16,
        (z, fz, a) => {
          const perfil = Math.pow(Math.sin(Math.PI * clamp(fz, 0, 1)), 0.5);
          const radio = 49 + 20 * perfil;
          const techo = 87 + 13 * perfil - 9 * fz;
          const ruido = Math.sin(a * 7 + z * 0.11) * 1.7
            + Math.sin(z * 0.23 + a * 3) * 1.3;
          const x = centroGrutaX(z) + Math.cos(a) * (radio + ruido);
          const y = 7 + (techo - 7) * Math.pow(Math.max(Math.sin(a), 0), 0.72)
            + ruido * Math.max(Math.sin(a), 0);
          const fNieve = suave(0.42, 0.85, Math.sin(a) + ruido * 0.03);
          return [x, y, colorRoca.clone().lerp(colorNieveMacizo, fNieve)];
        }),
      matRoca);
    macizo.frustumCulled = false;
    grupo.add(macizo);

    // Frentes de las bocas: anillo entre el arco exterior y el túnel.
    [Z_ENTRADA + 3, Z_SALIDA - 3].forEach((zBoca) => {
      const fz = zBoca > -390 ? 0.04 : 0.96;
      const perfil = Math.pow(Math.sin(Math.PI * fz), 0.5);
      const radioExt = 49 + 20 * perfil;
      const techoExt = 87 + 13 * perfil - 9 * fz;
      const frente = new THREE.Mesh(
        superficieTunel(zBoca, zBoca, 1, 26, -0.1, Math.PI + 0.1, (z, _fz, a) => {
          // _fz interpola entre el arco del túnel y el exterior.
          const xTunel = centroGrutaX(z) + Math.cos(a) * RADIO_TUNEL;
          const yTunel = centroY(z) + Math.sin(a) * RADIO_TUNEL;
          const xExt = centroGrutaX(z) + Math.cos(a) * radioExt;
          const yExt = 7 + (techoExt - 7) * Math.pow(Math.max(Math.sin(a), 0), 0.72);
          const fNieve = suave(0.45, 0.9, Math.sin(a));
          return [
            lerp(xTunel, xExt, _fz), lerp(yTunel, yExt, _fz),
            colorRoca.clone().lerp(colorNieveMacizo, fNieve),
          ];
        }),
        matRoca);
      frente.frustumCulled = false;
      grupo.add(frente);
    });

    // Arcos de hielo legibles en entrada y salida (+ uno interior).
    const matHieloArco = new THREE.MeshStandardMaterial({
      color: 0xbfe9ff, roughness: 0.18, envMapIntensity: 1.3,
      emissive: 0x2a7fa8, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.94,
    });
    [[Z_ENTRADA + 1, 27.5, 2.1], [Z_ENTRADA - 7, 25.5, 1.3],
     [Z_SALIDA - 1, 27.5, 2.1], [Z_SALIDA + 7, 25.5, 1.3]].forEach(([z, radio, tubo]) => {
      const arco = new THREE.Mesh(
        new THREE.TorusGeometry(radio, tubo, 10, 30, Math.PI), matHieloArco);
      arco.position.set(centroGrutaX(z), centroY(z), z);
      arco.scale.y = 1.04;
      grupo.add(arco);
    });

    // Anillos de roca que rodean la ruta (instanciados).
    {
      const anillosZ = [];
      for (let z = Z_ENTRADA - 4; z >= Z_SALIDA + 4; z -= 12) anillosZ.push(z);
      const POR_ANILLO = 13;
      const rocasAnillo = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1, 0),
        new THREE.MeshStandardMaterial({
          roughness: 0.85, flatShading: true, envMapIntensity: 0.4,
        }), anillosZ.length * POR_ANILLO);
      rocasAnillo.frustumCulled = false;
      let idx = 0;
      anillosZ.forEach((z, anillo) => {
        for (let j = 0; j < POR_ANILLO; j++) {
          const a = 0.14 + (j / (POR_ANILLO - 1)) * (Math.PI - 0.28)
            + (anillo % 2) * 0.09;
          const radio = 27.6 + (rand() - 0.5) * 1.6;
          const x = centroGrutaX(z) + Math.cos(a) * radio;
          const y = centroY(z) + Math.sin(a) * radio;
          const escala = 2.6 + rand() * 2.1;
          _e.set(rand() * 3, rand() * 3, a + Math.PI / 2); _q.setFromEuler(_e);
          _m.compose(_v.set(x, y, z + (rand() - 0.5) * 3), _q,
            _esc.set(escala * 1.25, escala * 0.85, escala));
          rocasAnillo.setMatrixAt(idx, _m);
          rocasAnillo.setColorAt(idx,
            _col.setHSL(0.58 + rand() * 0.06, 0.3, 0.42 + rand() * 0.3));
          idx++;
        }
      });
      grupo.add(rocasAnillo);
    }

    // Cristales de hielo emisivos en paredes y suelo (instanciados).
    const N_CRISTALES = 300;
    const cristalGeo = new THREE.OctahedronGeometry(1, 0);
    cristalGeo.scale(0.5, 1, 0.5);
    const cristales = new THREE.InstancedMesh(cristalGeo,
      new THREE.MeshStandardMaterial({
        roughness: 0.15, metalness: 0, envMapIntensity: 1.4,
        emissive: 0x1f7fa8, emissiveIntensity: 0.85, flatShading: true,
        transparent: true, opacity: 0.95,
      }), N_CRISTALES);
    cristales.frustumCulled = false;
    const puntasCristal = new Float32Array(N_CRISTALES * 3);
    const coloresCristal = [0x7fe3ff, 0x4db8f2, 0xa8f0ff, 0x8fb8ff, 0xd8b8ff];
    const _dir = new THREE.Vector3(), _arriba = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N_CRISTALES; i++) {
      const enSuelo = rand() < 0.42;
      const z = Z_ENTRADA - 3 - rand() * (Z_ENTRADA - Z_SALIDA - 6);
      const cx = centroGrutaX(z);
      const sueloZ = alturaSuelo(cx, z);
      let x, y, alto;
      if (enSuelo) {
        // Racimos junto a las paredes, fuera del paso (radio libre).
        const lado = rand() < 0.5 ? -1 : 1;
        x = cx + lado * (18.5 + rand() * 5.5);
        alto = 2.2 + rand() * 5.2;
        y = alturaSuelo(x, z) + alto * 0.42;
        _dir.set(lado * (rand() - 0.5) * 0.5, 1, (rand() - 0.5) * 0.5).normalize();
      } else {
        const a = 0.35 + rand() * (Math.PI - 0.7);
        const radio = 27.8;
        x = cx + Math.cos(a) * radio;
        y = centroY(z) + Math.sin(a) * radio;
        alto = 2.4 + rand() * 4.6;
        // Apuntan hacia dentro y un poco hacia arriba.
        _dir.set(-Math.cos(a) * 0.8, -Math.sin(a) * 0.55 + 0.45,
          (rand() - 0.5) * 0.4).normalize();
        x += _dir.x * alto * 0.32;
        y += _dir.y * alto * 0.32;
      }
      _q.setFromUnitVectors(_arriba, _dir);
      const grosor = 0.55 + rand() * 0.85;
      _m.compose(_v.set(x, y, z), _q, _esc.set(grosor, alto / 2, grosor));
      cristales.setMatrixAt(i, _m);
      cristales.setColorAt(i,
        _col.setHex(coloresCristal[Math.floor(rand() * coloresCristal.length)]));
      puntasCristal.set([
        x + _dir.x * alto * 0.55, y + _dir.y * alto * 0.55, z + _dir.z * alto * 0.55,
      ], i * 3);
      if (alto > 4.6 && colCristales.length < 110) {
        colCristales.push({
          centro: new THREE.Vector3(x, y, z),
          radio: Math.max(grosor * 1.6, alto * 0.42),
        });
      }
    }
    grupo.add(cristales);

    // Destellos en las puntas de los cristales.
    destellosGrutaGeo = new THREE.BufferGeometry();
    destellosGrutaGeo.setAttribute('position',
      new THREE.BufferAttribute(puntasCristal, 3));
    const destellosGruta = new THREE.Points(destellosGrutaGeo,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: uniformesTiempo,
        vertexShader: `
          uniform float uTiempo;
          varying float vBrillo;
          void main(){
            float fase = position.x * 2.7 + position.z * 1.9;
            vBrillo = pow(0.5 + 0.5 * sin(uTiempo * 2.2 + fase), 5.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(150.0 / -mv.z, 0.0, 15.0) * step(0.03, vBrillo);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          varying float vBrillo;
          void main(){
            vec2 c = gl_PointCoord - 0.5;
            float cruz = max(
              smoothstep(0.5, 0.0, abs(c.x) * 6.0) * smoothstep(0.5, 0.0, abs(c.y)),
              smoothstep(0.5, 0.0, abs(c.y) * 6.0) * smoothstep(0.5, 0.0, abs(c.x)));
            gl_FragColor = vec4(vec3(0.65, 0.92, 1.0), cruz * vBrillo);
          }`,
      }));
    destellosGruta.frustumCulled = false;
    grupo.add(destellosGruta);

    // Estalactitas de hielo en el techo y colgando de los arcos.
    {
      const N_EST = 150;
      const estGeo = new THREE.ConeGeometry(1, 1, 7);
      estGeo.rotateX(Math.PI); // punta hacia abajo
      estGeo.translate(0, -0.5, 0); // origen en la base
      const estalactitas = new THREE.InstancedMesh(estGeo,
        new THREE.MeshStandardMaterial({
          color: 0xcfeeff, roughness: 0.22, envMapIntensity: 1.1,
          emissive: 0x1a5a7d, emissiveIntensity: 0.4,
          transparent: true, opacity: 0.92, flatShading: true,
        }), N_EST);
      estalactitas.frustumCulled = false;
      for (let i = 0; i < N_EST; i++) {
        let x, y, z;
        if (i < 26) { // de los arcos de las bocas
          const enEntrada = i % 2 === 0;
          z = enEntrada ? Z_ENTRADA + 1 : Z_SALIDA - 1;
          const a = 0.65 + rand() * (Math.PI - 1.3);
          x = centroGrutaX(z) + Math.cos(a) * 26.5;
          y = centroY(z) + Math.sin(a) * 26.5;
        } else {
          z = Z_ENTRADA - 5 - rand() * (Z_ENTRADA - Z_SALIDA - 10);
          const a = 0.75 + rand() * (Math.PI - 1.5);
          x = centroGrutaX(z) + Math.cos(a) * 28.2;
          y = centroY(z) + Math.sin(a) * 28.2;
        }
        const largo = 3 + rand() * 5.5;
        _e.set((rand() - 0.5) * 0.14, 0, (rand() - 0.5) * 0.14); _q.setFromEuler(_e);
        _m.compose(_v.set(x, y, z), _q,
          _esc.set(0.55 + rand() * 0.8, largo, 0.55 + rand() * 0.8));
        estalactitas.setMatrixAt(i, _m);
      }
      grupo.add(estalactitas);
    }

    // Luz azul falsa de la gruta: solo dos PointLight.
    const lucesGruta = [-352, -432].map((z) => {
      const luz = new THREE.PointLight(0x4dc3f2, 520, 115, 2);
      luz.position.set(centroGrutaX(z), centroY(z) + 6, z);
      grupo.add(luz);
      return luz;
    });
    animables.push((t) => {
      lucesGruta.forEach((luz, i) => {
        luz.intensity = 520 + Math.sin(t * 1.4 + i * 2.4) * 55;
      });
    });

    // Montículos de nieve flanqueando las bocas.
    [[52, -282, 13], [-34, -278, 11], [34, -498, 12], [-58, -494, 13]]
      .forEach(([x, z, r]) => {
        const monton = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), matNieveLisa);
        monton.position.set(x, alturaSuelo(x, z) - r * 0.16, z);
        monton.scale.set(r, r * 0.42, r * 0.85);
        grupo.add(monton);
      });
  }

  // --- Cabaña de madera junto al regreso oeste (-150,-500) ---
  let posicionChimenea = new THREE.Vector3(-150, 40, -500);
  let matVentanaCabana = null;
  {
    const cabana = new THREE.Group();
    const cx = -150, cz = -500;
    const base = alturaSuelo(cx, cz);
    cabana.position.set(cx, base - 0.8, cz);
    cabana.rotation.y = -Math.PI / 2 + 0.18; // fachada hacia el regreso
    const ANCHO = 26, FONDO = 19, ALTO = 11;
    // Cimiento de piedra y muros de troncos.
    caja(cabana, new THREE.MeshStandardMaterial({
      color: 0x7d90ac, roughness: 1, flatShading: true,
    }), ANCHO + 1.6, 3, FONDO + 1.6, 0, 1.5, 0);
    caja(cabana, matMadera, ANCHO, ALTO, FONDO, 0, 3 + ALTO / 2, 0);
    // Esquinas de troncos cruzados.
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      for (let i = 0; i < 6; i++) {
        const troncoEsquina = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.55, 2.6, 8), matMaderaOscura);
        troncoEsquina.rotation.z = Math.PI / 2;
        troncoEsquina.rotation.y = i % 2 ? Math.PI / 2 : 0;
        troncoEsquina.position.set(
          sx * (ANCHO / 2 + 0.3), 4 + i * 1.85, sz * (FONDO / 2 + 0.3));
        cabana.add(troncoEsquina);
      }
    });
    // Tejado a dos aguas con capa gruesa de nieve y carámbanos.
    const yTejado = 3 + ALTO;
    [-1, 1].forEach((lado) => {
      const faldon = caja(cabana, matMaderaOscura, ANCHO + 4.5, 0.6, FONDO / 2 + 3.4,
        0, yTejado + 3.1, lado * (FONDO / 4 + 0.9));
      faldon.rotation.x = lado * 0.62;
      const nieveF = caja(cabana, matNieveLisa, ANCHO + 4.7, 1.15, FONDO / 2 + 3.6,
        0, yTejado + 3.75, lado * (FONDO / 4 + 0.9));
      nieveF.rotation.x = lado * 0.62;
    });
    caja(cabana, matNieveLisa, ANCHO + 4.6, 1.3, 2.6, 0, yTejado + 6.6, 0);
    // Frontones triangulares de troncos.
    [-1, 1].forEach((lado) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([
        -ANCHO / 2, yTejado, lado * FONDO / 2,
        ANCHO / 2, yTejado, lado * FONDO / 2,
        0, yTejado + 6.2, lado * FONDO / 2,
      ], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      geo.computeVertexNormals();
      const fronton = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: texTroncos, roughness: 0.95, side: THREE.DoubleSide,
      }));
      cabana.add(fronton);
    });
    // Carámbanos en los aleros (instanciados).
    {
      const N_CAR = 44;
      const carGeo = new THREE.ConeGeometry(0.22, 1, 6);
      carGeo.rotateX(Math.PI);
      carGeo.translate(0, -0.5, 0);
      const carambanos = new THREE.InstancedMesh(carGeo,
        new THREE.MeshStandardMaterial({
          color: 0xd8f2ff, roughness: 0.2, envMapIntensity: 1.1,
          transparent: true, opacity: 0.9,
        }), N_CAR);
      for (let i = 0; i < N_CAR; i++) {
        const lado = i % 2 ? 1 : -1;
        const x = -ANCHO / 2 - 1.6 + rand() * (ANCHO + 3.2);
        _q.identity();
        _m.compose(_v.set(x, yTejado + 0.1, lado * (FONDO / 2 + 1.55)), _q,
          _esc.set(1, 1.1 + rand() * 2.1, 1));
        carambanos.setMatrixAt(i, _m);
      }
      cabana.add(carambanos);
    }
    // Chimenea de piedra con nieve (el humo va en los efectos).
    caja(cabana, new THREE.MeshStandardMaterial({
      color: 0x6e7f96, roughness: 1, flatShading: true,
    }), 3.4, 9, 3.4, 7.5, yTejado + 5.5, -2);
    caja(cabana, matNieveLisa, 4.1, 0.9, 4.1, 7.5, yTejado + 10.2, -2);
    // Puerta, porche y farol.
    caja(cabana, matMaderaOscura, 4.4, 7.6, 0.5, -4, 6.6, FONDO / 2 + 0.2);
    caja(cabana, new THREE.MeshStandardMaterial({
      color: 0xb83a2e, roughness: 0.7,
    }), 3.7, 6.9, 0.35, -4, 6.4, FONDO / 2 + 0.5);
    const pomo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3, metalness: 0.8 }));
    pomo.position.set(-2.7, 6.3, FONDO / 2 + 0.85);
    cabana.add(pomo);
    caja(cabana, matMaderaOscura, 11, 0.7, 5.5, -4, 10.6, FONDO / 2 + 2.6);
    caja(cabana, matNieveLisa, 11.3, 0.8, 5.8, -4, 11.15, FONDO / 2 + 2.6);
    [[-9, 4.6], [1, 4.6]].forEach(([px, pz]) => {
      const poste = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.4, 7.6, 8), matCorteza);
      poste.position.set(px, 6.6, FONDO / 2 + pz);
      cabana.add(poste);
    });
    const farol = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffd9a0, emissive: 0xffa63d, emissiveIntensity: 2.2,
        roughness: 0.4,
      }));
    farol.position.set(-0.6, 9.4, FONDO / 2 + 1.1);
    cabana.add(farol);
    animables.push((t) => {
      farol.material.emissiveIntensity = 2.1 + Math.sin(t * 7.3) * 0.18
        + Math.sin(t * 13.7) * 0.1;
    });
    // Ventanas cálidas con contraventanas.
    matVentanaCabana = new THREE.MeshStandardMaterial({
      map: texVentana, emissive: 0xffffff, emissiveMap: texVentana,
      emissiveIntensity: 0.85, roughness: 0.2, envMapIntensity: 1.2,
    });
    function ventanaCabana(x, y, z, ry) {
      const v = new THREE.Group();
      v.position.set(x, y, z); v.rotation.y = ry;
      caja(v, matMaderaOscura, 4.1, 5.1, 0.4, 0, 0, 0);
      const cristal = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.4), matVentanaCabana);
      cristal.position.z = 0.24;
      v.add(cristal);
      [-1, 1].forEach((lado) => {
        caja(v, new THREE.MeshStandardMaterial({ color: 0x2e6b4f, roughness: 0.8 }),
          1.5, 4.7, 0.22, lado * 2.9, 0, 0.1);
      });
      caja(v, matNieveLisa, 4.5, 0.55, 0.9, 0, 2.75, 0.15);
      cabana.add(v);
    }
    ventanaCabana(5.5, 8.4, FONDO / 2 + 0.15, 0);
    ventanaCabana(-10, 8.4, FONDO / 2 + 0.15, 0);
    ventanaCabana(ANCHO / 2 + 0.15, 8.4, 0, Math.PI / 2);
    ventanaCabana(-ANCHO / 2 - 0.15, 8.4, 2, -Math.PI / 2);
    ventanaCabana(3, 8.4, -FONDO / 2 - 0.15, Math.PI);
    // Leñera: pila de troncos cortados junto al muro este.
    {
      const N_LENA = 42;
      const lenaGeo = new THREE.CylinderGeometry(0.52, 0.52, 3.6, 8);
      lenaGeo.rotateX(Math.PI / 2);
      const lena = new THREE.InstancedMesh(lenaGeo, matCorteza, N_LENA);
      let idx = 0;
      for (let fila = 0; fila < 5 && idx < N_LENA; fila++) {
        for (let col = 0; col < 9 - fila && idx < N_LENA; col++) {
          _q.identity();
          _m.compose(_v.set(ANCHO / 2 + 2.4, 3.4 + fila * 1.02,
            -6 + col * 1.12 + fila * 0.55), _q, _esc.set(1, 1, 1));
          lena.setMatrixAt(idx++, _m);
        }
      }
      lena.count = idx;
      cabana.add(lena);
      caja(cabana, matNieveLisa, 4.4, 0.7, 10.5, ANCHO / 2 + 2.4, 8.25, -1.8);
    }
    grupo.add(cabana);
    cabana.updateMatrixWorld(true);
    posicionChimenea = cabana.localToWorld(
      new THREE.Vector3(7.5, yTejado + 10.6, -2));
    sombraFalsa(sombrasRestoDatos, cx, cz, 17, 21);
    colCabana = {
      x: cx, z: cz, base: base - 0.8, giro: cabana.rotation.y,
      mitadX: ANCHO / 2 + 1, alto: yTejado + 7, mitadZ: FONDO / 2 + 2.5,
    };

    // Valla de madera con nieve alrededor del claro de la cabaña.
    const N_POSTES_VALLA = 26;
    const postesValla = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.55, 3.4, 0.55), matMaderaOscura, N_POSTES_VALLA);
    const travesanosValla = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.4, 0.28), matMaderaOscura, N_POSTES_VALLA * 2);
    postesValla.frustumCulled = travesanosValla.frustumCulled = false;
    const puntosValla = [];
    for (let i = 0; i < N_POSTES_VALLA; i++) {
      const a = (i / N_POSTES_VALLA) * Math.PI * 2;
      // Hueco en la valla hacia el regreso (oeste).
      const x = cx + Math.cos(a) * 30;
      const z = cz + Math.sin(a) * 25;
      puntosValla.push([x, z, a]);
    }
    puntosValla.forEach(([x, z], i) => {
      const y = alturaSuelo(x, z);
      _e.set((rand() - 0.5) * 0.08, rand() * 0.4, (rand() - 0.5) * 0.08);
      _q.setFromEuler(_e);
      _m.compose(_v.set(x, y + 1.4, z), _q, _esc.set(1, 1, 1));
      postesValla.setMatrixAt(i, _m);
      const [sigX, sigZ] = puntosValla[(i + 1) % N_POSTES_VALLA];
      const largo = Math.hypot(sigX - x, sigZ - z);
      const giro = Math.atan2(sigX - x, sigZ - z) + Math.PI / 2;
      [0.9, 2.1].forEach((alto, j) => {
        _e.set(0, -giro + Math.PI, 0); _q.setFromEuler(_e);
        _m.compose(_v.set((x + sigX) / 2,
          alturaSuelo((x + sigX) / 2, (z + sigZ) / 2) + alto, (z + sigZ) / 2),
          _q, _esc.set(largo, 1, 1));
        travesanosValla.setMatrixAt(i * 2 + j, _m);
      });
    });
    grupo.add(postesValla, travesanosValla);
  }

  // --- Muñecos de nieve (piezas instanciadas entre todos) ---
  {
    const munecos = [
      // [x, z, giro, escala, colorBufanda]
      [-6, -252, 2.6, 1.15, 0xe63946],   // al pie de la pista
      [-128, -478, -1.2, 1.0, 0x2a7fd4], // junto a la cabaña
      [86, 246, 3.4, 1.25, 0x2ec46b],    // arriba, junto al telesilla
      [-58, -548, 0.7, 1.05, 0xff9f1c],  // en el valle norte
      [-196, 196, 1.4, 0.95, 0xc77dff],  // junto al regreso alto
    ];
    const N = munecos.length;
    const esferas = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 16, 12), matNieveLisa, N * 3);
    const zanahorias = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.34, 1.9, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2762e, roughness: 0.7 }), N);
    const ojosMuneco = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.17, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x1c222e, roughness: 0.35 }), N * 5);
    const brazosMuneco = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.15, 3.6, 6), matCorteza, N * 2);
    const bufandas = new THREE.InstancedMesh(
      new THREE.TorusGeometry(1.05, 0.34, 8, 18),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }), N);
    const sombreros = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.95, 1.05, 1.5, 14),
      new THREE.MeshStandardMaterial({ color: 0x2b3444, roughness: 0.85 }), N);
    const alasSombrero = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.65, 1.65, 0.18, 16),
      sombreros.material, N);
    [esferas, zanahorias, ojosMuneco, brazosMuneco, bufandas, sombreros, alasSombrero]
      .forEach((mesh) => { mesh.frustumCulled = false; grupo.add(mesh); });
    munecos.forEach(([x, z, giro, escala, colorBufanda], i) => {
      const base = alturaSuelo(x, z);
      const radios = [2.5, 1.8, 1.25];
      const alturas = [2.0, 5.2, 7.9];
      radios.forEach((r, j) => {
        ponerInstancia(esferas, i * 3 + j, x, base, z, giro,
          0, alturas[j] * escala, 0, 0, 0, 0,
          r * escala, r * escala * 0.94, r * escala);
        colMunecos.push({
          centro: new THREE.Vector3(x, base + alturas[j] * escala, z),
          radio: r * escala,
        });
      });
      // Cara mirando a +Z local.
      ponerInstancia(zanahorias, i, x, base, z, giro,
        0, 7.85 * escala, 1.55 * escala, Math.PI / 2, 0, 0,
        escala, escala, escala);
      [[-0.42, 8.35, 1.08], [0.42, 8.35, 1.08],
       [0, 5.9, 1.68], [0, 4.9, 1.78], [0, 3.9, 1.72]].forEach(([lx, ly, lz], j) => {
        ponerInstancia(ojosMuneco, i * 5 + j, x, base, z, giro,
          lx * escala, ly * escala, lz * escala, 0, 0, 0, escala, escala, escala);
      });
      [-1, 1].forEach((lado, j) => {
        ponerInstancia(brazosMuneco, i * 2 + j, x, base, z, giro,
          lado * 2.6 * escala, 6.1 * escala, 0, 0, 0, lado * 1.05,
          escala, escala, escala);
      });
      ponerInstancia(bufandas, i, x, base, z, giro,
        0, 6.75 * escala, 0, Math.PI / 2, 0, 0, escala, escala, escala);
      bufandas.setColorAt(i, _col.setHex(colorBufanda));
      ponerInstancia(sombreros, i, x, base, z, giro,
        0.18 * escala, 9.45 * escala, 0, 0, 0, 0.16, escala, escala, escala);
      ponerInstancia(alasSombrero, i, x, base, z, giro,
        0.05 * escala, 8.85 * escala, 0, 0, 0, 0.16, escala, escala, escala);
      sombraFalsa(sombrasRestoDatos, x, z, 3.2 * escala, 9 * escala);
    });
  }

  // --- Señales de pista de madera ---
  {
    const senales = [
      // [x, z, giroY, color]
      [20, 250, 2.9, '#2a7fd4'],
      [92, -240, 2.4, '#e63946'],
      [50, -272, 3.6, '#1fa8a0'],
      [-54, -496, 0.4, '#f2a81d'],
      [-116, -462, -1.1, '#2ec46b'],
      [-128, 206, -0.7, '#c77dff'],
    ];
    const N = senales.length;
    const postesSenal = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.32, 0.42, 8.5, 8), matCorteza, N);
    const nievesSenal = new THREE.InstancedMesh(
      new THREE.BoxGeometry(7.4, 0.6, 1.1), matNieveLisa, N);
    postesSenal.frustumCulled = nievesSenal.frustumCulled = false;
    grupo.add(postesSenal, nievesSenal);
    senales.forEach(([x, z, giro, color], i) => {
      const base = alturaSuelo(x, z);
      _q.identity();
      _m.compose(_v.set(x, base + 3.6, z), _q, _esc.set(1, 1, 1));
      postesSenal.setMatrixAt(i, _m);
      const tabla = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 0.45),
        new THREE.MeshStandardMaterial({
          map: texturaSenal(color), roughness: 0.9,
        }));
      tabla.position.set(x, base + 7.4, z);
      tabla.rotation.y = giro;
      grupo.add(tabla);
      _e.set(0, giro, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(x, base + 9.45, z), _q, _esc.set(1, 1, 1));
      nievesSenal.setMatrixAt(i, _m);
      sombraFalsa(sombrasRestoDatos, x, z, 1.6, 9);
    });
  }

  // --- Animales con vida propia (sin escolta: nadie sigue al rig) ---
  const _m2 = new THREE.Matrix4();
  // Instancia anidada: base (x,y,z, giroY, cabeceoX) + parte local.
  function ponerAnidada(mesh, i, x, y, z, giroY, cabeceo,
    lx, ly, lz, rx, ry, rz, sx, sy, sz) {
    _e.set(cabeceo, giroY, 0, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_v.set(x, y, z), _q, _esc.set(1, 1, 1));
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m2.compose(_v.set(lx, ly, lz), _q, _esc.set(sx, sy, sz));
    _m.multiply(_m2);
    mesh.setMatrixAt(i, _m);
  }

  // Zorro blanco que cruza la pista periódicamente.
  {
    const zorro = new THREE.Group();
    const matZorro = new THREE.MeshStandardMaterial({
      color: 0xf4f1ea, roughness: 0.95,
    });
    const matZorroGris = new THREE.MeshStandardMaterial({
      color: 0xc9ccd4, roughness: 0.95,
    });
    const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(0.78, 1.9, 6, 12), matZorro);
    cuerpo.rotation.x = Math.PI / 2;
    cuerpo.scale.set(0.92, 1, 1);
    zorro.add(cuerpo);
    const cabezaZ = new THREE.Group();
    cabezaZ.position.set(0, 0.55, 1.85);
    const craneo = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 11), matZorro);
    craneo.scale.set(0.95, 0.9, 1.05);
    cabezaZ.add(craneo);
    const hocico = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.05, 10), matZorro);
    hocico.rotation.x = Math.PI / 2;
    hocico.position.set(0, -0.14, 0.85);
    cabezaZ.add(hocico);
    const nariz = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.4 }));
    nariz.position.set(0, -0.1, 1.38);
    cabezaZ.add(nariz);
    [-1, 1].forEach((lado) => {
      const oreja = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.72, 8), matZorroGris);
      oreja.position.set(lado * 0.38, 0.62, -0.08);
      oreja.rotation.z = -lado * 0.25;
      cabezaZ.add(oreja);
      const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.25 }));
      ojo.position.set(lado * 0.34, 0.16, 0.52);
      cabezaZ.add(ojo);
    });
    zorro.add(cabezaZ);
    const cola = new THREE.Group();
    cola.position.set(0, 0.25, -1.75);
    const colaMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 1.7, 6, 12), matZorro);
    colaMesh.rotation.x = Math.PI / 2 - 0.35;
    colaMesh.position.z = -1.05;
    colaMesh.scale.set(0.9, 1, 1.15);
    cola.add(colaMesh);
    zorro.add(cola);
    const patasZorro = [];
    [[-0.45, 1.05], [0.45, 1.05], [-0.45, -1.05], [0.45, -1.05]].forEach(([px, pz]) => {
      const pata = new THREE.Group();
      pata.position.set(px, -0.55, pz);
      const muslo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.13, 1.35, 7), matZorroGris);
      muslo.position.y = -0.62;
      pata.add(muslo);
      zorro.add(pata);
      patasZorro.push(pata);
    });
    zorro.scale.setScalar(1.18);
    grupo.add(zorro);
    const sombraZorro = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: texSombra, transparent: true, depthWrite: false, opacity: 0.8,
      }));
    sombraZorro.scale.set(1.7, 1, 1);
    sombraZorro.renderOrder = 1;
    grupo.add(sombraZorro);

    const Z_CRUCE = -40;
    const centroCruce = centroPista(Z_CRUCE);
    animables.push((t) => {
      const periodo = 30;
      const vuelta = Math.floor(t / periodo);
      const fase = t - vuelta * periodo;
      const direccion = vuelta % 2 === 0 ? 1 : -1;
      const enCruce = fase > 2.5 && fase < 10;
      zorro.visible = enCruce;
      sombraZorro.visible = enCruce;
      if (!enCruce) return;
      const u = (fase - 2.5) / 7.5;
      const avance = u + Math.sin(u * Math.PI * 2) * 0.035;
      const x = centroCruce + direccion * lerp(-58, 58, avance);
      const z = Z_CRUCE + Math.sin(u * Math.PI) * 5;
      const sueloZ = alturaSuelo(x, z);
      const galope = t * 11;
      zorro.position.set(x, sueloZ + 1.85 + Math.abs(Math.sin(galope)) * 0.34, z);
      zorro.rotation.set(
        Math.sin(galope) * 0.09,
        Math.atan2(direccion, Math.cos(u * Math.PI) * 0.14), 0);
      patasZorro.forEach((pata, i) => {
        pata.rotation.x = Math.sin(galope + (i % 2) * Math.PI
          + Math.floor(i / 2) * 0.7) * 0.85;
      });
      cabezaZ.rotation.x = Math.sin(galope + 0.8) * 0.1;
      cola.rotation.y = Math.sin(t * 3.4) * 0.3;
      cola.rotation.x = Math.sin(galope) * 0.14;
      sombraZorro.position.set(x - 2.2, sueloZ + 0.3, z - 1.3);
    });
  }

  // Búho nival en un pino junto a la pista, girando la cabeza.
  {
    const [xArbol, zArbol, altoArbol] = arbolesDesignados[0];
    const baseArbol = alturaSuelo(xArbol, zArbol);
    const yRama = baseArbol + altoArbol * 0.62;
    const rama = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.38, 6.4, 7), matCorteza);
    rama.rotation.z = Math.PI / 2 - 0.12;
    rama.position.set(xArbol + 2.7, yRama, zArbol);
    grupo.add(rama);
    const nieveRama = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 0.85), matNieveLisa);
    nieveRama.position.set(xArbol + 2.7, yRama + 0.42, zArbol);
    nieveRama.rotation.z = -0.12;
    grupo.add(nieveRama);

    const buho = new THREE.Group();
    buho.position.set(xArbol + 4.6, yRama + 0.55, zArbol);
    buho.rotation.y = Math.PI / 2; // mirando hacia la pista (+X)
    const matBuho = new THREE.MeshStandardMaterial({
      map: texBuho, roughness: 0.95,
    });
    const cuerpoB = new THREE.Mesh(new THREE.SphereGeometry(1.08, 16, 13), matBuho);
    cuerpoB.scale.set(0.98, 1.28, 0.92);
    cuerpoB.position.y = 1.25;
    buho.add(cuerpoB);
    [-1, 1].forEach((lado) => {
      const ala = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), matBuho);
      ala.scale.set(0.34, 1.05, 0.78);
      ala.position.set(lado * 0.98, 1.15, -0.12);
      ala.rotation.z = lado * 0.16;
      buho.add(ala);
      const pataB = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.16, 0.55, 7),
        new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.7 }));
      pataB.position.set(lado * 0.42, 0.05, 0.25);
      buho.add(pataB);
    });
    const colaB = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.5, 0.3), matBuho);
    colaB.position.set(0, 0.35, -0.82);
    colaB.rotation.x = 0.5;
    buho.add(colaB);
    const cabezaB = new THREE.Group();
    cabezaB.position.y = 2.75;
    const craneoB = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 13), matBuho);
    craneoB.scale.set(1.05, 0.92, 0.95);
    cabezaB.add(craneoB);
    const cara = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 11),
      new THREE.MeshStandardMaterial({ color: 0xfbfcfe, roughness: 0.95 }));
    cara.scale.set(0.92, 0.85, 0.5);
    cara.position.z = 0.52;
    cabezaB.add(cara);
    const ojosBuho = [];
    [-1, 1].forEach((lado) => {
      const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0x2a1c08, roughness: 0.2,
          emissive: 0xf2a81d, emissiveIntensity: 0.55,
        }));
      ojo.position.set(lado * 0.36, 0.14, 0.88);
      cabezaB.add(ojo);
      ojosBuho.push(ojo);
      const penacho = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 7), matBuho);
      penacho.position.set(lado * 0.62, 0.82, -0.05);
      penacho.rotation.z = -lado * 0.4;
      cabezaB.add(penacho);
    });
    const pico = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x3c4654, roughness: 0.5 }));
    pico.rotation.x = Math.PI / 2 + 0.5;
    pico.position.set(0, -0.22, 0.92);
    cabezaB.add(pico);
    buho.add(cabezaB);
    grupo.add(buho);
    animables.push((t) => {
      // Escaneo con paradas: sinos combinados que se quedan mirando.
      cabezaB.rotation.y = 1.12 * Math.sin(t * 0.42)
        + 0.34 * Math.sin(t * 1.31 + 1.2);
      cabezaB.rotation.x = 0.2 * Math.sin(t * 0.83 + 0.6);
      cabezaB.rotation.z = 0.3 * Math.pow(Math.sin(t * 0.57), 3);
      const parpadeo = Math.pow(Math.max(0, Math.sin(t * 1.7)), 24);
      ojosBuho.forEach((ojo) => { ojo.scale.y = 1 - parpadeo * 0.85; });
      cuerpoB.scale.y = 1.28 + Math.sin(t * 2.1) * 0.018;
      buho.rotation.z = Math.sin(t * 0.9) * 0.02;
    });
  }

  // Ciervos/renos pastando en la ladera (cabeza que baja y sube).
  // Cuerpos, patas y cabezas instanciados; solo se actualizan matrices.
  {
    const ciervos = [
      // [x, z, giro, escala]
      [152, 128, -0.7, 1.1], [168, 98, 2.4, 0.95], [142, -178, 0.9, 1.05],
      [-96, 58, 1.8, 1.0], [-112, 16, -2.2, 0.9], [-88, -300, 0.4, 1.08],
    ];
    const N = ciervos.length;
    const matCiervo = new THREE.MeshStandardMaterial({
      color: 0x8a6844, roughness: 0.95,
    });
    const matCiervoClaro = new THREE.MeshStandardMaterial({
      color: 0xcbb59a, roughness: 0.95,
    });
    const matCuernos = new THREE.MeshStandardMaterial({
      color: 0xd8cbb2, roughness: 0.85,
    });
    const cuerpos = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(1.05, 2.7, 6, 12), matCiervo, N);
    const patas = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.15, 3.1, 7), matCiervo, N * 4);
    const cuellos = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.42, 0.58, 2.3, 9), matCiervo, N);
    const cabezas = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.62, 13, 10), matCiervo, N);
    const hocicos = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.34, 0.75, 5, 9), matCiervoClaro, N);
    const orejas = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.24, 0.85, 7), matCiervoClaro, N * 2);
    const cuernos = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.13, 2.5, 6), matCuernos, N * 2);
    const puntasCuerno = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.09, 1.15, 6), matCuernos, N * 4);
    const colas = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.34, 1.1, 8), matCiervoClaro, N);
    const piezasCiervo = [cuerpos, patas, cuellos, cabezas, hocicos,
      orejas, cuernos, puntasCuerno, colas];
    piezasCiervo.forEach((mesh) => { mesh.frustumCulled = false; grupo.add(mesh); });
    const datosCiervo = ciervos.map(([x, z, giro, escala], i) => {
      sombraFalsa(sombrasRestoDatos, x, z, 3.1 * escala, 5.5 * escala);
      return {
        x, z, giro, escala, base: alturaSuelo(x, z),
        fase: rand() * 20, ritmo: 0.3 + rand() * 0.14,
      };
    });
    animables.push((t) => {
      datosCiervo.forEach((ciervo, i) => {
        const { x, z, giro, escala, base, fase } = ciervo;
        const yCuerpo = base + 3.15 * escala;
        // Pastar: baja la cabeza, se queda, la levanta y mira.
        const ciclo = Math.sin(t * ciervo.ritmo + fase);
        const fPasta = suave(-0.25, 0.8, ciclo);
        const cabeceo = lerp(-0.14, 1.04, fPasta);
        const giroCabeza = Math.sin(t * 0.5 + fase * 2) * 0.22 * (1 - fPasta);
        // Cuerpo con respiración y patas fijas.
        ponerAnidada(cuerpos, i, x, yCuerpo, z, giro, 0,
          0, 0, 0, Math.PI / 2, 0, 0,
          escala, escala * (1 + Math.sin(t * 1.6 + fase) * 0.02), escala);
        [[-0.62, 1.2], [0.62, 1.2], [-0.62, -1.25], [0.62, -1.25]]
          .forEach(([px, pz], j) => {
            ponerAnidada(patas, i * 4 + j, x, base, z, giro, 0,
              px * escala, 1.55 * escala, pz * escala, 0, 0, 0,
              escala, escala, escala);
          });
        const meneoCola = Math.sin(t * 4.6 + fase * 3) * 0.45;
        ponerAnidada(colas, i, x, yCuerpo, z, giro, 0,
          0, 0.55 * escala, -2.35 * escala, 2.5, 0, meneoCola,
          escala, escala, escala);
        // Cuello y cabeza en el pivote delantero, con cabeceo de pastar
        // y contra-cabeceo parcial de la cabeza.
        const px = x + Math.sin(giro) * 1.95 * escala;
        const pz = z + Math.cos(giro) * 1.95 * escala;
        const py = yCuerpo + 0.55 * escala;
        const contra = -cabeceo * 0.52;
        ponerAnidada(cuellos, i, px, py, pz, giro + giroCabeza, cabeceo,
          0, 0.72 * escala, 0.5 * escala, 0.62, 0, 0, escala, escala, escala);
        ponerAnidada(cabezas, i, px, py, pz, giro + giroCabeza, cabeceo,
          0, 1.62 * escala, 1.28 * escala, contra, 0, 0,
          escala * 0.92, escala, escala * 1.18);
        ponerAnidada(hocicos, i, px, py, pz, giro + giroCabeza, cabeceo,
          0, 1.4 * escala, 2.12 * escala, Math.PI / 2 + contra, 0, 0,
          escala, escala, escala);
        [-1, 1].forEach((lado, j) => {
          const tiron = Math.pow(Math.max(0,
            Math.sin(t * 2.9 + fase * 5 + j * 2.2)), 10) * 0.55;
          ponerAnidada(orejas, i * 2 + j, px, py, pz, giro + giroCabeza, cabeceo,
            lado * 0.5 * escala, 2.05 * escala, 1.02 * escala,
            contra - 0.3, 0, -lado * (0.85 + tiron), escala, escala, escala);
          ponerAnidada(cuernos, i * 2 + j, px, py, pz, giro + giroCabeza, cabeceo,
            lado * 0.42 * escala, 2.95 * escala, 0.72 * escala,
            contra - 0.55, 0, -lado * 0.38, escala, escala, escala);
          [0, 1].forEach((k) => {
            ponerAnidada(puntasCuerno, i * 4 + j * 2 + k,
              px, py, pz, giro + giroCabeza, cabeceo,
              lado * (0.72 + k * 0.34) * escala,
              (3.35 + k * 0.62) * escala,
              (0.62 - k * 0.3) * escala,
              contra - 0.25 - k * 0.3, 0, -lado * (0.55 + k * 0.25),
              escala, escala, escala);
          });
        });
      });
      piezasCiervo.forEach((mesh) => {
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
  }

  // Ardillas que suben y bajan por los troncos de sus pinos.
  {
    const coloresArdilla = [0xb5652e, 0x8a8f98, 0xc47b3a, 0x9a5a34];
    arbolesDesignados.slice(1).forEach(([xArbol, zArbol, altoArbol], i) => {
      const baseArbol = alturaSuelo(xArbol, zArbol);
      const ardilla = new THREE.Group();
      const matArdilla = new THREE.MeshStandardMaterial({
        color: coloresArdilla[i % coloresArdilla.length], roughness: 0.95,
      });
      const matPanza = new THREE.MeshStandardMaterial({
        color: 0xf2e4cc, roughness: 0.95,
      });
      const cuerpoA = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), matArdilla);
      cuerpoA.scale.set(0.9, 1.15, 0.95);
      ardilla.add(cuerpoA);
      const panza = new THREE.Mesh(new THREE.SphereGeometry(0.44, 11, 9), matPanza);
      panza.scale.set(0.8, 1.05, 0.7);
      panza.position.set(0, -0.08, 0.3);
      ardilla.add(panza);
      const cabezaA = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), matArdilla);
      cabezaA.position.set(0, 0.78, 0.14);
      ardilla.add(cabezaA);
      [-1, 1].forEach((lado) => {
        const orejaA = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 7), matArdilla);
        orejaA.position.set(lado * 0.24, 1.22, 0.08);
        orejaA.rotation.z = -lado * 0.2;
        ardilla.add(orejaA);
        const ojoA = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0x1a120a, roughness: 0.25 }));
        ojoA.position.set(lado * 0.26, 0.86, 0.46);
        ardilla.add(ojoA);
      });
      const colaA = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.34, 8, 14, 2.3), matArdilla);
      colaA.position.set(0, 0.28, -0.62);
      colaA.rotation.set(0.4, Math.PI / 2, 2.2);
      colaA.scale.set(1, 1.25, 1);
      ardilla.add(colaA);
      ardilla.scale.setScalar(1.25);
      grupo.add(ardilla);
      const fase = rand() * 20;
      let inclinacion = -0.5;
      animables.push((t, dt) => {
        const ciclo = t * 0.5 + fase;
        const fAltura = 0.5 + 0.5 * Math.sin(ciclo);
        const subiendo = Math.cos(ciclo) > 0;
        const theta = fase + Math.sin(t * 0.21 + fase * 2) * 2.5;
        const radioTronco = 0.62 + altoArbol * 0.016;
        const y = baseArbol + 3.2 + fAltura * altoArbol * 0.5;
        ardilla.position.set(
          xArbol + Math.cos(theta) * (radioTronco + 0.55), y,
          zArbol + Math.sin(theta) * (radioTronco + 0.55));
        // Pegada al tronco, cabeza arriba al subir y abajo al bajar.
        const objetivo = subiendo ? -0.55 : 0.75;
        inclinacion += (objetivo - inclinacion) * Math.min(1, dt * 3.2);
        ardilla.rotation.set(inclinacion,
          Math.atan2(-Math.cos(theta), -Math.sin(theta)), 0, 'YXZ');
        colaA.rotation.z = 2.2 + Math.sin(t * 5.2 + fase) * 0.22;
      });
    });
  }

  // --- Ambiente: copos cayendo, destellos en la nieve y humo ---
  const N_COPOS = 2600;
  const coposGeo = new THREE.BufferGeometry();
  {
    const posCopos = new Float32Array(N_COPOS * 3);
    const semCopos = new Float32Array(N_COPOS);
    for (let i = 0; i < N_COPOS; i++) {
      posCopos.set([(rand() - 0.5) * 170, (rand() - 0.5) * 95,
        (rand() - 0.5) * 170], i * 3);
      semCopos[i] = rand() * 100;
    }
    coposGeo.setAttribute('position', new THREE.BufferAttribute(posCopos, 3));
    coposGeo.setAttribute('aSemilla', new THREE.BufferAttribute(semCopos, 1));
  }
  const uniformesCopos = {
    uTiempo: uniformesTiempo.uTiempo,
    uCentro: { value: new THREE.Vector3(0, 90, 240) },
  };
  const copos = new THREE.Points(coposGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: uniformesCopos,
    vertexShader: `
      attribute float aSemilla;
      uniform float uTiempo;
      uniform vec3 uCentro;
      varying float vAlfa;
      void main(){
        vec3 p = position;
        float velocidad = 2.1 + fract(aSemilla * 0.37) * 2.3;
        p.y -= mod(uTiempo * velocidad + aSemilla * 37.0, 95.0);
        p.x += uTiempo * 1.15 + sin(uTiempo * 0.9 + aSemilla) * 2.6;
        p.z += cos(uTiempo * 0.72 + aSemilla * 1.7) * 2.2;
        // Caja de copos que envuelve al rig (wrap alrededor de uCentro).
        vec3 caja = vec3(170.0, 95.0, 170.0);
        vec3 rel = mod(p - uCentro + caja * 0.5, caja) - caja * 0.5;
        vec3 mundo = uCentro + rel;
        vAlfa = 0.45 + fract(aSemilla * 0.61) * 0.5;
        vec4 mv = viewMatrix * vec4(mundo, 1.0);
        gl_PointSize = clamp(230.0 / -mv.z, 1.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vAlfa;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.08, d) * vAlfa;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.99), a);
      }`,
  }));
  copos.frustumCulled = false;
  grupo.add(copos);

  // Destellos de la nieve junto a la ruta (parpadeo especular fingido).
  const N_DESTELLOS = 950;
  const destellosGeo = new THREE.BufferGeometry();
  {
    const posDestellos = new Float32Array(N_DESTELLOS * 3);
    for (let i = 0; i < N_DESTELLOS; i++) {
      const zona = rand();
      let x, z;
      if (zona < 0.5) { // pista
        z = 250 - rand() * 500;
        x = centroPista(z) + (rand() - 0.5) * 64;
      } else if (zona < 0.8) { // regreso oeste
        z = 220 - rand() * 740;
        x = centroRegreso(z) + (rand() - 0.5) * 56;
      } else { // valle y cabaña
        x = -190 + rand() * 300;
        z = -620 + rand() * 170;
      }
      posDestellos.set([x, alturaSuelo(x, z) + 0.4, z], i * 3);
    }
    destellosGeo.setAttribute('position',
      new THREE.BufferAttribute(posDestellos, 3));
  }
  const destellos = new THREE.Points(destellosGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: uniformesTiempo,
    vertexShader: `
      uniform float uTiempo;
      varying float vBrillo;
      void main(){
        float fase = position.x * 3.1 + position.z * 2.3;
        vBrillo = pow(0.5 + 0.5 * sin(uTiempo * 2.6 + fase), 7.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(170.0 / -mv.z, 0.0, 13.0) * step(0.03, vBrillo);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vBrillo;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float cruz = max(
          smoothstep(0.5, 0.0, abs(c.x) * 6.0) * smoothstep(0.5, 0.0, abs(c.y)),
          smoothstep(0.5, 0.0, abs(c.y) * 6.0) * smoothstep(0.5, 0.0, abs(c.x)));
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.9), cruz * vBrillo);
      }`,
  }));
  destellos.frustumCulled = false;
  grupo.add(destellos);

  // Humo de la chimenea de la cabaña (puntos suaves que suben y derivan).
  {
    const N_HUMO = 34;
    const humoGeo = new THREE.BufferGeometry();
    const posHumo = new Float32Array(N_HUMO * 3);
    const semHumo = new Float32Array(N_HUMO);
    for (let i = 0; i < N_HUMO; i++) semHumo[i] = i / N_HUMO + rand() * 0.02;
    humoGeo.setAttribute('position', new THREE.BufferAttribute(posHumo, 3));
    humoGeo.setAttribute('aSemilla', new THREE.BufferAttribute(semHumo, 1));
    const humo = new THREE.Points(humoGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTiempo: uniformesTiempo.uTiempo,
        uChimenea: { value: posicionChimenea },
      },
      vertexShader: `
        attribute float aSemilla;
        uniform float uTiempo;
        uniform vec3 uChimenea;
        varying float vFase;
        void main(){
          float fase = fract(uTiempo / 10.0 + aSemilla);
          vFase = fase;
          vec3 p = uChimenea;
          p.y += fase * 21.0;
          p.x += fase * fase * 15.0 + sin(aSemilla * 40.0 + uTiempo * 0.7) * fase * 2.4;
          p.z += fase * fase * 5.0 + cos(aSemilla * 31.0 + uTiempo * 0.55) * fase * 1.8;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((2.2 + fase * 7.5) * 170.0 / -mv.z, 2.0, 76.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vFase;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d)
            * smoothstep(0.0, 0.14, vFase) * (1.0 - vFase) * 0.34;
          vec3 color = mix(vec3(0.92, 0.88, 0.9), vec3(0.78, 0.82, 0.95), vFase);
          gl_FragColor = vec4(color, a);
        }`,
    }));
    humo.frustumCulled = false;
    humo.renderOrder = 6;
    grupo.add(humo);
  }

  // --- Sombras falsas instanciadas (discos alargados al oeste-noroeste,
  // opuestas al sol del amanecer) ---
  function construirSombras(datos, opacidad) {
    const geo = new THREE.CircleGeometry(1, 22);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(geo,
      new THREE.MeshBasicMaterial({
        map: texSombra, transparent: true, depthWrite: false, opacity: opacidad,
      }), Math.max(datos.length, 1));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    const dirX = -0.86, dirZ = -0.5; // hacia donde cae la sombra
    const giroSombra = Math.atan2(-dirZ, dirX);
    datos.forEach(([x, z, radio, altura], i) => {
      const largo = Math.min(altura * 0.85, 36);
      const cx = x + dirX * largo * 0.42;
      const cz = z + dirZ * largo * 0.42;
      _e.set(0, giroSombra, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(cx, alturaSuelo(cx, cz) + 0.3, cz), _q,
        _esc.set(radio + largo * 0.55, 1, radio));
      mesh.setMatrixAt(i, _m);
    });
    mesh.count = datos.length;
    grupo.add(mesh);
    return mesh;
  }
  const sombrasPinos = construirSombras(sombrasPinosDatos, 0.8);
  construirSombras(sombrasRestoDatos, 0.85);

  // --- Impacto de pintura contra colisionables aproximados ---
  // Devuelve {punto, normal} si el punto está dentro de la cabaña, un
  // pino grande cercano, un cristal grande, un muñeco o una torre del
  // telesilla; si no, null. La normal es la de salida aproximada.
  function impactoPintura(punto) {
    if (!punto) return null;
    const resultado = (normal) => ({
      punto: punto.clone(),
      normal: normal.normalize(),
    });
    // Cabaña: caja orientada.
    if (colCabana) {
      const dx = punto.x - colCabana.x, dz = punto.z - colCabana.z;
      const cos = Math.cos(colCabana.giro), sin = Math.sin(colCabana.giro);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const ly = punto.y - colCabana.base;
      if (Math.abs(lx) < colCabana.mitadX && Math.abs(lz) < colCabana.mitadZ
        && ly > 0 && ly < colCabana.alto) {
        const penX = colCabana.mitadX - Math.abs(lx);
        const penZ = colCabana.mitadZ - Math.abs(lz);
        const penY = colCabana.alto - ly; // solo techo, nunca el suelo
        let nx = 0, ny = 0, nz = 0;
        if (penY <= penX && penY <= penZ) ny = 1;
        else if (penX <= penZ) nx = Math.sign(lx) || 1;
        else nz = Math.sign(lz) || 1;
        return resultado(new THREE.Vector3(
          nx * cos + nz * sin, ny, -nx * sin + nz * cos));
      }
    }
    // Torres del telesilla: poste cilíndrico + travesaño.
    for (const torre of colTorres) {
      const dx = punto.x - torre.x, dz = punto.z - torre.z;
      if (Math.abs(dx) < 4.9 && Math.abs(dz) < 1.15
        && Math.abs(punto.y - (torre.cima - 0.55)) < 0.95) {
        return resultado(new THREE.Vector3(0, 1, 0));
      }
      const distH = Math.hypot(dx, dz);
      if (distH < 2.3 && punto.y > torre.base && punto.y < torre.cima) {
        return resultado(distH > 0.01
          ? new THREE.Vector3(dx / distH, 0.08, dz / distH)
          : new THREE.Vector3(1, 0, 0));
      }
    }
    // Pinos grandes cercanos: cono aproximado que se afina con la altura.
    for (const pino of colPinos) {
      const dy = punto.y - pino.base;
      if (dy < 0 || dy > pino.altura) continue;
      const dx = punto.x - pino.x, dz = punto.z - pino.z;
      const distH = Math.hypot(dx, dz);
      const radioAqui = pino.radio * 0.8 * (1 - 0.5 * dy / pino.altura) + 0.4;
      if (distH < radioAqui) {
        return resultado(distH > 0.01
          ? new THREE.Vector3(dx / distH, 0.3 * dy / pino.altura, dz / distH)
          : new THREE.Vector3(0, 1, 0));
      }
    }
    // Cristales grandes y muñecos: esferas aproximadas.
    for (const lista of [colCristales, colMunecos]) {
      for (const esfera of lista) {
        const desplazamiento = new THREE.Vector3().subVectors(punto, esfera.centro);
        const dist = desplazamiento.length();
        if (dist < esfera.radio) {
          return resultado(dist > 0.01
            ? desplazamiento.divideScalar(dist)
            : new THREE.Vector3(0, 1, 0));
        }
      }
    }
    return null;
  }

  // Calidad adaptativa: 0 = todo, 1 = recorte suave, 2 = recorte
  // fuerte. Solo copos, destellos y pinos lejanos (con sus sombras);
  // nunca la estructura ni el telesilla.
  function setCalidad(nivel) {
    const n = nivel === 1 ? 1 : nivel >= 2 ? 2 : 0;
    coposGeo.setDrawRange(0, [N_COPOS, 1400, 600][n]);
    destellosGeo.setDrawRange(0, [N_DESTELLOS, 500, 180][n]);
    if (destellosGrutaGeo) {
      destellosGrutaGeo.setDrawRange(0, [300, 190, 90][n]);
    }
    const nPinos = [totalPinos,
      Math.round(totalPinos * 0.65), Math.round(totalPinos * 0.4)][n];
    troncosPino.count = nPinos;
    copasPino.count = nPinos * 4;
    sombrasPinos.count = Math.min(nPinos, sombrasPinosDatos.length);
  }

  function animar(t, posRig, cuatRig, dt) {
    uniformesTiempo.uTiempo.value = t;
    if (posRig) uniformesCopos.uCentro.value.copy(posRig);
    const paso = dt || 0.016;
    animables.forEach((fn) => fn(t, paso, posRig));
  }

  animar(0, null, null, 0.016); // sillas y animales en su sitio desde el inicio

  return {
    grupo,
    animar,
    setCalidad,
    impactoPintura,
    alturaSuelo,
    normalSuelo,
    sillasTelesilla,
  };
}
