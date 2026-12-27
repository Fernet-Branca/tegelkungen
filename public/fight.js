// Strid: vapen, träffar, skador, explosioner och de som slåss (gäng, poliser, vakter).
import { SPEC, ringsOf, body } from './drive.js';
import { segDist } from './paint.js';
import { POSE } from './people.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = a => Math.atan2(Math.sin(a), Math.cos(a));
export const WEAPONS = {
  fist: { name: 'Nävar', dmg: 16, range: 1.7, rate: .42, melee: true },
  bat: { name: 'Basebollträ', dmg: 42, range: 2.1, rate: .7, melee: true, price: 300 },
  pistol: { name: 'Pistol', dmg: 26, range: 90, rate: .2, mag: 15, spread: .008, reload: 1.3, price: 1500, ammo: 100 },
  smg: { name: 'Kulsprutepistol', dmg: 15, range: 80, rate: .075, mag: 30, spread: .022, reload: 1.7, auto: true, price: 4000, ammo: 160 },
  shotgun: { name: 'Hagelgevär', dmg: 11, pellets: 8, range: 35, rate: .85, mag: 6, spread: .055, reload: 2.2, price: 3500, ammo: 140 },
  rifle: { name: 'Automatkarbin', dmg: 30, range: 150, rate: .11, mag: 30, spread: .01, reload: 1.9, auto: true, price: 8000, ammo: 250 },
  raket: { name: 'Raketgevär', dmg: 40, range: 200, rate: 1.2, mag: 1, spread: .002, reload: 2.6, price: 15000, ammo: 700, rocket: true },
};
export const ORDER = Object.keys(WEAPONS);

export class Fight {
  constructor(g) { this.g = g; this.fighters = []; this.cool = 0; this.reloadT = 0; this.boom = []; this.loot = []; this.kick = 0; this.burning = []; }
  get w() { return WEAPONS[this.g.P.weapon]; }

