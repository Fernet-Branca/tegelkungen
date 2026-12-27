// Folk reagerar på det som händer: stannar och tittar, filmar, ropar efter hjälp, hoppar undan och säger ifrån.
import { POSE } from './people.js';

const R = Math.random, pick = a => a[R() * a.length | 0];
// r: inom den radien springer folk (sköts av life.scare), see: så långt bort man går dit och tittar, sec: hur länge
const KIND = { brand: { see: 55, keep: 13, sec: 30 }, explosion: { see: 80, keep: 22, sec: 18 }, ras: { see: 70, keep: 16, sec: 30 }, krock: { see: 30, keep: 7, sec: 12 }, skadad: { see: 30, keep: 4, sec: 20 }, lagning: { see: 25, keep: 8, sec: 15 } };

export class Reactions {
  constructor(g) { this.g = g; this.events = []; this.t = 0; this.said = 0; this.bumped = 0; }
  reset() { this.events = []; for (const p of this.g.life.folk) this.release(p); }
  say(p, key, sec = 3) {
    const g = this.g, list = g.text.reaktioner?.[key]; if (!list || Math.hypot(p.x - g.pos.x, p.z - g.pos.z) > 30) return;
    g.ui.bubble(p, pick(list), sec); if (g.time > this.said) { this.said = g.time + 1.2; g.sound.voice('prat', p, p.sex ? 1.6 : 1); }
  }
  /** Något har hänt på en plats. */
  event(kind, x, z) {
    const g = this.g, K = KIND[kind]; if (!K) return;
    if (this.events.some(e => e.kind === kind && Math.hypot(e.x - x, e.z - z) < 12 && g.time - e.at < 6)) return;
    this.events.push({ kind, x, z, at: g.time });
    let n = 0;
    for (const p of g.life.folk) {
      if (p.kind === 'free' || p.hp <= 0 || p.hide || p.watch) continue; const d = Math.hypot(p.x - x, p.z - z); if (d > K.see || R() > .65) continue;
      // först när faran är förbi (p.flee) går man fram och tittar
      p.watch = { kind, x, z, keep: K.keep * (.8 + R() * .5), until: g.time + K.sec * (.7 + R() * .6), film: R() < .35, talk: g.time + 1 + R() * 6 }; if (++n > 14) break;
    }
  }
  release(p) { if (!p.watch) return; p.watch = null; if (p.pose === POSE.AIM) p.pose = 0; }
  /** Styr den som tittar. Sant om personen inte ska gå sin vanliga väg. */
  watch(p, dt) {
    const g = this.g, w = p.watch; if (g.time > w.until) { this.release(p); return false; }
    if (p.flee > g.life.t) return false;
    const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz) || 1; if (p.kind === 'bike' || p.mate?.kind === 'bike') return false;
    p.yaw = Math.atan2(-dz, dx);
    if (p.kind === 'walk' || p.kind === 'run') {
      const step = d > w.keep ? 1.7 : d < w.keep - 2.5 ? -1.2 : 0, nx = p.x + dx / d * step * dt, nz = p.z + dz / d * step * dt;
      if (step && !g.life.indoors(nx + dx / d * .5 * Math.sign(step), nz + dz / d * .5 * Math.sign(step))) { p.x = nx; p.z = nz; p.y = g.ground.height(nx, nz); p.gait = Math.abs(step) / 1.3; p.phase += Math.abs(step) * dt * 4.6; p.pose = 0; }
      else { p.gait = 0; p.pose = w.film && d < w.keep + 8 ? POSE.AIM : 0; }
    }
    if (g.time > w.talk) { w.talk = g.time + 6 + R() * 10; this.say(p, w.film && R() < .4 ? 'filmar' : w.kind); }
    return p.kind === 'walk' || p.kind === 'run';
  }

  update(dt) {
    const g = this.g, L = g.life, me = g.pos;
    for (let i = this.events.length; i-- > 0;) if (g.time - this.events[i].at > 30) this.events.splice(i, 1);
    if ((this.t -= dt) < 0) { // pågående bränder och skadade som ligger kvar drar folk
      this.t = 4; const f = g.fire.fires[0]; if (f) this.event('brand', f.x, f.z);
      const hurt = L.folk.find(p => p.hp <= 0 && !p.hide && !p.seen && Math.hypot(p.x - me.x, p.z - me.z) < 60); if (hurt) { hurt.seen = true; this.event('skadad', hurt.x, hurt.z); }
    }
    const speed = g.car ? Math.abs(g.car.v) : Math.hypot(g.vel.x, g.vel.z);
    for (const p of L.folk) {
      if (p.hp <= 0 || p.hide || p.kind === 'free' || p.flee > L.t) continue; const dx = p.x - me.x, dz = p.z - me.z; if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
      const d = Math.hypot(dx, dz);
      if (!g.car && d < .75 && speed > 2.5 && g.time > this.bumped) { this.bumped = g.time + 2; this.say(p, speed > 5 ? 'knuffad' : 'knuff'); p.x += dx / (d || 1) * .3; p.z += dz / (d || 1) * .3; }
      else if (g.car && d < 3.2 && d > 1.2 && speed > 7 && !(p.near > g.time)) { p.near = g.time + 6; this.say(p, 'bil'); p.x += dx / d * .7; p.z += dz / d * .7; }
      else if (!g.car && d < 4 && g.fight.kick > .5 && !(p.near > g.time)) { p.near = g.time + 6; this.say(p, 'skott'); }
    }
  }
}
