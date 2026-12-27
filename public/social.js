// Vardagsliv och relationer: namngivna vuxna grannar som går till jobbet, äter lunch och går hem, och som man kan lära
// känna. Allt de säger ligger i text/vanner.json.
import * as THREE from 'three';
import { POSE } from './people.js';

const R = Math.random, pick = a => a[R() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const LUNCH = [[-150, -133], [-140, -150]];
const STAGE = [[80, 'partner', 'Ni är ett par'], [65, 'nära', 'Nära vän'], [40, 'vän', 'Vän'], [15, 'bekant', 'Bekant'], [0, 'ny', 'Ni känner knappt varandra']];

export class Social {
  constructor(g) { this.g = g; this.folk = []; this.live = new Map(); this.t = 0; this.date = null; fetch('text/vanner.json').then(r => r.json()).then(j => { this.folk = j.folk; }); }
  rel(id) { const all = (this.g.P.rel ||= {}); return (all[id] ||= { p: 0, day: -1, done: {}, partner: false, met: false }); }
  get today() { return Math.floor(this.g.day / 24); }
  stage(r) { return STAGE.find(([min, k]) => r.p >= min && (k !== 'partner' || r.partner)) || STAGE.at(-1); }
  add(f, n) { const r = this.rel(f.id), was = r.p; r.p = clamp(r.p + n, 0, 100); if (was < 40 && r.p >= 40) this.g.bonds.add(5); if (n <= -20) { r.grudge = this.today + 4; this.g.bonds.add(-8); } else if (r.p > was) r.grudge = 0; if (n > 0) this.g.sound.ui('win'); if (r.p < 50 && r.partner) { r.partner = false; this.g.toast(`${f.namn} gör slut`); } }
  /** Gör något som bara räknas en gång om dagen. */
  once(f, what) { const r = this.rel(f.id); if (r.day !== this.today) { r.day = this.today; r.done = {}; } if (r.done[what]) return false; r.done[what] = true; return true; }

  /** Vart personen ska just nu, eller null när hen är hemma. */
  plan(f, i) {
    const h = this.g.day % 24, o = i * .12; // alla går inte på minuten
    if (h < 7 + o || h >= 22 + o % 1) return null;
    if (h >= 12 && h < 13) return LUNCH[i % 2];
    return h < 17 + o ? f.jobb : f.fritid;
  }
  /** Närmaste gångväg, så att ingen står inne i en vägg. */
  spot([x, z]) {
    this.cache ||= new Map(); const key = x + ',' + z; let p = this.cache.get(key); if (p) return p;
    const L = this.g.life; let m = 1e9; for (const s of L.paths.spots) { const d = Math.hypot(s[0] - x, s[1] - z); if (d < m) { m = d; p = [s[0], s[1]]; } }
    this.cache.set(key, p); return p;
  }
  spawn(f, x, z) {
    const g = this.g, s = g.freeSpot(x + R() - .5, z + R() - .5, g.ground.height(x, z) + .5, .4);
    const p = g.fight.spawn(s.x, s.z, { team: 'vän', weapon: 'fist', foe: null, neutral: true, keep: true, far: 1e9, sex: f.kvinna ? 1 : 0, top: new THREE.Color(f.tröja).toArray(), legs: new THREE.Color(f.byxor).toArray(), cash: 40, hp: 90, friend: f });
    const n = this.folk.indexOf(f); p.look = [(n * .37 + .12) % 1 * .7, (n * .61 + .2) % 1, f.kvinna ? 1 : 0, 0]; p.size = .97 + (n * .29 % 1) * .07; p.act = (q, dt) => this.live_(q, dt); this.live.set(f.id, p); return p;
  }
  despawn(id) { const g = this.g, p = this.live.get(id); if (!p) return; const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); const j = g.fight.fighters.indexOf(p); if (j >= 0) g.fight.fighters.splice(j, 1); this.live.delete(id); }
  walk(p, x, z, near, speed, dt) { const d = Math.hypot(x - p.x, z - p.z); if (d > near) { p.pose = POSE.WALK; this.g.fight.go(p, x, z, speed, dt); } else p.gait = 0; return d; }
  face(p, x, z) { p.yaw = Math.atan2(-(z - p.z), x - p.x); }

  /** En namngiven persons vardag, bildruta för bildruta. */
  live_(p, dt) {
    const g = this.g, f = p.friend, me = g.pos, d = Math.hypot(me.x - p.x, me.z - p.z);
    if (p.follow) {
      if (d > 45) { const s = g.freeSpot(me.x + 3, me.z + 3, me.y + .3, .4); p.x = s.x; p.z = s.z; p.y = g.floorAt(s.x, s.z, me.y + .6); }
      this.walk(p, me.x, me.z, 2.2, d > 6 ? 5 : 2.2, dt); if (d <= 2.2) this.face(p, me.x, me.z); return;
    }
    if (d < 3 && !g.car) { p.gait = 0; this.face(p, me.x, me.z); if (this.rel(f.id).p >= 15 && !p.greeted) { p.greeted = true; p.wave = .7; g.ui.bubble(p, `Hej!`); } return; }
    if (d > 8) p.greeted = false;
    const to = p.to; if (to && this.walk(p, to[0], to[1], 1.6, 1.4, dt) <= 1.6) { p.pose = POSE.WALK; p.wave += ((Math.sin(g.time * .6 + p.phase) > .6 ? .25 : 0) - p.wave) * Math.min(1, dt * 3); }
  }

  /** Personen framför spelaren. */
  near() { const g = this.g; let best = null, m = 2.6; for (const p of this.live.values()) { if (p.hp <= 0 || p.hide || p.foe) continue; const d = Math.hypot(p.x - g.pos.x, p.z - g.pos.z); if (d < m) { m = d; best = p; } } return best; }
  hint() { const p = this.near(); return p && !this.g.car ? `Prata med ${p.friend.namn}` : ''; }
  use() {
    const p = this.near(); if (!p || this.g.car) return false; const f = p.friend, r = this.rel(f.id);
    if (this.g.armed > 5) { this.g.ui.bubble(p, 'Lägg undan det där först.'); return true; }
    if (this.g.police.stars > 0) { this.g.ui.bubble(p, 'Inte nu, polisen letar efter dig.'); return true; }
    this.face(p, this.g.pos.x, this.g.pos.z); p.wave = .5; this.g.sound.voice('prat', p, f.kvinna ? 1.5 : 1);
    r.met = true;
    this.menu(p, pick(f.rader[this.stage(r)[1]])); return true;
  }
  menu(p, line) {
    const g = this.g, f = p.friend, r = this.rel(f.id);
    const items = () => {
      const h = g.day % 24, o = [];
      const act = (label, info, price, fn, off = false) => o.push({ label, info, price, off, act: () => { const t = fn(); if (t !== '') { line = t || line; this.menu(p, line); } } });
      act('Småprata', r.done?.prat && r.day === this.today ? 'Ni har redan pratat i dag' : 'Lär känna varandra', 0, () => { if (this.once(f, 'prat')) this.add(f, 6); return pick(f.rader[this.stage(r)[1]]); });
      act(f.gillar === 'kaffe' ? 'Bjud på kaffe' : 'Bjud på fika', 'En gång om dagen', 80, () => { this.add(f, f.gillar === 'blommor' ? 6 : 10); this.once(f, 'fika'); return pick(f.rader.dejt); }, r.day === this.today && r.done.fika);
      act('Ge blommor', 'En gång om dagen', 150, () => { this.add(f, f.gillar === 'blommor' ? 12 : 4); this.once(f, 'blomma'); return f.gillar === 'blommor' ? 'Åh, blommor! Tack!' : 'Tack… jag ska hitta en vas.'; }, r.day === this.today && r.done.blomma);
      if (r.p >= 40) act('Har du hört något?', 'Tips från en vän', 0, () => { if (!this.once(f, 'tips')) return 'Inget nytt sedan sist.'; const cash = 150 + (R() * 450 | 0); g.money(cash); return `${pick(f.rader.tips)} (+${cash} kr)`; });
      if (r.p >= 55) act(p.follow ? 'Vi ses sen' : 'Följ med mig', p.follow ? 'Skiljs åt' : 'Hjälper till om det blir bråk', 0, () => { p.follow = !p.follow; if (this.date?.p === p) this.date = null; return p.follow ? pick(f.rader.ja) : 'Vi hörs!'; });
      if (f.romans) {
        act('Fråga ut på dejt', 'Gå till en restaurang tillsammans', 0, () => { if (r.p < 35) return pick(f.rader.nej); if (!this.once(f, 'dejt')) return 'Vi har redan setts i dag.'; p.follow = true; this.startDate(p); return pick(f.rader.ja); }, !!this.date);
        if (r.p >= 80 && !r.partner) act('Vill du vara tillsammans?', 'Bara en åt gången', 0, () => { if (Object.values(g.P.rel).some(q => q.partner)) return 'Du är ju redan tillsammans med någon. Nej tack.'; r.partner = true; g.toast(`Du och ${f.namn} är ett par`); g.save(); return pick(f.rader.ja); });
      }
      if (r.partner && (h >= 18 || h < 7)) act('Sov över', 'Vila till i morgon', 0, () => { g.ui.closeMenu(); this.add(f, 4); g.city.sleep(); return ''; });
      o.push({ label: 'Hej då' }); return o;
    };
    const title = `${f.namn}, ${f.alder} år, ${f.yrke}`, text = `”${line}”\n${this.stage(r)[2]} · ${r.p} av 100`;
    g.ui.menuE.hidden ? g.ui.menu(title, text, items()) : g.ui.swap(title, text, items()); return true;
  }

  // ---- dejten
  startDate(p) { const at = this.g.city.shops.find(s => s.id === 'pizza2') || this.g.city.shops[0]; this.date = { p, at, t: 0 }; this.g.toast(`Gå till ${at.name} tillsammans`); }
  dating(dt) {
    const g = this.g, D = this.date, p = D.p, f = p.friend; D.t += dt;
    if (p.hp <= 0 || !this.live.has(f.id) || !p.follow) { this.date = null; return; }
    if (!D.there && !g.car && Math.hypot(g.pos.x - D.at.pos[0], g.pos.z - D.at.pos[1]) < 8) { D.there = true; D.t = 0; D.said = 0; }
    if (D.there && D.t > D.said * 4) { if (D.said < 3) g.ui.say(f.namn, pick(f.rader[D.said < 2 ? 'dejt' : this.stage(this.rel(f.id))[1]]), 3.8); if (++D.said > 3) { this.add(f, 18); p.follow = false; this.date = null; g.toast(`Trevlig dejt med ${f.namn}`); } }
    else if (!D.there && D.t > 300) { g.ui.bubble(p, 'Jag måste gå nu. En annan gång.'); this.add(f, -8); p.follow = false; this.date = null; }
  }

  marks() { const g = this.g, o = []; this.folk.forEach((f, i) => { const r = g.P.rel?.[f.id]; if (!r?.met) return; const p = this.live.get(f.id), at = p ? [p.x, p.z] : this.plan(f, i); if (at) o.push([at[0], at[1], '#ff6fae', '♥', f.namn, {}]); }); return o; }
  reset() { for (const id of [...this.live.keys()]) this.despawn(id); this.date = null; }

  update(dt) {
    const g = this.g, me = g.pos;
    if (this.date) this.dating(dt);
    // vänner som följer med hoppar in när det blir bråk
    for (const p of this.live.values()) {
      if (p.hp <= 0) { p.follow = false; p.hide = false; continue; }
      // den som följer med åker med i bilen
      if (p.follow && g.car) { p.hide = true; p.x = g.car.x; p.z = g.car.z; p.y = g.car.y; p.gait = 0; continue; }
      if (p.hide) { p.hide = false; const s = g.freeSpot(me.x + 1.2, me.z + .6, me.y + .3, .4); p.x = s.x; p.z = s.z; p.y = g.floorAt(s.x, s.z, me.y + .6); }
      if (p.hit > g.time - .3 && !(p.upset > g.time)) { p.upset = g.time + 8; p.follow = false; const byMe = g.fight.kick > .2 || g.me.swing > 0 || g.car; if (byMe) { this.add(p.friend, -30); g.ui.bubble(p, pick(p.friend.rader.skadad)); p.neutral = true; p.foe = null; } }
      if (p.follow && !g.car) { const foe = g.fight.fighters.find(q => q.foe === 'player' && !q.neutral && q.hp > 0 && q.team !== 'polis' && Math.hypot(q.x - p.x, q.z - p.z) < 14); if (foe && !p.foe) { p.foe = foe; p.neutral = false; p.act = null; p.weapon = 'fist'; p.state = 'jaga'; g.ui.bubble(p, 'Låt honom vara!'); } }
      if (p.foe && (p.foe.hp <= 0 || !g.fight.fighters.includes(p.foe))) { p.foe = null; p.neutral = true; p.act = (q, t) => this.live_(q, t); }
    }
    if ((this.t -= dt) > 0) return; this.t = .5;
    this.folk.forEach((f, i) => {
      const p = this.live.get(f.id), target = this.plan(f, i);
      if (p) {
        if (!g.life.folk.includes(p)) { this.live.delete(f.id); return; }
        p.to = target ? this.spot(target) : this.spot(f.hem);
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (p.hp <= 0) return;
        if (!p.follow && !p.foe && (d > 190 || !target && (d > 35 || Math.hypot(p.x - p.to[0], p.z - p.to[1]) < 2.5))) this.despawn(f.id);
      } else if (target) {
        const r = this.g.P.rel?.[f.id]; if (r?.away > this.today) return;
        const at = this.spot(target), d = Math.hypot(at[0] - me.x, at[1] - me.z); if (d < 150) { this.spawn(f, ...at).to = at; }
      }
    });
    for (const [id, p] of this.live) if (p.hp <= 0 && Math.hypot(p.x - me.x, p.z - me.z) > 80) { this.rel(id).away = this.today + 1; this.despawn(id); } // på sjukhus till i morgon
  }
}
