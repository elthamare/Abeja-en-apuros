import * as THREE from 'three';
import { crearAbeja } from './abeja.js';
import { crearPrado } from './prado.js';
import { crearCamino } from './camino.js';
import { crearSonido } from './sonido.js';
import { crearPintura, COLOR_IZQUIERDA, COLOR_DERECHA } from './pintura.js';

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
escena.fog = new THREE.Fog(0xf2a56b, 55, 430); // niebla cálida: oculta el límite de dibujo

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

const camara = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 1200);

// Rig: sigue el camino; la cámara (visor) va dentro con mirada libre.
const rig = new THREE.Group();
rig.add(camara);
escena.add(rig);
// En VR la cámara nace en el origen del rig a altura de ojos; el jugador va
// sentado sobre la abeja, así que bajamos el punto de vista al lomo.
camara.position.set(0, 0.55, 0.35);

const prado = crearPrado();
escena.add(prado.grupo);
const pintura = crearPintura(prado, () => sonido.salpicadura());
escena.add(pintura.grupo);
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
const matEstelas = new THREE.PointsMaterial({
  color: 0xffe6c4, size: 0.14, transparent: true, opacity: 0,
  depthWrite: false, blending: THREE.AdditiveBlending,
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
  const objetivo = Math.max(0, (velocidad - 9) / 7) * 0.35 + intensidad * 0.3;
  matEstelas.opacity += (Math.min(0.5, objetivo) - matEstelas.opacity) * Math.min(1, dt * 3);
}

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
  cartel.mostrar('🐝 Abeja en apuros', 'Dispara pintura con ambos gatillos', 4.5);
  hud.textContent = '🐝 La casa del prado · mira alrededor';
  hud.classList.add('visible');
}

// --- Disparo de pintura con ambos mandos ---
// Un color por mano (rosa izquierda, cian derecha), línea de apuntado
// fina y tenue que se desvanece, gatillo para disparar (mantener =
// ráfaga suave) y temblor leve de cámara al disparar.
let retroceso = 0;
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
  retroceso = Math.min(1, retroceso + 0.55);
}
function lineaApuntado(color) {
  // Línea corta con degradado a transparente (colores de vértice con
  // blending aditivo): se intuye dónde apuntas sin definirlo demasiado.
  const geo = new THREE.BufferGeometry();
  const puntos = [];
  const colores = [];
  const SEG = 12, LARGO = 17;
  for (let i = 0; i <= SEG; i++) {
    const f = i / SEG;
    puntos.push(0, 0, -f * LARGO);
    const brillo = Math.pow(1 - f, 1.8) * 0.5;
    colores.push(color.r * brillo, color.g * brillo, color.b * brillo);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(puntos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3));
  const linea = new THREE.Line(geo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  linea.frustumCulled = false;
  // Puntero suave al final de la línea.
  const punto = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.4, depthWrite: false,
    }));
  punto.position.z = -LARGO;
  linea.add(punto);
  return linea;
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
    if (volando) dispararDesde(mando, estadoMando.color);
  });
  rig.add(mando);
  mandos.push(estadoMando);
}
function actualizarMandos(dt) {
  mandos.forEach((estadoMando) => {
    estadoMando.enfriamiento -= dt;
    const gamepad = estadoMando.fuente && estadoMando.fuente.gamepad;
    if (volando && gamepad && gamepad.buttons[0] && gamepad.buttons[0].pressed
        && estadoMando.enfriamiento <= 0) {
      dispararDesde(estadoMando.mando, estadoMando.color);
      estadoMando.enfriamiento = 0.24; // ráfaga suave manteniendo
    }
  });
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
btnEscritorio.addEventListener('click', empezarVuelo);
renderer.domElement.addEventListener('pointerdown', (ev) => {
  mirando = true; ultimoX = ev.clientX; ultimoY = ev.clientY;
  clicT = performance.now(); clicX = ev.clientX; clicY = ev.clientY;
});
window.addEventListener('pointerup', (ev) => {
  mirando = false;
  // Clic corto sin arrastrar = disparo de prueba en escritorio
  // (mitad izquierda rosa, derecha cian, como las manos).
  if (volando && !renderer.xr.isPresenting
      && performance.now() - clicT < 260
      && Math.hypot(ev.clientX - clicX, ev.clientY - clicY) < 7) {
    dispararDesde(camara,
      ev.clientX < window.innerWidth / 2 ? COLOR_IZQUIERDA : COLOR_DERECHA);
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
  prado.setCalidad(nivelCalidad);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(reloj.getDelta(), 0.05);
  tiempo += dt;
  ajustarCalidad(dt);
  prado.animar(tiempo, rig.position, rig.quaternion, dt);
  pintura.actualizar(dt);
  actualizarMandos(dt);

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
    // Antes de volar: la abeja espera junto a la casa del prado.
    const pose = camino.poseEn(camino.inicioU, dt);
    rig.position.copy(pose.posicion);
    rig.quaternion.copy(pose.cuaternion);
    abeja.animar(dt, 4);
  }

  vineta.material.opacity += (vinetaObjetivo - vineta.material.opacity) * Math.min(1, dt * 3.5);
  // Temblor leve al disparar: sacudida pequeña que decae rápido.
  if (retroceso > 0.001) {
    const sacudida = retroceso * 0.0075;
    rig.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
      Math.sin(tiempo * 83) * sacudida,
      Math.cos(tiempo * 71) * sacudida,
      Math.sin(tiempo * 97) * sacudida * 0.7)));
    rig.position.y += Math.sin(tiempo * 89) * retroceso * 0.02;
    retroceso *= Math.exp(-dt * 9);
  }

  if (!renderer.xr.isPresenting) {
    camara.rotation.order = 'YXZ';
    camara.rotation.y = yaw;
    camara.rotation.x = pitch;
  }
  renderer.render(escena, camara);
});
