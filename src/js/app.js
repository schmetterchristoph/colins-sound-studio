// Colins Sound Studio – Oberfläche
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const api = window.studio || null; // nur in der EXE vorhanden

  let st = Engine.defaultState();
  let cursor = 0;            // Startposition in Beats
  let loop = false;
  let recSession = null;
  let tuner = null;
  let previewCtx = null;
  let previewSt = null;
  const spk = document.getElementById('speakerBg');      // Hörprobe aus dem Liederbuch
  let bufId = 1;
  let editTarget = 'guitar';
  const editView = new Proxy({}, {
    get: (_, k) => (k === '__raw' ? st : k === 'notes' ? (editTarget === 'bass' ? st.bassNotes : st.notes) : st[k]),
    set: (_, k, v) => { if (k === 'notes') { if (editTarget === 'bass') st.bassNotes = v; else st.notes = v; } else st[k] = v; return true; }
  });

  // ---------- Hilfen ----------
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms || 2800);
  }
  let modalCleanup = null;
  function runModalCleanup() { if (modalCleanup) { const f = modalCleanup; modalCleanup = null; try { f(); } catch (e) { console.error(e); } } }
  function modal(html) { runModalCleanup(); $('#modalBox').className = 'modal-box'; $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); return $('#modalBox'); }
  function closeModal() { runModalCleanup(); $('#modal').classList.add('hidden'); }
  const fmtTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function opt(sel, items, value) {
    sel.innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    if (value != null) sel.value = value;
  }
  function preview(midi) {
    if (!previewCtx) previewCtx = Engine.newContext();
    if (editTarget === 'bass') { Sounds.bass(previewCtx, previewCtx.destination, midi, previewCtx.currentTime + 0.01, 0.4, 0.9, st.bass.sound); return; }
    const g = previewCtx.createGain(); g.gain.value = 0.6; g.connect(previewCtx.destination);
    Sounds.guitarNote(previewCtx, g, midi, previewCtx.currentTime + 0.01, 0.35, 0.8, st.guitar.sound === 'lead' ? 'lead' : 'electric');
  }

  // Änderung am Song: neu zeichnen, beim Abspielen neu einplanen
  let refreshT = null;
  function changed(opts) {
    $('#bars').value = Engine.bars(st);
    Editor.resize();
    renderBassPreview();
    buildInstBar();
    if (Engine.isPlaying() && !(opts && opts.noRestart)) {
      clearTimeout(refreshT);
      refreshT = setTimeout(() => { if (Engine.isPlaying()) startPlay(Engine.position()); }, 120);
    }
  }

  // ---------- Transport ----------
  function startPlay(from) {
    const total = Engine.totalBeats(st);
    if (from >= total - 0.01) from = 0;
    Engine.play(st, Math.max(0, from));
    $('#btnPlay').classList.add('on'); $('#btnPlay').textContent = '⏸';
  }
  function pausePlay() {
    const p = Engine.position(); Engine.stop();
    if (p != null) cursor = Math.min(p, Engine.totalBeats(st));
    $('#btnPlay').classList.remove('on'); $('#btnPlay').textContent = '▶';
  }
  function stopPlay() { Engine.stop(); cursor = 0; $('#btnPlay').classList.remove('on'); $('#btnPlay').textContent = '▶'; Editor.scrollToBeat(0); }
  function togglePlay() { if (recSession) return stopRecording(); Engine.isPlaying() ? pausePlay() : startPlay(cursor); }

  function tick() {
    let p = cursor;
    if (recSession && recSession.t0) p = (recSession.fromBeat || 0) + Math.max(0, (recSession.ctx.currentTime - recSession.t0) / (60 / st.bpm));
    else if (Engine.isPlaying()) {
      p = Engine.position();
      const total = Engine.totalBeats(previewSt || st);
      if (p >= total + (st.extras.ending ? 1.5 : 0.2) * (st.bpm / 60)) {
        if (loop && !previewSt) { startPlay(0); p = 0; } else { Engine.stop(); previewSt = null; cursor = 0; p = 0; $('#btnPlay').classList.remove('on'); $('#btnPlay').textContent = '▶'; }
      }
      if (p >= 0) Editor.scrollToBeat(p);
    }
    const beat = Math.max(0, p);
    const bpb = Engine.bpb(st);
    $('#lcdPos').textContent = `${Math.floor(beat / bpb) + 1} . ${Math.floor(beat % bpb) + 1}`;
    $('#lcdTime').textContent = fmtTime((beat * 60) / st.bpm);
    Editor.draw(beat);
    // Lauflicht im Drum-Sequencer
    const step = Math.floor((beat % bpb) * 4);
    const playing = Engine.isPlaying() || (recSession && recSession.t0);
    $$('.seq .cell').forEach((c) => c.classList.toggle('now', !!playing && +c.dataset.step === step));
    // Lautsprecher im Hintergrund wippt im Takt
    if (spk && document.body.classList.contains('speaker')) {
      const frac = beat % 1, boom = playing ? Math.exp(-frac * 7) * (Math.floor(beat) % bpb === 0 ? 1 : 0.6) : 0;
      if (Math.abs(boom - (tick._boom || 0)) > 0.01) { tick._boom = boom; spk.style.setProperty('--boom', boom.toFixed(3)); }
    }
    requestAnimationFrame(tick);
  }

  // ---------- Tempo ----------
  function setBpm(v, keepRec) {
    v = Math.max(40, Math.min(260, Math.round(v)));
    if (v === st.bpm) { $('#bpm').value = v; return; }
    const ratio = st.bpm / v;
    // Noten bleiben auf ihren Schlägen; die Aufnahme wird mitgestreckt
    st.bpm = v; $('#bpm').value = v;
    if (keepRec && st.rec.buffer) st.rec.bpm = v;
    changed();
    return ratio;
  }
  const taps = [];
  function tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now); if (taps.length > 6) taps.shift();
    if (taps.length >= 3) {
      const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(60000 / avg); toast('Tempo: ' + st.bpm + ' BPM');
    }
  }

  // ---------- Mikrofon ----------
  const MAUDIO = /m-?audio|m-track|air ?192|fast ?track|m-game|duo|quattro/i;
  async function listMics() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const mics = devs.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
      const outs = devs.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
      const cur = $('#micSel').value || localStorage.getItem('css-mic') || '';
      $('#micSel').innerHTML = '<option value="">Standard-Mikrofon</option>' + mics.map((m, i) => `<option value="${m.deviceId}">${escapeHtml(m.label || 'Mikrofon ' + (i + 1))}</option>`).join('');
      $('#micSel').value = mics.some((m) => m.deviceId === cur) ? cur : '';
      // M-Audio-Interface automatisch nehmen, wenn noch nichts gewählt ist
      if (!$('#micSel').value && !localStorage.getItem('css-mic-chosen')) {
        const ma = mics.find((m) => MAUDIO.test(m.label));
        if (ma) { $('#micSel').value = ma.deviceId; localStorage.setItem('css-mic', ma.deviceId); toast('🎛 ' + ma.label + ' erkannt und als Eingang gewählt', 4000); }
      }
      const curOut = $('#outSel').value || localStorage.getItem('css-out') || '';
      $('#outSel').innerHTML = '<option value="">Standard</option>' + outs.map((m, i) => `<option value="${m.deviceId}">${escapeHtml(m.label || 'Ausgang ' + (i + 1))}</option>`).join('');
      $('#outSel').value = outs.some((m) => m.deviceId === curOut) ? curOut : '';
      if (!$('#outSel').value && !localStorage.getItem('css-out-chosen')) {
        const ma = outs.find((m) => MAUDIO.test(m.label));
        if (ma) { $('#outSel').value = ma.deviceId; localStorage.setItem('css-out', ma.deviceId); }
      }
      Engine.sinkId = $('#outSel').value;
      updateInputHint();
    } catch (e) { /* egal */ }
  }
  function updateInputHint() {
    const el = $('#recInput'); if (!el) return;
    const opt = $('#micSel').selectedOptions[0]; const name = opt && opt.value ? opt.textContent : '';
    if (/m-?track\s*solo/i.test(name)) el.innerHTML = '🎛 M-Track Solo · 🎸 Kabel in <b>Eingang 2</b> (Schalter auf <b>GUITAR</b>)';
    else if (MAUDIO.test(name)) el.innerHTML = '🎛 ' + escapeHtml(name.replace(/^.*\((.*)\).*$/, '$1')) + ' · 🎸 Gitarre in den Instrument-Eingang (Hi-Z / GUITAR)';
    else el.innerHTML = name ? '🎤 ' + escapeHtml(name) : '🎤 Standard-Mikrofon';
    el.title = name;
  }
  // gewählten Eingang (1, 2 oder beide) als Mono-Signal
  function inputNode(ctx, src) {
    const ch = $('#inChan').value;
    if (ch === 'mix') return src;
    const sp = ctx.createChannelSplitter(2); src.connect(sp);
    const g = ctx.createGain(); sp.connect(g, ch === '2' ? 1 : 0);
    return g;
  }
  async function getMic() {
    const id = $('#micSel').value;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }
    });
    listMics();
    return stream;
  }

  // ---------- Live-Noten: beim Gitarre-Spielen erscheinen die Noten sofort im Editor ----------
  function liveDetect(session, d, t) {
    if (session.kind !== 'guitar' || !session.t0 || $('#recMode').value !== 'riff') return;
    const sr = session.ctx.sampleRate, W = 2048;
    const L = session.live || (session.live = { cur: null, cand: null, candN: 0, notes: [], scratch: null });
    let rms = 0; for (let i = d.length - W; i < d.length; i++) rms += d[i] * d[i]; rms = Math.sqrt(rms / W);
    const beat = (session.fromBeat || 0) + (t + d.length / sr - session.t0 - (session.latency || 0)) / (60 / st.bpm);
    if (beat < 0) return;
    let midi = null;
    if (rms > 0.006) {
      const r = Analysis.yin(d, d.length - W - 700, W, sr, 70, 1200, L.scratch);
      if (r && r.f && r.conf > 0.75) midi = Math.round(Analysis.freqToMidi(r.f));
      if (midi != null && (midi < 38 || midi > 90)) midi = null;
    }
    const chunkBeats = d.length / sr / (60 / st.bpm);
    if (L.cur && midi === L.cur.midi) { L.cur.dur = Math.max(0.12, beat - L.cur.start); L.candN = 0; return; }
    if (midi == null) { if (L.cur) L.cur = null; L.candN = 0; showLive(null); return; }
    if (L.cand === midi) L.candN++; else { L.cand = midi; L.candN = 1; }
    if (L.candN >= 2 || (!L.cur && rms > 0.03)) {
      const n = { id: Editor.newId(), midi, start: Math.max(0, beat - chunkBeats * L.candN), dur: chunkBeats * L.candN, vel: Math.min(1, 0.4 + rms * 4), live: true };
      Analysis.assignTabs([n]);
      st.notes.push(n); L.notes.push(n); L.cur = n; L.candN = 0;
      showLive(n);
    }
  }
  function showLive(n) {
    const el = $('#recLive'); if (!el) return;
    el.innerHTML = n ? `<b>${Analysis.noteName(n.midi)}</b>${n.tab ? ` <span>${Analysis.STRING_NAMES[n.tab.string]}-Saite · Bund ${n.tab.fret}</span>` : ''}` : '<span>🎸 …</span>';
  }

  // ---------- Aufnahme ----------
  async function startRecording(kind) {
    kind = kind || 'guitar';
    if (recSession) return;
    if (tuner) stopTuner();
    Engine.stop(); $('#btnPlay').classList.remove('on'); $('#btnPlay').textContent = '▶';
    const midiOnly = kind === 'midi';
    let stream = null;
    if (!midiOnly) {
      try { stream = await getMic(); }
      catch (e) { toast('Kein Mikrofon gefunden oder Zugriff verweigert.', 4000); return; }
    }
    const ctx = Engine.newContext();
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    const session = { ctx, stream, chunks: [], t0: null, an, startTime: 0, midi: [] };
    let src = null;
    if (stream) {
      src = inputNode(ctx, ctx.createMediaStreamSource(stream));
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const sink = ctx.createGain(); sink.gain.value = 0;
      src.connect(proc); proc.connect(sink); sink.connect(ctx.destination); src.connect(an);
      proc.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        session.chunks.push({ t: e.playbackTime, data: new Float32Array(d) });
        liveDetect(session, d, e.playbackTime);
      };
    }
    const voice = kind === 'voice' || midiOnly;
    const fromBeat = voice ? Math.floor(cursor / Engine.bpb(st)) * Engine.bpb(st) : 0;
    if (src && !voice && $('#optMonitor').checked) {
      const fxIn = Sounds.buildFx(ctx, ctx.destination, st.guitar.fx, st.bpm); src.connect(fxIn);
    }
    const spb = 60 / st.bpm;
    const countIn = $('#optCount').checked;
    const startAt = ctx.currentTime + 0.25;
    const lead = countIn ? Engine.bpb(st) * spb : 0;
    if (voice) {
      const full = Object.assign({}, st, { extras: Object.assign({}, st.extras, { ending: false, applause: false }) });
      Engine.schedule(ctx, ctx.destination, full, fromBeat, { startAt, leadIn: lead, metronome: st.metronome });
    } else if ($('#optBand').checked) {
      const band = JSON.parse(JSON.stringify(Object.assign({}, st, { rec: null })));
      band.rec = { buffer: null, bpm: st.bpm, offset: 0 }; band.notes = []; band.minBars = 64;
      band.chords = st.chords; band.tracks = st.tracks; band.extras = Object.assign({}, st.extras, { ending: false, applause: false, vinyl: false });
      band.mix.rec.on = false; band.mix.synth.on = false;
      Engine.schedule(ctx, ctx.destination, band, 0, { startAt, leadIn: lead, metronome: false });
    } else if (countIn) {
      for (let i = 0; i < Engine.bpb(st); i++) Sounds.drum(ctx, ctx.destination, 'sticks', startAt + i * spb, 1, 'rock');
    }
    session.t0 = startAt + lead;
    session.kind = kind; session.fromBeat = fromBeat;
    session.outLatency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
    session.latency = session.outLatency + (+$('#latency').value || 0) / 1000;
    recSession = session;
    $('#btnRec').classList.add('on');
    if (midiOnly) {
      $('#btnMidiRec').classList.add('on'); $('#btnMidiRec').textContent = '⏹ STOPP';
    } else if (voice) {
      $('#btnVoiceRec').classList.add('on');
      $('#voiceRecLabel').textContent = countIn ? '🥢 …' : '⏹ STOPP';
      if (countIn) setTimeout(() => { if (recSession === session) $('#voiceRecLabel').textContent = '⏹ STOPP'; }, (lead + 0.25) * 1000);
    } else {
      $('#btnRecBig').classList.add('on');
      $('#recLabel').textContent = countIn ? '🥢 …' : '⏹ STOPP';
      if (countIn) { $('#btnRecBig').classList.add('counting'); setTimeout(() => { if (recSession === session) { $('#btnRecBig').classList.remove('counting'); $('#recLabel').textContent = '⏹ STOPP'; } }, (lead + 0.25) * 1000); }
    }
    if (kind === 'guitar') { $('#recLive').classList.remove('hidden'); showLive(null); }
    meterLoop(session);
  }

  function meterLoop(session) {
    const buf = new Float32Array(session.an.fftSize);
    const f = () => {
      if (recSession !== session && tuner == null) { $('#meterBar').style.width = '0'; return; }
      if (recSession !== session) return;
      session.an.getFloatTimeDomainData(buf);
      let pk = 0; for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i]));
      $('#meterBar').style.width = Math.min(100, pk * 130) + '%';
      requestAnimationFrame(f);
    };
    f();
  }

  async function stopRecording() {
    const s = recSession; if (!s) return;
    recSession = null;
    $('#btnRec').classList.remove('on'); $('#btnRecBig').classList.remove('on', 'counting');
    $('#recLabel').textContent = 'REC'; $('#meterBar').style.width = '0';
    $('#btnVoiceRec').classList.remove('on'); $('#voiceRecLabel').textContent = 'REC';
    $('#btnMidiRec').classList.remove('on'); $('#btnMidiRec').textContent = '🎹 ● REC';
    $('#recLive').classList.add('hidden');
    if (s.live) st.notes = st.notes.filter((n) => !n.live); // die genaue Erkennung ersetzt die Live-Noten
    const midiRes = finishMidiCapture(s);
    if (s.stream) s.stream.getTracks().forEach((t) => t.stop());
    if (s.kind === 'midi' || (s.kind === 'guitar' && midiRes.count)) {
      s.ctx.close();
      if (s.kind === 'guitar') {
        // Keyboard statt Gitarre gespielt: Noten direkt übernehmen
        st.chords = Analysis.chordsFromNotes(st.notes, Engine.bars(st));
      }
      cursor = s.fromBeat || 0;
      changed(); syncUi();
      toast(midiRes.count ? `🎹 ${midiRes.notes} Noten` + (midiRes.drums ? ` und ${midiRes.drums} Drum-Schläge` : '') + ' aufgenommen' : 'Keine MIDI-Noten empfangen.', 4000);
      return;
    }
    const sr = s.ctx.sampleRate;
    const from = s.t0 + s.latency;
    const parts = [];
    s.chunks.forEach((c) => {
      const end = c.t + c.data.length / sr;
      if (end <= from) return;
      const skip = Math.max(0, Math.round((from - c.t) * sr));
      parts.push(c.data.subarray(skip));
    });
    s.ctx.close();
    const len = parts.reduce((a, p) => a + p.length, 0);
    if (len < sr * 0.5) { toast('Aufnahme war zu kurz.'); return; }
    const buffer = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: sr });
    const ch = buffer.getChannelData(0); let o = 0; parts.forEach((p) => { ch.set(p, o); o += p.length; });
    // Lautstärke angleichen
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(ch[i]));
    if (pk > 0.01) { const gn = 0.9 / pk; for (let i = 0; i < len; i++) ch[i] *= gn; }
    buffer._id = bufId++;
    if (s.kind === 'voice') {
      addVoiceTrack(buffer, st.bpm, s.fromBeat);
      cursor = s.fromBeat;
      return;
    }
    st.rec = { buffer, bpm: st.bpm, offset: 0 };
    Editor.setWaveform(buffer);
    cursor = 0;
    await analyzeRecording();
  }

  async function analyzeRecording() {
    if (!st.rec.buffer) { toast('Erst etwas aufnehmen oder eine Audiodatei laden.'); return; }
    const box = modal(`<h3>Ich höre zu …</h3><p>Deine Aufnahme wird analysiert und in Noten umgewandelt.</p><div class="progress"><div id="prog"></div></div>`);
    const prog = box.querySelector('#prog');
    const mode = $('#recMode').value;
    try {
      const secPerBeat = 60 / st.rec.bpm;
      const bars = Math.max(1, Math.ceil(st.rec.buffer.duration / (secPerBeat * 4)));
      Editor.pushUndo();
      if (mode === 'riff') {
        const raw = await Analysis.transcribe(st.rec.buffer, { sensitivity: +$('#sens').value, progress: (p) => (prog.style.width = p * 80 + '%') });
        st.notes = raw.map((n) => ({ id: Editor.newId(), midi: n.midi, start: n.t / secPerBeat + st.rec.offset, dur: Math.max(0.0625, n.dur / secPerBeat), vel: n.vel }));
        // sanft aufs 1/16-Raster ziehen
        st.notes.forEach((n) => { n.start = Math.max(0, Math.round(n.start * 4) / 4); n.dur = Math.max(0.25, Math.round(n.dur * 4) / 4); });
        dedupe();
        // ausklingende Gitarrentöne bis zur nächsten Note verlängern
        st.notes.forEach((n, i) => {
          const nx = st.notes[i + 1];
          if (nx && nx.start - (n.start + n.dur) <= 0.75 && nx.start > n.start) n.dur = nx.start - n.start;
        });
      } else {
        st.notes = [];
      }
      prog.style.width = '85%';
      const chords = await Analysis.detectChords(st.rec.buffer, secPerBeat * 4, bars);
      st.chords = chords;
      prog.style.width = '100%';
      closeModal();
      Editor.clearSelection();
      changed();
      const cnt = chords.filter(Boolean).length;
      toast(mode === 'riff' ? `🎼 ${st.notes.length} Noten und ${cnt} Akkorde erkannt` : `🎸 ${cnt} Akkorde erkannt – der Bass spielt sie mit`, 4000);
    } catch (e) {
      closeModal(); console.error(e); toast('Analyse fehlgeschlagen: ' + e.message, 5000);
    }
  }
  function dedupe() {
    // überlappende Noten auf gleicher Tonhöhe zusammenfassen
    st.notes.sort((a, b) => a.start - b.start);
    const out = [];
    st.notes.forEach((n) => {
      const prev = out.length && out[out.length - 1];
      if (prev && prev.midi === n.midi && n.start <= prev.start + prev.dur + 0.01) { prev.dur = Math.max(prev.dur, n.start + n.dur - prev.start); return; }
      if (prev && n.start < prev.start + prev.dur) prev.dur = Math.max(0.25, n.start - prev.start);
      out.push(n);
    });
    st.notes = out;
  }

  async function detectTempo() {
    if (!st.rec.buffer) { toast('Erst etwas aufnehmen.'); return; }
    toast('Tempo wird gesucht …');
    const bpm = await Analysis.estimateTempo(st.rec.buffer);
    st.rec.bpm = bpm; st.bpm = bpm; $('#bpm').value = bpm;
    await analyzeRecording();
    toast('⏱ Erkanntes Tempo: ' + bpm + ' BPM', 4000);
  }

  // ---------- MIDI-Keyboard (z. B. M-Audio Keystation / Oxygen) ----------
  let midiAccess = null, liveFx = null, liveFxKey = '';
  const liveVoices = new Map();
  function liveCtx() {
    if (!previewCtx) previewCtx = Engine.newContext();
    if (previewCtx.state === 'suspended') previewCtx.resume();
    return previewCtx;
  }
  function liveOut() {
    const ctx = liveCtx();
    const key = JSON.stringify(st.guitar.fx) + st.bpm;
    if (!liveFx || key !== liveFxKey) { liveFx = Sounds.buildFx(ctx, ctx.destination, st.guitar.fx, st.bpm); liveFxKey = key; }
    return liveFx;
  }
  const isDrumMsg = (ch) => $('#midiTarget').value === 'drums' || ch === 9;
  function midiNoteOn(ch, midi, vel, ts) {
    const ctx = liveCtx(); const t = ctx.currentTime + 0.005;
    const drum = isDrumMsg(ch);
    if (drum) {
      const id = FileIO.gmDrum(midi) || ['kick', 'snare', 'hihat', 'openhat', 'tom1', 'tom2', 'crash', 'ride', 'clap'][midi % 9];
      Sounds.drum(ctx, ctx.destination, id, t, 0.4 + vel * 0.8, st.drums.kit);
      captureMidi({ drum: true, id, midi, vel, ts });
      return;
    }
    const g = ctx.createGain(); g.gain.value = 1;
    if (editTarget === 'bass') { g.connect(ctx.destination); Sounds.bass(ctx, g, midi, t, 8, 0.4 + vel * 0.6, st.bass.sound); }
    else { g.connect(liveOut()); Sounds.guitarNote(ctx, g, midi, t, 8, 0.4 + vel * 0.6, st.guitar.sound); }
    const old = liveVoices.get(midi); if (old) old.g.gain.setTargetAtTime(0, t, 0.03);
    liveVoices.set(midi, { g });
    captureMidi({ drum: false, midi, vel, ts, on: true });
  }
  function midiNoteOff(ch, midi, ts) {
    const v = liveVoices.get(midi);
    if (v) { const ctx = liveCtx(); v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06); liveVoices.delete(midi); }
    if (!isDrumMsg(ch)) captureMidi({ drum: false, midi, ts, on: false });
  }
  function onMidiMessage(e) {
    const [st0, d1, d2] = e.data; const cmd = st0 & 0xf0, ch = st0 & 0x0f;
    if (cmd === 0x90 && d2 > 0) midiNoteOn(ch, d1, d2 / 127, e.timeStamp);
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) midiNoteOff(ch, d1, e.timeStamp);
  }
  function bindMidiInputs() {
    if (!midiAccess) return;
    const names = [];
    midiAccess.inputs.forEach((inp) => { inp.onmidimessage = onMidiMessage; names.push(inp.name); });
    $('#midiStatus').textContent = names.length ? '✅ ' + names.join(', ') : 'kein Gerät angeschlossen';
  }
  async function setupMidi() {
    if (!navigator.requestMIDIAccess) { $('#midiStatus').textContent = 'nicht verfügbar'; return; }
    try {
      midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      bindMidiInputs();
      midiAccess.onstatechange = (e) => {
        bindMidiInputs();
        if (e.port && e.port.type === 'input' && e.port.state === 'connected') toast('🎹 ' + e.port.name + ' verbunden');
      };
    } catch (e) { $('#midiStatus').textContent = 'Zugriff verweigert'; }
  }
  // MIDI während einer Aufnahme mitschreiben (Zeit in Sekunden der Aufnahme-Uhr)
  function captureMidi(ev) {
    const s = recSession; if (!s || !s.t0 || s.kind === 'voice') return;
    const ots = s.ctx.getOutputTimestamp ? s.ctx.getOutputTimestamp() : null;
    const ctxTime = ots && ots.performanceTime ? ots.contextTime + (ev.ts - ots.performanceTime) / 1000 : s.ctx.currentTime;
    s.midi.push(Object.assign({}, ev, { time: ctxTime }));
  }
  function finishMidiCapture(s) {
    const res = { count: 0, notes: 0, drums: 0 };
    if (!s.midi || !s.midi.length) return res;
    const spb = 60 / st.bpm;
    const beatOf = (t) => (s.fromBeat || 0) + (t - s.t0 - s.outLatency) / spb;
    const notes = [], hits = [], open = {};
    s.midi.forEach((m) => {
      const b = beatOf(m.time);
      if (b < 0) return;
      if (m.drum) { hits.push({ id: m.id, beat: Math.round(b * 8) / 8, vel: 0.5 + m.vel * 0.7 }); return; }
      if (m.on) open[m.midi] = { midi: m.midi, start: b, vel: 0.4 + m.vel * 0.6 };
      else if (open[m.midi]) { const o = open[m.midi]; o.dur = Math.max(0.125, b - o.start); notes.push(o); delete open[m.midi]; }
    });
    const endB = beatOf(s.ctx.currentTime);
    Object.values(open).forEach((o) => { o.dur = Math.max(0.125, endB - o.start); notes.push(o); });
    // leicht aufs 1/16-Raster ziehen
    notes.forEach((n) => { n.id = Editor.newId(); n.start = Math.max(0, Math.round(n.start * 4) / 4); n.dur = Math.max(0.25, Math.round(n.dur * 4) / 4); });
    if (notes.length) {
      Editor.pushUndo();
      if (editTarget === 'bass') { st.bassNotes = (s.kind === 'midi' ? st.bassNotes : []).concat(notes); st.bass.pattern = 'Eigene Noten'; }
      else st.notes = (s.kind === 'midi' ? st.notes : []).concat(notes);
    }
    if (hits.length) {
      if (st.drums.preset !== 'Eigene Noten') st.drumHits = s.kind === 'midi' ? Engine.drumEvents(st) : [];
      st.drumHits = st.drumHits.concat(hits); st.drums.preset = 'Eigene Noten';
    }
    res.notes = notes.length; res.drums = hits.length; res.count = notes.length + hits.length;
    return res;
  }

  // ---------- Stimmgerät ----------
  const TUNER_MODES = {
    guitar: { strings: [40, 45, 50, 55, 59, 64], names: ['E', 'A', 'D', 'G', 'H', 'e'] },
    dropd: { strings: [38, 45, 50, 55, 59, 64], names: ['D', 'A', 'D', 'G', 'H', 'e'] },
    halfdown: { strings: [39, 44, 49, 54, 58, 63], names: ['Eb', 'Ab', 'Db', 'Gb', 'B', 'eb'] },
    bass: { strings: [28, 33, 38, 43], names: ['E', 'A', 'D', 'G'] },
    chromatic: null
  };
  function paintTunerStrings(target) {
    const m = TUNER_MODES[$('#tunerMode').value];
    $('#tunerStrings').innerHTML = m ? m.names.map((n, i) => `<span class="${i === target ? 'target' : ''}" data-i="${i}">${n}</span>`).join('') : '';
  }
  async function startTuner() {
    let stream; try { stream = await getMic(); } catch (e) { toast('Kein Mikrofon.'); return; }
    const ctx = Engine.newContext(); const src = inputNode(ctx, ctx.createMediaStreamSource(stream));
    // Brummen und Rauschen wegfiltern, dann analysieren
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
    const an = ctx.createAnalyser(); an.fftSize = 8192; src.connect(hp); hp.connect(lp); lp.connect(an);
    tuner = { ctx, stream, an };
    $('#tuner').classList.remove('hidden'); $('#btnTuner').classList.add('on'); $('#btnTuner').textContent = '⏻ AUS';
    paintTunerStrings(-1);
    const buf = new Float32Array(an.fftSize);
    const hist = []; let smooth = null, lastNote = null, last = 0, quiet = 0;
    const loopT = (ts) => {
      if (!tuner) return;
      if (ts - last > 45) {
        last = ts;
        an.getFloatTimeDomainData(buf);
        let pk = 0, e = 0; for (let i = 0; i < buf.length; i++) { pk = Math.max(pk, Math.abs(buf[i])); e += buf[i] * buf[i]; }
        $('#meterBar').style.width = Math.min(100, pk * 130) + '%';
        const rms = Math.sqrt(e / buf.length);
        let f = 0;
        if (rms > 0.006) {
          const r = Analysis.yin(buf, 0, 3072, ctx.sampleRate, 35, 1400);
          if (r.f && r.conf > 0.85) f = r.f;
        }
        if (!f) { if (++quiet > 12) { hist.length = 0; smooth = null; } }
        else {
          quiet = 0;
          // Oktavsprünge abfangen
          if (smooth && Math.abs(1200 * Math.log2(f / smooth)) > 80) { hist.length = 0; smooth = null; }
          hist.push(f); if (hist.length > 7) hist.shift();
          const med = hist.slice().sort((a, b) => a - b)[Math.floor(hist.length / 2)];
          smooth = smooth ? smooth * 0.6 + med * 0.4 : med;
          const ref = +$('#tunerRef').value || 440;
          const mode = TUNER_MODES[$('#tunerMode').value];
          const mFloat = 69 + 12 * Math.log2(smooth / ref);
          let target = Math.round(mFloat), sIdx = -1;
          if (mode) {
            let best = 1e9; mode.strings.forEach((m, i) => { const d = Math.abs(mFloat - m); if (d < best) { best = d; target = m; sIdx = i; } });
          }
          const cents = (mFloat - target) * 100;
          const shown = Math.max(-50, Math.min(50, cents));
          $('#tunerNeedle').style.left = 50 + shown + '%';
          const name = mode ? mode.names[sIdx] : Analysis.noteName(target).replace(/-?\d+$/, '');
          $('#tunerNote').textContent = name;
          $('#tunerCents').textContent = (cents >= 0 ? '+' : '−') + Math.abs(cents).toFixed(1) + ' Cent';
          const ok = Math.abs(cents) <= 2;
          $('#tuner').classList.toggle('in-tune', ok);
          if (lastNote !== sIdx) { paintTunerStrings(sIdx); lastNote = sIdx; }
          if (ok && sIdx >= 0) { const el = $('#tunerStrings').children[sIdx]; if (el) el.classList.add('done'); }
          const targetHz = ref * Math.pow(2, (target - 69) / 12);
          $('#tunerInfo').textContent = (ok ? '✔' : Math.abs(cents) > 50 ? '⚠ ' : cents < 0 ? '⬆ ' : '⬇ '); $('#tunerInfo').title = smooth.toFixed(2) + ' Hz → ' + targetHz.toFixed(2) + ' Hz';
        }
      }
      requestAnimationFrame(loopT);
    };
    requestAnimationFrame(loopT);
  }
  function stopTuner() {
    if (!tuner) return;
    tuner.stream.getTracks().forEach((t) => t.stop()); tuner.ctx.close(); tuner = null;
    $('#tuner').classList.add('hidden'); $('#btnTuner').classList.remove('on'); $('#btnTuner').textContent = '⏻ AN';
    $('#meterBar').style.width = '0';
  }

  // ---------- Drums ----------
  function buildSeq() {
    const seq = $('#seq'); seq.innerHTML = '';
    Sounds.DRUM_ROWS.forEach((r) => {
      const l = document.createElement('div'); l.className = 'lbl'; l.textContent = '▸ ' + r.name; l.title = 'Probehören';
      l.onclick = () => { if (!previewCtx) previewCtx = Engine.newContext(); Sounds.drum(previewCtx, previewCtx.destination, r.id, previewCtx.currentTime + 0.01, 1, st.drums.kit); };
      seq.appendChild(l);
      for (let s = 0; s < 16; s++) {
        const c = document.createElement('div');
        c.className = 'cell' + (s % 4 === 0 ? ' beat' : ''); c.dataset.row = r.id; c.dataset.step = s;
        c.onclick = () => {
          const v = st.drums.pattern[r.id][s];
          st.drums.pattern[r.id][s] = (v + 1) % 3;
          st.drums.preset = '';
          $('#drumPreset').value = '';
          paintSeq(); changed();
        };
        seq.appendChild(c);
      }
    });
    paintSeq();
  }
  function paintSeq() {
    let info = $('#drumFileInfo');
    if (!info) { info = document.createElement('p'); info.id = 'drumFileInfo'; info.className = 'drum-file'; $('#seq').before(info); }
    const fileMode = st.drums.preset === 'Eigene Noten' && st.drumHits.length;
    info.textContent = fileMode ? `📄 Das Schlagzeug spielt ${st.drumHits.length} Schläge aus deiner Datei. Ein Klick ins Raster oder ein Rhythmus schaltet zurück auf das Muster.` : '';
    info.style.display = fileMode ? '' : 'none';
    const nSteps = Engine.bpb(st) * 4;
    $('#seq').style.gridTemplateColumns = `110px repeat(${nSteps}, 1fr)`;
    $$('.seq .cell').forEach((c) => {
      c.style.display = +c.dataset.step >= nSteps ? 'none' : '';
      const v = st.drums.pattern[c.dataset.row][+c.dataset.step];
      c.classList.toggle('on', v === 1); c.classList.toggle('acc', v === 2);
    });
  }

  // ---------- Bass ----------
  function renderBassPreview() {
    const bars = Engine.bars(st); const el = $('#bassPreview'); if (!el) return;
    let html = '';
    for (let b = 0; b < Math.min(bars, 32); b++) {
      const c = Engine.chordFor(st, b);
      html += `<span title="Takt ${b + 1}">${b + 1}: ${c ? Analysis.chordName(c) : '–'}</span>`;
    }
    el.innerHTML = html || '<span>Noch keine Akkorde – nimm etwas auf oder klick in die Akkordspur.</span>';
  }

  // ---------- Gitarren-Sound ----------
  function buildPedals() {
    const box = $('#pedals'); box.innerHTML = '';
    Sounds.FX_LIST.forEach((f) => {
      const p = st.guitar.fx[f.id];
      const d = document.createElement('div'); d.className = 'pedal' + (p.on ? ' on' : '');
      d.innerHTML = `<button class="stomp" title="Pedal an/aus treten"><span class="led"></span>${f.icon} ${f.name}</button>` +
        f.params.map((q) => {
          const lab = q.choices ? q.choices[Sounds.choiceIndex(f.id, q.id, p[q.id])] : '';
          return `<label class="knob"><span>${q.name} <b class="cv">${lab}</b></span><input type="range" min="0" max="0.999" step="0.01" value="${p[q.id]}" data-p="${q.id}"></label>`;
        }).join('');
      d.querySelector('.stomp').onclick = () => { p.on = !p.on; markPreset(''); buildPedals(); changed(); };
      d.querySelectorAll('input').forEach((inp) => {
        inp.oninput = () => {
          p[inp.dataset.p] = +inp.value;
          const q = f.params.find((x) => x.id === inp.dataset.p);
          if (q.choices) inp.previousElementSibling.querySelector('.cv').textContent = q.choices[Sounds.choiceIndex(f.id, q.id, +inp.value)];
        };
        inp.onchange = () => { if (!p.on) { p.on = true; buildPedals(); } markPreset(''); changed(); };
      });
      box.appendChild(d);
    });
  }
  function buildAmpPresets() {
    const box = $('#ampPresets'); box.innerHTML = '';
    Object.keys(Patterns.GUITAR_PRESETS).forEach((name) => {
      const b = document.createElement('button'); b.textContent = name; b.dataset.name = name;
      b.onclick = () => { Engine.applyGuitarPreset(st, name); markPreset(name); buildPedals(); changed(); toast('🔥 Sound: ' + name); };
      box.appendChild(b);
    });
    markPreset(st.guitar.preset);
  }
  function markPreset(name) { st.guitar.preset = name; $$('#ampPresets button').forEach((b) => b.classList.toggle('active', b.dataset.name === name)); }

  // ---------- Styles ----------
  function buildStyles() {
    const g = $('#styleGrid'); g.innerHTML = '';
    Patterns.STYLES.forEach((s) => {
      const b = document.createElement('button'); b.className = 'style-btn';
      b.innerHTML = `<span class="ic">${s.icon}</span><span>${s.name}</span>`;
      b.onclick = () => applyStyle(s, b);
      g.appendChild(b);
    });
  }
  function applyStyle(s, btn) {
    if (editTarget === 'bass') setEditTarget('guitar');
    st.drums.preset = s.drums; st.drums.pattern = Patterns.patternFromPreset(s.drums); st.drums.kit = s.kit;
    st.bass.pattern = s.bass; st.bass.sound = s.bassSound; st.swing = s.swing;
    Engine.applyGuitarPreset(st, s.guitar);
    if (!st.rec.buffer) { st.bpm = s.bpm; $('#bpm').value = s.bpm; }
    if (!st.chords.some(Boolean)) st.chords = [{ root: 4, suffix: '5' }];
    syncUi();
    $$('.style-btn').forEach((x) => x.classList.toggle('active', x === btn || (!btn && x.textContent.includes(s.name))));
    changed();
    toast(`${s.icon} ${s.name}` + (st.rec.buffer ? ' – Tempo deiner Aufnahme bleibt' : ` · ${s.bpm} BPM`));
  }

  // ---------- Stimmen ----------
  let trackId = 1;
  function addVoiceTrack(buffer, bpm, offset, name) {
    const n = st.tracks.length + 1;
    const tr = { id: trackId++, name: name || 'Stimme ' + n, buffer, bpm, offset, vol: 0.9, on: true, fx: 'hall' };
    st.tracks.push(tr);
    buildVoices(); buildMixer(); changed();
    toast('🎤 ' + tr.name + ' hinzugefügt – wähl einen Stimm-Effekt!', 3500);
    $$('.tabs button').find((b) => b.dataset.tab === 'voices').click();
  }
  function buildVoices() {
    const box = $('#voiceList'); box.innerHTML = '';
    if (!st.tracks.length) { box.innerHTML = '<div class="voice-empty">Noch keine Stimme. Drück auf „Stimme aufnehmen“ und sing oder sprich zu deinem Song – so viele Stimmen wie du willst, jede mit eigenem Effekt.</div>'; return; }
    st.tracks.forEach((tr) => {
      const d = document.createElement('div'); d.className = 'vtrack';
      const len = tr.buffer ? fmtTime(tr.buffer.duration * tr.bpm / st.bpm) : '–';
      d.innerHTML = `<div><input type="text" value="${escapeHtml(tr.name)}"><div class="vinfo">ab Takt ${Math.floor(tr.offset / Engine.bpb(st)) + 1} · ${len}</div></div>
        <div class="chips">${Sounds.VOICES.map((v) => `<button data-v="${v.id}" title="${v.desc}" class="${v.id === tr.fx ? 'active' : ''}">${v.icon} ${v.name}</button>`).join('')}</div>
        <input type="range" min="0" max="1.5" step="0.01" value="${tr.vol}" title="Lautstärke">
        <button class="mini play-from" title="Song ab dieser Stimme abspielen">▶</button>
        <button class="mini mute ${tr.on ? '' : 'off'}">${tr.on ? 'AN' : 'STUMM'}</button>
        <button class="mini del" title="Stimme löschen">🗑</button>`;
      d.querySelector('input[type=text]').oninput = (e) => { tr.name = e.target.value; };
      d.querySelector('input[type=text]').onchange = () => buildMixer();
      d.querySelector('.chips').onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        tr.fx = b.dataset.v;
        d.querySelectorAll('.chips button').forEach((x) => x.classList.toggle('active', x === b));
        if (Sounds.voiceInfo(tr.fx).pitch) { toast('🎶 Stimme wird umgerechnet …'); await new Promise((r) => setTimeout(r, 30)); Engine.voiceBuffers(st, tr); }
        toast(Sounds.voiceInfo(tr.fx).icon + ' ' + Sounds.voiceInfo(tr.fx).name);
        changed();
      };
      d.querySelector('input[type=range]').onchange = (e) => { tr.vol = +e.target.value; buildMixer(); changed(); };
      d.querySelector('.play-from').onclick = () => { cursor = tr.offset; startPlay(tr.offset); };
      d.querySelector('.mute').onclick = () => { tr.on = !tr.on; buildVoices(); buildMixer(); changed(); };
      d.querySelector('.del').onclick = () => {
        if (!confirm(`„${tr.name}“ löschen?`)) return;
        st.tracks = st.tracks.filter((x) => x !== tr); buildVoices(); buildMixer(); changed();
      };
      box.appendChild(d);
    });
  }
  async function loadVoiceFile() {
    let data, name;
    if (api) { const r = await api.openAudio(); if (!r) return; data = r.data; name = r.name; }
    else {
      const f = await new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*'; i.onchange = () => res(i.files[0]); i.click(); });
      if (!f) return; data = await f.arrayBuffer(); name = f.name;
    }
    try {
      const buf = toMono(await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data));
      addVoiceTrack(buf, st.bpm, Math.floor(cursor / Engine.bpb(st)) * Engine.bpb(st), name.replace(/\.[^.]+$/, ''));
    } catch (e) { toast('Datei konnte nicht gelesen werden.'); }
  }
  function toMono(buf) {
    let out = buf;
    if (buf.numberOfChannels > 1) {
      out = new AudioBuffer({ numberOfChannels: 1, length: buf.length, sampleRate: buf.sampleRate });
      const d = out.getChannelData(0), a = buf.getChannelData(0), b = buf.getChannelData(1);
      for (let i = 0; i < d.length; i++) d[i] = (a[i] + b[i]) / 2;
    }
    out._id = bufId++;
    return out;
  }

  // ---------- Fertige Stimmen ----------
  let layerId = 1;
  function previewVoice(id) {
    if (!previewCtx) previewCtx = Engine.newContext();
    const v = Sounds.choirInfo(id);
    const chain = Sounds.choirChain(previewCtx, previewCtx.destination, id);
    const t = previewCtx.currentTime + 0.05;
    // kleine Akkordfolge: C – G – Am – F (bzw. Melodie für Solostimmen)
    const prog = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
    prog.forEach((ch, i) => {
      const notes = v.solo ? [ch[0], ch[1]] : ch;
      notes.forEach((iv, k) => {
        let m = iv; while (m < v.center - 6) m += 12; while (m >= v.center + 6) m -= 12;
        if (v.solo) Sounds.sing(previewCtx, chain, id, m, t + i * 0.9 + k * 0.45, 0.42, 0.8);
        else Sounds.sing(previewCtx, chain, id, m, t + i * 0.9, 0.85, 0.8 / Math.sqrt(notes.length));
      });
    });
  }
  function buildChoir() {
    const gal = $('#choirGallery'); gal.innerHTML = '';
    Sounds.CHOIR.forEach((v) => {
      const d = document.createElement('div');
      d.className = 'vcard' + (st.choir.some((l) => l.voice === v.id) ? ' used' : ''); d.title = v.desc;
      d.innerHTML = `<span class="ic">${v.icon}</span><span class="tx">${v.name}<small title="${v.desc}">${v.desc}</small></span><button class="pv" title="Probehören">▶</button><button class="add" title="Zum Song hinzufügen">＋</button>`;
      d.querySelector('.pv').onclick = () => previewVoice(v.id);
      d.querySelector('.add').onclick = () => {
        const mode = v.solo ? 'halves' : 'chords';
        st.choir.push({ id: layerId++, voice: v.id, mode, octave: 0, vol: 0.7, on: true });
        if (!st.chords.some(Boolean) && !st.notes.length) { st.chords = [{ root: 4, suffix: 'm' }]; toast('Noch keine Akkorde – die Stimme singt erstmal Em. Ändern in der Akkordspur.', 4500); }
        else toast(v.icon + ' ' + v.name + ' singt jetzt mit');
        buildChoir(); buildMixer(); changed();
      };
      gal.appendChild(d);
    });
    const box = $('#choirLayers'); box.innerHTML = '';
    st.choir.forEach((l) => {
      const v = Sounds.choirInfo(l.voice);
      const d = document.createElement('div'); d.className = 'clayer';
      d.innerHTML = `<span class="nm">${v.icon} ${v.name}</span>
        <select class="md">${Object.entries(Patterns.CHOIR_MODES).map(([k, m]) => `<option value="${k}" ${k === l.mode ? 'selected' : ''}>${m.name}</option>`).join('')}</select>
        <select class="oc"><option value="-1">tiefer</option><option value="0">normal</option><option value="1">höher</option></select>
        <input type="range" min="0" max="1.5" step="0.01" value="${l.vol}" title="Lautstärke">
        <button class="mini mute ${l.on ? '' : 'off'}">${l.on ? 'AN' : 'STUMM'}</button>
        <button class="mini del" title="Entfernen">🗑</button>`;
      d.querySelector('.oc').value = String(l.octave || 0);
      d.querySelector('.md').onchange = (e) => {
        l.mode = e.target.value;
        if (l.mode === 'melody' && !st.notes.length) toast('Es gibt noch keine Noten zum Mitsingen.');
        changed();
      };
      d.querySelector('.oc').onchange = (e) => { l.octave = +e.target.value; changed(); };
      d.querySelector('input').onchange = (e) => { l.vol = +e.target.value; buildMixer(); changed(); };
      d.querySelector('.mute').onclick = () => { l.on = !l.on; buildChoir(); buildMixer(); changed(); };
      d.querySelector('.del').onclick = () => { st.choir = st.choir.filter((x) => x !== l); buildChoir(); buildMixer(); changed(); };
      box.appendChild(d);
    });
  }

  // ---------- Begleitung (Klavier, Streicher …) ----------
  function ensureChords() {
    if (!st.chords.some(Boolean)) {
      st.chords = st.notes.length ? Analysis.chordsFromNotes(st.notes, Engine.bars(st)) : [{ root: 4, suffix: 'm' }];
      if (!st.chords.some(Boolean)) st.chords = [{ root: 4, suffix: 'm' }];
      toast('Akkorde fehlen noch – ' + (st.notes.length ? 'aus deinen Noten erkannt.' : 'erstmal Em. Ändern oben in der Akkordspur.'), 4500);
    }
  }
  function previewAccomp(id) {
    const ctx = liveCtx(); const info = Patterns.accompInfo(id);
    const out = Sounds.roomChain(ctx, ctx.destination, 0.22);
    const prog = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
    const t = ctx.currentTime + 0.05;
    prog.forEach((ch, i) => ch.forEach((iv, k) => {
      let m = iv; while (m < info.center - 5) m += 12; while (m >= info.center + 7) m -= 12;
      const strum = info.style === 'strum' ? k * 0.015 : info.style === 'arpeggio' ? k * 0.2 : 0;
      Sounds.guitarNote(ctx, out, m, t + i * 0.8 + strum, 0.75 - strum, 0.6, info.sound);
    }));
  }
  let accompId = 1;
  function addAccomp(id) {
    const info = Patterns.accompInfo(id);
    ensureChords();
    st.accomp.push({ id: accompId++, inst: id, style: info.style, octave: 0, vol: 0.6, on: true });
    toast(info.icon + ' ' + info.name + ' spielt jetzt mit');
    buildAccomp(); buildMixer(); changed();
  }
  function buildAccomp() {
    const gal = $('#accompGallery'); if (!gal) return; gal.innerHTML = '';
    Patterns.ACCOMP.forEach((a) => {
      const d = document.createElement('div');
      d.className = 'vcard' + (st.accomp.some((l) => l.inst === a.id) ? ' used' : '');
      d.innerHTML = `<span class="ic">${a.icon}</span><span class="tx">${a.name}<small>${Patterns.ACCOMP_STYLES[a.style].name}</small></span><button class="pv" title="Probehören">▶</button><button class="add" title="Zum Song hinzufügen">＋</button>`;
      d.querySelector('.pv').onclick = () => previewAccomp(a.id);
      d.querySelector('.add').onclick = () => addAccomp(a.id);
      gal.appendChild(d);
    });
    const box = $('#accompLayers'); box.innerHTML = '';
    st.accomp.forEach((l) => {
      const a = Patterns.accompInfo(l.inst);
      const d = document.createElement('div'); d.className = 'clayer';
      d.innerHTML = `<span class="nm">${a.icon} ${a.name}</span>
        <select class="md">${Object.entries(Patterns.ACCOMP_STYLES).map(([k, m]) => `<option value="${k}" ${k === l.style ? 'selected' : ''}>${m.name}</option>`).join('')}</select>
        <select class="oc"><option value="-1">tiefer</option><option value="0">normal</option><option value="1">höher</option></select>
        <input type="range" min="0" max="1.5" step="0.01" value="${l.vol}" title="Lautstärke">
        <button class="mini mute ${l.on ? '' : 'off'}">${l.on ? 'AN' : 'STUMM'}</button>
        <button class="mini del" title="Entfernen">🗑</button>`;
      d.querySelector('.oc').value = String(l.octave || 0);
      d.querySelector('.md').onchange = (e) => { l.style = e.target.value; changed(); };
      d.querySelector('.oc').onchange = (e) => { l.octave = +e.target.value; changed(); };
      d.querySelector('input').onchange = (e) => { l.vol = +e.target.value; buildMixer(); changed(); };
      d.querySelector('.mute').onclick = () => { l.on = !l.on; buildAccomp(); buildMixer(); changed(); };
      d.querySelector('.del').onclick = () => { st.accomp = st.accomp.filter((x) => x !== l); buildAccomp(); buildMixer(); changed(); };
      box.appendChild(d);
    });
  }

  // ---------- Instrumenten-Leiste: alles mit einem Klick hinterlegen ----------
  function openTab(name) { const b = $$('.tabs button').find((x) => x.dataset.tab === name); if (b) b.click(); }
  function buildInstBar() {
    const bar = $('#instBar'); if (!bar) return;
    const chips = [
      { ic: '🥁', name: 'Schlagzeug', on: st.mix.drums.on, tab: 'drums', toggle: () => { st.mix.drums.on = !st.mix.drums.on; } },
      { ic: '🎸', name: 'Bass', on: st.mix.bass.on && st.bass.pattern !== 'Aus', tab: 'bass', toggle: () => {
        if (st.bass.pattern === 'Aus') { st.bass.pattern = 'Achtel Rock'; st.mix.bass.on = true; ensureChords(); } else st.mix.bass.on = !st.mix.bass.on; } }
    ];
    ['piano', 'acoustic', 'organ', 'strings', 'pad', 'brass'].forEach((id) => {
      const a = Patterns.accompInfo(id);
      const layers = st.accomp.filter((l) => l.inst === id);
      chips.push({ ic: a.icon, name: a.name, on: layers.some((l) => l.on), tab: 'accomp', toggle: () => {
        if (!layers.length) addAccomp(id); else { const v = !layers.some((l) => l.on); layers.forEach((l) => (l.on = v)); }
      } });
    });
    chips.push({ ic: '👼', name: 'Chor', on: st.choir.some((l) => l.on), tab: 'choir', toggle: () => {
      if (!st.choir.length) { ensureChords(); st.choir.push({ id: layerId++, voice: 'aah', mode: 'chords', octave: 0, vol: 0.7, on: true }); toast('👼 Chor „Aah“ singt mit – weitere Stimmen im Tab „Stimmen“'); }
      else { const v = !st.choir.some((l) => l.on); st.choir.forEach((l) => (l.on = v)); }
    } });
    if (st.tracks.length) chips.push({ ic: '🎤', name: 'Gesang', on: st.tracks.some((t) => t.on), tab: 'voices', toggle: () => { const v = !st.tracks.some((t) => t.on); st.tracks.forEach((t) => (t.on = v)); } });
    bar.innerHTML = '';
    chips.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'inst-chip' + (c.on ? ' on' : '');
      b.title = (c.on ? 'Ausschalten' : 'Einschalten') + ' – Rechtsklick: Einstellungen';
      b.innerHTML = `<span class="ic">${c.ic}</span>${c.name}`;
      b.onclick = () => { c.toggle(); openTab(c.tab); syncPanels(); changed(); };
      b.oncontextmenu = (e) => { e.preventDefault(); openTab(c.tab); };
      bar.appendChild(b);
    });
  }
  function syncPanels() { buildAccomp(); buildChoir(); buildVoices(); buildMixer(); $('#bassPattern').value = st.bass.pattern; }

  // ---------- Suchfenster ----------
  const norm = (x) => String(x).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[„“"'()]/g, '');
  function searchIndex() {
    const items = [];
    const add = (cat, ic, name, desc, run, keys) => items.push({ cat, ic, name, desc: desc || '', run, hay: norm([cat, name, desc, keys || ''].join(' ')) });
    add('Aktion', '●', 'Aufnahme starten', 'Gitarre ins Mikrofon spielen', () => startRecording(), 'record aufnehmen');
    add('Aktion', '▶', 'Abspielen', 'Song abspielen', () => startPlay(cursor), 'play start');
    add('Aktion', '🔥', 'MP3 speichern', 'fertigen Song exportieren und teilen', () => exportSong('mp3'), 'export teilen senden whatsapp mail');
    add('Aktion', '🎧', 'Als WAV speichern', '', () => exportSong('wav'));
    add('Aktion', '📥', 'MIDI / Guitar Pro importieren', '.mid .gp .gp5 .gpx MusicXML', importScore, 'import datei oeffnen');
    add('Aktion', '🎼', 'Notenblatt ansehen', 'Noten und Tabs, drucken', showSheet, 'partitur noten drucken');
    add('Aktion', '📤', 'Als Guitar Pro speichern', '.gp', exportGp);
    add('Aktion', '📤', 'Als MIDI speichern', '.mid', exportMidi);
    add('Aktion', '💾', 'Projekt speichern', '', saveProject);
    add('Aktion', '📂', 'Projekt öffnen', '', () => { $('#menuList [data-act="open"]').click(); });
    add('Aktion', '✨', 'Neuer Song', '', newSong);
    add('Aktion', '📚', 'Lieder (Liederbuch)', 'Lieder suchen, Noten ansehen, Spielhilfe', () => openLibrary(), 'liederbuch songs bibliothek');
    add('Aktion', '💾', 'Meine Lieder', 'gespeicherte Lieder abspielen und öffnen', () => openLibrary(null, 'mine'), 'gespeichert bibliothek abspielen');
    add('Aktion', '🎬', 'Lern-Video', 'Griffbrett zeigt, was du spielen musst', () => { if (!st.notes.length) { openLibrary(); return; } openLesson(); }, 'lernen video erklaerung anleitung ueben');
    Songbook.SONGS.forEach((x) => add('Lied', x.practice ? '🎯' : '🎼', x.title, x.by + ' · Noten + Spielhilfe', () => openLibrary(x.id), 'lied song noten ' + x.tags));
    add('Aktion', '🎵', 'Audiodatei laden', 'mp3 wav', importAudio);
    add('Aktion', '🎸', 'Stimmgerät', 'Gitarre stimmen', () => { $('#foldTuner').open = true; if (!tuner) startTuner(); }, 'tuner stimmen');
    add('Aktion', '🎤', 'Gesang aufnehmen', 'eigene Stimme zum Song', () => openTab('voices'), 'singen stimme');
    add('Aktion', '🎹', 'MIDI aufnehmen', 'Keyboard-Tasten als Noten', () => startRecording('midi'), 'keyboard m-audio');
    add('Aktion', '🎛', 'Geräte / M-Audio', 'Mikrofon, Interface, Ausgang, Latenz', () => { $('#foldDev').open = true; }, 'interface eingang ausgang latenz');
    add('Aktion', '⟳', 'Nach Updates suchen', '', () => $('#btnUpdate').click());
    add('Aktion', '❓', 'Hilfe', 'so geht\'s', showHelp);
    add('Aktion', '🎸', 'Gitarre bearbeiten', 'Editor auf Gitarre', () => setEditTarget('guitar'));
    add('Aktion', '🎸', 'Bass bearbeiten', 'Editor auf Bass', () => setEditTarget('bass'));
    Patterns.STYLES.forEach((x) => add('Band-Style', x.icon, x.name, x.bpm + ' BPM · Drums, Bass und Sound', () => applyStyle(x, null)));
    Object.keys(Patterns.DRUMS).forEach((k) => add('Rhythmus', '🥁', k, 'Schlagzeug-Rhythmus', () => { st.drums.preset = k; st.drums.pattern = Patterns.patternFromPreset(k); st.mix.drums.on = true; syncUi(); openTab('drums'); changed(); }, 'drums schlagzeug beat'));
    Object.entries(Sounds.KITS).forEach(([k, v]) => add('Drum-Kit', '🥁', v.name, 'Klang des Schlagzeugs', () => { st.drums.kit = k; syncUi(); openTab('drums'); changed(); }, 'schlagzeug'));
    Object.keys(Patterns.BASS).forEach((k) => add('Basslinie', '🎸', k, 'Bass folgt den Akkorden', () => { st.bass.pattern = k; st.mix.bass.on = true; if (k !== 'Aus') ensureChords(); syncUi(); openTab('bass'); changed(); }));
    Object.keys(Patterns.GUITAR_PRESETS).forEach((k) => add('Gitarren-Sound', '🔥', k, 'Amp + Effekte', () => { Engine.applyGuitarPreset(st, k); markPreset(k); buildPedals(); openTab('guitar'); changed(); }, 'amp verzerrer'));
    Sounds.FX_LIST.forEach((f) => add('Effekt-Pedal', f.icon, f.name, 'an/aus schalten', () => { st.guitar.fx[f.id].on = !st.guitar.fx[f.id].on; markPreset(''); buildPedals(); openTab('guitar'); changed(); toast(f.icon + ' ' + f.name + (st.guitar.fx[f.id].on ? ' an' : ' aus')); }));
    Patterns.ACCOMP.forEach((a) => add('Begleitung', a.icon, a.name, 'spielt die Akkorde mit', () => { addAccomp(a.id); openTab('accomp'); }, 'instrument hinterlegen'));
    Sounds.CHOIR.forEach((v) => add('Stimme', v.icon, v.name, v.desc, () => { ensureChords(); st.choir.push({ id: layerId++, voice: v.id, mode: v.solo ? 'halves' : 'chords', octave: 0, vol: 0.7, on: true }); syncPanels(); openTab('choir'); changed(); toast(v.icon + ' ' + v.name + ' singt mit'); }, 'gesang chor'));
    Sounds.VOICES.forEach((v) => add('Gesangs-Effekt', v.icon, v.name, v.desc + ' (für deine aufgenommene Stimme)', () => openTab('voices')));
    Object.entries(Sounds.GUITAR_SOUNDS).forEach(([k, v]) => add('Noten-Instrument', '🎼', v.name, 'spielt deine Noten', () => { st.guitar.sound = k; syncUi(); openTab('guitar'); changed(); }));
    const xs = { countIn: ['🥢', 'Einzähler'], crashStart: ['💥', 'Crash zum Start'], ending: ['🎯', 'Schlussschlag'], applause: ['👏', 'Applaus'], vinyl: ['📀', 'Vinyl-Knistern'], fadeOut: ['🌅', 'Fade-Out'] };
    Object.entries(xs).forEach(([k, [ic, n]]) => add('Extra', ic, n, 'an/aus', () => { st.extras[k] = !st.extras[k]; syncUi(); openTab('extras'); changed(); toast(ic + ' ' + n + (st.extras[k] ? ' an' : ' aus')); }));
    Patterns.THEMES.forEach((t) => add('Optik', '🎨', t.name, 'Aussehen ändern', () => { $('#themeSel').value = t.id; $('#themeSel').onchange(); }, 'theme farbe design'));
    return items;
  }
  let searchItems = [], searchSel = 0, searchRes = [];
  function openSearch() {
    searchItems = searchIndex();
    $('#search').classList.remove('hidden'); $('#searchInput').value = ''; renderSearch(); $('#searchInput').focus();
  }
  function closeSearch() { $('#search').classList.add('hidden'); }
  function renderSearch() {
    const q = norm($('#searchInput').value.trim());
    const words = q.split(/\s+/).filter(Boolean);
    searchRes = searchItems.filter((it) => words.every((w) => it.hay.includes(w)));
    if (words.length) searchRes.sort((a, b) => (norm(b.name).startsWith(words[0]) ? 1 : 0) - (norm(a.name).startsWith(words[0]) ? 1 : 0));
    searchRes = searchRes.slice(0, 60);
    searchSel = Math.min(searchSel, Math.max(0, searchRes.length - 1));
    $('#searchList').innerHTML = searchRes.length ? searchRes.map((it, i) => `<div class="search-item ${i === searchSel ? 'active' : ''}" data-i="${i}"><span class="ic">${it.ic}</span><span class="tx">${escapeHtml(it.name)}<small>${escapeHtml(it.desc)}</small></span><span class="cat">${it.cat}</span></div>`).join('') : '<div class="search-empty">Nichts gefunden 🤷</div>';
    const act = $('#searchList .active'); if (act) act.scrollIntoView({ block: 'nearest' });
  }
  function runSearch(i) { const it = searchRes[i]; if (!it) return; closeSearch(); try { it.run(); } catch (e) { console.error(e); } }


  // ---------- Lieder: Liederbuch, Spielhilfe, Lern-Video, Meine Lieder ----------
  let libTab = 'book', libSel = null, libApi = null, libAudio = null;
  function songState(song, shift) {
    shift = (shift || 0) + (song.tr || 0);
    const s = Engine.defaultState();
    s.name = song.title; s.bpm = song.bpm; s.rec.bpm = song.bpm; s.minBars = 1; s.swing = song.swing || 0; s.beatsPerBar = song.meter || 4;
    s.songbook = { id: song.id, shift };
    const notes = Songbook.parseMelody(song).map((n) => Object.assign({ id: Editor.newId() }, n, { midi: n.midi + shift, string: shift ? null : n.string }));
    Analysis.assignTabs(notes);
    s.notes = notes;
    s.chords = Songbook.chordsOf(song).map((c) => Songbook.transposeChord(c, shift));
    s.extras = Object.assign(s.extras, { crashStart: !!song.rock, ending: !!song.rock });
    if (song.rock) { s.guitar.sound = 'electric'; Engine.applyGuitarPreset(s, 'Hard Rock'); s.drums.preset = 'Rock Beat'; s.bass.pattern = 'Achtel Rock'; }
    else if (song.gen === 'blues') { s.guitar.sound = 'electric'; Engine.applyGuitarPreset(s, 'Blues Bar'); s.drums.preset = 'Blues Shuffle'; s.bass.pattern = 'Aus'; }
    else {
      s.guitar.sound = 'acoustic'; Engine.applyGuitarPreset(s, 'Clean');
      s.drums.preset = song.practice ? 'Nur Metronom' : song.meter === 3 ? 'Walzer' : 'Ballade'; s.mix.drums.on = !song.practice; s.mix.drums.vol = 0.55;
      s.bass.pattern = song.practice ? 'Aus' : song.meter === 3 ? 'Walzer' : 'Halbe Noten'; s.mix.bass.vol = 0.55;
      if (!song.practice) s.accomp = [{ id: accompId++, inst: 'piano', style: 'halves', octave: 0, vol: 0.45, on: true }];
    }
    s.drums.pattern = Patterns.patternFromPreset(s.drums.preset);
    return s;
  }
  function songHelp(song, s) {
    const chords = s.chords;
    const uniq = []; chords.forEach((c) => { if (c && !uniq.some((u) => u.root === c.root && u.suffix === c.suffix)) uniq.push(c); });
    const capo = Songbook.bestCapo(uniq);
    const shapes = capo.capo ? capo.shapes : uniq;
    const tabs = s.notes.filter((n) => n.tab);
    const frets = tabs.map((n) => n.tab.fret);
    const strs = Array.from(new Set(tabs.map((n) => n.tab.string))).sort().map((i) => Analysis.STRING_NAMES[i]);
    const fMin = Math.min.apply(null, frets), fMax = Math.max.apply(null, frets);
    let h = '<ol class="howto">';
    h += `<li><b>Gitarre stimmen</b> – mit dem Stimmgerät links.</li>`;
    if (song.practice) h += `<li><b>Griffbereich:</b> Bund ${fMin}–${fMax} auf den Saiten ${strs.join(', ')}. Ein Finger pro Bund, langsam und gleichmäßig.</li>`;
    else {
      h += `<li><b>Griffe lernen</b>${capo.capo ? ` – am leichtesten mit <b>Kapodaster im ${capo.capo}. Bund</b>, dann greifst du diese einfachen Griffe:` : ':'}<div class="chord-row">${shapes.map((c) => Songbook.chordSvg(c)).join('')}</div></li>`;
      h += `<li><b>Begleiten:</b> Pro Takt einen Griff. Schlagmuster <span class="strum">${Songbook.STRUM.join(' ')}</span> (↓ runter, ↑ hoch) – oder für den Anfang einfach 4× ↓ pro Takt.</li>`;
      h += `<li><b>Melodie:</b> liegt in Bund ${fMin}–${fMax} auf den Saiten ${strs.join(', ')}. Im Editor siehst du jede Note als Tab-Zahl.</li>`;
    }
    h += `<li><b>Langsam anfangen:</b> Im Lern-Video zuerst mit 50 %, dann 75 %, dann voller Tempo.</li></ol>`;
    return h;
  }
  function openLibrary(selId, tab) {
    if (tab) libTab = tab;
    if (selId) { libSel = selId; libTab = 'book'; }
    const box = modal(`<h3>📚 Lieder <small class="lib-count">${Songbook.SONGS.length}</small></h3>
      <div class="lib-tabs"><button data-t="book">🎼 Liederbuch</button><button data-t="mine">💾 Meine Lieder</button></div>
      <div id="libPane"></div>
      <div class="modal-actions"><button class="btn primary" id="libClose">Schließen</button></div>`);
    box.classList.add('wide', 'lib');
    modalCleanup = () => { stopPreview(); if (libApi) { try { libApi.destroy(); } catch (e) {} libApi = null; } };
    box.querySelector('#libClose').onclick = closeModal;
    box.querySelectorAll('.lib-tabs button').forEach((b) => { b.onclick = () => { libTab = b.dataset.t; renderLib(); }; });
    renderLib();
  }
  function stopPreview() {
    if (previewSt) { Engine.stop(); previewSt = null; $('#btnPlay').classList.remove('on'); $('#btnPlay').textContent = '▶'; }
    if (libAudio) { libAudio.pause(); URL.revokeObjectURL(libAudio.src); libAudio = null; }
    $$('.lib-play.on').forEach((b) => { b.classList.remove('on'); b.textContent = '▶'; });
  }
  function renderLib() {
    stopPreview();
    $$('.lib-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === libTab));
    const pane = $('#libPane'); if (!pane) return;
    if (libTab === 'mine') return renderMine(pane);
    pane.innerHTML = `<div class="lib-body"><div class="lib-left">
        <input id="libQ" type="text" placeholder="Lied suchen …" spellcheck="false" autocomplete="off">
        <div id="libList" class="lib-list"></div><div id="libOnline" class="lib-online"></div></div>
        <div class="lib-right" id="libDetail"></div></div>`;
    const q = $('#libQ'); q.value = renderLib.q || '';
    q.oninput = () => { renderLib.q = q.value; listBook(); };
    listBook(); q.focus();
    if (!libSel) libSel = Songbook.SONGS[0].id;
    showBookSong(libSel);
  }
  function listBook() {
    const q = norm(($('#libQ') && $('#libQ').value || '').trim());
    const words = q.split(/\s+/).filter(Boolean);
    const res = Songbook.SONGS.filter((x) => words.every((w) => norm([x.title, x.by, x.tags, x.cat].join(' ')).includes(w)));
    const CI = { 'Kinderlieder & Feste': '🎈', 'Weihnachten': '🎄', 'Volkslieder & Folk': '🪕', 'Gospel & Spirituals': '🙌', 'Klassik': '🎻', 'Übungen': '🎯' };
    $('#libList').innerHTML = Songbook.CATS.map((cat) => {
      const items = res.filter((x) => x.cat === cat); if (!items.length) return '';
      return `<div class="lib-cat">${CI[cat] || '🎼'} ${cat} <small>${items.length}</small></div>` + items.map((x) => `<div class="lib-item ${x.id === libSel ? 'on' : ''}" data-id="${x.id}"><span class="ic">${CI[x.cat] || '🎼'}</span><span class="tx">${escapeHtml(x.title)}<small>${escapeHtml(x.by)} · ${'★'.repeat(x.level)}${'☆'.repeat(3 - x.level)}${x.meter === 3 ? ' · 3/4' : ''}</small></span></div>`).join('');
    }).join('') || '<div class="search-empty">Im Liederbuch nicht dabei.</div>';
    $$('#libList .lib-item').forEach((el) => { el.onclick = () => { libSel = el.dataset.id; $$('#libList .lib-item').forEach((e) => e.classList.toggle('on', e === el)); showBookSong(libSel); }; });
    const raw = ($('#libQ').value || '').trim();
    $('#libOnline').innerHTML = raw ? `<p>${res.length ? 'Weitere Lieder' : 'Nicht dabei'}? Online suchen nach „${escapeHtml(raw)}“:</p>
      <div class="lib-links"><button class="mini" data-u="yt">🎬 Video-Anleitung (YouTube)</button><button class="mini" data-u="ss">🎸 Tabs bei Songsterr</button><button class="mini" data-u="ug">🎸 Tabs bei Ultimate Guitar</button></div>
      <p class="small">Tipp: Lädst du dort eine Guitar-Pro- oder MIDI-Datei herunter, zieh sie einfach ins Programm – dann hast du die Noten zum Bearbeiten und Abspielen.</p>` : '';
    $$('#libOnline [data-u]').forEach((b) => { b.onclick = () => openUrl(b.dataset.u === 'yt' ? Songbook.youtubeUrl(raw) : b.dataset.u === 'ss' ? Songbook.songsterrUrl(raw) : Songbook.ugUrl(raw)); });
  }
  function openUrl(u) { if (api) api.openExternal(u); else window.open(u, '_blank'); }
  function showBookSong(id) {
    const song = Songbook.SONGS.find((x) => x.id === id); if (!song) return;
    stopPreview();
    const s = songState(song);
    const box = $('#libDetail');
    box.innerHTML = `<div class="lib-head"><div><h4>${escapeHtml(song.title)}</h4><small>${escapeHtml(song.by)} · ${song.bpm} BPM · ${song.meter === 3 ? '3/4' : '4/4'} · ${Songbook.bars(song)} Takte · ${'★'.repeat(song.level)}${'☆'.repeat(3 - song.level)}</small></div></div>
      <div class="lib-actions">
        <button class="btn lib-play" id="lbPlay">▶</button>
        <button class="btn primary" id="lbLoad">📥 In den Editor</button>
        <button class="btn" id="lbLesson">🎬 Lern-Video</button>
        <button class="btn" id="lbYt">▶ Video auf YouTube</button>
      </div>
      <div class="lib-sheet"><div id="libSheet"></div></div>
      <h5>So spielst du es am einfachsten</h5>${songHelp(song, s)}`;
    box.querySelector('#lbPlay').onclick = (e) => {
      const b = e.currentTarget;
      if (b.classList.contains('on')) { stopPreview(); return; }
      stopPreview(); Engine.stop(); previewSt = s; Engine.play(s, 0); b.classList.add('on'); b.textContent = '⏹';
    };
    box.querySelector('#lbLoad').onclick = () => { if (loadBookSong(song)) closeModal(); };
    box.querySelector('#lbLesson').onclick = () => { if (loadBookSong(song)) openLesson(); };
    box.querySelector('#lbYt').onclick = () => openUrl(Songbook.youtubeUrl(song.title));
    try {
      if (libApi) { try { libApi.destroy(); } catch (e) {} libApi = null; }
      libApi = new window.alphaTab.AlphaTabApi(box.querySelector('#libSheet'), {
        core: { fontDirectory: 'vendor/alphatab/font/', useWorkers: false },
        display: { scale: 0.8, staveProfile: 'Default' }, player: { enablePlayer: false }
      });
      const t = Object.assign({}, s, { bass: Object.assign({}, s.bass, { pattern: 'Aus' }) });
      libApi.tex(FileIO.buildTex(t), 'all');
    } catch (e) { console.error(e); }
  }
  function loadBookSong(song, shift) {
    if ((st.notes.length || st.rec.buffer || st.tracks.length) && !(st.songbook && st.songbook.id === song.id) && !confirm('„' + song.title + '“ laden? Dein aktueller Song wird ersetzt – speichere ihn vorher, wenn du ihn behalten willst.')) return false;
    stopPreview(); Engine.stop();
    st = songState(song, shift); cursor = 0;
    if (editTarget !== 'guitar') setEditTarget('guitar');
    Editor.syncIds(); Editor.resetHistory(); Editor.setWaveform(null); Editor.clearSelection();
    syncUi(); changed(); syncPanels();
    toast('🎼 ' + song.title + ' ist geladen – ▶ zum Anhören, Tab-Zahlen im Editor');
    return true;
  }

  // Lern-Video: Griffbrett, aktueller Griff und mitlaufende Tabs
  function openLesson() {
    const base = st.bpm;
    const song = st.songbook && Songbook.SONGS.find((x) => x.id === st.songbook.id);
    const oldCount = st.extras.countIn;
    const box = modal(`<h3>🎬 Lern-Video</h3><p class="lesson-title">${escapeHtml(st.name)}</p>
      <div class="lesson">
        <div class="lesson-chords"><div class="lc-now" id="lcNow"></div><div class="lc-next"><small>danach</small><div id="lcNext"></div></div></div>
        <canvas id="lessonCv" width="1000" height="350"></canvas>
      </div>
      <div class="lesson-bar"><span id="lsInfo">Bereit</span></div>
      <div class="modal-actions lesson-ctrl">
        <span class="seg" id="lsSpeed"><button data-f="0.5">🐢 50 %</button><button data-f="0.75">75 %</button><button data-f="1">100 %</button></span>
        <label class="small"><input type="checkbox" id="lsLoop"> Wiederholen</label>
        ${song ? '<button class="btn" id="lsYt">▶ YouTube</button>' : ''}
        <button class="btn primary" id="lsPlay">▶ Start</button><button class="btn" id="lsClose">Schließen</button>
      </div>`);
    box.classList.add('wide', 'lesson-box');
    let raf = 0, lastChord = '';
    const setSpeed = (f) => {
      st.bpm = Math.round(base * f); syncUi();
      $$('#lsSpeed button').forEach((b) => b.classList.toggle('on', +b.dataset.f === f));
      if (Engine.isPlaying()) startPlay(Math.max(0, Engine.position()));
    };
    const cur = st.bpm / base;
    setSpeed([0.5, 0.75, 1].reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a), 1));
    $$('#lsSpeed button').forEach((b) => { b.onclick = () => setSpeed(+b.dataset.f); });
    box.querySelector('#lsLoop').checked = loop;
    box.querySelector('#lsLoop').onchange = (e) => { loop = e.target.checked; $('#btnLoop') && $('#btnLoop').classList.toggle('on', loop); };
    if (song) box.querySelector('#lsYt').onclick = () => openUrl(Songbook.youtubeUrl(song.title));
    box.querySelector('#lsPlay').onclick = () => {
      if (Engine.isPlaying()) { stopPlay(); return; }
      st.extras.countIn = true; startPlay(0);
    };
    box.querySelector('#lsClose').onclick = closeModal;
    modalCleanup = () => { cancelAnimationFrame(raf); if (Engine.isPlaying()) stopPlay(); st.extras.countIn = oldCount; st.bpm = base; syncUi(); };
    const cv = box.querySelector('#lessonCv'); const g = cv.getContext('2d');
    const notes = st.notes.filter((n) => n.tab).slice().sort((a, b) => a.start - b.start);
    const css = getComputedStyle(document.body);
    const acc = css.getPropertyValue('--accent').trim() || '#ff5a00';
    const total = Engine.totalBeats(st);
    const BPB = Engine.bpb(st);
    const NAMES = Analysis.STRING_NAMES;
    function frame() {
      raf = requestAnimationFrame(frame);
      if (!document.body.contains(cv)) { cancelAnimationFrame(raf); return; }
      const playing = Engine.isPlaying();
      const p = playing ? Engine.position() : -1e9;
      $('#lsPlay').textContent = playing ? '⏹ Stopp' : '▶ Start';
      const W = cv.width, H = cv.height;
      g.clearRect(0, 0, W, H);
      // Griffbrett
      const FB = { x: 60, y: 20, w: W - 80, h: 150 }, FR = 13;
      const fx = (f) => FB.x + (f === 0 ? -22 : ((f - 0.5) / FR) * FB.w);
      const sy = (s) => FB.y + ((5 - s) / 5) * FB.h;
      g.fillStyle = '#2a1a10'; g.fillRect(FB.x, FB.y - 8, FB.w, FB.h + 16);
      g.fillStyle = '#ddd'; g.fillRect(FB.x - 4, FB.y - 8, 5, FB.h + 16);
      for (let f = 1; f <= FR; f++) { const x = FB.x + (f / FR) * FB.w; g.fillStyle = '#999'; g.fillRect(x - 1, FB.y - 8, 2, FB.h + 16); }
      [3, 5, 7, 9].forEach((f) => { g.fillStyle = '#5a4030'; g.beginPath(); g.arc(fx(f), FB.y + FB.h / 2, 7, 0, 7); g.fill(); });
      g.fillStyle = '#5a4030'; [FB.h / 3, (2 * FB.h) / 3].forEach((dy) => { g.beginPath(); g.arc(fx(12), FB.y + dy, 7, 0, 7); g.fill(); });
      g.font = '12px sans-serif'; g.textAlign = 'center';
      for (let f = 1; f <= 12; f++) { g.fillStyle = '#888'; g.fillText(String(f), fx(f), FB.y + FB.h + 24); }
      for (let s = 0; s < 6; s++) { g.strokeStyle = '#ccc'; g.lineWidth = 1 + (5 - s) * 0.4; g.beginPath(); g.moveTo(FB.x, sy(s)); g.lineTo(FB.x + FB.w, sy(s)); g.stroke(); g.fillStyle = '#aaa'; g.textAlign = 'right'; g.fillText(NAMES[s], FB.x - 30, sy(s) + 4); g.textAlign = 'center'; }
      // kommende Noten (blass, nummeriert) und aktuelle Note (leuchtend)
      const now = notes.filter((n) => p >= n.start - 0.02 && p < n.start + Math.max(n.dur, 0.25));
      const next = notes.filter((n) => n.start > p + 0.02).slice(0, 3);
      next.forEach((n, i) => {
        g.globalAlpha = 0.55 - i * 0.13; g.fillStyle = '#fff';
        g.beginPath(); g.arc(fx(n.tab.fret), sy(n.tab.string), 13, 0, 7); g.fill();
        g.globalAlpha = 1; g.fillStyle = '#000'; g.font = 'bold 12px sans-serif'; g.fillText(String(i + 1), fx(n.tab.fret), sy(n.tab.string) + 4);
      });
      g.globalAlpha = 1;
      now.forEach((n) => {
        g.shadowColor = acc; g.shadowBlur = 22; g.fillStyle = acc;
        g.beginPath(); g.arc(fx(n.tab.fret), sy(n.tab.string), 17, 0, 7); g.fill(); g.shadowBlur = 0;
        g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.fillText(String(n.tab.fret), fx(n.tab.fret), sy(n.tab.string) + 6);
      });
      // mitlaufende Tabulatur
      const TB = { x: 60, y: 236, w: W - 80, h: 100 }, span = 8, ph = TB.x + TB.w * 0.25;
      const pp = Math.max(p, 0), bx = (b) => ph + ((b - pp) / span) * TB.w;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(TB.x, TB.y - 8, TB.w, TB.h + 16);
      const ty = (s) => TB.y + ((5 - s) / 5) * TB.h;
      for (let s = 0; s < 6; s++) { g.strokeStyle = '#666'; g.lineWidth = 1; g.beginPath(); g.moveTo(TB.x, ty(s)); g.lineTo(TB.x + TB.w, ty(s)); g.stroke(); g.fillStyle = '#888'; g.textAlign = 'right'; g.font = '12px sans-serif'; g.fillText(NAMES[s], TB.x - 8, ty(s) + 4); }
      g.textAlign = 'center';
      g.save(); g.beginPath(); g.rect(TB.x, TB.y - 30, TB.w, TB.h + 40); g.clip();
      for (let b = Math.floor((pp - span) / BPB) * BPB; b < pp + span; b += BPB) {
        if (b < 0) continue; const x = bx(b); g.strokeStyle = '#999'; g.beginPath(); g.moveTo(x, TB.y); g.lineTo(x, TB.y + TB.h); g.stroke();
        const c = st.chords[b / BPB]; if (c) { g.fillStyle = acc; g.font = 'bold 14px sans-serif'; g.fillText(Analysis.chordName(c), x + 18, TB.y - 14); }
      }
      notes.forEach((n) => {
        const x = bx(n.start); if (x < TB.x - 20 || x > TB.x + TB.w + 20) return;
        const on = now.includes(n);
        g.fillStyle = on ? acc : '#111'; g.fillRect(x - 10, ty(n.tab.string) - 9, 20, 18);
        g.fillStyle = on ? '#fff' : '#eee'; g.font = 'bold 14px sans-serif'; g.fillText(String(n.tab.fret), x, ty(n.tab.string) + 5);
      });
      g.restore();
      g.strokeStyle = acc; g.lineWidth = 3; g.beginPath(); g.moveTo(ph, TB.y - 12); g.lineTo(ph, TB.y + TB.h + 12); g.stroke(); g.lineWidth = 1;
      // Griff jetzt / danach
      const bar = Math.max(0, Math.floor(pp / BPB));
      const cNow = st.chords[bar] || null;
      let nb = bar + 1; while (nb < st.chords.length && st.chords[nb] && cNow && st.chords[nb].root === cNow.root && st.chords[nb].suffix === cNow.suffix) nb++;
      const cNext = st.chords[nb] || null;
      const key = (cNow ? cNow.root + cNow.suffix : '-') + '/' + (cNext ? cNext.root + cNext.suffix : '-');
      if (key !== lastChord) {
        lastChord = key;
        $('#lcNow').innerHTML = cNow ? Songbook.chordSvg(cNow, true) : '<div class="lc-empty">–</div>';
        $('#lcNext').innerHTML = cNext ? Songbook.chordSvg(cNext) : '';
      }
      let info;
      if (!playing) info = 'Drück ▶ Start – es wird 1-2-3-4 eingezählt. Leuchtender Punkt = jetzt spielen, Zahlen = die nächsten Töne.';
      else if (p < 0) info = 'Gleich geht\'s los … ' + Math.ceil(-p);
      else {
        const n = now[0];
        info = `Takt ${bar + 1} von ${Math.ceil(total / BPB)}` + (n ? ` · Saite ${NAMES[n.tab.string]}, Bund ${n.tab.fret} (${Analysis.noteName(n.midi)})` : '') + (cNow ? ` · Griff ${Analysis.chordName(cNow)}` : '');
      }
      const el = $('#lsInfo'); if (el.textContent !== info) el.textContent = info;
    }
    frame();
  }

  async function renderMine(pane) {
    pane.innerHTML = `<div class="mine-top"><button class="btn primary" id="mnSave">💾 Aktuellen Song hier speichern</button><span class="small" id="mnPath"></span></div><div id="mnList" class="mine-list"><p>Lädt …</p></div>`;
    pane.querySelector('#mnSave').onclick = async () => {
      if (!api) { saveProject(); return; }
      const p = await api.storeSong(st.name, serialize()); if (p) { toast('💾 „' + st.name + '“ gespeichert'); renderMine(pane); }
    };
    if (!api) { pane.querySelector('#mnList').innerHTML = '<p>„Meine Lieder“ gibt es in der installierten App (EXE).</p>'; return; }
    const info = await api.info(); pane.querySelector('#mnPath').textContent = 'Ordner: ' + info.songsFolder;
    const list = await api.listSongs();
    const box = pane.querySelector('#mnList');
    if (!list.length) { box.innerHTML = '<p>Noch keine Lieder gespeichert. Klick oben auf „Aktuellen Song hier speichern“ – oder exportiere ein MP3.</p>'; return; }
    const ic = { colin: '🎸', mp3: '🎵', wav: '🎧' };
    box.innerHTML = list.map((f, i) => `<div class="mine-item" data-i="${i}"><button class="mini lib-play" data-a="play">▶</button><span class="ic">${ic[f.ext] || '🎵'}</span><span class="tx">${escapeHtml(f.name)}<small>${f.ext === 'colin' ? 'Projekt (bearbeitbar)' : f.ext.toUpperCase() + '-Datei'} · ${new Date(f.mtime).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · ${(f.size / 1048576).toFixed(1)} MB</small></span>
      ${f.ext === 'colin' ? '<button class="mini" data-a="open">📂 Öffnen</button>' : ''}<button class="mini" data-a="folder">📁</button><button class="mini" data-a="del">🗑</button></div>`).join('');
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const f = list[+b.closest('.mine-item').dataset.i];
      if (b.dataset.a === 'folder') api.showInFolder(f.path);
      if (b.dataset.a === 'del') { if (await api.deleteSong(f.path)) renderMine(pane); }
      if (b.dataset.a === 'open') { const d = await api.readSong(f.path); if (d) { try { await loadProject(new TextDecoder().decode(d)); closeModal(); } catch (err) { toast('Konnte nicht geöffnet werden.'); } } }
      if (b.dataset.a === 'play') {
        const was = b.classList.contains('on'); stopPreview(); if (was) return;
        const d = await api.readSong(f.path); if (!d) return;
        if (f.ext === 'colin') {
          try {
            const s = await parseProject(new TextDecoder().decode(d));
            Engine.stop(); previewSt = s; Engine.play(s, 0);
          } catch (err) { toast('Konnte nicht abgespielt werden.'); return; }
        } else {
          libAudio = new Audio(URL.createObjectURL(new Blob([d], { type: f.ext === 'mp3' ? 'audio/mpeg' : 'audio/wav' })));
          libAudio.onended = () => stopPreview(); libAudio.play();
        }
        b.classList.add('on'); b.textContent = '⏹';
      }
    };
  }

  // ---------- Mixer ----------
  function buildMixer() {
    const chans = [['rec', '🎸 Gitarre (Aufnahme)'], ['synth', '🎼 Noten-Instrument'], ['drums', '🥁 Drums'], ['bass', '🎸 Bass']];
    const box = $('#mixer'); box.innerHTML = '';
    chans.forEach(([id, name]) => {
      const m = st.mix[id];
      const d = document.createElement('div'); d.className = 'ch';
      d.innerHTML = `<div class="cname">${name}</div><input type="range" min="0" max="1.2" step="0.01" value="${m.vol}"><button class="mute ${m.on ? '' : 'off'}">${m.on ? 'AN' : 'STUMM'}</button>`;
      d.querySelector('input').onchange = (e) => { m.vol = +e.target.value; changed(); };
      d.querySelector('.mute').onclick = (e) => { m.on = !m.on; e.target.classList.toggle('off', !m.on); e.target.textContent = m.on ? 'AN' : 'STUMM'; changed(); };
      box.appendChild(d);
    });
    (st.accomp || []).forEach((l) => {
      const a = Patterns.accompInfo(l.inst);
      const d = document.createElement('div'); d.className = 'ch';
      d.innerHTML = `<div class="cname">${a.icon} ${a.name}</div><input type="range" min="0" max="1.5" step="0.01" value="${l.vol}"><button class="mute ${l.on ? '' : 'off'}">${l.on ? 'AN' : 'STUMM'}</button>`;
      d.querySelector('input').onchange = (e) => { l.vol = +e.target.value; buildAccomp(); changed(); };
      d.querySelector('.mute').onclick = () => { l.on = !l.on; buildAccomp(); buildMixer(); changed(); };
      box.appendChild(d);
    });
    (st.choir || []).forEach((l) => {
      const v = Sounds.choirInfo(l.voice);
      const d = document.createElement('div'); d.className = 'ch';
      d.innerHTML = `<div class="cname">${v.icon} ${v.name}</div><input type="range" min="0" max="1.5" step="0.01" value="${l.vol}"><button class="mute ${l.on ? '' : 'off'}">${l.on ? 'AN' : 'STUMM'}</button>`;
      d.querySelector('input').onchange = (e) => { l.vol = +e.target.value; buildChoir(); changed(); };
      d.querySelector('.mute').onclick = () => { l.on = !l.on; buildChoir(); buildMixer(); changed(); };
      box.appendChild(d);
    });
    st.tracks.forEach((tr) => {
      const d = document.createElement('div'); d.className = 'ch';
      d.innerHTML = `<div class="cname">${Sounds.voiceInfo(tr.fx).icon} ${escapeHtml(tr.name)}</div><input type="range" min="0" max="1.5" step="0.01" value="${tr.vol}"><button class="mute ${tr.on ? '' : 'off'}">${tr.on ? 'AN' : 'STUMM'}</button>`;
      d.querySelector('input').onchange = (e) => { tr.vol = +e.target.value; buildVoices(); changed(); };
      d.querySelector('.mute').onclick = () => { tr.on = !tr.on; buildVoices(); buildMixer(); changed(); };
      box.appendChild(d);
    });
    const d = document.createElement('div'); d.className = 'ch master';
    d.innerHTML = `<div class="cname">🔊 Master</div><input type="range" min="0" max="1.2" step="0.01" value="${st.mix.master}"><div class="cname" style="font-size:10px;color:var(--text-dim)">Limiter aktiv</div>`;
    d.querySelector('input').onchange = (e) => { st.mix.master = +e.target.value; changed(); };
    box.appendChild(d);
  }

  // ---------- Akkord-Auswahl ----------
  function chordPicker(bar, x, y) {
    const pop = $('#chordPop');
    let html = `<div class="title">Takt ${bar + 1} – Akkord wählen</div>`;
    Analysis.NAMES.forEach((n, i) => {
      html += `<button data-r="${i}" data-s="">${n}</button><button data-r="${i}" data-s="m">${n}m</button><button data-r="${i}" data-s="5">${n}5</button><button data-r="${i}" data-s="7">${n}7</button>`;
    });
    html += `<button class="wide" data-clear="1">wie vorher</button><button class="wide" data-close="1">schließen</button>`;
    pop.innerHTML = html;
    pop.classList.remove('hidden');
    const r = pop.getBoundingClientRect();
    pop.style.left = Math.min(x, window.innerWidth - r.width - 10) + 'px';
    pop.style.top = Math.min(y + 10, window.innerHeight - r.height - 10) + 'px';
    pop.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close) { pop.classList.add('hidden'); return; }
      while (st.chords.length <= bar) st.chords.push(null);
      st.chords[bar] = b.dataset.clear ? null : { root: +b.dataset.r, suffix: b.dataset.s };
      pop.classList.add('hidden'); changed();
      if (st.chords[bar]) {
        if (!previewCtx) previewCtx = Engine.newContext();
        const c = st.chords[bar]; const base = 40 + ((c.root - 4 + 12) % 12);
        const ct = Analysis.CHORD_TYPES.find((t) => t.suffix === c.suffix);
        ct.iv.forEach((iv, k) => Sounds.guitarNote(previewCtx, previewCtx.destination, base + iv + (k > 2 ? 0 : 0), previewCtx.currentTime + 0.02 + k * 0.03, 0.8, 0.5, 'electric'));
      }
    };
  }
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#chordPop') && !e.target.closest('.ed-canvas')) $('#chordPop').classList.add('hidden'); if (!e.target.closest('.menu')) $('.menu').classList.remove('open'); });

  // ---------- Export & Teilen ----------
  async function exportSong(format) {
    if (recSession) await stopRecording();
    pausePlay();
    const box = modal(`<h3>Song wird gemischt …</h3><p>Drums, Bass, Gitarre und Effekte werden zu einem fertigen ${format === 'wav' ? 'WAV' : 'MP3'} gemischt.</p><div class="progress"><div id="prog"></div></div><p id="progTxt">Mischen …</p>`);
    const prog = box.querySelector('#prog'); const txt = box.querySelector('#progTxt');
    try {
      prog.style.width = '10%';
      const buf = await Engine.render(st);
      prog.style.width = '45%';
      let data;
      if (format === 'wav') data = new Uint8Array(Analysis.encodeWav(buf));
      else { txt.textContent = 'MP3 wird erstellt …'; data = await Analysis.encodeMp3(buf, 192, (p) => (prog.style.width = 45 + p * 50 + '%')); }
      prog.style.width = '100%';
      const name = (st.name || 'Mein Song') + (format === 'wav' ? '.wav' : '.mp3');
      let path = null;
      if (api) {
        path = await api.saveSong(st.name, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
        if (!path) { closeModal(); return; }
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: format === 'wav' ? 'audio/wav' : 'audio/mpeg' }));
        a.download = name; a.click();
      }
      showShare(path, name, data, format, buf.duration);
    } catch (e) {
      console.error(e); closeModal(); toast('Export fehlgeschlagen: ' + e.message, 5000);
    }
  }

  function showShare(path, name, data, format, dur) {
    const canWebShare = (() => {
      try { return !!navigator.canShare && navigator.canShare({ files: [new File([data], name, { type: 'audio/mpeg' })] }); } catch (e) { return false; }
    })();
    const box = modal(`
      <h3>Rock on! 🤘</h3>
      <p>Dein Song <b>${escapeHtml(st.name)}</b> (${fmtTime(dur)}) ist fertig${path ? ' und gespeichert unter:' : '.'}</p>
      ${path ? `<div class="path">${escapeHtml(path)}</div>` : ''}
      <div class="share-grid">
        ${canWebShare ? '<button data-s="native">📤 Teilen …<small>Windows-Teilen-Fenster</small></button>' : ''}
        <button data-s="mail">✉️ Per E-Mail<small>Mail öffnet sich, Song mit Strg+V anhängen</small></button>
        <button data-s="whatsapp">💬 WhatsApp<small>WhatsApp öffnet sich, Song mit Strg+V einfügen</small></button>
        <button data-s="copy">📋 Datei kopieren<small>überall mit Strg+V einfügen (Discord, Teams …)</small></button>
        <button data-s="folder">📂 Ordner öffnen<small>Song im Explorer zeigen</small></button>
        <button data-s="play">▶ Anhören<small>fertige Datei abspielen</small></button>
      </div>
      <div class="modal-actions"><button class="btn primary" data-s="close">Fertig</button></div>`);
    let audio = null;
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const s = b.dataset.s;
      const text = `Hör dir meinen neuen Song „${st.name}" an – gemacht mit Colins Sound Studio! 🤘🎸`;
      if (s === 'close') { if (audio) audio.pause(); closeModal(); return; }
      if (s === 'play') {
        if (audio) { audio.pause(); audio = null; b.firstChild.textContent = '▶ Anhören'; return; }
        audio = new Audio(URL.createObjectURL(new Blob([data], { type: format === 'wav' ? 'audio/wav' : 'audio/mpeg' }))); audio.play(); b.firstChild.textContent = '⏸ Pause'; return;
      }
      if (s === 'native') {
        try { await navigator.share({ files: [new File([data], name, { type: 'audio/mpeg' })], title: st.name, text }); } catch (err) { /* abgebrochen */ }
        return;
      }
      if (!api || !path) { toast('Teilen geht nur in der installierten App.'); return; }
      if (s === 'folder') { api.showInFolder(path); return; }
      if (s === 'copy') { await api.copyFile(path); toast('📋 Song kopiert – jetzt mit Strg+V einfügen'); return; }
      if (s === 'mail') {
        await api.copyFile(path);
        api.openExternal(`mailto:?subject=${encodeURIComponent('Mein Song: ' + st.name)}&body=${encodeURIComponent(text + '\n\n(Die MP3-Datei hängt an.)')}`);
        toast('✉️ Mail öffnet sich – Song mit Strg+V als Anhang einfügen', 5000); return;
      }
      if (s === 'whatsapp') {
        await api.copyFile(path);
        api.openExternal('https://wa.me/?text=' + encodeURIComponent(text));
        toast('💬 WhatsApp öffnet sich – Chat wählen und Song mit Strg+V einfügen', 6000); return;
      }
    };
  }
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- MIDI / Guitar Pro ----------
  function setEditTarget(t) {
    if (t === 'bass' && st.bass.pattern !== 'Eigene Noten') {
      // aktuelle Basslinie in bearbeitbare Noten umwandeln
      const ev = Engine.bassEvents(st).map((n) => ({ id: Editor.newId(), midi: n.midi - st.bass.octave * 12, start: n.start, dur: n.dur, vel: n.vel }));
      if (!st.bassNotes.length) st.bassNotes = ev;
      st.bass.pattern = 'Eigene Noten'; $('#bassPattern').value = 'Eigene Noten';
      toast('🎸 Die Basslinie ist jetzt als Noten bearbeitbar', 3500);
    }
    editTarget = t;
    $$('#editTarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    Editor.setMode(t); changed();
  }

  async function importScoreFile(name, data) {
    let song;
    try { song = FileIO.parse(data, name); }
    catch (e) { console.error(e); toast('Datei konnte nicht gelesen werden: ' + (e.message || e), 5000); return; }
    const usable = song.tracks.filter((t) => t.notes.length);
    if (!usable.length) { toast('In der Datei sind keine Noten.'); return; }
    const g = FileIO.guess(song);
    const opts = (sel) => '<option value="-1">– keine –</option>' + song.tracks.map((t, i) => t.notes.length ? `<option value="${i}" ${i === sel ? 'selected' : ''}>${escapeHtml(t.name)} (${t.notes.length} Noten)</option>` : '').join('');
    const box = modal(`<h3>Importieren</h3>
      <p>${escapeHtml(name)} · ${song.format} · ${song.tracks.length} Spuren${song.bpm ? ' · ' + song.bpm + ' BPM' : ''}</p>
      <div class="imp-sel"><span>🎸 Gitarre / Noten</span><select id="impG">${opts(g.guitar)}</select></div>
      <div class="imp-sel"><span>🎸 Bass</span><select id="impB">${opts(g.bass)}</select></div>
      <div class="imp-sel"><span>🥁 Schlagzeug</span><select id="impD">${opts(g.drums)}</select></div>
      <div class="checks" style="margin-top:10px">
        ${song.bpm ? `<label><input type="checkbox" id="impTempo" checked> Tempo übernehmen (${song.bpm} BPM)</label>` : ''}
        <label><input type="checkbox" id="impChords" checked> Akkorde aus den Noten erkennen</label>
        <label><input type="checkbox" id="impReplace" checked> Bisherige Noten ersetzen</label>
      </div>
      <div class="modal-actions"><button class="btn" id="impNo">Abbrechen</button><button class="btn primary" id="impGo">📥 Importieren</button></div>`);
    box.querySelector('#impNo').onclick = closeModal;
    box.querySelector('#impGo').onclick = () => {
      const gi = +box.querySelector('#impG').value, bi = +box.querySelector('#impB').value, di = +box.querySelector('#impD').value;
      const tempo = box.querySelector('#impTempo'); const replace = box.querySelector('#impReplace').checked;
      Engine.stop(); Editor.pushUndo();
      const conv = (t) => t.notes.map((n) => ({ id: Editor.newId(), midi: n.midi, start: n.start, dur: n.dur, vel: n.vel, string: n.string != null ? n.string : null }));
      if (gi >= 0) st.notes = (replace ? [] : st.notes).concat(conv(song.tracks[gi])).filter((n) => n.midi >= 28 && n.midi <= 96);
      if (bi >= 0) { st.bassNotes = conv(song.tracks[bi]).map((n) => { n.string = null; return n; }); st.bass.pattern = 'Eigene Noten'; }
      if (di >= 0) {
        st.drumHits = [];
        song.tracks[di].notes.forEach((n) => { const id = FileIO.gmDrum(n.midi); if (id) st.drumHits.push({ id, beat: n.start, vel: Math.max(0.4, Math.min(1.2, n.vel * 1.3)) }); });
        st.drums.preset = 'Eigene Noten';
      }
      if (tempo && tempo.checked) { st.bpm = song.bpm; if (!st.rec.buffer) st.rec.bpm = song.bpm; }
      if (song.title && (!st.name || st.name === 'Mein Song')) st.name = song.title;
      if (!song.title && (!st.name || st.name === 'Mein Song')) st.name = name.replace(/\.[^.]+$/, '');
      st.minBars = 1;
      if (box.querySelector('#impChords').checked) {
        const bars = Engine.bars(st);
        st.chords = Analysis.chordsFromNotes(st.notes.concat(st.bassNotes.map((n) => Object.assign({}, n, { midi: n.midi + 12 }))), bars);
      }
      closeModal(); cursor = 0; Editor.clearSelection();
      syncUi(); changed();
      toast(`📥 Importiert: ${st.notes.length} Noten` + (bi >= 0 ? `, ${st.bassNotes.length} Bass-Noten` : '') + (di >= 0 ? `, ${st.drumHits.length} Drum-Schläge` : ''), 5000);
    };
  }
  async function importScore() {
    if (api) { const r = await api.openScore(); if (r) importScoreFile(r.name, r.data); return; }
    const f = await new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.mid,.midi,.kar,.gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl'; i.onchange = () => res(i.files[0]); i.click(); });
    if (f) importScoreFile(f.name, await f.arrayBuffer());
  }
  async function saveBytes(ext, label, data) {
    if (api) { const p = await api.saveBytes(st.name, ext, label, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)); if (p) toast('💾 Gespeichert: ' + p.split(/[\\/]/).pop(), 4000); return p; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = st.name + '.' + ext; a.click();
  }
  function exportMidi() { saveBytes('mid', 'MIDI-Datei', FileIO.writeMidi(st)); }
  function exportGp() {
    try { saveBytes('gp', 'Guitar-Pro-Datei', FileIO.writeGp(st)); }
    catch (e) { console.error(e); toast('Guitar-Pro-Export fehlgeschlagen: ' + e.message, 5000); }
  }
  let sheetApi = null;
  function showSheet() {
    if (!st.notes.length && !Engine.bassEvents(st).length) { toast('Noch keine Noten da – nimm etwas auf oder importiere eine Datei.'); return; }
    const box = modal(`<h3>Notenblatt</h3><p>Noten und Tabs von Gitarre und Bass – so, wie sie auch in Guitar Pro aussehen.</p>
      <div class="sheet-wrap"><div id="sheet"></div></div>
      <div class="modal-actions">
        <button class="btn" id="shPrint">🖨 Drucken</button><button class="btn" id="shMidi">📤 MIDI</button><button class="btn" id="shGp">📤 Guitar Pro</button><button class="btn primary" id="shClose">Schließen</button>
      </div>`);
    box.classList.add('wide');
    const close = () => { box.classList.remove('wide'); if (sheetApi) { try { sheetApi.destroy(); } catch (e) {} sheetApi = null; } closeModal(); };
    box.querySelector('#shClose').onclick = close;
    box.querySelector('#shPrint').onclick = () => window.print();
    box.querySelector('#shMidi').onclick = exportMidi;
    box.querySelector('#shGp').onclick = exportGp;
    try {
      const A = window.alphaTab;
      if (sheetApi) { try { sheetApi.destroy(); } catch (e) {} }
      sheetApi = new A.AlphaTabApi(box.querySelector('#sheet'), {
        core: { fontDirectory: 'vendor/alphatab/font/', useWorkers: false },
        display: { scale: 0.95, staveProfile: 'Default' },
        player: { enablePlayer: false }
      });
      sheetApi.tex(FileIO.buildTex(st), 'all');
    } catch (e) { console.error(e); box.querySelector('#sheet').textContent = 'Notenblatt konnte nicht erstellt werden: ' + e.message; }
  }

  // Dateien ins Fenster ziehen
  function setupDrop() {
    let hint = null;
    window.addEventListener('dragover', (e) => { e.preventDefault(); if (!hint) { hint = document.createElement('div'); hint.className = 'drop-hint'; hint.textContent = 'Datei hier loslassen 🤘'; document.body.appendChild(hint); } });
    window.addEventListener('dragleave', (e) => { if (e.relatedTarget == null && hint) { hint.remove(); hint = null; } });
    window.addEventListener('drop', async (e) => {
      e.preventDefault(); if (hint) { hint.remove(); hint = null; }
      const f = e.dataTransfer.files[0]; if (!f) return;
      const ext = f.name.split('.').pop().toLowerCase();
      const data = await f.arrayBuffer();
      if (['mid', 'midi', 'kar', 'gp', 'gp3', 'gp4', 'gp5', 'gpx', 'musicxml', 'xml', 'mxl'].includes(ext)) importScoreFile(f.name, data);
      else if (ext === 'colin') { try { await loadProject(new TextDecoder().decode(data)); } catch (err) { toast('Projekt konnte nicht geöffnet werden.'); } }
      else toast('Diesen Dateityp kenne ich nicht: .' + ext);
    });
  }

  // ---------- Projekt ----------
  function toB64(u8) { let s = ''; const ch = 0x8000; for (let i = 0; i < u8.length; i += ch) s += String.fromCharCode.apply(null, u8.subarray(i, i + ch)); return btoa(s); }
  function fromB64(b) { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }

  function serialize() {
    const copy = JSON.parse(JSON.stringify(Object.assign({}, st, { rec: null })));
    copy.rec = { bpm: st.rec.bpm, offset: st.rec.offset, wav: st.rec.buffer ? toB64(new Uint8Array(Analysis.encodeWav(st.rec.buffer))) : null };
    copy.tracks = st.tracks.map((t) => ({ name: t.name, bpm: t.bpm, offset: t.offset, vol: t.vol, on: t.on, fx: t.fx, wav: toB64(new Uint8Array(Analysis.encodeWav(t.buffer))) }));
    return JSON.stringify({ app: 'colins-sound-studio', version: 1, song: copy });
  }
  async function saveProject() {
    const json = serialize();
    if (api) { const p = await api.saveProject(st.name, json); if (p) toast('💾 Projekt gespeichert'); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json])); a.download = st.name + '.colin'; a.click(); }
  }
  async function loadProject(json) {
    const next = await parseProject(json);
    Engine.stop(); st = next; cursor = 0;
    if (editTarget !== 'guitar') { editTarget = 'guitar'; $$('#editTarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === 'guitar')); Editor.setMode('guitar'); }
    Editor.syncIds(); Editor.resetHistory(); Editor.setWaveform(st.rec.buffer);
    syncUi(); changed();
    toast('📂 ' + st.name + ' geladen');
  }
  async function parseProject(json) {
    const obj = JSON.parse(json);
    if (!obj || obj.app !== 'colins-sound-studio') throw new Error('Keine Colins-Sound-Studio-Datei');
    const s = obj.song; const base = Engine.defaultState();
    const next = Object.assign(base, s);
    next.mix = Object.assign(base.mix, s.mix); next.extras = Object.assign(Engine.defaultState().extras, s.extras);
    const wav = s.rec && s.rec.wav;
    next.rec = { buffer: null, bpm: (s.rec && s.rec.bpm) || s.bpm, offset: (s.rec && s.rec.offset) || 0 };
    if (wav) {
      const ctx = new OfflineAudioContext(1, 1, 44100);
      next.rec.buffer = await ctx.decodeAudioData(fromB64(wav)); next.rec.buffer._id = bufId++;
    }
    next.choir = (s.choir || []).map((l) => Object.assign({}, l, { id: layerId++ }));
    next.accomp = (s.accomp || []).map((l) => Object.assign({}, l, { id: accompId++ }));
    next.tracks = [];
    for (const t of s.tracks || []) {
      const b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(fromB64(t.wav)); b._id = bufId++;
      next.tracks.push({ id: trackId++, name: t.name, bpm: t.bpm, offset: t.offset, vol: t.vol, on: t.on !== false, fx: t.fx || 'natural', buffer: b });
    }
    return next;
  }
  async function importAudio() {
    let data, name;
    if (api) { const r = await api.openAudio(); if (!r) return; data = r.data; name = r.name; }
    else {
      const f = await new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*'; i.onchange = () => res(i.files[0]); i.click(); });
      if (!f) return; data = await f.arrayBuffer(); name = f.name;
    }
    try {
      const ctx = new OfflineAudioContext(1, 1, 44100);
      let buf = await ctx.decodeAudioData(data);
      if (buf.numberOfChannels > 1) {
        const m = new AudioBuffer({ numberOfChannels: 1, length: buf.length, sampleRate: buf.sampleRate });
        const d = m.getChannelData(0), a = buf.getChannelData(0), b = buf.getChannelData(1);
        for (let i = 0; i < d.length; i++) d[i] = (a[i] + b[i]) / 2;
        buf = m;
      }
      buf._id = bufId++;
      st.name = name.replace(/\.[^.]+$/, ''); $('#songName').value = st.name;
      const bpm = await Analysis.estimateTempo(buf);
      st.bpm = bpm; $('#bpm').value = bpm;
      st.rec = { buffer: buf, bpm, offset: 0 };
      Editor.setWaveform(buf);
      await analyzeRecording();
    } catch (e) { toast('Datei konnte nicht gelesen werden.'); }
  }
  function newSong() {
    if ((st.notes.length || st.rec.buffer) && !confirm('Neuen Song anfangen? Nicht gespeicherte Änderungen gehen verloren.')) return;
    Engine.stop(); const theme = document.body.dataset.theme;
    st = Engine.defaultState(); cursor = 0; Editor.resetHistory(); Editor.setWaveform(null);
    if (editTarget !== 'guitar') { editTarget = 'guitar'; $$('#editTarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === 'guitar')); Editor.setMode('guitar'); }
    document.body.dataset.theme = theme; syncUi(); changed();
  }

  // ---------- Updates ----------
  function setupUpdates() {
    if (!api) return;
    let available = null, ready = null;
    api.onUpdate((s) => {
      if (s.state === 'available') { available = s.version; $('#btnUpdate').classList.add('has-update'); $('#btnUpdate').textContent = '⬇ ' + s.version; if (updateBox()) showUpdate({ state: 'downloading', percent: 0 }); }
      else if (s.state === 'downloading') { $('#btnUpdate').textContent = '⬇ ' + s.percent + '%'; if (updateBox()) showUpdate(s); }
      else if (s.state === 'ready') { ready = s.version; $('#btnUpdate').classList.add('has-update'); $('#btnUpdate').textContent = '🔄'; $('#btnUpdate').title = 'Update installieren: neu starten'; toast('✅ Update ' + s.version + ' ist bereit – klick auf „Neu starten“ (oder es installiert sich beim Schließen)', 6000); if (updateBox()) showUpdate(s); }
      else if (updateBox()) showUpdate(s);
    });
    $('#btnUpdate').onclick = async () => {
      if (ready) return showUpdate({ state: 'ready', version: ready });
      if (available) return showUpdate({ state: 'downloading', percent: 0 });
      showUpdate({ state: 'checking' });
      const r = await api.checkUpdate();
      if (r.state === 'dev') showUpdate({ state: 'dev' });
      if (r.state === 'error') showUpdate(r);
    };
  }
  const updateBox = () => !$('#modal').classList.contains('hidden') && $('#modalBox').dataset.kind === 'update';
  async function showUpdate(s) {
    const info = api ? await api.info() : { version: '?' };
    let body = '';
    if (s.state === 'checking') body = '<p>Suche auf GitHub nach einer neuen Version …</p><div class="progress"><div style="width:30%"></div></div>';
    if (s.state === 'none') body = `<p>Du hast schon die neueste Version (${info.version}). 🤘</p>`;
    if (s.state === 'dev') body = '<p>Updates funktionieren nur in der installierten EXE.</p>';
    if (s.state === 'error') body = `<p>Update-Suche hat nicht geklappt:</p><div class="path">${escapeHtml(s.message || '')}</div>`;
    if (s.state === 'available') body = `<p>Neue Version <b>${s.version}</b> ist da! (Du hast ${info.version})</p><div class="modal-actions"><button class="btn primary" id="updGo">⬇ Jetzt installieren</button></div>`;
    if (s.state === 'downloading') body = `<p>Lade Update … ${s.percent}%</p><div class="progress"><div style="width:${s.percent}%"></div></div>`;
    if (s.state === 'ready') body = `<p>Update ${s.version} ist geladen. Speichere dein Projekt, dann installiert es sich mit einem Klick von selbst und die App startet neu.</p><div class="modal-actions"><button class="btn primary" id="updInstall">🔄 Neu starten &amp; installieren</button></div>`;
    const box = modal(`<h3>Update</h3><p style="margin-top:-6px">Installierte Version: ${info.version}</p>${body}<div class="modal-actions"><button class="btn" id="updClose">Schließen</button></div>`);
    box.dataset.kind = 'update';
    box.querySelector('#updClose').onclick = () => { box.dataset.kind = ''; closeModal(); };
    const go = box.querySelector('#updGo'); if (go) go.onclick = () => { showUpdate({ state: 'downloading', percent: 0 }); api.downloadUpdate(); };
    const ins = box.querySelector('#updInstall'); if (ins) ins.onclick = () => api.installUpdate();
  }

  function showHelp() {
    modal(`<h3>So geht's</h3><ol class="help-list">
      <li><b>Stimmen:</b> Stimmgerät an, jede Saite anspielen bis es grün wird.</li>
      <li><b>Aufnehmen:</b> roten Knopf drücken (oder Taste R), nach dem Einzählen losspielen, nochmal drücken zum Stoppen.</li>
      <li><b>Noten:</b> werden automatisch erkannt. Ziehen = verschieben, rechten Rand ziehen = Länge, Doppelklick = Note setzen/löschen, Pfeiltasten = verschieben, Strg+Z = rückgängig.</li>
      <li><b>MIDI &amp; Guitar Pro:</b> Menü ☰ → importieren, oder die Datei einfach ins Fenster ziehen. Oben „Gitarre | Bass“ schaltet um, welche Spur du bearbeitest. 🎼 Notenblatt zeigt alles als Noten + Tabs und speichert als Guitar Pro oder MIDI.</li>
      <li><b>M-Audio:</b> Interface anschließen – es wird automatisch als Eingang und Ausgang gewählt. Gitarre an Eingang 2? Bei „Eingang“ umstellen. MIDI-Keyboards spielen sofort das Instrument aus dem Editor, Pads spielen Drums. „MIDI aufnehmen“ schreibt deine Tasten direkt als Noten.</li>
      <li><b>Tabs schreiben:</b> unten in die Tab auf eine Saite klicken und die Bundzahl tippen. ← → springt weiter, ↑ ↓ wechselt die Saite, + / − ändert die Länge.</li>
      <li><b>Suchen:</b> 🔍 oben oder Strg+F – findet jede Funktion, jeden Sound und jede Stimme.</li>
      <li><b>Instrumente hinterlegen:</b> die Leiste „IM SONG“ über den Noten: ein Klick schaltet Schlagzeug, Bass, Klavier, Streicher, Chor … an oder aus.</li>
      <li><b>Tabs:</b> unter den Noten. Auf eine Zahl klicken = andere Saite.</li>
      <li><b>Band dazu:</b> links einen Style anklicken – oder bei Drums/Bass selbst bauen. Akkorde oben in der Akkordspur ändern.</li>
      <li><b>Tempo:</b> oben einstellen oder TAP im Takt klicken. Deine Aufnahme wird mitgestreckt.</li>
      <li><b>Fertige Stimmen:</b> Tab „Stimmen“: Chor, Gospel, Engel, Sängerin … mit ▶ anhören und mit ＋ zum Song legen. Sie singen die Akkorde oder deine Melodie.</li>
      <li><b>Eigener Gesang:</b> Tab „Gesang aufnehmen“: Kopfhörer auf, „Stimme aufnehmen“ und zum Song singen. Jede Stimme bekommt ihren eigenen Effekt: Chor, Harmonie, Roboter, Monster, Mickey, Radio …</li>
      <li><b>Sound:</b> Tab „Gitarren-Sound": Preset wählen oder Pedale an/aus treten.</li>
      <li><b>Fertig:</b> 🔥 MP3 SPEICHERN – danach direkt per Mail oder WhatsApp teilen.</li>
      <li><b>Tasten:</b> Leertaste = Play/Pause, R = Aufnahme, Pos1 = Anfang, Entf = Note löschen.</li>
    </ol><div class="modal-actions"><button class="btn primary" id="hClose">Los geht's! 🤘</button></div>`);
    $('#hClose').onclick = closeModal;
  }

  // ---------- UI synchronisieren ----------
  function syncUi() {
    $('#songName').value = st.name; $('#bpm').value = st.bpm; $('#bars').value = Engine.bars(st); $('#meterSel').value = String(Engine.bpb(st)); paintSeq();
    $('#drumPreset').value = st.drums.preset || ''; $('#drumKit').value = st.drums.kit;
    $('#fillEvery').value = st.drums.fillEvery; $('#crashEvery').value = st.drums.crashEvery; $('#swing').value = st.swing;
    $('#bassPattern').value = st.bass.pattern; $('#bassSound').value = st.bass.sound; $('#bassOct').value = st.bass.octave;
    $('#guitarSound').value = st.guitar.sound; $('#fxOnRec').checked = st.guitar.fxOnRec;
    $('#btnMetro').classList.toggle('on', !!st.metronome);
    $$('[data-x]').forEach((i) => (i.checked = !!st.extras[i.dataset.x]));
    buildSeq(); buildPedals(); markPreset(st.guitar.preset); buildVoices(); buildChoir(); buildAccomp(); buildMixer(); renderBassPreview(); buildInstBar();
  }

  // ---------- Start ----------
  function init() {
    // Auswahllisten
    opt($('#drumPreset'), [['', '— eigener —'], ['Eigene Noten', '📄 aus importierter Datei']].concat(Object.keys(Patterns.DRUMS).map((k) => [k, k])));
    opt($('#drumKit'), Object.entries(Sounds.KITS).map(([k, v]) => [k, v.name]));
    opt($('#bassPattern'), [['Eigene Noten', '📄 Eigene Noten / aus Datei']].concat(Object.keys(Patterns.BASS).map((k) => [k, k])));
    opt($('#bassSound'), Object.entries(Sounds.BASS_SOUNDS).map(([k, v]) => [k, v.name]));
    opt($('#guitarSound'), Object.entries(Sounds.GUITAR_SOUNDS).map(([k, v]) => [k, v.name]));
    opt($('#themeSel'), Patterns.THEMES.map((t) => [t.id, '🎨 ' + t.name]));
    const savedTheme = localStorage.getItem('css-theme') || 'fire';
    document.body.dataset.theme = savedTheme; $('#themeSel').value = savedTheme;

    Editor.init($('#editor'), () => editView, {
      onChange: () => changed(),
      onSeek: (b) => { cursor = b; if (Engine.isPlaying()) startPlay(b); else Editor.draw(b); },
      onPreview: preview,
      onChord: chordPicker,
      onTabCursor: (on) => { if (on && !localStorage.getItem('css-tabhint')) { localStorage.setItem('css-tabhint', '1'); toast('✍️ Bundzahl tippen (0–24) · ← → weiter · ↑ ↓ Saite · + / − Länge · Entf löschen · Esc fertig', 7000); } }
    });

    // Transport
    $('#btnPlay').onclick = togglePlay;
    $('#btnStop').onclick = () => { if (recSession) stopRecording(); stopPlay(); };
    $('#btnRewind').onclick = () => { cursor = 0; if (Engine.isPlaying()) startPlay(0); Editor.scrollToBeat(0); };
    const recToggle = () => (recSession ? stopRecording() : startRecording());
    $('#btnRec').onclick = recToggle; $('#btnRecBig').onclick = recToggle;
    $('#btnVoiceRec').onclick = () => (recSession ? stopRecording() : startRecording('voice'));
    $('#btnVoiceLoad').onclick = loadVoiceFile;
    $('#btnLoop').onclick = () => { loop = !loop; $('#btnLoop').classList.toggle('on', loop); };
    $('#bpm').onchange = () => setBpm(+$('#bpm').value);
    $('#meterSel').onchange = () => { st.beatsPerBar = +$('#meterSel').value; if (st.beatsPerBar === 3 && st.drums.preset !== 'Eigene Noten') { st.drums.preset = 'Walzer'; st.drums.pattern = Patterns.patternFromPreset('Walzer'); if (st.bass.pattern !== 'Aus' && st.bass.pattern !== 'Eigene Noten') st.bass.pattern = 'Walzer'; } syncUi(); paintSeq(); changed(); toast(st.beatsPerBar === 3 ? '🎻 3/4 Walzer-Takt' : '🎸 4/4 Takt'); };
    $('#bpmUp').onclick = () => setBpm(st.bpm + 1); $('#bpmDown').onclick = () => setBpm(st.bpm - 1);
    $('#btnTap').onclick = tap;
    $('#btnMetro').onclick = () => { st.metronome = !st.metronome; $('#btnMetro').classList.toggle('on', st.metronome); changed(); };
    $('#songName').oninput = () => (st.name = $('#songName').value);
    $('#themeSel').onchange = () => { document.body.dataset.theme = $('#themeSel').value; localStorage.setItem('css-theme', $('#themeSel').value); Editor.draw(); };
    $('#btnExport').onclick = () => exportSong('mp3');

    // Menü
    $('#btnMenu').onclick = () => $('.menu').classList.toggle('open');
    $('#menuList').onclick = async (e) => {
      const a = e.target.closest('button') && e.target.closest('button').dataset.act; if (!a) return;
      $('.menu').classList.remove('open');
      if (a === 'new') newSong();
      if (a === 'save') saveProject();
      if (a === 'wav') exportSong('wav');
      if (a === 'import') importAudio();
      if (a === 'help') showHelp();
      if (a === 'lib') openLibrary();
      if (a === 'mine') openLibrary(null, 'mine');
      if (a === 'score') importScore();
      if (a === 'sheet') showSheet();
      if (a === 'gp') exportGp();
      if (a === 'midi') exportMidi();
      if (a === 'open') {
        try {
          let json;
          if (api) json = await api.openProject();
          else json = await new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.colin'; i.onchange = async () => res(i.files[0] ? await i.files[0].text() : null); i.click(); });
          if (json) await loadProject(json);
        } catch (err) { toast('Projekt konnte nicht geöffnet werden: ' + err.message, 5000); }
      }
    };

    // Aufnahme-Panel
    $('#btnAnalyze').onclick = analyzeRecording;
    $('#btnTempo').onclick = detectTempo;
    $('#btnTuner').onclick = () => (tuner ? stopTuner() : startTuner());
    navigator.mediaDevices && navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', listMics);
    listMics();
    $('#micSel').onchange = () => { localStorage.setItem('css-mic', $('#micSel').value); localStorage.setItem('css-mic-chosen', '1'); updateInputHint(); };
    $('#outSel').onchange = () => {
      localStorage.setItem('css-out', $('#outSel').value); localStorage.setItem('css-out-chosen', '1');
      Engine.sinkId = $('#outSel').value;
      if (previewCtx) { try { previewCtx.close(); } catch (e) {} previewCtx = null; liveFx = null; }
      if (Engine.isPlaying()) startPlay(Engine.position());
    };
    $('#inChan').value = localStorage.getItem('css-inchan') || 'mix';
    $('#inChan').onchange = () => localStorage.setItem('css-inchan', $('#inChan').value);
    $('#latency').value = localStorage.getItem('css-latency') || 0; $('#latVal').textContent = $('#latency').value + ' ms';
    $('#latency').oninput = () => { $('#latVal').textContent = $('#latency').value + ' ms'; localStorage.setItem('css-latency', $('#latency').value); };
    $('#btnMidiRec').onclick = () => (recSession ? stopRecording() : startRecording('midi'));
    setupMidi();
    // Stimmgerät
    $('#tunerRef').innerHTML = Array.from({ length: 21 }, (_, i) => 430 + i).map((f) => `<option value="${f}">${f} Hz</option>`).join('');
    $('#tunerRef').value = localStorage.getItem('css-ref') || '440';
    $('#tunerRef').onchange = () => localStorage.setItem('css-ref', $('#tunerRef').value);
    $('#tunerMode').value = localStorage.getItem('css-tmode') || 'guitar';
    $('#tunerMode').onchange = () => { localStorage.setItem('css-tmode', $('#tunerMode').value); paintTunerStrings(-1); };
    // Suche
    $('#btnSearch').onclick = openSearch;
    const spkOn = localStorage.getItem('css-speaker') !== '0';
    document.body.classList.toggle('speaker', spkOn); $('#btnSpeaker').classList.toggle('on', spkOn);
    $('#btnSpeaker').onclick = () => { const on = !document.body.classList.contains('speaker'); document.body.classList.toggle('speaker', on); $('#btnSpeaker').classList.toggle('on', on); localStorage.setItem('css-speaker', on ? '1' : '0'); Editor.draw(cursor); };
    $('#btnLib').onclick = () => openLibrary();
    $('#btnLesson').onclick = () => { if (!st.notes.length) { toast('Erst ein Lied laden oder Noten aufnehmen.'); openLibrary(); return; } openLesson(); };
    $('#search').onclick = (e) => { if (e.target.id === 'search') closeSearch(); const it = e.target.closest('.search-item'); if (it) runSearch(+it.dataset.i); };
    $('#searchInput').oninput = () => { searchSel = 0; renderSearch(); };
    $('#searchInput').onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); searchSel = Math.min(searchRes.length - 1, searchSel + 1); renderSearch(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); searchSel = Math.max(0, searchSel - 1); renderSearch(); }
      else if (e.key === 'Enter') { e.preventDefault(); runSearch(searchSel); }
      else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    };
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && (e.key === 'f' || e.key === 'F' || e.key === 'k' || e.key === 'K')) { e.preventDefault(); openSearch(); }
    }, true);

    // Editor-Werkzeuge
    $('#gridSel').onchange = () => Editor.setGrid(+$('#gridSel').value);
    $('#btnQuant').onclick = () => Editor.quantize();
    $('#btnTrUp').onclick = () => Editor.transpose(1); $('#btnTrDown').onclick = () => Editor.transpose(-1);
    $('#btnDel').onclick = () => Editor.deleteSelected();
    $('#btnUndo').onclick = () => Editor.undo(); $('#btnRedo').onclick = () => Editor.redo();
    $('#btnZoomIn').onclick = () => Editor.zoom(1.25); $('#btnZoomOut').onclick = () => Editor.zoom(0.8);
    $('#bars').onchange = () => { st.minBars = Math.max(1, Math.min(400, +$('#bars').value || 8)); changed(); };

    // Tabs
    $$('.tabs button').forEach((b) => (b.onclick = () => {
      $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
      $$('.tab-body').forEach((t) => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab));
    }));

    // Drums
    $('#drumPreset').onchange = () => {
      const v = $('#drumPreset').value; if (!v) return;
      if (v === 'Eigene Noten') { if (!st.drumHits.length) { toast('Es gibt noch keine importierten Drums.'); $('#drumPreset').value = st.drums.preset || ''; return; } st.drums.preset = v; }
      else { st.drums.preset = v; st.drums.pattern = Patterns.patternFromPreset(v); }
      paintSeq(); changed();
    };
    $('#drumKit').onchange = () => { st.drums.kit = $('#drumKit').value; changed(); };
    $('#fillEvery').onchange = () => { st.drums.fillEvery = +$('#fillEvery').value; changed(); };
    $('#crashEvery').onchange = () => { st.drums.crashEvery = +$('#crashEvery').value; changed(); };
    $('#swing').onchange = () => { st.swing = +$('#swing').value; changed(); };
    // Bass
    $('#bassPattern').onchange = () => { st.bass.pattern = $('#bassPattern').value; if (st.bass.pattern !== 'Eigene Noten' && editTarget === 'bass') setEditTarget('guitar'); if (!st.chords.some(Boolean) && st.bass.pattern !== 'Aus') { st.chords = [{ root: 4, suffix: '5' }]; toast('Kein Akkord da – Bass spielt erstmal E. Ändern in der Akkordspur.'); } changed(); };
    $('#bassSound').onchange = () => { st.bass.sound = $('#bassSound').value; changed(); };
    $('#bassOct').onchange = () => { st.bass.octave = +$('#bassOct').value; changed(); };
    // Gitarre
    $('#guitarSound').onchange = () => { st.guitar.sound = $('#guitarSound').value; changed(); };
    $('#fxOnRec').onchange = () => { st.guitar.fxOnRec = $('#fxOnRec').checked; changed(); };
    buildAmpPresets();
    // Extras
    $$('[data-x]').forEach((i) => (i.onchange = () => { st.extras[i.dataset.x] = i.checked; changed(); }));

    $$('#editTarget button').forEach((b) => (b.onclick = () => setEditTarget(b.dataset.t)));
    $('#btnSheet').onclick = showSheet;
    setupDrop();
    buildStyles();
    syncUi();
    setupUpdates();

    // Tastatur
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.key === 'r' || e.key === 'R') { if (!e.ctrlKey) recToggle(); }
      if (e.key === 'Home') { cursor = 0; if (Engine.isPlaying()) startPlay(0); Editor.scrollToBeat(0); }
      if (e.key === 'Escape') { closeModal(); $('#chordPop').classList.add('hidden'); }
    });

    if (api) api.info().then((i) => { document.title = 'Colins Sound Studio ' + i.version; });
    if (!localStorage.getItem('css-seen-help')) { localStorage.setItem('css-seen-help', '1'); showHelp(); }
    requestAnimationFrame(tick);
  }

  window.addEventListener('DOMContentLoaded', init);
  window.__css = { get state() { return st; }, openLibrary, openLesson, loadBookSong: (id, k) => loadBookSong(Songbook.SONGS.find((x) => x.id === id), k), songState, loadProject, serialize, importScoreFile, showSheet, setEditTarget, midi: (d) => onMidiMessage({ data: d, timeStamp: performance.now() }), exportSong, Engine, analyzeRecording, setState: (s) => { st = s; syncUi(); changed(); } };
})();
