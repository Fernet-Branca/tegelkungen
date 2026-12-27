// Uppdragen: motor för delmål, val, misslyckande och belöning, samt manus för alla fjorton. Texten finns i text/sv.json.
import * as THREE from 'three';
import { SPEC, body } from './drive.js';
import { kr } from './ui.js';
import { SIDE, GIVERS } from './side.js';

const R = Math.random, C = c => new THREE.Color(c), arr = c => C(c).toArray();
class Fail extends Error {}
const WHO = { viggo: { sex: 0, top: '#b0762f', legs: '#2c3850', look: [.1, .2, 0, 0] }, babs: { sex: 1, top: '#4a5a3a', legs: '#3a3632', look: [.05, .95, 1, 0] }, samira: { sex: 1, top: '#17191c', legs: '#15171a', look: [.45, .6, 1, 0] }, falk: { sex: 0, top: '#8a8378', legs: '#3a3632', look: [.1, .5, 0, 0] } };

export class Story {
  constructor(g) { this.g = g; this.cur = null; this.wait = null; this.side = g.text.side; this.T = { ...g.text.missions, ...this.side }; this.order = g.text.order; this.npc = null; this.at = {}; for (const id of this.order) this.at[id] = g.city.snap(this.T[id].at); this.cool = 0; }
  dump() { return {}; }
  read() { this.stop(); }
  next() { return this.order.find(id => !this.g.P.done.includes(id)); }
  /** Sidouppdrag som väntar i ett rum. Utan rum: alla som väntar. */
  offers(room) { const P = this.g.P; return this.cur ? [] : Object.keys(this.side).filter(id => !P.done.includes(id) && P.done.includes(this.side[id].after) && (!room || this.side[id].room === room)); }
  /** Uppdragets figurer i rummet, och uppdragsgivare som behöver ställas dit. */
  populate(r) {
    for (const f of this.cur?.folk || []) if (f.room === r.id) f.p = this.g.rooms.person(r, f.x, f.z, f.o);
    for (const id of this.offers(r.id)) { const n = GIVERS[id].npc; if (n) this.g.rooms.person(r, n[0], n[1], { yaw: -Math.PI / 2 * 0 + Math.PI, ...n[2], top: arr(n[2].top) }); }
  }
  roomMarks(r) {
    const at = (x, z, sym, label, act) => [r.ox + x, r.oz + z, sym === '!' ? '#5fe0ff' : '#ffd34d', sym, label, { act, inside: true }];
    if (this.cur) return (this.cur.points || []).map((p, i) => p[0] === r.id && at(p[1], p[2], 'E', p[3], () => { this.cur.hit = i; })).filter(Boolean);
    return this.offers(r.id).map(id => at(...GIVERS[id].at, '!', `Prata med ${this.person(this.side[id].giver)}: ${this.side[id].title}`, () => this.start(id)));
  }
  /** Ta dig in i ett visst rum. */
  async inside(id) {
    const g = this.g, X = this.cur; if (g.rooms.cur?.id === id) return; const d = g.city.door(id); X.spot = [d[0], d[1]]; X.r = 1.4; g.setGoal(d[0], d[1]); await this.until(() => g.rooms.cur?.id === id); X.spot = null; g.setGoal(null);
  }
  async outside() { await this.until(() => !this.g.rooms.cur); }
  /** Punkter i rum: [rum, x, z, text]. Väntar tills en används och ger dess nummer. Leder dit om man är någon annanstans. */
  async act(points) {
    const g = this.g, X = this.cur, room = points[0][0]; X.points = points; X.hit = null;
    await this.until(() => { const here = g.rooms.cur?.id === room; if (!here && !g.rooms.cur) { const d = g.city.door(room); X.spot = [d[0], d[1]]; X.r = 1.4; g.dest = { x: d[0], z: d[1] }; } else { X.spot = null; g.dest = null; } return X.hit !== null; });
    X.points = null; X.spot = null; g.setGoal(null); return X.hit;
  }
  /** Slagsmål inne i ett rum. Går man därifrån misslyckas uppdraget. */
  async brawl(room, men) {
    const g = this.g, X = this.cur, r = g.rooms.cur; X.armed = true; X.quiet = true;
    const A = men.map(([x, z, o]) => { const p = g.fight.spawn(r.ox + x, r.oz + z, { team: 'gang', keep: true, far: 1e9, y: r.y, hp: 60, cash: 0, top: arr('#2a1c33'), ...o }); X.men.push(p); r.people.push(p); return p; });
    await this.until(() => { if (g.rooms.cur !== r) { this.fail('Du lämnade lokalen'); return true; } return A.every(p => p.hp <= 0); }); X.armed = false;
  }
  person(n) { return this.g.text.people[n]?.[0] || n; }
  quiet(k) { return this.cur?.quiet && (this.cur.quiet === true || this.cur.quiet.includes(k)); }

