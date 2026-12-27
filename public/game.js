// Spelets kärna: spelaren, bilen man kör, kameran, pengar, spara och ladda.
import * as THREE from 'three';
import { drive, hitWorld, body, SPEC, ringsOf, inGap } from './drive.js';
import { Fx } from './fx.js';
import { Fight, WEAPONS } from './fight.js';
import { Police } from './police.js';
import { Trade } from './trade.js';
import { Agency } from './agency.js';
import { Nightlife } from './nightlife.js';
import { Empire } from './empire.js';
import { Rooms } from './rooms.js';
import { Destruct } from './destruct.js';
import { Viewmodel } from './viewmodel.js';
import { Fire } from './fire.js';
import { Loose } from './loose.js';
import { Social } from './social.js';
import { Inside } from './inside.js';
import { Jobs } from './jobs.js';
import { Volume } from './volume.js';
import { Bonds } from './bonds.js';
import { Final } from './final.js';
import { Reactions } from './reactions.js';
import { Rescue } from './rescue.js';
import { damage } from './drive.js';
import { City } from './city.js';
import { Story } from './story.js';
import { Ui, kr } from './ui.js';
import { POSE } from './people.js';
import { segDist } from './paint.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = a => Math.atan2(Math.sin(a), Math.cos(a)), pick = a => a[R() * a.length | 0];
const COAT = ['#20242c', '#2d3f5e', '#6d2a2a', '#4a5a3a', '#8a8378', '#c4bfb2', '#b0762f', '#3b3b3f', '#7d9bb0', '#556b6b'].map(c => new THREE.Color(c).toArray()), PANTS = ['#1d2430', '#2c3850', '#3a3632', '#6b6355', '#15171a'].map(c => new THREE.Color(c).toArray());
const STORE = 'skarpnack3d.spar';

export class Game {
  constructor(x) {
    Object.assign(this, x); this.time = 0; this.frozen = 0; this.safe = 0; this.car = null; this.first = false; this.aiming = false; this.faceAim = 0; this.shake = 0; this.lastHurt = 99; this.black = new THREE.Color('#0b0a09'); this.mouse = [false, false]; this.pressed = false; this.look = 0; this.boost = {}; this.day = 9.5;
    this.fresh();
    this.me = this.makePerson({ sex: 0, size: 1.0, top: new THREE.Color('#23272d').toArray(), legs: new THREE.Color('#1f2a3d').toArray(), look: [.12, .52, 0, 0], kind: 'jag' });
    this.fx = new Fx(this.ground); this.group = new THREE.Group(); this.group.add(this.fx.group);
    this.life.phys = this.phys = { height: (a, b, y) => this.floorAt(a, b, y), grip: (a, b) => (this.surface(a, b) === 'hard' ? 1 : .62) * (1 - .22 * this.wet), walls: this.walls, posts: this.posts, extent: [this.world.hx, this.world.hy] }; this.wet = 0;
    this.fight = new Fight(this); this.ui = new Ui(this); this.police = new Police(this); this.city = new City(this); this.trade = new Trade(this); this.agency = new Agency(this); this.empire = new Empire(this); this.bonds = new Bonds(this); this.final = new Final(this); this.rooms = new Rooms(this); this.destruct = new Destruct(this); this.vm = new Viewmodel(this); this.fire = new Fire(this); this.loose = new Loose(this); this.react = new Reactions(this); this.social = new Social(this); this.dwell = new Inside(this); this.jobs = new Jobs(this); this.volume = new Volume(this); this.group.add(this.volume.group); this.rescue = new Rescue(this); this.night = new Nightlife(this); this.story = new Story(this);
    const L = this.life; L.onWatch = (p, dt) => this.react.watch(p, dt);
    L.onCrash = (c, v, o) => this.crash(c, v, o); L.onWreck = (c, v) => this.bail(c, v); L.onSmash = (c, hit) => this.destruct.crash(c, hit, false); L.onScare = p => { if (R() < .35 && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 40) { this.sound.voice('skrik', p, p.sex ? 1.5 : 1); this.ui.bubble(p, pick(this.text.rop)); } }; L.onHonk = c => { this.sound.honk(c, c.bus ? 3 : 0); };
    L.crew = C => this.drawPeople(C); L.extra = F => this.drawCars(F);
    this.stats = { kills: 0, shots: 0, stolen: 0, km: 0, missions: 0 };
  }
  fresh() { this.P = { hp: 100, maxHp: 100, armor: 0, money: 350, weapon: 'fist', guns: {}, drugs: {}, owned: {}, garage: [], rep: {}, done: [], flags: {}, addict: 0 }; this.stats = { kills: 0, shots: 0, stolen: 0, km: 0, missions: 0 }; }
  makePerson(o = {}) { const sex = o.sex ?? (R() < .5 ? 0 : 1); return { phase: R() * 6, gait: 0, pose: 0, wave: 0, size: .96 + R() * .09, top: pick(COAT), legs: pick(PANTS), look: [R() ** 1.6, R(), R() < (sex ? .75 : .06) ? 1 : 0, 0], paint: null, side: 0, v: 0, yaw: 0, sex, x: 0, y: 0, z: 0, ...o }; }
  effectText() { const t = this.city.trip; return t ? (t.bad ? 'Bakfylla' : ({ norrsken: 'Norrsken', dimma: 'Dimma', stjarndamm: 'Stjärndamm', svartbar: 'Svartbär' })[t.k]) + ` ${t.t | 0} s` : ''; }
  wait(ms) { return new Promise(r => { this.timers ||= []; this.timers.push([this.time + ms / 1000, r]); }); }
  money(n) { if (!n) return; this.P.money = Math.max(0, Math.round(this.P.money + n)); this.sound.ui(n > 0 ? 'money' : 'tick'); const e = document.createElement('i'); e.className = n > 0 ? 'plus' : 'minus'; e.textContent = (n > 0 ? '+' : '−') + kr(Math.abs(n)); this.ui.box.append(e); setTimeout(() => e.remove(), 1600); }
  surface(x, z) { for (const [r, i] of this.roadGrid.at(x, z)) if (segDist(x, z, r.p_, i)[0] < r.width / 2 + .3) return 'hard'; const s = this.ground.soft?.(x, z); return s ?? (this.life.near(x, z, 9, this.tmpS ||= []).some(c => c.parked) ? 'hard' : 'grass'); }
  clockText() { const h = Math.floor(this.day) % 24, m = Math.floor(this.day % 1 * 6) * 10; return `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}`; }

