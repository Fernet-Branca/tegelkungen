// Staden: distrikt, gäng, butiker, bostäder, varor, verksamheter, händelser, väder och dygn.
import { WEAPONS } from './fight.js';
import { SPEC, body } from './drive.js';
import { kr } from './ui.js';
import * as THREE from 'three';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), pick = a => a[R() * a.length | 0], C = c => new THREE.Color(c);

// Riktiga stadsdelar, påhittade gäng.
export const DISTRICTS = {
  gard: { name: 'Skarpnäcks gård', gang: 'Vingarna', color: '#2f5e9e', weapon: 'pistol', police: 1.2, at: [60, -190], need: null },
  bagis: { name: 'Bagarmossen', gang: 'Bagarligan', color: '#c98a2b', weapon: 'bat', police: 1, at: [60, -1180], need: 'skulden' },
  pungpinan: { name: 'Skarpnäcksfältet och Pungpinan', gang: 'Fältfolket', color: '#3f7a46', weapon: 'pistol', police: .6, at: [-760, -560], need: 'provleveransen' },
  skondal: { name: 'Sköndal', gang: 'Skuggrådet', color: '#5b3a78', weapon: 'smg', police: .8, at: [-760, 900], need: 'gathorn' },
  flaten: { name: 'Listudden och Flaten', gang: 'Kolonisterna', color: '#9a3b34', weapon: 'shotgun', police: .4, at: [430, 700], need: 'hamnen' },
};
export const districtAt = (x, z) => (z < -760 ? 'bagis' : x < -470 && z < 330 ? 'pungpinan' : z > 520 && x > 120 ? 'flaten' : z > 380 ? 'skondal' : 'gard');

// Påhittade droger. risk: hur hårt polisen ser på det. Effekten går över i baksmälla.
export const DRUGS = {
  norrsken: { name: 'Norrsken', price: 90, risk: 1, sec: 60, info: 'Starka färger, stadig hand. Efteråt svajar allt.', boost: { steady: .5, color: .55 } },
  dimma: { name: 'Dimma', price: 60, risk: .7, sec: 75, info: 'Tål mer smärta. Suddigt och trögt i svängarna.', boost: { tough: .55, blur: 1, wobble: .5 } },
  stjarndamm: { name: 'Stjärndamm', price: 140, risk: 1.5, sec: 50, info: 'Springer fortare. Hjärtat rusar.', boost: { speed: 1.35, fov: 3, color: .2 } },
  svartbar: { name: 'Svartbär', price: 230, risk: 2.2, sec: 55, info: 'Slår dubbelt så hårt. Världen vrider sig.', boost: { power: 2, wobble: 1, fov: 7, color: -.5 } },
};

const SHOPS = [
  { id: 'pizza1', kind: 'mat', name: 'Pizzeria Piloten', place: 'Pizzeria Piloten' }, { id: 'pizza2', kind: 'mat', name: 'Pizzeria Skarpnäck', place: 'Pizzeria Skarpnäck' }, { id: 'grill', kind: 'mat', name: 'Bagarmossens Grill', place: 'Bagarmossens Grill' }, { id: 'mat3', kind: 'mat', name: 'Restaurang Sköndal', place: 'Restaurang Sköndal' }, { id: 'kiosk', kind: 'mat', name: 'Kolonikiosken Listudden', place: 'Kolonikiosken Listudden' },
  { id: 'vapen', kind: 'vapen', name: 'Rolles källare', at: [-352, -30] }, { id: 'vapen2', kind: 'vapen', name: 'Boden vid Flatenvägen', at: [560, 640] },
  { id: 'verkstad', kind: 'verkstad', name: 'Verkstan Svarta skruven', at: [-190, 100] }, { id: 'verkstad2', kind: 'verkstad', name: 'Verkstan i Bagarmossen', at: [180, -1120] },
  { id: 'bilar', kind: 'bilar', name: 'Lelles bilar', at: [-90, 200] }, { id: 'klader', kind: 'klader', name: 'Second hand på allén', at: [-60, -110] },
];
const HOMES = [
  { id: 'lya', name: 'Ettan på Pilotgatan', price: 0, at: [-20, -40] }, { id: 'radhus', name: 'Radhuset i Bagarmossen', price: 18000, at: [220, -1010] }, { id: 'stuga', name: 'Kolonistugan i Listudden', price: 9000, at: [440, 720] }, { id: 'villa', name: 'Villan i Sköndal', price: 45000, at: [-900, 1050] },
];
const BIZ = {
  klubb: { name: 'Klubb Propellern', price: 25000, need: 'nattklubben', at: [120, 40], info: 'Nattklubb med dans, bar och sällskap på övervåningen.' },
  labb: { name: 'Labbet', price: 20000, need: 'labbet', at: [-420, 60], info: 'Tillverkar varor att sälja eller lagra.' },
  lager: { name: 'Lagret vid Tyresövägen', price: 15000, need: 'hamnen', at: [330, 380], info: 'Smugglar varor i stora partier.' },
};
const STAFF = ['Mira', 'Sasha', 'Leon', 'Tove', 'Rakel', 'Amir', 'Vanja', 'Nico'];
const PAINTS = [['Kolsvart', '#111214'], ['Kritvit', '#eceeed'], ['Silver', '#a9adb1'], ['Vinröd', '#7a1f1c'], ['Eldröd', '#d0201a'], ['Orange', '#d9661a'], ['Solgul', '#e8c01a'], ['Racinggrön', '#1f4a34'], ['Lime', '#7ab82a'], ['Marinblå', '#23364f'], ['Ljusblå', '#3f8fd0'], ['Lila', '#5b3a78'], ['Rosa', '#d0508a'], ['Guld', '#a8893a']];
const COLORS = ['#1c1f22', '#eceeed', '#7a1f1c', '#23364f', '#2f4a40', '#c98a2b', '#5b3a78', '#8d9296'];

