import * as THREE from 'three';

// Abeja procedural con primitivas: cuerpo a rayas, cabeza con ojos grandes,
// alas translúcidas que baten, patitas, antenas y aguijón.
// Orientación: mira hacia -Z (dirección de vuelo), lomo hacia +Y.
// El jugador va sentado sobre el lomo, así que la abeja queda bajo la cámara.
export function crearAbeja() {
  const abeja = new THREE.Group();
  const amarillo = new THREE.MeshStandardMaterial({ color: 0xf7b733, roughness: 0.85 });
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
  // Pelaje extra: conos suaves apuntando atrás, efecto difuminado barato.
  for (let i = 0; i < 26; i++) {
    const pelo = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 6), pelaje);
    const a = (i / 26) * Math.PI * 2;
    pelo.position.set(Math.cos(a) * 0.3, 0.02 + Math.sin(a) * 0.28, -0.12 + (i % 5) * 0.09);
    pelo.rotation.set(Math.PI / 2.4, 0, -a + Math.PI / 2);
    abeja.add(pelo);
  }

  // Cabeza con ojos grandes y brillantes.
  const cabeza = new THREE.Group();
  const craneo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 18), amarillo);
  cabeza.add(craneo);
  const ojoMat = new THREE.MeshStandardMaterial({ color: 0x1a1208, roughness: 0.15, metalness: 0.1 });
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
    color: 0xcfe8ff, transparent: true, opacity: 0.38, roughness: 0.1,
    metalness: 0, side: THREE.DoubleSide, depthWrite: false,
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

  // Animación: batido de alas + balanceo suave del cuerpo.
  let t = 0;
  function animar(dt, velocidad) {
    t += dt;
    const frecuencia = 34 + velocidad * 1.6; // Hz visuales (aliasing agradable)
    alas.forEach(({ pivote, lado, par }) => {
      const fase = t * frecuencia * Math.PI * 2 + par * 0.7;
      pivote.rotation.z = lado * (0.25 + Math.sin(fase) * 0.75);
      pivote.rotation.y = Math.cos(fase) * 0.18;
    });
    abeja.position.y = Math.sin(t * 7) * 0.02;
    abeja.rotation.z = Math.sin(t * 3.1) * 0.015;
    cabeza.rotation.y = Math.sin(t * 0.9) * 0.08;
  }

  return { grupo: abeja, animar };
}
