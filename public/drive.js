// Bilfysik: däckgrepp, sladd, krockar och skador. Samma regler för spelarens bil, polisen och bilar som knuffas.
import { segDist } from './paint.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// massa (ton), toppfart m/s, dragkraft m/s², halv längd, hjulbas, hållfasthet
/** Går man genom hålet i väggen här? */
export const inGap = (w, x, z) => {
  if (!w.gaps) return false; const ex = w[2] - w[0], ez = w[3] - w[1], u = ((x - w[0]) * ex + (z - w[1]) * ez) / Math.hypot(ex, ez);
  return w.gaps.some(([a, b]) => u > a + .15 && u < b - .15);
};
export const SPEC = [
  { name: 'Kombi', mass: 1.5, top: 54, acc: 5.6, half: 2.3, base: 2.75, hp: 100, price: 9000 },
  { name: 'Halvkombi', mass: 1.2, top: 50, acc: 5.4, half: 2.05, base: 2.55, hp: 90, price: 7000 },
  { name: 'Suv', mass: 1.9, top: 52, acc: 5.2, half: 2.25, base: 2.75, hp: 130, price: 12000 },
  { name: 'Skåpbil', mass: 2.1, top: 42, acc: 4.0, half: 2.5, base: 3.2, hp: 130, price: 8000 },
  { name: 'Buss', mass: 11, top: 26, acc: 2.0, half: 5.9, base: 6.1, hp: 400, price: 0 },
  { name: 'Polisbil', mass: 1.6, top: 60, acc: 7.4, half: 2.3, base: 2.75, hp: 140, price: 0 },
  { name: 'Sportbil', mass: 1.4, top: 70, acc: 9.5, half: 2.2, base: 2.6, hp: 100, price: 30000 },
  { name: 'Taxi', mass: 1.5, top: 52, acc: 5.8, half: 2.3, base: 2.75, hp: 100, price: 11000 },
  { name: 'Pickup', mass: 1.9, top: 48, acc: 5.0, half: 2.55, base: 3.2, hp: 140, price: 10000 },
  { name: 'Lastbil', mass: 6, top: 32, acc: 2.6, half: 3.9, base: 4.6, hp: 260, price: 22000 },
  { name: 'Minibuss', mass: 2.1, top: 44, acc: 4.4, half: 2.55, base: 3.2, hp: 130, price: 11000 },
  { name: 'Ambulans', mass: 2.4, top: 52, acc: 5.6, half: 2.55, base: 3.2, hp: 140, price: 0 },
  { name: 'Mopedbil', mass: .7, top: 22, acc: 3.2, half: 1.45, base: 1.9, hp: 60, price: 5000 },
  { name: 'Moped', mass: .15, top: 17, acc: 4.2, half: .95, base: 1.25, hp: 40, price: 3000, two: true },
  { name: 'Motorcykel', mass: .3, top: 58, acc: 9, half: 1.05, base: 1.45, hp: 55, price: 20000, two: true },
  { name: 'Brandbil', mass: 6, top: 40, acc: 4, half: 3.9, base: 4.6, hp: 400, price: 0 },
  { name: 'Sedan', mass: 1.5, top: 54, acc: 5.7, half: 2.35, base: 2.8, hp: 100, price: 10000 },
  { name: 'Muskelbil', mass: 1.7, top: 66, acc: 8.6, half: 2.35, base: 2.8, hp: 120, price: 26000 },
  { name: 'Cabriolet', mass: 1.35, top: 62, acc: 7.6, half: 2.1, base: 2.55, hp: 90, price: 24000 },
  { name: 'Småbil', mass: .95, top: 44, acc: 4.8, half: 1.75, base: 2.2, hp: 70, price: 4500 },
  { name: 'Limousin', mass: 2.8, top: 50, acc: 4.6, half: 3.4, base: 4.8, hp: 160, price: 45000 },
  { name: 'Jeep', mass: 2.0, top: 46, acc: 5.4, half: 2.1, base: 2.6, hp: 160, price: 16000 },
];

