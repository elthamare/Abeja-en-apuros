import * as THREE from 'three';
import { crearAbeja } from './abeja.js';
import { crearCamino } from './camino.js';
import { MUNDOS } from './mundos.js';
import { crearSonido } from './sonido.js';
import { crearPintura, COLOR_IZQUIERDA, COLOR_DERECHA, VELOCIDAD_BOLA, GRAVEDAD_BOLA } from './pintura.js';
import { crearDianas } from './dianas.js';

// Abeja en apuros V0: vuelo sobre raíles en WebXR (Quest 3) con fallback
// de escritorio. Rig de vuelo -> cámara del visor dentro (mirada libre).

const overlay = document.getElementById('overlay');
const estado = document.getElementById('estado');
const hud = document.getElementById('hud');
const btnVr = document.getElementById('btn-vr');
const btnEscritorio = document.getElementById('btn-escritorio');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const escena = new THREE.Scene();
escena.background = new THREE.Color(0xf2a56b); // nunca negro tras el horizonte
escena.fog = new THREE.Fog(0xf2a56b, 60, 560); // niebla cálida: funde el límite de dibujo

// envMap procedural (gradiente atardecer equirectangular en canvas):
// reflejos coherentes en rocío, ojos, alas y pétalos sin HDR externo.
function crearEnvMap() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3d3a7a');
  grad.addColorStop(0.42, '#c95f6e');
  grad.addColorStop(0.55, '#ffb36b');
  grad.addColorStop(0.62, '#7a8f4a');
  grad.addColorStop(1, '#2e4a26');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  // Mancha del sol bajo.
  const sol = g.createRadialGradient(150, 138, 2, 150, 138, 70);
  sol.addColorStop(0, 'rgba(255,240,200,1)');
  sol.addColorStop(0.25, 'rgba(255,190,110,0.85)');
  sol.addColorStop(1, 'rgba(255,150,70,0)');
  g.fillStyle = sol;
  g.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
escena.environment = crearEnvMap();

const camara = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 2400);

// Rig: sigue el camino; la cámara (visor) va dentro con mirada libre.
const rig = new THREE.Group();
rig.add(camara);
escena.add(rig);
// En VR la cámara nace en el origen del rig a altura de ojos; el jugador va
// sentado sobre la abeja, así que bajamos el punto de vista al lomo.
camara.position.set(0, 0.82, -0.32); // asiento adelantado y alto (escritorio; en VR manda el visor)

const sonido = crearSonido();

// --- Mundos intercambiables: prado -> castillo -> nieve ---
// Cada mundo trae escenario, camino, dianas y ambiente; la puntuación
// es independiente por mundo y al final del tercero se suma el total.
let indiceMundo = 0;
let mundo = null; // definición de MUNDOS
let escenario = null, dianas = null, pintura = null, camino = null;
let hitosOrdenados = [], indiceHito = 1, hitoActual = '', distanciaHito = 0;
const resultados = []; // total de cada mundo completado, en orden

function cargarMundo(indice) {
  if (escenario) {
    escena.remove(escenario.grupo);
    escena.remove(dianas.grupo);
    escena.remove(pintura.grupo);
  }
  indiceMundo = indice;
  mundo = MUNDOS[indice];
  escenario = mundo.crearEscenario();
  escena.add(escenario.grupo);
  camino = crearCamino(mundo.camino || {});
  dianas = crearDianas(mundo.dianas || undefined, {
    ruta: camino.ruta,
    alturaSuelo: escenario.alturaSuelo,
  });
  escena.add(dianas.grupo);
  pintura = crearPintura(escenario, alImpactarPintura,
    (punto, color) => dianas.impacto(punto, color));
  escena.add(pintura.grupo);
  const amb = mundo.ambiente;
  escena.background = new THREE.Color(amb.fondo);
  escena.fog = new THREE.Fog(amb.niebla, amb.nieblaCerca, amb.nieblaLejos);
  renderer.toneMappingExposure = amb.exposicion;
  sonido.setMundo(mundo.id);
  hitosOrdenados = [...camino.hitos]
    .map((h) => ({ nombre: h.nombre, offset: ((h.u - camino.inicioU + 1) % 1) * camino.longitud }))
    .sort((a, b) => a.offset - b.offset);
}

