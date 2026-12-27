// Den egna handeln: kunder som beställer, tillverkning och blandningar i gömstället, och säljare. Allt och alla är påhittade.
import { DRUGS } from './city.js';
import { kr } from './ui.js';
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.random, pick = a => a[R() * a.length | 0], C = c => new THREE.Color(c).toArray();
const BASE = Object.keys(DRUGS);
// tillsatser: ger nya sorter med egen effekt och högre pris
export const ADDS = {
  kaffe: { name: 'kaffesump', adj: 'Express', price: 25, mult: 1.25, boost: { speed: 1.2 } },
  mynta: { name: 'myntextrakt', adj: 'Frost', price: 35, mult: 1.3, boost: { steady: .7 } },
  chili: { name: 'chiliolja', adj: 'Eld', price: 50, mult: 1.45, boost: { power: 1.4 } },
  lakrits: { name: 'saltlakrits', adj: 'Svart', price: 40, mult: 1.35, boost: { color: -.35 } },
  ingefara: { name: 'ingefära', adj: 'Glöd', price: 70, mult: 1.6, boost: { tough: .7 } },
  vanilj: { name: 'vaniljarom', adj: 'Sammet', price: 90, mult: 1.75, boost: { wobble: .2 } },
};
for (const k of BASE) for (const [a, A] of Object.entries(ADDS)) { const v = DRUGS[k]; DRUGS[`${k}_${a}`] = { name: `${v.name} ${A.adj}`, price: Math.round(v.price * A.mult + A.price), risk: v.risk * 1.15, sec: v.sec, info: `${v.name} blandad med ${A.name}.`, boost: { ...v.boost, ...A.boost }, base: k, add: a }; }

// insats i kronor, timmar i spelet (en timme är en minut) och hur många doser en sats ger
const RECIPE = { norrsken: { cost: 150, hours: 4, n: 5 }, dimma: { cost: 90, hours: 3, n: 5 }, stjarndamm: { cost: 260, hours: 6, n: 5 }, svartbar: { cost: 420, hours: 9, n: 5 } };

// Alla är vuxna. from–to: när på dygnet de hör av sig.
export const CUSTOMERS = [
  ['kim', 'Kim', 24, 0, 'dimma', 'mynta', 14, 23, 1.15], ['pernilla', 'Pernilla', 41, 1, 'norrsken', 'kaffe', 7, 16, 1.25], ['roffe', 'Roffe', 58, 0, 'dimma', 'lakrits', 10, 20, 1.1], ['jasmine', 'Jasmine', 29, 1, 'norrsken', 'chili', 18, 3, 1.3],
  ['bosse', 'Bosse', 47, 0, 'stjarndamm', 'kaffe', 6, 12, 1.35], ['linnea', 'Linnéa', 33, 1, 'dimma', 'mynta', 16, 24, 1.3], ['marko', 'Marko', 36, 0, 'svartbar', 'chili', 20, 4, 1.35], ['agneta', 'Agneta', 62, 1, 'norrsken', 'mynta', 9, 15, 1.45],
  ['danne', 'Danne', 27, 0, 'stjarndamm', 'lakrits', 21, 5, 1.4], ['yasmin', 'Yasmin', 31, 1, 'stjarndamm', 'mynta', 12, 22, 1.5], ['greger', 'Greger', 52, 0, 'svartbar', 'kaffe', 8, 18, 1.55], ['nadja', 'Nadja', 38, 1, 'svartbar', 'lakrits', 19, 2, 1.7],
].map(([id, name, age, sex, likes, taste, from, to, pays]) => ({ id, name, age, sex, likes, taste, from, to, pays }));
const within = (h, a, b) => (a < b ? h >= a && h < b : h >= a || h < b % 24);