/** Gör ett bilobjekt redo för fysiken. */
export function body(c) {
  c.vx ??= Math.cos(c.yaw) * (c.v || 0); c.vz ??= -Math.sin(c.yaw) * (c.v || 0); c.spin ??= 0; c.steer ??= 0; c.vy ??= 0; c.tilt ??= 0; c.slip ??= 0; c.hp ??= SPEC[c.k].hp; c.gear ??= 1; c.rpm ??= 0; c.roll ??= 0; c.brake ??= 0; c.pitch ??= 0;
  return c;
}

/** inp: { gas −1…1, steer −1…1 (höger), hand }. world: { height(x,z,y), grip(x,z) } */
export function drive(c, inp, dt, world) {
  const S = SPEC[c.k], fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), rx = -fz, rz = fx;
  let vf = c.vx * fx + c.vz * fz, vr = c.vx * rx + c.vz * rz;
  const speed = Math.abs(vf), hurt = c.hp < S.hp * .35 ? .7 : 1, air = c.air > .25;
  const max = .62 / (1 + (speed / 13) ** 1.5) + .035; // smalare styrutslag i hög fart
  c.steer += clamp(inp.steer * max - c.steer, -dt * 2.6, dt * 2.6);
  const g = world.grip(c.x, c.z), M = c.mods || {}, mu = 9.6 * g * (S.half > 4 ? .8 : 1) * (inp.grip || 1) * (M.tyres ? 1.18 : 1), lvl = (M.motor || 0) + (c.tuned ? 1 : 0), vmax = S.top * (1 + .05 * lvl + (M.turbo ? .1 : 0));
  let ax = 0;
  if (c.dead || c.hp <= 0) ax = -vf * .6;
  else if (inp.gas > 0) ax = vf < -.5 ? 10 * inp.gas : S.acc * (1 + .13 * lvl) * (M.turbo && vf > vmax * .3 ? 1.3 : 1) * hurt * inp.gas * (1 - Math.min(1, vf / (vmax * hurt * (g < .9 ? .55 : 1))) ** 2) * (vf < 4 ? .85 : 1);
  else if (inp.gas < 0) ax = vf > .5 ? (M.brakes ? 14 : 10.5) * inp.gas : 3.6 * inp.gas * (1 + vf / 9);
  else ax = -clamp(vf, -1, 1) * 1.1;
  if (inp.hand) ax -= clamp(vf, -1, 1) * 3.6;
  ax -= vf * .012 + vf * speed * .0009 + (g < .9 ? vf * .12 : 0);
  if (air) ax = 0;
  ax = clamp(ax, -mu, mu);
  const a = S.base / 2;
  let q = -c.spin, ay = 0, slip = 0;
  if (!air) {
    const V = Math.max(speed, 2), sgn = vf < 0 ? -1 : 1;
    const C = 62, aF = Math.atan2(vr + q * a, V) - c.steer * sgn, aR = Math.atan2(vr - q * a, V), room = Math.sqrt(Math.max(.1, 1 - (ax / mu) ** 2 * .55));
    const gripR = mu * room * (inp.hand ? .42 : 1.04), F = clamp(-C * aF, -mu * room, mu * room), R = clamp(-C * aR, -gripR, gripR);
    slip = Math.max(0, Math.abs(aR) - .13) * Math.min(1, speed / 5) + (inp.hand && speed > 4 ? .12 : 0) + (inp.gas < -.8 && vf > 9 ? .1 : 0);
    ay = (F * Math.cos(c.steer) + R) * .5; q += (F - R) * .5 * a / (S.half * S.half * .42) * dt * 1.02;
    // låg fart: bilen följer hjulen exakt
    const k = clamp(1 - speed / 5, 0, 1); if (k > 0) { q += (vf * Math.tan(c.steer) / S.base - q) * k * Math.min(1, dt * 14); ay -= vr * k * 10; }
    if (inp.hand) ay -= 0; q *= 1 - dt * .6;
  }
  vf += (ax + q * vr * 0) * dt; vr += ay * dt;
  if (!inp.gas && speed < .15) vf *= .8;
  c.vx = fx * vf + rx * vr; c.vz = fz * vf + rz * vr; c.spin = -q;
  c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.spin * dt; c.v = vf; c.roll += vf * dt; c.slip += (slip - c.slip) * Math.min(1, dt * 12);
  c.brake = (inp.gas < 0 && vf > .5) || inp.hand ? 1 : 0;
  // växlar och varvtal, för ljudet
  const top = S.top / 5; let gear = vf < -.3 ? 0 : clamp(1 + Math.floor(speed / top * .95), 1, 5); if (gear !== c.gear) c.gear = gear;
  const lo = gear > 1 ? (gear - 1) * top * .62 : 0, hi = (gear || 1) * top * 1.05, r = clamp(.16 + .84 * (speed - lo) / (hi - lo), .16, 1); c.rpm += (Math.max(r, .16 + Math.abs(inp.gas) * .18) - c.rpm) * Math.min(1, dt * 9);
  settle(c, dt, world, ax, ay);
}

