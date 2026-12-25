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

function texturaSuelo(rand) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#4a8f3c'; g.fillRect(0, 0, 512, 512);
  const tonos = ['#3d7a33', '#57a047', '#6db356', '#7a5c33', '#8a6a3d', '#2e5d33'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
    g.globalAlpha = 0.12 + rand() * 0.3;
    const r = 3 + rand() * 22;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, r, r * (0.4 + rand() * 0.6), rand() * 3, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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
          vec3 dir = normalize(vP);
          vec3 solDir = normalize(vec3(-0.55,0.10,-0.8));
          float s = max(dot(dir, solDir), 0.0);
          c += vec3(1.0,0.75,0.4) * (pow(s,180.0)*1.4 + pow(s,8.0)*0.35);
          // Nubes suaves: bandas de ruido barato teñidas de rosa/dorado.
          float n = sin(dir.x*7.0 + dir.y*22.0) * sin(dir.z*5.0 - dir.y*14.0)
                  + sin(dir.x*13.0 - dir.z*9.0 + dir.y*30.0) * 0.5;
          float nube = smoothstep(0.55, 1.15, n) * smoothstep(0.02, 0.22, h)
                     * (1.0 - smoothstep(0.45, 0.8, h));
          vec3 colNube = mix(vec3(0.98,0.55,0.5), vec3(1.0,0.8,0.55), pow(s,3.0));
          c = mix(c, colNube, nube * 0.55);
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
  // Textura procedural de suelo: manchas de hierba/tierra en canvas.
  const suelo = new THREE.Mesh(sueloGeo, new THREE.MeshStandardMaterial({
    map: texturaSuelo(rand), roughness: 0.96, envMapIntensity: 0.25,
  }));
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
  const petaloMat = new THREE.MeshStandardMaterial({
    roughness: 0.42, metalness: 0, envMapIntensity: 0.7, side: THREE.DoubleSide,
  });
  // Gradiente en el pétalo: base más oscura, punta luminosa (local +Z).
  petaloMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vPunta;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPunta = clamp(position.z * 0.55, 0.0, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPunta;')
      .replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.62, 1.22, vPunta);');
  };
  const petalos = new THREE.InstancedMesh(petaloGeo, petaloMat, N_FLORES * PETALOS);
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
      const variacion = 0.88 + rand() * 0.24;
      petalos.setColorAt(idxPetalo, col.clone().multiplyScalar(variacion));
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
  const hierbaMat = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.3 });
  const uniformesHierba = { uTiempo: { value: 0 } };
  hierbaMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTiempo = uniformesHierba.uTiempo;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTiempo;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float faseHierba = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.27;
          float pesoPunta = position.y * position.y;
          transformed.x += sin(uTiempo * 1.7 + faseHierba) * 0.14 * pesoPunta;
          transformed.z += cos(uTiempo * 1.3 + faseHierba * 1.4) * 0.09 * pesoPunta;
        #endif`);
  };
  const hierba = new THREE.InstancedMesh(briznaGeo, hierbaMat, N_HIERBA);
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
      color: 0xd6ecff, transparent: true, opacity: 0.5, roughness: 0.03,
      metalness: 0, clearcoat: 1, envMapIntensity: 2.2,
      emissive: 0xff9a4d, emissiveIntensity: 0.12,
    }), N_GOTAS);
  const gotasPos = new Float32Array(N_GOTAS * 3);
  for (let i = 0; i < N_GOTAS; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 6 + rand() * 120;
    const gx = Math.cos(ang) * radio, gy = 1.5 + rand() * 4.5, gz = Math.sin(ang) * radio;
    m.compose(v.set(gx, gy, gz), q.identity(), esc.setScalar(0.7 + rand() * 1.6));
    gotas.setMatrixAt(i, m);
    gotasPos.set([gx, gy, gz], i * 3);
  }
  prado.add(gotas);

  // --- Ambiente en el aire ---
  const SOL_DIR = new THREE.Vector3(-0.55, 0.18, -0.8).normalize();
  const uniformesAire = { uTiempo: { value: 0 }, uSolDir: { value: SOL_DIR } };

  // Polen con deriva y brillo al contraluz (shader de puntos).
  const N_POLEN = 1400;
  const polenPos = new Float32Array(N_POLEN * 3);
  const polenSemilla = new Float32Array(N_POLEN);
  for (let i = 0; i < N_POLEN; i++) {
    const ang = rand() * Math.PI * 2, radio = Math.pow(rand(), 0.7) * 150;
    polenPos[i * 3] = Math.cos(ang) * radio;
    polenPos[i * 3 + 1] = 1 + rand() * 30;
    polenPos[i * 3 + 2] = Math.sin(ang) * radio;
    polenSemilla[i] = rand() * 100;
  }
  const polenGeo = new THREE.BufferGeometry();
  polenGeo.setAttribute('position', new THREE.BufferAttribute(polenPos, 3));
  polenGeo.setAttribute('aSemilla', new THREE.BufferAttribute(polenSemilla, 1));
  const polenMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: uniformesAire,
    vertexShader: `
      attribute float aSemilla;
      uniform float uTiempo; uniform vec3 uSolDir;
      varying float vBrillo;
      void main(){
        vec3 p = position;
        float t = uTiempo * 0.35 + aSemilla;
        p.x += sin(t * 0.9 + aSemilla) * 2.2 + sin(uTiempo * 0.12) * 3.0;
        p.y += sin(t * 1.3) * 1.1;
        p.z += cos(t * 0.7 + aSemilla * 1.7) * 2.2;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 aCamara = normalize(cameraPosition - wp.xyz);
        // Contraluz: mirando hacia el sol, el polen se enciende.
        vBrillo = 0.25 + pow(max(dot(-aCamara, uSolDir), 0.0), 3.0) * 1.6;
        vec4 mv = viewMatrix * wp;
        gl_PointSize = clamp(90.0 / -mv.z, 1.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vBrillo;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d) * 0.55 * vBrillo;
        gl_FragColor = vec4(vec3(1.0, 0.85, 0.5) * vBrillo, a);
      }`,
  });
  const polen = new THREE.Points(polenGeo, polenMat);
  polen.frustumCulled = false;
  prado.add(polen);

  // Rayos de luz volumétricos falsos: planos aditivos inclinados desde el
  // sol entre las flores, con polvo brillando dentro.
  const rayos = new THREE.Group();
  const rayoMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: uniformesAire,
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTiempo;
      varying vec2 vUv;
      void main(){
        float borde = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float largo = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
        float respiro = 0.8 + 0.2 * sin(uTiempo * 0.4 + vUv.y * 6.0);
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.42), borde * largo * 0.13 * respiro);
      }`,
  });
  for (let i = 0; i < 9; i++) {
    const rayo = new THREE.Mesh(new THREE.PlaneGeometry(7 + rand() * 9, 46), rayoMat);
    const ang = rand() * Math.PI * 2, radio = 25 + rand() * 85;
    rayo.position.set(Math.cos(ang) * radio, 17, Math.sin(ang) * radio);
    // Inclinar el plano en la dirección de la luz del sol.
    rayo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SOL_DIR.clone());
    rayo.rotateY(rand() * Math.PI);
    rayo.renderOrder = 5;
    rayos.add(rayo);
  }
  prado.add(rayos);

  // Polvo en los rayos: motas densas cerca de los haces, brillo al contraluz.
  const N_POLVO = 500;
  const polvoPos = new Float32Array(N_POLVO * 3);
  const polvoSemilla = new Float32Array(N_POLVO);
  for (let i = 0; i < N_POLVO; i++) {
    const ang = rand() * Math.PI * 2, radio = 15 + rand() * 110;
    polvoPos[i * 3] = Math.cos(ang) * radio;
    polvoPos[i * 3 + 1] = 2 + rand() * 24;
    polvoPos[i * 3 + 2] = Math.sin(ang) * radio;
    polvoSemilla[i] = rand() * 100;
  }
  const polvoGeo = new THREE.BufferGeometry();
  polvoGeo.setAttribute('position', new THREE.BufferAttribute(polvoPos, 3));
  polvoGeo.setAttribute('aSemilla', new THREE.BufferAttribute(polvoSemilla, 1));
  const polvo = new THREE.Points(polvoGeo, polenMat);
  polvo.frustumCulled = false;
  prado.add(polvo);

  // Bancos de niebla baja: discos semitransparentes sobre el suelo que
  // derivan despacio (segunda capa de niebla, además de la de distancia).
  const bancos = new THREE.Group();
  const bancoMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: uniformesAire,
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTiempo;
      varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.15, d) * 0.16;
        a *= 0.85 + 0.15 * sin(uTiempo * 0.3 + vUv.x * 9.0);
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.6), a);
      }`,
  });
  for (let i = 0; i < 14; i++) {
    const banco = new THREE.Mesh(new THREE.CircleGeometry(16 + rand() * 22, 24), bancoMat);
    banco.rotation.x = -Math.PI / 2;
    const ang = rand() * Math.PI * 2, radio = 20 + rand() * 120;
    banco.position.set(Math.cos(ang) * radio, 1.2 + rand() * 2.2, Math.sin(ang) * radio);
    banco.renderOrder = 4;
    bancos.add(banco);
  }
  prado.add(bancos);

  // Destellos de rocío: sprites en las gotas que parpadean según el ángulo
  // cámara-sol (brillo especular fingido, muy barato).
  const destelloGeo = new THREE.BufferGeometry();
  destelloGeo.setAttribute('position', new THREE.BufferAttribute(gotasPos, 3));
  const destellos = new THREE.Points(destelloGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: uniformesAire,
    vertexShader: `
      uniform float uTiempo; uniform vec3 uSolDir;
      varying float vBrillo;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 aCamara = normalize(cameraPosition - wp.xyz);
        float especular = pow(max(dot(reflect(-uSolDir, vec3(0.0,1.0,0.0)), aCamara), 0.0), 6.0);
        float parpadeo = 0.6 + 0.4 * sin(uTiempo * 2.0 + position.x * 3.1 + position.z * 2.3);
        vBrillo = especular * parpadeo;
        vec4 mv = viewMatrix * wp;
        gl_PointSize = clamp(160.0 / -mv.z, 0.0, 16.0) * step(0.02, vBrillo);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vBrillo;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float cruz = max(smoothstep(0.5, 0.0, abs(c.x) * 6.0) * smoothstep(0.5, 0.0, abs(c.y)),
                         smoothstep(0.5, 0.0, abs(c.y) * 6.0) * smoothstep(0.5, 0.0, abs(c.x)));
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.7), cruz * vBrillo);
      }`,
  }));
  destellos.frustumCulled = false;
  prado.add(destellos);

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
    uniformesAire.uTiempo.value = t;
    uniformesHierba.uTiempo.value = t;
    bancos.rotation.y = t * 0.0035;
  }

  // Calidad adaptativa: nivel 0 completo, 1 recorta partículas, 2 mínimo.
  function setCalidad(nivel) {
    polenGeo.setDrawRange(0, nivel === 0 ? N_POLEN : nivel === 1 ? 700 : 300);
    polvoGeo.setDrawRange(0, nivel === 0 ? N_POLVO : nivel === 1 ? 200 : 0);
    rayos.visible = nivel < 2;
    bancos.visible = nivel < 2;
    destellos.visible = nivel < 1;
  }

  return { grupo: prado, animar, setCalidad };
}
