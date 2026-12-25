import * as THREE from 'three';
import { RUTA, HITOS } from './camino.js';
import { crearInsectos } from './insectos.js';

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
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#4a8f3c'; g.fillRect(0, 0, 1024, 1024);
  // Manchas grandes de césped y tierra.
  const tonos = ['#3d7a33', '#57a047', '#6db356', '#7a5c33', '#8a6a3d', '#2e5d33', '#86b85c'];
  for (let i = 0; i < 900; i++) {
    g.fillStyle = tonos[Math.floor(rand() * tonos.length)];
    g.globalAlpha = 0.10 + rand() * 0.28;
    const r = 8 + rand() * 60;
    g.beginPath();
    g.ellipse(rand() * 1024, rand() * 1024, r, r * (0.35 + rand() * 0.6), rand() * 3, 0, 7);
    g.fill();
  }
  // Miles de briznas dibujadas: el suelo se lee como césped de cerca.
  const verdes = ['#2e6b2a', '#3f8a36', '#5cab4a', '#7cc464', '#4a9440'];
  g.lineWidth = 1.6;
  for (let i = 0; i < 14000; i++) {
    const x = rand() * 1024, y = rand() * 1024, h = 4 + rand() * 9;
    g.strokeStyle = verdes[Math.floor(rand() * verdes.length)];
    g.globalAlpha = 0.35 + rand() * 0.55;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + (rand() - 0.5) * 4, y - h * 0.6, x + (rand() - 0.5) * 7, y - h);
    g.stroke();
  }
  // Tréboles y florecillas del suelo.
  for (let i = 0; i < 700; i++) {
    const x = rand() * 1024, y = rand() * 1024;
    g.globalAlpha = 0.5 + rand() * 0.5;
    g.fillStyle = rand() < 0.82 ? '#357a3e' : (rand() < 0.5 ? '#ffffff' : '#ffd23f');
    for (let l = 0; l < 3; l++) {
      g.beginPath();
      g.arc(x + Math.cos(l * 2.1) * 3, y + Math.sin(l * 2.1) * 3, 2.6, 0, 7);
      g.fill();
    }
  }
  // Tierra y piedrecillas.
  for (let i = 0; i < 1600; i++) {
    g.globalAlpha = 0.25 + rand() * 0.5;
    g.fillStyle = ['#8a6a45', '#6e5233', '#9a958c', '#7d7a72'][Math.floor(rand() * 4)];
    g.beginPath();
    g.arc(rand() * 1024, rand() * 1024, 1 + rand() * 3.2, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Distancia horizontal al recorrido (para dejar el pasillo libre).
function distAlCamino(x, z) {
  let mejor = Infinity;
  for (let i = 0; i < RUTA.length; i += 2) {
    const dx = x - RUTA[i].x, dz = z - RUTA[i].z;
    const d = dx * dx + dz * dz;
    if (d < mejor) mejor = d;
  }
  return Math.sqrt(mejor);
}

// Punto aleatorio cerca del recorrido: tramo al azar + desplazamiento
// lateral entre min y max (a un lado u otro), para poblar todo el viaje.
function puntoCercaRuta(rand, lateralMin, lateralMax) {
  const tramo = RUTA[Math.floor(rand() * RUTA.length)];
  const lado = rand() < 0.5 ? -1 : 1;
  const lateral = lado * (lateralMin + rand() * (lateralMax - lateralMin));
  return [
    tramo.x - tramo.tz * lateral + (rand() - 0.5) * 8,
    tramo.z + tramo.tx * lateral + (rand() - 0.5) * 8,
  ];
}

// Textura procedural genérica en canvas.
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

export function crearPrado() {
  const prado = new THREE.Group();
  const rand = aleatorioSemilla(20261225);

  // --- Cielo degradado atardecer (esfera invertida con shader simple) ---
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(980, 24, 16),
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
  cielo.position.set(0, 0, 90);
  prado.add(cielo);

  // --- Luces: sol cálido + ambiente rosado ---
  const sol = new THREE.DirectionalLight(0xffb36b, 2.6);
  sol.position.set(-190, 62, -275);
  prado.add(sol);
  prado.add(new THREE.HemisphereLight(0xffc4a3, 0x2e5d33, 0.95));

  // --- Suelo con relieve suave ---
  const sueloGeo = new THREE.CircleGeometry(740, 72, 0, Math.PI * 2);
  sueloGeo.rotateX(-Math.PI / 2);
  const pos = sueloGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.hypot(x, z);
    pos.setY(i, Math.sin(x * 0.045) * Math.cos(z * 0.05) * 2.2 * Math.min(1, d / 60) - Math.max(0, d - 520) * 0.06);
  }
  sueloGeo.computeVertexNormals();
  // Textura procedural de suelo: manchas de hierba/tierra en canvas.
  const suelo = new THREE.Mesh(sueloGeo, new THREE.MeshStandardMaterial({
    map: texturaSuelo(rand), roughness: 0.96, envMapIntensity: 0.25,
  }));
  suelo.position.z = 90;
  prado.add(suelo);

  // --- Viento de la zona: dirección dominante hacia el noreste (+x,+z),
  // oleadas que viajan por el prado y ráfagas suaves periódicas. Todo lo
  // que se mece (hierba, flores, copas, campos) comparte estos uniformes.
  const uniformesViento = { uTiempo: { value: 0 }, uRafaga: { value: 1 } };
  // Inyecta balanceo en un material instanciado. pesoExpr decide qué parte
  // se mueve (punta del tallo, cabeza entera, copa...); amplitud en
  // unidades locales (ojo: la escala de la instancia la multiplica).
  function vientoEnMaterial(mat, amplitud, pesoExpr) {
    const anterior = mat.onBeforeCompile;
    // Clave de programa propia: sin esto Three reutilizaría el shader de
    // otro material con viento y amplitud/peso equivocados.
    mat.customProgramCacheKey = () => 'viento-' + amplitud + '-' + pesoExpr;
    mat.onBeforeCompile = (sh) => {
      if (anterior) anterior(sh);
      sh.uniforms.uTiempoV = uniformesViento.uTiempo;
      sh.uniforms.uRafaga = uniformesViento.uRafaga;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>',
          '#include <common>\nuniform float uTiempoV; uniform float uRafaga;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec2 posInstV = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            float faseV = dot(posInstV, vec2(0.045, 0.027)) - uTiempoV * 1.9;
            float ondaV = sin(faseV) * 0.55 + sin(faseV * 0.37 + 1.7) * 0.45;
            float pesoV = ${pesoExpr};
            float empujeV = (0.55 + 0.65 * ondaV) * uRafaga * ${amplitud} * pesoV;
            transformed.x += empujeV * 0.86;
            transformed.z += empujeV * 0.51;
            transformed.y += sin(uTiempoV * 2.4 + faseV * 2.1) * 0.10 * ${amplitud} * pesoV;
          #endif`);
    };
    return mat;
  }

  // --- Flores gigantes: tallo + centro + pétalos (instancing por parte) ---
  const N_FLORES = 230;
  const coloresPetalo = [0xff6b9d, 0xffd23f, 0xff8c42, 0xc77dff, 0xffffff, 0xff5d5d];
  const talloGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 7);
  talloGeo.translate(0, 0.5, 0);
  const tallos = new THREE.InstancedMesh(talloGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({ color: 0x3d7a33, roughness: 1 }),
      '0.5', 'position.y * position.y'), N_FLORES);
  const centroGeo = new THREE.SphereGeometry(0.55, 14, 10);
  const centros = new THREE.InstancedMesh(centroGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({ color: 0x8a5a1e, roughness: 0.9 }),
      '0.32', '1.0'), N_FLORES);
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
  vientoEnMaterial(petaloMat, '0.3', '1.0');
  const petalos = new THREE.InstancedMesh(petaloGeo, petaloMat, N_FLORES * PETALOS);
  const hojaGeo = new THREE.SphereGeometry(1, 10, 6);
  hojaGeo.scale(0.5, 0.08, 1.4);
  hojaGeo.translate(0, 0, 1.1);
  const hojas = new THREE.InstancedMesh(hojaGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      color: 0x4c9440, roughness: 1, side: THREE.DoubleSide,
    }), '0.22', 'clamp(position.z * 0.5, 0.0, 1.0)'), N_FLORES * 2);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
    v = new THREE.Vector3(), esc = new THREE.Vector3(), col = new THREE.Color();
  let idxPetalo = 0, idxHoja = 0;
  for (let i = 0; i < N_FLORES; i++) {
    let x = 0, z = 0;
    for (let intento = 0; intento < 24; intento++) {
      if (rand() < 0.78) {
        [x, z] = puntoCercaRuta(rand, 12, 58); // flores bordeando el viaje
      } else {
        x = -320 + rand() * 640; z = -320 + rand() * 840;
      }
      if (distAlCamino(x, z) > 11) break; // pasillo de vuelo libre
    }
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
  const N_HIERBA = 9800;
  const briznaGeo = new THREE.ConeGeometry(0.09, 1, 5);
  briznaGeo.translate(0, 0.5, 0);
  const hierbaMat = vientoEnMaterial(
    new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.3 }),
    '0.42', 'position.y * position.y');
  const hierba = new THREE.InstancedMesh(briznaGeo, hierbaMat, N_HIERBA);
  for (let i = 0; i < N_HIERBA; i++) {
    let x, z;
    if (i < 7400) {
      // Cerca del recorrido, a ambos lados: oleadas visibles al volar.
      [x, z] = puntoCercaRuta(rand, 2, 42);
    } else {
      x = -330 + rand() * 660; z = -330 + rand() * 860;
    }
    const alto = 2.2 + rand() * 4.6;
    e.set((rand() - 0.5) * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.35);
    q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(1, alto, 1));
    hierba.setMatrixAt(i, m);
    col.setHSL(0.29 + rand() * 0.06, 0.55, 0.24 + rand() * 0.16);
    hierba.setColorAt(i, col);
  }
  prado.add(hierba);

  // --- Gotas de rocío brillantes sobre la hierba ---
  const N_GOTAS = 220;
  const gotas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshPhysicalMaterial({
      color: 0xd6ecff, transparent: true, opacity: 0.5, roughness: 0.03,
      metalness: 0, clearcoat: 1, envMapIntensity: 2.2,
      emissive: 0xff9a4d, emissiveIntensity: 0.12,
    }), N_GOTAS);
  const gotasPos = new Float32Array(N_GOTAS * 3);
  for (let i = 0; i < N_GOTAS; i++) {
    const [gx, gz] = puntoCercaRuta(rand, 3, 46);
    const gy = 1.5 + rand() * 4.5;
    m.compose(v.set(gx, gy, gz), q.identity(), esc.setScalar(0.7 + rand() * 1.6));
    gotas.setMatrixAt(i, m);
    gotasPos.set([gx, gy, gz], i * 3);
  }
  prado.add(gotas);

  // --- Ambiente en el aire ---
  const SOL_DIR = new THREE.Vector3(-0.55, 0.18, -0.8).normalize();
  const uniformesAire = { uTiempo: { value: 0 }, uSolDir: { value: SOL_DIR } };

  // Polen con deriva y brillo al contraluz (shader de puntos).
  const N_POLEN = 1900;
  const polenPos = new Float32Array(N_POLEN * 3);
  const polenSemilla = new Float32Array(N_POLEN);
  for (let i = 0; i < N_POLEN; i++) {
    const [px, pz] = puntoCercaRuta(rand, 0, 65);
    polenPos[i * 3] = px;
    polenPos[i * 3 + 1] = 1 + rand() * 32;
    polenPos[i * 3 + 2] = pz;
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
        // Deriva con el viento dominante (noreste) + remolino local.
        p.x += sin(t * 0.9 + aSemilla) * 2.2 + sin(uTiempo * 0.16 + aSemilla) * 5.0;
        p.y += sin(t * 1.3) * 1.1;
        p.z += cos(t * 0.7 + aSemilla * 1.7) * 2.2 + cos(uTiempo * 0.13 + aSemilla) * 3.0;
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
  for (let i = 0; i < 14; i++) {
    const rayo = new THREE.Mesh(new THREE.PlaneGeometry(7 + rand() * 9, 46), rayoMat);
    const [rx, rz] = puntoCercaRuta(rand, 8, 60);
    rayo.position.set(rx, 17, rz);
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
    const [dx2, dz2] = puntoCercaRuta(rand, 4, 55);
    polvoPos[i * 3] = dx2;
    polvoPos[i * 3 + 1] = 2 + rand() * 24;
    polvoPos[i * 3 + 2] = dz2;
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
  for (let i = 0; i < 22; i++) {
    const banco = new THREE.Mesh(new THREE.CircleGeometry(16 + rand() * 22, 24), bancoMat);
    banco.rotation.x = -Math.PI / 2;
    const [bx, bz] = puntoCercaRuta(rand, 10, 80);
    banco.position.set(bx, 1.2 + rand() * 2.2, bz);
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

  // =====================================================================
  // Escenografía a escala insecto: árboles, casa, cobertizo y guiños de
  // escala como hitos del recorrido. Sin sombras dinámicas: oclusión
  // falsa con discos oscuros suaves bajo lo grande.
  // =====================================================================
  const texSombra = texturaCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, 'rgba(18,26,12,0.55)');
    grad.addColorStop(1, 'rgba(18,26,12,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  const sombrasFalsas = [];
  function sombraFalsa(x, z, rx, rz) {
    sombrasFalsas.push([x, z, rx, rz]);
  }
  function construirSombras() {
    const geo = new THREE.CircleGeometry(1, 24);
    geo.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedMesh(geo,
      new THREE.MeshBasicMaterial({ map: texSombra, transparent: true, depthWrite: false }),
      sombrasFalsas.length);
    sombrasFalsas.forEach(([x, z, rx, rz], i) => {
      m.compose(v.set(x, 0.06, z), q.identity(), esc.set(rx, 1, rz));
      inst.setMatrixAt(i, m);
    });
    inst.renderOrder = 1;
    prado.add(inst);
  }

  // Texturas procedurales de materiales de construcción.
  const texMadera = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8a6238'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 36) {
      g.fillStyle = ['#966c3e', '#7d5830', '#a17445'][Math.floor(rand() * 3)];
      g.fillRect(x, 0, 34, h);
      g.fillStyle = 'rgba(40,24,10,0.8)'; g.fillRect(x + 34, 0, 2, h);
      g.strokeStyle = 'rgba(60,38,16,0.35)';
      for (let v = 0; v < 7; v++) {
        g.beginPath();
        const vx = x + 4 + rand() * 28;
        g.moveTo(vx, 0); g.bezierCurveTo(vx + 3, h * 0.3, vx - 3, h * 0.6, vx, h);
        g.stroke();
      }
    }
  }, 2, 1);
  const texTejas = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#9c4a32'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = -20; x < w; x += 40) {
        const ox = x + ((y / 32) % 2) * 20;
        g.fillStyle = ['#b3563a', '#a34e34', '#c05f3e', '#8f4430'][Math.floor(rand() * 4)];
        g.beginPath(); g.roundRect(ox + 2, y + 2, 36, 34, 9); g.fill();
        g.fillStyle = 'rgba(60,20,10,0.45)'; g.fillRect(ox + 2, y + 30, 36, 5);
      }
    }
  }, 3, 2);
  const texPiedra = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#6e6a60'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['#7d786c', '#5f5b52', '#8a8578', '#6b705f'][Math.floor(rand() * 4)];
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 14 + rand() * 26, 10 + rand() * 16, rand() * 3, 0, 7);
      g.fill();
    }
  }, 2, 1);
  const texPared = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#e8d9b8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(200,175,130,0.35)' : 'rgba(245,235,205,0.4)';
      g.fillRect(rand() * w, rand() * h, 3 + rand() * 9, 2 + rand() * 5);
    }
    // Entramado de madera.
    g.fillStyle = '#6e4a26';
    g.fillRect(0, 0, w, 12); g.fillRect(0, h - 12, w, 12);
    g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h);
    g.fillRect(w / 2 - 6, 0, 12, h);
  }, 2, 1);
  const texCorteza = texturaCanvas(128, 256, (g, w, h) => {
    g.fillStyle = '#5d4226'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      g.strokeStyle = ['rgba(38,24,12,0.7)', 'rgba(122,90,52,0.6)', 'rgba(84,60,34,0.8)'][Math.floor(rand() * 3)];
      g.lineWidth = 2 + rand() * 4;
      const x = rand() * w;
      g.beginPath(); g.moveTo(x, -6);
      g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.6, x + 3, h + 6);
      g.stroke();
    }
  }, 2, 3);
  const matMadera = new THREE.MeshStandardMaterial({ map: texMadera, roughness: 0.95 });
  const matTejas = new THREE.MeshStandardMaterial({ map: texTejas, roughness: 0.9 });
  const matPiedra = new THREE.MeshStandardMaterial({ map: texPiedra, roughness: 1 });
  const matPared = new THREE.MeshStandardMaterial({ map: texPared, roughness: 0.95 });
  const matCorteza = new THREE.MeshStandardMaterial({ map: texCorteza, roughness: 1 });
  const texVentana = texturaCanvas(128, 160, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe3a3'); grad.addColorStop(1, '#ff9a3c');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,55,25,0.9)';
    g.fillRect(w / 2 - 4, 0, 8, h);
    g.fillRect(0, h / 2 - 4, w, 8);
    g.strokeStyle = 'rgba(90,55,25,0.9)'; g.lineWidth = 10;
    g.strokeRect(0, 0, w, h);
  });
  const matVentana = new THREE.MeshStandardMaterial({
    map: texVentana, emissive: 0xffffff, emissiveMap: texVentana,
    emissiveIntensity: 0.85, roughness: 0.4,
  });

  function caja(padre, mat, sx, sy, sz, x, y, z, ry = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z); mesh.rotation.y = ry;
    padre.add(mesh);
    return mesh;
  }
  // Tejado a dos aguas: prisma triangular con cumbrera a lo largo de Z.
  function tejado(padre, ancho, alto, largo, yBase, matTeja, matFronton) {
    const a = ancho / 2, l = largo / 2;
    const v = [
      // vertiente este, vertiente oeste (quads como dos triángulos)
      a, yBase, -l, 0, yBase + alto, -l, 0, yBase + alto, l,
      a, yBase, -l, 0, yBase + alto, l, a, yBase, l,
      -a, yBase, l, 0, yBase + alto, l, 0, yBase + alto, -l,
      -a, yBase, l, 0, yBase + alto, -l, -a, yBase, -l,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const uv = [];
    for (let i = 0; i < 12; i++) uv.push((i % 3) * 0.5, Math.floor(i / 3) % 2);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    padre.add(new THREE.Mesh(geo, matTeja));
    // Frontones triangulares.
    [-l, l].forEach((z) => {
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(
        [-a, yBase, z, a, yBase, z, 0, yBase + alto, z], 3));
      g2.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      g2.computeVertexNormals();
      const fronton = new THREE.Mesh(g2,
        new THREE.MeshStandardMaterial({ map: matFronton.map, roughness: 0.95, side: THREE.DoubleSide }));
      padre.add(fronton);
    });
  }
  function ventana(padre, x, y, z, ry, ancho = 3.4, alto = 4.6) {
    const grupo = new THREE.Group();
    grupo.position.set(x, y, z); grupo.rotation.y = ry;
    caja(grupo, matMadera, ancho + 0.7, alto + 0.7, 0.35, 0, 0, 0);
    const cristal = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), matVentana);
    cristal.position.z = 0.2;
    grupo.add(cristal);
    padre.add(grupo);
  }

  // --- La casa de campo (hito de la recta este: se pasa junto a ella) ---
  const casa = new THREE.Group();
  casa.position.set(24, 0, 34);
  casa.rotation.y = -0.1;
  caja(casa, matPiedra, 35, 2.4, 27, 0, 1.2, 0); // cimiento
  caja(casa, matPared, 34, 15, 26, 0, 9.9, 0); // muros (hasta y=17,4)
  tejado(casa, 38, 12, 30, 17.4, matTejas, matPared);
  caja(casa, matPiedra, 4.2, 13, 4.2, -9, 24, -6); // chimenea
  caja(casa, matPiedra, 5.2, 1.2, 5.2, -9, 30.8, -6);
  // Puerta y porche en la fachada este (la que mira al vuelo).
  caja(casa, matMadera, 0.5, 8.6, 4.6, 17.1, 6.6, 0);
  const pomo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.35 }));
  pomo.position.set(17.6, 6.4, 1.6); casa.add(pomo);
  const porche = caja(casa, matTejas, 6.5, 0.5, 9, 19.8, 12.2, 0);
  porche.rotation.z = -0.32;
  [[22.6, -4], [22.6, 4]].forEach(([x, z]) => caja(casa, matMadera, 0.7, 11, 0.7, x, 5.5, z));
  ventana(casa, 17.15, 11.5, -8.5, Math.PI / 2);
  ventana(casa, 17.15, 11.5, 8.5, Math.PI / 2);
  ventana(casa, 17.15, 5.6, -8.5, Math.PI / 2, 3, 3.6);
  ventana(casa, -8, 11.5, 13.15, 0);
  ventana(casa, 8, 11.5, 13.15, 0);
  ventana(casa, -17.15, 11, 0, -Math.PI / 2);
  ventana(casa, 0, 21.5, 15.05, 0, 2.6, 3.2); // ventana del frontón
  prado.add(casa);
  sombraFalsa(24, 34, 30, 24);

  // Humo suave de la chimenea: sprites que suben, crecen y se desvanecen.
  const texHumo = texturaCanvas(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(240,232,225,0.75)');
    grad.addColorStop(1, 'rgba(240,232,225,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  const humo = [];
  for (let i = 0; i < 14; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texHumo, transparent: true, opacity: 0.3, depthWrite: false,
    }));
    sprite.userData.fase = i / 14;
    prado.add(sprite);
    humo.push(sprite);
  }
  const chimeneaPos = new THREE.Vector3(24 - 9, 31.5, 34 - 6);

  // --- El cobertizo (hito de la recta oeste: se pasa sobre su borde) ---
  const cobertizo = new THREE.Group();
  cobertizo.position.set(-160, 0, -145);
  cobertizo.rotation.y = 0.5;
  caja(cobertizo, matMadera, 26, 10, 19, 0, 5, 0);
  tejado(cobertizo, 29, 5.5, 22, 10, matTejas, matMadera);
  caja(cobertizo, matMadera, 0.5, 8, 7, 13.1, 4, 0); // portón este
  caja(cobertizo, matMadera, 0.35, 0.8, 7.4, 13.35, 7.6, 0);
  caja(cobertizo, matMadera, 0.35, 0.8, 7.4, 13.35, 0.6, 0);
  ventana(cobertizo, 13.15, 7.4, -6.5, Math.PI / 2, 2.6, 2.6);
  // Rueda de carro apoyada en la pared.
  const rueda = new THREE.Group();
  const llanta = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.42, 10, 28), matMadera);
  rueda.add(llanta);
  for (let i = 0; i < 6; i++) {
    const radio = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 6.4, 6), matMadera);
    radio.rotation.z = (i / 6) * Math.PI;
    rueda.add(radio);
  }
  const buje = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.1, 10), matMadera);
  buje.rotation.x = Math.PI / 2; rueda.add(buje);
  rueda.position.set(14.6, 3.6, 6.5);
  rueda.rotation.set(0, Math.PI / 2 - 0.2, 0.18);
  cobertizo.add(rueda);
  // Pala apoyada y cubo gigante junto al portón.
  const pala = new THREE.Group();
  const mango = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 9, 7), matMadera);
  mango.position.y = 4.5; pala.add(mango);
  caja(pala, new THREE.MeshStandardMaterial({ color: 0x8f9296, metalness: 0.7, roughness: 0.45 }),
    0.35, 3.2, 2.2, 0, 0.4, 0);
  pala.position.set(14.2, 0.4, -4.5);
  pala.rotation.z = 0.38;
  cobertizo.add(pala);
  const cubo = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.0, 4.2, 18, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.75, roughness: 0.4, side: THREE.DoubleSide }));
  cubo.position.set(16.5, 2.1, -8.5);
  cobertizo.add(cubo);
  const asaCubo = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.16, 8, 24, Math.PI),
    cubo.material);
  asaCubo.position.set(16.5, 4.2, -8.5);
  cobertizo.add(asaCubo);
  // Leña apilada en el lateral sur (instancing).
  const lena = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.85, 0.85, 7, 9), matCorteza, 15);
  {
    let idxLena = 0;
    for (let fila = 0; fila < 3; fila++) {
      for (let i = 0; i < 6 - fila; i++) {
        e.set(Math.PI / 2, 0, 0); q.setFromEuler(e);
        m.compose(v.set(-8 + i * 1.85 + fila * 0.9, 0.9 + fila * 1.55, 11.5),
          q, esc.set(1, 1, 1));
        lena.setMatrixAt(idxLena++, m);
      }
    }
  }
  cobertizo.add(lena);
  prado.add(cobertizo);
  sombraFalsa(-160, -145, 24, 19);

  // --- Árboles grandes (instancing: troncos, ramas y copas) ---
  const arboles = [
    // x, z, altura, radio de copa — repartidos por toda la zona base,
    // como hitos y referencia de escala en cada tramo del viaje.
    [-18, 78, 46, 16], [34, -52, 42, 15], [-30, -8, 50, 17], [8, 18, 40, 14],
    [92, 58, 52, 18], [-96, 30, 48, 17], [88, -84, 44, 16], [-88, -96, 50, 17],
    [-52, 132, 46, 15], [40, -142, 48, 16], [-6, -34, 38, 13], [18, 104, 42, 14],
    [118, 298, 48, 16], [208, 382, 52, 18], [112, 398, 44, 15], [262, 262, 46, 16],
    [-112, 338, 50, 17], [28, 338, 42, 14], [-102, 452, 48, 16], [64, 486, 52, 18],
    [-188, 472, 46, 15], [-152, 212, 50, 17], [-152, 68, 44, 15], [-252, -42, 48, 16],
    [-322, 252, 54, 19], [-322, 18, 50, 17], [-112, -192, 46, 15], [-208, -208, 50, 17],
    [-72, -168, 42, 14], [88, -168, 46, 15], [122, -292, 48, 16], [238, -62, 50, 17],
    [232, 122, 44, 15], [-262, 392, 52, 18], [292, 402, 48, 16],
  ];
  const troncoGeo = new THREE.CylinderGeometry(0.55, 1.15, 1, 9);
  troncoGeo.translate(0, 0.5, 0);
  const troncos = new THREE.InstancedMesh(troncoGeo, matCorteza, arboles.length);
  const RAMAS = 4, BOLAS = 7;
  const ramaGeo = new THREE.CylinderGeometry(0.16, 0.42, 1, 7);
  ramaGeo.translate(0, 0.5, 0);
  const ramas = new THREE.InstancedMesh(ramaGeo, matCorteza, arboles.length * RAMAS);
  const copaGeo = new THREE.IcosahedronGeometry(1, 1);
  { // Desplazar vértices: copa irregular, no esfera perfecta.
    const p = copaGeo.attributes.position;
    const vtx = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      vtx.fromBufferAttribute(p, i);
      const n = 1 + (Math.sin(vtx.x * 12.9 + vtx.y * 7.7 + vtx.z * 9.3) * 0.5 +
        Math.sin(vtx.x * 5.1 - vtx.z * 6.3) * 0.5) * 0.22;
      vtx.multiplyScalar(n);
      p.setXYZ(i, vtx.x, vtx.y, vtx.z);
    }
    copaGeo.computeVertexNormals();
  }
  const copas = new THREE.InstancedMesh(copaGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      roughness: 1, flatShading: true, envMapIntensity: 0.35,
    }), '0.028', '(position.y + 1.0) * 0.5'),
    arboles.length * BOLAS);
  let idxRama = 0, idxCopa = 0;
  arboles.forEach(([x, z, altura, radioCopa], indiceArbol) => {
    const grosor = 2.6 + altura * 0.045;
    e.set((rand() - 0.5) * 0.06, rand() * Math.PI, (rand() - 0.5) * 0.06);
    q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(grosor, altura * 0.62, grosor));
    troncos.setMatrixAt(indiceArbol, m);
    for (let r2 = 0; r2 < RAMAS; r2++) {
      const angR = (r2 / RAMAS) * Math.PI * 2 + rand();
      e.set(Math.cos(angR) * 0.75, angR, Math.sin(angR) * 0.75);
      q.setFromEuler(e);
      m.compose(v.set(x, altura * (0.42 + rand() * 0.14), z), q,
        esc.set(grosor * 0.55, altura * 0.34, grosor * 0.55));
      ramas.setMatrixAt(idxRama++, m);
    }
    for (let b = 0; b < BOLAS; b++) {
      const esCentro = b === 0;
      const angB = rand() * Math.PI * 2;
      const distB = esCentro ? 0 : radioCopa * (0.45 + rand() * 0.4);
      const bx = x + Math.cos(angB) * distB;
      const bz = z + Math.sin(angB) * distB;
      const by = altura * (esCentro ? 0.86 : 0.68 + rand() * 0.3);
      const tamB = radioCopa * (esCentro ? 0.78 : 0.42 + rand() * 0.3);
      e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e);
      m.compose(v.set(bx, by, bz), q, esc.set(tamB, tamB * 0.82, tamB));
      copas.setMatrixAt(idxCopa, m);
      col.setHSL(0.26 + rand() * 0.07, 0.52, 0.2 + rand() * 0.14);
      copas.setColorAt(idxCopa, col);
      idxCopa++;
    }
    sombraFalsa(x, z, radioCopa * 1.25, radioCopa * 1.25);
  });
  prado.add(troncos, ramas, copas);

  // Manzanas en el árbol junto a la casa (guiño de escala).
  const N_MANZANAS = 46;
  const manzanas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd63a2e, roughness: 0.35, envMapIntensity: 0.8 }),
    N_MANZANAS);
  for (let i = 0; i < N_MANZANAS; i++) {
    const angM = rand() * Math.PI * 2, distM = 6 + rand() * 9;
    m.compose(v.set(8 + Math.cos(angM) * distM, 26 + rand() * 13, 18 + Math.sin(angM) * distM),
      q.identity(), esc.setScalar(0.8 + rand() * 0.6));
    manzanas.setMatrixAt(i, m);
  }
  prado.add(manzanas);

  // --- Sendero de tierra: de la puerta de la casa a la verja del este,
  // cruzando bajo el vuelo; ramal hacia el cobertizo por el interior. ---
  const texTierra = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8a6a45'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = ['#77572f', '#9c7c50', '#6e5233', '#a98a5c', '#8f8a80'][Math.floor(rand() * 5)];
      g.globalAlpha = 0.3 + rand() * 0.6;
      g.beginPath(); g.arc(rand() * w, rand() * h, 1 + rand() * 4, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, 1, 6);
  function sendero(puntos, ancho) {
    const curvaS = new THREE.CatmullRomCurve3(
      puntos.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const N = 60, posiciones = [], uvs = [], indices = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = curvaS.getPoint(t), tang = curvaS.getTangent(t);
      const nx = -tang.z, nz = tang.x;
      posiciones.push(p.x + nx * ancho / 2, 0.07, p.z + nz * ancho / 2,
        p.x - nx * ancho / 2, 0.07, p.z - nz * ancho / 2);
      uvs.push(0, t * 8, 1, t * 8);
      if (i < N) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: texTierra, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1,
    }));
    mesh.renderOrder = 1;
    prado.add(mesh);
  }
  sendero([[43, 34], [58, 33], [76, 30], [96, 26]], 6);
  sendero([[30, 22], [2, 2], [-28, -18], [-58, -32]], 4.5);
  // Red de senderos que cose la zona: casa -> casa de piedra -> molino ->
  // tractor -> cobertizo -> estanque -> casa.
  sendero([[52, 52], [95, 140], [128, 228], [148, 300], [158, 322]], 5);
  sendero([[150, 348], [95, 382], [25, 392], [-32, 390]], 5);
  sendero([[-58, 372], [-118, 318], [-162, 238], [-192, 168]], 5);
  sendero([[-198, 122], [-188, 40], [-176, -52], [-166, -128]], 4.5);
  sendero([[-146, -158], [-88, -188], [-38, -200]], 4.5);
  sendero([[58, -196], [86, -128], [72, -52], [50, 8]], 4.5);

  // Verja con puerta al final del sendero y valla del jardín de la casa.
  const postesValla = [];
  function tramoValla(x1, z1, x2, z2) {
    const largo = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(2, Math.round(largo / 7));
    for (let i = 0; i <= n; i++) {
      postesValla.push([x1 + (x2 - x1) * i / n, z1 + (z2 - z1) * i / n]);
    }
    [5.6, 3.2].forEach((y) => {
      const rail = caja(prado, matMadera, largo, 0.55, 0.4,
        (x1 + x2) / 2, y, (z1 + z2) / 2, -Math.atan2(z2 - z1, x2 - x1));
      rail.rotation.z = 0;
    });
  }
  tramoValla(104, 288, 104, 382); // jardín de la casa de piedra
  tramoValla(104, 382, 196, 382);
  tramoValla(-168, 96, -168, 196); // campo del tractor
  tramoValla(-168, 196, -96, 196);
  tramoValla(-96, -238, 96, -238); // orilla sur del estanque (bajo el vuelo)
  tramoValla(80, 6, 80, 24);
  tramoValla(80, 38, 80, 62);
  tramoValla(44, 56, 44, 14);
  tramoValla(44, 14, 6, 14);
  const postes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 7, 0.9),
    matMadera, postesValla.length);
  postesValla.forEach(([x, z], i) => {
    e.set(0, rand() * 0.4, (rand() - 0.5) * 0.05); q.setFromEuler(e);
    m.compose(v.set(x, 3.5, z), q, esc.set(1, 1, 1));
    postes.setMatrixAt(i, m);
  });
  prado.add(postes);
  caja(prado, matMadera, 1.6, 9.5, 1.6, 80, 4.75, 25.5);
  caja(prado, matMadera, 1.6, 9.5, 1.6, 80, 4.75, 36.5);

  // Macetas junto a la puerta y regadera gigante en el jardín.
  const matTerracota = new THREE.MeshStandardMaterial({ color: 0xb45a38, roughness: 0.9 });
  [[45, 27], [45, 41], [47, 34]].forEach(([x, z]) => {
    const maceta = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.6, 3.4, 14), matTerracota);
    maceta.position.set(x, 1.7, z);
    prado.add(maceta);
    const planta = new THREE.Mesh(new THREE.IcosahedronGeometry(2.3, 1),
      new THREE.MeshStandardMaterial({ color: 0x3f8a36, roughness: 1, flatShading: true }));
    planta.position.set(x, 4.6, z);
    planta.scale.y = 0.75;
    prado.add(planta);
    sombraFalsa(x, z, 3.4, 3.4);
  });
  const regadera = new THREE.Group();
  regadera.position.set(46, 0, 52);
  regadera.rotation.y = -0.7;
  const matMetalVerde = new THREE.MeshStandardMaterial({
    color: 0x4a7d5a, metalness: 0.55, roughness: 0.45, envMapIntensity: 0.8,
  });
  const cuerpoReg = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 6.4, 18), matMetalVerde);
  cuerpoReg.position.y = 3.2; regadera.add(cuerpoReg);
  const cano = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 8.5, 10), matMetalVerde);
  cano.position.set(5.2, 3.4, 0); cano.rotation.z = 1.05; regadera.add(cano);
  const alcachofa = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 0.8, 1.6, 12), matMetalVerde);
  alcachofa.position.set(8.6, 6.6, 0); alcachofa.rotation.z = 1.05; regadera.add(alcachofa);
  const asaReg = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.32, 8, 24, Math.PI), matMetalVerde);
  asaReg.position.set(-1.2, 6.2, 0); asaReg.rotation.z = 0.5; regadera.add(asaReg);
  prado.add(regadera);
  sombraFalsa(46, 52, 8, 6);

  // --- Charco con reflejo del cielo y nenúfares ---
  const charco = new THREE.Mesh(new THREE.CircleGeometry(10, 36),
    new THREE.MeshPhysicalMaterial({
      color: 0x7fb6c9, roughness: 0.05, metalness: 0, clearcoat: 1,
      envMapIntensity: 2.4, transparent: true, opacity: 0.92,
    }));
  charco.rotation.x = -Math.PI / 2;
  charco.position.set(-16, 0.09, -58);
  charco.scale.set(1.25, 0.85, 1);
  prado.add(charco);
  const nenufares = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14),
    new THREE.MeshStandardMaterial({ color: 0x3d7a33, roughness: 0.8, side: THREE.DoubleSide }), 7);
  for (let i = 0; i < 7; i++) {
    e.set(-Math.PI / 2, 0, rand() * 3); q.setFromEuler(e);
    m.compose(v.set(-16 + (rand() - 0.5) * 15, 0.16, -58 + (rand() - 0.5) * 10),
      q, esc.setScalar(1.1 + rand() * 0.9));
    nenufares.setMatrixAt(i, m);
  }
  prado.add(nenufares);
  const florCharco = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1),
    new THREE.MeshStandardMaterial({ color: 0xff9ec4, roughness: 0.6, flatShading: true }));
  florCharco.position.set(-13, 0.7, -55);
  prado.add(florCharco);

  // --- Piedras, tréboles y hojas caídas (instancing) ---
  const N_PIEDRAS = 460;
  const piedraGeo = new THREE.DodecahedronGeometry(1, 0);
  const piedras = new THREE.InstancedMesh(piedraGeo,
    new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, envMapIntensity: 0.3 }),
    N_PIEDRAS);
  for (let i = 0; i < N_PIEDRAS; i++) {
    let x = 0, z = 0;
    for (let intento = 0; intento < 16; intento++) {
      if (rand() < 0.75) [x, z] = puntoCercaRuta(rand, 6, 60);
      else { x = -330 + rand() * 660; z = -330 + rand() * 860; }
      if (distAlCamino(x, z) > 5) break;
    }
    const grande = i < 34; // peñascos de referencia cerca del recorrido
    const tam = grande ? 2.6 + rand() * 2.6 : 0.4 + Math.pow(rand(), 2) * 1.7;
    e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e);
    m.compose(v.set(x, tam * 0.32, z), q, esc.set(tam, tam * (0.55 + rand() * 0.3), tam * (0.8 + rand() * 0.4)));
    piedras.setMatrixAt(i, m);
    // Gris con musgo: mezcla de gris y verde según azar.
    col.setHSL(0.22 + rand() * 0.08, rand() * 0.32, 0.3 + rand() * 0.22);
    piedras.setColorAt(i, col);
    if (grande) sombraFalsa(x, z, tam * 1.7, tam * 1.7);
  }
  prado.add(piedras);

  const N_TREBOLES = 1100;
  const treboles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 1 }), N_TREBOLES);
  for (let i = 0; i < N_TREBOLES; i++) {
    const [x, z] = rand() < 0.8
      ? puntoCercaRuta(rand, 2, 48)
      : [-320 + rand() * 640, -320 + rand() * 840];
    m.compose(v.set(x, 0.32, z), q.identity(),
      esc.set(1 + rand(), 0.55, 1 + rand()));
    treboles.setMatrixAt(i, m);
    col.setHSL(0.31 + rand() * 0.04, 0.6, 0.22 + rand() * 0.14);
    treboles.setColorAt(i, col);
  }
  prado.add(treboles);

  const N_HOJAS = 900;
  const hojasCaidas = new THREE.InstancedMesh(new THREE.CircleGeometry(0.65, 7),
    new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), N_HOJAS);
  for (let i = 0; i < N_HOJAS; i++) {
    // Concentradas bajo los árboles.
    const [ax, az] = arboles[Math.floor(rand() * arboles.length)];
    const ang = rand() * Math.PI * 2, radio = Math.pow(rand(), 0.6) * 20;
    e.set(-Math.PI / 2 + (rand() - 0.5) * 0.4, 0, rand() * Math.PI); q.setFromEuler(e);
    m.compose(v.set(ax + Math.cos(ang) * radio, 0.1 + rand() * 0.12, az + Math.sin(ang) * radio),
      q, esc.setScalar(0.7 + rand() * 1.1));
    hojasCaidas.setMatrixAt(i, m);
    col.setHSL(0.05 + rand() * 0.09, 0.72, 0.32 + rand() * 0.2);
    hojasCaidas.setColorAt(i, col);
  }
  prado.add(hojasCaidas);
  // =====================================================================
  // Hitos nuevos de la zona ampliada: casa de piedra, molino, tractor y
  // estanque con puente. La ruta da una vuelta amplia alrededor de cada
  // uno (ver camino.js); aquí se construyen a escala insecto, con las
  // mismas texturas procedurales y oclusión falsa que el resto.
  // =====================================================================
  const matTejasOscuras = new THREE.MeshStandardMaterial({
    map: texTejas, color: 0x8a7a72, roughness: 0.92,
  });
  const matRojoTractor = new THREE.MeshStandardMaterial({
    color: 0xb8312a, roughness: 0.38, metalness: 0.25, envMapIntensity: 0.9,
  });
  const matNeumatico = new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.95 });
  const matCristal = new THREE.MeshPhysicalMaterial({
    color: 0xbfe3f2, roughness: 0.08, metalness: 0, clearcoat: 1,
    envMapIntensity: 1.8, transparent: true, opacity: 0.75,
  });

  // --- Casa de piedra (segunda casa, al noreste) ---
  const casaPiedra = new THREE.Group();
  casaPiedra.position.set(HITOS[2].x, 0, HITOS[2].z);
  casaPiedra.rotation.y = 0.35;
  caja(casaPiedra, matPiedra, 38, 18, 30, 0, 9, 0);
  tejado(casaPiedra, 42, 13, 34, 18, matTejasOscuras, matPiedra);
  caja(casaPiedra, matPiedra, 4.6, 14, 4.6, 11, 25, -7); // chimenea
  caja(casaPiedra, matPiedra, 5.6, 1.2, 5.6, 11, 32.4, -7);
  caja(casaPiedra, matMadera, 0.5, 9.5, 5, 19.2, 6.8, 0); // puerta este
  const porchePiedra = caja(casaPiedra, matTejasOscuras, 7, 0.5, 10, 22, 13, 0);
  porchePiedra.rotation.z = -0.3;
  [[25, -4.4], [25, 4.4]].forEach(([x, z]) => caja(casaPiedra, matMadera, 0.8, 11.5, 0.8, x, 5.75, z));
  ventana(casaPiedra, 19.15, 12.5, -9.5, Math.PI / 2);
  ventana(casaPiedra, 19.15, 12.5, 9.5, Math.PI / 2);
  ventana(casaPiedra, 19.15, 5.8, -9.5, Math.PI / 2, 3, 3.6);
  ventana(casaPiedra, -9, 12.5, 15.15, 0);
  ventana(casaPiedra, 9, 12.5, 15.15, 0);
  ventana(casaPiedra, 0, 23, 17.05, 0, 2.6, 3.2);
  // Contraventanas verdes junto a las ventanas del este.
  const matVerde = new THREE.MeshStandardMaterial({ color: 0x3f6b4a, roughness: 0.9 });
  [-9.5, 9.5].forEach((z) => {
    caja(casaPiedra, matVerde, 0.3, 5, 1.7, 19.25, 12.5, z - 2.8);
    caja(casaPiedra, matVerde, 0.3, 5, 1.7, 19.25, 12.5, z + 2.8);
  });
  prado.add(casaPiedra);
  sombraFalsa(HITOS[2].x, HITOS[2].z, 32, 26);

  // Tendedero con ropa que ondea al viento, junto a la casa de piedra.
  const tendedero = new THREE.Group();
  tendedero.position.set(HITOS[2].x - 34, 0, HITOS[2].z + 26);
  tendedero.rotation.y = 0.5;
  [[-13, 0], [13, 0]].forEach(([x]) => caja(tendedero, matMadera, 0.7, 10, 0.7, x, 5, 0));
  const cuerda = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 26, 5),
    new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 1 }));
  cuerda.rotation.z = Math.PI / 2;
  cuerda.position.y = 9.7;
  tendedero.add(cuerda);
  const ropas = [];
  [0xffffff, 0xff6b9d, 0x57b6ff, 0xffd23f, 0xc77dff].forEach((colorRopa, i) => {
    const ropa = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.2, 6, 4),
      new THREE.MeshStandardMaterial({ color: colorRopa, roughness: 0.95, side: THREE.DoubleSide }));
    ropa.position.set(-10 + i * 5, 7, 0);
    tendedero.add(ropa);
    ropas.push(ropa);
  });
  prado.add(tendedero);

  // --- Molino de viento (hito del norte, aspas girando) ---
  const molino = new THREE.Group();
  molino.position.set(HITOS[3].x, 0, HITOS[3].z);
  const torre = new THREE.Mesh(new THREE.CylinderGeometry(9, 13, 44, 18), matPiedra);
  torre.position.y = 22;
  molino.add(torre);
  const caperuza = new THREE.Mesh(new THREE.ConeGeometry(11.5, 12, 18), matTejasOscuras);
  caperuza.position.y = 50;
  molino.add(caperuza);
  const balcon = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, 1.1, 18), matMadera);
  balcon.position.y = 30;
  molino.add(balcon);
  caja(molino, matMadera, 5, 9.5, 0.5, 0, 6.8, 12.6); // puerta sur
  ventana(molino, 0, 20, 11.4, 0, 3, 4);
  ventana(molino, 0, 36, 10.2, 0, 2.6, 3.4);
  ventana(molino, 10.6, 27, 0, Math.PI / 2, 2.6, 3.4);
  // Aspas orientadas al norte, hacia el paso del vuelo.
  const aspas = new THREE.Group();
  aspas.position.set(0, 44, 11);
  const bujeMolino = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 10), matMadera);
  aspas.add(bujeMolino);
  const texVela = texturaCanvas(128, 256, (g, w, h) => {
    g.fillStyle = 'rgba(244,234,213,0.92)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,90,55,0.8)'; g.lineWidth = 5;
    for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.beginPath(); g.moveTo(4, 0); g.lineTo(4, h); g.stroke();
    g.beginPath(); g.moveTo(w - 4, 0); g.lineTo(w - 4, h); g.stroke();
  });
  const matVela = new THREE.MeshStandardMaterial({
    map: texVela, roughness: 0.95, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 4; i++) {
    const aspa = new THREE.Group();
    aspa.rotation.z = (i / 4) * Math.PI * 2 + 0.4;
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 30, 7), matMadera);
    palo.position.y = 15;
    aspa.add(palo);
    const vela = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 24), matVela);
    vela.position.set(4.4, 17, 0.4);
    aspa.add(vela);
    aspas.add(aspa);
  }
  molino.add(aspas);
  // Sacos de grano y una carreta junto a la puerta.
  for (let i = 0; i < 5; i++) {
    const saco = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 1 }));
    saco.scale.y = 0.72;
    saco.position.set(9 + (i % 3) * 3.6, 1.4 + Math.floor(i / 3) * 2.4, 13);
    molino.add(saco);
  }
  prado.add(molino);
  sombraFalsa(HITOS[3].x, HITOS[3].z, 24, 24);

  // --- Tractor rojo con remolque (hito del oeste) ---
  const tractor = new THREE.Group();
  tractor.position.set(HITOS[4].x, 0, HITOS[4].z);
  tractor.rotation.y = -0.25; // morro hacia el sur, de perfil al vuelo
  // Capó y cuerpo.
  caja(tractor, matRojoTractor, 7.5, 5.5, 13, 0, 7.6, -6);
  caja(tractor, matRojoTractor, 8.4, 3.2, 15, 0, 4.6, -1);
  const rejilla = caja(tractor, new THREE.MeshStandardMaterial({
    color: 0x3a3a3a, roughness: 0.6, metalness: 0.4,
  }), 6.4, 4.4, 0.6, 0, 7.2, -12.8);
  rejilla.rotation.x = 0.06;
  [-2.6, 2.6].forEach((x) => { // faros encendidos al atardecer
    const faro = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 9),
      new THREE.MeshStandardMaterial({
        color: 0xfff2c4, emissive: 0xffc46b, emissiveIntensity: 2.2, roughness: 0.3,
      }));
    faro.position.set(x, 9.6, -12.9);
    tractor.add(faro);
  });
  // Cabina con cristales y techo.
  caja(tractor, matRojoTractor, 8.6, 1.2, 9.5, 0, 16.6, 4.5);
  [[-3.9, 0.6], [3.9, 0.6], [-3.9, 8.4], [3.9, 8.4]].forEach(([x, z]) =>
    caja(tractor, matRojoTractor, 0.8, 7.5, 0.8, x, 12.6, z));
  const cristalCabina = new THREE.Mesh(new THREE.BoxGeometry(7.6, 6.8, 8.4), matCristal);
  cristalCabina.position.set(0, 12.7, 4.5);
  tractor.add(cristalCabina);
  caja(tractor, matRojoTractor, 8.6, 2.6, 9.5, 0, 8.2, 4.5);
  // Tubo de escape con humo ocasional (sprites reutilizando la textura).
  const escape = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: 0.6, roughness: 0.5 }));
  escape.position.set(2.9, 13.5, -8.5);
  tractor.add(escape);
  const humoTractor = [];
  for (let i = 0; i < 7; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texHumo, transparent: true, opacity: 0.25, depthWrite: false,
    }));
    sprite.userData.fase = i / 7;
    tractor.add(sprite);
    humoTractor.push(sprite);
  }
  // Ruedas: traseras grandes, delanteras pequeñas, con tacos.
  function ruedaTractor(x, z, radio, ancho) {
    const rueda = new THREE.Group();
    rueda.position.set(x, radio, z);
    const neumatico = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ancho, 22), matNeumatico);
    neumatico.rotation.z = Math.PI / 2;
    rueda.add(neumatico);
    const llantaT = new THREE.Mesh(new THREE.CylinderGeometry(radio * 0.52, radio * 0.52, ancho + 0.3, 18),
      new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.45, metalness: 0.3 }));
    llantaT.rotation.z = Math.PI / 2;
    rueda.add(llantaT);
    const tacos = new THREE.InstancedMesh(new THREE.BoxGeometry(ancho * 0.92, radio * 0.24, radio * 0.3),
      matNeumatico, 14);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      e.set(a, 0, 0); q.setFromEuler(e);
      m.compose(v.set(0, Math.cos(a) * radio, Math.sin(a) * radio), q, esc.set(1, 1, 1));
      tacos.setMatrixAt(i, m);
    }
    rueda.add(tacos);
    tractor.add(rueda);
    return rueda;
  }
  ruedaTractor(-4.6, 5.5, 5.6, 3.4);
  ruedaTractor(4.6, 5.5, 5.6, 3.4);
  ruedaTractor(-4.1, -10.5, 3.1, 2.4);
  ruedaTractor(4.1, -10.5, 3.1, 2.4);
  // Guardabarros traseros.
  [-4.6, 4.6].forEach((x) => {
    const guardabarros = new THREE.Mesh(
      new THREE.CylinderGeometry(6.3, 6.3, 3.8, 18, 1, true, 0, Math.PI), matRojoTractor);
    guardabarros.rotation.z = Math.PI / 2;
    guardabarros.rotation.y = Math.PI / 2;
    guardabarros.position.set(x, 5.6, 5.5);
    tractor.add(guardabarros);
  });
  // Remolque con balas de heno.
  const remolque = new THREE.Group();
  remolque.position.set(0, 0, 24);
  caja(remolque, matMadera, 10, 1.2, 17, 0, 4.6, 0);
  [-5, 5].forEach((x) => caja(remolque, matMadera, 0.6, 3.4, 17, x, 6.8, 0));
  caja(remolque, matMadera, 10, 3.4, 0.6, 0, 6.8, -8.5);
  caja(remolque, matMadera, 10, 3.4, 0.6, 0, 6.8, 8.5);
  const lanza = caja(remolque, matMadera, 0.8, 0.8, 11, 0, 3.6, -13);
  lanza.rotation.x = 0.1;
  const matHeno = new THREE.MeshStandardMaterial({ color: 0xd9a94e, roughness: 1 });
  [[-2.4, -4.5], [2.4, -4.5], [-2.4, 2.5], [2.4, 2.5], [0, -1]].forEach(([x, z], i) => {
    const bala = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 4.6, 16), matHeno);
    bala.rotation.z = Math.PI / 2;
    bala.position.set(x, 8.2 + (i === 4 ? 4.6 : 0), z);
    remolque.add(bala);
  });
  tractor.add(remolque);
  [[-4.8, 30], [4.8, 30]].forEach(([x, z]) => {
    const ruedaR = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 2, 18), matNeumatico);
    ruedaR.rotation.z = Math.PI / 2;
    ruedaR.position.set(x, 2.9, z);
    tractor.add(ruedaR);
  });
  prado.add(tractor);
  sombraFalsa(HITOS[4].x, HITOS[4].z + 8, 20, 34);

  // --- Estanque grande con puente (hito del sur) ---
  const estanque = new THREE.Group();
  estanque.position.set(HITOS[6].x, 0, HITOS[6].z);
  const orilla = new THREE.Mesh(new THREE.CircleGeometry(1, 44),
    new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 1 }));
  orilla.rotation.x = -Math.PI / 2;
  orilla.scale.set(56, 40, 1);
  orilla.position.y = 0.05;
  estanque.add(orilla);
  const agua = new THREE.Mesh(new THREE.CircleGeometry(1, 44),
    new THREE.MeshPhysicalMaterial({
      color: 0x6fa8c4, roughness: 0.04, metalness: 0, clearcoat: 1,
      envMapIntensity: 2.6, transparent: true, opacity: 0.94,
    }));
  agua.rotation.x = -Math.PI / 2;
  agua.scale.set(50, 34, 1);
  agua.position.y = 0.14;
  estanque.add(agua);
  // Ondas que se expanden (anillos suaves animados).
  const ondas = [];
  for (let i = 0; i < 4; i++) {
    const onda = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfff3d6, transparent: true, opacity: 0.3, depthWrite: false,
        side: THREE.DoubleSide,
      }));
    onda.rotation.x = -Math.PI / 2;
    onda.position.set(-18 + i * 12, 0.22, -8 + (i % 2) * 16);
    onda.userData.fase = i / 4;
    estanque.add(onda);
    ondas.push(onda);
  }
  // Nenúfares y flores de loto.
  const nenufaresEstanque = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14),
    new THREE.MeshStandardMaterial({ color: 0x3d7a33, roughness: 0.75, side: THREE.DoubleSide }), 26);
  for (let i = 0; i < 26; i++) {
    const ang = rand() * Math.PI * 2, radio = Math.sqrt(rand()) * 0.82;
    e.set(-Math.PI / 2, 0, rand() * 3); q.setFromEuler(e);
    m.compose(v.set(Math.cos(ang) * radio * 48, 0.24, Math.sin(ang) * radio * 32),
      q, esc.setScalar(1.6 + rand() * 1.8));
    nenufaresEstanque.setMatrixAt(i, m);
  }
  estanque.add(nenufaresEstanque);
  for (let i = 0; i < 6; i++) {
    const loto = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1),
      new THREE.MeshStandardMaterial({ color: 0xff9ec4, roughness: 0.55, flatShading: true }));
    loto.position.set((rand() - 0.5) * 70, 0.9, (rand() - 0.5) * 44);
    estanque.add(loto);
  }
  // Puente de madera en arco sobre el estrecho norte del estanque.
  const puente = new THREE.Group();
  puente.position.set(0, 0, -30);
  const N_TABLONES = 17;
  const tablones = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.7, 9), matMadera, N_TABLONES);
  const postesPuente = new THREE.InstancedMesh(new THREE.BoxGeometry(0.65, 4.4, 0.65), matMadera, 18);
  const pasamanosPuente = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.55, 0.55), matMadera, 16);
  let idxPosteP = 0, idxPasamanosP = 0;
  for (let i = 0; i < N_TABLONES; i++) {
    const f = i / (N_TABLONES - 1);
    const x = -26 + f * 52;
    const y = 1 + Math.sin(f * Math.PI) * 5.5;
    e.set(0, 0, Math.cos(f * Math.PI) * 0.34); q.setFromEuler(e);
    m.compose(v.set(x, y, 0), q, esc.set(1, 1, 1));
    tablones.setMatrixAt(i, m);
  }
  [-4.2, 4.2].forEach((z) => {
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      const x = -26 + f * 52;
      const y = 1 + Math.sin(f * Math.PI) * 5.5;
      m.compose(v.set(x, y + 2.2, z), q.identity(), esc.set(1, 1, 1));
      postesPuente.setMatrixAt(idxPosteP++, m);
      if (i < 8) {
        const f2 = (i + 1) / 8;
        const x2 = -26 + f2 * 52;
        const y2 = 1 + Math.sin(f2 * Math.PI) * 5.5;
        e.set(0, 0, Math.atan2(y2 - y, x2 - x)); q.setFromEuler(e);
        m.compose(v.set((x + x2) / 2, (y + y2) / 2 + 4.4, z), q,
          esc.set(Math.hypot(x2 - x, y2 - y) + 0.4, 1, 1));
        pasamanosPuente.setMatrixAt(idxPasamanosP++, m);
      }
    }
  });
  puente.add(tablones, postesPuente, pasamanosPuente);
  estanque.add(puente);
  // Juncos en la orilla, mecidos por el viento.
  const N_JUNCOS = 420;
  const juncoGeo = new THREE.ConeGeometry(0.14, 1, 5);
  juncoGeo.translate(0, 0.5, 0);
  const juncos = new THREE.InstancedMesh(juncoGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      '0.5', 'position.y * position.y'), N_JUNCOS);
  for (let i = 0; i < N_JUNCOS; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 0.96 + rand() * 0.14;
    const x = Math.cos(ang) * radio * 52, z = Math.sin(ang) * radio * 36;
    e.set((rand() - 0.5) * 0.22, rand() * Math.PI, (rand() - 0.5) * 0.22);
    q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(1, 4.5 + rand() * 4.5, 1));
    juncos.setMatrixAt(i, m);
    col.setHSL(0.26 + rand() * 0.06, 0.5, 0.24 + rand() * 0.16);
    juncos.setColorAt(i, col);
  }
  estanque.add(juncos);
  prado.add(estanque);

  // --- Campos: trigo dorado junto al tractor y lavanda en la casa de
  // piedra, con oleadas de viento visibles desde el aire. ---
  function campo(cx, cz, ancho, largo, n, colorBase, colorPunta, alto) {
    const geo = new THREE.ConeGeometry(0.32, 1, 6);
    geo.translate(0, 0.5, 0);
    const inst = new THREE.InstancedMesh(geo,
      vientoEnMaterial(new THREE.MeshStandardMaterial({ roughness: 0.95 }),
        '0.55', 'position.y * position.y'), n);
    for (let i = 0; i < n; i++) {
      const x = cx + (rand() - 0.5) * ancho;
      const z = cz + (rand() - 0.5) * largo;
      e.set((rand() - 0.5) * 0.18, rand() * Math.PI, (rand() - 0.5) * 0.18);
      q.setFromEuler(e);
      m.compose(v.set(x, 0, z), q, esc.set(1, alto * (0.8 + rand() * 0.45), 1));
      inst.setMatrixAt(i, m);
      col.setHex(rand() < 0.6 ? colorBase : colorPunta)
        .multiplyScalar(0.85 + rand() * 0.3);
      inst.setColorAt(i, col);
    }
    prado.add(inst);
    return inst;
  }
  const campoTrigo = campo(-128, 148, 72, 92, 1500, 0xd9a94e, 0xf2c96b, 4.6);
  const campoLavanda = campo(112, 338, 58, 76, 900, 0x7a5fb0, 0xa88fd6, 3.2);
  const campoGirasoles = campo(128, -118, 64, 70, 700, 0x5cab4a, 0xffd23f, 5.2);

  // --- Hojas llevadas por el viento (puntos que derivan al noreste) ---
  const N_HOJAS_VIENTO = 260;
  const posHojasViento = new Float32Array(N_HOJAS_VIENTO * 3);
  const semHojasViento = new Float32Array(N_HOJAS_VIENTO);
  for (let i = 0; i < N_HOJAS_VIENTO; i++) {
    const [hx, hz] = puntoCercaRuta(rand, 0, 70);
    posHojasViento[i * 3] = hx;
    posHojasViento[i * 3 + 1] = 2 + rand() * 24;
    posHojasViento[i * 3 + 2] = hz;
    semHojasViento[i] = rand() * 100;
  }
  const geoHojasViento = new THREE.BufferGeometry();
  geoHojasViento.setAttribute('position', new THREE.BufferAttribute(posHojasViento, 3));
  geoHojasViento.setAttribute('aSemilla', new THREE.BufferAttribute(semHojasViento, 1));
  const hojasViento = new THREE.Points(geoHojasViento, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: uniformesAire,
    vertexShader: `
      attribute float aSemilla;
      uniform float uTiempo;
      varying float vSemilla;
      varying float vGiro;
      void main(){
        vec3 p = position;
        float t = uTiempo * (0.55 + fract(aSemilla * 0.37) * 0.5) + aSemilla;
        // Deriva al noreste con remolino; reaparece por el suroeste.
        p.x = mod(p.x + uTiempo * 7.0 + 360.0, 720.0) - 360.0;
        p.z = mod(p.z + uTiempo * 4.2 + 360.0, 900.0) - 360.0;
        p.y += sin(t * 2.2) * 2.4 + sin(t * 5.1) * 0.7;
        vSemilla = aSemilla;
        vGiro = t * 3.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(150.0 / -mv.z, 1.0, 13.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vSemilla;
      varying float vGiro;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float cs = cos(vGiro), sn = sin(vGiro);
        vec2 r = mat2(cs, -sn, sn, cs) * c;
        float hoja = smoothstep(0.5, 0.32, abs(r.x) * 2.4 + abs(r.y) * 1.1);
        vec3 color = mix(vec3(0.85, 0.5, 0.18), vec3(0.45, 0.68, 0.25),
                         fract(vSemilla * 0.61));
        gl_FragColor = vec4(color, hoja * 0.9);
      }`,
  }));
  hojasViento.frustumCulled = false;
  prado.add(hojasViento);

  // Insectos amigables de la zona (mariposas, libélulas, compañeras...).
  const insectos = crearInsectos();
  prado.add(insectos.grupo);

  construirSombras();

  // --- Colinas lejanas que cierran la zona base ---
  const colinas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 20, 12),
    new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.2 }), 14);
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + rand() * 0.3;
    const radio = 560 + rand() * 130;
    const hx = Math.cos(ang) * radio, hz = 90 + Math.sin(ang) * radio;
    const ancho = 130 + rand() * 130, alto = 34 + rand() * 42;
    m.compose(v.set(hx, -alto * 0.35, hz), q.identity(), esc.set(ancho, alto, ancho * 0.8));
    colinas.setMatrixAt(i, m);
    col.setHSL(0.3 + rand() * 0.08, 0.42, 0.2 + rand() * 0.1);
    colinas.setColorAt(i, col);
  }
  prado.add(colinas);

  function animar(t, posJugador, quatJugador) {
    uniformesAire.uTiempo.value = t;
    uniformesViento.uTiempo.value = t;
    // Ráfagas suaves periódicas que recorren toda la zona a la vez.
    uniformesViento.uRafaga.value = THREE.MathUtils.clamp(
      0.85 + Math.sin(t * 0.23) * 0.32 + Math.sin(t * 0.71 + 1.3) * 0.18, 0.45, 1.35);
    // Bancos de niebla derivando con el viento (sin salirse de su zona).
    bancos.children.forEach((banco, i) => {
      if (banco.userData.x0 === undefined) {
        banco.userData.x0 = banco.position.x;
        banco.userData.z0 = banco.position.z;
      }
      banco.position.x = banco.userData.x0 + Math.sin(t * 0.05 + i * 1.7) * 14;
      banco.position.z = banco.userData.z0 + Math.cos(t * 0.04 + i * 2.3) * 9;
    });
    // Humo de la chimenea: sube inclinado por el viento, más con ráfaga.
    const rafaga = uniformesViento.uRafaga.value;
    humo.forEach((sprite) => {
      const f = (t * 0.055 + sprite.userData.fase) % 1;
      sprite.position.set(
        chimeneaPos.x + f * 30 * rafaga + Math.sin(t * 0.7 + f * 9) * 1.6,
        chimeneaPos.y + f * 21,
        chimeneaPos.z + f * 17 * rafaga);
      const tam = 3.5 + f * 13;
      sprite.scale.set(tam, tam, 1);
      sprite.material.opacity = 0.34 * Math.sin(Math.PI * Math.min(1, f * 1.15));
    });
    // Aspas del molino, ropa del tendedero, ondas del estanque y humo
    // del tractor: la zona se mueve con el mismo viento.
    aspas.rotation.z = -t * 0.42;
    ropas.forEach((ropa, i) => {
      ropa.rotation.x = Math.sin(t * 1.9 + i * 1.3) * 0.38 * rafaga;
      ropa.rotation.y = Math.sin(t * 1.2 + i * 2.1) * 0.3 * rafaga;
    });
    ondas.forEach((onda) => {
      const f = (t * 0.14 + onda.userData.fase) % 1;
      const escala = 2 + f * 15;
      onda.scale.set(escala, escala * 0.72, 1);
      onda.material.opacity = 0.34 * (1 - f);
    });
    humoTractor.forEach((sprite) => {
      const f = (t * 0.16 + sprite.userData.fase) % 1;
      sprite.position.set(2.9 + f * 13 * rafaga, 17.5 + f * 11, -8.5 + f * 7 * rafaga);
      const tam = 1.6 + f * 6;
      sprite.scale.set(tam, tam, 1);
      sprite.material.opacity = 0.26 * Math.sin(Math.PI * f);
    });
    insectos.animar(t, posJugador, quatJugador);
  }

  // Calidad adaptativa: nivel 0 completo, 1 recorta partículas, 2 mínimo.
  function setCalidad(nivel) {
    polenGeo.setDrawRange(0, nivel === 0 ? N_POLEN : nivel === 1 ? 900 : 350);
    polvoGeo.setDrawRange(0, nivel === 0 ? N_POLVO : nivel === 1 ? 200 : 0);
    geoHojasViento.setDrawRange(0, nivel === 0 ? N_HOJAS_VIENTO : nivel === 1 ? 130 : 40);
    rayos.visible = nivel < 2;
    bancos.visible = nivel < 2;
    destellos.visible = nivel < 1;
    hojasCaidas.visible = nivel < 2;
    treboles.visible = nivel < 2;
    campoTrigo.visible = nivel < 2;
    campoLavanda.visible = nivel < 2;
    campoGirasoles.visible = nivel < 2;
    insectos.setCalidad(nivel);
  }

  return { grupo: prado, animar, setCalidad };
}