  // ---- kollision för alla som går
  shove(p, r) {
    for (let k = 0; k < 2; k++) {
      for (const w of this.walls.at(p.x, p.z)) { if (p.y > w[5] - .25 || p.y + 1.7 < w[4] || inGap(w, p.x, p.z)) continue; const s = segDist(p.x, p.z, w, 0); if (s[0] < r && s[0] > 1e-6) { const q = (r - s[0]) / s[0]; p.x += (p.x - s[1]) * q; p.z += (p.z - s[2]) * q; } }
      for (const [x, z, R0] of this.posts.at(p.x, p.z)) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = R0 + r; if (d < m && d > 1e-6) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
      for (const c of this.life.near(p.x, p.z, 7, this.tmpC ||= [])) if (Math.abs(c.y - p.y) < 1.6) for (const [x, z, R0] of ringsOf(c)) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = R0 + r; if (d < m && d > 1e-6) { p.x = x + dx / d * m; p.z = z + dz / d * m; } }
    }
  }
  /** Fri plats bredvid en punkt. */
  freeSpot(x, z, y, r = .5) { for (let d = 0; d < 12; d += .7) for (let a = 0; a < 6.28; a += d ? .7 : 9) { const p = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, y }, q = { ...p }; this.shove(q, r); if (Math.hypot(q.x - p.x, q.z - p.z) < .02 && !this.indoor(p.x, p.z) && !this.life.indoors(p.x, p.z)) return p; } return { x, z, y }; }
  /** Går det att gå rakt från a till b utan att ta i något? */
  clear([ax, az], [bx, bz]) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / .25) || 1, y = this.ground.height(ax, az) + .3;
    for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, q = { x, z, y }; this.shove(q, .35); if (Math.hypot(q.x - x, q.z - z) > .05 || this.indoor(x, z)) return false; }
    return true;
  }
  /** Närmaste öppna yta: inget hus eller staket inom r meter från mitten. */
  openSpot(x, z, r) {
    const y = this.ground.height(x, z);
    for (let d = 0; d < 90; d += 3) for (let a = 0; a < 6.28; a += d ? 3 / d : 9) {
      const c = [x + Math.cos(a) * d, z + Math.sin(a) * d];
      if (Math.abs(this.ground.height(...c) - y) < 3 && !this.life.indoors(...c) && [...Array(16).keys()].every(i => { const p = [c[0] + Math.cos(i * .393) * r, c[1] + Math.sin(i * .393) * r]; return !this.life.indoors(...p) && this.clear(c, p); })) return c;
    }
    return [x, z];
  }
  /** En plats ungefär d meter bort som man ser och kan gå rakt till, helst åt håller mot 'hint'. */
  inSight(from, d, hint = 0) {
    for (const r of [d, d - 2, d + 2, d - 4, 3]) for (let i = 0; i < 24; i++) { const a = hint + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .26, p = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r]; if (this.clear(from, p)) return p; }
    return [from[0], from[1]];
  }
  indoor(x, z, y) { return this.roofs.at(x, z).some(s => (y === undefined ? s.foot < 0 : y < s.eave && (s.foot < 0 || y > s.foot)) && this.inside(s.rings, x, -z)); }

  // ---- bilar
  nearCar() { let b = null, m = 3.4; for (const c of this.life.near(this.pos.x, this.pos.z, 9, this.tmpN ||= [])) { if (c.boomed || c.locked || Math.abs(c.y - this.pos.y) > 2) continue; for (const [x, z, r] of ringsOf(c)) { const d = Math.hypot(x - this.pos.x, z - this.pos.z) - r + 1; if (d < m) { m = d; b = c; } } } return b; }
  enter(c) {
    if (c.k === 4 && c.e && !c.bus) return; const L = this.life, own = c.mine, traffic = L.cars.includes(c), was = c.crew;
    if (traffic) { L.free(c); this.bail(c, 0, true); this.police.crime('rån', c.x, c.z); }
    else if (c.parked) { L.free(c); if (!own) { this.police.crime('stöld', c.x, c.z); if (R() < .45) this.sound.alarm(c); } }
    else if (was) { for (const p of was) this.police.exit?.(p, c); c.crew = null; this.police.crime('polisbil', c.x, c.z); }
    if (!own) this.stats.stolen++; body(c); const i = L.idle.indexOf(c); if (i >= 0) L.idle.splice(i, 1); if (!L.units.includes(c)) L.units.push(c); c.driver = 'player'; c.ai = null; c.keep = true;
    this.car = c; this.vel.set(0, 0, 0); this.sound.door(c); this.aim.yaw = c.yaw - Math.PI / 2 + turn(this.aim.yaw - c.yaw + Math.PI / 2); this.look = -9; this.aiming = false; this.onEnter?.(c);
  }
  leave(force) {
    const c = this.car; if (!c || (!force && Math.abs(c.v) > 7)) return; const L = this.life; L.units.splice(L.units.indexOf(c), 1); L.idle.push(c); c.driver = null; c.steer *= .4; this.car = null;
    const s = this.freeSpot(c.x + Math.sin(c.yaw) * -1.6, c.z - Math.cos(c.yaw) * 1.6, c.y + .2, .4); this.pos.set(s.x, this.floorAt(s.x, s.z, c.y + .6), s.z); this.vel.set(c.vx * .3, 0, c.vz * .3); this.me.yaw = c.yaw; this.sound.door(c); for (const k of this.life.idle) if (k !== c && !k.mine && !k.mission && Math.hypot(k.x - c.x, k.z - c.z) > 60) k.keep = false;
  }
  /** Föraren hoppar ur en bil som krockat eller stulits. */
  bail(c, v = 0, robbed) {
    if (c.k === 4 && !robbed) return; const s = this.freeSpot(c.x - Math.sin(c.yaw) * 1.7, c.z - Math.cos(c.yaw) * 1.7, c.y + .2, .4), e = this.life.roadless(s.x, s.z), p = this.makePerson({ kind: 'walk', x: s.x, z: s.z, y: s.y, yaw: c.yaw }); if (!e) return;
    Object.assign(p, { e: e[2], dir: 1, s: e[3], v: 1.3, now: 0, off: .4, lane: 0, flee: this.life.t + 10, from: [this.pos.x, this.pos.z] }); this.life.folk.push(p); this.ui.bubble(p, pick(this.text[robbed ? 'rånad' : 'krock'])); this.sound.voice(robbed ? 'skrik' : 'prat', p, p.sex ? 1.5 : 1); return p;
  }
  crash(c, v, o) {
    const mine = c === this.car || o === this.car, P = { x: c.x, y: c.y, z: c.z }; if (v < 1.5) return; this.sound.crash(v, mine ? null : P);
    if (v > 5) this.react.event('krock', c.x, c.z);
    const k = Math.max(0, v - 4) * 2.6; if (v > 5) this.fx.burst(Math.min(14, v | 0), (c.x + (o?.x ?? c.x + Math.cos(c.yaw) * 2)) / 2, c.y + .7, (c.z + (o?.z ?? c.z - Math.sin(c.yaw) * 2)) / 2, 4, { size: .035, life: .45, c: [8, 5, 2], glow: 1, g: 9 });
    this.fight.dent(c, k / SPEC[c.k].mass * 1.4 * (c === this.car ? .6 : 1), mine ? 'player' : null); if (o) this.fight.dent(o, k / SPEC[o.k].mass, mine ? 'player' : null);
    if (mine) { this.shake = Math.max(this.shake, Math.min(.8, v * .035)); if (v > 11) this.fight.hurt(this, (v - 11) * 1.6, {}); this.onHit?.(v); if (o && v > 3 && (o.crew || this.life.cars.includes(o) || o.e)) this.police.crime(o.crew ? 'polisvåld' : 'krock', c.x, c.z); }
  }
  runOver(c, dt) {
    const v = Math.hypot(c.vx, c.vz); if (v < 2.2) return; const reach = SPEC[c.k].half + 1;
    for (const p of [...this.life.folk]) { if (p.hp <= 0 || p.hide || Math.abs(p.x - c.x) > reach || Math.abs(p.z - c.z) > reach || Math.abs(p.y - c.y) > 1.6) continue; if (c.crew?.includes(p)) continue;
      for (const [x, z, r] of ringsOf(c)) if (Math.hypot(p.x - x, p.z - z) < r + .15) { this.sound.punch(p, true); this.sound.crash(3 + v * .2, p); this.fight.hurt(p, v * 9, { by: c === this.car ? 'player' : null, fly: [c.vx * .8, c.vz * .8] }); c.vx *= .94; c.vz *= .94; break; } }
  }
  /** Ett kort steg med bilen man kör. */
  step(dt) {
    const c = this.car, k = this.keys; if (!c) return; const calm = this.frozen > 0;
    const gas = calm ? -(c.v > 1) : (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), st = calm ? 0 : (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + (this.boost.wobble || 0) * Math.sin(this.time * 1.9) * .35; this.gas = gas;
    const x = c.x, z = c.z; drive(c, { gas, steer: clamp(st, -1, 1), hand: !calm && !!k.Space }, dt, this.phys); const hit = hitWorld(c, this.walls, this.posts, this.ground, this.phys.extent); if (hit > 1.5 && !(this.lastBang > this.time - .15)) { this.lastBang = this.time; this.crash(c, hit, null); }
    if (c.smash) this.destruct.crash(c, c.smash, true);
    for (const o of this.life.near(c.x, c.z, 13, this.tmpH ||= [])) if (o !== c) this.life.push(c, o);
    if (c.landed) { this.shake = Math.max(this.shake, c.landed * .03); this.sound.crash(c.landed * .6); this.fight.dent(c, Math.max(0, c.landed - 9) * 4); c.landed = 0; }
    if (c.y < this.waterLevel(c.x, c.z) - .9 && !c.dead) { c.dead = true; c.hp = 1; this.toast('Motorn dog i vattnet'); }
    this.runOver(c, dt); this.stats.km += Math.hypot(c.x - x, c.z - z) / 1000; this.pos.set(c.x, c.y, c.z); this.vel.set(c.vx, 0, c.vz); this.trail(c);
  }
  /** Bromsspår och däckrök från bakhjulen. */
  trail(c) { const b = SPEC[c.k].base / 2, now = [-.78, .78].map(w => [c.x - Math.cos(c.yaw) * b + Math.sin(c.yaw) * w, c.y, c.z + Math.sin(c.yaw) * b + Math.cos(c.yaw) * w]); if (c.slip > .1 && !c.air) { if (c.was && Math.hypot(now[0][0] - c.was[0][0], now[0][2] - c.was[0][2]) > .35) { now.forEach((p, i) => { this.fx.skid(c.was[i], p, .1, c.slip * 1.5); if (c.slip > .22 && R() < .35) this.fx.add(p[0], p[1] + .15, p[2], { vx: c.vx * .2, vy: .5, vz: c.vz * .2, size: .5, grow: 1.6, life: .9, a: .2, c: this.surface(p[0], p[2]) === 'hard' ? [.6, .6, .62] : [.25, .2, .13] }); }); c.was = now; } else c.was ||= now; } else c.was = null; }

  // ---- figur och kamera
  walk(dt, grounded) {
    const m = this.me, v = Math.hypot(this.vel.x, this.vel.z), aim = this.aiming || this.faceAim > 0; m.x = this.pos.x; m.y = this.pos.y; m.z = this.pos.z; this.faceAim -= dt;
    if (this.P.hp <= 0) { m.pose = POSE.DOWN; m.wave = Math.min(1, m.wave + dt * 2.4); return; }
    const want = aim ? this.aim.yaw + Math.PI / 2 : v > .4 ? Math.atan2(-this.vel.z, this.vel.x) : m.yaw; m.yaw += turn(want - m.yaw) * Math.min(1, dt * (aim ? 22 : 10));
    const back = aim && this.vel.x * Math.cos(m.yaw) - this.vel.z * Math.sin(m.yaw) < -.3 ? -1 : 1; m.gait = v > 2.2 ? 1 + Math.min(.95, (v - 1.6) / 4.6) : Math.min(1, v / 1.3); m.phase += v * dt * (v > 2.2 ? 2.35 : 4.6) * back; if (!grounded) { m.gait = 1.3; m.phase = 2.2; }
    m.swing = Math.max(0, (m.swing || 0) - dt * 3.2); const W = this.fight.w; m.pose = m.swing > 0 ? POSE.PUNCH : aim && !W.melee ? POSE.AIM : this.handsUp ? POSE.HANDS : POSE.WALK; m.wave = m.swing > 0 ? Math.sin(m.swing * 3.1) : m.pose === POSE.AIM ? clamp(this.aim.pitch, -.7, .8) + this.fight.kick * .12 : 0;
  }
  handOf(p, pitch) { const j = this.bodies[p.sex ? 'female' : 'male'].joints, a = 1.5 + pitch, f = j.shoulder[0] + .6 * .978 * Math.sin(a), y = j.shoulder[1] - .6 * Math.cos(a), r = Math.abs(j.shoulder[2]) - .08 * Math.sin(a); return [p.x + (Math.cos(p.yaw) * f + Math.sin(p.yaw) * r) * p.size, p.y + y * p.size, p.z + (-Math.sin(p.yaw) * f + Math.cos(p.yaw) * r) * p.size]; }
  gunAt() { if (this.first) { const y = this.aim.yaw, e = this.camera.position; return [e.x - Math.sin(y) * .7 + Math.cos(y) * .16, e.y - .14 + Math.sin(this.aim.pitch) * .6, e.z - Math.cos(y) * .7 - Math.sin(y) * .16]; } return this.handOf(this.me, clamp(this.aim.pitch, -.7, .8)); }
  view(cam, dt) {
    const c = this.car, a = this.aim, W = this.fight.w; this.aiming = !c && !W.melee && this.mouse[1] && this.P.hp > 0; this.shake *= Math.exp(-dt * 5); let fov = 68;
    if (c) {
      if (this.time - this.look > 1.3 && Math.abs(c.v) > 1.5 && !this.frozen) { const back = c.v < -3; a.yaw += turn(c.yaw - Math.PI / 2 + (back ? 0 : 0) - a.yaw) * Math.min(1, dt * 3.4); a.pitch += (-.12 - a.pitch) * Math.min(1, dt * 3); }
      fov = 66 + Math.min(16, Math.abs(c.v) * .32); const L = this.first ? 0 : (c.k === 4 ? 12 : 5.9) + Math.abs(c.v) * .035, h = this.first ? (c.k === 4 ? 2.1 : 1.18) : c.k === 4 ? 3.6 : 1.75;
      if (this.first) { cam.position.set(c.x + Math.cos(c.yaw) * (c.k === 4 ? 5.8 : .55) + 0, c.y + h, c.z - Math.sin(c.yaw) * (c.k === 4 ? 5.8 : .55)); } else this.boom(cam, c.x, c.y + h, c.z, a.yaw, a.pitch - .05, L, 0);
    } else if (this.first || this.flying() || this.rooms.cur) cam.position.set(this.pos.x, this.pos.y + (this.P.hp > 0 ? 1.68 : .4), this.pos.z);
    else { const k = this.zoom = (this.zoom || 0) + ((this.aiming ? 1 : 0) - (this.zoom || 0)) * Math.min(1, dt * 11); this.boom(cam, this.pos.x, this.pos.y + 1.55 + k * .08, this.pos.z, a.yaw, a.pitch, 3.1 - k * 1.75, .42 + k * .16); }
    if (this.aiming) fov = this.first ? 48 : 54; if (this.boost.fov) fov += Math.sin(this.time * .9) * this.boost.fov;
    if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); }
    const s = this.shake * .5; cam.position.x += (R() - .5) * s * .4; cam.position.y += (R() - .5) * s * .4; cam.rotation.set(a.pitch + (R() - .5) * s * .05, a.yaw, (this.boost.wobble || 0) * Math.sin(this.time * .7) * .06 + (this.first && c ? -c.tilt * .5 : 0));
  }
  /** Kamera på en arm som kortas när något är i vägen. */
  boom(cam, x, y, z, yaw, pitch, L, side) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), bx = sy * cp, by = -Math.sin(pitch), bz = cy * cp, S = [cy * side, 0, -sy * side]; let t = 0; const bad = u => { const w = Math.min(1, u * 1.5), X = x + S[0] * w + bx * u, Y = y + by * u, Z = z + S[2] * w + bz * u; return Y < this.ground.height(X, Z) + .22 || this.indoor(X, Z, Y); };
    const n = 14; let free = L; for (let i = 1; i <= n; i++) if (bad(L * i / n + .18)) { free = Math.max(.25, L * (i - 1) / n - .05); break; }
    this.arm = free < (this.arm ?? L) ? free : (this.arm ?? L) + (free - (this.arm ?? L)) * .12; t = Math.min(this.arm, L); const w = Math.min(1, t * 1.5); cam.position.set(x + S[0] * w + bx * t, Math.max(y + by * t, this.ground.height(x + bx * t, z + bz * t) + .2), z + S[2] * w + bz * t);
  }
  drawPeople(C) {
    const F = this.fx, m = this.me; F.begin(); if (!this.car && !this.flying() && !((this.first || this.rooms.cur) && this.P.hp > 0) && !this.ghost && (this.arm ?? 3) > .5) C.person(m, m.x, m.y, m.z, m.yaw);
    const W = this.P.weapon; if (!this.car && !(this.first || this.rooms.cur) && (!this.rooms.cur || this.story.cur?.armed) && W !== 'fist' && this.P.hp > 0 && !this.flying()) { if (WEAPONS[W].melee) { const s = m.swing > 0 ? Math.sin(m.swing * 3.1) : 0; F.gun(W, m.x + Math.cos(m.yaw) * (.12 + s * .5) + Math.sin(m.yaw) * .27, m.y + .9 + s * .45, m.z - Math.sin(m.yaw) * (.12 + s * .5) + Math.cos(m.yaw) * .27, m.yaw, 1.25 - s * 1.5); } else if (m.pose === POSE.AIM || this.first) { const h = this.gunAt(); F.gun(W, ...h, this.first ? this.aim.yaw + Math.PI / 2 : m.yaw, (this.first ? this.aim.pitch : clamp(this.aim.pitch, -.7, .8)) + this.fight.kick * .12); } }
    const two = this.car && SPEC[this.car.k].two && !this.first ? this.car : null; if (two) this.life.seatRider(C, two, Object.assign(this.rider ||= { phase: 0, gait: 0, pose: 1, wave: 0 }, { size: m.size, top: m.top, legs: m.legs, look: m.look, sex: m.sex }));
    for (const p of this.fight.fighters) if (p.pose === POSE.AIM && p.hp > 0) F.gun(p.weapon, ...this.handOf(p, p.wave), p.yaw, p.wave);
    F.end();
  }
  drawCars(F) { for (const c of this.life.units) F.add(c.k, c.x, c.y + .01, c.z, c.yaw, c.pitch, c.color, c.siren ? 3 : 1, c.brake, c.roll, this.life.lights && (c === this.car || c.ai), c.tilt, SPEC[c.k].two ? 0 : clamp(c.steer * 1.55, -.99, .99), damage(c)); for (const c of this.life.units) if (c.mods) F.mods(c); for (const c of this.night.ghosts()) F.add(c.k, c.x, c.y, c.z, c.yaw, 0, c.color, 1, 0, c.roll, this.life.lights); }

  // ---- vägvisare
  /** Kortaste körvägen som punkter [x, z]. */
  /** Största sammanhängande vägnätet, och grannar utan hänsyn till enkelriktat. */
  net() { const N = this.life.roads; if (N.big) return; const all = N.all = N.at.map(() => []), E = new Set(); for (const s of N.spots) E.add(s[2]); for (const l of N.at) for (const [e] of l) E.add(e); for (const e of E) { all[e.a].push([e, 1]); all[e.b].push([e, -1]); } const id = new Map(); let best = [0, -1]; for (let i = 0; i < all.length; i++) if (!id.has(i)) { const st = [i]; id.set(i, i); let n = 0; while (st.length) { const k = st.pop(); n++; for (const [e, d] of all[k]) { const o = d > 0 ? e.b : e.a; if (!id.has(o)) { id.set(o, i); st.push(o); } } } if (n > best[0]) best = [n, i]; } N.big = N.spots.filter(s => id.get(s[2].a) === best[1]); }
  route(x0, z0, x1, z1, wild) {
    this.net(); const N = this.life.roads, links = wild ? N.all : N.at, near = (x, z) => { let b = null, m = 1e9; for (const s of N.big) { const d = Math.hypot(s[0] - x, s[1] - z) * (s[2].k === 'service' ? 1.3 : 1); if (d < m) { m = d; b = s; } } return b; }, A = near(x0, z0), B = near(x1, z1); if (!A || !B) return [];
    const cost = new Map(), from = new Map(), heap = [], push = (n, c, f) => { if (c >= (cost.get(n) ?? 1e9)) return; cost.set(n, c); from.set(n, f); let i = heap.push([c + Math.hypot(...[0, 2].map(k => pos(n)[k ? 1 : 0] - [x1, z1][k ? 1 : 0])) * .6, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pos = n => { const [e, d] = N.all[n][0] || []; if (!e) return [x1, z1]; const p = e.pts[d > 0 ? 0 : e.pts.length - 1]; return [p[0], p[2]]; }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return t; };
    if (A[2] === B[2]) return [[x0, z0], [B[0], B[1]], [x1, z1]];
    push(A[2].b, A[2].len - A[3], [A[2], 1, null]); if (!A[2].one || wild) push(A[2].a, A[3], [A[2], -1, null]); const end = [B[2].a, ...(B[2].one && !wild ? [] : [B[2].b])]; let hit = null;
    for (let k = 0; heap.length && k < 6000; k++) { const [, n] = pop(); if (end.includes(n)) { hit = n; break; } for (const [e, d] of links[n]) push(d > 0 ? e.b : e.a, cost.get(n) + e.len * (e.k === 'service' ? 1.6 : 1), [e, d, n]); }
    if (hit === null) return wild ? [[x0, z0], [x1, z1]] : this.route(x0, z0, x1, z1, true); const segs = []; for (let n = hit; n !== null && n !== undefined;) { const f = from.get(n); if (!f) break; segs.push(f); n = f[2]; if (segs.length > 900) break; } segs.reverse();
    const out = [[x0, z0]]; segs.forEach(([e, d], i) => { let p = d > 0 ? e.pts : [...e.pts].reverse(); if (!i) { const q = [A[0], A[1]]; let b = 0, m = 1e9; p.forEach((v, j) => { const D = Math.hypot(v[0] - q[0], v[2] - q[1]); if (D < m) { m = D; b = j; } }); p = p.slice(Math.min(b + 1, p.length - 1)); } for (const v of p) out.push([v[0], v[2]]); });
    const lp = hit === B[2].a ? B[2].pts : [...B[2].pts].reverse(); for (const v of lp) { out.push([v[0], v[2]]); if (Math.hypot(v[0] - B[0], v[2] - B[1]) < 10) break; } out.push([x1, z1]); return out;
  }
  setGoal(x, z, name) { this.dest = x === null ? null : { x, z, name }; this.path = null; this.pathT = 0; }
  gps(dt) { if (!this.dest) { this.path = null; return; } this.pathT -= dt; if (this.pathT > 0) return; this.pathT = 1.5; if (this.path) { let m = 1e9, b = 0; for (let i = 0; i + 1 < this.path.length; i++) { const d = segDist(this.pos.x, this.pos.z, [...this.path[i], ...this.path[i + 1]], 0)[0]; if (d < m) { m = d; b = i; } } if (m < 28) { this.path.splice(0, b); return; } } this.path = this.route(this.pos.x, this.pos.z, this.dest.x, this.dest.z); this.pathT = 3; }

  // ---- död och gripande
  async die() { if (this.dying) return; this.dying = true; if (this.car) this.leave(true); this.me.wave = 0; this.sound.ui('fail'); this.story.fail('Du dog'); await this.wait(2200); await this.ui.fade('Du vaknar på Vårdcentralen i Skarpnäck', () => this.restore('vård', Math.min(2000, this.P.money * .1))); this.toast(`Vården kostade ${kr(this.bill)}`); this.dying = false; }
  async busted() { if (this.dying) return; this.dying = true; this.sound.radio(); this.story.fail('Du blev gripen'); this.handsUp = true; this.ui.say('Polisen', pick(this.text.gripen)); await this.wait(1800); if (this.car) this.leave(true); await this.ui.fade('Gripen. Du släpps efter förhör, utan vapen.', () => { this.P.guns = {}; this.P.weapon = 'fist'; this.city.seize(); this.restore('polis', Math.min(4000, this.P.money * .15)); }); this.handsUp = false; this.dying = false; }
  restore(where, cost) { this.bill = Math.round(cost); this.P.money -= this.bill; this.P.hp = this.P.maxHp * (where === 'vård' ? 1 : .8); this.me.pose = 0; this.me.wave = 0; this.police.clear(); this.city.sober(); this.day += 6; const s = this.city.spots[where]; this.teleport(s[0], s[1]); this.save(); }

  // ---- spara och ladda
  save(loud) { try { localStorage.setItem(STORE, JSON.stringify({ v: 1, P: this.P, stats: this.stats, day: this.day, pos: this.rooms.cur?.door || [this.pos.x, this.pos.z], city: this.city.dump(), story: this.story.dump() })); if (loud) this.toast('Sparat'); return true; } catch { if (loud) this.toast('Det gick inte att spara'); return false; } }
  static saved() { try { const s = JSON.parse(localStorage.getItem(STORE)); return s?.v === 1 ? s : null; } catch { return null; } }
  loadSave(s = Game.saved()) { if (!s) return false; const base = this.P; this.P = { ...base, ...s.P }; Object.assign(this.stats, s.stats); this.day = s.day; this.city.read(s.city); this.story.read(s.story); this.teleport(...s.pos); return true; }
  async reset() { this.story.stop(); this.destruct.reset(); this.fire.clear(); this.rescue.clear(); this.loose.reset(); this.react.reset(); this.social.reset(); this.bonds.reset(); this.final.reset(); this.dwell.reset(); this.jobs.reset(); if (this.car) this.leave(true); this.police.clear(); this.fresh(); this.city.read({}); this.story.read({}); this.day = 9.5; this.teleport(this.world.spawn[0], -this.world.spawn[1]); this.save(); }

  // ---- folk att prata med
  nearPerson() { let best = null, m = 2.4; for (const p of this.life.folk) { if (p.hp <= 0 || p.flee > this.life.t || !['walk', 'stand', 'sit'].includes(p.kind)) continue; const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < m && Math.abs((p.y ?? this.pos.y) - this.pos.y) < 3) { m = d; best = p; } } return best; }
  chat() {
    const p = this.nearPerson(); if (!p) return; if (this.armed > 5) return this.ui.bubble(p, pick(this.text.rop));
    p.wave = .5; if (p.kind !== 'sit') p.yaw = Math.atan2(-(this.pos.z - p.z), this.pos.x - p.x); this.sound.voice('prat', p, p.sex ? 1.5 : 1);
    if (!p.who && R() < .5 && this.bonds.greet(p)) return;
    if (p.who) { p.said = ((p.said ?? -1) + 1) % p.who.rader.length; this.ui.say(p.who.namn, p.who.rader[p.said], 5); } else this.ui.bubble(p, pick(this.text['småprat']));
  }
  /** Grannar med namn håller till vid samma butik; de kommer tillbaka när man varit borta. */
  neighbours() {
    this.locals ||= this.text.grannar.map((who, i) => { const s = this.storefronts.find(q => q.name === who.plats); return s && { who, x: s.x + s.nx * 1.3 - s.nz * 2.8, z: s.z + s.nz * 1.3 + s.nx * 2.8, yaw: Math.atan2(-s.nz, s.nx), sex: [1, 0, 1, 0, 1, 0][i] }; }).filter(Boolean);
    for (const l of this.locals) { const d = Math.hypot(l.x - this.pos.x, l.z - this.pos.z); if (l.p && this.life.folk.includes(l.p)) continue; if (l.p && d < 90) continue;
      if (d < 160) { l.p = this.makePerson({ kind: 'stand', alone: true, keep: true, polite: true, who: l.who, x: l.x, z: l.z, y: this.ground.height(l.x, l.z), yaw: l.yaw, sex: l.sex }); this.life.folk.push(l.p); } }
  }

  // ---- varje bildruta
  key(code) {
    if (this.frozen || this.P.hp <= 0) return false; const F = this.fight;
    if (code === 'KeyE') { if (this.car) { if (!this.city.use()) this.leave(); return true; } if (this.story.use() || this.social.use() || this.jobs.use() || this.city.use() || this.dwell.use()) return true; const c = this.nearCar(); if (c) { this.enter(c); return true; } this.chat(); return true; }
    if (code === 'KeyX') { this.destruct.lob(); return true; } if (code === 'KeyR') { F.reload(); return true; } if (code === 'KeyQ') { F.cycle(1); return true; } if (code === 'KeyV') { this.first = !this.first; return true; } if (code === 'KeyH' && this.car) { this.sound.honk(this.car, this.car.k === 4 ? 3 : 0); this.life.scare(this.pos.x + Math.cos(this.car.yaw) * 9, this.pos.z - Math.sin(this.car.yaw) * 9, 9, 3); return true; }
    if (/^Digit[1-8]$/.test(code)) { F.select(Object.keys(WEAPONS)[+code[5] - 1]); return true; } if (code === 'KeyI') { this.city.bag(); return true; } if (code === 'KeyJ') { this.story.phone(); return true; }
    return false;
  }
  update(dt, grounded, playing) {
    this.time += dt; if (this.timers?.length) for (let i = this.timers.length; i-- > 0;) if (this.timers[i][0] <= this.time) this.timers.splice(i, 1)[0][1]();
    if (!playing) { this.fx.update(0, this.camera, innerHeight); return; }
    this.lastHurt += dt; if (this.lastHurt > 7 && this.P.hp > 0 && this.P.hp < this.P.maxHp * .5) this.P.hp += dt * 2.5;
    this.life.near(this.pos.x, this.pos.z, 1, this.tmpS2 ||= []); this.pos.r = this.car ? 1.6 : .35;
    this.walk(dt, grounded); if (!this.car && !this.frozen && this.P.hp > 0 && !this.flying() && (!this.rooms.cur || this.story.cur?.armed)) this.fight.player(dt, this.mouse[0], this.pressed); this.pressed = false;
    this.rooms.update(); this.destruct.update(dt); this.fire.update(dt); this.rescue.update(dt); this.loose.update(dt); this.react.update(dt); this.social.update(dt); this.dwell.update(dt); this.jobs.update(dt); this.fight.update(dt); this.police.update(dt); this.city.update(dt); this.story.update(dt); this.gps(dt);
    const c = this.car; if (c && c.hp < 35 && !c.boomed && R() < dt * 8) this.fx.smoke(c.x + Math.cos(c.yaw) * 1.7, c.y + .9, c.z - Math.sin(c.yaw) * 1.7, c.hp < 15 ? .04 : .3, .4);
    for (const o of this.life.near(this.pos.x, this.pos.z, 40, this.tmpD ||= [])) if (o !== this.car && !o.boomed && damage(o) > .65 && R() < dt * 5) this.fx.smoke(o.x + Math.cos(o.yaw) * 1.7, o.y + .9, o.z - Math.sin(o.yaw) * 1.7, .3, .4);
    if ((this.tickP = (this.tickP || 0) + 1) % 8 === 0) { let t = this.story.hint() || this.social.hint() || this.jobs.hint() || this.city.hint() || this.dwell.hint(); if (!t && !this.car) { const n = this.nearCar(); if (n) t = this.life.cars.includes(n) ? (n.k === 4 ? 'Kapa bussen' : 'Kasta ut föraren och ta bilen') : n.crew ? 'Stjäl polisbilen' : n.mine ? 'Kliv in' : n.parked ? 'Stjäl bilen' : 'Kliv in'; } if (!t && !this.car) { const p = this.nearPerson(); if (p) t = p.who ? `Prata med ${p.who.namn}` : 'Prata'; } this.ui.prompt(this.frozen || this.P.hp <= 0 ? '' : t); this.neighbours(); }
    this.volume.update(dt); this.fx.update(dt, this.camera, innerHeight); if ((this.saveT = (this.saveT || 0) + dt) > 60 && !this.police.stars && !this.story.cur) { this.saveT = 0; this.save(); }
  }
}