export class City {
  constructor(g) {
    this.g = g; const L = g.life, W = g.world, snap = ([x, z], tag) => { const s = L.roadless(x, z); if (!s) return [x, z]; const q = L.on(s[2], s[3]), f = g.freeSpot(q[0] - q[4] * 1.1, q[2] + q[3] * 1.1, g.ground.height(q[0], q[2]) + .3, .5); return [f.x, f.z, tag]; }, pl = n => { const p = W.places.find(q => q[0] === n) || W.finds.find(q => q[0] === n); return p ? [p[1], -p[2]] : [0, 0]; };
    this.snap = snap; this.pl = pl; this.spots = { vård: snap(pl('Vårdcentralen')), polis: snap([-130, -60]) };
    this.shops = SHOPS.map(s => ({ ...s, pos: snap(s.at || pl(s.place)) })); this.homes = HOMES.map(h => ({ ...h, pos: snap(h.at) }));
    this.biz = Object.entries(BIZ).map(([id, b]) => ({ id, ...b, pos: snap(b.at) }));
    this.dealers = Object.entries(DISTRICTS).map(([id, d]) => ({ id, d, pos: snap([d.at[0] + 35, d.at[1] + 20]) }));
    this.gangs = Object.fromEntries(Object.entries(DISTRICTS).map(([id, d]) => [id, { id, ...d, pos: snap(d.at), men: [], next: 0 }]));
    this.read({}); this.trip = null; this.event = null; this.eventT = 60; this.weather = { rain: 0, want: 0, t: 260 }; this.marks = this.markers(); this.tick = 0; this.where = 'gard'; this.newPrices();
  }
  // ---- sparat läge
  read(s = {}) { this.S = { power: { gard: 60, bagis: 60, pungpinan: 60, skondal: 80, flaten: 70 }, mine: {}, biz: {}, look: null, ...s }; if (this.S.hair && this.g.me) this.g.me.look = this.S.hair; if (this.S.look) this.g.me && Object.assign(this.g.me, { top: this.S.look[0], legs: this.S.look[1] }); this.g.P.owned.lya = true; for (const k in this.gangs) this.gangs[k].men = []; }
  dump() { return this.S; }
  open(id) { const n = DISTRICTS[id].need; return !n || this.g.P.done.includes(n); }
  newPrices() { this.price = Object.fromEntries(Object.keys(DISTRICTS).map(d => [d, Object.fromEntries(Object.entries(DRUGS).map(([k, v]) => [k, Math.round(v.price * (.6 + R() * .95))]))])); }
  seize() { this.g.P.drugs = {}; }
  drugs() { return Object.values(this.g.P.drugs).reduce((a, b) => a + b, 0); }

