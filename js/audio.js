// All sound is synthesised, so there are no audio files to load.
(function () {
  let c, out, eng, muted = false;
  const A = {
    start() {
      if (c) { c.resume?.(); return; }
      try { c = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
      out = c.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(c.destination);
      const f = c.createBiquadFilter(), g = c.createGain(), o = [1, 1.01, 0.5].map((k, i) => { const q = c.createOscillator(); q.type = i < 2 ? 'sawtooth' : 'square'; q.connect(f); q.start(); return [q, k]; });
      f.type = 'lowpass'; f.frequency.value = 210; g.gain.value = 0; f.connect(g); g.connect(out); eng = { o, f, g };
    },
    mute(m) { muted = m; if (c) out.gain.setTargetAtTime(m ? 0 : 0.5, c.currentTime, 0.03); },
    engine(v, on) { // v = 0..1 of top speed, with a pretend gearbox
      if (!c) return; const t = c.currentTime, gear = v * 3.2 % 1, hz = v > 0.95 ? 74 : 46 + gear * 26;
      for (const [q, k] of eng.o) q.frequency.setTargetAtTime(hz * k, t, 0.12); eng.f.frequency.setTargetAtTime(170 + v * 130, t, 0.2); eng.g.gain.setTargetAtTime(on ? 0.14 : 0, t, 0.15);
    },
    tone(freqs, dur, vol, type = 'sawtooth', at = 0, cut = 1800) {
      if (!c || muted) return; const t = c.currentTime + at, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.setValueAtTime(vol, t + dur - 0.06); g.gain.linearRampToValueAtTime(0, t + dur); f.connect(g); g.connect(out);
      for (const h of freqs) { const o = c.createOscillator(); o.type = type; o.frequency.value = h; o.connect(f); o.start(t); o.stop(t + dur + 0.02); }
    },
    airhorn() { A.tone([233, 294, 349, 235], 0.85, 0.13); },
    honk(anger) { const b = 370 + Math.random() * 130, long = anger > 65; A.tone([b, b * 1.25], long ? 0.5 : 0.13, 0.05, 'square', 0, 1500); if (!long) A.tone([b, b * 1.25], 0.13, 0.05, 'square', 0.19, 1500); },
    crash(big) {
      if (!c || muted) return; const n = c.sampleRate * 0.4 | 0, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = big ? 900 : 1700; g.gain.value = big ? 0.9 : 0.5; s.connect(f); f.connect(g); g.connect(out); s.start(); A.tone([62], 0.2, 0.3, 'sine');
    },
    blip(good) { good ? [523, 784].forEach((h, i) => A.tone([h], 0.12, 0.08, 'triangle', i * 0.09, 4000)) : A.tone([660], 0.07, 0.05, 'triangle', 0, 4000); },
    finish(ok) { (ok ? [392, 494, 587, 784] : [330, 311, 294, 220]).forEach((h, i) => A.tone([h, h * 1.5], i === 3 ? 0.7 : 0.17, 0.08, 'triangle', i * 0.18, 3500)); }
  };
  window.SFX = A;
})();
