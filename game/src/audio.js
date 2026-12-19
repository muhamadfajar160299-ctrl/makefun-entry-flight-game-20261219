"use strict";
/* Solstice Reef — procedural WebAudio: piston/jet engine, slipstream wind,
   stall horn, ring chime, cargo thump and a soft touchdown chirp.
   No audio files; everything is oscillators and filtered noise. */
const FlightAudio = (() => {
  let ctx = null, engineOsc = null, engineOsc2 = null, engineGain = null;
  let windSrc = null, windFilter = null, windGain = null, master = null;
  let hornOsc = null, hornGain = null;

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator(); engineOsc.type = "sawtooth";
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = "square";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass"; engineFilter.frequency.value = 620;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(engineFilter); engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource(); windSrc.buffer = buffer; windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass"; windFilter.frequency.value = 480; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    windSrc.start();
    hornOsc = ctx.createOscillator(); hornOsc.type = "triangle"; hornOsc.frequency.value = 880;
    hornGain = ctx.createGain(); hornGain.gain.value = 0;
    hornOsc.connect(hornGain); hornGain.connect(master);
    hornOsc.start();
    return true;
  }
  function update(st, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const jet = st.spec.kind === "jet";
    const rpm = flying ? 0.25 + st.throttle * 0.75 : 0;
    const base = jet ? 320 + rpm * 900 : 52 + rpm * 96;
    engineOsc.frequency.setTargetAtTime(base, t, 0.08);
    engineOsc2.frequency.setTargetAtTime(base * (jet ? 1.5 : 2.02), t, 0.08);
    engineGain.gain.setTargetAtTime(flying ? 0.028 + rpm * 0.05 : 0, t, 0.12);
    windFilter.frequency.setTargetAtTime(300 + st.speed * 9, t, 0.1);
    windGain.gain.setTargetAtTime(flying ? SR.clamp(st.speed / 900, 0, 0.11) : 0, t, 0.15);
    hornGain.gain.setTargetAtTime(st.stalled && flying ? 0.035 : 0, t, 0.05);
  }
  function blip(freq, dur, gain, type) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type || "sine"; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  return {
    unlock: ensure,
    update,
    ringChime() { blip(880, 0.35, 0.12); setTimeout(() => blip(1318, 0.45, 0.1), 90); },
    cargoThump() { blip(72, 0.5, 0.22, "triangle"); },
    touchdown() { blip(2400, 0.12, 0.05); blip(180, 0.3, 0.14, "triangle"); },
    click() { blip(660, 0.07, 0.05, "triangle"); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => blip(f, 0.6, 0.1, "triangle"), i * 130)); },
  };
})();
