import * as THREE from 'three';
import { Ground, segDist } from './ground.js';
import { buildBuildings, roofHeight } from './buildings.js';
import { buildWater, buildDecks, buildProps, Signs } from './props.js';
import { common } from './shaders.js';
import { Sky, TIMES } from './sky.js';
import { Effects } from './effects.js';
import { Trees } from './trees.js';
import { Grass } from './grass.js';
import { Life } from './life.js';
import { loadPeople } from './people.js';
import { Sound } from './audio.js';
import { loadMaterials, loadTexture } from './materials.js';
import { look } from './cull.js';
import { Perf, Pacer } from './perf.js';
import { Game } from './game.js';
import { buildGraffiti } from './graffiti.js';
import { buildShops } from './shops.js';
import { inGap } from './drive.js';

const $ = id => document.getElementById(id);

// Kvalitetsnivåer. Upplösningen anpassas hela tiden; räcker inte det sänker spelet själv nivån. G väljer för hand.
// ratio: högsta punkttäthet, ao: antal prov, near: så långt träden har riktiga grenar, every: skuggorna ritas var n:te bildruta
const QUALITY = [
  { name: 'låg', cars: 26, people: 55, ratio: .8, msaa: 0, ao: 0, rays: false, grass: 0, grassR: 20, near: 30, shadow: 1024, every: 3, car: 25, reach: 220, thin: .5 },
  { name: 'medel', cars: 44, people: 130, ratio: 1, msaa: 2, ao: 8, rays: true, grass: 15000, grassR: 24, near: 48, shadow: 2048, every: 2, car: 38, reach: 320, thin: .8 },
  { name: 'hög', cars: 64, people: 200, ratio: 1.5, msaa: 4, ao: 14, rays: true, grass: 42000, grassR: 34, near: 85, shadow: 4096, every: 1, car: 60, reach: 420, thin: 1.4 },
];
const EYE = 1.7, RADIUS = .35, WALK = 2.9, RUN = 6.6, FLY = 28, GRAVITY = 18, JUMP = 6.8;

async function get(url, as) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r[as]();
}

/** Rumsindex: vilka objekt ligger i rutan kring en punkt? */
class Grid {
  constructor(size) { this.s = size; this.m = new Map(); }
  add(o, x0, z0, x1, z1) {
    for (let i = Math.floor(x0 / this.s); i <= Math.floor(x1 / this.s); i++) for (let j = Math.floor(z0 / this.s); j <= Math.floor(z1 / this.s); j++) {
      const k = i * 100003 + j;
      if (!this.m.has(k)) this.m.set(k, []);
      this.m.get(k).push(o);
    }
  }
  at(x, z) { return this.m.get(Math.floor(x / this.s) * 100003 + Math.floor(z / this.s)) || []; }
}

