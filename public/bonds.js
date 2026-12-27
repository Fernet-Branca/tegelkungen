// Det som knyter ihop stan: ryktet, samtalen från dina anställda, förhandlingar med rivalerna och grannar som
// varnar eller tjallar. Allt som sägs ligger i text/stan.json.
import { DISTRICTS } from './city.js';
import { kr } from './ui.js';

const R = Math.random, pick = a => a[R() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);

export class Bonds {
  constructor(g) { this.g = g; this.T = null; this.call = null; this.next = 200; this.said = 0; fetch('text/stan.json').then(r => r.json()).then(j => { this.T = j; }); }
  get rep() { return this.g.empire.S.rep ?? 50; }
  add(n) { const S = this.g.empire.S, was = this.tier(); S.rep = clamp((S.rep ?? 50) + n, 0, 100); const now = this.tier(); if (was && now && now[1] !== was[1]) this.g.toast(`Ditt rykte: ${now[1]}`); }
  tier() { return this.T?.rykte.find(t => this.rep >= t[0]); }
  label() { return `Rykte: ${this.tier()?.[1] || ''} (${this.rep | 0})`; }
  /** Vad värvning och fred kostar: dyrare för den som är illa omtyckt. */
  price(n) { return Math.round(n * (1.3 - this.rep * .006) / 10) * 10; }
  /** Säljarna får bättre betalt när folk litar på dig. */
  get sales() { return .9 + this.rep * .002; }
  get shunned() { return this.rep < 15; }

  crime(kind, victim) {
    if (!victim || victim.team === 'gang' || victim.team === 'tjuv' || victim.shamed === kind) return;
    const n = { mord: -10, polismord: -8, misshandel: -2 }[kind]; if (!n) return; victim.shamed = kind; this.add(n);
  }

  // ---- grannar
  friends() { const g = this.g; return g.social.folk.filter(f => { const r = g.P.rel?.[f.id]; return r && r.p >= 40 && !(r.grudge > g.social.today) && !(r.away > g.social.today); }); }
  /** En vän hör av sig i förväg. Ger sant om någon gjorde det. */
  warn(kind, place) { const f = this.friends(); if (!f.length || !this.T) return false; const who = pick(f); this.g.ui.say(who.namn, fill(pick(this.T[kind]), { plats: place }), 6); return true; }
  /** Varje timme: den som har något otalt med dig kan gå till polisen. */
  work(h) {
    const g = this.g; if (!this.T) return;
    for (const f of g.social.folk) {
      const r = g.P.rel?.[f.id]; if (!(r?.grudge > g.social.today) || R() > h * .12) continue;
      const biz = Object.keys(g.city.S.biz), S = g.empire.S, seller = S.crew.find(q => q.role === 'saljare' && !q.jail);
      if (biz.length) g.city.raid = pick(biz); else if (seller) S.heat[seller.area] = (S.heat[seller.area] || 0) + 25; else continue;
      r.grudge = 0; g.ui.say('Telefonen', fill(this.T.tips_polis, { namn: f.namn }), 6); return;
    }
  }

  // ---- samtal från folket
  ring(kind, q) {
    const g = this.g, T = this.T; if (!T || this.call) return false;
    const c = g.city.gangs[q.area].pos; this.call = { kind, q, at: [c[0], c[1]], t: 180, men: [] };
    g.sound.ui('start'); g.ui.say(q.name, T[kind].ring, 7); if (!g.story.cur) g.setGoal(c[0], c[1], fill(T[kind].mål, { namn: q.name })); g.city.cache = g.city.list(); return true;
  }
  end(ok, line) {
    const g = this.g, C = this.call; this.call = null; for (const p of C.men) p.keep = false; if (!g.story.cur) g.setGoal(null);
    C.q.loyal = clamp(C.q.loyal + (ok ? 12 : -15), 0, 100); this.add(ok ? 3 : -4); if (line) g.ui.say(C.q.name, line, 6); g.sound.ui(ok ? 'win' : 'fail'); g.city.cache = g.city.list();
  }
  answer() {
    const g = this.g, C = this.call, T = this.T[C.kind], q = C.q;
    if (C.kind === 'polis') { g.money(Math.round(q.cash)); q.cash = 0; g.empire.S.heat[q.area] = Math.max(0, (g.empire.S.heat[q.area] || 0) - 30); return this.end(true, T.tack); }
    g.ui.menu(q.name, fill(T.fråga, { kr: kr(500) }), [{ label: T.ja, price: 500, act: () => this.end(true, T.tack) }, { label: T.nej, act: () => this.end(false, T.surt) }]);
  }