  // ---- uppdragsgivare
  marks() { const o = [], n = this.next(); if (!this.cur && n) o.push([...this.at[n].slice(0, 2), '#ffd34d', '!', this.T[n].title, {}, 1.4]); if (this.cur?.spot) o.push([...this.cur.spot, '#ffd34d', '', '', {}, Math.min(5, this.cur.r || 2)]); for (const s of this.cur?.more || []) o.push([s[0], s[1], '#ffd34d', '', '', {}, 1.4]); return o; }
  hint() { const g = this.g; if (g.rooms.cur) return ''; if (this.cur) return this.cur.act && !g.car && this.close(this.cur.act.at, this.cur.act.r || 2.2) ? this.cur.act.text : ''; const n = this.next(); return n && !g.car && this.close(this.at[n], 2.8) ? `Prata med ${this.person(this.T[n].giver)}: ${this.T[n].title}` : ''; }
  use() { if (!this.hint()) return false; if (this.cur) { const a = this.cur.act; this.cur.act = null; a.ok(); return true; } if (this.g.police.stars) { this.g.ui.say(this.person(this.T[this.next()].giver), 'Inte med polisen i hälarna! Skaka av dig dem först.'); return true; } this.start(this.next()); return true; }
  phone() { const g = this.g, n = this.next(); if (this.cur) { if (this.cur.side) g.ui.menu(this.cur.T.title, 'Sidouppdrag pågår.', [{ label: 'Fortsätt' }, { label: 'Avbryt uppdraget', info: 'Du kan börja om det senare', act: () => this.fail('Du avbröt') }]); return; } if (!n) { g.toast('Alla uppdrag är klara. Staden är din att utforska.'); return; } const w = this.person(this.T[n].giver); g.setGoal(this.at[n][0], this.at[n][1], w); g.ui.say(w, `Kom hit så pratar vi. Det gäller: ${this.T[n].title}.`); g.sound.voice('kort'); }
  close(p, r) { return Math.hypot(this.g.pos.x - p[0], this.g.pos.z - p[1]) < r; }