// Abeja bajo el jugador, fija respecto al rig (referencia anti-mareo).
const abeja = crearAbeja();
// Asiento adelantado sobre el tórax/cabeza: la abeja va más baja y
// retrasada respecto al jugador, así las alas (en el tórax) quedan
// abajo y a los lados, sin tapar el centro; cabeza y antenas siguen
// visibles abajo como referencia anti-mareo.
abeja.grupo.position.set(0, -0.8, 0.24);
abeja.grupo.scale.setScalar(1.08);
rig.add(abeja.grupo);

// --- Viñeta anti-mareo: plano con textura radial pegado a la cámara ---
function texturaVineta() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 70, 128, 128, 150);
  grad.addColorStop(0, 'rgba(10,5,18,0)');
  grad.addColorStop(1, 'rgba(10,5,18,0.92)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const vineta = new THREE.Mesh(
  new THREE.PlaneGeometry(2.4, 2.4),
  new THREE.MeshBasicMaterial({
    map: texturaVineta(), transparent: true, opacity: 0,
    depthTest: false, depthWrite: false,
  })
);
vineta.position.z = -0.6;
vineta.renderOrder = 999;
camara.add(vineta);

// --- Cartel flotante de bienvenida / vuelta completa (canvas -> textura) ---
function crearCartel() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 320;
  const textura = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 0.8),
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false })
  );
  mesh.visible = false;
  let temporizador = 0, duracion = 0, edad = 0;
  function mostrar(titulo, subtitulo, segundos = 4) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 320);
    g.fillStyle = 'rgba(26,16,38,0.72)';
    g.beginPath(); g.roundRect(12, 12, 1000, 296, 42); g.fill();
    g.strokeStyle = 'rgba(255,210,63,0.8)'; g.lineWidth = 5; g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = 'bold 92px Georgia, serif';
    g.fillText(titulo, 512, 140);
    g.fillStyle = '#f4ead5';
    g.font = '52px Georgia, serif';
    g.fillText(subtitulo, 512, 232);
    textura.needsUpdate = true;
    mesh.visible = true;
    mesh.material.opacity = 1;
    temporizador = segundos;
    duracion = segundos;
    edad = 0;
  }
  function actualizar(dt) {
    if (temporizador > 0) {
      temporizador -= dt;
      edad += dt;
      // Aparece centrado y enseguida sube a la parte superior, donde
      // se desvanece sin tapar el vuelo ni las dianas.
      const subida = THREE.MathUtils.smoothstep(edad, 0.65, 1.5);
      mesh.position.y = 0.95 + subida * 0.95;
      mesh.material.opacity = temporizador < 0.7
        ? Math.max(0, temporizador / 0.7) : 1;
      if (temporizador <= 0) mesh.visible = false;
    }
  }
  return { mesh, mostrar, actualizar };
}
const cartel = crearCartel();
cartel.mesh.position.set(0, 0.95, -3.4);
rig.add(cartel.mesh);

// Estelas de velocidad alrededor de la cámara: sensación de motion
// blur sin postproceso estéreo (inviable en Quest sin romper el
// framerate). Puntos alargados que pasan junto a ti en maniobras.
const N_ESTELAS = 130;
const posEstelas = new Float32Array(N_ESTELAS * 3);
for (let i = 0; i < N_ESTELAS; i++) {
  const ang = Math.random() * Math.PI * 2;
  const radio = 2.2 + Math.random() * 5;
  posEstelas[i * 3] = Math.cos(ang) * radio;
  posEstelas[i * 3 + 1] = Math.sin(ang) * radio * 0.7;
  posEstelas[i * 3 + 2] = -Math.random() * 26;
}
const geoEstelas = new THREE.BufferGeometry();
geoEstelas.setAttribute('position', new THREE.BufferAttribute(posEstelas, 3));
// Textura redonda con degradado suave: sin ella los puntos se leen
// como cuadrados duros; con ella son motas leves de velocidad.
function texturaMotaSuave() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,240,214,0.85)');
  grad.addColorStop(0.35, 'rgba(255,230,196,0.32)');
  grad.addColorStop(1, 'rgba(255,230,196,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const matEstelas = new THREE.PointsMaterial({
  color: 0xffe6c4, size: 0.085, map: texturaMotaSuave(),
  transparent: true, opacity: 0, depthWrite: false,
  blending: THREE.AdditiveBlending, sizeAttenuation: true,
});
const estelas = new THREE.Points(geoEstelas, matEstelas);
estelas.frustumCulled = false;
rig.add(estelas);
function actualizarEstelas(dt, velocidad, intensidad) {
  const avance = velocidad * dt * 1.6;
  for (let i = 0; i < N_ESTELAS; i++) {
    posEstelas[i * 3 + 2] += avance;
    if (posEstelas[i * 3 + 2] > 2) posEstelas[i * 3 + 2] -= 28;
  }
  geoEstelas.attributes.position.needsUpdate = true;
  const objetivo = Math.max(0, (velocidad - 9) / 7) * 0.16 + intensidad * 0.14;
  matEstelas.opacity += (Math.min(0.24, objetivo) - matEstelas.opacity) * Math.min(1, dt * 3);
}

