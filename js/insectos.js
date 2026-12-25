import * as THREE from 'three';

// Insectos amigables de la zona base: ambiente vivo durante el recorrido,
// sin enemigos. Mariposas con territorio entre flores, libélulas
// patrullando el agua, abejas con rutas propias cerradas entre territorios
// (flores, casas, molino, tractor, cobertizo, estanque, charco) que se
// cruzan con la ruta del jugador cerca de los hitos sin seguirla ni
// pegarse a él, mariquitas, saltamontes que saltan al pasar y luciérnagas
// al atardecer. Trayectorias suaves, modelos procedurales simpáticos y
// coste bajo (pocos grupos, instancing donde hay repetición).

function aleatorioSemilla(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const matAla = new THREE.MeshPhysicalMaterial({
  color: 0xeaf6ff, transparent: true, opacity: 0.42, roughness: 0.15,
  metalness: 0, clearcoat: 1, iridescence: 0.7, side: THREE.DoubleSide,
  depthWrite: false,
});

function alaGeo(ancho, largo) {
  const geo = new THREE.SphereGeometry(1, 10, 6);
  geo.scale(ancho, 0.05, largo);
  geo.translate(ancho * 0.9, 0, 0); // pivote en el cuerpo
  return geo;
}

// Abeja de ruta simplificada (la protagonista lleva pelaje shader).
// La cabeza mira hacia -Z; la orientación la marca la tangente de su ruta.
function crearAbejaRuta() {
  const g = new THREE.Group();
  const amarillo = new THREE.MeshStandardMaterial({ color: 0xf7b733, roughness: 0.85 });
  const negro = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.9 });
  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), amarillo);
  abdomen.scale.set(0.9, 0.85, 1.35);
  abdomen.position.z = 0.55;
  g.add(abdomen);
  [0.25, 0.75, 1.15].forEach((z, i) => {
    const banda = new THREE.Mesh(new THREE.TorusGeometry(0.52 - i * 0.07, 0.13, 8, 18), negro);
    banda.position.z = z;
    banda.scale.y = 0.92;
    g.add(banda);
  });
  const torax = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), amarillo);
  torax.position.z = -0.35;
  g.add(torax);
  const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), negro);
  cabeza.position.z = -0.95;
  g.add(cabeza);
  [-0.2, 0.2].forEach((x) => {
    const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.25 }));
    ojo.position.set(x, 0.12, -1.28);
    g.add(ojo);
    const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 5), negro);
    antena.position.set(x * 1.4, 0.48, -1.15);
    antena.rotation.set(-0.7, 0, x * 1.6);
    g.add(antena);
  });
  // Aguijón discreto en la punta del abdomen.
  const aguijon = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 8), negro);
  aguijon.position.set(0, 0, 1.42);
  aguijon.rotation.x = Math.PI / 2;
  g.add(aguijon);
  // Patitas colgando y cestitas de polen naranjas en las traseras.
  const matPolen = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, roughness: 0.95,
    emissive: 0xb45309, emissiveIntensity: 0.25,
  });
  [-1, 1].forEach((lado) => {
    [-0.55, -0.15, 0.3].forEach((z, i) => {
      const pata = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.72, 5), negro);
      pata.position.set(lado * 0.42, -0.55, z);
      pata.rotation.set((i - 1) * 0.45, 0, lado * 0.55);
      g.add(pata);
    });
    const cestita = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), matPolen);
    cestita.scale.set(0.75, 1.05, 1.15);
    cestita.position.set(lado * 0.58, -0.52, 0.42);
    g.add(cestita);
  });
  const alas = [];
  [-1, 1].forEach((lado) => {
    const ala = new THREE.Mesh(alaGeo(0.85, 0.42), matAla);
    ala.position.set(lado * 0.18, 0.42, -0.3);
    ala.scale.x = lado;
    ala.rotation.y = lado * 0.5;
    g.add(ala);
    alas.push(ala);
  });
  g.userData.alas = alas;
  return g;
}

