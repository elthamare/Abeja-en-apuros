import * as THREE from 'three';
import { alturaSuelo } from './terreno.js';
import { COLOR_IZQUIERDA, COLOR_DERECHA } from './pintura.js';

// Globos de pintura 360°: 6 zonas (una por hito) x 4 globos.
// Por zona: 3 de un golpe (100 pts) + 1 de varios (3 golpes, 50+50+150,
// más grande y con corona dorada), 2 rosa + 2 cian; el de varios
// alterna de color entre zonas. Cada globo exige el color de una mano
// (rosa izquierda, cian derecha): con el color equivocado rebota sin
// progreso. Antes eran dianas planas y algunas quedaban mal orientadas;
// el globo esférico con franjas del color se lee desde cualquier
// ángulo. Flotan amarrados con una cuerda a su soporte (poste, rama,
// alero, boya...) y se mecen y giran despacio con el viento.

const COLOR_ROSA = COLOR_IZQUIERDA; // 0xff3d8a
const COLOR_CIAN = COLOR_DERECHA; // 0x22c8e8
const PUNTOS_SIMPLE = 100;
const PUNTOS_MULTIPLE = [50, 50, 150]; // por golpe: 250 en total

// Definición de zonas y dianas. Campos por diana:
//   nombre, color ('rosa'|'cian'), multiple (bool, 3 golpes),
//   pos [x, y, z], radio (visual; el de impacto es mayor),
//   soporte: { tipo: 'poste' }            -> poste de madera al suelo
//            { tipo: 'poste', base: [x,y,z] } -> poste desde ese punto
//              (puente del estanque, boya sobre el agua...)
//            { tipo: 'cuerda', ancla: [x,y,z] } -> cuerda desde el ancla
//              (rama, alero, balcón del molino) a lo alto de la diana
export const ZONAS_DEFECTO = [
  {
    zona: 'La casa del prado',
    dianas: [
      { nombre: 'jardín sureste', color: 'rosa', multiple: true, pos: [48, 15, 6], radio: 2.8, soporte: { tipo: 'poste' } },
      { nombre: 'campo del este', color: 'rosa', pos: [110, 20, 40], radio: 2.3, soporte: { tipo: 'poste' } },
      { nombre: 'alero noreste', color: 'cian', pos: [46, 22, 54], radio: 2.2, soporte: { tipo: 'cuerda', ancla: [41, 18.5, 47] } },
      { nombre: 'árbol del looping', color: 'cian', pos: [96, 24, 86], radio: 2.4, soporte: { tipo: 'cuerda', ancla: [92, 35, 63] } },
    ],
  },
  {
    zona: 'La casa de piedra',
    dianas: [
      { nombre: 'árbol del noreste', color: 'cian', multiple: true, pos: [216, 23, 368], radio: 2.8, soporte: { tipo: 'cuerda', ancla: [209, 35, 379] } },
      { nombre: 'porche del este', color: 'rosa', pos: [202, 16, 322], radio: 2.2, soporte: { tipo: 'poste' } },
      { nombre: 'campo del este', color: 'rosa', pos: [278, 20, 318], radio: 2.4, soporte: { tipo: 'poste' } },
      { nombre: 'aproximación sur', color: 'cian', pos: [230, 18, 270], radio: 2.3, soporte: { tipo: 'poste' } },
    ],
  },
  {
    zona: 'El molino',
    dianas: [
      { nombre: 'balcón del molino', color: 'rosa', multiple: true, pos: [-18, 26, 418], radio: 2.8, soporte: { tipo: 'cuerda', ancla: [-34, 30.5, 394] } },
      { nombre: 'árbol del oeste', color: 'cian', pos: [-88, 20, 438], radio: 2.3, soporte: { tipo: 'cuerda', ancla: [-100, 34, 450] } },
      { nombre: 'campo del este', color: 'cian', pos: [2, 22, 412], radio: 2.4, soporte: { tipo: 'poste' } },
      { nombre: 'campo del norte', color: 'rosa', pos: [-58, 18, 492], radio: 2.2, soporte: { tipo: 'poste' } },
    ],
  },
  {
    zona: 'El tractor',
    dianas: [
      { nombre: 'junto al tractor', color: 'cian', multiple: true, pos: [-225, 24, 158], radio: 2.8, soporte: { tipo: 'poste' } },
      { nombre: 'aproximación norte', color: 'rosa', pos: [-232, 19, 208], radio: 2.3, soporte: { tipo: 'poste' } },
      { nombre: 'campo del oeste', color: 'rosa', pos: [-302, 20, 178], radio: 2.4, soporte: { tipo: 'poste' } },
      { nombre: 'salida sur', color: 'cian', pos: [-238, 16, 92], radio: 2.2, soporte: { tipo: 'poste' } },
    ],
  },
  {
    zona: 'El cobertizo',
    dianas: [
      { nombre: 'frente al cobertizo', color: 'rosa', multiple: true, pos: [-188, 20, -132], radio: 2.8, soporte: { tipo: 'cuerda', ancla: [-174, 14.5, -138] } },
      { nombre: 'aproximación norte', color: 'cian', pos: [-242, 18, -66], radio: 2.3, soporte: { tipo: 'poste' } },
      { nombre: 'sur del cobertizo', color: 'cian', pos: [-150, 15, -178], radio: 2.2, soporte: { tipo: 'poste' } },
      { nombre: 'campo del oeste', color: 'rosa', pos: [-248, 22, -168], radio: 2.4, soporte: { tipo: 'poste' } },
    ],
  },
  {
    zona: 'El estanque',
    dianas: [
      { nombre: 'sobre el puente', color: 'cian', multiple: true, pos: [18, 18, -228], radio: 2.8, soporte: { tipo: 'poste', base: [18, 7, -234] } },
      { nombre: 'boya del oeste', color: 'rosa', pos: [-18, 15, -224], radio: 2.2, soporte: { tipo: 'poste', base: [-18, 0, -224], boya: true } },
      { nombre: 'orilla del este', color: 'rosa', pos: [58, 20, -232], radio: 2.4, soporte: { tipo: 'poste' } },
      { nombre: 'campo del sur', color: 'cian', pos: [2, 16, -292], radio: 2.3, soporte: { tipo: 'poste' } },
    ],
  },
];