  /** Första träffen längs en stråle. skip: person eller bil som inte räknas. */
  ray(o, d, max, { skip, people = true, cars = true, fine = 1.2 } = {}) {
    const g = this.g, L = g.life; let best = { t: max, kind: null };
    const [ox, oy, oz] = o, [dx, dy, dz] = d, H = Math.hypot(dx, dz) || 1e-6, put = (t, kind, obj, head) => { if (t > .01 && t < best.t) best = { t, kind, obj, head }; };
    // väggar och stammar, ruta för ruta
    const S = 8; let cx = Math.floor(ox / S), cz = Math.floor(oz / S); const sx = Math.sign(dx) || 1, sz = Math.sign(dz) || 1, tdx = Math.abs(S / dx), tdz = Math.abs(S / dz);
    let tx = dx ? ((cx + (sx > 0 ? 1 : 0)) * S - ox) / dx : 1e9, tz = dz ? ((cz + (sz > 0 ? 1 : 0)) * S - oz) / dz : 1e9, t0 = 0;
    for (let n = 0; n < 60 && t0 < best.t; n++) {
      const px = (cx + .5) * S, pz = (cz + .5) * S;
      for (const w of g.walls.at(px, pz)) {
        const ex = w[2] - w[0], ez = w[3] - w[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-9) continue;
        const t = ((w[0] - ox) * ez - (w[1] - oz) * ex) / D, u = ((w[0] - ox) * dz - (w[1] - oz) * dx) / D, y = oy + dy * t; if (u >= 0 && u <= 1 && y > w[4] - .5 && y < w[5] && !w.holes?.has(Math.floor(u * Math.hypot(ex, ez) / .5) + ',' + Math.floor((y - w.foot) / .5))) put(t, 'vägg', w);
      }
      for (const [x, z, r] of g.posts.at(px, pz)) { if (r < .12) continue; const t = ((x - ox) * dx + (z - oz) * dz) / (H * H); if (t < 0 || t > best.t) continue; if (Math.hypot(ox + dx * t - x, oz + dz * t - z) < r && oy + dy * t < g.ground.height(x, z) + 3) put(t - r / H, 'stam', g.posts.at(px, pz).find(q => q[0] === x && q[1] === z)); }
      if (tx < tz) { t0 = tx; tx += tdx; cx += sx; } else { t0 = tz; tz += tdz; cz += sz; }
    }
    if (people) {
      const body_ = (p, y, h) => { const t = ((p.x - ox) * dx + (p.z - oz) * dz) / (H * H); if (t < 0 || t > best.t) return; const r = Math.hypot(ox + dx * t - p.x, oz + dz * t - p.z), Y = oy + dy * t - y; if (r < .36 && Y > 0 && Y < h) put(t - .2 / H, 'folk', p, Y > h - .3 && r < .2); };
      for (const p of L.folk) if (p !== skip && !(p.hp <= 0) && !p.hide) body_(p, p.y, p.pose === POSE.CROUCH ? 1.35 : p.pose === POSE.SIT ? 1.3 : 1.82 * p.size);
      if (skip !== g && !g.car && g.P.hp > 0) body_(g.pos, g.pos.y, g.me.pose === POSE.CROUCH ? 1.35 : 1.8);
    }
    if (cars) for (const c of L.near(ox + dx * Math.min(max, 60) / 2, oz + dz * Math.min(max, 60) / 2, Math.min(max, 60) / 2 + 8, this.tmp ||= [])) {
      if (c === skip) continue; const C = Math.cos(c.yaw), N = -Math.sin(c.yaw), X = ox - c.x, Z = oz - c.z, a = X * C + Z * N, b = -X * N + Z * C, da = dx * C + dz * N, db = -dx * N + dz * C, h = SPEC[c.k].half, W = c.k === 4 ? 1.3 : .92, T = c.k === 4 ? 3 : c.k === 3 ? 1.95 : 1.45;
      let lo = 0, hi = best.t; for (const [p, q, m0, m1] of [[a, da, -h, h], [b, db, -W, W], [oy - c.y, dy, .15, T]]) { if (Math.abs(q) < 1e-7) { if (p < m0 || p > m1) { lo = 1; hi = 0; } continue; } const u = (m0 - p) / q, v = (m1 - p) / q; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
      if (lo < hi) put(Math.max(lo, .02), 'bil', c);
    }
    if (fine) for (let t = fine; t < best.t; t += fine) if (oy + dy * t < g.ground.height(ox + dx * t, oz + dz * t)) { put(t - fine * .5, 'mark'); break; }
    best.p = [ox + dx * best.t, oy + dy * best.t, oz + dz * best.t];
    return best;
  }
  /** Fri sikt mellan två punkter? */
  clear(a, b, cars = false) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1; return !this.ray(a, d.map(v => v / L), L - .3, { people: false, cars, fine: 3 }).kind; }

  /** Skott från en punkt. by: 'player' eller personen som skjuter. */
  fire(W, kind, from, dir, by, gun) {
    const g = this.g; g.fx.muzzle(...gun, ...dir, by === 'player' && (g.first || g.rooms.cur) && !g.car ? .2 : 1); g.sound.shot(kind === 'raket' ? 'shotgun' : kind, by === 'player' ? null : { x: gun[0], y: gun[1], z: gun[2] });
    if (W.rocket) { g.destruct.rocket(from, dir, by); g.life.scare(gun[0], gun[2], 60); if (by === 'player') g.police.crime('skott', gun[0], gun[2]); return; }
    for (let i = 0; i < (W.pellets || 1); i++) {
      const s = W.spread * (by.spread || 1), a = R() * 6.283, r = Math.sqrt(R()) * s, side = [-dir[2], 0, dir[0]], d = [dir[0] + side[0] * Math.cos(a) * r, dir[1] + Math.sin(a) * r, dir[2] + side[2] * Math.cos(a) * r];
      const h = this.ray(from, d, W.range, { skip: by === 'player' ? g.car || g : by }); if (i < 3) g.fx.tracer(gun, h.p);
      if (!h.kind) continue; g.fx.dust(...h.p, h.kind);
      if (h.kind === 'vägg') g.destruct.shot(h.obj, h.p, W, by);
      g.loose.shot(from, d, Math.hypot(h.p[0] - from[0], h.p[1] - from[1], h.p[2] - from[2]));
      if (h.kind === 'stam' && h.obj?.barrel) g.destruct.ignite(h.obj);
      if (h.kind === 'stam' && h.obj?.pump) g.fire.hitPump(h.obj);
      const far = 1 - .5 * h.t / W.range;
      if (h.kind === 'folk') this.hurt(h.obj === g.pos ? g : h.obj, W.dmg * far * (h.head ? 2.6 : 1), { by, dir: d });
      if (h.kind === 'bil') { this.dent(h.obj, W.dmg * .32, by); if (h.obj === g.car && R() < .5) this.hurt(g, W.dmg * .3, { by, dir: d }); }
    }
    g.life.scare(gun[0], gun[2], by === 'player' ? 48 : 38); if (by === 'player') g.police.crime('skott', gun[0], gun[2]);
  }