// --- Estado del vuelo ---
let volando = false;
let distancia = 0;
let recorrido = 0; // metros volados desde la salida
let vueltas = 0;
let tiempo = 0;

// --- Puntuación de dianas ---
// Fórmula: puntos base de dianas (1 golpe 100; varios 50+50+150=250)
// menos 25 por acierto de color equivocado, más bonus de precisión
// de hasta el 50 % del base según ratio aciertos/disparos:
//   total = base + round(base * 0.5 * aciertos/disparos)
const marcador = { disparos: 0, aciertos: 0, base: 0, penalizaciones: 0 };
let vueltaTerminada = false;
let tonelAnunciado = false;
function puntosTotales() {
  const base = Math.max(0, marcador.base - marcador.penalizaciones);
  const ratio = marcador.disparos > 0 ? marcador.aciertos / marcador.disparos : 0;
  return { base, ratio, bonus: Math.round(base * 0.5 * ratio),
    puntosDianas: marcador.base, penalizaciones: marcador.penalizaciones,
    total: base + Math.round(base * 0.5 * ratio) };
}
function alImpactarPintura(impacto) {
  if (!impacto || !impacto.diana) { sonido.salpicadura(); return; }
  if (impacto.resultado === 'color') {
    marcador.penalizaciones += 25;
    sonido.colorEquivocado();
    hud.textContent = '🎯 Color equivocado: −25 · usa ' +
      (impacto.diana.colorNombre || 'el color de la diana');
    return;
  }
  marcador.aciertos++;
  marcador.base += impacto.puntos || 0;
  sonido.salpicadura();
  sonido.diana(impacto.resultado === 'completa');
  hud.textContent = '🎯 +' + (impacto.puntos || 0) + ' · ' +
    marcador.aciertos + ' aciertos / ' + marcador.disparos + ' disparos';
}
function prepararVuelo(titulo) {
  marcador.disparos = 0; marcador.aciertos = 0;
  marcador.base = 0; marcador.penalizaciones = 0;
  dianas.reiniciar();
  vueltaTerminada = false;
  tonelAnunciado = false;
  pantallaFinal.mesh.visible = false;
  distancia = camino.inicioU * camino.longitud;
  recorrido = 0; vueltas = 0; indiceHito = 1;
  hitoActual = hitosOrdenados[0].nombre;
  distanciaHito = hitosOrdenados[indiceHito].offset;
  volando = true;
  cartel.mostrar(titulo, mundo.subtitulo, 4);
  hud.textContent = '🐝 ' + mundo.nombre;
  hud.classList.add('visible');
}
function reiniciarPartida() {
  prepararVuelo('🐝 ¡Otra vuelta!');
}
function continuarMundo() {
  // Guarda el total del mundo terminado y pasa al siguiente; tras el
  // tercero, Continuar vuelve al prado con la cuenta a cero.
  resultados[indiceMundo] = puntosTotales().total;
  if (indiceMundo >= MUNDOS.length - 1) {
    resultados.length = 0;
    cargarMundo(0);
  } else {
    cargarMundo(indiceMundo + 1);
  }
  sonido.zumbido(1.8, 12);
  prepararVuelo('🐝 ' + mundo.nombre);
}

