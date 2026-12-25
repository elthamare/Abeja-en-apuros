import * as THREE from 'three';

// Mundo 2: castillo al anochecer. La ruta (definida en otro módulo) entra
// volando por la ventana oeste de la sala a y≈38, sale por el noreste hacia
// la torre, sube en espiral por dentro (radio 17, y40→92, 1,5 vueltas) y
// sale por la ventana este de la torre a y92. Todo el escenario está
// construido para dejar esos pasos libres y legibles: marcos luminosos en
// las ventanas de paso, interior cálido visible y escalera pegada al muro.
// Sin sombras dinámicas; instancing en lo repetido (almenas, árboles,
// escalones, armaduras por piezas) y texturas procedurales en canvas.

function aleatorioSemilla(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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

export function crearCastillo() {
  const grupo = new THREE.Group();
  const rand = aleatorioSemilla(20261226);

  // Colisionables aproximados para la pintura (cajas, esferas, cilindros y
  // conos). Prioridad 0 = piezas pequeñas (armaduras, gárgolas), 1 = muros,
  // 2 = volúmenes grandes; así la mancha cae en lo más específico.
  const colisionables = [];
  const colCaja = (x, y, z, hx, hy, hz, ry = 0, rx = 0, rz = 0, prioridad = 1) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    colisionables.push({
      tipo: 'caja', centro: new THREE.Vector3(x, y, z), hx, hy, hz,
      q, qInv: q.clone().invert(), prioridad,
    });
  };
  const colEsfera = (x, y, z, r, prioridad = 2) =>
    colisionables.push({ tipo: 'esfera', x, y, z, r, prioridad });
  // Cilindro vertical; con rInterior > 0 es una cáscara hueca (la torre):
  // dentro del hueco no hay impacto hasta acercarse al muro.
  const colCilindro = (x, z, r, y0, y1, rInterior = 0, prioridad = 1, huecos = null) =>
    colisionables.push({ tipo: 'cilindro', x, z, r, y0, y1, rInterior, prioridad, huecos });
  const colCono = (x, z, rBase, y0, y1, prioridad = 2) =>
    colisionables.push({ tipo: 'cono', x, z, rBase, y0, y1, prioridad });

  // --- Texturas procedurales ---
  const texPiedraBase = (repX, repY, tonos, mortero) => texturaCanvas(512, 512, (g, w, h) => {
    g.fillStyle = mortero; g.fillRect(0, 0, w, h);
    const filas = 8, altoFila = h / filas;
    for (let f = 0; f < filas; f++) {
      let x = -((f % 2) * 46) - rand() * 20;
      while (x < w) {
        const ancho = 78 + rand() * 58;
        g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
        g.beginPath(); g.roundRect(x + 3, f * altoFila + 3, ancho - 6, altoFila - 6, 7); g.fill();
        g.fillStyle = 'rgba(255,246,225,0.13)';
        g.fillRect(x + 7, f * altoFila + 5, ancho - 14, 5);
        g.fillStyle = 'rgba(12,12,20,0.28)';
        g.fillRect(x + 7, (f + 1) * altoFila - 10, ancho - 14, 5);
        for (let i = 0; i < 42; i++) {
          g.fillStyle = rand() < 0.5 ? 'rgba(20,20,28,0.25)' : 'rgba(235,230,215,0.16)';
          g.fillRect(x + 6 + rand() * (ancho - 12), f * altoFila + 6 + rand() * (altoFila - 12), 2.4, 2.4);
        }
        if (rand() < 0.3) { // musgo en juntas bajas
          g.fillStyle = 'rgba(70,105,55,0.4)';
          g.beginPath();
          g.ellipse(x + 12 + rand() * (ancho - 24), (f + 1) * altoFila - 7, 12 + rand() * 16, 4.5, 0, 0, 7);
          g.fill();
        }
        x += ancho;
      }
    }
  }, repX, repY);
  const tonosPiedra = ['#6f6a72', '#7d7780', '#625e6b', '#857e84', '#595664'];
  const matPiedraMuralla = new THREE.MeshStandardMaterial({
    map: texPiedraBase(14, 2.2, tonosPiedra, '#38363f'), roughness: 1, envMapIntensity: 0.22,
  });
  const matPiedraSala = new THREE.MeshStandardMaterial({
    map: texPiedraBase(9, 4, tonosPiedra, '#38363f'), roughness: 1, envMapIntensity: 0.22,
  });
  const matPiedraTorre = new THREE.MeshStandardMaterial({
    map: texPiedraBase(11, 7, tonosPiedra, '#35333d'), roughness: 1, envMapIntensity: 0.22,
  });
  const matPiedraInterior = new THREE.MeshStandardMaterial({
    map: texPiedraBase(9, 4, ['#7a6a58', '#6b5c4c', '#86755f', '#5f5145'], '#3a3128'),
    roughness: 1, envMapIntensity: 0.15,
  });
  const matPiedraInteriorTorre = new THREE.MeshStandardMaterial({
    map: texPiedraBase(11, 7, ['#6e6053', '#5f5247', '#7a6a59', '#54483e'], '#332b24'),
    roughness: 1, envMapIntensity: 0.15,
  });
  const matPiedraClara = new THREE.MeshStandardMaterial({
    map: texPiedraBase(3, 1.4, ['#948c92', '#857e88', '#a29aa0'], '#4a4650'),
    roughness: 0.95, envMapIntensity: 0.25,
  });
  const matGargola = new THREE.MeshStandardMaterial({ color: 0x55525e, roughness: 1, envMapIntensity: 0.2 });

  const texPizarra = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#232733'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 30) {
      for (let x = -24; x < w; x += 42) {
        const ox = x + ((y / 30) % 2) * 21;
        g.fillStyle = ['#39415a', '#313a52', '#424c68', '#2b3349', '#3d4663'][Math.floor(rand() * 5)];
        g.beginPath(); g.roundRect(ox + 2, y + 2, 38, 32, 5); g.fill();
        g.fillStyle = 'rgba(200,215,255,0.16)'; g.fillRect(ox + 5, y + 4, 32, 4);
        g.fillStyle = 'rgba(5,8,16,0.55)'; g.fillRect(ox + 2, y + 28, 38, 5);
        for (let i = 0; i < 8; i++) {
          g.fillStyle = rand() < 0.5 ? 'rgba(10,14,24,0.4)' : 'rgba(190,205,240,0.18)';
          g.fillRect(ox + 4 + rand() * 32, y + 5 + rand() * 22, 2, 2);
        }
      }
    }
  }, 8, 3);
  const matPizarra = new THREE.MeshStandardMaterial({
    map: texPizarra, bumpMap: texPizarra, bumpScale: 0.7, roughness: 0.85,
    envMapIntensity: 0.4, side: THREE.DoubleSide,
  });

  const texMadera = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5d4023'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 42) {
      g.fillStyle = ['#6e4c2a', '#634326', '#78552f', '#5a3d22'][Math.floor(rand() * 4)];
      g.fillRect(x, 0, 40, h);
      g.fillStyle = 'rgba(255,220,175,0.13)'; g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(25,15,6,0.9)'; g.fillRect(x + 40, 0, 2, h);
      for (let i = 0; i < 8; i++) {
        g.strokeStyle = rand() < 0.7 ? 'rgba(40,25,10,0.45)' : 'rgba(120,86,48,0.5)';
        g.lineWidth = 1.4;
        const vx = x + 5 + rand() * 30;
        g.beginPath(); g.moveTo(vx, 0);
        g.bezierCurveTo(vx + 3, h * 0.3, vx - 3, h * 0.65, vx, h); g.stroke();
      }
      if (rand() < 0.7) {
        const nx = x + 9 + rand() * 20, ny = rand() * h;
        for (let r = 6; r > 1; r -= 1.8) {
          g.strokeStyle = 'rgba(35,20,8,0.75)'; g.lineWidth = 1.4;
          g.beginPath(); g.ellipse(nx, ny, r * 0.75, r, 0, 0, 7); g.stroke();
        }
      }
    }
  }, 2, 1);
  const matMadera = new THREE.MeshStandardMaterial({
    map: texMadera, bumpMap: texMadera, bumpScale: 0.4, roughness: 0.95, envMapIntensity: 0.2,
  });
  const matMaderaOscura = new THREE.MeshStandardMaterial({
    map: texMadera, color: 0x9a7a5c, roughness: 1, envMapIntensity: 0.15,
  });

  const texSueloSala = texturaCanvas(256, 256, (g, w, h) => {
    const n = 4, t = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = (i + j) % 2 ? '#7d6a58' : '#4e4238';
      g.fillRect(i * t, j * t, t, t);
      g.fillStyle = 'rgba(255,235,200,0.10)';
      g.fillRect(i * t + 3, j * t + 3, t - 6, 5);
      for (let k = 0; k < 60; k++) {
        g.fillStyle = rand() < 0.5 ? 'rgba(20,14,10,0.28)' : 'rgba(240,225,195,0.14)';
        g.fillRect(i * t + rand() * t, j * t + rand() * t, 2.2, 2.2);
      }
    }
    g.strokeStyle = 'rgba(18,12,8,0.85)'; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * t); g.lineTo(w, i * t); g.stroke();
    }
  }, 10, 7);
  const matSueloSala = new THREE.MeshStandardMaterial({
    map: texSueloSala, roughness: 0.6, envMapIntensity: 0.55,
  });

  const texAdoquin = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#2e2c30'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rand() * w, y = rand() * h, r = 13 + rand() * 15;
      g.fillStyle = ['#55525a', '#48454e', '#605c64', '#3f3d45'][Math.floor(rand() * 4)];
      g.beginPath(); g.ellipse(x, y, r, r * 0.78, rand() * 3, 0, 7); g.fill();
      g.fillStyle = 'rgba(220,225,255,0.10)';
      g.beginPath(); g.ellipse(x - r * 0.25, y - r * 0.3, r * 0.55, r * 0.3, 0, 0, 7); g.fill();
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = 'rgba(80,110,60,0.35)';
      g.beginPath(); g.arc(rand() * w, rand() * h, 1 + rand() * 3, 0, 7); g.fill();
    }
  }, 26, 20);
  const matAdoquin = new THREE.MeshStandardMaterial({ map: texAdoquin, roughness: 1, envMapIntensity: 0.18 });

  const texHierba = texturaCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#223d24'; g.fillRect(0, 0, w, h);
    const tonos = ['#1b3320', '#2a4a2a', '#33552e', '#243f2c', '#3a5c30', '#2e4423'];
    for (let i = 0; i < 700; i++) {
      g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
      g.globalAlpha = 0.12 + rand() * 0.3;
      const r = 10 + rand() * 55;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, r, r * (0.35 + rand() * 0.6), rand() * 3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    g.lineWidth = 1.5;
    for (let i = 0; i < 7000; i++) {
      const x = rand() * w, y = rand() * h, alto = 4 + rand() * 8;
      g.strokeStyle = ['#2e5a30', '#3c6b38', '#24482a', '#4a7a42'][Math.floor(rand() * 4)];
      g.globalAlpha = 0.3 + rand() * 0.5;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + (rand() - 0.5) * 4, y - alto * 0.6, x + (rand() - 0.5) * 7, y - alto);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, 60, 60);
  const matHierba = new THREE.MeshStandardMaterial({ map: texHierba, roughness: 1, envMapIntensity: 0.15 });

  const texTierra = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#4c3a26'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = ['#5d4830', '#3e2f1e', '#6b5538', '#54402a'][Math.floor(rand() * 4)];
      g.globalAlpha = 0.25 + rand() * 0.45;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 4 + rand() * 20, 3 + rand() * 9, rand() * 3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    // Rodadas oscuras a lo largo del camino (v = largo).
    [0.3, 0.7].forEach((f) => {
      const grad = g.createLinearGradient(w * (f - 0.09), 0, w * (f + 0.09), 0);
      grad.addColorStop(0, 'rgba(30,20,12,0)');
      grad.addColorStop(0.5, 'rgba(30,20,12,0.5)');
      grad.addColorStop(1, 'rgba(30,20,12,0)');
      g.fillStyle = grad; g.fillRect(w * (f - 0.09), 0, w * 0.18, h);
    });
    for (let i = 0; i < 700; i++) {
      g.fillStyle = rand() < 0.6 ? 'rgba(140,130,118,0.5)' : 'rgba(90,120,64,0.5)';
      g.beginPath(); g.arc(rand() * w, rand() * h, 1 + rand() * 2.6, 0, 7); g.fill();
    }
  }, 1, 14);
  const matTierra = new THREE.MeshStandardMaterial({ map: texTierra, roughness: 1, envMapIntensity: 0.12 });

  const texAgua = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#0d2038'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      const y = rand() * h, x = rand() * w, largo = 18 + rand() * 60;
      g.strokeStyle = rand() < 0.6 ? 'rgba(120,170,230,0.20)' : 'rgba(200,225,255,0.28)';
      g.lineWidth = 1 + rand() * 2;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + largo / 2, y + (rand() - 0.5) * 7, x + largo, y);
      g.stroke();
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(255,190,110,0.10)';
      g.beginPath(); g.ellipse(rand() * w, rand() * h, 8 + rand() * 22, 2.2, 0, 0, 7); g.fill();
    }
  }, 10, 1.4);
  const matAgua = new THREE.MeshStandardMaterial({
    map: texAgua, color: 0x9fc4e8, roughness: 0.12, metalness: 0.15, envMapIntensity: 1.6,
  });

  // Vidriera cálida con arco apuntado (esquinas transparentes, alphaTest).
  const texVidriera = texturaCanvas(160, 288, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.moveTo(6, h - 4); g.lineTo(6, h * 0.3);
    g.quadraticCurveTo(6, h * 0.08, w / 2, 4);
    g.quadraticCurveTo(w - 6, h * 0.08, w - 6, h * 0.3);
    g.lineTo(w - 6, h - 4); g.closePath(); g.clip();
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffd98a'); grad.addColorStop(0.55, '#ffab4a'); grad.addColorStop(1, '#e06a28');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const colores = ['#c73e4e', '#3e6ac7', '#7a3ec7', '#2e9e7a', '#ffd23f', '#ff8c42'];
    const cw = w / 4, ch = h / 7;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) {
      if (rand() < 0.42) {
        g.fillStyle = colores[Math.floor(rand() * colores.length)];
        g.globalAlpha = 0.55 + rand() * 0.35;
        g.fillRect(i * cw + 2, j * ch + 2, cw - 4, ch - 4);
      }
    }
    g.globalAlpha = 1;
    // Medallón central con una abeja estilizada (guiño al mundo 1).
    g.fillStyle = 'rgba(255,240,200,0.92)';
    g.beginPath(); g.arc(w / 2, h * 0.42, 34, 0, 7); g.fill();
    g.fillStyle = '#f7b733';
    g.beginPath(); g.ellipse(w / 2, h * 0.42 + 6, 17, 22, 0, 0, 7); g.fill();
    g.fillStyle = '#2b2118';
    [-8, 4, 15].forEach((dy) => g.fillRect(w / 2 - 16, h * 0.42 + dy, 32, 6));
    g.fillStyle = 'rgba(230,245,255,0.85)';
    g.beginPath(); g.ellipse(w / 2 - 20, h * 0.42 - 12, 15, 8, -0.6, 0, 7); g.fill();
    g.beginPath(); g.ellipse(w / 2 + 20, h * 0.42 - 12, 15, 8, 0.6, 0, 7); g.fill();
    // Plomos.
    g.strokeStyle = 'rgba(35,25,20,0.95)'; g.lineWidth = 5;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, h); g.stroke(); }
    for (let j = 0; j <= 7; j++) { g.beginPath(); g.moveTo(0, j * ch); g.lineTo(w, j * ch); g.stroke(); }
    g.restore();
    g.strokeStyle = '#3a342e'; g.lineWidth = 9;
    g.beginPath();
    g.moveTo(6, h - 4); g.lineTo(6, h * 0.3);
    g.quadraticCurveTo(6, h * 0.08, w / 2, 4);
    g.quadraticCurveTo(w - 6, h * 0.08, w - 6, h * 0.3);
    g.lineTo(w - 6, h - 4); g.stroke();
  });
  const matVidriera = new THREE.MeshStandardMaterial({
    map: texVidriera, emissive: 0xffffff, emissiveMap: texVidriera, emissiveIntensity: 0.95,
    roughness: 0.25, alphaTest: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.6,
  });
  // Ventanita cálida genérica (torres, murallas, torreones).
  const texVentana = texturaCanvas(96, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.moveTo(5, h - 3); g.lineTo(5, h * 0.32);
    g.quadraticCurveTo(5, h * 0.1, w / 2, 3);
    g.quadraticCurveTo(w - 5, h * 0.1, w - 5, h * 0.32);
    g.lineTo(w - 5, h - 3); g.closePath(); g.clip();
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe9b0'); grad.addColorStop(1, '#ff8f30');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const foco = g.createRadialGradient(w * 0.6, h * 0.45, 3, w * 0.6, h * 0.45, 44);
    foco.addColorStop(0, 'rgba(255,252,230,0.95)');
    foco.addColorStop(1, 'rgba(255,252,230,0)');
    g.fillStyle = foco; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,42,20,0.95)';
    g.fillRect(w / 2 - 3, 0, 6, h);
    g.fillRect(0, h * 0.45, w, 5);
    g.restore();
    g.strokeStyle = '#37332e'; g.lineWidth = 8;
    g.beginPath();
    g.moveTo(5, h - 3); g.lineTo(5, h * 0.32);
    g.quadraticCurveTo(5, h * 0.1, w / 2, 3);
    g.quadraticCurveTo(w - 5, h * 0.1, w - 5, h * 0.32);
    g.lineTo(w - 5, h - 3); g.stroke();
  });
  const matVentana = new THREE.MeshStandardMaterial({
    map: texVentana, emissive: 0xffffff, emissiveMap: texVentana, emissiveIntensity: 1.05,
    roughness: 0.3, alphaTest: 0.5, side: THREE.DoubleSide,
  });

  const texEstandarte = (fondo, borde) => texturaCanvas(160, 320, (g, w, h) => {
    g.fillStyle = fondo; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.07)';
      g.fillRect(rand() * w, rand() * h, 3, 7);
    }
    g.strokeStyle = borde; g.lineWidth = 9; g.strokeRect(8, 8, w - 16, h - 16);
    // Escudo con torre y abeja.
    g.fillStyle = borde;
    g.beginPath();
    g.moveTo(w / 2 - 42, 58); g.lineTo(w / 2 + 42, 58); g.lineTo(w / 2 + 42, 128);
    g.quadraticCurveTo(w / 2 + 42, 178, w / 2, 200);
    g.quadraticCurveTo(w / 2 - 42, 178, w / 2 - 42, 128);
    g.closePath(); g.fill();
    g.fillStyle = fondo;
    g.fillRect(w / 2 - 17, 96, 34, 66);
    [-17, -6, 6].forEach((dx) => g.fillRect(w / 2 + dx, 82, 10, 16));
    g.fillStyle = '#ffd98a';
    g.beginPath(); g.arc(w / 2, 122, 9, 0, 7); g.fill();
    g.fillStyle = '#f7b733';
    g.beginPath(); g.ellipse(w / 2, 238, 20, 26, 0, 0, 7); g.fill();
    g.fillStyle = '#2b2118';
    [-10, 2, 13].forEach((dy) => g.fillRect(w / 2 - 19, 238 + dy, 38, 7));
    g.fillStyle = 'rgba(235,248,255,0.9)';
    g.beginPath(); g.ellipse(w / 2 - 24, 218, 17, 9, -0.6, 0, 7); g.fill();
    g.beginPath(); g.ellipse(w / 2 + 24, 218, 17, 9, 0.6, 0, 7); g.fill();
    // Punta de golondrina.
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.moveTo(w / 2 - 26, h); g.lineTo(w / 2, h - 44); g.lineTo(w / 2 + 26, h);
    g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
  });
  const matEstandarteRojo = new THREE.MeshStandardMaterial({
    map: texEstandarte('#7e1f2e', '#d9a441'), roughness: 0.95, side: THREE.DoubleSide,
    alphaTest: 0.5, envMapIntensity: 0.15,
  });
  const matEstandarteAzul = new THREE.MeshStandardMaterial({
    map: texEstandarte('#22386e', '#c8cfdd'), roughness: 0.95, side: THREE.DoubleSide,
    alphaTest: 0.5, envMapIntensity: 0.15,
  });

  const texLlama = texturaCanvas(128, 192, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const llama = (cx, cy, rx, ry, color) => {
      const grad = g.createRadialGradient(cx, cy + ry * 0.35, 2, cx, cy, ry);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(255,90,10,0)');
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fill();
    };
    llama(w / 2, h * 0.52, w * 0.34, h * 0.48, 'rgba(255,120,25,0.85)');
    llama(w / 2, h * 0.6, w * 0.22, h * 0.34, 'rgba(255,180,60,0.95)');
    llama(w / 2, h * 0.68, w * 0.12, h * 0.2, 'rgba(255,245,205,1)');
  });
  const texBrillo = texturaCanvas(128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,225,170,0.95)');
    grad.addColorStop(0.35, 'rgba(255,175,85,0.38)');
    grad.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  const texSombra = texturaCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(6,8,14,0.55)');
    grad.addColorStop(0.6, 'rgba(6,8,14,0.3)');
    grad.addColorStop(1, 'rgba(6,8,14,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  const texLuna = texturaCanvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createRadialGradient(104, 100, 10, 128, 128, 122);
    grad.addColorStop(0, '#fdf6e0'); grad.addColorStop(0.8, '#e8e0c4'); grad.addColorStop(1, '#cfc4a4');
    g.fillStyle = grad;
    g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, d = rand() * 92;
      const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, r = 4 + rand() * 15;
      g.fillStyle = 'rgba(175,165,138,0.5)';
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,252,238,0.45)';
      g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.6, 0, 7); g.fill();
    }
  });

  const matAcero = new THREE.MeshStandardMaterial({
    color: 0xb9c2cc, roughness: 0.34, metalness: 0.88, envMapIntensity: 1.25,
  });
  const matAceroOscuro = new THREE.MeshStandardMaterial({
    color: 0x6d7680, roughness: 0.45, metalness: 0.85, envMapIntensity: 1.0,
  });
  const matOro = new THREE.MeshStandardMaterial({
    color: 0xd9a441, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.3,
    emissive: 0x6e4510, emissiveIntensity: 0.25,
  });
  const matHierro = new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.6, metalness: 0.7 });
  const matRojo = new THREE.MeshStandardMaterial({ color: 0x8e2434, roughness: 0.9 });
  const matAzul = new THREE.MeshStandardMaterial({ color: 0x2a4076, roughness: 0.9 });
  const matMarcoLuz = new THREE.MeshStandardMaterial({
    color: 0xffc98a, emissive: 0xff9a3c, emissiveIntensity: 1.5, roughness: 0.6,
  });
  const matPiedraSuelo = new THREE.MeshStandardMaterial({ color: 0x4a463e, roughness: 1 });
  const matCera = new THREE.MeshStandardMaterial({ color: 0xf2e4c4, roughness: 0.7 });
  const matHeno = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 1 });

  // --- Luces: luna azulada + hemisferio de anochecer + 3 puntos cálidos ---
  const lunaLuz = new THREE.DirectionalLight(0x8fb4ff, 1.15);
  lunaLuz.position.set(-220, 300, -180);
  grupo.add(lunaLuz);
  grupo.add(lunaLuz.target);
  grupo.add(new THREE.HemisphereLight(0x3a4670, 0x1e2a1a, 0.8));
  const luzSala = new THREE.PointLight(0xffb36b, 720, 125, 1.9);
  luzSala.position.set(0, 36, 0);
  grupo.add(luzSala);
  const luzChimenea = new THREE.PointLight(0xff8a3c, 310, 65, 1.9);
  luzChimenea.position.set(-42, 14, 26);
  grupo.add(luzChimenea);
  const luzTorre = new THREE.PointLight(0xffc98a, 560, 95, 1.9);
  luzTorre.position.set(88, 68, -68);
  grupo.add(luzTorre);

  // --- Ayudantes de construcción ---
  const llamas = [];       // sprites de llama {sprite, base, fase}
  const brillos = [];      // halos de antorcha/farol
  const estandartes = [];  // {grupo, malla, base, fase}
  const banderas = [];     // {malla, base, fase}
  const humos = [];        // sprites de humo de chimenea
  const gargolas = [];     // {grupo, cabeza, baseQ, fase}
  const detalleMenor = new THREE.Group();
  grupo.add(detalleMenor);

  function caja(padre, mat, sx, sy, sz, x, y, z, ry = 0, rx = 0, rz = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    padre.add(mesh);
    return mesh;
  }
  // Caja con colisionable a juego (muros, mesa, puente...).
  function cajaC(padre, mat, sx, sy, sz, x, y, z, ry = 0, rx = 0, rz = 0, prioridad = 1) {
    const mesh = caja(padre, mat, sx, sy, sz, x, y, z, ry, rx, rz);
    colCaja(x, y, z, sx / 2, sy / 2, sz / 2, ry, rx, rz, prioridad);
    return mesh;
  }
  function cilindro(padre, mat, rTop, rBot, alto, x, y, z, seg = 14, abierto = false) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, alto, seg, 1, abierto), mat);
    mesh.position.set(x, y, z);
    padre.add(mesh);
    return mesh;
  }
  function esfera(padre, mat, r, x, y, z, escX = 1, escY = 1, escZ = 1) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(escX, escY, escZ);
    padre.add(mesh);
    return mesh;
  }
  function cono(padre, mat, r, alto, x, y, z, seg = 16) {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, alto, seg), mat);
    mesh.position.set(x, y, z);
    padre.add(mesh);
    return mesh;
  }
  // Viga/deck entre dos puntos (puente a la torre, barandillas).
  function vigaEntre(padre, mat, p1, p2, ancho, grueso, colisiona = false) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y, dz = p2.z - p1.z;
    const largo = Math.hypot(dx, dy, dz);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(largo, grueso, ancho), mat);
    mesh.position.set((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, (p1.z + p2.z) / 2);
    mesh.rotation.order = 'YZX';
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.rotation.z = Math.atan2(dy, Math.hypot(dx, dz));
    padre.add(mesh);
    if (colisiona) {
      colCaja(mesh.position.x, mesh.position.y, mesh.position.z,
        largo / 2, grueso / 2, ancho / 2, mesh.rotation.y, 0, mesh.rotation.z);
    }
    return mesh;
  }
  const materialesSombra = {};
  function sombraFalsa(x, z, rx, rz, y = 0.07, opacidad = 0.85) {
    if (!materialesSombra[opacidad]) {
      materialesSombra[opacidad] = new THREE.MeshBasicMaterial({
        map: texSombra, transparent: true, depthWrite: false, opacity: opacidad,
      });
    }
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
      materialesSombra[opacidad]);
    mesh.position.set(x, y, z);
    mesh.scale.set(rx, 1, rz);
    mesh.renderOrder = 1;
    grupo.add(mesh);
    return mesh;
  }
  function llama(x, y, z, escala = 1, padre = grupo) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texLlama, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.95,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.set(1.7 * escala, 2.7 * escala, 1);
    sprite.renderOrder = 8;
    padre.add(sprite);
    llamas.push({ sprite, base: escala, fase: rand() * 100 });
    if (escala < 0.75) return sprite; // velas: sin halo, menos sprites
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texBrillo, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.5,
    }));
    halo.position.set(x, y, z);
    halo.scale.set(7 * escala, 7 * escala, 1);
    halo.renderOrder = 7;
    padre.add(halo);
    brillos.push({ sprite: halo, base: escala, fase: rand() * 100 });
    return sprite;
  }
  // Antorcha de pared/columna: soporte, cuenco y llama parpadeante.
  const geoSoporteAntorcha = new THREE.CylinderGeometry(0.14, 0.2, 2.6, 6);
  const geoCuenco = new THREE.CylinderGeometry(0.75, 0.3, 0.8, 10);
  function antorcha(x, y, z, ry = 0, escala = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = ry;
    const soporte = new THREE.Mesh(geoSoporteAntorcha, matHierro);
    soporte.position.set(0, -0.6, 0.55); soporte.rotation.x = 0.5;
    g.add(soporte);
    const cuenco = new THREE.Mesh(geoCuenco, matHierro);
    cuenco.position.set(0, 0.55, 1.15);
    g.add(cuenco);
    grupo.add(g);
    const dir = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    llama(x + dir.x * 1.15 * escala, y + 1.9 * escala, z + dir.z * 1.15 * escala, escala);
    return g;
  }
  // Farol colgante o de poste: jaula, cristal emisivo y halo.
  function farol(x, y, z, escala = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    caja(g, matHierro, 1.15 * escala, 0.22 * escala, 1.15 * escala, 0, 0.95 * escala, 0);
    caja(g, matHierro, 1.15 * escala, 0.22 * escala, 1.15 * escala, 0, -0.95 * escala, 0);
    const cristal = caja(g, matMarcoLuz, 0.85 * escala, 1.6 * escala, 0.85 * escala, 0, 0, 0);
    cristal.material = matMarcoLuz;
    [[-0.52, -0.52], [0.52, -0.52], [-0.52, 0.52], [0.52, 0.52]].forEach(([dx, dz]) =>
      caja(g, matHierro, 0.14 * escala, 1.9 * escala, 0.14 * escala,
        dx * escala, 0, dz * escala));
    cono(g, matHierro, 0.95 * escala, 0.8 * escala, 0, 1.45 * escala, 0, 4)
      .rotation.y = Math.PI / 4;
    grupo.add(g);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texBrillo, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.55,
    }));
    halo.position.set(x, y, z);
    halo.scale.set(9 * escala, 9 * escala, 1);
    halo.renderOrder = 7;
    grupo.add(halo);
    brillos.push({ sprite: halo, base: escala * 1.3, fase: rand() * 100 });
    return g;
  }
  // Estandarte colgante con pivote arriba; la tela ondea en animar().
  function estandarte(x, y, z, ry, mat, ancho = 6, alto = 16) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = ry;
    const barra = cilindro(g, matMaderaOscura, 0.22, 0.22, ancho + 1.6, 0, 0, 0, 8);
    barra.rotation.z = Math.PI / 2;
    esfera(g, matOro, 0.42, -(ancho / 2 + 0.8), 0, 0);
    esfera(g, matOro, 0.42, ancho / 2 + 0.8, 0, 0);
    const geo = new THREE.PlaneGeometry(ancho, alto, 6, 10);
    geo.translate(0, -alto / 2, 0);
    const malla = new THREE.Mesh(geo, mat);
    malla.userData.noFusionar = true; // la tela ondea por vértices
    malla.position.y = -0.4;
    g.add(malla);
    grupo.add(g);
    estandartes.push({
      grupo: g, malla, base: geo.attributes.position.array.slice(),
      fase: rand() * 100, alto,
    });
    return g;
  }
  // Bandera de torre con mástil; ondea por vértices en animar().
  function bandera(x, y, z, mat, escala = 1) {
    const mastil = cilindro(grupo, matMaderaOscura, 0.16, 0.22, 11 * escala, x, y + 5.5 * escala, z, 8);
    esfera(grupo, matOro, 0.5 * escala, x, y + 11.2 * escala, z);
    const geo = new THREE.PlaneGeometry(8.5 * escala, 4.6 * escala, 12, 5);
    geo.translate(4.25 * escala, 0, 0);
    const malla = new THREE.Mesh(geo, mat);
    malla.userData.noFusionar = true;
    malla.position.set(x, y + 8.6 * escala, z);
    malla.rotation.y = -0.5; // viento dominante hacia el noreste
    grupo.add(malla);
    banderas.push({
      malla, base: geo.attributes.position.array.slice(),
      fase: rand() * 100, escala,
    });
    return mastil;
  }

  // --- Suelo, foso, puente y camino ---
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(1150, 1150).rotateX(-Math.PI / 2), matHierba);
  grupo.add(suelo);
  // Patio interior adoquinado (dentro de las murallas).
  const patio = new THREE.Mesh(new THREE.PlaneGeometry(252, 200).rotateX(-Math.PI / 2), matAdoquin);
  patio.position.y = 0.05;
  grupo.add(patio);

  // Foso: anillo rectangular exterior x±150 z±125, ancho 22 (interior
  // x±128 z±103, pegado a las murallas). Agua a y=-2,1, fondo a y=-3.
  const matFondoFoso = new THREE.MeshStandardMaterial({ color: 0x1c2419, roughness: 1 });
  const tirasFoso = [
    // [ancho, fondo, x, z]
    [300, 22, 0, 114], [300, 22, 0, -114],
    [22, 206, 139, 0], [22, 206, -139, 0],
  ];
  tirasFoso.forEach(([ancho, fondo, x, z]) => {
    const agua = new THREE.Mesh(new THREE.PlaneGeometry(ancho, fondo).rotateX(-Math.PI / 2), matAgua);
    agua.position.set(x, -2.1, z);
    grupo.add(agua);
    const fondoM = new THREE.Mesh(new THREE.PlaneGeometry(ancho, fondo).rotateX(-Math.PI / 2), matFondoFoso);
    fondoM.position.set(x, -3, z);
    grupo.add(fondoM);
  });
  // Muros de contención del foso (orilla exterior e interior).
  const matContencion = new THREE.MeshStandardMaterial({
    map: texPiedraBase(16, 0.5, tonosPiedra, '#33313a'), roughness: 1,
  });
  caja(grupo, matContencion, 302, 3.2, 1.6, 0, -1.5, 125.6);
  caja(grupo, matContencion, 302, 3.2, 1.6, 0, -1.5, -125.6);
  caja(grupo, matContencion, 1.6, 3.2, 252, 150.6, -1.5, 0);
  caja(grupo, matContencion, 1.6, 3.2, 252, -150.6, -1.5, 0);
  caja(grupo, matContencion, 258, 3.2, 1.6, 0, -1.5, 102.6);
  caja(grupo, matContencion, 258, 3.2, 1.6, 0, -1.5, -102.6);
  caja(grupo, matContencion, 1.6, 3.2, 206, 128.6, -1.5, 0);
  caja(grupo, matContencion, 1.6, 3.2, 206, -128.6, -1.5, 0);
  // Reflejo de luna fingido sobre el agua del sur y del oeste.
  const matReflejo = new THREE.MeshBasicMaterial({
    map: texBrillo, transparent: true, opacity: 0.16, depthWrite: false,
    blending: THREE.AdditiveBlending, color: 0xbdd4ff,
  });
  const reflejos = [];
  [[-70, 114, 90, 15], [55, 114, 70, 13], [-139, -40, 15, 95], [0, -114, 110, 14]]
    .forEach(([x, z, sx, sz]) => {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), matReflejo.clone());
      r.position.set(x, -1.95, z);
      r.renderOrder = 3;
      grupo.add(r);
      reflejos.push(r);
    });

  // Puente sur: de la puerta (z≈96) cruzando el foso hasta z=175, con
  // ligera comba, pretiles, pilares en el agua y faroles.
  const puente = new THREE.Group();
  grupo.add(puente);
  const SEG_PUENTE = 7;
  for (let i = 0; i < SEG_PUENTE; i++) {
    const z0 = 96 + (79 * i) / SEG_PUENTE, z1 = 96 + (79 * (i + 1)) / SEG_PUENTE;
    const yArco = (z) => 0.5 + Math.sin(((z - 96) / 79) * Math.PI) * 1.5;
    const p1 = new THREE.Vector3(0, yArco(z0), z0);
    const p2 = new THREE.Vector3(0, yArco(z1), z1);
    vigaEntre(puente, matPiedraClara, p1, p2, 15, 1.6, true);
    [-7.1, 7.1].forEach((dx) => {
      vigaEntre(puente, matPiedraClara,
        new THREE.Vector3(dx, yArco(z0) + 2.1, z0),
        new THREE.Vector3(dx, yArco(z1) + 2.1, z1), 1.1, 1.5);
    });
  }
  // Calzada de tierra sobre el puente y camino que sigue hacia el sur.
  const calzada = new THREE.Mesh(new THREE.PlaneGeometry(11, 80).rotateX(-Math.PI / 2), matTierra);
  calzada.position.set(0, 1.55, 135);
  puente.add(calzada);
  const camino = new THREE.Mesh(new THREE.PlaneGeometry(17, 210).rotateX(-Math.PI / 2), matTierra);
  camino.position.set(0, 0.06, 278);
  grupo.add(camino);
  [106, 122, 152].forEach((z) => {
    [-5.5, 5.5].forEach((x) => {
      cilindro(puente, matPiedraMuralla, 2.2, 2.8, 5.5, x, -1.2, z, 12);
      colCilindro(x, z, 2.6, -3, 1.6);
    });
    caja(puente, matPiedraMuralla, 15, 1.6, 3.4, 0, 0.6, z);
  });
  [[-6.4, 104], [6.4, 104], [-6.4, 140], [6.4, 140], [-6.4, 172], [6.4, 172]]
    .forEach(([x, z]) => {
      cilindro(puente, matHierro, 0.22, 0.3, 6.5, x, 4.6, z, 8);
      farol(x, 8.6, z, 0.95);
    });

  // --- Murallas x±128 z±102, altura 26, grosor 6, con almenas ---
  const murallas = new THREE.Group();
  grupo.add(murallas);
  // Norte y oeste y este enteras; la sur lleva la puerta en x=0.
  cajaC(murallas, matPiedraMuralla, 262, 26, 6, 0, 13, -99);
  cajaC(murallas, matPiedraMuralla, 6, 26, 204, -125, 13, 0);
  cajaC(murallas, matPiedraMuralla, 6, 26, 204, 125, 13, 0);
  cajaC(murallas, matPiedraMuralla, 119, 26, 6, -69.5, 13, 99);
  cajaC(murallas, matPiedraMuralla, 119, 26, 6, 69.5, 13, 99);
  cajaC(murallas, matPiedraMuralla, 20, 7, 6, 0, 22.5, 99); // dintel sobre la puerta
  // Camino de ronda y parapeto interior.
  caja(murallas, matPiedraClara, 262, 1.1, 7.6, 0, 26.4, -99);
  caja(murallas, matPiedraClara, 262, 1.1, 7.6, 0, 26.4, 99);
  caja(murallas, matPiedraClara, 7.6, 1.1, 204, -125, 26.4, 0);
  caja(murallas, matPiedraClara, 7.6, 1.1, 204, 125, 26.4, 0);
  // Almenas instanciadas por todo el perímetro exterior.
  const posicionesAlmena = [];
  for (let x = -124; x <= 124; x += 6.2) {
    posicionesAlmena.push([x, -101.6, 0], [x, 101.6, 0]);
  }
  for (let z = -98; z <= 98; z += 6.2) {
    posicionesAlmena.push([-127.6, z, Math.PI / 2], [127.6, z, Math.PI / 2]);
  }
  const almenas = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.2, 3.4, 1.5), matPiedraMuralla, posicionesAlmena.length);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    posicionesAlmena.forEach(([x, z, ry], i) => {
      e.set(0, ry, 0); q.setFromEuler(e);
      m.compose(v.set(x, 28.4, z), q, esc);
      almenas.setMatrixAt(i, m);
    });
  }
  murallas.add(almenas);
  // Saeteras con luz cálida en las murallas (cara exterior).
  const geoVentana = new THREE.PlaneGeometry(2.2, 4.6);
  function ventanita(x, y, z, ry, escala = 1) {
    const mesh = new THREE.Mesh(geoVentana, matVentana);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.scale.setScalar(escala);
    grupo.add(mesh);
    return mesh;
  }
  for (let x = -105; x <= 105; x += 30) {
    if (Math.abs(x) > 18) ventanita(x, 17, 102.15, 0);
    ventanita(x + 12, 17, -102.15, Math.PI);
  }
  for (let z = -78; z <= 78; z += 31) {
    ventanita(-128.15, 17, z, -Math.PI / 2);
    ventanita(128.15, 17, z + 14, Math.PI / 2);
  }
  // Antorchas junto a la puerta y en el patio.
  antorcha(-13, 12, 102.4, 0, 1.25);
  antorcha(13, 12, 102.4, 0, 1.25);
  antorcha(-13, 12, 95.6, Math.PI, 1.1);
  antorcha(13, 12, 95.6, Math.PI, 1.1);

  // Puerta sur: arco, rastrillo alzado, hojas abiertas y escudo.
  const arcoPuerta = new THREE.Mesh(new THREE.TorusGeometry(9.6, 1.5, 8, 22, Math.PI), matPiedraClara);
  arcoPuerta.position.set(0, 18.6, 102.2);
  murallas.add(arcoPuerta);
  caja(murallas, matPiedraClara, 2.6, 19, 1.6, -10.6, 9.5, 102.2);
  caja(murallas, matPiedraClara, 2.6, 19, 1.6, 10.6, 9.5, 102.2);
  for (let i = 0; i < 9; i++) {
    cilindro(murallas, matHierro, 0.22, 0.22, 8.5, -8 + i * 2, 15.2, 99, 6);
  }
  caja(murallas, matHierro, 18, 0.5, 0.5, 0, 12.2, 99);
  caja(murallas, matHierro, 18, 0.5, 0.5, 0, 18.4, 99);
  const hojaIzq = caja(murallas, matMadera, 9.5, 17, 0.9, -12.5, 8.5, 92.5, 0.85);
  const hojaDer = caja(murallas, matMadera, 9.5, 17, 0.9, 12.5, 8.5, 92.5, -0.85);
  [hojaIzq, hojaDer].forEach((hoja) => {
    [3.5, 8.5, 13.5].forEach((y) => {
      const banda = caja(hoja, matHierro, 9.6, 0.7, 0.25, 0, y - 8.5, 0.55);
      banda.castShadow = false;
    });
  });
  estandarte(-17, 24, 102.6, 0, matEstandarteRojo, 5.5, 13);
  estandarte(17, 24, 102.6, 0, matEstandarteAzul, 5.5, 13);

  // Torres de esquina r14 h38 con tejado cónico de pizarra y bandera.
  function torreEsquina(x, z, conBandera) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    grupo.add(g);
    cilindro(g, matPiedraTorre, 13.2, 14.6, 38, 0, 19, 0, 22);
    cilindro(g, matPiedraClara, 14.8, 14.8, 2.2, 0, 37.4, 0, 22); // cornisa
    cilindro(g, matPiedraClara, 15.2, 16, 3, 0, 1.5, 0, 22);      // zócalo
    const tejado = cono(g, matPizarra, 17.5, 17, 0, 46.8, 0, 22);
    tejado.material = matPizarra;
    esfera(g, matOro, 1.1, 0, 56.2, 0);
    // Ventanitas mirando fuera en diagonal y a los lados.
    const diag = Math.atan2(z, x);
    [diag, diag + 0.9, diag - 0.9].forEach((a, i) => {
      ventanita(x + Math.cos(a) * 13.9, i === 0 ? 27 : 19, z + Math.sin(a) * 13.9,
        Math.atan2(Math.cos(a), Math.sin(a)), 1.05);
    });
    colCilindro(x, z, 14.2, 0, 38);
    colCono(x, z, 17.5, 38.3, 55.3);
    sombraFalsa(x, z, 21, 21, 0.08, 0.7);
    if (conBandera) bandera(x, 55.5, z, matEstandarteRojo, 0.9);
    return g;
  }
  torreEsquina(-128, -102, true);
  torreEsquina(128, -102, false);
  torreEsquina(-128, 102, false);
  torreEsquina(128, 102, true);
  // Torreones que flanquean la puerta sur.
  [-24, 24].forEach((x) => {
    cilindro(grupo, matPiedraTorre, 7.4, 8.4, 34, x, 17, 102, 18);
    cilindro(grupo, matPiedraClara, 8.6, 8.6, 1.8, x, 33.6, 102, 18);
    cono(grupo, matPizarra, 10.2, 12, x, 40.2, 102, 18);
    esfera(grupo, matOro, 0.8, x, 46.8, 102);
    ventanita(x, 24, 110.1, 0, 0.95);
    colCilindro(x, 102, 8.2, 0, 34);
    colCono(x, 102, 10.2, 34.2, 46.2);
  });

  // --- Sala principal (keep): x -58..58, z -42..42, muros hasta y52 ---
  // Ventana oeste con hueco real centrado en (-58,38,0) de 18x22: la abeja
  // entra por ahí hacia +X. Salida noreste en el muro este, hueco centrado
  // en (58,38,-30), camino del puente a la torre (62,38,-68).
  const sala = new THREE.Group();
  grupo.add(sala);
  caja(sala, matPiedraClara, 121, 3, 89, 0, 1.5, 0); // zócalo
  cajaC(sala, matPiedraSuelo, 116, 6, 84, 0, 3, 0, 0, 0, 0, 2); // plataforma
  const sueloSala = new THREE.Mesh(new THREE.PlaneGeometry(108, 76).rotateX(-Math.PI / 2), matSueloSala);
  sueloSala.position.y = 6.03;
  sala.add(sueloSala);
  sombraFalsa(0, 0, 74, 56, 0.09, 0.75);

  // Muro oeste con el hueco de la ventana (z -9..9, y 27..49).
  cajaC(sala, matPiedraSala, 4, 52, 33, -56, 26, -25.5);
  cajaC(sala, matPiedraSala, 4, 52, 33, -56, 26, 25.5);
  cajaC(sala, matPiedraSala, 4, 27, 18, -56, 13.5, 0);
  cajaC(sala, matPiedraSala, 4, 3, 18, -56, 50.5, 0);
  // Muro este con la salida noreste (z -38..-22, y 28..48).
  cajaC(sala, matPiedraSala, 4, 52, 4, 56, 26, -40);
  cajaC(sala, matPiedraSala, 4, 52, 64, 56, 26, 10);
  cajaC(sala, matPiedraSala, 4, 28, 16, 56, 14, -30);
  cajaC(sala, matPiedraSala, 4, 4, 16, 56, 50, -30);
  // Muros norte y sur enteros (las vidrieras van sobre la cara).
  cajaC(sala, matPiedraSala, 108, 52, 4, 0, 26, -40);
  cajaC(sala, matPiedraSala, 108, 52, 4, 0, 26, 40);
  // Revestimiento interior cálido (planos pegados a la cara interna).
  const revestimiento = (ancho, alto, x, y, z, ry) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), matPiedraInterior);
    p.position.set(x, y, z); p.rotation.y = ry;
    sala.add(p);
  };
  revestimiento(108, 46, 0, 29, -37.92, 0);
  revestimiento(108, 46, 0, 29, 37.92, Math.PI);
  revestimiento(33, 46, -53.92, 29, -25.5, Math.PI / 2);
  revestimiento(33, 46, -53.92, 29, 25.5, Math.PI / 2);
  revestimiento(18, 21, -53.92, 16.5, 0, Math.PI / 2);
  revestimiento(64, 46, 53.92, 29, 10, -Math.PI / 2);
  revestimiento(16, 22, 53.92, 17, -30, -Math.PI / 2);

  // Marco luminoso de la ventana oeste: piedra clara + filete emisivo
  // cálido bien legible desde fuera, arco de dovelas y faroles flanqueando.
  const marcoVentana = (x, zCentro, ry, ancho, alto, yCentro) => {
    const g = new THREE.Group();
    g.position.set(x, yCentro, zCentro); g.rotation.y = ry;
    grupo.add(g);
    // Piedra clara exterior.
    caja(g, matPiedraClara, 2.4, alto + 3.4, 1.4, -(ancho / 2 + 1.1), 0, 0);
    caja(g, matPiedraClara, 2.4, alto + 3.4, 1.4, ancho / 2 + 1.1, 0, 0);
    caja(g, matPiedraClara, ancho + 4.6, 2.4, 1.4, 0, alto / 2 + 1.1, 0);
    caja(g, matPiedraClara, ancho + 5.4, 1.8, 2.6, 0, -(alto / 2 + 0.8), 0.4); // alféizar
    // Filete luminoso pegado al hueco.
    caja(g, matMarcoLuz, 0.85, alto, 0.7, -(ancho / 2 + 0.1), 0, 0.55);
    caja(g, matMarcoLuz, 0.85, alto, 0.7, ancho / 2 + 0.1, 0, 0.55);
    caja(g, matMarcoLuz, ancho + 1, 0.85, 0.7, 0, alto / 2 + 0.1, 0.55);
    caja(g, matMarcoLuz, ancho + 1, 0.85, 0.7, 0, -(alto / 2 + 0.1), 0.55);
    return g;
  };
  marcoVentana(-58.3, 0, -Math.PI / 2, 18, 22, 38);
  marcoVentana(58.3, -30, Math.PI / 2, 16, 20, 38);
  // Dovelas del arco sobre la ventana oeste.
  {
    const dovelas = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.6, 3.6, 2.6), matPiedraClara, 13);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 13; i++) {
      const a = (i / 12) * Math.PI;
      e.set(a - Math.PI / 2, 0, 0); q.setFromEuler(e);
      m.compose(v.set(-58.7, 49.6 + Math.sin(a) * 6.4, Math.cos(a) * 10.8), q, esc);
      dovelas.setMatrixAt(i, m);
    }
    grupo.add(dovelas);
  }
  // Halo cálido en la ventana de entrada y faroles a los lados.
  const haloVentana = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texBrillo, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.34,
  }));
  haloVentana.position.set(-61, 38, 0);
  haloVentana.scale.set(42, 42, 1);
  haloVentana.renderOrder = 6;
  grupo.add(haloVentana);
  brillos.push({ sprite: haloVentana, base: 6, fase: 3 });
  farol(-60.5, 31, -15, 1.15);
  farol(-60.5, 31, 15, 1.15);
  farol(60.5, 31, -42.5, 1.05);
  farol(60.5, 31, -17.5, 1.05);
  // Haz de luz cálida que entra por la ventana oeste (planos aditivos).
  const matHaz = new THREE.MeshBasicMaterial({
    map: texBrillo, transparent: true, opacity: 0.13, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: 0xffc98a,
  });
  const haz1 = new THREE.Mesh(new THREE.PlaneGeometry(42, 19), matHaz);
  haz1.position.set(-36, 33, 0);
  haz1.rotation.z = -0.24;
  haz1.renderOrder = 5;
  sala.add(haz1);
  const haz2 = new THREE.Mesh(new THREE.PlaneGeometry(42, 16), matHaz);
  haz2.position.set(-36, 34.5, 0);
  haz2.rotation.set(-Math.PI / 2, 0, -0.24);
  haz2.renderOrder = 5;
  sala.add(haz2);

  // Tejado a dos aguas: cumbrera y≈72 a lo largo de X, aleros z±46 y52.
  const inclinacionTejado = Math.atan2(20, 46);
  cajaC(sala, matPizarra, 125, 1.5, 51, 0, 62, 23, 0, inclinacionTejado, 0, 2);
  cajaC(sala, matPizarra, 125, 1.5, 51, 0, 62, -23, 0, -inclinacionTejado, 0, 2);
  caja(sala, matMaderaOscura, 127, 1.7, 2.2, 0, 72.4, 0); // cumbrera
  [-63.5, 63.5].forEach((x) => {
    esfera(sala, matOro, 1.2, x, 73.6, 0);
    cilindro(sala, matHierro, 0.18, 0.18, 3.4, x, 74.6, 0, 6);
  });
  // Frontones triangulares este/oeste con óculo cálido.
  [-56, 56].forEach((x) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(
      [x, 52, -42, x, 52, 42, x, 72, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 4, 0, 2, 1.6], 2));
    geo.computeVertexNormals();
    const fronton = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: matPiedraSala.map, roughness: 1, side: THREE.DoubleSide,
    }));
    sala.add(fronton);
    colCaja(x, 60, 0, 1.2, 9, 21, 0, 0, 0, 2);
    const oculo = new THREE.Mesh(new THREE.CircleGeometry(4.6, 22), matVentana);
    oculo.position.set(x + Math.sign(x) * 2.3, 60, 0);
    oculo.rotation.y = Math.sign(x) * Math.PI / 2;
    sala.add(oculo);
    const anillo = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.65, 8, 24), matPiedraClara);
    anillo.position.copy(oculo.position);
    anillo.rotation.y = Math.sign(x) * Math.PI / 2;
    sala.add(anillo);
  });
  bandera(0, 72.8, 0, matEstandarteRojo, 1.15);
  // Buhardillas en la vertiente sur.
  [-34, 0, 34].forEach((x) => {
    caja(sala, matPiedraSala, 7.5, 8.5, 6.5, x, 59.5, 30.5);
    const vent = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.4), matVentana);
    vent.position.set(x, 59.5, 33.85);
    sala.add(vent);
    caja(sala, matPizarra, 9, 1, 8, x, 64.6, 30.5, 0, 0.42, 0);
    colEsfera(x, 60, 31, 5.4);
  });
  // Contrafuertes exteriores norte/sur.
  [-45, -22, 0, 22, 45].forEach((x) => {
    [-1, 1].forEach((lado) => {
      cajaC(sala, matPiedraSala, 4.4, 36, 5.5, x, 18, lado * 44.2, 0, -lado * 0.1, 0, 2);
      caja(sala, matPiedraClara, 5, 1.6, 6.4, x, 35.4, lado * 43.4, 0, -lado * 0.1, 0);
    });
  });
  // Torreones de esquina de la sala.
  [[-58, -42], [-58, 42], [58, 42]].forEach(([x, z]) => {
    cilindro(sala, matPiedraTorre, 5.2, 6, 60, x, 30, z, 16);
    cilindro(sala, matPiedraClara, 6.4, 6.4, 1.8, x, 59.4, z, 16);
    cono(sala, matPizarra, 7.6, 13, x, 66.8, z, 16);
    esfera(sala, matOro, 0.75, x, 73.9, z);
    const a = Math.atan2(z, x);
    ventanita(x + Math.cos(a) * 5.6, 44, z + Math.sin(a) * 5.6,
      Math.atan2(Math.cos(a), Math.sin(a)), 0.9);
    ventanita(x + Math.cos(a) * 5.9, 24, z + Math.sin(a) * 5.9,
      Math.atan2(Math.cos(a), Math.sin(a)), 0.85);
    colCilindro(x, z, 5.8, 0, 60);
    colCono(x, z, 7.6, 60.3, 73.3);
  });
  cilindro(sala, matPiedraTorre, 1.5, 2.1, 11, 57.5, 57.5, -41.5, 10);
  cono(sala, matPizarra, 2.6, 6.5, 57.5, 66.2, -41.5, 10);
  esfera(sala, matOro, 0.55, 57.5, 69.9, -41.5);
  // Puerta principal sur a ras de suelo (decorativa) con escalinata.
  caja(sala, matMadera, 11, 16, 1, 0, 14, 42.4);
  const arcoSala = new THREE.Mesh(new THREE.TorusGeometry(6.4, 1.1, 8, 20, Math.PI), matPiedraClara);
  arcoSala.position.set(0, 21.5, 42.6);
  sala.add(arcoSala);
  caja(sala, matPiedraClara, 16, 1.4, 5, 0, 5.3, 45);
  caja(sala, matPiedraClara, 19, 1.4, 6, 0, 3.6, 47);
  caja(sala, matPiedraClara, 22, 1.4, 7, 0, 1.8, 49.5);
  antorcha(-9, 16, 42.8, 0, 1.15);
  antorcha(9, 16, 42.8, 0, 1.15);
  estandarte(-15, 34, 42.7, 0, matEstandarteAzul, 5.5, 14);
  estandarte(15, 34, 42.7, 0, matEstandarteRojo, 5.5, 14);
  // Ventanitas exteriores oeste/este flanqueando los huecos de paso.
  ventanita(-58.15, 38, -22, -Math.PI / 2, 1.5);
  ventanita(-58.15, 38, 22, -Math.PI / 2, 1.5);
  ventanita(-58.15, 16, -22, -Math.PI / 2, 1.2);
  ventanita(-58.15, 16, 22, -Math.PI / 2, 1.2);
  ventanita(58.15, 38, 8, Math.PI / 2, 1.5);
  ventanita(58.15, 38, 28, Math.PI / 2, 1.5);
  ventanita(58.15, 16, 18, Math.PI / 2, 1.2);

  // --- Interior de la sala ---
  // Columnas en dos filas (z±24, paso central libre para la ruta).
  const columnasXZ = [];
  [-42, -21, 0, 21, 42].forEach((x) => columnasXZ.push([x, -24], [x, 24]));
  {
    const fuste = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.05, 2.35, 38, 14), matPiedraInterior, columnasXZ.length);
    const base = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.2, 2.2, 5.2), matPiedraClara, columnasXZ.length);
    const capitel = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.6, 2.4, 5.6), matPiedraClara, columnasXZ.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    columnasXZ.forEach(([x, z], i) => {
      m.compose(v.set(x, 25, z), q, esc); fuste.setMatrixAt(i, m);
      m.compose(v.set(x, 7.1, z), q, esc); base.setMatrixAt(i, m);
      m.compose(v.set(x, 45.2, z), q, esc); capitel.setMatrixAt(i, m);
      colCilindro(x, z, 2.5, 6, 46.4, 0, 0);
    });
    sala.add(fuste, base, capitel);
  }
  // Vigas longitudinales, tirantes y cabios del techo.
  caja(sala, matMaderaOscura, 96, 2.6, 3.2, 0, 47.6, -24);
  caja(sala, matMaderaOscura, 96, 2.6, 3.2, 0, 47.6, 24);
  [-42, -21, 0, 21, 42].forEach((x) => {
    caja(sala, matMaderaOscura, 2.8, 2.6, 80, x, 50.6, 0);
    caja(sala, matMaderaOscura, 2.2, 13, 2.2, x, 57.5, 0);
    caja(sala, matMaderaOscura, 2, 2, 30, x, 55.5, -16, 0, -0.62, 0);
    caja(sala, matMaderaOscura, 2, 2, 30, x, 55.5, 16, 0, 0.62, 0);
  });
  {
    const cabios = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.5, 1.3, 49), matMaderaOscura, 22);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    let idx = 0;
    for (let i = 0; i < 11; i++) {
      const x = -52 + i * 10.4;
      [-1, 1].forEach((lado) => {
        e.set(lado * inclinacionTejado, 0, 0); q.setFromEuler(e);
        m.compose(v.set(x, 60.9, lado * 22.6), q, esc);
        cabios.setMatrixAt(idx++, m);
      });
    }
    sala.add(cabios);
  }
  // Vidrieras cálidas norte/sur (cara interior y exterior).
  const geoVidriera = new THREE.PlaneGeometry(9.5, 19);
  [-40, -20, 0, 20, 40].forEach((x) => {
    const norteIn = new THREE.Mesh(geoVidriera, matVidriera);
    norteIn.position.set(x, 33, -37.8); sala.add(norteIn);
    const norteOut = new THREE.Mesh(geoVidriera, matVidriera);
    norteOut.position.set(x, 33, -42.2); norteOut.rotation.y = Math.PI; sala.add(norteOut);
    const surIn = new THREE.Mesh(geoVidriera, matVidriera);
    surIn.position.set(x, 33, 37.8); surIn.rotation.y = Math.PI; sala.add(surIn);
    const surOut = new THREE.Mesh(geoVidriera, matVidriera);
    surOut.position.set(x, 33, 42.2); sala.add(surOut);
  });
  // Estandartes colgando de las vigas y de los muros (se balancean).
  [-32, -11, 11, 32].forEach((x, i) => {
    estandarte(x, 46.2, -20.5, 0, i % 2 ? matEstandarteAzul : matEstandarteRojo, 6, 15);
    estandarte(x, 46.2, 20.5, Math.PI, i % 2 ? matEstandarteRojo : matEstandarteAzul, 6, 15);
  });
  [-30, 30].forEach((x, i) => {
    estandarte(x, 47.5, -37.2, 0, i ? matEstandarteRojo : matEstandarteAzul, 6.5, 17);
    estandarte(x, 47.5, 37.2, Math.PI, i ? matEstandarteAzul : matEstandarteRojo, 6.5, 17);
  });
  // Antorchas en las columnas mirando al centro.
  columnasXZ.forEach(([x, z]) => {
    antorcha(x, 27, z + (z < 0 ? 2.3 : -2.3), z < 0 ? 0 : Math.PI, 1.05);
  });
  // Arañas de velas sobre la mesa (altas: la ruta pasa por debajo).
  [-28, 28].forEach((cx) => {
    const anillo = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.42, 8, 26), matHierro);
    anillo.position.set(cx, 44.5, 0);
    anillo.rotation.x = Math.PI / 2;
    sala.add(anillo);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      vigaEntre(sala, matHierro,
        new THREE.Vector3(cx + Math.cos(a) * 6.4, 44.7, Math.sin(a) * 6.4),
        new THREE.Vector3(cx, 56, 0), 0.28, 0.28);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = cx + Math.cos(a) * 6.4, z = Math.sin(a) * 6.4;
      cilindro(sala, matCera,
        0.32, 0.36, 2.4, x, 46, z, 8);
      llama(x, 47.9, z, 0.62);
    }
  });

  // Armaduras de pie a lo largo de los muros: piezas instanciadas entre
  // todas (yelmo con penacho, escudo, lanza con gallardete, pedestal).
  // Mirando hacia +Z en local; cada una se gira hacia el centro de la sala.
  const armaduras = [
    ...[-42, -21, 0, 21, 42].map((x) => [x, -34.2, 0]),
    ...[-21, 0, 21, 42].map((x) => [x, 34.2, Math.PI]),
    [-51.5, -22, Math.PI / 2], [-51.5, 22, Math.PI / 2],
    [51.5, 16, -Math.PI / 2],
  ];
  {
    const matPenacho = new THREE.MeshStandardMaterial({ color: 0xb02a3c, roughness: 0.95 });
    const piezas = [
      // [geometría, material, pos, rotEuler, escala]
      [new THREE.BoxGeometry(3.6, 0.9, 3.6), matPiedraClara, [0, 0.45, 0], [0, 0, 0], [1, 1, 1]],
      [new THREE.CylinderGeometry(0.42, 0.5, 3.1, 9), matAceroOscuro, [-0.68, 2.4, 0], [0, 0, 0.06], [1, 1, 1]],
      [new THREE.CylinderGeometry(0.42, 0.5, 3.1, 9), matAceroOscuro, [0.68, 2.4, 0], [0, 0, -0.06], [1, 1, 1]],
      [new THREE.BoxGeometry(0.95, 0.62, 1.7), matAcero, [-0.72, 1.15, 0.3], [0, 0, 0], [1, 1, 1]],
      [new THREE.BoxGeometry(0.95, 0.62, 1.7), matAcero, [0.72, 1.15, 0.3], [0, 0, 0], [1, 1, 1]],
      [new THREE.CylinderGeometry(1.18, 1.5, 1.35, 12), matAceroOscuro, [0, 4.35, 0], [0, 0, 0], [1, 1, 0.85]],
      [new THREE.SphereGeometry(1.28, 16, 12), matAcero, [0, 6.25, 0], [0, 0, 0], [1.05, 1.28, 0.82]],
      [new THREE.SphereGeometry(0.5, 10, 8), matOro, [0, 6.55, 0.95], [0, 0, 0], [1, 1.25, 0.4]],
      [new THREE.SphereGeometry(0.78, 12, 9), matAcero, [-1.5, 7.35, 0], [0, 0, 0], [1, 0.85, 1]],
      [new THREE.SphereGeometry(0.78, 12, 9), matAcero, [1.5, 7.35, 0], [0, 0, 0], [1, 0.85, 1]],
      [new THREE.CylinderGeometry(0.38, 0.44, 3.3, 9), matAceroOscuro, [-1.72, 5.7, 0.25], [0.25, 0, 0.28], [1, 1, 1]],
      [new THREE.CylinderGeometry(0.38, 0.44, 3.3, 9), matAceroOscuro, [1.72, 5.7, 0.25], [0.25, 0, -0.28], [1, 1, 1]],
      [new THREE.SphereGeometry(0.48, 10, 8), matAcero, [-2.05, 4.25, 0.65], [0, 0, 0], [1, 1, 1]],
      [new THREE.SphereGeometry(0.48, 10, 8), matAcero, [2.05, 4.25, 0.65], [0, 0, 0], [1, 1, 1]],
      [new THREE.CylinderGeometry(0.66, 0.84, 1.55, 14), matAcero, [0, 8.75, 0], [0, 0, 0], [1, 1, 1]],
      [new THREE.SphereGeometry(0.72, 14, 10), matAcero, [0, 9.45, 0], [0, 0, 0], [1, 0.78, 1]],
      [new THREE.BoxGeometry(1.05, 0.3, 0.2), matHierro, [0, 8.85, 0.72], [0, 0, 0], [1, 1, 1]],
      [new THREE.ConeGeometry(0.85, 1.5, 10), matPenacho, [0, 10.35, -0.15], [-0.35, 0, 0], [0.34, 1, 1.7]],
      // Escudo abombado con cruz dorada.
      [new THREE.SphereGeometry(1.35, 14, 11), matRojo, [-1.85, 5.1, 1.0], [0, 0.35, 0], [0.92, 1.35, 0.3]],
      [new THREE.BoxGeometry(0.42, 2.9, 0.22), matOro, [-1.98, 5.1, 1.32], [0, 0.35, 0], [1, 1, 1]],
      [new THREE.BoxGeometry(1.9, 0.42, 0.22), matOro, [-1.98, 5.55, 1.32], [0, 0.35, 0], [1, 1, 1]],
      [new THREE.SphereGeometry(0.42, 10, 8), matOro, [-2.02, 5.55, 1.42], [0, 0, 0], [1, 1, 0.55]],
      // Lanza con gallardete.
      [new THREE.CylinderGeometry(0.1, 0.13, 11.5, 7), matMaderaOscura, [2.2, 6.4, 0.55], [0, 0, 0], [1, 1, 1]],
      [new THREE.ConeGeometry(0.3, 1.25, 9), matAcero, [2.2, 12.75, 0.55], [0, 0, 0], [1, 1, 1]],
      [new THREE.BoxGeometry(1.7, 0.85, 0.09), matAzul, [3.05, 11.55, 0.55], [0, 0, -0.08], [1, 1, 1]],
      // Espada al cinto.
      [new THREE.BoxGeometry(0.16, 2.9, 0.34), matAcero, [-1.25, 3.4, 0.55], [0.3, 0, 0.42], [1, 1, 1]],
      [new THREE.BoxGeometry(0.95, 0.18, 0.22), matOro, [-1.62, 4.75, 0.35], [0, 0, 0.42], [1, 1, 1]],
    ];
    const mArmadura = new THREE.Matrix4(), mPieza = new THREE.Matrix4(),
      mFinal = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3();
    piezas.forEach(([geo, mat, pos, rot, escala]) => {
      const inst = new THREE.InstancedMesh(geo, mat, armaduras.length);
      e.set(rot[0], rot[1], rot[2]); q.setFromEuler(e);
      mPieza.compose(v.set(pos[0], pos[1], pos[2]), q, esc.set(escala[0], escala[1], escala[2]));
      armaduras.forEach(([x, z, ry], i) => {
        e.set(0, ry, 0); q.setFromEuler(e);
        mArmadura.compose(v.set(x, 6, z), q, esc.set(1.12, 1.12, 1.12));
        mFinal.multiplyMatrices(mArmadura, mPieza);
        inst.setMatrixAt(i, mFinal);
      });
      sala.add(inst);
    });
    armaduras.forEach(([x, z, ry]) => colCaja(x, 13.2, z, 3.1, 7.2, 2.0, ry, 0, 0, 0));
  }

  // Mesa larga de banquete con bancos, velas, platos y copas.
  {
    const mesa = new THREE.Group();
    sala.add(mesa);
    cajaC(mesa, matMadera, 54, 1.5, 12.5, 2, 10.6, 0, 0, 0, 0, 0);
    [-22, 26].forEach((x) => {
      caja(mesa, matMaderaOscura, 2.6, 4.6, 10.5, x, 8.3, 0);
    });
    caja(mesa, matRojo, 50, 0.28, 4.6, 2, 11.5, 0); // camino de mesa
    [-9.2, 9.2].forEach((z) => {
      cajaC(mesa, matMadera, 48, 1, 3.2, 2, 8.6, z, 0, 0, 0, 0);
      [-18, 22].forEach((x) => caja(mesa, matMaderaOscura, 2.2, 2.6, 2.6, x, 7.3, z));
    });
    // Sillas de respaldo alto en las cabeceras.
    [-28.5, 32.5].forEach((x, i) => {
      const ry = i === 0 ? Math.PI / 2 : -Math.PI / 2;
      const silla = new THREE.Group();
      silla.position.set(x, 6, 0); silla.rotation.y = ry;
      mesa.add(silla);
      caja(silla, matMadera, 4.6, 1, 4.4, 0, 2.8, 0);
      caja(silla, matMaderaOscura, 4.6, 8.5, 0.9, 0, 6.8, -2);
      caja(silla, matRojo, 3.8, 6.4, 0.5, 0, 6.2, -1.45);
      cono(silla, matOro, 0.55, 1.4, -2, 11.7, -2, 8);
      cono(silla, matOro, 0.55, 1.4, 2, 11.7, -2, 8);
      [[-1.9, -1.8], [1.9, -1.8], [-1.9, 1.8], [1.9, 1.8]].forEach(([dx, dz]) =>
        cilindro(silla, matMaderaOscura, 0.32, 0.38, 2.8, dx, 1.4, dz, 8));
    });
    // Platos, copas y velas instanciados.
    const sitios = [];
    for (let i = 0; i < 7; i++) {
      sitios.push([-19 + i * 7, -4.1], [-19 + i * 7, 4.1]);
    }
    const platos = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.25, 0.85, 0.32, 16),
      new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.35, envMapIntensity: 0.8 }),
      sitios.length);
    const copas = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.52, 0.2, 1.15, 10), matOro, sitios.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    sitios.forEach(([x, z], i) => {
      m.compose(v.set(x, 11.55, z), q, esc); platos.setMatrixAt(i, m);
      m.compose(v.set(x + 1.7, 11.95, z * 0.82), q, esc); copas.setMatrixAt(i, m);
    });
    mesa.add(platos, copas);
    // Candelabros y fuente de fruta.
    [-16, 2, 20].forEach((x) => {
      cilindro(mesa, matOro, 0.28, 0.7, 3.4, x, 13, 0, 10);
      [-1.5, 0, 1.5].forEach((dx, i) => {
        const alto = i === 1 ? 2.5 : 1.9;
        cilindro(mesa, matCera,
          0.3, 0.34, alto, x + dx, 14.6 + alto / 2, 0, 8);
        llama(x + dx, 15.6 + alto, 0, 0.58);
      });
      vigaEntre(mesa, matOro, new THREE.Vector3(x - 1.5, 14.8, 0),
        new THREE.Vector3(x + 1.5, 14.8, 0), 0.32, 0.32);
    });
    const fuente = cilindro(mesa, matOro, 3.1, 1.6, 1.1, 11, 11.9, 0, 18);
    fuente.scale.z = 0.8;
    const materialesFruta = {};
    [[9.6, 0.8, 0xd63a2e], [11, -0.9, 0xf59e0b], [12.4, 0.7, 0x8e2434],
     [10.4, 0.1, 0xffd23f], [11.8, -0.2, 0xd63a2e]].forEach(([x, z, color]) => {
      if (!materialesFruta[color]) {
        materialesFruta[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      }
      esfera(mesa, materialesFruta[color], 0.85, x, 12.8, z);
    });
  }

  // Chimenea en el muro sur (oeste), con fuego, brasas y humo exterior.
  const brasas = { puntos: null, pos: null, vel: null, n: 90 };
  {
    cajaC(sala, matPiedraInterior, 23, 36, 7.5, -42, 24, 34.2, 0, 0, 0, 1);
    caja(sala, matPiedraClara, 25, 1.8, 9, -42, 25.6, 33.8); // repisa
    caja(sala, matPiedraSuelo, 26, 0.9, 11, -42, 6.45, 29.5); // hogar
    const boca = caja(sala, new THREE.MeshBasicMaterial({ color: 0x140a06 }),
      14.5, 13, 1.2, -42, 12.8, 30.9);
    boca.renderOrder = 1;
    const arcoChimenea = new THREE.Mesh(
      new THREE.TorusGeometry(7.6, 1.15, 8, 22, Math.PI), matPiedraClara);
    arcoChimenea.position.set(-42, 18.8, 30.6);
    sala.add(arcoChimenea);
    caja(sala, matPiedraClara, 2.2, 13, 1.6, -50.2, 12.5, 30.6);
    caja(sala, matPiedraClara, 2.2, 13, 1.6, -33.8, 12.5, 30.6);
    // Troncos y fuego.
    [[-45, 0.5], [-42, -0.35], [-39, 0.9]].forEach(([x, rz]) => {
      const tronco = cilindro(sala, matMaderaOscura, 0.85, 0.95, 7.5, x, 8.2, 30.2, 9);
      tronco.rotation.set(Math.PI / 2.25, 0, rz);
    });
    for (let i = 0; i < 5; i++) {
      llama(-46.5 + i * 2.3, 11.6 + (i % 2) * 1.1, 30.1, 1.9 - Math.abs(i - 2) * 0.28);
    }
    // Brasas que suben (puntos actualizados en animar).
    brasas.pos = new Float32Array(brasas.n * 3);
    brasas.vel = new Float32Array(brasas.n);
    for (let i = 0; i < brasas.n; i++) {
      brasas.pos[i * 3] = -42 + (rand() - 0.5) * 11;
      brasas.pos[i * 3 + 1] = 8.5 + rand() * 13;
      brasas.pos[i * 3 + 2] = 30 + (rand() - 0.5) * 2;
      brasas.vel[i] = 1.6 + rand() * 2.6;
    }
    const geoBrasas = new THREE.BufferGeometry();
    geoBrasas.setAttribute('position', new THREE.BufferAttribute(brasas.pos, 3));
    brasas.puntos = new THREE.Points(geoBrasas, new THREE.PointsMaterial({
      color: 0xffa040, size: 0.42, map: texBrillo, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9,
    }));
    brasas.puntos.frustumCulled = false;
    sala.add(brasas.puntos);
    // Reloj, velas y jarra sobre la repisa.
    caja(sala, matMaderaOscura, 4.4, 6.4, 1.6, -42, 29.8, 34);
    const esferaReloj = new THREE.Mesh(new THREE.CircleGeometry(1.9, 20),
      new THREE.MeshStandardMaterial({ color: 0xf4ead5, roughness: 0.6 }));
    esferaReloj.position.set(-42, 30.6, 33.1);
    esferaReloj.rotation.y = Math.PI;
    sala.add(esferaReloj);
    [-50, -34].forEach((x) => {
      cilindro(sala, matCera,
        0.42, 0.5, 3.6, x, 28.3, 33.5, 9);
      llama(x, 30.9, 33.5, 0.66);
    });
    // Conducto y chimenea exterior atravesando la vertiente sur.
    caja(sala, matPiedraSala, 7, 30, 7, -42, 58, 35);
    caja(sala, matPiedraClara, 8.6, 2, 8.6, -42, 73.6, 35);
    caja(sala, matPiedraSuelo, 5.6, 1.4, 5.6, -42, 75.2, 35);
    colCaja(-42, 58, 35, 3.5, 15, 3.5, 0, 0, 0, 2);
    for (let i = 0; i < 9; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texBrillo, color: 0x9aa4b8, transparent: true,
        depthWrite: false, opacity: 0.2,
      }));
      sprite.renderOrder = 4;
      grupo.add(sprite);
      humos.push({ sprite, fase: i / 9, origen: new THREE.Vector3(-42, 76.5, 35) });
    }
    // Alfombra y sillón junto al fuego (el gato va aquí, ver animales).
    const alfombra = new THREE.Mesh(new THREE.CircleGeometry(9.5, 26).rotateX(-Math.PI / 2), matRojo);
    alfombra.position.set(-38, 6.12, 22);
    sala.add(alfombra);
    const bordeAlfombra = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.32, 6, 36).rotateX(Math.PI / 2), matOro);
    bordeAlfombra.position.set(-38, 6.14, 22);
    sala.add(bordeAlfombra);
    const sillon = new THREE.Group();
    sillon.position.set(-47, 6, 20);
    sillon.rotation.y = 0.7;
    sala.add(sillon);
    caja(sillon, matAzul, 6.4, 2.2, 6, 0, 2.4, 0);
    caja(sillon, matAzul, 6.4, 8.6, 1.7, 0, 6.4, -2.6);
    caja(sillon, matMaderaOscura, 1.5, 4.4, 6, -3.4, 4.2, 0);
    caja(sillon, matMaderaOscura, 1.5, 4.4, 6, 3.4, 4.2, 0);
    [[-2.6, -2.4], [2.6, -2.4], [-2.6, 2.4], [2.6, 2.4]].forEach(([dx, dz]) =>
      cilindro(sillon, matMaderaOscura, 0.42, 0.5, 1.6, dx, 0.8, dz, 8));
  }

  // Detalle menor de la sala: barriles, cajas, librería, tapices.
  {
    const barril = (x, z, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 6, z); g.rotation.y = ry;
      detalleMenor.add(g);
      cilindro(g, matMadera, 2.5, 2.5, 5.6, 0, 2.8, 0, 14).scale.set(1, 1, 1);
      [1.1, 2.8, 4.5].forEach((y) => {
        const aro = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.16, 6, 20).rotateX(Math.PI / 2), matHierro);
        aro.position.y = y;
        g.add(aro);
      });
      colCilindro(x, z, 2.7, 6, 11.6, 0, 0);
    };
    barril(48, -33); barril(43.5, -35.5); barril(-50, 33);
    caja(detalleMenor, matMadera, 5.5, 5.5, 5.5, 47, 8.75, 33, 0.4);
    caja(detalleMenor, matMaderaOscura, 4.4, 4.4, 4.4, 46.6, 13.7, 33.2, 0.9);
    colCaja(47, 9.5, 33, 3, 3.6, 3, 0.4, 0, 0, 0);
    // Librería en el muro este sur, con lomos de colores.
    const libreria = new THREE.Group();
    libreria.position.set(52.5, 6, 30);
    libreria.rotation.y = -Math.PI / 2;
    detalleMenor.add(libreria);
    caja(libreria, matMaderaOscura, 15, 17, 1.2, 0, 8.5, -1.2);
    const materialesLibro = [0x8e2434, 0x2a4076, 0x2e6b4a, 0x7a4a1e, 0x5c2e6e, 0xb08a3c]
      .map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    for (let balda = 0; balda < 4; balda++) {
      caja(libreria, matMadera, 15, 0.7, 2.8, 0, 1.2 + balda * 4.1, 0);
      let x = -6.8;
      while (x < 6.4) {
        const anchoLibro = 0.7 + rand() * 0.8;
        const matLibro = materialesLibro[Math.floor(rand() * materialesLibro.length)];
        caja(libreria, matLibro,
          anchoLibro, 3 + rand() * 0.7, 2, x + anchoLibro / 2,
          3 + balda * 4.1, 0.1, 0, 0, rand() < 0.12 ? 0.16 : 0);
        x += anchoLibro + 0.12;
      }
    }
    caja(libreria, matMaderaOscura, 15.6, 1, 3.2, 0, 17.4, 0);
  }

  // --- Puente de la sala a la torre (bajo la ruta, que va a y≈38) ---
  {
    const p1 = new THREE.Vector3(55, 28.4, -30);
    const p2 = new THREE.Vector3(69, 32.2, -64);
    vigaEntre(grupo, matPiedraClara, p1, p2, 13, 1.9, true);
    const dir = p2.clone().sub(p1).setY(0).normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    [-6.2, 6.2].forEach((lado) => {
      const a = p1.clone().addScaledVector(perp, lado); a.y += 2.3;
      const b = p2.clone().addScaledVector(perp, lado); b.y += 2.3;
      vigaEntre(grupo, matPiedraMuralla, a, b, 1.15, 1.5);
    });
    // Postes del pretil instanciados.
    const postes = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.34, 0.42, 2.6, 8), matPiedraClara, 18);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    let idx = 0;
    for (let i = 0; i < 9; i++) {
      const f = i / 8;
      [-6.2, 6.2].forEach((lado) => {
        v.lerpVectors(p1, p2, f).addScaledVector(perp, lado);
        v.y += 1.3;
        m.compose(v, q, esc);
        postes.setMatrixAt(idx++, m);
      });
    }
    grupo.add(postes);
    // Pilares y arco bajo el puente.
    [[59.5, -42, 29.5], [64.5, -56, 31]].forEach(([x, z, alto]) => {
      cilindro(grupo, matPiedraMuralla, 2.7, 3.4, alto, x, alto / 2, z, 14);
      colCilindro(x, z, 3.1, 0, alto);
    });
    const arco = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.25, 8, 22, Math.PI), matPiedraMuralla);
    arco.position.set(62, 19.5, -49);
    arco.rotation.y = -Math.atan2(p2.z - p1.z, p2.x - p1.x);
    grupo.add(arco);
    farol(58.5, 34.6, -36.5, 1.0);
    farol(66.5, 37.8, -58.5, 1.0);
  }

  // --- Torre: centro (88,-68), radio 26, altura 118, tejado hasta ~145 ---
  // Interior hueco y visible: cilindro exterior + cilindro interior, con
  // hueco de entrada al oeste (y32..48) y de salida al este (y84..100,
  // centro 92). La espiral de la ruta (radio 17) queda despejada: la
  // escalera va pegada al muro, entre radio 20 y 25,3.
  const TORRE = { x: 88, z: -68, r: 26 };
  {
    const materialBanda = (base, alto, lado) => {
      const mapa = base.map.clone();
      mapa.needsUpdate = true;
      mapa.repeat.set(11, Math.max(0.7, alto / 17.5));
      return new THREE.MeshStandardMaterial({
        map: mapa, roughness: 1, envMapIntensity: 0.2, side: lado,
      });
    };
    // Banda cilíndrica; si hay hueco, se recorta el arco centrado en el
    // ángulo dado (ángulo en XZ: atan2(z,x); oeste = π, este = 0).
    const banda = (y0, y1, anguloHueco = null, medioHueco = 0.38) => {
      const alto = y1 - y0;
      let thetaStart = 0, thetaLength = Math.PI * 2;
      if (anguloHueco !== null) {
        // En CylinderGeometry x=r·sinθ, z=r·cosθ; el ángulo XZ es π/2−θ.
        thetaStart = Math.PI / 2 - (anguloHueco + Math.PI * 2 - medioHueco);
        thetaLength = Math.PI * 2 - medioHueco * 2;
      }
      const geoExt = new THREE.CylinderGeometry(
        TORRE.r, TORRE.r + (y0 === 0 ? 1.2 : 0), alto, 40, 1, true, thetaStart, thetaLength);
      const ext = new THREE.Mesh(geoExt, materialBanda(matPiedraTorre, alto, THREE.FrontSide));
      ext.position.set(TORRE.x, (y0 + y1) / 2, TORRE.z);
      grupo.add(ext);
      const geoInt = new THREE.CylinderGeometry(
        TORRE.r - 0.95, TORRE.r - 0.95, alto, 40, 1, true, thetaStart, thetaLength);
      const int = new THREE.Mesh(geoInt,
        materialBanda(matPiedraInteriorTorre, alto, THREE.BackSide));
      int.position.copy(ext.position);
      grupo.add(int);
    };
    banda(0, 32);
    banda(32, 48, Math.PI);       // entrada oeste
    banda(48, 84);
    banda(84, 100, 0);            // salida este
    banda(100, 118);
    // Cornisas y zócalo (bandas abiertas: no tapan el interior).
    [32, 48, 84, 100].forEach((y) => {
      const cornisa = new THREE.Mesh(
        new THREE.CylinderGeometry(26.75, 26.75, 1.9, 40, 1, true),
        new THREE.MeshStandardMaterial({
          map: matPiedraClara.map, roughness: 0.95, side: THREE.DoubleSide,
        }));
      cornisa.position.set(TORRE.x, y, TORRE.z);
      grupo.add(cornisa);
    });
    const zocalo = new THREE.Mesh(
      new THREE.CylinderGeometry(28.2, 29.4, 4.4, 40, 1, true),
      new THREE.MeshStandardMaterial({
        map: matPiedraClara.map, roughness: 1, side: THREE.DoubleSide,
      }));
    zocalo.position.set(TORRE.x, 2.2, TORRE.z);
    grupo.add(zocalo);
    sombraFalsa(TORRE.x, TORRE.z, 38, 38, 0.09, 0.8);
    // Tejado cónico de pizarra hasta y≈145, con veleta y bandera.
    const alero = new THREE.Mesh(new THREE.TorusGeometry(27.2, 1.15, 9, 40).rotateX(Math.PI / 2),
      matPiedraClara);
    alero.position.set(TORRE.x, 118.2, TORRE.z);
    grupo.add(alero);
    cono(grupo, matPizarra, 30.5, 27, TORRE.x, 131.5, TORRE.z, 36);
    esfera(grupo, matOro, 1.5, TORRE.x, 145.8, TORRE.z);
    bandera(TORRE.x, 145.5, TORRE.z, matEstandarteAzul, 1.25);
    // Buhardilla en el tejado mirando al sur.
    caja(grupo, matPiedraTorre, 6.5, 7.5, 5.5, TORRE.x, 124.5, TORRE.z + 21.5);
    const ventBuhardilla = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.8), matVentana);
    ventBuhardilla.position.set(TORRE.x, 124.5, TORRE.z + 24.35);
    grupo.add(ventBuhardilla);
    caja(grupo, matPizarra, 8, 0.9, 7, TORRE.x, 128.8, TORRE.z + 21.5, 0, 0.5, 0);
    colCilindro(TORRE.x, TORRE.z, TORRE.r, 0, 118, TORRE.r - 1.0, 1, [
      { y0: 32, y1: 48, angulo: Math.PI, medio: 0.44 },
      { y0: 84, y1: 100, angulo: 0, medio: 0.44 },
    ]);
    colCono(TORRE.x, TORRE.z, 30.5, 118, 145, 2);

    // Marcos luminosos de entrada (oeste) y salida (este).
    const marcoTorre = (angulo, yCentro) => {
      [-0.38, 0.38].forEach((da) => {
        const a = angulo + da;
        const x = TORRE.x + Math.cos(a) * 25.6;
        const z = TORRE.z + Math.sin(a) * 25.6;
        caja(grupo, matPiedraClara, 3.6, 17.5, 2.4, x, yCentro, z, -a);
        const ai = angulo + da * 0.88;
        caja(grupo, matMarcoLuz, 1.1, 16, 0.85,
          TORRE.x + Math.cos(ai) * 25.2, yCentro, TORRE.z + Math.sin(ai) * 25.2, -ai);
      });
      const a1 = angulo - 0.42, a2 = angulo + 0.42;
      const pA = new THREE.Vector3(TORRE.x + Math.cos(a1) * 25.8, yCentro + 8.6,
        TORRE.z + Math.sin(a1) * 25.8);
      const pB = new THREE.Vector3(TORRE.x + Math.cos(a2) * 25.8, yCentro + 8.6,
        TORRE.z + Math.sin(a2) * 25.8);
      vigaEntre(grupo, matPiedraClara, pA, pB, 3.2, 2.3);
      const pC = pA.clone(); pC.y = yCentro - 8.6;
      const pD = pB.clone(); pD.y = yCentro - 8.6;
      vigaEntre(grupo, matPiedraClara, pC, pD, 4.2, 1.9);
      caja(grupo, matMarcoLuz, 1, 0.85, 17.5,
        TORRE.x + Math.cos(angulo) * 25.4, yCentro + 8.05,
        TORRE.z + Math.sin(angulo) * 25.4, -angulo);
    };
    marcoTorre(Math.PI, 40);
    marcoTorre(0, 92);
    const haloSalida = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texBrillo, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.3,
    }));
    haloSalida.position.set(116.5, 92, -68);
    haloSalida.scale.set(34, 34, 1);
    haloSalida.renderOrder = 6;
    grupo.add(haloSalida);
    brillos.push({ sprite: haloSalida, base: 4.8, fase: 7 });
    [-0.58, 0.58].forEach((da) => {
      farol(TORRE.x + Math.cos(da) * 29, 85.5, TORRE.z + Math.sin(da) * 29, 1.05);
      farol(TORRE.x + Math.cos(Math.PI + da) * 29, 33.5,
        TORRE.z + Math.sin(Math.PI + da) * 29, 1.0);
    });

    // Saeteras de luz siguiendo la espiral (cara interior y exterior) y
    // ventanitas en los pisos bajos.
    for (let i = 0; i < 12; i++) {
      const f = i / 11;
      const a = Math.PI + f * Math.PI * 3 + 0.55;
      const y = 44 + f * 48;
      const dirX = Math.cos(a), dirZ = Math.sin(a);
      const interior = new THREE.Mesh(geoVentana, matVentana);
      interior.position.set(TORRE.x + dirX * 24.9, y, TORRE.z + dirZ * 24.9);
      interior.rotation.y = Math.atan2(-dirX, -dirZ);
      interior.scale.set(1.15, 1.45, 1);
      grupo.add(interior);
      const exterior = new THREE.Mesh(geoVentana, matVentana);
      exterior.position.set(TORRE.x + dirX * 26.14, y, TORRE.z + dirZ * 26.14);
      exterior.rotation.y = Math.atan2(dirX, dirZ);
      exterior.scale.set(1.15, 1.45, 1);
      grupo.add(exterior);
    }
    [0.7, 2.2, 3.6, 5.1].forEach((a, i) => {
      ventanita(TORRE.x + Math.cos(a) * 26.5, 16 + (i % 2) * 9,
        TORRE.z + Math.sin(a) * 26.5, Math.atan2(Math.cos(a), Math.sin(a)), 1.15);
    });
    ventanita(TORRE.x, 108, TORRE.z + 26.14, 0, 1.5);
    ventanita(TORRE.x + 26.14, 108, TORRE.z, Math.PI / 2, 1.5);

    // Escalera helicoidal pegada al muro interior (radio 20,1..25,3),
    // bajo la espiral de la ruta: de y33,5 a y85,5 en 1,5 vueltas.
    const N_ESCALONES = 96;
    const escalones = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.2, 0.85, 3.15), matPiedraClara, N_ESCALONES);
    const mensulas = new THREE.InstancedMesh(
      new THREE.BoxGeometry(3.4, 1.5, 1.6), matPiedraInteriorTorre, 24);
    const balaustres = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.15, 0.19, 3.3, 7), matHierro, 24);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(1, 1, 1);
    const puntosPasamanos = [];
    for (let i = 0; i < N_ESCALONES; i++) {
      const f = i / (N_ESCALONES - 1);
      const a = Math.PI + f * Math.PI * 3;
      const y = 33.5 + f * 52;
      e.set(0, -a, 0); q.setFromEuler(e);
      m.compose(v.set(TORRE.x + Math.cos(a) * 22.7, y, TORRE.z + Math.sin(a) * 22.7), q, esc);
      escalones.setMatrixAt(i, m);
      if (i % 4 === 0) {
        const j = i / 4;
        m.compose(v.set(TORRE.x + Math.cos(a) * 23.6, y - 1.15, TORRE.z + Math.sin(a) * 23.6), q, esc);
        mensulas.setMatrixAt(j, m);
        m.compose(v.set(TORRE.x + Math.cos(a) * 20.15, y + 1.65, TORRE.z + Math.sin(a) * 20.15),
          new THREE.Quaternion(), esc);
        balaustres.setMatrixAt(j, m);
        if (i % 12 === 0) {
          colEsfera(TORRE.x + Math.cos(a) * 22.7, y, TORRE.z + Math.sin(a) * 22.7, 3.1, 2);
        }
      }
      puntosPasamanos.push(new THREE.Vector3(
        TORRE.x + Math.cos(a) * 20.15, y + 3.35, TORRE.z + Math.sin(a) * 20.15));
    }
    grupo.add(escalones, mensulas, balaustres);
    const pasamanos = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(puntosPasamanos), 190, 0.21, 6), matMaderaOscura);
    grupo.add(pasamanos);
    // Rellanos de entrada y salida.
    cajaC(grupo, matPiedraClara, 17, 1.3, 16, 69.5, 32.6, -68, 0, 0, 0, 1);
    cajaC(grupo, matPiedraClara, 17, 1.3, 16, 104.5, 85.2, -68, 0, 0, 0, 1);
    // Antorchas y faroles colgantes siguiendo la subida.
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const a = Math.PI + f * Math.PI * 3 + 0.35;
      const y = 37 + f * 52;
      antorcha(TORRE.x + Math.cos(a) * 23.9, y, TORRE.z + Math.sin(a) * 23.9,
        Math.atan2(-Math.cos(a), -Math.sin(a)), 0.95);
    }
    // Estandartes interiores y lámpara central colgando del tejado.
    [Math.PI / 2, -Math.PI / 2].forEach((a, i) => {
      estandarte(TORRE.x + Math.cos(a) * 23.9, 79, TORRE.z + Math.sin(a) * 23.9,
        Math.atan2(-Math.cos(a), -Math.sin(a)),
        i ? matEstandarteAzul : matEstandarteRojo, 6.5, 18);
    });
    cilindro(grupo, matHierro, 0.14, 0.14, 19, TORRE.x, 108.5, TORRE.z, 6);
    farol(TORRE.x, 98, TORRE.z, 1.7);
    // Suelo de la torre con alfombra, barriles y cajas (vista al bajar).
    const sueloTorre = new THREE.Mesh(new THREE.CircleGeometry(25.2, 36).rotateX(-Math.PI / 2), matAdoquin);
    sueloTorre.position.set(TORRE.x, 2.05, TORRE.z);
    grupo.add(sueloTorre);
    const alfombraTorre = new THREE.Mesh(new THREE.CircleGeometry(10.5, 28).rotateX(-Math.PI / 2), matAzul);
    alfombraTorre.position.set(TORRE.x, 2.16, TORRE.z);
    grupo.add(alfombraTorre);
    [[72, -52], [76, -84], [102, -82]].forEach(([x, z]) => {
      cilindro(detalleMenor, matMadera, 2.6, 2.6, 5.8, x, 5, z, 14);
      colCilindro(x, z, 2.8, 2, 7.9, 0, 0);
    });
    caja(detalleMenor, matMadera, 6, 6, 6, 98, 5.1, -54, 0.5);
    colCaja(98, 5.1, -54, 3.2, 3, 3.2, 0.5, 0, 0, 0);
  }

  // --- Gárgolas: borde del tejado de la sala y de la torre ---
  // Giran la cabeza mirando al jugador cuando pasa cerca (ver animar).
  function gargola(x, y, z, ry, escala = 1.15) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.scale.setScalar(escala);
    grupo.add(g);
    caja(g, matPiedraClara, 4.6, 1.15, 4.8, 0, -0.55, 0);
    esfera(g, matGargola, 1.72, 0, 1.55, -0.45, 1.14, 0.9, 1.28); // cuartos traseros
    const torso = esfera(g, matGargola, 1.38, 0, 3.05, 0.28, 1, 1.34, 0.92);
    torso.rotation.x = 0.34;
    [-1, 1].forEach((lado) => {
      esfera(g, matGargola, 0.95, lado * 1.45, 1.25, 0.55, 0.8, 1.05, 1.25); // muslo
      const brazo = cilindro(g, matGargola, 0.42, 0.52, 3.6, lado * 1.3, 2.1, 1.15, 9);
      brazo.rotation.x = 0.62;
      esfera(g, matGargola, 0.62, lado * 1.3, 0.55, 2.15, 1, 0.62, 1.35); // garra
      // Ala plegada a la espalda.
      const ala = esfera(g, matGargola, 1.78, lado * 1.95, 4.55, -1.05, 0.2, 1.5, 0.88);
      ala.rotation.z = -lado * 0.62;
      ala.rotation.x = -0.28;
      const puntaAla = cono(g, matGargola, 0.5, 2.4, lado * 2.95, 6.6, -1.35, 8);
      puntaAla.rotation.z = -lado * 0.55;
    });
    // Cola enroscada y púas dorsales.
    const cola = cilindro(g, matGargola, 0.3, 0.55, 3.8, 0.9, 0.75, -2.1, 8);
    cola.rotation.set(1.25, 0, -0.5);
    cono(g, matGargola, 0.42, 1.5, 1.75, 1.1, -3.2, 7).rotation.x = -1.1;
    [4.5, 3.7, 2.9].forEach((yPua, i) => {
      cono(g, matGargola, 0.34, 1.05, 0, yPua, -0.95 - i * 0.22, 7).rotation.x = -0.55;
    });
    // Cabeza articulada (es la que sigue al jugador).
    const cabeza = new THREE.Group();
    cabeza.position.set(0, 5.2, 0.9);
    cabeza.userData.noFusionar = true; // sigue al jugador
    g.add(cabeza);
    esfera(cabeza, matGargola, 1.06, 0, 0, 0, 1, 0.92, 1.05);
    esfera(cabeza, matGargola, 0.72, 0, -0.3, 0.82, 1.05, 0.72, 1.05); // hocico
    caja(cabeza, matGargola, 1.55, 0.42, 0.7, 0, 0.42, 0.72);          // ceño
    [-1, 1].forEach((lado) => {
      const cuerno = cono(cabeza, matGargola, 0.34, 1.7, lado * 0.74, 0.78, -0.28, 8);
      cuerno.rotation.set(-0.55, 0, -lado * 0.68);
      const oreja = cono(cabeza, matGargola, 0.42, 1.25, lado * 1.08, 0.28, -0.1, 7);
      oreja.rotation.z = -lado * 1.15;
      oreja.scale.z = 0.45;
      const ojo = esfera(cabeza,
        new THREE.MeshBasicMaterial({ color: 0xffb03c }),
        0.17, lado * 0.4, 0.14, 0.95);
      ojo.scale.z = 0.6;
      const colmillo = cono(cabeza,
        new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.5 }),
        0.13, 0.62, lado * 0.42, -0.78, 1.28, 6);
      colmillo.rotation.x = Math.PI;
      esfera(cabeza, matHierro, 0.13, lado * 0.3, -0.08, 1.48); // ollar
    });
    gargolas.push({ grupo: g, cabeza, baseQ: new THREE.Quaternion(), fase: rand() * 100 });
    colEsfera(x, y + 3.1 * escala, z, 3.5 * escala, 0);
    return g;
  }
  gargola(-59, 53.2, -39, -Math.PI / 2 - 0.35, 1.1);
  gargola(-59, 53.2, 39, -Math.PI / 2 + 0.35, 1.1);
  gargola(59, 53.2, -39, Math.PI / 2 + 0.35, 1.1);
  gargola(59, 53.2, 39, Math.PI / 2 - 0.35, 1.1);
  [-0.62, 0.62, Math.PI, -Math.PI / 2].forEach((a) => {
    gargola(TORRE.x + Math.cos(a) * 27.6, 118.7, TORRE.z + Math.sin(a) * 27.6,
      Math.atan2(Math.cos(a), Math.sin(a)), 1.28);
  });

  // --- Entorno: árboles oscuros, rocas, matas, luna y estrellas ---
  const N_ARBOLES = 150;
  const troncos = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.34, 0.62, 1, 7).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 }), N_ARBOLES);
  const copas = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 9).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.15 }), N_ARBOLES * 3);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(),
      col = new THREE.Color();
    let colocados = 0, intentos = 0;
    while (colocados < N_ARBOLES && intentos < 4000) {
      intentos++;
      const a = rand() * Math.PI * 2;
      const radio = 185 + rand() * 260;
      const x = Math.cos(a) * radio, z = Math.sin(a) * radio;
      if (Math.abs(x) < 27 && z > 110) continue;          // camino del sur
      if (x < -145 && Math.abs(z) < 30) continue;         // aproximación oeste
      if (Math.abs(x) < 168 && Math.abs(z) < 143) continue; // dentro del foso
      // Pasillo de vuelo: ningún árbol a menos de 22 m de la ruta
      // exterior (antes uno caía justo sobre el tramo este y la abeja
      // atravesaba su copa; auditado con raycast contra las mallas).
      const SEG_RUTA = [
        [0, 172, 112, 128], [112, 128, 188, -25], [188, -25, 122, -140],
        [122, -140, -92, -150], [-92, -150, -192, 12], [-192, 12, -106, 15],
        [142, -18, 144, 98], [144, 98, 88, 205], [88, 205, 18, 302],
        [18, 302, -8, 240], [-8, 240, 0, 172],
      ];
      let enRuta = false;
      for (const [ax, az, bx, bz] of SEG_RUTA) {
        const dx = bx - ax, dz = bz - az;
        const f = Math.max(0, Math.min(1,
          ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(x - (ax + dx * f), z - (az + dz * f)) < 22) { enRuta = true; break; }
      }
      if (enRuta) continue;
      const alto = 23 + rand() * 17;
      const giro = rand() * Math.PI * 2;
      e.set((rand() - 0.5) * 0.05, giro, (rand() - 0.5) * 0.05); q.setFromEuler(e);
      m.compose(v.set(x, -0.4, z), q, esc.set(2.6, alto * 0.42, 2.6));
      troncos.setMatrixAt(colocados, m);
      col.setHSL(0.36 + rand() * 0.05, 0.42, 0.10 + rand() * 0.07);
      for (let capa = 0; capa < 3; capa++) {
        const f = capa / 3;
        const radioCopa = (8.6 - capa * 2.3) * (alto / 30);
        m.compose(
          v.set(x, alto * (0.3 + f * 0.42), z), q,
          esc.set(radioCopa, alto * 0.46, radioCopa));
        copas.setMatrixAt(colocados * 3 + capa, m);
        copas.setColorAt(colocados * 3 + capa,
          col.clone().offsetHSL(0, 0, capa * 0.018));
      }
      if (radio < 300) colEsfera(x, alto * 0.62, z, 7.5 * (alto / 30), 2);
      colocados++;
    }
    troncos.count = colocados;
    copas.count = colocados * 3;
  }
  grupo.add(troncos, copas);

  const N_ROCAS = 95;
  const rocas = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x5b5862, roughness: 1, flatShading: true }),
    N_ROCAS);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(),
      col = new THREE.Color();
    for (let i = 0; i < N_ROCAS; i++) {
      let x, z;
      if (i < 55) { // orilla exterior del foso
        const lado = Math.floor(rand() * 4);
        const t = rand() * 2 - 1;
        if (lado === 0) { x = t * 152; z = 129 + rand() * 6; }
        else if (lado === 1) { x = t * 152; z = -129 - rand() * 6; }
        else if (lado === 2) { x = 154 + rand() * 6; z = t * 127; }
        else { x = -154 - rand() * 6; z = t * 127; }
        if (Math.abs(x) < 13 && z > 100) x += 26; // no invadir el puente
      } else {
        const a = rand() * Math.PI * 2, radio = 175 + rand() * 210;
        x = Math.cos(a) * radio; z = Math.sin(a) * radio;
        if (Math.abs(x) < 16 && z > 110) x += 34;
      }
      const s = 0.9 + rand() * 2.9;
      e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e);
      m.compose(v.set(x, s * 0.32, z), q, esc.set(s, s * (0.55 + rand() * 0.4), s));
      rocas.setMatrixAt(i, m);
      col.setHSL(0.68, 0.06, 0.3 + rand() * 0.16);
      rocas.setColorAt(i, col);
    }
  }
  grupo.add(rocas);

  const N_MATAS = 850;
  const matas = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ roughness: 1 }), N_MATAS);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), v = new THREE.Vector3(), esc = new THREE.Vector3(),
      col = new THREE.Color();
    let colocadas = 0, intentos = 0;
    while (colocadas < N_MATAS && intentos < 9000) {
      intentos++;
      const x = -285 + rand() * 570, z = -255 + rand() * 560;
      const enFoso = Math.abs(x) < 152 && Math.abs(z) < 127 &&
        (Math.abs(x) > 126 || Math.abs(z) > 101);
      if (enFoso) continue;
      if (Math.abs(x) < 63 && Math.abs(z) < 47) continue;                 // sala
      if (Math.hypot(x - TORRE.x, z - TORRE.z) < 31) continue;            // torre
      if (Math.abs(x) < 11 && z > 88) continue;                           // puente/camino
      const alto = 1.1 + rand() * 2.1;
      e.set((rand() - 0.5) * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.35);
      q.setFromEuler(e);
      m.compose(v.set(x, 0, z), q, esc.set(0.9 + rand() * 1.1, alto, 0.9 + rand() * 1.1));
      matas.setMatrixAt(colocadas, m);
      col.setHSL(0.33 + rand() * 0.06, 0.45, 0.13 + rand() * 0.13);
      matas.setColorAt(colocadas, col);
      colocadas++;
    }
    matas.count = colocadas;
  }
  grupo.add(matas);

  // Luna con halo y estrellas (el cielo y la niebla los pone main).
  const lunaSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texLuna, transparent: true, depthWrite: false, fog: false,
  }));
  lunaSprite.position.set(-435, 315, -565);
  lunaSprite.scale.set(98, 98, 1);
  lunaSprite.renderOrder = -1;
  grupo.add(lunaSprite);
  const haloLuna = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texBrillo, color: 0xaec6ff, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.4, fog: false,
  }));
  haloLuna.position.copy(lunaSprite.position);
  haloLuna.scale.set(230, 230, 1);
  haloLuna.renderOrder = -1;
  grupo.add(haloLuna);

  const N_ESTRELLAS = 1400;
  const geoEstrellas = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(N_ESTRELLAS * 3);
    const colores = new Float32Array(N_ESTRELLAS * 3);
    const col = new THREE.Color();
    for (let i = 0; i < N_ESTRELLAS; i++) {
      const a = rand() * Math.PI * 2;
      const elev = Math.asin(0.08 + rand() * 0.92);
      const r = 845;
      pos[i * 3] = Math.cos(a) * Math.cos(elev) * r;
      pos[i * 3 + 1] = Math.sin(elev) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;
      col.setHSL(rand() < 0.75 ? 0.62 : 0.1, rand() * 0.45, 0.72 + rand() * 0.28);
      colores.set([col.r, col.g, col.b], i * 3);
    }
    geoEstrellas.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geoEstrellas.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  }
  const estrellas = new THREE.Points(geoEstrellas, new THREE.PointsMaterial({
    size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true,
    opacity: 0.9, depthWrite: false, fog: false,
  }));
  estrellas.frustumCulled = false;
  estrellas.renderOrder = -1;
  grupo.add(estrellas);

  // Polvo dorado flotando en la sala/torre y luciérnagas fuera.
  function puntosFlotantes(n, generador, color, tamano, parpadeo) {
    const pos = new Float32Array(n * 3);
    const semilla = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = generador();
      pos.set([x, y, z], i * 3);
      semilla[i] = rand() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSemilla', new THREE.BufferAttribute(semilla, 1));
    const uniformes = { uTiempo: { value: 0 } };
    const puntos = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: uniformes,
      vertexShader: `
        attribute float aSemilla;
        uniform float uTiempo;
        varying float vBrillo;
        void main(){
          vec3 p = position;
          float t = uTiempo * 0.4 + aSemilla;
          p.x += sin(t * 0.8) * 1.8;
          p.y += sin(t * 1.15) * 1.1;
          p.z += cos(t * 0.66) * 1.8;
          vBrillo = ${parpadeo
            ? 'pow(0.5 + 0.5 * sin(uTiempo * 1.6 + aSemilla * 9.0), 5.0)'
            : '0.45 + 0.55 * (0.5 + 0.5 * sin(uTiempo * 0.9 + aSemilla * 7.0))'};
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(${tamano} / -mv.z, 0.0, 8.0) * step(0.03, vBrillo);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vBrillo;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.04, d) * vBrillo * 0.75;
          gl_FragColor = vec4(vec3(${color}) * (0.65 + vBrillo), a);
        }`,
    }));
    puntos.frustumCulled = false;
    grupo.add(puntos);
    return { puntos, geo, uniformes, n };
  }
  const polvo = puntosFlotantes(650, () => {
    if (rand() < 0.68) return [-50 + rand() * 100, 10 + rand() * 38, -34 + rand() * 68];
    const a = rand() * Math.PI * 2, r = rand() * 19;
    return [TORRE.x + Math.cos(a) * r, 36 + rand() * 58, TORRE.z + Math.sin(a) * r];
  }, '1.0, 0.82, 0.52', '95.0', false);
  const luciernagas = puntosFlotantes(170, () => {
    const a = rand() * Math.PI * 2, r = 40 + rand() * 190;
    return [Math.cos(a) * r, 2 + rand() * 15, Math.sin(a) * r];
  }, '0.82, 1.0, 0.45', '130.0', true);

  // Detalle menor del patio: pozo, carro con heno, muñeco de entrenamiento.
  {
    const pozo = new THREE.Group();
    pozo.position.set(-94, 0, 58);
    detalleMenor.add(pozo);
    cilindro(pozo, matPiedraMuralla, 5.2, 5.8, 4.6, 0, 2.3, 0, 16);
    const aguaPozo = new THREE.Mesh(new THREE.CircleGeometry(4.4, 18).rotateX(-Math.PI / 2), matAgua);
    aguaPozo.position.y = 3.9;
    pozo.add(aguaPozo);
    [-4.6, 4.6].forEach((x) => cilindro(pozo, matMaderaOscura, 0.45, 0.55, 10.5, x, 5.2, 0, 8));
    caja(pozo, matPizarra, 12.5, 0.8, 8.5, 0, 11.6, 0, 0, 0.32, 0);
    cilindro(pozo, matMadera, 0.5, 0.5, 9.6, 0, 9.4, 0, 9).rotation.z = Math.PI / 2;
    cilindro(pozo, matMaderaOscura, 1.5, 1.15, 2.2, 0, 6.6, 0, 12);
    colCilindro(-94, 58, 5.9, 0, 5, 0, 0);

    const carro = new THREE.Group();
    carro.position.set(94, 0, 64);
    carro.rotation.y = -0.5;
    detalleMenor.add(carro);
    caja(carro, matMadera, 15, 1.1, 8, 0, 4.6, 0);
    [-3.9, 3.9].forEach((z) => caja(carro, matMadera, 15, 3.2, 0.7, 0, 6.6, z));
    [-7.2, 7.2].forEach((x) => caja(carro, matMadera, 0.7, 3.2, 8, x, 6.6, 0));
    [-4.6, 4.6].forEach((z) => {
      const rueda = cilindro(carro, matMaderaOscura, 3.4, 3.4, 0.8, -1, 3.4, z, 16);
      rueda.rotation.x = Math.PI / 2;
      const buje = cilindro(carro, matHierro, 0.8, 0.8, 1.1, -1, 3.4, z, 10);
      buje.rotation.x = Math.PI / 2;
    });
    esfera(carro, matHeno, 4.6, -2.5, 8.6, 0, 1.25, 0.72, 0.85);
    esfera(carro, matHeno, 3.9, 3.6, 8.2, 0.6, 1.15, 0.68, 0.8);
    vigaEntre(carro, matMaderaOscura, new THREE.Vector3(7, 4.4, -2.6),
      new THREE.Vector3(15, 1.2, -3.4), 0.55, 0.55);
    vigaEntre(carro, matMaderaOscura, new THREE.Vector3(7, 4.4, 2.6),
      new THREE.Vector3(15, 1.2, 3.4), 0.55, 0.55);
    colCaja(94, 5.5, 64, 8.5, 5.5, 5, -0.5, 0, 0, 0);

    // Muñeco de entrenamiento con escudo en el patio noroeste.
    const muneco = new THREE.Group();
    muneco.position.set(-94, 0, -58);
    muneco.rotation.y = 0.8;
    detalleMenor.add(muneco);
    cilindro(muneco, matMaderaOscura, 0.55, 0.7, 11, 0, 5.5, 0, 9);
    caja(muneco, matMaderaOscura, 7.5, 0.8, 0.8, 0, 8.6, 0);
    esfera(muneco, matHeno,
      1.7, 0, 10.4, 0, 0.9, 1.05, 0.9);
    esfera(muneco, matAzul, 1.9, 0, 6.6, 1.15, 0.95, 1.35, 0.32);
    caja(muneco, matOro, 0.55, 4.4, 0.3, 0, 6.6, 1.72);
    colCilindro(-94, -58, 2.4, 0, 11, 0, 0);
    [[-104, -44], [104, 40], [-104, 34]].forEach(([x, z]) => {
      const bala = cilindro(detalleMenor,
        matHeno,
        3, 3, 4.6, x, 3, z, 14);
      bala.rotation.z = Math.PI / 2;
      colEsfera(x, 3, z, 3.4, 0);
    });
  }

  // --- Animales con vida propia (sin escolta: nadie sigue al jugador) ---
  const matCuervo = new THREE.MeshStandardMaterial({
    color: 0x171a24, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.9,
  });
  const matCuervoAla = new THREE.MeshStandardMaterial({
    color: 0x232838, roughness: 0.6, metalness: 0.2, envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });

  // Cuervo mirando hacia +Z, con cabeza y alas articuladas.
  function crearCuervo() {
    const g = new THREE.Group();
    const cuerpo = esfera(g, matCuervo, 1.05, 0, 1.55, 0, 0.88, 0.95, 1.45);
    cuerpo.rotation.x = -0.38;
    esfera(g, matCuervoAla, 0.82, 0, 1.35, 0.85, 0.85, 0.9, 1); // pecho
    const cola = caja(g, matCuervo, 1.25, 0.16, 2.7, 0, 1.15, -2.05, 0, 0.42, 0);
    cola.geometry.translate(0, 0, -0.4);
    const cabeza = new THREE.Group();
    cabeza.position.set(0, 2.55, 1.25);
    cabeza.userData.noFusionar = true;
    g.add(cabeza);
    esfera(cabeza, matCuervo, 0.68, 0, 0, 0, 0.92, 0.95, 1.05);
    const pico = cono(cabeza, matHierro, 0.3, 1.35, 0, -0.08, 1.05, 9);
    pico.rotation.x = Math.PI / 2 + 0.14;
    pico.scale.x = 0.72;
    [-1, 1].forEach((lado) => {
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0x0a0a0c }),
        0.13, lado * 0.42, 0.22, 0.48);
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0xffffff }),
        0.045, lado * 0.47, 0.3, 0.58);
    });
    const alas = [];
    [-1, 1].forEach((lado) => {
      const pivote = new THREE.Group();
      pivote.position.set(lado * 0.72, 2.05, 0.35);
      pivote.userData.noFusionar = true; // aleteo
      g.add(pivote);
      const ala = esfera(pivote, matCuervoAla, 1, lado * 1.95, 0, -0.25, 2.05, 0.16, 0.95);
      ala.rotation.y = lado * 0.12;
      const punta = esfera(pivote, matCuervoAla, 1, lado * 3.7, 0, -0.75, 1.25, 0.13, 0.62);
      punta.rotation.y = lado * 0.42;
      alas.push(pivote);
    });
    [-1, 1].forEach((lado) => {
      cilindro(g, matHierro, 0.11, 0.13, 1.05, lado * 0.42, 0.52, 0.25, 6);
      caja(g, matHierro, 0.55, 0.14, 0.95, lado * 0.42, 0.07, 0.5);
    });
    return { grupo: g, cabeza, alas, cola };
  }

  const cuervos = [];
  // Posados en almenas, tejados y la cornisa de la torre.
  [
    [-84, 30.1, 101.6, 0.4], [-30, 30.1, -101.6, 2.8], [62, 30.1, -101.6, -2.4],
    [-127.6, 30.1, -44, 1.9], [127.6, 30.1, 38, -1.4],
    [-34, 72.9, 0, 1.2], [38, 72.9, 0, -0.7],
    [88, 119.6, -95.2, 3.0],
  ].forEach(([x, y, z, ry]) => {
    const cuervo = crearCuervo();
    cuervo.grupo.position.set(x, y, z);
    cuervo.grupo.rotation.y = ry;
    cuervo.grupo.scale.setScalar(1.12);
    grupo.add(cuervo.grupo);
    cuervos.push({ ...cuervo, tipo: 'posado', fase: rand() * 100, ry });
  });
  // Dos voladores: despegan de su posadero, dan una vuelta en círculo
  // sobre el castillo y vuelven al mismo sitio. Ciclo de 42 s.
  [
    {
      posadero: new THREE.Vector3(-42, 30.1, 101.6), ry: 0.2,
      centro: new THREE.Vector3(-42, 54, 57), radio: 44.6,
      angulo0: Math.PI / 2, sentido: 1, desfase: 6,
    },
    {
      posadero: new THREE.Vector3(116.5, 39.2, -90), ry: 1.4,
      centro: new THREE.Vector3(69, 64, -90), radio: 47.5,
      angulo0: 0, sentido: -1, desfase: 24,
    },
  ].forEach((cfg) => {
    const cuervo = crearCuervo();
    cuervo.grupo.userData.noFusionar = true; // vuela: nada se fusiona
    cuervo.grupo.position.copy(cfg.posadero);
    cuervo.grupo.rotation.y = cfg.ry;
    cuervo.grupo.scale.setScalar(1.18);
    grupo.add(cuervo.grupo);
    cuervos.push({ ...cuervo, tipo: 'volador', fase: rand() * 100, ...cfg });
  });

  // Búho en la repisa sobre la salida este de la torre: gira la cabeza
  // despacio y, si el jugador sale por la ventana, lo sigue con la mirada.
  const buho = (() => {
    caja(grupo, matPiedraClara, 5.4, 1.1, 6.4, 114.6, 101.7, -68);
    const g = new THREE.Group();
    g.position.set(115.2, 102.25, -68);
    g.rotation.y = Math.PI / 2; // mirando al este, hacia la salida
    g.scale.setScalar(1.25);
    grupo.add(g);
    const matBuho = new THREE.MeshStandardMaterial({ color: 0x6e5236, roughness: 0.95 });
    const matBuhoClaro = new THREE.MeshStandardMaterial({ color: 0xcbb28a, roughness: 0.95 });
    const matBuhoOscuro = new THREE.MeshStandardMaterial({ color: 0x4a3823, roughness: 0.95 });
    esfera(g, matBuho, 1.45, 0, 1.85, 0, 0.92, 1.22, 0.88);          // cuerpo
    esfera(g, matBuhoClaro, 1.12, 0, 1.62, 0.72, 0.78, 1.08, 0.55);  // pecho
    [-1, 1].forEach((lado) => {
      const ala = esfera(g, matBuhoOscuro, 1.25, lado * 1.18, 1.95, -0.28, 0.42, 1.3, 0.82);
      ala.rotation.z = lado * 0.18;
      cilindro(g, matOro, 0.13, 0.16, 0.85, lado * 0.55, 0.42, 0.35, 6); // patas
      caja(g, matOro, 0.62, 0.16, 1.05, lado * 0.55, 0.08, 0.62);         // garras
    });
    caja(g, matBuhoOscuro, 1.5, 0.22, 2.1, 0, 0.85, -1.25, 0, 0.5, 0);    // cola
    const cabeza = new THREE.Group();
    cabeza.position.set(0, 3.85, 0.18);
    cabeza.userData.noFusionar = true;
    g.add(cabeza);
    esfera(cabeza, matBuho, 1.18, 0, 0, 0, 1.08, 0.92, 0.92);
    [-1, 1].forEach((lado) => {
      const disco = esfera(cabeza, matBuhoClaro, 0.62, lado * 0.5, 0.08, 0.82, 1, 1.08, 0.42);
      disco.rotation.y = lado * 0.35;
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0xffb03c }),
        0.27, lado * 0.5, 0.14, 1.12);
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0x14100c }),
        0.14, lado * 0.5, 0.14, 1.34);
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0xffffff }),
        0.05, lado * 0.58, 0.26, 1.44);
      const penacho = cono(cabeza, matBuhoOscuro, 0.34, 1.15, lado * 0.82, 1.02, -0.05, 7);
      penacho.rotation.z = -lado * 0.42;
    });
    const pico = cono(cabeza, matHierro, 0.24, 0.62, 0, -0.34, 1.08, 8);
    pico.rotation.x = Math.PI / 2 + 0.55;
    return { grupo: g, cabeza };
  })();

  // Murciélagos revoloteando por la sala en trayectorias suaves.
  const murcielagos = [];
  {
    const matMurcielago = new THREE.MeshStandardMaterial({
      color: 0x3a3040, roughness: 0.9, side: THREE.DoubleSide,
    });
    const matAlaMurcielago = new THREE.MeshStandardMaterial({
      color: 0x4a3a4e, roughness: 0.85, side: THREE.DoubleSide,
      emissive: 0x1c1226, emissiveIntensity: 0.5,
    });
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.userData.noFusionar = true;
      grupo.add(g);
      esfera(g, matMurcielago, 0.72, 0, 0, 0, 0.85, 0.9, 1.35);
      esfera(g, matMurcielago, 0.52, 0, 0.28, 0.95, 0.95, 0.9, 0.95);
      [-1, 1].forEach((lado) => {
        const oreja = cono(g, matMurcielago, 0.26, 0.85, lado * 0.34, 0.92, 0.85, 7);
        oreja.rotation.z = -lado * 0.3;
        esfera(g, new THREE.MeshBasicMaterial({ color: 0xffcf6a }),
          0.1, lado * 0.24, 0.4, 1.38);
      });
      const alas = [];
      [-1, 1].forEach((lado) => {
        const pivote = new THREE.Group();
        pivote.position.set(lado * 0.5, 0.32, 0.25);
        g.add(pivote);
        const ala = esfera(pivote, matAlaMurcielago, 1, lado * 2.3, 0, -0.35, 2.45, 0.07, 1.05);
        ala.rotation.y = lado * 0.18;
        const dedo = cilindro(pivote, matMurcielago, 0.07, 0.1, 4.6, lado * 2.3, 0.06, 0.45, 5);
        dedo.rotation.z = Math.PI / 2;
        alas.push(pivote);
      });
      g.scale.setScalar(1.05);
      murcielagos.push({
        grupo: g, alas,
        centro: new THREE.Vector3(-26 + (i % 3) * 26, 35 + (i % 2) * 6, i < 3 ? -13 : 13),
        radioX: 17 + rand() * 9, radioZ: 10 + rand() * 7,
        vel: 0.32 + rand() * 0.16, fase: rand() * 100,
        previa: new THREE.Vector3(),
      });
    }
  }

  // Gato sentado junto a la chimenea, sobre la alfombra: respira, mueve
  // la cola y de vez en cuando mira al fuego o al jugador si se acerca.
  const gato = (() => {
    const g = new THREE.Group();
    g.userData.noFusionar = true;
    g.position.set(-32.5, 6.15, 24.5);
    g.rotation.y = Math.atan2(-42 + 32.5, 30 - 24.5); // hacia el fuego
    g.scale.setScalar(1.3);
    grupo.add(g);
    const matGato = new THREE.MeshStandardMaterial({ color: 0xd9822e, roughness: 0.95 });
    const matGatoClaro = new THREE.MeshStandardMaterial({ color: 0xf2d8ae, roughness: 0.95 });
    const matGatoOscuro = new THREE.MeshStandardMaterial({ color: 0xa85a1c, roughness: 0.95 });
    esfera(g, matGato, 1.55, 0, 1.25, -0.55, 1.08, 0.92, 1.18);       // cuartos
    const torso = esfera(g, matGato, 1.28, 0, 2.45, 0.25, 0.88, 1.28, 0.85);
    esfera(g, matGatoClaro, 0.92, 0, 2.25, 0.95, 0.72, 1.05, 0.5);    // pecho
    [-1, 1].forEach((lado) => {
      esfera(g, matGato, 0.85, lado * 1.25, 0.95, 0.35, 0.62, 0.95, 1.2); // muslo
      cilindro(g, matGato, 0.34, 0.4, 2.3, lado * 0.58, 1.15, 1.05, 9);   // pata delantera
      esfera(g, matGatoClaro, 0.48, lado * 0.58, 0.28, 1.45, 1, 0.55, 1.35); // zarpa
    });
    // Rayas del lomo.
    [3.35, 2.75, 2.15].forEach((y, i) => {
      const raya = new THREE.Mesh(
        new THREE.TorusGeometry(1.12 - i * 0.06, 0.13, 6, 18, Math.PI * 1.15), matGatoOscuro);
      raya.position.set(0, y, 0.1);
      raya.rotation.set(0.35, 0, Math.PI * 0.92);
      raya.scale.set(0.92, 1, 0.85);
      g.add(raya);
    });
    const cabeza = new THREE.Group();
    cabeza.position.set(0, 4.35, 0.55);
    g.add(cabeza);
    esfera(cabeza, matGato, 1.02, 0, 0, 0, 1.02, 0.92, 0.95);
    esfera(cabeza, matGatoClaro, 0.58, 0, -0.38, 0.72, 1.05, 0.72, 0.8); // hocico
    const orejas = [];
    [-1, 1].forEach((lado) => {
      const oreja = new THREE.Group();
      oreja.position.set(lado * 0.68, 0.82, -0.08);
      cabeza.add(oreja);
      const pabellon = cono(oreja, matGato, 0.46, 1.05, 0, 0.42, 0, 8);
      pabellon.scale.z = 0.55;
      pabellon.rotation.z = -lado * 0.22;
      const interior = cono(oreja,
        new THREE.MeshStandardMaterial({ color: 0xe8a0a8, roughness: 0.9 }),
        0.27, 0.72, 0, 0.36, 0.16, 8);
      interior.scale.z = 0.4;
      interior.rotation.z = -lado * 0.22;
      orejas.push(oreja);
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0x7ac74f }),
        0.19, lado * 0.4, 0.18, 0.86);
      esfera(cabeza, new THREE.MeshBasicMaterial({ color: 0x14100c }),
        0.085, lado * 0.4, 0.18, 1.02);
      // Bigotes.
      [0, 1, 2].forEach((i) => {
        const bigote = cilindro(cabeza,
          new THREE.MeshBasicMaterial({ color: 0xf4ead5 }),
          0.016, 0.016, 1.5, lado * 1.05, -0.32 + i * 0.14, 0.95, 4);
        bigote.rotation.z = Math.PI / 2 - lado * (0.16 - i * 0.13);
        bigote.rotation.y = lado * 0.35;
      });
    });
    esfera(cabeza, new THREE.MeshStandardMaterial({ color: 0xd96a7a, roughness: 0.7 }),
      0.16, 0, -0.22, 1.22, 1.15, 0.75, 0.6); // nariz
    // Cola enroscada alrededor, con la punta articulada.
    const colaBase = new THREE.Group();
    colaBase.position.set(1.35, 0.55, -1.15);
    g.add(colaBase);
    const seg1 = cilindro(colaBase, matGato, 0.3, 0.38, 2.6, 0.65, 0.1, 0.9, 9);
    seg1.rotation.set(1.25, 0, -0.85);
    const colaPunta = new THREE.Group();
    colaPunta.position.set(1.55, 0.32, 2.15);
    colaBase.add(colaPunta);
    const seg2 = cilindro(colaPunta, matGato, 0.24, 0.3, 2.1, -0.55, 0.16, 0.72, 9);
    seg2.rotation.set(1.35, 0, 0.95);
    esfera(colaPunta, matGatoClaro, 0.34, -1.28, 0.42, 1.32);
    [0.7, 1.35].forEach((d) => {
      const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.1, 6, 14), matGatoOscuro);
      anillo.position.set(1.35 - d * 0.62, 0.55 + d * 0.1, -1.15 + d * 1.55);
      anillo.rotation.x = 1.1;
      g.add(anillo);
    });
    colEsfera(-32.5, 9.4, 24.5, 2.6, 0);
    return { grupo: g, cabeza, torso, colaPunta, orejas };
  })();

  // --- Fusión de geometría estática ---
  // El castillo tiene cientos de piezas pequeñas (libros, faroles,
  // contrafuertes, ventanitas...): se fusionan por material y zona en
  // pocas mallas para no disparar los draw calls en Quest. La zona
  // (celdas de ~150x90x150) conserva el descarte por frustum. Lo animado
  // lleva userData.noFusionar (cabezas, alas, telas, animales que se
  // mueven) y el detalle menor se fusiona aparte para poder ocultarlo
  // en calidad baja.
  function fusionarEstaticos(raiz) {
    raiz.updateMatrixWorld(true);
    const cubos = new Map();
    const aRetirar = [];
    const recorrer = (obj, excluido) => {
      const ex = excluido || (obj !== raiz && obj.userData.noFusionar);
      if (!ex && obj.isMesh && !obj.isInstancedMesh && obj !== raiz) {
        const centro = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
        const clave = obj.material.uuid + '|' + obj.renderOrder + '|' +
          Math.floor(centro.x / 150) + ',' + Math.floor(centro.y / 90) + ',' +
          Math.floor(centro.z / 150);
        if (!cubos.has(clave)) {
          cubos.set(clave, { material: obj.material, renderOrder: obj.renderOrder, geos: [] });
        }
        const geo = obj.geometry.index
          ? obj.geometry.toNonIndexed() : obj.geometry.clone();
        geo.applyMatrix4(obj.matrixWorld);
        cubos.get(clave).geos.push(geo);
        aRetirar.push(obj);
      }
      [...obj.children].forEach((hijo) => recorrer(hijo, ex));
    };
    recorrer(raiz, false);
    aRetirar.forEach((obj) => { if (obj.parent) obj.parent.remove(obj); });
    cubos.forEach(({ material, renderOrder, geos }) => {
      let total = 0;
      geos.forEach((geo) => { total += geo.attributes.position.count; });
      const pos = new Float32Array(total * 3);
      const nor = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      let desp = 0;
      geos.forEach((geo) => {
        pos.set(geo.attributes.position.array, desp * 3);
        if (geo.attributes.normal) nor.set(geo.attributes.normal.array, desp * 3);
        if (geo.attributes.uv) uv.set(geo.attributes.uv.array, desp * 2);
        desp += geo.attributes.position.count;
      });
      const geoFusionada = new THREE.BufferGeometry();
      geoFusionada.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geoFusionada.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geoFusionada.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geoFusionada.computeBoundingSphere();
      const malla = new THREE.Mesh(geoFusionada, material);
      malla.renderOrder = renderOrder;
      raiz.add(malla);
    });
  }
  detalleMenor.userData.noFusionar = true; // se fusiona aparte, no con el resto
  fusionarEstaticos(detalleMenor);
  fusionarEstaticos(grupo);

  // --- Interfaz: suelo, impacto de pintura, calidad y animación ---
  function alturaSuelo(x, z) {
    if (x >= -58 && x <= 58 && z >= -42 && z <= 42) return 6; // sala
    const enFoso = Math.abs(x) <= 150 && Math.abs(z) <= 125 &&
      (Math.abs(x) > 128 || Math.abs(z) > 103);
    if (enFoso) return -3;
    return 0;
  }
  function normalSuelo(_x, _z) {
    return new THREE.Vector3(0, 1, 0);
  }

  colisionables.sort((a, b) => a.prioridad - b.prioridad);
  const _local = new THREE.Vector3(), _normal = new THREE.Vector3(),
    _superficie = new THREE.Vector3();
  function impactoPintura(punto) {
    for (const c of colisionables) {
      if (c.tipo === 'esfera') {
        const dx = punto.x - c.x, dy = punto.y - c.y, dz = punto.z - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < c.r * c.r) {
          const d = Math.sqrt(d2) || 1;
          _normal.set(dx / d, dy / d, dz / d);
          return {
            punto: new THREE.Vector3(
              c.x + _normal.x * c.r, c.y + _normal.y * c.r, c.z + _normal.z * c.r),
            normal: _normal.clone(),
          };
        }
      } else if (c.tipo === 'caja') {
        _local.copy(punto).sub(c.centro).applyQuaternion(c.qInv);
        if (Math.abs(_local.x) < c.hx && Math.abs(_local.y) < c.hy &&
            Math.abs(_local.z) < c.hz) {
          const px = c.hx - Math.abs(_local.x);
          const py = c.hy - Math.abs(_local.y);
          const pz = c.hz - Math.abs(_local.z);
          _superficie.copy(_local);
          if (px < py && px < pz) {
            _normal.set(Math.sign(_local.x) || 1, 0, 0);
            _superficie.x = _normal.x * c.hx;
          } else if (py < pz) {
            _normal.set(0, Math.sign(_local.y) || 1, 0);
            _superficie.y = _normal.y * c.hy;
          } else {
            _normal.set(0, 0, Math.sign(_local.z) || 1);
            _superficie.z = _normal.z * c.hz;
          }
          return {
            punto: _superficie.applyQuaternion(c.q).add(c.centro).clone(),
            normal: _normal.applyQuaternion(c.q).normalize().clone(),
          };
        }
      } else if (c.tipo === 'cilindro') {
        if (punto.y < c.y0 || punto.y > c.y1) continue;
        const dx = punto.x - c.x, dz = punto.z - c.z;
        const radial = Math.hypot(dx, dz);
        if (radial >= c.r) continue;
        const dirX = radial > 0.001 ? dx / radial : 1;
        const dirZ = radial > 0.001 ? dz / radial : 0;
        if (c.rInterior > 0) {
          // Cáscara hueca (torre): dentro del hueco solo hay impacto al
          // acercarse al muro; la mancha cae en la cara que se ve.
          if (radial < c.rInterior - 2.6) continue;
          // En los huecos de entrada/salida no hay muro: la pintura pasa.
          if (c.huecos) {
            const anguloPunto = Math.atan2(dz, dx);
            const enHueco = c.huecos.some((h) => {
              if (punto.y < h.y0 || punto.y > h.y1) return false;
              let d = Math.abs(anguloPunto - h.angulo) % (Math.PI * 2);
              if (d > Math.PI) d = Math.PI * 2 - d;
              return d < h.medio;
            });
            if (enHueco) continue;
          }
          const caraInterior = radial < (c.rInterior + c.r) / 2;
          const rCara = caraInterior ? c.rInterior : c.r;
          _normal.set(dirX, 0, dirZ).multiplyScalar(caraInterior ? -1 : 1);
          return {
            punto: new THREE.Vector3(c.x + dirX * rCara, punto.y, c.z + dirZ * rCara),
            normal: _normal.clone(),
          };
        }
        const distLado = c.r - radial;
        const distArriba = c.y1 - punto.y;
        const distAbajo = punto.y - c.y0;
        if (distArriba < distLado && distArriba < distAbajo) {
          return {
            punto: new THREE.Vector3(punto.x, c.y1, punto.z),
            normal: new THREE.Vector3(0, 1, 0),
          };
        }
        if (distAbajo < distLado) {
          return {
            punto: new THREE.Vector3(punto.x, c.y0, punto.z),
            normal: new THREE.Vector3(0, -1, 0),
          };
        }
        return {
          punto: new THREE.Vector3(c.x + dirX * c.r, punto.y, c.z + dirZ * c.r),
          normal: new THREE.Vector3(dirX, 0, dirZ),
        };
      } else if (c.tipo === 'cono') {
        if (punto.y < c.y0 || punto.y > c.y1) continue;
        const dx = punto.x - c.x, dz = punto.z - c.z;
        const radial = Math.hypot(dx, dz);
        const rEnY = c.rBase * (c.y1 - punto.y) / (c.y1 - c.y0);
        if (radial >= rEnY) continue;
        const dirX = radial > 0.001 ? dx / radial : 1;
        const dirZ = radial > 0.001 ? dz / radial : 0;
        _normal.set(dirX, c.rBase / (c.y1 - c.y0), dirZ).normalize();
        return {
          punto: new THREE.Vector3(c.x + dirX * rEnY, punto.y, c.z + dirZ * rEnY),
          normal: _normal.clone(),
        };
      }
    }
    return null;
  }

  // Calidad adaptativa: partículas y densidad vegetal primero, detalle
  // menor después; la estructura nunca se toca. Las densidades se
  // interpolan en animar() para que nada cambie de golpe.
  const densidades = [
    { inst: troncos, total: troncos.count, actual: 1, objetivo: 1 },
    { inst: copas, total: copas.count, actual: 1, objetivo: 1 },
    { inst: matas, total: matas.count, actual: 1, objetivo: 1 },
    { inst: rocas, total: N_ROCAS, actual: 1, objetivo: 1 },
  ];
  function setCalidad(nivel) {
    const n = nivel === 1 ? 1 : nivel >= 2 ? 2 : 0;
    geoEstrellas.setDrawRange(0, [N_ESTRELLAS, 800, 350][n]);
    polvo.geo.setDrawRange(0, [polvo.n, 320, 120][n]);
    luciernagas.geo.setDrawRange(0, [luciernagas.n, 90, 0][n]);
    brasas.puntos.geometry.setDrawRange(0, [brasas.n, 45, 0][n]);
    detalleMenor.visible = n < 2;
    murcielagos.forEach((murcielago, i) => {
      murcielago.grupo.visible = i < [6, 5, 3][n];
    });
    let posados = 0;
    cuervos.forEach((cuervo) => {
      if (cuervo.tipo !== 'posado') return;
      cuervo.grupo.visible = posados < [8, 7, 5][n];
      posados++;
    });
    humos.forEach((humo, i) => { humo.sprite.visible = n < 2 || i % 2 === 0; });
    brillos.forEach((brillo, i) => {
      brillo.sprite.visible = n < 2 || i % 2 === 0 || brillo.base > 4;
    });
    densidades[0].objetivo = densidades[1].objetivo = [1, 0.82, 0.6][n];
    densidades[2].objetivo = [1, 0.65, 0.35][n];
    densidades[3].objetivo = [1, 0.8, 0.55][n];
  }

  cuervos.forEach((cuervo) => { cuervo.y0 = cuervo.grupo.position.y; });
  buho.yaw = 0; buho.pitch = 0;
  const _dummy = new THREE.Object3D();
  const _posCabeza = new THREE.Vector3(), _qPadre = new THREE.Quaternion(),
    _qDeseada = new THREE.Quaternion(), _euler = new THREE.Euler();
  const suavizarAngulo = (actual, objetivo, k) => {
    let d = (objetivo - actual) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return actual + d * k;
  };
  const pasoSuave = (a, b, x) => {
    const f = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return f * f * (3 - 2 * f);
  };

  function animar(t, posRig, _cuatRig, dt) {
    const paso = Math.min(dt || 0.016, 0.05);
    polvo.uniformes.uTiempo.value = t;
    luciernagas.uniformes.uTiempo.value = t;

    // Agua del foso y reflejos de luna.
    texAgua.offset.x = (t * 0.009) % 1;
    texAgua.offset.y = Math.sin(t * 0.11) * 0.05;
    reflejos.forEach((reflejo, i) => {
      reflejo.material.opacity = 0.12 + 0.055 * Math.sin(t * 0.9 + i * 1.9);
    });
    estrellas.material.opacity = 0.84 + 0.12 * Math.sin(t * 0.7);
    haloLuna.material.opacity = 0.36 + 0.05 * Math.sin(t * 0.4);

    // Llamas, halos y luces cálidas parpadeando.
    llamas.forEach(({ sprite, base, fase }) => {
      const f = Math.sin(t * 11 + fase) * 0.13 + Math.sin(t * 23 + fase * 2.1) * 0.07;
      sprite.scale.set(1.7 * base * (1 + f * 0.7), 2.7 * base * (1 + f), 1);
      sprite.material.opacity = 0.9 + f * 0.5;
      sprite.material.rotation = Math.sin(t * 7 + fase) * 0.09;
    });
    brillos.forEach(({ sprite, base, fase }) => {
      const escala = 7 * base * (1 + Math.sin(t * 9 + fase) * 0.07);
      sprite.scale.set(escala, escala, 1);
      sprite.material.opacity = (base > 4 ? 0.3 : 0.46) +
        Math.sin(t * 8.3 + fase * 1.7) * 0.07;
    });
    luzSala.intensity = 720 * (1 + Math.sin(t * 7.7) * 0.035 + Math.sin(t * 13.1) * 0.025);
    luzChimenea.intensity = 310 * (1 + Math.sin(t * 10.3) * 0.13 + Math.sin(t * 17.9) * 0.07);
    luzTorre.intensity = 560 * (1 + Math.sin(t * 8.9 + 2) * 0.05);

    // Estandartes balanceándose y ondeando por vértices.
    estandartes.forEach(({ grupo: g, malla, base, fase, alto }) => {
      g.rotation.x = Math.sin(t * 0.9 + fase) * 0.07;
      g.rotation.z = Math.sin(t * 0.72 + fase * 1.3) * 0.045;
      const pos = malla.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x0 = base[i * 3], y0 = base[i * 3 + 1];
        const f = -y0 / alto;
        pos.setZ(i, Math.sin(t * 2.3 + fase + y0 * 0.34 + x0 * 0.55) * 0.34 * f);
        pos.setX(i, x0 + Math.sin(t * 1.7 + fase + y0 * 0.22) * 0.13 * f);
      }
      pos.needsUpdate = true; // normales fijas: ondulación suave
    });
    banderas.forEach(({ malla, base, fase, escala }) => {
      const pos = malla.geometry.attributes.position;
      const largo = 8.5 * escala;
      for (let i = 0; i < pos.count; i++) {
        const x0 = base[i * 3], y0 = base[i * 3 + 1];
        const f = x0 / largo;
        pos.setZ(i, Math.sin(t * 3.4 + fase + x0 * 0.8) * 0.6 * f);
        pos.setY(i, y0 + Math.sin(t * 2.6 + fase + x0 * 0.55) * 0.22 * f);
      }
      pos.needsUpdate = true; // normales fijas: ondulación suave
      malla.rotation.y = -0.5 + Math.sin(t * 0.5 + fase) * 0.16;
    });
    // Humo de la chimenea derivando al noreste.
    humos.forEach(({ sprite, fase, origen }) => {
      const f = (t * 0.045 + fase) % 1;
      sprite.position.set(
        origen.x + f * 27 + Math.sin(t * 0.8 + fase * 9) * 1.6,
        origen.y + f * 25,
        origen.z + f * 14);
      const tam = 4 + f * 17;
      sprite.scale.set(tam, tam, 1);
      sprite.material.opacity = 0.24 * Math.sin(Math.PI * f);
    });
    // Brasas subiendo por la chimenea.
    for (let i = 0; i < brasas.n; i++) {
      brasas.pos[i * 3 + 1] += brasas.vel[i] * paso;
      brasas.pos[i * 3] += Math.sin(t * 3.1 + i * 1.7) * paso * 0.7;
      if (brasas.pos[i * 3 + 1] > 22.5) {
        brasas.pos[i * 3] = -42 + Math.sin(i * 37.7 + t) * 5.2;
        brasas.pos[i * 3 + 1] = 8.6;
      }
    }
    brasas.puntos.geometry.attributes.position.needsUpdate = true;

    // Gárgolas: la cabeza sigue al jugador si pasa cerca; si no, vigila.
    gargolas.forEach(({ grupo: g, cabeza, baseQ, fase }) => {
      cabeza.getWorldPosition(_posCabeza);
      if (posRig && _posCabeza.distanceTo(posRig) < 98) {
        _dummy.position.copy(_posCabeza);
        _dummy.lookAt(posRig);
        g.getWorldQuaternion(_qPadre).invert();
        _qDeseada.copy(_qPadre).multiply(_dummy.quaternion);
        const angulo = baseQ.angleTo(_qDeseada);
        if (angulo > 1.08) _qDeseada.copy(baseQ).slerp(_qDeseada, 1.08 / angulo);
        cabeza.quaternion.slerp(_qDeseada, 1 - Math.exp(-paso * 3.6));
      } else {
        _euler.set(
          0.14 + Math.sin(t * 0.53 + fase) * 0.16,
          Math.sin(t * 0.34 + fase) * 0.62, 0);
        _qDeseada.setFromEuler(_euler);
        cabeza.quaternion.slerp(_qDeseada, 1 - Math.exp(-paso * 1.6));
      }
    });

    // Cuervos posados: miradas, picoteos y coletazos.
    cuervos.forEach((cuervo) => {
      if (!cuervo.grupo.visible) return;
      const { cabeza, alas, cola, fase } = cuervo;
      if (cuervo.tipo === 'posado') {
        cabeza.rotation.y = Math.sin(t * 0.68 + fase) * 0.72 +
          Math.sin(t * 1.9 + fase * 2) * 0.16;
        cabeza.rotation.x = 0.1 +
          Math.pow(Math.max(0, Math.sin(t * 0.42 + fase * 3)), 9) * 0.6;
        alas.forEach((ala, i) => {
          const lado = i === 0 ? -1 : 1;
          ala.rotation.y = lado * 0.62;
          ala.rotation.z = -lado * (0.14 + Math.sin(t * 1.4 + fase) * 0.03);
        });
        cola.rotation.x = 0.42 + Math.sin(t * 2.3 + fase) * 0.08;
        cuervo.grupo.position.y = cuervo.y0 + Math.abs(Math.sin(t * 2.1 + fase)) * 0.07;
        return;
      }
      // Volador: ciclo de 42 s (posado, despegue, vuelta, aterrizaje).
      const f = (t + cuervo.desfase) % 42;
      const vuelo = pasoSuave(14, 17.5, f) * (1 - pasoSuave(33, 36.5, f));
      const avance = THREE.MathUtils.clamp((f - 14) / 22, 0, 1);
      const a = cuervo.angulo0 + cuervo.sentido * avance * Math.PI * 2;
      const enCirculo = _posCabeza.set(
        cuervo.centro.x + Math.cos(a) * cuervo.radio,
        cuervo.centro.y + Math.sin(t * 0.9 + fase) * 2.3,
        cuervo.centro.z + Math.sin(a) * cuervo.radio);
      cuervo.grupo.position.lerpVectors(cuervo.posadero, enCirculo, vuelo);
      const tangenteX = -Math.sin(a) * cuervo.sentido;
      const tangenteZ = Math.cos(a) * cuervo.sentido;
      const yawVuelo = Math.atan2(tangenteX, tangenteZ);
      cuervo.grupo.rotation.y = suavizarAngulo(
        cuervo.grupo.rotation.y,
        vuelo > 0.04 ? yawVuelo : cuervo.ry,
        1 - Math.exp(-paso * (2 + vuelo * 3)));
      cuervo.grupo.rotation.z = cuervo.sentido * 0.36 * vuelo;
      cuervo.grupo.rotation.x = -0.1 * vuelo -
        Math.sin(Math.PI * pasoSuave(14, 17.5, f)) * 0.22;
      const batido = Math.sin(t * 7.6 + fase * 5) * 0.88 * vuelo;
      alas.forEach((ala, i) => {
        const lado = i === 0 ? -1 : 1;
        ala.rotation.y = lado * 0.62 * (1 - vuelo);
        ala.rotation.z = lado * batido - lado * 0.14 * (1 - vuelo);
      });
      cabeza.rotation.y = Math.sin(t * 0.8 + fase) * 0.4 * (1 - vuelo);
      cabeza.rotation.x = 0.08;
      cola.rotation.x = 0.42 - vuelo * 0.3;
    });

    // Búho: barrido lento de cabeza; si el jugador sale, lo mira.
    {
      let yawObjetivo = Math.sin(t * 0.42) * 1.02 + Math.sin(t * 1.31) * 0.14;
      let pitchObjetivo = 0.06 + Math.sin(t * 0.77) * 0.1;
      buho.cabeza.getWorldPosition(_posCabeza);
      if (posRig && _posCabeza.distanceTo(posRig) < 75) {
        const dx = posRig.x - _posCabeza.x;
        const dz = posRig.z - _posCabeza.z;
        const dy = posRig.y - _posCabeza.y;
        let relativo = Math.atan2(dx, dz) - Math.PI / 2;
        relativo = Math.atan2(Math.sin(relativo), Math.cos(relativo));
        yawObjetivo = THREE.MathUtils.clamp(relativo, -1.18, 1.18);
        pitchObjetivo = THREE.MathUtils.clamp(
          Math.atan2(-dy, Math.hypot(dx, dz)), -0.55, 0.75);
      }
      const k = 1 - Math.exp(-paso * 2.6);
      buho.yaw = suavizarAngulo(buho.yaw, yawObjetivo, k);
      buho.pitch += (pitchObjetivo - buho.pitch) * k;
      buho.cabeza.rotation.y = buho.yaw;
      buho.cabeza.rotation.x = buho.pitch;
    }

    // Murciélagos en la sala: Lissajous suaves, alas rápidas.
    murcielagos.forEach((murcielago) => {
      if (!murcielago.grupo.visible) return;
      const a = t * murcielago.vel + murcielago.fase;
      const pos = murcielago.grupo.position;
      murcielago.previa.copy(pos);
      pos.set(
        murcielago.centro.x + Math.sin(a) * murcielago.radioX + Math.sin(a * 2.7) * 3,
        murcielago.centro.y + Math.sin(t * 1.35 + murcielago.fase) * 3.1 +
          Math.sin(t * 3.1 + murcielago.fase) * 0.7,
        murcielago.centro.z + Math.cos(a * 0.83) * murcielago.radioZ);
      if (murcielago.previa.lengthSq() > 0.01) {
        _posCabeza.copy(pos).sub(murcielago.previa);
        if (_posCabeza.lengthSq() > 0.000001) {
          _posCabeza.add(pos);
          murcielago.grupo.lookAt(_posCabeza);
        }
      }
      const batido = Math.sin(t * 15.5 + murcielago.fase * 5) * 0.95;
      murcielago.alas.forEach((ala, i) => {
        ala.rotation.z = (i === 0 ? -1 : 1) * batido;
      });
    });

    // Gato junto al fuego: respiración, cola y miradas.
    {
      const respiro = 1 + Math.sin(t * 1.8) * 0.035;
      gato.torso.scale.set(0.88 * respiro, 1.28, 0.85 * respiro);
      gato.colaPunta.rotation.y = Math.sin(t * 1.55) * 0.48;
      gato.colaPunta.rotation.z = Math.sin(t * 2.25) * 0.16;
      gato.orejas[1].rotation.z =
        Math.pow(Math.max(0, Math.sin(t * 0.37 + 2)), 24) * 0.4;
      let yawObjetivo = Math.sin(t * 0.31) * 0.34;
      let pitchObjetivo = 0.14 + Math.sin(t * 0.53) * 0.07;
      gato.cabeza.getWorldPosition(_posCabeza);
      if (posRig && _posCabeza.distanceTo(posRig) < 30) {
        const dx = posRig.x - _posCabeza.x;
        const dz = posRig.z - _posCabeza.z;
        let relativo = Math.atan2(dx, dz) - gato.grupo.rotation.y;
        relativo = Math.atan2(Math.sin(relativo), Math.cos(relativo));
        yawObjetivo = THREE.MathUtils.clamp(relativo, -0.95, 0.95);
        pitchObjetivo = THREE.MathUtils.clamp(
          Math.atan2(-(posRig.y - _posCabeza.y), Math.hypot(dx, dz)), -0.5, 0.6);
      }
      const k = 1 - Math.exp(-paso * 2.2);
      gato.cabeza.rotation.y = suavizarAngulo(gato.cabeza.rotation.y, yawObjetivo, k);
      gato.cabeza.rotation.x += (pitchObjetivo - gato.cabeza.rotation.x) * k;
    }

    // Densidades interpoladas hacia el nivel de calidad pedido.
    const kDensidad = 1 - Math.exp(-paso * 0.55);
    densidades.forEach((d) => {
      d.actual += (d.objetivo - d.actual) * kDensidad;
      d.inst.count = Math.max(1, Math.floor(d.total * d.actual));
    });
  }

  // colisionables se expone para auditar la ruta contra los muros.
  return { grupo, animar, setCalidad, impactoPintura, alturaSuelo, normalSuelo, colisionables };
}