// Textura equirectangular del globo: franjas verticales del color
// exigido alternadas con crema y banda ecuatorial del color, para que
// el color se distinga desde lejos y desde cualquier ángulo (360°).
// Los de varios golpes llevan franjas más anchas y lunares dorados.
function texturaGlobo(color, multiple) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const css = '#' + color.getHexString();
  const franjas = multiple ? 8 : 12;
  for (let i = 0; i < franjas; i++) {
    g.fillStyle = i % 2 === 0 ? css : '#f7ecd2';
    g.fillRect((i * 512) / franjas, 0, 512 / franjas + 1, 256);
  }
  // Sombreado suave hacia los polos (la esfera ya sombrea, esto da cuerpo).
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(40,16,40,0.34)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(40,16,40,0.42)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  // Banda ecuatorial del color con filetes dorados.
  g.fillStyle = css;
  g.fillRect(0, 112, 512, 32);
  g.fillStyle = '#ffd23f';
  g.fillRect(0, 108, 512, 4);
  g.fillRect(0, 144, 512, 4);
  if (multiple) {
    g.fillStyle = 'rgba(255,210,63,0.95)';
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      g.arc(16 + i * 32, i % 2 ? 78 : 178, 7, 0, 7);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Mancha de pintura irregular en blanco (la tiñe el color del golpe),
// para los impactos parciales acumulados sobre la cara.
function texturaSalpicadura() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 36 + Math.sin(a * 3.1) * 10 + Math.cos(a * 5.3) * 6;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill();
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 44 + Math.random() * 16;
    g.beginPath();
    g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * 4, 0, 7);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

// Cilindro entre dos puntos de mundo (poste o cuerda).
const _dirCil = new THREE.Vector3(), _mitadCil = new THREE.Vector3();
const _arriba = new THREE.Vector3(0, 1, 0);
function cilindroEntre(desde, hasta, radio, material) {
  _dirCil.copy(hasta).sub(desde);
  const largo = _dirCil.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radio, radio * 1.15, largo, 8), material);
  _mitadCil.copy(desde).add(hasta).multiplyScalar(0.5);
  mesh.position.copy(_mitadCil);
  mesh.quaternion.setFromUnitVectors(_arriba, _dirCil.normalize());
  return mesh;
}

