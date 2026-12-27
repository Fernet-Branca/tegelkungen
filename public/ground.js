// Terräng: höjdrutnät plus marktextur som målas från kartans vektordata.
import * as THREE from 'three';
import { atmos, common } from './shaders.js';
import { MAT } from './materials.js';
import { Painter, segDist } from './paint.js';
export { segDist };

const CELLS = 40;            // rutor per terrängbit
const HI = 512, POOL = 16;   // detaljtexturer nära spelaren
const NEAR = 128, NEAR_PX = 2048; // en ännu skarpare ruta som följer spelaren (6 cm per bildpunkt)

const ROWS = 256;            // så många rader laddas upp till grafikkortet per bildruta

function free() { this.onUpdate = null; this.image = { data: null, width: this.image.width, height: this.image.height }; } // kopian i datorns minne behövs inte längre
function blank(w, h = w, data = new Uint8Array(w * h * 4)) {
  const t = new THREE.DataTexture(data, w, h);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; t.onUpdate = free;
  return t;
}

export class Ground {
  constructor(world, heights, sat) {
    Object.assign(this, { w: world, H: heights, stride: world.nx + 1, size: CELLS * world.cell });
    const P = this.painter = new Painter(world);
    this.roads = P.roads; this.areas = P.areas;
    const k = 2048 / Math.max(world.hx * 2, world.hy * 2);
    this.base = Object.assign(document.createElement('canvas'), { width: Math.ceil(world.hx * 2 * k), height: Math.ceil(world.hy * 2 * k) });
    P.paint(this.base, -world.hx, -world.hy, k); // bara till kartan
    this.worker = new Worker(new URL('./paintworker.js', import.meta.url), { type: 'module' });
    this.jobs = new Map(); this.id = 0; this.queue = []; this.busy = 0;
    this.worker.onmessage = ({ data: m }) => { const j = this.jobs.get(m.id); this.jobs.delete(m.id); m.error ? j.no(new Error(m.error)) : j.ok(m); };
    this.worker.onerror = e => { for (const j of this.jobs.values()) j.no(new Error(e.message || 'målartråden')); };
    this.k = k; this.near = [0, 1].map(() => blank(NEAR_PX)); this.at = [1e9, 1e9]; this.pool = [];
    this.u = { tNear: { value: this.near[0] }, uO: { value: new THREE.Vector3(1e9, 1e9, NEAR) }, tCover: { value: null }, tSat: { value: sat }, uSat: { value: new THREE.Vector4(...world.sat) }, uHalf: { value: new THREE.Vector2(world.hx, world.hy) } };
    this.group = new THREE.Group();
  }

  job(kind, x0, z0, w, h, k) { return new Promise((ok, no) => { const id = ++this.id; this.jobs.set(id, { ok, no }); this.worker.postMessage({ id, kind, x0, z0, w, h, k }); }); }

  /** Målar de stora översiktsmaskerna och bygger terrängen. */
  async load() {
    const { hx, hy } = this.w, k = this.k, all = (kind, q) => this.job(kind, -hx, -hy, Math.ceil(hx * 2 * q), Math.ceil(hy * 2 * q), q);
    const [far, cover, lamp] = await Promise.all([all('far', k), all('cover', k / 2), this.job('lamps')]);
    this.baseTex = blank(far.w, far.h, far.data); this.u.tCover.value = blank(cover.w, cover.h, cover.data);
    const t = common.tLamp.value = new THREE.DataTexture(lamp.data, lamp.w, lamp.h, THREE.RGFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = free;
    common.uLampBox.value.set(hx, hy);
    this.build();
  }

  height(x, z) {
    const { hx, hy, nx, ny, cell } = this.w;
    const fx = Math.min(Math.max((x + hx) / cell, 0), nx - 1e-6), fy = Math.min(Math.max((hy - z) / cell, 0), ny - 1e-6);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * this.stride + i, H = this.H;
    return ((H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + this.stride] * (1 - u) + H[o + this.stride + 1] * u) * v) / 100;
  }

