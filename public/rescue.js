// Brandkår och ambulans: åker ut när något brinner eller någon ligger skadad.
import * as THREE from 'three';
import { body, drive } from './drive.js';
import { POSE } from './people.js';

const R = Math.random;
const FIRE = 15, AMBULANCE = 11;

export class Rescue {
  constructor(g) { this.g = g; this.calls = []; this.wait = { brand: 0, ambulans: 0 }; }
  clear() { for (const c of this.calls) { this.dismiss(c); this.remove(c.van); } this.calls = []; }

  send(kind, at) {
    const g = this.g, L = g.life, [x, z] = at, spots = L.roads.spots.filter(q => q[2].k !== 'motorway' && q[2].k !== 'service');
    const by = d => spots.reduce((a, q) => { const v = Math.abs(Math.hypot(q[0] - x, q[1] - z) - d); return v < a[0] ? [v, q] : a; }, [1e9, spots[0]])[1];
    const stop = by(0), start = by(110), p = L.on(start[2], start[3]), brand = kind === 'brand';
    const van = body({ k: brand ? FIRE : AMBULANCE, x: p[0], y: p[1], z: p[2], yaw: Math.atan2(-p[4], p[3]), color: new THREE.Color(brand ? '#b51212' : '#e8d21d'), v: 0, keep: true, mission: true, locked: true, ai: 'last', driver: true, patrol: false, immortal: true, siren: true });
    L.units.push(van);
    const c = { kind, van, at: [x, z], to: [stop[0], stop[1]], state: 'kör', t: 0, men: [] }; this.calls.push(c);
    if (Math.hypot(g.pos.x - x, g.pos.z - z) < 250) g.toast(brand ? 'Brandkåren är på väg' : 'Ambulansen är på väg');
    return c;
  }
  remove(van) { const L = this.g.life, i = L.units.indexOf(van); if (i >= 0) L.units.splice(i, 1); const j = L.idle.indexOf(van); if (j >= 0) L.idle.splice(j, 1); }
  crew(c, n) {
    const g = this.g, v = c.van, brand = c.kind === 'brand';
    const top = new THREE.Color(brand ? '#1c1f26' : '#c9d21c').toArray(), legs = new THREE.Color(brand ? '#1c1f26' : '#1f5c3a').toArray();
    for (let i = 0; i < n; i++) {
      const s = g.freeSpot(v.x + Math.sin(v.yaw) * 1.9 + Math.cos(v.yaw) * (i - 1), v.z + Math.cos(v.yaw) * 1.9 - Math.sin(v.yaw) * (i - 1), v.y + .2, .4);
      const p = g.fight.spawn(s.x, s.z, { team: 'vän', weapon: 'fist', foe: null, neutral: true, keep: true, far: 1e9, sex: i % 2, top, legs, cash: 0, immortal: true, fireproof: true });
      p.look[3] = 0; p.act = () => {}; c.men.push(p);
    }
  }
  dismiss(c) { const g = this.g; for (const p of c.men) { const i = g.life.folk.indexOf(p); if (i >= 0) g.life.folk.splice(i, 1); const j = g.fight.fighters.indexOf(p); if (j >= 0) g.fight.fighters.splice(j, 1); } c.men = []; }
  leave(c) { const g = this.g, v = c.van; this.dismiss(c); v.driver = true; v.ai = 'last'; v.siren = false; const s = g.life.roads.spots.filter(q => q[2].k !== 'motorway' && q[2].k !== 'service' && Math.abs(Math.hypot(q[0] - v.x, q[1] - v.z) - 160) < 50); const q = s[R() * s.length | 0]; c.to = q ? [q[0], q[1]] : [v.x + 100, v.z]; c.state = 'åker'; c.t = 0; }
  /** Går mot punkten och säger hur långt det är kvar. */
  walk(p, x, z, near, dt) { const d = Math.hypot(x - p.x, z - p.z); if (d > near) { p.pose = POSE.WALK; this.g.fight.go(p, x, z, 3.6, dt); } else { p.gait = 0; p.yaw = Math.atan2(-(z - p.z), x - p.x); } return d; }