// --- Pantalla final de vuelta: estadísticas por zona y globales ---
function crearPantallaFinal() {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 1125;
  const textura = new THREE.CanvasTexture(c);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 3.02),
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false }));
  mesh.position.set(0, 0.72, -4.6);
  mesh.visible = false;
  mesh.renderOrder = 50;
  // Botones 3D seleccionables con rayo de mando / clic en escritorio.
  function boton(texto, x) {
    const bc = document.createElement('canvas');
    bc.width = 640; bc.height = 170;
    const texturaBoton = new THREE.CanvasTexture(bc);
    texturaBoton.colorSpace = THREE.SRGBColorSpace;
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.43),
      new THREE.MeshBasicMaterial({ map: texturaBoton,
        transparent: true, depthWrite: false }));
    b.position.set(x, -1.18, 0.02);
    b.renderOrder = 51;
    mesh.add(b);
    b.userData.setTexto = (nuevoTexto) => {
      const g = bc.getContext('2d');
      g.clearRect(0, 0, 640, 170);
      g.fillStyle = '#ffd23f';
      g.beginPath(); g.roundRect(8, 8, 624, 154, 77); g.fill();
      g.fillStyle = '#2a1a05';
      g.font = 'bold 62px Georgia, serif';
      g.textAlign = 'center';
      g.fillText(nuevoTexto, 320, 108);
      texturaBoton.needsUpdate = true;
    };
    b.userData.setTexto(texto);
    return b;
  }
  const btnRepetir = boton('↻ Repetir', -0.95);
  const btnContinuar = boton('Continuar →', 0.95);
  function mostrar() {
    const g = c.getContext('2d');
    const { base, ratio, bonus, total, puntosDianas, penalizaciones } = puntosTotales();
    const zonas = dianas.resumen();
    const acertadas = zonas.reduce((n, z) => n + z.acertadas, 0);
    const totalDianas = zonas.reduce((n, z) => n + z.total, 0);
    g.clearRect(0, 0, 1600, 1125);
    g.fillStyle = 'rgba(24,14,36,0.94)';
    g.beginPath(); g.roundRect(12, 12, 1576, 1101, 54); g.fill();
    g.strokeStyle = 'rgba(255,210,63,0.9)'; g.lineWidth = 7; g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = 'bold 78px Georgia, serif';
    g.fillText('🏁 ' + mundo.nombre, 800, 104);
    // Total protagonista, lo primero que se lee.
    g.fillStyle = '#ffffff';
    g.font = 'bold 168px Georgia, serif';
    g.fillText(total + ' puntos', 800, 268);
    g.fillStyle = '#ffe9a8';
    g.font = 'bold 54px Georgia, serif';
    g.fillText(acertadas + ' de ' + totalDianas + ' dianas · Precisión ' +
      Math.round(ratio * 100) + ' %', 800, 344);
    // Desglose por zona en dos columnas, letra grande y contraste alto.
    g.font = '50px Georgia, serif';
    zonas.forEach((z, i) => {
      const x = i % 2 === 0 ? 410 : 1190;
      const y = 448 + Math.floor(i / 2) * 82;
      g.fillStyle = '#f4ead5';
      g.fillText(z.zona.replace('La ', '').replace('El ', ''), x, y);
      g.fillStyle = z.acertadas === z.total ? '#8fe388' : '#ffd23f';
      g.font = 'bold 54px Georgia, serif';
      g.fillText(z.acertadas + '/' + z.total + ' · ' + z.puntos + ' pts', x, y + 58);
      g.font = '50px Georgia, serif';
    });
    // Cómo se calcula, en lenguaje simple y paso a paso.
    let y = 748;
    g.fillStyle = '#e8dcc0';
    g.font = '48px Georgia, serif';
    g.fillText('Dianas: ' + puntosDianas + ' pts' +
      (penalizaciones ? '  −  color equivocado: ' + penalizaciones + ' pts' : '') +
      '  =  ' + base + ' pts', 800, y);
    y += 68;
    g.fillText('Bonus de precisión: +' + bonus + ' pts  (' +
      marcador.aciertos + ' aciertos de ' + marcador.disparos +
      ' disparos; acierta todo y suma un 50 % más)', 800, y);
    y += 68;
    g.fillStyle = '#ffffff';
    g.font = 'bold 56px Georgia, serif';
    g.fillText(base + ' + ' + bonus + ' = ' + total + ' puntos', 800, y);
    // Total acumulado de los mundos completados (este incluido).
    const acumulado = resultados.reduce((n, v, i) =>
      n + (i === indiceMundo ? total : (v || 0)), 0) +
      (resultados[indiceMundo] === undefined ? total : 0);
    const esUltimo = indiceMundo >= MUNDOS.length - 1;
    g.fillStyle = '#ffe9a8';
    g.font = 'bold 52px Georgia, serif';
    g.fillText(esUltimo
      ? '🏆 TOTAL DE LOS TRES MUNDOS: ' + acumulado + ' puntos'
      : 'Acumulado hasta ahora: ' + acumulado + ' puntos', 800, 956);
    btnContinuar.userData.setTexto(esUltimo ? '↻ Al prado' : 'Continuar →');
    g.font = '40px Georgia, serif';
    g.fillStyle = '#c9b995';
    g.fillText('Apunta a un botón y pulsa el gatillo', 800, 1024);
    textura.needsUpdate = true;
    mesh.visible = true;
  }
  return { mesh, mostrar, btnRepetir, btnContinuar };
}
const pantallaFinal = crearPantallaFinal();
rig.add(pantallaFinal.mesh);

