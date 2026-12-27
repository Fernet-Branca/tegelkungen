// Folkmassan: gående väjer för varandra, köer vid butikerna och stånd på torget. Alla är vuxna.
import * as THREE from 'three';
import { Build } from './rooms.js';
import { POSE } from './people.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), pick = a => a[R() * a.length | 0];
const COAT = ['#2b3a55', '#6b2d2d', '#2f4a3a', '#c9a84a', '#3a3a40', '#8a8d92', '#d8d2c6'].map(c => new THREE.Color(c).toArray()), PANTS = ['#1f2430', '#2a2a2e', '#4a4438', '#34495e'].map(c => new THREE.Color(c).toArray());
const moving = p => p.kind === 'walk' || p.kind === 'run';

export class Flock {
  constructor(life) { this.L = life; this.grid = new Map(); this.shops = []; this.stalls = []; }

  /** Butiker som kan få kö, och var stånden får stå. free(x, z, r) säger om platsen är fri från väggar. */
  setup(shops, torg, free) {
    shops.forEach((s, i) => {
      if (i % 7 !== 2) return; const spot = k => [s.x + s.nx * .9 + s.nz * k * .75, s.z + s.nz * .9 - s.nx * k * .75];
      const spots = [0, 1, 2, 3, 4].map(spot); if (spots.every(([x, z]) => free(x, z, .35))) this.shops.push({ spots, face: [-s.nz, s.nx] });
    });
    for (const [dx, dz, color, goods] of [[0, 0, '#b8332a', ['#d9661a', '#e8c01a', '#7ab82a', '#c0261c']], [7, 3, '#2f6a4a', ['#d0508a', '#f4f1ea', '#e8c01a', '#8a6ab8']]]) {
      let at = null; for (let r = 0; r < 25 && !at; r += 1.5) for (let a = 0; a < 6.28 && !at; a += .5) { const x = torg[0] + dx + Math.cos(a) * r, z = torg[1] + dz + Math.sin(a) * r; if (free(x, z, 2) && free(x, z + 4, .6)) at = [x, z]; }
      if (at) this.stalls.push({ x: at[0], z: at[1], color, goods, spots: [0, 1, 2, 3, 4].map(k => [at[0] + (k ? .25 * (k % 2) : 0), at[1] + 1.25 + k * .75]), face: [0, -1], seller: null, mesh: null });
    }
  }
  build(s) {
    const B = new Build(), L = this.L, y = L.ground.height(s.x, s.z);
    B.box(0, .75, 0, 2.6, .1, 1, '#8a6a48'); for (const x of [-1.2, 1.2]) for (const z of [-.45, .45]) B.box(x, 0, z, .08, 2.2, .08, '#4a4e54');
    B.box(0, .02, .48, 2.6, .73, .04, s.color); for (let i = 0; i < 6; i++) B.box(-1.15 + i * .46, 2.2, 0, .46, .08, 1.5, i % 2 ? '#f4f1ea' : s.color);
    for (let i = 0; i < 8; i++) { B.box(-1.05 + i * .3, .85, .1, .26, .1, .5, '#6b4a2f'); for (let k = 0; k < 4; k++) B.box(-1.11 + i * .3 + (k % 2) * .12, .95, -.04 + (k / 2 | 0) * .18, .11, .1, .11, s.goods[i % 4]); }
    const m = new THREE.Mesh(B.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 })); m.position.set(s.x, y, s.z); m.castShadow = m.receiveShadow = true; L.group.add(m); s.mesh = m; s.y = y;
  }
  person(x, z, o = {}) {
    const L = this.L, sex = R() < .5 ? 0 : 1;
    const p = { kind: 'queue', x, z, y: L.ground.height(x, z), yaw: 0, phase: R() * 6, gait: 0, pose: 0, wave: 0, size: .94 + R() * .14, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), R() < (sex ? .75 : .06) ? 1 : 0, 0], side: 0, v: 0, sex, polite: false, ...o };
    L.folk.push(p); return p;
  }

  // ---- köer: den främste handlar och går, resten flyttar fram
  queue(Q, me, open, dt) {
    const L = this.L, d = Math.hypot(Q.spots[0][0] - me.x, Q.spots[0][1] - me.z);
    Q.men = (Q.men || []).filter(p => L.folk.includes(p) && p.kind === 'queue' && !(p.hp <= 0));
    if (!open || d > 130) { if (d > 60) { for (const p of Q.men) L.folk.splice(L.folk.indexOf(p), 1); Q.men = []; } return; }
    Q.want ??= 2 + (R() * 3 | 0);
    if (!Q.men.length && d > 35) for (let i = 0; i < Q.want; i++) Q.men.push(this.person(...Q.spots[i])); // redan där när man kommer
    if (Q.men.length < Q.spots.length && R() < dt * .12 && d > 25) { const s = Q.spots[Q.spots.length - 1]; Q.men.push(this.person(s[0] + Q.face[0] * -2, s[1] + Q.face[1] * -2)); }
    if (Q.men.length && (Q.turn = (Q.turn ?? 6) - dt) < 0) { Q.turn = 5 + R() * 9; this.leave(Q.men.shift()); }
  }
  leave(p) { const L = this.L, s = L.roadless(p.x, p.z); if (!s) return; Object.assign(p, { kind: 'walk', e: s[2], dir: R() < .5 ? 1 : -1, v: 1.2 + R() * .3, off: .4, pose: 0, now: 0 }); p.s = p.dir > 0 ? s[3] : s[2].len - s[3]; }
  stand(Q, dt) {
    Q.men?.forEach((p, i) => {
      if (p.watch || p.flee > this.L.t) return;
      const [x, z] = Q.spots[i], d = Math.hypot(x - p.x, z - p.z);
      if (d > .12) { const v = Math.min(1.1, d * 2); p.x += (x - p.x) / d * v * dt; p.z += (z - p.z) / d * v * dt; p.yaw = Math.atan2(-(z - p.z), x - p.x); p.gait = Math.min(1, v / 1.2); p.phase += v * dt * 4.6; p.pose = 0; }
      else { p.gait = 0; p.yaw = Math.atan2(-Q.face[1], Q.face[0]); p.pose = i && Math.sin(this.L.t * .13 + p.phase) > .75 ? POSE.PHONE : i === 0 ? POSE.TALK : 0; }
    });
  }

  // ---- gående väjer för varandra
  steer(dt, me) {
    const L = this.L, G = this.grid; G.clear();
    const near = []; for (const p of L.folk) { if (p.hide || p.hp <= 0 || p.kind === 'sit' || p.kind === 'free' || Math.abs(p.x - me.x) > 70 || Math.abs(p.z - me.z) > 70) continue; near.push(p); const k = (p.x >> 2) * 4096 + (p.z >> 2); (G.get(k) || G.set(k, []).get(k)).push(p); }
    for (const p of near) {
      if (!moving(p)) continue;
      const ux = Math.cos(p.yaw), uz = -Math.sin(p.yaw), rx = -uz, rz = ux; let want = 0, slow = 1;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of G.get(((p.x >> 2) + i) * 4096 + (p.z >> 2) + j) || []) {
        if (o === p || o === p.mate || o.mate === p || p.mate && o.mate === p.mate) continue;
        const dx = o.x - p.x, dz = o.z - p.z, f = dx * ux + dz * uz, l = dx * rx + dz * rz; if (f < -.2 || f > 3.5 || Math.abs(l) > 1) continue;
        const facing = moving(o) ? ux * Math.cos(o.yaw) - uz * Math.sin(o.yaw) : 0, side = facing < -.3 ? (l > .35 ? -1 : 1) : l > -.05 ? -1 : 1; // möte: båda åt höger. Annars förbi på den fria sidan.
        want += side * (1 - Math.max(0, f) / 3.5) * (1 - Math.abs(l) * .6) * 1.4;
        if (f < .9 && Math.abs(l) < .45) slow = Math.min(slow, facing > .5 ? .7 : .45);
        const d = Math.hypot(dx, dz); if (d < .55 && d > .01) { const push = (.55 - d) * Math.min(1, dt * 6), nx = p.x - dx / d * push, nz = p.z - dz / d * push; if (!L.indoors(nx, nz)) { p.x = nx; p.z = nz; } }
      }
      p.av = (p.av || 0) + (clamp(want, -1.2, 1.2) - (p.av || 0)) * Math.min(1, dt * 3); p.slow = slow;
    }
  }

  update(dt, me, hour) {
    this.steer(dt, me);
    const open = hour >= 9 && hour < 19, rush = hour >= 11 && hour < 14 || hour >= 15 && hour < 19;
    for (const s of this.stalls) {
      const d = Math.hypot(s.x - me.x, s.z - me.z);
      if (!s.mesh && d < 200) this.build(s);
      if (s.mesh) s.mesh.visible = d < 200; // ståndet står kvar över natten
      if (s.seller && (!this.L.folk.includes(s.seller) || !open || d > 130)) { const i = this.L.folk.indexOf(s.seller); if (i >= 0) this.L.folk.splice(i, 1); s.seller = null; }
      if (!s.seller && open && d < 120) s.seller = this.person(s.x, s.z - .75, { kind: 'stand', alone: true, keep: true, at: s });
      const q = s.seller; if (q && !(q.hp <= 0) && !(q.flee > this.L.t)) { q.yaw = -Math.PI / 2; q.pose = s.men?.length ? POSE.TALK : 0; }
    }
    for (const Q of [...this.stalls, ...this.shops]) {
      if (!Q.seller && !Q.mesh && !rush && !Q.men?.length) continue;
      this.queue(Q, me, Q.goods ? open && !!Q.seller : rush, dt);
      this.stand(Q, dt);
    }
  }
}
