// Inne i husen: portar till trapphus och lägenheter, och möblerade bottenvåningar bakom hål i väggarna.
// Alla som bor här är vuxna.
import * as THREE from 'three';
import { Build } from './rooms.js';

const R = Math.random, pick = a => a[R() * a.length | 0];

export class Inside {
  constructor(g) { this.g = g; this.doors = new Map(); this.homes = new Map(); this.text = null; this.t = 0; this.port = null; fetch('text/boende.json').then(r => r.json()).then(j => { this.text = j; }); this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, emissive: '#000000' }); }
  say(p, key) { if (this.text) this.g.ui.bubble(p, pick(this.text[key]), 3.2); }

  // ---- portar
  /** Husets portar, på samma ställen som de ritade trappstenarna. */
  ports(s) {
    let d = this.doors.get(s); if (d) return d; d = []; this.doors.set(s, d);
    if (s.b.s !== 'apt' || s.b.m || s.foot >= 0) return d;
    const ring = s.rings[0], lens = ring.map((a, i) => { const c = ring[(i + 1) % ring.length]; return Math.hypot(c[0] - a[0], c[1] - a[1]); }), i = lens.indexOf(Math.max(...lens)), a = ring[i], c = ring[(i + 1) % ring.length], L = lens[i], n = Math.round(L / 2.9);
    for (let e = (n >> 1) % 6; e < n; e += 6) {
      const u = (e + .5) / n, x = a[0] + (c[0] - a[0]) * u, y = a[1] + (c[1] - a[1]) * u; let nx = -(c[1] - a[1]) / L, ny = (c[0] - a[0]) / L;
      if (this.g.inside(s.rings, x + nx * .5, y + ny * .5)) { nx = -nx; ny = -ny; }
      d.push({ s, x: x + nx * .8, z: -(y + ny * .8), key: `${Math.round(x)},${Math.round(-y)}` });
    }
    return d;
  }
  nearPort() {
    const g = this.g, p = g.pos; if (g.car || g.rooms.cur) return null;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const s of g.roofs.at(p.x + dx * 2, p.z + dz * 2)) for (const q of this.ports(s)) if (Math.hypot(q.x - p.x, q.z - p.z) < 1.5 && Math.abs(p.y - s.b.z) < 2) return q;
    return null;
  }
  hint() { return this.port && !this.g.car ? 'Gå in i porten' : ''; }
  use() {
    const q = this.nearPort(); if (!q) return false; const g = this.g;
    if (g.destruct.ruinedAt(q.x, q.z)) { g.toast('Huset har rasat'); return true; }
    g.rooms.enter(`trapp:${q.key}.1.${Math.max(2, Math.min(6, q.s.b.f || 3))}`, [q.x, q.z]); return true;
  }

  // ---- möbler bakom hålen
  furnish(H) {
    const g = this.g, s = H.s, spots = [];
    for (const w of s.walls) {
      if (!w.gaps || spots.length >= 3) continue;
      const ex = w[2] - w[0], ez = w[3] - w[1], L = Math.hypot(ex, ez), u = (w.gaps[0][0] + w.gaps[0][1]) / 2 / L; let nx = -ez / L, nz = ex / L;
      const x = w[0] + ex * u, z = w[1] + ez * u; if (!g.destruct.within(s, x + nx * .5, z + nz * .5)) { nx = -nx; nz = -nz; }
      const at = [x + nx * 3, z + nz * 3]; if (![[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].every(([a, b]) => g.destruct.within(s, at[0] + a, at[1] + b))) continue;
      if (spots.some(o => Math.hypot(o.x - at[0], o.z - at[1]) < 3.5)) continue;
      spots.push({ x: at[0], z: at[1], nx, nz, tx: -nz, tz: nx });
    }
    if (!spots.length) return null;
    const B = new Build(), y = s.b.z + .25, seed = Math.abs(Math.round(spots[0].x * 7 + spots[0].z * 13)), cloth = ['#46607a', '#6d2a2a', '#4a6a44', '#8a6a3a'][seed % 4];
    spots.forEach((o, k) => {
      // lådor längs väggens riktning (a) och inåt i huset (b)
      const box = (a, b, w, h, d, color, up = 0) => { const x = o.x + o.tx * a + o.nx * b, z = o.z + o.tz * a + o.nz * b, sw = Math.abs(o.tx) > .7; B.box(x, y + up, z, sw ? w : d, h, sw ? d : w, color); };
      box(0, -.2, 2.4, .01, 1.8, '#7d3b34'); // matta
      if ((seed + k) % 3 === 0) { box(0, .7, 2, .42, .8, cloth); box(0, 1.05, 2, .5, .2, cloth, .42); box(0, -.5, 1, .06, .55, '#6b4a2f', .4); box(0, -.5, .1, .4, .1, '#2a2a2a'); box(1.5, .2, .06, 1.6, .06, '#2a2a2a'); box(1.5, .2, .3, .3, .3, '#f3d98a', 1.6); }
      else if ((seed + k) % 3 === 1) { box(-.4, .7, 1.5, .45, 2, '#6b4a2f'); box(-.4, .7, 1.45, .14, 1.9, '#d9d4c8', .45); box(-.4, 1.4, 1.2, .1, .4, '#f4f1ea', .59); box(1.2, .9, .6, 1.8, .55, '#8a6a48'); box(-1.4, 1.2, .5, .55, .4, '#8a6a48'); }
      else { box(-.7, 1.1, 1, .9, .6, '#d8d5cc'); box(.4, 1.1, 1, .9, .6, '#d8d5cc'); box(1.35, 1.1, .7, 2, .65, '#eceeed'); box(-.2, -.4, 1.2, .06, .8, '#8a6a48', .72); box(-.2, -.4, .12, .72, .12, '#2a2a2a'); for (const q of [-1, 1]) { box(q * .8 - .2, -.4, .45, .45, .45, '#3b3b3f'); } box(-.6, -.4, .12, .14, .12, '#c8577a', .78); }
    });
    const m = new THREE.Mesh(B.geometry(), this.mat); m.receiveShadow = true; g.group.add(m);
    const o = spots[0], px = o.x + o.tx * 1.7, pz = o.z + o.tz * 1.7, sex = seed % 2;
    const who = g.fight.spawn(px, pz, { team: 'boende', weapon: 'fist', foe: null, neutral: true, keep: true, far: 1e9, sex, y, cash: 60, hp: 60 }); who.y = y; who.look[3] = 0;
    who.yaw = Math.atan2(o.nz, -o.nx); who.act = (p, dt) => this.resident(p, dt, y);
    return { mesh: m, who, spots, shout: 0, y };
  }
  resident(p, dt, y) {
    const g = this.g, me = g.pos, d = Math.hypot(me.x - p.x, me.z - p.z); p.y = y; p.gait = 0;
    if (d < 14) p.yaw = Math.atan2(-(me.z - p.z), me.x - p.x);
    p.wave = d < 9 ? .5 + Math.sin(g.time * 9 + p.phase) * .5 : 0; // viftar upprört
    if (d < 9 && g.time > (p.cry || 0)) { p.cry = g.time + 4 + R() * 3; this.say(p, 'hål'); g.sound.voice('prat', p, p.sex ? 1.6 : 1.1); }
  }
  clear(H) {
    const E = this.homes.get(H); if (!E) return; const g = this.g;
    g.group.remove(E.mesh); E.mesh.geometry.dispose(); const i = g.life.folk.indexOf(E.who); if (i >= 0) g.life.folk.splice(i, 1); const j = g.fight.fighters.indexOf(E.who); if (j >= 0) g.fight.fighters.splice(j, 1); this.homes.delete(H);
  }
  reset() { for (const H of [...this.homes.keys()]) this.clear(H); }
  update(dt) {
    const g = this.g;
    if ((this.t -= dt) > 0) return; this.t = .4;
    this.port = this.nearPort();
    for (const H of g.destruct.open) if (!this.homes.has(H) && !H.ruin && H.s.b.s !== 'shed' && H.s.b.s !== 'industry' && this.homes.size < 4) { const E = this.furnish(H); if (E) this.homes.set(H, E); }
    for (const H of [...this.homes.keys()]) if (!g.destruct.open.has(H) || H.ruin || H.s.gone) this.clear(H);
    const light = g.day % 24; this.mat.emissive.setScalar(light < 6 || light > 20 ? .06 : .015);
  }
}
