// Stolpar, parkerade bilar, broar, staket, vatten och skyltar.
import * as THREE from 'three';
import { atmos, std } from './shaders.js';
import { segDist } from './ground.js';
import { seen, flush } from './cull.js';

/** Slår ihop färgade delar till en geometri. Varje del: [geometri, färg]. */
function merge(parts) {
  const p = [], n = [], c = [];
  for (const [g0, color] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, k = new THREE.Color(color);
    p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) c.push(k.r, k.g, k.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
const box = (w, h, d, x, y, z, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
const cyl = (a, b, h, x, y, z, n = 6) => new THREE.CylinderGeometry(a, b, h, n).translate(x, y, z);

export function buildWater(world) {
  const pos = [];
  for (const w of world.water) {
    const rings = w.r.map(r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i] / 10, r[i + 1] / 10)); return o; });
    const all = rings.flat();
    for (const f of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) for (const j of f) pos.push(all[j].x, w.y, -all[j].y);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const m = atmos(new THREE.MeshStandardMaterial({ color: '#0d2226', roughness: .06, transparent: true, side: THREE.DoubleSide }), 'vatten', s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;')
      .replace('#include <normal_fragment_maps>', `
      float dist = length(vFogW), e = .02 + dist * .0006;
      #define WH(p) (texture2D(uNoise, (p) * .021 + uTime * vec2(.006, .004)).r * 1.2 + texture2D(uNoise, (p) * .067 - uTime * vec2(.011, -.008)).a * .5 + texture2D(uNoise, (p) * .23 + uTime * vec2(.02, .03)).r * .12)
      float w0 = WH(vP); vec2 gr = vec2(WH(vP + vec2(e, 0.)) - w0, WH(vP + vec2(0., e)) - w0) / e;
      float gust = .35 + .9 * texture2D(uNoise, vP * .004 + uTime * .002).a;
      vec3 wn = normalize(vec3(-gr.x * .16 * gust, 1., -gr.y * .16 * gust));
      normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
      // djupare och mindre genomskinligt på håll
      diffuseColor.a = mix(.72, .98, pow(1. - abs(normalize(vFogW).y), 3.));`)
      .replace('#include <opaque_fragment>', `
      { vec3 v = normalize(vFogW), r = reflect(v, wn); r.y = abs(r.y);
        float fr = .02 + .98 * pow(1. - max(dot(-v, wn), 0.), 5.);
        // skogen runt sjön speglas som en mörk rand vid horisonten
        outgoingLight *= mix(1., .45, smoothstep(.22, .06, r.y) * fr); }
      #include <opaque_fragment>`);
  });
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true;
  return { mesh };
}

