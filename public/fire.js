// Eld: brinner på husväggar, bilar, mark och träd, sprider sig, äter upp kuber och skadar den som står nära.
// Här finns också bensinstationen, vars pumpar smäller.
import * as THREE from 'three';
import { atmos } from './shaders.js';
import { inRing } from './destruct.js';
import { POSE } from './people.js';

const R = Math.random, MAX = 70, GEN = 5; // gen: så många led kan en eld sprida sig
export const STATION = [-187.9, -1398.1]; // St1 enligt kartan

export class Fire {
  constructor(g) { this.g = g; this.fires = []; this.tick = 0; this.station(); }

  /** Tänder en eld. o: { s (hus), car, tree, size, fuel, gen } */
  ignite(x, y, z, o = {}) {
    if (this.fires.length >= MAX) return null;
    for (const f of this.fires) if (Math.hypot(f.x - x, f.y - y, f.z - z) < 1.4 || o.car && f.car === o.car || o.tree && f.tree === o.tree) return null;
    const f = { x, y, z, size: .3, fuel: 45 + R() * 30, gen: 0, age: 0, eat: 1 + R(), spread: 4 + R() * 4, ...o };
    this.fires.push(f); return f;
  }
  /** Utåtriktningen från husväggen närmast punkten. */
  wallAt(s, x, z) {
    let best = null, m = 1e9;
    for (const w of s.walls) {
      const ex = w[2] - w[0], ez = w[3] - w[1], L = Math.hypot(ex, ez); if (L < .6) continue;
      const u = Math.max(0, Math.min(1, ((x - w[0]) * ex + (z - w[1]) * ez) / (L * L))), d = Math.hypot(w[0] + ex * u - x, w[1] + ez * u - z);
      if (d < m) { m = d; let nx = -ez / L, nz = ex / L; if (inRing(s.rings[0], w[0] + ex * u + nx * .5, -(w[1] + ez * u + nz * .5))) { nx = -nx; nz = -nz; } best = { w, u, L, px: w[0] + ex * u + nx * .25, pz: w[1] + ez * u + nz * .25, d }; }
    }
    return best;
  }
  /** Tänder på ett hus nära punkten. */
  house(s, x, y, z, o = {}) { const q = this.wallAt(s, x, z); return q && this.ignite(q.px, Math.min(y, s.eave - .5), q.pz, { ...o, s }); }
  /** Efter en smäll: det som står nära kan börja brinna. */
  blast(x, y, z, r, houses) {
    for (const s of houses) if (R() < .65) this.house(s, x, Math.max(y, this.g.ground.height(x, z) + .5), z);
    const floor = this.g.ground.height(x, z); if (y - floor < 2 && R() < .6) this.ignite(x + R() - .5, floor + .1, z + R() - .5, { fuel: 8 + R() * 8, gen: GEN - 2 });
  }
  /** Vatten på elden. */
  douse(x, z, r, power) { for (const f of this.fires) if (Math.hypot(f.x - x, f.z - z) < r) { f.size -= power; f.wet = this.g.time; if (f.size <= 0) f.fuel = 0; } }
  clear() { this.fires = []; for (const p of this.pumps) this.pump(p, true); }

  spreadFrom(f) {
    const g = this.g, gen = f.gen + 1; if (gen > GEN) return;
    if (f.s && !g.destruct.damaged.get(f.s)?.ruin) { // längs väggen och uppåt
      const a = R() * 6.283, x = f.x + Math.cos(a) * 1.8, z = f.z + Math.sin(a) * 1.8, floor = g.ground.height(x, z);
      this.house(f.s, x, Math.max(floor + .4, f.y + (R() - .25) * 2.4), z, { gen });
    }
    if (R() < .45) for (const t of g.walls.at(f.x, f.z)) if (t.house && t.house !== f.s && g.destruct.distance(t.house, f.x, f.z) < 2) { this.house(t.house, f.x, f.y, f.z, { gen }); break; }
    for (const p of g.posts.at(f.x, f.z)) {
      const d = Math.hypot(p[0] - f.x, p[1] - f.z); if (d > 3.2 || !p[2]) continue;
      if (p.tree && R() < .3) this.ignite(p[0], g.ground.height(p[0], p[1]) + 2.5, p[1], { tree: p, gen, fuel: 16 });
      else if (p.barrel) g.destruct.ignite(p, 1.5);
      else if (p.pump) this.hitPump(p);
    }
    if (R() < .35) { const a = R() * 6.283, x = f.x + Math.cos(a) * 1.7, z = f.z + Math.sin(a) * 1.7, floor = g.ground.height(x, z); if (f.y - floor < 1.2 && !g.life.indoors(x, z)) this.ignite(x, floor + .1, z, { gen: gen + 1, fuel: 6 + R() * 6 }); }
  }

