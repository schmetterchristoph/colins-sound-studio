// Noten-Editor: Pianorolle mit Drag & Drop, Akkordspur und Tabulatur
(function () {
  const Ed = {};
  let LOW = 40, HIGH = 81;             // E2 .. A5 (Gitarre)
  let TUN = null, SNAMES = null;       // Stimmung der Tab-Ansicht
  const tun = () => TUN || Analysis.TUNING;
  const snames = () => SNAMES || Analysis.STRING_NAMES;
  Ed.setMode = function (mode) {
    if (mode === 'bass') { LOW = 26; HIGH = 62; TUN = Analysis.BASS_TUNING; SNAMES = Analysis.BASS_STRING_NAMES; }
    else { LOW = 40; HIGH = 81; TUN = null; SNAMES = null; }
    selected.clear(); undo.length = 0; redo.length = 0; Ed.resize();
  };
  const RULER = 22, CHORDS = 24, KEYS = 56, TAB_H = 120;
  let wrap, spacer, cv, g, getSt, cb = {};
  let zoom = 64, grid = 0.25, snap = true;
  let selected = new Set();
  let drag = null, hoverNote = null, playhead = 0, waveform = null;
  let tabCur = null;            // Schreib-Cursor in der Tabulatur {beat, string}
  let typed = '', typedAt = 0;
  Ed.tabCursorActive = () => !!tabCur;
  const undo = [], redo = [];
  let nextId = 1;

  Ed.newId = () => nextId++;
  Ed.setGrid = (gv) => { grid = gv; snap = gv > 0; };
  Ed.zoom = (f) => { zoom = Math.max(16, Math.min(240, zoom * f)); Ed.resize(); };
  Ed.selected = () => selected;

  Ed.init = function (container, getState, callbacks) {
    wrap = container; getSt = getState; cb = callbacks || {};
    spacer = document.createElement('div'); spacer.className = 'ed-spacer';
    cv = document.createElement('canvas'); cv.className = 'ed-canvas';
    wrap.appendChild(cv); wrap.appendChild(spacer);
    g = cv.getContext('2d');
    wrap.addEventListener('scroll', () => Ed.draw());
    new ResizeObserver(() => Ed.resize()).observe(wrap);
    cv.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    cv.addEventListener('dblclick', onDbl);
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const n = hit(e).note; if (n) { pushUndo(); removeNotes([n]); } });
    cv.addEventListener('wheel', (e) => {
      if (e.ctrlKey) { e.preventDefault(); Ed.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }
    }, { passive: false });
    window.addEventListener('keydown', onKey);
    Ed.resize();
  };

  function layout() {
    const h = wrap.clientHeight - 14;
    const rows = HIGH - LOW + 1;
    const rollH = Math.max(rows * 5, h - RULER - CHORDS - TAB_H);
    return { rowH: rollH / rows, rollTop: RULER + CHORDS, rollH, tabTop: RULER + CHORDS + rollH, h: RULER + CHORDS + rollH + TAB_H };
  }

  Ed.resize = function () {
    if (!wrap) return;
    const st = getSt();
    const beats = Engine.totalBeats(st) + 8;
    const L = layout();
    spacer.style.width = (KEYS + beats * zoom) + 'px';
    spacer.style.height = '1px';
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    cv.width = w * dpr; cv.height = L.h * dpr;
    cv.style.width = w + 'px'; cv.style.height = L.h + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    Ed.draw();
  };

  Ed.setWaveform = function (buffer) {
    if (!buffer) { waveform = null; return; }
    const d = buffer.getChannelData(0);
    const per = Math.floor(buffer.sampleRate / 200); // 5ms
    const n = Math.floor(d.length / per);
    const peaks = new Float32Array(n);
    let mx = 0;
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < per; j += 4) m = Math.max(m, Math.abs(d[i * per + j])); peaks[i] = m; mx = Math.max(mx, m); }
    if (mx > 0) for (let i = 0; i < n; i++) peaks[i] /= mx;
    waveform = { peaks, secPer: per / buffer.sampleRate };
  };

  const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();
  const bx = (beat) => KEYS + beat * zoom - wrap.scrollLeft;
  const xb = (x) => (x - KEYS + wrap.scrollLeft) / zoom;

  Ed.draw = function (ph) {
    if (!g) return;
    if (ph != null) playhead = ph;
    const st = getSt();
    const L = layout();
    const W = wrap.clientWidth;
    const total = Engine.totalBeats(st);
    const C = { bg: css('--ed-bg'), line: css('--ed-line'), bar: css('--ed-bar'), accent: css('--accent'), accent2: css('--accent2'), text: css('--text'), dim: css('--text-dim'), note: css('--note'), noteSel: css('--note-sel'), panel: css('--panel') };
    g.clearRect(0, 0, W, L.h);
    g.fillStyle = C.bg; g.globalAlpha = document.body.classList.contains('speaker') ? 0.42 : 1; g.fillRect(0, 0, W, L.h); g.globalAlpha = 1;

    const b0 = Math.max(0, Math.floor(xb(KEYS))), b1 = Math.ceil(xb(W)) + 1;

    // Reihen
    for (let m = LOW; m <= HIGH; m++) {
      const y = L.rollTop + (HIGH - m) * L.rowH;
      const black = [1, 3, 6, 8, 10].includes(m % 12);
      if (black) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(KEYS, y, W, L.rowH); }
      if (m % 12 === 4 || m % 12 === 11) { g.fillStyle = C.line; g.fillRect(KEYS, y + L.rowH - 0.5, W, 0.5); }
    }
    // Wellenform der Aufnahme
    if (waveform && st.rec.buffer) {
      g.fillStyle = 'rgba(255,255,255,0.07)';
      const mid = L.rollTop + L.rollH / 2;
      const secPerBeat = 60 / st.rec.bpm;
      for (let x = KEYS; x < W; x += 2) {
        const beat = xb(x) - st.rec.offset;
        if (beat < 0) continue;
        const i = Math.floor((beat * secPerBeat) / waveform.secPer);
        if (i >= waveform.peaks.length) break;
        const a = waveform.peaks[i] * L.rollH * 0.45;
        g.fillRect(x, mid - a, 2, a * 2);
      }
    }
    // Raster
    const bpb = Engine.bpb(st);
    for (let b = b0; b <= b1; b++) {
      for (let s = 0; s < 4; s++) {
        const bt = b + s / 4; const x = bx(bt);
        if (x < KEYS) continue;
        g.fillStyle = s === 0 ? (b % bpb === 0 ? C.bar : C.line) : 'rgba(255,255,255,0.03)';
        g.fillRect(x, RULER, b % bpb === 0 && s === 0 ? 1.5 : 1, L.h - RULER);
      }
    }
    // Songende
    const xe = bx(total);
    if (xe < W) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(Math.max(KEYS, xe), RULER, W, L.h); }

    // Lineal
    g.fillStyle = C.panel; g.fillRect(0, 0, W, RULER);
    g.font = '600 12px Oswald, sans-serif'; g.textBaseline = 'middle';
    for (let b = Math.floor(b0 / bpb) * bpb; b <= b1; b += bpb) {
      const x = bx(b); if (x < KEYS - 2) continue;
      g.fillStyle = C.dim; g.fillText(String(b / bpb + 1), x + 4, RULER / 2);
    }
    // Akkordspur
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(KEYS, RULER, W, CHORDS);
    const bars = Engine.bars(st);
    for (let bar = Math.floor(b0 / bpb); bar < Math.min(bars, b1 / bpb + 1); bar++) {
      const x = bx(bar * bpb); if (x + zoom * bpb < KEYS) continue;
      const c = st.chords[bar];
      const label = c ? Analysis.chordName(c) : (Engine.chordFor(st, bar) ? '·' : '+');
      g.fillStyle = c ? C.accent2 : C.dim;
      g.font = c ? 'bold 15px Oswald, sans-serif' : '13px Oswald, sans-serif';
      g.fillText(label, Math.max(KEYS + 4, x + 6), RULER + CHORDS / 2);
    }

    // Noten
    st.notes.forEach((n) => {
      const x = bx(n.start), w = Math.max(3, n.dur * zoom - 1);
      if (x + w < KEYS || x > W) return;
      const y = L.rollTop + (HIGH - n.midi) * L.rowH;
      const sel = selected.has(n.id);
      g.fillStyle = sel ? C.noteSel : C.note;
      g.shadowColor = sel ? C.noteSel : C.note; g.shadowBlur = sel ? 12 : 6;
      roundRect(x, y + 0.5, w, Math.max(3, L.rowH - 1), 3); g.fill();
      g.shadowBlur = 0;
      if (L.rowH >= 9 && w > 22) {
        g.fillStyle = 'rgba(0,0,0,0.75)'; g.font = `bold ${Math.min(11, L.rowH - 1)}px Oswald, sans-serif`;
        g.fillText(Analysis.noteName(n.midi), x + 3, y + L.rowH / 2 + 0.5);
      }
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + w - 3, y + 2, 2, Math.max(1, L.rowH - 4));
    });

    // Marquee
    if (drag && drag.mode === 'marquee') {
      g.strokeStyle = C.accent; g.setLineDash([4, 3]);
      g.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); g.setLineDash([]);
    }

    // Tabulatur
    const NS = tun().length, tt = L.tabTop + 14, sp = (TAB_H - 30) / (NS - 1);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, L.tabTop, W, TAB_H);
    g.fillStyle = C.accent; g.fillRect(0, L.tabTop, W, 2);
    for (let s = 0; s < NS; s++) {
      const y = tt + (NS - 1 - s) * sp;
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(KEYS, y, W, 1);
    }
    Analysis.assignTabs(st.notes, tun());
    g.font = 'bold 13px Oswald, sans-serif'; g.textAlign = 'center';
    st.notes.forEach((n) => {
      if (!n.tab) return;
      const x = bx(n.start) + 6; if (x < KEYS || x > W) return;
      const y = tt + (NS - 1 - n.tab.string) * sp;
      const t = String(n.tab.fret);
      const tw = g.measureText(t).width + 6;
      g.fillStyle = C.bg; g.fillRect(x - tw / 2, y - 8, tw, 16);
      g.fillStyle = selected.has(n.id) ? C.noteSel : C.text; g.fillText(t, x, y + 1);
    });
    g.textAlign = 'left';

    // Tastatur links
    g.fillStyle = C.panel; g.fillRect(0, RULER, KEYS, L.h);
    for (let m = LOW; m <= HIGH; m++) {
      const y = L.rollTop + (HIGH - m) * L.rowH;
      const black = [1, 3, 6, 8, 10].includes(m % 12);
      g.fillStyle = black ? '#151515' : '#d9d4c7';
      g.fillRect(KEYS - 18, y, 18, L.rowH - 0.5);
      if (m % 12 === 4 || m % 12 === 9 || m % 12 === 0) {
        g.fillStyle = C.dim; g.font = '10px Oswald, sans-serif';
        g.fillText(Analysis.noteName(m), 4, y + L.rowH / 2);
      }
    }
    g.fillStyle = C.dim; g.font = 'bold 11px Oswald, sans-serif';
    g.fillText('AKKORD', 4, RULER + CHORDS / 2);
    g.fillText('TAB', 4, L.tabTop + 12);
    for (let s = 0; s < NS; s++) { g.fillStyle = C.text; g.fillText(snames()[s], KEYS - 14, tt + (NS - 1 - s) * sp); }

    // Schreib-Cursor in der Tabulatur
    if (tabCur) {
      const x = bx(tabCur.beat) + 6, y = tt + (NS - 1 - tabCur.string) * sp;
      if (x >= KEYS - 4 && x <= W) {
        g.strokeStyle = C.accent2; g.lineWidth = 2; g.shadowColor = C.accent2; g.shadowBlur = 8;
        g.strokeRect(x - 10, y - 10, 20, 20); g.shadowBlur = 0; g.lineWidth = 1;
        g.fillStyle = C.accent2; g.font = 'bold 10px Oswald, sans-serif';
        g.fillText('Bund tippen', x + 13, y - 6);
      }
    }

    // Abspielkopf
    const px = bx(playhead);
    if (px >= KEYS && px <= W) {
      g.fillStyle = C.accent; g.shadowColor = C.accent; g.shadowBlur = 10;
      g.fillRect(px - 1, 0, 2, L.h); g.shadowBlur = 0;
      g.beginPath(); g.moveTo(px - 7, 0); g.lineTo(px + 7, 0); g.lineTo(px, 10); g.fill();
    }
  };

  function roundRect(x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function pos(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function hit(e) {
    const p = pos(e); const L = layout(); const st = getSt();
    const res = { x: p.x, y: p.y, area: null, note: null, edge: false };
    if (p.y < RULER) res.area = 'ruler';
    else if (p.y < RULER + CHORDS) res.area = 'chords';
    else if (p.y < L.tabTop) res.area = 'roll';
    else res.area = 'tab';
    if (p.x < KEYS) res.area = res.area === 'roll' ? 'keys' : 'none';
    if (res.area === 'roll') {
      const midi = HIGH - Math.floor((p.y - L.rollTop) / L.rowH);
      const beat = xb(p.x);
      res.midi = midi; res.beat = beat;
      for (let i = st.notes.length - 1; i >= 0; i--) {
        const n = st.notes[i];
        if (n.midi === midi && beat >= n.start && beat <= n.start + n.dur) {
          res.note = n; res.edge = (n.start + n.dur - beat) * zoom < 7; break;
        }
      }
    }
    if (res.area === 'tab') {
      const beat = xb(p.x);
      const NS = tun().length, tt = L.tabTop + 14, sp = (TAB_H - 30) / (NS - 1);
      const s = NS - 1 - Math.round((p.y - tt) / sp);
      st.notes.forEach((n) => { if (n.tab && n.tab.string === s && Math.abs(bx(n.start) + 6 - p.x) < 10) res.note = n; });
      res.beat = beat;
    }
    return res;
  }
  const q = (b) => (snap ? Math.round(b / grid) * grid : b);

  function pushUndo() {
    undo.push(JSON.stringify(getSt().notes)); if (undo.length > 100) undo.shift(); redo.length = 0;
  }
  Ed.pushUndo = pushUndo;
  Ed.undo = function () {
    if (!undo.length) return; const st = getSt();
    redo.push(JSON.stringify(st.notes)); st.notes = JSON.parse(undo.pop()); selected.clear(); changed();
  };
  Ed.redo = function () {
    if (!redo.length) return; const st = getSt();
    undo.push(JSON.stringify(st.notes)); st.notes = JSON.parse(redo.pop()); selected.clear(); changed();
  };
  function changed() { if (cb.onChange) cb.onChange(); Ed.resize(); }
  function removeNotes(list) {
    const st = getSt(); const ids = new Set(list.map((n) => n.id));
    st.notes = st.notes.filter((n) => !ids.has(n.id)); ids.forEach((i) => selected.delete(i)); changed();
  }
  Ed.deleteSelected = () => { if (!selected.size) return; pushUndo(); removeNotes(getSt().notes.filter((n) => selected.has(n.id))); };
  Ed.quantize = function () {
    const st = getSt(); if (!st.notes.length) return; pushUndo();
    const gq = grid || 0.25;
    const list = selected.size ? st.notes.filter((n) => selected.has(n.id)) : st.notes;
    list.forEach((n) => { n.start = Math.max(0, Math.round(n.start / gq) * gq); n.dur = Math.max(gq, Math.round(n.dur / gq) * gq); });
    changed();
  };
  Ed.transpose = function (semi) {
    const st = getSt(); if (!st.notes.length) return; pushUndo();
    const list = selected.size ? st.notes.filter((n) => selected.has(n.id)) : st.notes;
    list.forEach((n) => { n.midi = Math.max(LOW, Math.min(HIGH, n.midi + semi)); n.string = null; });
    changed();
  };

  function onDown(e) {
    if (e.button !== 0) return;
    const h = hit(e); const st = getSt();
    if (h.area === 'ruler') { if (cb.onSeek) cb.onSeek(Math.max(0, q(xb(h.x)))); return; }
    if (h.area === 'chords') { const bar = Math.floor(xb(h.x) / Engine.bpb(getSt())); if (bar >= 0 && cb.onChord) cb.onChord(bar, e.clientX, e.clientY); return; }
    if (h.area === 'keys') { if (cb.onPreview) cb.onPreview(HIGH - Math.floor((h.y - layout().rollTop) / layout().rowH)); return; }
    if (h.area === 'tab') {
      const L = layout(), NS = tun().length, tt = L.tabTop + 14, sp = (TAB_H - 30) / (NS - 1);
      const str = Math.max(0, Math.min(NS - 1, NS - 1 - Math.round((h.y - tt) / sp)));
      const g0 = grid || 0.25;
      if (h.note && h.note.tab) { tabCur = { beat: h.note.start, string: h.note.tab.string }; selected = new Set([h.note.id]); }
      else { tabCur = { beat: Math.max(0, Math.floor(h.beat / g0) * g0), string: str }; selected.clear(); }
      typed = '';
      if (cb.onTabCursor) cb.onTabCursor(true);
      Ed.draw();
      return;
    }
    if (tabCur) { tabCur = null; if (cb.onTabCursor) cb.onTabCursor(false); }
    if (h.area !== 'roll') return;
    if (h.note) {
      if (e.shiftKey) { selected.has(h.note.id) ? selected.delete(h.note.id) : selected.add(h.note.id); }
      else if (!selected.has(h.note.id)) selected = new Set([h.note.id]);
      pushUndo();
      const sel = st.notes.filter((n) => selected.has(n.id));
      drag = {
        mode: h.edge ? 'resize' : 'move', startBeat: h.beat, startMidi: h.midi, note: h.note,
        orig: sel.map((n) => ({ n, start: n.start, midi: n.midi, dur: n.dur })), moved: false
      };
      if (cb.onPreview) cb.onPreview(h.note.midi);
    } else {
      if (!e.shiftKey) selected.clear();
      drag = { mode: 'marquee', x0: h.x, y0: h.y, x1: h.x, y1: h.y };
    }
    Ed.draw();
  }

  function onMove(e) {
    if (!drag) {
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const h = hit(e);
      cv.style.cursor = h.note ? (h.edge ? 'ew-resize' : 'grab') : h.area === 'roll' ? 'crosshair' : h.area === 'tab' && h.note ? 'pointer' : 'default';
      return;
    }
    const p = pos(e); const L = layout();
    if (drag.mode === 'marquee') { drag.x1 = p.x; drag.y1 = p.y; Ed.draw(); return; }
    const beat = xb(p.x); const midi = HIGH - Math.floor((p.y - L.rollTop) / L.rowH);
    cv.style.cursor = drag.mode === 'resize' ? 'ew-resize' : 'grabbing';
    if (drag.mode === 'move') {
      const db = q(beat - drag.startBeat + drag.note.start) - drag.orig.find((o) => o.n === drag.note).start;
      const dm = midi - drag.startMidi;
      let previewMidi = null;
      drag.orig.forEach((o) => {
        o.n.start = Math.max(0, o.start + db);
        const nm = Math.max(LOW, Math.min(HIGH, o.midi + dm));
        if (nm !== o.n.midi) { o.n.string = null; if (o.n === drag.note) previewMidi = nm; }
        o.n.midi = nm;
      });
      if (previewMidi != null && cb.onPreview) cb.onPreview(previewMidi);
    } else {
      const minD = snap ? grid : 0.05;
      drag.orig.forEach((o) => { o.n.dur = Math.max(minD, q(o.dur + (beat - drag.startBeat))); });
    }
    drag.moved = true;
    Ed.draw();
  }

  function onUp() {
    if (!drag) return;
    if (drag.mode === 'marquee') {
      const st = getSt(); const L = layout();
      const xa = Math.min(drag.x0, drag.x1), xz = Math.max(drag.x0, drag.x1);
      const ya = Math.min(drag.y0, drag.y1), yz = Math.max(drag.y0, drag.y1);
      if (xz - xa > 3 || yz - ya > 3) {
        st.notes.forEach((n) => {
          const x = bx(n.start), y = L.rollTop + (HIGH - n.midi) * L.rowH;
          if (x + n.dur * zoom >= xa && x <= xz && y + L.rowH >= ya && y <= yz) selected.add(n.id);
        });
      }
      drag = null; Ed.draw(); return;
    }
    if (!drag.moved) undo.pop();
    drag = null;
    changed();
  }

  function onDbl(e) {
    const h = hit(e);
    if (h.area === 'tab' && h.note) {
      pushUndo();
      const pos2 = Analysis.positions(h.note.midi, tun());
      const i = pos2.findIndex((p) => h.note.tab && p.string === h.note.tab.string);
      h.note.string = pos2[(i + 1) % pos2.length].string;
      tabCur = { beat: h.note.start, string: h.note.string };
      selected = new Set([h.note.id]); changed(); return;
    }
    if (h.area !== 'roll') return;
    if (h.note) { pushUndo(); removeNotes([h.note]); return; }
    pushUndo();
    const st = getSt();
    const len = snap ? Math.max(grid, 0.5) : 0.5;
    const n = { id: Ed.newId(), midi: h.midi, start: Math.max(0, snap ? Math.floor(h.beat / grid) * grid : h.beat), dur: len, vel: 0.85 };
    st.notes.push(n); selected = new Set([n.id]);
    if (cb.onPreview) cb.onPreview(n.midi);
    changed();
  }

  function noteAtCursor() {
    const st = getSt();
    return st.notes.find((n) => n.tab && n.tab.string === tabCur.string && Math.abs(n.start - tabCur.beat) < 0.01);
  }
  function tabKey(e) {
    const st = getSt(); const NS = tun().length; const g0 = grid || 0.25;
    const k = e.key;
    if (/^[0-9]$/.test(k)) {
      e.preventDefault();
      const now = performance.now();
      typed = (now - typedAt < 800 && typed.length === 1 && +(typed + k) <= 24) ? typed + k : k;
      typedAt = now;
      const fret = +typed;
      pushUndo();
      let n = noteAtCursor();
      const midi = tun()[tabCur.string] + fret;
      if (n) { n.midi = midi; n.string = tabCur.string; }
      else {
        n = { id: Ed.newId(), midi, start: tabCur.beat, dur: Math.max(g0, 0.25), vel: 0.85, string: tabCur.string };
        st.notes.push(n);
      }
      n.tab = { string: tabCur.string, fret };
      selected = new Set([n.id]);
      if (cb.onPreview) cb.onPreview(midi);
      changed();
      return true;
    }
    const n = noteAtCursor();
    switch (k) {
      case 'ArrowRight': tabCur.beat += n ? n.dur : g0; typed = ''; break;
      case 'ArrowLeft': {
        const prev = st.notes.filter((x) => x.start < tabCur.beat - 0.001).sort((a, b) => b.start - a.start)[0];
        tabCur.beat = Math.max(0, prev && tabCur.beat - prev.start <= 4 ? prev.start : tabCur.beat - g0); typed = ''; break;
      }
      case 'ArrowUp': tabCur.string = Math.min(NS - 1, tabCur.string + 1); typed = ''; break;
      case 'ArrowDown': tabCur.string = Math.max(0, tabCur.string - 1); typed = ''; break;
      case '+': if (n) { pushUndo(); n.dur = Math.min(16, n.dur * 2); changed(); } break;
      case '-': if (n) { pushUndo(); n.dur = Math.max(0.125, n.dur / 2); changed(); } break;
      case 'Delete': case 'Backspace': if (n) { pushUndo(); removeNotes([n]); } typed = ''; break;
      case 'Escape': tabCur = null; if (cb.onTabCursor) cb.onTabCursor(false); break;
      default: return false;
    }
    e.preventDefault();
    if (tabCur) {
      const m = noteAtCursor(); selected = m ? new Set([m.id]) : new Set();
      Ed.scrollToBeat(tabCur.beat);
    }
    Ed.draw();
    return true;
  }

  function onKey(e) {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    if (tabCur && !e.ctrlKey && tabKey(e)) { e.stopImmediatePropagation(); return; }
    const st = getSt();
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) { e.preventDefault(); Ed.deleteSelected(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? Ed.redo() : Ed.undo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); Ed.redo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'a') { e.preventDefault(); selected = new Set(st.notes.map((n) => n.id)); Ed.draw(); }
    else if (selected.size && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault(); pushUndo();
      st.notes.filter((n) => selected.has(n.id)).forEach((n) => {
        if (e.key === 'ArrowUp') { n.midi = Math.min(HIGH, n.midi + (e.shiftKey ? 12 : 1)); n.string = null; }
        if (e.key === 'ArrowDown') { n.midi = Math.max(LOW, n.midi - (e.shiftKey ? 12 : 1)); n.string = null; }
        if (e.key === 'ArrowLeft') n.start = Math.max(0, n.start - (grid || 0.25));
        if (e.key === 'ArrowRight') n.start += grid || 0.25;
      });
      const first = st.notes.find((n) => selected.has(n.id));
      if (first && cb.onPreview && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) cb.onPreview(first.midi);
      changed();
    }
  }

  Ed.scrollToBeat = function (beat) {
    const x = KEYS + beat * zoom;
    if (x < wrap.scrollLeft + KEYS + 40 || x > wrap.scrollLeft + wrap.clientWidth - 80) wrap.scrollLeft = Math.max(0, x - wrap.clientWidth * 0.3);
  };
  Ed.clearSelection = () => { selected.clear(); };
  Ed.exitTab = () => { tabCur = null; Ed.draw(); };
  Ed.resetHistory = () => { undo.length = 0; redo.length = 0; };
  Ed.syncIds = function () { const st = getSt(); nextId = 1 + st.notes.reduce((m, n) => Math.max(m, n.id || 0), 0); st.notes.forEach((n) => { if (!n.id) n.id = nextId++; }); };

  window.Editor = Ed;
})();
