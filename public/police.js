// Polis: brott, vittnen, efterlysning i fem nivåer, bilar som jagar, gripande och att skaka av sig dem.
import { seen } from './cull.js';
import * as THREE from 'three';
import { drive, hitWorld, body, SPEC, ringsOf } from './drive.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = a => Math.atan2(Math.sin(a), Math.cos(a)), pick = a => a[R() * a.length | 0];
// allvar i stjärnor, och hur långt det syns eller hörs
const CRIME = { stöld: [.5, 26], rån: [1, 32], krock: [.35, 26], misshandel: [.6, 28], skott: [.8, 75], mord: [1.3, 40], polisvåld: [1.3, 60], polismord: [2, 80], polisbil: [1.6, 60], explosion: [1.5, 140], langning: [.7, 22], sabotage: [1, 40], inbrott: [1, 30] };
const WHITE = new THREE.Color('#eceeed');

export class Police {
  constructor(g) { this.g = g; this.stars = 0; this.cars = []; this.calls = []; this.unseen = 0; this.hiding = false; this.next = 0; this.last = null; this.hold = 0; this.off = false; this.said = 0; this.presence = 1; }
  /** Ett brott räknas först när någon ser det och larmar. Poliser på plats larmar direkt. */
  crime(kind, x, z, victim) {
    if (!this.g.story.quiet?.(kind)) this.g.bonds.crime(kind, victim);
    if (this.g.final.busy) return; // under slutstriden har polisen fullt upp på annat håll
    if (this.off || this.g.story.quiet?.(kind)) return; const g = this.g, [w, r] = CRIME[kind], cop = g.fight.fighters.some(p => p.team === 'polis' && p.hp > 0 && Math.hypot(p.x - x, p.z - z) < r * 1.4) || this.cars.some(c => c.crew && Math.hypot(c.x - x, c.z - z) < r * 1.4);
    if (cop || this.stars > 0 && !this.hiding) { this.add(w, x, z); return; }
    if (this.calls.some(c => c.kind === kind && g.time - c.t0 < 3)) return;
    const see = g.life.folk.filter(p => p !== victim && p.hp !== 0 && p.kind !== 'free' && Math.hypot(p.x - x, p.z - z) < r && g.fight.clear([p.x, p.y + 1.6, p.z], [x, g.pos.y + 1.4, z])), n = see.length; let who = see.length ? pick(see) : null;
    if (!who && kind !== 'explosion' && (kind !== 'skott' || R() > .5)) return; // ingen såg
    if (who) { who.witness = true; g.ui.bubble(who, pick(g.text.larm)); g.sound.voice('prat', who, who.sex ? 1.6 : 1); }
    this.calls.push({ kind, w: w * (1 + Math.min(.5, n * .06)), x, z, who, t0: g.time, t: 3 + R() * 3.5 });
  }
  add(w, x, z) { const g = this.g, a = Math.ceil(this.stars); this.stars = Math.min(5, this.stars < 1 ? Math.max(1, this.stars + w) : this.stars + w * .55); this.seen(x, z); if (Math.ceil(this.stars) > a) { g.sound.ui('star'); g.sound.radio(); this.talk(a ? 'mer' : 'start'); } }
  seen(x, z) { this.last = [x, z]; this.unseen = 0; this.hiding = false; }
  talk(k) { const g = this.g; if (g.time - this.said < 7) return; this.said = g.time; g.ui.say('Polisradion', pick(g.text.radio[k]).replace('{gata}', g.street || 'Skarpnäck'), 4.5); }
  clear() { this.stars = 0; this.calls.length = 0; this.hold = 0; this.hiding = false; const L = this.g.life; for (const c of this.cars) { for (const p of c.crew || []) p.gone = 1; const i = L.units.indexOf(c); if (i >= 0 && c !== this.g.car) L.units.splice(i, 1); } this.cars = this.cars.filter(c => c === this.g.car); for (const p of [...this.g.fight.fighters]) if (p.team === 'polis' && !p.keep) { this.g.fight.fighters.splice(this.g.fight.fighters.indexOf(p), 1); const i = L.folk.indexOf(p); if (i >= 0) L.folk.splice(i, 1); } }