export function buildDecks(world) {
  const parts = { p: [], c: [] }, paths = [];
  const quad = (a, b, c, d, col) => { for (const v of [a, b, c, a, c, d]) { parts.p.push(...v); parts.c.push(col.r, col.g, col.b); } };
  const road = new THREE.Color('#5d5f63'), wood = new THREE.Color('#94805f'), conc = new THREE.Color('#a19e97'), rail = new THREE.Color('#59636a');
  for (const d of world.decks) {
    const pts = [];
    for (let i = 0; i < d.p.length; i += 3) pts.push([d.p[i], d.p[i + 2], -d.p[i + 1]]);
    const side = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [-(b[2] - a[2]) / L * d.w / 2, (b[0] - a[0]) / L * d.w / 2];
    });
    const at = (i, s, dy, grow = 0) => [pts[i][0] + side[i][0] * s * (1 + grow), pts[i][1] + dy, pts[i][2] + side[i][1] * s * (1 + grow)];
    const T = d.k === 'path' || d.k === 'footway' ? .25 : .7, top = d.k === 'path' ? wood : road;
    for (let i = 0; i + 1 < pts.length; i++) {
      quad(at(i, -1, 0), at(i, 1, 0), at(i + 1, 1, 0), at(i + 1, -1, 0), top);
      quad(at(i, -1, -T), at(i + 1, -1, -T), at(i + 1, 1, -T), at(i, 1, -T), conc);
      for (const s of [-1, 1]) {
        quad(at(i, s, -T), at(i, s, .15), at(i + 1, s, .15), at(i + 1, s, -T), conc);
        for (const y of [.5, .8, 1.1]) quad(at(i, s, y - .04), at(i, s, y), at(i + 1, s, y), at(i + 1, s, y - .04), rail);
        const e = at(i, s, 0), dx = (pts[i + 1][0] - pts[i][0]) * .02, dz = (pts[i + 1][2] - pts[i][2]) * .02;
        quad([e[0] - dx, e[1], e[2] - dz], [e[0] + dx, e[1], e[2] + dz], [e[0] + dx, e[1] + 1.1, e[2] + dz], [e[0] - dx, e[1] + 1.1, e[2] - dz], rail);
      }
    }
    paths.push({ pts, w: d.w, flat: pts.flatMap(p => [p[0], p[2]]) });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(parts.p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(parts.c, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, std({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, paths };
}

export function buildProps(world, ground) {
  const group = new THREE.Group(), mat = std({ vertexColors: true }), solids = [], sets = [];
  const M = new THREE.Matrix4(), C = new THREE.Color();
  const put = (geo, list, colors, shadow = true, material = mat, reach = 160) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach(([x, z, a, dy = 0], i) => {
      m.setMatrixAt(i, M.makeRotationY(a).setPosition(x, ground.height(x, z) + dy, z));
      if (colors) m.setColorAt(i, C.set(colors[i % colors.length]));
    });
    m.castShadow = shadow; m.frustumCulled = false;
    // bara det som syns ritas; det närmaste utanför bild behövs till skuggorna
    geo.computeBoundingSphere(); m.all = 0; m.onBeforeShadow = () => { m.main = m.count; m.count = m.all; }; m.onAfterShadow = () => { m.count = m.main; };
    sets.push({ m, list, src: m.instanceMatrix.array.slice(), r: geo.boundingSphere.radius, h: geo.boundingSphere.center.y, reach, shadow });
    group.add(m);
    return m;
  };
  // vänder föremål mot närmaste väg
  const facing = ([x, y]) => {
    const z = -y;
    let best = [30, 0, 1];
    for (const r of ground.roads) {
      if (x < r.b[0] - 30 || x > r.b[2] + 30 || z < r.b[1] - 30 || z > r.b[3] + 30) continue;
      for (let i = 0; i + 3 < r.p_.length; i += 2) { const s = segDist(x, z, r.p_, i); if (s[0] < best[0] && s[0] > .05) best = [s[0], s[1] - x, s[2] - z]; }
    }
    return [x, z, Math.atan2(best[1], best[2])];
  };
  const P = k => (world.props[k] || []).map(facing);
  const lamps = P('lamp');
  put(merge([[cyl(.05, .08, 5.4, 0, 2.7, 0), '#4a5052'], [box(.1, .08, 1, 0, 5.4, .45), '#4a5052'], [box(.28, .1, .5, 0, 5.38, .9), '#33383a']]), lamps, null, true, mat, 420);
  const bulb = atmos(new THREE.MeshBasicMaterial({ color: '#ffe2ae' }), 'lampa');
  const bulbs = put(box(.24, .05, .44, 0, 5.31, .9), lamps, null, false, bulb, 900);
  const benches = P('bench');
  put(merge([[box(1.7, .06, .45, 0, .45, 0), '#8a6a45'], [box(1.7, .4, .05, 0, .75, -.22), '#8a6a45'], [box(.08, .45, .4, -.7, .22, 0), '#444'], [box(.08, .45, .4, .7, .22, 0), '#444']]), benches);
  put(merge([[cyl(.05, .05, 2.8, 0, 1.4, 0), '#666'], [box(.55, .55, .05, 0, 2.6, .04), '#1d4f9c'], [box(.36, .3, .06, 0, 2.6, .04), '#f2f2f2'], [box(.4, .6, .04, 0, 1.6, .04), '#e8e8e0']]), P('bus'));
  put(merge([[cyl(.06, .06, 3, 0, 1.5, 0), '#333'], [box(.3, .85, .25, 0, 3, .1), '#1b1b1b'], [box(.16, .16, .02, 0, 3.27, .24), '#400'], [box(.16, .16, .02, 0, 3, .24), '#3a2a00'], [box(.16, .16, .02, 0, 2.73, .24), '#03210f']]), P('signal'));
  for (const [list, r] of [[lamps, .11], [P('bus'), .08], [P('signal'), .1]]) for (const [x, z] of list) solids.push([x, z, r]);
  for (const [x, z] of P('hydrant')) solids.push(Object.assign([x, z, .149], { hydrant: true }));
  // tänt ljus i trafikljusen, flyttas av life.js
  const signals = P('signal'), glow = new THREE.InstancedMesh(new THREE.CircleGeometry(.085, 12), atmos(new THREE.MeshBasicMaterial(), 'lampa'), Math.max(1, signals.length)); glow.setColorAt(0, C); glow.frustumCulled = false; group.add(glow);
  const light = lit => { signals.forEach(([x, z, a], i) => { const c = lit(x, z, a); glow.setMatrixAt(i, M.makeRotationY(a).setPosition(x + Math.sin(a) * .256, ground.height(x, z) + [3.27, 3, 2.73][c], z + Math.cos(a) * .256)); glow.setColorAt(i, C.set(['#ff2a1a', '#ffb01a', '#2dff7a'][c]).multiplyScalar(4)); }); glow.instanceMatrix.needsUpdate = glow.instanceColor.needsUpdate = true; };
  put(merge([[cyl(.13, .15, .7, 0, .35, 0), '#b52a22']]), P('hydrant'));
  put(merge([[cyl(.22, .2, .8, 0, .5, 0), '#3f5a40']]), P('bin'));
  put(merge([[box(.45, .6, .35, 0, 1.2, 0), '#f0c419'], [cyl(.04, .04, .9, 0, .45, 0), '#444']]), P('post'));
  put(merge([[box(1, .5, 1, 0, .25, 0), '#8f8b84'], [new THREE.IcosahedronGeometry(.6).translate(0, 1.2, 0), '#7a8f86']]), P('art'));
  put(merge([ // gungställning och rutschkana
    ...[-1.6, 1.6].flatMap(x => [-.8, .8].map(z => [new THREE.CylinderGeometry(.05, .05, 2.5, 5).rotateX(-z * .38).translate(x, 1.2, z * .55), '#b5402c'])),
    [box(3.3, .08, .08, 0, 2.38, 0), '#b5402c'], ...[-.8, .8].flatMap(x => [[box(.45, .05, .2, x, .55, 0), '#222'], [box(.02, 1.8, .02, x - .2, 1.45, 0), '#777'], [box(.02, 1.8, .02, x + .2, 1.45, 0), '#777']]),
    [new THREE.BoxGeometry(.6, .06, 3).rotateX(.55).translate(4, 1, .6), '#e3b52a'], [box(.7, .08, .7, 4, 1.75, -1), '#3b6ea5'], ...[-.3, .3].map(x => [box(.06, 1.75, .06, 4 + x, .87, -1.3), '#3b6ea5']),
  ]), P('play'));
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [new THREE.CylinderGeometry(.12, .18, 27, 4).rotateZ(a * .085).rotateX(-b * .085).translate(a * 1.7, 13, b * 1.7), '#8b9296']);
  put(merge([...legs, [box(16, .35, .35, 0, 24, 0), '#8b9296'], [box(11, .3, .3, 0, 20, 0), '#8b9296'], ...[4, 9, 14, 19].flatMap(y => { const w = 6 - y * .24; return [[box(w, .1, .1, 0, y, w / 2), '#8b9296'], [box(w, .1, .1, 0, y, -w / 2), '#8b9296'], [box(.1, .1, w, w / 2, y, 0), '#8b9296'], [box(.1, .1, w, -w / 2, y, 0), '#8b9296']]; })]),
    (world.props.pylon || []).map(([x, y]) => {
      let a = 0, best = 60;
      for (const w of world.wires) { const f = w.map((v, i) => (i % 2 ? -v : v) / 10); for (let i = 0; i + 3 < f.length; i += 2) { const s = segDist(x, -y, f, i); if (s[0] < best) { best = s[0]; a = Math.atan2(s[3], s[4]); } } }
      return [x, -y, a];
    }), null, true, mat, 3000);
  // staket, murar och häckar
  const q = { p: [], c: [] }, fences = [];
  const LOOK = { fence: [1.2, .03, '#7c7f7c'], wall: [1.1, .15, '#98928a'], hedge: [1.4, .35, '#4e6d38'] };
  for (const f of world.fences) {
    const [h, t, col] = LOOK[f.k] || LOOK.wall, pts = f.p.map((v, i) => (i % 2 ? -v : v) / 10);
    const c = new THREE.Color(col);
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const L = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]), n = Math.max(1, Math.ceil(L / 4));
      for (let k = 0; k < n; k++) {
        const e = u => { const x = pts[i] + (pts[i + 2] - pts[i]) * u, z = pts[i + 1] + (pts[i + 3] - pts[i + 1]) * u; return [x, ground.height(x, z), z]; };
        const a = e(k / n), b = e((k + 1) / n), nx = -(b[2] - a[2]) / (L / n) * t, nz = (b[0] - a[0]) / (L / n) * t;
        const quad = (A, B, y0, y1) => { for (const [v, y] of [[A, y0], [B, y0], [B, y1], [A, y0], [B, y1], [A, y1]]) { q.p.push(v[0], v[1] + y, v[2]); q.c.push(c.r, c.g, c.b); } };
        if (f.k === 'fence') {
          for (const y of [.25, .6, .95, 1.2]) quad(a, b, y - .05, y);
          quad([a[0] - nz * 2, a[1], a[2] + nx * 2], [a[0] + nz * 2, a[1], a[2] - nx * 2], 0, 1.3);
        } else {
          const A = s => [a[0] + nx * s, a[1], a[2] + nz * s], B = s => [b[0] + nx * s, b[1], b[2] + nz * s];
          quad(A(1), B(1), -.2, h); quad(A(-1), B(-1), -.2, h); quad(A(1), A(-1), -.2, h); quad(B(1), B(-1), -.2, h);
          for (const [v] of [[A(1)], [B(1)], [B(-1)], [A(1)], [B(-1)], [A(-1)]]) { q.p.push(v[0], v[1] + h, v[2]); q.c.push(c.r, c.g, c.b); }
        }
        const seg = [a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 1, Math.max(a[1], b[1]) + h]; seg.from = q.from ?? 0; seg.to = q.from = q.p.length / 3; fences.push(seg);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(q.c, 3));
  g.computeVertexNormals();
  const fm = new THREE.Mesh(g, std({ vertexColors: true, side: THREE.DoubleSide }));
  fm.castShadow = true; fm.userData.keep = true; group.add(fm); // staket kan slås sönder, så punkterna behålls
  // kraftledningar
  const wp = [];
  for (const w of world.wires) for (let i = 0; i + 3 < w.length; i += 2) {
    const a = [w[i] / 10, -w[i + 1] / 10], b = [w[i + 2] / 10, -w[i + 3] / 10], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, ha = ground.height(...a) + 23.5, hb = ground.height(...b) + 23.5;
    for (const o of [-7, 0, 7]) for (let k = 0; k < 12; k++) for (const u of [k / 12, (k + 1) / 12])
      wp.push(a[0] + (b[0] - a[0]) * u + nx * o, ha + (hb - ha) * u - Math.min(7, L * .03) * 4 * u * (1 - u), a[1] + (b[1] - a[1]) * u + nz * o);
  }
  if (wp.length) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    group.add(new THREE.LineSegments(lg, atmos(new THREE.LineBasicMaterial({ color: '#3a4044' }), 'tråd')));
  }
  let was = [1e9, 0, 0, 0];
  const update = (cam, yaw, pitch, far) => {
    if (Math.hypot(cam.x - was[0], cam.z - was[1]) < 6 && Math.abs(yaw - was[2]) + Math.abs(pitch - was[3]) < .12) return;
    was = [cam.x, cam.z, yaw, pitch];
    for (const { m, list, src, r, h, reach, shadow } of sets) {
      const out = m.instanceMatrix.array, R = Math.min(reach, reach * far), rest = []; let n = 0;
      const put = i => { for (let k = 0; k < 16; k++) out[n * 16 + k] = src[i * 16 + k]; n++; };
      for (let i = 0; i < list.length; i++) {
        const x = src[i * 16 + 12], y = src[i * 16 + 13], z = src[i * 16 + 14], d = Math.hypot(x - cam.x, z - cam.z);
        if (d < (reach > 2000 ? reach : R) && seen(x, y + h, z, r + 6 + d * .16)) put(i); else if (shadow && d < 60) rest.push(i);
      }
      m.count = n; for (const i of rest) put(i); m.all = n;
      flush(m.instanceMatrix, n);
    }
  };
  // ---- förstörelse: stolpar, skyltar, bänkar och staket går att slå omkull, och att laga
  const fp = g.attributes.position;
  /** Tar bort det som står vid (x, z). Ger en funktion som ställer tillbaka det. */
  function smash(x, z) {
    const back = [];
    for (const S of sets) S.list.forEach(([px, pz], i) => { if (Math.hypot(px - x, pz - z) > .45 || !S.src[i * 16 + 15]) return; const was = S.src.slice(i * 16, i * 16 + 16); for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10, 15]) S.src[i * 16 + k] = 0; back.push(() => S.src.set(was, i * 16)); });
    was = [1e9, 0, 0, 0]; return back.length ? () => { back.forEach(f => f()); was = [1e9, 0, 0, 0]; } : null;
  }
  function smashFence(seg) {
    const a = seg.from * 3, b = seg.to * 3, kept = fp.array.slice(a, b), [lo, hi] = [seg[4], seg[5]];
    fp.array.fill(0, a, b); fp.needsUpdate = true; seg[4] = seg[5] = -1e9; return () => { fp.array.set(kept, a); fp.needsUpdate = true; seg[4] = lo; seg[5] = hi; };
  }
  return { group, solids, fences, smash, smashFence, bulbs, lamps, lampAt: P('lamp'), benches, update, signals, light };
}