let mundoInicial = 0;
document.querySelectorAll('[data-mundo]').forEach((botonMundo) => {
  botonMundo.addEventListener('click', () => {
    mundoInicial = Number(botonMundo.dataset.mundo) || 0;
    document.querySelectorAll('[data-mundo]').forEach((b) =>
      b.classList.toggle('elegido', b === botonMundo));
    if (!volando && indiceMundo !== mundoInicial) cargarMundo(mundoInicial);
  });
});
cargarMundo(0); // fondo de la portada y estado inicial

function empezarVuelo() {
  if (volando) return;
  overlay.classList.add('oculto');
  sonido.asegurar();
  sonido.iniciarMusica();
  resultados.length = 0;
  if (indiceMundo !== mundoInicial) cargarMundo(mundoInicial);
  sonido.zumbido(1.8, 12); // zumbido corto de despegue
  prepararVuelo('🐝 ' + mundo.nombre);
}

// --- Disparo de pintura con ambos mandos ---
// Un color por mano (rosa izquierda, cian derecha), guía fina y tenue
// que insinúa la curva balística de la bola, y cadencia tranquila:
// una bola cada CADENCIA_DISPARO por mano, como lanzar pintura, no
// una ametralladora. Sin temblor de cámara: mareaba.
const CADENCIA_DISPARO = 0.62; // s entre bolas de la misma mano

const velocidadVuelo = new THREE.Vector3();
const _origen = new THREE.Vector3(), _direccion = new THREE.Vector3(),
  _cuat = new THREE.Quaternion();