  async start(id) {
    if (this.g.final.busy) { this.g.toast('Inte mitt i slutstriden'); return; }
    const g = this.g, T = this.T[id], X = this.cur = { id, T, men: [], cars: [], money: g.P.money, side: !!this.side[id] }; g.setGoal(null); let ok = false;
    try {
      this.pick = await g.ui.talk(T.intro); this.live(X); g.toast(T.title); g.sound.ui('start'); const out = await (SIDE[id] || this[id]).call(this, X, T); this.live(X); const fin = await this.say([...(T.end || []), ...(T['end' + out] || [])]); if (fin === 'hälften') { X.pay = 1.4; g.P.flags.girig = true; } this.live(X);
      ok = true; g.P.done.push(id); g.P.flags[id] = out || this.pick || true; if (!X.side) g.stats.missions++; g.ui.objective(''); const pay = Math.round(T.reward * (X.pay ?? 1)); g.sound.ui('win'); g.toast(`Uppdrag klart: ${T.title}`); g.money(pay);
    } catch (e) { if (!(e instanceof Fail)) { console.error(e); g.toast('Uppdraget avbröts'); } }
    if (this.cur === X) { this.clean(X); this.cur = null; g.ui.objective(''); g.setGoal(null); }
    if (ok) { g.police.off = false; g.save(true); if (id === 'kungen') this.credits(g.P.flags[id]); }
  }
  live(X) { if (this.cur !== X || X.failed) throw new Fail(); }
  clean(X) { const g = this.g, L = g.life; g.police.off = false; for (const p of X.men) { p.keep = false; p.act = null; if (p.hp > 0) { const i = g.fight.fighters.indexOf(p); if (i >= 0) g.fight.fighters.splice(i, 1); const j = L.folk.indexOf(p); if (j >= 0) L.folk.splice(j, 1); } } for (const c of X.cars) { c.mission = c.locked = false; if (c.ai === 'last') { c.ai = null; const i = L.units.indexOf(c); if (i >= 0) { L.units.splice(i, 1); L.idle.push(c); } } if (c !== g.car) c.keep = false; } }
  fail(why) { const X = this.cur, g = this.g; if (!X || X.failed) return; X.failed = true; this.wait?.no(new Fail()); this.wait = null; g.ui.objective(''); g.setGoal(null); g.sound.ui('fail'); g.toast(`Misslyckat: ${why}`); this.clean(X); this.cur = null; this.cool = 3; }
  stop() { if (this.cur) { this.cur.failed = true; this.wait?.no(new Fail()); this.wait = null; this.clean(this.cur); this.cur = null; this.g.ui?.objective(''); this.g.setGoal?.(null); } }
  async credits(end) { const g = this.g; await g.wait(3500); await g.ui.fade({ makt: 'Skarpnäck har fått en ny härskare.', flykt: 'Kim lämnade Skarpnäck med den första morgonbussen.', svek: 'Skuggrådet föll. Kim gick hem, för första gången utan att se sig om.' }[end], null, 5000); g.toast(`Slut. ${g.stats.kills} fällda, ${g.stats.stolen} bilar, ${g.stats.km | 0} km. Fortsätt spela så länge du vill.`); }

