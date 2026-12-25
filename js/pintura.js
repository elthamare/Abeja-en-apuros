import * as THREE from 'three';
import { alturaSuelo, normalSuelo } from './terreno.js';

// Bolas de pintura con ambas manos: un color por mano, vuelan con
// gravedad suave y manchan lo que impactan (suelo, edificios, árboles
// e insectos amigables, sin dañarlos). Las manchas persisten ~20 s y
// se desvanecen; todo con pools fijos para no crear basura por disparo.

export const COLOR_IZQUIERDA = new THREE.Color(0xff3d8a); // rosa/magenta
export const COLOR_DERECHA = new THREE.Color(0x22c8e8); // cian

const MAX_BOLAS = 48;
const MAX_MANCHAS = 90;
const MAX_GOTAS = 420; // partículas de salpicadura
const VIDA_MANCHA = 20; // s antes de desvanecerse del todo
// Constantes balísticas compartidas con la guía de apuntado de main.js,
// para que la curva dibujada sea la que seguirá la bola de verdad.
export const VELOCIDAD_BOLA = 52; // m/s al salir de la mano
export const GRAVEDAD_BOLA = 7.5; // caída suave (no es gravedad real)

function texturaMancha() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  // Mancha irregular con salpicaduras satélite, en blanco (la tiñe el color).
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 46);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 34 + Math.sin(a * 3.7) * 9 + Math.cos(a * 6.3) * 6;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill();
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 40 + Math.random() * 20;
    g.globalAlpha = 0.5 + Math.random() * 0.5;
    g.beginPath();
    g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + Math.random() * 4.5, 0, 7);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

