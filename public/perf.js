// Prestandaruta (P), dynamisk upplösning och mätrunda (B). Mäter processor och grafikkort var för sig.
import { seen } from './cull.js';

const $ = id => document.getElementById(id), avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const at = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] || 0;

export class Perf {
  constructor(renderer, scene, groups) {
    this.r = renderer; this.scene = scene; this.groups = groups; this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.wait = []; this.free = []; this.gpu = {}; this.cpu = {};
    const d = this.gl.getExtension('WEBGL_debug_renderer_info'); this.card = d ? this.gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'okänt';
    /** Ritar processorn all grafik? Då hjälper inga inställningar. */
    this.software = /swiftshader|llvmpipe|basic render|software/i.test(this.card);
    this.weak = /intel|uhd|iris|mali|adreno|vega \d\b|radeon\(tm\) graphics/i.test(this.card) && !/\barc\b/i.test(this.card);
    this.times = []; this.work = []; this.load = {}; this.on = false; this.run = null;
  }

  /** Tidtagning av en del av processorarbetet. */
  begin() { this.t0 = this.t1 = performance.now(); }
  mark(name) { const t = performance.now(); this.cpu[name] = (this.cpu[name] || 0) * .95 + (t - this.t1) * .05; this.t1 = t; }
  /** Tidtagning på grafikkortet, svaret kommer några bildrutor senare. */
  gpuStart(name) { if (!this.ext || this.q || this.wait.length > 24) return; this.q = this.free.pop() || this.gl.createQuery(); this.q.name = name; this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); }
  gpuEnd() { if (!this.q) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push(this.q); this.q = null; }

  frame(ms) {
    const gl = this.gl;
    this.times.push(ms); this.work.push(performance.now() - this.t0);
    if (this.times.length > 240) { this.times.shift(); this.work.shift(); }
    while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.wait.shift(), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) this.gpu[q.name] = (this.gpu[q.name] ?? v) * .9 + v * .1;
      this.free.push(q);
    }
    if (this.run) this.record(ms);
    if (this.on && performance.now() - (this.shown || 0) > 500) { this.shown = performance.now(); this.show(); }
  }
  get gpuMs() { const v = Object.values(this.gpu); return v.length ? v.reduce((a, b) => a + b) : null; }

  inView(m) { const b = m.geometry.boundingSphere; if (!m.frustumCulled || !b) return true; const e = m.matrixWorld.elements; return seen(b.center.x + e[12], b.center.y + e[13], b.center.z + e[14], b.radius); }

  /** Trianglar som ritas per grupp, de största först. */
  heavy() {
    const out = [];
    for (const [name, o] of Object.entries(this.groups)) {
      let n = 0;
      o.traverseVisible(m => { const g = m.geometry; if (!g || (m.isInstancedMesh && !m.count)) return; const c = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count); n += c / 3 * (m.isInstancedMesh ? m.count : g.isInstancedBufferGeometry ? g.instanceCount : this.inView(m) ? 1 : 0) * (g.isInstancedBufferGeometry && !this.inView(m) ? 0 : 1); });
      out.push([name, n]);
    }
    return out.sort((a, b) => b[1] - a[1]);
  }

  numbers() {
    const ms = avg(this.times), i = this.stats?.() || {}, m = performance.memory;
    return { fps: 1000 / ms, ms, worst: at(this.times, .99), cpu: avg(this.work), gpu: this.gpuMs, ...i, mb: m ? m.usedJSHeapSize / 1e6 : null, tex: this.r.info.memory.textures, geo: this.r.info.memory.geometries };
  }

  verdict(n) {
    if (this.software) return 'Processorn ritar grafiken! Slå på ”grafikacceleration” i webbläsarens inställningar.';
    if (n.fps > 57) return 'Flyter bra';
    if (n.gpu !== null && n.gpu > n.cpu) return 'Grafikkortet bromsar';
    return n.cpu > 12 ? 'Processorn bromsar' : n.worst > 40 ? 'Enstaka hack' : n.gpu === null ? 'Troligen grafikkortet' : 'Skärmens takt eller annat program bromsar';
  }

  show() {
    const n = this.numbers(), f = (v, d = 1) => (v === null || v === undefined ? '–' : v.toLocaleString('sv-SE', { maximumFractionDigits: d, minimumFractionDigits: d })), list = (o, k = 4) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k).map(([a, b]) => `  ${a.padEnd(15)}${f(b).padStart(7)} ms`).join('\n');
    $('perf').textContent = `${f(n.fps, 0)} bilder/s   ${this.verdict(n)}
Bildtid         ${f(n.ms)} ms (sämsta 1 %: ${f(n.worst)})
Processor       ${f(n.cpu)} ms
${list(this.cpu)}
Grafikkort      ${f(n.gpu)} ms
${list(this.gpu)}
Draw calls      ${f(n.calls, 0)}
Trianglar       ${f(n.triangles / 1000, 0)} tusen
${this.heavy().slice(0, 4).map(([a, b]) => `  ${a.padEnd(15)}${f(b / 1000, 0).padStart(7)} tusen`).join('\n')}
Minne           ${f(n.mb, 0)} MB, ${n.tex} texturer, ${n.geo} modeller
Upplösning      ${n.res} (${f(n.scale * 100, 0)} %), ${n.quality}
Laddning        ${f(this.load.total / 1000)} s
${this.card.slice(0, 60)}
P stänger, B startar mätrunda`;
  }
  toggle() { this.on = $('perf').hidden; $('perf').hidden = !this.on; if (this.on) this.show(); }

  // ---- mätrunda: samma färd varje gång, så att siffror går att jämföra
  startRun(move, seconds, done) { this.run = { move, seconds, done, t: -1.5, ms: [], work: [], gpu: [], tri: 0, calls: 0 }; }
  record(ms) {
    const r = this.run; r.t += ms / 1000; r.move(Math.min(1, Math.max(0, r.t / r.seconds)));
    if (r.t < 0) return;
    r.ms.push(ms); r.work.push(this.work.at(-1)); if (this.gpuMs) r.gpu.push(this.gpuMs);
    const s = this.stats(); r.tri = Math.max(r.tri, s.triangles); r.calls = Math.max(r.calls, s.calls);
    if (r.t < r.seconds) return;
    this.run = null;
    const n = this.numbers();
    r.done({ 'Bilder/s i snitt': (1000 / avg(r.ms)).toFixed(0), 'Bilder/s, sämsta 1 %': (1000 / at(r.ms, .99)).toFixed(0), 'Längsta hack': Math.max(...r.ms).toFixed(0) + ' ms', 'Hack över 33 ms': r.ms.filter(v => v > 33.4).length, 'Processor': avg(r.work).toFixed(1) + ' ms',
      'Grafikkort (mätt)': r.gpu.length ? avg(r.gpu).toFixed(1) + ' ms' : 'går inte att mäta', 'Trianglar, mest': Math.round(r.tri / 1000) + ' tusen', 'Draw calls, mest': r.calls, 'Upplösning': `${n.res} (${Math.round(n.scale * 100)} %)`, 'Kvalitet': n.quality, 'Laddningstid': (this.load.total / 1000).toFixed(1) + ' s', 'Minne': n.mb ? n.mb.toFixed(0) + ' MB' : '–', 'Grafikkort': this.card });
  }
}

