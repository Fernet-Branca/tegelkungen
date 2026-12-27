// Nöjen: tärning och tjugoett i källaren, dansbanan utanför Propellern och gatulopp på kvällarna.
import { kr } from './ui.js';
import * as THREE from 'three';
import { npc } from './trade.js';

const R = Math.random, pick = a => a[R() * a.length | 0], C = c => new THREE.Color(c).toArray();
const card = () => Math.min(10, 1 + (R() * 13 | 0)), sum = h => { let s = h.reduce((a, b) => a + b, 0); return h.includes(1) && s <= 11 ? s + 10 : s; };
const show = h => h.map(c => (c === 1 ? 'E' : c)).join(' ');
const CLUB = ['#b0123f', '#6d1f9c', '#e0b010', '#0f6f6a', '#e8e6e0', '#c8156a', '#1546b0'];

export class Nightlife {
  constructor(g) { this.g = g; this.dancers = []; this.race = null; this.beat = 0; }
  get hour() { return this.g.day % 24; }
  get evening() { return this.hour >= 18 || this.hour < 5; }
  spots() {
    if (this.s) return this.s; const snap = this.g.city.snap; return this.s = { kallare: snap([-30, -130]), dans: this.g.openSpot(92, 82, 6), lopp: this.onRoad(-120, 60) };
  }
  /** Närmaste punkt mitt på en bilväg. */
  onRoad(x, z) { const s = this.g.life.roads.spots.filter(q => q[2].k !== 'motorway').reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a)); return [s[0], s[1]]; }
  marks() {
    const s = this.spots(), o = [[s.kallare[0], s.kallare[1], this.evening ? '#ffb347' : '#8a938c', 'T', this.evening ? 'Spelkällaren' : 'Spelkällaren (öppnar 18)', { room: 'kallare', act: () => this.cellar() }],
      [s.dans[0], s.dans[1], this.evening ? '#b47cff' : '#8a938c', 'D', this.evening ? 'Dansbanan' : 'Dansbanan (från 18)', { act: () => this.dance() }],
      [s.lopp[0], s.lopp[1], this.evening ? '#ff4d4d' : '#8a938c', 'R', this.evening ? 'Gatuloppet' : 'Gatuloppet (från 18)', { car: true, act: () => this.startRace() }]];
    const X = this.race; if (X) { const [x, z] = X.points[X.i]; o.push([x, z, '#ffffff', '>', 'Delmål', { car: true }, 3]); }
    return o;
  }
  cellar() {
    const g = this.g; if (!this.evening) return g.toast('Stängt. Öppnar klockan 18.');
    const items = () => [{ label: 'Tärning, 200 kr', info: 'Två tärningar. Högst vinner, banken vinner lika.', price: 200, free: true, act: () => { if (g.P.money < 200) return; const d = () => 1 + (R() * 6 | 0), a = d() + d(), b = d() + d(); g.money(a > b ? 200 : -200); g.ui.say('Krupiern', `Du ${a}, huset ${b}. ${a > b ? 'Du vinner.' : 'Huset vinner.'}`, 4); }, keep: true }, ...[200, 1000].map(n => ({ label: `Tjugoett, ${kr(n)}`, info: 'Kom närmare 21 än given utan att gå över', off: g.P.money < n, act: () => this.deal(n), keep: true })), { label: 'Gå upp' }];
    g.ui.menu('Spelkällaren', 'Grön filt, låg lampa, inga fönster.', items());
  }
  deal(bet) {
    const g = this.g; if (g.P.money < bet) return this.cellar(); g.money(-bet); const me = [card(), card()], house = [card()];
    const end = stay => { if (stay) while (sum(house) < 17) house.push(card()); const a = sum(me), b = sum(house), win = a <= 21 && (b > 21 || a > b), tie = a <= 21 && a === b; if (win) g.money(bet * 2); else if (tie) g.money(bet);
      g.ui.swap('Tjugoett', `Du: ${show(me)} = ${a}\nGiven: ${show(house)} = ${b}\n${win ? 'Du vinner!' : tie ? 'Lika, insatsen tillbaka.' : 'Du förlorar.'}`, [{ label: 'En gång till', off: g.P.money < bet, act: () => this.deal(bet), keep: true }, { label: 'Res dig' }]); };
    const turn = () => g.ui.swap('Tjugoett', `Du: ${show(me)} = ${sum(me)}\nGiven: ${show(house)}`, [{ label: 'Ta kort', act: () => { me.push(card()); if (sum(me) >= 21) end(sum(me) === 21); else turn(); }, keep: true }, { label: 'Stanna', act: () => end(true), keep: true }]);
    turn();
  }
  dance() {
    const g = this.g; if (!this.evening) return g.toast('Musiken börjar klockan 18.');
    g.ui.menu('Dansbanan', 'Basen går rakt genom asfalten.', [{ label: 'Dansa en stund', info: 'Läker lite och lugnar nerverna', act: () => g.ui.fade('En timme på dansgolvet', () => { g.day += 1; g.P.hp = Math.min(g.P.maxHp, g.P.hp + 25); g.P.addict = Math.max(0, g.P.addict - .08); }) }, { label: 'Köp en dricka', price: 80, act: () => { g.P.hp = Math.min(g.P.maxHp, g.P.hp + 15); } }, { label: 'Gå vidare' }]);
  }
  startRace() {
    const g = this.g; if (!this.evening) return g.toast('Gatuloppet körs på kvällen.'); if (!g.car) return g.toast('Kom med en bil'); if (this.race) return; if (g.P.money < 500) return g.toast('Startavgiften är 500 kr');
    const s = this.spots().lopp, pts = []; for (const [dx, dz] of [[220, -180], [-60, -380], [-280, -120], [-120, 140]]) pts.push(this.onRoad(s[0] + dx, s[1] + dz)); pts.push(s.slice(0, 2));
    g.money(-500); let len = 0, at = s; for (const p of pts) { const r = g.route(at[0], at[1], p[0], p[1]); for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); if (!r.length) len += Math.hypot(p[0] - at[0], p[1] - at[1]) * 1.4; at = p; }
    const base = len / 13 + 8;
    // rivalernas bana: samma väg, så att de syns köra
    const path = [[s[0], s[1], 0]]; at = s; for (const p of pts) { const r = g.route(at[0], at[1], p[0], p[1]); for (const q of [...r, p]) { const l = path.at(-1), d = Math.hypot(q[0] - l[0], q[1] - l[1]); if (d > .5) path.push([q[0], q[1], l[2] + d]); } at = p; }
    const rivals = [['Sladden', base, '#c4161c', 1], ['Turbo-Tina', base * 1.12, '#e8a317', 0], ['Farbror Volvo', base * 1.3, '#2d3f5e', 2]].map(([n, t, c, k], i) => [n, t, new THREE.Color(c), k, i]);
    this.race = { points: pts, i: 0, t0: g.time, path, rivals };
    g.setGoal(pts[0][0], pts[0][1], 'Delmål 1'); g.ui.say('Startern', `Fem delmål. Sladden brukar klara det på ${Math.round(base)} sekunder. Kör!`, 5);
  }
  /** Rivalernas bilar just nu. De kör sin bana på sin tid och går inte att knuffa. */
  ghosts() {
    const X = this.race; if (!X) return []; const P = X.path, len = P.at(-1)[2], t = this.g.time - X.t0;
    return X.rivals.map(([, time, color, k, i]) => {
      const d = Math.min(len, len * t / time); let j = 1; while (j < P.length - 1 && P[j][2] < d) j++;
      const a = P[j - 1], b = P[j], u = (d - a[2]) / (b[2] - a[2] || 1), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, side = 1.6 + i * .5;
      const x = a[0] + dx * u - dz / L * side, z = a[1] + dz * u + dx / L * side; return { k, color, x, z, y: this.g.ground.height(x, z) + .02, yaw: Math.atan2(-dz, dx), roll: d };
    });
  }
  update(dt) {
    const g = this.g, X = this.race;
    if (X) {
      const [x, z] = X.points[X.i], t = g.time - X.t0;
      if (g.car && Math.hypot(g.pos.x - x, g.pos.z - z) < 14) { g.sound.ui('money'); if (++X.i === X.points.length) { const place = 1 + X.rivals.filter(r => r[1] < t).length, prize = [2500, 1200, 600, 0][place - 1]; if (prize) g.money(prize); g.ui.say('Startern', `${t.toFixed(1)} sekunder. Plats ${place} av 4.${prize ? ` Du får ${kr(prize)}.` : ''}`, 6); g.setGoal(null); this.race = null; } else g.setGoal(X.points[X.i][0], X.points[X.i][1], `Delmål ${X.i + 1}`); }
      else if (t > X.rivals[2][1] + 30 || !g.car || g.P.hp <= 0) { g.toast('Loppet är kört'); g.setGoal(null); this.race = null; }
    }
    // folk på dansbanan om kvällarna, med bas som hörs på håll
    const [px, pz] = this.spots().dans, d = Math.hypot(g.pos.x - px, g.pos.z - pz), on = this.evening && d < 140;
    if (on && !this.dancers.length) for (let i = 0; i < 11; i++) { const a = R() * 6.28, r = 1.4 + R() * 3.6, q = g.freeSpot(px + Math.cos(a) * r, pz + Math.sin(a) * r, g.ground.height(px, pz) + .3, .35), sex = R() < .55 ? 1 : 0, out = i < 4; this.dancers.push(npc(g, q.x, q.z, { sex, dance: R() * 6, escort: out, top: C(pick(CLUB)), look: [R() ** 1.5, R() * .88, sex, out ? 4 : R() < .3 ? 6 : 0] })); }
    if (this.dancers.length && (!this.evening || d > 170)) { for (const p of this.dancers) { const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); } this.dancers = []; }
    for (const p of this.dancers) if (p.kind === 'stand' && !(p.hp <= 0)) { const t = g.time * 6.4 + p.dance; p.wave = .45 + .4 * Math.sin(t); p.yaw += Math.sin(t * .5) * dt * 3; p.y = g.ground.height(p.x, p.z) + Math.abs(Math.sin(t)) * .07; }
    if (on && d < 55 && (this.beat -= dt) <= 0) { this.beat = .47; g.sound.beat?.({ x: px, z: pz }); }
  }
}
