// WebAudio synth: engine hum, skid, countdown beeps, finish fanfare. No audio files.
export function makeAudio() {
  const api = { ctx: null, engine: null, engineGain: null, skidGain: null, on: false };
  api.ensure = () => {
    if (api.ctx) {
      if (api.ctx.state === 'suspended') api.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      api.ctx = new Ctx();
      // Engine: sawtooth + sub square, pitch follows speed.
      api.engine = api.ctx.createOscillator();
      api.engine.type = 'sawtooth';
      api.engine.frequency.value = 60;
      const sub = api.ctx.createOscillator();
      sub.type = 'square'; sub.frequency.value = 30;
      api.engineGain = api.ctx.createGain();
      api.engineGain.gain.value = 0;
      const subGain = api.ctx.createGain();
      subGain.gain.value = 0.5;
      const filt = api.ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 900;
      api.engine.connect(filt); sub.connect(subGain); subGain.connect(filt);
      filt.connect(api.engineGain); api.engineGain.connect(api.ctx.destination);
      api.engine.start(); sub.start();
      api.subOsc = sub;
      // Skid: looped noise through a bandpass.
      const len = api.ctx.sampleRate;
      const buf = api.ctx.createBuffer(1, len, len);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = api.ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const bp = api.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
      api.skidGain = api.ctx.createGain(); api.skidGain.gain.value = 0;
      noise.connect(bp); bp.connect(api.skidGain); api.skidGain.connect(api.ctx.destination);
      noise.start();
      api.on = true;
    } catch { api.on = false; }
  };
  api.engineNote = (speed01, skidding) => {
    if (!api.on) return;
    const f = 55 + speed01 * 220;
    api.engine.frequency.setTargetAtTime(f, api.ctx.currentTime, 0.05);
    api.subOsc.frequency.setTargetAtTime(f / 2, api.ctx.currentTime, 0.05);
    api.engineGain.gain.setTargetAtTime(0.05 + speed01 * 0.05, api.ctx.currentTime, 0.1);
    api.skidGain.gain.setTargetAtTime(skidding ? 0.06 : 0, api.ctx.currentTime, 0.08);
  };
  api.beep = (freq, dur) => {
    if (!api.on) return;
    const o = api.ctx.createOscillator(), g = api.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, api.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, api.ctx.currentTime + dur);
    o.connect(g); g.connect(api.ctx.destination);
    o.start(); o.stop(api.ctx.currentTime + dur);
  };
  api.fanfare = () => {
    if (!api.on) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => api.beep(f, 0.35), i * 130);
    });
  };
  return api;
}