  /** Skada på en person eller spelaren (g). */
  hurt(p, dmg, { by, dir, fly } = {}) {
    const g = this.g;
    if (p === g) { if (g.dying || g.frozen) return;
      if (g.P.hp <= 0 || g.safe > 0) return; const s = Math.min(g.P.armor, dmg * .7); g.P.armor -= s; g.P.hp -= (dmg - s) * (g.boost?.tough || 1); g.lastHurt = 0; g.ui.pain(Math.min(1, dmg / 30)); g.shake = Math.max(g.shake, Math.min(.5, dmg / 60)); if (R() < .4) g.sound.voice('ont'); if (g.P.hp <= 0) g.die(); return;
    }
    if (p.hp <= 0 || p.immortal) return; p.hp ??= 55; const armed = p.kind === 'free'; p.hp -= dmg; g.fx.dust(p.x, p.y + 1.2, p.z, 'folk'); p.hit = g.time;
    if (p.hp <= 0) {
      p.hp = 0; p.pose = POSE.DOWN; p.wave = 0; p.lie = 0; p.gun = null; p.kind = 'walk'; p.mate = null; const k = fly || (dir ? [dir[0] * 1.5, dir[2] * 1.5] : [0, 0]); p.fly = [...k]; p.watch = null; const force = Math.hypot(...k); if (force > 2.5) { p.vy = Math.min(8, 1.5 + force * .5); p.spin = (R() - .5) * force; p.y += .1; } // kastas upp i luften if (Math.hypot(...k) > .5) p.yaw = Math.atan2(k[1], -k[0]);
      g.sound.voice('ont', p, p.sex ? 1.6 : 1); this.fighters = this.fighters.filter(q => q !== p);
      if (by === 'player') { g.stats.kills++; if (p.team === 'polis') g.police.crime('polismord', p.x, p.z, p); else if (!p.foe || p.team === 'vakt') g.police.crime('mord', p.x, p.z, p); }
      const cash = p.cash ?? (R() < .7 ? 20 + R() * 180 | 0 : 0); if (cash) this.loot.push({ x: p.x + R() - .5, y: p.y, z: p.z + R() - .5, cash, ammo: p.weapon && p.weapon !== 'fist' && WEAPONS[p.weapon].mag ? p.weapon : null, t: 0 });
      p.onDeath?.(by); if (p.dog) p.dog = null;
    } else {
      if (R() < .5) g.sound.voice('ont', p, p.sex ? 1.6 : 1);
      if (armed) { if (by === 'player' && p.neutral) p.neutral = false; } else { p.flee = g.life.t + 14; p.from = by === 'player' ? [g.pos.x, g.pos.z] : [p.x + 1, p.z]; p.turned = false; }
      if (by === 'player' && !p.foe) g.police.crime(p.team === 'polis' ? 'polisvåld' : 'misshandel', p.x, p.z, p);
    }
  }

