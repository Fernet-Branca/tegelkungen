// Lösa föremål med fysik: kartonger, koner, soptunnor, stolar och backar. De står längs gångvägarna nära spelaren
// och kan knuffas, köras på, skjutas och sprängas iväg.
import * as THREE from 'three';
import { atmos } from './shaders.js';
import { ringsOf } from './drive.js';
import { segDist } from './ground.js';

const R = Math.random, CELL = 20, NEAR = 70, FAR = 95, MAX = 40; // MAX per sort
const box = (w, h, d, x, y, z, c) => [new THREE.BoxGeometry(w, h, d).translate(x, y, z), c];
const cyl = (a, b, h, x, y, z, c, n = 12) => [new THREE.CylinderGeometry(a, b, h, n).translate(x, y, z), c];
function merge(parts) {
  const P = [], N = [], C = [], col = new THREE.Color();
  for (const [g0, c] of parts) { const g = g0.toNonIndexed(); col.set(c); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(col.r, col.g, col.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
// half: halva måtten, för golvkontakten. mass: tunga saker flyger kortare
const KINDS = [
  { name: 'kartong', half: [.3, .24, .26], mass: .5, make: () => [box(.6, .48, .52, 0, 0, 0, '#a57c4c'), box(.61, .02, .08, 0, .235, 0, '#d8c49a')] },
  { name: 'kon', half: [.2, .34, .2], mass: .4, make: () => [box(.4, .05, .4, 0, -.315, 0, '#222'), cyl(.03, .15, .62, 0, .02, 0, '#e8641a'), cyl(.075, .098, .1, 0, .06, 0, '#eee')] },
  { name: 'soptunna', half: [.29, .52, .35], mass: 1.4, make: () => [box(.56, .9, .66, 0, -.02, 0, '#2f5a3a'), box(.6, .08, .72, 0, .47, 0, '#23422c'), cyl(.11, .11, .62, 0, -.41, -.28, '#111', 8).map((v, i) => i ? v : v.rotateZ(0))] },
  { name: 'stol', half: [.24, .45, .24], mass: .7, make: () => [box(.46, .05, .44, 0, 0, 0, '#8a5a34'), box(.46, .42, .05, 0, .23, -.2, '#8a5a34'), ...[-1, 1].flatMap(a => [-1, 1].map(b => box(.05, .45, .05, a * .19, -.23, b * .18, '#3a3c40')))] },
  { name: 'back', half: [.22, .16, .17], mass: .6, make: () => [box(.44, .3, .34, 0, -.01, 0, '#b3201c'), box(.4, .04, .3, 0, .15, 0, '#3a0d0c')] },
];
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

export class Loose {
  constructor(g) {
    this.g = g; this.items = new Map(); this.t = 0;
    const mat = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), 'std');
    this.meshes = KINDS.map(k => { const m = new THREE.InstancedMesh(merge(k.make()), mat, MAX); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; g.group.add(m); return m; });
    this.cells = new Map();
    for (const s of g.life.paths.spots) { const key = Math.floor(s[0] / CELL) + ',' + Math.floor(s[1] / CELL); (this.cells.get(key) || this.cells.set(key, []).get(key)).push(s); }
  }
  /** Samma saker på samma plats varje gång. */
  seed(i, j) {
    const list = this.cells.get(i + ',' + j), out = []; if (!list) return out;
    let h = (i * 374761393 ^ j * 668265263) >>> 0; const rnd = () => ((h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0) / 4294967296);
    if (rnd() > .55) return out;
    const s = list[rnd() * list.length | 0], L = this.g.life, kind = rnd() * KINDS.length | 0, n = 1 + (rnd() * 3 | 0), side = (s[2].w / 2 + .5) * (rnd() < .5 ? 1 : -1);
    for (let k = 0; k < n; k++) {
      const q = L.on(s[2], s[3] + k * .75, side + (rnd() - .5) * .3); if (L.indoors(q[0], q[2])) continue;
      out.push({ kind, x: q[0], z: q[2], y: this.g.ground.height(q[0], q[2]) + KINDS[kind].half[1], q: new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 6.283), v: new THREE.Vector3(), w: new THREE.Vector3(), awake: false });
    }
    return out;
  }
  refresh(me) {
    for (const [key, list] of this.items) { const [i, j] = key.split(',').map(Number); if (Math.hypot((i + .5) * CELL - me.x, (j + .5) * CELL - me.z) > FAR) this.items.delete(key); }
    const r = Math.ceil(NEAR / CELL), ci = Math.floor(me.x / CELL), cj = Math.floor(me.z / CELL);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) { const key = i + ',' + j; if (!this.items.has(key) && Math.hypot((i + .5) * CELL - me.x, (j + .5) * CELL - me.z) < NEAR) this.items.set(key, this.seed(i, j)); }
  }
  *all() { for (const list of this.items.values()) yield* list; }
  kick(o, vx, vy, vz) {
    const m = KINDS[o.kind].mass, k = 1 / (.4 + m * .6);
    o.v.x += vx * k; o.v.y += vy * k; o.v.z += vz * k; const s = Math.min(14, Math.hypot(vx, vz) * 1.6) * k; o.w.set((R() - .5) * s, (R() - .5) * s, (R() - .5) * s); o.awake = true; o.still = 0;
  }
  blast(x, y, z, r) {
    for (const o of this.all()) { const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, o.y - y, dz); if (d > r * 1.3) continue; const f = (1 - d / (r * 1.3)) * 7 / (d + .4); this.kick(o, dx * f, 2 + Math.max(0, 1 - d / r) * 5, dz * f); }
  }
  /** Ett skott längs strålen träffar det som står i vägen. */
  shot(from, dir, far) {
    for (const o of this.all()) {
      const dx = o.x - from[0], dy = o.y - from[1], dz = o.z - from[2], t = dx * dir[0] + dy * dir[1] + dz * dir[2]; if (t < 0 || t > far) continue;
      if (Math.hypot(dx - dir[0] * t, dy - dir[1] * t, dz - dir[2] * t) > KINDS[o.kind].half[1] + .05) continue;
      this.kick(o, dir[0] * 4, 1.6, dir[2] * 4); this.g.fx.dust(o.x, o.y, o.z, 'vägg');
    }
  }

  update(dt) {
    const g = this.g, me = g.pos; dt = Math.min(dt, .05);
    if ((this.t -= dt) < 0) { this.t = .6; this.refresh(me); }
    const cars = g.life.near(me.x, me.z, NEAR, this.tmp ||= []).filter(c => Math.hypot(c.vx ?? Math.cos(c.yaw) * (c.v || 0), c.vz ?? Math.sin(c.yaw) * (c.v || 0)) > .8);
    const count = KINDS.map(() => 0), walking = !g.car && Math.hypot(g.vel.x, g.vel.z);
    for (const o of this.all()) {
      const K = KINDS[o.kind], [hx, hy, hz] = K.half;
      for (const c of cars) { // bilar
        if (Math.abs(c.x - o.x) > 6 || Math.abs(c.z - o.z) > 6 || Math.abs(c.y + .6 - o.y) > 1.6) continue;
        const vx = c.vx ?? Math.cos(c.yaw) * c.v, vz = c.vz ?? -Math.sin(c.yaw) * c.v, v = Math.hypot(vx, vz);
        for (const [x, z, r] of ringsOf(c)) { const d = Math.hypot(o.x - x, o.z - z); if (d < r + hx && !(o.hit > g.time - .3)) { o.hit = g.time; this.kick(o, vx * 1.1 + (o.x - x) / (d + .1) * 2, 1.2 + v * .22, vz * 1.1 + (o.z - z) / (d + .1) * 2); if (v > 4) g.sound.crash(1.5 + v * .1, o); break; } }
      }
      if (!g.car) { const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz), m = hx + .35; if (d < m && d > 1e-4 && o.y - me.y < 1.4) { o.x = me.x + dx / d * m; o.z = me.z + dz / d * m; if (walking > .5 && !(o.hit > g.time - .25)) { o.hit = g.time; this.kick(o, dx / d * walking * .25, .4, dz / d * walking * .25); } } }
      if (o.awake) {
        o.v.y -= 9.8 * dt; o.x += o.v.x * dt; o.y += o.v.y * dt; o.z += o.v.z * dt;
        const speed = o.w.length(); if (speed > .01) o.q.premultiply(Q.setFromAxisAngle(V.copy(o.w).divideScalar(speed), speed * dt)).normalize();
        // hur långt ner lådan når i sitt nuvarande läge
        M.makeRotationFromQuaternion(o.q); const e = M.elements, low = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz, floor = g.floorAt(o.x, o.z, o.y + .3) + low;
        for (const w of g.walls.at(o.x, o.z)) { if (o.y > w[5] || o.y + .5 < w[4]) continue; const s = segDist(o.x, o.z, w, 0); if (s[0] < hx && s[0] > 1e-5) { const nx = (o.x - s[1]) / s[0], nz = (o.z - s[2]) / s[0], vn = o.v.x * nx + o.v.z * nz; o.x = s[1] + nx * hx; o.z = s[2] + nz * hx; if (vn < 0) { o.v.x -= 1.5 * vn * nx; o.v.z -= 1.5 * vn * nz; } } }
        if (o.y <= floor) {
          o.y = floor; const hit = -o.v.y; o.v.y = hit > 1.4 ? hit * .32 : 0; const f = Math.exp(-dt * 5); o.v.x *= f; o.v.z *= f; o.w.multiplyScalar(f);
          // lägger sig platt på den sida som ligger närmast
          if (Math.hypot(o.v.x, o.v.z) < 2.5) { const axis = Math.abs(e[1]) > Math.abs(e[5]) ? (Math.abs(e[1]) > Math.abs(e[9]) ? 0 : 2) : (Math.abs(e[5]) > Math.abs(e[9]) ? 1 : 2); W.setFromMatrixColumn(M, axis); if (W.y < 0) W.negate(); Q2.setFromUnitVectors(W, UP).multiply(o.q); o.q.slerp(Q2, Math.min(1, dt * 9)); }
          if (Math.hypot(o.v.x, o.v.y, o.v.z) < .15 && o.w.length() < .4) { if ((o.still = (o.still || 0) + dt) > .5) o.awake = false; } else o.still = 0;
        }
      }
      const m = this.meshes[o.kind]; if (count[o.kind] < MAX) m.setMatrixAt(count[o.kind]++, M.compose(V.set(o.x, o.y, o.z), o.q, ONE));
    }
    this.meshes.forEach((m, i) => { m.count = count[i]; m.instanceMatrix.needsUpdate = true; });
  }
  reset() { this.items.clear(); this.t = 0; }
}
