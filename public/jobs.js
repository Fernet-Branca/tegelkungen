// Jobb som använder förstörelsen: öppna ett kassaskåp bakom en vägg, riv ett skjul, spräng en konkurrents skåpbil.
import * as THREE from 'three';
import { Build } from './rooms.js';

const R = Math.random, pick = a => a[R() * a.length | 0];
const AT = [-96, -176]; // Sirpa står här

export class Jobs {
  constructor(g) { this.g = g; this.cur = null; this.who = null; this.t = 0; this.pos = null; }
  get at() { if (!this.pos) { let m = 1e9; for (const s of this.g.life.paths.spots) { const d = Math.hypot(s[0] - AT[0], s[1] - AT[1]); if (d < m) { m = d; this.pos = [s[0], s[1]]; } } } return this.pos; }
  near() { return !this.g.car && !this.g.rooms.cur && this.who && Math.hypot(this.g.pos.x - this.who.x, this.g.pos.z - this.who.z) < 2.6; }
  atSafe() { const c = this.cur, g = this.g; return c?.kind === 'skåp' && !c.open && !g.car && Math.hypot(g.pos.x - c.x, g.pos.z - c.z) < 2.4 && g.destruct.within(c.s, g.pos.x, g.pos.z); }
  hint() { return this.near() ? 'Prata med Sirpa (sprängjobb)' : this.atSafe() ? 'Öppna kassaskåpet' : ''; }
  use() {
    if (this.atSafe()) { this.crack(); return true; }
    if (!this.near()) return false; const g = this.g;
    const job = (label, info, kind) => ({ label, info, off: !!this.cur, act: () => this.start(kind) });
    g.ui.menu('Sirpa, rivningsentreprenör', this.cur ? `”Du har redan ett jobb. ${this.cur.text}”` : '”Jag river saker. Ibland med tillstånd. Vill du tjäna en slant?”', [
      job('Kassaskåpet', 'Gör hål i väggen, gå in, töm skåpet. 4 000 kr', 'skåp'), job('Riv skjulet', 'Kör på, skjut eller spräng tills det faller. 3 000 kr', 'riv'), job('Konkurrentens skåpbil', 'Den är bevakad. Spräng den. 5 000 kr', 'bil'),
      ...(this.cur ? [{ label: 'Avbryt jobbet', act: () => this.drop() }] : []), { label: 'Hej då' }]);
    return true;
  }