  dent(c, dmg, by) {
    const g = this.g; if (c.boomed || c.immortal) return; g.life.cars.includes(c) && by === 'player' && (c.panic = g.life.t + 12); c.hp ??= SPEC[c.k].hp; c.hp -= c.mods?.armor ? dmg * .45 : dmg; if (by) c.by = by;
    if (c.hp <= 0 && !c.fuse) { c.fuse = g.time + 3.5; this.burning.push(c); if (g.life.cars.includes(c)) { g.life.free(c); g.bail(c); } }
  }
  /** Explosion på en plats. */
  blast(x, y, z, by, r = 7.5) {
    const g = this.g; g.fx.blast(x, y, z); g.sound.blast({ x, y, z }); g.shake = Math.max(g.shake, clamp(1.4 - Math.hypot(g.pos.x - x, g.pos.z - z) / 30, 0, 1)); g.life.scare(x, z, 75, 14); g.police.crime('explosion', x, z);
    for (const p of [...g.life.folk]) { const d = Math.hypot(p.x - x, p.z - z); if (d < r && !p.hide) this.hurt(p, 130 * (1 - d / r) + 10, { by, fly: [(p.x - x) / (d + .3) * 6, (p.z - z) / (d + .3) * 6] }); }
    const d = Math.hypot(g.pos.x - x, g.pos.z - z); if (d < r) this.hurt(g, (g.car ? 60 : 120) * (1 - d / r) + 5, { by });
    g.destruct.blast(x, y, z, r); g.loose.blast(x, y, z, r); g.react.event('explosion', x, z);
    for (const c of g.life.near(x, z, r + 2, [])) { const D = Math.hypot(c.x - x, c.z - z); if (D < .5) continue; const f = g.life.free(c); const k = (1 - D / (r + 4)) * 9 / SPEC[c.k].mass; f.vx += (c.x - x) / D * k; f.vz += (c.z - z) / D * k; f.spin += (R() - .5) * k * .6; this.dent(c, 90 * (1 - D / (r + 2)), by); }
  }
  explode(c) {
    const g = this.g; if (c.boomed) return; const paint = c.color; g.destruct.wreck(c, paint); c.boomed = c.dead = true; c.hp = 0; c.color = g.black; c.burn = g.time + 14; c.vy = 4; c.air = .1;
    if (g.car === c) { g.leave(true); this.hurt(g, 200, { by: c.by }); }
    c.driver = null; g.fire.ignite(c.x, c.y + .9, c.z, { car: c, fuel: 40, size: .6 }); if (c.crew?.length && c.by === 'player') g.police.crime('polismord', c.x, c.z, null); c.crew = null; c.onDeath?.(c.by); this.blast(c.x, c.y, c.z, c.by);
  }

