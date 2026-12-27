// Sällskapsbyrån: bokningar, personal som bestämmer själv, körningar, kunder som inte sköter sig och polisen.
// Alla är vuxna och arbetar frivilligt. Inget uttryckligt visas.
import { kr } from './ui.js';
import * as THREE from 'three';
import { npc, meetSpots } from './trade.js';

const R = Math.random, pick = a => a[R() * a.length | 0], C = c => new THREE.Color(c).toArray(), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const POOL = [['Cornelia', 31, 1, '#b0123f'], ['Dario', 28, 0, '#141418'], ['Felicia', 26, 1, '#6d1f9c'], ['Jonna', 35, 1, '#c8156a'], ['Milo', 24, 0, '#e8e6e0'], ['Noor', 29, 1, '#0f6f6a'], ['Vera', 42, 1, '#8b0d18'], ['Alex', 33, 0, '#2a1140'], ['Bianca', 27, 1, '#b51d6b'], ['Hugo', 37, 0, '#1b2233'], ['Lykke', 30, 1, '#4b0f2e'], ['Samir', 34, 0, '#f0ede6']];
const CLIENTS = ['Herr Lind', 'Direktör Ahl', 'En kapten på genomresa', 'Fru Berg', '"Nalle"', 'Ingenjör Sol', 'En känd programledare', 'Herr och fru Ek'];

