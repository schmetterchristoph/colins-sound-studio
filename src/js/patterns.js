// Rhythmen, Basslinien und Sound-Presets
(function () {
  const P = {};

  // 16 Schritte pro Takt (16tel). x = Schlag, X = Akzent, . = Pause
  P.DRUMS = {
    'Rock Beat':      { kick: 'x.......x.x.....', snare: '....X.......X...', hihat: 'x.x.x.x.x.x.x.x.', crash: 'x...............' },
    'Hard Rock':      { kick: 'x.x.....x.x.x...', snare: '....X.......X...', hihat: 'X.x.X.x.X.x.X.x.', crash: 'x...............' },
    'Metal Doublebass': { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', crash: 'x.......x.......' },
    'Punk':           { kick: 'x...x...x...x...', snare: '..X...X...X...X.', hihat: 'x.x.x.x.x.x.x.x.', crash: 'x...............' },
    'Blues Shuffle':  { kick: 'x.......x.......', snare: '....X.......X...', ride: 'x.xx.xx.xx.xx.x.' , hihat: '....x.......x...' },
    'Funk':           { kick: 'x..x..x...x..x..', snare: '....X..x.x..X...', hihat: 'xxXxxxXxxxXxxxXx' },
    'Reggae One-Drop':{ kick: '........X.......', snare: '........x.......', hihat: '..x...x...x...x.', clap: '....x.......x...' },
    'Disco':          { kick: 'X...X...X...X...', snare: '....x.......x...', openhat: '..x...x...x...x.', hihat: 'x...x...x...x...', clap: '....x.......x...' },
    'Ballade':        { kick: 'x.........x.....', snare: '........X.......', hihat: 'x...x...x...x...', ride: '' },
    'Halftime Groove':{ kick: 'x.....x...x.....', snare: '........X.......', hihat: 'x.x.x.x.x.x.x.x.' },
    'Grunge':         { kick: 'x.....x.x.......', snare: '....X.......X...', openhat: 'x...x...x...x...', crash: 'x...............' },
    'Surf':           { kick: 'x...x...x...x...', snare: '..x...x...x.x.xx', hihat: 'x.x.x.x.x.x.x.x.' },
    'Hip-Hop':        { kick: 'x.....x...x..x..', snare: '....X.......X...', hihat: 'x.x.x.x.x.x.xxx.' },
    'Trap':           { kick: 'x.......x.....x.', snare: '........X.......', hihat: 'xxxxxxx.xxxxxxxx', clap: '........x.......' },
    'Walzer':         { kick: 'x...........', snare: '....x...x...', hihat: 'x.x.x.x.x.x.' },
    'Nur Metronom':   { hihat: 'X...x...x...x...' },
    'Leer':           {}
  };

  P.patternFromPreset = function (name) {
    const src = P.DRUMS[name] || {};
    const out = {};
    Sounds.DRUM_ROWS.forEach((r) => {
      const s = (src[r.id] || '').padEnd(16, '.');
      out[r.id] = s.split('').slice(0, 16).map((c) => (c === 'X' ? 2 : c === 'x' ? 1 : 0));
    });
    return out;
  };

  // Basslinien: [Schritt, Intervall, Länge in 16teln]. Intervalle: R=Grundton, 3=Terz, 5=Quinte, 6=Sexte, 7=kl. Septime, 8=Oktave
  P.BASS = {
    'Aus': [],
    'Achtel Rock': [[0,'R',2],[2,'R',2],[4,'R',2],[6,'R',2],[8,'R',2],[10,'R',2],[12,'R',2],[14,'R',2]],
    'Ganze Noten': [[0,'R',16]],
    'Halbe Noten': [[0,'R',8],[8,'5',8]],
    'Viertel': [[0,'R',4],[4,'R',4],[8,'R',4],[12,'R',4]],
    'Walzer': [[0,'R',4],[4,'5',4],[8,'5',4]],
    'Punk 16tel': Array.from({ length: 16 }, (_, i) => [i, 'R', 1]),
    'Metal Galopp': [[0,'R',2],[2,'R',1],[3,'R',1],[4,'R',2],[6,'R',1],[7,'R',1],[8,'R',2],[10,'R',1],[11,'R',1],[12,'R',2],[14,'R',1],[15,'R',1]],
    'Oktaven Disco': [[0,'R',2],[2,'8',2],[4,'R',2],[6,'8',2],[8,'R',2],[10,'8',2],[12,'R',2],[14,'8',2]],
    'Walking Blues': [[0,'R',4],[4,'3',4],[8,'5',4],[12,'6',4]],
    'Boogie': [[0,'R',2],[2,'R',2],[4,'3',2],[6,'3',2],[8,'5',2],[10,'5',2],[12,'6',2],[14,'7',2]],
    'Funk Slap': [[0,'R',2],[3,'8',1],[6,'R',1],[7,'7',1],[10,'5',2],[12,'R',1],[14,'8',2]],
    'Reggae': [[0,'R',3],[4,'5',2],[6,'R',2],[10,'3',2],[12,'5',3]],
    'Rock\'n\'Roll': [[0,'R',2],[2,'3',2],[4,'5',2],[6,'6',2],[8,'8',2],[10,'6',2],[12,'5',2],[14,'3',2]]
  };

  P.interval = function (token, minor) {
    switch (token) {
      case 'R': return 0;
      case '3': return minor ? 3 : 4;
      case '5': return 7;
      case '6': return 9;
      case '7': return 10;
      case '8': return 12;
      default: return 0;
    }
  };

  // Gitarren-Sounds (Amp + Pedale) – ein Klick
  P.GUITAR_PRESETS = {
    'Clean': { eq: { on: true, bass: 0.5, mid: 0.5, treble: 0.6 }, comp: { on: true, amount: 0.3 }, reverb: { on: true, size: 0.3, mix: 0.2 } },
    'Crunch': { drive: { on: true, gain: 0.35, tone: 0.6, type: 0.1 }, eq: { on: true, bass: 0.5, mid: 0.6, treble: 0.55 }, reverb: { on: true, size: 0.3, mix: 0.15 } },
    'Hard Rock': { drive: { on: true, gain: 0.6, tone: 0.65, type: 0.5 }, eq: { on: true, bass: 0.6, mid: 0.65, treble: 0.6 }, reverb: { on: true, size: 0.4, mix: 0.18 } },
    'Metal': { comp: { on: true, amount: 0.5 }, drive: { on: true, gain: 0.95, tone: 0.7, type: 0.5 }, eq: { on: true, bass: 0.7, mid: 0.25, treble: 0.7 }, reverb: { on: true, size: 0.3, mix: 0.12 } },
    'Fuzz Grunge': { drive: { on: true, gain: 0.8, tone: 0.4, type: 0.9 }, chorus: { on: true, rate: 0.2, mix: 0.3 }, reverb: { on: true, size: 0.4, mix: 0.2 } },
    'Blues Bar': { drive: { on: true, gain: 0.3, tone: 0.5, type: 0.1 }, eq: { on: true, bass: 0.55, mid: 0.7, treble: 0.45 }, reverb: { on: true, size: 0.4, mix: 0.28 } },
    'Surf Strand': { tremolo: { on: true, rate: 0.55, depth: 0.5 }, reverb: { on: true, size: 0.6, mix: 0.55 }, eq: { on: true, bass: 0.4, mid: 0.5, treble: 0.75 } },
    'Space Echo': { chorus: { on: true, rate: 0.25, mix: 0.5 }, delay: { on: true, time: 0.6, feedback: 0.55, mix: 0.45 }, reverb: { on: true, size: 0.9, mix: 0.5 } },
    'Funky Wah': { comp: { on: true, amount: 0.6 }, wah: { on: true, speed: 0.45, depth: 0.8 }, reverb: { on: true, size: 0.2, mix: 0.12 } },
    'Stadion-Rock': { drive: { on: true, gain: 0.7, tone: 0.6, type: 0.5 }, delay: { on: true, time: 0.6, feedback: 0.35, mix: 0.25 }, reverb: { on: true, size: 0.99, mix: 0.4 } },
    'Psychedelic': { drive: { on: true, gain: 0.5, tone: 0.5, type: 0.9 }, phaser: { on: true, rate: 0.35, mix: 0.6 }, delay: { on: true, time: 0.3, feedback: 0.4, mix: 0.3 }, reverb: { on: true, size: 0.6, mix: 0.3 } },
    'Trocken': {}
  };

  // Komplette Band-Styles
  P.STYLES = [
    { name: 'Hard Rock', icon: '🤘', bpm: 124, drums: 'Hard Rock', kit: 'rock', bass: 'Achtel Rock', bassSound: 'pick', guitar: 'Hard Rock', swing: 0 },
    { name: 'Metal', icon: '💀', bpm: 160, drums: 'Metal Doublebass', kit: 'metal', bass: 'Metal Galopp', bassSound: 'pick', guitar: 'Metal', swing: 0 },
    { name: 'Punk', icon: '⚡', bpm: 180, drums: 'Punk', kit: 'rock', bass: 'Achtel Rock', bassSound: 'pick', guitar: 'Crunch', swing: 0 },
    { name: 'Blues', icon: '🎷', bpm: 92, drums: 'Blues Shuffle', kit: 'lofi', bass: 'Walking Blues', bassSound: 'finger', guitar: 'Blues Bar', swing: 0.6 },
    { name: 'Rock\'n\'Roll', icon: '🕺', bpm: 150, drums: 'Rock Beat', kit: 'lofi', bass: 'Rock\'n\'Roll', bassSound: 'finger', guitar: 'Crunch', swing: 0.4 },
    { name: 'Grunge', icon: '🌧️', bpm: 96, drums: 'Grunge', kit: 'rock', bass: 'Achtel Rock', bassSound: 'pick', guitar: 'Fuzz Grunge', swing: 0 },
    { name: 'Funk', icon: '🪩', bpm: 102, drums: 'Funk', kit: 'rock', bass: 'Funk Slap', bassSound: 'pick', guitar: 'Funky Wah', swing: 0.15 },
    { name: 'Disco', icon: '🌈', bpm: 118, drums: 'Disco', kit: 'e808', bass: 'Oktaven Disco', bassSound: 'synth', guitar: 'Clean', swing: 0 },
    { name: 'Reggae', icon: '🌴', bpm: 76, drums: 'Reggae One-Drop', kit: 'lofi', bass: 'Reggae', bassSound: 'finger', guitar: 'Clean', swing: 0.2 },
    { name: 'Surf', icon: '🏄', bpm: 150, drums: 'Surf', kit: 'lofi', bass: 'Viertel', bassSound: 'pick', guitar: 'Surf Strand', swing: 0 },
    { name: 'Ballade', icon: '🕯️', bpm: 70, drums: 'Ballade', kit: 'rock', bass: 'Ganze Noten', bassSound: 'finger', guitar: 'Space Echo', swing: 0 },
    { name: 'Trap', icon: '🔊', bpm: 140, drums: 'Trap', kit: 'e808', bass: 'Halbe Noten', bassSound: 'sub', guitar: 'Clean', swing: 0 }
  ];

  // Wie die fertigen Stimmen singen
  P.CHOIR_MODES = {
    chords:  { name: 'Akkorde halten', desc: 'ein langer Akkord pro Takt' },
    halves:  { name: 'Halbe Noten', desc: 'zwei Akkorde pro Takt' },
    beats:   { name: 'Im Takt (Viertel)', desc: 'rhythmisch auf jeden Schlag' },
    offbeat: { name: 'Antworten (2 und 4)', desc: 'singt zwischen den Schlägen' },
    melody:  { name: 'Melodie mitsingen', desc: 'singt deine Noten' }
  };

  // Begleit-Instrumente, die automatisch die Akkorde spielen
  P.ACCOMP = [
    { id: 'piano',    name: 'Klavier',        icon: '🎹', sound: 'piano',    center: 60, style: 'beats' },
    { id: 'acoustic', name: 'Akustik-Gitarre', icon: '🪕', sound: 'acoustic', center: 55, style: 'strum' },
    { id: 'organ',    name: 'Rock-Orgel',     icon: '⛪', sound: 'organ',    center: 60, style: 'chords' },
    { id: 'strings',  name: 'Streicher',      icon: '🎻', sound: 'strings',  center: 64, style: 'chords' },
    { id: 'pad',      name: 'Synth-Teppich',  icon: '🌌', sound: 'pad',      center: 60, style: 'chords' },
    { id: 'brass',    name: 'Bläser',         icon: '🎺', sound: 'brass',    center: 62, style: 'halves' },
    { id: 'eguitar',  name: 'Rhythmus-Gitarre', icon: '🎸', sound: 'muted', center: 52, style: 'strum' },
    { id: 'bell',     name: 'Glocken',        icon: '🔔', sound: 'bell',     center: 72, style: 'arpeggio' }
  ];
  P.ACCOMP_STYLES = {
    chords:   { name: 'Akkord halten' },
    halves:   { name: 'Halbe Noten' },
    beats:    { name: 'Viertel' },
    offbeat:  { name: 'Offbeat (Reggae/Ska)' },
    strum:    { name: 'Schrummeln' },
    arpeggio: { name: 'Arpeggio (Zerlegt)' }
  };
  P.accompInfo = (id) => P.ACCOMP.find((a) => a.id === id) || P.ACCOMP[0];

  P.THEMES = [
    { id: 'fire', name: 'Feuer' },
    { id: 'neon', name: 'Neon Metal' },
    { id: 'blood', name: 'Blutrot' },
    { id: 'vintage', name: 'Vintage Amp' },
    { id: 'chrome', name: 'Chrom & Blitz' },
    { id: 'toxic', name: 'Toxic Grün' }
  ];

  window.Patterns = P;
})();