export function crearInsectos() {
  const grupo = new THREE.Group();
  const rand = aleatorioSemilla(777001);
  const animables = []; // funciones (t, posJugador) => void

  // --- Mariposas entre flores (cerca de los hitos y del prado) ---
  const centrosMariposa = [
    [40, 60], [10, -10], [120, 300], [205, 375], [-90, 350], [30, 340],
    [-160, 210], [-155, 70], [-60, -170], [85, -170], [150, -60], [-120, -60],
    [95, 140], [-40, 120], [190, 250], [-215, 300],
  ];
  const coloresMariposa = [0xff8c42, 0xc77dff, 0x57b6ff, 0xff6b9d, 0xffd23f, 0xffffff];
  const mariposas = [];
  for (let i = 0; i < 12; i++) {
    const [cx, cz] = centrosMariposa[i % centrosMariposa.length];
    const mariposa = new THREE.Group();
    const color = coloresMariposa[i % coloresMariposa.length];
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.6, side: THREE.DoubleSide,
      emissive: color, emissiveIntensity: 0.18,
    });
    const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.55, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x33241a, roughness: 0.9 }));
    cuerpo.rotation.x = Math.PI / 2;
    mariposa.add(cuerpo);
    const alas = [];
    [-1, 1].forEach((lado) => {
      const ala = new THREE.Mesh(alaGeo(1.05, 0.95), mat);
      ala.scale.x = lado;
      ala.position.z = 0.18;
      mariposa.add(ala);
      alas.push(ala);
    });
    mariposa.scale.setScalar(1.5 + rand() * 0.9);
    grupo.add(mariposa);
    mariposas.push(mariposa);
    const fase = rand() * 100, radio = 7 + rand() * 13, altura = 6 + rand() * 9;
    const vel = 0.14 + rand() * 0.12;
    animables.push((t) => {
      if (!mariposa.visible) return;
      const a = t * vel + fase;
      const x = cx + Math.sin(a) * radio + Math.sin(a * 2.7) * 3;
      const z = cz + Math.cos(a * 0.83) * radio;
      const y = altura + Math.sin(t * 0.9 + fase) * 1.8 + Math.sin(t * 2.3 + fase * 2) * 0.5;
      const dx = Math.cos(a) * radio * vel;
      const dz = -Math.sin(a * 0.83) * radio * vel * 0.83;
      mariposa.position.set(x, y, z);
      mariposa.rotation.y = Math.atan2(dx, dz) + Math.PI;
      mariposa.rotation.z = Math.sin(t * 1.3 + fase) * 0.25;
      const batido = Math.sin(t * 11 + fase * 7) * 0.95;
      alas.forEach((ala, j) => {
        ala.rotation.z = (j === 0 ? -1 : 1) * (0.25 + batido * 0.75);
      });
    });
  }

  // --- Libélulas sobre el estanque y el charco ---
  const centrosLibelula = [[10, -205], [-16, -58]];
  for (let i = 0; i < 6; i++) {
    const [cx, cz] = centrosLibelula[i % centrosLibelula.length];
    const libelula = new THREE.Group();
    const color = [0x2ec4b6, 0x4361ee, 0xef476f][i % 3];
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.35, metalness: 0.35, envMapIntensity: 1.1,
    });
    const abdomen = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 1.5, 4, 8), mat);
    abdomen.rotation.x = Math.PI / 2;
    abdomen.position.z = 0.8;
    libelula.add(abdomen);
    const torax = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), mat);
    libelula.add(torax);
    const ojos = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x1a2a3a, roughness: 0.2 }));
    ojos.scale.set(1.25, 0.8, 0.8);
    ojos.position.set(0, 0.1, -0.3);
    libelula.add(ojos);
    const alas = [];
    [-1, 1].forEach((lado) => {
      const ala = new THREE.Mesh(alaGeo(1.35, 0.48), matAla);
      ala.position.set(lado * 0.1, 0.22, 0.18);
      ala.scale.x = lado;
      ala.rotation.y = lado * 0.12;
      libelula.add(ala);
      alas.push(ala);
    });
    libelula.scale.setScalar(1.6);
    grupo.add(libelula);
    const fase = rand() * 100, radio = 12 + rand() * 22;
    animables.push((t) => {
      // Vuelo a tirones suaves: avance senoidal con pausas (hover).
      const a = t * 0.32 + fase;
      const avance = a + Math.sin(a * 3) * 0.35;
      const x = cx + Math.sin(avance) * radio;
      const z = cz + Math.cos(avance * 0.9) * radio * 0.72;
      const y = 4.5 + Math.sin(t * 1.7 + fase) * 1.6 + Math.sin(t * 4.1 + fase) * 0.35;
      libelula.position.set(x, y, z);
      libelula.rotation.y = Math.atan2(Math.cos(avance), -Math.sin(avance * 0.9) * 0.72) + Math.PI / 2;
      libelula.rotation.x = Math.sin(t * 2.2 + fase) * 0.18;
      const batido = Math.sin(t * 34 + fase * 9) * 0.55;
      alas.forEach((ala, j) => { ala.rotation.z = (j % 2 === 0 ? 1 : -1) * batido; });
    });
  }

  // --- Abejas con rutas propias cerradas entre territorios ---
  // Cada abeja recorre un circuito cerrado (Catmull-Rom) que enlaza dos o
  // tres territorios —flores, casas, molino, tractor, cobertizo, estanque,
  // charco— pasando cerca de los hitos, así se cruza con la ruta del
  // jugador sin seguirla ni pegarse a él jamás: su posición depende solo
  // del tiempo y de su ruta. Puntos [x, altura, z].
  const rutasAbeja = [
    // Casa del prado <-> charco <-> flores del oeste
    [[58, 15, 78], [18, 19, 8], [-14, 10, -42], [-62, 16, -18], [-48, 21, 62], [6, 17, 92]],
    // Casa del prado -> flores del este -> casa de piedra (por el sur)
    [[30, 18, 55], [95, 22, 140], [150, 18, 230], [128, 15, 302], [70, 20, 250], [18, 24, 150]],
    // Casa de piedra <-> molino
    [[180, 20, 350], [105, 24, 385], [30, 18, 355], [-38, 22, 382], [-95, 17, 330], [-20, 26, 300], [95, 21, 305]],
    // Molino <-> tractor
    [[-55, 20, 372], [-140, 24, 330], [-212, 18, 292], [-228, 22, 205], [-188, 16, 138], [-120, 23, 235], [-70, 18, 315]],
    // Tractor <-> cobertizo
    [[-198, 17, 150], [-205, 21, 45], [-168, 15, -70], [-150, 19, -150], [-95, 23, -105], [-120, 16, 20], [-165, 20, 95]],
    // Cobertizo <-> estanque
    [[-152, 18, -138], [-82, 14, -178], [-8, 11, -198], [72, 15, -178], [92, 20, -105], [18, 23, -92], [-78, 17, -82]],
    // Estanque -> charco -> casa del prado
    [[22, 12, -190], [-28, 15, -128], [-18, 10, -55], [28, 16, -18], [52, 13, 48], [-8, 19, 28], [-38, 14, -78]],
    // Flores del este <-> flores del oeste (cruza el centro del prado)
    [[145, 20, -55], [95, 24, 60], [40, 18, 150], [-40, 22, 125], [-118, 17, 55], [-70, 21, -55], [45, 19, -70]],
    // Casa de piedra -> flores del este -> casa del prado
    [[205, 19, 368], [190, 23, 250], [150, 17, 140], [95, 21, 55], [60, 16, 95], [120, 24, 205], [175, 20, 300]],
    // Molino -> casa del prado por el centro (cruza varios tramos)
    [[-45, 23, 385], [30, 19, 340], [10, 25, 220], [-40, 20, 120], [10, 17, 10], [40, 21, 60], [-30, 26, 180], [-90, 20, 350]],
  ];
  const abejas = rutasAbeja.map((puntos, i) => {
    const abeja = crearAbejaRuta();
    abeja.scale.setScalar(1.1 + rand() * 0.35);
    grupo.add(abeja);
    const curva = new THREE.CatmullRomCurve3(
      puntos.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true, 'centripetal', 0.5);
    return {
      abeja,
      curva,
      longitud: curva.getLength(),
      // Velocidad propia constante sobre la ruta (unidades/s).
      velocidad: 13 + rand() * 7,
      fase: rand(), // punto de partida distinto en cada circuito
      faseAlas: rand() * 100,
      tangentePrevia: new THREE.Vector3(0, 0, -1),
      balanceo: 0,
    };
  });
  const _posAbeja = new THREE.Vector3(), _tangente = new THREE.Vector3(),
    _cero = new THREE.Vector3(), _arriba = new THREE.Vector3(0, 1, 0),
    _matriz = new THREE.Matrix4();
  animables.push((t) => {
    abejas.forEach((a) => {
      if (!a.abeja.visible) return;
      const u = (a.fase + (t * a.velocidad) / a.longitud) % 1;
      a.curva.getPointAt(u, _posAbeja);
      a.curva.getTangentAt(u, _tangente);
      // Pequeño vaivén vertical de vuelo, sin salirse de su ruta.
      _posAbeja.y += Math.sin(t * 3.1 + a.faseAlas) * 0.35;
      a.abeja.position.copy(_posAbeja);
      // Orientación según la tangente (la cabeza mira a -Z, de ahí el
      // lookAt desde el origen hacia la tangente).
      _matriz.lookAt(_cero, _tangente, _arriba);
      a.abeja.quaternion.setFromRotationMatrix(_matriz);
      // Inclinación suave en los giros, según cuánto cambia la tangente.
      const giro = _tangente.x * a.tangentePrevia.z - _tangente.z * a.tangentePrevia.x;
      a.balanceo += (Math.max(-0.45, Math.min(0.45, giro * 6)) - a.balanceo) * 0.06;
      a.tangentePrevia.copy(_tangente);
      a.abeja.rotateZ(a.balanceo + Math.sin(t * 1.9 + a.faseAlas) * 0.05);
      const batido = Math.sin(t * 42 + a.faseAlas * 5) * 0.8;
      a.abeja.userData.alas.forEach((ala, j) => {
        ala.rotation.z = (j === 0 ? -1 : 1) * (0.35 + batido);
      });
    });
  });

  // --- Mariquitas en piedras y hojas (instancing, paseo lento) ---
  const N_MARIQUITAS = 26;
  const texMariquita = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#d63a2e'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#1c1410';
    g.fillRect(60, 0, 8, 128);
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.arc(12 + rand() * 104, 10 + rand() * 108, 6 + rand() * 6, 0, 7);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const cuerposMariquita = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.55, 12, 9),
    new THREE.MeshStandardMaterial({ map: texMariquita, roughness: 0.4, envMapIntensity: 0.7 }),
    N_MARIQUITAS);
  const cabezasMariquita = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.6 }),
    N_MARIQUITAS);
  grupo.add(cuerposMariquita, cabezasMariquita);
  const hogaresMariquita = [];
  for (let i = 0; i < N_MARIQUITAS; i++) {
    const centros = [[40, 60], [120, 300], [-160, 210], [-60, -170], [85, -170], [-90, 350], [150, -60]];
    const [cx, cz] = centros[i % centros.length];
    hogaresMariquita.push({
      x: cx + (rand() - 0.5) * 36, z: cz + (rand() - 0.5) * 36,
      y: 1.2 + rand() * 2.6, fase: rand() * 100, radio: 1.5 + rand() * 3,
    });
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
    _e = new THREE.Euler(), _v = new THREE.Vector3(), _esc = new THREE.Vector3(1, 0.72, 1.15),
    _escCabeza = new THREE.Vector3(1, 0.8, 1);
  animables.push((t) => {
    hogaresMariquita.forEach((h, i) => {
      const a = t * 0.16 + h.fase;
      const x = h.x + Math.sin(a) * h.radio;
      const z = h.z + Math.cos(a * 0.8) * h.radio;
      const rumbo = Math.atan2(Math.cos(a), -Math.sin(a * 0.8) * 0.8);
      _e.set(0, rumbo, 0); _q.setFromEuler(_e);
      _m.compose(_v.set(x, h.y, z), _q, _esc);
      cuerposMariquita.setMatrixAt(i, _m);
      _v.x += Math.sin(rumbo) * 0.62; _v.z += Math.cos(rumbo) * 0.62; _v.y -= 0.08;
      _m.compose(_v, _q, _escCabeza);
      cabezasMariquita.setMatrixAt(i, _m);
    });
    cuerposMariquita.instanceMatrix.needsUpdate = true;
    cabezasMariquita.instanceMatrix.needsUpdate = true;
  });

  // --- Saltamontes que saltan cuando pasas cerca ---
  const saltamontes = [];
  for (let i = 0; i < 8; i++) {
    const centros = [[55, 120], [150, 260], [-180, 180], [-40, -230], [120, -190], [-230, 60]];
    const [cx, cz] = centros[i % centros.length];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x6db356, roughness: 0.8 });
    const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.1, 4, 8), mat);
    cuerpo.rotation.x = Math.PI / 2 - 0.25;
    g.add(cuerpo);
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mat);
    cabeza.position.set(0, 0.28, -0.75);
    g.add(cabeza);
    [-1, 1].forEach((lado) => {
      const pata = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.5, 6), mat);
      pata.position.set(lado * 0.4, 0.25, 0.45);
      pata.rotation.set(0.9, 0, lado * 0.7);
      g.add(pata);
    });
    g.scale.setScalar(1.7);
    const hogar = new THREE.Vector3(cx + (rand() - 0.5) * 30, 1.6, cz + (rand() - 0.5) * 30);
    g.position.copy(hogar);
    grupo.add(g);
    saltamontes.push({ g, hogar, saltoT: -10 - rand() * 8, dir: rand() * Math.PI * 2 });
  }
  animables.push((t, posJugador) => {
    saltamontes.forEach((s) => {
      const desdeSalto = t - s.saltoT;
      if (posJugador && desdeSalto > 6 &&
          s.hogar.distanceTo(posJugador) < 42) {
        s.saltoT = t;
        s.dir = Math.atan2(s.hogar.x - posJugador.x, s.hogar.z - posJugador.z)
          + (rand() - 0.5) * 0.9;
      }
      if (desdeSalto >= 0 && desdeSalto < 1.15) {
        const f = desdeSalto / 1.15;
        const avance = f * 15;
        s.g.position.set(
          s.hogar.x + Math.sin(s.dir) * avance,
          s.hogar.y + Math.sin(f * Math.PI) * 6.5,
          s.hogar.z + Math.cos(s.dir) * avance);
        s.g.rotation.set(-0.5 + f * 0.9, s.dir + Math.PI, 0);
        if (f > 0.97) {
          s.hogar.copy(s.g.position); s.hogar.y = 1.6;
        }
      } else {
        s.g.position.copy(s.hogar);
        s.g.position.y += Math.sin(t * 2 + s.dir * 7) * 0.08;
        s.g.rotation.set(0, s.dir + Math.PI, 0);
      }
    });
  });

  // --- Luciérnagas al atardecer (puntos con parpadeo en shader) ---
  const N_LUCIERNAGAS = 240;
  const posLuc = new Float32Array(N_LUCIERNAGAS * 3);
  const semLuc = new Float32Array(N_LUCIERNAGAS);
  const centrosLuc = [[24, 34], [165, 335], [-45, 385], [-205, 145], [10, -205], [-160, -145]];
  for (let i = 0; i < N_LUCIERNAGAS; i++) {
    const [cx, cz] = centrosLuc[i % centrosLuc.length];
    posLuc[i * 3] = cx + (rand() - 0.5) * 130;
    posLuc[i * 3 + 1] = 1.5 + rand() * 13;
    posLuc[i * 3 + 2] = cz + (rand() - 0.5) * 130;
    semLuc[i] = rand() * 100;
  }
  const geoLuc = new THREE.BufferGeometry();
  geoLuc.setAttribute('position', new THREE.BufferAttribute(posLuc, 3));
  geoLuc.setAttribute('aSemilla', new THREE.BufferAttribute(semLuc, 1));
  const uniformesLuc = { uTiempo: { value: 0 } };
  const luciernagas = new THREE.Points(geoLuc, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: uniformesLuc,
    vertexShader: `
      attribute float aSemilla;
      uniform float uTiempo;
      varying float vBrillo;
      void main(){
        vec3 p = position;
        float t = uTiempo * 0.5 + aSemilla;
        p.x += sin(t * 0.8) * 3.2 + uTiempo * 0.35;
        p.x = mod(p.x + 340.0, 680.0) - 340.0;
        p.y += sin(t * 1.4) * 1.3;
        p.z += cos(t * 0.63) * 3.2;
        float parpadeo = pow(0.5 + 0.5 * sin(uTiempo * 1.7 + aSemilla * 9.0), 6.0);
        vBrillo = parpadeo;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(120.0 / -mv.z, 0.0, 9.0) * step(0.03, vBrillo);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vBrillo;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.02, d) * vBrillo * 0.85;
        gl_FragColor = vec4(vec3(0.85, 1.0, 0.45) * (0.6 + vBrillo), a);
      }`,
  }));
  luciernagas.frustumCulled = false;
  grupo.add(luciernagas);

  // posJugador solo lo usan los saltamontes para saltar al pasar; ningún
  // insecto sigue ni acompaña al jugador (el tercer argumento que main
  // pudiera pasar, el quaternion, ya no se usa).
  function animar(t, posJugador) {
    uniformesLuc.uTiempo.value = t;
    animables.forEach((fn) => fn(t, posJugador));
  }

  // nivel 0 = todo; 1 = recorte suave; 2 = recorte fuerte. Solo cambia
  // visibilidad/rango de dibujo, sin crear ni destruir nada.
  function setCalidad(nivel) {
    const n = nivel === 1 ? 1 : nivel >= 2 ? 2 : 0;
    geoLuc.setDrawRange(0, [N_LUCIERNAGAS, 120, 40][n]);
    const nAbejas = [abejas.length, 7, 4][n];
    abejas.forEach((a, i) => { a.abeja.visible = i < nAbejas; });
    const nMariposas = [mariposas.length, 9, 6][n];
    mariposas.forEach((m, i) => { m.visible = i < nMariposas; });
  }

  return { grupo, animar, setCalidad };
}