/** En vuxen figur som står och väntar på en plats. */
export function npc(g, x, z, o = {}) {
  const p = g.makePerson({ kind: 'stand', alone: true, keep: true, polite: false, x, z, y: g.ground.height(x, z), ...o }); g.life.folk.push(p); return p;
}
/** Mötesplatser vid butiker och hållplatser, aldrig intill lekplatser, förskolor eller skolor. */
export function meetSpots(g) {
  const bad = [...(g.world.props.play || []).map(q => [q[0], -q[1]]), ...g.world.places.filter(p => /förskola|skola|lek/i.test(p[0])).map(p => [p[1], -p[2]])];
  return [...g.storefronts.map(s => [s.x + s.nx * 2.2, s.z + s.nz * 2.2, s.name]), ...g.world.props.bus.map(([x, y]) => [x + 2.5, -y + 2, 'en busshållplats'])]
    .filter(([x, z]) => !bad.some(b => Math.hypot(b[0] - x, b[1] - z) < 45) && !g.indoor(x, z));
}

export class Trade {
  constructor(g) { this.g = g; this.t = 0; this.next = 20; this.people = new Map(); }
  get S() { return this.g.city.S.trade ||= { trust: {}, orders: [], batches: [], mats: {} }; }
  get open() { return this.g.P.done.includes('forsta'); }
  get hour() { return this.g.day % 24; }
  /** Fler kunder hör av sig när de första är nöjda. */
  unlocked() { const sum = Object.values(this.S.trust).reduce((a, b) => a + b, 0); return CUSTOMERS.slice(0, Math.min(CUSTOMERS.length, 3 + (sum / 2 | 0))); }
  spot(far = 350) {
    this.spots ||= meetSpots(this.g); const g = this.g, near = this.spots.filter(([x, z]) => { const d = Math.hypot(x - g.pos.x, z - g.pos.z); return d > 40 && d < far; });
    return pick(near.length ? near : this.spots);
  }
  order() {
    const S = this.S; if (S.orders.length >= 3) return;
    const free = this.unlocked().filter(c => within(this.hour, c.from, c.to) && !S.orders.some(o => o.id === c.id)); if (!free.length) return;
    const c = pick(free), trust = S.trust[c.id] || 0, k = trust >= 3 && R() < .45 ? `${c.likes}_${c.taste}` : c.likes, n = 1 + (R() * Math.min(4, 1.5 + trust / 2) | 0), [x, z, place] = this.spot();
    const o = { id: c.id, k, n, price: Math.round(DRUGS[k].price * c.pays * (1.5 + R() * .4)) * n, x, z, place, due: this.g.day + 4 };
    S.orders.push(o); this.g.sound.ui('start'); this.g.ui.say(`${c.name} (sms)`, `${n} ${DRUGS[k].name}? Jag är vid ${place}. ${kr(o.price)}.`, 6);
  }
  /** Lämnar över. Rätt sort krävs; en blandning med kundens smak går också bra och ger mer. */
  deliver(o) {
    const g = this.g, P = g.P, c = CUSTOMERS.find(q => q.id === o.id), p = this.people.get(o.id);
    const own = [o.k, `${c.likes}_${c.taste}`].find(k => (P.drugs[k] || 0) >= o.n);
    if (!own) { if (p) g.ui.bubble(p, `Jag sa ${o.n} ${DRUGS[o.k].name}.`); return; }
    const bonus = own !== o.k ? 1.25 : 1; P.drugs[own] -= o.n; g.money(Math.round(o.price * bonus * this.worth(own))); this.S.trust[c.id] = (this.S.trust[c.id] || 0) + 1;
    if (p) { g.ui.bubble(p, pick(g.text.kund[bonus > 1 ? 'extra' : 'nöjd'])); p.wave = .4; g.sound.voice('prat', p, p.sex ? 1.5 : 1); g.police.crime('langning', p.x, p.z, p); }
    this.drop(o); g.save();
  }
  drop(o) { const S = this.S; S.orders = S.orders.filter(q => q !== o && q.id !== o.id); const p = this.people.get(o.id); if (p) { p.keep = false; p.alone = false; this.people.delete(o.id); this.leaving = [...(this.leaving || []), [p, this.g.time + 6]]; } }
  update(dt) {
    const g = this.g, S = this.S; this.t += dt;
    for (const l of this.leaving || []) if (g.time > l[1]) { const i = g.life.folk.indexOf(l[0]); if (i >= 0) g.life.folk.splice(i, 1); l[1] = Infinity; }
    if (!this.open) return;
    if ((this.next -= dt) < 0 && !g.story.cur && !g.police.stars) { this.next = 70 + R() * 80; this.order(); }
    for (const o of [...S.orders]) {
      const c = CUSTOMERS.find(q => q.id === o.id); if (g.day > o.due) { S.trust[c.id] = Math.max(0, (S.trust[c.id] || 0) - 1); g.ui.say(`${c.name} (sms)`, pick(g.text.kund.sur), 4); this.drop(o); continue; }
      let p = this.people.get(o.id); if (p && !g.life.folk.includes(p)) { this.people.delete(o.id); p = null; }
      if (!p && Math.hypot(o.x - g.pos.x, o.z - g.pos.z) < 130) this.people.set(o.id, npc(g, o.x, o.z, { sex: c.sex, customer: c.id, yaw: R() * 6 }));
    }
  }
  marks() { return this.open ? this.S.orders.map(o => { const c = CUSTOMERS.find(q => q.id === o.id); return [o.x, o.z, '#ff5fa8', 'P', `Lämna ${o.n} ${DRUGS[o.k].name} till ${c.name}`, { act: () => this.deliver(o) }]; }) : []; }

