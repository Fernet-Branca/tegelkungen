// Träd. Nära spelaren: grenar av lövkort som rör sig i vinden. Längre bort: bilder av samma träd.
import * as THREE from 'three';
import { atmos, common, DITHER } from './shaders.js';
import { MAT } from './materials.js';
import { seen, flush } from './cull.js';

const rand = i => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };
class Tree {
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.s = seed * 1000; }
  r() { return rand(++this.s); }
  /** Kort med mitt m, halvaxlar a och b, atlasruta, normalcentrum o och ljushet. */
  card(m, a, b, tile, o, lum) {
    const k = this.p.length / 3, tx = tile % 2, ty = tile >> 1;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = [m[0] + a[0] * s + b[0] * t, m[1] + a[1] * s + b[1] * t, m[2] + a[2] * s + b[2] * t], q = [v[0] - o[0], v[1] - o[1], v[2] - o[2]], L = Math.hypot(...q) || 1;
      this.p.push(...v); this.n.push(q[0] / L, q[1] / L, q[2] / L);
      this.u.push((tx + .004 + (s * .5 + .5) * .992) / 2, (ty + .004 + (.5 - t * .5) * .992) / 2); this.c.push(lum, lum, lum);
    }
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** Fritt vridet kort. */
  leaf(m, size, tile, o, lum) {
    const a = this.r() * 6.283, e = (this.r() - .5) * 1.6, c = Math.cos(a), s = Math.sin(a), roll = this.r() * 6.283;
    const x = [c, 0, s], y = [-s * Math.sin(e), Math.cos(e), c * Math.sin(e)], C = Math.cos(roll) * size, S = Math.sin(roll) * size;
    this.card(m, x.map((v, i) => v * C + y[i] * S), x.map((v, i) => -v * S + y[i] * C), tile, o, lum);
  }
  /** Stam eller gren. u över 2 betyder bark (över 4 tallbark); v är meter längs stammen. */
  limb(a, b, r0, r1, color, n = 7, pine = false) {
    const k = this.p.length / 3, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), w = d.map(v => v / L);
    const u = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0], x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], q = Math.hypot(...x); x.forEach((v, i) => { x[i] = v / q; });
    const y = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]], col = new THREE.Color(color);
    for (const [e, r] of [[a, r0], [b, r1]]) for (let i = 0; i <= n; i++) {
      const t = i / n * 6.283, N = x.map((v, j) => v * Math.cos(t) + y[j] * Math.sin(t));
      this.p.push(e[0] + N[0] * r, e[1] + N[1] * r, e[2] + N[2] * r); this.n.push(...N); this.u.push((pine ? 4 : 2) + i / n, e[1]); this.c.push(col.r, col.g, col.b);
    }
    for (let i = 0; i < n; i++) this.i.push(k + i, k + i + n + 1, k + i + 1, k + i + 1, k + i + n + 1, k + i + n + 2);
  }
  /** Lövklot: kort strödda i ett ellipsoidskal. */
  blob(o, rx, ry, count, size, tile, light = 1) {
    for (let i = 0; i < count; i++) {
      const y = 1 - 2 * (i + .5) / count, a = i * 2.39996 + this.r(), q = Math.sqrt(1 - y * y), d = .55 + .45 * Math.sqrt(this.r());
      const m = [o[0] + Math.cos(a) * q * rx * d, o[1] + y * ry * d, o[2] + Math.sin(a) * q * rx * d];
      this.leaf(m, size * (.8 + .4 * this.r()), tile, [o[0], o[1] - ry * .25, o[2]], light * (.55 + .4 * d * d + .16 * y));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, d, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(d, n));
    g.setIndex(this.i);
    return g;
  }
}