  // ---- förhandling när någon går på dina hörn
  parleyPrice(area) { return this.price(1500 + (this.g.city.S.power[area] || 40) * 20); }
  parley() {
    const g = this.g, A = g.empire.attack; if (!A || !this.T) return; const D = DISTRICTS[A.area], T = this.T.förhandla;
    g.ui.menu(D.gang, fill(T.fråga, { plats: D.name }), [
      { label: T.ja, price: this.parleyPrice(A.area), act: () => { (g.empire.S.truce ||= {})[A.area] = g.day + 24; for (const p of A.men) { p.keep = false; p.neutral = true; p.foe = null; } g.empire.attack = null; if (!g.story.cur) g.setGoal(null); this.add(3); g.ui.say(D.gang, T.avtal, 5); g.city.cache = g.city.list(); } },
      { label: T.nej, act: () => { g.ui.say(D.gang, T.bråk, 3); g.empire.fight(A); } }]);
  }

  marks() {
    const g = this.g, o = [], C = this.call, A = g.empire.attack; if (!this.T) return o;
    if (C && C.kind !== 'bråk') o.push([C.at[0], C.at[1], '#ff9f43', '!', fill(this.T[C.kind].mål, { namn: C.q.name }), { act: () => this.answer() }]);
    if (C?.kind === 'bråk') o.push([C.at[0], C.at[1], '#ff9f43', '!', fill(this.T.bråk.mål, { namn: C.q.name }), {}]);
    // deras talesperson går att prata med tills det smäller
    if (A && !A.fought) { const m = A.men[0], at = m ? [m.x, m.z] : g.city.gangs[A.area].pos, D = DISTRICTS[A.area]; o.push([at[0], at[1], '#ff9f43', '!', fill(this.T.förhandla.mål, { gäng: D.gang }), { act: () => this.parley() }]); }
    return o;
  }

  reset() { this.call = null; this.next = 200; }

  update(dt) {
    const g = this.g, E = g.empire, C = this.call;
    if (C) {
      const d = Math.hypot(g.pos.x - C.at[0], g.pos.z - C.at[1]), T = this.T[C.kind];
      if (!E.S.crew.includes(C.q) || C.q.jail) { this.call = null; for (const p of C.men) p.keep = false; if (!g.story.cur) g.setGoal(null); return; }
      if (C.kind === 'bråk' && !C.men.length && d < 60) C.men.push(g.fight.spawn(...g.inSight(C.at, 5, 1.7), { team: 'tjuv', weapon: 'bat', hp: 70, keep: true, cash: 200 }));
      if (C.men.length && C.men.every(p => p.hp <= 0)) return this.end(true, T.tack);
      if ((C.t -= dt) < 0 && d > 30) {
        if (C.kind === 'bråk') { C.q.cash = 0; C.q.stock = {}; } else if (C.kind === 'polis') E.arrest(C.q);
        this.end(false, T.sent);
      }
      return;
    }
    if (!E.open || g.story.cur || g.police.stars || g.city.trouble || E.attack || g.rooms.cur || (this.next -= dt) > 0) return;
    this.next = 240 + R() * 240;
    const q = pick(E.S.crew.filter(p => !p.jail && (p.role === 'saljare' || p.role === 'vakt'))); if (!q) return;
    this.ring(q.role === 'saljare' && q.cash > 200 && R() < .5 ? 'polis' : q.role === 'saljare' && R() < .5 ? 'bråk' : 'förskott', q);
  }

  /** Folk på gatan visar vad de tycker. */
  greet(p) { if (this.g.final.king && this.g.final.T) { this.g.ui.bubble(p, pick(this.g.final.T.kung)); return true; } const t = this.tier(); if (!t?.[2].length) return false; this.g.ui.bubble(p, pick(t[2])); return true; }
}