export class Agency {
  constructor(g) { this.g = g; this.next = 30; this.npcs = []; }
  get B() { return this.g.city.S.agency || null; }
  get open() { return this.g.P.done.includes('nattklubben'); }
  get pos() { return this.at ||= this.g.city.snap([200, -60]); }
  marks() {
    const g = this.g, o = []; if (this.open) o.push([this.pos[0], this.pos[1], this.B ? '#ff7ad1' : '#8a938c', '€', 'Byrån Silhuett', { room: 'byran', act: () => this.menu() }]);
    const J = this.job; if (J?.to && J.stage === 'kör') o.push([J.to[0], J.to[1], '#ff7ad1', 'S', `Släpp av ${J.s.n}`, { car: true, act: () => this.arrive() }]);
    if (J?.stage === 'hämta') o.push([J.to[0], J.to[1], '#ff7ad1', 'S', `Hämta ${J.s.n}`, { car: true, act: () => this.collect() }]);
    return o;
  }
  outfit(s) { return { sex: s.sex, look: [s.skin, s.hair, s.sex, 4], top: C(s.color), legs: C('#121216') }; }
  get level() { return this.B?.level || 1; }
  get room() { return 2 + this.level * 2; }
  stars(s) { return '★'.repeat(1 + Math.min(4, (s.pop || 0) / 3 | 0)); }
  hire(i) { const [n, age, sex, color] = POOL[i]; return { n, age, sex, color, mood: 68, skin: R() ** 1.5, hair: R() * .88, busy: 0 }; }
  menu() {
    const g = this.g; if (g.police.stars) return g.toast('Inte med polisen efter dig');
    if (!this.B) return g.ui.menu('Byrån Silhuett', 'En diskret bokningsbyrå för vuxet sällskap. Ett riskabelt företag: polisen får aldrig få upp ögonen.', [{ label: 'Köp', price: 30000, act: () => { g.city.S.agency = { staff: [0, 2, 3].map(i => this.hire(i)), bookings: [], cash: 0, rep: 50, share: 55, guard: false, heat: 0 }; g.toast('Byrån är din'); g.save(); } }, { label: 'Inte nu' }]);
    const B = this.B, items = () => [
      { label: 'Töm kassan', price: Math.round(B.cash), sell: true, off: B.cash < 1, act: () => { B.cash = 0; }, keep: items },
      { label: 'Bokningar', info: `${B.bookings.length} väntar`, act: () => this.list(), keep: true },
      { label: 'Personalen', info: B.staff.map(s => s.n).join(', ') || 'Ingen', act: () => this.staff(), keep: true },
      { label: 'Större lokal', info: `Nivå ${this.level} av 3: plats för ${this.room} och fler bokningar`, price: 20000 * this.level, off: this.level >= 3, act: () => { B.level = this.level + 1; }, keep: items },
      { label: B.manager ? 'Sluta med föreståndaren' : 'Anställ föreståndare', info: 'Marianne, 52: kollar kunderna och bokar åt dig. 150 kr i timmen ur kassan', act: () => { B.manager = !B.manager; }, keep: items },
      { label: B.ads ? 'Sluta annonsera' : 'Diskreta annonser', info: 'Fler och bättre bokningar, men polisen märker mer. 80 kr i timmen', act: () => { B.ads = !B.ads; }, keep: items },
      { label: 'VIP-kväll', info: 'Alla som trivs kan tacka ja. Stora pengar, stor uppmärksamhet.', price: 5000, off: B.vip > g.day || !B.staff.some(s => s.mood > 55), act: () => this.vip(), keep: items },
      { label: B.guard ? 'Sluta med livvakt' : 'Anlita livvakt', info: '100 kr i timmen, skyddar mot otrevliga kunder', act: () => { B.guard = !B.guard; }, keep: items }, { label: 'Stäng' }];
    g.ui.menu('Byrån Silhuett', `Rykte ${B.rep | 0} av 100 · Kassa ${kr(B.cash)} · Polisens intresse ${B.heat | 0} av 100`, items());
  }
  staff() {
    const g = this.g, B = this.B, items = () => [...B.staff.map(s => ({ label: `${s.n}, ${s.age} år`, right: this.stars(s), info: s.mood > 75 ? 'Trivs' : s.mood > 45 ? 'Nöjd nog' : s.mood > 25 ? 'Vill ha bättre villkor' : 'På väg att sluta', act: () => g.ui.say(s.n, pick(g.text.personal[s.mood > 60 ? 'bra' : s.mood > 30 ? 'okej' : 'dåligt'])), keep: items })),
      ...[50, 65, 80].map(n => ({ label: `Personalen behåller ${n} %`, right: B.share === n ? 'Nu' : '', act: () => { B.share = n; }, keep: items })),
      { label: 'Betald ledighet och läkarbesök', price: 800, off: !B.staff.length, act: () => { for (const s of B.staff) s.mood = Math.min(100, s.mood + 25); }, keep: items },
      { label: 'Ta in någon ny', price: 500, off: B.staff.length >= this.room, act: () => { const i = POOL.findIndex(([n]) => !B.staff.some(s => s.n === n)); if (B.rep > 25 && i >= 0) B.staff.push(this.hire(i)); else g.toast('Ingen vill börja med det ryktet'); }, keep: items },
      { label: 'Tillbaka', act: () => this.menu(), keep: true }];
    g.ui.swap('Personalen', 'Alla är vuxna, jobbar frivilligt och får alltid säga nej.', items());
  }
  list() {
    const g = this.g, B = this.B; g.ui.swap('Bokningar', B.bookings.length ? 'Välj en bokning.' : 'Inga bokningar just nu. Telefonen ringer.', [...B.bookings.map(b => ({ label: `${b.who}, ${b.place}`, info: b.checked ? (b.risk > .5 ? 'Verkar otrevlig' : 'Verkar skötsam') : 'Okänd kund', right: kr(b.pay), act: () => this.pickStaff(b), keep: true })), { label: 'Tillbaka', act: () => this.menu(), keep: true }]);
  }
  pickStaff(b) {
    const g = this.g, B = this.B, items = () => [
      { label: 'Kolla upp kunden', price: 200, off: b.checked, act: () => { b.checked = true; }, keep: items },
      ...B.staff.filter(s => s.busy <= g.day).flatMap(s => [{ label: `${s.n} åker taxi`, info: 'Du får 80 % och slipper köra', act: () => this.send(b, s, false) }, { label: `Du kör ${s.n}`, info: 'Full betalning och mer. Du har uppsikt.', off: !!this.job, act: () => this.send(b, s, true) }]),
      { label: 'Tacka nej', act: () => { B.bookings.splice(B.bookings.indexOf(b), 1); this.list(); }, keep: true }, { label: 'Tillbaka', act: () => this.list(), keep: true }];
    g.ui.swap(b.who, `${b.place} · ${kr(b.pay)}`, items());
  }
  send(b, s, drive) {
    const g = this.g, B = this.B;
    // personalen avgör själv
    if (s.mood < 30 || b.checked && b.risk > .5 && R() < (B.guard ? .35 : .8)) { g.ui.say(s.n, pick(g.text.nej), 4); s.mood = Math.min(100, s.mood + 2); return; }
    B.bookings.splice(B.bookings.indexOf(b), 1); s.busy = g.day + 3;
    if (!drive) return this.finish(b, s, .8, false);
    const [x, z] = this.pos, q = g.freeSpot(x + 1.5, z + 1.5, g.ground.height(x, z) + .3, .4); this.job = { b, s, stage: 'hämta', to: [q.x, q.z], p: npc(g, q.x, q.z, { ...this.outfit(s), escort: true }) };
    g.setGoal(q.x, q.z, s.n); g.ui.say(s.n, 'Jag väntar utanför. Skaffa en bil så åker vi.', 4);
  }
  gone(p) { const i = this.g.life.folk.indexOf(p); if (i >= 0) this.g.life.folk.splice(i, 1); }
  collect() {
    const g = this.g, J = this.job; if (!g.car) return g.toast('Kom med en bil'); this.gone(J.p); J.stage = 'kör'; J.to = [J.b.x, J.b.z]; g.sound.door(g.car); g.setGoal(J.b.x, J.b.z, J.b.place); g.ui.say(J.s.n, `Vi ska till ${J.b.place}.`, 3);
  }
  arrive() {
    const g = this.g, J = this.job; if (g.car) g.sound.door(g.car); J.stage = 'väntar'; J.until = g.time + 25; g.setGoal(null); g.ui.say(J.s.n, 'Vänta här. Jag är snart tillbaka.', 4);
    if (J.b.risk > .5 && !this.B.guard) { J.trouble = g.time + 9; }
  }
  finish(b, s, part, drove, quiet) {
    const g = this.g, B = this.B, bad = R() < b.risk * (B.guard ? .1 : drove ? .2 : .45);
    if (bad) { s.mood -= 28; B.rep = Math.max(0, B.rep - 6); if (!quiet) g.ui.say(s.n, 'Kunden var vidrig. Jag vill inte ha det så här.', 5); }
    else { s.mood = clamp(s.mood + (B.share - 62) * .25 + 2, 0, 100); B.rep = Math.min(100, B.rep + 4); }
    if (!bad) s.pop = (s.pop || 0) + 1;
    B.cash += Math.round(b.pay * part * (1 - B.share / 100) * (1 + Math.min(12, s.pop || 0) * .05)); B.heat = clamp(B.heat + 5 + (B.rep > 75 ? 2 : 0), 0, 100);
    if (drove && !quiet) g.toast(`${kr(b.pay * part * (1 - B.share / 100))} till byråns kassa`);
  }
  vip() {
    const g = this.g, B = this.B, yes = B.staff.filter(s => s.mood > 55 && s.busy <= g.day); if (!yes.length) return g.toast('Ingen vill ställa upp just nu');
    B.vip = g.day + 48; let sum = 0; for (const s of yes) { const got = Math.round((2500 + B.rep * 30) * (1 + Math.min(12, s.pop || 0) * .05)); sum += got * (1 - B.share / 100); s.busy = g.day + 6; s.mood = clamp(s.mood + (B.share - 62) * .3, 0, 100); s.pop = (s.pop || 0) + 1; }
    B.cash += Math.round(sum); B.heat = clamp(B.heat + 22, 0, 100); B.rep = Math.min(100, B.rep + 6); g.toast(`VIP-kvällen gav ${kr(sum)} till kassan`);
  }
  /** Föreståndaren sköter bokningarna. Personalen får fortfarande säga nej. */
  manage() {
    const g = this.g, B = this.B;
    for (const b of [...B.bookings]) {
      if (!b.checked) { b.checked = true; B.cash = Math.max(0, B.cash - 200); }
      if (b.risk > .5) { B.bookings.splice(B.bookings.indexOf(b), 1); continue; }
      const s = B.staff.filter(q => q.busy <= g.day && q.mood >= 30).sort((a, c) => c.mood - a.mood)[0]; if (!s) continue;
      B.bookings.splice(B.bookings.indexOf(b), 1); s.busy = g.day + 3; this.finish(b, s, .9, true, true);
    }
  }
  update(dt) {
    const g = this.g, B = this.B; if (!B) return;
    if ((this.next -= dt) < 0) {
      this.next = (60 + R() * 70) / (1 + (this.level - 1) * .4 + (B.ads ? .5 : 0)); const h = g.day % 24;
      if ((h > 16 || h < 4) && B.bookings.length < 2 + this.level && B.staff.length) { this.spots ||= meetSpots(g); const [x, z, place] = pick(this.spots); B.bookings.push({ who: pick(CLIENTS), x, z, place, pay: 1800 + (R() * 30 | 0) * 100 + B.rep * 15 + (B.ads ? 600 : 0) + (this.level - 1) * 900, risk: R(), checked: false, until: g.day + 5 }); g.sound.ui('start'); g.ui.say('Telefonen', `Byrån har en bokning vid ${place}.`, 4); }
    }
    B.bookings = B.bookings.filter(b => b.until > g.day);
    if (B.manager && B.bookings.length) this.manage();
    const J = this.job; if (!J) return;
    if (J.trouble && g.time > J.trouble) { J.trouble = 0; const [x, z] = J.to, q = g.freeSpot(x + 2, z + 2, g.ground.height(x, z) + .3, .4); J.man = g.fight.spawn(q.x, q.z, { team: 'tjuv', weapon: 'fist', hp: 55, foe: 'player' }); g.ui.say(J.s.n, 'Hjälp mig! Han släpper inte ut mig!', 4); }
    if (J.stage === 'väntar' && J.man && J.man.hp <= 0) J.man = null;
    if (J.stage === 'väntar' && g.time > J.until && !J.man) {
      const [x, z] = J.to, near = Math.hypot(g.pos.x - x, g.pos.z - z) < 30; this.finish(J.b, J.s, near ? 1.25 : .9, true); if (!near) { J.s.mood -= 10; g.ui.say(J.s.n, 'Du bara stack. Tack för det.', 4); } else { g.ui.say(J.s.n, 'Klart. Tack för att du väntade.', 4); J.s.mood += 6; } this.job = null;
    }
  }
  work(h) {
    const g = this.g, B = this.B; if (!B) return; B.heat = Math.max(0, B.heat - h * 2); if (B.guard) B.cash = Math.max(0, B.cash - 100 * h); if (B.manager) B.cash = Math.max(0, B.cash - 150 * h); if (B.ads) { B.cash = Math.max(0, B.cash - 80 * h); B.heat = Math.min(100, B.heat + h * 1.5); }
    for (const s of [...B.staff]) if (s.mood < 12 && R() < h * .25) { B.staff.splice(B.staff.indexOf(s), 1); B.rep = Math.max(0, B.rep - 12); if (R() < .4) { B.heat += 30; g.ui.say(s.n, 'Jag har berättat för polisen hur du behandlar folk.', 5); } else g.ui.say(s.n, 'Jag slutar.', 4); }
    if (B.heat > 80 && R() < h * .15) { const l = Math.round(B.cash * .8); B.cash -= l; B.heat = 30; B.rep = Math.max(0, B.rep - 15); g.ui.say('Telefonen', `Razzia mot byrån. ${kr(l)} beslagtogs.`, 6); g.police.add(2, g.pos.x, g.pos.z); }
  }
}
