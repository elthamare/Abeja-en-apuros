import * as THREE from 'three';
import { crearAbeja } from './abeja.js';
import { crearCamino } from './camino.js';
import { MUNDOS } from './mundos.js';
import { crearSonido } from './sonido.js';
import { crearPintura, COLOR_IZQUIERDA, COLOR_DERECHA, VELOCIDAD_BOLA, GRAVEDAD_BOLA } from './pintura.js';
import { crearGlobos, ZONAS_DEFECTO } from './dianas.js';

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
// Entre el rig y la cámara va el grupo del bob orgánico: solo traslada
// (sin rotar, para que el horizonte y el apuntado queden estables) y
// sigue una fracción del vaivén de la abeja. Los mandos cuelgan del
// mismo grupo, así las manos acompañan al punto de vista.
const rig = new THREE.Group();
const grupoBob = new THREE.Group();
rig.add(grupoBob);
grupoBob.add(camara);
escena.add(rig);
// En VR la cámara nace en el origen del rig a altura de ojos; el jugador va
// sentado sobre la abeja, así que bajamos el punto de vista al lomo.
camara.position.set(0, 0.82, -0.32); // asiento adelantado y alto (escritorio; en VR manda el visor)

const sonido = crearSonido();

// --- Efectos de luz: flare al mirar al sol/luna + resplandores ---
// Sprites aditivos suaves, sin postproceso: un halo central y dos
// fantasmas en la cámara cuando miras hacia el sol (o la luna), y un
// resplandor cálido en cada foco (antorchas, chimenea, cristales,
// reflejos en agua) que crece al acercarte. Calidad adaptativa los
// recorta en el nivel 2.
function texturaBrilloSuave() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const texBrilloSuave = texturaBrilloSuave();
const grupoFocos = new THREE.Group();
escena.add(grupoFocos);
let focosLuz = [];
let destellos = null; // puntos brillantes ambientales del mundo
let solDireccion = new THREE.Vector3(-0.55, 0.28, -0.79).normalize();
function prepararEfectosLuz(ambiente) {
  while (grupoFocos.children.length) grupoFocos.remove(grupoFocos.children[0]);
  focosLuz = (ambiente.focosLuz || []).map((f) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texBrilloSuave, color: f.color, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sprite.position.set(...f.pos);
    sprite.renderOrder = 8;
    grupoFocos.add(sprite);
    return { sprite, radio: f.radio || 80, pos: new THREE.Vector3(...f.pos) };
  });
  // Destellos ambientales: motas que brillan y derivan en una zona
  // (rocío sobre el estanque, polvo dorado en la sala, cristales en
  // la gruta). Baratos: un solo Points por mundo.
  if (destellos) { grupoFocos.remove(destellos.puntos); destellos = null; }
  if (ambiente.destellos) {
    const d = ambiente.destellos;
    const pos = new Float32Array(d.n * 3);
    for (let i = 0; i < d.n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * d.radio * 2;
      pos[i * 3 + 1] = (Math.random() - 0.5) * d.radio * 0.55;
      pos[i * 3 + 2] = (Math.random() - 0.5) * d.radio * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const puntos = new THREE.Points(geo, new THREE.PointsMaterial({
      color: d.color, size: 0.5, map: texBrilloSuave, transparent: true,
      opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    puntos.position.set(...d.centro);
    puntos.frustumCulled = false;
    puntos.renderOrder = 8;
    grupoFocos.add(puntos);
    destellos = { puntos, centro: new THREE.Vector3(...d.centro), radio: d.radio };
  }
  if (ambiente.solDireccion) {
    solDireccion = new THREE.Vector3(...ambiente.solDireccion).normalize();
  }
  flare.children.forEach((hijo) => {
    hijo.material.color.setHex(ambiente.solColor || 0xffc98a);
  });
}
// Flare en la cámara: halo + fantasmas alineados con el sol.
const flare = new THREE.Group();
[[0.55, 0.5], [0.22, 0.28], [0.34, 0.16]].forEach(([tam]) => {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texBrilloSuave, color: 0xffc98a, transparent: true, opacity: 0,
    depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  sprite.scale.set(tam, tam, 1);
  sprite.renderOrder = 998;
  flare.add(sprite);
});
flare.position.z = -0.55;
camara.add(flare);
const _frenteCamara = new THREE.Vector3(), _posCamara = new THREE.Vector3(),
  _alSol = new THREE.Vector3(), _derechaCamara = new THREE.Vector3(),
  _arribaCamara = new THREE.Vector3();
function actualizarEfectosLuz() {
  camara.getWorldPosition(_posCamara);
  camara.getWorldDirection(_frenteCamara);
  // Flare: intensidad según cuánto miras hacia el sol/luna; los
  // fantasmas se desplazan en sentido contrario, como en una lente.
  const haciaSol = _frenteCamara.dot(solDireccion);
  const intensidadFlare = Math.pow(
    THREE.MathUtils.clamp((haciaSol - 0.72) / 0.28, 0, 1), 1.6);
  _derechaCamara.set(1, 0, 0).applyQuaternion(camara.getWorldQuaternion(_cuatLuz));
  _arribaCamara.set(0, 1, 0).applyQuaternion(_cuatLuz);
  _alSol.copy(solDireccion)
    .addScaledVector(_frenteCamara, -haciaSol);
  const dx = _alSol.dot(_derechaCamara), dy = _alSol.dot(_arribaCamara);
  flare.children.forEach((sprite, i) => {
    const factor = [1, -0.55, -1.15][i];
    sprite.position.set(dx * factor * 1.4, dy * factor * 1.4, 0);
    sprite.material.opacity = intensidadFlare * [0.5, 0.22, 0.13][i] *
      (nivelCalidad >= 2 ? 0.4 : 1);
  });
  // Focos: resplandor que crece al acercarte y mirar hacia ellos.
  for (const foco of focosLuz) {
    const dist = _posCamara.distanceTo(foco.pos);
    const cercania = THREE.MathUtils.clamp(1 - dist / foco.radio, 0, 1);
    _alSol.copy(foco.pos).sub(_posCamara).normalize();
    const mirando = THREE.MathUtils.clamp(
      (_frenteCamara.dot(_alSol) - 0.1) / 0.9, 0, 1);
    const fuerza = cercania * cercania * (0.35 + 0.65 * mirando);
    const tam = 14 + fuerza * 34;
    foco.sprite.scale.set(tam, tam, 1);
    foco.sprite.material.opacity = fuerza * 0.34 *
      (nivelCalidad >= 2 ? 0.35 : 1);
  }
  if (destellos) {
    // Parpadeo suave y deriva lenta; se apagan lejos de su zona.
    const dist = _posCamara.distanceTo(destellos.centro);
    const cercania = THREE.MathUtils.clamp(
      1 - dist / (destellos.radio * 2.4), 0, 1);
    destellos.puntos.material.opacity =
      cercania * (0.34 + 0.2 * Math.sin(tiempo * 2.3)) *
      (nivelCalidad >= 2 ? 0.3 : 1);
    destellos.puntos.rotation.y = tiempo * 0.008;
  }
}
const _cuatLuz = new THREE.Quaternion();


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
  // Posiciones de los globos: el camino las usa para el turbo en los
  // tramos rectos lejos de cualquier globo.
  const zonasGlobos = mundo.dianas || ZONAS_DEFECTO;
  const puntosInteres = zonasGlobos.flatMap((z) =>
    z.dianas.map((d) => [d.pos[0], d.pos[2]]));
  camino = crearCamino({ ...(mundo.camino || {}), puntosInteres });
  dianas = crearGlobos(mundo.dianas || undefined, {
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
  prepararEfectosLuz(mundo.ambiente);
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
// Altura efectiva probada en gafas: abeja.animar() pisaba cada frame
// la y del grupo con su micro-balanceo (y≈0), así que la base real
// siempre fue y=0 con z=0,24 retrasada. Se conserva esa base para no
// cambiar el asiento ya validado; el bob de abajo parte de aquí.
abeja.grupo.position.set(0, 0, 0.24);
abeja.grupo.scale.setScalar(1.08);
rig.add(abeja.grupo);

// --- Bob orgánico del vuelo ---
// La abeja sube y baja como siguiendo una onda lenta, con un balanceo
// lateral mínimo y un cabeceo sutil acompasado con la subida/bajada,
// como el vuelo real de una abeja. La cámara (y los mandos, en
// grupoBob) sigue solo el 45 % de la traslación y no rota: la abeja se
// mueve bajo ti, el horizonte permanece estable y no marea.
// La envolvente entra/sale suave (muelle amortiguado, ~2 s) y se reduce en
// maniobras fuertes (looping, tonel, curvas con mucho banking), en
// turbo, en zonas lentas interiores y mientras se apunta/dispara;
// a cero con la vuelta terminada para que la pantalla final no flote.
const BOB = {
  periodo: 3.2, // s por onda completa
  verticalAbeja: 0.16, // m de amplitud vertical de la abeja
  lateralAbeja: 0.05, // m de amplitud lateral de la abeja
  fraccionCamara: 0.45, // la cámara sigue el 45 % de la traslación
  cabeceoAbeja: 0.022, // rad (~1,3°), en fase con la velocidad vertical
  balanceoAbeja: 0.018, // rad (~1°) de roll acompasado con el lateral
};
const ABEJA_BASE = abeja.grupo.position.clone();
let bobFase = 0;
let bobEnvolvente = 0;
let bobEnvolventeVel = 0;
let ultimoDisparo = -10;
let gatilloApretado = false;
function actualizarBob(dt, objetivo) {
  bobFase += dt * (Math.PI * 2 / BOB.periodo);
  // Envolvente como muelle críticamente amortiguado: la amplitud y su
  // velocidad son continuas al entrar/salir (sin quiebros ni tirones),
  // con asentamiento suave en ~2 s.
  const omega = 2.2;
  bobEnvolventeVel += (omega * omega * (objetivo - bobEnvolvente)
    - 2 * omega * bobEnvolventeVel) * dt;
  bobEnvolvente += bobEnvolventeVel * dt;
  const e = bobEnvolvente;
  const sube = Math.sin(bobFase);
  const lateral = Math.sin(bobFase - 1.1);
  // Abeja: vaivén completo + cabeceo/balanceo sutiles.
  abeja.grupo.position.set(
    ABEJA_BASE.x + lateral * BOB.lateralAbeja * e,
    ABEJA_BASE.y + sube * BOB.verticalAbeja * e,
    ABEJA_BASE.z);
  abeja.grupo.rotation.set(
    Math.cos(bobFase) * BOB.cabeceoAbeja * e, 0,
    lateral * BOB.balanceoAbeja * e);
  // Cámara y mandos: solo traslación, fracción del vaivén, sin rotación.
  grupoBob.position.set(
    lateral * BOB.lateralAbeja * BOB.fraccionCamara * e,
    sube * BOB.verticalAbeja * BOB.fraccionCamara * e,
    0);
}
function objetivoBob(velocidad, intensidad, turbo) {
  if (!volando || vueltaTerminada) return 0;
  // Maniobras fuertes: intensidad alta (looping/tonel/banking fuerte).
  const porManiobra = 1 - 0.85 *
    THREE.MathUtils.smoothstep(intensidad, 0.45, 0.95);
  const porTurbo = 1 - 0.65 * turbo;
  // Zonas lentas interiores (ventana, torre, gruta: 6,4-7,2 m/s).
  const porLento = 0.35 + 0.65 *
    THREE.MathUtils.smoothstep(velocidad, 6.0, 9.0);
  // Apuntando/disparando: casi quieto para no estorbar la puntería.
  const porDisparo = (gatilloApretado || tiempo - ultimoDisparo < 0.9)
    ? 0.35 : 1;
  return porManiobra * porTurbo * porLento * porDisparo;
}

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
function actualizarEstelas(dt, velocidad, intensidad, turbo = 0) {
  const avance = velocidad * dt * 1.6;
  for (let i = 0; i < N_ESTELAS; i++) {
    posEstelas[i * 3 + 2] += avance;
    if (posEstelas[i * 3 + 2] > 2) posEstelas[i * 3 + 2] -= 28;
  }
  geoEstelas.attributes.position.needsUpdate = true;
  const objetivo = Math.max(0, (velocidad - 9) / 7) * 0.16 +
    intensidad * 0.14 + turbo * 0.3;
  matEstelas.opacity += (Math.min(0.42, objetivo) - matEstelas.opacity) * Math.min(1, dt * 3);
  matEstelas.size = 0.085 + turbo * 0.075;
}

// --- Estado del vuelo ---
let volando = false;
let distancia = 0;
let recorrido = 0; // metros volados desde la salida
let vueltas = 0;
let tiempo = 0;

// --- Puntuación de globos ---
// Fórmula: puntos base de globos (1 golpe 100; varios 50+50+150=250)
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
    hud.textContent = '🎈 Color equivocado: −25 · usa ' +
      (impacto.diana.colorNombre || 'el color del globo');
    return;
  }
  marcador.aciertos++;
  marcador.base += impacto.puntos || 0;
  sonido.salpicadura();
  sonido.globo(impacto.resultado === 'completa');
  hud.textContent = '🎈 +' + (impacto.puntos || 0) + ' · ' +
    marcador.aciertos + ' aciertos / ' + marcador.disparos + ' disparos';
}
function prepararVuelo(titulo) {
  marcador.disparos = 0; marcador.aciertos = 0;
  marcador.base = 0; marcador.penalizaciones = 0;
  dianas.reiniciar();
  vueltaTerminada = false;
  tonelAnunciado = false;
  pantallaFinal.mesh.visible = false;
  selectorMundos.mesh.visible = false;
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
// Letra más pequeña y layout con aire (antes se superponía): título,
// total, resumen, zonas en dos columnas, cálculo y acumulado, con tres
// botones abajo: Repetir, Continuar e Inicio (selector de escenario).
function crearBoton3D(texto, ancho = 1.34) {
  const bc = document.createElement('canvas');
  bc.width = 640; bc.height = 170;
  const texturaBoton = new THREE.CanvasTexture(bc);
  texturaBoton.colorSpace = THREE.SRGBColorSpace;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(ancho, ancho * 0.266),
    new THREE.MeshBasicMaterial({ map: texturaBoton,
      transparent: true, depthWrite: false }));
  b.renderOrder = 51;
  b.userData.setTexto = (nuevoTexto) => {
    const g = bc.getContext('2d');
    g.clearRect(0, 0, 640, 170);
    g.fillStyle = '#ffd23f';
    g.beginPath(); g.roundRect(8, 8, 624, 154, 77); g.fill();
    g.fillStyle = '#2a1a05';
    g.font = 'bold 58px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(nuevoTexto, 320, 106);
    texturaBoton.needsUpdate = true;
  };
  b.userData.setTexto(texto);
  return b;
}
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
  const btnRepetir = crearBoton3D('↻ Repetir');
  btnRepetir.position.set(-1.46, -1.24, 0.02);
  const btnInicio = crearBoton3D('⌂ Inicio');
  btnInicio.position.set(0, -1.24, 0.02);
  const btnContinuar = crearBoton3D('Continuar →');
  btnContinuar.position.set(1.46, -1.24, 0.02);
  mesh.add(btnRepetir, btnInicio, btnContinuar);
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
    g.font = 'bold 60px Georgia, serif';
    g.fillText('🏁 ' + mundo.nombre, 800, 92);
    g.fillStyle = '#ffffff';
    g.font = 'bold 124px Georgia, serif';
    g.fillText(total + ' puntos', 800, 224);
    g.fillStyle = '#ffe9a8';
    g.font = 'bold 44px Georgia, serif';
    g.fillText(acertadas + ' de ' + totalDianas + ' globos · Precisión ' +
      Math.round(ratio * 100) + ' %', 800, 292);
    // Desglose por zona en dos columnas, con aire entre líneas.
    zonas.forEach((z, i) => {
      const x = i % 2 === 0 ? 410 : 1190;
      const y = 372 + Math.floor(i / 2) * 104;
      g.fillStyle = '#f4ead5';
      g.font = '40px Georgia, serif';
      g.fillText(z.zona.replace('La ', '').replace('El ', ''), x, y);
      g.fillStyle = z.acertadas === z.total ? '#8fe388' : '#ffd23f';
      g.font = 'bold 44px Georgia, serif';
      g.fillText(z.acertadas + '/' + z.total + ' · ' + z.puntos + ' pts', x, y + 50);
    });
    // Cómo se calcula, en lenguaje simple y paso a paso.
    let y = 716;
    g.fillStyle = '#e8dcc0';
    g.font = '39px Georgia, serif';
    g.fillText('Globos: ' + puntosDianas + ' pts' +
      (penalizaciones ? '  −  color equivocado: ' + penalizaciones + ' pts' : '') +
      '  =  ' + base + ' pts', 800, y);
    y += 56;
    g.fillText('Bonus de precisión: +' + bonus + ' pts  (' +
      marcador.aciertos + ' aciertos de ' + marcador.disparos +
      ' disparos; acierta todo y suma un 50 % más)', 800, y);
    y += 60;
    g.fillStyle = '#ffffff';
    g.font = 'bold 46px Georgia, serif';
    g.fillText(base + ' + ' + bonus + ' = ' + total + ' puntos', 800, y);
    const acumulado = resultados.reduce((n, v, i) =>
      n + (i === indiceMundo ? total : (v || 0)), 0) +
      (resultados[indiceMundo] === undefined ? total : 0);
    const esUltimo = indiceMundo >= MUNDOS.length - 1;
    g.fillStyle = '#ffe9a8';
    g.font = 'bold 44px Georgia, serif';
    g.fillText(esUltimo
      ? '🏆 TOTAL DE LOS TRES MUNDOS: ' + acumulado + ' puntos'
      : 'Acumulado hasta ahora: ' + acumulado + ' puntos', 800, 918);
    btnContinuar.userData.setTexto(esUltimo ? '↻ Al prado' : 'Continuar →');
    g.font = '34px Georgia, serif';
    g.fillStyle = '#c9b995';
    g.fillText('Apunta a un botón y pulsa el gatillo', 800, 974);
    textura.needsUpdate = true;
    mesh.visible = true;
  }
  return { mesh, mostrar, btnRepetir, btnContinuar, btnInicio };
}
// Selector de escenario en VR (botón Inicio de la pantalla final):
// elegir un mundo lo carga y empieza su vuelo; el acumulado se reinicia.
function crearSelectorMundos() {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 900;
  const textura = new THREE.CanvasTexture(c);
  textura.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.25),
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false }));
  mesh.position.set(0, 0.72, -4.6);
  mesh.visible = false;
  mesh.renderOrder = 50;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(24,14,36,0.94)';
  g.beginPath(); g.roundRect(12, 12, 1576, 876, 54); g.fill();
  g.strokeStyle = 'rgba(255,210,63,0.9)'; g.lineWidth = 7; g.stroke();
  g.textAlign = 'center';
  g.fillStyle = '#ffd23f';
  g.font = 'bold 72px Georgia, serif';
  g.fillText('🐝 Elige escenario', 800, 150);
  g.fillStyle = '#e8dcc0';
  g.font = '42px Georgia, serif';
  g.fillText('Apunta a un mundo y pulsa el gatillo', 800, 226);
  textura.needsUpdate = true;
  const botones = MUNDOS.map((m, i) => {
    const iconos = ['🌼 El prado', '🏰 El castillo', '❄️ La nieve'];
    const b = crearBoton3D(iconos[i] || m.nombre, 2.5);
    b.position.set(0, 0.42 - i * 0.52, 0.02);
    b.userData.mundo = i;
    mesh.add(b);
    return b;
  });
  return { mesh, botones };
}
const pantallaFinal = crearPantallaFinal();
rig.add(pantallaFinal.mesh);
const selectorMundos = crearSelectorMundos();
rig.add(selectorMundos.mesh);
function volverAlInicio() {
  pantallaFinal.mesh.visible = false;
  selectorMundos.mesh.visible = true;
  hud.textContent = '🐝 Elige escenario';
}
function elegirMundo(indice) {
  selectorMundos.mesh.visible = false;
  resultados.length = 0;
  mundoInicial = indice;
  cargarMundo(indice);
  sonido.zumbido(1.8, 12);
  prepararVuelo('🐝 ' + mundo.nombre);
}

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
  ultimoDisparo = tiempo; // el bob se aquieta un momento al disparar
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
  grupoBob.add(mando); // las manos acompañan el vaivén de la cámara
  mandos.push(estadoMando);
}
function actualizarMandos(dt) {
  gatilloApretado = false;
  mandos.forEach((estadoMando) => {
    estadoMando.enfriamiento = Math.max(0, estadoMando.enfriamiento - dt);
    actualizarGuia(estadoMando);
    const gamepad = estadoMando.fuente && estadoMando.fuente.gamepad;
    const gatillo = !!(gamepad && gamepad.buttons[0] && gamepad.buttons[0].pressed);
    if (gatillo) gatilloApretado = true;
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
  elegirConRayo();
}
function elegirConRayo() {
  if (selectorMundos.mesh.visible) {
    const tocados = _rayo.intersectObjects(selectorMundos.botones, false);
    if (tocados.length) elegirMundo(tocados[0].object.userData.mundo);
    return;
  }
  const tocados = _rayo.intersectObjects(
    [pantallaFinal.btnRepetir, pantallaFinal.btnInicio,
      pantallaFinal.btnContinuar], false);
  if (!tocados.length) return;
  const boton = tocados[0].object;
  if (boton === pantallaFinal.btnRepetir) reiniciarPartida();
  else if (boton === pantallaFinal.btnInicio) volverAlInicio();
  else continuarMundo();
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
    elegirConRayo();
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
    // Turbo en tramos rectos de espera: estelas más presentes, leve
    // viñeta dinámica, viento subiendo y (en escritorio) un punto de
    // FOV; en VR el FOV lo manda el visor y basta la viñeta.
    const turbo = vueltaTerminada ? 0 : camino.turboEn(uNuevo);
    actualizarEstelas(dt, velocidad, camino.intensidadEn(uNuevo), turbo);
    sonido.vientoTurbo(turbo);
    if (!renderer.xr.isPresenting) {
      const fovObjetivo = 72 + turbo * 7;
      if (Math.abs(camara.fov - fovObjetivo) > 0.05) {
        camara.fov += (fovObjetivo - camara.fov) * Math.min(1, dt * 2.5);
        camara.updateProjectionMatrix();
      }
    }
    // Viñeta según intensidad de la maniobra (+ un toque en turbo).
    const intensidad = camino.intensidadEn(uNuevo);
    // Bob orgánico: se reduce en maniobras, turbo, zonas lentas y
    // al disparar (ver objetivoBob); la envolvente suaviza los cambios.
    actualizarBob(dt, objetivoBob(velocidad, intensidad, turbo));
    vinetaObjetivo = intensidad * 0.55 + turbo * 0.16;
    sonido.actualizarMusica(hitoActual, intensidad);
    cartel.actualizar(dt);
  } else {
    // Antes de volar: la abeja espera en la salida del mundo.
    const pose = camino.poseEn(camino.inicioU, dt);
    rig.position.copy(pose.posicion);
    rig.quaternion.copy(pose.cuaternion);
    abeja.animar(dt, 4);
    actualizarBob(dt, 0); // en reposo, sin vaivén
  }

  vineta.material.opacity += (vinetaObjetivo - vineta.material.opacity) * Math.min(1, dt * 3.5);
  actualizarEfectosLuz();

  if (!renderer.xr.isPresenting) {
    camara.rotation.order = 'YXZ';
    camara.rotation.y = yaw;
    camara.rotation.x = pitch;
  }
  renderer.render(escena, camara);
});
