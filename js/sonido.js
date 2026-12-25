// Sonido generado con WebAudio, sin archivos.
//
// - Zumbido corto de alas (despegue y checkpoints): unos segundos y se va.
//   Ningún sonido continuo de fondo.
// - Música de paseo: piano y cuerdas sintetizados, melodía pentatónica
//   generativa (paseo aleatorio con semilla que nunca se reinicia, así no
//   hay bucle reconocible) sobre una progresión larga de acordes cálidos.
//   Un scheduler con lookahead programa notas cortas; no hay osciladores
//   permanentes. Las capas (piano, cuerdas, bajo, arpegio, contracanto)
//   suben y bajan según el hito: plenas junto al molino, solo piano sobre
//   el estanque, reducidas y con ducking en el looping.
//
// API: crearSonido() -> { asegurar, zumbido, campana, iniciarMusica,
// actualizarMusica }. actualizarMusica(hito, intensidad 0..1) puede
// llamarse cada frame: solo guarda objetivos y aplica rampas de gain
// como mucho unas pocas veces por segundo, sin crear nodos.

const HITOS = {
  // objetivo de gain 0..1 por capa + densidad melódica relativa
  'La casa del prado': { piano: 1, cuerdas: 0.55, bajo: 0.5, arpegio: 0.35, contra: 0, densidad: 0.9 },
  'El looping': { piano: 0.8, cuerdas: 0.22, bajo: 0.28, arpegio: 0, contra: 0, densidad: 0.65 },
  'La casa de piedra': { piano: 1, cuerdas: 0.72, bajo: 0.6, arpegio: 0.48, contra: 0.28, densidad: 1 },
  'El molino': { piano: 1, cuerdas: 1, bajo: 0.85, arpegio: 0.8, contra: 0.8, densidad: 1.1 },
  'El tractor': { piano: 1, cuerdas: 0.6, bajo: 0.72, arpegio: 0.55, contra: 0.38, densidad: 1 },
  'El cobertizo': { piano: 1, cuerdas: 0.45, bajo: 0.42, arpegio: 0.25, contra: 0, densidad: 0.85 },
  'El estanque': { piano: 1, cuerdas: 0, bajo: 0, arpegio: 0, contra: 0, densidad: 0.55 },
};
Object.assign(HITOS, {
  // Castillo al anochecer: cuerdas graves y espacio, piano escaso.
  'El foso': { piano: 0.7, cuerdas: 0.9, bajo: 0.8, arpegio: 0.15, contra: 0.5, densidad: 0.7 },
  'Las murallas': { piano: 0.8, cuerdas: 1, bajo: 0.85, arpegio: 0.25, contra: 0.6, densidad: 0.8 },
  'La ventana': { piano: 0.6, cuerdas: 0.7, bajo: 0.5, arpegio: 0.1, contra: 0.3, densidad: 0.6 },
  'La sala de armaduras': { piano: 0.9, cuerdas: 0.85, bajo: 0.7, arpegio: 0.35, contra: 0.55, densidad: 0.85 },
  'La torre': { piano: 1, cuerdas: 0.6, bajo: 0.45, arpegio: 0.5, contra: 0.3, densidad: 0.9 },
  'Las gárgolas': { piano: 1, cuerdas: 1, bajo: 0.8, arpegio: 0.6, contra: 0.7, densidad: 1 },
  // Nieve al amanecer: piano y campanillas (arpegio agudo), luminoso.
  'La pista': { piano: 1, cuerdas: 0.5, bajo: 0.5, arpegio: 0.85, contra: 0.2, densidad: 1 },
  'El telesilla': { piano: 1, cuerdas: 0.65, bajo: 0.55, arpegio: 0.9, contra: 0.35, densidad: 1.05 },
  'La gruta de hielo': { piano: 1, cuerdas: 0.25, bajo: 0.2, arpegio: 0.7, contra: 0, densidad: 0.6 },
  'El valle': { piano: 1, cuerdas: 0.8, bajo: 0.6, arpegio: 0.7, contra: 0.4, densidad: 0.95 },
  'La cabaña': { piano: 0.9, cuerdas: 0.7, bajo: 0.65, arpegio: 0.45, contra: 0.4, densidad: 0.85 },
  'La montaña': { piano: 1, cuerdas: 0.9, bajo: 0.7, arpegio: 0.8, contra: 0.55, densidad: 1 },
});
const CAPAS_DEFECTO = { piano: 1, cuerdas: 0.6, bajo: 0.55, arpegio: 0.4, contra: 0.2, densidad: 0.9 };
const NOMBRES_CAPA = ['piano', 'cuerdas', 'bajo', 'arpegio', 'contra'];