function dispararDesde(objeto, color) {
  objeto.getWorldPosition(_origen);
  objeto.getWorldQuaternion(_cuat);
  _direccion.set(0, 0, -1).applyQuaternion(_cuat);
  pintura.disparar(_origen.clone().addScaledVector(_direccion, 0.4),
    _direccion.clone(), color, velocidadVuelo);
  sonido.disparo();
  if (volando && !vueltaTerminada) marcador.disparos++;
}
function lineaApuntado(color) {
  // Guía curva muy tenue: sigue la trayectoria balística prevista
  // (velocidad de salida + inercia del vuelo + caída suave) y se
  // desvanece, sin punto al final: solo insinúa dónde caerá la bola.
  // Las posiciones se recalculan cada frame en actualizarGuia().
  const SEG = 22;
  const geo = new THREE.BufferGeometry();
  const puntos = new Float32Array((SEG + 1) * 3);
  const colores = [];
  for (let i = 0; i <= SEG; i++) {
    const f = i / SEG;
    puntos[i * 3 + 2] = -f * 17;
    const brillo = Math.pow(1 - f, 1.7) * 0.42;
    colores.push(color.r * brillo, color.g * brillo, color.b * brillo);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(puntos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3));
  const linea = new THREE.Line(geo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  linea.frustumCulled = false;
  linea.userData.segmentos = SEG;
  return linea;
}
const _puntoGuia = new THREE.Vector3(), _velGuia = new THREE.Vector3(),
  _localGuia = new THREE.Vector3();
function actualizarGuia(estadoMando) {
  const linea = estadoMando.linea;
  if (!linea) return;
  const mando = estadoMando.mando;
  mando.getWorldPosition(_origen);
  mando.getWorldQuaternion(_cuat);
  _direccion.set(0, 0, -1).applyQuaternion(_cuat);
  // Misma salida que dispararDesde: un poco por delante de la mano,
  // velocidad de la bola más la inercia del vuelo, caída GRAVEDAD_BOLA.
  _puntoGuia.copy(_origen).addScaledVector(_direccion, 0.4);
  _velGuia.copy(_direccion).multiplyScalar(VELOCIDAD_BOLA).add(velocidadVuelo);
  const pos = linea.geometry.attributes.position;
  const SEG = linea.userData.segmentos;
  const DURACION = 0.5; // s de trayectoria insinuada (~26 m)
  const paso = DURACION / SEG;
  for (let i = 0; i <= SEG; i++) {
    if (i > 0) {
      _velGuia.y -= GRAVEDAD_BOLA * paso;
      _puntoGuia.addScaledVector(_velGuia, paso);
    }
    // La línea cuelga del mando: pasar el punto de mundo a su espacio.
    _localGuia.copy(_puntoGuia);
    mando.worldToLocal(_localGuia);
    pos.setXYZ(i, _localGuia.x, _localGuia.y, _localGuia.z);
  }
  pos.needsUpdate = true;
}
const mandos = [];
for (let i = 0; i < 2; i++) {
  const mando = renderer.xr.getController(i);
  const estadoMando = {
    mando, color: i === 0 ? COLOR_IZQUIERDA : COLOR_DERECHA,
    fuente: null, enfriamiento: 0, linea: null,
  };
  mando.addEventListener('connected', (ev) => {
    estadoMando.fuente = ev.data;
    const esIzquierda = ev.data.handedness === 'left';
    estadoMando.color = esIzquierda ? COLOR_IZQUIERDA : COLOR_DERECHA;
    if (estadoMando.linea) mando.remove(estadoMando.linea);
    estadoMando.linea = lineaApuntado(estadoMando.color);
    mando.add(estadoMando.linea);
    // Bolita de pintura en la mano, del color que dispara.
    const bolita = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 9),
      new THREE.MeshStandardMaterial({
        color: estadoMando.color, emissive: estadoMando.color,
        emissiveIntensity: 0.6, roughness: 0.3,
      }));
    bolita.position.set(0, -0.02, -0.06);
    mando.add(bolita);
  });
  mando.addEventListener('disconnected', () => { estadoMando.fuente = null; });
  mando.addEventListener('selectstart', () => {
    // Solo para elegir en la pantalla final. El disparo lo hace
    // actualizarMandos() leyendo el gatillo: si también disparara
    // aquí, saldrían dos bolas seguidas (selectstart + frame).
    if (vueltaTerminada) elegirEnPantallaFinal(mando);
  });
  rig.add(mando);
  mandos.push(estadoMando);
}
function actualizarMandos(dt) {
  mandos.forEach((estadoMando) => {
    estadoMando.enfriamiento = Math.max(0, estadoMando.enfriamiento - dt);
    actualizarGuia(estadoMando);
    const gamepad = estadoMando.fuente && estadoMando.fuente.gamepad;
    const gatillo = !!(gamepad && gamepad.buttons[0] && gamepad.buttons[0].pressed);
    // Cadencia tranquila por mano: el primer toque dispara al instante
    // y mantener el gatillo repite cada CADENCIA_DISPARO, sin rebotes
    // ni dobles bolas aunque se suelte y se vuelva a apretar rápido.
    if (volando && !vueltaTerminada && gatillo
        && estadoMando.enfriamiento <= 0) {
      dispararDesde(estadoMando.mando, estadoMando.color);
      estadoMando.enfriamiento = CADENCIA_DISPARO;
    }
  });
}

