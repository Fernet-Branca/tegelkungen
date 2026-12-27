// Spelets eget fönster. Kör samma filer som servern visar, men utan webbläsare, flikar och nätverk.
const { app, BrowserWindow, protocol, session, shell, Menu } = require('electron');
const path = require('path'), fs = require('fs');

const ROOT = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.bin': 'application/octet-stream' };

// det starka grafikkortet i datorer med två, och ingen strypning i bakgrunden
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-component-update');
app.setAppUserModelId('skarpnack.3d');
protocol.registerSchemesAsPrivileged([{ scheme: 'spel', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
let win, update;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  protocol.handle('spel', async req => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url).pathname));
    if (!file.startsWith(ROOT + path.sep)) return new Response('Nej', { status: 403 });
    try { return new Response(await fs.promises.readFile(file), { headers: { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' } }); } catch { return new Response('Finns inte', { status: 404 }); }
  });
  session.defaultSession.setPermissionRequestHandler((w, p, ok) => ok(['pointerLock', 'fullscreen', 'clipboard-sanitized-write'].includes(p)));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1600, height: 900, minWidth: 800, minHeight: 500, show: false, backgroundColor: '#16241b', title: 'Tegelkungen', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
  // versionen syns i fönstrets namn, så att man vet vad man kör
  win.on('page-title-updated', e => e.preventDefault());
  win.setTitle(`Tegelkungen – version ${JSON.parse(fs.readFileSync(path.join(__dirname, 'version.json'), 'utf8')).version}`);
  // genvägen i spelmappen
  if (process.platform === 'win32' && ['Tegelkungen.exe', 'Skarpnack 3D.exe'].includes(path.basename(process.execPath))) {
    const root = path.join(__dirname, '..');
    if (shell.writeShortcutLink(path.join(root, 'Tegelkungen.lnk'), { target: process.execPath, cwd: path.dirname(process.execPath), icon: path.join(__dirname, 'icon.ico'), iconIndex: 0 })) for (const n of ['Skarpnack 3D.lnk', 'Skarpnäck 3D.lnk']) fs.rmSync(path.join(root, n), { force: true });
  }
  win.once('ready-to-show', () => { win.maximize(); win.show(); update(); });
  update = require('./uppdatera.js')(win);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('spel://')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11' || (k.alt && k.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (k.key === 'F9') update(true);
    if (k.key === 'F12') win.webContents.toggleDevTools();
  });
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit') win.reload(); });
  win.loadURL('spel://spelet/index.html' + (process.env.SPEL_FRAGA || ''));
});
app.on('window-all-closed', () => app.quit());