// Progresión cálida en re mayor (16 compases). Al completar el ciclo se
// rota el punto de entrada y la melodía sigue desde donde iba, de modo
// que el conjunto no se repite de forma evidente.
const ACORDES = {
  D: { bajo: 50, cuerdas: [57, 62, 66], arpegio: [62, 66, 69, 74, 78] },
  Bm: { bajo: 47, cuerdas: [59, 62, 66], arpegio: [62, 66, 71, 74, 78] },
  G: { bajo: 43, cuerdas: [59, 62, 67], arpegio: [62, 67, 71, 74, 79] },
  A: { bajo: 45, cuerdas: [57, 61, 64], arpegio: [61, 64, 69, 73, 76] },
  Em: { bajo: 40, cuerdas: [59, 64, 67], arpegio: [64, 67, 71, 76, 79] },
  Fsm: { bajo: 42, cuerdas: [57, 61, 66], arpegio: [61, 66, 69, 73, 78] },
};
const PROGRESION = ['D', 'Bm', 'G', 'A', 'Em', 'G', 'D', 'Fsm',
  'Bm', 'Em', 'G', 'A', 'D', 'G', 'Bm', 'A'];
// Pentatónica de re mayor, registro de la melodía (MIDI).
const ESCALA = [62, 64, 66, 69, 71, 74, 76, 78, 81];

const midiAFrec = (m) => 440 * Math.pow(2, (m - 69) / 12);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