function species() {
  const out = [];
  let t = new Tree(1); // gran
  t.limb([0, -.3, 0], [0, 12.4, 0], .19, .03, '#6d5a4a');
  for (let i = 0; i < 150; i++) { // grenar i spiral, glesare nertill, hängande längst ner
    const q = i / 150, y = 1 + 11.2 * q ** .92, R = 2.7 * (1 - y / 13.1) ** .85 + .15, a = i * 2.39996 + t.r() * .5, c = Math.cos(a), s = Math.sin(a);
    const len = R * (.68 + .5 * t.r()) / 2, dr = -.55 + .75 * q - .25 * t.r(), ax = [c * len, dr * len, s * len], m = [ax[0], y + ax[1], ax[2]], w = len * (.6 + .25 * t.r()), roll = (t.r() - .5) * 1.1;
    t.card(m, ax, [-s * w * Math.cos(roll), w * Math.sin(roll), c * w * Math.cos(roll)], 1, [0, y - 1.6, 0], .72 + .5 * q + .2 * t.r());
  }
  t.card([0, 12.4, 0], [0, .75, 0], [.35, 0, 0], 1, [0, 10, 0], 1.2);
  out.push({ g: t.geometry(), w: 3, h: 13.4 });
  t = new Tree(2); // tall
  t.limb([0, -.3, 0], [.1, 5, 0], .25, .19, '#d8c8bc', 9, true); t.limb([.1, 5, 0], [.2, 11, .1], .19, .07, '#c07a48');
  for (const [x, y, z, r] of [[.2, 11.4, 0, 1.35], [1.5, 10.2, .5, 1.25], [-1.3, 10.4, .6, 1.2], [.3, 10, -1.5, 1.2], [-.9, 9, -1, 1.05], [1.1, 8.7, -1, 1], [-.6, 8.4, 1.5, 1.05]]) {
    t.limb([.17, y - 1.3, 0], [x, y - .2, z], .07, .03, '#a56d49', 4); t.blob([x, y, z], r, r * .55, 13, .85, 2, 1.05);
  }
  out.push({ g: t.geometry(), w: 3.1, h: 12.6 });
  t = new Tree(3); // björk
  t.limb([0, -.3, 0], [.1, 5, .05], .17, .1, '#f0eee8'); t.limb([.1, 5, .05], [.15, 9, 0], .1, .03, '#d8d3c8', 5);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, y = 3 + i * .75; t.limb([.05, y, 0], [Math.cos(a) * 1.4, y + 1.1, Math.sin(a) * 1.4], .05, .015, '#b9b2a6', 4); }
  t.blob([.1, 6.5, 0], 1.75, 3.1, 78, .78, 0, 1.18); t.blob([.5, 4.6, .4], 1.5, 1.4, 22, .7, 0, 1.12);
  out.push({ g: t.geometry(), w: 2.9, h: 10.4 });
  t = new Tree(4); // ek
  t.limb([0, -.3, 0], [0, 3.4, 0], .48, .34, '#7b6a5a', 9);
  for (const [x, y, z, r, n] of [[0, 7, 0, 2.7, 44], [2.2, 5.7, .8, 1.9, 26], [-2, 5.8, -.9, 2, 26], [-.7, 5.4, 2.1, 1.8, 24], [.8, 5.6, -2.2, 1.8, 24]]) { t.limb([0, 3, 0], [x * .8, y - .6, z * .8], .22, .07, '#74634f', 6); t.blob([x, y, z], r, r * .8, n, 1.05, 0, .98); }
  out.push({ g: t.geometry(), w: 4.7, h: 10 });
  t = new Tree(5); // buske
  t.blob([0, .95, 0], 1.25, .95, 34, .62, 0, 1.05); t.blob([.8, .7, .4], .8, .7, 14, .5, 0, 1);
  out.push({ g: t.geometry(), w: 2.1, h: 2.4 });
  return out;
}

const TINT = [[.92, 1, .95], [1.02, 1, .9], [1.12, 1.1, .82], [.95, 1, .86], [1.02, 1.05, .9]];
// löv ur fotoatlasen, stammar ur barkfotona
const SURFACE = (tex, cut) => `
  bool trunk = vMapUv.x > 1.5, pine = vMapUv.x > 3.5; vec4 photo;
  { vec2 q = vMapUv, dx = dFdx(q), dy = dFdy(q);
    if (trunk) { vec2 w = vec2(fract(q.x) * 1.2, -q.y * .9); photo = vec4(matC(pine ? L_bark_pine : L_bark, w, dx * 1.2, dy * 1.2) * (pine ? 1.7 : 2.2), 1.);
      // björkens svarta tvärstreck
      float white = smoothstep(.6, .75, min(vColor.r, vColor.b)) * (pine ? 0. : 1.);
      photo.rgb = mix(photo.rgb, vec3(.8) * mix(vec3(1.), vec3(.07), min(1., smoothstep(.62, .7, texture2D(uNoise, vec2(fract(q.x) * .7, q.y * 2.6)).r) * .8 + smoothstep(.9, .1, q.y) * .6)), white); }
    else { photo = textureGrad(map, q, dx, dy); photo.rgb *= ${tex}; } }
  diffuseColor *= photo;`;
