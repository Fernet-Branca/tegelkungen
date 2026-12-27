// Hus man kan gå in i. Varje rum byggs när man kliver in, högt ovanför sin egen dörr, och tas bort när man går ut.
// Alla personer är vuxna.
import * as THREE from 'three';
import { kr } from './ui.js';

const R = Math.random, pick = a => a[R() * a.length | 0], C = c => new THREE.Color(c).toArray();
const FLOOR = 400, STEP = 14; // rummen ligger på olika höjd så att väggarna inte krockar

/** Samlar lådor till en modell med inbakat ljus, så att rummet ser likadant ut dygnet runt. */
export class Build {
  constructor() { this.p = []; this.c = []; }
  box(x, y, z, w, h, d, color, glow = 0) {
    const k = new THREE.Color(color), X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2], v = (i, j, l) => [X[i], Y[j], Z[l]];
    const face = (a, b, c, e, light) => { for (const q of [a, b, c, a, c, e]) { this.p.push(...v(...q)); const f = glow ? glow : light * (.82 + .18 * Math.min(1, q[1] * h / 2.6 + y / 2.6)); this.c.push(k.r * f, k.g * f, k.b * f); } };
    face([0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], 1.05); face([0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], .5);
    face([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], .86); face([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], .72);
    face([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], .78); face([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], .66);
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
  mesh() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })); }
}
/** Skylt eller tavla med text. */
function sign(text, w, h, bg = '#141414', fg = '#f4efe2') {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  const lines = text.split('\n'), size = Math.min(c.height / (lines.length + .5), 80); x.fillStyle = fg; x.font = `700 ${size}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach((l, i) => x.fillText(l, 256, c.height / 2 + (i - (lines.length - 1) / 2) * size * 1.15, 490));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, fog: false }));
}

export class Rooms {
  constructor(g) { this.g = g; this.cur = null; this.walls = new Set(); this.slot = new Map(); }

  /** Vilket rum hör en markör till? null om den inte har någon dörr. */
  of(t) {
    const g = this.g;
    if (t.room) return t.room;
    if (t.home) return g.P.owned[t.home.id] ? `hem:${t.home.id}` : null;
    if (t.biz) return t.biz.id; // klubben, lagret och labbet
    if (t.shop && ['mat', 'vapen', 'klader'].includes(t.shop.kind)) return `${t.shop.kind}:${t.shop.id}`;
    return null;
  }

  /** Kliv in genom dörren på markören o = [x, z, färg, tecken, namn, t]. */
  enter(id, o) {
    const g = this.g, [kind, arg] = id.split(':');
    if (g.car) return;
    if (g.destruct.ruinedAt(o[0], o[1])) return g.toast('Huset har rasat. Hantverkarna måste bli klara först.');
    const X = g.story.cur, wanted = X?.points?.some(p => p[0] === id) || (X?.id === 'banken' && id === 'bank');
    if (X && !X.side && !wanted) return g.toast('Inte under ett uppdrag');
    if (g.police.stars && !wanted) return g.toast('Inte med polisen efter dig');
    const h = g.day % 24; if (kind === 'kallare' && h > 5 && h < 17 && !wanted && !g.story.offers(id).length) return g.toast('Stängt. Öppnar klockan 17.');
    if (this.cur) this.leave(false);
    const sk = kind === 'trapp' || kind === 'lgh' ? kind : id; if (!this.slot.has(sk)) this.slot.set(sk, this.slot.size); // alla trapphus delar plats, likaså lägenheter
    const door = [g.pos.x, g.pos.z], ox = o[0], oz = o[1], y = FLOOR + this.slot.get(sk) * STEP, B = new Build();
    const room = this.cur = { id, kind, arg, o, door, ox, oz, y, points: [], people: [], solids: [], signs: [], B };
    this[kind](room);
    g.story.populate(room);
    this.finish(room);
    g.pos.set(ox, y, oz + room.d / 2 - 1.3); g.vel.set(0, 0, 0); g.aim.yaw = 0; g.aim.pitch = -.08; g.me.y = y;
    g.city.cache = g.city.list(); g.sound.door(); g.indoors = true;
  }

  // ---- byggstenar. x, z är meter från rummets mitt; dörren ligger på +z.
  shell(r, w, d, floor, wall, { ceil = '#e8e4da', h = 3, tile = null } = {}) {
    Object.assign(r, { w, d, h }); const B = r.B;
    B.box(0, -.2, 0, w, .2, d, floor);
    if (tile) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if ((i + j) % 2) B.box(-w / 2 + i + .5, 0, -d / 2 + j + .5, 1, .004, 1, tile);
    B.box(0, h, 0, w, .1, d, ceil);
    for (const s of [-1, 1]) { B.box(s * (w / 2 + .1), 0, 0, .2, h, d, wall); B.box(0, 0, s * (d / 2 + .1), w, h, .2, wall); }
    for (let i = -1; i <= 1; i++) B.box(i * w / 3.4, h - .04, 0, .7, .03, .7, '#fff6d8', 1.25); // lampor
    B.box(0, 0, d / 2 - .03, 1.2, 2.2, .06, '#5a3b25'); B.box(.42, 1, d / 2 - .08, .08, .08, .06, '#d9c27a', 1);
    for (const s of [-1, 1]) for (const z of [-d / 4, d / 4]) B.box(s * (w / 2 - .02), 1.1, z, .03, 1.1, 1.3, r.night ? '#1c2b45' : '#bfe0f2', 1.05); // fönster
    this.point(r, 0, d / 2 - .7, 'Gå ut', () => this.leave(true));
  }
  box(r, x, z, w, h, d, color, solid = true, y = 0, glow = 0) { r.B.box(x, y, z, w, h, d, color, glow); if (solid && y < .5) r.solids.push([x, z, w, d, h]); }
  text(r, t, x, y, z, w, h, turn = 0, bg, fg) { const m = sign(t, w, h, bg, fg); m.position.set(r.ox + x, r.y + y, r.oz + z); m.rotation.y = turn; r.signs.push(m); }
  table(r, x, z, color = '#6b4a2f', w = 1.1, d = .8) { this.box(r, x, z, w, .06, d, color, false, .72); this.box(r, x, z, .12, .72, .12, '#2a2a2a'); r.solids.push([x, z, w * .7, d * .7, .8]); }
  chair(r, x, z, color = '#3b3b3f') { this.box(r, x, z, .45, .45, .45, color, false); }
  sofa(r, x, z, w, color, back = -1) { this.box(r, x, z, w, .42, .8, color); this.box(r, x, z + back * .32, w, .9, .18, color, false); for (const s of [-1, 1]) this.box(r, x + s * (w / 2 - .1), z, .2, .62, .8, color, false); }
  plant(r, x, z, size) { this.box(r, x, z, .36, .3, .36, '#8a4a32', false); this.box(r, x, z, .05, size, .05, '#3f6b2a', false, .3); for (let i = 0; i < 3; i++) this.box(r, x, z, size * (.55 - i * .13), .07, size * (.55 - i * .13), i % 2 ? '#4f9a3a' : '#3f8a32', false, .34 + size * (i + 1) / 3.4); }
  point(r, x, z, label, act) { r.points.push({ x: r.ox + x, z: r.oz + z, label, act }); }
  person(r, x, z, o = {}) { const g = this.g, p = g.makePerson({ kind: 'stand', alone: true, keep: true, polite: true, x: r.ox + x, z: r.oz + z, y: r.y, ...o }); g.life.folk.push(p); r.people.push(p); return p; }
  guest(r, x, z, yaw, o = {}) { return this.person(r, x, z, { kind: 'sit', pose: 1, yaw, ...o }); }

  finish(r) {
    const g = this.g, W = r.w / 2 - .02, D = r.d / 2 - .02;
    r.mesh = r.B.mesh(); r.mesh.position.set(r.ox, r.y, r.oz); r.group = new THREE.Group(); r.group.add(r.mesh, ...r.signs); g.group.add(r.group);
    const wk = r.kind === 'trapp' || r.kind === 'lgh' ? r.kind : r.id; if (this.walls.has(wk)) return; this.walls.add(wk);
    const wall = (ax, az, bx, bz, h) => g.walls.add([r.ox + ax, r.oz + az, r.ox + bx, r.oz + bz, r.y - .2, r.y + h], r.ox + Math.min(ax, bx) - 1, r.oz + Math.min(az, bz) - 1, r.ox + Math.max(ax, bx) + 1, r.oz + Math.max(az, bz) + 1);
    const rect = (x0, z0, x1, z1, h) => { wall(x0, z0, x1, z0, h); wall(x1, z0, x1, z1, h); wall(x1, z1, x0, z1, h); wall(x0, z1, x0, z0, h); };
    rect(-W, -D, W, D, r.h); for (const [x, z, w, d, h] of r.solids) rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, Math.max(h, .6));
  }

  leave(back = true) {
    const g = this.g, r = this.cur; if (!r) return; this.cur = null; g.indoors = false;
    for (const p of r.people) { const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); }
    g.group.remove(r.group); r.group.traverse(m => { m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose(); });
    if (back) { g.teleport(...r.door); g.sound.door(); }
    g.city.cache = g.city.list();
  }
  update() {
    const g = this.g, r = this.cur; if (!r) return;
    g.city.cache = g.city.list(); // uppdragens punkter kommer och går
    if (g.car || Math.abs(g.pos.y - r.y) > 6 || Math.hypot(g.pos.x - r.ox, g.pos.z - r.oz) > 25) this.leave(false); // någon annan flyttade spelaren (död, gripande, taxi)
  }
  marks() {
    const S = this.g.story, step = (S.cur?.points || []).filter(p => p[0] === this.cur.id).map(p => [this.cur.ox + p[1], this.cur.oz + p[2]]);
    // ett erbjudet uppdrag flyttas åt sidan från disken, så att båda går att välja; ett pågående steg går före
    const story = S.roomMarks(this.cur).map(m => m[3] === '!' && this.cur.points.some(p => Math.hypot(m[0] - p.x, m[1] - p.z) < .8) ? [m[0] + 1.2, ...m.slice(1)] : m);
    return [...story, ...this.cur.points.filter(p => !step.some(m => Math.hypot(m[0] - p.x, m[1] - p.z) < .8)).map(p => [p.x, p.z, '#ffffff', 'E', p.label, { act: p.act, inside: true }])]; }
  floor(feet) { return this.cur && feet > 300 && feet < 1000 ? this.cur.y : null; }
  redraw() { const r = this.cur; if (!r) return; const at = [this.g.pos.x, this.g.pos.z, this.g.aim.yaw], door = r.door; this.leave(false); this.enter(r.id, r.o); if (this.cur) { this.cur.door = door; this.g.pos.x = at[0]; this.g.pos.z = at[1]; this.g.aim.yaw = at[2]; } else this.g.teleport(...door); }
  get night() { const h = this.g.day % 24; return h < 6 || h > 20; }

  /** Byter till ett annat rum utan att gå ut på gatan. */
  go(id) { const r = this.cur, door = r.door, o = r.o; this.leave(false); this.enter(id, o); if (this.cur) this.cur.door = door; else this.g.teleport(...door); }

  // ---- trapphus och lägenheter. arg = port.våning.antal[.dörr]
  trapp(r) {
    const g = this.g, [key, f0, n0] = r.arg.split('.'), f = +f0, n = +n0;
    this.shell(r, 6, 7, '#8d8a84', '#d9d2bd', { h: 3 });
    // trappan längs höger vägg, räcke och våningsskylt
    for (let i = 0; i < 9; i++) this.box(r, 2.1, 1.4 - i * .38, 1.7, .18 * (i + 1), .38, i % 2 ? '#9a968e' : '#a8a49c', false);
    r.solids.push([2.1, -.2, 1.7, 3.6, 1.6]);
    for (let i = 0; i < 9; i += 2) this.box(r, 1.2, 1.4 - i * .38, .05, .95, .05, '#2f3336', false, .18 * (i + 1));
    this.text(r, `Våning ${f}`, 0, 2.45, -3.48, 1.6, .4, 0, '#20343f');
    this.box(r, -2.92, -1.6, .06, .9, .7, '#3a3f44', false, 1); for (let i = 0; i < 6; i++) this.box(r, -2.88, -1.84 + (i % 3) * .24, .02, .14, .18, '#c9c5bb', false, 1.15 + (i / 3 | 0) * .25); // postfack
    [[-2.92, 1.4, Math.PI / 2, -2.2, 1.4], [-1, -3.42, 0, -1, -2.7]].forEach(([x, z, turn, px, pz], d) => {
      const side = turn !== 0; this.box(r, x, z, side ? .08 : 1, 2.15, side ? 1 : .08, ['#6b3f2a', '#3f4a55', '#4a5a3a'][(f + d) % 3], false);
      const name = ['Lindqvist', 'Haddad', 'Berg', 'Nowak', 'Öberg', 'Ali', 'Karlsson', 'Perez', 'Sjögren', 'Hossain'][(Math.abs(key.split(',')[0] * 3 + key.split(',')[1] * 5) + f * 2 + d) % 10 | 0];
      this.text(r, name, side ? x + .06 : x, 1.6, side ? z : z + .06, .5, .14, side ? Math.PI / 2 : 0, '#c9b36a', '#1c1a14');
      this.point(r, px, pz, `Ring på hos ${name}`, () => this.ring(`lgh:${key}.${f}.${n}.${d}`, name));
    });
    if (f < n) this.point(r, 1.0, 2.0, 'Gå upp en trappa', () => { g.sound.click(600); this.go(`trapp:${key}.${f + 1}.${n}`); });
    if (f > 1) this.point(r, 1.0, -2.4, 'Gå ner en trappa', () => { g.sound.click(500); this.go(`trapp:${key}.${f - 1}.${n}`); });
  }
  /** Vem bor bakom dörren? Samma svar varje gång för samma dörr. */
  tenant(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return { h, mood: ['vänlig', 'vänlig', 'sur', 'rädd', 'borta', 'borta'][h % 6], sex: (h >>> 4) % 2 }; }
  ring(id, name) {
    const g = this.g, I = g.dwell, T = this.tenant(id.split(':')[1]); g.sound.click(900);
    if (!I.text) return;
    if (T.mood !== 'borta') { g.ui.say(name, pick(I.text.ringer), 3); return this.go(id); }
    g.ui.menu(`Hos ${name}`, pick(I.text.tomt), [{ label: 'Bryt upp dörren', info: 'Inbrott', act: () => { g.police.crime('inbrott', g.pos.x, g.pos.z); g.sound.crash(5, g.pos); const d = this.cur.door; this.go(id); if (this.cur) this.cur.door = d; } }, { label: 'Gå' }]);
  }
  lgh(r) {
    const g = this.g, P = g.P, [key, f, n, d] = r.arg.split('.'), T = this.tenant(r.arg), h = T.h, c = ['#46607a', '#6d2a2a', '#4a6a44', '#8a6a3a', '#5b3a78'][h % 5];
    r.night = this.night; this.shell(r, 7, 7, ['#a47c52', '#8a6a48', '#c9b48a'][h % 3], ['#d8d2c6', '#c9d2d0', '#e3d5c4'][(h >>> 3) % 3]);
    r.points.length = 0; this.point(r, 0, 2.8, 'Ut i trapphuset', () => this.go(`trapp:${key}.${f}.${n}`));
    this.sofa(r, -1.9, 1.3, 2, c, 1); this.table(r, -1.9, .1, '#4a3424', 1, .6); this.box(r, -1.9, -1, 1.3, .5, .4, '#2a2a2e'); this.box(r, -1.9, -1, 1.1, .65, .08, '#101214', false, .5); this.box(r, -1.9, -.95, 1, .55, .01, h % 2 ? '#3f6b9a' : '#9a6b3f', false, .55, 1);
    this.box(r, 2.4, -2.3, 1.4, .45, 2.1, c); this.box(r, 2.4, -3.1, 1.2, .14, .4, '#f4f1ea', false, .45);
    this.box(r, 3.1, .9, .7, .9, 2.4, '#d8d5cc'); this.box(r, 3.1, 2.4, .7, 1.9, .6, '#eceeed'); this.table(r, 1.4, 1.4, '#8a6a48', .9, .9); this.chair(r, .6, 1.4);
    this.box(r, -3.2, -2.2, .4, 1.9, 1.4, '#6b4a2f'); for (let i = 0; i < 12; i++) this.box(r, -2.99, -2.8 + i * .11, .02, .24, .08, ['#8a2a2a', '#2a4a7a', '#c9a84a', '#2a6a4a'][(h + i) % 4], false, .5 + (i % 2) * .5);
    this.plant(r, .2, -3, .6 + (h % 4) * .2); this.text(r, ['Hemma bäst', 'Skarpnäcks\nflygfält', 'Carpe diem', 'Älvdalen 1997'][(h >>> 6) % 4], .9, 1.9, -3.48, 1, .7, 0, '#2d4a6d');
    this.box(r, 1.2, -3.2, .8, .7, .4, '#8a6a48');
    const day = g.day / 24 | 0, took = (P.flags.lgh ||= {}), loot = () => this.point(r, 1.2, -2.6, 'Rota i byrån', () => {
      if (took[r.arg] === day) return g.toast('Redan länsad'); took[r.arg] = day; const cash = 100 + (R() * 700 | 0); g.money(cash); g.police.crime('inbrott', g.pos.x, g.pos.z);
    });
    loot();
    if (T.mood === 'borta') return;
    const who = this.person(r, -.3, -.6, { sex: T.sex, yaw: -Math.PI / 2 }); let told = false;
    this.point(r, -.3, .5, 'Prata', () => {
      const I = g.dwell; g.ui.say('Hyresgäst', pick(I.text[T.mood]), 4); g.sound.voice('prat', who, T.sex ? 1.5 : 1);
      if (T.mood === 'vänlig' && !told) { told = true; P.hp = Math.min(P.maxHp, P.hp + 20); g.toast('Kaffe och kaka. +20 hälsa'); }
      else if (T.mood === 'sur') { g.teleport(...r.door); this.leave(false); g.toast('Du blir utkastad'); }
      else if (T.mood === 'rädd' && g.armed > 5) g.police.crime('inbrott', g.pos.x, g.pos.z);
    });
  }

  // ======== rummen ========
  hem(r) {
    const g = this.g, P = g.P, h = g.city.homes.find(q => q.id === r.arg);
    const look = { lya: ['#a47c52', '#c9c2b2', '#46607a'], radhus: ['#8a6a48', '#d8d2c6', '#6d2a2a'], stuga: ['#7a5a3a', '#b98a5a', '#4a6a44'], villa: ['#3a3430', '#e6e1d8', '#20242c'] }[r.arg] || ['#a47c52', '#c9c2b2', '#46607a'];
    r.night = this.night; this.shell(r, 9, 8, look[0], look[1]);
    const items = () => g.city.homeItems(h);
    // säng och garderob
    this.box(r, -3.4, -2.6, 1.6, .45, 2.2, look[2]); this.box(r, -3.4, -3.5, 1.4, .16, .4, '#efece4', false, .45); this.text(r, 'Skarpnäck\n1987', -3.4, 1.9, -3.98, 1.2, .9, 0, '#2d4a6d');
    this.point(r, -2.2, -2.2, 'Sov', () => g.city.sleep());
    this.box(r, -4.15, -.2, .6, 2.2, 1.6, '#6b4a2f'); this.point(r, -3.4, -.2, 'Garderoben', () => this.wardrobe());
    // soffa, teve och kök
    this.sofa(r, -1.6, 2.4, 2.2, look[2], 1); this.table(r, -1.6, 1.2, '#4a3424', 1.2, .6); this.box(r, -4.3, 1.9, .12, .8, 1.4, '#101214', false, .9); this.box(r, -4.22, 1.9, .02, .7, 1.3, '#3f6b9a', false, .95, 1); this.box(r, -4.2, 1.9, .4, .5, 1.5, '#3a3632');
    this.point(r, -3.4, 1.9, 'Titta på teve', () => g.ui.say('Lokal-tv', pick(g.text['nyheter'] || ['Inget nytt i dag.']), 6));
    this.box(r, 3.9, 1.6, .9, .9, 3, '#d8d5cc'); this.box(r, 3.9, 1.0, .5, .25, .4, '#2a2a2a', false, .9); this.box(r, 3.9, 3, .9, 2, .7, '#eceeed');
    this.point(r, 3.0, 1.0, 'Koka kaffe', () => { if (g.time < (this.coffee || 0)) return g.toast('Du har nyss druckit kaffe'); this.coffee = g.time + 60; P.hp = Math.min(P.maxHp, P.hp + 20); g.toast('Starkt bryggkaffe. +20 hälsa'); });
    // gömstället: odlingsborden med det som faktiskt växer
    this.text(r, 'Gömstället', 2.6, 2.5, -3.98, 2, .4, 0, '#1d2a1d', '#9be08a');
    const S = g.trade.S;
    for (let i = 0; i < Math.min(6, g.trade.slots); i++) {
      const x = .4 + (i % 3) * 1.4, z = -3.3 + (i / 3 | 0) * 1.4, b = S.batches[i];
      this.box(r, x, z, 1.1, .7, .7, '#4a4e54'); this.box(r, x, z, .9, .04, .5, '#3a2c1c', false, .7); this.box(r, x, z, .9, .05, .35, b && g.trade.equip.lampor ? '#e8b6ff' : '#cfd6ff', false, 2.0, 1.2);
      if (b) { const grown = Math.max(.12, Math.min(1, 1 - (b.ready - g.day) / g.trade.hours(b.k))); for (let j = -1; j <= 1; j++) { this.box(r, x + j * .3, z, .04, .55 * grown, .04, '#3f6b2a', false, .74); for (let k = 0; k < 3; k++) this.box(r, x + j * .3, z, (.28 - k * .07) * grown, .05, (.28 - k * .07) * grown, k % 2 ? '#56a83e' : '#3f8a32', false, .76 + .55 * grown * (k + 1) / 3); } }
    }
    this.point(r, 1.8, -.9, 'Odlingsborden', () => { if (!g.trade.open) return g.toast('Klara första uppdraget först'); g.trade.lab(); g.ui.onClose = () => this.redraw(); });
    this.box(r, 3.9, -1.2, .7, 1.1, .9, '#2f3236'); this.point(r, 3.0, -1.2, 'Förrådet', () => g.ui.menu('Förrådet', 'Det som ligger här tar polisen inte.', items().filter(i => /varor|bilen|Spara/.test(i.label)).concat({ label: 'Stäng' })));
    this.box(r, 3.9, -.1, .6, .75, .8, '#6b4a2f'); this.box(r, 3.9, -.1, .05, .35, .5, '#101214', false, .75); this.point(r, 3.0, -.1, 'Datorn: Nätverket', () => g.empire.menu());
    this.plant(r, 3.9, -3.5, .9);
  }
  wardrobe() {
    const g = this.g, L = [['Svart jacka och jeans', '#17191c', '#1f2a3d'], ['Grå kostym', '#4b4e54', '#3a3c42'], ['Mörk träningsoverall', '#20242c', '#1d2430'], ['Vit skjorta och chinos', '#e0ddd2', '#8a7a5c']];
    g.ui.menu('Garderoben', 'Vad ska du ha på dig?', [...L.map(([label, top, legs]) => ({ label, act: () => { g.city.S.look = [C(top), C(legs)]; Object.assign(g.me, { top: C(top), legs: C(legs) }); g.save(); } })), { label: 'Stäng' }]);
  }

  klubb(r) {
    const g = this.g, b = g.city.biz.find(q => q.id === 'klubb'), own = g.city.S.biz.klubb; r.night = true;
    this.shell(r, 14, 12, '#141018', '#2a1638', { ceil: '#0c0a10', h: 3.6 });
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) this.box(r, -3 + i * .95, -2 + j * .95, .9, .012, .9, ['#ff3f8e', '#3fd8ff', '#ffd23f', '#8a5cff', '#3fff9e'][(i * 3 + j) % 5], false, .002, (i + j) % 2 ? .95 : .35);
    this.box(r, 0, -5.2, 3, 1.1, .8, '#20242c'); this.box(r, 0, -5.2, 2.2, .06, .5, '#3fd8ff', false, 1.1, 1.3); this.person(r, 0, -5.75, { yaw: -Math.PI / 2, top: C('#111'), sex: 0 });
    this.text(r, 'PROPELLERN', 0, 2.8, -5.98, 5, .7, 0, '#1a0a24', '#ff5fd0');
    this.box(r, -5.6, 0, .8, 1.1, 6, '#4a1f3a'); this.box(r, -6.8, 0, .4, 2, 6, '#201018', false); for (let i = 0; i < 16; i++) this.box(r, -6.7, -2.8 + i * .37, .1, .34, .1, ['#3f8a5a', '#b0762f', '#8b0d18', '#d9dcde'][i % 4], false, 1.4, .9);
    this.person(r, -6.2, -1, { yaw: 0, top: C('#e0ddd2'), sex: 1 });
    this.point(r, -4.7, 0, 'Baren', () => g.ui.menu('Baren', 'Vad får det lov att vara?', [{ label: 'En drink', info: '+30 hälsa', price: 90, act: () => { g.P.hp = Math.min(g.P.maxHp, g.P.hp + 30); }, keep: true }, { label: 'Kranvatten', info: 'Gratis, och klokt', act: () => { g.P.hp = Math.min(g.P.maxHp, g.P.hp + 5); g.city.sober(); } }, { label: 'Lagom så' }]));
    this.point(r, 0, .2, 'Dansgolvet', () => g.ui.fade('En timme på dansgolvet', () => { g.day += 1; g.P.hp = Math.min(g.P.maxHp, g.P.hp + 25); g.P.addict = Math.max(0, g.P.addict - .08); }));
    for (let i = 0; i < 9; i++) { const sex = R() < .55 ? 1 : 0; this.person(r, -2.6 + R() * 5, -2 + R() * 4, { sex, dance: R() * 6, escort: i < 3, yaw: R() * 6, top: C(pick(['#b0123f', '#6d1f9c', '#c8156a', '#141418', '#0f6f6a', '#f0ede6'])), look: [R() ** 1.5, R() * .88, sex, i < 3 ? 4 : R() < .3 ? 6 : 0] }); }
    for (const z of [-3, 2.5]) { this.sofa(r, 5, z, 2.6, '#7a1f3a'); this.table(r, 5, z + 1.2, '#20121c'); this.box(r, 5, z + 1.2, .1, .22, .1, '#d9b36a', false, .78, 1); }
    this.guest(r, 4.5, -3, -Math.PI / 2, { sex: 1, top: C('#6d1f9c') }); this.guest(r, 5.6, 2.5, -Math.PI / 2, { sex: 0 });
    this.person(r, 1.6, 5, { yaw: Math.PI / 2, top: C('#0b0b0d'), sex: 0, size: 1.1, look: [.4, .1, 0, 6] });
    this.box(r, 6.2, 5, 1.2, 1, .8, '#3a2c1c'); this.point(r, 5.4, 4.6, own ? 'Kontoret' : 'Kontoret: köp klubben', () => g.city.business(b));
    if (own?.staff?.length) this.point(r, 5, -1.6, 'Loungen', () => g.city.night(b, own, true));
  }

  kallare(r) {
    const g = this.g; r.night = true; this.shell(r, 9, 8, '#3a2a20', '#5a3a2a', { ceil: '#1c1410', h: 2.5 });
    this.table(r, -2, -.5, '#1f6b3a', 2, 1.3); this.table(r, 2, -.5, '#1f6b3a', 2, 1.3);
    this.text(r, 'Tjugoett', -2, 1.7, -3.98, 1.4, .4); this.text(r, 'Tärning', 2, 1.7, -3.98, 1.4, .4);
    for (const x of [-2, 2]) { this.box(r, x, -.5, .25, .08, .18, '#f4efe2', false, .79, 1); this.person(r, x, -1.7, { yaw: -Math.PI / 2, top: C('#101214') }); }
    this.guest(r, -3.2, -.5, 0); this.guest(r, -.8, -.5, Math.PI, { sex: 1 }); this.guest(r, 3.2, -.5, Math.PI);
    this.point(r, -2, .8, 'Spela tjugoett', () => g.night.cellar()); this.point(r, 2, .8, 'Kasta tärning', () => g.night.cellar());
    this.box(r, 3.6, 2.6, 1.6, 1.05, .6, '#4a2c1c'); for (let i = 0; i < 6; i++) this.box(r, 3 + i * .24, 3.6, .09, .28, .09, ['#3f8a5a', '#b0762f', '#8b0d18'][i % 3], false, 1.3, .8);
    this.point(r, 2.4, 2.4, 'Kalle vid disken', () => g.ui.say('Kalle', pick(['Huset vinner i längden. Men längden är lång.', 'Inga namn här nere.', 'Spela för det du har råd att bli av med.']), 5));
  }

  byran(r) {
    const g = this.g, B = g.agency.B; r.night = this.night; this.shell(r, 10, 8, '#8a6a48', '#e8dcd6');
    this.box(r, 0, -2.4, 2.4, 1.05, .8, '#3a1f2e'); this.box(r, .5, -2.4, .5, .32, .05, '#101214', false, 1.05); this.text(r, 'Byrån Silhuett', 0, 2.2, -3.98, 3, .6, 0, '#2a0f1e', '#ffb6e0');
    this.person(r, -.4, -3.2, { yaw: -Math.PI / 2, sex: 1, top: C('#2d3f5e') });
    this.point(r, 0, -1.4, B ? 'Skrivbordet' : 'Fråga om byrån', () => g.agency.menu());
    this.sofa(r, -3.4, .4, 2.4, '#8b0d18'); this.sofa(r, 3.4, .4, 2.4, '#8b0d18'); this.table(r, -3.4, 1.6, '#e8e4da'); this.plant(r, -4.5, -3.4, 1.1); this.plant(r, 4.5, -3.4, 1.1);
    const staff = (B?.staff || []).filter(s => s.busy <= g.day).slice(0, 4);
    staff.forEach((s, i) => this.guest(r, (i % 2 ? 3 : -3.9) + (i > 1 ? .9 : 0), .4, -Math.PI / 2, { ...g.agency.outfit(s), escort: true }));
    if (staff.length) this.point(r, -2.4, 1, 'Prata med personalen', () => g.ui.say(pick(staff).n, pick(g.text.personal[staff[0].mood > 60 ? 'bra' : staff[0].mood > 30 ? 'okej' : 'dåligt']), 5));
  }

  mat(r) {
    const g = this.g, s = g.city.shops.find(q => q.id === r.arg), n = [...r.arg].reduce((a, c) => a + c.charCodeAt(0), 0);
    const [floor, wall, accent] = [['#8a8378', '#e6d8b8', '#8e1f1c'], ['#6b4a2f', '#cfe0d0', '#2f6a3a'], ['#4a4e54', '#f0e6d0', '#c2562b'], ['#7a5a3a', '#d8dde6', '#23467a']][n % 4];
    r.night = this.night; this.shell(r, 10, 9, floor, wall, { tile: '#d8d0c0' });
    this.box(r, 0, -2.9, 4.5, 1.05, .8, accent); this.box(r, 0, -2.9, 4.6, .05, .9, '#e8e4da', false, 1.05); this.box(r, 2.8, -3.9, 1.6, 1.4, 1, '#8a4a32'); this.box(r, 2.8, -3.38, .9, .5, .05, '#ff8a30', false, .5, 1.2);
    this.text(r, s.name, 0, 2.55, -4.48, 4.6, .55, 0, accent); this.text(r, 'Kaffe och bulle  35\nKorv med bröd  45\nDagens rätt  120', -3.6, 1.6, -4.48, 2.4, 1.1);
    this.person(r, 0, -3.8, { yaw: -Math.PI / 2, top: C('#e0ddd2'), sex: n % 2 });
    this.point(r, 0, -1.9, 'Beställ', () => g.city.mat(s));
    for (const [x, z] of [[-3, .2], [3, .2], [-3, 2.6]]) { this.table(r, x, z); this.chair(r, x - .85, z, accent); this.chair(r, x + .85, z, accent); if (R() < .8) this.guest(r, x - .85, z, 0); if (R() < .5) this.guest(r, x + .85, z, Math.PI); }
    this.box(r, 4.5, 2.6, .7, 1.9, .9, '#20124a'); this.box(r, 4.14, 2.6, .02, .5, .6, '#ffd23f', false, 1.1, 1.2);
    this.point(r, 3.7, 2.6, 'Enarmad bandit, 50 kr', () => this.slots());
  }
  slots() {
    const g = this.g; if (g.P.money < 50) return g.toast('Det kostar 50 kr'); g.money(-50);
    const S = ['körsbär', 'klöver', 'klocka', 'sjua'], a = pick(S), b = pick(S), c = pick(S), win = a === b && b === c ? (a === 'sjua' ? 1500 : 500) : a === b || b === c ? 50 : 0; if (win) g.money(win);
    g.ui.say('Automaten', `${a} · ${b} · ${c}${win ? `. Du får ${kr(win)}!` : '. Ingen vinst.'}`, 3);
  }

  klader(r) {
    const g = this.g, s = g.city.shops.find(q => q.id === r.arg); r.night = this.night; this.shell(r, 9, 8, '#9a7a5a', '#dfe6e0');
    for (const x of [-2.6, 0, 2.6]) { this.box(r, x, -.4, .08, 1.5, 2.6, '#8f9498', false); r.solids.push([x, -.4, .6, 2.6, 1.5]); for (let i = 0; i < 9; i++) this.box(r, x, -1.5 + i * .28, .55, .8, .1, ['#20242c', '#6d2a2a', '#4a5a3a', '#c4bfb2', '#b0762f', '#1f6f8b', '#7b4b8a'][(i + x * 2 + 10 | 0) % 7], false, .65); }
    this.box(r, 3.4, -3.2, 1.6, 1, .8, '#6b4a2f'); this.person(r, 3.4, -3.75, { yaw: -Math.PI / 2, sex: 1 }); this.box(r, -3.6, -3.9, 1.2, 2.2, .06, '#bcd4de', false, 0, 1);
    this.text(r, s.name, 0, 2.5, -3.98, 4.2, .5, 0, '#2f4a40');
    this.point(r, 3.4, -2.2, 'Kassan', () => g.city.klader(s)); this.point(r, -3.6, -3.1, 'Spegeln', () => g.ui.say('Kim', pick(['Inte illa.', 'Jag har sett värre.', 'Det där är en ny människa.']), 4)); this.point(r, -1.3, -.4, 'Rota bland kläderna', () => { if (g.time < (this.found || 0)) return g.toast('Inget mer i fickorna just nu'); this.found = g.time + 240; if (R() < .4) { const n = 20 + (R() * 280 | 0); g.money(n); g.toast(`${kr(n)} i en glömd ficka`); } else g.toast('Bara gamla bussbiljetter'); });
  }

  vapen(r) {
    const g = this.g, s = g.city.shops.find(q => q.id === r.arg); r.night = true; this.shell(r, 8, 10, '#4a4a48', '#6a6a62', { ceil: '#2a2a28', h: 2.6 });
    this.box(r, -2, -.5, 2.6, 1, .7, '#3a2c1c'); this.person(r, -2, -1.25, { yaw: -Math.PI / 2, top: C('#3a4a2a'), sex: 0, look: [.3, .2, 0, 6] });
    this.box(r, -3.9, -2, .1, 1.4, 2.4, '#2a1c12', false, .8); for (let i = 0; i < 6; i++) this.box(r, -3.82, -2.9 + i * .36, .06, .08 + (i % 2) * .5, .26, '#15161a', false, 1.1 + (i % 3) * .3);
    this.point(r, -2, .5, 'Disken', () => g.city.vapen(s));
    for (const x of [.8, 2, 3.2]) { this.box(r, x, -4.7, .7, .7, .05, '#f4efe2', false, 1, 1); this.box(r, x, -4.66, .42, .42, .02, '#c4161c', false, 1.14, 1); this.box(r, x, -4.64, .14, .14, .02, '#f4efe2', false, 1.28, 1); }
    this.box(r, 2, .2, 3.4, 1, .25, '#5a4a3a'); this.text(r, 'Skjutbana', 2, 2.2, -4.98, 2, .4);
    this.point(r, 2, 1, 'Skjutbanan, 100 kr', () => this.range());
  }
  /** Fem skott. Klicka när siktet är i mitten. */
  range(shot = 1, score = 0) {
    const g = this.g; if (shot === 1) { if (g.P.money < 100) return g.toast('Det kostar 100 kr'); g.money(-100); }
    const aims = [['Sikta noga', .75, 10], ['Snabbt skott', .5, 14], ['Chansa mot mitten', .25, 30]];
    const items = aims.map(([label, p, pts]) => ({ label, info: `${pts} poäng vid träff`, keep: true, act: () => { const hit = R() < p; const s = score + (hit ? pts : 0); g.sound.ui(hit ? 'money' : 'tick'); if (shot < 5) return this.range(shot + 1, s); const prize = s >= 90 ? 600 : s >= 60 ? 250 : s >= 45 ? 100 : 0; if (prize) g.money(prize); g.ui.swap('Skjutbanan', `${s} poäng.${prize ? ` Du vinner ${kr(prize)}.` : ' Ingen vinst. 45 poäng ger pengarna tillbaka.'}`, [{ label: 'Klar' }]); } }));
    if (shot === 1) g.ui.menu('Skjutbanan', `Skott ${shot} av 5`, items); else g.ui.swap('Skjutbanan', `Skott ${shot} av 5 · ${score} poäng`, items);
  }

  gym(r) {
    const g = this.g, P = g.P; r.night = this.night; this.shell(r, 11, 9, '#2f3236', '#c8d0d6', { ceil: '#d8dce0' });
    for (const z of [-2.5, 0, 2.5]) { this.box(r, -3.4, z, 1.8, .45, .6, '#20242c'); this.box(r, -4.2, z, .1, 1.2, .1, '#8f9498', false); this.box(r, -4.2, z, .08, .08, 1.5, '#c0c4c8', false, 1.15); for (const s of [-1, 1]) this.box(r, -4.2, z + s * .68, .1, .42, .08, '#101214', false, .98); }
    for (const z of [-2.5, -.8]) { this.box(r, 3.6, z, 1.7, .25, .8, '#101214'); this.box(r, 4.4, z, .1, 1.3, .7, '#8f9498', false); }
    this.box(r, 0, -3.9, 2.4, 1, .5, '#8e1f1c'); for (let i = 0; i < 7; i++) this.box(r, -.9 + i * .3, -3.9, .2, .2, .2, '#15161a', false, 1);
    this.text(r, 'JÄRNVERKET', 0, 2.5, -4.48, 4, .55, 0, '#111', '#ffcc33');
    this.person(r, -2.3, -2.5, { yaw: Math.PI, sex: 1, top: C('#c8156a') }); this.person(r, 2.4, -.8, { yaw: 0, sex: 0, top: C('#1f6f8b'), size: 1.1 }); this.person(r, 1, 2, { dance: 2, yaw: 2, top: C('#3b3b3f') });
    this.point(r, -2.3, 0, 'Träna styrka, 150 kr', () => { if (P.money < 150) return g.toast('Det kostar 150 kr'); if (g.day < (P.trained || 0)) return g.toast('Musklerna behöver vila till i morgon'); g.money(-150); g.ui.fade('Ett tungt pass', () => { P.trained = g.day + 12; P.maxHp = Math.min(200, P.maxHp + 5); P.hp = P.maxHp; g.day += 1; g.toast(`Maxhälsa ${P.maxHp}`); g.save(); }); });
    this.point(r, 2.4, -2.5, 'Löpbandet', () => g.ui.fade('En halvtimme på löpbandet', () => { g.day += .5; P.addict = Math.max(0, P.addict - .15); g.city.sober(); g.toast('Huvudet klarnar'); }));
  }

  salong(r) {
    const g = this.g; r.night = this.night; this.shell(r, 8, 7, '#d8d0c8', '#e9c9c4', { tile: '#8a7a70' });
    for (const x of [-2.2, 0, 2.2]) { this.box(r, x, -3.45, 1.1, 1.2, .05, '#bcd4de', false, .9, 1); this.box(r, x, -3.2, 1.3, .08, .4, '#4a3424', false, .85); this.box(r, x, -2.2, .7, .55, .7, '#20242c'); this.box(r, x, -1.88, .7, 1.1, .12, '#20242c', false); }
    this.text(r, 'Salong Saxen', 0, 2.55, -3.48, 3.4, .5, 0, '#4a1f2a');
    this.guest(r, -2.2, -2.2, Math.PI / 2, { sex: 1 }); this.person(r, -1.4, -2.2, { yaw: Math.PI, sex: 1, top: C('#141418') }); this.sofa(r, 2.6, 2.4, 1.8, '#6d2a4a', 1); this.plant(r, -3.4, 2.8, 1);
    const cut = (label, hair, long, price) => ({ label, price, act: () => g.ui.fade('Saxen går varm', () => { const l = [...g.me.look]; l[1] = hair; l[2] = long; g.me.look = g.city.S.hair = l; g.save(); }) });
    this.point(r, 0, -1.2, 'Klipp dig', () => g.ui.menu('Salong Saxen', 'Vad ska vi göra i dag?', [cut('Kort och mörkt', .08, 0, 250), cut('Kort och brunt', .35, 0, 250), cut('Långt och blont', .85, 1, 450), cut('Långt och rött', .6, 1, 450), { label: 'Bara titta' }]));
  }

  bank(r) {
    const g = this.g; r.night = this.night; this.shell(r, 12, 10, '#8a8a90', '#e6e2d8', { tile: '#c8c4bc', h: 3.4 });
    this.box(r, -1, -2.4, 6, 1.1, .8, '#4a3424'); for (const x of [-4, -2.5, -1, .5, 2]) this.box(r, x, -2.4, .06, .9, .06, '#c0c4c8', false, 1.15); this.box(r, -1, -2.4, 6, .08, .1, '#c0c4c8', false, 2.05);
    for (const x of [-3, 0]) this.person(r, x, -3.2, { yaw: -Math.PI / 2, sex: x ? 1 : 0, top: C('#23364f') });
    this.box(r, 4.2, -4.6, 2.4, 2.7, .5, '#6f7579'); this.box(r, 4.2, -4.3, 1.5, 1.5, .08, '#c0c4c8', false, .6); this.box(r, 4.2, -4.22, .5, .12, .08, '#d9c27a', false, 1.3, 1);
    this.text(r, 'Skarpnäcksbanken', -1, 2.8, -4.98, 4.5, .55, 0, '#0f2a4a'); this.sofa(r, -4.4, 2.6, 2, '#23364f', 1); this.plant(r, 5.2, 4, 1.2);
    this.box(r, 3.4, 2.6, .7, 1.4, .5, '#2f3236'); this.point(r, 3.4, 1.8, 'Uttagsautomaten', () => g.ui.say('Automaten', `Saldo i fickan: ${kr(g.P.money)}. Banken vet inget om resten.`, 4));
    this.point(r, -1, -1.3, 'Kassan', () => g.ui.say('Kassörskan', pick(['Har du legitimation?', 'Kontanter av okänt ursprung tar vi inte emot.', 'Kön börjar där borta.']), 4));
  }
  livs(r) {
    const g = this.g, P = g.P; r.night = this.night; this.shell(r, 11, 9, '#b8b4aa', '#f0eee6', { tile: '#d8d4ca' });
    for (const x of [-2.8, 0, 2.8]) { this.box(r, x, -.6, .7, 1.5, 3.4, '#8f9498'); for (let i = 0; i < 11; i++) for (const s of [-1, 1]) this.box(r, x + s * .38, -2.1 + i * .3, .06, .25, .22, ['#c4161c', '#e8a317', '#3f8a5a', '#23467a', '#e0ddd2'][(i + (x > 0) + (s > 0)) % 5], false, .45 + (i % 3) * .4, .9); }
    this.box(r, 4, 2.6, 1.6, 1, .7, '#3f6a4a'); this.person(r, 4.6, 3.4, { yaw: Math.PI / 2, sex: 1 }); this.text(r, 'Skarpnäcks Livs', 0, 2.5, -4.48, 4, .55, 0, '#1f4a2a');
    this.guest(r, -4.6, 3, 0, { kind: 'stand', pose: 0 }); this.person(r, 1.4, -2, { yaw: 1.2 });
    const eat = (label, price, hp) => ({ label, price, info: `+${hp} hälsa`, off: P.hp >= P.maxHp, act: () => { P.hp = Math.min(P.maxHp, P.hp + hp); }, keep: true });
    this.point(r, 3, 2, 'Kassan', () => g.ui.menu('Skarpnäcks Livs', 'Kort och gott.', [eat('Smörgås', 30, 15), eat('Färdigrätt', 65, 40), { label: 'Triss, 30 kr', price: 30, act: () => { const w = R() < .02 ? 2000 : R() < .2 ? 60 : 0; if (w) g.money(w); g.toast(w ? `Vinst: ${kr(w)}` : 'Nitlott'); }, keep: true }, { label: 'Tack och hej' }]));
  }
  bibliotek(r) {
    const g = this.g; r.night = this.night; this.shell(r, 11, 9, '#8a6a48', '#dcd4c4');
    for (const x of [-4.6, -2.6, 2.6, 4.6]) { this.box(r, x, -2.2, .5, 2.2, 3, '#6b4a2f'); for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) for (const s of [-1, 1]) this.box(r, x + s * .27, -3.55 + i * .24, .05, .3 + (i % 3) * .05, .18, ['#8b0d18', '#23467a', '#3f6a4a', '#b0762f', '#3b3b3f'][(i * 3 + j) % 5], false, .12 + j * .52, .85); }
    for (const x of [-1.6, 1.6]) { this.table(r, x, 1.4, '#a47c52', 1.6, .9); this.chair(r, x, 2.3, '#4a5a3a'); this.box(r, x, 1.3, .25, .35, .25, '#2f6a4a', false, .78, .9); }
    this.guest(r, -1.6, 2.3, Math.PI / 2); this.box(r, 3.8, 3, 1.4, 1.05, .6, '#4a3424'); this.person(r, 3.8, 3.7, { yaw: Math.PI / 2, sex: 1, top: C('#7b4b8a') });
    this.text(r, 'Biblioteket', 0, 2.4, -4.48, 2.6, .5, 0, '#3a2a1c');
    this.point(r, -2, -.4, 'Läs en stund', () => g.ui.fade('En timme med en bra bok', () => { g.day += 1; g.P.addict = Math.max(0, g.P.addict - .05); g.P.hp = Math.min(g.P.maxHp, g.P.hp + 10); }));
    this.point(r, 3, 2.4, 'Bibliotekarien', () => g.ui.say('Bibliotekarien', pick(['Flygfältet lades ned innan husen byggdes. Gatorna har namn efter flyget.', 'Tegelstaden byggdes på 1980-talet. Gå och titta på portarna.', 'Tystnad, tack. Även för folk i din bransch.', 'Flaten är fin i gryningen. Det säger alla som inte sover.']), 6));
  }
  pantbank(r) {
    const g = this.g; r.night = this.night; this.shell(r, 8, 7, '#5a4632', '#8a7a5c', { h: 2.8 });
    this.box(r, -.6, -1.2, 3.6, 1, .7, '#3a2c1c'); this.box(r, -.6, -1.2, 3.4, .3, .5, '#bcd4de', false, 1, .8); this.person(r, -.6, -2, { yaw: -Math.PI / 2, sex: 0, top: C('#6b6355'), look: [.2, .5, 0, 0] });
    for (let i = 0; i < 4; i++) this.box(r, -3.7, -2.6 + i * 1.3, .4, .06, 1, '#3a2c1c', false, 1.4), this.box(r, -3.68, -2.6 + i * 1.3, .25, .3, .3, ['#d9c27a', '#c0c4c8', '#8b0d18', '#23467a'][i], false, 1.47, .9);
    this.box(r, 3.2, -2.6, 1, 1.6, .7, '#2f3236'); this.text(r, 'Pantbanken Kronan', 0, 2.3, -3.48, 3.4, .45, 0, '#3a1a10', '#ffd88a');
    this.point(r, -.6, -.2, 'Disken', () => { const n = g.city.drugs(); g.ui.menu('Pantbanken', 'Kassaskåpet tar allt, utom det som luktar.', [{ label: 'Pantsätt klockan', right: '+400 kr', off: !!g.city.S.pawn, act: () => { g.city.S.pawn = true; g.money(400); } }, { label: 'Lös ut klockan', price: 550, off: !g.city.S.pawn, act: () => { g.city.S.pawn = false; } }, { label: n ? 'Han vill inte se dina påsar' : 'Gå', act: () => {} }]); });
  }
  vard(r) {
    const g = this.g, P = g.P; r.night = false; this.shell(r, 11, 9, '#b8c4c4', '#eef2f2', { tile: '#c8d4d4' });
    this.box(r, -2.6, -2.6, 3, 1.1, .8, '#3f8a8a'); this.person(r, -2.6, -3.4, { yaw: -Math.PI / 2, sex: 1, top: C('#e8ecec') });
    for (let i = 0; i < 4; i++) { this.chair(r, -4.6, -.4 + i * .8, '#3f6a8a'); if (i % 2) this.guest(r, -4.6, -.4 + i * .8, 0, { sex: i > 2 ? 1 : 0 }); }
    this.box(r, 3.4, -2.8, 2.2, .7, 1, '#e8ecec'); this.box(r, 3.4, -3.2, 2.2, .2, .3, '#ffffff', false, .7); this.box(r, 1.9, -3, .1, 1.8, .1, '#8f9498', false); this.person(r, 3.6, -1.6, { yaw: Math.PI / 2, sex: 0, top: C('#e8ecec') });
    this.text(r, 'Vårdcentralen', 0, 2.5, -4.48, 3.4, .55, 0, '#0f5a5a');
    this.point(r, -2.6, -1.4, 'Receptionen', () => g.ui.menu('Vårdcentralen', 'Kölappen säger 47.', [{ label: 'Bli omplåstrad', price: 200, off: P.hp >= P.maxHp, act: () => { P.hp = P.maxHp; g.day += .5; } }, { label: 'Prata om beroendet', info: 'Gratis. Minskar suget.', off: P.addict < .1, act: () => g.ui.fade('Ett långt samtal', () => { g.day += 1; P.addict = Math.max(0, P.addict - .5); g.city.sober(); }) }, { label: 'Gå' }]));
  }
  polis(r) {
    const g = this.g; r.night = this.night; this.shell(r, 10, 8, '#6a6f74', '#cfd8e0');
    this.box(r, -1, -2, 4, 1.15, .7, '#1f3f7a'); this.box(r, -1, -2, 4, .08, .8, '#e8e4da', false, 1.15); this.person(r, -1.8, -2.8, { yaw: -Math.PI / 2, sex: 0, top: C('#14213d'), look: [.1, .2, 0, 2] }); this.person(r, .4, -2.8, { yaw: -Math.PI / 2, sex: 1, top: C('#14213d'), look: [.1, .6, 1, 2] });
    this.text(r, 'POLIS', -1, 2.4, -3.98, 2, .6, 0, '#0f2a6a', '#ffffff'); this.text(r, 'Efterlysta\n? ? ?', 3.4, 1.7, -3.98, 1.4, 1, 0, '#d8cca8', '#222222');
    for (let i = 0; i < 3; i++) this.chair(r, 4.3, .2 + i * .8, '#23364f'); this.guest(r, 4.3, 1, Math.PI);
    this.point(r, -1, -1, 'Disken', () => g.ui.menu('Polisen', 'Vad gäller det?', [{ label: 'Betala gamla böter', info: 'Sänker polisens intresse för byrån', price: 1500, off: !(g.agency.B?.heat > 5), act: () => { g.agency.B.heat = Math.max(0, g.agency.B.heat - 30); } }, { label: 'Fråga vad de vet', act: () => { const top = g.city.areaHeat?.() ?? null; g.ui.say('Polisen', top || 'Vi har ögonen på gathörnen. Mer säger jag inte.', 5); } }, { label: 'Inget, hej då' }]));
  }
  lager(r) {
    const g = this.g, b = g.city.biz.find(q => q.id === 'lager'); r.night = true; this.shell(r, 14, 12, '#5a5a56', '#6a6f68', { ceil: '#3a3a38', h: 4 });
    for (const [x, z, w, d, h] of [[-4, -3, 2.4, 1.2, 2], [0, -3, 2.4, 1.2, 1.6], [4, -1, 1.2, 2.4, 2.2], [-2, .8, 2.4, 1.2, 1.8], [2, 2.4, 2.4, 1.2, 1.5], [-5.4, 2, 1.2, 2.4, 2.4]]) { this.box(r, x, z, w, h, d, '#7a5a34'); this.box(r, x, z, w + .04, .12, d + .04, '#4a3420', false, h * .5); }
    this.box(r, 5.6, -4.6, 2, 1, 1, '#3a3632'); this.point(r, 5.4, -3.4, 'Kontoret', () => g.city.business(b));
  }
  labb(r) {
    const g = this.g, b = g.city.biz.find(q => q.id === 'labb'); r.night = true; this.shell(r, 10, 9, '#4a5052', '#b8c0b8', { tile: '#565c5e' });
    for (const x of [-3, 0, 3]) { this.box(r, x, -2.6, 2.2, .9, .9, '#8f9498'); for (let i = 0; i < 4; i++) { const col = ['#5ad0a0', '#d060c0', '#e0c040', '#60a0e0'][(i + (x | 0) + 8) % 4]; this.box(r, x - .7 + i * .45, -2.6, .22, .3, .22, col, false, .9, 1.1); this.box(r, x - .7 + i * .45, -2.6, .06, .2, .06, '#dfe6ea', false, 1.2, 1); } }
    this.box(r, -3.8, .8, 1.2, 1.8, 1.2, '#6f7579'); this.box(r, 3.8, .8, 1.2, 1.4, 1.2, '#3f6a5a');
    this.box(r, 3.6, 3, 1.4, 1, .7, '#3a3632'); this.point(r, 2.6, 2.6, 'Kontoret', () => g.city.business(b));
  }
}