  material(map) {
    return atmos(new THREE.MeshStandardMaterial({ map, roughness: .95 }), 'mark', s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; varying vec3 vGn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz; vGn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vG; varying vec3 vGn; uniform sampler2D tNear, tCover, tSat; uniform vec3 uO; uniform vec4 uSat; uniform vec2 uHalf; vec3 gN; float gR;
        ${MAT}`)
        .replace('#include <map_fragment>', `
        vec2 gx = dFdx(vG), gy = dFdy(vG);
        vec3 m = texture2D(map, vMapUv).rgb;
        { vec2 q = (vG - uO.xy) / uO.z, e = min(q, 1. - q); float in_ = smoothstep(0., .04, min(e.x, e.y));
          if (in_ > 0.) m = mix(m, textureGrad(tNear, q, gx / uO.z, gy / uO.z).rgb, in_); }
        vec4 a = texture2D(uNoise, vG * .011), b = texture2D(uNoise, vG * .083 + .37), c = texture2D(uNoise, vG * .61);
        vec3 cv = texture2D(tCover, (vG + uHalf + (c.ra - .5) * 5. + (b.ra - .5) * 6.) / (2. * uHalf)).rgb;
        vec3 sat = texture2D(tSat, vec2((vG.x - uSat.x) / (uSat.z - uSat.x), (uSat.w + vG.y) / (uSat.w - uSat.y))).rgb;
        float mark = min(m.r, min(m.g, m.b)), sand = max(0., min(m.r, m.g) - m.b), court = max(0., min(m.g, m.b) - m.r), kerb = max(0., min(m.r, m.b) - m.g);
        float asph = max(0., m.r - max(m.g, m.b)), grus = max(0., m.g - max(m.r, m.b)), pave = max(0., m.b - max(m.r, m.g));
        grus = smoothstep(.2, .8, grus + (c.r - .5) * .7 * step(.02, grus) + (b.a - .5) * .4 * step(.02, grus));
        float green = clamp(1. - asph - grus - pave - sand - court - kerb - mark, 0., 1.), forest = smoothstep(.35, .65, cv.r), wild = smoothstep(.3, .7, cv.g), rock = smoothstep(.4, .7, cv.b + (b.r - .5) * .6 + forest * smoothstep(.71, .76, a.r * .55 + b.a * .45));
        vec3 col = vec3(0.), nr = vec3(0.);
        #define ADD(w, l, tint, p, kn) if (w > .01) { col += w * matC(l, p, gx, gy) * tint; nr += w * matN(l, p, gx, gy) * vec3(kn, kn, 1.); }
        // samma bild i två vridningar bryter upprepningen
        const mat2 R = mat2(.8, .6, -.6, .8); vec2 p2 = R * vG * .73, g2x = R * gx * .73, g2y = R * gy * .73; float br = smoothstep(.4, .6, b.r);
        if (green > .01) {
          float lush = clamp((sat.g - sat.r) * 6. + .35, 0., 1.);
          vec3 dry = mix(vec3(1.08, .95, .6), vec3(.7, .92, .5), clamp(lush + (a.a - .5) * 1.2, 0., 1.));
          float lawn = green * (1. - forest) * (1. - rock);
          if (lawn > .01) { vec3 g = mix(matC(L_grass, vG, gx, gy), matC(L_grass, p2, g2x, g2y), br);
            col += lawn * mix(vec3(dot(g, vec3(.3, .6, .1))) * vec3(.62, .8, .3), g * vec3(.42, .68, .5), .45) * dry * (.68 + .4 * a.r + .28 * c.a) * mix(1., .85, wild);
            nr += lawn * matN(L_grass, vG, gx, gy); }
          float wood = green * forest * (1. - rock);
          if (wood > .01) { float nd = smoothstep(.4, .62, a.a * .6 + b.r * .4);
            vec3 g = mix(mix(matC(L_forest, vG, gx, gy), matC(L_forest, p2, g2x, g2y), br) * vec3(.3, .46, .62), matC(L_needles, vG, gx, gy) * vec3(.32, .42, .5), nd);
            // blåbärsris och mossa
            float moss = smoothstep(.45, .7, b.a * .5 + c.r * .5) * (1. - nd * .6); g = mix(g, vec3(dot(g, vec3(.5))) * vec3(.7, 1.15, .32), moss * .75);
            col += wood * g * (.7 + .6 * a.r); nr += wood * mix(matN(L_forest, vG, gx, gy), matN(L_needles, vG, gx, gy), nd); }
          ADD(green * rock, L_rock, vec3(.95, .93, .98), vG, 1.2)
        }
        if (asph > .01) { // äldre och nyare beläggning, sprickor bara fläckvis
          float old = smoothstep(.6, .68, a.r), fresh = smoothstep(.6, .63, a.a);
          vec3 g = mix(matC(L_path, vG, gx, gy), matC(L_asphalt, vG, gx, gy), old) * mix(.29, .37, b.a) * mix(1., .8, fresh) * vec3(1.04, 1., .95);
          col += asph * g * (.86 + .28 * b.a); nr += asph * mix(matN(L_path, vG, gx, gy), matN(L_asphalt, vG, gx, gy), old) * vec3(1., 1., .93); }
        ADD(grus, L_gravel, vec3(.62, .55, .45) * (.75 + .4 * a.r), vG, 1.)
        ADD(sand, L_gravel, vec3(1.0, .84, .58), vG * .6, .5)
        ADD(pave, L_pavers, vec3(.72, .69, .65) * (.8 + .35 * b.a), vG, 1.)
        ADD(kerb, L_concrete, vec3(.78, .77, .76), vG, 1.)
        ADD(court, L_path, vec3(.5, .2, .14), vG, .6)
        ADD(mark, L_path, vec3(1.35) * (.75 + .4 * c.r), vG, .7)
        diffuseColor.rgb = col; gN = normalize(vGn + vec3(nr.x, 0., -nr.y) * .9); gR = clamp(nr.z, .3, 1.);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gR, .97, green * .8);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);');
    }, this.u);
  }

  build() {
    const { hx, hy, nx, ny, cell } = this.w, S = this.stride, H = this.H;
    const normal = (i, j) => {
      const l = H[j * S + Math.max(i - 1, 0)], r = H[j * S + Math.min(i + 1, nx)], d = H[Math.max(j - 1, 0) * S + i], u = H[Math.min(j + 1, ny) * S + i];
      const x = (l - r) / 100, z = (u - d) / 100, q = 1 / Math.hypot(x, 2 * cell, z);
      return [x * q, 2 * cell * q, z * q];
    };
    this.lowMat = this.material(this.baseTex);
    this.chunks = [];
    for (let cj = 0; cj < ny; cj += CELLS) for (let ci = 0; ci < nx; ci += CELLS) {
      const ni = Math.min(CELLS, nx - ci), nj = Math.min(CELLS, ny - cj);
      const pos = [], nor = [], low = [], high = [], idx = [];
      const x0 = -hx + ci * cell, z0 = hy - (cj + nj) * cell;
      for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
        const x = x0 + i * cell, z = hy - (cj + j) * cell;
        pos.push(x, H[(cj + j) * S + ci + i] / 100, z);
        nor.push(...normal(ci + i, cj + j));
        low.push((x + hx) / (2 * hx), (z + hy) / (2 * hy));
        high.push((x - x0) / this.size, (z - z0) / this.size);
        if (i < ni && j < nj) { const a = j * (ni + 1) + i, b = a + ni + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
      }
      // glesare nät på håll, med en kjol runt kanten som döljer springor mellan olika täthet
      const W = ni + 1, rim = new Map(), ranges = [[0, idx.length]];
      const low_ = k => { if (!rim.has(k)) { rim.set(k, pos.length / 3); pos.push(pos[k * 3], pos[k * 3 + 1] - 4, pos[k * 3 + 2]); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); low.push(low[k * 2], low[k * 2 + 1]); high.push(high[k * 2], high[k * 2 + 1]); } return rim.get(k); };
      for (const s of [2, 8]) {
        const from = idx.length, I = [], J = [];
        for (let i = 0; i < ni; i += s) I.push(i); I.push(ni); for (let j = 0; j < nj; j += s) J.push(j); J.push(nj);
        for (let j = 0; j + 1 < J.length; j++) for (let i = 0; i + 1 < I.length; i++) { const a = J[j] * W + I[i], b = J[j] * W + I[i + 1], c = J[j + 1] * W + I[i + 1], d = J[j + 1] * W + I[i]; idx.push(a, b, c, a, c, d); }
        const skirt = (a, b) => idx.push(a, low_(a), low_(b), a, low_(b), b);
        for (let i = 0; i + 1 < I.length; i++) { skirt(I[i], I[i + 1]); skirt(nj * W + I[i + 1], nj * W + I[i]); }
        for (let j = 0; j + 1 < J.length; j++) { skirt(J[j + 1] * W, J[j] * W); skirt(J[j] * W + ni, J[j + 1] * W + ni); }
        ranges.push([from, idx.length - from]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const uvLow = new THREE.Float32BufferAttribute(low, 2), uvHigh = new THREE.Float32BufferAttribute(high, 2);
      g.setAttribute('uv', uvLow);
      g.setIndex(idx);
      g.setDrawRange(...ranges[0]);
      const mesh = new THREE.Mesh(g, this.lowMat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.chunks.push({ mesh, uvLow, uvHigh, x0, z0, x1: x0 + ni * cell, z1: z0 + nj * cell, slot: null, ranges, level: 0 });
    }
    // utanför kartan: dra ut kanten så att världen inte tar tvärt slut
    const pos = [], col = [], idx = [], C = new THREE.Color('#3c4a27');
    const strip = (n, at, ox, oz) => {
      const o = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const [x, z] = at(i), y = this.height(x, z);
        pos.push(x, y, z, x + ox, 42, z + oz);
        col.push(C.r, C.g, C.b, C.r, C.g, C.b);
        if (i < n) { const a = o + i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      }
    };
    const n = 160, R = 2500, e = i => i / n * 2 - 1;
    strip(n, i => [e(i) * hx, -hy], 0, -R); strip(n, i => [e(i) * hx, hy], 0, R);
    strip(n, i => [-hx, e(i) * hy], -R, 0); strip(n, i => [hx, e(i) * hy], R, 0);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const o = pos.length / 3, y = this.height(a * hx, b * hy);
      pos.push(a * hx, y, b * hy, a * (hx + R), 42, b * hy, a * (hx + R), 42, b * (hy + R), a * hx, 42, b * (hy + R));
      for (let i = 0; i < 4; i++) col.push(C.r, C.g, C.b);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    this.group.add(new THREE.Mesh(g, atmos(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 'kant')));
  }

  /** Beställer nya markbilder kring (x, z), helst innan man är framme. Körs varje bildruta och gör högst en liten bit. */
  update(x, z, vx = 0, vz = 0) {
    if (this.up) return this.push();
    if (this.busy) return true;
    const ahead = Math.min(1, 26 / (Math.hypot(vx, vz) * 1.2 || 1)) * 1.2, px = x + vx * ahead, pz = z + vz * ahead;
    if (Math.hypot(px - this.at[0], pz - this.at[1]) > NEAR / 2 - 36) { // den skarpa rutan
      this.at = [px, pz];
      this.start('near', px - NEAR / 2, pz - NEAR / 2, NEAR_PX, NEAR, this.near[this.u.tNear.value === this.near[0] ? 1 : 0], t => { this.u.tNear.value = t; this.u.uO.value.set(px - NEAR / 2, pz - NEAR / 2, NEAR); });
      return true;
    }
    let want = null, best = 150;
    for (const c of this.chunks) {
      c.d = Math.hypot(Math.max(c.x0 - px, 0, px - c.x1), Math.max(c.z0 - pz, 0, pz - c.z1));
      if (!c.slot && c.d < best) { best = c.d; want = c; }
    }
    if (!want) return false;
    let slot;
    if (this.pool.length < POOL) { const tex = blank(HI); slot = { tex, mat: this.material(tex) }; this.pool.push(slot); }
    else {
      slot = this.pool.reduce((a, b) => (a.owner.d > b.owner.d ? a : b));
      if (slot.owner.d <= want.d + 10) return false;
      const o = slot.owner; o.slot = null; o.mesh.material = this.lowMat; o.mesh.geometry.setAttribute('uv', o.uvLow);
    }
    slot.owner = want; want.slot = slot;
    this.start('tile', want.x0, want.z0, HI, this.size, slot.tex, () => { want.mesh.material = slot.mat; want.mesh.geometry.setAttribute('uv', want.uvHigh); });
    return true;
  }

  /** Väljer nät efter avstånd. */
  detail(x, z, k = 1) {
    for (const c of this.chunks) {
      const d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)), l = d > 420 * k ? 2 : d > 100 * k ? 1 : 0;
      if (l !== c.level) { c.level = l; c.mesh.geometry.setDrawRange(...c.ranges[l]); }
    }
  }

  start(kind, x0, z0, px, size, tex, done) {
    this.busy = 1;
    this.job(kind, x0, z0, px, px, px / size).then(m => { this.busy = 0; const src = new THREE.DataTexture(m.data, px, px); this.up = { src, tex, done, row: 0, px }; }, e => { this.busy = 0; console.error(e); });
  }

  /** Laddar upp nästa skiva av en färdigmålad bild. */
  push() {
    const u = this.up, n = Math.min(ROWS * 2048 / u.px, u.px - u.row), box = new THREE.Box2(new THREE.Vector2(0, u.row), new THREE.Vector2(u.px, u.row + n));
    u.tex.generateMipmaps = u.row + n >= u.px;
    this.renderer.copyTextureToTexture(u.src, u.tex, box, new THREE.Vector2(0, u.row));
    u.tex.generateMipmaps = true; u.row += n;
    if (u.row >= u.px) { this.up = null; u.src.dispose(); u.done(u.tex); }
    return true;
  }

  /** Väntar tills allt runt en plats är målat. */
  async settle(x, z) { while (this.update(x, z)) if (this.busy) await new Promise(r => setTimeout(r, 4)); }
}