// zonasDef/opciones para otros mundos: { ruta, alturaSuelo }.
// Globo móvil: def.movil = { tipo:'vaiven', eje:[x,y,z], amplitud,
// periodo, fase } | { tipo:'trayecto', desde:[...], hasta:[...],
// periodo, fase } (ida y vuelta suave). def.soporte puede ser
// { tipo:'ninguno' } (flota libre, p. ej. en el telesilla).
export function crearDianas(zonasDef = ZONAS_DEFECTO, opciones = {}) {
  const altura = opciones.alturaSuelo || alturaSuelo;
  const grupo = new THREE.Group();
  const texGlobo = {
    rosa: texturaGlobo(COLOR_ROSA, false),
    rosaMultiple: texturaGlobo(COLOR_ROSA, true),
    cian: texturaGlobo(COLOR_CIAN, false),
    cianMultiple: texturaGlobo(COLOR_CIAN, true),
  };
  const texSalpicadura = texturaSalpicadura();
  const matMadera = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.95 });
  const matCuerda = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 1 });
  const matBoya = new THREE.MeshStandardMaterial({ color: 0xd64545, roughness: 0.6 });
  const matOro = new THREE.MeshStandardMaterial({
    color: 0xffd23f, emissive: 0xcc8a00, emissiveIntensity: 0.45,
    roughness: 0.3, metalness: 0.55,
  });

  const dianas = [];
  const resumenZonas = zonasDef.map(({ zona, dianas: defs }) => ({
    zona, acertadas: 0, total: defs.length, puntos: 0,
  }));

  zonasDef.forEach(({ zona, dianas: defs }, indiceZona) => {
    defs.forEach((def, indiceDiana) => {
      const esRosa = def.color === 'rosa';
      const color = esRosa ? COLOR_ROSA : COLOR_CIAN;
      const centro = new THREE.Vector3(...def.pos);
      // Los de varios golpes, más grandes: se leen como "importantes".
      const radio = def.radio * (def.multiple ? 1.22 : 1);
      // Radio de impacto generoso: acertar debe ser fácil de cerca.
      const radioImpacto = THREE.MathUtils.clamp(radio + 0.65, 2.6, 3.8);
      const normalBase = new THREE.Vector3(0, 0, 1); // compatibilidad
      const nudo = centro.clone(); nudo.y -= radio * 1.16;

      // --- Amarre (fijo en el mundo; queda aunque el globo estalle) ---
      if (!def.soporte || def.soporte.tipo === 'ninguno') {
        // Flota libre: móvil o integrado en la escenografía.
      } else if (def.soporte.tipo === 'cuerda') {
        const ancla = new THREE.Vector3(...def.soporte.ancla);
        // Si el ancla está por encima, cuelga de ella; si no, la cuerda
        // lo amarra desde abajo como un globo de feria.
        const enganche = ancla.y > centro.y
          ? centro.clone().add(new THREE.Vector3(0, radio * 1.1, 0))
          : nudo;
        grupo.add(cilindroEntre(ancla, enganche, 0.05, matCuerda));
        const gancho = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), matMadera);
        gancho.position.copy(enganche);
        grupo.add(gancho);
      } else {
        const base = def.soporte.base
          ? new THREE.Vector3(...def.soporte.base)
          : new THREE.Vector3(centro.x, altura(centro.x, centro.z) - 0.4, centro.z);
        // Poste corto de amarre + cuerda hasta el nudo del globo.
        const altoPoste = Math.min(3.2, Math.max(0.6, (nudo.y - base.y) * 0.22));
        const cima = base.clone(); cima.y += altoPoste;
        grupo.add(cilindroEntre(base, cima, 0.22, matMadera));
        grupo.add(cilindroEntre(cima, nudo, 0.045, matCuerda));
        if (def.soporte.boya) {
          const boya = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), matBoya);
          boya.scale.y = 0.62;
          boya.position.copy(base); boya.position.y += 0.25;
          grupo.add(boya);
        }
      }

      // --- Globo: pivote en el centro + oscilante (mecido/giro/pop) ---
      const pivote = new THREE.Group();
      pivote.position.copy(centro);
      const oscilante = new THREE.Group();
      pivote.add(oscilante);
      grupo.add(pivote);

      const tex = texGlobo[def.color + (def.multiple ? 'Multiple' : '')];
      const cuerpo = new THREE.Mesh(
        new THREE.SphereGeometry(radio, 36, 26),
        new THREE.MeshStandardMaterial({
          map: tex, emissive: 0xffffff, emissiveMap: tex,
          emissiveIntensity: 0.42, roughness: 0.32,
        }));
      cuerpo.scale.y = 1.14; // forma de globo, no esfera perfecta
      oscilante.add(cuerpo);
      // Nudo inferior del color exigido.
      const nudoMesh = new THREE.Mesh(
        new THREE.ConeGeometry(radio * 0.2, radio * 0.34, 12),
        new THREE.MeshStandardMaterial({
          color, emissive: color, emissiveIntensity: 0.5, roughness: 0.5,
        }));
      nudoMesh.position.y = -radio * 1.2;
      nudoMesh.rotation.x = Math.PI;
      oscilante.add(nudoMesh);
      // Corona dorada en los de varios golpes + anillo ecuatorial.
      if (def.multiple) {
        const corona = new THREE.Mesh(
          new THREE.TorusGeometry(radio * 0.52, radio * 0.1, 10, 28), matOro);
        corona.position.y = radio * 0.98;
        corona.rotation.x = Math.PI / 2;
        oscilante.add(corona);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const punta = new THREE.Mesh(
            new THREE.ConeGeometry(radio * 0.11, radio * 0.34, 8), matOro);
          punta.position.set(Math.cos(a) * radio * 0.52, radio * 1.16,
            Math.sin(a) * radio * 0.52);
          oscilante.add(punta);
        }
        const anillo = new THREE.Mesh(
          new THREE.TorusGeometry(radio * 1.01, radio * 0.045, 8, 40), matOro);
        anillo.rotation.x = Math.PI / 2;
        oscilante.add(anillo);
      }

      // Destello de impacto (blanco si acierta, rojo si el color falla):
      // esfera apenas mayor que el globo, visible desde cualquier lado.
      const destello = new THREE.Mesh(
        new THREE.SphereGeometry(radio * 1.07, 24, 18),
        new THREE.MeshBasicMaterial({
          color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        }));
      destello.scale.y = 1.14;
      destello.renderOrder = 6;
      oscilante.add(destello);

      // Manchas acumuladas de los golpes parciales sobre la superficie,
      // repartidas en direcciones distintas para verse desde varios lados.
      const manchas = [];
      const direcciones = [[0.7, 0.45, 0.55], [-0.75, 0.2, 0.62], [0.1, 0.75, -0.65]];
      for (let i = 0; i < 3; i++) {
        const dir = new THREE.Vector3(...direcciones[i]).normalize();
        const mancha = new THREE.Mesh(
          new THREE.CircleGeometry(radio * 0.44, 20),
          new THREE.MeshStandardMaterial({
            map: texSalpicadura, color, emissive: color, emissiveIntensity: 0.3,
            transparent: true, opacity: 0.92, roughness: 0.35, depthWrite: false,
          }));
        mancha.position.copy(dir).multiplyScalar(radio * 1.01);
        mancha.position.y *= 1.14;
        mancha.lookAt(mancha.position.clone().add(dir));
        mancha.rotation.z = i * 2.1 + indiceDiana;
        mancha.renderOrder = 5;
        mancha.visible = false;
        oscilante.add(mancha);
        manchas.push(mancha);
      }

      // Pips de progreso en los de varios: 3 esferas en anillo sobre el
      // globo (visibles 360°) que se encienden con cada golpe acertado.
      const pips = [];
      if (def.multiple) {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const pip = new THREE.Mesh(
            new THREE.SphereGeometry(0.36, 14, 10),
            new THREE.MeshStandardMaterial({
              color: 0x4a4038, emissive: color, emissiveIntensity: 0.06, roughness: 0.4,
            }));
          pip.position.set(Math.cos(a) * radio * 0.78, radio * 0.82,
            Math.sin(a) * radio * 0.78);
          oscilante.add(pip);
          pips.push(pip);
        }
      }

      dianas.push({
        zona, indiceZona,
        nombre: def.nombre,
        colorNombre: def.color,
        color,
        tipo: def.multiple ? 'multiple' : 'simple',
        golpesNecesarios: def.multiple ? 3 : 1,
        progreso: 0,
        completada: false,
        centro, centroBase: centro.clone(), movil: def.movil || null, normalBase, radioImpacto,
        pivote, oscilante, destello, manchas, pips,
        fase: (indiceZona * 4 + indiceDiana) * 1.37,
        // Animaciones efímeras (segundos restantes / progreso).
        destelloT: 0, sacudidaT: 0, sacudidaAmp: 0, popT: -1,
      });
    });
  });

  // --- Confeti de pintura al estallar: pool de puntos con velocidad ---
  const MAX_CONFETI = 360;
  const posConfeti = new Float32Array(MAX_CONFETI * 3);
  const colConfeti = new Float32Array(MAX_CONFETI * 3);
  const velConfeti = new Float32Array(MAX_CONFETI * 3);
  const vidaConfeti = new Float32Array(MAX_CONFETI);
  const geoConfeti = new THREE.BufferGeometry();
  geoConfeti.setAttribute('position', new THREE.BufferAttribute(posConfeti, 3));
  geoConfeti.setAttribute('color', new THREE.BufferAttribute(colConfeti, 3));
  const confeti = new THREE.Points(geoConfeti, new THREE.PointsMaterial({
    size: 0.55, vertexColors: true, transparent: true, opacity: 0.95,
    depthWrite: false,
  }));
  confeti.frustumCulled = false;
  confeti.renderOrder = 9;
  grupo.add(confeti);
  let indiceConfeti = 0;
  const _colConfeti = new THREE.Color();
  function estallarConfeti(posicion, color, cantidad) {
    for (let n = 0; n < cantidad; n++) {
      const i = indiceConfeti;
      indiceConfeti = (indiceConfeti + 1) % MAX_CONFETI;
      posConfeti.set([posicion.x, posicion.y, posicion.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * 2 - 0.6;
      const vel = 5 + Math.random() * 9;
      velConfeti.set([
        Math.cos(a) * vel, elev * vel * 0.8 + 3, Math.sin(a) * vel,
      ], i * 3);
      _colConfeti.copy(color).offsetHSL((Math.random() - 0.5) * 0.06, 0,
        (Math.random() - 0.5) * 0.25);
      if (Math.random() < 0.25) _colConfeti.setHex(0xffd23f);
      colConfeti.set([_colConfeti.r, _colConfeti.g, _colConfeti.b], i * 3);
      vidaConfeti[i] = 0.9 + Math.random() * 0.7;
    }
    geoConfeti.attributes.position.needsUpdate = true;
    geoConfeti.attributes.color.needsUpdate = true;
  }
  function animarConfeti(dt) {
    let activo = false;
    for (let i = 0; i < MAX_CONFETI; i++) {
      if (vidaConfeti[i] <= 0) continue;
      activo = true;
      vidaConfeti[i] -= dt;
      velConfeti[i * 3 + 1] -= 9.5 * dt;
      velConfeti[i * 3] *= 1 - dt * 0.7;
      velConfeti[i * 3 + 2] *= 1 - dt * 0.7;
      posConfeti[i * 3] += velConfeti[i * 3] * dt;
      posConfeti[i * 3 + 1] += velConfeti[i * 3 + 1] * dt;
      posConfeti[i * 3 + 2] += velConfeti[i * 3 + 2] * dt;
      if (vidaConfeti[i] <= 0) posConfeti[i * 3 + 1] = -999;
    }
    if (activo) geoConfeti.attributes.position.needsUpdate = true;
  }

  // --- Puntos flotantes: pool de sprites de texto (+100, +50...) ---
  const MAX_FLOTANTES = 12;
  const flotantes = [];
  for (let i = 0; i < MAX_FLOTANTES; i++) {
    const lienzo = document.createElement('canvas');
    lienzo.width = 256; lienzo.height = 128;
    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textura, transparent: true, opacity: 0, depthWrite: false,
    }));
    sprite.scale.set(6.4, 3.2, 1);
    sprite.renderOrder = 10;
    sprite.visible = false;
    grupo.add(sprite);
    flotantes.push({ sprite, lienzo, textura, vida: 0 });
  }
  let indiceFlotante = 0;
  function mostrarPuntos(posicion, puntos, colorNombre) {
    const f = flotantes[indiceFlotante];
    indiceFlotante = (indiceFlotante + 1) % MAX_FLOTANTES;
    const g = f.lienzo.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.textAlign = 'center';
    g.font = 'bold 68px Georgia, serif';
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(42,26,5,0.9)';
    g.strokeText('+' + puntos, 128, 84);
    g.fillStyle = colorNombre === 'rosa' ? '#ff8fbc' : '#7fe6ff';
    g.fillText('+' + puntos, 128, 84);
    f.textura.needsUpdate = true;
    f.sprite.position.copy(posicion);
    f.sprite.position.y += 2.6;
    f.sprite.material.opacity = 1;
    f.sprite.visible = true;
    f.vida = 1.4;
  }

  function actualizarPips(d) {
    d.pips.forEach((pip, i) => {
      const encendido = i < d.progreso;
      pip.material.emissiveIntensity = encendido ? 1.6 : 0.06;
      pip.material.color.setHex(encendido ? 0xfffaf0 : 0x4a4038);
      pip.scale.setScalar(encendido ? 1.25 : 1);
    });
  }

  // Impacto de una bola: punto (Vector3) y color (THREE.Color de la
  // bola). Devuelve null si no toca ninguna diana activa, o el impacto
  // { punto, normal, diana: {zona, nombre, colorNombre, tipo, progreso,
  //   golpesNecesarios}, resultado: 'parcial'|'completa'|'color', puntos }.
  const _desplazamiento = new THREE.Vector3();
  function impacto(punto, color) {
    let elegida = null, mejorD = Infinity;
    for (const d of dianas) {
      if (d.completada) continue;
      const dist = punto.distanceTo(d.centro);
      if (dist <= d.radioImpacto && dist < mejorD) {
        mejorD = dist;
        elegida = d;
      }
    }
    if (!elegida) return null;
    const d = elegida;

    // Normal radial del globo en el punto de impacto: la salpicadura
    // sale hacia quien disparó desde cualquier ángulo.
    _desplazamiento.copy(punto).sub(d.centro);
    if (_desplazamiento.lengthSq() < 0.04) _desplazamiento.set(0, 1, 0);
    const normal = _desplazamiento.clone().normalize();

    // ¿Color correcto? Rosa tiene r>b; cian, b>r.
    const col = color && color.isColor ? color : new THREE.Color(color);
    const colorBola = col.r > col.b ? 'rosa' : 'cian';

    let resultado, puntos = 0;
    if (colorBola !== d.colorNombre) {
      resultado = 'color';
      d.destello.material.color.setHex(0xff2a1e);
      d.destelloT = 1;
      d.sacudidaT = 1;
      d.sacudidaAmp = 0.16; // sacudida fuerte y distinta
    } else {
      d.progreso++;
      puntos = d.tipo === 'multiple'
        ? PUNTOS_MULTIPLE[d.progreso - 1]
        : PUNTOS_SIMPLE;
      resultado = d.progreso >= d.golpesNecesarios ? 'completa' : 'parcial';
      d.destello.material.color.setHex(0xffffff);
      d.destelloT = 1;
      d.sacudidaT = 1;
      d.sacudidaAmp = resultado === 'completa' ? 0.05 : 0.09;
      // Mancha acumulada visible (en la simple, durante el pop).
      const mancha = d.manchas[Math.min(d.progreso, 3) - 1];
      if (mancha) mancha.visible = true;
      actualizarPips(d);
      resumenZonas[d.indiceZona].puntos += puntos;
      mostrarPuntos(d.centro, puntos, d.colorNombre);
      if (resultado === 'completa') {
        d.completada = true;
        d.popT = 0;
        resumenZonas[d.indiceZona].acertadas++;
        // Estallido de globo: confeti de pintura del color exigido.
        estallarConfeti(d.centro, d.color, d.tipo === 'multiple' ? 90 : 60);
      } else {
        estallarConfeti(punto, d.color, 18);
      }
    }

    return {
      punto: punto.clone(),
      normal,
      diana: {
        zona: d.zona,
        nombre: d.nombre,
        colorNombre: d.colorNombre,
        tipo: d.tipo,
        progreso: d.progreso,
        golpesNecesarios: d.golpesNecesarios,
      },
      resultado,
      puntos,
    };
  }

  function animar(t, dt) {
    const paso = dt || 0.016;
    for (const d of dianas) {
      if (d.popT >= 0) {
        // Pop al completarse: crece un instante y se encoge hasta caer.
        d.popT += paso / 0.5;
        if (d.popT >= 1) {
          d.popT = -1;
          d.pivote.visible = false;
          d.oscilante.scale.setScalar(1);
        } else {
          const f = d.popT;
          const crece = 1 + Math.sin(Math.min(f * 1.6, 1) * Math.PI) * 0.38;
          const encoge = 1 - THREE.MathUtils.smoothstep(f, 0.55, 1);
          d.oscilante.scale.setScalar(Math.max(crece * encoge, 0.001));
          d.oscilante.rotation.z = Math.sin(f * Math.PI) * 0.35;
        }
        continue;
      }
      if (d.completada) continue;
      // Dianas móviles: vaivén (estandarte) o trayecto ida/vuelta
      // suave (silla del telesilla, cuervo con diana colgante).
      if (d.movil) {
        const m = d.movil;
        const f = ((t / (m.periodo || 12)) + (m.fase || 0)) % 1;
        if (m.tipo === 'trayecto') {
          const vaiven = 0.5 - 0.5 * Math.cos(f * Math.PI * 2);
          d.centro.set(
            m.desde[0] + (m.hasta[0] - m.desde[0]) * vaiven,
            m.desde[1] + (m.hasta[1] - m.desde[1]) * vaiven,
            m.desde[2] + (m.hasta[2] - m.desde[2]) * vaiven);
        } else {
          const eje = m.eje || [1, 0, 0];
          const desp = Math.sin(f * Math.PI * 2) * (m.amplitud || 3);
          d.centro.copy(d.centroBase).add(new THREE.Vector3(
            eje[0] * desp, eje[1] * desp, eje[2] * desp));
        }
        d.pivote.position.copy(d.centro);
      }
      // Mecido de globo con el viento y giro lento sobre su eje: las
      // franjas se leen desde cualquier lado y el giro da vida.
      d.pivote.position.y = d.centro.y + Math.sin(t * 0.8 + d.fase) * 0.3;
      d.pivote.position.x = d.centro.x + Math.sin(t * 0.55 + d.fase * 1.7) * 0.18;
      let giroZ = Math.sin(t * 0.9 + d.fase) * 0.07;
      const giroX = Math.sin(t * 0.7 + d.fase * 1.3) * 0.05;
      d.oscilante.rotation.y = t * 0.22 + d.fase;
      let desplazamientoX = 0;
      if (d.sacudidaT > 0) {
        d.sacudidaT = Math.max(0, d.sacudidaT - paso / 0.45);
        const decae = d.sacudidaT * d.sacudidaT;
        giroZ += Math.sin(t * 42 + d.fase) * d.sacudidaAmp * decae;
        desplazamientoX = Math.sin(t * 38 + d.fase) * d.sacudidaAmp * 2.2 * decae;
      }
      d.oscilante.rotation.x = giroX;
      d.oscilante.rotation.z = giroZ;
      d.oscilante.position.x = desplazamientoX;
      if (d.destelloT > 0) {
        d.destelloT = Math.max(0, d.destelloT - paso / 0.35);
        d.destello.material.opacity = d.destelloT * 0.75;
      }
    }
    animarConfeti(paso);
    // Puntos flotantes: suben y se desvanecen.
    for (const f of flotantes) {
      if (f.vida <= 0) continue;
      f.vida -= paso;
      f.sprite.position.y += paso * 3.6;
      f.sprite.material.opacity = Math.min(1, f.vida / 0.7);
      if (f.vida <= 0) f.sprite.visible = false;
    }
  }

  function reiniciar() {
    for (const d of dianas) {
      d.progreso = 0;
      d.completada = false;
      d.popT = -1;
      d.destelloT = 0;
      d.sacudidaT = 0;
      d.pivote.visible = true;
      d.centro.copy(d.centroBase);
      d.pivote.position.copy(d.centro);
      d.oscilante.scale.setScalar(1);
      d.oscilante.rotation.set(0, 0, 0);
      d.oscilante.position.x = 0;
      d.destello.material.opacity = 0;
      d.manchas.forEach((m) => { m.visible = false; });
      actualizarPips(d);
    }
    resumenZonas.forEach((z) => { z.acertadas = 0; z.puntos = 0; });
    flotantes.forEach((f) => { f.vida = 0; f.sprite.visible = false; });
    vidaConfeti.fill(0);
    for (let i = 0; i < MAX_CONFETI; i++) posConfeti[i * 3 + 1] = -999;
    geoConfeti.attributes.position.needsUpdate = true;
  }

  function resumen() {
    return resumenZonas.map((z) => ({ ...z }));
  }

  return {
    grupo, animar, impacto, reiniciar, resumen,
    totalDianas: dianas.length, totalGlobos: dianas.length,
  };
}

// Nombre nuevo del elemento (globos 360°); crearDianas se mantiene
// como alias por compatibilidad con el resto de módulos.
export const crearGlobos = crearDianas;