  update(dt) {
    const g = this.g, me = g.pos, fx = g.fx, slow = (this.tick += dt) > .5; if (slow) this.tick = 0;
    for (let i = this.fires.length; i-- > 0;) {
      const f = this.fires[i]; f.age += dt; f.fuel -= dt; const wet = g.time - (f.wet ?? -9) < 1;
      if (f.car) { f.x = f.car.x; f.y = f.car.y + .9; f.z = f.car.z; }
      if (!wet) f.size = Math.min(1, f.size + dt * .09);
      if (f.fuel <= 0 || f.size <= 0 || f.s && g.destruct.damaged.get(f.s)?.ruin && R() < dt * .3) {
        if (f.tree && f.fuel <= 0 && f.size > .3 && f.tree[2]) g.destruct.fell(f.tree);
        fx.smoke(f.x, f.y, f.z, .3, .9, 1.2); this.fires.splice(i, 1); continue;
      }
      const d = Math.hypot(f.x - me.x, f.z - me.z);
      if (d < 260) { // lågor och rök
        const near = d < 90 ? 1 : .4;
        if (R() < dt * 32 * f.size * near + dt * 3) fx.fire(f.x, f.y - .1 + R() * f.size * .5, f.z, .9 + f.size * 1.4);
        if (R() < dt * 5 * near) fx.smoke(f.x, f.y + 1.2, f.z, .06 + R() * .1, 1 + f.size * 1.4, 2.6);
        if (R() < dt * 2 * f.size * near) fx.add(f.x, f.y, f.z, { vx: (R() - .5) * 1.5, vy: 2 + R() * 2, vz: (R() - .5) * 1.5, size: .03, life: 1.2, c: [8, 3.5, .8], glow: 1 });
      }
      if (f.s && (f.eat -= dt * (wet ? 0 : 1)) < 0) { f.eat = 3 + R() * 2; if (f.size > .45) g.destruct.hit(f.s, f.x, f.y + (R() - .3), f.z, .45 + f.size * .45, 0, true); }
      if (!wet && f.size > .7 && (f.spread -= dt) < 0) { f.spread = 5 + R() * 6; this.spreadFrom(f); }
      if (f.car && !f.car.boomed && R() < dt) g.fight.dent(f.car, 9, null);
      if (slow && f.size > .35) { // hettan
        const reach = .8 + f.size;
        if (Math.hypot(f.x - me.x, f.z - me.z) < reach && Math.abs(f.y - me.y - 1) < 2 && !g.car) g.fight.hurt(g, 5 * f.size, {});
        for (const p of g.life.folk) if (!(p.hp <= 0) && !p.hide && !p.fireproof && Math.hypot(f.x - p.x, f.z - p.z) < reach + .6) { g.fight.hurt(p, 6 * f.size, {}); p.flee = g.life.t + 6; p.from = [f.x, f.z]; }
      }
    }
    if (slow && this.fires.length) { g.life.scare(this.fires[0].x, this.fires[0].z, 14, 5); if (R() < .5) { const f = this.fires.reduce((a, b) => (Math.hypot(a.x - me.x, a.z - me.z) < Math.hypot(b.x - me.x, b.z - me.z) ? a : b)); if (Math.hypot(f.x - me.x, f.z - me.z) < 40) g.sound.crash(1, { x: f.x, y: f.y, z: f.z }); } }
    for (const p of this.pumps) if (!p.pump.alive && g.time > p.pump.at && Math.hypot(p[0] - me.x, p[1] - me.z) > 25 && !this.fires.some(f => Math.hypot(f.x - p[0], f.z - p[1]) < 12)) this.pump(p, true);
  }

