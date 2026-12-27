// Slutskedet: rivalerna går ihop när du växer, och när hela Skarpnäck är ditt kommer slutstriden i tre delar mot
// Direktören. Allt som sägs ligger i text/slut.json.
import * as THREE from 'three';
import { DISTRICTS } from './city.js';
import { kr } from './ui.js';
import { POSE } from './people.js';

const R = Math.random, fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const CORNERS = ['gard', 'skondal', 'flaten'], OFFICE = [95, -255], SQUARE = [-150, -142], TIME = 320;

export class Final {
  constructor(g) { this.g = g; this.T = null; this.run = null; this.tick = 0; fetch('text/slut.json').then(r => r.json()).then(j => { this.T = j; }); }
  get S() { return this.g.empire.S.final ||= { stage: 0, king: null, told: 0 }; }
  get busy() { return !!this.run; }
  get king() { return !!this.g.empire.S.final?.king; }
  /** Hur hårt alliansen trycker: 0 innan den finns, sedan 1–3 med antalet egna stadsdelar. */
  get pressure() { return this.king ? 0 : Math.max(0, this.g.empire.owned().length - 2); }
  ready() { const E = this.g.empire; return !this.king && E.owned().length === Object.keys(DISTRICTS).length && E.S.crew.filter(q => !q.jail).length >= 3; }
  at(p) { this.spots ||= {}; return this.spots[p] ||= this.g.openSpot(...p, 5); }

  // ---- början
  offer() {
    const g = this.g; if (this.run || !this.T) return;
    if (!this.ready()) return g.toast(this.T.krav);
    if (g.story.cur) return g.toast('Gör klart uppdraget först');
    const S = this.S;
    g.ui.menu(this.T.mål.start, `Tre delar: försvara tre hörn, ta hans pärm, möt honom.\nOm du dör eller kommer för sent får du börja om den delen.${S.stage ? `\nDu är på del ${S.stage + 1} av 3.` : ''}`, [{ label: 'Kör', act: () => this.begin() }, { label: 'Inte än' }]);
  }
  async begin() {
    const g = this.g, S = this.S; if (this.run || !this.ready()) return;
    const X = this.run = { men: [], allies: [], wave: 0, t: TIME, spawned: false, wait: true }; g.police.clear(); g.city.trouble = null; g.bonds.call = null;
    if (g.empire.attack) { for (const p of g.empire.attack.men) p.keep = false; g.empire.attack = null; }
    await g.ui.talk(this.T[['intro', 'bokslut', 'möte'][S.stage]]); if (this.run !== X) return;
    X.wait = false; g.P.armor = Math.max(g.P.armor, 60); this.goal();
  }
  goal() {
    const g = this.g, X = this.run, S = this.S, M = this.T.mål;
    let at, text;
    if (S.stage === 0) { const a = CORNERS[X.wave]; at = g.city.gangs[a].pos; text = fill(M.hörn, { plats: DISTRICTS[a].name, n: X.wave + 1 }); }
    else if (S.stage === 1) { at = this.at(OFFICE); text = M.kontor; }
    else { at = this.at(SQUARE); text = M.boss; }
    g.P.hp = g.P.maxHp; X.at = at; X.text = text; X.t = TIME; X.spawned = false; X.shown = -1; g.setGoal(at[0], at[1], text); g.city.cache = g.city.list();
  }

  // ---- folk
  foe(i, n, o = {}) {
    const g = this.g, X = this.run, s = g.inSight(X.at, 8 + i % 3 * 3, i * 6.28 / n);
    const p = g.fight.spawn(...s, { team: 'gang', weapon: ['pistol', 'bat', 'smg', 'shotgun', 'pistol'][i % 5], hp: 80, acc: .16, power: .15, keep: true, far: 1e9, sex: R() < .7 ? 0 : 1, top: new THREE.Color('#17141c').toArray(), ...o }); X.men.push(p); return p;
  }
  /** Dina egna vakter ställer upp, högst tre. */
  backup() {
    const g = this.g, X = this.run, own = g.empire.S.crew.filter(q => q.role === 'vakt' && !q.jail).slice(0, 3);
    own.forEach((q, i) => X.allies.push(g.fight.spawn(...g.inSight(X.at, 3 + i, 1.2 + i * .7), { team: 'vän', weapon: 'pistol', hp: 130, acc: .3, keep: true, far: 1e9, sex: q.sex, foe: null, cash: 0, top: new THREE.Color('#1d2b22').toArray() })));
  }
  spawn() {
    const g = this.g, X = this.run, S = this.S; X.spawned = true;
    const n = S.stage === 0 ? 4 + X.wave : 5; for (let i = 0; i < n; i++) this.foe(i, n);
    if (S.stage === 2) {
      const b = X.boss = this.foe(n, n + 1, { weapon: 'pistol', hp: 320, sex: 0, look: [.25, .1, 0, 0], legs: new THREE.Color('#cfc9b8').toArray(), top: new THREE.Color('#d9d4c4').toArray(), cash: 0 }); b.size = 1.06;
      b.onDeath = () => { if (this.run === X && !X.done) this.win('död'); };
    }
    this.backup();
  }
  clear() { const X = this.run; if (!X) return; for (const p of [...X.men, ...X.allies]) { p.keep = false; p.far = 60; p.foe = null; p.neutral = true; p.onDeath = null; p.act = null; } X.men = []; X.allies = []; }