/** Håller bildfrekvensen genom att ändra upplösningen i steg. Säger till när det inte räcker. */
export class Pacer {
  constructor(set, tooSlow) { this.set = set; this.tooSlow = tooSlow; this.scale = 1; this.reset(); }
  reset() { this.n = this.sum = this.good = this.bad = 0; this.rest = 1.5; }
  update(ms, cpu, gpu) {
    if (ms > 250) return; // fliken var dold
    if ((this.rest -= ms / 1000) > 0) return;
    this.n++; this.sum += ms;
    if (this.sum < 700) return;
    const mean = this.sum / this.n; this.n = this.sum = 0;
    if (mean > 18.2 && gpu !== null && gpu < 9 && cpu < 9) return; // något annat håller takten nere, t.ex. skärmen eller strömsparläge
    if (mean > 18.2) {
      this.good = 0;
      const bound = cpu > mean * .75 && !(gpu > cpu); // processorn är flaskhalsen: lägre upplösning hjälper inte
      if (!bound && this.scale > .56) { if (this.tried) { this.cap = this.scale - .01; this.capT = 40; this.tried = false; } this.go(Math.max(.55, this.scale * Math.max(.75, Math.sqrt(16.2 / mean)))); this.bad = 0; }
      else if (mean > 21 && ++this.bad >= 3) { this.bad = 0; this.tooSlow(); }
    } else {
      this.bad = 0; this.good++; this.tried = false; this.capT = (this.capT || 0) - 1; if (this.capT < 0) this.cap = 1;
      const room = gpu === null ? this.good > 7 : gpu < 11 && this.good > 3;
      if (this.scale < Math.min(1, this.cap ?? 1) && room) { this.good = 0; this.tried = true; this.go(Math.min(1, this.cap ?? 1, this.scale * 1.12)); }
    }
  }
  go(s) { this.scale = Math.round(s * 50) / 50; this.rest = .4; this.set(this.scale); }
}
