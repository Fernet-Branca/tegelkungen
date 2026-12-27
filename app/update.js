// Söker efter en nyare version på GitHub, frågar, och hämtar bara de filer som ändrats.
// En version är nyare när "version" i app/version.json är högre än den som finns här.
const path = require('path'), fs = require('fs'), crypto = require('crypto');

const blobSha = data => crypto.createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
// startfilen ligger med LF på GitHub men måste ha CRLF på datorn, annars läser cmd fel
const isBat = p => /\.bat$/i.test(p);
const asStored = (p, data) => isBat(p) ? Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : data;
const asLocal = (p, data) => isBat(p) ? Buffer.from(asStored(p, data).toString('latin1').replace(/\n/g, '\r\n'), 'latin1') : data;
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
// mappar som hör till datorn, inte till spelet, och sökvägar som pekar ut ur spelmappen
const safe = p => !/^(\.git|\.spel|\.node)(\/|$)/i.test(p) && !/[\\:]/.test(p) && !p.split('/').some(s => s === '..' || s === '');

/** fetch(url, {headers, signal}), token kan vara tom. Kastar fel med .status när GitHub säger nej. */
function github(fetch, repo, token) {
  const get = async (what, raw) => {
    const headers = { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'User-Agent': 'spel-uppdatering', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const open = what.startsWith('raw:');
    const res = await fetch(open ? `https://raw.githubusercontent.com/${repo}/${what.slice(4)}` : `https://api.github.com/repos/${repo}/${what}`, { headers, cache: 'no-store', signal: AbortSignal.timeout(raw ? 120000 : 15000) });
    if (!res.ok) throw Object.assign(new Error(`GitHub svarade ${res.status}`), { status: res.status });
    return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
  };
  get.open = !token;
  return get;
}

/** Finns något nyare? Ger null, eller { version, nytt, files } med filerna som skiljer sig. */
async function look(dir, get, branch) {
  const commit = await get(`commits/${encodeURIComponent(branch)}`);
  const tree = await get(`git/trees/${commit.commit.tree.sha}?recursive=1`);
  if (tree.truncated) throw new Error('Fillistan blev för lång');
  const info = tree.tree.find(f => f.path === 'app/version.json');
  if (!info) return null;
  const there = JSON.parse(await get(`git/blobs/${info.sha}`, true)), here = readJson(path.join(dir, 'app/version.json'));
  if (!(there.version > here.version)) return null;
  const files = tree.tree.filter(f => f.type === 'blob' && safe(f.path)).filter(f => {
    try { return blobSha(asStored(f.path, fs.readFileSync(path.join(dir, f.path)))) !== f.sha; } catch { return true; }
  });
  return { version: there.version, nytt: String(there.nytt || ''), files, commit: commit.sha };
}

/** Hämtar allt först och byter sedan filerna. Går något fel ligger den gamla versionen kvar. */
async function install(dir, get, found, progress = () => {}) {
  const stage = path.join(dir, '.spel', 'ny'), old = path.join(dir, '.spel', 'forra');
  for (const d of [stage, old]) fs.rmSync(d, { recursive: true, force: true });
  // versionsfilen sist: avbryts bytet erbjuds uppdateringen igen
  const files = [...found.files].sort((a, b) => (a.path === 'app/version.json') - (b.path === 'app/version.json'));
  let done = 0;
  for (const f of files) {
    const data = await get(get.open && found.commit ? `raw:${found.commit}/${f.path.split('/').map(encodeURIComponent).join('/')}` : `git/blobs/${f.sha}`, true);
    if (blobSha(data) !== f.sha) throw new Error(`Filen ${f.path} kom fram skadad`);
    const to = path.join(stage, f.path);
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, asLocal(f.path, data));
    progress(++done / files.length);
  }
  const swapped = [];
  try {
    for (const f of files) {
      const to = path.join(dir, f.path), keep = path.join(old, f.path), had = fs.existsSync(to);
      if (had) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.copyFileSync(to, keep); }
      swapped.push({ to, keep, had });
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(stage, f.path), to);
    }
  } catch (e) {
    for (const s of swapped.reverse()) try { if (s.had) fs.copyFileSync(s.keep, s.to); else fs.rmSync(s.to, { force: true }); } catch {}
    throw e;
  }
  fs.rmSync(stage, { recursive: true, force: true });
}

module.exports = { look, install, github, blobSha, safe };
