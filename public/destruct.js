// Förstörelsen. Hus ser ut som vanligt tills de träffas; då lyfts huset ur stadens nät, byggs för sig med hål
// och går sönder i kuber. Blir det för trasigt rasar det till en hög, och hantverkare kommer och bygger upp det.
import * as THREE from 'three';
import { CUBE, colorOf } from './buildings.js';
import { body } from './drive.js';
import { atmos } from './shaders.js';
import { POSE } from './people.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DEBRIS = 1400, SHARD = .2;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
const footOf = b => (b.m ? b.z + b.m : b.b);
export const inRing = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > y) !== (ring[j][1] > y) && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };

export class Destruct {
  constructor(g) {
    this.g = g; this.houses3d = g.houses; this.damaged = new Map(); this.props = []; this.crews = []; this.bombs = []; this.next = 0; this.cool = 0;
    this.rockets = []; this.marks = []; this.fountains = []; this.fuses = []; this.timers = []; this.open = new Set(); this.inside = null; this.cube = new THREE.BoxGeometry(1, 1, 1); this.mat = atmos(new THREE.MeshStandardMaterial({ roughness: .95 }), 'kub');
    this.pool = Array.from({ length: DEBRIS }, () => ({ t: 0 })); this.mesh = this.instances(DEBRIS); this.mesh.count = 0; g.group.add(this.mesh);
    this.placeBarrels();
  }
  /** Röda gastunnor längs gårdsgator och parkeringar. De smäller om man skjuter eller kör på dem. */
  placeBarrels() {
    const g = this.g, at = []; let n = 0;
    for (const s of g.life.roads.spots) {
      if (s[2].k !== 'service' || n++ % 30) continue;
      const q = g.life.on(s[2], s[3], s[2].w / 2 + .7); if (g.life.indoors(q[0], q[2]) || at.some(a => Math.hypot(a[0] - q[0], a[2] - q[2]) < 70)) continue; at.push([q[0], q[1], q[2]]);
    }
    const geo = new THREE.CylinderGeometry(.27, .27, .9, 12), mesh = new THREE.InstancedMesh(geo, atmos(new THREE.MeshStandardMaterial({ color: '#b3231c', roughness: .5, metalness: .3 }), 'std'), Math.max(1, at.length)); mesh.frustumCulled = false; mesh.castShadow = true; g.group.add(mesh);
    this.barrels = at.map(([x, , z], i) => { const y = g.ground.height(x, z), post = Object.assign([x, z, .3], { barrel: { i, y, alive: true } }); g.posts.add(post, x - 2.2, z - 2.2, x + 2.2, z + 2.2); this.barrel(mesh, post, true); return post; });
    this.barrelMesh = mesh;
  }
  barrel(mesh, post, alive) { const b = post.barrel, s = alive ? 1 : 0; b.alive = alive; post[2] = alive ? .3 : 0; mesh.setMatrixAt(b.i, M.compose(V.set(post[0], b.y + .45, post[1]), Q.identity(), S.set(s, s, s))); mesh.instanceMatrix.needsUpdate = true; }
  ignite(post, delay = .05) { if (post.barrel?.alive && !post.barrel.lit) { post.barrel.lit = true; this.fuses.push({ post, t: delay }); } }
  instances(n) { const m = new THREE.InstancedMesh(this.cube, this.mat, n); m.setColorAt(0, C.set('#888')); m.frustumCulled = false; m.receiveShadow = true; return m; }

