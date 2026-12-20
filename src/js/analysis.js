// Audio-Analyse: Tonhöhe (YIN), Noten-Erkennung, Akkorde, Tempo, Tabs, Time-Stretch
(function () {
  const A = {};
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
  A.NAMES = NAMES;
  A.noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  A.midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  A.freqToMidi = (f) => 69 + 12 * Math.log2(f / 440);

  // Standard-Stimmung E A D G H E (tiefste zuerst)
  A.TUNING = [40, 45, 50, 55, 59, 64];
  A.STRING_NAMES = ['E', 'A', 'D', 'G', 'H', 'e'];
  A.BASS_TUNING = [28, 33, 38, 43];
  A.BASS_STRING_NAMES = ['E', 'A', 'D', 'G'];

  // ---------- YIN ----------
  A.yin = function (buf, start, W, sr, minF, maxF, scratch) {
    const tauMin = Math.max(2, Math.floor(sr / maxF));
    const tauMax = Math.min(Math.floor(sr / minF), W - 1);
    const d = scratch || new Float32Array(tauMax + 2);
    let running = 0;
    d[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let i = 0; i < W; i++) {
        const x = buf[start + i] - buf[start + i + tau];
        s += x * x;
      }
      running += s;
      d[tau] = running > 0 ? (s * tau) / running : 1;
    }
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < 0.15) {
        while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
        best = tau; break;
      }
    }
    if (best < 0) {
      let mv = 1e9;
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < mv) { mv = d[tau]; best = tau; }
      if (mv > 0.35) return { f: 0, conf: 0 };
    }
    const x0 = best > 1 ? d[best - 1] : d[best];
    const x2 = best < tauMax ? d[best + 1] : d[best];
    const denom = 2 * (2 * d[best] - x2 - x0);
    const shift = denom !== 0 ? (x2 - x0) / denom : 0;
    const tau = best + Math.max(-1, Math.min(1, shift));
    return { f: sr / tau, conf: 1 - d[best] };
  };

  // Echtzeit-Stimmgerät
  A.detectPitch = function (buf, sr) {
    let rms = 0; for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / buf.length);
    if (rms < 0.008) return null;
    const W = Math.floor(buf.length / 2);
    const r = A.yin(buf, 0, W, sr, 60, 1400);
    if (!r.f || r.conf < 0.8) return null;
    return { freq: r.f, rms };
  };

  async function resample(audioBuffer, rate) {
    const len = Math.ceil(audioBuffer.duration * rate);
    const oc = new OfflineAudioContext(1, len, rate);
    const src = oc.createBufferSource(); src.buffer = audioBuffer; src.connect(oc.destination); src.start();
    const r = await oc.startRendering();
    return r.getChannelData(0);
  }

  function median(arr) { const a = arr.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; }

  // ---------- Noten aus einer Aufnahme ----------
  // Gibt Noten in Sekunden zurück: {midi, t, dur, vel}
  A.transcribe = async function (audioBuffer, opts) {
    opts = opts || {};
    const SR = 11025;
    const x = await resample(audioBuffer, SR);
    const W = 512, H = 128;
    const frames = Math.max(0, Math.floor((x.length - 2 * W) / H));
    const hopSec = H / SR;
    const scratch = new Float32Array(W + 2);
    const pitch = new Float32Array(frames);
    const rms = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const s = i * H;
      let e = 0; for (let j = 0; j < W; j++) e += x[s + j] * x[s + j];
      rms[i] = Math.sqrt(e / W);
      if (rms[i] > 0.004) {
        const r = A.yin(x, s, W, SR, 70, 1400, scratch);
        pitch[i] = r.f && r.conf > 0.72 ? A.freqToMidi(r.f) : 0;
      }
      if (opts.progress && i % 400 === 0) { opts.progress(i / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    // Schwelle aus Grundrauschen
    const sorted = Array.from(rms).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.15)] || 0;
    const peak = sorted[Math.floor(sorted.length * 0.98)] || 0;
    const sens = opts.sensitivity != null ? opts.sensitivity : 0.5; // 0..1
    const thr = Math.max(0.006, floor * 2.5, peak * (0.12 - sens * 0.1));

    // Glätten
    const sm = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const win = [];
      for (let k = -2; k <= 2; k++) { const v = pitch[i + k]; if (v > 0) win.push(v); }
      sm[i] = win.length >= 3 && rms[i] > thr ? median(win) : 0;
    }

    const notes = [];
    let cur = null;
    const minFrames = Math.ceil(0.06 / hopSec);
    function close(endFrame) {
      if (!cur) return;
      const len = endFrame - cur.start;
      if (len >= minFrames) {
        const m = Math.round(median(cur.vals));
        let pk = 0; for (let f = cur.start; f < endFrame; f++) pk = Math.max(pk, rms[f]);
        notes.push({ midi: m, t: cur.start * hopSec, dur: len * hopSec, vel: Math.min(1, 0.4 + pk / (peak || 1) * 0.6) });
      }
      cur = null;
    }
    let silent = 0, diffRun = 0;
    for (let i = 0; i < frames; i++) {
      const p = sm[i];
      const onset = i > 3 && rms[i] > thr && rms[i] > rms[i - 3] * 1.8 && rms[i] - rms[i - 3] > thr * 0.6;
      if (!p) {
        silent++;
        if (silent >= 3) close(i - 2);
        continue;
      }
      silent = 0;
      const r = Math.round(p);
      if (!cur) { cur = { start: i, vals: [p], ref: r }; diffRun = 0; continue; }
      if (onset && i - cur.start > minFrames) { close(i); cur = { start: i, vals: [p], ref: r }; continue; }
      if (Math.abs(p - cur.ref) > 0.6) {
        diffRun++;
        if (diffRun >= 4) { close(i - 3); cur = { start: i - 3, vals: [p], ref: r }; diffRun = 0; }
      } else { diffRun = 0; cur.vals.push(p); }
    }
    close(frames);
    // Gitarrenbereich
    return notes.filter((n) => n.midi >= 38 && n.midi <= 90);
  };

  // ---------- Tempo-Schätzung ----------
  A.estimateTempo = async function (audioBuffer) {
    const SR = 11025;
    const x = await resample(audioBuffer, SR);
    const H = 110; // ~10ms
    const n = Math.floor(x.length / H);
    const env = new Float32Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      let e = 0; for (let j = 0; j < H; j++) e += Math.abs(x[i * H + j]);
      env[i] = Math.max(0, e - prev); prev = e;
    }
    const fps = SR / H;
    let best = 120, bestScore = -1;
    for (let bpm = 60; bpm <= 200; bpm += 0.5) {
      const lag = (60 / bpm) * fps;
      let s = 0;
      for (let i = 0; i + 2 * lag < n; i++) {
        const a = Math.round(i + lag), b = Math.round(i + 2 * lag);
        s += env[i] * (env[a] + 0.5 * env[b]);
      }
      // leichte Bevorzugung von 90-140 bpm
      s *= 1 - Math.abs(Math.log2(bpm / 115)) * 0.25;
      if (s > bestScore) { bestScore = s; best = bpm; }
    }
    return Math.round(best);
  };

  // ---------- Akkorde (Chroma) ----------
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ar = re[i + k], ai = im[i + k];
          const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
          const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ar + br; im[i + k] = ai + bi;
          re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }

  A.CHORD_TYPES = [
    { suffix: '', iv: [0, 4, 7] },
    { suffix: 'm', iv: [0, 3, 7] },
    { suffix: '5', iv: [0, 7] },
    { suffix: '7', iv: [0, 4, 7, 10] }
  ];
  A.chordName = (c) => (c ? NAMES[c.root] + c.suffix : '–');
  A.chordIsMinor = (c) => !!c && c.suffix === 'm';

  // Akkord je Takt; secPerBar = Länge eines Taktes in Sekunden
  A.detectChords = async function (audioBuffer, secPerBar, bars) {
    const SR = 11025;
    const x = await resample(audioBuffer, SR);
    const N = 4096;
    const re = new Float32Array(N), im = new Float32Array(N);
    const hann = new Float32Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const binPc = new Int8Array(N / 2);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * SR) / N;
      binPc[k] = f < 70 || f > 2000 ? -1 : ((Math.round(A.freqToMidi(f)) % 12) + 12) % 12;
    }
    const out = [];
    for (let b = 0; b < bars; b++) {
      const s0 = Math.floor(b * secPerBar * SR), s1 = Math.min(x.length, Math.floor((b + 1) * secPerBar * SR));
      const chroma = new Float32Array(12);
      let energy = 0;
      for (let s = s0; s + N <= s1; s += N / 2) {
        for (let i = 0; i < N; i++) { re[i] = x[s + i] * hann[i]; im[i] = 0; }
        fft(re, im);
        for (let k = 1; k < N / 2; k++) {
          const pc = binPc[k]; if (pc < 0) continue;
          const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
          chroma[pc] += mag; energy += mag;
        }
      }
      if (energy < 1) { out.push(null); continue; }
      const mx = Math.max(...chroma); for (let i = 0; i < 12; i++) chroma[i] /= mx;
      let best = null, bestScore = -1e9;
      for (let root = 0; root < 12; root++) {
        A.CHORD_TYPES.forEach((ct, ti) => {
          let s = 0;
          for (let i = 0; i < 12; i++) {
            const inC = ct.iv.includes((i - root + 12) % 12);
            s += inC ? chroma[i] : -chroma[i] * 0.45;
          }
          s = s / ct.iv.length + (ti === 0 || ti === 1 ? 0.06 : 0) + chroma[root] * 0.15;
          if (s > bestScore) { bestScore = s; best = { root, suffix: ct.suffix }; }
        });
      }
      out.push(best);
    }
    return out;
  };

  // Akkord je Takt aus Noten (wenn keine Aufnahme da ist)
  A.chordsFromNotes = function (notes, bars) {
    const out = [];
    for (let b = 0; b < bars; b++) {
      const chroma = new Float32Array(12);
      let lowest = 999;
      notes.forEach((n) => {
        const s = Math.max(n.start, b * 4), e = Math.min(n.start + n.dur, b * 4 + 4);
        if (e > s) { chroma[n.midi % 12] += e - s; lowest = Math.min(lowest, n.midi); }
      });
      if (lowest === 999) { out.push(null); continue; }
      let best = { root: lowest % 12, suffix: '5' }, bestScore = -1e9;
      for (let root = 0; root < 12; root++) {
        A.CHORD_TYPES.forEach((ct) => {
          let s = 0;
          for (let i = 0; i < 12; i++) s += ct.iv.includes((i - root + 12) % 12) ? chroma[i] : -chroma[i] * 0.6;
          if (root === lowest % 12) s += 0.5;
          if (s > bestScore) { bestScore = s; best = { root, suffix: ct.suffix }; }
        });
      }
      out.push(best);
    }
    return out;
  };

  // ---------- Tabulatur ----------
  A.positions = function (midi, tuning) {
    tuning = tuning || A.TUNING;
    const res = [];
    for (let s = 0; s < tuning.length; s++) {
      const fret = midi - tuning[s];
      if (fret >= 0 && fret <= 22) res.push({ string: s, fret });
    }
    return res;
  };
  A.assignTabs = function (notes, tuning) {
    let hand = 3;
    notes.slice().sort((a, b) => a.start - b.start).forEach((n) => {
      const pos = A.positions(n.midi, tuning);
      if (!pos.length) { n.tab = null; return; }
      if (n.string != null) {
        const p = pos.find((q) => q.string === n.string);
        if (p) { n.tab = p; if (p.fret > 0) hand = p.fret; return; }
      }
      let best = pos[0], bs = 1e9;
      pos.forEach((p) => {
        const score = (p.fret === 0 ? 0 : Math.abs(p.fret - hand)) + p.fret * 0.15;
        if (score < bs) { bs = score; best = p; }
      });
      n.tab = best;
      if (best.fret > 0) hand = best.fret;
    });
  };

  // ---------- Time-Stretch (WSOLA), Tonhöhe bleibt ----------
  A.timeStretch = function (ctx, buffer, ratio) {
    // ratio > 1 = länger (langsamer)
    if (Math.abs(ratio - 1) < 0.001) return buffer;
    const sr = buffer.sampleRate;
    const W = Math.round(sr * 0.04), Hs = Math.round(W / 2), tol = Math.round(sr * 0.01);
    const Ha = Hs / ratio;
    const outLen = Math.ceil(buffer.length * ratio) + W;
    const out = ctx.createBuffer(buffer.numberOfChannels, outLen, sr);
    const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W);
    const mono = buffer.getChannelData(0);
    const offsets = [];
    let prevPos = 0;
    for (let k = 0; ; k++) {
      const nominal = Math.round(k * Ha);
      if (nominal + W + tol >= buffer.length) break;
      let pos = nominal;
      if (k > 0 && prevPos + Hs + W < mono.length) {
        const target = prevPos + Hs;
        let best = 0, bestC = -1e9;
        for (let d = -tol; d <= tol; d += 2) {
          const p = nominal + d; if (p < 0) continue;
          let c = 0; for (let i = 0; i < W; i += 4) c += mono[target + i] * mono[p + i];
          if (c > bestC) { bestC = c; best = d; }
        }
        pos = Math.max(0, nominal + best);
      }
      offsets.push(pos); prevPos = pos;
    }
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const inp = buffer.getChannelData(ch), o = out.getChannelData(ch);
      const norm = new Float32Array(outLen);
      offsets.forEach((pos, k) => {
        const os = k * Hs;
        for (let i = 0; i < W && os + i < outLen; i++) { o[os + i] += inp[pos + i] * win[i]; norm[os + i] += win[i]; }
      });
      for (let i = 0; i < outLen; i++) if (norm[i] > 0.1) o[i] /= norm[i];
    }
    return out;
  };

  // ---------- WAV ----------
  A.encodeWav = function (buffer) {
    const ch = buffer.numberOfChannels, sr = buffer.sampleRate, n = buffer.length;
    const ab = new ArrayBuffer(44 + n * ch * 2); const v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data');
    v.setUint32(40, n * ch * 2, true);
    const chans = []; for (let c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, chans[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return ab;
  };

  // ---------- MP3 ----------
  A.encodeMp3 = async function (buffer, kbps, progress) {
    const enc = new lamejs.Mp3Encoder(2, buffer.sampleRate, kbps || 192);
    const L = buffer.getChannelData(0), R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
    const block = 1152;
    const l16 = new Int16Array(block), r16 = new Int16Array(block);
    const parts = [];
    for (let i = 0; i < L.length; i += block) {
      const n = Math.min(block, L.length - i);
      for (let j = 0; j < n; j++) {
        const a = Math.max(-1, Math.min(1, L[i + j])), b = Math.max(-1, Math.min(1, R[i + j]));
        l16[j] = a < 0 ? a * 0x8000 : a * 0x7fff; r16[j] = b < 0 ? b * 0x8000 : b * 0x7fff;
      }
      const mp3 = enc.encodeBuffer(n === block ? l16 : l16.subarray(0, n), n === block ? r16 : r16.subarray(0, n));
      if (mp3.length) parts.push(new Uint8Array(mp3));
      if ((i / block) % 300 === 0) { if (progress) progress(i / L.length); await new Promise((r) => setTimeout(r, 0)); }
    }
    const end = enc.flush(); if (end.length) parts.push(new Uint8Array(end));
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; });
    return out;
  };

  window.Analysis = A;
})();
