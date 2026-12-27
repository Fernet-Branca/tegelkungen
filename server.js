// Liten statisk server utan beroenden. Lyssnar bara på den egna datorn.
const http = require('http'), fs = require('fs'), path = require('path'), { exec } = require('child_process');
const ROOT = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const URL_ = `http://localhost:${PORT}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.bin': 'application/octet-stream' };

// "node server.js --open" öppnar spelet i standardwebbläsaren
function openBrowser() {
  if (!process.argv.includes('--open')) return;
  const cmd = { win32: 'start ""', darwin: 'open' }[process.platform] || 'xdg-open';
  exec(`${cmd} "${URL_}"`, err => { if (err) console.log(`Kunde inte öppna webbläsaren. Gå till ${URL_} själv.`); });
}

function portBusy() {
  // Är det spelet som redan är igång räcker det att öppna webbläsaren.
  const fail = () => {
    console.error(`Port ${PORT} används av ett annat program. Välj en annan med miljövariabeln PORT.`);
    process.exit(1);
  };
  http.get({ host: '127.0.0.1', port: PORT, timeout: 3000 }, res => {
    let body = '';
    res.setEncoding('utf8').on('data', d => { body += d; }).on('end', () => {
      if (!body.includes('<title>Tegelkungen</title>')) return fail();
      console.log(`Spelet är redan igång på ${URL_}`);
      openBrowser();
    });
  }).on('timeout', fail).on('error', fail);
}

http.createServer((req, res) => {
  let file;
  try {
    file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  if (file === ROOT || file.endsWith(path.sep)) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Finns inte'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).on('error', e => {
  if (e.code === 'EADDRINUSE') return portBusy();
  console.error(e.message);
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Tegelkungen: ${URL_} (stäng fönstret eller tryck Ctrl+C för att avsluta)`);
  openBrowser();
});