const LEAF_LIGHT = `
  { // ljus som lyser igenom bladen när man tittar mot solen
    float back = pow(max(dot(normalize(vFogW), uSunDir), 0.), 3.);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.15, .5) * uSunCol * back * LEAF * .16;
  }`;

export class Trees {
  constructor(data, ground, renderer, map) {
    this.group = new THREE.Group(); this.trunks = [];
    const kinds = species(), own = data.length / 4, n = own + 9000, { hx, hy } = ground.w;
    this.cell = 24; this.cells = new Map();
    const pos = new Float32Array(n * 4), aux = new Float32Array(n * 4);
    // skog utanför kartans kant
    for (let i = own; i < n; i++) {
      const u = rand(i * 5) * 2 - 1, d = 4 + 420 * rand(i * 5 + 1) ** 1.6, side = i % 4, X = side < 2 ? u * (hx + d) : (hx + d) * (side === 2 ? 1 : -1), Z = side < 2 ? (hy + d) * (side ? 1 : -1) : u * (hy + d);
      const y0 = ground.height(X, Z), s = .8 + .6 * rand(i * 5 + 2);
      pos.set([X, y0 + (42 - y0) * d / 2500 - .2, Z, s], i * 4); aux.set([Math.floor(rand(i * 5 + 3) * 3), s, .75 + .4 * rand(i * 5 + 4), rand(i) * 6.283], i * 4);
    }
    for (let i = 0; i < own; i++) {
      const x = data[i * 4] / 10, z = -data[i * 4 + 1] / 10, k = data[i * 4 + 2], s = data[i * 4 + 3] / 100 * .98, y = ground.height(x, z) - .05;
      const sy = s * (.88 + .3 * rand(i * 4 + 1)), tint = .78 + .44 * rand(i * 4 + 2), rot = rand(i * 4) * 6.283;
      pos.set([x, y, z, s], i * 4); aux.set([k, sy, tint, rot], i * 4);
      const key = Math.floor(x / this.cell) * 10007 + Math.floor(z / this.cell);
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push([x, y, z, s, k, sy, tint, rot]);
      const trunk = [x, z, [.2, .24, .17, .45, 1.2][k] * s]; trunk.tree = this.cells.get(key).at(-1); this.trunks.push(trunk);
    }
    // nära
    const lod = 'float lod = max(0., .5 * log2(max(dot(dFdx(vMapUv), dFdx(vMapUv)), dot(dFdy(vMapUv), dFdy(vMapUv))) * TEX)); diffuseColor.a *= 1. + lod * .22;';
    this.near = kinds.map(({ g }, k) => {
      const mat = atmos(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: .42, side: THREE.DoubleSide, roughness: .82, alphaToCoverage: true }), 'treeNear', s => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uCam; uniform float uWind; varying float vD;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 ip = instanceMatrix[3].xyz; vD = distance(ip.xz, uCam.xz);
          float hh = position.y * .1, ph = ip.x * .11 + ip.z * .07;
          transformed.xz += vec2(sin(uWind * 1.1 + ph), cos(uWind * .9 + ph * 1.3)) * hh * hh * .16;
          if (uv.x < 1.5) transformed += normal * sin(uWind * 3.1 + position.x * 3. + position.y * 2.3 + ph * 9.) * .035;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vD; uniform float uNear; ${DITHER} ${MAT}`)
          .replace('#include <map_fragment>', `${SURFACE('vec3(.95)')}
          if (vD > uNear - 12. * dither(gl_FragCoord.xy)) discard; ${lod.replace('TEX', '1048576.')}`)
          .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
          .replace('#include <emissivemap_fragment>', LEAF_LIGHT.replace('LEAF', '(trunk ? 0. : 1.)'));
      }, { uCam: Trees.cam, uWind: common.uTime });
      const m = new THREE.InstancedMesh(g, mat, [3000, 2400, 2400, 900, 2600][k]);
      m.setColorAt(0, new THREE.Color()); // skapar färgbufferten
      m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
      // först i listan ligger de som syns; resten behövs bara till skuggorna
      m.onBeforeShadow = () => { m.main = m.count; m.count = m.all; }; m.onAfterShadow = () => { m.count = m.main; };
      this.group.add(m);
      return m;
    });
    // långt bort
    const tex = this.bake(renderer, kinds, map), base = {
      position: new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3), normal: new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
      uv: new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2) }, quad = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    const f = a => a.map(v => v.toFixed(3)).join();
    const mat = atmos(new THREE.MeshStandardMaterial({ map: tex, alphaTest: .4, roughness: .9, alphaToCoverage: true }), 'treeFar', s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iP, iA; uniform vec3 uCam; uniform float uNear; varying float vD; varying vec3 vTint; vec3 bR, bU, bF; float bW, bH;`)
        .replace('#include <beginnormal_vertex>', `
        int k = int(iA.x + .5);
        float W[5] = float[5](${f(kinds.map(q => q.w))}), HH[5] = float[5](${f(kinds.map(q => q.h))});
        vec3 TT[5] = vec3[5](${TINT.map(c => `vec3(${f(c)})`).join()});
        bW = W[k] * iP.w; bH = HH[k] * iA.y; vTint = TT[k] * iA.z;
        bF = normalize(uCam - (iP.xyz + vec3(0., bH * .5, 0.))); bR = normalize(cross(vec3(0., 1., 0.), bF)); bU = normalize(mix(vec3(0., 1., 0.), cross(bF, bR), .55));
        vec3 objectNormal = normalize(bF * .55 + bR * position.x * .9 + bU * (position.y - .35) * 1.1 + vec3(0., .25, 0.));`)
        .replace('#include <begin_vertex>', `
        vD = distance(iP.xz, uCam.xz);
        vec3 transformed = iP.xyz + vec3(0., bH * .5, 0.) + bR * position.x * bW + bU * (position.y - .5) * bH;
        if (vD < uNear - 13.) transformed = iP.xyz; // ritas som riktigt träd i stället
        vMapUv = vec2((float(k) + mod(floor(iA.w * 10.), 2.) * (1. - 2. * uv.x) + uv.x) / 5., uv.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vD; varying vec3 vTint; uniform float uNear; ${DITHER}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        if (vD <= uNear - 12. * dither(gl_FragCoord.xy)) discard; diffuseColor.rgb *= vTint; ${lod.replace('TEX', '800000.').replace('.22', '.3')}`)
        .replace('#include <emissivemap_fragment>', LEAF_LIGHT.replace('LEAF', '.8'));
    }, { uCam: Trees.cam });
    // i rutor, så att det bakom kameran aldrig ritas; störst först, så att de minsta kan gallras på håll
    const SIDE = 400, parts = new Map(); this.far = [];
    for (let i = 0; i < n; i++) { const key = Math.floor(pos[i * 4] / SIDE) + ',' + Math.floor(pos[i * 4 + 2] / SIDE); if (!parts.has(key)) parts.set(key, []); parts.get(key).push(i); }
    for (const list of parts.values()) {
      const rank = i => (aux[i * 4] === 4 ? 10 : 0) - aux[i * 4 + 1] + rand(i) * 1.2; list.sort((a, b) => rank(a) - rank(b));
      const p = new Float32Array(list.length * 4), a = new Float32Array(list.length * 4), box = new THREE.Box3(), v = new THREE.Vector3();
      list.forEach((i, j) => { p.set(pos.subarray(i * 4, i * 4 + 4), j * 4); a.set(aux.subarray(i * 4, i * 4 + 4), j * 4); box.expandByPoint(v.fromArray(pos, i * 4)); });
      const g = new THREE.InstancedBufferGeometry(); for (const k in base) g.setAttribute(k, base[k]); g.setIndex(quad);
      g.setAttribute('iP', new THREE.InstancedBufferAttribute(p, 4)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = list.length;
      box.max.y += 22; g.boundingSphere = box.expandByScalar(5).getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.n = list.length; m.at = g.boundingSphere.center; this.group.add(m); this.far.push(m);
    }
    this.last = new THREE.Vector3(1e9, 0, 0);
  }

  /** Fotograferar varje trädslag från sidan till en gemensam textur. */
  bake(renderer, kinds, map) {
    const w = 320, h = 512, rt = new THREE.WebGLRenderTarget(w * kinds.length, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    const scene = new THREE.Scene(), mat = atmos(new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: .4, side: THREE.DoubleSide, fog: false }), 'treeBake', s => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${MAT}`).replace('#include <map_fragment>', SURFACE('vec3(.95)'));
    }), old = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor('#2c3a1c', 0); renderer.clear();
    renderer.autoClear = false;
    kinds.forEach(({ g, w: hw, h: hh }, k) => {
      const m = new THREE.Mesh(g, mat), cam = new THREE.OrthographicCamera(-hw, hw, hh, 0, -20, 20);
      scene.add(m);
      rt.viewport.set(k * w, 0, w, h); renderer.setRenderTarget(rt); renderer.render(scene, cam);
      scene.remove(m);
    });
    renderer.autoClear = true; renderer.setRenderTarget(null); renderer.setClearColor(old, a);
    return rt.texture;
  }

  /** Antal träd i rutorna runt en punkt. */
  count(x, z) { let n = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) n += this.cells.get((Math.floor(x / this.cell) + i) * 10007 + Math.floor(z / this.cell) + j)?.length || 0; return n; }

  /** Fäller trädet (t från trunkens .tree). Ger en funktion som reser det igen. */
  fell(t) {
    t.felled = true; const found = [];
    for (const m of this.far) { const a = m.geometry.attributes.iP; for (let i = 0; i < m.n; i++) if (Math.abs(a.array[i * 4] - t[0]) < .01 && Math.abs(a.array[i * 4 + 2] - t[2]) < .01) { found.push([a, i * 4 + 3, a.array[i * 4 + 3]]); a.array[i * 4 + 3] = 0; a.needsUpdate = true; } }
    this.last.set(1e9, 0, 0);
    return () => { t.felled = false; for (const [a, i, v] of found) { a.array[i] = v; a.needsUpdate = true; } this.last.set(1e9, 0, 0); };
  }
  update(cam, yaw = 0, pitch = 0, thin = 1) {
    Trees.cam.value.copy(cam);
    if (this.last.distanceTo(cam) < 4 && this.lastR === common.uNear.value && Math.abs(yaw - this.yaw) + Math.abs(pitch - this.pitch) < .12) return;
    this.last.copy(cam); this.lastR = common.uNear.value; this.yaw = yaw; this.pitch = pitch;
    for (const m of this.far) m.geometry.instanceCount = Math.ceil(m.n * Math.min(1, Math.max(.35, 1.25 - Math.max(0, m.at.distanceTo(cam) - 180) / (1300 * thin))));
    const R = this.lastR + 5, c = this.cell; let rest = this.rest ??= []; rest.length = 0;
    for (const m of this.near) m.count = 0;
    const put = (m, t) => { // färdig matris per träd räknas ut första gången det behövs
      if (!t.m) { const [x, y, z, s, k, sy, tint, rot] = t; t.m = new Float32Array(16); M.compose(P.set(x, y, z), Q.setFromAxisAngle(U, rot), S.set(s, sy, s)).toArray(t.m); t.c = [TINT[k][0] * tint, TINT[k][1] * tint, TINT[k][2] * tint]; }
      m.instanceMatrix.array.set(t.m, m.count * 16); m.instanceColor.array.set(t.c, m.count++ * 3);
    };
    for (let i = Math.floor((cam.x - R) / c); i <= Math.floor((cam.x + R) / c); i++) for (let j = Math.floor((cam.z - R) / c); j <= Math.floor((cam.z + R) / c); j++)
      for (const t of this.cells.get(i * 10007 + j) || []) {
        const m = this.near[t[4]], d2 = (t[0] - cam.x) ** 2 + (t[2] - cam.z) ** 2;
        if (t.felled || d2 > R * R || m.count >= m.instanceMatrix.count) continue;
        if (seen(t[0], t[1] + 5, t[2], 10 + Math.sqrt(d2) * .16)) put(m, t); else rest.push(t);
      }
    const main = this.near.map(m => m.count);
    for (const t of rest) { const m = this.near[t[4]]; if (m.count < m.instanceMatrix.count) put(m, t); }
    this.near.forEach((m, i) => { flush(m.instanceMatrix, m.count); flush(m.instanceColor, m.count); m.all = m.count; m.count = main[i]; });
  }
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
Trees.cam = { value: new THREE.Vector3() };
