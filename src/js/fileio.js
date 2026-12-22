// Import/Export: MIDI und Guitar Pro (über alphaTab)
(function () {
  const F = {};

  // ---------- General-MIDI-Drums -> unsere Instrumente ----------
  F.gmDrum = function (n) {
    if (n === 35 || n === 36) return 'kick';
    if (n === 38 || n === 40 || n === 37) return 'snare';
    if (n === 39) return 'clap';
    if (n === 42 || n === 44) return 'hihat';
    if (n === 46) return 'openhat';
    if (n === 49 || n === 52 || n === 55 || n === 57) return 'crash';
    if (n === 51 || n === 53 || n === 59) return 'ride';
    if (n === 48 || n === 50 || n === 47) return 'tom1';
    if (n === 41 || n === 43 || n === 45) return 'tom2';
    return null;
  };
  const DRUM_GM = { kick: 36, snare: 38, clap: 39, hihat: 42, openhat: 46, crash: 49, ride: 51, tom1: 48, tom2: 43, sticks: 37 };

  // ---------- MIDI lesen ----------
  F.parseMidi = function (buf) {
    const d = new DataView(buf); let p = 0;
    const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
    const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
    if (str(4) !== 'MThd') throw new Error('Keine MIDI-Datei');
    const hl = u32(); const fmt = u16(); const ntr = u16(); const div = u16(); p += hl - 6;
    if (div & 0x8000) throw new Error('SMPTE-Zeitbasis wird nicht unterstützt');
    const ppq = div;
    let bpm = null;
    const raw = [];
    for (let t = 0; t < ntr && p < d.byteLength - 8; t++) {
      const id = str(4); const len = u32(); const end = p + len;
      if (id !== 'MTrk') { p = end; continue; }
      let tick = 0, status = 0, name = '';
      const open = {}; const notes = []; const programs = {};
      const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
      while (p < end) {
        tick += vlq();
        let b = d.getUint8(p);
        if (b & 0x80) { status = b; p++; }
        if (status === 0xff) {
          const type = d.getUint8(p++); const l = vlq();
          if (type === 0x51 && bpm == null) bpm = 60000000 / ((d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2));
          if (type === 0x03 && !name) { for (let i = 0; i < l; i++) name += String.fromCharCode(d.getUint8(p + i)); }
          p += l; if (type === 0x2f) break; continue;
        }
        if (status === 0xf0 || status === 0xf7) { const l = vlq(); p += l; continue; }
        const ch = status & 0x0f, ev = status & 0xf0;
        if (ev === 0x90 || ev === 0x80) {
          const note = d.getUint8(p++), vel = d.getUint8(p++);
          const key = ch * 128 + note;
          if (ev === 0x90 && vel > 0) { (open[key] = open[key] || []).push({ tick, vel }); }
          else if (open[key] && open[key].length) {
            const o = open[key].shift();
            notes.push({ ch, midi: note, start: o.tick / ppq, dur: Math.max(1 / 32, (tick - o.tick) / ppq), vel: o.vel / 127 });
          }
        } else if (ev === 0xc0) { programs[ch] = d.getUint8(p++); }
        else if (ev === 0xd0) p += 1;
        else p += 2;
      }
      p = end;
      raw.push({ name, notes, programs });
    }
    // nach Spur + Kanal aufteilen
    const tracks = [];
    raw.forEach((r, i) => {
      const chans = [...new Set(r.notes.map((n) => n.ch))];
      chans.forEach((ch) => {
        const notes = r.notes.filter((n) => n.ch === ch).map(({ midi, start, dur, vel }) => ({ midi, start, dur, vel }));
        const prog = r.programs[ch];
        const isDrum = ch === 9;
        let name = r.name || (isDrum ? 'Schlagzeug' : 'Spur ' + (tracks.length + 1));
        if (chans.length > 1 && !isDrum) name += ' (Kanal ' + (ch + 1) + ')';
        tracks.push({ name, isDrum, program: prog, notes, strings: null });
      });
    });
    return { bpm: bpm ? Math.round(bpm) : null, tracks, format: 'MIDI' };
  };

  // ---------- Guitar Pro / MusicXML lesen (alphaTab) ----------
  F.parseScore = function (buf) {
    const A = window.alphaTab;
    const settings = new A.Settings();
    const score = A.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf), settings);
    const tracks = [];
    score.tracks.forEach((t) => {
      t.staves.forEach((staff, si) => {
        const isDrum = t.isPercussion || staff.isPercussion;
        const tuning = staff.tuning || [];
        const arts = t.percussionArticulations || [];
        const notes = [];
        const last = {};
        staff.bars.forEach((bar) => bar.voices.forEach((voice) => voice.beats.forEach((beat) => {
          if (beat.isRest) return;
          const start = beat.absolutePlaybackStart / 960;
          const dur = Math.max(1 / 32, beat.playbackDuration / 960);
          beat.notes.forEach((n) => {
            let midi;
            if (isDrum) {
              const a = arts.length ? arts[n.percussionArticulation] : null;
              midi = a ? a.outputMidiNumber : n.percussionArticulation;
              if (!(midi > 0)) return;
              notes.push({ midi, start, dur, vel: 0.85 });
              return;
            }
            midi = n.realValue;
            if (!(midi > 0)) return;
            const key = midi + ':' + n.string;
            if (n.isTieDestination && last[key]) { last[key].dur = start + dur - last[key].start; return; }
            const note = { midi, start, dur, vel: Math.min(1, 0.45 + (n.dynamics != null ? n.dynamics : 5) * 0.08) };
            // Saite übernehmen (unser Index 0 = tiefe E-Saite)
            if (tuning.length === 6 && n.fret >= 0 && n.string >= 1) note.string = n.string - 1;
            notes.push(note); last[key] = note;
          });
        })));
        let name = t.name || 'Spur ' + (tracks.length + 1);
        if (t.staves.length > 1) name += ' ' + (si + 1);
        tracks.push({ name, isDrum, program: t.playbackInfo ? t.playbackInfo.program : null, notes, strings: tuning.length || null });
      });
    });
    return { bpm: Math.round(score.tempo || 120), tracks, format: 'Guitar Pro', title: score.title || '' };
  };

  F.parse = function (buf, fileName) {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (ext === 'mid' || ext === 'midi' || ext === 'kar') return F.parseMidi(buf);
    return F.parseScore(buf);
  };

  // Spuren erraten: welche ist Gitarre, Bass, Drums?
  F.guess = function (song) {
    const avg = (t) => t.notes.reduce((a, n) => a + n.midi, 0) / Math.max(1, t.notes.length);
    const res = { guitar: -1, bass: -1, drums: -1 };
    song.tracks.forEach((t, i) => {
      if (!t.notes.length) return;
      const nm = t.name.toLowerCase();
      if (t.isDrum) { if (res.drums < 0) res.drums = i; return; }
      const isBass = /bass/.test(nm) || (t.program >= 32 && t.program <= 39) || t.strings === 4 || t.strings === 5 || avg(t) < 43;
      if (isBass) { if (res.bass < 0) res.bass = i; return; }
    });
    let best = -1, bestScore = -1;
    song.tracks.forEach((t, i) => {
      if (i === res.drums || i === res.bass || !t.notes.length || t.isDrum) return;
      const nm = t.name.toLowerCase();
      const score = t.notes.length + (/guit|gitar|git/.test(nm) ? 10000 : 0) + (t.program >= 24 && t.program <= 31 ? 5000 : 0);
      if (score > bestScore) { bestScore = score; best = i; }
    });
    res.guitar = best;
    return res;
  };

  // ---------- MIDI schreiben ----------
  function vlq(v) { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; }
  function trackChunk(events) {
    events.sort((a, b) => a.t - b.t || a.o - b.o);
    const bytes = []; let last = 0;
    events.forEach((e) => { bytes.push(...vlq(Math.max(0, e.t - last)), ...e.d); last = e.t; });
    bytes.push(0, 0xff, 0x2f, 0);
    const len = bytes.length;
    return [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...bytes];
  }
  function nameEv(name) { const s = unescape(encodeURIComponent(name)); return { t: 0, o: 0, d: [0xff, 0x03, ...vlq(s.length), ...Array.from(s, (c) => c.charCodeAt(0))] }; }
  function noteEvs(list, ch, ppq) {
    const ev = [];
    list.forEach((n) => {
      const s = Math.round(n.start * ppq), e = Math.max(s + 1, Math.round((n.start + n.dur) * ppq));
      const v = Math.max(1, Math.min(127, Math.round((n.vel || 0.8) * 127)));
      ev.push({ t: s, o: 2, d: [0x90 | ch, n.midi, v] }, { t: e, o: 1, d: [0x80 | ch, n.midi, 0] });
    });
    return ev;
  }
  F.writeMidi = function (st) {
    const ppq = 480;
    const tempo = Math.round(60000000 / st.bpm);
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 4, (ppq >> 8) & 255, ppq & 255];
    const t0 = trackChunk([nameEv(st.name || 'Colins Sound Studio'), { t: 0, o: 0, d: [0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255] }, { t: 0, o: 0, d: [0xff, 0x58, 4, Engine.bpb(st), 2, 24, 8] }]);
    const gProg = ['electric', 'muted'].includes(st.guitar.sound) ? 29 : st.guitar.sound === 'acoustic' ? 25 : st.guitar.sound === 'piano' ? 0 : st.guitar.sound === 'organ' ? 18 : st.guitar.sound === 'strings' ? 48 : 30;
    const t1 = trackChunk([nameEv('Gitarre'), { t: 0, o: 0, d: [0xc0, gProg] }].concat(noteEvs(st.notes, 0, ppq)));
    const t2 = trackChunk([nameEv('Bass'), { t: 0, o: 0, d: [0xc1, 33] }].concat(noteEvs(Engine.bassEvents(st), 1, ppq)));
    const drums = Engine.drumEvents(st).map((h) => ({ midi: DRUM_GM[h.id] || 42, start: h.beat, dur: 0.1, vel: h.vel }));
    const t3 = trackChunk([nameEv('Schlagzeug')].concat(noteEvs(drums, 9, ppq)));
    return new Uint8Array([...head, ...t0, ...t1, ...t2, ...t3]);
  };

  // ---------- alphaTex (für Notenblatt und Guitar-Pro-Export) ----------
  const DUR = [[16, '1', false], [12, '2', true], [8, '2', false], [6, '4', true], [4, '4', false], [3, '8', true], [2, '8', false], [1, '16', false]];
  function split(len) { const out = []; while (len > 0) { const d = DUR.find((x) => x[0] <= len); out.push(d); len -= d[0]; } return out; }

  // notes -> alphaTex-Takte; tuning = offene Saiten tief->hoch
  function texTrack(notes, bars, tuning, bpb) {
    const BL = (bpb || 4) * 4;
    const ns = tuning.length;
    const q = notes.map((n) => {
      const s = Math.max(0, Math.round(n.start * 4));
      const e = Math.max(s + 1, Math.round((n.start + n.dur) * 4));
      // Saite/Bund
      let pos = null;
      if (n.tab && ns === 6) pos = { string: n.tab.string, fret: n.tab.fret };
      if (!pos) {
        for (let i = 0; i < ns; i++) { const f = n.midi - tuning[i]; if (f >= 0 && f <= 24 && (!pos || f < pos.fret)) pos = { string: i, fret: f }; }
      }
      if (!pos) return null;
      return { s, e, string: pos.string, fret: pos.fret };
    }).filter(Boolean).sort((a, b) => a.s - b.s);
    const out = [];
    let carry = null; // überhängende Noten in den nächsten Takt
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * BL, b1 = b0 + BL;
      const evs = [];
      if (carry) { evs.push({ s: b0, e: Math.min(b1, carry.e), notes: carry.notes, tie: true }); carry = carry.e > b1 ? { e: carry.e, notes: carry.notes } : null; }
      const inBar = q.filter((n) => n.s >= b0 && n.s < b1);
      const groups = {};
      inBar.forEach((n) => { (groups[n.s] = groups[n.s] || []).push(n); });
      Object.keys(groups).map(Number).sort((a, b) => a - b).forEach((s) => {
        const g = groups[s];
        // gleiche Saite nur einmal
        const seen = new Set(); const notesAt = g.filter((n) => !seen.has(n.string) && seen.add(n.string));
        const e = Math.min(...notesAt.map((n) => n.e));
        evs.push({ s, e, notes: notesAt });
      });
      evs.sort((a, b) => a.s - b.s);
      // Überlappungen kürzen (einstimmige Darstellung)
      for (let i = 0; i < evs.length; i++) {
        const nx = evs[i + 1];
        if (nx && evs[i].e > nx.s) evs[i].e = nx.s;
        if (evs[i].e > b1) { if (!nx) carry = { e: evs[i].e, notes: evs[i].notes }; evs[i].e = b1; }
      }
      const parts = []; let cur = b0;
      const rest = (len) => split(len).forEach(([, d, dot]) => parts.push(`r.${d}` + (dot ? '{d}' : '')));
      evs.forEach((ev) => {
        if (ev.e <= ev.s) return;
        if (ev.s > cur) rest(ev.s - cur);
        split(ev.e - ev.s).forEach(([, d, dot], k) => {
          const tie = ev.tie || k > 0;
          const nn = ev.notes.map((n) => (tie ? '-' : n.fret) + '.' + (ns - n.string));
          parts.push((nn.length > 1 ? '(' + nn.join(' ') + ')' : nn[0]) + '.' + d + (dot ? '{d}' : ''));
        });
        cur = ev.e;
      });
      if (cur < b1) rest(b1 - cur);
      out.push((bar === 0 && BL !== 16 ? '\\ts ' + BL / 4 + ' 4 ' : '') + parts.join(' '));
    }
    return out.join(' | ');
  }
  const NOTE_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const texTuning = (tuning) => tuning.slice().reverse().map((m) => NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1)).join(' ');

  F.buildTex = function (st) {
    const bars = Engine.bars(st);
    const esc = (s) => String(s || '').replace(/["\\]/g, '');
    let tex = `\\title "${esc(st.name)}" \\subtitle "Colins Sound Studio" \\tempo ${st.bpm} .`;
    tex += ` \\track "Gitarre" \\staff {score tabs} \\tuning ${texTuning(Analysis.TUNING)} . ` + texTrack(st.notes, bars, Analysis.TUNING, Engine.bpb(st));
    const bass = Engine.bassEvents(st);
    if (bass.length) tex += ` \\track "Bass" \\staff {score tabs} \\tuning ${texTuning(Analysis.BASS_TUNING)} . \\clef F4 ` + texTrack(bass, bars, Analysis.BASS_TUNING, Engine.bpb(st));
    return tex;
  };

  F.scoreFromSong = function (st) {
    const A = window.alphaTab;
    const settings = new A.Settings();
    const imp = new A.importer.AlphaTexImporter();
    imp.initFromString(F.buildTex(st), settings);
    return { score: imp.readScore(), settings };
  };
  F.writeGp = function (st) {
    const { score, settings } = F.scoreFromSong(st);
    return new window.alphaTab.exporter.Gp7Exporter().export(score, settings);
  };

  window.FileIO = F;
})();
