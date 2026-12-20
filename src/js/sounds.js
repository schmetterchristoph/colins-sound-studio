// Klangerzeugung: Drums, Bass, Gitarren-Synth und Effektkette.
// Alles läuft mit jedem BaseAudioContext (live und offline für den MP3-Export).
(function () {
  const S = {};
  const noiseCache = new WeakMap();
  const irCache = new WeakMap();
  const pluckCache = new Map();

  function noiseBuffer(ctx) {
    let b = noiseCache.get(ctx);
    if (!b) {
      b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseCache.set(ctx, b);
    }
    return b;
  }
  S.noiseBuffer = noiseBuffer;

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function noise(ctx, t, dur, out) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    src.connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return src;
  }

  // ---------------- Drum-Kits ----------------
  S.KITS = {
    rock:  { name: 'Rock-Kit',    kickF: [160, 48], kickD: 0.42, snareTone: 190, snareHP: 1200, snareD: 0.22, hatHP: 7500, tomF: [220, 150, 100], crashD: 1.8, bright: 1 },
    metal: { name: 'Metal-Kit',   kickF: [190, 55], kickD: 0.25, snareTone: 230, snareHP: 1600, snareD: 0.18, hatHP: 8500, tomF: [250, 170, 115], crashD: 1.6, bright: 1.25, kickClick: 1.6 },
    e808:  { name: 'Elektro 808', kickF: [120, 40], kickD: 0.9, snareTone: 240, snareHP: 2000, snareD: 0.16, hatHP: 9000, tomF: [180, 130, 90], crashD: 1.2, bright: 0.9, clapSnare: true },
    lofi:  { name: 'Lo-Fi Vintage', kickF: [130, 50], kickD: 0.35, snareTone: 170, snareHP: 900, snareD: 0.25, hatHP: 6000, tomF: [200, 140, 95], crashD: 1.4, bright: 0.6, lofi: true }
  };

  S.DRUM_ROWS = [
    { id: 'crash', name: 'Crash' },
    { id: 'ride', name: 'Ride' },
    { id: 'openhat', name: 'Open Hi-Hat' },
    { id: 'hihat', name: 'Hi-Hat' },
    { id: 'tom1', name: 'Tom hoch' },
    { id: 'tom2', name: 'Tom tief' },
    { id: 'clap', name: 'Clap' },
    { id: 'snare', name: 'Snare' },
    { id: 'kick', name: 'Bassdrum' }
  ];

  S.drum = function (ctx, out, id, t, vel, kitId) {
    const k = S.KITS[kitId] || S.KITS.rock;
    const v = Math.max(0.05, Math.min(1.3, vel));
    let dest = out;
    if (k.lofi) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; lp.connect(out); dest = lp;
    }
    switch (id) {
      case 'kick': {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(k.kickF[0], t);
        o.frequency.exponentialRampToValueAtTime(k.kickF[1], t + 0.12);
        env(g, t, 1.0 * v, 0.002, k.kickD);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + k.kickD + 0.1);
        const cg = ctx.createGain(); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
        env(cg, t, 0.25 * v * (k.kickClick || 1), 0.001, 0.02);
        hp.connect(cg); cg.connect(dest); noise(ctx, t, 0.04, hp);
        break;
      }
      case 'snare': {
        if (k.clapSnare) { S.drum(ctx, out, 'clap', t, vel * 0.9, 'rock'); }
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = k.snareHP;
        const g = ctx.createGain(); env(g, t, 0.75 * v, 0.001, k.snareD);
        hp.connect(g); g.connect(dest); noise(ctx, t, k.snareD + 0.05, hp);
        const o = ctx.createOscillator(); const og = ctx.createGain(); o.type = 'triangle';
        o.frequency.setValueAtTime(k.snareTone * 1.4, t); o.frequency.exponentialRampToValueAtTime(k.snareTone, t + 0.05);
        env(og, t, 0.55 * v, 0.001, 0.1); o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.2);
        break;
      }
      case 'hihat':
      case 'openhat': {
        const open = id === 'openhat';
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = k.hatHP;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 10000 * k.bright; bp.Q.value = 0.6;
        const g = ctx.createGain(); const d = open ? 0.32 : 0.05;
        env(g, t, (open ? 0.35 : 0.3) * v, 0.001, d);
        hp.connect(bp); bp.connect(g); g.connect(dest); noise(ctx, t, d + 0.05, hp);
        break;
      }
      case 'ride': {
        const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 6000 * k.bright; hp.Q.value = 1.5;
        const g = ctx.createGain(); env(g, t, 0.22 * v, 0.001, 0.6);
        hp.connect(g); g.connect(dest); noise(ctx, t, 0.7, hp);
        [587, 845, 1203].forEach((f) => {
          const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * 2.4;
          const og = ctx.createGain(); env(og, t, 0.025 * v, 0.001, 0.5);
          o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.6);
        });
        break;
      }
      case 'crash': {
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500;
        const g = ctx.createGain(); env(g, t, 0.45 * v, 0.002, k.crashD);
        hp.connect(g); g.connect(dest); noise(ctx, t, k.crashD + 0.1, hp);
        break;
      }
      case 'tom1':
      case 'tom2': {
        const f = id === 'tom1' ? k.tomF[0] : k.tomF[2];
        const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'sine';
        o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
        env(g, t, 0.8 * v, 0.002, 0.38); o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.5);
        const ng = ctx.createGain(); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
        env(ng, t, 0.15 * v, 0.001, 0.06); lp.connect(ng); ng.connect(dest); noise(ctx, t, 0.1, lp);
        break;
      }
      case 'clap': {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.9;
        bp.connect(dest);
        [0, 0.011, 0.022, 0.034].forEach((off, i) => {
          const g = ctx.createGain(); env(g, t + off, (i === 3 ? 0.7 : 0.45) * v, 0.001, i === 3 ? 0.18 : 0.01);
          g.connect(bp); noise(ctx, t + off, 0.2, g);
        });
        break;
      }
      case 'sticks': {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 4;
        const g = ctx.createGain(); env(g, t, 0.9 * v, 0.001, 0.05);
        bp.connect(g); g.connect(dest); noise(ctx, t, 0.08, bp);
        const o = ctx.createOscillator(); o.frequency.value = 1900; const og = ctx.createGain(); env(og, t, 0.25 * v, 0.001, 0.03);
        o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.06);
        break;
      }
      case 'click': {
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = vel > 1 ? 1760 : 1320;
        const g = ctx.createGain(); env(g, t, 0.25, 0.001, 0.03);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.05);
        break;
      }
    }
  };

  // ---------------- Bass ----------------
  S.BASS_SOUNDS = {
    finger: { name: 'E-Bass Finger', wave: 'sawtooth', cutoff: 700, env: 900, q: 1, decay: 0.9, sub: 0.6 },
    pick:   { name: 'E-Bass Plektrum', wave: 'sawtooth', cutoff: 1300, env: 2200, q: 2, decay: 0.6, sub: 0.4 },
    synth:  { name: 'Synth-Bass', wave: 'square', cutoff: 500, env: 2600, q: 8, decay: 0.4, sub: 0.5 },
    sub:    { name: 'Sub-Bass 808', wave: 'sine', cutoff: 400, env: 100, q: 0.5, decay: 1.4, sub: 0.2 }
  };

  S.bass = function (ctx, out, midi, t, dur, vel, soundId) {
    const s = S.BASS_SOUNDS[soundId] || S.BASS_SOUNDS.finger;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const o = ctx.createOscillator(); o.type = s.wave; o.frequency.value = f;
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = f;
    const subG = ctx.createGain(); subG.gain.value = s.sub;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = s.q;
    lp.frequency.setValueAtTime(s.cutoff + s.env, t);
    lp.frequency.exponentialRampToValueAtTime(s.cutoff, t + 0.15);
    const g = ctx.createGain();
    const len = Math.max(0.08, dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.5 * vel * Math.exp(-len / s.decay) + 0.0002, t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.06);
    o.connect(lp); sub.connect(subG); subG.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); sub.start(t); o.stop(t + len + 0.1); sub.stop(t + len + 0.1);
  };

  // ---------------- Gitarren-Synth (Karplus-Strong) ----------------
  S.GUITAR_SOUNDS = {
    electric: { name: 'E-Gitarre', damp: 0.996, bright: 0.5, body: 0 },
    acoustic: { name: 'Akustik-Gitarre', damp: 0.994, bright: 0.75, body: 1 },
    muted:    { name: 'Palm-Mute', damp: 0.97, bright: 0.3, body: 0 },
    lead:     { name: 'Synth-Lead', synth: 'lead' },
    piano:    { name: 'Klavier', synth: 'piano' },
    organ:    { name: 'Rock-Orgel', synth: 'organ' },
    strings:  { name: 'Streicher', synth: 'strings' },
    pad:      { name: 'Synth-Teppich', synth: 'pad' },
    brass:    { name: 'Bläser', synth: 'brass' },
    flute:    { name: 'Flöte', synth: 'flute' },
    bell:     { name: 'Glocken', synth: 'bell' }
  };

  function pluck(sr, midi, kind) {
    const key = sr + ':' + midi + ':' + kind;
    if (pluckCache.has(key)) return pluckCache.get(key);
    const s = S.GUITAR_SOUNDS[kind];
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const len = Math.floor(sr * 2.5);
    const out = new Float32Array(len);
    const N = Math.max(2, Math.round(sr / f));
    const buf = new Float32Array(N);
    let last = 0;
    for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; last = last + s.bright * (r - last); buf[i] = last; }
    let idx = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const cur = buf[idx];
      const nxt = buf[(idx + 1) % N];
      const v = s.damp * 0.5 * (cur + nxt);
      buf[idx] = v;
      out[i] = cur;
      idx = (idx + 1) % N;
      prev = cur;
    }
    let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
    if (peak > 0) for (let i = 0; i < len; i++) out[i] /= peak;
    pluckCache.set(key, out);
    return out;
  }

  // Synth-Instrumente: Hüllkurve (Attack, Decay-Zeitkonstante, Sustain, Release)
  function adsr(g, t, len, peak, a, d, sus, r) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus + 0.0001, t + a, d);
    g.gain.setTargetAtTime(0.0001, t + Math.max(a, len), r / 4);
    return t + Math.max(a, len) + r + 0.05;
  }
  function osc(ctx, type, f, dest, t, end, gain, detune) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (detune) o.detune.value = detune;
    let n = o;
    if (gain != null) { const gg = ctx.createGain(); gg.gain.value = gain; o.connect(gg); n = gg; }
    n.connect(dest); o.start(t); o.stop(end); return o;
  }
  function synthVoice(ctx, g, type, f, t, len, vel) {
    const v = vel;
    let end;
    switch (type) {
      case 'piano': {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.connect(g);
        lp.frequency.setValueAtTime(Math.min(12000, f * 12), t); lp.frequency.setTargetAtTime(f * 3, t, 0.4);
        end = adsr(g, t, len, 0.32 * v, 0.004, 0.9, 0.12, 0.35);
        osc(ctx, 'triangle', f, lp, t, end, 1); osc(ctx, 'sine', f * 2, lp, t, end, 0.35); osc(ctx, 'sine', f * 3.01, lp, t, end, 0.12);
        break;
      }
      case 'organ': {
        end = adsr(g, t, len, 0.13 * v, 0.01, 0.1, 1, 0.08);
        [[1, 1], [2, 0.7], [3, 0.5], [4, 0.35], [6, 0.2], [0.5, 0.6]].forEach(([h, a]) => osc(ctx, 'sine', f * h, g, t, end, a));
        const tr = ctx.createOscillator(); tr.frequency.value = 6.5; const tg = ctx.createGain(); tg.gain.value = 0.03 * v; tr.connect(tg); tg.connect(g.gain); tr.start(t); tr.stop(end);
        break;
      }
      case 'strings': {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 6); lp.connect(g);
        end = adsr(g, t, len, 0.12 * v, 0.25, 0.6, 0.85, 0.5);
        [-9, -3, 4, 10].forEach((dt) => osc(ctx, 'sawtooth', f, lp, t, end, 0.5, dt));
        break;
      }
      case 'pad': {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4; lp.connect(g);
        lp.frequency.setValueAtTime(f * 2, t); lp.frequency.linearRampToValueAtTime(f * 8, t + Math.max(0.5, len));
        end = adsr(g, t, len, 0.14 * v, 0.5, 1, 0.9, 1.2);
        [-12, 0, 12].forEach((dt) => osc(ctx, 'triangle', f, lp, t, end, 0.6, dt));
        osc(ctx, 'sawtooth', f / 2, lp, t, end, 0.25, 0);
        break;
      }
      case 'brass': {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.connect(g);
        lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 7, t + 0.08); lp.frequency.setTargetAtTime(f * 4, t + 0.08, 0.3);
        end = adsr(g, t, len, 0.2 * v, 0.05, 0.4, 0.8, 0.12);
        osc(ctx, 'sawtooth', f, lp, t, end, 0.7, -5); osc(ctx, 'sawtooth', f, lp, t, end, 0.7, 6);
        break;
      }
      case 'flute': {
        end = adsr(g, t, len, 0.28 * v, 0.06, 0.3, 0.85, 0.12);
        const o = osc(ctx, 'sine', f, g, t, end, 1); osc(ctx, 'sine', f * 2, g, t, end, 0.08);
        const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = f * 0.006;
        vib.connect(vg); vg.connect(o.frequency); vib.start(t + 0.2); vib.stop(end);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2;
        const ng = ctx.createGain(); ng.gain.value = 0.15; bp.connect(ng); ng.connect(g); noise(ctx, t, end - t, bp);
        break;
      }
      case 'bell': {
        end = adsr(g, t, Math.max(len, 0.1), 0.22 * v, 0.002, 1.2, 0.0001, 1.5);
        [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]].forEach(([h, a]) => osc(ctx, 'sine', f * h, g, t, end + 1.5, a));
        break;
      }
      default: { // lead
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 3; lp.connect(g);
        end = adsr(g, t, len, 0.25 * v, 0.01, 0.3, 0.85, 0.12);
        osc(ctx, 'sawtooth', f, lp, t, end); osc(ctx, 'square', f * 1.005, lp, t, end);
      }
    }
  }

  S.guitarNote = function (ctx, out, midi, t, dur, vel, kind) {
    const s = S.GUITAR_SOUNDS[kind] || S.GUITAR_SOUNDS.electric;
    const len = Math.max(0.1, dur);
    const g = ctx.createGain();
    g.connect(out);
    if (s.synth) { synthVoice(ctx, g, s.synth, 440 * Math.pow(2, (midi - 69) / 12), t, len, vel); return; }
    const data = pluck(ctx.sampleRate, midi, kind);
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data, 0);
    const src = ctx.createBufferSource(); src.buffer = b;
    let node = src;
    if (s.body) {
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 200; pk.gain.value = 6; pk.Q.value = 1.2;
      node.connect(pk); node = pk;
    }
    node.connect(g);
    g.gain.setValueAtTime(0.6 * vel, t);
    g.gain.setValueAtTime(0.6 * vel, t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.08);
    src.start(t); src.stop(t + len + 0.1);
  };

  // ---------------- Effekte ----------------
  function makeCurve(amount, type) {
    const n = 2048; const c = new Float32Array(n);
    const k = amount * 120 + 1;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      if (type === 'fuzz') c[i] = Math.sign(x) * (1 - Math.exp(-Math.abs(x) * k * 0.6));
      else if (type === 'over') c[i] = Math.tanh(x * (1 + amount * 12));
      else c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return c;
  }

  function impulse(ctx, seconds, decay) {
    const key = seconds + ':' + decay;
    let m = irCache.get(ctx); if (!m) { m = {}; irCache.set(ctx, m); }
    if (m[key]) return m[key];
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    m[key] = b; return b;
  }

  S.FX_LIST = [
    { id: 'comp', name: 'Kompressor', icon: '🗜️', params: [{ id: 'amount', name: 'Stärke', def: 0.5 }] },
    { id: 'wah', name: 'Auto-Wah', icon: '🌊', params: [{ id: 'speed', name: 'Tempo', def: 0.4 }, { id: 'depth', name: 'Tiefe', def: 0.7 }] },
    { id: 'drive', name: 'Verzerrer', icon: '🔥', params: [{ id: 'gain', name: 'Gain', def: 0.6 }, { id: 'tone', name: 'Ton', def: 0.6 }, { id: 'type', name: 'Art', def: 0.5, choices: ['Overdrive', 'Distortion', 'Fuzz'] }] },
    { id: 'eq', name: 'Amp-EQ', icon: '🎚️', params: [{ id: 'bass', name: 'Bass', def: 0.5 }, { id: 'mid', name: 'Mitten', def: 0.5 }, { id: 'treble', name: 'Höhen', def: 0.5 }] },
    { id: 'chorus', name: 'Chorus', icon: '✨', params: [{ id: 'rate', name: 'Tempo', def: 0.3 }, { id: 'mix', name: 'Mix', def: 0.5 }] },
    { id: 'phaser', name: 'Phaser', icon: '🌀', params: [{ id: 'rate', name: 'Tempo', def: 0.3 }, { id: 'mix', name: 'Mix', def: 0.5 }] },
    { id: 'tremolo', name: 'Tremolo', icon: '〰️', params: [{ id: 'rate', name: 'Tempo', def: 0.5 }, { id: 'depth', name: 'Tiefe', def: 0.6 }] },
    { id: 'delay', name: 'Echo', icon: '🔁', params: [{ id: 'time', name: 'Zeit', def: 0.5, choices: ['1/16', '1/8', '1/8 punk.', '1/4'] }, { id: 'feedback', name: 'Wdh.', def: 0.4 }, { id: 'mix', name: 'Mix', def: 0.35 }] },
    { id: 'reverb', name: 'Hall', icon: '🏟️', params: [{ id: 'size', name: 'Raum', def: 0.5, choices: ['Zimmer', 'Club', 'Halle', 'Stadion'] }, { id: 'mix', name: 'Mix', def: 0.3 }] }
  ];

  function choice(p, val) { return Math.min(p.choices.length - 1, Math.floor(val * p.choices.length)); }
  S.choiceIndex = (fxId, paramId, val) => {
    const p = S.FX_LIST.find((f) => f.id === fxId).params.find((q) => q.id === paramId);
    return choice(p, val);
  };

  function lfo(ctx, rate, depth, target, t0) {
    const o = ctx.createOscillator(); o.frequency.value = rate;
    const g = ctx.createGain(); g.gain.value = depth;
    o.connect(g); g.connect(target); o.start(t0 || 0);
    return o;
  }

  // Baut die Effektkette und gibt den Eingang zurück
  S.buildFx = function (ctx, out, fx, bpm) {
    let input = ctx.createGain();
    let node = input;
    const on = (id) => fx[id] && fx[id].on;
    const p = (id, k) => (fx[id] && fx[id][k] != null ? fx[id][k] : S.FX_LIST.find((f) => f.id === id).params.find((q) => q.id === k).def);

    if (on('comp')) {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -10 - p('comp', 'amount') * 35; c.ratio.value = 4 + p('comp', 'amount') * 8;
      c.attack.value = 0.005; c.release.value = 0.15;
      const mg = ctx.createGain(); mg.gain.value = 1 + p('comp', 'amount') * 1.5;
      node.connect(c); c.connect(mg); node = mg;
    }
    if (on('wah')) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5; bp.frequency.value = 900;
      lfo(ctx, 0.5 + p('wah', 'speed') * 5, 300 + p('wah', 'depth') * 900, bp.frequency);
      const mg = ctx.createGain(); mg.gain.value = 2.2;
      node.connect(bp); bp.connect(mg); node = mg;
    }
    if (on('drive')) {
      const types = ['over', 'dist', 'fuzz'];
      const type = types[choice(S.FX_LIST[2].params[2], p('drive', 'type'))];
      const pre = ctx.createGain(); pre.gain.value = 1 + p('drive', 'gain') * 8;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
      const ws = ctx.createWaveShaper(); ws.curve = makeCurve(p('drive', 'gain'), type); ws.oversample = '4x';
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1200 + p('drive', 'tone') * 6500;
      const cab = ctx.createBiquadFilter(); cab.type = 'peaking'; cab.frequency.value = 2200; cab.gain.value = -4; cab.Q.value = 0.8;
      const post = ctx.createGain(); post.gain.value = 0.35;
      node.connect(hp); hp.connect(pre); pre.connect(ws); ws.connect(tone); tone.connect(cab); cab.connect(post); node = post;
    }
    if (on('eq')) {
      const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 200; lo.gain.value = (p('eq', 'bass') - 0.5) * 24;
      const mi = ctx.createBiquadFilter(); mi.type = 'peaking'; mi.frequency.value = 800; mi.Q.value = 0.9; mi.gain.value = (p('eq', 'mid') - 0.5) * 24;
      const hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 3200; hi.gain.value = (p('eq', 'treble') - 0.5) * 24;
      node.connect(lo); lo.connect(mi); mi.connect(hi); node = hi;
    }
    if (on('chorus')) {
      const mix = p('chorus', 'mix');
      const sum = ctx.createGain(); const dry = ctx.createGain(); dry.gain.value = 1 - mix * 0.4;
      node.connect(dry); dry.connect(sum);
      [0.012, 0.019].forEach((base, i) => {
        const d = ctx.createDelay(0.1); d.delayTime.value = base;
        lfo(ctx, 0.3 + p('chorus', 'rate') * 3 + i * 0.13, 0.003, d.delayTime);
        const w = ctx.createGain(); w.gain.value = mix * 0.6;
        node.connect(d); d.connect(w); w.connect(sum);
      });
      node = sum;
    }
    if (on('phaser')) {
      const mix = p('phaser', 'mix');
      const sum = ctx.createGain(); node.connect(sum);
      let ap = node;
      const lfoG = ctx.createGain(); lfoG.gain.value = 800;
      const o = ctx.createOscillator(); o.frequency.value = 0.1 + p('phaser', 'rate') * 2; o.connect(lfoG); o.start();
      for (let i = 0; i < 4; i++) {
        const f = ctx.createBiquadFilter(); f.type = 'allpass'; f.frequency.value = 1000 + i * 300; f.Q.value = 0.7;
        lfoG.connect(f.frequency); ap.connect(f); ap = f;
      }
      const w = ctx.createGain(); w.gain.value = mix; ap.connect(w); w.connect(sum);
      node = sum;
    }
    if (on('tremolo')) {
      const g = ctx.createGain(); const depth = p('tremolo', 'depth') * 0.5;
      g.gain.value = 1 - depth;
      lfo(ctx, 2 + p('tremolo', 'rate') * 10, depth, g.gain);
      node.connect(g); node = g;
    }
    if (on('delay')) {
      const beats = [0.25, 0.5, 0.75, 1][choice(S.FX_LIST[7].params[0], p('delay', 'time'))];
      const d = ctx.createDelay(3); d.delayTime.value = Math.min(2.9, beats * 60 / bpm);
      const fb = ctx.createGain(); fb.gain.value = p('delay', 'feedback') * 0.85;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
      const w = ctx.createGain(); w.gain.value = p('delay', 'mix');
      const sum = ctx.createGain();
      node.connect(sum); node.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(w); w.connect(sum);
      node = sum;
    }
    if (on('reverb')) {
      const sizes = [[0.6, 4], [1.4, 3], [2.6, 2.5], [4.2, 2]];
      const [sec, dec] = sizes[choice(S.FX_LIST[8].params[0], p('reverb', 'size'))];
      const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, sec, dec);
      const w = ctx.createGain(); w.gain.value = p('reverb', 'mix') * 0.9;
      const dry = ctx.createGain(); dry.gain.value = 1 - p('reverb', 'mix') * 0.3;
      const sum = ctx.createGain();
      node.connect(dry); dry.connect(sum); node.connect(conv); conv.connect(w); w.connect(sum);
      node = sum;
    }
    node.connect(out);
    return input;
  };

  // ---------------- Extras ----------------
  S.applause = function (ctx, out, t, dur) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.5;
    const master = ctx.createGain(); master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.5, t + 0.6);
    master.gain.setValueAtTime(0.5, t + dur - 1.2);
    master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bp.connect(master); master.connect(out);
    const claps = Math.floor(dur * 45);
    for (let i = 0; i < claps; i++) {
      const tt = t + Math.random() * dur;
      const g = ctx.createGain(); env(g, tt, 0.15 + Math.random() * 0.25, 0.001, 0.03 + Math.random() * 0.03);
      g.connect(bp); noise(ctx, tt, 0.08, g);
    }
    // Jubel-Rauschen
    const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = 0.3;
    const cg = ctx.createGain(); cg.gain.value = 0.15; lp.connect(cg); cg.connect(master);
    noise(ctx, t, dur, lp);
  };

  S.vinyl = function (ctx, out, t, dur) {
    const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 3000; lp.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.02; lp.connect(g); g.connect(out);
    for (let s = 0; s < dur; s += 1.9) noise(ctx, t + s, Math.min(2, dur - s), lp);
    const pops = Math.floor(dur * 6);
    for (let i = 0; i < pops; i++) {
      const tt = t + Math.random() * dur;
      const pg = ctx.createGain(); env(pg, tt, 0.05 + Math.random() * 0.25, 0.0005, 0.004);
      pg.connect(out); noise(ctx, tt, 0.01, pg);
    }
  };

  S.riser = function (ctx, out, t, dur) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(8000, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    bp.connect(g); g.connect(out); noise(ctx, t, dur + 0.05, bp);
  };

  // ---------------- Stimm-Effekte ----------------
  // pitch: Halbtöne für Tonhöhen-Verschiebung (wird in der Engine vorberechnet)
  S.VOICES = [
    { id: 'natural',  name: 'Natürlich',      icon: '🎤', desc: 'deine echte Stimme' },
    { id: 'hall',     name: 'Konzert-Hall',   icon: '🏛️', desc: 'warmer Raumklang' },
    { id: 'stadium',  name: 'Stadion-Echo',   icon: '🏟️', desc: 'riesig mit Echo' },
    { id: 'choir',    name: 'Chor',           icon: '👥', desc: 'klingt wie viele Sänger' },
    { id: 'harmony',  name: 'Harmonie',       icon: '🎶', desc: '3 Stimmen: du + Terz + Quinte', pitch: [0, 4, 7] },
    { id: 'double',   name: 'Doppelt',        icon: '👯', desc: 'du + eine Oktave tiefer', pitch: [0, -12] },
    { id: 'robot',    name: 'Roboter',        icon: '🤖', desc: 'metallische Maschinenstimme' },
    { id: 'monster',  name: 'Monster',        icon: '👹', desc: 'tief und gruselig', pitch: [-7] },
    { id: 'mickey',   name: 'Mickey',         icon: '🐭', desc: 'hoch und quietschig', pitch: [7] },
    { id: 'radio',    name: 'Altes Radio',    icon: '📻', desc: 'dünn wie aus dem Lautsprecher' },
    { id: 'megaphone',name: 'Megafon',        icon: '📢', desc: 'verzerrt und laut' },
    { id: 'alien',    name: 'Alien',          icon: '👽', desc: 'schwebend aus dem All' }
  ];
  S.voiceInfo = (id) => S.VOICES.find((v) => v.id === id) || S.VOICES[0];

  // baut die Kette für eine Stimme, gibt den Eingang zurück
  S.voiceChain = function (ctx, out, id, bpm) {
    const inp = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; inp.connect(hp);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -22; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
    hp.connect(comp);
    const mk = ctx.createGain(); mk.gain.value = 1.4; comp.connect(mk);
    let node = mk;
    const verb = (sec, dec, mix) => {
      const c = ctx.createConvolver(); c.buffer = impulse(ctx, sec, dec);
      const w = ctx.createGain(); w.gain.value = mix; const sum = ctx.createGain();
      node.connect(sum); node.connect(c); c.connect(w); w.connect(sum); node = sum;
    };
    const echo = (beats, fbv, mix) => {
      const d = ctx.createDelay(3); d.delayTime.value = Math.min(2.9, beats * 60 / bpm);
      const fb = ctx.createGain(); fb.gain.value = fbv; const w = ctx.createGain(); w.gain.value = mix;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4000;
      const sum = ctx.createGain(); node.connect(sum); node.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(w); w.connect(sum); node = sum;
    };
    const chorus = (n, base, depth, mix) => {
      const sum = ctx.createGain(); node.connect(sum);
      for (let i = 0; i < n; i++) {
        const d = ctx.createDelay(0.2); d.delayTime.value = base + i * 0.007;
        lfo(ctx, 0.2 + i * 0.17, depth, d.delayTime);
        const w = ctx.createGain(); w.gain.value = mix; node.connect(d); d.connect(w); w.connect(sum);
      }
      node = sum;
    };
    switch (id) {
      case 'hall': verb(2.2, 2.8, 0.35); break;
      case 'stadium': echo(0.75, 0.35, 0.3); verb(4, 2, 0.45); break;
      case 'choir': chorus(4, 0.022, 0.006, 0.55); verb(2.6, 2.5, 0.4); break;
      case 'harmony': case 'double': case 'monster': case 'mickey': verb(1.4, 3, 0.22); break;
      case 'robot': {
        const rm = ctx.createGain(); rm.gain.value = 0;
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 55; o.connect(rm.gain); o.start();
        const d = ctx.createDelay(0.05); d.delayTime.value = 0.008; const fb = ctx.createGain(); fb.gain.value = 0.6;
        node.connect(rm); rm.connect(d); d.connect(fb); fb.connect(d);
        const sum = ctx.createGain(); sum.gain.value = 1.6; rm.connect(sum); d.connect(sum); node = sum;
        verb(0.8, 3, 0.2);
        break;
      }
      case 'radio': {
        const a = ctx.createBiquadFilter(); a.type = 'highpass'; a.frequency.value = 500;
        const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 3200;
        const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1500; pk.gain.value = 8;
        const ws = ctx.createWaveShaper(); ws.curve = makeCurve(0.15, 'over');
        node.connect(a); a.connect(b); b.connect(pk); pk.connect(ws); node = ws;
        break;
      }
      case 'megaphone': {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.4;
        const pre = ctx.createGain(); pre.gain.value = 4;
        const ws = ctx.createWaveShaper(); ws.curve = makeCurve(0.5, 'dist');
        const post = ctx.createGain(); post.gain.value = 0.5;
        node.connect(bp); bp.connect(pre); pre.connect(ws); ws.connect(post); node = post;
        verb(0.6, 3, 0.15);
        break;
      }
      case 'alien': {
        chorus(2, 0.004, 0.003, 0.8);
        const ph = ctx.createBiquadFilter(); ph.type = 'allpass'; ph.frequency.value = 1200; lfo(ctx, 0.4, 900, ph.frequency);
        const sum = ctx.createGain(); node.connect(sum); node.connect(ph); ph.connect(sum); node = sum;
        echo(0.5, 0.45, 0.35); verb(3, 2.2, 0.4);
        break;
      }
    }
    node.connect(out);
    return inp;
  };

  // ---------------- Fertige Gesangsstimmen (Formant-Synthese) ----------------
  const FORMANTS = {
    m: { a: [730, 1090, 2440], o: [570, 840, 2410], u: [300, 870, 2240], e: [530, 1840, 2480], i: [270, 2290, 3010], mm: [250, 900, 2200] },
    f: { a: [850, 1220, 2810], o: [590, 920, 2710], u: [370, 950, 2670], e: [610, 2330, 2990], i: [310, 2790, 3310], mm: [300, 1000, 2600] }
  };
  // center = mittlere Tonlage (MIDI), n = Anzahl Sänger, spread = Verstimmung in Cent
  S.CHOIR = [
    { id: 'aah',     name: 'Chor „Aah“',       icon: '👥', desc: 'großer gemischter Chor, warm und voll', vowel: 'a', sex: 'f', center: 62, n: 6, spread: 14, vib: [5.2, 18], attack: 0.25, release: 0.6, breath: 0.04, verb: 0.45, bass: true },
    { id: 'ooh',     name: 'Chor „Ooh“',       icon: '🫧', desc: 'weich und rund, perfekt für Balladen', vowel: 'o', sex: 'f', center: 62, n: 6, spread: 12, vib: [5, 14], attack: 0.35, release: 0.7, breath: 0.05, verb: 0.5, bass: true },
    { id: 'gospel',  name: 'Gospel-Chor',      icon: '🙌', desc: 'kraftvoll mit viel Seele', vowel: 'e', sex: 'f', center: 64, n: 7, spread: 18, vib: [5.8, 30], attack: 0.08, release: 0.4, breath: 0.03, verb: 0.35, bass: true, bright: 1.3 },
    { id: 'angel',   name: 'Engelsstimmen',    icon: '👼', desc: 'hoch, hauchig und himmlisch', vowel: 'u', sex: 'f', center: 76, n: 5, spread: 10, vib: [4.6, 10], attack: 0.6, release: 1.2, breath: 0.12, verb: 0.75 },
    { id: 'diva',    name: 'Sängerin „Laa“',   icon: '👩‍🎤', desc: 'eine Frauenstimme mit schönem Vibrato', vowel: 'a', sex: 'f', center: 69, n: 1, spread: 0, vib: [5.5, 35], attack: 0.07, release: 0.3, breath: 0.03, verb: 0.35, solo: true },
    { id: 'tenor',   name: 'Sänger „Ooh“',     icon: '👨‍🎤', desc: 'warme Männerstimme', vowel: 'o', sex: 'm', center: 57, n: 1, spread: 0, vib: [5.2, 28], attack: 0.08, release: 0.35, breath: 0.03, verb: 0.35, solo: true },
    { id: 'pop',     name: 'Pop-Backings „Oh“', icon: '🎤', desc: 'moderne Backgroundsängerinnen', vowel: 'o', sex: 'f', center: 67, n: 3, spread: 9, vib: [5.5, 12], attack: 0.05, release: 0.25, breath: 0.05, verb: 0.3 },
    { id: 'bassvox', name: 'Bass-Chor „Doom“', icon: '🗿', desc: 'ganz tiefe Männerstimmen', vowel: 'u', sex: 'm', center: 43, n: 4, spread: 12, vib: [4.5, 10], attack: 0.15, release: 0.5, breath: 0.02, verb: 0.4 },
    { id: 'monks',   name: 'Mönchs-Chor',      icon: '🕯️', desc: 'mystisch wie in einer Kathedrale', vowel: 'u', sex: 'm', center: 50, n: 5, spread: 8, vib: [0, 0], attack: 0.4, release: 1.0, breath: 0.03, verb: 0.85 },
    { id: 'kids',    name: 'Kinderchor',       icon: '🧒', desc: 'hell und fröhlich', vowel: 'i', sex: 'f', center: 72, n: 6, spread: 20, vib: [5.8, 16], attack: 0.1, release: 0.4, breath: 0.06, verb: 0.4 },
    { id: 'hum',     name: 'Summen „Mmm“',     icon: '😌', desc: 'geschlossener Mund, ganz sanft', vowel: 'mm', sex: 'f', center: 60, n: 5, spread: 10, vib: [4.8, 10], attack: 0.3, release: 0.6, breath: 0.01, verb: 0.4, dark: true },
    { id: 'stadium', name: 'Stadion-Chor',     icon: '🏟️', desc: 'tausend Fans singen mit „Oh-oh“', vowel: 'o', sex: 'm', center: 57, n: 8, spread: 35, vib: [5, 20], attack: 0.12, release: 0.5, breath: 0.1, verb: 0.6, bass: true, crowd: true },
    { id: 'robo',    name: 'Robo-Chor',        icon: '🤖', desc: 'Vocoder-Sound wie im Elektro', vowel: 'a', sex: 'm', center: 60, n: 3, spread: 6, vib: [0, 0], attack: 0.02, release: 0.15, breath: 0, verb: 0.3, wave: 'square' }
  ];
  S.choirInfo = (id) => S.CHOIR.find((c) => c.id === id) || S.CHOIR[0];

  // eine gesungene Note (mehrere Sänger)
  S.sing = function (ctx, out, voiceId, midi, t, dur, vel) {
    const v = S.choirInfo(voiceId);
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    const len = Math.max(0.12, dur);
    const end = t + len + v.release + 0.1;
    const fm = FORMANTS[v.sex][v.vowel];
    const src = ctx.createGain(); src.gain.value = 1 / Math.sqrt(v.n);
    // Formantfilter
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.5 * vel, t + v.attack);
    env.gain.setValueAtTime(0.5 * vel, t + Math.max(v.attack, len));
    env.gain.setTargetAtTime(0.0001, t + Math.max(v.attack, len), v.release / 3);
    env.connect(out);
    const gains = v.dark ? [1, 0.15, 0.04] : [1, 0.5 * (v.bright || 1), 0.28 * (v.bright || 1)];
    const bws = [80, 100, 140];
    fm.forEach((f, i) => {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = f / bws[i];
      const g = ctx.createGain(); g.gain.value = gains[i] * 6;
      src.connect(bp); bp.connect(g); g.connect(env);
    });
    const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = v.dark ? 400 : 700;
    const bg = ctx.createGain(); bg.gain.value = 0.35; src.connect(body); body.connect(bg); bg.connect(env);
    // Vibrato (setzt langsam ein)
    let vibG = null;
    if (v.vib[1] > 0) {
      const lf = ctx.createOscillator(); lf.frequency.value = v.vib[0] * (0.95 + Math.random() * 0.1);
      vibG = ctx.createGain(); vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(v.vib[1], t + Math.min(0.6, len * 0.6 + 0.05));
      lf.connect(vibG); lf.start(t); lf.stop(end);
    }
    for (let k = 0; k < v.n; k++) {
      const o = ctx.createOscillator(); o.type = v.wave || 'sawtooth'; o.frequency.value = f0;
      o.detune.value = v.n > 1 ? (Math.random() * 2 - 1) * v.spread : 0;
      if (vibG) vibG.connect(o.detune);
      const st0 = t + (v.n > 1 ? Math.random() * 0.03 : 0);
      o.connect(src); o.start(st0); o.stop(end);
    }
    if (v.breath > 0) {
      const ng = ctx.createGain(); ng.gain.value = v.breath * 3; ng.connect(src);
      noise(ctx, t, end - t, ng);
    }
  };

  // Hall/Chorus für eine Stimmen-Ebene
  S.choirChain = function (ctx, out, voiceId) {
    const v = S.choirInfo(voiceId);
    const inp = ctx.createGain();
    const c = ctx.createConvolver(); c.buffer = impulse(ctx, 2.4 + v.verb * 2, 2.4);
    const w = ctx.createGain(); w.gain.value = v.verb; const dry = ctx.createGain(); dry.gain.value = 1 - v.verb * 0.35;
    inp.connect(dry); dry.connect(out); inp.connect(c); c.connect(w); w.connect(out);
    return inp;
  };
  S.roomChain = function (ctx, out, mix) {
    const inp = ctx.createGain();
    const c = ctx.createConvolver(); c.buffer = impulse(ctx, 1.8, 3);
    const w = ctx.createGain(); w.gain.value = mix;
    inp.connect(out); inp.connect(c); c.connect(w); w.connect(out);
    return inp;
  };
  S.crowd = function (ctx, out, t, dur) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.06; bp.connect(g); g.connect(out); noise(ctx, t, dur, bp);
  };

  window.Sounds = S;
})();