const _rayo = new THREE.Raycaster();
function elegirEnPantallaFinal(objeto) {
  objeto.getWorldPosition(_origen);
  objeto.getWorldQuaternion(_cuat);
  _direccion.set(0, 0, -1).applyQuaternion(_cuat);
  _rayo.set(_origen, _direccion);
  const tocados = _rayo.intersectObjects(
    [pantallaFinal.btnRepetir, pantallaFinal.btnContinuar], false);
  if (tocados.length && tocados[0].object === pantallaFinal.btnRepetir) {
    reiniciarPartida();
  } else if (tocados.length) {
    continuarMundo();
  }
}

// --- WebXR ---
let xrSoportado = false;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    xrSoportado = ok;
    estado.textContent = ok
      ? 'WebXR listo: pulsa «Entrar en VR».'
      : 'Este navegador no ofrece VR inmersiva; prueba en pantalla.';
    btnVr.disabled = !ok;
  }).catch(() => {
    estado.textContent = 'WebXR no disponible; prueba en pantalla.';
    btnVr.disabled = true;
  });
} else {
  estado.textContent = 'WebXR no disponible en este navegador; prueba en pantalla.';
  btnVr.disabled = true;
}

btnVr.addEventListener('click', async () => {
  if (!xrSoportado) return;
  try {
    const sesion = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor'],
    });
    await renderer.xr.setSession(sesion);
    empezarVuelo();
    sesion.addEventListener('end', () => {
      overlay.classList.remove('oculto');
      hud.classList.remove('visible');
    });
  } catch (err) {
    estado.textContent = 'No se pudo iniciar VR: ' + err.message;
  }
});

// --- Fallback escritorio: arrastrar para mirar ---
let mirando = false, ultimoX = 0, ultimoY = 0, yaw = 0, pitch = 0;
let clicT = 0, clicX = 0, clicY = 0;
const ultimoDisparoEscritorio = { izquierda: 0, derecha: 0 };
btnEscritorio.addEventListener('click', empezarVuelo);
renderer.domElement.addEventListener('pointerdown', (ev) => {
  mirando = true; ultimoX = ev.clientX; ultimoY = ev.clientY;
  clicT = performance.now(); clicX = ev.clientX; clicY = ev.clientY;
});
window.addEventListener('pointerup', (ev) => {
  mirando = false;
  // Clic corto sin arrastrar = disparo de prueba en escritorio
  // (mitad izquierda rosa, derecha cian, como las manos).
  if (vueltaTerminada && !renderer.xr.isPresenting
      && performance.now() - clicT < 400) {
    // Rayo desde el punto exacto del clic en pantalla.
    const ndc = new THREE.Vector2(
      (ev.clientX / window.innerWidth) * 2 - 1,
      -(ev.clientY / window.innerHeight) * 2 + 1);
    _rayo.setFromCamera(ndc, camara);
    const tocados = _rayo.intersectObjects(
      [pantallaFinal.btnRepetir, pantallaFinal.btnContinuar], false);
    if (tocados.length && tocados[0].object === pantallaFinal.btnRepetir) {
      reiniciarPartida();
    } else if (tocados.length) {
      continuarMundo();
    }
  } else if (volando && !renderer.xr.isPresenting
      && performance.now() - clicT < 260
      && Math.hypot(ev.clientX - clicX, ev.clientY - clicY) < 7) {
    const esIzquierda = ev.clientX < window.innerWidth / 2;
    const ahora = performance.now();
    const ultimo = esIzquierda ? ultimoDisparoEscritorio.izquierda
      : ultimoDisparoEscritorio.derecha;
    if (ahora - ultimo >= CADENCIA_DISPARO * 1000) {
      if (esIzquierda) ultimoDisparoEscritorio.izquierda = ahora;
      else ultimoDisparoEscritorio.derecha = ahora;
      dispararDesde(camara, esIzquierda ? COLOR_IZQUIERDA : COLOR_DERECHA);
    }
  }
});
window.addEventListener('pointermove', (ev) => {
  if (!mirando || renderer.xr.isPresenting) return;
  yaw -= (ev.clientX - ultimoX) * 0.0035;
  pitch = THREE.MathUtils.clamp(pitch - (ev.clientY - ultimoY) * 0.0035, -1.2, 1.2);
  ultimoX = ev.clientX; ultimoY = ev.clientY;
});

