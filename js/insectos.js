import * as THREE from 'three';

// Insectos amigables de la zona base: ambiente vivo durante el recorrido,
// sin enemigos. Mariposas entre flores, libélulas sobre el agua, abejas
// compañeras que vuelan un tramo contigo, mariquitas, saltamontes que
// saltan al pasar y luciérnagas al atardecer. Trayectorias senoidales
// suaves, modelos procedurales simpáticos y coste bajo (pocos grupos,
// instancing donde hay repetición).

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

// Abeja compañera simplificada (la protagonista lleva pelaje shader).
function crearAbejaCompanera() {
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
  const animables = []; // funciones (t, posJugador, quatJugador) => void

  // --- Mariposas entre flores (cerca de los hitos y del prado) ---
  const centrosMariposa = [
    [40, 60], [10, -10], [120, 300], [205, 375], [-90, 350], [30, 340],
    [-160, 210], [-155, 70], [-60, -170], [85, -170], [150, -60], [-120, -60],
    [95, 140], [-40, 120], [190, 250], [-215, 300],
  ];
  const coloresMariposa = [0xff8c42, 0xc77dff, 0x57b6ff, 0xff6b9d, 0xffd23f, 0xffffff];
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
    const fase = rand() * 100, radio = 7 + rand() * 13, altura = 6 + rand() * 9;
    const vel = 0.14 + rand() * 0.12;
    animables.push((t) => {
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

  // --- Abejas compañeras: vuelan un tramo contigo y se alejan ---
  const companeras = [];
  for (let i = 0; i < 3; i++) {
    const abeja = crearAbejaCompanera();
    abeja.scale.setScalar(1.25);
    grupo.add(abeja);
    companeras.push({ abeja, fase: i * 47, lado: i === 1 ? -1 : 1, nivel: i - 1 });
  }
  const _offset = new THREE.Vector3();
  animables.push((t, posJugador, quatJugador) => {
    if (!posJugador || !quatJugador) return;
    companeras.forEach(({ abeja, fase, lado, nivel }) => {
      // Envolvente lenta: aparece, acompaña ~25 s y se aleja.
      const ciclo = ((t + fase) % 75) / 75;
      const presencia = Math.sin(Math.min(1, Math.max(0, ciclo)) * Math.PI);
      const cerca = presencia * presencia;
      _offset.set(
        lado * (16 - cerca * 9) + Math.sin(t * 0.9 + fase) * 1.6,
        nivel * 2.2 + Math.sin(t * 2.1 + fase) * 0.9 - (1 - cerca) * 4,
        -14 + cerca * 5 + Math.cos(t * 0.7 + fase) * 2.2,
      ).applyQuaternion(quatJugador);
      abeja.position.copy(posJugador).add(_offset);
      abeja.quaternion.copy(quatJugador);
      abeja.rotateY(Math.sin(t * 1.4 + fase) * 0.22);
      abeja.rotateZ(Math.sin(t * 1.8 + fase) * 0.18);
      const batido = Math.sin(t * 42 + fase * 5) * 0.8;
      abeja.userData.alas.forEach((ala, j) => {
        ala.rotation.z = (j === 0 ? -1 : 1) * (0.35 + batido);
      });
      abeja.visible = presencia > 0.04;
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
    _e = new THREE.Euler(), _v = new THREE.Vector3(), _esc = new THREE.Vector3(1, 0.72, 1.15);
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
      _m.compose(_v, _q, new THREE.Vector3(1, 0.8, 1));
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

  function animar(t, posJugador, quatJugador) {
    uniformesLuc.uTiempo.value = t;
    animables.forEach((fn) => fn(t, posJugador, quatJugador));
  }

  function setCalidad(nivel) {
    geoLuc.setDrawRange(0, nivel === 0 ? N_LUCIERNAGAS : nivel === 1 ? 120 : 40);
  }

  return { grupo, animar, setCalidad };
}