  /** Hus 60 till 300 meter bort av de slag som passar. */
  house(kinds) {
    const g = this.g, found = new Set(), [ax, az] = this.at;
    for (let x = -300; x <= 300; x += 14) for (let z = -300; z <= 300; z += 14) { const d = Math.hypot(x, z); if (d < 60 || d > 300) continue; for (const s of g.roofs.at(ax + x, az + z)) if (kinds.includes(s.b.s) && !s.b.m && s.foot < 0 && !s.gone && !g.destruct.damaged.has(s)) found.add(s); }
    return found.size ? pick([...found]) : null;
  }
  /** En punkt minst två meter innanför väggarna. */
  within(s) {
    const g = this.g, xs = s.rings[0].map(p => p[0]), zs = s.rings[0].map(p => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let i = 0; i < 300; i++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => g.destruct.within(s, x + a, z + b))) return [x, z]; }
    return null;
  }
  centre(s) { const r = s.rings[0]; return [r.reduce((a, p) => a + p[0], 0) / r.length, -r.reduce((a, p) => a + p[1], 0) / r.length]; }
  start(kind) {
    const g = this.g;
    if (kind === 'skåp') {
      let s, at; for (let i = 0; i < 20 && !at; i++) { s = this.house(['apt', 'public', 'house']); at = s && this.within(s); } if (!at) return g.toast('Inget lämpligt just nu');
      const B = new Build(), y = s.b.z + .25; B.box(0, 0, 0, .8, 1.1, .7, '#3a4048'); B.box(0, .2, .36, .6, .7, .03, '#59616b'); B.box(.14, .55, .39, .14, .14, .04, '#d9c27a', 1);
      const m = new THREE.Mesh(B.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .6, roughness: .4 })); m.position.set(at[0], y, at[1]); g.group.add(m);
      this.cur = { kind, s, x: at[0], z: at[1], mesh: m, pay: 4000, text: 'Kassaskåpet står inne i huset jag märkt på kartan.' };
    } else if (kind === 'riv') {
      const s = this.house(['shed', 'cottage']) || this.house(['house', 'industry']); if (!s) return g.toast('Inget lämpligt just nu');
      const [x, z] = this.centre(s); this.cur = { kind, s, x, z, pay: 3000, text: 'Riv huset jag märkt på kartan.' };
    } else {
      let q = null; for (const p of g.life.paths.spots.slice().sort(() => R() - .5)) { const d = Math.hypot(p[0] - this.at[0], p[1] - this.at[1]); if (d > 120 && d < 300) { q = p; break; } } if (!q) return;
      const van = g.city.park({ k: 3, color: '#3b1d1d' }, [q[0], q[1]]); van.mine = null; van.keep = van.mission = van.locked = true;
      this.cur = { kind, van, x: van.x, z: van.z, pay: 5000, text: 'Skåpbilen står där jag märkt på kartan.', men: null };
    }
    g.toast(this.cur.text);
  }
  crack() {
    const g = this.g, c = this.cur; c.open = true; g.police.crime('inbrott', g.pos.x, g.pos.z); this.done('Skåpet är tömt');
  }
  done(text) { const g = this.g, c = this.cur; g.money(c.pay); g.toast(`${text}. +${c.pay} kr`); this.clean(); g.save(); }
  clean() {
    const g = this.g, c = this.cur; if (!c) return; this.cur = null;
    if (c.mesh) { g.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); }
    if (c.van) { c.van.keep = c.van.mission = c.van.locked = false; }
  }
  drop() { const c = this.cur; if (c?.van && !c.van.boomed) { const L = this.g.life, i = L.idle.indexOf(c.van); if (i >= 0) L.idle.splice(i, 1); } this.clean(); }
  reset() { this.drop(); this.despawn(); }
  despawn() { const g = this.g, p = this.who; if (!p) return; this.who = null; const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); }
  marks() { const o = [[...this.at, '#ffb020', '✦', 'Sirpa: sprängjobb', {}]]; if (this.cur) o.push([this.cur.x, this.cur.z, '#ff4030', '✦', 'Sprängjobbet', {}]); return o; }
  update(dt) {
    const g = this.g, c = this.cur;
    if (c?.kind === 'riv') { const H = g.destruct.damaged.get(c.s); if (H?.ruin || c.s.gone) this.done('Huset ligger i en hög'); }
    else if (c?.kind === 'bil') {
      if (c.van.boomed) this.done('Skåpbilen brinner');
      else {
        c.x = c.van.x; c.z = c.van.z; const d = Math.hypot(g.pos.x - c.x, g.pos.z - c.z);
        if (!c.men && d < 90) c.men = [-1, 1].map(q => { const s = g.freeSpot(c.x + q * 3, c.z + 2, c.van.y + .3, .4); return g.fight.spawn(s.x, s.z, { team: 'a', weapon: 'bat', foe: null, neutral: true, keep: true, far: 1e9, sex: 0, cash: 300, hp: 70 }); });
        if (c.men && !c.angry && (d < 7 || c.van.hp < 100)) { c.angry = true; for (const p of c.men) if (p.hp > 0) { p.neutral = false; p.foe = 'player'; p.state = 'jaga'; g.ui.bubble(p, 'Bort från bilen!'); } }
      }
    }
    if ((this.t -= dt) > 0) return; this.t = .5;
    const [x, z] = this.at, d = Math.hypot(g.pos.x - x, g.pos.z - z);
    if (!this.who && d < 120) { const p = g.makePerson({ kind: 'stand', alone: true, keep: true, polite: true, x, z, y: g.floorAt(x, z, g.ground.height(x, z) + .5), sex: 1, top: new THREE.Color('#e8a020').toArray(), legs: new THREE.Color('#2a2a2e').toArray() }); p.look = [.3, .8, 1, 0]; g.life.folk.push(p); this.who = p; }
    else if (this.who && (d > 160 || !g.life.folk.includes(this.who))) this.despawn();
  }
}