  // ---- spelarens vapen
  select(k) { const g = this.g; if (!g.P.guns[k] && k !== 'fist') return; g.P.weapon = k; this.reloadT = 0; g.sound.click(1400); }
  cycle(d) { const own = ORDER.filter(k => k === 'fist' || this.g.P.guns[k]), i = own.indexOf(this.g.P.weapon); this.select(own[(i + d + own.length) % own.length]); }
  give(k, ammo = 0) { const G = this.g.P.guns; G[k] ||= { mag: WEAPONS[k].mag || 0, ammo: 0 }; G[k].ammo += ammo; }
  reload() { const W = this.w, a = this.g.P.guns[this.g.P.weapon]; if (!W.mag || !a || a.mag >= W.mag || a.ammo <= 0 || this.reloadT > 0) return; this.reloadT = W.reload; this.g.sound.reload(); }
  player(dt, trigger, pressed) {
    const g = this.g, P = g.P, W = this.w, a = P.guns[P.weapon]; this.cool -= dt; this.kick *= Math.exp(-dt * 9);
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0 && W.mag) { const n = Math.min(W.mag - a.mag, a.ammo); a.mag += n; a.ammo -= n; } return; }
    if (W.rocket && a && !a.mag && a.ammo > 0 && this.cool < W.rate - .6) this.reload(); // nästa raket laddas direkt
    if (!(W.auto ? trigger : pressed) || this.cool > 0) return;
    this.cool = W.rate;
    if (W.melee) {
      g.me.swing = 1; g.sound.punch(null, false); const f = [-Math.sin(g.aim.yaw), -Math.cos(g.aim.yaw)]; g.faceAim = .5;
      let hit = null, near = W.range; for (const p of g.life.folk) { if (p.hp <= 0 || p.hide) continue; const x = p.x - g.pos.x, z = p.z - g.pos.z, d = Math.hypot(x, z); if (d < near && Math.abs(p.y - g.pos.y) < 1.5 && (x * f[0] + z * f[1]) / d > .5) { near = d; hit = p; } }
      setTimeout(() => { if (hit) { g.sound.punch(hit, true); hit.stun = g.time + .5; this.hurt(hit, W.dmg * (.8 + R() * .5) * (g.boost?.power || 1), { by: 'player', dir: [f[0], 0, f[1]] }); g.life.scare(g.pos.x, g.pos.z, 12, 6); } else { const h = this.ray([g.pos.x, g.pos.y + 1, g.pos.z], [f[0], 0, f[1]], W.range, { skip: g, people: false }); if (h.kind) { g.fx.dust(...h.p, h.kind); if (h.kind === 'vägg' && P.weapon === 'bat') g.destruct.shot(h.obj, h.p, W); g.sound.punch(null, true); if (h.obj) this.dent(h.obj, W.dmg * .1, 'player'); } } }, 130);
      return;
    }
    if (!a || a.mag <= 0) { if (pressed) g.sound.click(); this.reload(); return; }
    a.mag--; g.stats.shots++; const cam = g.camera, e = cam.matrixWorld.elements, d = [-e[8], -e[9], -e[10]], from = [e[12], e[13], e[14]], skip = Math.hypot(from[0] - g.pos.x, from[2] - g.pos.z) * .8; // skottet börjar framför spelaren
    const s = from.map((v, i) => v + d[i] * (g.first ? .2 : skip)); this.fire({ ...W, spread: W.spread * (g.aiming ? .5 : 1.5) * (g.boost?.steady || 1) }, P.weapon, s, d, 'player', g.gunAt());
    const k = W.dmg * (W.pellets || 1) > 60 ? .035 : .009; g.aim.pitch += k * .6; g.aim.yaw += (R() - .5) * k * .5; this.kick = 1; g.faceAim = .6;
  }

  // ---- motståndare
  /** Skapar en stridande person. o: { team, weapon, hp, acc, foe } */
  spawn(x, z, o = {}) {
    const g = this.g, p = g.makePerson({ kind: 'free', x, z, y: g.floorAt(x, z, g.ground.height(x, z) + .5), hp: 70, acc: .22, weapon: 'pistol', foe: 'player', cool: 1 + R(), state: 'jaga', side: R() < .5 ? 1 : -1, ...o });
    const style = { polis: 2, gang: 3, tjuv: 6, a: 6, b: 6 }[p.team] || (p.foe === 'player' && !p.who ? 6 : 0); if (!o.look && style) p.look[3] = style; p.hp0 = p.hp; g.life.folk.push(p); this.fighters.push(p); return p;
  }
  /** Går mot en punkt, runt hinder. Ger kvarvarande avstånd. */
  go(p, tx, tz, v, dt) {
    const g = this.g, d = Math.hypot(tx - p.x, tz - p.z); if (d < .3) { p.gait = 0; return d; }
    let a = Math.atan2(-(tz - p.z), tx - p.x); if (p.dodge > 0) { p.dodge -= dt; a += p.side * p.angle; }
    const x = p.x, z = p.z; p.yaw += turn(a - p.yaw) * Math.min(1, dt * 9); p.x += Math.cos(a) * v * dt; p.z -= Math.sin(a) * v * dt; g.shove(p, .35);
    const moved = Math.hypot(p.x - x, p.z - z) / (v * dt + 1e-6); p.jam = moved < .45 ? (p.jam || 0) + dt : Math.max(0, (p.jam || 0) - dt * 2);
    if (p.jam > .35) { p.jam = 0; if (p.dodge > 0) p.side *= -1; p.dodge = .7 + R() * 1.4; p.angle = 1.1 + R() * .7; }
    p.y += (g.floorAt(p.x, p.z, p.y + .3) - p.y) * Math.min(1, dt * 12); p.gait = v > 2.4 ? 1 + Math.min(.9, (v - 2) / 3.4) : Math.min(1, v / 1.3); p.phase += v * dt * (v > 2.4 ? 2.35 : 4.6);
    return d;
  }
  think(p, dt) {
    const g = this.g, W = WEAPONS[p.weapon], foe = p.foe === 'player' ? g : p.foe, T = foe === g ? g.pos : foe;
    p.pose = POSE.WALK; p.wave = 0; p.stand = false;
    if (p.act) { p.act(p, dt); return; }
    if (p.stun > g.time) { p.gait = 0; return; }
    if (foe === g && Math.abs(g.pos.y - p.y) > 8) { p.gait = 0; return; } // spelaren är inne, i ett annat våningsplan
    if (p.neutral || !foe || (foe !== g && foe.hp <= 0) || (foe === g && g.P.hp <= 0)) { if (p.home && Math.hypot(p.x - p.home[0], p.z - p.home[1]) > 2) this.go(p, ...p.home, 1.4, dt); else p.gait = 0; if (foe && foe !== g && foe.hp <= 0) p.foe = p.next || null; return; }
    const dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz), to = Math.atan2(-dz, dx); p.cool -= dt; p.look2 = (p.look2 || R() * .3) - dt;
    if (p.look2 < 0) { p.look2 = .25; p.sees = d < 95 && this.clear([p.x, p.y + 1.5, p.z], [T.x, T.y + 1.3, T.z]); if (p.sees) p.last = [T.x, T.z]; }
    if (W.melee) { if (d > 1.35) this.go(p, T.x, T.z, 4.7, dt); else { p.gait = 0; p.yaw = to; if (p.cool < 0) { p.cool = .9 + R() * .5; p.swing = 1; g.sound.punch(p, true); if (foe === g && !g.car) this.hurt(g, W.dmg * .35, { by: p }); else if (foe !== g) this.hurt(foe, W.dmg, { by: p }); } } if (p.swing > 0) { p.swing -= dt * 3; p.pose = POSE.PUNCH; p.wave = Math.max(0, Math.sin(p.swing * 3.1)); } return; }
    if (!p.sees || d > W.range * .6) { p.cover = null; let L = p.sees ? [T.x, T.z] : p.last || [T.x, T.z];
      if (!p.sees && Math.hypot(L[0] - p.x, L[1] - p.z) > 16) { if (!(p.wayT > g.time)) { p.wayT = g.time + 5 + R(); p.way = g.route(p.x, p.z, ...L); p.way.shift(); } while (p.way.length > 1 && Math.hypot(p.way[0][0] - p.x, p.way[0][1] - p.z) < 4) p.way.shift(); if (p.way.length > 1) { this.go(p, ...p.way[0], p.slow ? 1.5 : 4.4, dt); return; } } if (this.go(p, ...L, p.slow ? 1.5 : 4.4, dt) < 2 && !p.sees) p.last = foe === g && p.team !== 'polis' ? [T.x, T.z] : [p.x + (R() - .5) * 24, p.z + (R() - .5) * 24]; return; }
    // söker skydd bakom en bil och tittar fram för att skjuta
    if (!p.cover && !p.brave && d > 7) { p.brave = g.time + 4; let top = 13; for (const c of g.life.near(p.x, p.z, 13, [])) { if (Math.abs(c.v || 0) > .5) continue; const ux = (c.x - T.x), uz = (c.z - T.z), L = Math.hypot(ux, uz), w = SPEC[c.k].half + .2, q = [c.x + ux / L * w, c.z + uz / L * w], D = Math.hypot(q[0] - p.x, q[1] - p.z); if (D < top && L > 6) { top = D; p.cover = q; } } }
    if (p.brave < g.time && !p.cover) p.brave = 0;
    if (p.cover) { if (Math.hypot(p.cover[0] - p.x, p.cover[1] - p.z) > .8) { if (Math.hypot(p.cover[0] - T.x, p.cover[1] - T.z) < 5) p.cover = null; else this.go(p, ...p.cover, 4.4, dt); if (d > 14) return; } else { p.gait = 0; if ((g.time + p.phase) % 3.4 < 1.5) { p.pose = POSE.CROUCH; p.yaw = to; return; } } }
    else if (d < 5) this.go(p, p.x - dx / d * 3, p.z - dz / d * 3, 1.6, dt); else if (d > 26) this.go(p, T.x, T.z, 3.2, dt); else { p.gait = 0; if ((g.time + p.phase * 3) % 5 < 1.2) this.go(p, p.x - dz / d * p.side * 3, p.z + dx / d * p.side * 3, 2.2, dt); }
    p.yaw += turn(to - p.yaw) * Math.min(1, dt * 8); p.pose = POSE.AIM; p.stand = true; const hy = foe === g && g.car ? .9 : 1.15, pit = Math.atan2(T.y + hy - p.y - 1.45, d); p.wave = pit;
    if (p.cool < 0 && Math.abs(turn(to - p.yaw)) < .15) {
      p.burst = (p.burst || (W.auto ? 3 + R() * 4 | 0 : 1 + R() * 2 | 0)) - 1; p.cool = p.burst > 0 ? W.rate * 1.3 : .9 + R() * 1.3; if (p.burst <= 0) p.burst = 0;
      const v = foe === g ? Math.hypot(g.vel.x, g.vel.z) + (g.car ? Math.abs(g.car.v) : 0) : 0, miss = clamp(1 - p.acc * (1.25 - d / 80) * (1 - Math.min(.55, v * .035)), .1, .95), off = R() < miss ? .05 + R() * .07 : .006, A = R() * 6.283;
      const G = g.handOf(p, pit), D = [T.x - G[0], T.y + hy - G[1], T.z - G[2]], L = Math.hypot(...D), u = D.map(q => q / L); u[1] += Math.sin(A) * off; u[0] += -u[2] * Math.cos(A) * off; u[2] += u[0] * Math.cos(A) * off; this.fire({ ...W, dmg: W.dmg * (p.power || .2) }, p.weapon, G, u, p, G);
    }
  }

  update(dt) {
    const g = this.g;
    for (let i = this.fighters.length; i-- > 0;) { const p = this.fighters[i]; if (!g.life.folk.includes(p)) { this.fighters.splice(i, 1); continue; } if (!p.hide) this.think(p, dt); if (Math.hypot(p.x - g.pos.x, p.z - g.pos.z) > (p.far || 260) && !p.keep) { this.fighters.splice(i, 1); g.life.folk.splice(g.life.folk.indexOf(p), 1); } }
    for (let i = this.burning.length; i-- > 0;) { const c = this.burning[i]; if (R() < dt * 26) g.fx.fire(c.x + Math.cos(c.yaw) * 1.3, c.y + .9, c.z - Math.sin(c.yaw) * 1.3, 1.1); if (R() < dt * 9) g.fx.smoke(c.x, c.y + 1.4, c.z, .05, 1); if (!c.boomed && g.time > c.fuse) this.explode(c); if (c.boomed && g.time > c.burn) this.burning.splice(i, 1); }
    for (let i = this.loot.length; i-- > 0;) { const l = this.loot[i]; l.t += dt; if (R() < dt * 5) g.fx.add(l.x, l.y + .35, l.z, { size: .16, life: .5, vy: .5, c: l.cash ? [.3, 1.6, .4] : [1.6, 1.2, .3], glow: 1 }); if (Math.hypot(l.x - g.pos.x, l.z - g.pos.z) < 1.4 && !g.car && l.t > .4) { if (l.cash) g.money(l.cash); if (l.ammo && g.P.guns[l.ammo]) g.P.guns[l.ammo].ammo += WEAPONS[l.ammo].mag; else if (l.ammo && !g.P.guns[l.ammo]) { this.give(l.ammo, 10); g.toast(`Du tog upp: ${WEAPONS[l.ammo].name}`); } this.loot.splice(i, 1); } else if (l.t > 120) this.loot.splice(i, 1); }
  }
}
export { segDist, ringsOf, body, turn };
