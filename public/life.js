// Livet i Skarpnäck: trafik, bussar, gående, cyklister, hundar, fiskmåsar och änder.
import { Flock } from './flock.js';
import { Traffic } from './traffic.js';
import * as THREE from 'three';
import { Fleet } from './vehicles.js';
import { Crowd } from './people.js';
import { body, loose, hitCar, hitWorld, ringsOf, SPEC } from './drive.js';

import { damage } from './drive.js';
const DRIVE = { motorway: 9, secondary: 6, tertiary: 5, unclassified: 3, residential: 1.6, living_street: .6, service: .15 };
const WALK = { footway: 1.4, cycleway: 1.2, path: .5, pedestrian: 5, living_street: 1.6, residential: 1.1, track: .4, unknown: .4, steps: .3 };
const PAINT = ['#c9ccce', '#1c1f22', '#6f7579', '#eceeed', '#23364f', '#7a1f1c', '#43484b', '#2f4a40', '#a8a298', '#101214', '#8d9296', '#27507c'].map(c => new THREE.Color(c));
const TAXI = new THREE.Color('#e8b71a'), AMB = new THREE.Color('#d6e021');
/** Färg efter fordonstyp, och en förare på tvåhjulingarna. */
function dressUp(c) {
  if (c.k === 7) c.color = TAXI; else if (c.k === 11) c.color = AMB;
  if (SPEC[c.k].two) c.rider = { phase: 0, gait: 0, pose: 1, wave: 0, size: 1, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), 0, c.k === 14 ? 6 : 1], sex: R() < .7 ? 0 : 1 };
}
const BUS = new THREE.Color('#b8241f'), COAT = ['#20242c', '#2d3f5e', '#6d2a2a', '#4a5a3a', '#8a8378', '#c4bfb2', '#b0762f', '#3b3b3f', '#7d9bb0', '#a84a55', '#e0ddd2', '#556b6b', '#1f6f8b', '#d8a21f', '#7b4b8a', '#c2562b', '#e6b8b0', '#2f7a4a'].map(c => new THREE.Color(c).toArray()), PANTS = ['#1d2430', '#2c3850', '#3a3632', '#6b6355', '#15171a', '#51555a'].map(c => new THREE.Color(c).toArray());
const FUR = ['#5a3b22', '#1a1816', '#b09468', '#d8d2c6', '#7a4a28'].map(c => new THREE.Color(c).toArray());
const R = Math.random, pick = a => a[R() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const turn = a => Math.atan2(Math.sin(a), Math.cos(a));

// vardagsfolk: de flesta vanliga, en del med ryggsäck, en del Svensson och (mest nattetid) någon skum typ
const styleOf = hour => { const w = R(); return w < .13 ? 7 : w < (hour > 21 || hour < 5 ? .3 : .17) ? 5 : w < .45 ? 1 : 0; };

// dygnsrytm: hur många som är ute, och var de stannar till (timme → andel)
const BUSY = h => (h < 2 ? .4 : h < 5 ? .22 : h < 7 ? .55 : h < 9 ? 1 : h < 11 ? .75 : h < 18 ? 1 : h < 22 ? .9 : .6);
const HANG = { buss: h => (h >= 6 && h < 9 ? 5 : h >= 15 && h < 19 ? 2.5 : h >= 5 && h < 24 ? 1 : .15), butik: h => (h >= 9 && h < 20 ? 1.5 : h >= 7 && h < 22 ? .7 : .1), krog: h => (h >= 17 || h < 1 ? 4 : h >= 11 && h < 17 ? 1.2 : h < 3 ? 1.5 : .1) };

export class Life {
  constructor(nav, world, ground, solids, bodies) {
    this.w = world; this.ground = ground; this.fleet = new Fleet(); this.crowd = new Crowd(bodies); this.group = new THREE.Group(); this.group.add(this.fleet.group, this.crowd.group);
    this.hang = []; // [x, z, riktning, sällskap, sort]
    this.hourNow = 9.5;
    this.edges = nav.e.map(([a, b, k, one, kmh, p]) => {
      const pts = [], L = [0]; let bridge = false;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] / 10, z = -p[i + 1] / 10, y = p[i + 2] / 100;
        if (pts.length) L.push(L.at(-1) + Math.hypot(x - pts.at(-1)[0], z - pts.at(-1)[2]));
        if (Math.abs(y - ground.height(x, z)) > .5) bridge = true;
        pts.push([x, y, z]);
      }
      return { a, b, k, one, v: kmh / 3.6, pts, L, len: L.at(-1), w: world.widths[k] || 2, bridge, stops: [] };
    }).filter(e => e.len > .5);
    // gångvägar som går genom en huskropp (tunnelbanan, gallerior) används inte
    const cells = new Map(), C = 40;
    for (const h of solids) if (!h.open && h.foot < 0) {
      const r = h.rings[0], X = r.map(p => p[0]), Z = r.map(p => -p[1]);
      for (let i = Math.floor(Math.min(...X) / C); i <= Math.max(...X) / C; i++) for (let j = Math.floor(Math.min(...Z) / C); j <= Math.max(...Z) / C; j++) { const k = i * 1000 + j; cells.has(k) ? cells.get(k).push(h.rings) : cells.set(k, [h.rings]); }
    }
    const indoors = (x, z) => (cells.get(Math.floor(x / C) * 1000 + Math.floor(z / C)) || []).some(rings => {
      let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > -z) !== (r[j][1] > -z) && x < (r[j][0] - r[i][0]) * (-z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
      return c;
    });
    this.indoors = indoors;
    this.edges = this.edges.filter(e => { if (!WALK[e.k] || DRIVE[e.k]) return true; for (let s = .5; s < e.len; s += 2) { const q = this.on(e, s); if (indoors(q[0], q[2])) return false; } return true; });
    const net = kinds => {
      const at = Array.from({ length: nav.n }, () => []);
      for (const e of this.edges) if (kinds[e.k]) { at[e.a].push([e, 1]); if (!e.one || kinds === WALK) at[e.b].push([e, -1]); }
      const spots = [];
      for (const e of this.edges) if (kinds[e.k]) for (let s = Math.min(6, e.len / 2); s < e.len; s += 18) { const q = this.on(e, s); spots.push([q[0], q[2], e, s, kinds[e.k]]); }
      return { at, spots };
    };
    this.cars = []; this.folk = []; this.roads = net(DRIVE); this.paths = net(WALK);
    for (const [x, y] of world.props.bus || []) { // hållplatser läggs på närmaste väg
      let best = [16];
      for (const [e, s] of this.roads.spots.filter(q => Math.hypot(q[0] - x, q[1] + y) < 30 && q[2].k !== 'motorway' && q[2].k !== 'service').map(q => [q[2], q[3]]))
        for (let u = Math.max(0, s - 10); u < Math.min(e.len, s + 10); u += 2) { const p = this.on(e, u), d = Math.hypot(p[0] - x, p[2] + y); if (d < best[0]) best = [d, e, u, (p[3] * (-y - p[2]) - p[4] * (x - p[0])) > 0 ? 1 : -1]; }
      if (best[1]) best[1].stops.push([best[2], best[3]]);
    }
    this.flock = new Flock(this); this.traffic = new Traffic(this); this.t = 0; this.quota = [40, 60]; this.busy = 1; this.solids = []; this.honk = 0;
    this.parked = [];
    for (let i = 0; i < world.cars.length; i += 3) {
      const x = world.cars[i], z = -world.cars[i + 1], a = world.cars[i + 2] + (i % 2 ? Math.PI : 0), k = [0, 1, 2, 0, 1, 2, 1, 3, 0, 1, 8, 2, 13, 0, 12, 10, 1, 14][(i * 7) % 18], h = u => ground.height(x + Math.cos(a) * u, z - Math.sin(a) * u);
      this.parked.push({ k, x, y: (h(1.3) + h(-1.3)) / 2 + .01, z, yaw: a, pitch: Math.atan2(h(1.3) - h(-1.3), 2.6), color: PAINT[(i * 5 + (i >> 3)) % PAINT.length], v: 0, roll: 0, brake: 0, parked: true });
    }
    this.lot = new Map(); for (const c of this.parked) this.slot(c).push(c);
    this.idle = []; this.units = []; // idle: lämnade och knuffade bilar. units: bilar som spelet styr (polis, uppdrag)
    // trafikljus: vägar som slutar i en korsning med ljus
    this.lit = new Map(); const sig = world.props.signal || [];
    for (const e of this.edges) if (DRIVE[e.k]) for (const [d, s] of [[1, e.len], [-1, 0]]) { const q = this.on(e, s); if (this.roads.at[d > 0 ? e.b : e.a].length > 2 && sig.some(([x, y]) => Math.hypot(q[0] - x, q[2] + y) < 24)) this.lit.set(e.a + '/' + e.b + '/' + d, Math.abs(q[3]) > Math.abs(q[4]) ? 0 : 1); }
    // sittplatser på bänkarna och småprat på torgen
    this.seats = (world.props.bench || []).map(([x, y]) => [x, -y]);
    const lake = [...world.water].sort((a, b) => b.r[0].length - a.r[0].length)[0];
    this.ducks = Array.from({ length: 14 }, (_, i) => { const r = lake.r[0], j = (i * 37 % (r.length / 2)) * 2; return { x: r[j] / 10, z: -r[j + 1] / 10, y: lake.y, a: i }; });
    this.lake = lake.r[0];
  }

  /** Punkt på en kant: [x, y, z, riktning x, riktning z, lutning]. */
  on(e, s, side = 0) {
    const L = e.L; let i = 0; while (i < L.length - 2 && L[i + 1] < s) i++;
    const a = e.pts[i], b = e.pts[i + 1], d = L[i + 1] - L[i] || 1, u = clamp((s - L[i]) / d, 0, 1), dx = (b[0] - a[0]) / d, dz = (b[2] - a[2]) / d;
    return [a[0] + (b[0] - a[0]) * u - dz * side, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + dx * side, dx, dz, (b[1] - a[1]) / d];
  }
  /** 0 rött, 1 gult, 2 grönt för korsande riktningar. */
  phase(g) { const t = (this.t + g * 14) % 28; return t < 11 ? 2 : t < 13.5 ? 1 : 0; }
  slot(c) { const k = Math.floor(c.x / 16) * 100003 + Math.floor(c.z / 16); if (!this.lot.has(k)) this.lot.set(k, []); return this.lot.get(k); }
  /** Alla bilar inom r meter. */
  near(x, z, r, out = []) {
    out.length = 0; const ok = c => Math.abs(c.x - x) < r && Math.abs(c.z - z) < r && Math.hypot(c.x - x, c.z - z) < r;
    for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) for (const c of this.lot.get(i * 100003 + j) || []) if (ok(c)) out.push(c);
    for (const L of [this.idle, this.cars, this.units]) for (const c of L) if (ok(c)) out.push(c);
    return out;
  }
  /** Tar en bil ur trafiken eller parkeringen så att fysiken kan flytta den. */
  free(c) {
    if (c.parked) { const s = this.slot(c); s.splice(s.indexOf(c), 1); this.parked.splice(this.parked.indexOf(c), 1); c.parked = false; this.idle.push(c); }
    else if (this.cars.includes(c)) { this.cars.splice(this.cars.indexOf(c), 1); c.e = c.nx = null; this.idle.push(c); }
    return body(c);
  }
  /** Bilar utan förare: rullar ut, knuffas och blir stående. */
  coast(dt, me) {
    const w = this.phys; if (!w) return;
    for (let i = this.idle.length; i-- > 0;) {
      const c = this.idle[i], d = Math.hypot(c.x - me.x, c.z - me.z);
      if (d > 300 && !c.keep) { this.idle.splice(i, 1); continue; }
      if (c.vx || c.vz || c.spin || c.air) for (let k = 0; k < 2; k++) if (loose(c, dt / 2, w)) { const v = hitWorld(c, w.walls, w.posts, this.ground, w.extent); if (c.smash) this.onSmash?.(c, c.smash); if (v > 3) this.onCrash?.(c, v, null); for (const o of this.near(c.x, c.z, 7, this.tmp ||= [])) if (o !== c && !o.driver) this.push(c, o); }
    }
  }
  push(a, b) {
    if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 14) return 0;
    const was = b.vx === undefined, m = b.parked && [b.x, b.z, b.yaw]; if (this.cars.includes(b)) { b.vx = Math.cos(b.yaw) * b.v; b.vz = -Math.sin(b.yaw) * b.v; b.spin = 0; }
    const v = hitCar(a, b); if (!v) { if (m) [b.x, b.z, b.yaw] = m; return 0; }
    if (b.parked && v > 1.2) { const s = (m && Math.floor(m[0] / 16) * 100003 + Math.floor(m[1] / 16)), L = this.lot.get(s); L?.splice(L.indexOf(b), 1); this.parked.splice(this.parked.indexOf(b), 1); b.parked = false; this.idle.push(b); }
    else if (b.parked) { [b.x, b.z, b.yaw] = m; b.vx = b.vz = b.spin = 0; }
    else if (this.cars.includes(b)) { if (v > 4.5) { this.free(b); this.onWreck?.(b, v); } else { b.v *= .3; b.vx = b.vz = b.spin = undefined; b.shy = this.t + 2; } }
    if (v > 1.5) this.onCrash?.(a, v, b);
    return v;
  }
  /** Folk springer från något farligt. */
  scare(x, z, r, sec = 9) { for (const p of this.folk) if (p.kind !== 'free' && !(p.hp <= 0) && Math.hypot(p.x - x, p.z - z) < r) { if (!(p.flee > this.t)) this.onScare?.(p); p.flee = this.t + sec * (.7 + R() * .6); p.from = [x, z]; p.turned = false; } }

  height(e, x, z, y) { return e.bridge ? y : this.ground.height(x, z); }

  /** Nästa vägbit i en korsning; hellre rakt fram och större gator, aldrig in i en återvändsgränd. */
  next(o, net, weight) {
    const e = o.e, node = o.dir > 0 ? e.b : e.a, p = this.on(e, o.dir > 0 ? e.len : 0), hx = p[3] * o.dir, hz = p[4] * o.dir;
    let best = null, top = 0;
    for (const [f, dir] of net.at[node]) {
      if (f === e) continue;
      const q = this.on(f, dir > 0 ? 0 : f.len), c = q[3] * dir * hx + q[4] * dir * hz, end = net.at[dir > 0 ? f.b : f.a].length < 2 && f.len < 150;
      const w = (weight[f.k] || .1) * (1.15 + c) ** 1.6 * (end ? .02 : 1) * (o.bus ? (f.stops.length ? 8 : 1) * (f.k === 'service' ? .01 : 1) : 1) * (.3 + R());
      if (w > top && (c > -.75 || net === this.paths)) { top = w; best = [f, dir]; }
    }
    return best;
  }

  place(net, lo, hi, me, ok) {
    let best = null, top = 0;
    for (let i = 0; i < 60; i++) {
      const s = pick(net.spots), d = Math.hypot(s[0] - me.x, s[1] - me.z);
      if (d < lo || d > hi || !ok(s, d)) continue;
      const w = s[4] * R() / (net === this.paths ? 20 + d : 60); if (w > top) { top = w; best = s; }
    }
    return best;
  }

  setBusy(night) { this.busy = night === 1 ? .35 : night > .3 ? .8 : 1; }

  update(dt, me, view, instant = false) {
    this.t += dt; dt = Math.min(dt, .05); this.n = (this.n || 0) + 1;
    const night = this.busy < .5;
    const hidden = (s, d) => instant || d > 170 || (s[0] - me.x) * view.x + (s[1] - me.z) * view.z < -.2 * d;
    const carsMax = Math.round(this.quota[0] * this.busy), folkMax = Math.round(this.quota[1] * BUSY(this.hourNow));
    for (let n = instant ? 500 : 2; n-- > 0 && this.cars.length < carsMax;) {
      const s = this.place(this.roads, instant ? 12 : 60, 330, me, hidden);
      if (!s || this.cars.some(c => Math.hypot(c.x - s[0], c.z - s[1]) < 14)) continue;
      const [x, z, e, at] = s, dir = e.one || R() < .5 ? 1 : -1, bus = e.k !== 'motorway' && e.k !== 'service' && this.cars.filter(c => c.bus).length < 3 && R() < .25 && this.roads;
      const c = { e, dir, s: dir > 0 ? at : e.len - at, v: e.v * .6, k: bus ? 4 : pick(e.k === 'motorway' ? [0, 1, 2, 3, 9, 9, 10] : [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 7, 7, 8, 9, 10, 11, 12, 13, 13, 14, 16, 16, 16, 17, 18, 19, 19, 21]), bus, color: bus ? BUS : pick(PAINT), wait: 0, stuck: 0, roll: 0, brake: 0, x, z, done: null, temper: R() < .07 ? 1.3 : .85 + R() * .3 };
      dressUp(c); const q = this.lane(c, c.s); c.x = q[0]; c.y = q[1]; c.z = q[2]; c.yaw = Math.atan2(-q[4], q[3]); c.pitch = 0;
      this.cars.push(c);
    }
    for (let n = instant ? 500 : 2; n-- > 0 && this.folk.length < folkMax;) this.spawn(me, hidden, instant);
    this.drive(dt, me); this.coast(dt, me); this.flock.update(dt, me, this.hourNow); this.walk(dt, me);
    this.draw(me, night, dt);
  }

  lane(c, s) {
    const e = c.e, q = this.on(e, c.dir > 0 ? s : e.len - s), off = (e.one ? 0 : Math.min(e.w / 4, 1.9)) - (c.pass || 0);
    const dx = q[3] * c.dir, dz = q[4] * c.dir;
    return [q[0] - dz * off, q[1], q[2] + dx * off, dx, dz, q[5] * c.dir];
  }

  drive(dt, me) {
    this.solids.length = 0;
    const cars = this.cars, still = this.idle.concat(this.units), T = this.traffic; T.begin(still);
    for (const c of this.near(me.x, me.z, 14, this.tmp2 ||= [])) if (!c.e && !c.driver) for (const [x, z, r] of ringsOf(c)) this.solids.push([x, z, r, c.y, c.y + (c.k === 4 ? 3 : 1.5)]);
    for (let i = cars.length; i-- > 0;) {
      const c = cars[i], hw = c.bus ? 6 : 2.4;
      if (Math.hypot(c.x - me.x, c.z - me.z) > 380 || (c.stuck > 25 && Math.hypot(c.x - me.x, c.z - me.z) > 45)) { cars.splice(i, 1); continue; }
      const far = Math.hypot(c.x - me.x, c.z - me.z) > 130;
      if (far && (i + this.n) % 4) { c.owe = (c.owe || 0) + dt; c.x += Math.cos(c.yaw) * c.v * dt; c.z -= Math.sin(c.yaw) * c.v * dt; c.y += Math.sin(c.pitch) * c.v * dt; c.roll += c.v * dt; continue; } // rullar rakt fram mellan uträkningarna
      const now = dt; dt += c.owe || 0; const ahead = c.v * (c.owe || 0); c.owe = 0;
      if (!c.nx) c.nx = this.next(c, this.roads, DRIVE);
      const left = c.e.len - c.s; let want = c.e.v * c.temper;
      // sakta in före kurvor och korsningar
      const look = 5 + c.v * 1.1, tip = c.s + look <= c.e.len ? this.lane(c, c.s + look) : c.nx ? this.lane({ e: c.nx[0], dir: c.nx[1] }, Math.min(c.nx[0].len, look - left)) : null;
      if (tip) { const bend = 1 - (tip[3] * Math.cos(c.yaw) - tip[4] * Math.sin(c.yaw)); want = Math.min(want, Math.max(3.2, c.e.v * (1 - bend * 1.5))); }
      else want = Math.min(want, 4);
      if (c.nx && left < 18 && this.roads.at[c.dir > 0 ? c.e.b : c.e.a].length > 2 && c.e.k !== 'motorway') want = Math.min(want, 7);
      const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw);
      let gap = 1e9, block = null;
      const see = (x, z, r, who) => { if (who === c.around) return; const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); if (f > 0 && f < 12 + c.v * 2 && l < 1.05 + r) { const g = f - hw - r; if (g < gap) { gap = g; block = who; } } };
      for (const o of cars) if (o !== c) {
        const same = Math.cos(o.yaw - c.yaw);
        if (same < -.6) continue; // möte
        const j = cars.indexOf(o), dx = o.x - c.x, dz = o.z - c.z; if (dx * fx + dz * fz <= 0) continue;
        if (dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw) < 0 && i < j) continue; // båda framför varandra: en i taget
        if (same < .5 && c.stuck > 5 && (o.stuck < 2 || i < j)) continue;
        see(o.x - Math.cos(o.yaw) * (o.bus ? 4 : 1.4), o.z + Math.sin(o.yaw) * (o.bus ? 4 : 1.4), .9, o); see(o.x + Math.cos(o.yaw) * (o.bus ? 4 : 1.4), o.z - Math.sin(o.yaw) * (o.bus ? 4 : 1.4), .9, o);
      }
      for (const p of this.folk) if (Math.abs(p.x - c.x) + Math.abs(p.z - c.z) < 45 && p.kind !== 'sit') see(p.x, p.z, Math.abs(Math.cos(p.yaw - c.yaw)) > .8 ? -.1 : .3, p);
      for (const o of still) if (Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 45) for (const [x, z] of ringsOf(o)) see(x, z, .8, o);
      if (Math.abs(me.y - c.y) < 2) see(me.x, me.z, me.r || .35, me);
      if (c.shy > this.t) want = 0;
      if (left < 24 && left > 1 && (this.lit.size && this.lit.has(c.e.a + '/' + c.e.b + '/' + c.dir))) { const p = this.phase(this.lit.get(c.e.a + '/' + c.e.b + '/' + c.dir)); if (p === 0 || (p === 1 && left > 10)) { want = Math.min(want, Math.max(0, (left - 4) * .6)); if (c.v < .3) c.stuck = 0; } }
      if (c.panic > this.t) want = Math.max(want, gap > 9 ? c.e.v * 1.6 : 0);
      want = T.follow(c, want, gap, block);
      want = T.junction(c, want, left);
      want = T.emergency(c, want, fx, fz);
      T.overtake(c, block, gap); if (c.around) want = Math.min(Math.max(want, gap > .5 ? 2.5 : 0), 4.5);
      T.drift(c, dt);
      if (c.bus && c.wait <= 0) for (const [s, side] of c.e.stops) { const d = (c.dir > 0 ? s : c.e.len - s) - c.s; if (side === c.dir && c.done !== c.e && d > -1 && d < 26) { want = Math.min(want, Math.max(0, d * .5)); if (d < 1) { c.wait = 9; c.done = c.e; this.busStop(c); } } }
      if (c.wait > 0) { c.wait -= dt; want = 0; }
      const acc = clamp((want - c.v) * 2, -7, 1.9); c.brake += ((acc < -.8 || c.v < .3 ? 1 : 0) - c.brake) * Math.min(1, dt * 10);
      c.v = Math.max(0, c.v + acc * dt); c.stuck = c.v < .2 && c.wait <= 0 ? c.stuck + dt : 0;
      if (block === me && c.stuck > 3 && this.t - this.honk > 5) { this.honk = this.t; this.onHonk?.(c); }
      c.s += c.v * dt; c.roll += c.v * dt - ahead;
      if (c.s >= c.e.len) {
        if (!c.nx) { cars.splice(i, 1); dt = now; continue; } // vägens slut vid kartkanten
        c.s -= c.e.len; [c.e, c.dir] = c.nx; c.nx = null; c.s = Math.min(c.s, c.e.len);
      }
      // framaxeln följer körfältet mjukt, bakdelen släpar efter
      const base = c.bus ? 6 : 2.7, q = this.lane(c, c.s), k = 1 - Math.exp(-dt * (1 + c.v * .55));
      const X = c.x + fx * base / 2, Z = c.z + fz * base / 2, tx = q[0] + q[3] * base / 2, tz = q[2] + q[4] * base / 2;
      let mx = (tx - X) * k, mz = (tz - Z) * k; const step = Math.hypot(mx, mz), max = c.v * dt * 1.6 + 1e-4; if (step > max) { mx *= max / step; mz *= max / step; }
      const NX = X + mx, NZ = Z + mz, bx = c.x - fx * base / 2, bz = c.z - fz * base / 2, L = Math.hypot(NX - bx, NZ - bz) || 1, ux = (NX - bx) / L, uz = (NZ - bz) / L;
      c.x = NX - ux * base / 2; c.z = NZ - uz * base / 2; c.yaw = Math.atan2(-uz, ux);
      const h = u => this.height(c.e, c.x + ux * u, c.z + uz * u, q[1] + q[5] * u), hf = h(base / 2), hb = h(-base / 2);
      c.y = (hf + hb) / 2; c.pitch += (Math.atan2(hf - hb, base) - c.pitch) * Math.min(1, dt * 8);
      dt = now;
      if (!far) for (const u of c.bus ? [-5, -3, -1, 1, 3, 5] : [-1.3, 0, 1.3]) this.solids.push([c.x + ux * u, c.z + uz * u, c.bus ? 1.3 : 1, c.y, c.y + (c.bus ? 3 : 1.5)]);
    }
  }

  spawn(me, hidden, instant) {
    const r = R(), want = R();
    if (want < .22 && this.gather(me, hidden)) return;
    const h = this.hourNow, free = want > .84 && this.seats.filter(s => (s.length < 3 || h >= 11 && h < 23) && Math.hypot(s[0] - me.x, s[1] - me.z) < 130 && !this.folk.some(p => p.seat === s)), seat = free.length && pick(free);
    const p = { phase: R() * 6, gait: 1, pose: 0, wave: 0, size: .94 + R() * .14, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), R() < .45 ? 1 : 0, styleOf(this.hourNow)], paint: pick(PAINT), side: 0, v: 0, polite: R() < .5, sex: R() < .5 ? 0 : 1 }; p.look[2] = R() < (p.sex ? .75 : .06) ? 1 : 0;
    if (seat) { if (!hidden(seat, Math.hypot(seat[0] - me.x, seat[1] - me.z))) return; Object.assign(p, { kind: 'sit', seat, x: seat[0], z: seat[1], pose: 1, gait: 0, yaw: this.seatYaw?.(seat) || 0 }); this.folk.push(p); return; }
    const s = this.place(this.paths, instant ? 5 : 30, 190, me, hidden);
    if (!s) return;
    const e = s[2], road = DRIVE[e.k];
    Object.assign(p, { e, dir: R() < .5 ? 1 : -1, x: s[0], z: s[1], yaw: 0 }); p.s = p.dir > 0 ? s[3] : e.len - s[3];
    if (r > .84 && !['steps', 'path'].includes(e.k)) { p.kind = 'bike'; p.pose = 2; p.v = 4 + R() * 2; }
    else if (r > .74) { p.kind = 'run'; p.v = 2.7 + R() * .6; p.gait = 1.8; p.look[3] = 0; }
    else { p.kind = 'walk'; p.v = 1.15 + R() * .45; if (r > .6) p.dog = { fur: pick(FUR), size: .6 + R() * .6, x: s[0], z: s[1], yaw: 0, phase: 0, gait: 1 }; }
    p.lane = road ? 1 : 0; p.off = .25 + R() * .5;
    const q = this.path(p); p.x = q[0]; p.z = q[2]; p.y = this.height(e, q[0], q[2], q[1]);
    this.folk.push(p);
    // sällskap
    if (p.kind === 'walk' && !p.dog && R() < .45) for (let n = R() < .75 ? 1 : 2 + (R() < .4), k = 1; k <= n; k++) { const sex = R() < .5 ? 0 : 1; this.folk.push({ ...p, mate: p, slot: k, top: pick(COAT), legs: pick(PANTS), sex, look: [R() ** 1.6, R(), R() < (sex ? .75 : .06) ? 1 : 0, 0], size: .95 + R() * .1, phase: R() * 6, gait: 1 }); }
  }

  /** Ett litet sällskap som står och pratar, eller någon som väntar: vid butiker, krogar och busshållplatser. */
  gather(me, hidden) {
    const near = this.hang.filter(h => { const d = Math.hypot(h[0] - me.x, h[1] - me.z); return d < 140 && d > 4 && hidden(h, d) && !this.folk.some(p => p.at === h); });
    if (!near.length) return false; const w = near.map(h => (HANG[h[4]] || HANG.butik)(this.hourNow)), top = Math.max(...w); if (R() * 5 > top) return false; let r = R() * w.reduce((a, b) => a + b, 0), j = 0; while ((r -= w[j]) > 0 && j < near.length - 1) j++;
    const h = near[j], [x, z, yaw, size] = h, n = size > 1 || h[4] === 'buss' && this.hourNow >= 6 && this.hourNow < 9 ? 2 + (R() < .3) : 1;
    for (let i = 0; i < n; i++) {
      const a = yaw + i * 6.283 / n, px = n > 1 ? x - Math.cos(a) * .55 : x, pz = n > 1 ? z + Math.sin(a) * .55 : z, sex = R() < .5 ? 0 : 1;
      this.folk.push({ kind: 'stand', at: h, alone: n === 1, x: px, z: pz, yaw: n > 1 ? a : yaw, phase: R() * 6, gait: 0, pose: 0, wave: 0, size: .94 + R() * .14, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), R() < (sex ? .75 : .06) ? 1 : 0, styleOf(this.hourNow)], paint: pick(PAINT), side: 0, v: 0, polite: R() < .4, sex });
    }
    return true;
  }

  /** Bussen har stannat: de som väntat kliver på och några andra kliver av. */
  busStop(c) {
    let boarded = 0;
    for (let i = this.folk.length; i-- > 0;) { const p = this.folk[i]; if (p.at?.[4] === 'buss' && p.kind === 'stand' && !p.keep && Math.hypot(p.x - c.x, p.z - c.z) < 18) { this.folk.splice(i, 1); boarded++; } }
    const s = this.roadless(c.x + Math.sin(c.yaw) * 4, c.z + Math.cos(c.yaw) * 4); if (!s) return;
    for (let n = boarded ? 2 : R() < .6 ? 1 : 0; n-- > 0;) {
      const sex = R() < .5 ? 0 : 1, p = { kind: 'walk', e: s[2], dir: R() < .5 ? 1 : -1, x: s[0] + n, z: s[1], yaw: 0, v: 1.2 + R() * .4, phase: R() * 6, gait: 1, pose: 0, wave: 0, size: .94 + R() * .14, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), R() < (sex ? .75 : .06) ? 1 : 0, styleOf(this.hourNow)], paint: null, side: 0, polite: R() < .5, sex, lane: 0, off: .4 };
      p.s = p.dir > 0 ? s[3] : s[2].len - s[3]; p.y = this.ground.height(p.x, p.z); this.folk.push(p);
    }
  }

  roadless(x, z) { let b = null, d = 80; for (const s of this.paths.spots) { const q = Math.hypot(s[0] - x, s[1] - z); if (q < d) { d = q; b = s; } } return b; }

  path(p) { const q = this.on(p.e, p.dir > 0 ? p.s : p.e.len - p.s), off = (DRIVE[p.e.k] ? p.e.w / 2 - .15 + (p.aside || 0) : Math.min(p.off, p.e.w / 2 - .2) + (p.kind === 'bike' ? .2 : 0)) + (DRIVE[p.e.k] ? Math.max(-.15, p.av || 0) : p.av || 0), dx = q[3] * p.dir, dz = q[4] * p.dir, wall = this.indoors(q[0] - dz * (off + .45), q[2] + dx * (off + .45)); return [q[0] - dz * (wall ? 0 : off), q[1], q[2] + dx * (wall ? 0 : off), dx, dz]; }

  walk(dt, me) {
    for (let i = this.folk.length; i-- > 0;) {
      const p = this.folk[i], d = Math.hypot(p.x - me.x, p.z - me.z);
      if (p.kind === 'free') continue;
      if (p.hp <= 0) { p.wave = Math.min(1, p.wave + dt * 2.6); p.pose = 4; p.lie = (p.lie || 0) + dt; if (p.vy !== undefined) { p.vy -= 9.8 * dt; p.y += p.vy * dt; p.yaw += (p.spin || 0) * dt; const floor = this.height({}, p.x, p.z, p.y); if (p.y <= floor && p.vy < 0) { p.y = floor; if (p.vy < -4) { p.vy *= -.25; p.spin *= .4; } else p.vy = undefined; } } if (p.fly) { p.x += p.fly[0] * dt; p.z += p.fly[1] * dt; const drag = 1 - dt * (p.vy === undefined ? 3 : .4); p.fly[0] *= drag; p.fly[1] *= drag; if (p.vy === undefined) p.y = this.height({}, p.x, p.z, p.y); } if (d > 60 && p.lie > 20 || p.lie > 90 || d > 230) this.folk.splice(i, 1); continue; }
      if (p.gone || d > 230 && !p.keep || (p.mate && !this.folk.includes(p.mate))) { this.folk.splice(i, 1); continue; }
      if (d > 90 && p.kind !== 'sit' && p.kind !== 'stand' && (i + this.n) % 4) { p.owe = (p.owe || 0) + dt; continue; }
      const now = dt; dt = Math.min(.2, dt + (p.owe || 0)); p.owe = 0; this.stride(p, d, dt, me); dt = now;
    }
  }

  /** En persons nästa steg. */
  stride(p, d, dt, me) {
    if (p.watch && this.onWatch?.(p, dt)) return;
    p.wave += ((p.polite && d < 4.5 && p.kind !== 'bike' ? 1 : 0) - p.wave) * Math.min(1, dt * 6);
    const run = p.flee > this.t;
    if (run) {
      p.wave = 0; if (p.pose > 7) p.pose = 0;
      if (p.mate || p.kind === 'sit' || p.kind === 'stand' || p.kind === 'queue') { const s = this.roadless(p.x, p.z); if (!s) return; p.mate = null; p.kind = 'walk'; p.pose = 0; p.seat = null; p.v = 1.3; p.e = s[2]; p.dir = 1; p.s = s[3]; p.now = 1; p.off = .4; p.y ??= this.ground.height(p.x, p.z); }
      if (!p.turned) { p.turned = true; const q = this.on(p.e, p.dir > 0 ? p.s : p.e.len - p.s); if (q[3] * p.dir * (p.x - p.from[0]) + q[4] * p.dir * (p.z - p.from[1]) < 0) { p.dir *= -1; p.s = p.e.len - p.s; } }
    }
    if (p.kind === 'queue') return;
    if (p.kind === 'sit') { p.y ??= this.ground.height(p.x, p.z); return; }
    if (p.kind === 'stand') { p.y ??= this.ground.height(p.x, p.z); const talk = !p.alone && Math.sin(this.t * .7 + p.phase * 3) > .55 ? .22 + .1 * Math.sin(this.t * 5 + p.phase) : 0; const near = p.polite && d < 3.5; if (p.pose === 0 || p.pose > 7) p.pose = talk && !near ? 8 : p.alone && !near && Math.sin(this.t * .11 + p.phase * 5) > .8 ? 9 : 0; if (!near) p.wave = 0; if (p.alone) p.yaw += Math.sin(this.t * .23 + p.phase) * dt * .25; return; }
    if (p.mate) { // bredvid den andra
      const m = p.mate, side = p.slot === 2 ? .1 : -.62, back = p.slot > 1 ? 1 : 0; let tx = m.x + Math.sin(m.yaw) * side - Math.cos(m.yaw) * back, tz = m.z + Math.cos(m.yaw) * side + Math.sin(m.yaw) * back;
      if (this.indoors(tx + (tx - m.x) * .6, tz + (tz - m.z) * .6)) { tx = m.x - Math.cos(m.yaw) * .75; tz = m.z + Math.sin(m.yaw) * .75; } // vid en vägg går man bakom i stället
      p.x += (tx - p.x) * Math.min(1, dt * 4); p.z += (tz - p.z) * Math.min(1, dt * 4); p.yaw = m.yaw; p.gait = m.gait; p.phase += m.now * dt * 4.6; p.y = this.height(m.e, p.x, p.z, m.y); return;
    }
    if (p.kind === 'walk' && !run && (p.pose === 0 || p.pose === 9)) p.pose = p.look[1] < .09 ? 9 : 0; // en del går och tittar i telefonen
    // väntar på bilar som kommer nära, och på spelaren
    let near = 0; if (DRIVE[p.e.k]) for (const c of this.cars) if (Math.abs(c.x - p.x) + Math.abs(c.z - p.z) < 16) near = Math.max(0, 1.5 - p.e.w / 4); // kliver åt sidan på smala vägar
    p.aside = (p.aside || 0) + (near - (p.aside || 0)) * Math.min(1, dt * 2);
    let v = run ? Math.max(4.8, p.v) : p.v * (p.slow ?? 1); const ux = Math.cos(p.yaw), uz = -Math.sin(p.yaw);
    const f = (me.x - p.x) * ux + (me.z - p.z) * uz, l = Math.abs((me.x - p.x) * uz - (me.z - p.z) * ux); if (!run && f > 0 && f < 1.4 && l < .6 && Math.abs(me.y - p.y) < 2) v = 0;
    for (const c of this.cars) if (c.v > 1) { const a = c.x - p.x, b = c.z - p.z, t = a * ux + b * uz; if (t > 0 && t < 5 && Math.hypot(a, b) < 5 + c.v * .5 && -(a * Math.cos(c.yaw) - b * Math.sin(c.yaw)) > 0 && Math.abs(Math.cos(c.yaw - p.yaw)) < .7) v = 0; }
    p.now = (p.now ?? v) + (v - (p.now ?? v)) * Math.min(1, dt * 5);
    p.s += p.now * dt;
    if (p.s >= p.e.len) { const n = this.next(p, this.paths, WALK); if (n) { p.s -= p.e.len; [p.e, p.dir] = n; p.s = Math.min(p.s, p.e.len); } else { p.dir *= -1; p.s = 0; } }
    const q = this.path(p), k = 1 - Math.exp(-dt * (p.kind === 'bike' ? 3 : 2.2)), tx = q[0] + q[3] * .6, tz = q[2] + q[4] * .6;
    let mx = (tx - p.x) * k, mz = (tz - p.z) * k; const L = Math.hypot(mx, mz), max = p.now * dt * 1.5; if (L > max && L > 0) { mx *= max / L; mz *= max / L; }
    // på väg tillbaka till gångvägen går man runt husen, inte igenom dem
    const into = (ax, az) => this.indoors(p.x + ax + Math.sign(ax) * .4, p.z + az + Math.sign(az) * .4);
    if (into(mx, mz) && !this.indoors(p.x, p.z)) { if (!into(mx, 0) && Math.abs(mx) > Math.abs(mz) * .3) mz = 0; else if (!into(0, mz) && Math.abs(mz) > Math.abs(mx) * .3) mx = 0; else mx = mz = 0;
      if ((p.stuck = (p.stuck || 0) + dt) > 3 && d > 25 && !p.keep) p.hide = p.gone = true; } else p.stuck = 0;
    p.x += mx; p.z += mz; if (p.now > .1) p.yaw += turn(Math.atan2(-(tz - p.z), tx - p.x) - p.yaw) * Math.min(1, dt * 5);
    const y = this.height(p.e, p.x, p.z, q[1]); p.y += (y - p.y) * Math.min(1, dt * 12);
    p.gait = run && p.kind !== 'bike' ? 1.9 : p.kind === 'run' ? 1 + .8 * p.now / p.v : Math.min(1, p.now / 1.2); p.phase += p.now * dt * (run && p.kind !== 'bike' ? 2.3 : p.kind === 'run' ? 3.1 : p.kind === 'bike' ? 1.4 : 4.6);
    if (p.dog) { const g = p.dog, gx = p.x + ux * 1.1 + uz * .5, gz = p.z + uz * 1.1 - ux * .5, a = gx - g.x, b = gz - g.z, D = Math.hypot(a, b); g.x += a * Math.min(1, dt * 2.5); g.z += b * Math.min(1, dt * 2.5); if (D > .05) g.yaw += turn(Math.atan2(-b, a) - g.yaw) * Math.min(1, dt * 6); g.gait = Math.min(1, D * 2); g.phase += D * dt * 26; g.y = this.height(p.e, g.x, g.z, p.y); }
  }

  /** Den som sitter på en moped eller motorcykel. */
  seatRider(C, c, p) { const u = -.22; C.person(p, c.x + Math.cos(c.yaw) * u, c.y + (c.k === 14 ? .34 : .28), c.z - Math.sin(c.yaw) * u, c.yaw); }

  draw(me, night, dt) {
    const F = this.fleet, C = this.crowd, t = this.t;
    F.begin();
    for (const p of this.parked) F.add(p.k, p.x, p.y, p.z, p.yaw, p.pitch, p.color);
    for (const c of this.idle) { F.add(c.k, c.x, c.y + .01, c.z, c.yaw, c.pitch, c.color, 0, 0, c.roll, false, c.tilt, 0, damage(c)); if (c.mods) F.mods(c); }
    this.extra?.(F, C);
    for (const c of this.cars) F.add(c.k, c.x, c.y + .01, c.z, c.yaw, c.pitch, c.color, 1, c.brake, c.roll, this.lights, 0, 0, damage(c));
    F.end();
    C.begin(t);
    this.crew?.(C);
    for (const c of this.cars) if (c.rider) this.seatRider(C, c, c.rider);
    for (const p of this.folk) { if (p.hide) continue; C.person(p, p.x, p.y, p.z, p.yaw); if (p.dog) C.pet(p.dog.x, p.dog.y ?? p.y, p.dog.z, p.dog.yaw, p.dog.phase, p.dog.gait, p.dog.fur, p.dog.size); }
    C.end();
    // måsar som cirklar, änder på Flaten
    const n = night ? 0 : 14; C.birds.count = n;
    this.bx ??= me.x; this.bz ??= me.z; this.bx += (me.x - this.bx) * dt * .1; this.bz += (me.z - this.bz) * dt * .1;
    for (let i = 0; i < n; i++) { const w = (i % 3 ? 1 : -1) * (.16 + i % 5 * .025), a = t * w + i * 2.4, r = 24 + i * 9; C.birds.setMatrixAt(i, C.at(this.bx + Math.cos(a) * r + (i % 4) * 14, this.ground.height(clamp(this.bx, -1300, 1300), clamp(this.bz, -1400, 1400)) + 30 + i * 2.3 + Math.sin(t * .4 + i) * 3, this.bz + Math.sin(a) * r, -a - Math.sign(w) * Math.PI / 2, 1.1)); }
    C.birds.instanceMatrix.needsUpdate = true;
    C.ducks.count = 0;
    if (Math.hypot(this.ducks[0].x - me.x, this.ducks[0].z - me.z) < 900) {
      for (const q of this.ducks) {
        q.a += (R() - .5) * dt * 1.6; const nx = q.x + Math.cos(q.a) * dt * .35, nz = q.z - Math.sin(q.a) * dt * .35;
        if (this.wet(nx, nz)) { q.x = nx; q.z = nz; } else { q.a += dt * 3; if (!this.wet(q.x, q.z)) { q.x += (this.mid[0] - q.x) * .02; q.z += (this.mid[1] - q.z) * .02; } }
        C.ducks.setMatrixAt(C.ducks.count++, C.at(q.x, q.y - .02 + Math.sin(t * 2 + q.a) * .012, q.z, q.a));
      }
      C.ducks.instanceMatrix.needsUpdate = true;
    }
  }
  wet(x, z) {
    const r = this.lake; let c = false; const y = -z;
    this.mid ??= [r.reduce((s, v, i) => s + (i % 2 ? 0 : v), 0) / r.length * 2 / 10, -r.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) / r.length * 2 / 10];
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const yi = r[i + 1] / 10, yj = r[j + 1] / 10; if ((yi > y) !== (yj > y) && x < (r[j] - r[i]) / 10 * (y - yi) / (yj - yi) + r[i] / 10) c = !c; }
    return c;
  }
}