  // ---- träffar
  /** Lösa småkuber från en punkt, i husets färg, med fart utåt. */
  shards(x, y, z, color, n, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) {
      const k = this.next = (this.next + 1) % DEBRIS, p = this.pool[k];
      Object.assign(p, { t: 14 + R() * 10, x: x + (R() - .5) * .35, y: y + (R() - .5) * .35, z: z + (R() - .5) * .35, vx: vx + (R() - .5) * 3, vy: R() * 3, vz: vz + (R() - .5) * 3, a: R() * 6, b: R() * 6, s: SHARD * (.7 + R() * .7), still: false, fresh: true });
      this.mesh.setColorAt(k, C.set(color).multiplyScalar(.75 + R() * .5));
    }
    this.mesh.instanceColor.needsUpdate = true; this.mesh.count = DEBRIS; this.live = true;
  }
  within(s, x, z) { return inRing(s.rings[0], x, -z); }
  /** Räknar ut var i bottenvåningen hålen är stora nog att gå igenom. */
  passages(H) {
    const s = H.s, b = s.b, g = this.g; if (b.m && b.m > .5) return; // påbyggnader svävar ovanför
    const foot = b.m ? b.z + b.m : b.b; let any = false;
    s.walls.forEach((w, wi) => {
      const set = H.holes.get(wi); w.gaps = null; w.holes = set || null; w.foot = foot; if (!set) return;
      const L = Math.hypot(w[2] - w[0], w[3] - w[1]), cols = Math.ceil(L / CUBE); let from = -1;
      for (let c = 0; c <= cols; c++) {
        const u = Math.min(L, (c + .5) * CUBE) / L, floor = g.ground.height(w[0] + (w[2] - w[0]) * u, w[1] + (w[3] - w[1]) * u), q = Math.floor((floor - foot) / CUBE);
        const clear = c < cols && set.has(c + ',' + (q + 1)) && set.has(c + ',' + (q + 2)) && set.has(c + ',' + (q + 3));
        if (clear && from < 0) from = c; else if (!clear && from >= 0) { if (c - from >= 2) { (w.gaps ||= []).push([from * CUBE, c * CUBE]); any = true; } from = -1; }
      }
    });
    any ? this.open.add(H) : this.open.delete(H);
  }
  /** Ut genom närmaste vägg. */
  throwOut(s) {
    const g = this.g, p = g.pos; let best = null, m = 1e9;
    for (const w of s.walls) {
      const ex = w[2] - w[0], ez = w[3] - w[1], L = Math.hypot(ex, ez); if (L < 1) continue;
      const u = clamp(((p.x - w[0]) * ex + (p.z - w[1]) * ez) / (L * L), .1, .9), x = w[0] + ex * u, z = w[1] + ez * u, d = Math.hypot(p.x - x, p.z - z); if (d >= m) continue;
      let nx = -ez / L, nz = ex / L; if (this.within(s, x + nx * .4, z + nz * .4)) { nx = -nx; nz = -nz; } m = d; best = [x + nx, z + nz];
    }
    if (best) { const q = g.freeSpot(best[0], best[1], p.y, .45); p.set(q.x, g.floorAt(q.x, q.z, p.y + 1), q.z); g.vel.set(0, 0, 0); g.toast('Hantverkarna kör ut dig innan väggen stängs'); }
  }
  /** Golvhöjden om man står inne i ett hus man gått in i. */
  indoorFloor(x, z, feet) {
    for (const H of this.open) { const b = H.s.b; if (feet > b.z - 1.5 && feet < b.z + 2 && this.within(H.s, x, z)) return b.z + .25; }
    return null;
  }
  /** Följer om spelaren är inne: första person, och något att hitta. */
  visit() {
    const g = this.g; let s = null;
    if (!g.car && !g.rooms.cur) for (const H of this.open) if (this.within(H.s, g.pos.x, g.pos.z) && g.pos.y < H.s.b.z + 2.5) { s = H.s; break; }
    if (s && !this.inside) { if (!g.first) { g.first = true; this.autoFirst = true; } this.loot(s); }
    else if (!s && this.inside && this.autoFirst) { g.first = false; this.autoFirst = false; }
    this.inside = s;
  }
  loot(s) {
    const g = this.g, H = this.damaged.get(s); if (!H || H.looted) return; H.looted = true;
    const x = g.pos.x - Math.sin(g.aim.yaw) * 2, z = g.pos.z - Math.cos(g.aim.yaw) * 2, at = this.within(s, x, z) ? [x, z] : [g.pos.x + .6, g.pos.z + .6];
    g.fight.loot.push({ x: at[0], y: s.b.z + .25, z: at[1], cash: 150 + (R() * 750 | 0), ammo: R() < .25 ? 'pistol' : null, t: 0 });
    g.police.crime('inbrott', g.pos.x, g.pos.z);
  }
  state(s) {
    let H = this.damaged.get(s);
    if (!H) {
      const b = s.b; let total = 0, low = 0; for (const w of s.walls) { const n = Math.ceil(Math.hypot(w[2] - w[0], w[3] - w[1]) / CUBE); total += n * Math.ceil((s.eave - b.z) / CUBE); low += n * Math.min(6, Math.ceil((s.eave - b.z) / CUBE)); }
      H = { s, holes: new Map(), count: 0, low: 0, total: Math.max(1, total), lowTotal: Math.max(1, low), own: null, ruin: null, hitAt: this.g.time, dirty: false, color: colorOf(b) }; this.damaged.set(s, H);
    }
    return H;
  }
  /** Slår bort kuberna inom r meter från punkten på husets väggar. Ger antalet. */
  hit(s, x, y, z, r, push = 3, quiet) {
    const H = this.damaged.get(s); if (H?.ruin) return 0;
    const b = s.b, foot = footOf(b), rows = Math.ceil((s.eave - foot) / CUBE), lost = [];
    s.walls.forEach((w, wi) => {
      const ex = w[2] - w[0], ez = w[3] - w[1], L = Math.hypot(ex, ez); if (L < .3) return;
      const u = ((x - w[0]) * ex + (z - w[1]) * ez) / L, d = Math.abs((x - w[0]) * ez - (z - w[1]) * ex) / L; if (d >= r || u < -r || u > L + r) return;
      const rr = r * r - d * d, k = Math.sqrt(rr), cols = Math.ceil(L / CUBE);
      for (let c = Math.max(0, Math.floor((u - k) / CUBE)); c <= Math.min(cols - 1, Math.floor((u + k) / CUBE)); c++)
        for (let q = Math.max(0, Math.floor((y - foot - k) / CUBE)); q <= Math.min(rows - 1, Math.floor((y - foot + k) / CUBE)); q++) {
          const du = (c + .5) * CUBE - u, dy = foot + (q + .5) * CUBE - y; if (du * du + dy * dy > rr * (.6 + R() * .7)) continue;
          const h = foot + (q + .5) * CUBE; if (h < this.g.ground.height(w[0], w[1]) - .2) continue; // under mark
          lost.push([wi, c + ',' + q, h - b.z < 3, w[0] + ex / L * (c + .5) * CUBE, h, w[1] + ez / L * (c + .5) * CUBE]);
        }
    });
    let n = 0; const S_ = H || (lost.length ? this.state(s) : null); if (!S_) return 0;
    for (const [wi, key, low, px, py, pz] of lost) {
      let set = S_.holes.get(wi); if (!set) S_.holes.set(wi, set = new Set()); if (set.has(key)) continue; set.add(key); n++; if (low) S_.low++;
      if (n <= 90) this.shards(px, py, pz, S_.color, n <= 30 ? 3 : 1, (px - x) * push, (pz - z) * push);
    }
    if (!n) return 0;
    S_.count += n; S_.hitAt = this.g.time; S_.dirty = true; this.passages(S_); if (!quiet) this.g.sound.crash(3 + Math.min(12, n * .1), { x, y, z });
    for (let i = 0; i < Math.min(8, n); i++) this.g.fx.smoke(x, y, z, .45, .8, .5);
    // rasgränsen växer med huset, men långa huskroppar ska inte kräva tiotusentals kuber
    if (S_.count > clamp(S_.total * .16, 120, 750) || S_.low > clamp(S_.lowTotal * .35, 80, 420)) this.collapse(S_);
    return n;
  }
  /** Alla huskroppar vars vägg går genom punkten; delar de fasad måste båda få hål. */
  hitAt(first, x, y, z, r, push) {
    const all = new Set([first]); for (const w of this.g.walls.at(x, z)) if (w.house && w[5] > y - .5 && w[4] < y) { const ex = w[2] - w[0], ez = w[3] - w[1], t = clamp(((x - w[0]) * ex + (z - w[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(x - w[0] - ex * t, z - w[1] - ez * t) < .4) all.add(w.house); }
    for (const s of all) this.hit(s, x, y, z, r, push);
  }
  shot(w, p, W) { if (w?.house) this.hitAt(w.house, p[0], p[1], p[2], W.pellets ? .3 : W.melee ? .34 : W.dmg > 20 ? .42 : .32, 4); }
  /** En bil har slagit i något. hit: { v, what, x, y, z } */
  crash(c, hit) {
    const w = hit.what; if (this.g.time < (c.smashT || 0)) return;
    if (w.house) { if (hit.v > 5) { c.smashT = this.g.time + .25; this.hitAt(w.house, hit.x, hit.y, hit.z, clamp(hit.v * .11, .55, 2.6), 2); } }
    else if (w.fence) { if (hit.v > 5 && w[5] > -1e8) { this.shards(hit.x, hit.y, hit.z, '#8a8378', 16, c.vx * .4, c.vz * .4); this.broke(this.g.props.smashFence(w)); } }
    else if (w.barrel) { if (hit.v > 4) this.ignite(w); }
    else if (w.pump) { if (hit.v > 5) g.fire.hitPump(w); }
    else if (w.tree) { if (hit.v > 9 && w[2] > 0 && w[2] < .6) this.fell(w, c.vx * .5, c.vz * .5); }
    else if (w.length === 3 && w[2] > 0 && w[2] < .15 && hit.v > 6) this.knock(w, c.vx * .4, c.vz * .4);
  }
  /** En stolpe eller skylt slås av. */
  knock(post, vx, vz) {
    const g = this.g, back = g.props.smash(post[0], post[1]); if (!back) return;
    const r = post[2], y = g.ground.height(post[0], post[1]); post[2] = 0;
    if (post.hydrant) { this.fountains.push({ x: post[0], y, z: post[1], t: 25 }); this.shards(post[0], y + .4, post[1], '#b52a22', 8, vx, vz); g.toast('Brandposten sprutar!'); }
    else for (let i = 0; i < 8; i++) this.shards(post[0], y + .3 + i * .5, post[1], '#4a5052', 2, vx, vz);
    this.broke(() => { back(); post[2] = r; });
  }
  /** Ett träd går av: stam och krona blir kuber. Det växer upp igen efter ett tag. */
  fell(post, vx = 0, vz = 0) {
    const g = this.g, t = post.tree; if (!t || t.felled) return; const r = post[2], [x, y, z] = t, h = 7 * t[5];
    for (let i = 0; i < 14; i++) this.shards(x, y + .3 + i / 14 * h * .6, z, '#5a4030', 3, vx, vz);
    for (let i = 0; i < 46; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 2.4 * t[3]; this.shards(x + Math.cos(a) * d, y + h * (.5 + R() * .45), z + Math.sin(a) * d, R() < .5 ? '#3d6b2a' : '#57822f', 3, vx, vz); }
    const up = g.trees.fell(t); post[2] = 0; g.sound.crash(7, { x, y, z });
    this.props.push({ restore: () => { up(); post[2] = r; }, at: g.time + 90 });
  }
  /** En bil som sprängs går i bitar. */
  wreck(c, color) { this.shards(c.x, c.y + .9, c.z, color, 70, c.vx || 0, c.vz || 0); this.shards(c.x, c.y + .5, c.z, '#141416', 30); this.shards(c.x, c.y + 1.2, c.z, '#9fc4d4', 18); }
  rocket(from, dir, by) {
    const mesh = new THREE.Mesh(this.cube, new THREE.MeshBasicMaterial({ color: '#3f4a30' })); mesh.scale.set(.14, .14, .14); this.g.group.add(mesh);
    this.rockets.push({ p: [from[0] + dir[0], from[1] + dir[1], from[2] + dir[2]], d: [...dir], t: 4, by, mesh });
  }
  later(t, fn) { this.timers.push({ t, fn }); }
  /** Sotfläck och uppslagen jord efter en smäll nära marken. */
  scorch(x, y, z, r) {
    const g = this.g, floor = g.ground.height(x, z); if (y - floor > 2.5) return;
    const geo = new THREE.CircleGeometry(r * .45, 18).rotateX(-Math.PI / 2), a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) { const k = i ? .7 + R() * .5 : 1; a.setX(i, a.getX(i) * k); a.setZ(i, a.getZ(i) * k); a.setY(i, g.ground.height(x + a.getX(i), z + a.getZ(i)) - floor); }
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#0d0b09', transparent: true, opacity: .72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.position.set(x, floor + .05, z); g.group.add(m);
    this.marks.push({ m, t: 90 }); if (this.marks.length > 14) this.unmark(this.marks.shift());
    for (let i = 0; i < 14; i++) this.shards(x + (R() - .5) * r * .6, floor + .2, z + (R() - .5) * r * .6, '#4a3a28', 2, (R() - .5) * 6, (R() - .5) * 6);
  }
  unmark(q) { this.g.group.remove(q.m); q.m.geometry.dispose(); q.m.material.dispose(); }
  broke(restore) { if (restore) this.props.push({ restore, at: this.g.time + 60 }); }
  blast(x, y, z, r) {
    const g = this.g, seen = new Set(), posts = new Set(), fences = new Set();
    this.scorch(x, y, z, r);
    for (let i = -r; i <= r; i += r / 2) for (let j = -r; j <= r; j += r / 2) {
      for (const w of g.walls.at(x + i, z + j)) if (w.house) seen.add(w.house); else if (w.fence) fences.add(w);
      for (const p of g.posts.at(x + i, z + j)) if (p[2] > 0 && (p[2] < .15 || p.barrel || p.pump || p.tree && p[2] < .6) && Math.hypot(p[0] - x, p[1] - z) < (p.tree ? r * .7 : r)) posts.add(p);
    }
    const struck = []; for (const s of seen) if (this.hit(s, x, clamp(y + 1, s.b.z + 1, s.eave - .5), z, r * .8, 2.5)) struck.push(s);
    g.fire.blast(x, y, z, r, struck);
    for (const p of posts) p.pump ? g.fire.hitPump(p) : p.barrel ? this.ignite(p, .15 + R() * .3) : p.tree ? this.fell(p, (p[0] - x) * 1.5, (p[1] - z) * 1.5) : this.knock(p, (p[0] - x) * 1.5, (p[1] - z) * 1.5);
    for (const f of fences) if (f[5] > -1e8 && Math.hypot((f[0] + f[2]) / 2 - x, (f[1] + f[3]) / 2 - z) < r) { this.shards((f[0] + f[2]) / 2, f[5] - .5, (f[1] + f[3]) / 2, '#8a8378', 14); this.broke(g.props.smashFence(f)); }
  }

  // ---- ras
  /** Delar av samma hus som står på varandra (bottenvåning och överbyggnad) i kartan. */
  stacked(s) {
    const out = new Set(), seen = new Set([s]), mids = h => h.rings[0].map((a, i) => { const b = h.rings[0][(i + 1) % h.rings[0].length]; return [(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2]; });
    const over = (a, b) => { const m = mids(a); return m.filter(([x, z]) => inRing(b.rings[0], x, -z) || this.distance(b, x, z) < .6).length >= m.length * .34; };
    for (const [x, z] of mids(s)) for (const w of this.g.walls.at(x, z)) { const o = w.house; if (!o || seen.has(o)) continue; seen.add(o); if ((o.b.m || s.b.m) && (over(o, s) || over(s, o))) out.add(o); }
    return out;
  }
  collapse(H, follows) {
    if (!follows) this.g.react.event('ras', H.s.walls[0][0], H.s.walls[0][1]);
    const g = this.g, s = H.s, b = s.b, ring = s.rings[0];
    const xs = ring.map(p => p[0]), zs = ring.map(p => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), ground = g.ground.height((x0 + x1) / 2, (z0 + z1) / 2);
    const height = clamp((s.eave - b.z) * .22, .8, 3.2), n = Math.round(clamp((x1 - x0) * (z1 - z0) * 4, 120, 2600));
    const ruin = H.ruin = { x0, x1, z0, z1, height, t: 0, cubes: [], mesh: this.instances(n), walls: s.walls.map(w => [w[4], w[5]]) };
    for (let tries = 0; ruin.cubes.length < n && tries < n * 6; tries++) {
      const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if (!inRing(ring, x, -z)) continue;
      const edge = Math.min(...s.walls.map(w => { const ex = w[2] - w[0], ez = w[3] - w[1], t = clamp(((x - w[0]) * ex + (z - w[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(x - w[0] - ex * t, z - w[1] - ez * t); }));
      const h = R() * R() * .4 * height + R() * height * Math.min(1, .25 + edge / 3) * .75, y = g.ground.height(x, z) + h, k = ruin.cubes.length;
      ruin.cubes.push({ x, y, z, from: y + R() * (s.eave - b.z) * .9, delay: R() * .7, a: (R() - .5) * 1.2, b: R() * 6, s: CUBE * (.6 + R() * .7) });
      ruin.mesh.setColorAt(k, C.set(R() < .78 ? H.color : '#8b8680').multiplyScalar(.6 + R() * .6));
    }
    ruin.mesh.count = ruin.cubes.length; g.group.add(ruin.mesh);
    this.houses3d.hide(b); this.houses3d.scrap(H.own); H.own = null; H.dirty = false; s.gone = true; this.open.delete(H); s.walls.forEach(w => { w[4] = w[5] = -1e9; w.gaps = w.holes = null; });
    for (let i = 0; i < 60; i++) g.fx.smoke(x0 + R() * (x1 - x0), ground + R() * 4, z0 + R() * (z1 - z0), .5, 2.5, 1);
    g.sound.blast({ x: (x0 + x1) / 2, y: ground, z: (z0 + z1) / 2 });
    const near = (x, z) => inRing(ring, x, -z) || this.distance(s, x, z) < 3.5;
    for (const p of [...g.life.folk]) if (!p.hide && p.y < 300 && near(p.x, p.z)) g.fight.hurt(p, 60, {});
    if (!g.rooms.cur && near(g.pos.x, g.pos.z)) { g.shake = 1; g.fight.hurt(g, g.car ? 15 : 35, {}); }
    if (!follows && Math.hypot(g.pos.x - x0, g.pos.z - z0) < 160) { g.toast('Huset rasade!'); g.shake = Math.max(g.shake, .5); g.police.crime('sabotage', (x0 + x1) / 2, (z0 + z1) / 2); }
    g.city.cache = g.city.list(); this.pose(ruin);
    if (follows) return;
    H.parts = []; for (const o of this.stacked(s)) { const P = this.state(o); if (P.ruin || P.follows) continue; if (P.crew) { const i = this.crews.indexOf(P.crew); if (i >= 0) { this.stopVan(P.crew); this.dismiss(P.crew); P.crew.van.keep = false; this.crews.splice(i, 1); } P.crew = null; } P.follows = true; H.parts.push(P); this.collapse(P, true); }
  }
  pose(ruin, keep = 1) {
    let still = true;
    ruin.cubes.forEach((c, i) => {
      const u = Math.max(0, ruin.t - c.delay), y = Math.max(c.y, c.from - 7 * u * u); if (y > c.y) still = false;
      const s = i < ruin.cubes.length * keep ? c.s : 0;
      ruin.mesh.setMatrixAt(i, M.compose(V.set(c.x, y, c.z), Q.setFromEuler(E.set(y > c.y ? c.a + u * 3 : c.a * .4, c.b, y > c.y ? u * 2 : 0)), S.set(s, s, s)));
    });
    ruin.mesh.instanceMatrix.needsUpdate = true; return still;
  }
  distance(s, x, z) { let m = 1e9; for (const [a, i] of s.rings[0].map((a, i) => [a, i])) { const b = s.rings[0][(i + 1) % s.rings[0].length], ex = b[0] - a[0], ez = a[1] - b[1], t = clamp(((x - a[0]) * ex + (z + a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); m = Math.min(m, Math.hypot(x - a[0] - ex * t, z + a[1] - ez * t)); } return m; }
  /** Hör punkten (en dörr) till ett hus som rasat? Varje punkt hör till sitt närmaste hus. */
  ruinedAt(x, z) {
    if (![...this.damaged.values()].some(H => H.ruin)) return false;
    const key = x + ',' + z; let near = (this.doors ||= new Map()).get(key);
    if (near === undefined) {
      const found = new Set(); for (let i = -16; i <= 16; i += 8) for (let j = -16; j <= 16; j += 8) for (const w of this.g.walls.at(x + i, z + j)) if (w.house) found.add(w.house);
      let m = 12; near = []; for (const s of found) { const d = this.distance(s, x, z); if (d < m - .5) { m = d; near = [s]; } else if (d < m + .5) near.push(s); } this.doors.set(key, near);
    }
    return near.some(s => this.damaged.get(s)?.ruin);
  }
  /** Höjden på rashögen, för att kunna klättra på den. */
  pile(x, z, feet) {
    for (const [s, H] of this.damaged) { const r = H.ruin; if (!r || x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1 || !inRing(s.rings[0], x, -z)) continue; const y = this.g.ground.height(x, z) + Math.min(r.height * .45, this.distance(s, x, z) * .5); if (feet > y - 1.1) return y; }
    return -1e9;
  }

  // ---- hantverkarna
  dispatch(H) {
    const g = this.g, L = g.life, s = H.s, wi = H.ruin ? 0 : [...H.holes.keys()][0] ?? 0, w = s.walls[wi];
    const mx = (w[0] + w[2]) / 2, mz = (w[1] + w[3]) / 2, ex = w[2] - w[0], ez = w[3] - w[1], l = Math.hypot(ex, ez) || 1;
    let nx = -ez / l, nz = ex / l; if (inRing(s.rings[0], mx + nx, -(mz + nz))) { nx = -nx; nz = -nz; } // utåt
    const spots = L.roads.spots.filter(q => q[2].k !== 'motorway' && q[2].k !== 'service'), by = d => spots.reduce((a, q) => { const v = Math.abs(Math.hypot(q[0] - mx, q[1] - mz) - d); return v < a[0] ? [v, q] : a; }, [1e9, spots[0]])[1];
    const stop = by(0), start = by(75), p = L.on(start[2], start[3]);
    const van = body({ k: 2, x: p[0], y: p[1], z: p[2], yaw: Math.atan2(-p[4], p[3]), color: new THREE.Color('#f2a900'), v: 0, keep: true, mission: true, locked: true, ai: 'last', driver: true, patrol: true, immortal: true });
    L.units.push(van);
    const crew = { H, van, to: [stop[0], stop[1]], site: [mx + nx * 1.4, mz + nz * 1.4], along: [ex / l, ez / l], men: [], state: 'kör', t: 0, length: H.ruin ? 40 : clamp(8 + H.count * .08, 10, 35), start: H.count };
    H.crew = crew; this.crews.push(crew);
    if (Math.hypot(g.pos.x - mx, g.pos.z - mz) < 200) g.toast('Hantverkarna är på väg');
  }
  stopVan(c) { const L = this.g.life, i = L.units.indexOf(c.van); c.van.v = c.van.vx = c.van.vz = 0; c.van.driver = null; c.van.ai = null; if (i >= 0) { L.units.splice(i, 1); L.idle.push(c.van); } }
  workers(c) {
    const g = this.g, top = new THREE.Color('#ff8a00').toArray(), legs = new THREE.Color('#33404a').toArray();
    for (let i = -1; i <= 1; i++) {
      const x = c.site[0] + c.along[0] * i * 1.3, z = c.site[1] + c.along[1] * i * 1.3, look = c.H.s.walls[0];
      const p = g.fight.spawn(x, z, { team: 'vän', weapon: 'fist', foe: null, neutral: true, keep: true, far: 1e9, sex: i ? 0 : 1, top, legs, cash: 0 });
      const yaw = Math.atan2(-(c.along[0]), -c.along[1]);
      p.act = q => { q.gait = 0; q.yaw = yaw; q.pose = POSE.PUNCH; q.wave = Math.max(0, Math.sin(g.time * 7 + i * 2)); }; p.look[3] = 0; c.men.push(p);
    }
  }
  dismiss(c) { const g = this.g; for (const p of c.men) { if (p.hp <= 0) continue; const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); const j = g.fight.fighters.indexOf(p); if (j >= 0) g.fight.fighters.splice(j, 1); } c.men = []; }
  work(c, dt) {
    const g = this.g, H = c.H, van = c.van; c.t += dt;
    if (c.state === 'kör') {
      g.police.pilot(van, Math.min(dt, .05), c.to);
      if (Math.hypot(van.x - c.to[0], van.z - c.to[1]) < 7 || c.t > 25) { if (c.t > 25) { van.x = c.to[0]; van.z = c.to[1]; van.y = g.ground.height(...c.to); } this.stopVan(c); this.workers(c); c.state = 'lagar'; c.t = 0; }
    } else if (c.state === 'lagar') {
      const u = Math.min(1, c.t / c.length);
      if (R() < dt * 2.5) { g.sound.crash(1.6, { x: c.site[0], y: van.y + 1, z: c.site[1] }); g.fx.smoke(c.site[0], van.y + 1, c.site[1], .6, .5, .6); }
      if (H.ruin) { // huset reser sig ur högen
        for (const P of [H, ...H.parts || []]) { if (!P.ruin) continue; if (!P.own) P.own = this.houses3d.own(P.s.b); P.own.scale.y = .03 + .97 * u; P.own.position.y = H.s.b.z * (1 - P.own.scale.y); this.pose(P.ruin, 1 - u); }
      } else if ((c.heal = (c.heal ?? 1) - dt) < 0) { // kuberna sätts tillbaka undan för undan
        c.heal = 1; let back = Math.ceil(c.start / c.length);
        for (const [wi, set] of H.holes) { for (const key of set) { if (back-- <= 0) break; set.delete(key); H.count--; } if (!set.size) H.holes.delete(wi); if (back <= 0) break; }
        H.dirty = true; this.passages(H);
      }
      if (u >= 1) { this.restore(H); c.state = 'klar'; c.t = 0; if (Math.hypot(g.pos.x - c.site[0], g.pos.z - c.site[1]) < 120) g.toast('Huset är lagat'); }
    } else if (c.t > 4) { this.dismiss(c); if (g.car !== van) { van.keep = false; van.mission = van.locked = false; const L = g.life, i = L.idle.indexOf(van); if (i >= 0 && Math.hypot(van.x - g.pos.x, van.z - g.pos.z) > 25) L.idle.splice(i, 1); } return false; }
    return true;
  }
  /** Huset blir helt igen. */
  restore(H) {
    const s = H.s;
    for (const P of H.parts || []) if (this.damaged.has(P.s)) this.restore(P); H.parts = null;
    const g = this.g; if (!g.car && this.within(s, g.pos.x, g.pos.z) && g.pos.y < s.b.z + 3) this.throwOut(s); // man får inte bli inmurad
    this.open.delete(H); s.walls.forEach(w => { w.gaps = w.holes = null; });
    if (H.ruin) { this.g.group.remove(H.ruin.mesh); H.ruin.mesh.dispose(); s.walls.forEach((w, i) => { [w[4], w[5]] = H.ruin.walls[i]; }); s.gone = false; H.ruin = null; }
    const later = this.houses3d.show(s.b), own = H.own; H.own = null;
    if (own && later) { own.scale.y = 1; own.position.y = 0; this.old = [...(this.old || []), [own, this.g.time + 4]]; } else this.houses3d.scrap(own);
    this.damaged.delete(s); this.g.city.cache = this.g.city.list();
  }
  reset() { for (const c of this.crews) { this.stopVan(c); this.dismiss(c); c.van.keep = false; } this.crews = []; for (const H of [...this.damaged.values()]) this.restore(H); for (const p of this.props) p.restore(); this.props = []; this.bombs.forEach(b => this.g.group.remove(b.mesh)); this.bombs = []; this.rockets.forEach(b => this.g.group.remove(b.mesh)); this.rockets = []; this.marks.forEach(q => this.unmark(q)); this.marks = []; this.fountains = []; this.fuses = []; this.timers = []; this.open.clear(); this.inside = null; for (const p of this.barrels) { p.barrel.lit = false; this.barrel(this.barrelMesh, p, true); } }

  // ---- sprängladdningar
  lob() {
    const g = this.g, P = g.P; if (g.car || g.rooms.cur || P.hp <= 0 || g.frozen) return;
    if ((P.bombs ??= 5) <= 0) return g.toast('Inga sprängladdningar. Rolle säljer fler.'); if (g.time < this.cool) return; this.cool = g.time + .8; P.bombs--;
    g.vm.toss(); const yaw = g.aim.yaw, v = 13, mesh = new THREE.Mesh(this.cube, new THREE.MeshBasicMaterial({ color: '#20242a' })); mesh.scale.setScalar(.22); g.group.add(mesh);
    this.bombs.push({ x: g.pos.x, y: g.pos.y + 1.5, z: g.pos.z, vx: -Math.sin(yaw) * v, vz: -Math.cos(yaw) * v, vy: 4 + g.aim.pitch * 10, t: 1.7, mesh }); g.toast(`Sprängladdning! ${P.bombs} kvar`);
  }

  update(dt) {
    const g = this.g; dt = Math.min(dt, .05);
    for (let i = this.bombs.length; i-- > 0;) {
      const b = this.bombs[i]; b.t -= dt; b.vy -= 14 * dt;
      const d = [b.vx * dt, b.vy * dt, b.vz * dt], L = Math.hypot(...d);
      if (L > .001 && g.fight.ray([b.x, b.y, b.z], d.map(v => v / L), L + .15, { people: false, cars: false, fine: 0 }).kind) { b.vx *= -.2; b.vz *= -.2; } else { b.x += d[0]; b.z += d[2]; }
      b.y += d[1]; const floor = g.floorAt(b.x, b.z, b.y + .3) + .11; if (b.y < floor) { b.y = floor; b.vy *= -.3; b.vx *= .7; b.vz *= .7; }
      b.mesh.position.set(b.x, b.y, b.z); if (R() < .5) g.fx.smoke(b.x, b.y + .1, b.z, .7, .15, .6);
      if (b.t <= 0) { g.group.remove(b.mesh); b.mesh.material.dispose(); this.bombs.splice(i, 1); g.fight.blast(b.x, b.y, b.z, 'player', 6); }
    }
    this.visit();
    for (let i = this.timers.length; i-- > 0;) if ((this.timers[i].t -= dt) < 0) this.timers.splice(i, 1)[0].fn();
    for (let i = this.rockets.length; i-- > 0;) {
      const b = this.rockets[i], step = 48 * dt; b.t -= dt;
      const h = g.fight.ray(b.p, b.d, step, { skip: b.by === 'player' ? g.car || g : b.by, fine: .4 });
      b.p = h.p; b.mesh.position.set(...b.p); g.fx.smoke(...b.p, .6, .35, .1); g.fx.fire(b.p[0], b.p[1], b.p[2], .3);
      if (h.kind || b.t <= 0) { g.group.remove(b.mesh); b.mesh.material.dispose(); this.rockets.splice(i, 1); g.fight.blast(b.p[0] - b.d[0] * .3, b.p[1] - b.d[1] * .3, b.p[2] - b.d[2] * .3, b.by, 6.5); }
    }
    for (let i = this.fuses.length; i-- > 0;) {
      const f = this.fuses[i]; if ((f.t -= dt) > 0) continue; this.fuses.splice(i, 1); const p = f.post, y = p.barrel.y;
      this.barrel(this.barrelMesh, p, false); p.barrel.lit = false; this.shards(p[0], y + .5, p[1], '#b3231c', 24); g.fight.blast(p[0], y + .5, p[1], 'player', 6);
      this.props.push({ restore: () => this.barrel(this.barrelMesh, p, true), at: g.time + 90 });
    }
    for (let i = this.fountains.length; i-- > 0;) {
      const f = this.fountains[i]; if ((f.t -= dt) <= 0) { this.fountains.splice(i, 1); continue; }
      for (let k = 0; k < 7; k++) g.fx.add(f.x, f.y + .2, f.z, { vx: (R() - .5) * 2.6, vy: 7 + R() * 4, vz: (R() - .5) * 2.6, size: .18 + R() * .22, grow: .3, life: 1.3, a: .75, g: 11, c: [.75, .85, 1] });
    }
    for (let i = this.marks.length; i-- > 0;) { const q = this.marks[i]; q.t -= dt; if (q.t < 8) q.m.material.opacity = .72 * Math.max(0, q.t / 8); if (q.t <= 0) { this.unmark(q); this.marks.splice(i, 1); } }
    if (this.live) { // lösa kuber: faller, studsar och blir liggande
      let any = false;
      this.pool.forEach((p, i) => {
        if (p.t <= 0) return; p.t -= dt; any = true;
        if (!p.still) {
          p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.vz * dt * 2; p.b += p.vx * dt * 2;
          const floor = g.ground.height(p.x, p.z) + p.s / 2; if (p.y < floor) { p.y = floor; p.vy = Math.abs(p.vy) > 1.5 ? -p.vy * .28 : 0; p.vx *= .6; p.vz *= .6; if (!p.vy && Math.abs(p.vx) + Math.abs(p.vz) < .25) { p.still = true; p.a = p.b = 0; } }
        } else if (!p.fresh && p.t > 1) return;
        p.fresh = false; const s = p.t <= 0 ? 0 : p.s * Math.min(1, p.t);
        this.mesh.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.a, 0, p.b)), S.set(s, s, s)));
      });
      this.mesh.instanceMatrix.needsUpdate = true; this.live = any; if (!any) this.mesh.count = 0;
    }
    let built = false;
    for (const H of this.damaged.values()) {
      if (H.ruin) { if (!H.ruin.done) { H.ruin.t += dt; H.ruin.done = this.pose(H.ruin); } }
      else if (H.dirty && !built && g.time >= (this.rebuild || 0)) { // ett hus i taget, så att det inte hackar
        built = true; H.dirty = false; this.rebuild = g.time + .12; const was = H.own; if (!was) this.houses3d.hide(H.s.b);
        H.own = this.houses3d.own(H.s.b, H.holes); this.houses3d.scrap(was);
      }
      if (H.crew || H.follows) continue;
      const quiet = g.time - H.hitAt;
      if ((H.ruin || H.count >= 12) && quiet > 10 && this.crews.length < 2 && !g.fire.fires.some(f => f.s === H.s)) this.dispatch(H);
      else if (!H.ruin && H.count < 12 && quiet > 150) this.restore(H);
    }
    for (let i = this.crews.length; i-- > 0;) if (!this.work(this.crews[i], dt)) this.crews.splice(i, 1);
    if (this.old?.length && g.time > this.old[0][1]) this.houses3d.scrap(this.old.shift()[0]);
    for (let i = this.props.length; i-- > 0;) if (g.time > this.props[i].at) this.props.splice(i, 1)[0].restore();
  }
}