/** Gatuskyltar i korsningar; texturerna skapas först när man kommer nära. */
export class Signs {
  constructor(ground) {
    this.group = new THREE.Group(); this.ground = ground; this.list = [];
    const ends = new Map();
    for (const r of ground.roads) if (r.n && r.width > 3) for (const i of [0, r.p_.length - 2]) {
      const k = Math.round(r.p_[i]) + ',' + Math.round(r.p_[i + 1]);
      if (!ends.has(k)) ends.set(k, { x: r.p_[i], z: r.p_[i + 1], names: new Set() });
      ends.get(k).names.add(r.n);
    }
    for (const e of ends.values()) {
      if (e.names.size < 2 || this.list.some(s => Math.hypot(s.cx - e.x, s.cz - e.z) < 25)) continue;
      const roads = ground.roads.filter(r => e.x > r.b[0] - 20 && e.x < r.b[2] + 20 && e.z > r.b[1] - 20 && e.z < r.b[3] + 20);
      let best = [-1];
      for (let a = 0; a < 6.28; a += .39) for (const d of [5, 7]) {
        const x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d;
        let free = 9;
        for (const r of roads) for (let i = 0; i + 3 < r.p_.length; i += 2) free = Math.min(free, segDist(x, z, r.p_, i)[0] - r.width / 2);
        if (Math.min(free, 1.5) > best[0]) best = [Math.min(free, 1.5), x, z];
      }
      const names = [...e.names].slice(0, 2).map(n => {
        let dir = 0, bd = 1e9;
        for (const r of roads) if (r.n === n) for (let i = 0; i + 3 < r.p_.length; i += 2) { const s = segDist(e.x, e.z, r.p_, i); if (s[0] < bd) { bd = s[0]; dir = Math.atan2(-s[4], s[3]); } }
        return [n, dir];
      });
      this.list.push({ cx: e.x, cz: e.z, x: best[1], z: best[2], names, obj: null });
    }
    this.pole = new THREE.CylinderGeometry(.04, .04, 3); this.grey = std({ color: '#6d7375' });
  }
  update(x, z) {
    for (const s of this.list) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (!s.obj && d < 90) {
        s.obj = new THREE.Group();
        s.obj.position.set(s.x, this.ground.height(s.x, s.z), s.z);
        const pole = new THREE.Mesh(this.pole, this.grey); pole.position.y = 1.5; s.obj.add(pole);
        s.names.forEach(([n, dir], i) => {
          const c = document.createElement('canvas'), t = c.getContext('2d'), f = '600 46px "Segoe UI", system-ui, sans-serif';
          t.font = f; c.width = t.measureText(n).width + 44; c.height = 72;
          t.fillStyle = '#fff'; t.fillRect(0, 0, c.width, 72); t.fillStyle = '#12478f'; t.fillRect(4, 4, c.width - 8, 64);
          t.fillStyle = '#fff'; t.font = f; t.textBaseline = 'middle'; t.fillText(n, 22, 38);
          const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
          const geo = new THREE.PlaneGeometry(c.width / 72 * .3, .3), m = std({ map: tex, emissiveMap: tex, emissive: '#444' });
          for (const back of [0, Math.PI]) { const p = new THREE.Mesh(geo, m); p.rotation.y = dir + back; p.position.set(Math.sin(dir + back) * .05, 2.8 - i * .36, Math.cos(dir + back) * .05); s.obj.add(p); }
        });
        this.group.add(s.obj);
      } else if (s.obj && d > 130) {
        this.group.remove(s.obj);
        s.obj.traverse(o => { if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); o.geometry.dispose(); } });
        s.obj = null;
      }
    }
  }
}
