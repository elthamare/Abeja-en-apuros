import * as THREE from 'three';
import { crearAbeja } from './abeja.js';
import { crearPrado } from './prado.js';
import { crearCamino } from './camino.js';
import { crearSonido } from './sonido.js';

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
escena.fog = new THREE.Fog(0xf2a56b, 60, 470); // niebla cálida de atardecer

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

const camara = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 1500);

// Rig: sigue el camino; la cámara (visor) va dentro con mirada libre.
const rig = new THREE.Group();
rig.add(camara);
escena.add(rig);
// En VR la cámara nace en el origen del rig a altura de ojos; el jugador va
// sentado sobre la abeja, así que bajamos el punto de vista al lomo.
camara.position.set(0, 0.55, 0.35);

const prado = crearPrado();
escena.add(prado.grupo);
const camino = crearCamino();
const sonido = crearSonido();

// Abeja bajo el jugador, fija respecto al rig (referencia anti-mareo).
const abeja = crearAbeja();
abeja.grupo.position.set(0, -0.55, -0.15);
abeja.grupo.scale.setScalar(1.15);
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
    new THREE.PlaneGeometry(3.4, 1.06),
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false })
  );
  mesh.visible = false;
  let temporizador = 0;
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
    temporizador = segundos;
  }
  function actualizar(dt) {
    if (temporizador > 0) {
      temporizador -= dt;
      if (temporizador <= 0) mesh.visible = false;
    }
  }
  return { mesh, mostrar, actualizar };
}
const cartel = crearCartel();
cartel.mesh.position.set(0, 1.15, -3.2);
rig.add(cartel.mesh);

// --- Estado del vuelo ---
let volando = false;
let distancia = camino.inicioU * camino.longitud; // salida junto a la casa
let recorrido = 0; // metros volados desde la salida
let vueltas = 0;
let tiempo = 0;
// Hitos en orden de paso desde la salida, con su distancia de recorrido:
// al pasar junto a cada uno suena el zumbido y sale su nombre.
const hitosOrdenados = [...camino.hitos]
  .map((h) => ({ nombre: h.nombre, offset: ((h.u - camino.inicioU + 1) % 1) * camino.longitud }))
  .sort((a, b) => a.offset - b.offset);
let indiceHito = 1; // el 0 es la casa de salida
let hitoActual = hitosOrdenados[0].nombre;
let distanciaHito = hitosOrdenados[indiceHito].offset;

function empezarVuelo() {
  if (volando) return;
  volando = true;
  overlay.classList.add('oculto');
  sonido.asegurar();
  sonido.iniciarMusica();
  sonido.zumbido(1.8, 12); // zumbido corto de despegue
  cartel.mostrar('🐝 Abeja en apuros', 'Mira alrededor · disfruta del vuelo', 4.5);
  hud.textContent = '🐝 La casa del prado · mira alrededor';
  hud.classList.add('visible');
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
btnEscritorio.addEventListener('click', empezarVuelo);
renderer.domElement.addEventListener('pointerdown', (ev) => {
  mirando = true; ultimoX = ev.clientX; ultimoY = ev.clientY;
});
window.addEventListener('pointerup', () => { mirando = false; });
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
  prado.setCalidad(nivelCalidad);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(reloj.getDelta(), 0.05);
  tiempo += dt;
  ajustarCalidad(dt);
  prado.animar(tiempo, rig.position, rig.quaternion);

  if (volando) {
    const u = (distancia / camino.longitud) % 1;
    const velocidad = camino.velocidadEn(u);
    distancia += velocidad * dt;
    recorrido += velocidad * dt;
    const uNuevo = (distancia / camino.longitud) % 1;
    if (recorrido >= distanciaHito) { // checkpoint: hito del viaje
      const hito = hitosOrdenados[indiceHito];
      const esVuelta = indiceHito === 0;
      if (esVuelta) vueltas++;
      hitoActual = hito.nombre;
      sonido.campana();
      sonido.zumbido(1.1, velocidad); // checkpoint: breve, sin tapar la música
      cartel.mostrar(esVuelta ? '🏁 ¡Vuelta ' + vueltas + ' completada!' : '📍 ' + hito.nombre,
        esVuelta ? 'Sigue disfrutando del vuelo' : 'Checkpoint · sigue el viaje', 3.2);
      hud.textContent = '🐝 ' + hito.nombre + ' · vuelta ' + (vueltas + 1);
      const siguiente = (indiceHito + 1) % hitosOrdenados.length;
      let delta = hitosOrdenados[siguiente].offset - hito.offset;
      if (delta <= 0) delta += camino.longitud;
      distanciaHito += delta;
      indiceHito = siguiente;
    }
    const pose = camino.poseEn(uNuevo, dt);
    rig.position.copy(pose.posicion);
    rig.quaternion.copy(pose.cuaternion);
    abeja.animar(dt, velocidad);
    // Viñeta según intensidad de la maniobra.
    const intensidad = camino.intensidadEn(uNuevo);
    vinetaObjetivo = intensidad * 0.55;
    sonido.actualizarMusica(hitoActual, intensidad);
    cartel.actualizar(dt);
  } else {
    // Antes de volar: la abeja espera junto a la casa del prado.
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
