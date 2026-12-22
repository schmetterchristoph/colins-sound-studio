// Song-Modell, Abspielen und Rendern
(function () {
  const E = {};
  const BUF = { createBuffer: (c, l, sr) => new AudioBuffer({ numberOfChannels: c, length: l, sampleRate: sr }) };

  E.defaultState = function () {
    const fx = {};
    Sounds.FX_LIST.forEach((f) => { fx[f.id] = { on: false }; f.params.forEach((p) => (fx[f.id][p.id] = p.def)); });
    const st = {
      name: 'Mein Song',
      bpm: 120,
      minBars: 8,
      swing: 0,
      rec: { buffer: null, bpm: 120, offset: 0 },
      notes: [],
      chords: [],
      tracks: [],
      choir: [],
      accomp: [],
      bassNotes: [],
      drumHits: [],
      drums: { preset: 'Rock Beat', kit: 'rock', pattern: Patterns.patternFromPreset('Rock Beat'), fillEvery: 4, crashEvery: 4 },
      bass: { pattern: 'Achtel Rock', sound: 'finger', octave: 0 },
      guitar: { sound: 'electric', preset: 'Hard Rock', fx, fxOnRec: true },
      mix: {
        rec: { vol: 0.9, on: true },
        synth: { vol: 0.55, on: true },
        drums: { vol: 0.8, on: true },
        bass: { vol: 0.75, on: true },
        master: 0.85
      },
      extras: { countIn: false, crashStart: true, ending: true, applause: false, vinyl: false, fadeOut: false },
      metronome: false
    };
    E.applyGuitarPreset(st, 'Hard Rock');
    return st;
  };

  E.applyGuitarPreset = function (st, name) {
    const pr = Patterns.GUITAR_PRESETS[name] || {};
    Sounds.FX_LIST.forEach((f) => {
      const base = { on: false };
      f.params.forEach((p) => (base[p.id] = p.def));
      st.guitar.fx[f.id] = Object.assign(base, pr[f.id] || {});
    });
    st.guitar.preset = name;
  };

  E.recBeats = (st) => (st.rec.buffer ? (st.rec.buffer.duration * st.rec.bpm) / 60 + st.rec.offset : 0);
  E.contentBeats = function (st) {
    let b = E.recBeats(st);
    st.notes.forEach((n) => { b = Math.max(b, n.start + n.dur); });
    const raw = st.__raw || st;
    (raw.bassNotes || []).forEach((n) => { b = Math.max(b, n.start + n.dur); });
    (raw.drumHits || []).forEach((h) => { b = Math.max(b, h.beat + 0.25); });
    if (raw !== st) raw.notes.forEach((n) => { b = Math.max(b, n.start + n.dur); });
    (st.tracks || []).forEach((t) => { if (t.buffer) b = Math.max(b, t.offset + (t.buffer.duration * t.bpm) / 60); });
    return b;
  };
  E.bpb = (st) => (st && (st.__raw || st).beatsPerBar) || 4; // Schläge pro Takt (4/4 oder 3/4)
  E.bars = (st) => Math.max(st.minBars, Math.ceil(E.contentBeats(st) / E.bpb(st) - 0.02));
  E.totalBeats = (st) => E.bars(st) * E.bpb(st);

  // gestreckte Aufnahme (Tempo geändert, Tonhöhe bleibt)
  let stretchKey = null, stretchBuf = null;
  E.stretched = function (st) {
    const b = st.rec.buffer; if (!b) return null;
    const ratio = st.rec.bpm / st.bpm;
    if (Math.abs(ratio - 1) < 0.002) return b;
    const key = b.length + ':' + b.sampleRate + ':' + ratio.toFixed(4) + ':' + (b._id || 0);
    if (key !== stretchKey) { stretchBuf = Analysis.timeStretch(BUF, b, ratio); stretchKey = key; }
    return stretchBuf;
  };

  // Stimmen-Spuren: Tempo + Tonhöhe vorberechnen (zwischengespeichert)
  const voiceCache = new Map();
  const VOICE_GAINS = { harmony: [1, 0.55, 0.5], double: [1, 0.6] };
  E.voiceBuffers = function (st, tr) {
    const info = Sounds.voiceInfo(tr.fx);
    const pitches = info.pitch || [0];
    const T = tr.bpm / st.bpm;
    return pitches.map((p, i) => {
      const r = Math.pow(2, p / 12);
      const k = T * r;
      let buf = tr.buffer;
      if (Math.abs(k - 1) > 0.002) {
        const key = (tr.buffer._id || 0) + ':' + k.toFixed(4);
        if (!voiceCache.has(key)) {
          if (voiceCache.size > 24) voiceCache.delete(voiceCache.keys().next().value);
          voiceCache.set(key, Analysis.timeStretch(BUF, tr.buffer, k));
        }
        buf = voiceCache.get(key);
      }
      return { buf, rate: r, gain: (VOICE_GAINS[tr.fx] || [1])[i] || 0.5 };
    });
  };

  function chordFor(st, bar) {
    let c = st.chords[bar];
    if (c === undefined || c === null) {
      // nächstbesten vorherigen Akkord nehmen
      for (let b = bar - 1; b >= 0; b--) if (st.chords[b]) return st.chords[b];
      for (let b = bar + 1; b < st.chords.length; b++) if (st.chords[b]) return st.chords[b];
      return null;
    }
    return c;
  }
  E.chordFor = chordFor;

  // Drum-Schläge in Beats (aus Muster oder aus importierter Datei)
  E.drumEvents = function (st) {
    const out = [];
    const bars = E.bars(st);
    if (st.drums.preset === 'Eigene Noten' && st.drumHits && st.drumHits.length) {
      st.drumHits.forEach((h) => { if (h.beat < bars * E.bpb(st)) out.push(h); });
      return out;
    }
    const pat = st.drums.pattern;
    const swingB = (step) => (step % 4 === 2 ? st.swing / 6 : step % 2 === 1 ? st.swing / 12 : 0);
    const bpb = E.bpb(st), steps = bpb * 4;
    for (let bar = 0; bar < bars; bar++) {
      const fill = st.drums.fillEvery > 0 && (bar + 1) % st.drums.fillEvery === 0 && bar < bars - 1;
      for (let step = 0; step < steps; step++) {
        const beat = bar * bpb + step / 4 + swingB(step);
        if (fill && step >= steps - 4) {
          out.push({ id: ['snare', 'snare', 'tom1', 'tom2'][step - steps + 4], beat, vel: 1 });
          if (step === steps - 4) out.push({ id: 'kick', beat, vel: 1 });
          continue;
        }
        Sounds.DRUM_ROWS.forEach((r) => {
          let v = pat[r.id] && pat[r.id][step];
          if (r.id === 'crash' && step === 0) {
            const phrase = st.drums.crashEvery > 0 && bar % st.drums.crashEvery === 0;
            if (bar === 0) v = st.extras.crashStart ? 2 : 0;
            else if (phrase) v = Math.max(v || 0, 2);
            else v = 0;
          }
          if (v) out.push({ id: r.id, beat, vel: v === 2 ? 1.15 : 0.8 });
        });
      }
    }
    return out;
  };

  // Bass-Noten in Beats (aus Basslinie + Akkorden oder aus importierter Datei)
  E.bassEvents = function (st) {
    const bars = E.bars(st);
    if (st.bass.pattern === 'Eigene Noten') return (st.bassNotes || []).filter((n) => n.start < bars * E.bpb(st)).map((n) => Object.assign({}, n, { midi: n.midi + st.bass.octave * 12 }));
    const out = [];
    const bp = Patterns.BASS[st.bass.pattern] || [];
    const swingB = (step) => (step % 4 === 2 ? st.swing / 6 : step % 2 === 1 ? st.swing / 12 : 0);
    for (let bar = 0; bar < bars; bar++) {
      const c = chordFor(st, bar);
      if (!c) continue;
      const root = 28 + ((c.root - 4 + 12) % 12) + st.bass.octave * 12;
      const minor = Analysis.chordIsMinor(c);
      const bpb = E.bpb(st);
      bp.forEach(([step, iv, len]) => { if (step < bpb * 4) out.push({ midi: root + Patterns.interval(iv, minor), start: bar * bpb + step / 4 + swingB(step), dur: (Math.min(len, bpb * 4 - step) / 4) * 0.92, vel: 0.9 }); });
    }
    return out;
  };

  // Plant den ganzen Song in einem AudioContext ein
  E.schedule = function (ctx, dest, st, fromBeat, opts) {
    opts = opts || {};
    const spb = 60 / st.bpm;
    const bars = E.bars(st);
    const bpb = E.bpb(st);
    const endBeat = bars * bpb;
    const lead = opts.leadIn || 0; // Sekunden vor Beat 0 (Einzähler im Export)
    const t0 = (opts.startAt || ctx.currentTime + 0.12) + lead;
    const T = (beat) => t0 + (beat - fromBeat) * spb;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 4; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    const master = ctx.createGain(); master.gain.value = st.mix.master;
    master.connect(limiter); limiter.connect(dest);
    if (st.extras.fadeOut && opts.exportMode) {
      const fs = T(Math.max(fromBeat, endBeat - 8));
      master.gain.setValueAtTime(st.mix.master, fs);
      master.gain.linearRampToValueAtTime(0.0001, T(endBeat) + 1.5);
    }
    const bus = (m) => { const g = ctx.createGain(); g.gain.value = m.on ? m.vol : 0; g.connect(master); return g; };
    const drumBus = bus(st.mix.drums), bassBus = bus(st.mix.bass);
    const recBus = bus(st.mix.rec), synthBus = bus(st.mix.synth);

    // Einzähler
    if (lead > 0) {
      for (let i = 0; i < bpb; i++) Sounds.drum(ctx, drumBus, 'sticks', t0 - lead + i * spb, 1, st.drums.kit);
    }

    // --- Drums ---
    E.drumEvents(st).forEach((h) => {
      if (h.beat < fromBeat - 0.001) return;
      Sounds.drum(ctx, drumBus, h.id, T(h.beat), h.vel, st.drums.kit);
    });
    if (st.extras.ending && endBeat >= fromBeat) {
      Sounds.drum(ctx, drumBus, 'crash', T(endBeat), 1.2, st.drums.kit);
      Sounds.drum(ctx, drumBus, 'kick', T(endBeat), 1.2, st.drums.kit);
    }

    // --- Bass ---
    const bassEv = E.bassEvents(st);
    bassEv.forEach((n) => {
      if (n.start < fromBeat - 0.001) return;
      Sounds.bass(ctx, bassBus, n.midi, T(n.start), n.dur * spb, n.vel || 0.9, st.bass.sound);
    });
    if (st.extras.ending && bassEv.length && st.bass.pattern !== 'Eigene Noten' && endBeat >= fromBeat) {
      const c = chordFor(st, bars - 1);
      if (c) Sounds.bass(ctx, bassBus, 28 + ((c.root - 4 + 12) % 12) + st.bass.octave * 12, T(endBeat), 1.8, 1, st.bass.sound);
    }

    // --- Gitarre: Aufnahme + Noten ---
    const rb = E.stretched(st);
    if (rb) {
      const fxRec = st.guitar.fxOnRec ? Sounds.buildFx(ctx, recBus, st.guitar.fx, st.bpm) : recBus;
      const startBeat = st.rec.offset;
      const src = ctx.createBufferSource(); src.buffer = rb; src.connect(fxRec);
      if (fromBeat <= startBeat) src.start(T(startBeat));
      else {
        const off = (fromBeat - startBeat) * spb;
        if (off < rb.duration) src.start(T(fromBeat), off);
      }
    }
    if (st.notes.length) {
      const fxSyn = Sounds.buildFx(ctx, synthBus, st.guitar.fx, st.bpm);
      st.notes.forEach((n) => {
        if (n.start + n.dur <= fromBeat) return;
        const s = Math.max(n.start, fromBeat);
        Sounds.guitarNote(ctx, fxSyn, n.midi, T(s), (n.start + n.dur - s) * spb, n.vel || 0.8, st.guitar.sound);
      });
    }

    // --- Stimmen ---
    (st.tracks || []).forEach((tr) => {
      if (!tr.buffer) return;
      const tb = bus(tr);
      const chain = Sounds.voiceChain(ctx, tb, tr.fx, st.bpm);
      E.voiceBuffers(st, tr).forEach(({ buf, rate, gain }) => {
        const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
        const g = ctx.createGain(); g.gain.value = gain; src.connect(g); g.connect(chain);
        if (fromBeat <= tr.offset) src.start(T(tr.offset));
        else {
          const off = (fromBeat - tr.offset) * spb * rate;
          if (off < buf.duration) src.start(T(fromBeat), off);
        }
      });
    });

    // --- Begleit-Instrumente (Klavier, Streicher …) ---
    (st.accomp || []).forEach((layer) => {
      const info = Patterns.accompInfo(layer.inst);
      const ab = bus(layer);
      const out = Sounds.roomChain(ctx, ab, 0.22);
      const center = info.center + (layer.octave || 0) * 12;
      const sw = (b) => (Math.abs((b % 1) - 0.5) < 0.01 ? st.swing / 6 : 0);
      for (let bar = 0; bar < bars; bar++) {
        const c = chordFor(st, bar); if (!c) continue;
        const ct = Analysis.CHORD_TYPES.find((x) => x.suffix === c.suffix) || Analysis.CHORD_TYPES[0];
        const iv = ct.iv.length < 3 ? [0, 7, 12] : ct.iv;
        let tones = iv.map((i) => { let m = c.root + i; while (m < center - 5) m += 12; while (m >= center + 7) m -= 12; return m; }).sort((a, b) => a - b);
        let bassTone = c.root; while (bassTone > center - 12) bassTone -= 12;
        const play = (beat, len, list, vel, strumDir) => {
          if (beat + len <= fromBeat) return;
          const s0 = Math.max(beat, fromBeat);
          const arr = strumDir === 'U' ? list.slice().reverse() : list;
          arr.forEach((m, k) => Sounds.guitarNote(ctx, out, m, T(s0) + sw(beat) * spb + (strumDir ? k * 0.012 : 0), (beat + len - s0) * spb * 0.95, vel / Math.sqrt(list.length) * 1.4, info.sound));
        };
        const full = [bassTone].concat(tones);
        const b0 = bar * bpb;
        if (bpb === 3) { // Walzer-Takt
          switch (layer.style) {
            case 'chords': play(b0, 3, full, 0.8); break;
            case 'offbeat': [0.5, 1.5, 2.5].forEach((q) => play(b0 + q, 0.35, tones, 0.75)); break;
            case 'strum': {
              const strum = full.concat(tones.map((m) => m + 12)).slice(0, 6);
              [[0, 1, 'D', 0.9], [1, 0.5, 'D', 0.7], [1.5, 0.5, 'U', 0.55], [2, 0.5, 'D', 0.7], [2.5, 0.5, 'U', 0.55]].forEach(([q, l, d, v]) => play(b0 + q, l, strum, v, d));
              break;
            }
            case 'arpeggio': [tones[0], tones[1], tones[2], tones[0] + 12, tones[2], tones[1]].forEach((m, k) => play(b0 + k * 0.5, 0.5, [m], 0.7)); break;
            default: play(b0, 1, full, 0.8); play(b0 + 1, 0.9, tones, 0.6); play(b0 + 2, 0.9, tones, 0.6); // um-pa-pa
          }
          continue;
        }
        switch (layer.style) {
          case 'chords': play(b0, 4, full, 0.8); break;
          case 'halves': play(b0, 2, full, 0.8); play(b0 + 2, 2, tones, 0.7); break;
          case 'beats': [0, 1, 2, 3].forEach((q) => play(b0 + q, 0.9, q % 2 ? tones : full, q % 2 ? 0.65 : 0.8)); break;
          case 'offbeat': [0.5, 1.5, 2.5, 3.5].forEach((q) => play(b0 + q, 0.35, tones, 0.75)); break;
          case 'strum': {
            const strum = full.concat(tones.map((m) => m + 12)).slice(0, 6);
            [[0, 1, 'D', 0.9], [1, 0.5, 'D', 0.7], [1.5, 0.5, 'U', 0.55], [2.5, 0.5, 'U', 0.55], [3, 0.5, 'D', 0.75], [3.5, 0.5, 'U', 0.55]]
              .forEach(([q, l, d, v]) => play(b0 + q, l, strum, v, d));
            break;
          }
          case 'arpeggio': {
            const seq = [tones[0], tones[1], tones[2], tones[0] + 12, tones[2], tones[1], tones[0], tones[1]];
            seq.forEach((m, k) => play(b0 + k * 0.5, 0.5, [m], 0.7));
            break;
          }
        }
      }
    });

    // --- Fertige Gesangsstimmen ---
    (st.choir || []).forEach((layer) => {
      const v = Sounds.choirInfo(layer.voice);
      const cb = bus(layer);
      const chain = Sounds.choirChain(ctx, cb, layer.voice);
      const center = v.center + (layer.octave || 0) * 12;
      const vel = 0.8;
      if (layer.mode === 'melody') {
        if (!st.notes.length) return;
        const avg = st.notes.reduce((a, n) => a + n.midi, 0) / st.notes.length;
        const shift = Math.round((center - avg) / 12) * 12;
        st.notes.forEach((n) => {
          if (n.start + n.dur <= fromBeat) return;
          const s0 = Math.max(n.start, fromBeat);
          Sounds.sing(ctx, chain, layer.voice, n.midi + shift, T(s0), (n.start + n.dur - s0) * spb, vel);
        });
        return;
      }
      const hits = (bpb === 3 ? { chords: [[0, 3]], halves: [[0, 2], [2, 1]], beats: [[0, 0.85], [1, 0.85], [2, 0.85]], offbeat: [[1, 0.9], [2, 0.9]] } : { chords: [[0, 4]], halves: [[0, 2], [2, 2]], beats: [[0, 0.85], [1, 0.85], [2, 0.85], [3, 0.85]], offbeat: [[1, 0.9], [3, 0.9]] })[layer.mode] || [[0, bpb]];
      for (let bar = 0; bar < bars; bar++) {
        const c = chordFor(st, bar); if (!c) continue;
        const ct = Analysis.CHORD_TYPES.find((x) => x.suffix === c.suffix) || Analysis.CHORD_TYPES[0];
        // Akkordtöne möglichst nah an die Stimmlage legen
        let pitches = ct.iv.slice(0, v.solo ? 1 : 3).map((iv) => {
          let m = c.root + iv; while (m < center - 6) m += 12; while (m >= center + 6) m -= 12; return m;
        });
        if (v.solo) {
          // Solostimme: singt Grundton und wechselt in "halves" zur Terz/Quinte
          pitches = [pitches[0]];
        }
        if (v.bass && !v.solo) { let b = c.root; while (b > center - 12) b -= 12; while (b < center - 24) b += 12; pitches.push(b); }
        hits.forEach(([beatOff, len], hi) => {
          const beat = bar * bpb + beatOff;
          if (beat + len <= fromBeat) return;
          const s0 = Math.max(beat, fromBeat);
          const ps = v.solo && hi % 2 === 1 ? [pitches[0] + (ct.iv[1] || 7)] : pitches;
          ps.forEach((m) => Sounds.sing(ctx, chain, layer.voice, m, T(s0), (beat + len - s0) * spb * 0.97, vel / Math.sqrt(ps.length)));
        });
      }
      if (v.crowd) Sounds.crowd(ctx, chain, T(fromBeat), (endBeat - fromBeat) * spb);
    });

    // --- Metronom (nur live) ---
    if (opts.metronome) {
      for (let b = Math.ceil(fromBeat); b < endBeat; b++) Sounds.drum(ctx, master, 'click', T(b), b % bpb === 0 ? 2 : 1);
    }

    // --- Extras ---
    const songEnd = T(endBeat);
    if (st.extras.vinyl) Sounds.vinyl(ctx, master, Math.max(ctx.currentTime, t0 - lead), songEnd - (t0 - lead) + 2);
    if (st.extras.applause) Sounds.applause(ctx, master, songEnd + 0.4, 5);

    const tail = (st.extras.ending ? 2.2 : 0.8) + (st.extras.applause ? 5.5 : 0);
    return { t0, spb, endBeat, endTime: songEnd + tail };
  };

  // ---------- Live-Wiedergabe ----------
  E.sinkId = '';
  E.newContext = function (opts) {
    const o = Object.assign({ latencyHint: 'interactive' }, opts || {});
    if (E.sinkId) { try { return new AudioContext(Object.assign({ sinkId: E.sinkId }, o)); } catch (e) { /* Gerät weg */ } }
    return new AudioContext(o);
  };
  let live = null;
  E.isPlaying = () => !!live;
  E.play = function (st, fromBeat, onEnd) {
    E.stop();
    const ctx = E.newContext({ sampleRate: 44100 });
    const lead = st.extras.countIn && fromBeat <= 0.001 ? (60 / st.bpm) * E.bpb(st) : 0;
    const info = E.schedule(ctx, ctx.destination, st, fromBeat, { metronome: st.metronome, leadIn: lead });
    live = { ctx, info, fromBeat, onEnd };
    return live;
  };
  E.position = function () {
    if (!live) return null;
    const { ctx, info, fromBeat } = live;
    return fromBeat + (ctx.currentTime - info.t0) / info.spb;
  };
  E.stop = function () {
    if (live) { try { live.ctx.close(); } catch (e) {} live = null; }
  };

  // ---------- Export ----------
  E.render = async function (st) {
    const sr = 44100;
    const lead = st.extras.countIn ? (60 / st.bpm) * E.bpb(st) : 0;
    const spb = 60 / st.bpm;
    const dur = lead + E.totalBeats(st) * spb + (st.extras.ending ? 2.2 : 0.8) + (st.extras.applause ? 5.5 : 0) + 0.3;
    const oc = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    E.schedule(oc, oc.destination, st, 0, { startAt: 0.05, leadIn: lead, exportMode: true });
    return oc.startRendering();
  };

  window.Engine = E;
})();
