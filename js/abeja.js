import * as THREE from 'three';

// Abeja procedural con primitivas: cuerpo a rayas, cabeza con ojos grandes,
// alas translúcidas que baten, patitas, antenas y aguijón.
// Orientación: mira hacia -Z (dirección de vuelo), lomo hacia +Y.
// El jugador va sentado sobre el lomo, así que la abeja queda bajo la cámara.

// --- Pelaje por shell texturing con shader ---
// Capas concéntricas de la misma geometría desplazadas por la normal;
// en el fragmento, un hash procedural recorta hebras cada vez más ralas
// según la capa, y queda el pelo visible de cerca. Barato en Quest:
// pocas capas, sin texturas, iluminación difusa + rim cálido en el shader.
// El viento (velocidad de vuelo) peina el pelo hacia atrás en el vertex.
const uniformesPelo = {
  uTiempo: { value: 0 },
  uViento: { value: 0 }, // 0..1 según velocidad
};
function materialPelo(colorBase, colorPunta, capa, capas, largo) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: capa === 0,
    uniforms: {
      uTiempo: uniformesPelo.uTiempo,
      uViento: uniformesPelo.uViento,
      uCapa: { value: capa / capas },
      uLargo: { value: largo },
      uColorBase: { value: new THREE.Color(colorBase) },
      uColorPunta: { value: new THREE.Color(colorPunta) },
      uSolDir: { value: new THREE.Vector3(-0.55, 0.35, -0.8).normalize() },
    },
    vertexShader: `
      uniform float uCapa; uniform float uLargo;
      uniform float uTiempo; uniform float uViento;
      varying vec3 vDir; varying vec3 vNormalW; varying float vCapa;
      void main(){
        vDir = normalize(position);
        vCapa = uCapa;
        vec3 p = position + normal * (uCapa * uLargo);
        // Peinado por el viento: las puntas se doblan hacia atrás (+Z local)
        // y tiemblan un poco; la raíz (capa 0) no se mueve.
        float doblez = uCapa * uCapa;
        p.z += doblez * (0.25 + uViento * 0.9) * uLargo;
        p.x += sin(uTiempo * 9.0 + position.y * 22.0 + position.z * 17.0)
               * 0.012 * doblez * (0.4 + uViento);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uColorBase; uniform vec3 uColorPunta; uniform vec3 uSolDir;
      varying vec3 vDir; varying vec3 vNormalW; varying float vCapa;
      float hash(vec3 p){
        p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main(){
        // Hebras: celdas 3D sobre la dirección; cada celda tiene un umbral
        // y la hebra sobrevive solo si la capa no lo supera -> se afina.
        vec3 celda = floor(vDir * 46.0);
        float h = hash(celda);
        if (vCapa > 0.02 && h < vCapa * 0.92) discard;
        float difusa = max(dot(normalize(vNormalW), uSolDir), 0.0);
        vec3 col = mix(uColorBase, uColorPunta, vCapa);
        col *= 0.45 + 0.75 * difusa;
        // Rim dorado al contraluz: el pelo brilla contra el sol.
        col += uColorPunta * pow(1.0 - abs(normalize(vNormalW).z), 3.0) * 0.18;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}
function anadirPelo(padre, geometria, colorBase, colorPunta, capas, largo) {
  for (let i = 0; i < capas; i++) {
    const capa = new THREE.Mesh(geometria,
      materialPelo(colorBase, colorPunta, i, capas, largo));
    capa.renderOrder = 2 + i;
    padre.add(capa);
  }
}

export function crearAbeja() {
  const abeja = new THREE.Group();
  const amarillo = new THREE.MeshStandardMaterial({ color: 0xf7b733, roughness: 0.62, envMapIntensity: 0.55 });
  const negro = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.9 });
  const pelaje = new THREE.MeshStandardMaterial({ color: 0xffcf5c, roughness: 1 });

  // Abdomen: esferas aplastadas alternando amarillo/negro (rayas con volumen).
  const abdomen = new THREE.Group();
  const rayas = [amarillo, negro, amarillo, negro, amarillo];
  rayas.forEach((mat, i) => {
    const r = 0.34 - i * 0.035;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), mat);
    seg.scale.set(1, 0.92, 0.82);
    seg.position.z = 0.18 + i * 0.24;
    abdomen.add(seg);
    const esAmarilla = i % 2 === 0;
    const peloSeg = new THREE.Group();
    peloSeg.scale.copy(seg.scale);
    peloSeg.position.copy(seg.position);
    anadirPelo(peloSeg, seg.geometry,
      esAmarilla ? 0xc98a1e : 0x1c130c,
      esAmarilla ? 0xffd76a : 0x4a3826,
      esAmarilla ? 9 : 5, esAmarilla ? 0.055 : 0.03);
    abdomen.add(peloSeg);
  });
  // Aguijón.
  const aguijon = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 12), negro);
  aguijon.rotation.x = Math.PI / 2;
  aguijon.position.z = 1.45;
  abdomen.add(aguijon);
  abdomen.position.set(0, -0.05, 0.1);
  abeja.add(abdomen);

  // Tórax peludo (donde va sentado el jugador).
  const torax = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 18), pelaje);
  torax.scale.set(1, 0.95, 1.15);
  torax.position.set(0, 0.02, -0.25);
  abeja.add(torax);
  // Pelaje denso dorado por shell texturing: es lo que se ve bajo el jugador.
  const peloTorax = new THREE.Group();
  peloTorax.scale.copy(torax.scale);
  peloTorax.position.copy(torax.position);
  anadirPelo(peloTorax, torax.geometry, 0xd99a26, 0xffe08a, 14, 0.085);
  abeja.add(peloTorax);

  // Cabeza con ojos grandes y brillantes.
  const cabeza = new THREE.Group();
  const craneo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 18), amarillo);
  cabeza.add(craneo);
  anadirPelo(cabeza, craneo.geometry, 0xd99a26, 0xffd76a, 8, 0.04);
  const ojoMat = new THREE.MeshPhysicalMaterial({ color: 0x1a1208, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.4 });
  [-1, 1].forEach((lado) => {
    const ojo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), ojoMat);
    ojo.scale.set(0.75, 1.15, 0.9);
    ojo.position.set(lado * 0.17, 0.06, -0.2);
    cabeza.add(ojo);
    const brillo = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    brillo.position.set(lado * 0.2, 0.16, -0.33);
    cabeza.add(brillo);
    // Antena con bolita.
    const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.42, 6), negro);
    antena.position.set(lado * 0.13, 0.36, -0.12);
    antena.rotation.set(-0.5, 0, lado * -0.45);
    cabeza.add(antena);
    const bolita = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), negro);
    bolita.position.set(lado * 0.23, 0.53, -0.22);
    cabeza.add(bolita);
    // Mejilla sonrosada.
    const mejilla = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xff9d7a, roughness: 1 })
    );
    mejilla.scale.set(1, 0.7, 0.4);
    mejilla.position.set(lado * 0.24, -0.12, -0.22);
    cabeza.add(mejilla);
  });
  cabeza.position.set(0, 0.1, -0.78);
  abeja.add(cabeza);

  // Alas translúcidas: dos pares, pivotan en el tórax y baten rápido.
  const alaMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8ecff, transparent: true, opacity: 0.34, roughness: 0.06,
    metalness: 0, iridescence: 0.65, iridescenceIOR: 1.3, envMapIntensity: 1.2,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const alas = [];
  [-1, 1].forEach((lado) => {
    [[0.62, -0.18], [0.44, 0.08]].forEach(([largo, z], par) => {
      const pivote = new THREE.Group();
      pivote.position.set(lado * 0.16, 0.32, z - 0.25);
      const ala = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), alaMat);
      ala.scale.set(largo, 0.012, largo * 0.42);
      ala.position.x = lado * largo * 0.85;
      ala.rotation.y = lado * (par ? 0.5 : 0.18);
      pivote.add(ala);
      // Estela: copia más transparente y retrasada en fase (motion blur falso).
      const estela = ala.clone();
      estela.material = alaMat.clone();
      estela.material.opacity = 0.14;
      estela.position.y = 0.05;
      pivote.add(estela);
      abeja.add(pivote);
      alas.push({ pivote, lado, par });
    });
  });

  // Patitas colgando.
  [-1, 1].forEach((lado) => {
    [-0.45, -0.15, 0.2].forEach((z) => {
      const pata = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.5, 6), negro);
      pata.position.set(lado * 0.3, -0.38, z);
      pata.rotation.z = lado * 0.5;
      abeja.add(pata);
    });
  });

  // Animación: batido de alas y cabeza (el bob del vuelo va en main.js).
  let t = 0;
  function animar(dt, velocidad) {
    t += dt;
    uniformesPelo.uTiempo.value = t;
    uniformesPelo.uViento.value = THREE.MathUtils.clamp(velocidad / 20, 0, 1);
    const frecuencia = 34 + velocidad * 1.6; // Hz visuales (aliasing agradable)
    alas.forEach(({ pivote, lado, par }) => {
      const fase = t * frecuencia * Math.PI * 2 + par * 0.7;
      pivote.rotation.z = lado * (0.25 + Math.sin(fase) * 0.75);
      pivote.rotation.y = Math.cos(fase) * 0.18;
    });
    // El vaivén orgánico del vuelo (bob) lo aplica main.js sobre el
    // grupo, acompasado con la cámara; aquí solo alas y cabeza.
    cabeza.rotation.y = Math.sin(t * 0.9) * 0.08;
  }

  return { grupo: abeja, animar };
}
