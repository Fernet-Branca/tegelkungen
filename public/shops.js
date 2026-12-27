// Butiksfronter för kartans riktiga butiker och krogar: skylt, skyltfönster, dörr och markis. Ett enda ritanrop.
import * as THREE from 'three';
import { atmos } from './shaders.js';

const SHOP = /\bica\b|hemköp|coop|pizz|sushi|grill|krog|restaurang|caf[eé]|kafe|salong|salon|frisör|apotek|blomm|livs|direkten|kiosk|thai|wok|pok[eé]|burger|\bpub\b|bar\b|tand|dental|bibliotek|vårdcentral|kemtvätt|market|bageri|glas|bikes?\b|vintage|tapas|caprese|hudvård|beauty|massage|picadeli|delikatess|mäklar|apoteket|vår affär|paradiset|smak /i;
const NOT = /parkering|förskola|förening|garage|basketplan|redovisning|entreprenad|klubb\b/i;
const KIND = n => /ica|hemköp|coop|livs|market|direkten|picadeli|delikatess|kiosk|affär/i.test(n) ? 0 : /pizz|sushi|grill|krog|restaurang|caf|kafe|thai|wok|pok|burger|pub|bar\b|tapas|caprese|bageri/i.test(n) ? 1 : /apotek|tand|dental|vård|hud|bibliotek/i.test(n) ? 2 : 3;
const BOARD = [['#c4161c', '#fff'], ['#0b6b34', '#fff'], ['#1d3f8f', '#fff'], ['#20242a', '#f4d35e'], ['#f2efe6', '#23262b'], ['#7a1f2b', '#f6e7c8'], ['#e8a317', '#1d1d1d']];
const COLS = 4, ROW = 72, W = 2048, H = 2048, SIGNS = 23 * COLS, IY = 1664; // fyra inredningar nedtill

function atlas(names) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  names.forEach((n, i) => { const x = (i % COLS) * 512, y = Math.floor(i / COLS) * ROW, k = KIND(n), [bg, fg] = BOARD[k === 0 ? (/coop|hemköp/i.test(n) ? 1 : 0) : k === 2 ? (/bibliotek/i.test(n) ? 2 : 4) : (i * 5 + 3) % BOARD.length]; g.fillStyle = bg; g.fillRect(x, y, 512, ROW); g.strokeStyle = '#0005'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, 508, ROW - 4); g.fillStyle = fg; g.font = `700 44px ${k === 1 ? 'Georgia, serif' : '"Segoe UI", Arial, sans-serif'}`; g.fillText(n.replace(/\s*[|(].*$/, ''), x + 256, y + ROW / 2 + 2, 490); });
  let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let v = 0; v < 4; v++) { // skyltfönster: rummet bakom rutan
    const x = v * 512, w = 512, h = H - IY, wall = ['#d9d4c8', '#7b4a33', '#cfdde0', '#b9a78e'][v];
    const s = g.createLinearGradient(0, IY, 0, H); s.addColorStop(0, '#fff6dd'); s.addColorStop(.18, wall); s.addColorStop(1, '#2a241f'); g.fillStyle = s; g.fillRect(x, IY, w, h);
    if (v === 0 || v === 2) for (let r = 0; r < 3; r++) { const y = IY + 105 + r * 80; g.fillStyle = '#4a4038'; g.fillRect(x + 20, y, w - 40, 8); for (let p = 30; p < w - 50; p += 14 + R() * 12) { const t = 20 + R() * 34; g.fillStyle = `hsl(${R() * 360},${v === 2 ? 20 : 60}%,${40 + R() * 35}%)`; g.fillRect(x + p, y - t, 10 + R() * 8, t); } }
    else { for (let l = 0; l < 3; l++) { g.strokeStyle = '#222'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 90 + l * 165, IY); g.lineTo(x + 90 + l * 165, IY + 80); g.stroke(); g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(x + 90 + l * 165, IY + 95, 20, 0, 7); g.fill(); g.fillStyle = '#3b2a1f'; g.fillRect(x + 40 + l * 165, IY + 275, 100, 12); g.fillRect(x + 85 + l * 165, IY + 285, 10, 70); g.fillStyle = `hsl(${R() * 40},45%,${22 + R() * 20}%)`; g.beginPath(); g.arc(x + 62 + l * 165, IY + 225, 20, 0, 7); g.fill(); g.fillRect(x + 40 + l * 165, IY + 245, 44, 62); } }
    const gl = g.createLinearGradient(x, IY, x + w, H); gl.addColorStop(0, '#bfd6ee33'); gl.addColorStop(.45, '#bfd6ee05'); gl.addColorStop(.55, '#bfd6ee40'); gl.addColorStop(.7, '#bfd6ee08'); g.fillStyle = gl; g.fillRect(x, IY, w, h);
  }
  g.fillStyle = '#2b2e31'; g.fillRect(W - 40, IY - 40, 40, 40); // enfärgad ruta för karm och dörr
  g.fillStyle = '#8e2f2f'; g.fillRect(W - 80, IY - 40, 40, 40); g.fillStyle = '#2f5a46'; g.fillRect(W - 120, IY - 40, 40, 40);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
}