/** Höjd, lutning och luftfärder. */
export function settle(c, dt, world, ax = 0, ay = 0) {
  const S = SPEC[c.k], fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), b = S.base / 2, h = (u, w) => world.height(c.x + fx * u - fz * w, c.z + fz * u + fx * w, c.y);
  const f = h(b, 0), r = h(-b, 0), R = h(0, .8), L = h(0, -.8), y = (f + r) / 2;
  if (c.y > y + .06 || c.vy > .5) { c.vy -= 14 * dt; c.y += c.vy * dt; c.air = (c.air || 0) + dt; if (c.y <= y) { if (c.vy < -7) c.landed = -c.vy; c.y = y; c.vy = 0; c.air = 0; } }
  else { const up = (y - c.y) / Math.max(dt, .004); c.vy = Math.abs(c.v) > 8 ? clamp(up, -2, 6) * .55 : 0; c.y = y; c.air = 0; }
  const k = Math.min(1, dt * 9); c.pitch += (Math.atan2(f - r, S.base) + ax * .0035 - c.pitch) * k; c.tilt += (Math.atan2(L - R, 1.6) + clamp(ay, -9, 9) * .006 - c.tilt) * k;
}

/** Cirklar längs bilen. */
const rings = c => { const H = SPEC[c.k].half, n = H > 3 ? 5 : 3, r = H > 4 ? 1.3 : H < 1.6 ? .55 : .98; return Array.from({ length: n }, (_, i) => [(H - r) * (i / (n - 1) * 2 - 1), r]); };
const RINGS = SPEC.map((_, k) => rings({ k }));
export const ringsOf = c => RINGS[c.k].map(([u, r]) => [c.x + Math.cos(c.yaw) * u, c.z - Math.sin(c.yaw) * u, r]);

/** Stöt i en punkt längs normalen (nx, nz) som pekar mot bilen. Ger hastigheten rakt in i hindret. */
function bounce(c, px, pz, nx, nz, e, share = 1) {
  const ox = px - c.x, oz = pz - c.z, H = SPEC[c.k].half, vx = c.vx + c.spin * oz, vz = c.vz - c.spin * ox, vn = vx * nx + vz * nz;
  if (vn >= 0) return 0;
  const t = oz * nx - ox * nz, I = H * H * .45, j = -(1 + e) * vn / (1 + t * t / I) * share;
  c.vx += j * nx; c.vz += j * nz; c.spin += t * j / I;
  const s = vx * -nz + vz * nx; c.vx -= -nz * s * .06 * share; c.vz -= nx * s * .06 * share; // friktion
  return -vn;
}

