import * as THREE from 'three';
import { RUTA, HITOS } from './camino.js';
import { crearInsectos } from './insectos.js';
import { alturaSuelo, normalSuelo } from './terreno.js';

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
  // La esfera SIGUE al jugador en x/z (ver animar): centrada en el mundo
  // (0,0,90) con r=980, al alejarse el rig hasta ~400 m del centro la
  // cara lejana quedaba a >1200 m, el far de la cámara la recortaba y
  // se veía un círculo negro (el fondo sin pintar) en el horizonte.
  // Siguiendo al jugador, lo más lejos del cielo está siempre a 980 m
  // < far=1200, desde cualquier punto del recorrido. La y se queda en
  // 0 para que el degradado no suba y baje con el vuelo.
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(980, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = normalize(vP).y;
          vec3 bajo = vec3(1.0,0.52,0.24);
          vec3 medio = vec3(0.94,0.42,0.44);
          vec3 alto = vec3(0.19,0.20,0.52);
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
          // Cierre por abajo: bajo el horizonte el cielo se funde al
          // color de la niebla tal como se ve en pantalla (fog
          // 0xf2a56b de main tras ACES, exposición 1,12 y sRGB; este
          // shader sale sin tone mapping, así que el valor va ya
          // convertido). Así, donde acaban el suelo y el disco lejano
          // (100% niebla a esa distancia) no hay costura ni negro, y
          // el halo del sol también se apaga bajo el horizonte.
          vec3 horizonte = vec3(0.908, 0.773, 0.528);
          c = mix(c, horizonte, 1.0 - smoothstep(-0.012, 0.006, h));
          gl_FragColor = vec4(c,1.0);
        }`,
    })
  );
  cielo.position.set(0, 0, 90);
  cielo.frustumCulled = false; // estamos dentro; que nunca se descarte
  cielo.renderOrder = -2; // fondo: se pinta primero, todo lo demás encima
  prado.add(cielo);

  // --- Luces: sol bajo cálido al suroeste + cielo rosado + rebote frío
  // del noreste, para que las caras en sombra no queden planas. La
  // dirección del sol manda también en las sombras falsas (hacia el
  // noreste, igual que el viento dominante).
  const sol = new THREE.DirectionalLight(0xffa95e, 2.85);
  sol.position.set(-187, 61, -272);
  prado.add(sol);
  prado.add(new THREE.HemisphereLight(0xffb98a, 0x334d2a, 0.85));
  const rebote = new THREE.DirectionalLight(0x8a7fd6, 0.38);
  rebote.position.set(220, 180, 260);
  prado.add(rebote);

  // --- Suelo con relieve suave ---
  // Plano segmentado (el círculo anterior solo tenía vértices en el
  // borde: el interior interpolaba en triángulos enormes y el relieve
  // no coincidía con donde se colocaban los elementos). Cada vértice
  // usa alturaSuelo(), la misma función con la que se asienta todo.
  const sueloGeo = new THREE.PlaneGeometry(1500, 1500, 150, 150);
  sueloGeo.rotateX(-Math.PI / 2);
  const pos = sueloGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, alturaSuelo(pos.getX(i), pos.getZ(i) + 90));
  }
  sueloGeo.computeVertexNormals();
  // Textura procedural de suelo: manchas de hierba/tierra en canvas.
  const suelo = new THREE.Mesh(sueloGeo, new THREE.MeshStandardMaterial({
    map: texturaSuelo(rand), roughness: 0.96, envMapIntensity: 0.25,
  }));
  suelo.position.z = 90;
  prado.add(suelo);

  // --- Suelo lejano: disco enorme bajo el suelo principal ---
  // El plano principal (1500x1500) tiene borde: desde los extremos del
  // recorrido su orilla queda a ~350-400 m, con la niebla al ~85%, y
  // detrás solo estaba el cielo. Este disco lo tapa: sigue al jugador
  // en x/z (animar) con radio 900 (< far=1200, su orilla nunca se
  // recorta) y va a y=-20, por debajo de la caída lejana del terreno
  // (terreno.js): dentro del plano principal solo lo atraviesa en las
  // esquinas que caen por debajo de -20, a >470 m del jugador, donde
  // la niebla ya es del 100% y la intersección es invisible; fuera
  // del plano hace de suelo hasta el horizonte. Su color campo cálido solo
  // se intuye en el anillo entre la orilla del suelo principal y el
  // fin de la niebla (430 m), ya muy lavado por ella; la orilla del
  // disco, a 900 m, es niebla pura y empata con el cierre del cielo
  // bajo el horizonte. Sin textura: a esa distancia no se leería y
  // una textura fija delataría que el disco sigue al jugador.
  const discoLejano = new THREE.Mesh(
    new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7f9153, fog: true })
  );
  discoLejano.position.set(0, -20, 90);
  discoLejano.frustumCulled = false;
  discoLejano.renderOrder = -1; // tras el cielo, antes que el mundo
  prado.add(discoLejano);

  // --- Viento de la zona: dirección dominante hacia el noreste (+x,+z),
  // oleadas que viajan por el prado y ráfagas suaves periódicas. Todo lo
  // que se mece (hierba, flores, copas, campos) comparte estos uniformes.
  const uniformesViento = { uTiempo: { value: 0 }, uRafaga: { value: 1 } };
  // Inyecta viento en un material instanciado.
  // - amplitud en unidades de MUNDO: el desplazamiento se convierte a
  //   espacio local deshaciendo rotación/escala de la instancia, así la
  //   cabeza de una flor (rotada y escalada) se mueve exactamente lo
  //   mismo que la punta de su tallo y nunca se despega.
  // - pesoExpr: qué parte se mueve (punta del tallo, cabeza entera...).
  // - opciones.cabeceo: expresión 0 en la base y >0 en la punta; añade
  //   un cabeceo con retardo de fase (pétalos, hojas, puntas de hierba)
  //   sin mover la base.
  // - opciones.tinte: franjas claras/oscuras de la oleada en el
  //   fragmento, como el trigal cuando pasa la onda.
  // La oleada viaja al noreste (0.86, 0.51) con longitud de onda ~39
  // unidades y una envolvente larga que la modula; uRafaga (animar)
  // sube y baja la fuerza global con ráfagas periódicas.
  function vientoEnMaterial(mat, amplitud, pesoExpr, opciones = {}) {
    const cabeceoExpr = opciones.cabeceo || '0.0';
    const tinte = opciones.tinte || 0;
    const anterior = mat.onBeforeCompile;
    // Clave de programa propia: sin esto Three reutilizaría el shader de
    // otro material con viento y amplitud/peso equivocados.
    mat.customProgramCacheKey = () =>
      'viento-' + amplitud + '-' + pesoExpr + '-' + cabeceoExpr + '-' + tinte;
    mat.onBeforeCompile = (sh) => {
      if (anterior) anterior(sh);
      sh.uniforms.uTiempoV = uniformesViento.uTiempo;
      sh.uniforms.uRafaga = uniformesViento.uRafaga;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>',
          '#include <common>\nuniform float uTiempoV; uniform float uRafaga;\nvarying float vOndaV; varying float vPesoV;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vOndaV = 0.0; vPesoV = 0.0;
          #ifdef USE_INSTANCING
            vec2 posInstV = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            float faseV = dot(posInstV, vec2(0.138, 0.082)) - uTiempoV * 2.25;
            float ondaV = sin(faseV) * 0.68 + sin(faseV * 0.34 + 1.7) * 0.32;
            float pesoV = ${pesoExpr};
            float cabV = ${cabeceoExpr};
            float empujeV = (0.42 + 0.78 * ondaV) * uRafaga * ${amplitud};
            vec3 desplazaV = vec3(0.86, 0.0, 0.51) * (empujeV * pesoV
              + sin(faseV - 0.9) * 0.38 * uRafaga * ${amplitud} * cabV);
            desplazaV.y += (sin(uTiempoV * 2.6 + faseV * 2.0) * 0.08 * pesoV
              + sin(uTiempoV * 3.4 + faseV * 1.3 - 1.2) * 0.17 * cabV)
              * uRafaga * ${amplitud};
            // Temblor fino por instancia (hojas que vibran con la ráfaga).
            float hashV = fract(sin(dot(posInstV, vec2(12.9898, 78.233))) * 43758.5453);
            float temblorV = 0.045 * uRafaga * ${amplitud} * (pesoV + cabV);
            desplazaV.x += sin(uTiempoV * 5.3 + hashV * 39.0) * temblorV;
            desplazaV.z += cos(uTiempoV * 4.7 + hashV * 31.0) * temblorV;
            // Mundo -> local: local_i = dot(columna_i, desplaza) / |columna_i|^2
            vec3 col0V = instanceMatrix[0].xyz;
            vec3 col1V = instanceMatrix[1].xyz;
            vec3 col2V = instanceMatrix[2].xyz;
            transformed += vec3(
              dot(col0V, desplazaV) / max(dot(col0V, col0V), 1e-5),
              dot(col1V, desplazaV) / max(dot(col1V, col1V), 1e-5),
              dot(col2V, desplazaV) / max(dot(col2V, col2V), 1e-5));
            vOndaV = ondaV;
            vPesoV = clamp(pesoV + cabV * 0.6, 0.0, 1.3);
          #endif`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>',
          '#include <common>\nvarying float vOndaV; varying float vPesoV;');
      if (tinte > 0) {
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
            float luzOndaV = vOndaV * clamp(vPesoV, 0.0, 1.0) * ${tinte};
            diffuseColor.rgb *= 1.0 + luzOndaV;
            diffuseColor.rgb += vec3(0.055, 0.028, 0.0) * max(luzOndaV, 0.0);`);
      }
    };
    return mat;
  }
  // La misma oleada tiñe el suelo (franjas suaves que recorren el prado
  // aunque la hierba sea rala); posición de mundo = local + (0, 90).
  suelo.material.customProgramCacheKey = () => 'suelo-oleada';
  suelo.material.onBeforeCompile = (sh) => {
    sh.uniforms.uTiempoV = uniformesViento.uTiempo;
    sh.uniforms.uRafaga = uniformesViento.uRafaga;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSueloXZ;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSueloXZ = position.xz + vec2(0.0, 90.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>',
        '#include <common>\nuniform float uTiempoV; uniform float uRafaga; varying vec2 vSueloXZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float faseS = dot(vSueloXZ, vec2(0.138, 0.082)) - uTiempoV * 2.25;
        float ondaS = sin(faseS) * 0.68 + sin(faseS * 0.34 + 1.7) * 0.32;
        diffuseColor.rgb *= 1.0 + ondaS * 0.085 * uRafaga;
        diffuseColor.rgb += vec3(0.03, 0.015, 0.0) * max(ondaS, 0.0) * uRafaga;`);
  };

  // Geometría laminar con forma (pétalo/hoja): rejilla paramétrica que
  // se ensancha y se afina en la punta, con copa transversal, arco y
  // caída. Largo sobre +Z desde el origen, UV v=0 en la base.
  function geometriaLamina(largo, anchoMax, copa, caida, segL = 7, segA = 4) {
    const posiciones = [], uvs = [], indices = [];
    for (let i = 0; i <= segL; i++) {
      const t = i / segL;
      const perfil = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.75);
      const ancho = anchoMax * perfil;
      const yBase = Math.sin(t * Math.PI) * largo * 0.07 - t * t * caida;
      for (let j = 0; j <= segA; j++) {
        const u = (j / segA) * 2 - 1;
        posiciones.push(u * ancho,
          yBase + u * u * copa * perfil - (1 - Math.abs(u)) * 0.025,
          t * largo);
        uvs.push((u + 1) / 2, t);
      }
    }
    for (let i = 0; i < segL; i++) {
      for (let j = 0; j < segA; j++) {
        const a = i * (segA + 1) + j, b = a + segA + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  // Texturas de flor: el pétalo va en grises (lo tiñe el color de
  // instancia) con base oscura, vetas que se abren y punta luminosa.
  const texPetalo = texturaCanvas(128, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#7d7d7d');
    grad.addColorStop(0.35, '#c4c4c4');
    grad.addColorStop(1, '#ffffff');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,90,90,0.4)';
    for (let i = -5; i <= 5; i++) {
      g.lineWidth = i === 0 ? 3.4 : 1.6;
      g.beginPath(); g.moveTo(w / 2, h);
      g.quadraticCurveTo(w / 2 + i * w * 0.055, h * 0.55, w / 2 + i * w * 0.105, h * 0.06);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(3, h); g.quadraticCurveTo(2, h * 0.4, w * 0.3, 8); g.stroke();
    g.beginPath(); g.moveTo(w - 3, h); g.quadraticCurveTo(w - 2, h * 0.4, w * 0.7, 8); g.stroke();
  });
  const texCentroFlor = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5d3a12'; g.fillRect(0, 0, w, h);
    const tonosCentro = ['#8a5a1e', '#c98a2e', '#e8b84b', '#6e4514', '#a8742a'];
    for (let i = 0; i < 1500; i++) {
      const x = rand() * w, y = rand() * h, r = 2.4 + rand() * 4.2;
      g.fillStyle = tonosCentro[Math.floor(rand() * tonosCentro.length)];
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,230,160,0.65)';
      g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.32, 0, 7); g.fill();
    }
  }, 2, 1);
  const texHojaFlor = texturaCanvas(128, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#2e5d28');
    grad.addColorStop(0.6, '#478a3a');
    grad.addColorStop(1, '#6db356');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(220,245,190,0.85)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 4); g.stroke();
    g.lineWidth = 1.7; g.strokeStyle = 'rgba(200,235,175,0.5)';
    for (let i = 1; i <= 7; i++) {
      const y = h - i * h / 8;
      g.beginPath(); g.moveTo(w / 2, y);
      g.quadraticCurveTo(w * 0.78, y - 16, w - 5, y - 34); g.stroke();
      g.beginPath(); g.moveTo(w / 2, y);
      g.quadraticCurveTo(w * 0.22, y - 16, 5, y - 34); g.stroke();
    }
  });
  const texTallo = texturaCanvas(64, 128, (g, w, h) => {
    g.fillStyle = '#3d7a33'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      g.fillStyle = (x / 8) % 2 ? 'rgba(24,54,20,0.55)' : 'rgba(110,180,90,0.4)';
      g.fillRect(x, 0, 4, h);
    }
    g.fillStyle = 'rgba(24,54,20,0.5)'; g.fillRect(0, h - 7, w, 7);
  }, 2, 4);
  // Brizna de hierba: lámina afilada que se curva, con degradado
  // base oscura -> punta luminosa (la tiñe el color de instancia).
  const texHierba = texturaCanvas(32, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#5a5a5a');
    grad.addColorStop(0.55, '#a8a8a8');
    grad.addColorStop(1, '#ffffff');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(w / 2 - 2, 0, 4, h);
  });
  function geometriaBrizna() {
    const posiciones = [], uvs = [], indices = [];
    const SEG = 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const ancho = 0.11 * (1 - t * 0.88);
      const curva = t * t * 0.3;
      posiciones.push(-ancho, t, curva, ancho, t, curva);
      uvs.push(0, t, 1, t);
      if (i < SEG) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // --- Flores gigantes: tallo + centro + pétalos (instancing por parte) ---
  const N_FLORES = 230;
  const coloresPetalo = [0xff6b9d, 0xffd23f, 0xff8c42, 0xc77dff, 0xffffff, 0xff5d5d];
  // Tallo, cabeza, pétalos y hojas comparten amplitud (0.85 en mundo) y
  // fase (posición de la instancia), así la cabeza acompaña siempre a
  // la punta del tallo; el cabeceo extra crece desde la base del pétalo.
  const AMPLITUD_FLOR = '0.85';
  const talloGeo = new THREE.CylinderGeometry(0.13, 0.24, 1, 8);
  talloGeo.translate(0, 0.5, 0);
  const tallos = new THREE.InstancedMesh(talloGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({ map: texTallo, roughness: 0.95 }),
      AMPLITUD_FLOR, 'position.y * position.y', { tinte: '0.14' }), N_FLORES);
  const centroGeo = new THREE.SphereGeometry(0.58, 16, 11);
  const centros = new THREE.InstancedMesh(centroGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      map: texCentroFlor, bumpMap: texCentroFlor, bumpScale: 0.6, roughness: 0.85,
    }), AMPLITUD_FLOR, '1.0',
    { cabeceo: '(position.y + 0.58) * 0.16', tinte: '0.08' }), N_FLORES);
  const petaloGeo = geometriaLamina(2.05, 0.64, 0.3, 0.42);
  const PETALOS = 9;
  const petaloMat = vientoEnMaterial(new THREE.MeshStandardMaterial({
    map: texPetalo, roughness: 0.48, metalness: 0, envMapIntensity: 0.7,
    side: THREE.DoubleSide,
  }), AMPLITUD_FLOR, '1.0',
  { cabeceo: 'clamp(position.z / 2.05, 0.0, 1.0) * 0.55', tinte: '0.1' });
  const petalos = new THREE.InstancedMesh(petaloGeo, petaloMat, N_FLORES * PETALOS);
  // Hojas del tallo (2) + sépalos bajo la cabeza (4) en el mismo
  // instancing. La escala Y codifica la fracción de altura a la que se
  // engancha cada hoja, para que su base siga al tallo en ese punto
  // (sépalo = 1, sigue a la cabeza); de paso aplana la copa de la hoja.
  const hojaGeo = geometriaLamina(2.7, 0.54, 0.34, 0.6);
  const hojas = new THREE.InstancedMesh(hojaGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      map: texHojaFlor, roughness: 0.95, side: THREE.DoubleSide,
    }), AMPLITUD_FLOR,
    'pow(length(instanceMatrix[1].xyz), 2.0)',
    { cabeceo: 'clamp(position.z / 2.7, 0.0, 1.0) * 0.3', tinte: '0.14' }),
    N_FLORES * 6);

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
    const sueloFlor = alturaSuelo(x, z);
    // Tallo enterrado 0,4 en el suelo real de su punto.
    e.set(inclinacion, giro, inclinacion * 0.6); q.setFromEuler(e);
    m.compose(v.set(x, sueloFlor - 0.4, z), q, esc.set(1, altura, 1));
    tallos.setMatrixAt(i, m);
    // Cabeza de la flor en la punta del tallo inclinado.
    const hx = x + Math.sin(inclinacion * 0.6) * altura * 0.4;
    const hz = z - Math.sin(inclinacion) * altura * 0.4;
    const hy = sueloFlor - 0.4 + altura;
    const tam = 0.8 + rand() * 0.9;
    e.set(0.5 + rand() * 0.5, giro, 0); q.setFromEuler(e);
    m.compose(v.set(hx, hy, hz), q, esc.set(tam, tam * 0.6, tam));
    centros.setMatrixAt(i, m);
    col.setHex(coloresPetalo[Math.floor(rand() * coloresPetalo.length)]);
    const apertura = -0.18 - rand() * 0.38; // flores más abiertas o cerradas
    for (let p = 0; p < PETALOS; p++) {
      const aFlor = (p / PETALOS) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const qFlor = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, giro, 0));
      const qPet = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(apertura + (rand() - 0.5) * 0.16, aFlor, (rand() - 0.5) * 0.2, 'YXZ'));
      q.copy(qFlor).multiply(qPet);
      m.compose(v.set(hx, hy, hz), q, esc.set(tam, tam, tam));
      petalos.setMatrixAt(idxPetalo, m);
      const variacion = 0.88 + rand() * 0.24;
      petalos.setColorAt(idxPetalo, col.clone().multiplyScalar(variacion));
      idxPetalo++;
    }
    for (let h = 0; h < 2; h++) {
      const fraccion = 0.3 + h * 0.25;
      e.set(-0.42 - rand() * 0.25, giro + h * 2.4 + rand() * 0.6, 0, 'YXZ');
      q.setFromEuler(e);
      // Escala Y = fracción de enganche (ver peso del viento en hojas).
      m.compose(v.set(x, sueloFlor - 0.4 + altura * fraccion, z), q, esc.set(1.35, fraccion, 1.35));
      hojas.setMatrixAt(idxHoja++, m);
    }
    // Sépalos: hojitas verdes bajo la cabeza, siguiendo su cabeceo.
    for (let s = 0; s < 4; s++) {
      const qFlor = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, giro, 0));
      const qSep = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.85, (s / 4) * Math.PI * 2 + 0.4, 0, 'YXZ'));
      q.copy(qFlor).multiply(qSep);
      m.compose(v.set(hx, hy - 0.15 * tam, hz), q, esc.set(tam * 0.62, 1, tam * 0.62));
      hojas.setMatrixAt(idxHoja++, m);
    }
  }
  prado.add(tallos, centros, petalos, hojas);

  // --- Hierba alta como bosque (instancing, miles de briznas) ---
  const N_HIERBA = 9800;
  const briznaGeo = geometriaBrizna();
  const hierbaMat = vientoEnMaterial(
    new THREE.MeshStandardMaterial({
      map: texHierba, roughness: 0.92, envMapIntensity: 0.3, side: THREE.DoubleSide,
    }),
    '0.62', 'position.y * position.y',
    { cabeceo: 'position.y * position.y * 0.4', tinte: '0.38' });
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
    m.compose(v.set(x, alturaSuelo(x, z) - 0.3, z), q, esc.set(1.5 + rand() * 1.3, alto, 1));
    hierba.setMatrixAt(i, m);
    col.setHSL(0.29 + rand() * 0.06, 0.55, 0.3 + rand() * 0.2);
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
    const gy = alturaSuelo(gx, gz) + 1.2 + rand() * 4.2;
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
    banco.position.set(bx, alturaSuelo(bx, bz) + 1.1 + rand() * 2.0, bz);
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
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(16,24,14,0.62)');
    grad.addColorStop(0.55, 'rgba(16,24,14,0.34)');
    grad.addColorStop(1, 'rgba(16,24,14,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  // Sombra proyectada + oclusión de contacto. El sol está bajo al
  // suroeste, así que la sombra se alarga hacia el noreste (0.57, 0.83)
  // en proporción a la altura (estilizado: no los 5x reales) y la
  // oclusión queda pegada a la base, más pequeña y oscura.
  const sombrasFalsas = [];
  function sombraFalsa(x, z, rx, rz, altura = 0) {
    sombrasFalsas.push([x, z, rx, rz, altura]);
  }
  function construirSombras() {
    const geo = new THREE.CircleGeometry(1, 24);
    geo.rotateX(-Math.PI / 2);
    const proyectadas = new THREE.InstancedMesh(geo,
      new THREE.MeshBasicMaterial({
        map: texSombra, transparent: true, depthWrite: false, opacity: 0.85,
      }), sombrasFalsas.length);
    const contacto = new THREE.InstancedMesh(geo,
      new THREE.MeshBasicMaterial({
        map: texSombra, transparent: true, depthWrite: false, opacity: 0.6,
      }), sombrasFalsas.length);
    const giroSombra = -Math.atan2(0.83, 0.57); // eje X local -> noreste
    sombrasFalsas.forEach(([x, z, rx, rz, altura], i) => {
      const largo = Math.min(altura * 0.55, 30);
      e.set(0, giroSombra, 0); q.setFromEuler(e);
      const sx = x + 0.57 * largo * 0.62, sz = z + 0.83 * largo * 0.62;
      m.compose(v.set(sx, alturaSuelo(sx, sz) + 0.1, sz), q,
        esc.set(rx + largo * 0.72, 1, rz));
      proyectadas.setMatrixAt(i, m);
      m.compose(v.set(x, alturaSuelo(x, z) + 0.14, z), q.identity(), esc.set(rx * 0.66, 1, rz * 0.66));
      contacto.setMatrixAt(i, m);
    });
    proyectadas.renderOrder = 1;
    contacto.renderOrder = 1;
    prado.add(proyectadas, contacto);
  }

  // Texturas procedurales de materiales de construcción.
  const texMadera = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#8a6238'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 36) {
      g.fillStyle = ['#966c3e', '#7d5830', '#a17445', '#8f6a42'][Math.floor(rand() * 4)];
      g.fillRect(x, 0, 34, h);
      g.fillStyle = 'rgba(255,225,180,0.16)'; g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(40,24,10,0.85)'; g.fillRect(x + 34, 0, 2, h);
      // Veta, grietas y algún nudo.
      for (let v = 0; v < 9; v++) {
        g.strokeStyle = rand() < 0.75 ? 'rgba(60,38,16,0.35)' : 'rgba(35,20,8,0.65)';
        g.lineWidth = rand() < 0.2 ? 2 : 1;
        g.beginPath();
        const vx = x + 4 + rand() * 28;
        g.moveTo(vx, 0); g.bezierCurveTo(vx + 3, h * 0.3, vx - 3, h * 0.6, vx, h);
        g.stroke();
      }
      if (rand() < 0.75) {
        const nx = x + 8 + rand() * 18, ny = rand() * h;
        for (let r = 6; r > 1; r -= 1.8) {
          g.strokeStyle = 'rgba(52,32,14,0.7)'; g.lineWidth = 1.4;
          g.beginPath(); g.ellipse(nx, ny, r * 0.75, r, 0, 0, 7); g.stroke();
        }
        g.fillStyle = '#3a2410';
        g.beginPath(); g.ellipse(nx, ny, 2, 2.8, 0, 0, 7); g.fill();
      }
      // Clavos arriba y abajo de cada tablón.
      g.fillStyle = 'rgba(30,28,26,0.9)';
      [14, h - 14].forEach((y) => {
        g.beginPath(); g.arc(x + 17, y, 2.4, 0, 7); g.fill();
      });
      // Desgaste grisáceo por el sol.
      g.fillStyle = 'rgba(168,158,142,0.13)';
      g.fillRect(x + rand() * 20, 0, 5 + rand() * 9, h);
    }
    // Musgo y humedad en la base (oclusión de contacto pintada).
    const gradBase = g.createLinearGradient(0, h * 0.72, 0, h);
    gradBase.addColorStop(0, 'rgba(40,60,28,0)');
    gradBase.addColorStop(1, 'rgba(34,54,24,0.55)');
    g.fillStyle = gradBase; g.fillRect(0, h * 0.72, w, h * 0.28);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(84,130,58,0.5)';
      g.beginPath(); g.arc(rand() * w, h - rand() * h * 0.16, 1 + rand() * 3, 0, 7); g.fill();
    }
  }, 2, 1);
  const texTejas = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#7e3c28'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = -20; x < w; x += 40) {
        const ox = x + ((y / 32) % 2) * 20;
        g.fillStyle = ['#b3563a', '#a34e34', '#c05f3e', '#8f4430', '#bb6a44'][Math.floor(rand() * 5)];
        g.beginPath(); g.roundRect(ox + 2, y + 2, 36, 34, 9); g.fill();
        // Brillo en el lomo y sombra bajo el borde de cada teja.
        g.fillStyle = 'rgba(255,200,160,0.28)'; g.fillRect(ox + 6, y + 4, 5, 28);
        g.fillStyle = 'rgba(60,20,10,0.5)'; g.fillRect(ox + 2, y + 30, 36, 5);
        g.fillStyle = 'rgba(60,20,10,0.35)'; g.fillRect(ox + 33, y + 3, 4, 29);
        // Moteado, alguna grieta y musgo ocasional.
        for (let i = 0; i < 14; i++) {
          g.fillStyle = rand() < 0.5 ? 'rgba(70,28,16,0.35)' : 'rgba(235,170,130,0.3)';
          g.fillRect(ox + 4 + rand() * 31, y + 4 + rand() * 27, 2, 2);
        }
        if (rand() < 0.14) {
          g.strokeStyle = 'rgba(50,18,10,0.7)'; g.lineWidth = 1.3;
          g.beginPath();
          const gx = ox + 8 + rand() * 22;
          g.moveTo(gx, y + 3); g.lineTo(gx + 5, y + 16); g.lineTo(gx - 2, y + 30);
          g.stroke();
        }
        if (rand() < 0.2) {
          g.fillStyle = 'rgba(86,124,56,0.5)';
          g.beginPath();
          g.ellipse(ox + 8 + rand() * 22, y + 24 + rand() * 7, 6 + rand() * 6, 3.4, 0, 0, 7);
          g.fill();
        }
      }
    }
  }, 3, 2);
  const texPiedra = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#57534a'; g.fillRect(0, 0, w, h); // mortero oscuro
    for (let fila = 0; fila < 6; fila++) {
      let x = -rand() * 30;
      const y = fila * (h / 6);
      while (x < w) {
        const anchoP = 42 + rand() * 44, altoP = h / 6 - 6;
        g.fillStyle = ['#7d786c', '#6b675c', '#8a8578', '#757a68', '#918a7a'][Math.floor(rand() * 5)];
        g.beginPath(); g.roundRect(x + 3, y + 3, anchoP - 6, altoP, 11); g.fill();
        g.fillStyle = 'rgba(255,248,230,0.2)';
        g.beginPath(); g.roundRect(x + 7, y + 5, anchoP - 14, 7, 4); g.fill();
        g.fillStyle = 'rgba(30,28,22,0.3)';
        g.beginPath(); g.roundRect(x + 7, y + altoP - 4, anchoP - 14, 6, 3); g.fill();
        for (let i = 0; i < 26; i++) {
          g.fillStyle = rand() < 0.5 ? 'rgba(40,38,32,0.3)' : 'rgba(240,235,220,0.25)';
          g.fillRect(x + 6 + rand() * (anchoP - 12), y + 6 + rand() * (altoP - 10), 2, 2);
        }
        x += anchoP;
      }
    }
    // Musgo entre piedras y en la base.
    for (let i = 0; i < 200; i++) {
      g.fillStyle = 'rgba(84,124,58,0.45)';
      g.beginPath();
      g.arc(rand() * w, h - Math.pow(rand(), 2) * h * 0.5, 1.5 + rand() * 4, 0, 7);
      g.fill();
    }
    const gradBase = g.createLinearGradient(0, h * 0.78, 0, h);
    gradBase.addColorStop(0, 'rgba(28,36,20,0)');
    gradBase.addColorStop(1, 'rgba(28,36,20,0.5)');
    g.fillStyle = gradBase; g.fillRect(0, h * 0.78, w, h * 0.22);
  }, 2, 1);
  const texPared = texturaCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#e8d9b8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(200,175,130,0.35)' : 'rgba(245,235,205,0.4)';
      g.fillRect(rand() * w, rand() * h, 3 + rand() * 9, 2 + rand() * 5);
    }
    // Desconchones y grietas finas del revoco.
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(178,150,110,0.5)';
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 8 + rand() * 20, 5 + rand() * 12, rand() * 3, 0, 7);
      g.fill();
    }
    g.strokeStyle = 'rgba(140,115,80,0.55)'; g.lineWidth = 1.1;
    for (let i = 0; i < 9; i++) {
      let x = rand() * w, y = rand() * h * 0.5;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += (rand() - 0.5) * 16; y += 12 + rand() * 18; g.lineTo(x, y); }
      g.stroke();
    }
    // Chorretones de lluvia bajo la viga superior.
    for (let i = 0; i < 16; i++) {
      const x = rand() * w;
      const grad = g.createLinearGradient(0, 12, 0, 12 + 40 + rand() * 70);
      grad.addColorStop(0, 'rgba(150,125,88,0.4)');
      grad.addColorStop(1, 'rgba(150,125,88,0)');
      g.fillStyle = grad; g.fillRect(x, 12, 3 + rand() * 5, 110);
    }
    // Entramado de madera con veta y clavijas.
    const viga = (x, y, vw, vh) => {
      g.fillStyle = '#6e4a26'; g.fillRect(x, y, vw, vh);
      g.fillStyle = 'rgba(255,220,175,0.18)';
      if (vw > vh) g.fillRect(x, y, vw, 2.5); else g.fillRect(x, y, 2.5, vh);
      g.strokeStyle = 'rgba(40,24,10,0.5)'; g.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        if (vw > vh) { const yy = y + 3 + rand() * (vh - 6); g.moveTo(x, yy); g.lineTo(x + vw, yy + (rand() - 0.5) * 3); }
        else { const xx = x + 3 + rand() * (vw - 6); g.moveTo(xx, y); g.lineTo(xx + (rand() - 0.5) * 3, y + vh); }
        g.stroke();
      }
    };
    viga(0, 0, w, 13); viga(0, h - 13, w, 13);
    viga(0, 0, 13, h); viga(w - 13, 0, 13, h);
    viga(w / 2 - 6, 0, 12, h);
    g.fillStyle = '#4a3016';
    [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6], [w / 2, 6], [w / 2, h - 6]]
      .forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
    // Humedad en la base.
    const gradBase = g.createLinearGradient(0, h * 0.8, 0, h);
    gradBase.addColorStop(0, 'rgba(90,80,50,0)');
    gradBase.addColorStop(1, 'rgba(70,66,40,0.45)');
    g.fillStyle = gradBase; g.fillRect(0, h * 0.8, w, h * 0.2);
  }, 2, 1);
  const texCorteza = texturaCanvas(128, 256, (g, w, h) => {
    g.fillStyle = '#4a3319'; g.fillRect(0, 0, w, h);
    // Placas alargadas de corteza con fisuras profundas entre ellas.
    for (let x = -8; x < w; x += 15) {
      const anchoP = 11 + rand() * 7;
      g.fillStyle = ['#6b4c2a', '#7a5834', '#5d4226', '#86643c'][Math.floor(rand() * 4)];
      g.beginPath(); g.roundRect(x + 1.5, -6, anchoP, h + 12, 6); g.fill();
      g.fillStyle = 'rgba(255,222,175,0.2)'; g.fillRect(x + 3, 0, 2.4, h);
      g.fillStyle = 'rgba(20,12,5,0.75)'; g.fillRect(x + anchoP - 1, 0, 3.4, h);
      for (let i = 0; i < 16; i++) {
        g.strokeStyle = rand() < 0.6 ? 'rgba(38,24,12,0.55)' : 'rgba(150,112,66,0.5)';
        g.lineWidth = 1.2 + rand() * 1.6;
        const vx = x + 3 + rand() * (anchoP - 4);
        const vy = rand() * h;
        g.beginPath(); g.moveTo(vx, vy);
        g.lineTo(vx + (rand() - 0.5) * 4, vy + 18 + rand() * 42);
        g.stroke();
      }
    }
    // Musgo en la cara norte y la base.
    for (let i = 0; i < 170; i++) {
      g.fillStyle = 'rgba(84,130,58,0.42)';
      g.beginPath();
      g.arc(rand() * w, h - Math.pow(rand(), 1.6) * h, 1.5 + rand() * 4.5, 0, 7);
      g.fill();
    }
  }, 2, 3);
  const matMadera = new THREE.MeshStandardMaterial({
    map: texMadera, bumpMap: texMadera, bumpScale: 0.5, roughness: 0.95,
  });
  const matTejas = new THREE.MeshStandardMaterial({
    map: texTejas, bumpMap: texTejas, bumpScale: 0.8, roughness: 0.9,
  });
  const matPiedra = new THREE.MeshStandardMaterial({
    map: texPiedra, bumpMap: texPiedra, bumpScale: 1.1, roughness: 1,
  });
  const matPared = new THREE.MeshStandardMaterial({
    map: texPared, bumpMap: texPared, bumpScale: 0.35, roughness: 0.95,
  });
  const matCorteza = new THREE.MeshStandardMaterial({
    map: texCorteza, bumpMap: texCorteza, bumpScale: 1.4, roughness: 1,
  });
  const texVentana = texturaCanvas(128, 160, (g, w, h) => {
    // Interior cálido encendido con cortinas a los lados.
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe9b0'); grad.addColorStop(1, '#ff8f30');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const foco = g.createRadialGradient(w * 0.62, h * 0.42, 4, w * 0.62, h * 0.42, 52);
    foco.addColorStop(0, 'rgba(255,252,230,0.95)');
    foco.addColorStop(1, 'rgba(255,252,230,0)');
    g.fillStyle = foco; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(196,84,74,0.88)';
    [0, w].forEach((borde) => {
      g.beginPath();
      g.moveTo(borde, 0);
      g.quadraticCurveTo(borde + (borde === 0 ? 30 : -30), h * 0.3,
        borde + (borde === 0 ? 20 : -20), h * 0.72);
      g.quadraticCurveTo(borde + (borde === 0 ? 12 : -12), h, borde, h);
      g.closePath(); g.fill();
    });
    // Reflejo diagonal del cielo del atardecer sobre el cristal.
    g.save();
    g.translate(w / 2, h / 2); g.rotate(-0.6);
    const reflejo = g.createLinearGradient(-w, 0, w, 0);
    reflejo.addColorStop(0.32, 'rgba(255,255,255,0)');
    reflejo.addColorStop(0.46, 'rgba(255,240,225,0.5)');
    reflejo.addColorStop(0.58, 'rgba(190,205,255,0.28)');
    reflejo.addColorStop(0.72, 'rgba(255,255,255,0)');
    g.fillStyle = reflejo; g.fillRect(-w, -h, w * 2, h * 2);
    g.restore();
    // Cuarterones y marco.
    g.fillStyle = 'rgba(90,55,25,0.95)';
    g.fillRect(w / 2 - 4, 0, 8, h);
    g.fillRect(0, h / 2 - 4, w, 8);
    g.fillRect(0, h * 0.25 - 2.5, w, 5);
    g.fillRect(0, h * 0.75 - 2.5, w, 5);
    g.strokeStyle = 'rgba(90,55,25,0.95)'; g.lineWidth = 11;
    g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,225,185,0.35)'; g.lineWidth = 2;
    g.strokeRect(7, 7, w - 14, h - 14);
  });
  const matVentana = new THREE.MeshStandardMaterial({
    map: texVentana, emissive: 0xffffff, emissiveMap: texVentana,
    emissiveIntensity: 0.72, roughness: 0.16, metalness: 0.12, envMapIntensity: 1.7,
  });

  const matTerracotaCasa = new THREE.MeshStandardMaterial({
    color: 0xb45a38, roughness: 0.9,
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
  casa.position.set(24, alturaSuelo(24, 34) - 0.5, 34);
  casa.rotation.y = -0.1;
  caja(casa, matPiedra, 35, 2.4, 27, 0, 1.2, 0); // cimiento
  caja(casa, matPared, 34, 15, 26, 0, 9.9, 0); // muros (hasta y=17,4)
  tejado(casa, 38, 12, 30, 17.4, matTejas, matPared);
  caja(casa, matMadera, 1.7, 1, 31, 0, 29.6, 0); // cumbrera
  [-19, 19].forEach((x) => caja(casa, matMadera, 0.7, 1.6, 30.5, x, 17.1, 0)); // aleros
  caja(casa, matPiedra, 4.2, 13, 4.2, -9, 24, -6); // chimenea
  caja(casa, matPiedra, 5.2, 1.2, 5.2, -9, 30.8, -6);
  const sombrerete = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 2.2, 12), matTerracotaCasa);
  sombrerete.position.set(-9, 32.4, -6); casa.add(sombrerete);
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
  sombraFalsa(24, 34, 30, 24, 29);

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
  const chimeneaPos = new THREE.Vector3(24 - 9, 31.0, 34 - 6);

  // --- El cobertizo (hito de la recta oeste: se pasa sobre su borde) ---
  const cobertizo = new THREE.Group();
  cobertizo.position.set(-160, alturaSuelo(-160, -145) - 0.45, -145);
  cobertizo.rotation.y = 0.5;
  caja(cobertizo, matMadera, 26, 10, 19, 0, 5, 0);
  tejado(cobertizo, 29, 5.5, 22, 10, matTejas, matMadera);
  caja(cobertizo, matMadera, 1.5, 0.9, 23, 0, 15.7, 0); // cumbrera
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
  sombraFalsa(-160, -145, 24, 19, 16);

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
  // Racimo de hojas para las tarjetas de la copa: decenas de hojas con
  // vena sobre fondo transparente, luz cálida arriba-izquierda (lado
  // del sol) y sombra abajo-derecha; alphaTest recorta la silueta.
  const texHojasArbol = texturaCanvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(74,52,28,0.85)'; g.lineWidth = 4;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rand() * 0.5;
      g.beginPath(); g.moveTo(w / 2, h / 2);
      g.quadraticCurveTo(w / 2 + Math.cos(a) * 55, h / 2 + Math.sin(a) * 55,
        w / 2 + Math.cos(a) * 112, h / 2 + Math.sin(a) * 112);
      g.stroke();
    }
    const verdesHoja = ['#2e5d28', '#3d7a33', '#4c9440', '#5cab4a', '#7cc464', '#a8c256'];
    for (let i = 0; i < 130; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.55) * 104;
      const x = w / 2 + Math.cos(ang) * dist;
      const y = h / 2 + Math.sin(ang) * dist;
      const largoHoja = 24 + rand() * 26;
      const giroHoja = rand() * Math.PI * 2;
      // Lado del sol (arriba-izquierda en la tarjeta): hojas claras.
      const luz = THREE.MathUtils.clamp(0.5 - (x - w / 2) / w - (y - h / 2) / h, 0, 1);
      const indice = Math.min(verdesHoja.length - 1,
        Math.floor(luz * 3.4 + rand() * 2.6));
      g.save();
      g.translate(x, y); g.rotate(giroHoja);
      g.fillStyle = verdesHoja[indice];
      g.beginPath();
      g.moveTo(0, -largoHoja / 2);
      g.quadraticCurveTo(largoHoja * 0.34, -largoHoja * 0.1, 0, largoHoja / 2);
      g.quadraticCurveTo(-largoHoja * 0.34, -largoHoja * 0.1, 0, -largoHoja / 2);
      g.fill();
      g.strokeStyle = 'rgba(225,248,195,0.55)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(0, -largoHoja / 2 + 2); g.lineTo(0, largoHoja / 2 - 2); g.stroke();
      g.restore();
    }
  });
  texHojasArbol.wrapS = texHojasArbol.wrapT = THREE.ClampToEdgeWrapping;
  // Tronco con ensanchamiento en la base, leve curva y costillas.
  const troncoGeo = new THREE.CylinderGeometry(0.5, 1.05, 1, 11, 5);
  troncoGeo.translate(0, 0.5, 0);
  {
    const p = troncoGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const ang = Math.atan2(p.getZ(i), p.getX(i));
      const ensanche = 1 + Math.pow(Math.max(0, 0.16 - y) / 0.16, 2) * 0.85
        + Math.sin(ang * 5 + y * 3) * 0.05;
      p.setX(i, p.getX(i) * ensanche + Math.sin(y * 2.6) * 0.07);
      p.setZ(i, p.getZ(i) * ensanche);
    }
    troncoGeo.computeVertexNormals();
  }
  const troncos = new THREE.InstancedMesh(troncoGeo, matCorteza, arboles.length);
  const RAICES = 5;
  const raizGeo = new THREE.CylinderGeometry(0.1, 0.42, 1, 7);
  raizGeo.translate(0, 0.5, 0);
  const raices = new THREE.InstancedMesh(raizGeo, matCorteza, arboles.length * RAICES);
  // Ramas principales (5) que se bifurcan en secundarias (2 cada una).
  const RAMAS_P = 5, RAMAS_S = 2, BOLAS = 3;
  const ramaGeo = new THREE.CylinderGeometry(0.13, 0.4, 1, 7);
  ramaGeo.translate(0, 0.5, 0);
  const ramas = new THREE.InstancedMesh(ramaGeo, matCorteza,
    arboles.length * RAMAS_P * (1 + RAMAS_S));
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
  // Núcleo interior oscuro y reducido: da profundidad y tapa el hueco
  // entre tarjetas; la superficie de la copa son las hojas instanciadas.
  const copas = new THREE.InstancedMesh(copaGeo,
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      roughness: 1, flatShading: true, envMapIntensity: 0.2,
    }), '0.22', '(position.y + 1.0) * 0.5', { tinte: '0.1' }),
    arboles.length * BOLAS);
  const tarjetasHojas = []; // se mezclan antes de instanciar (setCalidad)
  let idxRama = 0, idxCopa = 0, idxRaiz = 0;
  arboles.forEach(([x, z, altura, radioCopa], indiceArbol) => {
    const grosor = 2.6 + altura * 0.045;
    const sueloArbol = alturaSuelo(x, z);
    e.set((rand() - 0.5) * 0.06, rand() * Math.PI, (rand() - 0.5) * 0.06);
    q.setFromEuler(e);
    m.compose(v.set(x, sueloArbol - 0.7, z), q, esc.set(grosor, altura * 0.62, grosor));
    troncos.setMatrixAt(indiceArbol, m);
    // Raíces que asoman y se hunden en el suelo.
    for (let r2 = 0; r2 < RAICES; r2++) {
      const angR = (r2 / RAICES) * Math.PI * 2 + rand() * 0.7;
      const dirRaiz = new THREE.Vector3(Math.cos(angR), -0.38, Math.sin(angR)).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirRaiz);
      m.compose(v.set(x + Math.cos(angR) * grosor * 0.55, sueloArbol + grosor * 0.7,
        z + Math.sin(angR) * grosor * 0.55), q,
        esc.set(grosor * 0.62, grosor * (2 + rand() * 1.1), grosor * 0.62));
      raices.setMatrixAt(idxRaiz++, m);
    }
    // Ramas principales desde el tronco y secundarias que se bifurcan.
    for (let r2 = 0; r2 < RAMAS_P; r2++) {
      const angR = (r2 / RAMAS_P) * Math.PI * 2 + rand() * 0.9;
      const inclinacion = 0.55 + rand() * 0.4; // desde la vertical
      const dir = new THREE.Vector3(
        Math.sin(inclinacion) * Math.cos(angR), Math.cos(inclinacion),
        Math.sin(inclinacion) * Math.sin(angR));
      const base = new THREE.Vector3(x, sueloArbol + altura * (0.44 + rand() * 0.14), z);
      const largoRama = altura * (0.3 + rand() * 0.1);
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      m.compose(base, q, esc.set(grosor * 0.5, largoRama, grosor * 0.5));
      ramas.setMatrixAt(idxRama++, m);
      for (let s = 0; s < RAMAS_S; s++) {
        const angS = angR + (s === 0 ? -1 : 1) * (0.4 + rand() * 0.35);
        const incS = inclinacion + 0.28 + rand() * 0.3;
        const dirS = new THREE.Vector3(
          Math.sin(incS) * Math.cos(angS), Math.cos(incS),
          Math.sin(incS) * Math.sin(angS));
        const baseS = base.clone().addScaledVector(dir, largoRama * (0.55 + rand() * 0.3));
        q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirS);
        m.compose(baseS, q, esc.set(grosor * 0.26, largoRama * (0.5 + rand() * 0.25),
          grosor * 0.26));
        ramas.setMatrixAt(idxRama++, m);
      }
    }
    // Núcleo oscuro reducido.
    for (let b = 0; b < BOLAS; b++) {
      const esCentro = b === 0;
      const angB = rand() * Math.PI * 2;
      const distB = esCentro ? 0 : radioCopa * 0.34;
      const bx = x + Math.cos(angB) * distB;
      const bz = z + Math.sin(angB) * distB;
      const by = sueloArbol + altura * (esCentro ? 0.82 : 0.72 + rand() * 0.16);
      const tamB = radioCopa * (esCentro ? 0.56 : 0.4);
      e.set(rand() * 3, rand() * 3, rand() * 3); q.setFromEuler(e);
      m.compose(v.set(bx, by, bz), q, esc.set(tamB, tamB * 0.8, tamB));
      copas.setMatrixAt(idxCopa, m);
      col.setHSL(0.27 + rand() * 0.05, 0.5, 0.11 + rand() * 0.07);
      copas.setColorAt(idxCopa, col);
      idxCopa++;
    }
    // Tarjetas de hojas en la cáscara de la copa; más densidad cerca del
    // recorrido, donde la abeja las ve de cerca.
    const distRuta = distAlCamino(x, z);
    const nTarjetas = Math.round((distRuta < 55 ? 250
      : distRuta < 115 ? 175 : distRuta < 195 ? 118 : 78) * radioCopa / 16);
    for (let t2 = 0; t2 < nTarjetas; t2++) {
      const u = rand() * 2 - 1;
      const angT = rand() * Math.PI * 2;
      const rHoriz = Math.sqrt(Math.max(0, 1 - u * u));
      const capa = 0.42 + 0.58 * Math.pow(rand(), 0.6);
      const tx = x + Math.cos(angT) * rHoriz * radioCopa * capa;
      const tz = z + Math.sin(angT) * rHoriz * radioCopa * capa;
      const ty = sueloArbol + Math.max(altura * 0.5,
        altura * 0.8 + u * radioCopa * 0.64 * capa);
      const tamT = radioCopa * (0.34 + rand() * 0.24);
      // Tinte: variación por tarjeta y lado del sol más cálido/claro.
      const ladoSol = THREE.MathUtils.clamp(
        0.5 - (tx - x) / (radioCopa * 2.4) - (tz - z) / (radioCopa * 2.4), 0, 1);
      col.setHSL(0.23 + rand() * 0.08 - ladoSol * 0.03, 0.38,
        0.66 + rand() * 0.3 + ladoSol * 0.12);
      tarjetasHojas.push({
        pos: [tx, ty, tz], tam: tamT,
        giro: [rand() * Math.PI, rand() * Math.PI, rand() * Math.PI],
        color: col.clone(),
      });
    }
    sombraFalsa(x, z, radioCopa * 1.2, radioCopa * 1.2, altura);
  });
  // Orden mezclado: setCalidad recorta tarjetas con .count y el recorte
  // se reparte uniformemente por todas las copas.
  for (let i = tarjetasHojas.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [tarjetasHojas[i], tarjetasHojas[j]] = [tarjetasHojas[j], tarjetasHojas[i]];
  }
  const totalHojasArbol = tarjetasHojas.length;
  const hojasArbol = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      map: texHojasArbol, alphaTest: 0.42, side: THREE.DoubleSide,
      roughness: 0.95, envMapIntensity: 0.35,
    }), '0.38', '1.0',
    { cabeceo: '(position.y + 0.5) * 0.35', tinte: '0.2' }),
    totalHojasArbol);
  tarjetasHojas.forEach((tarjeta, i) => {
    e.set(tarjeta.giro[0], tarjeta.giro[1], tarjeta.giro[2]); q.setFromEuler(e);
    m.compose(v.set(tarjeta.pos[0], tarjeta.pos[1], tarjeta.pos[2]), q,
      esc.set(tarjeta.tam, tarjeta.tam * 0.88, 1));
    hojasArbol.setMatrixAt(i, m);
    hojasArbol.setColorAt(i, tarjeta.color);
  });
  prado.add(troncos, raices, ramas, copas, hojasArbol);

  // Manzanas en el árbol junto a la casa (guiño de escala).
  const N_MANZANAS = 46;
  const manzanas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 10, 8),
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      color: 0xd63a2e, roughness: 0.32, envMapIntensity: 0.9,
    }), '0.34', '1.0', { cabeceo: '0.15' }), N_MANZANAS);
  for (let i = 0; i < N_MANZANAS; i++) {
    const angM = rand() * Math.PI * 2, distM = 6 + rand() * 9;
    m.compose(v.set(8 + Math.cos(angM) * distM, alturaSuelo(8, 18) + 26 + rand() * 13, 18 + Math.sin(angM) * distM),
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
      const ax = p.x + nx * ancho / 2, az = p.z + nz * ancho / 2;
      const bx2 = p.x - nx * ancho / 2, bz2 = p.z - nz * ancho / 2;
      posiciones.push(ax, alturaSuelo(ax, az) + 0.09, az,
        bx2, alturaSuelo(bx2, bz2) + 0.09, bz2);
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
    const sueloMedio = (alturaSuelo(x1, z1) + alturaSuelo(x2, z2)) / 2;
    [5.6, 3.2].forEach((y) => {
      const rail = caja(prado, matMadera, largo, 0.55, 0.4,
        (x1 + x2) / 2, sueloMedio + y, (z1 + z2) / 2, -Math.atan2(z2 - z1, x2 - x1));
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
    m.compose(v.set(x, alturaSuelo(x, z) + 3.1, z), q, esc.set(1, 1, 1));
    postes.setMatrixAt(i, m);
  });
  prado.add(postes);
  caja(prado, matMadera, 1.6, 9.5, 1.6, 80, alturaSuelo(80, 25.5) + 4.3, 25.5);
  caja(prado, matMadera, 1.6, 9.5, 1.6, 80, alturaSuelo(80, 36.5) + 4.3, 36.5);

  // Macetas junto a la puerta y regadera gigante en el jardín.
  const matTerracota = new THREE.MeshStandardMaterial({ color: 0xb45a38, roughness: 0.9 });
  [[45, 27], [45, 41], [47, 34]].forEach(([x, z]) => {
    const maceta = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.6, 3.4, 14), matTerracota);
    maceta.position.set(x, alturaSuelo(x, z) + 1.45, z);
    prado.add(maceta);
    const planta = new THREE.Mesh(new THREE.IcosahedronGeometry(2.3, 1),
      new THREE.MeshStandardMaterial({ color: 0x3f8a36, roughness: 1, flatShading: true }));
    planta.position.set(x, alturaSuelo(x, z) + 4.35, z);
    planta.scale.y = 0.75;
    prado.add(planta);
    sombraFalsa(x, z, 3.4, 3.4, 5);
  });
  const regadera = new THREE.Group();
  regadera.position.set(46, alturaSuelo(46, 52) - 0.15, 52);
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
  sombraFalsa(46, 52, 8, 6, 7);

  // --- Charco con reflejo del cielo y nenúfares ---
  const charco = new THREE.Mesh(new THREE.CircleGeometry(10, 36),
    new THREE.MeshPhysicalMaterial({
      color: 0x7fb6c9, roughness: 0.05, metalness: 0, clearcoat: 1,
      envMapIntensity: 2.4, transparent: true, opacity: 0.92,
    }));
  charco.rotation.x = -Math.PI / 2;
  charco.position.set(-16, alturaSuelo(-16, -58) + 0.09, -58);
  charco.scale.set(1.25, 0.85, 1);
  prado.add(charco);
  const nenufares = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14),
    new THREE.MeshStandardMaterial({ color: 0x3d7a33, roughness: 0.8, side: THREE.DoubleSide }), 7);
  for (let i = 0; i < 7; i++) {
    e.set(-Math.PI / 2, 0, rand() * 3); q.setFromEuler(e);
    m.compose(v.set(-16 + (rand() - 0.5) * 15, alturaSuelo(-16, -58) + 0.16, -58 + (rand() - 0.5) * 10),
      q, esc.setScalar(1.1 + rand() * 0.9));
    nenufares.setMatrixAt(i, m);
  }
  prado.add(nenufares);
  const florCharco = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1),
    new THREE.MeshStandardMaterial({ color: 0xff9ec4, roughness: 0.6, flatShading: true }));
  florCharco.position.set(-13, alturaSuelo(-13, -55) + 0.7, -55);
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
    m.compose(v.set(x, alturaSuelo(x, z) + tam * 0.2, z), q, esc.set(tam, tam * (0.55 + rand() * 0.3), tam * (0.8 + rand() * 0.4)));
    piedras.setMatrixAt(i, m);
    // Gris con musgo: mezcla de gris y verde según azar.
    col.setHSL(0.22 + rand() * 0.08, rand() * 0.32, 0.3 + rand() * 0.22);
    piedras.setColorAt(i, col);
    if (grande) sombraFalsa(x, z, tam * 1.7, tam * 1.7, tam * 1.6);
  }
  prado.add(piedras);

  const N_TREBOLES = 1100;
  const treboles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 8, 6),
    vientoEnMaterial(new THREE.MeshStandardMaterial({ roughness: 1 }),
      '0.09', '1.0', { tinte: '0.16' }), N_TREBOLES);
  for (let i = 0; i < N_TREBOLES; i++) {
    const [x, z] = rand() < 0.8
      ? puntoCercaRuta(rand, 2, 48)
      : [-320 + rand() * 640, -320 + rand() * 840];
    m.compose(v.set(x, alturaSuelo(x, z) + 0.22, z), q.identity(),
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
    const hx2 = ax + Math.cos(ang) * radio, hz2 = az + Math.sin(ang) * radio;
    m.compose(v.set(hx2, alturaSuelo(hx2, hz2) + 0.08 + rand() * 0.1, hz2),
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
  // Pintura roja con arañazos, polvo y barro en la parte baja.
  const texRojoTractor = texturaCanvas(256, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c93a30');
    grad.addColorStop(0.75, '#b02c24');
    grad.addColorStop(1, '#7e4a2e');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(240,225,205,0.5)';
    for (let i = 0; i < 26; i++) {
      g.lineWidth = 0.8 + rand() * 1.2;
      const x = rand() * w, y = rand() * h * 0.8;
      g.beginPath(); g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 60, y + (rand() - 0.5) * 14); g.stroke();
    }
    for (let i = 0; i < 420; i++) {
      g.fillStyle = rand() < 0.6 ? 'rgba(110,78,44,0.55)' : 'rgba(70,48,28,0.6)';
      g.beginPath();
      g.arc(rand() * w, h - Math.pow(rand(), 2.2) * h * 0.45, 1 + rand() * 3.4, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(255,230,210,0.14)'; g.fillRect(0, 0, w, 16);
  });
  const matRojoTractor = new THREE.MeshStandardMaterial({
    map: texRojoTractor, roughness: 0.42, metalness: 0.22, envMapIntensity: 0.9,
  });
  // Dibujo de neumático agrícola: tacos en chevrón con polvo.
  const texNeumatico = texturaCanvas(256, 128, (g, w, h) => {
    g.fillStyle = '#211e1b'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = '#35302b';
      g.save(); g.translate(x + 16, h * 0.27); g.rotate(0.62);
      g.fillRect(-7, -34, 15, 68); g.restore();
      g.save(); g.translate(x + 16, h * 0.73); g.rotate(-0.62);
      g.fillRect(-7, -34, 15, 68); g.restore();
      g.fillStyle = 'rgba(255,240,220,0.14)';
      g.fillRect(x + 2, 4, 3, h - 8);
    }
    for (let i = 0; i < 500; i++) {
      g.fillStyle = 'rgba(150,120,84,0.35)';
      g.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }, 6, 1);
  const matNeumatico = new THREE.MeshStandardMaterial({
    map: texNeumatico, bumpMap: texNeumatico, bumpScale: 0.9, roughness: 0.97,
  });
  const matCristal = new THREE.MeshPhysicalMaterial({
    color: 0xffd9b8, roughness: 0.06, metalness: 0, clearcoat: 1,
    envMapIntensity: 2.2, transparent: true, opacity: 0.62,
  });

  // --- Casa de piedra (segunda casa, al noreste) ---
  const casaPiedra = new THREE.Group();
  casaPiedra.position.set(HITOS[2].x, alturaSuelo(HITOS[2].x, HITOS[2].z) - 0.5, HITOS[2].z);
  casaPiedra.rotation.y = 0.35;
  caja(casaPiedra, matPiedra, 38, 18, 30, 0, 9, 0);
  tejado(casaPiedra, 42, 13, 34, 18, matTejasOscuras, matPiedra);
  caja(casaPiedra, matMadera, 1.8, 1.1, 35, 0, 31.2, 0); // cumbrera
  [-21, 21].forEach((x) => caja(casaPiedra, matMadera, 0.7, 1.7, 34.5, x, 17.7, 0));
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
  sombraFalsa(HITOS[2].x, HITOS[2].z, 32, 26, 31);

  // Tendedero con ropa que ondea al viento, junto a la casa de piedra.
  const tendedero = new THREE.Group();
  tendedero.position.set(HITOS[2].x - 34, alturaSuelo(HITOS[2].x - 34, HITOS[2].z + 26) - 0.25, HITOS[2].z + 26);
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
  molino.position.set(HITOS[3].x, alturaSuelo(HITOS[3].x, HITOS[3].z) - 0.6, HITOS[3].z);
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
    // Remiendos cosidos y manchas de intemperie.
    for (let i = 0; i < 4; i++) {
      const x = rand() * (w - 40), y = rand() * (h - 52);
      g.fillStyle = 'rgba(226,208,178,0.95)'; g.fillRect(x, y, 34, 44);
      g.strokeStyle = 'rgba(140,105,64,0.9)'; g.lineWidth = 2;
      g.setLineDash([5, 4]); g.strokeRect(x + 3, y + 3, 28, 38); g.setLineDash([]);
    }
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(168,140,100,0.25)';
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 12 + rand() * 24, 8 + rand() * 16, rand() * 3, 0, 7);
      g.fill();
    }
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
  sombraFalsa(HITOS[3].x, HITOS[3].z, 24, 24, 56);

  // --- Tractor rojo con remolque (hito del oeste) ---
  const tractor = new THREE.Group();
  tractor.position.set(HITOS[4].x, alturaSuelo(HITOS[4].x, HITOS[4].z) - 0.22, HITOS[4].z);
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
  // Ruedas: traseras grandes, delanteras pequeñas, con tacos en
  // chevrón, flanco, llanta, buje y tuercas (instanciadas en un draw).
  const matLlanta = new THREE.MeshStandardMaterial({
    color: 0xf2c230, roughness: 0.45, metalness: 0.3, envMapIntensity: 0.7,
  });
  const posicionesTuercas = [];
  function ruedaTractor(x, z, radio, ancho) {
    const rueda = new THREE.Group();
    rueda.position.set(x, radio, z);
    const neumatico = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ancho, 24), matNeumatico);
    neumatico.rotation.z = Math.PI / 2;
    rueda.add(neumatico);
    const llantaT = new THREE.Mesh(new THREE.CylinderGeometry(radio * 0.52, radio * 0.52, ancho + 0.3, 18),
      matLlanta);
    llantaT.rotation.z = Math.PI / 2;
    rueda.add(llantaT);
    // Flanco y buje en la cara exterior.
    const lado = Math.sign(x);
    const flanco = new THREE.Mesh(new THREE.TorusGeometry(radio * 0.76, radio * 0.07, 8, 28),
      matNeumatico);
    flanco.rotation.y = Math.PI / 2;
    flanco.position.x = lado * ancho * 0.5;
    rueda.add(flanco);
    const bujeT = new THREE.Mesh(new THREE.CylinderGeometry(radio * 0.2, radio * 0.2, 0.7, 14),
      matLlanta);
    bujeT.rotation.z = Math.PI / 2;
    bujeT.position.x = lado * (ancho * 0.5 + 0.3);
    rueda.add(bujeT);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      posicionesTuercas.push([
        x + lado * (ancho * 0.5 + 0.32),
        radio + Math.cos(a) * radio * 0.34,
        z + Math.sin(a) * radio * 0.34,
      ]);
    }
    const tacos = new THREE.InstancedMesh(new THREE.BoxGeometry(ancho * 0.94, radio * 0.22, radio * 0.3),
      matNeumatico, 16);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      e.set(a, (i % 2 ? 1 : -1) * 0.32, 0, 'YXZ'); q.setFromEuler(e);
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
  const tuercas = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.42, 6),
    new THREE.MeshStandardMaterial({ color: 0x55504a, metalness: 0.7, roughness: 0.45 }),
    posicionesTuercas.length);
  posicionesTuercas.forEach(([x, y, z], i) => {
    e.set(0, 0, Math.PI / 2); q.setFromEuler(e);
    m.compose(v.set(x, y, z), q, esc.set(1, 1, 1));
    tuercas.setMatrixAt(i, m);
  });
  tractor.add(tuercas);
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
  const texHeno = texturaCanvas(256, 128, (g, w, h) => {
    g.fillStyle = '#d9a94e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = ['rgba(160,110,40,0.55)', 'rgba(245,214,140,0.6)', 'rgba(190,140,60,0.55)']
        [Math.floor(rand() * 3)];
      g.lineWidth = 1.4;
      const x = rand() * w, y = rand() * h;
      g.beginPath(); g.moveTo(x, y);
      g.lineTo(x + 14 + rand() * 30, y + (rand() - 0.5) * 7); g.stroke();
    }
    g.fillStyle = 'rgba(120,84,34,0.65)';
    [0.22, 0.5, 0.78].forEach((f) => g.fillRect(w * f, 0, 5, h)); // cuerdas
  }, 2, 1);
  const matHeno = new THREE.MeshStandardMaterial({
    map: texHeno, bumpMap: texHeno, bumpScale: 0.5, roughness: 1,
  });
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
    const bujeR = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 2.3, 14), matLlanta);
    bujeR.rotation.z = Math.PI / 2;
    bujeR.position.set(x, 2.9, z);
    tractor.add(bujeR);
  });
  prado.add(tractor);
  sombraFalsa(HITOS[4].x, HITOS[4].z + 8, 20, 34, 17);

  // --- Estanque grande con puente (hito del sur) ---
  const estanque = new THREE.Group();
  estanque.position.set(HITOS[6].x, alturaSuelo(HITOS[6].x, HITOS[6].z), HITOS[6].z);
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
  // Juncos en la orilla, mecidos por el viento, con espadaña marrón en
  // la punta que sigue el mismo desplazamiento que el tallo.
  const N_JUNCOS = 420;
  const juncos = new THREE.InstancedMesh(geometriaBrizna(),
    vientoEnMaterial(new THREE.MeshStandardMaterial({
      map: texHierba, roughness: 0.95, side: THREE.DoubleSide,
    }), '0.68', 'position.y * position.y',
    { cabeceo: 'position.y * position.y * 0.35', tinte: '0.3' }), N_JUNCOS);
  const espadanas = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.17, 0.2, 1.25, 7),
    vientoEnMaterial(new THREE.MeshStandardMaterial({ color: 0x6e4514, roughness: 1 }),
      '0.68', '1.0', { cabeceo: '0.2' }), N_JUNCOS);
  for (let i = 0; i < N_JUNCOS; i++) {
    const ang = rand() * Math.PI * 2;
    const radio = 0.96 + rand() * 0.14;
    const x = Math.cos(ang) * radio * 52, z = Math.sin(ang) * radio * 36;
    const altoJunco = 4.5 + rand() * 4.5;
    e.set((rand() - 0.5) * 0.22, rand() * Math.PI, (rand() - 0.5) * 0.22);
    q.setFromEuler(e);
    m.compose(v.set(x, 0, z), q, esc.set(1.7, altoJunco, 1));
    juncos.setMatrixAt(i, m);
    col.setHSL(0.26 + rand() * 0.06, 0.5, 0.3 + rand() * 0.18);
    juncos.setColorAt(i, col);
    m.compose(v.set(x, altoJunco - 0.4, z), q.identity(), esc.set(1, 1, 1));
    espadanas.setMatrixAt(i, m);
  }
  estanque.add(juncos, espadanas);
  prado.add(estanque);

  // --- Campos: trigo dorado junto al tractor y lavanda en la casa de
  // piedra, con oleadas de viento visibles desde el aire. ---
  function campo(cx, cz, ancho, largo, n, colorBase, colorPunta, alto, amplitud, tinte) {
    const inst = new THREE.InstancedMesh(geometriaBrizna(),
      vientoEnMaterial(new THREE.MeshStandardMaterial({
        map: texHierba, roughness: 0.95, side: THREE.DoubleSide,
      }), amplitud, 'position.y * position.y',
      { cabeceo: 'position.y * position.y * 0.45', tinte }), n);
    inst.userData.total = n;
    for (let i = 0; i < n; i++) {
      const x = cx + (rand() - 0.5) * ancho;
      const z = cz + (rand() - 0.5) * largo;
      e.set((rand() - 0.5) * 0.18, rand() * Math.PI, (rand() - 0.5) * 0.18);
      q.setFromEuler(e);
      m.compose(v.set(x, alturaSuelo(x, z) - 0.25, z), q,
        esc.set(3.4 + rand() * 1.6, alto * (0.8 + rand() * 0.45), 1));
      inst.setMatrixAt(i, m);
      col.setHex(rand() < 0.6 ? colorBase : colorPunta)
        .multiplyScalar(0.9 + rand() * 0.35);
      inst.setColorAt(i, col);
    }
    prado.add(inst);
    return inst;
  }
  // El trigo lleva la oleada más marcada (franjas claras/oscuras).
  const campoTrigo = campo(-128, 148, 72, 92, 1500, 0xd9a94e, 0xf2c96b, 4.6, '0.72', '0.48');
  const campoLavanda = campo(112, 338, 58, 76, 900, 0x7a5fb0, 0xa88fd6, 3.2, '0.55', '0.34');
  const campoGirasoles = campo(128, -118, 64, 70, 700, 0x5cab4a, 0xffd23f, 5.2, '0.65', '0.3');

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

  // Insectos amigables de la zona (mariposas, libélulas, abejas con rutas propias...).
  const insectos = crearInsectos();
  prado.add(insectos.grupo);

  construirSombras();

  // --- Colinas lejanas que cierran la zona base ---
  // Anillo continuo que tapa la orilla del suelo principal y el paso
  // al disco lejano: 18 colinas solapadas (antes 14 con huecos). El
  // borde interior queda siempre a >=430 m del centro (el recorrido
  // llega a ~380 m), así ninguna se mete en el vuelo; el exterior y
  // el limbo quedan a <1120 m del jugador más alejado, dentro del
  // far=1200, y a esa distancia la niebla las deja en silueta cálida.
  const colinas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 20, 12),
    new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.2 }), 18);
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const ancho = 150 + rand() * 120, alto = 38 + rand() * 42;
    const radio = Math.max(560 + rand() * 120, 430 + ancho);
    const hx = Math.cos(ang) * radio, hz = 90 + Math.sin(ang) * radio;
    m.compose(v.set(hx, -alto * 0.35, hz), q.identity(), esc.set(ancho, alto, ancho * 0.8));
    colinas.setMatrixAt(i, m);
    col.setHSL(0.3 + rand() * 0.08, 0.42, 0.2 + rand() * 0.1);
    colinas.setColorAt(i, col);
  }
  prado.add(colinas);

  function animar(t, posJugador, quatJugador, dt) {
    uniformesAire.uTiempo.value = t;
    uniformesViento.uTiempo.value = t;
    // Horizonte sin costuras: el cielo (r=980) y el disco lejano
    // (r=900) siguen al jugador en x/z, así su cara/orilla lejana
    // nunca supera el far=1200 ni se ve el borde del mundo. Solo x/z:
    // en y quedan fijos (cielo a 0, disco a -20) para que el
    // degradado y el suelo lejano no suban y bajen con el vuelo.
    if (posJugador) {
      cielo.position.set(posJugador.x, 0, posJugador.z);
      discoLejano.position.set(posJugador.x, -20, posJugador.z);
    }
    // Viento base con ráfagas: calma relativa y empujones periódicos
    // (envolvente cúbica), sin fuerza exagerada constante.
    const empujon = Math.pow(Math.max(Math.sin(t * 0.13 + 0.8), 0), 3);
    uniformesViento.uRafaga.value = THREE.MathUtils.clamp(
      0.78 + Math.sin(t * 0.23) * 0.2 + Math.sin(t * 0.71 + 1.3) * 0.1
        + empujon * 0.55, 0.42, 1.5);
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
    aplicarDensidades(t);
    insectos.animar(t, posJugador, quatJugador, dt);
  }

  // Calidad adaptativa: nivel 0 completo, 1 recorte suave, 2 mínimo.
  // Se recorta primero lo prescindible (partículas, destellos, niebla),
  // después densidad de hojas de copa/hierba/campos/juncos, y nunca la
  // estructura (casas, troncos, flores, núcleo de copa). La hierba está
  // ordenada cerca->lejos del recorrido y las tarjetas de copa van
  // mezcladas, así .count conserva lo cercano / reparte el recorte.
  // Densidades objetivo por nivel y densidades actuales: las actuales
  // se acercan a las objetivo poco a poco en animar() (transición de
  // ~4 s), para que las copas/hierba no cambien de golpe cuando el
  // framerate oscila. Estabilidad visual antes que distancia.
  const densidades = [
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // hojas de copa
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // hierba
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // trigo
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // lavanda
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // girasoles
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // juncos
    { inst: null, total: 0, actual: 1, objetivo: 1 }, // espadañas
  ];
  densidades[0].inst = hojasArbol; densidades[0].total = totalHojasArbol;
  densidades[1].inst = hierba; densidades[1].total = N_HIERBA;
  densidades[2].inst = campoTrigo; densidades[2].total = campoTrigo.userData.total;
  densidades[3].inst = campoLavanda; densidades[3].total = campoLavanda.userData.total;
  densidades[4].inst = campoGirasoles; densidades[4].total = campoGirasoles.userData.total;
  densidades[5].inst = juncos; densidades[5].total = N_JUNCOS;
  densidades[6].inst = espadanas; densidades[6].total = N_JUNCOS;
  let ultimoTCalidad = 0;
  function aplicarDensidades(t) {
    const dt = Math.min(0.1, Math.max(0, t - ultimoTCalidad));
    ultimoTCalidad = t;
    const k = 1 - Math.exp(-dt * 0.55); // ~4 s de transición completa
    densidades.forEach((d) => {
      d.actual += (d.objetivo - d.actual) * k;
      d.inst.count = Math.max(1, Math.floor(d.total * d.actual));
    });
  }

  function setCalidad(nivel) {
    const n = THREE.MathUtils.clamp(nivel, 0, 2);
    const fraccion = (inst, total, f) => {
      inst.count = Math.max(1, Math.floor(total * f));
    };
    // Partículas y efectos de aire: lo primero en caer.
    polenGeo.setDrawRange(0, n === 0 ? N_POLEN : n === 1 ? 850 : 320);
    polvoGeo.setDrawRange(0, n === 0 ? N_POLVO : n === 1 ? 180 : 0);
    geoHojasViento.setDrawRange(0, n === 0 ? N_HOJAS_VIENTO : n === 1 ? 120 : 36);
    destellos.visible = n < 1;
    rayos.visible = n < 2;
    bancos.visible = n < 2;
    humo.forEach((sprite, i) => { sprite.visible = n < 2 || i % 2 === 0; });
    humoTractor.forEach((sprite, i) => { sprite.visible = n < 2 || i % 2 === 0; });
    // Densidad vegetal: solo se fija el objetivo; animar() interpola.
    // Recortes más suaves que antes (las ramas no deben «cambiar»).
    densidades[0].objetivo = n === 0 ? 1 : n === 1 ? 0.8 : 0.55;
    densidades[1].objetivo = n === 0 ? 1 : n === 1 ? 0.78 : 0.52;
    densidades[2].objetivo = densidades[3].objetivo = densidades[4].objetivo =
      n === 0 ? 1 : n === 1 ? 0.75 : 0.48;
    densidades[5].objetivo = densidades[6].objetivo =
      n === 0 ? 1 : n === 1 ? 0.8 : 0.55;
    fraccion(gotas, N_GOTAS, n === 0 ? 1 : n === 1 ? 0.6 : 0.3);
    fraccion(treboles, N_TREBOLES, n === 0 ? 1 : n === 1 ? 0.55 : 0.25);
    fraccion(hojasCaidas, N_HOJAS, n === 0 ? 1 : n === 1 ? 0.55 : 0.22);
    insectos.setCalidad(n);
  }

  // --- Colisionables para las bolas de pintura ---
  // Esferas y cajas aproximadas de los hitos y árboles: basta para que
  // la mancha caiga sobre la superficie que se ve, sin raycast contra
  // miles de instancias. Devuelve {punto, normal} o null.
  const colisionables = [
    { tipo: 'caja', x: 24, y: 10, z: 34, hx: 19, hy: 19, hz: 15, giro: -0.1 }, // casa
    { tipo: 'caja', x: -160, y: 7, z: -145, hx: 15, hy: 12, hz: 12, giro: 0.5 }, // cobertizo
    { tipo: 'caja', x: HITOS[2].x, y: 12, z: HITOS[2].z, hx: 22, hy: 20, hz: 18, giro: 0.35 },
    { tipo: 'esfera', x: HITOS[3].x, y: 26, z: HITOS[3].z, r: 17 }, // molino
    { tipo: 'caja', x: HITOS[4].x, y: 8, z: HITOS[4].z + 6, hx: 9, hy: 11, hz: 24, giro: -0.25 }, // tractor
    { tipo: 'esfera', x: 46, y: 4, z: 52, r: 6 }, // regadera
  ];
  arboles.forEach(([x, z, altura, radioCopa]) => {
    const sueloArbol = alturaSuelo(x, z);
    colisionables.push({ tipo: 'esfera', x, y: sueloArbol + altura * 0.8, z, r: radioCopa * 0.92 });
    colisionables.push({ tipo: 'esfera', x, y: sueloArbol + altura * 0.3, z, r: 3.4 }); // tronco
  });
  const _normal = new THREE.Vector3();
  function impactoPintura(p) {
    for (const c of colisionables) {
      if (c.tipo === 'esfera') {
        const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < c.r * c.r) {
          const d = Math.sqrt(d2) || 1;
          _normal.set(dx / d, dy / d, dz / d);
          return {
            punto: new THREE.Vector3(c.x + _normal.x * c.r, c.y + _normal.y * c.r, c.z + _normal.z * c.r),
            normal: _normal.clone(),
          };
        }
      } else {
        const cos = Math.cos(-c.giro), sin = Math.sin(-c.giro);
        const lx0 = p.x - c.x, lz0 = p.z - c.z;
        const lx = lx0 * cos - lz0 * sin, lz = lx0 * sin + lz0 * cos;
        const ly = p.y - c.y;
        if (Math.abs(lx) < c.hx && Math.abs(ly) < c.hy && Math.abs(lz) < c.hz) {
          // Normal por la cara más cercana en espacio local.
          const px = c.hx - Math.abs(lx), py = c.hy - Math.abs(ly), pz = c.hz - Math.abs(lz);
          let nl;
          if (px < py && px < pz) nl = [Math.sign(lx) || 1, 0, 0];
          else if (py < pz) nl = [0, Math.sign(ly) || 1, 0];
          else nl = [0, 0, Math.sign(lz) || 1];
          const cosG = Math.cos(c.giro), sinG = Math.sin(c.giro);
          _normal.set(nl[0] * cosG - nl[2] * sinG, nl[1], nl[0] * sinG + nl[2] * cosG).normalize();
          return { punto: p.clone().addScaledVector(_normal, 0.25), normal: _normal.clone() };
        }
      }
    }
    return null;
  }

  return { grupo: prado, animar, setCalidad, impactoPintura, insectos, alturaSuelo, normalSuelo };
}