  work(c, dt) {
    const g = this.g, v = c.van; c.t += dt;
    if (c.state === 'kör') {
      g.police.pilot(v, Math.min(dt, .05), c.to);
      if (Math.hypot(v.x - c.to[0], v.z - c.to[1]) < 9 || c.t > 24) {
        if (c.t > 24) { v.x = c.to[0]; v.z = c.to[1]; v.y = g.ground.height(...c.to); }
        v.v = v.vx = v.vz = 0; v.driver = null; v.ai = null; this.crew(c, c.kind === 'brand' ? 3 : 2); c.state = 'jobbar'; c.t = 0;
      }
    } else if (c.state === 'jobbar') {
      drive(v, { gas: 0, steer: 0, hand: true }, Math.min(dt, .05), g.phys);
      (c.kind === 'brand' ? this.fight : this.heal).call(this, c, dt);
    } else {
      g.police.pilot(v, Math.min(dt, .05), c.to);
      if (c.t > 25 || c.t > 6 && Math.hypot(v.x - g.pos.x, v.z - g.pos.z) > 90) { this.remove(v); c.done = true; }
    }
  }
  fight(c, dt) {
    const g = this.g, fires = g.fire.fires, taken = new Set();
    let any = false;
    c.men.forEach((p, i) => {
      let f = null, m = 70; for (const q of fires) { const d = Math.hypot(q.x - p.x, q.z - p.z) + (taken.has(q) ? 6 : 0); if (d < m) { m = d; f = q; } }
      if (!f) { this.walk(p, c.van.x + i - 1, c.van.z + 2, 1.5, dt); return; }
      any = true; taken.add(f);
      // stanna en bit ifrån och spruta
      const d = this.walk(p, f.x, f.z, 6, dt); if (d > 11) return;
      p.pose = POSE.AIM; p.wave = 1; p.yaw = Math.atan2(-(f.z - p.z), f.x - p.x);
      const from = [p.x + (f.x - p.x) / d * .5, p.y + 1.25, p.z + (f.z - p.z) / d * .5], T = d / 11, vy = (f.y - from[1]) / T + 4.5 * T;
      if (Math.hypot(p.x - g.pos.x, p.z - g.pos.z) < 120) for (let k = 0; k < 3; k++) g.fx.add(...from, { vx: (f.x - from[0]) / T + (R() - .5), vy: vy + (R() - .5) * .6, vz: (f.z - from[2]) / T + (R() - .5), size: .1 + R() * .1, grow: .35, life: T * (.9 + R() * .2), a: .7, g: 9, c: [.75, .86, 1] });
      g.fire.douse(f.x, f.z, 2.6, dt * .16);
    });
    if (!any) { c.idle = (c.idle || 0) + dt; if (c.idle > 4) { if (fires.length) { const f = fires[0]; c.at = [f.x, f.z]; } this.leave(c); } } else c.idle = 0;
  }
  /** Skadade (inte döda på riktigt förrän ambulansen gett upp): de som ligger ner nära utryckningen. */
  hurtNear(x, z, r) { return this.g.life.folk.filter(p => p.hp <= 0 && !p.hide && !p.treated && !p.who && Math.hypot(p.x - x, p.z - z) < r); }
  heal(c, dt) {
    const g = this.g, list = this.hurtNear(...c.at, 35); for (const p of list) { p.keep = true; p.lie = Math.min(p.lie, 30); }
    const patient = c.patient && list.includes(c.patient) ? c.patient : list.reduce((a, p) => (!a || Math.hypot(p.x - c.van.x, p.z - c.van.z) < Math.hypot(a.x - c.van.x, a.z - c.van.z) ? p : a), null);
    c.patient = patient; if (!patient) { this.leave(c); return; }
    let there = false;
    c.men.forEach((m, i) => { const d = this.walk(m, patient.x + (i ? .7 : -.7), patient.z + .3, .5, dt); if (d <= .9) { m.pose = POSE.CROUCH; m.yaw = Math.atan2(-(patient.z - m.z), patient.x - m.x); there = true; } });
    c.care = there || c.t > 25 ? (c.care || 0) + dt : 0;
    if (c.care > 5) {
      c.care = 0; c.t = 0; patient.treated = true; patient.keep = false;
      if (patient.e) { Object.assign(patient, { hp: 55, pose: POSE.WALK, lie: 0, wave: 0, flee: 0, fly: null, treated: false }); }
      else { const i = g.life.folk.indexOf(patient); if (i >= 0) g.life.folk.splice(i, 1); }
      if (Math.hypot(patient.x - g.pos.x, patient.z - g.pos.z) < 60) g.toast(patient.e ? 'Ambulanspersonalen fick liv i personen' : 'Den skadade fördes till sjukhus');
    }
  }

  update(dt) {
    const g = this.g, busy = k => this.calls.some(c => c.kind === k && c.state !== 'åker');
    this.wait.brand = g.fire.fires.length && !busy('brand') ? this.wait.brand + dt : 0;
    if (this.wait.brand > 7) { const f = g.fire.fires[0]; this.send('brand', [f.x, f.z]); this.wait.brand = 0; }
    this.look = (this.look ?? 0) - dt;
    if (this.look < 0) {
      this.look = 1; const hurt = this.hurtNear(g.pos.x, g.pos.z, 180); for (const p of hurt) p.hurtAt ??= g.time;
      const p = hurt.find(p => g.time - p.hurtAt > 9); if (p && !busy('ambulans') && g.time > (this.nextAmb || 0)) { this.nextAmb = g.time + 20; this.send('ambulans', [p.x, p.z]); }
    }
    for (let i = this.calls.length; i-- > 0;) { const c = this.calls[i]; this.work(c, dt); if (c.done) this.calls.splice(i, 1); }
  }
}