/** Krockar med väggar, stolpar och träd. Ger största smällen i m/s. */
export function hitWorld(c, walls, posts, ground, extent) {
  let hit = 0; c.vx ??= 0; c.smash = null; // det hårdaste vi slog i den här gången
  const note = (v, what, x, z) => { if (v > 4 && v > (c.smash?.v || 0)) c.smash = { v, what, x, z, y: c.y + .6 }; return v; };
  for (let pass = 0; pass < 2; pass++) for (const [cx, cz, r] of ringsOf(c)) {
    for (const w of walls.at(cx, cz)) {
      if (c.y > w[5] - .3 || c.y + 1.3 < w[4]) continue;
      const s = segDist(cx, cz, w, 0), d = s[0]; if (d >= r || d < 1e-5) continue;
      const nx = (cx - s[1]) / d, nz = (cz - s[2]) / d; c.x += nx * (r - d); c.z += nz * (r - d); hit = Math.max(hit, note(bounce(c, s[1], s[2], nx, nz, .18), w, s[1], s[2]));
    }
    for (const [x, z, R] of posts.at(cx, cz)) {
      const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz); if (d >= r + R || d < 1e-5 || c.y > ground.height(x, z) + 1.5) continue;
      const nx = dx / d, nz = dz / d; c.x += nx * (r + R - d); c.z += nz * (r + R - d); hit = Math.max(hit, note(bounce(c, x, z, nx, nz, .15), [x, z, R], x, z));
    }
  }
  const X = extent[0] - 4, Z = extent[1] - 4; if (Math.abs(c.x) > X) { c.x = clamp(c.x, -X, X); c.vx *= -.2; } if (Math.abs(c.z) > Z) { c.z = clamp(c.z, -Z, Z); c.vz *= -.2; }
  return hit;
}

/** Två bilar mot varandra. */
export function hitCar(a, b) {
  const reach = SPEC[a.k].half + SPEC[b.k].half + .4, X = a.x - b.x, Z = a.z - b.z; if (X * X + Z * Z > reach * reach || Math.abs(a.y - b.y) > 2) return 0;
  const ma = SPEC[a.k].mass, mb = SPEC[b.k].mass; let deep = 0, n = null, A = ringsOf(a), B = ringsOf(b);
  for (const p of A) for (const q of B) { const dx = p[0] - q[0], dz = p[1] - q[1], d = Math.hypot(dx, dz) || 1e-4, o = p[2] + q[2] - d; if (o > deep) { deep = o; n = [dx / d, dz / d, q[0] + dx / d * q[2], q[1] + dz / d * q[2]]; } }
  if (!n) return 0;
  const [nx, nz, px, pz] = n, wa = mb / (ma + mb), wb = 1 - wa; a.x += nx * deep * wa; a.z += nz * deep * wa; b.x -= nx * deep * wb; b.z -= nz * deep * wb;
  body(a); body(b);
  const va = (a.vx + a.spin * (pz - a.z)) * nx + (a.vz - a.spin * (px - a.x)) * nz, vb = (b.vx + b.spin * (pz - b.z)) * nx + (b.vz - b.spin * (px - b.x)) * nz, vn = va - vb;
  if (vn >= 0) return 0;
  for (const [c, s, w] of [[a, 1, wa], [b, -1, wb]]) { const ox = px - c.x, oz = pz - c.z, H = SPEC[c.k].half, I = H * H * .45, t = oz * nx * s - ox * nz * s, j = -1.2 * vn * w / (1 + t * t / I * w); c.vx += j * nx * s; c.vz += j * nz * s; c.spin += t * j / I; }
  return -vn;
}

/** Bil utan förare: glider, snurrar och stannar. Ger false när den vilar. */
export function loose(c, dt, world) {
  const v = Math.hypot(c.vx, c.vz); if (v < .08 && Math.abs(c.spin) < .05 && !(c.air > 0)) { c.vx = c.vz = c.spin = c.v = 0; return false; }
  const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), vf = c.vx * fx + c.vz * fz, vr = -c.vx * fz + c.vz * fx, k = Math.exp(-dt * .9), s = Math.max(0, 1 - 7 * dt / (Math.abs(vr) + .01)), F = vf * k * Math.max(0, 1 - 1.2 * dt / (Math.abs(vf) + .01)), R = vr * s;
  c.vx = fx * F - fz * R; c.vz = fz * F + fx * R; c.spin *= Math.exp(-dt * 2.6); c.v = F; c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.spin * dt; c.roll += F * dt; c.slip = Math.min(1, Math.abs(vr) * .06); settle(c, dt, world);
  return true;
}

/** 0 = hel, 1 = skrot. */
export const damage = c => (c.hp === undefined ? 0 : Math.min(1, Math.max(0, 1 - c.hp / SPEC[c.k].hp)));
