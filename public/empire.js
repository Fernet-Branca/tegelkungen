// Nätverket: ditt eget folk, dina områden och rivalerna som vill ha dem. Alla är vuxna, allt är påhittat.
import { DRUGS, DISTRICTS } from './city.js';
import { kr } from './ui.js';
import * as THREE from 'three';
import { npc } from './trade.js';

const R = Math.random, pick = a => a[R() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ROLES = {
  saljare: { name: 'Säljare', fee: 1200, wage: 0, info: 'Säljer i sitt område och behåller en andel' },
  vakt: { name: 'Vakt', fee: 2500, wage: 60, info: 'Skyddar säljarna i sitt område mot rån och rivaler' },
  kurir: { name: 'Kurir', fee: 2000, wage: 50, info: 'Fyller på säljarna ur dina fickor och hämtar pengarna' },
  odlare: { name: 'Odlare', fee: 3500, wage: 80, info: 'Sköter gömstället: skördar, sköter om och startar om' },
  jurist: { name: 'Jurist', fee: 6000, wage: 120, info: 'Håller nere polisens intresse och får ut folk' },
};
// namn, ålder, kön
const PEOPLE = [['Tobbe', 26, 0], ['Sanna', 30, 1], ['Kriz', 23, 0], ['Elif', 34, 1], ['Mange', 45, 0], ['Rebecka', 27, 1], ['Hamid', 38, 0], ['Frida', 29, 1], ['Stefan', 51, 0], ['Aida', 32, 1], ['Jocke', 24, 0], ['Monica', 56, 1], ['Deniz', 28, 0], ['Petra', 40, 1], ['Zlatko', 47, 0], ['Ylva', 36, 1], ['Osman', 33, 0], ['Carro', 25, 1], ['Benny', 60, 0], ['Iman', 31, 1]];
const RANKS = [[0, 'Nybörjare', 3], [6, 'Langare', 5], [14, 'Boss', 8], [26, 'Gudfader', 12], [40, 'Skarpnäcks kung', 16]];
const AREAS = Object.keys(DISTRICTS);

export class Empire {
  constructor(g) { this.g = g; this.people = new Map(); this.next = 90; this.attack = null; }
  get S() {
    const C = this.g.city.S;
    if (!C.empire) {
      C.empire = { crew: [], heat: {}, sold: 0, fought: 0, crowned: false };
      const T = C.trade; // säljare från tidigare sparningar följer med
      if (T?.runners?.length) { for (const r of T.runners) C.empire.crew.push({ ...this.person(r.name, 28, r.sex), role: 'saljare', stock: r.stock || {}, cash: 0 }); if (T.cash) C.empire.crew[0].cash = T.cash; T.runners = []; T.cash = 0; }
    }
    return C.empire;
  }
  get open() { return this.g.P.done.includes('forsta'); }
  person(name, age, sex) { return { name, age, sex, skill: +(.2 + R() * .8).toFixed(2), loyal: 65, cut: 30, area: 'gard', stock: {}, cash: 0, jail: 0 }; }
  role(r) { return this.S.crew.filter(q => q.role === r && !q.jail); }
  areas() { return AREAS.filter(a => this.g.city.open(a)); }
  owned() { return AREAS.filter(a => this.g.city.S.mine[a]); }
  /** Hur stort nätverket är: folk, områden, företag och det du har sålt. */
  score() { const C = this.g.city.S; return this.S.crew.length * 2 + this.owned().length * 5 + Object.keys(C.biz).length * 3 + (C.agency ? 4 : 0) + Math.min(12, this.S.sold / 8000 | 0); }
  rank() { const s = this.score(); return [...RANKS].reverse().find(r => s >= r[0]); }
  cash() { return this.S.crew.reduce((a, q) => a + q.cash, 0); }
  load(q) { return Object.values(q.stock).reduce((a, b) => a + b, 0); }

  // ---- tiden går (h timmar)
  work(h) {
    if (!this.open) return;
    const g = this.g, S = this.S, C = g.city.S, jurist = this.role('jurist')[0];
    for (const a of AREAS) S.heat[a] = Math.max(0, (S.heat[a] || 0) - h * (jurist ? 2.5 + jurist.skill * 2 : 1.2));
    for (const q of [...S.crew]) {
      if (q.jail) { q.jail = Math.max(0, q.jail - h); if (!q.jail) g.ui.say('Telefonen', `${q.name} är ute igen.`, 4); continue; }
      const W = ROLES[q.role].wage * h;
      if (W) { if (g.P.money >= W) { g.P.money = Math.round(g.P.money - W); q.loyal = Math.min(100, q.loyal + h * .4); } else q.loyal -= h * 6; }
      if (q.role === 'saljare') this.sell(q, h);
      else if (q.role === 'kurir') this.courier(q);
      else if (q.role === 'odlare') g.trade.tend(q.skill);
      if (q.loyal < 15 && R() < h * .2) this.quit(q);
    }
  }
  sell(q, h) {
    const g = this.g, S = this.S, mine = g.city.S.mine[q.area], rep = g.bonds.sales, guards = this.role('vakt').filter(v => v.area === q.area).length;
    q.loyal = clamp(q.loyal + h * (q.cut - 28) * .12, 0, 100);
    q.acc = (q.acc || 0) + h * (.8 + q.skill * 1.4) * (mine ? 1.3 : 1) / (1 + S.crew.filter(o => o !== q && o.role === 'saljare' && o.area === q.area).length * .35);
    while (q.acc >= 1) {
      q.acc--; const k = Object.keys(q.stock).find(n => q.stock[n] > 0); if (!k) { q.acc = 0; break; }
      q.stock[k]--; const price = DRUGS[k].price * (mine ? 1 : 1.15) * g.trade.worth(k) * rep, gross = Math.round(price);
      let take = Math.round(gross * (1 - q.cut / 100)); if (q.loyal < 40 && R() < .3) take = Math.round(take * .4); // fifflar
      q.cash += take; S.sold += take; S.heat[q.area] = (S.heat[q.area] || 0) + DRUGS[k].risk * (mine ? 1.2 : 2);
      if (R() < .002 * DRUGS[k].risk * (1 + S.heat[q.area] / 25) * (1.4 - q.skill)) return this.arrest(q);
      if (!mine && R() < .012 / (1 + guards * 2.5)) { const lost = q.cash; q.cash = 0; q.stock = {}; q.loyal -= 15; g.ui.say('Telefonen', `${q.name} rånades i ${DISTRICTS[q.area].name}. ${kr(lost)} och varorna är borta.`, 6); return; }
    }
  }
  courier(q) {
    const g = this.g, P = g.P;
    for (const s of this.role('saljare')) {
      if (s.cash > 0) { g.P.money += Math.round(s.cash * .95); s.cash = 0; }
      if (this.load(s) < 4) this.hand(s, 8, P.drugs);
    }
  }
  /** Flyttar upp till n doser från fickorna till en säljare. */
  hand(s, n, from) { for (const [k, have] of Object.entries(from)) { const m = Math.min(n, have); if (m <= 0) continue; from[k] -= m; s.stock[k] = (s.stock[k] || 0) + m; n -= m; } }
  arrest(q) { const jurist = this.role('jurist').length; q.jail = jurist ? 6 : 24; q.stock = {}; q.loyal -= jurist ? 5 : 15; this.g.ui.say('Telefonen', `${q.name} greps.${jurist ? ' Juristen är på väg.' : ' Du kan betala borgen i Nätverket.'}`, 6); }
  quit(q) {
    const g = this.g, S = this.S; S.crew.splice(S.crew.indexOf(q), 1); this.unplace(q);
    if (R() < .35 && g.city.S.mine[q.area]) { g.city.S.mine[q.area] = false; g.city.S.power[q.area] = 40; g.ui.say(q.name, `Jag går till ${DISTRICTS[q.area].gang}. De vet allt om dina hörn i ${DISTRICTS[q.area].name}.`, 6); }
    else g.ui.say(q.name, 'Jag slutar. Hitta någon annan att lura.', 5);
  }

  // ---- folk på gatan och rivaler
  spot(q) { const c = this.g.city.gangs[q.area].pos, i = this.S.crew.indexOf(q), a = i * 2.4; return this.g.inSight(c, 4 + (i % 3) * 2, a); }
  unplace(q) { this.gone(q.name); }
  /** Någon i nätverket har dött, på riktigt. Platsen blir ledig och det dröjer innan någon ny vill ta jobbet. */
  died(q, by, p) {
    const g = this.g, S = this.S, i = S.crew.indexOf(q); if (i < 0) return;
    S.crew.splice(i, 1); this.buried(q.name, q.role, by); this.people.delete(q.name); p.keep = false;
    if (q.cash > 0) g.fight.loot.push({ x: p.x + .5, y: p.y, z: p.z + .3, cash: Math.round(q.cash), ammo: null, t: 0 }); // pengarna hen hade på sig
    if (by === 'player') { g.bonds.add(-10); for (const o of S.crew) o.loyal = Math.max(0, o.loyal - 15); g.ui.say('Telefonen', `${q.name} är död, och folk vet att det var du. De andra litar mindre på dig.`, 7); }
    else g.ui.say('Telefonen', `${q.name} är död. Det dröjer innan någon ny vågar ta över.`, 6);
    g.city.cache = g.city.list(); g.save();
  }
  buried(name, role, by) { const S = this.S; (S.dead ||= []).push(name); (S.wait ||= {})[role] = this.g.day + (by === 'player' ? 24 : 12); delete this.offer?.[role]; }
  gone(name) { const p = this.people.get(name); if (!p) return; const i = this.g.life.folk.indexOf(p); if (i >= 0) this.g.life.folk.splice(i, 1); this.people.delete(name); }
  update(dt) {
    const g = this.g; if (!this.open) return; const S = this.S;
    if ((this.tick = (this.tick || 0) + 1) % 30 === 0) {
      for (const q of S.crew) {
        if (q.role !== 'saljare' && q.role !== 'vakt') continue;
        const c = g.city.gangs[q.area].pos, near = !q.jail && Math.hypot(c[0] - g.pos.x, c[1] - g.pos.z) < 150; let p = this.people.get(q.name);
        if (p && (!g.life.folk.includes(p) || p.area !== q.area)) { this.unplace(q); p = null; }
        if (!near) this.unplace(q); else if (!p) { const [x, z] = this.spot(q), n = npc(g, x, z, { sex: q.sex, area: q.area, yaw: R() * 6, look: [R() ** 1.6, R(), q.sex, q.role === 'vakt' ? 6 : 5], top: new THREE.Color(q.role === 'vakt' ? '#17181c' : '#3a3f36').toArray() }); n.onDeath = by => this.died(q, by, n); this.people.set(q.name, n); }
      }
      for (const [role, , c] of this.offers()) {
        const [x, z] = this.post(role), key = '?' + role, near = S.crew.length < this.rank()[2] && Math.hypot(x - g.pos.x, z - g.pos.z) < 120; let p = this.people.get(key);
        if (p && (!g.life.folk.includes(p) || p.hired !== c.name)) { this.gone(key); p = null; }
        if (!near) this.gone(key); else if (!p) { const n = npc(g, x, z, { sex: c.sex, hired: c.name, yaw: R() * 6 }); n.onDeath = by => { this.buried(c.name, role, by); this.people.delete(key); n.keep = false; g.city.cache = g.city.list(); g.toast(`${c.name} sökte jobb hos dig. Nu dröjer det innan någon annan gör det.`); }; this.people.set(key, n); }
      }
    }
    this.defend(dt);
  }
  defend(dt) {
    const g = this.g, A = this.attack; if (g.final.busy || g.final.king) return;
    if (!A) {
      if ((this.next -= dt) > 0 || g.story.cur || g.police.stars || g.city.trouble) return; this.next = (160 + R() * 160) * (1 - .18 * g.final.pressure);
      const targets = this.areas().filter(a => !(this.S.truce?.[a] > g.day)).filter(a => g.city.S.mine[a] || this.S.crew.some(q => q.area === a && q.role === 'saljare' && !q.jail));
      if (targets.length && R() < .7) this.strike(pick(targets)); return;
    }
    A.t -= dt; const c = g.city.gangs[A.area].pos, d = Math.hypot(g.pos.x - c[0], g.pos.z - c[1]), D = DISTRICTS[A.area];
    if (!A.men.length && d < 70) for (let i = 0; i < A.n; i++) A.men.push(g.fight.spawn(...g.inSight(c, 7 + i, i * 2.1), { team: 'gang', weapon: i ? 'bat' : D.weapon, hp: 60, acc: .25, keep: true, neutral: !A.fought, top: new THREE.Color(D.color).multiplyScalar(.6).toArray() }));
    // de väntar en stund så att man hinner förhandla, men inte om man skadar någon
    if (!A.fought && A.men.length && (A.men.some(p => p.hp < 60) || d < 40 && (A.wait = (A.wait || 0) + dt) > 25)) this.fight(A);
    if (A.men.length && A.men.every(p => p.hp <= 0)) return this.settle(true);
    if (A.t < 0) this.settle(R() < this.role('vakt').filter(v => v.area === A.area).length * .3);
  }
  fight(A) { A.fought = true; for (const p of A.men) p.neutral = false; this.g.city.cache = this.g.city.list(); }
  strike(area) {
    const g = this.g, D = DISTRICTS[area], c = g.city.gangs[area].pos, guards = this.role('vakt').filter(v => v.area === area);
    if (R() < guards.reduce((a, v) => a + .2 + v.skill * .25, 0)) { g.ui.say(guards[0].name, `${D.gang} var här. Vi schasade bort dem.`, 4); return; }
    const early = g.bonds.warn('gängvarning', D.name); this.attack = { area, t: early ? 270 : 180, n: 3 + g.final.pressure, men: [] }; g.sound.ui('start'); g.setGoal(c[0], c[1], `Försvara ${D.name}`); if (!early) g.ui.say('Telefonen', `${D.gang} går på dina folk i ${D.name}. Kom dit!`, 6); g.city.cache = g.city.list();
  }
  settle(won) {
    const g = this.g, A = this.attack, D = DISTRICTS[A.area]; this.attack = null; if (!g.story.cur) g.setGoal(null);
    for (const p of A.men) p.keep = false;
    this.g.bonds.add(won ? 5 : -3); if (won) { this.S.fought++; for (const q of this.S.crew) if (q.area === A.area) q.loyal = Math.min(100, q.loyal + 10); g.toast(`${D.name} står kvar`); g.sound.ui('win'); return; }
    for (const q of this.S.crew) if (q.area === A.area && q.role === 'saljare') { q.cash = 0; q.stock = {}; q.loyal -= 20; }
    if (g.city.S.mine[A.area]) { g.city.S.mine[A.area] = false; g.city.S.power[A.area] = 35; } g.toast(`${D.gang} tog tillbaka ${D.name}`); g.sound.ui('fail');
  }
  marks() {
    if (!this.open) return []; const o = [];
    for (const q of this.S.crew) { const p = this.people.get(q.name); if (p && q.role === 'saljare') o.push([p.x, p.z, '#7ee08a', 'N', `Prata med ${q.name}`, { act: () => this.one(q, true) }]); }
    if (this.S.crew.length < this.rank()[2]) for (const [role, r, c] of this.offers()) { const [x, z] = this.post(role); o.push([x, z, '#ffe066', '+', `Värva ${c.name} (${r.name.toLowerCase()})`, { act: () => this.ask(role) }]); }
    return o;
  }

  // ---- menyer
  menu() {
    const g = this.g; if (!this.open) return g.toast('Klara första uppdraget först');
    const S = this.S, [, title, cap] = this.rank(), next = RANKS.find(r => r[0] > this.score());
    const items = () => [
      { label: 'Ditt folk', info: `${S.crew.length} av ${this.rank()[2]} platser`, act: () => this.crew(), keep: true },
      { label: 'Värva', info: 'Säljare, vakter, kurirer, odlare och jurist', act: () => this.recruit(), keep: true },
      { label: 'Områden', info: `${this.owned().length} av ${AREAS.length} är dina`, act: () => this.map(), keep: true },
      ...(g.final.king ? [] : [{ label: 'Slutstriden', info: g.final.ready() ? 'Mannen bakom alliansen väntar' : g.final.T?.krav, off: !g.final.ready() || g.final.busy, act: () => g.final.offer(), keep: true }]),
      { label: 'Hämta alla pengar', right: kr(this.cash()), off: this.cash() < 1, info: 'Utan kurir tar mellanhänderna 10 %', act: () => { g.money(Math.round(this.cash() * (this.role('kurir').length ? .95 : .9))); for (const q of S.crew) q.cash = 0; }, keep: items },
      { label: 'Stäng' }];
    g.ui.menu(`Nätverket · ${title}`, `${S.crew.length} anställda av ${cap} · Sålt för ${kr(S.sold)}\n${g.bonds.label()}${next ? `\nNästa rang: ${next[1]} (${this.score()} av ${next[0]} poäng)` : ''}`, items());
  }
  /** Vem som går att värva just nu, en per roll. Samma person tills man värvat eller någon annan tagit namnet. */
  offers() {
    const S = this.S, used = new Set(); this.offer ||= {}; const idle = () => PEOPLE.filter(([n]) => !S.crew.some(q => q.name === n) && !S.dead?.includes(n));
    if (idle().length < 5) S.dead = []; // nya människor flyttar hit
    const free = idle();
    return Object.entries(ROLES).map(([role, r], i) => { if (S.wait?.[role] > this.g.day) { delete this.offer[role]; return [role, r, null]; } let c = this.offer[role]; if (!c || used.has(c.name) || !free.some(f => f[0] === c.name)) { const left = free.filter(f => !used.has(f[0])); c = this.offer[role] = left.length ? this.person(...left[(i * 7 + (S.sold | 0)) % left.length]) : null; } if (c) used.add(c.name); return [role, r, c]; }).filter(q => q[2]);
  }
  hire(role) { const c = this.offer[role], r = ROLES[role]; if (!c || this.g.bonds.shunned || this.S.crew.length >= this.rank()[2]) return; this.S.crew.push({ ...c, role }); this.gone('?' + role); delete this.offer[role]; }
  /** Var de som söker jobb håller till. */
  post(role) { this.posts ||= Object.fromEntries(Object.keys(ROLES).map((k, i) => [k, this.g.city.snap([[25, -115], [-85, -55], [85, -15], [-145, 45], [40, 65]][i]).slice(0, 2)])); return this.posts[role]; }
  ask(role) {
    const [, r, c] = this.offers().find(q => q[0] === role) || []; if (!c) return; const g = this.g, full = this.S.crew.length >= this.rank()[2];
    g.ui.menu(`${c.name}, ${c.age} år`, `Söker jobb som ${r.name.toLowerCase()}. ${r.info}.\nSkicklighet ${'★'.repeat(1 + (c.skill * 4 | 0))}${r.wage ? ` · ${r.wage} kr i timmen` : ''}${full ? '\nDu har inga lediga platser.' : ''}`, [{ label: 'Värva', price: this.g.bonds.price(r.fee), off: full || this.g.bonds.shunned, act: () => { this.hire(role); g.toast(`${c.name} är med i nätverket`); g.city.cache = g.city.list(); g.save(); } }, { label: 'Inte nu' }]);
  }
  recruit() {
    const g = this.g, S = this.S, full = () => S.crew.length >= this.rank()[2];
    const list = this.offers().map(([role, r, c]) => { return { label: `${r.name}: ${c.name}, ${c.age} år`, info: `${r.info}. Skicklighet ${'★'.repeat(1 + (c.skill * 4 | 0))}${r.wage ? `, ${r.wage} kr i timmen` : ''}`, price: g.bonds.price(r.fee), off: full() || g.bonds.shunned, act: () => { this.hire(role); this.recruit(); }, keep: true }; });
    const waiting = Object.entries(S.wait || {}).filter(([, t]) => t > g.day).map(([r, t]) => `${ROLES[r].name}: ingen söker förrän om ${Math.ceil(t - g.day)} timmar.`);
    g.ui.swap('Värva', [g.bonds.shunned ? g.bonds.T?.vill_inte : full() ? 'Du har inga lediga platser. Större nätverk ger fler.' : 'De står också ute i staden, märkta med + på kartan. Alla är vuxna och kan säga upp sig.', ...waiting].join('\n'), [...list, { label: 'Tillbaka', act: () => this.menu(), keep: true }]);
  }
  crew() {
    const g = this.g, S = this.S;
    g.ui.swap('Ditt folk', S.crew.length ? 'Välj någon.' : 'Du har inte värvat någon än.', [...S.crew.map(q => ({ label: `${q.name} · ${ROLES[q.role].name}`, info: `${q.jail ? `Häktad ${q.jail.toFixed(0)} timmar till` : q.role === 'saljare' || q.role === 'vakt' ? DISTRICTS[q.area].name : 'Gömstället'} · Lojalitet ${q.loyal | 0}${q.role === 'saljare' ? ` · ${this.load(q)} doser` : ''}`, right: q.cash ? kr(q.cash) : '', act: () => this.one(q), keep: true })), { label: 'Tillbaka', act: () => this.menu(), keep: true }]);
  }
  /** En person. face: man står framför den och kan lämna varor och ta pengar direkt. */
  one(q, face) {
    const g = this.g, P = g.P, S = this.S, have = () => Object.values(P.drugs).some(n => n > 0), field = q.role === 'saljare' || q.role === 'vakt';
    const items = () => [
      ...(q.jail ? [{ label: 'Betala borgen', price: 3000, act: () => { q.jail = 0; q.loyal = Math.min(100, q.loyal + 20); }, keep: items }] : []),
      ...(q.role === 'saljare' && !q.jail ? [{ label: 'Lämna upp till 10 doser', info: `Har ${this.load(q)} att sälja`, off: !have(), act: () => this.hand(q, 10, P.drugs), keep: items }, { label: 'Ta pengarna', price: Math.round(q.cash), sell: true, off: q.cash < 1 || !face && !this.role('kurir').length, info: face || this.role('kurir').length ? '' : 'Gå till personen, eller anlita en kurir', act: () => { q.cash = 0; }, keep: items }, ...[20, 30, 45].map(n => ({ label: `${q.name} behåller ${n} %`, right: q.cut === n ? 'Nu' : '', info: n < 25 ? 'Du tjänar mer, lojaliteten sjunker' : n > 35 ? 'Trogen som en hund' : 'Vanliga villkor', act: () => { q.cut = n; }, keep: items }))] : []),
      ...(field ? this.areas().filter(a => a !== q.area).map(a => ({ label: `Flytta till ${DISTRICTS[a].name}`, info: g.city.S.mine[a] ? 'Ditt område' : `${DISTRICTS[a].gang} håller det: bättre betalt, större risk`, act: () => { q.area = a; this.unplace(q); }, keep: items })) : []),
      { label: 'Ge en bonus', price: 1000, act: () => { q.loyal = Math.min(100, q.loyal + 25); }, keep: items },
      { label: 'Säg upp', act: () => { S.crew.splice(S.crew.indexOf(q), 1); this.unplace(q); this.crew(); }, keep: true },
      { label: face ? 'Hej då' : 'Tillbaka', act: face ? undefined : () => this.crew(), keep: !face }];
    const title = `${q.name}, ${q.age} år`, text = `${ROLES[q.role].name} · Lojalitet ${q.loyal | 0} av 100 · Skicklighet ${'★'.repeat(1 + (q.skill * 4 | 0))}`;
    if (face) g.ui.menu(title, text, items()); else g.ui.swap(title, text, items());
  }
  map() {
    const g = this.g, C = g.city.S;
    const items = () => [...AREAS.map(a => { const D = DISTRICTS[a], mine = C.mine[a], open = g.city.open(a), power = C.power[a], n = this.S.crew.filter(q => q.area === a && (q.role === 'saljare' || q.role === 'vakt')).length, price = 3000 + power * 250;
      return { label: D.name, info: !open ? 'Öppnas längre fram i berättelsen' : mine ? `Ditt · ${n} av dina här · Polisens intresse ${this.S.heat[a] | 0}` : `${D.gang}, styrka ${power} % · ${n} av dina här`, right: mine ? 'Ditt' : open ? kr(price) : '', off: !open, keep: true, act: () => this.area(a) }; }), { label: 'Tillbaka', act: () => this.menu(), keep: true }];
    g.ui.swap('Områden', 'Ta över genom att slå ut gänget, eller köp ut dem. Egna områden ger hyra och säkrare försäljning.', items());
  }
  area(a) {
    const g = this.g, C = g.city.S, D = DISTRICTS[a], price = 3000 + C.power[a] * 250, sellers = this.S.crew.some(q => q.role === 'saljare' && q.area === a && !q.jail);
    g.ui.swap(D.name, C.mine[a] ? 'Området är ditt. Håll vakter här.' : `${D.gang} styr. Styrka ${C.power[a]} %.`, [
      { label: 'Visa vägen', act: () => { const c = g.city.gangs[a].pos; g.setGoal(c[0], c[1], D.name); } },
      ...(C.mine[a] ? [] : [{ label: `Köp ut ${D.gang}`, info: sellers ? 'De tar pengarna och flyttar' : 'Du behöver en säljare i området först', price, off: !sellers, act: () => { C.mine[a] = true; C.power[a] = 0; for (const p of g.city.gangs[a].men) { p.keep = false; for (const L of [g.life.folk, g.fight.fighters]) { const i = L.indexOf(p); if (i >= 0) L.splice(i, 1); } } g.city.gangs[a].men = []; g.toast(`${D.name} är ditt område`); g.sound.ui('win'); g.save(); }, keep: false }]),
      { label: 'Tillbaka', act: () => this.map(), keep: true }]);
  }
}