  // ---- telefonen
  phone() {
    const g = this.g, S = this.S, items = () => [...S.orders.flatMap(o => { const c = CUSTOMERS.find(q => q.id === o.id); return [{ label: `${c.name}: ${o.n} ${DRUGS[o.k].name}`, info: `Vid ${o.place}. ${Math.max(0, o.due - g.day).toFixed(1)} timmar kvar. Visar vägen.`, right: kr(o.price), act: () => { g.setGoal(o.x, o.z, c.name); g.toast(`Vägen till ${c.name} visas`); } }, { label: `Tacka nej till ${c.name}`, act: () => this.drop(o), keep: items }]; }), { label: 'Kunderna', info: `${this.unlocked().length} av ${CUSTOMERS.length} har ditt nummer`, act: () => this.book(), keep: true }, { label: 'Stäng' }];
    g.ui.swap('Beställningar', S.orders.length ? 'Lämna varorna innan tiden går ut.' : 'Inga beställningar just nu. De kommer som sms.', items());
  }
  book() {
    const g = this.g; g.ui.swap('Kunderna', 'Nöjda kunder beställer mer, vill prova blandningar och tipsar andra.', [...this.unlocked().map(c => ({ label: `${c.name}, ${c.age} år`, info: `Gillar ${DRUGS[c.likes].name}${(this.S.trust[c.id] || 0) >= 2 ? `, helst med ${ADDS[c.taste].name}` : ''}. Aktiv ${c.from}–${c.to % 24}.`, right: '♥'.repeat(Math.min(5, this.S.trust[c.id] || 0)), keep: true })), { label: 'Tillbaka', act: () => this.phone(), keep: true }]);
  }