// comprobarDiana(punto, color), si se pasa, se consulta antes que
// insectos/prado/suelo: si devuelve un impacto (con .diana, .resultado
// y .puntos), la bola salpica sin dejar mancha en superficie (la diana
// ya muestra su propio efecto). alImpactar(impacto, color) se llama en
// todo impacto, de diana o normal, para que main distinga por
// impacto.diana y ponga sonido/puntos según impacto.resultado.
// prado = escenario del mundo: { impactoPintura, insectos?,
// alturaSuelo?, normalSuelo? } (sin altura propia, la del prado).
export function crearPintura(prado, alImpactar, comprobarDiana) {
  const altura = prado.alturaSuelo || alturaSuelo;
  const normal = prado.normalSuelo || normalSuelo;
  const grupo = new THREE.Group();

  // --- Bolas en vuelo (pool) ---
  const bolaGeo = new THREE.SphereGeometry(0.34, 14, 11);
  const bolas = [];
  for (let i = 0; i < MAX_BOLAS; i++) {
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.25, emissiveIntensity: 0.55, envMapIntensity: 0.8,
    });
    const mesh = new THREE.Mesh(bolaGeo, mat);
    mesh.visible = false;
    // Estela corta translúcida: sensación de velocidad sin motion blur.
    const estela = new THREE.Mesh(bolaGeo, new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.22, depthWrite: false,
    }));
    estela.scale.set(0.8, 0.8, 2.6);
    estela.position.z = 0.75;
    mesh.add(estela);
    grupo.add(mesh);
    bolas.push({
      mesh, activa: false,
      velocidad: new THREE.Vector3(), color: new THREE.Color(), vida: 0,
    });
  }
  let indiceBola = 0;

  // --- Manchas (pool de discos orientados a la superficie) ---
  const manchaGeo = new THREE.CircleGeometry(1, 20);
  const texMancha = texturaMancha();
  const manchas = [];
  for (let i = 0; i < MAX_MANCHAS; i++) {
    const mat = new THREE.MeshStandardMaterial({
      map: texMancha, transparent: true, opacity: 0, roughness: 0.35,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      emissiveIntensity: 0.25,
    });
    const mesh = new THREE.Mesh(manchaGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    grupo.add(mesh);
    manchas.push({ mesh, edad: Infinity });
  }
  let indiceMancha = 0;
  const _ejeZ = new THREE.Vector3(0, 0, 1);

  function ponerMancha(punto, normal, color, tamano) {
    const mancha = manchas[indiceMancha];
    indiceMancha = (indiceMancha + 1) % MAX_MANCHAS;
    mancha.mesh.position.copy(punto).addScaledVector(normal, 0.09);
    mancha.mesh.quaternion.setFromUnitVectors(_ejeZ, normal);
    mancha.mesh.rotateZ(Math.random() * Math.PI * 2);
    mancha.mesh.scale.setScalar(tamano);
    mancha.mesh.material.color.copy(color);
    mancha.mesh.material.emissive.copy(color);
    mancha.mesh.material.opacity = 0.88;
    mancha.mesh.visible = true;
    mancha.edad = 0;
  }

  // --- Salpicadura: gotas instanciadas con gravedad ---
  const gotas = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.3, emissiveIntensity: 0.5 }),
    MAX_GOTAS);
  gotas.frustumCulled = false;
  grupo.add(gotas);
  const estadoGotas = Array.from({ length: MAX_GOTAS }, () => ({
    pos: new THREE.Vector3(0, -100, 0),
    vel: new THREE.Vector3(), vida: 0, tam: 1,
  }));
  let indiceGota = 0;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
    _esc = new THREE.Vector3(), _col = new THREE.Color();

  function salpicar(punto, normal, color) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const g = estadoGotas[indiceGota];
      indiceGota = (indiceGota + 1) % MAX_GOTAS;
      g.pos.copy(punto).addScaledVector(normal, 0.3);
      g.vel.set(
        normal.x * 5 + (Math.random() - 0.5) * 9,
        Math.abs(normal.y) * 4 + 2.5 + Math.random() * 5,
        normal.z * 5 + (Math.random() - 0.5) * 9);
      g.vida = 0.55 + Math.random() * 0.4;
      g.tam = 0.6 + Math.random() * 1.1;
      gotas.setColorAt(indiceGota, _col.copy(color));
    }
    if (gotas.instanceColor) gotas.instanceColor.needsUpdate = true;
  }

  const _dir = new THREE.Vector3();
  function disparar(origen, direccion, color, velocidadBase) {
    const bola = bolas[indiceBola];
    indiceBola = (indiceBola + 1) % MAX_BOLAS;
    bola.activa = true;
    bola.vida = 0;
    bola.color.copy(color);
    bola.mesh.visible = true;
    bola.mesh.position.copy(origen);
    bola.mesh.material.color.copy(color);
    bola.mesh.material.emissive.copy(color);
    bola.mesh.children[0].material.color.copy(color);
    // Velocidad de la bola + la del vuelo (no se queda atrás).
    bola.velocidad.copy(direccion).multiplyScalar(VELOCIDAD_BOLA).add(velocidadBase || _dir.set(0, 0, 0));
    bola.mesh.lookAt(_dir.copy(origen).add(direccion));
  }

  const _normalV = new THREE.Vector3();
  function actualizar(dt) {
    // Bolas: gravedad suave, impacto contra suelo, hitos e insectos.
    bolas.forEach((bola) => {
      if (!bola.activa) return;
      bola.vida += dt;
      bola.velocidad.y -= GRAVEDAD_BOLA * dt;
      bola.mesh.position.addScaledVector(bola.velocidad, dt);
      const p = bola.mesh.position;
      let impacto = null;
      if (comprobarDiana) impacto = comprobarDiana(p, bola.color);
      if (!impacto && prado.insectos && prado.insectos.impactoPintura(p, bola.color)) {
        impacto = { punto: p.clone(), normal: _normalV.set(0, 1, 0).clone(), insecto: true };
      } else if (!impacto) {
        impacto = prado.impactoPintura(p);
      }
      if (!impacto && p.y <= altura(p.x, p.z) + 0.3) {
        const n = normal(p.x, p.z);
        impacto = {
          punto: new THREE.Vector3(p.x, altura(p.x, p.z), p.z),
          normal: new THREE.Vector3(n.x, n.y, n.z),
        };
      }
      if (impacto || bola.vida > 4) {
        bola.activa = false;
        bola.mesh.visible = false;
        if (impacto) {
          if (!impacto.insecto && !impacto.diana) {
            ponerMancha(impacto.punto, impacto.normal, bola.color,
              1.5 + Math.random() * 1.5);
          }
          salpicar(impacto.punto, impacto.normal, bola.color);
          if (alImpactar) alImpactar(impacto, bola.color);
        }
      }
    });
    // Manchas: persisten y se desvanecen al final.
    manchas.forEach((mancha) => {
      if (!mancha.mesh.visible) return;
      mancha.edad += dt;
      if (mancha.edad > VIDA_MANCHA) {
        mancha.mesh.visible = false;
        mancha.mesh.material.opacity = 0;
      } else if (mancha.edad > VIDA_MANCHA - 6) {
        mancha.mesh.material.opacity = 0.88 * (VIDA_MANCHA - mancha.edad) / 6;
      }
    });
    // Gotas de salpicadura.
    estadoGotas.forEach((g, i) => {
      if (g.vida > 0) {
        g.vida -= dt;
        g.vel.y -= 16 * dt;
        g.pos.addScaledVector(g.vel, dt);
      }
      const escala = g.vida > 0 ? g.tam * Math.min(1, g.vida * 3) : 0.0001;
      _m.compose(g.pos, _q, _esc.setScalar(escala));
      gotas.setMatrixAt(i, _m);
    });
    gotas.instanceMatrix.needsUpdate = true;
  }

  return { grupo, disparar, actualizar };
}