  // ---- bensinstationen
  station() {
    const g = this.g, L = g.life, free = (x, z) => !L.indoors(x, z) && !g.walls.at(x, z).some(w => Math.hypot(w[0] - x, w[1] - z) < 2);
    const fits = (x, z) => { for (let i = -7; i <= 7; i += 3.5) for (let j = -5; j <= 5; j += 2.5) if (!free(x + i, z + j)) return false; return !L.roads.spots.some(s => s[2].k !== 'service' && Math.hypot(s[0] - x, s[1] - z) < 10); };
    let at = STATION; search: for (let d = 0; d < 80; d += 4) for (let a = 0; a < 6.28; a += d ? 3 / d : 9) { const x = STATION[0] + Math.cos(a) * d, z = STATION[1] + Math.sin(a) * d; if (fits(x, z)) { at = [x, z]; break search; } }
    this.at = at; const [cx, cz] = at, y = g.ground.height(cx, cz), group = new THREE.Group(); group.position.set(cx, y, cz); g.group.add(group);
    const mats = new Map(), mat = c => mats.get(c) || mats.set(c, atmos(new THREE.MeshStandardMaterial({ color: c, roughness: .55 }), 'std')).get(c);
    const box = (w, h, d, c, x, yy, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, yy, z); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    box(14, .08, 10, '#55575a', 0, .02, 0); box(12, .35, 7, '#e8e6e0', 0, 4.3, 0); box(12.1, .18, 7.1, '#c8102e', 0, 4.12, 0);
    const solid = (x, z, r, extra) => { const post = Object.assign([cx + x, cz + z, r], extra); g.posts.add(post, post[0] - 2.2, post[1] - 2.2, post[0] + 2.2, post[1] + 2.2); return post; };
    for (const x of [-5, 5]) for (const z of [-2.6, 2.6]) { box(.25, 4.2, .25, '#cfd0d2', x, 2.1, z); solid(x, z, .14); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const q = c.getContext('2d'); q.fillStyle = '#c8102e'; q.fillRect(0, 0, 256, 128); q.fillStyle = '#fff'; q.font = '900 88px Arial'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('St1', 128, 66);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, .2), mat('#c8102e')), face = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }); face.map.colorSpace = THREE.SRGBColorSpace;
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.15), face); p.position.set(0, 0, s * .11); p.rotation.y = s > 0 ? 0 : Math.PI; sign.add(p); }
    sign.position.set(-6.4, 4.4, 4.4); group.add(sign); box(.18, 3.8, .18, '#8b8d90', -6.4, 1.9, 4.4); solid(-6.4, 4.4, .12);
    this.pumps = [-2.6, 2.6].map(x => {
      box(1.6, .2, .9, '#8a8a86', x, .1, 0);
      const body = new THREE.Group(); body.position.set(x, .2, 0); group.add(body);
      for (const [w, h, d, col, yy] of [[.7, 1.5, .45, '#e8e6e0', .75], [.74, .35, .49, '#c8102e', 1.65], [.5, .3, .47, '#14161a', 1.15]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(col)); m.position.y = yy; m.castShadow = true; body.add(m); }
      return solid(x, 0, .5, { pump: { alive: true, body, at: 0 } });
    });
  }
  pump(p, alive) { p.pump.alive = alive; p.pump.lit = false; p.pump.body.visible = alive; p[2] = alive ? .5 : 0; }
  hitPump(p) {
    if (!p.pump?.alive || p.pump.lit) return; const g = this.g; p.pump.lit = true;
    g.destruct.later(.4 + R() * .4, () => {
      if (!p.pump.alive) return; this.pump(p, false); p.pump.at = g.time + 150; const y = g.ground.height(p[0], p[1]);
      g.destruct.shards(p[0], y + 1, p[1], '#e8e6e0', 30); g.destruct.shards(p[0], y + 1.6, p[1], '#c8102e', 14); g.fight.blast(p[0], y + .8, p[1], 'player', 9);
      for (let i = 0; i < 7; i++) { const a = i * 1.047 + R() * .2, r = i < 6 ? 2.6 : 0; this.ignite(p[0] + Math.cos(a) * r, y + .1, p[1] + Math.sin(a) * r, { fuel: 60 + R() * 25 }); }
      g.toast('Bensinpumpen exploderade!');
    });
  }
}