  /** Ny polisbil på en väg utom synhåll. */
  send(patrol) {
    const g = this.g, L = g.life, [tx, tz] = this.last && !patrol ? this.last : [g.pos.x, g.pos.z], v = g.ahead(); let s = null, top = 0;
    for (let i = 0; i < 90; i++) { const q = pick(L.roads.spots), d = Math.hypot(q[0] - tx, q[1] - tz), e = Math.hypot(q[0] - g.pos.x, q[1] - g.pos.z); if (d < 90 || d > 260 || q[2].k === 'motorway' || q[2].k === 'service' || e < 130 && (q[0] - g.pos.x) * v.x + (q[1] - g.pos.z) * v.z > 0) continue; const w = R() + 60 / d; if (w > top) { top = w; s = q; } }
    if (!s || L.near(s[0], s[1], 8, []).length) return null;
    const q = L.on(s[2], s[3]), c = body({ k: 5, x: s[0], z: s[1], y: q[1], yaw: Math.atan2(-q[4], q[3]), color: WHITE, v: 0, ai: true, siren: !patrol, crew: [], patrol }); c.crew = [0, 1].slice(0, patrol ? 1 : 2).map(() => ({ hp: 90 })); L.units.push(c); this.cars.push(c); return c;
  }
  /** Poliserna kliver ur bilen. */
  exit(p, c) { const g = this.g, i = c.crew?.indexOf(p) ?? 0, s = g.freeSpot(c.x - Math.sin(c.yaw) * (i ? -1.8 : 1.8), c.z - Math.cos(c.yaw) * (i ? -1.8 : 1.8), c.y + .2, .4), hard = this.stars; const o = g.fight.spawn(s.x, s.z, { team: 'polis', hp: 90, weapon: hard > 3.4 ? 'smg' : 'pistol', acc: .18 + hard * .05, home: null, cash: 0, top: [.01, .02, .05], legs: [.012, .016, .035], car: c }); o.look[3] = 2; o.look[1] = .35 + R() * .3; o.y = s.y; return o; }

  /** Förare: följer vägen till målet, tar sikte direkt när det är nära. */
  pilot(c, dt, T) {
    const g = this.g, d = Math.hypot(T[0] - c.x, T[1] - c.z); c.think = (c.think ?? 0) - dt; let tx = T[0], tz = T[1];
    if (c.think < 0) { c.think = .8; c.direct = d < 60 && g.fight.clear([c.x, c.y + 1, c.z], [T[0], g.ground.height(...T) + 1, T[1]]); if (!c.direct && (!c.way || !c.way.length || Math.hypot(c.way.at(-1)[0] - T[0], c.way.at(-1)[1] - T[1]) > 45)) { c.way = g.route(c.x, c.z, ...T); c.way.shift(); } }
    if (!c.direct && c.way?.length) { while (c.way.length > 1 && Math.hypot(c.way[0][0] - c.x, c.way[0][1] - c.z) < 6 + Math.abs(c.v) * .45) c.way.shift(); [tx, tz] = c.way[0]; }
    let lim = 99; const D0 = Math.hypot(tx - c.x, tz - c.z);
    if (!c.direct && c.way?.length) { // håll till höger och bromsa i tid inför kurvorna
      let px = c.x, pz = c.z, L = 0; for (let i = 0; i < c.way.length && L < 70; i++) { const w = c.way[i], n = c.way[i + 1]; L += Math.hypot(w[0] - px, w[1] - pz); if (n) { const a = Math.abs(turn(Math.atan2(-(n[1] - w[1]), n[0] - w[0]) - Math.atan2(-(w[1] - pz), w[0] - px))); lim = Math.min(lim, Math.sqrt(clamp(29 - a * 24, 6, 34) ** 2 + 11 * Math.max(0, L - 5))); } [px, pz] = w; }
      const k = c.calm > g.time ? 0 : Math.min(1.7, D0 * .12) / (D0 || 1), ux = tx - c.x, uz = tz - c.z; tx -= uz * k; tz += ux * k;
    }
    const want = Math.atan2(-(tz - c.z), tx - c.x); let e = turn(want - c.yaw), slow = 99; const bend = Math.abs(e);
    if (!c.direct || d > 25) for (const o of g.life.near(c.x, c.z, 26, this.tmp ||= [])) { if (o === c || Math.abs(o.y - c.y) > 2) continue; const X = o.x - c.x, Z = o.z - c.z, f = X * Math.cos(c.yaw) - Z * Math.sin(c.yaw), l = X * Math.sin(c.yaw) + Z * Math.cos(c.yaw); if (f < 1 || f > 7 + Math.abs(c.v) * .8 || Math.abs(l) > 2.5) continue; e += (l > 0 ? 1 : -1) * (2.7 - Math.abs(l)) * Math.min(.22, 1.3 / f); slow = Math.min(slow, Math.max(5, f * .9)); } // väj
    let inp;
    if (c.back > 0) { c.back -= dt; inp = { gas: -1, steer: e > 0 ? .8 : -.8 }; } else {
      const goal = Math.min(lim, slow, c.patrol ? 9 : clamp(30 - bend * 26, 6, this.stars > 2 ? 34 : 28)), stop = c.direct && d < (g.car ? 4 : 11), v = stop ? 0 : goal; inp = { gas: c.v > v + 1 ? -1 : c.v < v ? 1 : 0, steer: clamp(-e * 2.4, -1, 1), hand: stop && Math.abs(c.v) < 3, grip: 1.12 };
      c.jam = Math.abs(c.v) < 1 && !stop ? (c.jam || 0) + dt : 0; if (c.jam > 1.1) { c.jam = 0; c.back = 1 + R() * .8; c.way = null; c.jams = g.time - (c.calm || 0) < 6 ? (c.jams || 0) + 1 : 1; c.calm = g.time + 6;
        if (c.jams > 3 && c !== g.car && Math.hypot(c.x - g.pos.x, c.z - g.pos.z) > 40 && !seen(c.x, c.y + 1, c.z, 4)) { const s = g.life.roads.spots.reduce((a, b) => (Math.hypot(b[0] - c.x, b[1] - c.z) < Math.hypot(a[0] - c.x, a[1] - c.z) ? b : a)), q = g.life.on(s[2], s[3]); Object.assign(c, { x: s[0], z: s[1], y: q[1], yaw: Math.atan2(-q[4], q[3]), vx: 0, vz: 0, spin: 0, back: 0, jams: 0 }); } } // fast utom synhåll: tillbaka på vägen
    }
    for (let i = 0; i < 2; i++) drive(c, inp, dt / 2, g.phys); const h = hitWorld(c, g.walls, g.posts, g.ground, g.phys.extent); if (h > 3 && !(c.bang > g.time - .3)) { c.bang = g.time; g.crash(c, h * .7, null); }
    for (const o of g.life.near(c.x, c.z, 12, this.tmp ||= [])) if (o !== c) g.life.push(c, o); g.runOver(c, dt); return d;
  }