window.addEventListener('resize', () => {
  camara.aspect = window.innerWidth / window.innerHeight;
  camara.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Bucle principal ---
const reloj = new THREE.Clock();
let vinetaObjetivo = 0;
// Calidad adaptativa: si el framerate cae, se recortan partículas primero.
let nivelCalidad = 0, fpsSuave = 72, tiempoCalidad = 0;
function ajustarCalidad(dt) {
  if (dt <= 0) return;
  fpsSuave += (1 / dt - fpsSuave) * 0.04;
  tiempoCalidad += dt;
  if (tiempoCalidad < 2.5) return;
  tiempoCalidad = 0;
  if (fpsSuave < 55 && nivelCalidad < 2) nivelCalidad++;
  else if (fpsSuave > 68 && nivelCalidad > 0) nivelCalidad--;
  else return;
  escenario.setCalidad(nivelCalidad);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(reloj.getDelta(), 0.05);
  tiempo += dt;
  ajustarCalidad(dt);
  escenario.animar(tiempo, rig.position, rig.quaternion, dt);
  pintura.actualizar(dt);
  dianas.animar(tiempo, dt);
  actualizarMandos(dt);

  if (volando) {
    const u = (distancia / camino.longitud) % 1;
    const velocidad = vueltaTerminada ? 0 : camino.velocidadEn(u);
    distancia += velocidad * dt;
    recorrido += velocidad * dt;
    const uNuevo = (distancia / camino.longitud) % 1;
    if (!vueltaTerminada && recorrido >= distanciaHito) { // checkpoint
      const hito = hitosOrdenados[indiceHito];
      const esVuelta = indiceHito === 0;
      if (esVuelta) {
        vueltas++;
        vueltaTerminada = true;
        pantallaFinal.mostrar();
        hud.textContent = '🏁 ' + puntosTotales().total + ' puntos';
      }
      hitoActual = hito.nombre;
      sonido.campana();
      sonido.zumbido(1.1, velocidad); // checkpoint: breve, sin tapar la música
      if (!esVuelta) cartel.mostrar('📍 ' + hito.nombre,
        'Checkpoint · sigue el viaje', 3.2);
      if (!esVuelta) hud.textContent = '🐝 ' + hito.nombre + ' · vuelta ' + (vueltas + 1);
      const siguiente = (indiceHito + 1) % hitosOrdenados.length;
      let delta = hitosOrdenados[siguiente].offset - hito.offset;
      if (delta <= 0) delta += camino.longitud;
      distanciaHito += delta;
      indiceHito = siguiente;
    }
    const pose = camino.poseEn(uNuevo, dt);
    if (!tonelAnunciado && pose.tonel > 0.02 && pose.tonel < 0.3) {
      tonelAnunciado = true;
      cartel.mostrar('🌀 ¡Tonel!', 'Giro completo sobre el eje de vuelo', 2.8);
    }
    const posPrevia = rig.position.clone();
    rig.position.copy(pose.posicion);
    rig.quaternion.copy(pose.cuaternion);
    if (dt > 0) velocidadVuelo.copy(pose.posicion).sub(posPrevia).divideScalar(dt);
    abeja.animar(dt, velocidad);
    actualizarEstelas(dt, velocidad, camino.intensidadEn(uNuevo));
    // Viñeta según intensidad de la maniobra.
    const intensidad = camino.intensidadEn(uNuevo);
    vinetaObjetivo = intensidad * 0.55;
    sonido.actualizarMusica(hitoActual, intensidad);
    cartel.actualizar(dt);
  } else {
    // Antes de volar: la abeja espera en la salida del mundo.
    const pose = camino.poseEn(camino.inicioU, dt);
    rig.position.copy(pose.posicion);
    rig.quaternion.copy(pose.cuaternion);
    abeja.animar(dt, 4);
  }

  vineta.material.opacity += (vinetaObjetivo - vineta.material.opacity) * Math.min(1, dt * 3.5);

  if (!renderer.xr.isPresenting) {
    camara.rotation.order = 'YXZ';
    camara.rotation.y = yaw;
    camara.rotation.x = pitch;
  }
  renderer.render(escena, camara);
});