  // ---- gången
  update(dt) {
    const g = this.g, E = g.empire; if (!this.T || !E.open) return;
    if (!this.run) {
      if ((this.tick += dt) < 2 || g.story.cur || this.king) return; this.tick = 0; const S = this.S;
      if (this.pressure && S.told < 1) { S.told = 1; g.ui.say('Telefonen', this.T.allians, 7); }
      else if (this.ready() && S.told < 2) { S.told = 2; g.ui.say('Telefonen', this.T.redo, 8); g.sound.ui('start'); g.city.cache = g.city.list(); }
      return;
    }
    const X = this.run, S = this.S; if (X.wait || X.done) return;
    if (g.dying || g.P.hp <= 0) return this.fail();
    const d = Math.hypot(g.pos.x - X.at[0], g.pos.z - X.at[1]);
    if (!X.spawned) {
      X.t -= dt; const s = Math.ceil(X.t); if (s !== X.shown) { X.shown = s; g.ui.objective(`${X.text} · ${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`); }
      if (d < 60) { this.spawn(); g.ui.objective(X.text); } else if (X.t <= 0) this.fail();
      return;
    }
    // den som lämnar striden har gett upp
    if (d > 140) return this.fail();
    const alive = X.men.filter(p => p.hp > 0);
    for (const a of X.allies) if (a.hp > 0 && (!a.foe || a.foe.hp <= 0)) { a.foe = alive.find(p => p !== X.boss || !X.given) || null; a.neutral = !a.foe; }
    const b = X.boss;
    if (b && !X.given && b.hp > 0 && (b.hp < 110 || alive.length === 1)) return this.surrender();
    if (S.stage !== 2 && !alive.length) this.next();
  }
  next() {
    const g = this.g, X = this.run, S = this.S;
    if (S.stage === 0) { this.clear(); if (++X.wave < CORNERS.length) { g.toast('Hörnet står kvar'); g.sound.ui('win'); this.goal(); } else { S.stage = 1; g.save(); this.chapter(); } return; }
    if (!X.safe) { X.safe = true; g.setGoal(X.at[0], X.at[1], this.T.mål.pärm); g.ui.objective(this.T.mål.pärm); g.city.cache = g.city.list(); }
  }
  async chapter() {
    const g = this.g, X = this.run, S = this.S; X.wait = true; g.setGoal(null); g.ui.objective('');
    await g.ui.talk(this.T[['intro', 'bokslut', 'möte'][S.stage]]); if (this.run !== X) return; X.wait = false; X.boss = null; this.goal();
  }
  take() { const X = this.run; if (!X?.safe) return; X.safe = false; this.clear(); this.S.stage = 2; this.g.money(5000); this.g.save(); this.chapter(); }
  async surrender() {
    const g = this.g, X = this.run, b = X.boss; X.given = true; b.immortal = true; b.neutral = true; b.foe = null;
    b.act = q => { q.gait = 0; q.pose = POSE.HANDS ?? 5; q.yaw = Math.atan2(-(g.pos.z - q.z), g.pos.x - q.x); };
    for (const p of X.men) if (p !== b) { p.neutral = true; p.foe = null; } for (const a of X.allies) { a.foe = null; a.neutral = true; }
    X.wait = true; const v = await g.ui.talk(this.T.fast); if (this.run !== X) return; this.win(v === 'pengar' ? 'pengar' : 'bort');
  }
  async win(how) {
    const g = this.g, E = g.empire, S = this.S, X = this.run; if (!X || X.done) return; X.done = true;
    const [line, rep, cash] = this.T.slut[how]; S.king = how; S.stage = 0; E.S.crowned = true; E.S.truce = {};
    for (const a of Object.keys(DISTRICTS)) E.S.heat[a] = 0;
    g.bonds.add(rep); g.money(50000 + cash); for (const q of E.S.crew) q.loyal = 100;
    this.clear(); this.run = null; g.setGoal(null); g.ui.objective(''); g.sound.ui('win'); g.city.cache = g.city.list(); g.save();
    await g.wait(600);
    g.ui.menu('Skarpnäcks kung', `${line}\n\nDag ${Math.floor(g.day / 24) + 1} · ${E.S.crew.length} anställda · Sålt för ${kr(E.S.sold)} · ${g.bonds.label()}\n\nHela Skarpnäck betalar nu tribut till dig. Staden är fortfarande din att leva i.`, [{ label: 'Fortsätt' }]);
  }
  fail() {
    const g = this.g; if (!this.run) return; this.clear(); this.run = null; g.setGoal(null); g.ui.objective(''); g.sound.ui('fail'); g.ui.say('Telefonen', this.T.misslyckat, 6); g.city.cache = g.city.list();
  }
  reset() { this.clear(); this.run = null; this.tick = 0; }

  marks() {
    const g = this.g, X = this.run, o = []; if (!this.T) return o;
    if (X?.safe) o.push([X.at[0], X.at[1], '#ff4d6d', '!', this.T.mål.pärm, { act: () => this.take() }]);
    else if (!X && g.empire.open && this.ready()) { const at = this.at(SQUARE); o.push([at[0], at[1], '#ff4d6d', '!', this.T.mål.start, { act: () => this.offer() }]); }
    return o;
  }
}
