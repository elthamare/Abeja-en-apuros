// Sonido generado con WebAudio, sin archivos.
// Zumbido de alas: oscilador diente de sierra grave con trémolo rápido
// (batido de alas) + ruido filtrado. Suena al despegar y en cada vuelta.
export function crearSonido() {
  let ctx = null, master = null, zumbidoNodos = null;

  function asegurar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return true;
  }

  // Zumbido durante unos segundos, con envolvente suave y tono según velocidad.
  function zumbido(segundos = 3.5, velocidad = 13) {
    if (!asegurar()) return;
    detenerZumbido();
    const ahora = ctx.currentTime;
    const ganancia = ctx.createGain();
    ganancia.gain.setValueAtTime(0, ahora);
    ganancia.gain.linearRampToValueAtTime(0.16, ahora + 0.4);
    ganancia.gain.setValueAtTime(0.16, ahora + segundos - 0.8);
    ganancia.gain.linearRampToValueAtTime(0, ahora + segundos);
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'bandpass';
    filtro.frequency.value = 420 + velocidad * 14;
    filtro.Q.value = 1.1;
    // Dos osciladores desafinados = zumbido con cuerpo.
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
    osc1.frequency.value = 165 + velocidad * 4;
    const osc2 = ctx.createOscillator(); osc2.type = 'square';
    osc2.frequency.value = (165 + velocidad * 4) * 2.02;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    // Trémolo del batido de alas (~28 Hz).
    const tremolo = ctx.createOscillator(); tremolo.frequency.value = 28;
    const tremoloGain = ctx.createGain(); tremoloGain.gain.value = 0.45;
    const tremoloBase = ctx.createGain(); tremoloBase.gain.value = 0.62;
    tremolo.connect(tremoloGain); tremoloGain.connect(tremoloBase.gain);
    osc1.connect(tremoloBase); osc2.connect(g2); g2.connect(tremoloBase);
    tremoloBase.connect(filtro); filtro.connect(ganancia); ganancia.connect(master);
    [osc1, osc2, tremolo].forEach((o) => { o.start(ahora); o.stop(ahora + segundos + 0.1); });
    zumbidoNodos = { osc1, osc2, tremolo, ganancia };
  }

  function detenerZumbido() {
    if (!zumbidoNodos || !ctx) return;
    try {
      zumbidoNodos.ganancia.gain.cancelScheduledValues(ctx.currentTime);
      zumbidoNodos.ganancia.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.15);
      [zumbidoNodos.osc1, zumbidoNodos.osc2, zumbidoNodos.tremolo]
        .forEach((o) => o.stop(ctx.currentTime + 0.2));
    } catch (e) { /* ya detenido */ }
    zumbidoNodos = null;
  }

  // Ambiente suave: brisa filtrada muy baja, en bucle.
  function ambiente() {
    if (!asegurar()) return;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    let ultimo = 0;
    for (let i = 0; i < len; i++) { // ruido rosa aproximado
      const blanco = Math.random() * 2 - 1;
      ultimo = (ultimo + 0.02 * blanco) / 1.02;
      datos[i] = ultimo * 3.2;
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer; fuente.loop = true;
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass'; filtro.frequency.value = 480;
    const g = ctx.createGain(); g.gain.value = 0.05;
    fuente.connect(filtro); filtro.connect(g); g.connect(master);
    fuente.start();
    // Grillos del atardecer, muy bajitos: pulso agudo con trémolo lento.
    const grillo = ctx.createOscillator(); grillo.type = 'sine';
    grillo.frequency.value = 4300;
    const gGrillo = ctx.createGain(); gGrillo.gain.value = 0.006;
    const pulso = ctx.createOscillator(); pulso.frequency.value = 13;
    const pulsoGain = ctx.createGain(); pulsoGain.gain.value = 0.005;
    pulso.connect(pulsoGain); pulsoGain.connect(gGrillo.gain);
    const filtroGrillo = ctx.createBiquadFilter();
    filtroGrillo.type = 'bandpass'; filtroGrillo.frequency.value = 4300; filtroGrillo.Q.value = 6;
    grillo.connect(filtroGrillo); filtroGrillo.connect(gGrillo); gGrillo.connect(master);
    grillo.start(); pulso.start();
  }

  // Campanita de checkpoint/vuelta completa.
  function campana() {
    if (!asegurar()) return;
    [880, 1174.7, 1568].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain();
      const t = ctx.currentTime + i * 0.13;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 1);
    });
  }

  return { asegurar, zumbido, ambiente, campana };
}
