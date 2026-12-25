import * as THREE from 'three';

// Prado al atardecer a escala de insecto: flores como árboles, hierba como
// bosque, gotas de rocío como lagos colgantes y polen flotando.
// Todo con instancing donde hay repetición; sin sombras dinámicas.

function aleatorioSemilla(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function crearPrado() {
  const prado = new THREE.Group();
  const rand = aleatorioSemilla(20261225);

  // --- Cielo degradado atardecer (esfera invertida con shader simple) ---
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = normalize(vP).y;
          vec3 bajo = vec3(1.0,0.55,0.28);
          vec3 medio = vec3(0.98,0.45,0.45);
          vec3 alto = vec3(0.25,0.22,0.55);
          vec3 c = h < 0.18 ? mix(bajo, medio, smoothstep(-0.05,0.18,h))
                            : mix(medio, alto, smoothstep(0.18,0.65,h));
          // Sol bajo con halo.
          vec3 solDir = normalize(vec3(-0.55,0.10,-0.8));
          float s = max(dot(normalize(vP), solDir), 0.0);
          c += vec3(1.0,0.75,0.4) * (pow(s,180.0)*1.4 + pow(s,8.0)*0.35);
          gl_FragColor = vec4(c,1.0);
        }`,
    })
  );
  prado.add(cielo);

  // --- Luces: sol cálido + ambiente rosado ---
  const sol = new THREE.DirectionalLight(0xffb36b, 2.6);
  sol.position.set(-55, 18, -80);
  prado.add(sol);
  prado.add(new THREE.HemisphereLight(0xffc4a3, 0x2e5d33, 0.95));

  // --- Suelo con relieve suave ---
  const sueloGeo = new THREE.CircleGeometry(230, 64, 0, Math.PI * 2);
  sueloGeo.rotateX(-Math.PI / 2);
  const pos = sueloGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.hypot(x, z);
    pos.setY(i, Math.sin(x * 0.045) * Math.cos(z * 0.05) * 2.2 * Math.min(1, d / 60) - Math.max(0, d - 150) * 0.05);
  }
  sueloGeo.computeVertexNormals();
  const suelo = new THREE.Mesh(sueloGeo, new THREE.MeshStandardMaterial({ color: 0x4a8f3c, roughness: 1 }));
  prado.add(suelo);

  // --- Flores gigantes: tallo + centro + pétalos (instancing por parte) ---
  const N_FLORES = 90;
  const coloresPetalo = [0xff6b9d, 0xffd23f, 0xff8c42, 0xc77dff, 0xffffff, 0xff5d5d];
  const talloGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 7);
  talloGeo.translate(0, 0.5, 0);
  const tallos = new THREE.InstancedMesh(talloGeo,
    new THREE.MeshStandardMaterial({ color: 0x3d7a33, roughness: 1 }), N_FLORES);
  const centroGeo = new THREE.SphereGeometry(0.55, 14, 10);
  const centros = new THREE.InstancedMesh(centroGeo,
    new THREE.MeshStandardMaterial({ color: 0x8a5a1e, roughness: 0.9 }), N_FLORES);
  const petaloGeo = new THREE.SphereGeometry(1, 12, 8);
  petaloGeo.scale(0.55, 0.14, 1.05);
  petaloGeo.translate(0, 0, 0.95);
  const PETALOS = 8;
  const petalos = new THREE.InstancedMesh(petaloGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide }), N_FLORES * PETALOS);
  const hojaGeo = new THREE.SphereGeometry(1, 10, 6);
  hojaGeo.scale(0.5, 0.08, 1.4);
  hojaGeo.translate(0, 0, 1.1);
  const hojas = new THREE.InstancedMesh(hojaGeo,
    new THREE.MeshStandardMaterial({ color: 0x4c9440, roughness: 1, side: THREE.DoubleSide }), N_FLORES * 2);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
    v = new THREE.Vector3(), esc = new THREE.Vector3(), col = new THREE.Color();
  let idxPetalo = 0, idxHoja = 0;
  for (let i = 0; i < N_FLORES; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 14 + Math.pow(rand(), 0.7) * 150;
    const x = Math.cos(ang) * radio, z = Math.sin(ang) * radio;
    const altura = 7 + rand() * 13;
    const inclinacion = (rand() - 0.5) * 0.22;
    const giro = rand() * Math.PI * 2;
    // Tallo.
    e.set(inclinacion, giro, inclinacion * 0.6); q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(1, altura, 1));
    tallos.setMatrixAt(i, m);
    // Cabeza de la flor en la punta del tallo inclinado.
    const hx = x + Math.sin(inclinacion * 0.6) * altura * 0.4;
    const hz = z - Math.sin(inclinacion) * altura * 0.4;
    const hy = altura;
    const tam = 0.8 + rand() * 0.9;
    e.set(0.5 + rand() * 0.5, giro, 0); q.setFromEuler(e);
    m.compose(v.set(hx, hy, hz), q, esc.set(tam, tam * 0.6, tam));
    centros.setMatrixAt(i, m);
    col.setHex(coloresPetalo[Math.floor(rand() * coloresPetalo.length)]);
    for (let p = 0; p < PETALOS; p++) {
      const aFlor = (p / PETALOS) * Math.PI * 2;
      const qFlor = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, giro, 0));
      const qPet = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, aFlor, 0, 'YXZ'));
      q.copy(qFlor).multiply(qPet);
      m.compose(v.set(hx, hy, hz), q, esc.set(tam, tam, tam));
      petalos.setMatrixAt(idxPetalo, m);
      petalos.setColorAt(idxPetalo, col);
      idxPetalo++;
    }
    for (let h = 0; h < 2; h++) {
      e.set(-0.5, giro + h * 2.4, 0, 'YXZ'); q.setFromEuler(e);
      m.compose(v.set(x, altura * (0.3 + h * 0.25), z), q, esc.set(1.4, 1, 1.4));
      hojas.setMatrixAt(idxHoja++, m);
    }
  }
  prado.add(tallos, centros, petalos, hojas);

  // --- Hierba alta como bosque (instancing, miles de briznas) ---
  const N_HIERBA = 2600;
  const briznaGeo = new THREE.ConeGeometry(0.09, 1, 5);
  briznaGeo.translate(0, 0.5, 0);
  const hierba = new THREE.InstancedMesh(briznaGeo,
    new THREE.MeshStandardMaterial({ roughness: 1 }), N_HIERBA);
  for (let i = 0; i < N_HIERBA; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 4 + Math.pow(rand(), 0.6) * 165;
    const x = Math.cos(ang) * radio, z = Math.sin(ang) * radio;
    const alto = 2.5 + rand() * 5.5;
    e.set((rand() - 0.5) * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.35);
    q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(1, alto, 1));
    hierba.setMatrixAt(i, m);
    col.setHSL(0.29 + rand() * 0.06, 0.55, 0.24 + rand() * 0.16);
    hierba.setColorAt(i, col);
  }
  prado.add(hierba);

  // --- Gotas de rocío brillantes sobre la hierba ---
  const N_GOTAS = 140;
  const gotas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshPhysicalMaterial({
      color: 0xbfe3ff, transparent: true, opacity: 0.55, roughness: 0.05,
      metalness: 0, emissive: 0xff9a4d, emissiveIntensity: 0.25,
    }), N_GOTAS);
  for (let i = 0; i < N_GOTAS; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 6 + rand() * 120;
    m.compose(
      v.set(Math.cos(ang) * radio, 1.5 + rand() * 4.5, Math.sin(ang) * radio),
      q.identity(), esc.setScalar(0.7 + rand() * 1.6));
    gotas.setMatrixAt(i, m);
  }
  prado.add(gotas);

  // --- Polen flotando (puntos con deriva) ---
  const N_POLEN = 700;
  const polenPos = new Float32Array(N_POLEN * 3);
  for (let i = 0; i < N_POLEN; i++) {
    const ang = rand() * Math.PI * 2, radio = rand() * 150;
    polenPos[i * 3] = Math.cos(ang) * radio;
    polenPos[i * 3 + 1] = 1 + rand() * 26;
    polenPos[i * 3 + 2] = Math.sin(ang) * radio;
  }
  const polenGeo = new THREE.BufferGeometry();
  polenGeo.setAttribute('position', new THREE.BufferAttribute(polenPos, 3));
  const polen = new THREE.Points(polenGeo, new THREE.PointsMaterial({
    color: 0xffe9a8, size: 0.16, transparent: true, opacity: 0.75,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  prado.add(polen);

  // --- Valla lejana como muralla (referencia de escala) ---
  const vallaMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 });
  for (let i = 0; i < 16; i++) {
    const poste = new THREE.Mesh(new THREE.BoxGeometry(1.6, 26, 1.6), vallaMat);
    poste.position.set(-120 + i * 16, 11, -150);
    poste.rotation.z = (rand() - 0.5) * 0.04;
    prado.add(poste);
  }
  [16, 8].forEach((y) => {
    const travesano = new THREE.Mesh(new THREE.BoxGeometry(260, 2.2, 0.8), vallaMat);
    travesano.position.set(0, y, -150);
    prado.add(travesano);
  });

  function animar(t) {
    polen.rotation.y = t * 0.004;
    polen.position.y = Math.sin(t * 0.25) * 0.6;
  }

  return { grupo: prado, animar };
}
