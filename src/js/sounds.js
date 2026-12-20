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
    lead:     { name: 'Synth-Lead', synth: true }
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

  S.guitarNote = function (ctx, out, midi, t, dur, vel, kind) {
    const s = S.GUITAR_SOUNDS[kind] || S.GUITAR_SOUNDS.electric;
    const len = Math.max(0.1, dur);
    const g = ctx.createGain();
    g.connect(out);
    if (s.synth) {
      const f = 440 * Math.pow(2, (midi - 69) / 12);
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.005;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 3;
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25 * vel, t + 0.01);
      g.gain.setValueAtTime(0.22 * vel, t + len);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.12);
      o1.start(t); o2.start(t); o1.stop(t + len + 0.15); o2.stop(t + len + 0.15);
      return;
    }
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

  window.Sounds = S;
})();