  // ---- ljusstolpar där det finns något att göra
  markers() {
    const g = this.g, geo = new THREE.CylinderGeometry(.62, .62, 1.3, 20, 1, true).translate(0, .65, 0), m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; varying vec3 c; void main() { h = position.y / 1.3; c = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; varying vec3 c; void main() { float a = pow(1. - h, 2.2); gl_FragColor = vec4(c * a * .8, a * .5); }' }), 24);
    m.setColorAt(0, C('#fff')); m.count = 0; m.frustumCulled = false; m.renderOrder = 8; g.group.add(m); return m;
  }
  /** Allt som finns att gå till: [x, z, färg, bokstav, namn, sak]. */
  /** Dörren till ett rum, ute på gatan. */
  door(id) { const m = this.list(true).find(o => this.g.rooms.of(o[5]) === id); return m ? [m[0], m[1]] : [this.g.pos.x, this.g.pos.z]; }
  list(outdoors) {
    const g = this.g, P = g.P, o = []; for (const s of this.shops) o.push([...s.pos.slice(0, 2), { mat: '#6fd08c', vapen: '#e0554d', verkstad: '#7fb2ff', bilar: '#7fb2ff', klader: '#d7a6ff' }[s.kind], { mat: 'M', vapen: 'V', verkstad: 'S', bilar: 'B', klader: 'K' }[s.kind], s.name, { shop: s }]);
    for (const h of this.homes) o.push([...h.pos.slice(0, 2), P.owned[h.id] ? '#5fd07a' : '#8a938c', 'H', h.name, { home: h }]);
    for (const b of this.biz) if (P.done.includes(b.need) || g.story.cur?.points?.some(p => p[0] === b.id)) o.push([...b.pos.slice(0, 2), this.S.biz[b.id] ? '#ffd34d' : '#8a938c', '€', b.name, { biz: b }]);
    if (P.done.includes('provleveransen')) for (const d of this.dealers) if (this.open(d.id)) o.push([...d.pos.slice(0, 2), '#c86bff', 'L', `Langaren i ${d.d.name}`, { dealer: d }]);
    if (g.fire) o.push([...g.fire.at, '#ff7a3d', '⛽', 'Bensinstationen St1', {}]);
    for (const f of g.fire?.fires.slice(0, 1) || []) o.push([f.x, f.z, '#ff3d1f', '🔥', 'Det brinner', {}]);
    if (g.rooms.cur && !outdoors) return g.rooms.marks();
    o.push(...g.social?.marks() || [], ...g.jobs?.marks() || []);
    const offers = g.story.offers().map(id => g.story.side[id].room);
    for (const [id, sym, name, at] of [['gym', 'G', 'Gymmet Järnverket', [-95, -95]], ['salong', 'F', 'Salong Saxen', [45, -55]], ['bank', 'Ö', 'Skarpnäcksbanken', [-35, -215]], ['livs', 'I', 'Skarpnäcks Livs', [70, -150]], ['bibliotek', 'Å', 'Biblioteket', [-60, -30]], ['pantbank', 'P', 'Pantbanken Kronan', [100, -20]], ['vard', '+', 'Vårdcentralen', null], ['polis', 'Ä', 'Polisstationen', null]]) o.push([...(at ? this.snap(at) : this.spots[id === 'vard' ? 'vård' : 'polis']).slice(0, 2), '#6fd0d0', sym, name, { room: id }]);
    o.push(...g.trade.marks(), ...g.agency.marks(), ...g.night.marks(), ...g.empire.marks(), ...g.bonds.marks(), ...g.final.marks());
    for (const m of o.slice()) if (offers.includes(g.rooms.of(m[5]))) o.push([m[0], m[1], '#5fe0ff', '!', m[4], m[5], 1.4]);
    // hus som rasat går varken att använda eller gå in i
    return o.map(m => (m[5].room || m[5].shop || m[5].home || m[5].biz || m[5].act) && !m[5].car && g.destruct.ruinedAt(m[0], m[1]) ? [m[0], m[1], '#ff5040', '✖', `Raserat: ${m[4]}`, { act: () => g.toast('Huset har rasat. Hantverkarna lagar det.') }] : m);
  }
  near() { const g = this.g; let b = null, m = 1e9; for (const o of this.cache || []) { const d = Math.hypot(o[0] - g.pos.x, o[1] - g.pos.z); if (d < m && d < (g.car ? o[5].car ? 9 : 5 : 2.1)) { m = d; b = o; } } return b; }
  hint() { const o = this.near(); if (!o || this.g.story.cur?.lock) return ''; const t = o[5]; if (this.g.car && !(t.shop?.kind === 'verkstad' || t.home || t.car)) return ''; if (!this.g.car && this.g.rooms.of(t)) return `Gå in: ${o[4]}`; return t.home ? (this.g.P.owned[t.home.id] ? `Gå in: ${o[4]}` : `Köp ${o[4]}`) : o[4]; }
  use() {
    const o = this.near(); if (!o || !this.hint()) return false; const t = o[5]; if (this.g.police.stars > 0 && !t.car && !t.inside && !this.g.rooms.of(t)) { this.g.toast('Inte med polisen efter dig'); return true; }
    const room = !this.g.car && this.g.rooms.of(t); if (room) this.g.rooms.enter(room, o); else if (t.act) { t.act(); this.cache = this.list(); } else if (t.car) return false; else if (t.shop) this[t.shop.kind](t.shop); else if (t.home) this.home(t.home); else if (t.biz) this.business(t.biz); else if (t.dealer) this.dealer(t.dealer); return true;
  }

  // ---- butiker
  mat(s) { const P = this.g.P, eat = (n, hp, price) => ({ label: n, info: `+${hp} hälsa`, price, off: P.hp >= P.maxHp, act: () => { P.hp = Math.min(P.maxHp, P.hp + hp); }, keep: () => items() }), items = () => [eat('Kaffe och bulle', 20, 35), eat('Korv med bröd', 35, 45), eat('Dagens rätt', 100, 120), { label: 'Prata med kassan', act: () => this.g.ui.say(s.name, pick(this.g.text.kassa)) }]; this.g.ui.menu(s.name, 'Du blir hungrig av att vara efterlyst.', items()); }
  vapen(s) {
    const g = this.g, P = g.P, items = () => [...Object.entries(WEAPONS).filter(([k, w]) => w.price).flatMap(([k, w]) => P.guns[k] ? (w.mag ? [{ label: `Ammunition, ${w.name.toLowerCase()}`, info: `${w.mag * 2} skott`, price: w.ammo * 2, act: () => g.fight.give(k, w.mag * 2), keep: items }] : []) : [{ label: w.name, info: w.mag ? `Skada ${w.dmg}${w.pellets ? ' × ' + w.pellets : ''}, magasin ${w.mag}` : `Skada ${w.dmg}`, price: w.price, act: () => { g.fight.give(k, w.mag ? w.mag * 2 : 0); g.fight.select(k); }, keep: items }]), { label: 'Skyddsväst', info: 'Tar det mesta av smällen', price: 800, off: P.armor >= 100, act: () => { P.armor = 100; }, keep: items }];
    const bomb = () => [{ label: 'Sprängladdning', info: `Kastas med X · du har ${P.bombs ?? 5}`, price: 600, act: () => { P.bombs = (P.bombs ?? 5) + 1; }, keep: () => [...items(), ...bomb()] }];
    g.ui.menu(s.name, 'Rolle frågar aldrig vad det ska användas till.', [...items(), ...bomb()]);
  }
  verkstad(s) {
    const g = this.g, c = g.car; if (!c) { g.toast('Kom tillbaka med en bil'); return; }
    const M = (c.mods ||= {}); if (c.mine) c.mine.mods = M;
    const buy = (label, info, price, key) => ({ label, info: M[key] ? 'Redan monterat' : info, price, off: !!M[key], act: () => { M[key] = true; }, keep: items });
    const paint = () => [...PAINTS.map(([n, hex]) => ({ label: n, price: 400, act: () => { c.color = C(hex); if (c.mine) c.mine.color = hex; g.police.unseen += 20; }, keep: paint })), { label: 'Tillbaka', act: () => {}, keep: items }];
    const plain = SPEC[c.k].two || [3, 4, 9, 11, 15].includes(c.k);
    const items = () => { const lvl = M.motor || 0; return [{ label: 'Laga bilen', price: 250, off: c.hp >= SPEC[c.k].hp, act: () => { c.hp = SPEC[c.k].hp; }, keep: items },
      { label: 'Lacka om', info: 'Välj färg. Polisen tappar bort dig lättare', act: () => {}, keep: paint },
      { label: lvl >= 3 ? 'Motorn är fulltrimmad' : `Trimma motorn, steg ${lvl + 1}`, info: '+13 % kraft per steg', price: [2500, 5000, 9000, 0][lvl], off: lvl >= 3, act: () => { M.motor = lvl + 1; }, keep: items },
      buy('Turbo', 'Drar mycket hårdare i hög fart', 8000, 'turbo'), buy('Sportbromsar', 'Kortare bromssträcka', 2000, 'brakes'), buy('Racingdäck', 'Bättre grepp i kurvorna', 2500, 'tyres'), buy('Pansar', 'Tål mer än dubbelt så mycket', 12000, 'armor'),
      ...(plain ? [] : [buy('Spoiler', 'Ser snabbare ut', 1500, 'spoiler'), buy('Racingränder', 'Två vita ränder', 900, 'stripes'), buy('Frontbåge', 'Krom fram', 1800, 'bar'), buy('Neonljus', 'Blått sken under bilen', 2500, 'neon')]),
      { label: 'Sälj bilen', info: 'Inga frågor', price: Math.round(SPEC[c.k].price * .12 * c.hp / SPEC[c.k].hp), sell: true, off: !!c.mission || !SPEC[c.k].price, act: () => { g.leave(true); g.life.idle.splice(g.life.idle.indexOf(c), 1); g.P.garage = g.P.garage.filter(q => q !== c.mine); } }]; };
    g.ui.menu(s.name, `${SPEC[c.k].name}, ${Math.max(0, c.hp / SPEC[c.k].hp * 100) | 0} % skick`, items());
  }
  bilar(s) { const g = this.g; g.ui.menu(s.name, 'Bilen står utanför när du betalat, och finns sedan i garaget hemma.', [19, 13, 12, 8, 1, 0, 16, 21, 2, 3, 10, 18, 17, 14, 9, 20, 6].map(k => ({ label: SPEC[k].name, info: `Toppfart ${SPEC[k].top * 3.2 | 0} km/h`, price: SPEC[k].price, act: () => { const v = { k, color: pick(COLORS) }; g.P.garage.push(v); this.park(v, s.pos); } }))); }
  klader(s) { const g = this.g, L = [['Svart jacka och jeans', '#17191c', '#1f2a3d'], ['Grå kostym', '#4b4e54', '#3a3c42'], ['Röd träningsoverall', '#8e1f1c', '#7a1a18'], ['Beige rock', '#a08e6c', '#2a2724'], ['Grön arbetsjacka', '#3f5a40', '#3a3632']]; g.ui.menu(s.name, 'Nya kläder gör dig svårare att känna igen.', L.map(([n, a, b]) => ({ label: n, price: 200, act: () => { g.me.top = C(a).toArray(); g.me.legs = C(b).toArray(); this.S.look = [g.me.top, g.me.legs]; if (g.police.hiding) g.police.clear(); }, keep: true }))); }
  /** Ställer fram en egen bil vid en plats. */
  park(v, [x, z]) {
    const g = this.g, L = g.life; let b = null, m = 1e9; for (const s of L.roads.spots) { const d = Math.hypot(s[0] - x, s[1] - z); if (d < m && d > 4 && s[2].k !== 'motorway' && !L.near(s[0], s[1], 5, []).length) { m = d; b = s; } } const q = L.on(b[2], b[3], b[2].w / 2 - .4);
    for (const c of [...L.idle]) if (c.mine === v) L.idle.splice(L.idle.indexOf(c), 1); const c = body({ k: v.k, x: q[0], y: q[1], z: q[2], yaw: Math.atan2(-q[4], q[3]), color: C(v.color), v: 0, mine: v, keep: true, tuned: v.tuned, mods: (v.mods ||= {}) }); L.idle.push(c); return c;
  }
  home(h) {
    const g = this.g, P = g.P; if (!P.owned[h.id]) { g.ui.menu(h.name, 'En egen plats att sova, spara och gömma varor.', [{ label: 'Köp', price: h.price, act: () => { P.owned[h.id] = true; g.toast(`${h.name} är din`); g.save(); } }, { label: 'Gå därifrån' }]); return; }
    g.ui.menu(h.name, `Dag ${Math.floor(g.day / 24) + 1}, klockan ${g.clockText()}`, this.homeItems(h));
  }
  sleep() { const g = this.g, P = g.P; g.ui.fade('Åtta timmar senare', () => { g.day += 8; P.hp = P.maxHp; this.sober(); P.addict = Math.max(0, P.addict - .2); this.setClock(true); this.newPrices(); this.work(8); g.save(true); }); }
  homeItems(h) {
    const g = this.g, P = g.P;
    P.stash ||= {}; const all = o => Object.entries(o).filter(([, n]) => n > 0), move = (a, b) => { for (const [k, n] of all(a)) { b[k] = (b[k] || 0) + n; a[k] = 0; } };
    const items = () => [{ label: 'Gömstället', info: 'Odla, blanda och uppgradera', off: !g.trade.open, act: () => g.trade.lab(), keep: true }, { label: 'Sov åtta timmar', info: 'Läker, nyktrar till och sparar', act: () => this.sleep() }, { label: 'Spara', act: () => g.save(true) }, { label: 'Lägg undan varor', off: !this.drugs(), info: all(P.drugs).map(([k, n]) => `${n} ${DRUGS[k].name}`).join(', '), act: () => move(P.drugs, P.stash), keep: items }, { label: 'Hämta varor', off: !all(P.stash).length, info: all(P.stash).map(([k, n]) => `${n} ${DRUGS[k].name}`).join(', '), act: () => move(P.stash, P.drugs), keep: items }, ...(g.car && !g.car.mine && !g.car.mission && g.car.k !== 5 ? [{ label: 'Ställ bilen i garaget', act: () => { const v = { k: g.car.k, color: '#' + g.car.color.getHexString() }; v.mods = g.car.mods ||= {}; P.garage.push(v); g.car.mine = v; g.toast('Bilen finns i garaget'); } }] : []), ...P.garage.map(v => ({ label: `Kör fram: ${SPEC[v.k].name}`, act: () => { this.park(v, h.pos); g.toast('Bilen står på gatan'); } }))];
    return items();
  }

  // ---- varor
  dealer(d) {
    const g = this.g, P = g.P, pr = this.price[d.id], boss = this.S.mine[d.id] ? 1.15 : 1, items = () => Object.entries(DRUGS).flatMap(([k, v]) => [...(v.base ? [] : [{ label: `Köp ${v.name}`, info: `${v.info} Du har ${P.drugs[k] || 0}.`, price: Math.round(pr[k] * 1.08), off: this.drugs() >= 60, act: () => { P.drugs[k] = (P.drugs[k] || 0) + 1; }, keep: items }]), ...(P.drugs[k] > 0 ? [{ label: `Sälj ${v.name}`, info: P.drugs[k] >= 5 ? 'Fem åt gången' : 'En åt gången', right: '', price: Math.round(pr[k] * boss * .92 * (P.drugs[k] >= 5 ? 5 : 1)), sell: true, act: () => { P.drugs[k] -= P.drugs[k] >= 5 ? 5 : 1; this.sold(d.id, v); }, keep: items }] : [])]);
    g.ui.menu(`Langaren i ${d.d.name}`, 'Priserna skiljer sig mellan stadsdelarna och ändras varje dag. Högst 60 på fickan.', items());
  }
  sold(id, v) { const g = this.g; this.price[id][Object.keys(DRUGS).find(k => DRUGS[k] === v)] *= .985; if (R() < .035 * v.risk * DISTRICTS[id].police) { g.toast('Någon har tjallat!'); g.police.add(1 + v.risk * .3, g.pos.x, g.pos.z); } else if (R() < .02) this.robbed(id); }
  robbed(id) { const g = this.g, G = this.gangs[id]; g.ui.say(G.gang, 'Fickorna, tack. Det här är vårt hörn.'); for (let i = 0; i < 2; i++) this.man(G, g.pos.x + 9 + i * 2, g.pos.z + 7, false); }
  bag() {
    const g = this.g, P = g.P, own = Object.entries(P.drugs).filter(([, n]) => n > 0); if (g.car && Math.abs(g.car.v) > 3) return;
    g.ui.menu('Fickor och telefon', `${g.bonds.label()}\nHälsa ${P.hp | 0} · Uppdrag klara ${g.story.order.filter(i => P.done.includes(i)).length} av 14 · Sidouppdrag ${Object.keys(g.story.side).filter(i => P.done.includes(i)).length} av ${Object.keys(g.story.side).length} · Bilar tagna ${g.stats.stolen}${P.addict > .5 ? '\nKroppen skriker efter mer.' : ''}`, [...own.map(([k, n]) => ({ label: `Ta ${DRUGS[k].name}`, info: `${DRUGS[k].info} Du har ${n}.`, act: () => { P.drugs[k]--; this.take(k); } })), { label: 'Nätverket', info: 'Ditt folk och dina områden', off: !g.empire.open, act: () => g.empire.menu(), keep: true }, { label: 'Beställningar', info: g.trade.open ? `${g.trade.S.orders.length} kunder väntar` : 'Klara första uppdraget först', off: !g.trade.open, act: () => g.trade.phone(), keep: true }, { label: 'Ring en taxi', info: 'Snabbresa till ett känt område', act: () => this.taxi(), keep: true }, { label: 'Ring uppdragsgivaren', act: () => g.story.phone() }, { label: 'Stäng' }]);
  }
  take(k) { const D = DRUGS[k], P = this.g.P; P.addict = Math.min(3, P.addict + .18 + (this.trip ? .3 : 0)); this.trip = { k, t: D.sec, all: D.sec, bad: false }; this.g.stress = 0; this.g.sound.ui('start'); }
  sober() { this.trip = null; this.g.boost = {}; }
  tripUpdate(dt) {
    const g = this.g, t = this.trip; if (!t) { if (g.P.addict > .9 && (this.crave = (this.crave ?? 180) - dt) < 0) { this.crave = 160; this.trip = { k: 'dimma', t: 25, all: 25, bad: true }; g.toast('Abstinens'); } this.set({}, 0); return; }
    t.t -= dt; const D = DRUGS[t.k], u = t.bad ? Math.min(1, t.t / 4) : Math.min(1, (t.all - t.t) / 3, t.t / 3); if (t.bad) this.set({ wobble: .7 * (1 + g.P.addict * .3), blur: .7, color: -.6, speed: .85, steady: 1.8 }, u); else this.set(D.boost, u); if (t.t <= 0) { if (t.bad) this.sober(); else { this.trip = { k: t.k, t: 28 + g.P.addict * 14, all: 40, bad: true }; g.toast('Baksmällan kommer'); } }
  }
  set(b, u) { const o = this.g.boost = {}; for (const k in b) o[k] = ['steady', 'tough', 'speed', 'power'].includes(k) ? 1 + (b[k] - 1) * u : b[k] * u; }

  taxi() {
    const g = this.g, L = [...Object.entries(DISTRICTS).filter(([id]) => this.open(id)).map(([id, d]) => [d.name, this.gangs[id].pos]), ...this.homes.filter(h => g.P.owned[h.id]).map(h => [h.name, h.pos])];
    g.ui.swap('Taxi', g.police.stars ? 'Ingen taxi vill köra en efterlyst.' : 'Vart ska du?', L.map(([n, p]) => { const d = Math.hypot(p[0] - g.pos.x, p[1] - g.pos.z); return { label: n, price: Math.round(60 + d * .12), off: d < 80 || !!g.police.stars || !!g.story.cur?.noTaxi, act: () => g.ui.fade('Taxin kör dig fram', () => { if (g.car) g.leave(true); g.teleport(p[0], p[1]); g.day += .2 + d / 4000; }, 900) }; }));
  }

  // ---- verksamheter: samma system för alla
  business(b) {
    const g = this.g, P = g.P; let B = this.S.biz[b.id]; if (!B) { g.ui.menu(b.name, b.info, [{ label: 'Köp', price: b.price, act: () => { this.S.biz[b.id] = { cash: 0, stock: 20, guards: 0, level: 1, rep: 50, share: 50, bribe: false, staff: b.id === 'klubb' ? STAFF.slice(0, 4).map(n => ({ n, mood: 70 })) : [] }; g.toast(`${b.name} är ditt`); g.save(); } }, { label: 'Inte nu' }]); return; }
    const club = b.id === 'klubb', items = () => [{ label: 'Töm kassan', price: Math.round(B.cash), sell: true, off: B.cash < 1, act: () => { B.cash = 0; }, keep: items }, { label: club ? 'Fyll på baren' : 'Köp råvaror', info: `Lager ${B.stock | 0} av ${50 + B.level * 50}`, price: 400, off: B.stock > B.level * 50, act: () => { B.stock += 50; }, keep: items }, { label: 'Anställ vakt', info: `${B.guards} vakter, skyddar mot rån och utpressning`, price: 900, off: B.guards >= 4, act: () => { B.guards++; }, keep: items }, { label: 'Bygg ut', info: `Nivå ${B.level} av 4, mer pengar`, price: 6000 * B.level, off: B.level >= 4, act: () => { B.level++; }, keep: items }, { label: B.bribe ? 'Sluta muta polisen' : 'Muta polisen', info: '150 kr i timmen, färre razzior', act: () => { B.bribe = !B.bribe; }, keep: items }, ...(club ? [{ label: 'Personalen', info: B.staff.length ? B.staff.map(s => s.n).join(', ') : 'Alla har slutat', act: () => this.staff(b, B, items), keep: true }, { label: 'Ta en kväll som gäst', info: 'Dans, bar, sällskap', act: () => this.night(b, B), keep: true }] : [{ label: 'Hämta varor', info: `${B.goods | 0} färdiga`, off: !(B.goods >= 1) || this.drugs() >= 60, act: () => { const k = pick(Object.keys(DRUGS)), n = Math.min(B.goods | 0, 60 - this.drugs()); P.drugs[k] = (P.drugs[k] || 0) + n; B.goods -= n; g.toast(`${n} ${DRUGS[k].name}`); }, keep: items }])];
    g.ui.menu(b.name, `Rykte ${B.rep | 0} av 100 · Kassa ${kr(B.cash)} · Vakter ${B.guards}`, items());
  }
  /** Personalen bestämmer själv: dåliga villkor gör att de säger ifrån, slutar eller vittnar. */
  staff(b, B, back) {
    const g = this.g, items = () => [...B.staff.map(s => ({ label: s.n, info: s.mood > 75 ? 'Trivs' : s.mood > 45 ? 'Nöjd nog' : s.mood > 25 ? 'Vill ha bättre villkor' : 'På väg att sluta', act: () => g.ui.say(s.n, pick(g.text.personal[s.mood > 60 ? 'bra' : s.mood > 30 ? 'okej' : 'dåligt'])), keep: items })), ...[40, 55, 70].map(n => ({ label: `Personalen behåller ${n} %`, right: B.share === n ? 'Nu' : '', act: () => { B.share = n; }, keep: items })), { label: 'Bjud på ledig kväll och läkarbesök', price: 600, off: !B.staff.length, act: () => { for (const s of B.staff) s.mood = Math.min(100, s.mood + 25); }, keep: items }, { label: 'Annonsera efter personal', price: 300, off: B.staff.length >= 6, act: () => { const n = STAFF.find(q => !B.staff.some(s => s.n === q)); if (B.rep > 25 && n) B.staff.push({ n, mood: 65 }); else g.toast('Ingen vill jobba här med det ryktet'); }, keep: items }, { label: 'Tillbaka', act: () => g.ui.swap(b.name, `Rykte ${B.rep | 0} av 100`, back()), keep: true }];
    g.ui.swap('Personalen', 'Alla är vuxna, jobbar frivilligt och får alltid neka en kund.', items());
  }
  night(b, B, direct) {
    const g = this.g, P = g.P, free = B.staff.filter(s => s.mood > 35); g.ui[direct ? 'menu' : 'swap'](b.name, 'Lamporna är låga och basen går i golvet.', [{ label: 'En drink i baren', info: '+30 hälsa', price: 90, act: () => { P.hp = Math.min(P.maxHp, P.hp + 30); }, keep: true }, ...free.slice(0, 4).map(s => ({ label: `Fråga ${s.n} om sällskap`, info: 'Återställer hälsan och lugnar nerverna', price: 700, free: true, act: () => { if (R() * 100 > s.mood + 10 || this.trip && !this.trip.bad) { g.ui.say(s.n, pick(g.text.nej)); s.mood = Math.min(100, s.mood + 3); return; } g.money(-700); s.mood += 2; B.cash += 700 * (1 - B.share / 100); g.ui.closeMenu(); g.ui.fade('Dörren stängs. Några timmar senare.', () => { g.day += 2; P.hp = P.maxHp; this.sober(); P.addict = Math.max(0, P.addict - .05); }); }, keep: true })), { label: 'Gå hem' }]);
  }
  /** Verksamheterna arbetar, h timmar. */
  work(h) {
    const g = this.g; g.empire.work(h); g.agency.work(h); g.bonds.work(h); if (g.final.king) this.income = (this.income || 0) + h * 600; for (const [id, B] of Object.entries(this.S.biz)) {
      const n = Math.min(B.stock, h * 3 * B.level); B.stock -= n; if (B.bribe) B.cash = Math.max(0, B.cash - 150 * h);
      if (id === 'klubb') { const team = B.staff.length / 4; B.cash += n * 34 * (.4 + B.rep / 100) * (.4 + team * .6) * (1.15 - B.share / 200); for (const s of B.staff) s.mood = clamp(s.mood + h * ((B.share - 52) * .05 + (B.guards - 1.2) * .5), 0, 100); for (const s of [...B.staff]) if (s.mood < 12 && R() < h * .2) { B.staff.splice(B.staff.indexOf(s), 1); B.rep = Math.max(0, B.rep - 12); if (R() < .3) { g.ui.say(s.n, 'Jag har pratat med polisen om hur du behandlar oss.'); this.raid = id; } else g.ui.say(s.n, 'Jag slutar. Du lyssnar aldrig.'); } B.rep = clamp(B.rep + h * (team > .7 ? .6 : -1), 0, 100); }
      else if (id === 'labb') { B.goods = Math.min(60 * B.level, (B.goods || 0) + n * .35); } else B.cash += n * 42;
      const risk = h * .012 * (B.bribe ? .35 : 1) * B.level; if (!this.trouble && !g.story.cur && !g.final.busy && h < 3 && (R() < risk || this.raid === id)) this.startTrouble(id, this.raid === id ? 'razzia' : pick(id === 'klubb' ? ['utpressning', 'kund', 'razzia'] : ['utpressning', 'razzia'])); if (this.raid === id) this.raid = null;
    }
    for (const id in this.S.mine) if (this.S.mine[id]) this.income = (this.income || 0) + h * 90; if (this.income > 400) { g.P.money += Math.round(this.income); this.income = 0; }
  }
  startTrouble(id, kind) { const g = this.g, early = kind === 'razzia' && g.bonds.warn('varning', this.biz.find(q => q.id === id).name), b = this.biz.find(q => q.id === id), B = this.S.biz[id], T = this.trouble = { id, kind, b, B, t: early ? 270 : 150, men: [] }; g.sound.ui('start'); if (!early) g.ui.say('Telefonen', { utpressning: `${b.name}: ett gäng vill ha beskyddarpengar. Kom hit!`, kund: `${b.name}: en gäst är våldsam mot personalen!`, razzia: `${b.name}: polisen är på väg in. Flytta varorna!` }[kind], 6); g.setGoal(b.pos[0], b.pos[1], b.name); }
  troubleUpdate(dt) {
    const T = this.trouble, g = this.g; if (!T) return; T.t -= dt; const d = Math.hypot(g.pos.x - T.b.pos[0], g.pos.z - T.b.pos[1]), end = ok => { if (ok) { g.toast('Lugnt igen'); T.B.rep = Math.min(100, T.B.rep + 8); for (const s of T.B.staff) s.mood = Math.min(100, s.mood + 12); g.sound.ui('win'); } else { const l = Math.round(T.B.cash * .7); T.B.cash -= l; T.B.stock *= .4; T.B.goods = 0; T.B.rep = Math.max(0, T.B.rep - 12); for (const s of T.B.staff) s.mood -= 18; g.toast(`${T.b.name} förlorade ${kr(l)}`); g.sound.ui('fail'); } this.trouble = null; if (!g.story.cur) g.setGoal(null); };
    if (!T.men.length && d < 60 && T.kind !== 'razzia') { const n = T.kind === 'kund' ? 1 : 3 - Math.min(1, T.B.guards >> 1); for (let i = 0; i < n; i++) T.men.push(g.fight.spawn(...g.inSight(T.b.pos, 5 + i * 1.3, .8 + i), { team: 'gang', weapon: T.kind === 'kund' ? 'fist' : i ? 'bat' : 'pistol', hp: 70, keep: true })); }
    if (T.kind === 'razzia' && d < 5) return end(true); if (T.men.length && T.men.every(p => p.hp <= 0)) return end(true); if (T.t < 0) { if (R() < T.B.guards * .22) end(true); else end(false); }
  }

  // ---- gäng på gatan
  man(G, x, z, calm = true) { const p = this.g.fight.spawn(x, z, { team: 'gang', gang: G.id, weapon: R() < .5 ? G.weapon : pick(['fist', 'bat', 'pistol']), hp: 60, acc: .3, neutral: calm, home: [x, z], top: C(G.color).multiplyScalar(.6).toArray(), sex: R() < .75 ? 0 : 1 }); p.yaw = R() * 6; p.onDeath = by => this.fell(G, by); G.men.push(p); return p; }
  fell(G, by) { const S = this.S; if (by !== 'player') return; for (const p of G.men) p.neutral = false; if (S.mine[G.id]) return; S.power[G.id] = Math.max(0, S.power[G.id] - 7); if (S.power[G.id] <= 0) { S.mine[G.id] = true; this.g.toast(`${G.name} är ditt område`); this.g.sound.ui('win'); this.g.save(); } else this.g.ui.say(null, `${G.gang}: ${S.power[G.id]} % kvar`, 2.5); }
  gangUpdate() {
    const g = this.g; for (const G of Object.values(this.gangs)) { G.men = G.men.filter(p => p.hp > 0 && g.life.folk.includes(p)); const d = Math.hypot(g.pos.x - G.pos[0], g.pos.z - G.pos[1]); if (d < 130 && d > 25 && !G.men.length && g.time > G.next && !this.S.mine[G.id] && !g.story.cur?.noGang) { G.next = g.time + 200; const n = 2 + R() * 2.4 | 0; for (let i = 0; i < n; i++) { const a = i / n * 6.28, s = g.freeSpot(G.pos[0] + Math.cos(a) * 1.4, G.pos[1] + Math.sin(a) * 1.4, g.ground.height(...G.pos) + .3, .4); const p = this.man(G, s.x, s.z); p.yaw = Math.atan2(Math.sin(a), -Math.cos(a)); } }
      for (const p of G.men) if (p.neutral) { const e = Math.hypot(p.x - g.pos.x, p.z - g.pos.z); if (e < 6 && !p.told && !g.car) { p.told = true; g.ui.bubble(p, pick(g.text.gäng)); g.sound.voice('prat', p, p.sex ? 1.5 : .9); } if (e < 9 && (g.armed > 5 || !this.open(G.id) && e < 3 && R() < .1)) for (const q of G.men) q.neutral = false; } }
  }

  // ---- slumphändelser
  eventUpdate(dt) {
    const g = this.g, L = g.life; if (this.event) { const E = this.event; E.t -= dt; if (E.run(dt) || E.t < 0) this.event = null; return; }
    if ((this.eventT -= dt) > 0 || g.story.cur || g.police.stars || g.car && Math.abs(g.car.v) > 22) return; this.eventT = 80 + R() * 110; const near = L.folk.filter(p => p.kind === 'walk' && !p.mate && p.hp !== 0 && !p.dog && Math.hypot(p.x - g.pos.x, p.z - g.pos.z) < 45), kind = pick(['rån', 'brand', 'gäng', 'kund']);
    if (kind === 'rån' && near.length) { const v = pick(near), t = g.fight.spawn(v.x + 1, v.z, { team: 'tjuv', weapon: 'fist', hp: 45, cash: 350 + R() * 400 | 0, foe: null }); g.ui.bubble(v, 'Stoppa tjuven!'); g.sound.voice('skrik', v, v.sex ? 1.5 : 1); g.ui.say(null, 'En väska rycktes. Fånga tjuven!', 4); v.flee = 0; t.act = (p, k) => { const dx = p.x - g.pos.x, dz = p.z - g.pos.z, d = Math.hypot(dx, dz) || 1; if (!p.to || Math.hypot(p.to[0] - p.x, p.to[1] - p.z) < 3) p.to = [p.x + dx / d * 25 + (R() - .5) * 30, p.z + dz / d * 25 + (R() - .5) * 30]; g.fight.go(p, ...p.to, p.stun > g.time ? .1 : 5.6, k); }; t.onDeath = by => { if (by === 'player') { g.toast('Väskan är räddad'); g.police.calls.length = 0; } }; this.event = { t: 60, run: () => t.hp <= 0 }; }
    else if (kind === 'brand') { const c = L.near(g.pos.x, g.pos.z, 70, []).find(q => q.parked && Math.hypot(q.x - g.pos.x, q.z - g.pos.z) > 25); if (!c) return; L.free(c); g.fight.dent(c, 999, null); c.fuse = g.time + 9; g.ui.say(null, 'En bil brinner i närheten.', 4); this.event = { t: 14, run: () => c.boomed }; }
    else if (kind === 'gäng') { const s = L.roadless(g.pos.x + (R() - .5) * 90, g.pos.z + (R() - .5) * 90); if (!s || Math.hypot(s[0] - g.pos.x, s[1] - g.pos.z) < 22) return; const a = [], b = []; for (let i = 0; i < 2; i++) { a.push(g.fight.spawn(s[0] + i, s[1], { team: 'a', weapon: 'bat', top: C('#8e1f1c').toArray(), foe: null })); b.push(g.fight.spawn(s[0] + i, s[1] + 5, { team: 'b', weapon: 'fist', top: C('#23364f').toArray(), foe: null })); } a.forEach((p, i) => { p.foe = b[i]; b[i].foe = p; p.next = b[1 - i]; b[i].next = a[1 - i]; }); L.scare(s[0], s[1], 25); this.event = { t: 40, run: () => a.every(p => p.hp <= 0) || b.every(p => p.hp <= 0) }; }
    else if (near.length && g.P.done.includes('provleveransen')) { const v = pick(near), k = pick(Object.keys(DRUGS).filter(q => !DRUGS[q].base)); g.ui.bubble(v, `Har du ${DRUGS[k].name}?`, 5); v.buyer = [k, Math.round(DRUGS[k].price * (1.5 + R() * .6))]; v.now = 0; this.event = { t: 25, run: () => { const p = v.buyer; if (!p || v.hp <= 0) return true; if (!g.car && Math.hypot(v.x - g.pos.x, v.z - g.pos.z) < 2.2) { if (g.P.drugs[p[0]] > 0) { g.P.drugs[p[0]]--; g.money(p[1]); g.ui.bubble(v, 'Tack, det blir bra det här.'); g.police.crime('langning', v.x, v.z, v); } else g.ui.bubble(v, 'Jaha, nähä.'); v.buyer = null; return true; } } }; }
  }

  // ---- dygn och väder
  setClock(force) { const g = this.g, h = g.day % 24, i = h < 5 ? 2 : h < 10 ? 3 : h < 17.5 ? 0 : h < 21.5 ? 1 : 2; if (i !== this.tod || force) { this.tod = i; g.setTime(i); } }
  weatherUpdate(dt) {
    const g = this.g, w = this.weather; w.t -= dt; if (w.t < 0) { w.want = w.want ? 0 : R() < .5 ? .5 + R() * .5 : 0; w.t = 150 + R() * 260; } const was = w.rain > .25; w.rain += clamp(w.want - w.rain, -dt * .06, dt * .06); g.wet += clamp((w.rain > .1 ? 1 : 0) - g.wet, -dt * .012, dt * .04); g.setWeather(w.rain, g.wet, was !== w.rain > .25);
    if (w.rain > .05 && !g.indoors) { const n = w.rain * 260 * dt, e = g.camera.position; for (let i = 0; i < n + R(); i++) { const x = e.x + (R() - .5) * 18 - Math.sin(g.aim.yaw) * 6, z = e.z + (R() - .5) * 18 - Math.cos(g.aim.yaw) * 6; g.fx.add(x, e.y + 3 + R() * 4, z, { vy: -15, vx: 1.2, size: .55, life: .45, a: .16, glow: 2, c: [.75, .8, .88] }); if (i % 3 === 0) { const y = g.ground.height(x, z); g.fx.add(x, y + .04, z, { size: .07, grow: .3, life: .2, a: .35, c: [.7, .75, .8] }); } } }
  }

  update(dt) {
    const g = this.g; this.tick++; g.day += dt / 60; g.life.hourNow = g.day % 24; this.tripUpdate(dt); this.weatherUpdate(dt); if (!g.story.cur && !g.rooms.cur && !g.final.busy) this.eventUpdate(dt); else if (this.event) this.event.run(dt) && (this.event = null); this.troubleUpdate(dt);
    this.hour = (this.hour || 0) + dt; if (this.hour > 15) { this.work(this.hour / 60); this.hour = 0; }
    g.trade.update(dt); g.agency.update(dt); g.night.update(dt); g.empire.update(dt); if (!g.final.busy) g.bonds.update(dt); g.final.update(dt);
    if (this.tick % 30 === 0) { this.setClock(); this.gangUpdate(); this.cache = this.list(); const D = Math.floor(g.day / 24); if (D !== this.dayN) { if (this.dayN !== undefined) this.newPrices(); this.dayN = D; }
      const id = districtAt(g.pos.x, g.pos.z); g.police.presence = DISTRICTS[id].police; if (id !== this.where) { this.where = id; if (!g.flying()) { g.toast(DISTRICTS[id].name); if (!this.open(id) && !g.story.cur) g.ui.say(DISTRICTS[id].gang, 'Du har inget här att göra än. Gå försiktigt.', 5); } }
      let n = 0; const m = this.marks, M = new THREE.Matrix4(); for (const o of [...this.cache, ...(g.story.marks?.() || [])]) { const d = Math.hypot(o[0] - g.pos.x, o[1] - g.pos.z); if (d > 170 || n >= 24) continue; const s = o[6] || 1; m.setMatrixAt(n, M.makeScale(s, 1 + (s - 1) * .3, s).setPosition(o[0], g.floorAt(o[0], o[1], g.ground.height(o[0], o[1]) + .4), o[1])); m.setColorAt(n++, C(o[2])); } m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
}