  // ---- gömstället (nås i egna bostäder)
  get equip() { return this.S.equip ||= { lampor: 0, bord: 0, klimat: 0 }; }
  /** Vad en dos är värd jämfört med vanligt, efter kvaliteten på det du odlat. */
  worth(k) { const q = this.S.q?.[DRUGS[k].base || k]; return q === undefined ? 1 : .8 + q * .5; }
  stars(q) { return '★'.repeat(1 + Math.round(q * 4)); }
  hours(k) { return RECIPE[k].hours * (1 - this.equip.lampor * .2); }
  doses(k) { return RECIPE[k].n + this.equip.bord * 2; }
  start(k) { this.S.batches.push({ k, ready: this.g.day + this.hours(k), care: 0 }); }
  harvest(b) {
    const g = this.g, P = g.P, S = this.S, n = this.doses(b.k), had = P.drugs[b.k] || 0, q = clamp(.25 + this.equip.klimat * .2 + (b.care || 0) * .25 + R() * .15, 0, 1);
    S.q ||= {}; S.q[b.k] = ((S.q[b.k] ?? q) * had + q * n) / (had + n); P.drugs[b.k] = had + n; S.batches.splice(S.batches.indexOf(b), 1); return q;
  }
  /** Odlaren sköter satserna. */
  tend(skill) {
    for (const b of [...this.S.batches]) {
      if (!b.care) b.care = .5 + skill * .5;
      if (b.ready <= this.g.day) { const cost = RECIPE[b.k].cost; this.harvest(b); if (this.g.P.money >= cost) { this.g.P.money -= cost; this.start(b.k); this.S.batches.at(-1).care = .5 + skill * .5; } }
    }
  }
  get slots() { return 1 + Object.keys(this.g.P.owned).length + this.equip.bord; }
  lab() {
    const g = this.g, S = this.S, E = this.equip, items = () => [
      ...S.batches.flatMap(b => { const left = b.ready - g.day, name = DRUGS[b.k].name; return left > 0 ? [{ label: `${name} växer`, info: `${left.toFixed(1)} timmar kvar · ${b.care ? 'Omskött' : 'Sköt om för bättre kvalitet'}`, off: !!b.care, act: () => { b.care = 1; g.toast('Vattnat, beskuret och kollat'); }, keep: items }] : [{ label: `Skörda ${name}`, info: `${this.doses(b.k)} doser`, act: () => { const q = this.harvest(b); g.toast(`${name}: kvalitet ${this.stars(q)}`); }, keep: items }]; }),
      ...Object.entries(RECIPE).map(([k, r]) => ({ label: `Starta ${DRUGS[k].name}`, info: `${this.doses(k)} doser om ${this.hours(k).toFixed(1)} timmar${S.q?.[k] !== undefined ? ` · Senast ${this.stars(S.q[k])}` : ''}`, price: r.cost, off: S.batches.length >= this.slots, act: () => this.start(k), keep: items })),
      { label: 'Blanda', info: 'Gör nya sorter som ger mer betalt', act: () => this.mix(), keep: true },
      { label: 'Utrustning', info: `Lampor ${E.lampor}, bord ${E.bord}, klimat ${E.klimat} (av 3)`, act: () => this.gear(), keep: true },
      { label: 'Nätverket', info: 'Folk och områden', act: () => g.empire.menu(), keep: false }, { label: 'Stäng' }];
    g.ui.swap('Gömstället', `Plats för ${this.slots} satser samtidigt. Bostäder och bord ger fler platser.`, items());
  }
  gear() {
    const g = this.g, E = this.equip, items = () => [...[['lampor', 'Starkare lampor', 'Satserna blir klara snabbare', 4000], ['bord', 'Större odlingsbord', 'Fler doser och en plats till', 6000], ['klimat', 'Klimatanläggning', 'Högre kvalitet ger bättre betalt', 5000]].map(([k, label, info, p]) => ({ label: `${label} (nivå ${E[k]} av 3)`, info, price: p * (E[k] + 1), off: E[k] >= 3, act: () => { E[k]++; }, keep: items })), { label: 'Tillbaka', act: () => this.lab(), keep: true }];
    g.ui.swap('Utrustning', 'Bättre grejer, bättre affärer.', items());
  }
  mix() {
    const g = this.g, P = g.P, items = () => [...BASE.filter(k => P.drugs[k] > 0).flatMap(k => Object.entries(ADDS).map(([a, A]) => ({ label: `${DRUGS[k].name} + ${A.name}`, info: `Blir ${DRUGS[`${k}_${a}`].name}, värd ${kr(DRUGS[`${k}_${a}`].price)}. Du har ${P.drugs[k]} ${DRUGS[k].name}.`, price: A.price, off: !(P.drugs[k] > 0), act: () => { P.drugs[k]--; P.drugs[`${k}_${a}`] = (P.drugs[`${k}_${a}`] || 0) + 1; }, keep: items }))), { label: 'Tillbaka', act: () => this.lab(), keep: true }];
    g.ui.swap('Blanda', BASE.some(k => P.drugs[k] > 0) ? 'En dos och en tillsats ger en dos av den nya sorten.' : 'Du har inget att blanda. Skörda eller köp först.', items());
  }
}