  update(dt) {
    const g = this.g, L = g.life, me = g.pos; dt = Math.min(dt, .06);
    for (let i = this.calls.length; i-- > 0;) { const c = this.calls[i]; c.t -= dt; if (c.who && c.who.hp <= 0) { this.calls.splice(i, 1); continue; } if (c.t < 0) { this.calls.splice(i, 1); this.add(c.w, c.x, c.z); } }
    const cops = g.fight.fighters.filter(p => p.team === 'polis' && p.hp > 0 && !p.keep), lvl = Math.ceil(this.stars);
    // ser de spelaren?
    if (this.stars > 0) {
      this.look = (this.look ?? 0) - dt; if (this.look < 0) { this.look = .3; const T = [me.x, me.y + 1.2, me.z]; if (cops.some(p => Math.hypot(p.x - me.x, p.z - me.z) < 70 && g.fight.clear([p.x, p.y + 1.6, p.z], T)) || this.cars.some(c => c.crew && Math.hypot(c.x - me.x, c.z - me.z) < 85 && g.fight.clear([c.x, c.y + 1.3, c.z], T))) this.seen(me.x, me.z); }
      this.unseen += dt; if (this.unseen > 4 && !this.hiding) { this.hiding = true; this.talk('tappat'); } const need = 9 + lvl * 7, out = this.last && Math.hypot(me.x - this.last[0], me.z - this.last[1]) > 25 + lvl * 12; if (this.hiding && this.unseen > need * (out ? 1 : 2)) { this.stars = 0; this.hiding = false; this.talk('slut'); g.toast('Du skakade av dig polisen'); g.sound.ui('win'); }
    }
    // insats efter nivå
    const n = [0, 1, 2, 3, 4, 6][lvl], act = this.cars.filter(c => c.crew && !c.patrol).length + new Set(cops.map(p => p.car)).size; this.next -= dt; if (this.stars > 0 && act < n && this.next < 0) { this.next = 5 - lvl * .6; this.send(); }
    if (!this.stars) { this.walk = (this.walk ?? 20) - dt; if (this.walk < 0) { this.walk = 45 / this.presence + R() * 40; if (this.cars.length < 1 && !g.story.cur) this.send(true); } }
    let siren = null;
    for (let i = this.cars.length; i-- > 0;) {
      const c = this.cars[i], d = Math.hypot(c.x - me.x, c.z - me.z);
      if (c === g.car || c.boomed || !c.crew) { c.siren = c === g.car && c.siren; this.cars.splice(i, 1); if (c !== g.car) { const k = L.units.indexOf(c); if (k >= 0) { L.units.splice(k, 1); L.idle.push(c); c.keep = false; } } continue; }
      if (d > 420 || (!this.stars && !c.patrol && d > 120) || (c.patrol && d > 300)) { L.units.splice(L.units.indexOf(c), 1); this.cars.splice(i, 1); continue; }
      if (c.patrol && this.stars) { c.patrol = false; c.siren = true; }
      if (!this.stars && !c.patrol) { c.patrol = true; c.siren = false; c.to = null; }
      if (c.empty) { // väntar på sina poliser
        if (!this.stars && !cops.some(p => p.car === c)) { c.crew = null; continue; } drive(c, { gas: 0, steer: 0, hand: true }, dt, g.phys); if (c.siren) siren = this.near(siren, c); const own = cops.filter(p => p.car === c); if (!own.length) { c.crew = null; continue; }
        if ((g.car && d > 45 || !this.stars) && own.every(p => Math.hypot(p.x - c.x, p.z - c.z) < 4)) { for (const p of own) { g.fight.fighters.splice(g.fight.fighters.indexOf(p), 1); L.folk.splice(L.folk.indexOf(p), 1); } c.empty = false; c.crew = own.map(p => ({ hp: p.hp })); } continue;
      }
      if (c.patrol) { if (!c.to || Math.hypot(c.to[0] - c.x, c.to[1] - c.z) < 25) { const s = pick(L.roads.spots); if (s[2].k !== 'motorway' && Math.hypot(s[0] - me.x, s[1] - me.z) < 260) c.to = [s[0], s[1]]; } if (c.to) this.pilot(c, dt, c.to); continue; }
      const T = this.hiding || !this.last ? (c.seek && Math.hypot(c.seek[0] - c.x, c.seek[1] - c.z) > 18 ? c.seek : (c.seek = [this.last[0] + (R() - .5) * 140, this.last[1] + (R() - .5) * 140])) : [me.x, me.z]; if (!this.hiding) c.seek = null; const D = this.pilot(c, dt, T);
      siren = this.near(siren, c);
      if (!this.hiding && Math.abs(c.v) < 3 && D < 26 && (!g.car || Math.abs(g.car.v) < 3)) { const crew = c.crew; crew.forEach(p => this.exit(p, c)); c.empty = true; }
    }
    g.siren = siren || (g.car?.siren ? [.8, 0, 60] : null);
    // poliser till fots: gripa först, skjuta när det blir allvar
    const calm = lvl <= 2 && g.fight.w.melee && !(g.armed > 0); let grab = false; g.armed = Math.max(0, (g.armed || 0) - dt); if (g.fight.kick > .5) g.armed = 12;
    for (const p of cops) {
      const d = Math.hypot(p.x - me.x, p.z - me.z), slow = g.car ? Math.abs(g.car.v) < 1.5 : true;
      if (!this.stars || this.hiding || (g.car && d > 30)) { p.act = this.hiding && !g.car ? this.search : this.home; continue; }
      p.act = calm ? this.arrest : null; if (d < (g.car ? 3.4 : 1.7) && slow && calm && Math.abs(me.y - p.y) < 3) grab = true;
      if (R() < dt * .12 && d < 25) { g.ui.bubble(p, pick(g.text.polis)); g.sound.voice('prat', p, p.sex ? 1.6 : 1); }
    }
    this.hold = grab ? this.hold + dt : Math.max(0, this.hold - dt * 1.5); if (this.hold > .3 && this.hold < 9) g.ui.say('Polisen', 'Stå still! Spring om du inte vill bli gripen.', .4); if (this.hold > 1.9 && !g.dying) { this.hold = 0; g.busted(); }
  }
  near(s, c) { const q = this.g.sound.at(c, 45); return !s || q[0] > s[0] ? q : s; }
  arrest = (p, dt) => { const g = this.g, d = Math.hypot(p.x - g.pos.x, p.z - g.pos.z); if (p.stun > g.time) { p.gait = 0; return; } if (d > (g.car ? 3 : 1.2)) g.fight.go(p, g.pos.x, g.pos.z, 5.3, dt); else p.gait = 0; };
  home = (p, dt) => { const c = p.car; if (!c || c.boomed || !c.crew) { if (!p.far) p.far = 90; this.search(p, dt); return; } const x = c.x - Math.sin(c.yaw) * 1.8, z = c.z - Math.cos(c.yaw) * 1.8; if (Math.hypot(x - p.x, z - p.z) > 1.4) this.g.fight.go(p, x, z, this.stars ? 5 : 1.8, dt); else p.gait = 0; };
  search = (p, dt) => { const L = this.last || [p.x, p.z]; if (!p.to || Math.hypot(p.to[0] - p.x, p.to[1] - p.z) < 1.5 || R() < dt * .06) p.to = [L[0] + (R() - .5) * 70, L[1] + (R() - .5) * 70]; this.g.fight.go(p, ...p.to, this.stars ? 3.2 : 1.4, dt); };
}
