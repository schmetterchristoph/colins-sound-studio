// Colins Sound Studio – Hauptprozess (Fenster, Dateien, Teilen, Updates)
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, session } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
let autoUpdater = null;

function songsFolder() {
  const dir = path.join(app.getPath('music'), 'Colins Sound Studio');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0b0b0d',
    title: 'Colins Sound Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
}

app.whenReady().then(() => {
  // Mikrofon-Zugriff erlauben
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(['media', 'audioCapture', 'clipboard-sanitized-write', 'midi', 'midiSysex', 'speaker-selection'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) =>
    ['media', 'audioCapture', 'midi', 'midiSysex', 'speaker-selection'].includes(permission));
  createWindow();
  setupUpdater();
});

app.on('window-all-closed', () => app.quit());

// ---------- Dateien ----------
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  packaged: app.isPackaged,
  songsFolder: songsFolder()
}));

ipcMain.handle('file:saveSong', async (_e, { name, data }) => {
  const safe = String(name || 'Mein Song').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Mein Song';
  const res = await dialog.showSaveDialog(win, {
    title: 'Song als MP3 speichern',
    defaultPath: path.join(songsFolder(), safe + '.mp3'),
    filters: [{ name: 'MP3', extensions: ['mp3'] }, { name: 'WAV', extensions: ['wav'] }]
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, Buffer.from(data));
  return res.filePath;
});

ipcMain.handle('file:saveProject', async (_e, { name, json }) => {
  const safe = String(name || 'Mein Song').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Mein Song';
  const res = await dialog.showSaveDialog(win, {
    title: 'Projekt speichern',
    defaultPath: path.join(songsFolder(), safe + '.colin'),
    filters: [{ name: 'Colins Sound Studio Projekt', extensions: ['colin'] }]
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, json, 'utf8');
  return res.filePath;
});

ipcMain.handle('file:openProject', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Projekt öffnen',
    defaultPath: songsFolder(),
    filters: [{ name: 'Colins Sound Studio Projekt', extensions: ['colin'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return fs.readFileSync(res.filePaths[0], 'utf8');
});

ipcMain.handle('file:openAudio', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Audiodatei laden',
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'webm'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const buf = fs.readFileSync(res.filePaths[0]);
  return { name: path.basename(res.filePaths[0]), data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
});

ipcMain.handle('file:openScore', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'MIDI oder Guitar Pro importieren',
    filters: [
      { name: 'Noten (MIDI, Guitar Pro, MusicXML)', extensions: ['mid', 'midi', 'kar', 'gp', 'gp3', 'gp4', 'gp5', 'gpx', 'musicxml', 'xml', 'mxl'] },
      { name: 'Alle Dateien', extensions: ['*'] }
    ],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const buf = fs.readFileSync(res.filePaths[0]);
  return { name: path.basename(res.filePaths[0]), data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
});

ipcMain.handle('file:saveBytes', async (_e, { name, ext, label, data }) => {
  const safe = String(name || 'Mein Song').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Mein Song';
  const res = await dialog.showSaveDialog(win, {
    title: label + ' speichern',
    defaultPath: path.join(songsFolder(), safe + '.' + ext),
    filters: [{ name: label, extensions: [ext] }]
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, Buffer.from(data));
  return res.filePath;
});

// ---------- Meine Lieder (Ordner Musik/Colins Sound Studio) ----------
const SONG_EXT = ['.colin', '.mp3', '.wav'];
function insideSongs(p) {
  const root = path.resolve(songsFolder());
  const full = path.resolve(String(p || ''));
  return full.startsWith(root + path.sep) && SONG_EXT.includes(path.extname(full).toLowerCase()) ? full : null;
}
ipcMain.handle('songs:list', () => {
  const root = songsFolder();
  try { fs.mkdirSync(root, { recursive: true }); } catch (e) {}
  let files = [];
  try { files = fs.readdirSync(root); } catch (e) { return []; }
  return files.filter((f) => SONG_EXT.includes(path.extname(f).toLowerCase())).map((f) => {
    const full = path.join(root, f); const stt = fs.statSync(full);
    return { name: f.replace(/\.[^.]+$/, ''), file: f, path: full, ext: path.extname(f).slice(1).toLowerCase(), size: stt.size, mtime: stt.mtimeMs };
  }).sort((a, b) => b.mtime - a.mtime);
});
ipcMain.handle('songs:read', (_e, p) => {
  const full = insideSongs(p); if (!full) return null;
  const buf = fs.readFileSync(full);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});
ipcMain.handle('songs:save', (_e, { name, json }) => {
  const safe = String(name || 'Mein Song').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Mein Song';
  const root = songsFolder(); fs.mkdirSync(root, { recursive: true });
  const full = path.join(root, safe + '.colin');
  fs.writeFileSync(full, json, 'utf8');
  return full;
});
ipcMain.handle('songs:delete', async (_e, p) => {
  const full = insideSongs(p); if (!full) return false;
  const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Löschen', 'Abbrechen'], defaultId: 1, cancelId: 1, message: '„' + path.basename(full) + '“ in den Papierkorb legen?' });
  if (r.response !== 0) return false;
  await shell.trashItem(full);
  return true;
});

// ---------- Teilen ----------
ipcMain.handle('share:showInFolder', (_e, p) => { shell.showItemInFolder(p); return true; });

ipcMain.handle('share:copyFile', (_e, p) => {
  // Datei in die Zwischenablage legen -> in WhatsApp, Mail, Explorer mit Strg+V einfügen
  if (process.platform === 'win32') {
    clipboard.writeBuffer('FileNameW', Buffer.from(p + '\0', 'ucs2'));
  } else {
    clipboard.writeText(p);
  }
  return true;
});

ipcMain.handle('share:open', (_e, target) => {
  const allowed = /^(mailto:|https:\/\/(web\.whatsapp\.com|wa\.me|api\.whatsapp\.com|t\.me|telegram\.me|www\.dropbox\.com|drive\.google\.com|wetransfer\.com|github\.com|www\.youtube\.com|www\.songsterr\.com|www\.ultimate-guitar\.com)\b)/;
  if (typeof target === 'string' && (allowed.test(target) || target.startsWith('whatsapp:'))) {
    shell.openExternal(target);
    return true;
  }
  return false;
});

// ---------- Updates über GitHub Releases ----------
function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }

function setupUpdater() {
  try {
    autoUpdater = require('electron-updater').autoUpdater;
  } catch (e) {
    autoUpdater = null;
    return;
  }
  autoUpdater.autoDownload = true; // Updates laden still im Hintergrund
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => send('update:status', { state: 'checking' }));
  autoUpdater.on('update-available', (info) => send('update:status', { state: 'available', version: info.version, notes: info.releaseNotes || '' }));
  autoUpdater.on('update-not-available', (info) => send('update:status', { state: 'none', version: info && info.version }));
  autoUpdater.on('download-progress', (p) => send('update:status', { state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => send('update:status', { state: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => send('update:status', { state: 'error', message: String(err && err.message || err) }));

  if (app.isPackaged) {
    // beim Start still nachsehen, ob es was Neues gibt
    setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 4000);
  }
}

ipcMain.handle('update:check', async () => {
  if (!app.isPackaged) return { state: 'dev' };
  if (!autoUpdater) return { state: 'error', message: 'Updater nicht verfügbar' };
  try { await autoUpdater.checkForUpdates(); return { state: 'started' }; }
  catch (e) { return { state: 'error', message: String(e.message || e) }; }
});

ipcMain.handle('update:download', async () => {
  if (!autoUpdater) return false;
  try { await autoUpdater.downloadUpdate(); return true; }
  catch (e) { send('update:status', { state: 'error', message: String(e.message || e) }); return false; }
});

ipcMain.handle('update:install', () => {
  if (autoUpdater) setImmediate(() => autoUpdater.quitAndInstall(true, true)); // still installieren, danach neu starten
  return true;
});