export function buildShops(world, ground) {
  const walls = [];
  for (const b of world.buildings) {
    if (b.m || b.h < 2.6 || b.s === 'shed') continue; const q = b.r[0], n = q.length / 2; let A = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1]; }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, x0 = q[i * 2] / 10, z0 = -q[i * 2 + 1] / 10, x1 = q[j * 2] / 10, z1 = -q[j * 2 + 1] / 10, L = Math.hypot(x1 - x0, z1 - z0); if (L < 3.4) continue; const ux = (x1 - x0) / L, uz = (z1 - z0) / L, s = A > 0 ? 1 : -1; walls.push({ x0, z0, ux, uz, nx: -uz * s, nz: ux * s, L, b, used: [] }); }
  }
  const found = [], seen = new Set();
  for (const [name, x, y] of world.places) {
    if (!SHOP.test(name) || NOT.test(name) || seen.has(name) || found.length >= SIGNS) continue;
    const z = -y, near = walls.map(w => { const t = Math.max(0, Math.min(w.L, (x - w.x0) * w.ux + (z - w.z0) * w.uz)), px = w.x0 + w.ux * t, pz = w.z0 + w.uz * t; return { w, t, d: Math.hypot(px - x, pz - z) }; }).filter(c => c.d < 28).sort((a, b) => a.d - b.d);
    for (const { w, t } of near) { // närmsta vägg med ledig plats och fri mark framför
      const wide = Math.min(6.4, w.L - .4), at = Math.max(wide / 2 + .2, Math.min(w.L - wide / 2 - .2, t)), free = [0, 1, -1, 2, -2].map(k => at + k * (wide + .3)).find(a => a - wide / 2 > 0 && a + wide / 2 < w.L && !w.used.some(([p, r]) => Math.abs(p - a) < (r + wide) / 2 + .1));
      if (free === undefined) continue; const cx = w.x0 + w.ux * free, cz = w.z0 + w.uz * free, fx = cx + w.nx * 1.2, fz = cz + w.nz * 1.2;
      if (walls.some(o => o.b !== w.b && Math.abs((fx - o.x0) * o.nx + (fz - o.z0) * o.nz) < 1 && (fx - o.x0) * o.ux + (fz - o.z0) * o.uz > 0 && (fx - o.x0) * o.ux + (fz - o.z0) * o.uz < o.L)) continue;
      w.used.push([free, wide]); seen.add(name); found.push({ name, w, at: free, wide, x: fx, z: fz }); break;
    }
  }
  const seats = [], clear = (w, at, out) => { const x = w.x0 + w.ux * at + w.nx * out, z = w.z0 + w.uz * at + w.nz * out; return !walls.some(o => { const t = (x - o.x0) * o.ux + (z - o.z0) * o.uz; return o.b !== w.b && t > -1 && t < o.L + 1 && Math.abs((x - o.x0) * o.nx + (z - o.z0) * o.nz) < 1; }); };
  const pos = [], nor = [], uv = [], map = atlas(found.map(f => f.name));
  // en liten låda (bordsskiva, sits, ben) med samma textur som resten
  const box = (c, r, lo, hi, tex, deep = r) => { const u = (tex[0] + tex[2]) / 2 / W, v = 1 - (tex[1] + tex[3]) / 2 / H, K = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + a * r, c[1] + b * deep]), face = (V, n) => { for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...V[j]); nor.push(...n); uv.push(u, v); } };
    face(K.map(p => [p[0], hi, p[1]]), [0, 1, 0]); K.forEach((p, j) => { const q = K[(j + 1) % 4]; face([[p[0], lo, p[1]], [q[0], lo, q[1]], [q[0], hi, q[1]], [p[0], hi, p[1]]], [(p[0] + q[0]) / 2 - c[0] > .01 ? 1 : (p[0] + q[0]) / 2 - c[0] < -.01 ? -1 : 0, 0, (p[1] + q[1]) / 2 - c[1] > .01 ? 1 : (p[1] + q[1]) / 2 - c[1] < -.01 ? -1 : 0]); }); };
  found.forEach((f, i) => {
    const { w } = f, y0 = ground.height(f.x, f.z), k = KIND(f.name), half = f.wide / 2;
    // en fyrkant längs väggen: a, b meter från mitten, höjd lo–hi, ut ut meter; uvBox i pixlar
    const quad = (a, b, lo, hi, out, box, lean = 0) => { const P = (s, h, o) => [w.x0 + w.ux * (f.at + s) + w.nx * o, y0 + h, w.z0 + w.uz * (f.at + s) + w.nz * o], flip = w.ux * w.nz - w.uz * w.nx > 0 ? 1 : -1, [l, r] = flip > 0 ? [a, b] : [b, a], V = [P(l, lo, out + lean), P(r, lo, out + lean), P(r, hi, out), P(l, hi, out)], [u0, v0, u1, v1] = [box[0] / W, 1 - box[3] / H, box[2] / W, 1 - box[1] / H], U = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...V[j]); nor.push(w.nx, lean ? .8 : 0, w.nz); uv.push(...U[j]); } };
    const frame = [W - 32, IY - 32, W - 8, IY - 8], sign = [(i % COLS) * 512, Math.floor(i / COLS) * ROW, (i % COLS) * 512 + 512, Math.floor(i / COLS) * ROW + ROW], v = k === 0 ? 0 : k === 1 ? 1 : k === 2 ? 2 : 3, inside = [v * 512, IY, v * 512 + 512, H];
    quad(-half, half, .05, 2.4, .05, frame);
    const door = half - 1.15; quad(-half + .12, door - .12, .5, 2.28, .065, inside); quad(door, half - .12, .1, 2.25, .065, frame); quad(door + .12, half - .24, .3, 2.14, .075, [inside[0] + 180, IY, inside[0] + 330, H]);
    for (let s = -half + 1.7; s < door - .9; s += 1.6) quad(s, s + .06, .5, 2.28, .075, frame); // spröjs
    if (k === 1 && clear(w, f.at, 2.3)) for (const s of half > 2.6 ? [-1.5, 1] : [-.6]) { // uteservering: bord och två stolar
      const P = (a, o) => [w.x0 + w.ux * (f.at + s + a) + w.nx * o, w.z0 + w.uz * (f.at + s + a) + w.nz * o], wood = [W - 72, IY - 32, W - 48, IY - 8];
      box(P(0, 1.1), .34, y0 + .7, y0 + .74, frame); box(P(0, 1.1), .04, y0, y0 + .7, frame);
      for (const side of [-1, 1]) { const c = P(side * .62, 1.1); box(c, .21, y0 + .41, y0 + .46, wood); box(c, .03, y0, y0 + .41, frame); box(P(side * .82, 1.1), .03, y0 + .41, y0 + .92, wood, .2);
        seats.push([c[0], c[1], Math.atan2(w.uz * side, -w.ux * side)]); }
    }
    const sw = Math.min(half, 2.9); quad(-sw, sw, 2.42, 2.42 + Math.min(.5, sw * 2 * ROW / 512), .09, sign);
    if (k === 1 || (k === 3 && i % 2)) { const col = i % 2 ? [W - 72, IY - 32, W - 48, IY - 8] : [W - 112, IY - 32, W - 88, IY - 8]; quad(-half, half, 2.08, 2.38, .08, col, .8); }
  });
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(q, atmos(new THREE.MeshStandardMaterial({ map, emissive: '#fff', emissiveMap: map, emissiveIntensity: .12, roughness: .35, side: THREE.DoubleSide }), 'std'));
  mesh.shops = found.map(f => ({ name: f.name, x: f.x, z: f.z, nx: f.w.nx, nz: f.w.nz, kind: KIND(f.name) }));
  mesh.seats = seats;
  return mesh;
}