  // ---- byggstenar för manusen
  goal(i, n) { this.g.ui.objective(this.cur.T.goals[i].replace('{n}', n)); }
  say(l) { return this.g.ui.talk(l); }
  until(test) { const X = this.cur; this.live(X); return new Promise((ok, no) => { this.wait = { test, ok, no }; }).then(v => { this.live(X); return v; }); }
  secs(s) { const t = this.g.time + s; return this.until(() => this.g.time > t); }
  /** Ta dig till en plats. car: bilen måste vara med. */
  async go(p, r = 5, car, slow = true) { const g = this.g, X = this.cur; X.spot = [p[0], p[1]]; X.r = r; g.setGoal(p[0], p[1]); await this.until(() => this.close(p, r + 1) && (!car || g.car === car) && (!slow || !g.car || Math.abs(g.car.v) < 4)); X.spot = null; g.setGoal(null); }
  /** Tryck E på en plats. */
  async press(p, text, r = 2.2) { const g = this.g, X = this.cur; X.spot = [p[0], p[1]]; X.r = 1.4; g.setGoal(p[0], p[1]); await new Promise((ok, no) => { X.act = { at: p, text, r, ok }; this.wait = { test: () => false, ok, no }; }); this.wait = null; X.act = X.spot = null; g.setGoal(null); this.live(X); }
  man(p, o = {}) { const g = this.g, s = g.freeSpot(p[0], p[1], g.floorAt(p[0], p[1], g.ground.height(p[0], p[1]) + .4), .45), m = g.fight.spawn(s.x, s.z, { team: 'gang', keep: true, far: 1e9, ...o }); this.cur.men.push(m); return m; }
  crew(n, p, r, o = {}) { return Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + .5; return this.man([p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r], typeof o === 'function' ? o(i) : { ...o }); }); }
  async kill(men, i) { let n = -1; await this.until(() => { const k = men.filter(p => p.hp > 0).length; if (k !== n) { n = k; this.goal(i, k); } const t = men.find(p => p.hp > 0); if (t && !this.close([t.x, t.z], 25)) this.g.dest = { x: t.x, z: t.z }; else this.g.dest = null; return !k; }); this.g.setGoal(null); }
  car(k, p, color, o = {}) { const c = this.g.city.park({ k, color }, p); c.mine = null; Object.assign(c, { mission: true, immortal: false, ...o }); this.cur.cars.push(c); c.onDeath = () => this.cur && this.fail('Bilen förstördes'); return c; }
  async getIn(c) { const g = this.g; this.cur.more = [c]; Object.defineProperty(c, 0, { get: () => c.x, configurable: true }); Object.defineProperty(c, 1, { get: () => c.z, configurable: true }); g.setGoal(c.x, c.z); await this.until(() => g.car === c); this.cur.more = null; g.setGoal(null); }
  async lose(i) { const g = this.g; this.goal(i); g.setGoal(null); await this.until(() => !g.police.stars); }
  timer(s, why) { this.cur.end = this.g.time + s; this.cur.late = why; }
  idle(p, face = true) { p.neutral = true; p.act = q => { q.gait = 0; q.pose = q.hands ? 5 : 0; if (face) { const g = this.g, d = Math.hypot(g.pos.x - q.x, g.pos.z - q.z); if (d < 9) q.yaw = Math.atan2(-(g.pos.z - q.z), g.pos.x - q.x); } }; return p; }
  /** Någon springer tills spelaren fångat in den. */
  runner(p, v = 5.3) { p.act = (q, dt) => { const g = this.g; if (q.caught || q.stun > g.time) { q.gait = 0; q.pose = q.caught ? 5 : 0; return; } const dx = q.x - g.pos.x, dz = q.z - g.pos.z, d = Math.hypot(dx, dz) || 1; if (d > 45) { q.gait = 0; return; } if (!q.to || Math.hypot(q.to[0] - q.x, q.to[1] - q.z) < 3) { const s = g.life.roadless(q.x + dx / d * 28 + (R() - .5) * 34, q.z + dz / d * 28 + (R() - .5) * 34); q.to = s ? [s[0], s[1]] : [q.x + 9, q.z]; } g.fight.go(q, ...q.to, v * (q.hp < q.hp0 * .7 ? .8 : 1), dt); }; return p; }

  // ---- 1–4
  async forsta(X, T) {
    const g = this.g, garage = g.city.shops.find(s => s.id === 'verkstad').pos; if (this.pick === 'mer') { X.pay = 1.12; await this.say(T.mid.mer); this.live(X); }
    const c = this.car(6, [30, -90], '#8e1410'); this.goal(0); await this.getIn(c); g.ui.say(T.mid.bil[0][0], T.mid.bil[0][1]); this.goal(1);
    c.onDeath = () => this.fail('Bilen förstördes'); await this.go(garage, 7, c); g.leave(true); c.locked = true; if (c.hp < SPEC[6].hp * .5) X.pay = (X.pay || 1) * .6;
  }
  async skulden(X, T) {
    const g = this.g, p = g.city.snap([60, -1080]), r = this.man(p, { weapon: 'fist', hp: 90, foe: null, top: arr('#7d9bb0'), sex: 0, cash: 0 }); this.idle(r); this.goal(0); await this.go(p, 7, null, false); if (g.car) await this.until(() => !g.car || this.close(p, 14)); await this.say(T.mid.ronny); this.live(X);
    this.runner(r); X.quiet = ['misshandel']; r.onDeath = () => this.fail('Ronny dog. Babs får inga pengar.'); this.goal(1); await this.until(() => { g.dest = { x: r.x, z: r.z }; return r.hp < 50 || (!g.car && this.close([r.x, r.z], 1.5) && (X.near = (X.near || 0) + 1) > 25); }); r.caught = r.immortal = true; g.setGoal(null); const v = await this.say(T.mid.ger); this.live(X); if (v === 'vänta') X.pay = .5; r.caught = false; return v;
  }
  async provleveransen(X, T) {
    const g = this.g, at = [[-560, -300], [-230, -150], [190, -60]].map(p => g.city.snap(p)), men = at.map((p, i) => this.idle(this.man(p, { weapon: 'fist', foe: null, immortal: true, sex: i % 2 }))); let sold = 'nej'; this.timer(240, 'För sent'); X.noTaxi = true;
    for (let i = 0; i < 3; i++) { this.goal(0, 3 - i); await this.press([men[i].x, men[i].z], 'Lämna paketet', 2.6); g.ui.bubble(men[i], 'Tack!'); g.police.crime('langning', men[i].x, men[i].z, men[i]); if (i === 1) { X.end += 30; sold = await this.say(T.mid.extra); this.live(X); if (sold === 'sälj') g.money(400); } }
    X.end = null; if (sold === 'sälj') X.pay = .8; return sold;
  }
  async gathorn(X, T) {
    const g = this.g, p = g.city.snap([20, -150]); g.fight.give('pistol', 90); g.fight.select('pistol'); g.toast('Du fick en pistol och skott'); this.goal(0); const A = this.crew(4, p, 3, i => ({ weapon: ['pistol', 'bat', 'fist', 'pistol'][i], neutral: true, top: arr('#23416e') })); await this.go(p, 14, null, false);
    X.quiet = ['skott', 'mord', 'misshandel']; g.ui.say(...T.mid.fram[0]); for (const q of A) q.neutral = false; await this.kill(A, 1); g.ui.say(...T.mid.mer[0]); await this.secs(3); const rd = g.life.roads.spots.filter(s => { const d = Math.hypot(s[0] - g.pos.x, s[1] - g.pos.z); return d > 26 && d < 48; }), see = rd.filter(s => g.fight.clear([s[0], s[2].pts[0][1] + 1.5, s[1]], [g.pos.x, g.pos.y + 1.4, g.pos.z])), from = (see.length ? see : rd)[0] || [90, -190]; const B = this.crew(4, [from[0], from[1]], 3, i => ({ weapon: ['pistol', 'pistol', 'bat', 'smg'][i], top: arr('#23416e') })); await this.kill(B, 2); g.city.S.power.gard = Math.min(g.city.S.power.gard, 40);
  }

  // ---- 5–7
  async nattklubben(X, T) {
    const g = this.g, p = this.at.nattklubben; this.goal(0); const meet = g.inSight(p, 9, Math.atan2(3, 12)); const A = this.crew(3, meet, 1.2, i => ({ weapon: ['pistol', 'bat', 'fist'][i], neutral: true, top: arr('#2a1c33') })); X.more = [[A[0].x, A[0].z]]; g.setGoal(A[0].x, A[0].z); // dröjer spelaren men är i närheten så går de fram själva
    const from = g.time; for (const q of A) { this.idle(q); const stand = q.act; q.act = (m, dt) => { const d = Math.hypot(g.pos.x - m.x, g.pos.z - m.z); if (g.time - from > 8 && d < 45 && d > 3.5 && !g.car && g.clear([m.x, m.z], [g.pos.x, g.pos.z])) { m.pose = 0; g.fight.go(m, g.pos.x, g.pos.z, 1.5, dt); m.gait = 1; } else stand(m, dt); }; }
    await this.until(() => { X.more = [[A[0].x, A[0].z]]; return !g.car && A.some(q => this.close([q.x, q.z], 5)) || A.some(q => q.hp < 60); }); for (const q of A) q.act = null; X.more = null; g.setGoal(null); let v = 'slåss'; if (A.every(q => q.hp > 60)) v = await this.say(T.mid.män); this.live(X);
    if (v === 'betala' && g.P.money >= 1000) { g.money(-1000); for (const q of A) { this.runner(q, 1.8); } await this.secs(4); } else { X.quiet = ['skott', 'mord', 'misshandel']; for (const q of A) q.neutral = false; await this.kill(A, 1); }
  }
  async kunden(X, T) {
    const g = this.g, p = g.city.snap([this.at.kunden[0] - 45, this.at.kunden[1] - 20]), r = this.man(p, { weapon: 'fist', hp: 120, foe: null, top: arr('#a01f1c'), sex: 0, cash: 0 }); this.runner(r, 5.6); X.quiet = ['misshandel']; this.goal(0); r.onDeath = () => this.fail('Han skulle leva'); await this.until(() => { g.dest = { x: r.x, z: r.z }; return r.hp < 70 || (!g.car && this.close([r.x, r.z], 1.4) && (X.near = (X.near || 0) + 1) > 25); });
    r.caught = r.immortal = true; g.setGoal(null); const v = await this.say(T.mid.fast); this.live(X); r.caught = false; for (const b of Object.values(g.city.S.biz)) b.rep = Math.min(100, b.rep + 10); return v;
  }
  async tjallaren(X, T) {
    const g = this.g, who = [['lotta', [330, -40], 1], ['nisse', [-420, 160], 0], ['jocke', [150, 330], 0]].map(([n, p, sex]) => { const s = g.city.snap(p); return [n, this.idle(this.man(s, { weapon: 'fist', foe: null, immortal: true, sex }))]; }), left = new Set(who); X.noTaxi = false;
    while (left.size) { this.goal(0, left.size); X.more = [...left].map(([, q]) => [q.x, q.z]); const near = [...left].sort((a, b) => Math.hypot(a[1].x - g.pos.x, a[1].z - g.pos.z) - Math.hypot(b[1].x - g.pos.x, b[1].z - g.pos.z))[0]; g.setGoal(near[1].x, near[1].z); let got = null; await this.until(() => got = !g.car && [...left].find(([, q]) => this.close([q.x, q.z], 2.4))); await this.say(T.mid[got[0]]); this.live(X); left.delete(got); }
    X.more = null; this.goal(1); await this.go(this.at.tjallaren, 3); const v = await this.say(T.mid.välj); this.live(X); if (v !== 'nisse') X.pay = .5; return v === 'nisse' ? 'rätt' : 'fel';
  }

  // ---- 8–10
  async hamnen(X, T) {
    const g = this.g, c = this.car(3, [-60, -180], '#e6e4dc'); this.goal(0); await this.getIn(c); this.goal(1); const w = g.city.pl('Flaten'), road = g.life.roads.spots.filter(s => s[2].k !== 'motorway').sort((a, b) => Math.hypot(a[0] - w[0], a[1] - w[1]) - Math.hypot(b[0] - w[0], b[1] - w[1]))[0]; await this.go([road[0], road[1]], 9, c);
    const box = [[9, 5], [12, -3], [7, -9]].map(([x, z]) => { const s = g.freeSpot(road[0] + x, road[1] + z, g.ground.height(road[0] + x, road[1] + z) + .3, .5); return [s.x, s.z]; });
    for (let i = 0; i < 3; i++) { this.goal(2, 3 - i); await this.press(box[i], 'Ta upp lådan'); g.sound.door(); const b = SPEC[3].half + .9; await this.press([c.x - Math.cos(c.yaw) * b, c.z + Math.sin(c.yaw) * b], 'Lasta lådan', 2.8); g.sound.door(c); }
    g.ui.say(...T.mid.lastad[0]); await this.getIn(c); g.police.add(2, g.pos.x, g.pos.z); this.goal(3); await this.go(g.city.biz.find(b => b.id === 'lager').pos, 9, c); if (g.police.stars) await this.lose(4);
    this.goal(5); await this.act([['lager', 0, 4, 'Ställ in lådorna']]); g.sound.door();
  }
  async labbet(X, T) {
    const g = this.g, p = g.city.biz.find(b => b.id === 'labb').pos; this.goal(0); const A = this.crew(5, p, 6, i => ({ weapon: ['pistol', 'smg', 'pistol', 'shotgun', 'bat'][i], neutral: true, top: arr('#2a1c33') })); await this.until(() => { this.cur.spot = [p[0], p[1]]; g.dest ||= { x: p[0], z: p[1] }; return this.close(p, 22) || A.some(q => q.hp < 70); }); X.spot = null; X.quiet = ['skott', 'mord', 'misshandel']; for (const q of A) q.neutral = false; await this.kill(A, 1);
    const v = await this.say(T.mid.inne); this.live(X); if (v === 'bränn') { this.goal(2); const t = g.time + 7; await this.until(() => { if (R() < .3) g.fx.fire(p[0], g.ground.height(...p) + 1, p[1], 2); return g.time > t; }); X.quiet = true; g.fight.blast(p[0], g.ground.height(...p) + .5, p[1], null, 11); await this.secs(2); } else g.city.S.biz.labb ||= { cash: 0, stock: 30, guards: 0, level: 1, rep: 50, share: 50, bribe: false, staff: [], goods: 5 }; return v;
  }
  async mutan(X, T) {
    const g = this.g, p = g.city.snap(g.city.pl('Skarpnäcks skatepark')), pay = this.pick === 'betala'; if (pay) { this.goal(0); await this.press(p, 'Lämna väskan (5 000 kr)'); if (g.P.money < 5000) { g.toast('Du har inte råd, det fick duga ändå'); } g.money(-Math.min(5000, g.P.money)); await this.say(T.mid.lämna); this.live(X); g.P.flags.falk = 'köpt'; return 'betala'; }
    await this.say(T.mid.inspelning); this.live(X); X.quiet = ['skott', 'mord', 'misshandel']; const A = this.crew(4, [this.at.mutan[0] + 10, this.at.mutan[1] + 8], 3, i => ({ weapon: i % 2 ? 'bat' : 'pistol', top: arr('#3b3b3f') })); await this.kill(A, 1); g.P.flags.falk = 'inspelad'; return 'inspelning';
  }

  // ---- 11–14
  async lastrummet(X, T) {
    const g = this.g, L = g.life, a = L.roads.spots.filter(s => ['tertiary', 'residential'].includes(s[2].k) && Math.hypot(s[0] + 150, s[1] + 300) < 260), s = a[R() * a.length | 0], q = L.on(s[2], s[3]); const c = body({ k: 3, x: q[0], y: q[1], z: q[2], yaw: Math.atan2(-q[4], q[3]), color: C('#2b2d2c'), v: 0, keep: true, mission: true, locked: true, ai: 'last', driver: true }); c.hp = 260; L.units.push(c); X.cars.push(c); c.onDeath = () => this.fail('Lastbilen exploderade'); this.goal(0); X.quiet = ['krock', 'skott', 'mord', 'misshandel', 'sabotage'];
    c.patrol = true; let still = 0; await this.until(dt => { g.dest = { x: c.x, z: c.z }; if (!c.to || Math.hypot(c.to[0] - c.x, c.to[1] - c.z) < 25) { const n = a[R() * a.length | 0]; c.to = [n[0], n[1]]; c.way = null; } const near = this.close([c.x, c.z], 14); if (c.hp > 120) g.police.pilot(c, Math.min(dt, .05), c.to); still = Math.abs(c.v) < 1.2 && near ? still + dt : 0; return c.hp <= 120 || still > 1.6; });
    c.vx = c.vz = c.v = 0; c.hp = Math.max(c.hp, 90); c.immortal = true; c.driver = null; L.units.splice(L.units.indexOf(c), 1); L.idle.push(c); c.ai = null; g.ui.say(...T.mid.stopp[0]); const A = this.crew(3, [c.x, c.z], 3.4, i => ({ weapon: ['pistol', 'pistol', 'bat'][i], top: arr('#2a1c33') })); await this.kill(A, 1); this.goal(2); const b = SPEC[3].half + 1; await this.press([c.x - Math.cos(c.yaw) * b, c.z + Math.sin(c.yaw) * b], 'Öppna lastrummet', 3); g.sound.door(c);
    const V = this.crew(5, [c.x - Math.cos(c.yaw) * 4.5, c.z + Math.sin(c.yaw) * 4.5], 1.5, i => ({ weapon: 'fist', foe: null, immortal: true, sex: i % 3 ? 1 : 0, team: 'fri' })); for (const v of V) this.idle(v); await this.secs(1); const v = await this.say(T.mid.öppna); this.live(X); if (v === 'skola') { const to = g.city.snap(g.city.pl('Skarpnäcks folkhögskola')); for (const p of V) p.act = (q, dt) => g.fight.go(q, ...to, 3.4, dt); } await this.secs(5);
  }
  async razzian(X, T) {
    const g = this.g, p = this.at.razzian; this.goal(0); await this.press([p[0] - 6, p[1] - 3], 'Ta listan', 3); g.ui.say(...T.mid.ute[0]); g.police.add(1, g.pos.x, g.pos.z); g.police.stars = 3; g.police.send(); g.police.send(); await this.lose(1); this.goal(2); await this.go(p, 3, null, false);
  }
  async banken(X, T) {
    const g = this.g; this.goal(0); await this.inside('bank'); const p = g.city.door('bank'); g.ui.say(...T.mid.start[0]); g.sound.alarm(); g.police.add(1, p[0], p[1]); g.police.stars = 3; let t = 40, n = 0;
    await this.until(dt => { if (g.rooms.cur?.id === 'bank') { t -= dt; g.dest = null; } else { g.dest = { x: p[0], z: p[1] }; } if (Math.ceil(t) !== n) { n = Math.ceil(t); this.goal(1, n); } return t <= 0; });
    g.ui.say(...T.mid.klar[0]); this.goal(4); await this.act([['bank', 4.2, -3.4, 'Töm valvet']]); g.sound.ui('money'); g.police.stars = 4; this.goal(2); await this.outside(); await this.lose(2); this.goal(3); await this.go(this.at.banken, 5);
  }
  async kungen(X, T) {
    const g = this.g, p = g.city.homes.find(h => h.id === 'villa').pos; this.goal(0); const boss = this.idle(this.man([p[0], p[1]], { weapon: 'pistol', sex: 1, top: arr('#e0ddd2'), legs: arr('#15171a'), look: [.05, .9, 0, 0], immortal: true, foe: null })), A = this.crew(6, p, 9, i => ({ weapon: ['pistol', 'smg', 'pistol', 'shotgun', 'rifle', 'pistol'][i], neutral: true, top: arr('#2a1c33'), hp: 85 })); await this.until(() => { g.dest ||= { x: p[0], z: p[1] }; return this.close(p, 34) || A.some(q => q.hp < 85); }); X.quiet = true; g.ui.say(...T.mid.villa[0]); for (const q of A) q.neutral = false; await this.kill(A, 1);
    const B = this.crew(4, [p[0] + 26, p[1] + 14], 3, i => ({ weapon: i % 2 ? 'smg' : 'rifle', top: arr('#2a1c33'), hp: 85 })); await this.kill(B, 1); this.goal(2); boss.hands = true; await this.press([boss.x, boss.z], 'Prata med Cornelia', 2.8); const v = await this.say(T.mid.hon); this.live(X);
    if (v === 'makt') { for (const k in g.city.S.power) { g.city.S.power[k] = 0; g.city.S.mine[k] = true; } } else if (v === 'flykt') X.pay = 1.6; else { X.pay = .2; g.P.flags.fri = true; } return v;
  }

  update(dt) {
    const g = this.g, X = this.cur; this.cool -= dt;
    if (X?.end && g.time > X.end) this.fail(X.late);
    if (this.wait && !g.frozen) { const w = this.wait; if (w.test(dt)) { if (this.wait === w) this.wait = null; w.ok(); } }
    // uppdragsgivaren står och väntar
    const id = X ? X.id : this.next(), T = id && this.T[id], p = id && this.at[id]; if (!T || !p) return; const near = Math.hypot(g.pos.x - p[0], g.pos.z - p[1]) < 130, L = g.life; if (this.npc && (!near || this.npc.who !== T.giver || !L.folk.includes(this.npc))) { const i = L.folk.indexOf(this.npc); if (i >= 0) L.folk.splice(i, 1); const j = g.fight.fighters.indexOf(this.npc); if (j >= 0) g.fight.fighters.splice(j, 1); this.npc = null; }
    if (near && !this.npc) { const w = WHO[T.giver], s = g.freeSpot(p[0] + .9, p[1], g.ground.height(...p) + .3, .4); this.npc = this.idle(g.fight.spawn(s.x, s.z, { team: 'vän', immortal: true, keep: true, weapon: 'fist', foe: null, who: T.giver, sex: w.sex, top: arr(w.top), legs: arr(w.legs), look: [...w.look], size: 1 })); }
  }
}
export { kr };