const inside = (rings, x, y) => {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

async function main() {
  const t0 = performance.now(), paint = () => new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 120); }); // låter förloppet synas
  const stage = async (p, text) => { $('bar').firstElementChild.style.transform = `scaleX(${p})`; $('bar').ariaValueNow = Math.round(p * 100); if (text) { $('step').textContent = text; await paint(); } };
  let saved = null;
  try { saved = localStorage.getItem('skarpnack3d.kvalitet'); } catch { /* inget sparat val */ }
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  $('view').addEventListener('webglcontextlost', () => location.reload()); // drivrutinen startades om
  renderer.debug.checkShaderErrors = /[?&]fel\b/.test(location.search); // kontrollen stoppar annars bilden för varje shader
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(68, 1, .1, 2600);
  camera.rotation.order = 'YXZ';
  scene.fog = new THREE.Fog('#fff', 1, 1000); // slår på disen; själva beräkningen finns i shaders.js
  const groups = {}, perf = new Perf(renderer, scene, groups);
  let quality = perf.software || perf.weak ? 0 : 1, autoQuality = true;
  if (saved !== null && QUALITY[saved]) { quality = +saved; autoQuality = false; }

  const [text, world, nav, hb, tb, sat, bodies, foliage] = await Promise.all([get('text/sv.json', 'json'), get('data/world.json', 'json'), get('data/nav.json', 'json'), get('data/height.bin', 'arrayBuffer'), get('data/trees.bin', 'arrayBuffer'), loadTexture('data/sat.png'), loadPeople(),
    loadMaterials(renderer, quality === 0, p => stage(.05 + p * .2))]);

  await stage(.28, 'Målar marken');
  const ground = new Ground(world, new Uint16Array(hb), sat); ground.renderer = renderer;
  const painted = ground.load();
  await stage(.38, 'Bygger husen');
  const houses = buildBuildings(world.buildings);
  await stage(.52, 'Planterar träden');
  const trees = new Trees(new Int16Array(tb), ground, renderer, foliage);
  await stage(.62, 'Ställer ut stolpar, broar och bilar');
  const water = buildWater(world), decks = buildDecks(world), props = buildProps(world, ground), signs = new Signs(ground), life = new Life(nav, world, ground, houses.solids, bodies), sound = new Sound();
  await painted;
  life.seatYaw = s => { if (s[2] !== undefined) return s[2]; const b = props.benches.find(q => q[0] === s[0] && q[1] === s[1]); return b ? b[2] - Math.PI / 2 : 0; };
  const grass = new Grass(ground), sky = new Sky(renderer, scene), effects = new Effects(renderer); effects.perf = perf;
  const tags = buildGraffiti(world, ground, props.benches); props.group.add(tags);
  const shops = buildShops(world, ground); props.group.add(shops);
  life.seats.push(...shops.seats);
  // där folk gärna stannar till: utanför butikerna, vid busshållplatserna och på torget
  for (const s of shops.shops) life.hang.push([s.x + s.nx * .9 + s.nz * 3.6, s.z + s.nz * .9 - s.nx * 3.6, Math.atan2(-s.nz, s.nx) + .6, s.kind < 2 ? 2 : 1, s.kind === 1 ? 'krog' : 'butik']);
  for (const [x, y] of world.props.bus) life.hang.push([x + 1.4, -y + .6, x % 6, 1, 'buss'], [x - 1.2, -y - 1, y % 6, 2, 'buss']);
  scene.add(ground.group, houses.group, trees.group, grass.mesh, water.mesh, decks.mesh, props.group, signs.group, life.group);
  Object.assign(groups, { hus: houses.group, mark: ground.group, 'träd': trees.group, 'gräs': grass.mesh, 'stolpar m.m.': props.group, 'bilar och folk': life.group });
  // framifrån och bakåt: hus skymmer mark, mark skymmer träd, himlen sist
  for (const [o, n] of [[ground.group, 2], [trees.group, 3], [grass.mesh, 4]]) o.traverse(m => { m.renderOrder = n; });

  // ---- ljus
  const sun = new THREE.DirectionalLight(), SHADOW = 95;
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -SHADOW, right: SHADOW, top: SHADOW, bottom: -SHADOW, near: 1, far: 600 });
  sun.shadow.normalBias = .06; sun.shadow.bias = -.0003;
  scene.add(sun, sun.target);
  let time = 0, over = 0;
  const sunDir = common.uSunDir.value;
  async function setTime(i) {
    time = i % TIMES.length;
    const t = TIMES[time];
    if (!await sky.set(t)) return;
    sun.color.set(t.sun); sun.intensity = t.si * (1 - .85 * over);
    shops.material.emissiveIntensity = .1 + t.night * .9;
    effects.exposure = t.exp; life.setBusy(t.night); life.lights = t.night > .3; life.fleet.beam.material.color.setScalar(t.night === 1 ? .55 : .16);
    props.bulbs.material.color.set(t.night > .3 ? '#ffd9a0' : '#b9b7ad').multiplyScalar(t.night > .3 ? 7 : .7);
  }
  /** Regn: gråare himmel, svagare sol, blöt mark. */
  let sunK = 0; function setWeather(rain, wet, changed) { over = Math.min(1, rain * 1.6); common.uOver.value = over; common.uWet.value = wet; sun.intensity = TIMES[time].si * (1 - .85 * over); if (changed || Math.abs(sunK - over) > .3) { sunK = over; sky.set(TIMES[time]); } }
  await setTime(0);

  /** Världens upplösning följer grafikkortets ork; text och karta är alltid skarpa. */
  function applySize() {
    const q = QUALITY[quality], w = innerWidth * Math.min(devicePixelRatio, 2), k = innerWidth * Math.min(devicePixelRatio, q.ratio) * pacer.scale / w, h = innerHeight * Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); if (canvasSize !== innerWidth + ',' + innerHeight) { canvasSize = innerWidth + ',' + innerHeight; renderer.setSize(innerWidth, innerHeight, false); }
    effects.setSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), q); effects.sharp = Math.min(.5, (1 - pacer.scale) * 1.2 + (q.ratio < 1 ? .2 : 0));
  }
  let canvasSize = '';
  const pacer = new Pacer(applySize, () => { if (autoQuality && quality > 0) { quality--; pacer.scale = 1; applyQuality(); toast(`Grafik: ${QUALITY[quality].name} (sänkt för bättre flyt)`); } });
  function applyQuality() {
    const q = QUALITY[quality];
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    pacer.reset(); applySize();
    grass.set(q.grass, q.grassR); life.quota = [q.cars, q.people]; life.fleet.R = q.car; life.fleet.reach = q.reach;
    common.uNear.value = q.near;
    if (sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    renderer.shadowMap.needsUpdate = true;
  }
  perf.stats = () => ({ ...effects.stats, scale: pacer.scale, res: effects.w + ' × ' + effects.h, quality: QUALITY[quality].name });

  // ---- kollision
  const walls = new Grid(8), posts = new Grid(8), roofs = new Grid(16), roadGrid = new Grid(32);
  const wall = (ax, az, bx, bz, lo, hi) => walls.add([ax, az, bx, bz, lo, hi], Math.min(ax, bx) - 1, Math.min(az, bz) - 1, Math.max(ax, bx) + 1, Math.max(az, bz) + 1);
  for (const s of houses.solids) {
    const xs = s.rings[0].map(p => p[0]), zs = s.rings[0].map(p => -p[1]);
    if (!s.low) roofs.add(s, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    s.walls = []; for (const r of s.rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; const w = [a[0], -a[1], b[0], -b[1], s.foot, s.open ? s.foot : s.eave - .1]; w.house = s; s.walls.push(w); walls.add(w, Math.min(a[0], b[0]) - 1, Math.min(-a[1], -b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(-a[1], -b[1]) + 1); });
  }
  for (const f of props.fences) { f.fence = true; walls.add(f, Math.min(f[0], f[2]) - 1, Math.min(f[1], f[3]) - 1, Math.max(f[0], f[2]) + 1, Math.max(f[1], f[3]) + 1); }
  for (const q of [...trees.trunks, ...props.solids]) posts.add(q, q[0] - 2.2, q[1] - 2.2, q[0] + 2.2, q[1] + 2.2);
  // ingen ska stå eller sitta i en vägg: platser för nära ett hus eller staket stryks
  const free = (x, z, r) => !life.indoors(x, z) && walls.at(x, z).every(([ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) >= r; });
  life.hang = life.hang.filter(([x, z, , n]) => free(x, z, n > 1 ? .9 : .4));
  life.seats = life.seats.filter(([x, z]) => free(x, z, .3));
  life.flock.setup(shops.shops, [-150, -142], free);
  for (const s of life.flock.stalls) { const y = ground.height(s.x, s.z); for (const [a, b, c, d] of [[-1.3, -.5, 1.3, -.5], [1.3, -.5, 1.3, .5], [1.3, .5, -1.3, .5], [-1.3, .5, -1.3, -.5]]) wall(s.x + a, s.z + b, s.x + c, s.z + d, y - .2, y + 1.1); } // stånden går inte att gå igenom
  for (const r of ground.roads) if (r.n) for (let i = 0; i + 3 < r.p_.length; i += 2) {
    const [ax, az, bx, bz] = r.p_.slice(i, i + 4);
    roadGrid.add([r, i], Math.min(ax, bx) - 14, Math.min(az, bz) - 14, Math.max(ax, bx) + 14, Math.max(az, bz) + 14);
  }
  const waterLevel = (x, z) => {
    for (const w of lakes) if (inside(w.rings, x, -z)) return w.y;
    return -1e9;
  };
  const lakes = world.water.map(w => ({ y: w.y, rings: w.r.map(r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i] / 10, r[i + 1] / 10]); return o; }) }));

  /** Högsta yta man kan stå på vid (x, z) givet fötternas höjd. */
  function floorAt(x, z, feet) {
    const inne = game_?.rooms.floor(feet) ?? null; if (inne !== null) return inne; // i ett rum är golvet rummets
    const huset = game_?.destruct?.indoorFloor(x, z, feet) ?? null; if (huset !== null) return huset;
    let y = Math.max(ground.height(x, z), waterLevel(x, z) - 1.15);
    for (const d of decks.paths) for (let i = 0; i + 1 < d.pts.length; i++) {
      const s = segDist(x, z, d.flat, i * 2);
      if (s[0] > d.w / 2) continue;
      const h = d.pts[i][1] + (d.pts[i + 1][1] - d.pts[i][1]) * s[5];
      if (feet > h - .8 && h > y) y = h;
    }
    y = Math.max(y, game_?.destruct?.pile(x, z, feet) ?? -1e9);
    for (const s of roofs.at(x, z)) if (!s.gone && inside(s.rings, x, -z)) {
      const h = roofHeight(s, x, -z);
      if (h > y && (s.foot < 0 || feet > s.foot)) y = h;
    }
    return y;
  }
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  let yaw = 0, pitch = 0, flying = false, grounded = true, bob = 0;

  function collide() {
    for (let pass = 0; pass < 3; pass++) {
      for (const w of walls.at(pos.x, pos.z)) {
        if (pos.y > w[5] - .25 || pos.y + EYE < w[4] || inGap(w, pos.x, pos.z)) continue;
        const s = segDist(pos.x, pos.z, w, 0);
        if (s[0] < RADIUS && s[0] > 1e-6) { const k = (RADIUS - s[0]) / s[0]; pos.x += (pos.x - s[1]) * k; pos.z += (pos.z - s[2]) * k; }
      }
      for (const [x, z, r] of posts.at(pos.x, pos.z)) {
        const dx = pos.x - x, dz = pos.z - z, d = Math.hypot(dx, dz), m = r + RADIUS;
        if (d < m && d > 1e-6 && pos.y < ground.height(x, z) + 1.5) { pos.x = x + dx / d * m; pos.z = z + dz / d * m; }
      }
      for (const [x, z, r, lo, hi] of life.solids) {
        const dx = pos.x - x, dz = pos.z - z, d = Math.hypot(dx, dz), m = r + RADIUS;
        if (d < m && d > 1e-6 && pos.y < hi - .2 && pos.y + EYE > lo) { pos.x = x + dx / d * m; pos.z = z + dz / d * m; }
      }
    }
    pos.x = Math.min(Math.max(pos.x, -world.hx + 3), world.hx - 3);
    pos.z = Math.min(Math.max(pos.z, -world.hy + 3), world.hy - 3);
  }

  function step(dt) {
    if (game_.car) { game_.step(dt); return; }
    const still = game_.frozen > 0 || game_.P.hp <= 0 || game_.handsUp;
    let f = still ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = still ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const L = Math.hypot(f, r) || 1, fast = keys.ShiftLeft || keys.ShiftRight;
    f /= L; r /= L;
    const wading = !flying && waterLevel(pos.x, pos.z) > pos.y + .5;
    const sp = flying ? FLY * (fast ? 3 : 1) : (game_.aiming ? 1.9 : fast ? RUN : WALK) * (wading ? .45 : 1) * (game_.boost.speed || 1);
    const tx = (-Math.sin(yaw) * f + Math.cos(yaw) * r) * sp, tz = (-Math.cos(yaw) * f - Math.sin(yaw) * r) * sp, k = 1 - Math.exp(-dt * (grounded || flying ? 12 : 3));
    vel.x += (tx - vel.x) * k; vel.z += (tz - vel.z) * k;
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    if (flying) {
      pos.y += ((keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0)) * sp * .6 * dt;
      pos.x = Math.min(Math.max(pos.x, -world.hx + 3), world.hx - 3);
      pos.z = Math.min(Math.max(pos.z, -world.hy + 3), world.hy - 3);
      pos.y = Math.min(Math.max(pos.y, floorAt(pos.x, pos.z, pos.y) + .3), 600);
      return;
    }
    collide();
    if (grounded && keys.Space && !still) { vel.y = JUMP; grounded = false; }
    vel.y -= GRAVITY * dt;
    pos.y += vel.y * dt;
    const y = floorAt(pos.x, pos.z, pos.y);
    if (pos.y <= y || (grounded && pos.y < y + .5)) { pos.y = y; vel.y = 0; grounded = true; } else grounded = false;
    if (grounded) bob += Math.hypot(vel.x, vel.z) * dt;
  }

  let settled = false, game_ = null;
  const ahead = () => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  function teleport(x, z) {
    if (game_?.car) game_.leave(true);
    pos.set(x, 0, z);
    if (!flying) {
      // välj en fri punkt i närheten så att man inte hamnar i ett hus
      const bad = (a, b) => roofs.at(a, b).some(s => s.foot < 0 && inside(s.rings, a, -b));
      search: for (let d = 0; d < 80; d += 1.5) for (let a = 0; a < 6.28; a += .5) {
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (!bad(px, pz)) { pos.x = px; pos.z = pz; break search; }
      }
    }
    vel.set(0, 0, 0);
    pos.y = floorAt(pos.x, pos.z, 1e4) + (flying ? 60 : 0);
    collide();
    grounded = true;
    if (settled) houses.update(pos.x, pos.z, QUALITY[quality].reach, 1500, 250);
    if (settled) { life.cars.length = 0; life.folk.splice(0, 1e9, ...life.folk.filter(p => p.keep)); life.update(.01, pos, ahead(), true); } // nytt liv runt den nya platsen
    settled = true;
  }

  // ---- platser att hitta
  const store = 'skarpnack3d.hittade';
  let found = new Set();
  try { found = new Set(JSON.parse(localStorage.getItem(store)) || []); } catch { /* ingen sparad resa */ }
  const beams = new Map(), beamGeo = new THREE.CylinderGeometry(1.2, 1.2, 60, 16, 1, true).translate(0, 30, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false, fog: false });
  for (const [n, x, y] of world.finds) if (!found.has(n)) {
    const m = new THREE.Mesh(beamGeo, beamMat); m.position.set(x, ground.height(x, -y), -y); m.visible = false; beams.set(n, m); scene.add(m);
  }
  let toastTimer;
  const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3200); };
  const count = () => { $('count').textContent = `${world.finds.filter(f => found.has(f[0])).length} av ${world.finds.length} platser hittade`; };
  count();
  function explore() {
    for (const [n, x, y, r] of world.finds) if (!found.has(n) && !flying && Math.hypot(pos.x - x, pos.z + y) < r) {
      found.add(n); scene.remove(beams.get(n)); count();
      try { localStorage.setItem(store, JSON.stringify([...found])); } catch { /* privat läge */ }
      toast(world.finds.every(f => found.has(f[0])) ? `${n}. Du har hittat alla platser!` : `Du hittade ${n}`);
    }
    let best = [14, ''];
    for (const [r, i] of roadGrid.at(pos.x, pos.z)) { const d = segDist(pos.x, pos.z, r.p_, i)[0] - r.width / 2; if (d < best[0]) best = [d, r.n]; }
    $('street').textContent = best[1]; if (best[1]) game_.street = best[1];
    best = [35, ''];
    if (!game_.story.cur) for (const [n, x, y] of world.places) { const d = Math.hypot(pos.x - x, pos.z + y); if (d < best[0]) best = [d, n]; }
    $('near').textContent = best[1] && `Nära: ${best[1]}`;
  }

  // ---- kartor (målas från samma marktextur, med hus ovanpå)
  const mapImg = document.createElement('canvas'), k0 = ground.base.width / (2 * world.hx);
  mapImg.width = ground.base.width; mapImg.height = ground.base.height;
  {
    const c = mapImg.getContext('2d');
    c.drawImage(ground.base, 0, 0);
    c.setTransform(k0, 0, 0, k0, world.hx * k0, world.hy * k0);
    const ring = r => r.forEach((p, i) => (i ? c.lineTo(p[0], -p[1]) : c.moveTo(p[0], -p[1])));
    c.fillStyle = '#4b83a3';
    for (const w of lakes) { c.beginPath(); w.rings.forEach(ring); c.fill('evenodd'); }
    c.fillStyle = '#e3cdb8'; c.strokeStyle = '#7d5c4a'; c.lineWidth = .8;
    for (const s of houses.solids) { c.beginPath(); s.rings.forEach(r => { ring(r); c.closePath(); }); c.fill('evenodd'); c.stroke(); }
  }
  const mini = $('mini').getContext('2d');
  function arrow(c, s) { c.beginPath(); c.moveTo(0, -s); c.lineTo(s * .65, s * .8); c.lineTo(0, s * .45); c.lineTo(-s * .65, s * .8); c.closePath(); c.fillStyle = '#e0322b'; c.strokeStyle = '#fff'; c.lineWidth = s * .2; c.fill(); c.stroke(); }
  function drawMini() {
    const c = mini, z = 1.4;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#5a6f46'; c.fillRect(0, 0, 400, 400);
    c.translate(200, 200); c.rotate(yaw); c.scale(z, z); c.translate(-pos.x, -pos.z);
    c.drawImage(mapImg, -world.hx, -world.hy, world.hx * 2, world.hy * 2);
    const path = (p, w, col) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.stroke(); };
    if (game_.path?.length > 1) { path(game_.path, 7, '#3a1d6b'); path(game_.path, 4.5, '#c58bff'); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    const spot = (x, y, col, t, edge) => { const dx = (x - pos.x) * z, dz = (y - pos.z) * z, u = dx * Math.cos(yaw) - dz * Math.sin(yaw), v = dx * Math.sin(yaw) + dz * Math.cos(yaw), L = Math.hypot(u, v), q = Math.min(1, 180 / L); if (q < 1 && !edge) return; const X = 200 + u * q, Y = 200 + v * q; c.beginPath(); c.arc(X, Y, t ? 12 : 7, 0, 7); c.fillStyle = col; c.strokeStyle = '#14181a'; c.lineWidth = 2.5; c.fill(); c.stroke(); if (t) { c.font = '700 16px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#14181a'; c.fillText(t, X, Y + 1); } };
    for (const o of game_.city.cache || []) spot(o[0], o[1], o[2], o[3]);
    for (const p of game_.fight.fighters) if (!p.neutral && p.hp > 0) spot(p.x, p.z, p.team === 'polis' ? '#4c8dff' : '#ff4a3d'); for (const p of game_.police.cars) if (p.crew && (game_.police.stars || Math.hypot(p.x - pos.x, p.z - pos.z) < 90)) spot(p.x, p.z, '#4c8dff');
    for (const o of game_.story.marks()) spot(o[0], o[1], '#ffd34d', o[3], true); if (game_.dest) spot(game_.dest.x, game_.dest.z, '#c58bff', '', true);
    if (!game_.story.cur) for (const [n, x, y] of world.finds) if (!found.has(n)) {
      const dx = (x - pos.x) * z, dz = (-y - pos.z) * z, u = dx * Math.cos(yaw) - dz * Math.sin(yaw), v = dx * Math.sin(yaw) + dz * Math.cos(yaw), q = Math.min(1, 182 / Math.hypot(u, v));
      if (q < 1) continue; c.beginPath(); c.arc(200 + u * q, 200 + v * q, 5, 0, 7); c.fillStyle = '#fff'; c.strokeStyle = '#463800'; c.lineWidth = 2; c.fill(); c.stroke();
    }
    c.translate(200, 200); arrow(c, 16);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.font = '700 26px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 5; c.strokeStyle = '#0009'; c.fillStyle = '#fff';
    const nx = 200 + Math.sin(yaw) * 178, ny = 200 - Math.cos(yaw) * 178;
    c.strokeText('N', nx, ny); c.fillText('N', nx, ny);
  }
  function drawMap() {
    const cv = $('mapc'), s = Math.min(innerHeight * .86 / (2 * world.hy), innerWidth * .94 / (2 * world.hx)), dpr = Math.min(devicePixelRatio, 2);
    cv.style.width = 2 * world.hx * s + 'px'; cv.style.height = 2 * world.hy * s + 'px';
    cv.width = 2 * world.hx * s * dpr; cv.height = 2 * world.hy * s * dpr;
    const c = cv.getContext('2d'), X = x => (x + world.hx) * s, Z = z => (z + world.hy) * s;
    c.scale(dpr, dpr); c.drawImage(mapImg, 0, 0, 2 * world.hx * s, 2 * world.hy * s);
    c.font = '600 13px "Segoe UI", system-ui'; c.textBaseline = 'middle'; c.lineWidth = 3.5; c.lineJoin = 'round';
    const used = world.finds.map(([, x, y]) => [X(x) - 5, Z(-y), 10]); // etiketter får inte täcka punkterna
    for (const [n, x, y] of world.finds) {
      const px = X(x), pz = Z(-y), hit = found.has(n), w = c.measureText(n).width;
      c.beginPath(); c.arc(px, pz, 5, 0, 7); c.fillStyle = hit ? '#5fd07a' : '#ffd34d'; c.strokeStyle = '#222'; c.lineWidth = 1.5; c.fill(); c.stroke();
      // närmaste lediga plats till höger eller vänster om punkten
      let tx = px + 9, ty = pz;
      search: for (const o of [0, 15, -15, 30, -30, 45, -45, 60, -60]) for (const side of [px + 9, px - 9 - w]) {
        const v = pz + o;
        if (side < 4 || side + w > 2 * world.hx * s - 4 || v < 9 || v > 2 * world.hy * s - 9) continue;
        if (used.some(u => Math.abs(u[1] - v) < 15 && side < u[0] + u[2] + 6 && u[0] < side + w + 6)) continue;
        tx = side; ty = v;
        break search;
      }
      used.push([tx, ty, w]);
      c.lineWidth = 3.5; c.strokeStyle = '#1a241d'; c.strokeText(n, tx, ty); c.fillStyle = '#fff'; c.fillText(n, tx, ty);
    }
    if (game_.path?.length > 1) for (const [w, col] of [[6, '#3a1d6b'], [3.5, '#c58bff']]) { c.beginPath(); game_.path.forEach((p, i) => (i ? c.lineTo(X(p[0]), Z(p[1])) : c.moveTo(X(p[0]), Z(p[1])))); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
    for (const o of [...game_.city.list(), ...game_.story.marks()]) if (o[3]) { c.beginPath(); c.arc(X(o[0]), Z(o[1]), 8.5, 0, 7); c.fillStyle = o[2]; c.strokeStyle = '#14181a'; c.lineWidth = 1.5; c.fill(); c.stroke(); c.font = '700 11px system-ui'; c.textAlign = 'center'; c.fillStyle = '#14181a'; c.fillText(o[3], X(o[0]), Z(o[1]) + .5); c.textAlign = 'left'; }
    c.save(); c.translate(X(pos.x), Z(pos.z)); c.rotate(-yaw); arrow(c, 11); c.restore();
  }

  // ---- styrning
  let started = false;
  const keys = {}, view = $('view'), mouse = [false, false];
  let state = 'start';
  const setState = s => {
    state = s;
    for (const k in keys) keys[k] = false;
    $('start').hidden = s !== 'start'; $('bigmap').hidden = s !== 'map'; $('hud').hidden = s === 'start'; mouse[0] = mouse[1] = false; if (s === 'menu') document.exitPointerLock?.();
    if (s === 'map') drawMap();
  };
  // vissa webbläsare nekar pekarlås; då går det att dra med musen i stället
  const lock = () => { try { view.requestPointerLock()?.catch?.(() => {}); } catch { /* dra med musen */ } };
  const play = () => { started = true; setState('play'); lock(); sound.start(); };
  $('go').onclick = play;
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && state === 'play') setState('start');
  });
  view.addEventListener('mousedown', e => { if (state !== 'play') return; if (!document.pointerLockElement && !navigator.webdriver) { lock(); return; } if (e.button === 0) { mouse[0] = true; game_.pressed = true; } if (e.button === 2) mouse[1] = true; });
  addEventListener('mouseup', e => { if (e.button === 0) mouse[0] = false; if (e.button === 2) mouse[1] = false; }); addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (state === 'play' && !game_.car && !game_.frozen) game_.fight.cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
  addEventListener('mousemove', e => {
    if (state !== 'play' || !(document.pointerLockElement || e.buttons)) return;
    const m = game_.aiming ? .0011 : .0022; yaw -= e.movementX * m; pitch = Math.min(1.4, Math.max(-1.4, pitch - e.movementY * m)); game_.look = game_.time;
  });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP' && !e.repeat) { perf.toggle(); return; }
    if (state === 'start' || state === 'menu') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'KeyM') { if (state === 'map') play(); else { setState('map'); document.exitPointerLock?.(); } return; }
      if (e.code === 'Escape') { setState('start'); return; }
      if (e.code === 'KeyT') { const h = game_.day % 24, n = [5.5, 11, 18.5, 22].find(v => v > h) ?? 29.5; game_.day += n - h; game_.city.setClock(); toast(TIMES[game_.city.tod].name); }
      if (e.code === 'KeyB' && perf.on) measure();
      if (e.code === 'KeyN') toast(sound.toggle() ? 'Ljud på' : 'Ljud av');
      if (e.code === 'KeyG') {
        quality = (quality + QUALITY.length - 1) % QUALITY.length; autoQuality = false; pacer.scale = 1; applyQuality();
        try { localStorage.setItem('skarpnack3d.kvalitet', quality); } catch { /* privat läge */ }
        toast(`Grafik: ${QUALITY[quality].name}`);
      }
      if (state === 'play' && game_.key(e.code)) return;
      if (e.code === 'KeyF' && state === 'play' && (game_.car || game_.story.cur || game_.police.stars)) toast('Du kan inte flyga just nu');
      else if (e.code === 'KeyF' && state === 'play') { flying = !flying; vel.y = 0; grounded = false; if (flying) pos.y += 15; toast(flying ? 'Flyger' : 'Till fots'); }
    }
    if (state === 'play') keys[e.code] = true;
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse[0] = mouse[1] = false; }); addEventListener('beforeunload', () => { if (started && !game_.story.cur && !game_.police.stars) game_.save(); });
  $('mapc').onclick = e => {
    const r = $('mapc').getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 2 * world.hx - world.hx, z = (e.clientY - r.top) / r.height * 2 * world.hy - world.hy;
    if (e.shiftKey && !game_.story.cur && !game_.police.stars) { teleport(x, z); play(); return; }
    game_.setGoal(x, z); game_.gps(9); drawMap(); toast('Vägen är utmärkt');
  };
  const resize = () => { applyQuality(); if (state === 'map') drawMap(); };
  addEventListener('resize', resize);
  resize();

  const aim = { get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get pitch() { return pitch; }, set pitch(v) { pitch = Math.min(1.4, Math.max(-1.4, v)); } };
  const G = new Game({ houses, props, trees, storefronts: shops.shops, world, text, bodies, ground, life, sound, effects, camera, walls, posts, roofs, roadGrid, inside, floorAt, waterLevel, teleport, toast, setTime, setWeather, pos, vel, keys, mouse, aim, ahead, setState, resume: () => { if (state === 'menu') play(); }, flying: () => flying }); G.mouse = mouse; game_ = G;
  scene.add(G.group); groups['figurer och effekter'] = G.group;
  teleport(world.spawn[0], -world.spawn[1]);
  await stage(.7, 'Målar marken närmast dig');
  await ground.settle(pos.x, pos.z);
  life.update(.01, pos, ahead(), true);

  /** Kör samma sträcka varje gång i 22 m/s (80 km/h) och visar siffrorna. */
  function measure() {
    if (perf.run) return;
    const back = [pos.x, pos.z, flying, yaw, pitch], path = [[-300, 420], [-61, 86], [45, -120], [30, -560]], L = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), all = L[0] + L[1] + L[2];
    perf.toggle(); toast('Mätrunda pågår, rör ingenting');
    flying = true; life.cars.length = 0; life.folk.splice(0, 1e9, ...life.folk.filter(p => p.keep));
    perf.startRun(t => {
      let d = t * all, i = 0; while (i < 2 && d > L[i]) d -= L[i++];
      const [a, b] = [path[i], path[i + 1]], u = Math.min(1, d / L[i]), want = Math.atan2(a[0] - b[0], a[1] - b[1]);
      pos.x = a[0] + (b[0] - a[0]) * u; pos.z = a[1] + (b[1] - a[1]) * u; pos.y = Math.max(floorAt(pos.x, pos.z, 1e4) + 1, ground.height(pos.x, pos.z) + 2); vel.set(0, 0, 0);
      yaw = t ? yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * .06 : want; pitch = 0;
    }, all / 22, r => {
      flying = back[2]; teleport(back[0], back[1]); [, , , yaw, pitch] = back;
      const text = Object.entries(r).map(([k, v]) => `${k.padEnd(24)}${v}`).join('\n');
      perf.on = false; $('perf').hidden = false; $('perf').textContent = `Mätrunda klar (kopierad, klistra in i chatten)\n\n${text}\n\nP stänger`; perf.result = r;
      navigator.clipboard?.writeText(text).catch(() => {});
    });
  }

  let forest = 0, hard = false, last = performance.now(), tick = 0;
  const speed = [0, 0], was = pos.clone(); let avgCpu = 5;
  function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, .1)), before = last;
    last = now; tick++;
    perf.begin();
    if (state === 'play' && document.visibilityState === 'visible') pacer.update(now - before, avgCpu, perf.gpuMs);
    if (state === 'play') for (let n = Math.ceil(dt / .017), i = 0; i < n; i++) step(dt / n);
    G.update(dt, grounded, state === 'play'); G.view(camera, dt); G.vm.update(dt, camera);
    if (state === 'start' && !started) { camera.position.set(pos.x, pos.y + 1.7, pos.z); camera.rotation.set(.02, yaw + now * .00003, 0); }
    sky.dome.position.copy(camera.position);
    common.uTime.value = now / 1000;
    // flytta skuggkameran i hela texelsteg så att skuggorna inte flimrar
    const g = 2 * SHADOW / 1024 * 8, cx = Math.round(pos.x / g) * g, cz = Math.round(pos.z / g) * g, cy = Math.round(pos.y / 2) * 2;
    sun.target.position.set(cx, cy, cz);
    sun.position.set(cx, cy, cz).addScaledVector(sunDir, 300);
    common.uHaze.value = flying ? .0006 : .0011;
    look(camera); perf.mark('rörelse');
    houses.update(camera.position.x, camera.position.z, QUALITY[quality].reach, 1500, state === 'play' ? 2.5 : 12); perf.mark('husladdning');
    props.update(camera.position, yaw, pitch, QUALITY[quality].reach / 420); if (tick % 12 === 5) props.light((x, z, a) => life.phase(Math.abs(Math.sin(a)) > Math.abs(Math.cos(a)) ? 0 : 1)); if (tick % 12 === 0) ground.detail(pos.x, pos.z, QUALITY[quality].thin);
    trees.update(camera.position, yaw, pitch, QUALITY[quality].thin); perf.mark('träd');
    if (state === 'play' || state === 'start' && !started) life.update(dt, pos, ahead()); else life.draw(pos, life.busy < .5, 0);
    perf.mark('bilar och folk');
    if (tick % 2 === 0) { Object.assign(sound.ear, { x: pos.x, y: pos.y + 1.6, z: pos.z, yaw, inside: G.car && !G.first ? 0 : G.car ? 1 : 0 }); const on = state === 'play'; sound.update({ cars: on ? life.cars : [], forest, night: TIMES[time].night, high: Math.max(0, pos.y - ground.height(pos.x, pos.z)), walked: on && grounded && !G.car ? bob : sound.step * .78 + .01, ground: G.wet > .5 && hard ? 'wet' : hard ? 'hard' : forest > .3 ? 'gravel' : 'grass', car: on ? G.car : null, gas: G.gas || 0, siren: on ? G.siren : null, rain: G.city.weather.rain, fire: G.fight.burning.reduce((m, c) => Math.max(m, .3 / (1 + ((c.x - pos.x) ** 2 + (c.z - pos.z) ** 2) / 90)), 0), city: 1 - forest }); }
    if (state === 'play' || state === 'menu') G.ui.update(dt, innerWidth, innerHeight); effects.trip(G.boost, G.time, G.P.hp <= 0 ? 1 : 0, G.car ? Math.min(1, Math.max(0, Math.abs(G.car.v) - 14) / 24) : 0);
    grass.update(camera.position, pos, yaw);
    if (dt > 0) { speed[0] += ((pos.x - was.x) / dt - speed[0]) * .1; speed[1] += ((pos.z - was.z) / dt - speed[1]) * .1; } if (Math.hypot(...speed) > 90) speed.fill(0); was.copy(pos);
    ground.update(pos.x, pos.z, ...speed); perf.mark('mark');
    if (tick % 10 === 0) {
      for (const m of beams.values()) m.visible = Math.hypot(m.position.x - pos.x, m.position.z - pos.z) > 12;
      if (state !== 'start') explore();
      const n = trees.count(pos.x, pos.z); forest = Math.min(1, n / 40);
      hard = roadGrid.at(pos.x, pos.z).some(([r, i]) => segDist(pos.x, pos.z, r.p_, i)[0] < r.width / 2);
      signs.update(pos.x, pos.z);
    }
    if (state === 'play' && tick % 3 === 0) drawMini();
    perf.mark('karta och skyltar');
    if (tick % QUALITY[quality].every === 0) renderer.shadowMap.needsUpdate = true;
    renderer.info.reset(); effects.render(scene, camera); perf.mark('ritkommandon');
    avgCpu = avgCpu * .95 + (performance.now() - perf.t0) * .05;
    perf.frame(now - before);
  }

  // ---- förbered alla shaders och skicka all grafik till kortet innan spelet börjar, så att inget hackar första gången det syns
  await stage(.8, 'Förbereder grafiken');
  for (const o of [ground.group, trees.group, props.group, decks.mesh, water.mesh]) o.traverse(m => { m.updateMatrixWorld(); m.matrixAutoUpdate = false; if (m.geometry && !m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); });
  signs.update(pos.x, pos.z); houses.update(pos.x, pos.z, QUALITY[quality].reach, 1500, 1e9);
  const undo = [], put = (o, k, v) => { undo.push([o, k, o[k]]); o[k] = v; };
  scene.traverse(m => { put(m, 'visible', true); if (!m.geometry) return; put(m, 'frustumCulled', false); if (m.isInstancedMesh && !m.count) put(m, 'count', 1); if (m.n === 0) put(m, 'n', 1); });
  camera.position.set(pos.x, pos.y + EYE, pos.z); look(camera);
  renderer.setRenderTarget(effects.main);
  await Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, 20000))]);
  await stage(.92, 'Laddar upp till grafikkortet');
  // bara de stora arrayerna som aldrig ändras släpps ur datorns minne
  for (const o of [props.group]) o.traverse(m => { if (m.isMesh && !m.isInstancedMesh) for (const [k, a] of Object.entries(m.geometry.attributes)) if (!(k === 'position' && m.userData.keep)) a.onUpload(function () { this.array = null; }); });
  effects.main.viewport.set(0, 0, 16, 16); // allt skickas till kortet, men nästan inga bildpunkter ritas
  renderer.shadowMap.needsUpdate = true; effects.render(scene, camera);
  for (const [o, k, v] of undo) o[k] = v;
  effects.main.viewport.set(0, 0, effects.main.width, effects.main.height);
  ground.detail(pos.x, pos.z, QUALITY[quality].thin);
  renderer.shadowMap.needsUpdate = true; effects.render(scene, camera);
  renderer.getContext().finish();
  await stage(1, 'Klart');
  perf.load.total = performance.now() - t0; last = performance.now(); pacer.reset();
  renderer.setAnimationLoop(frame);
  { // startmenyn
    const back = Game.saved(), go = $('go'), neu = $('new'); go.textContent = back ? 'Fortsätt' : 'Börja spela'; neu.hidden = !back; let first = true;
    go.onclick = () => { if (first && back) G.loadSave(back); if (first && !back) G.wait(1500).then(() => { G.ui.say(null, 'Gå till det gula ljuset och tryck E för att träffa Viggo.', 8); G.story.phone(); }); first = false; neu.hidden = false; go.textContent = 'Fortsätt'; play(); };
    let sure = 0; neu.onclick = async () => { if (!sure) { sure = 1; neu.textContent = 'Säker? Det sparade försvinner'; setTimeout(() => { sure = 0; neu.textContent = 'Nytt spel'; }, 4000); return; } sure = 0; neu.textContent = 'Nytt spel'; first = false; go.textContent = 'Fortsätt'; await G.reset(); play(); G.story.phone(); };
    for (const k of ['fx', 'env', 'voice']) { const e = $('v_' + k); try { const v = localStorage.getItem('skarpnack3d.ljud.' + k); if (v !== null) sound.vol[k] = +v; } catch { /* privat läge */ } e.value = sound.vol[k]; e.oninput = () => { sound.set(k, +e.value); try { localStorage.setItem('skarpnack3d.ljud.' + k, e.value); } catch { /* privat läge */ } }; }
  }
  $('load').hidden = true; $('go').hidden = $('go').disabled = false; $('go').focus();
  if (perf.software) $('step').parentElement.insertAdjacentHTML('afterend', '<p>Webbläsaren använder inte datorns grafikkort, därför går spelet trögt. Slå på ”Använd grafikacceleration” i webbläsarens inställningar och starta om den.</p>');
  sky.preload(TIMES.slice(1), renderer, () => new Promise(r => setTimeout(r, 1500)));

  // för felsökning och automatiska tester i webbläsarens konsol
  window.game = { G, tags, shops, houses, props, perf, pacer, measure, applyQuality, tick: dt => frame(last + dt * 1000), pos, teleport, floorAt, step, keys, setTime, renderer, scene, camera, effects, world, ground, found, life, sound,
    look: (y, p) => { yaw = y; pitch = p; }, fly: v => { flying = v; }, state: () => state };
}

main().catch(e => {
  console.error(e);
  $('load').hidden = true; $('go').hidden = false; $('go').textContent = 'Spelet kunde inte starta';
  document.querySelector('#start p').textContent = location.protocol === 'file:'
    ? 'Spelet måste köras via den lokala servern: kör "npm start" och öppna http://localhost:3000.'
    : `Något gick fel: ${e.message}. Webbläsaren behöver stöd för WebGL 2.`;
});