export function crearSonido() {
  let ctx = null, master = null, zumbidoNodos = null;

  // Estado musical (objetivos; los nodos se crean al iniciar la música).
  let hitoActual = null;
  let transposicion = 0; // semitonos según el mundo
  let mundoMusica = 'prado';
  let intensidadActual = 0;
  let objetivos = { ...CAPAS_DEFECTO };
  let musica = null; // { bus, filtro, capas, reverb, timer, ... }

  // Aleatorio con semilla que avanza sin reiniciarse: la melodía generada
  // no vuelve a pasar por la misma secuencia.
  let semilla = 20261225 >>> 0;
  function azar() {
    semilla = (semilla + 0x6D2B79F5) >>> 0;
    let t = semilla;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function asegurar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const compresor = ctx.createDynamicsCompressor();
    compresor.threshold.value = -18;
    compresor.knee.value = 24;
    compresor.ratio.value = 4;
    compresor.attack.value = 0.01;
    compresor.release.value = 0.3;
    compresor.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(compresor);
    return true;
  }

  // --- Zumbido corto de alas -------------------------------------------
  // Por defecto ~1,8 s (despegue); los checkpoints lo llaman con ~1,1 s.
  // La envolvente se adapta a duraciones cortas sin solapar ataque/salida.
  function zumbido(segundos = 1.8, velocidad = 13) {
    if (!asegurar()) return;
    detenerZumbido();
    const dur = limitar(segundos || 1.8, 0.3, 3);
    const vel = limitar(velocidad || 13, 4, 30);
    const ahora = ctx.currentTime;
    const ataque = Math.min(0.16, dur * 0.22);
    const salida = Math.min(0.5, dur * 0.42);
    const inicioSalida = Math.max(ataque, dur - salida);
    const pico = 0.13;

    const ganancia = ctx.createGain();
    ganancia.gain.setValueAtTime(0, ahora);
    ganancia.gain.linearRampToValueAtTime(pico, ahora + ataque);
    ganancia.gain.setValueAtTime(pico, ahora + inicioSalida);
    ganancia.gain.linearRampToValueAtTime(0, ahora + dur);

    const filtro = ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.Q.value = 1.1;
    filtro.frequency.setValueAtTime(380 + vel * 13, ahora);
    filtro.frequency.linearRampToValueAtTime(430 + vel * 15, ahora + ataque + 0.1);
    filtro.frequency.linearRampToValueAtTime(340 + vel * 11, ahora + dur);

    // Dos osciladores desafinados = zumbido con cuerpo; el tono sube un
    // poco al arrancar y baja al alejarse.
    const base = 150 + vel * 4;
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(base * 0.92, ahora);
    osc1.frequency.linearRampToValueAtTime(base, ahora + ataque + 0.08);
    osc1.frequency.linearRampToValueAtTime(base * 0.9, ahora + dur);
    const osc2 = ctx.createOscillator(); osc2.type = 'square';
    osc2.frequency.setValueAtTime(base * 2.02 * 0.92, ahora);
    osc2.frequency.linearRampToValueAtTime(base * 2.02, ahora + ataque + 0.08);
    osc2.frequency.linearRampToValueAtTime(base * 2.02 * 0.9, ahora + dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.32;

    // Trémolo del batido de alas (~26 Hz), sin exagerar.
    const tremolo = ctx.createOscillator(); tremolo.frequency.value = 26;
    const tremoloGain = ctx.createGain(); tremoloGain.gain.value = 0.4;
    const tremoloBase = ctx.createGain(); tremoloBase.gain.value = 0.66;
    tremolo.connect(tremoloGain); tremoloGain.connect(tremoloBase.gain);
    osc1.connect(tremoloBase); osc2.connect(g2); g2.connect(tremoloBase);
    tremoloBase.connect(filtro); filtro.connect(ganancia); ganancia.connect(master);

    const nodos = { osc1, osc2, tremolo, ganancia };
    osc1.onended = () => { try { ganancia.disconnect(); } catch (e) { /* nada */ } };
    [osc1, osc2, tremolo].forEach((o) => { o.start(ahora); o.stop(ahora + dur + 0.05); });
    zumbidoNodos = nodos;
  }

  function detenerZumbido() {
    if (!zumbidoNodos || !ctx) return;
    try {
      const ahora = ctx.currentTime;
      zumbidoNodos.ganancia.gain.cancelScheduledValues(ahora);
      zumbidoNodos.ganancia.gain.setTargetAtTime(0, ahora, 0.05);
      [zumbidoNodos.osc1, zumbidoNodos.osc2, zumbidoNodos.tremolo]
        .forEach((o) => o.stop(ahora + 0.25));
    } catch (e) { /* ya detenido */ }
    zumbidoNodos = null;
  }

  // --- Campanita suave de checkpoint ------------------------------------
  function campana() {
    if (!asegurar()) return;
    const ahora = ctx.currentTime;
    // Dos notas pentatónicas (la5 -> mi6) con armónico débil, muy bajitas.
    [[69, 0, 0.045], [76, 0.16, 0.034]].forEach(([midi, retraso, vol]) => {
      const t = ahora + retraso;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      g.connect(master);
      if (musica) { // un poco de la misma sala que la música
        const envio = ctx.createGain(); envio.gain.value = 0.5;
        g.connect(envio); envio.connect(musica.reverb);
      }
      [[1, 1], [2.76, 0.22], [5.4, 0.05]].forEach(([mult, amp]) => {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.value = midiAFrec(midi) * mult;
        const og = ctx.createGain(); og.gain.value = amp;
        o.connect(og); og.connect(g);
        o.start(t); o.stop(t + 1.5);
      });
    });
  }

  // --- Música de paseo ---------------------------------------------------

  // Reverberación de sala generada (ruido suavizado con caída exponencial).
  function crearReverb() {
    const dur = 2.8;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let canal = 0; canal < 2; canal++) {
      const datos = buffer.getChannelData(canal);
      let suave = 0;
      for (let i = 0; i < len; i++) {
        const blanco = azar() * 2 - 1;
        suave += 0.22 * (blanco - suave); // oscurece el impulso: sala cálida
        datos[i] = suave * Math.pow(1 - i / len, 2.4) * 1.6;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = buffer;
    return convolver;
  }

  // Piano sintetizado: fundamental + armónicos que decaen antes.
  function notaPiano(midi, t, vol, destino) {
    const frec = midiAFrec(midi);
    const g = ctx.createGain();
    const decaimiento = limitar(3.6 - (midi - 55) * 0.05, 1.8, 3.8);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(vol * 0.32, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decaimiento);
    g.connect(destino);
    [[1, 1, 'triangle'], [2, 0.42, 'sine'], [3, 0.16, 'sine'], [4.01, 0.05, 'sine']]
      .forEach(([mult, amp, tipo]) => {
        const o = ctx.createOscillator(); o.type = tipo;
        o.frequency.value = frec * mult;
        o.detune.value = (azar() - 0.5) * 4;
        const og = ctx.createGain(); og.gain.value = amp;
        o.connect(og); og.connect(g);
        o.start(t); o.stop(t + decaimiento + 0.1);
      });
  }

  // Cuerda de pad: dos sierras desafinadas tras un paso bajo cálido,
  // ataque y salida lentos que se solapan entre compases.
  function notaCuerda(midi, t, dur, vol, destino) {
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.setValueAtTime(650, t);
    filtro.frequency.linearRampToValueAtTime(1150, t + dur * 0.55);
    filtro.frequency.linearRampToValueAtTime(700, t + dur + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(1.1, dur * 0.4));
    g.gain.setValueAtTime(vol, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 1.4);
    filtro.connect(g); g.connect(destino);
    const vibrato = ctx.createOscillator(); vibrato.frequency.value = 4.6 + azar();
    const vibGain = ctx.createGain(); vibGain.gain.value = 5; // céntimas
    vibrato.connect(vibGain);
    [-7, 6].forEach((desafinado) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = midiAFrec(midi);
      o.detune.value = desafinado;
      vibGain.connect(o.detune);
      o.connect(filtro);
      o.start(t); o.stop(t + dur + 1.5);
    });
    vibrato.start(t); vibrato.stop(t + dur + 1.5);
  }

  // Bajo redondo: seno + octava suave.
  function notaBajo(midi, t, dur, vol, destino) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(vol * 0.45, t + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(destino);
    [[1, 1, 'sine'], [2, 0.28, 'triangle']].forEach(([mult, amp, tipo]) => {
      const o = ctx.createOscillator(); o.type = tipo;
      o.frequency.value = midiAFrec(midi) * mult;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dur + 0.1);
    });
  }

  // Arpa/arpegio: pulsación breve y brillante pero suave.
  function notaArpegio(midi, t, vol, destino) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    g.connect(destino);
    [[1, 1], [2, 0.3], [3, 0.08]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.value = midiAFrec(midi) * mult;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + 1.2);
    });
  }

  // Contracanto tipo violonchelo: sierra oscura con vibrato, frases lentas.
  function notaContra(midi, t, dur, vol, destino) {
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass'; filtro.frequency.value = 720; filtro.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.28);
    g.gain.setValueAtTime(vol, t + Math.max(0.3, dur - 0.3));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.25);
    filtro.connect(g); g.connect(destino);
    const vibrato = ctx.createOscillator(); vibrato.frequency.value = 5.2;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, t);
    vibGain.gain.linearRampToValueAtTime(9, t + 0.7);
    vibrato.connect(vibGain);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.value = midiAFrec(midi);
    vibGain.connect(o.detune);
    o.connect(filtro);
    o.start(t); o.stop(t + dur + 0.4);
    vibrato.start(t); vibrato.stop(t + dur + 0.4);
  }

  // Aplica objetivos de capa + ducking con rampas suaves. Solo se llama
  // al arrancar y, como mucho, unas pocas veces por segundo desde
  // actualizarMusica; nunca crea nodos.
  function aplicarObjetivos() {
    if (!musica || !ctx) return;
    const ahora = ctx.currentTime;
    NOMBRES_CAPA.forEach((nombre) => {
      musica.capas[nombre].gain.setTargetAtTime(objetivos[nombre], ahora, 0.9);
    });
    // Ducking: a más intensidad, la música baja y se oscurece un poco.
    const duck = 1 - 0.48 * intensidadActual;
    musica.bus.gain.setTargetAtTime(0.5 * duck, ahora, 0.45);
    musica.filtro.frequency.setTargetAtTime(6800 - 4300 * intensidadActual, ahora, 0.45);
    musica.ultimaAplicacion = ahora;
  }

  function iniciarMusica() {
    if (musica) { asegurar(); return; } // idempotente
    if (!asegurar()) return;

    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass'; filtro.frequency.value = 6800; filtro.Q.value = 0.4;
    const bus = ctx.createGain(); bus.gain.value = 0; // entra con fundido
    filtro.connect(bus); bus.connect(master);

    const reverb = crearReverb();
    const reverbGain = ctx.createGain(); reverbGain.gain.value = 0.55;
    reverb.connect(reverbGain); reverbGain.connect(filtro);

    const capas = {};
    NOMBRES_CAPA.forEach((nombre) => {
      const capa = ctx.createGain();
      capa.gain.value = 0;
      capa.connect(filtro);
      // Envío a la sala según la capa (el bajo casi seco).
      const envio = ctx.createGain();
      envio.gain.value = nombre === 'bajo' ? 0.08 : nombre === 'piano' ? 0.4 : 0.55;
      capa.connect(envio); envio.connect(reverb);
      capas[nombre] = capa;
    });

    const pulso = 60 / 70; // 70 bpm, paseo tranquilo
    musica = {
      bus, filtro, capas, reverb,
      paso: 0, // corcheas desde el arranque
      proximoPaso: ctx.currentTime + 0.15,
      compas: 0,
      desplazamientoProgresion: 0,
      indiceMelodia: 4,
      repeticiones: 0,
      densidadCompas: 1,
      ultimaAplicacion: 0,
      timer: null,
    };
    aplicarObjetivos();
    musica.timer = setInterval(programar, 90);
    programar();

    function acordeActual() {
      const idx = (musica.compas + musica.desplazamientoProgresion) % PROGRESION.length;
      const a = ACORDES[PROGRESION[idx]];
      if (!transposicion) return a;
      return {
        bajo: a.bajo + transposicion,
        cuerdas: a.cuerdas.map((m) => m + transposicion),
        arpegio: a.arpegio.map((m) => m + transposicion),
      };
    }

    // Scheduler con lookahead: programa las corcheas que caen en los
    // próximos ~0,4 s. Las capas en silencio ni siquiera crean notas.
    function programar() {
      if (!ctx) return;
      const ahora = ctx.currentTime;
      if (musica.proximoPaso < ahora - 0.25) {
        // Pestaña suspendida / salto de reloj: retomar sin ráfaga.
        musica.proximoPaso = ahora + 0.08;
      }
      while (musica.proximoPaso < ahora + 0.4) {
        programarPaso(musica.paso, musica.proximoPaso);
        musica.proximoPaso += pulso / 2;
        musica.paso += 1;
      }
    }

    function programarPaso(paso, t) {
      const enCompas = paso % 8; // 8 corcheas por compás 4/4
      if (enCompas === 0) {
        if (paso > 0) {
          musica.compas += 1;
          if (musica.compas % PROGRESION.length === 0) {
            // Nuevo ciclo: entrar por otro punto de la progresión.
            musica.desplazamientoProgresion =
              (musica.desplazamientoProgresion + 5) % PROGRESION.length;
          }
        }
        // Densidad del compás: varía para que no suene a patrón fijo.
        musica.densidadCompas = (0.75 + azar() * 0.5) * objetivos.densidad;
        const acorde = acordeActual();
        if (objetivos.cuerdas > 0.03) {
          acorde.cuerdas.forEach((midi) =>
            notaCuerda(midi, t, pulso * 4, 0.028, capas.cuerdas));
        }
        if (objetivos.bajo > 0.03) {
          notaBajo(acorde.bajo, t, pulso * 3.6, 0.11, capas.bajo);
        }
      }
      const acorde = acordeActual();

      // Bajo: quinta/octava suave a mitad de compás, no siempre.
      if (enCompas === 4 && objetivos.bajo > 0.03 && azar() < 0.55) {
        notaBajo(acorde.bajo + (azar() < 0.5 ? 7 : 12), t, pulso * 1.8, 0.055, capas.bajo);
      }

      // Arpegio: figura que sube o baja según el compás, con huecos.
      if (objetivos.arpegio > 0.03 && azar() < 0.62 * musica.densidadCompas) {
        const notas = acorde.arpegio;
        const sube = (musica.compas % 2 === 0);
        const idx = sube
          ? (enCompas + musica.compas) % notas.length
          : notas.length - 1 - ((enCompas + musica.compas) % notas.length);
        notaArpegio(notas[idx] + 12, t, 0.032 + azar() * 0.014, capas.arpegio);
      }

      // Contracanto: notas largas en los tiempos 1 y 3, solo si la capa
      // está presente (molino y alrededores).
      if ((enCompas === 0 || enCompas === 4) && objetivos.contra > 0.03 && azar() < 0.7) {
        const base = acorde.cuerdas[Math.floor(azar() * acorde.cuerdas.length)];
        notaContra(base - 12, t, pulso * 2.1, 0.05, capas.contra);
      }

      // Melodía de piano: paseo aleatorio pentatónico con tendencia a
      // volver al centro; frases con respiraciones, no metrónomo.
      const esTiempo = enCompas % 2 === 0;
      const prob = (esTiempo ? 0.52 : 0.16) * musica.densidadCompas;
      if (azar() < prob) {
        const centro = (ESCALA.length - 1) / 2;
        let salto = Math.round((azar() + azar() + azar() - 1.5) * 2.4); // -4..4, centro frecuente
        if (musica.indiceMelodia > centro + 1.5) salto -= 1;
        if (musica.indiceMelodia < centro - 1.5) salto += 1;
        let nuevo = limitar(musica.indiceMelodia + salto, 0, ESCALA.length - 1);
        if (nuevo === musica.indiceMelodia) {
          musica.repeticiones += 1;
          if (musica.repeticiones > 1) { // evitar martilleo de la misma nota
            nuevo = limitar(nuevo + (azar() < 0.5 ? -1 : 1), 0, ESCALA.length - 1);
            musica.repeticiones = 0;
          }
        } else {
          musica.repeticiones = 0;
        }
        musica.indiceMelodia = nuevo;
        const vol = 0.085 + azar() * 0.045;
        notaPiano(ESCALA[nuevo] + transposicion, t, vol, capas.piano);
        // Armonía ocasional una tercera pentatónica por debajo.
        if (nuevo >= 2 && azar() < 0.22 * objetivos.cuerdas + 0.05) {
          notaPiano(ESCALA[nuevo - 2] + transposicion, t + 0.012, vol * 0.45, capas.piano);
        }
      }
    }
  }

  // Pensada para llamarse cada frame: guarda objetivos y, solo si algo
  // cambió de verdad y ha pasado un mínimo de tiempo, aplica rampas.
  function actualizarMusica(hitoNombre, intensidad = 0) {
    const nuevaIntensidad = limitar(Number(intensidad) || 0, 0, 1);
    const cambioHito = hitoNombre !== hitoActual;
    if (cambioHito) {
      hitoActual = hitoNombre || null;
      objetivos = { ...(HITOS[hitoActual] || CAPAS_DEFECTO) };
      if (mundoMusica === 'castillo' && musica && ctx) campanaLejana();
    }
    const cambioIntensidad = Math.abs(nuevaIntensidad - intensidadActual) > 0.02;
    intensidadActual = nuevaIntensidad;
    if (!musica || !ctx) return; // se aplicará al iniciar la música
    if (!cambioHito && !cambioIntensidad) return;
    if (!cambioHito && ctx.currentTime - musica.ultimaAplicacion < 0.12) return;
    aplicarObjetivos();
  }

    // Disparo de pintura: «pof» suave de aire + gota que sale.
  function disparo() {
    if (!asegurar()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + 0.18);
  }

  // Salpicadura al impactar: chapoteo corto de ruido filtrado.
  function salpicadura() {
    if (!asegurar()) return;
    const t = ctx.currentTime;
    const dur = 0.22;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < datos.length; i++) {
      datos[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / datos.length, 1.6);
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer;
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.frequency.setValueAtTime(1400, t);
    filtro.frequency.exponentialRampToValueAtTime(420, t + dur);
    filtro.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fuente.connect(filtro); filtro.connect(g); g.connect(master);
    fuente.start(t);
  }

  // Estallido de globo: «pop» seco de ruido + campanita alegre (más
  // aguda y con arpegio si se completa). Color equivocado: «plof».
  function globo(completa = false) {
    if (!asegurar()) return;
    const t = ctx.currentTime;
    const dur = 0.12;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < datos.length; i++) {
      datos[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / datos.length, 2.4);
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer;
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'highpass';
    filtro.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(completa ? 0.5 : 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    fuente.connect(filtro); filtro.connect(g); g.connect(master);
    fuente.start(t);
    diana(completa);
  }
  function diana(completa = false) {
    if (!asegurar()) return;
    const t = ctx.currentTime;
    const notas = completa ? [880, 1174.7, 1568] : [987.8, 1318.5];
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      const ti = t + i * 0.07;
      g.gain.setValueAtTime(0.0001, ti);
      g.gain.exponentialRampToValueAtTime(0.14, ti + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, ti + 0.45);
      osc.connect(g); g.connect(master);
      osc.start(ti); osc.stop(ti + 0.5);
    });
  }
  function colorEquivocado() {
    if (!asegurar()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(130, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + 0.2);
  }

  // Campana lejana del castillo: dos golpes graves con mucha sala.
  function campanaLejana() {
    if (!ctx || !musica) return;
    [0, 1.6].forEach((retraso, i) => {
      const t = ctx.currentTime + retraso;
      [98, 147, 196].forEach((freq, j) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        const vol = (i === 0 ? 0.055 : 0.04) / (j + 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
        osc.connect(g); g.connect(musica.reverb); g.connect(master);
        osc.start(t); osc.stop(t + 3.4);
      });
    });
  }

  // Variante musical por mundo: castillo grave y nocturno (-5
  // semitonos, campana lejana al pasar hitos), nieve luminosa de
  // mañana (+7, arpegio de campanillas), prado como siempre.
  function setMundo(nombre) {
    mundoMusica = nombre || 'prado';
    transposicion = nombre === 'castillo' ? -5 : nombre === 'nieve' ? 7 : 0;
    hitoActual = null; // fuerza recargar capas del próximo hito
  }

  // Viento del turbo: ruido filtrado cuyo volumen sigue al factor
  // turbo (0..1). Nodo perezoso creado la primera vez que se pide;
  // en reposo queda a volumen 0 (no es un fondo continuo audible).
  let vientoNodos = null;
  function vientoTurbo(factor) {
    if (!asegurar()) return;
    const f = limitar(Number(factor) || 0, 0, 1);
    if (!vientoNodos) {
      const dur = 2;
      const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
      const datos = buffer.getChannelData(0);
      let ultimo = 0;
      for (let i = 0; i < datos.length; i++) {
        // Ruido rosa aproximado: viento, no siseo blanco.
        ultimo = ultimo * 0.94 + (Math.random() * 2 - 1) * 0.06;
        datos[i] = ultimo * 3.2;
      }
      const fuente = ctx.createBufferSource();
      fuente.buffer = buffer;
      fuente.loop = true;
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = 520;
      filtro.Q.value = 0.55;
      const g = ctx.createGain();
      g.gain.value = 0;
      fuente.connect(filtro); filtro.connect(g); g.connect(master);
      fuente.start();
      vientoNodos = { filtro, ganancia: g };
    }
    const t = ctx.currentTime;
    vientoNodos.ganancia.gain.setTargetAtTime(f * 0.16, t, 0.35);
    vientoNodos.filtro.frequency.setTargetAtTime(420 + f * 620, t, 0.35);
  }

  return { asegurar, zumbido, campana, iniciarMusica, actualizarMusica, setMundo, disparo, salpicadura, diana, globo, colorEquivocado, vientoTurbo };
}
