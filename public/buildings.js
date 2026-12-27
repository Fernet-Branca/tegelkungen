// Hus: väggar och tak ur kartans huskroppar. Fönster, dörrar och tegel ritas i shadern.
import * as THREE from 'three';
import { atmos, BUMP } from './shaders.js';
import { MAT, LAYER } from './materials.js';

const STYLE = { shed: 1, cottage: 2, house: 3, apt: 4, public: 5, industry: 6 };
// tegel: [lager, ton] – fotot ger färgen. Kvarteren i Skarpnäcks gård är till största delen rött och brunt tegel med inslag av gult.
const BRICK = [['brick_red', '#ffffff'], ['brick_red', '#e6d0c8'], ['brick_brown', '#ffffff'], ['brick_tan', '#ffffff'], ['brick_yellow', '#fff4e0'], ['brick_red', '#f3e2d6']];
const PLASTER = ['#d9c08a', '#dccfae', '#c9a572', '#d3cdbf', '#bf9068', '#aeb3a1', '#dcc49c', '#c98f6a'];
const WOOD = ['#7a2c22', '#ddd8ca', '#d3ba76', '#98a5a6', '#dcd8ce', '#7a2c22', '#a5b194', '#c9a878', '#5f6d73', '#e2dccf'];
const TILE_ROOF = ['#9a5038', '#8a4531', '#a55a3f', '#7d4030'], DARK_ROOF = ['#3a3b3e', '#4a4643', '#333538', '#5a3c33'];
const CELL = { shed: 9, cottage: 2.2, house: 2.6, apt: 2.9, public: 3, industry: 5 };
const CHUNK = 250, BIT = 50, NEAR_BITS = 85;
export const CUBE = .5; // sidan på kuberna som husen går sönder i

function material() {
  // vW: fönsterfack, våning, meter längs väggen, höjd. vI: stil + 10 * väggens lager, frö, dörrfack, våningar.
  // Stil 0 är betong, -1 takpannor, -2 papp, -3 plåt
  return atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), 'hus', s => {
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= vColor.rgb; // lagrat som roten ur, för jämna steg i mörkret').replace('#include <common>', '#include <common>\nattribute vec4 aW; attribute vec4 aI; varying vec4 vW; flat varying vec4 vI; varying vec3 vP; varying vec3 vNw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = aW; vI = aI; vP = position; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vW; flat varying vec4 vI; varying vec3 vP; varying vec3 vNw; ${BUMP} ${MAT}
      vec3 lit = vec3(0.), gN; vec2 lean = vec2(0.); float relief = 0., glassy = 0., rough = .92, flatN = 0.;
      float bh(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float bx(vec2 p, vec2 a, vec2 b, vec2 e){ vec2 q = smoothstep(a-e, a+e, p) * (1. - smoothstep(b-e, b+e, p)); return q.x*q.y; }
      /** Rummet bakom rutan: strålen från ögat träffar vägg, golv eller tak i en låda. */
      vec3 room(vec2 p, vec3 d, vec2 sz, float r, float lamp) {
        vec3 id = 1. / max(abs(d), vec3(1e-4)), t = vec3((d.x > 0. ? sz.x - p.x : p.x) * id.x, (d.y > 0. ? sz.y - p.y : p.y) * id.y, 4.2 * id.z);
        float k = min(t.x, min(t.y, t.z)); vec3 h = vec3(p, 0.) + d * k;
        vec3 wall = mix(vec3(.62, .57, .48), mix(vec3(.45, .52, .5), vec3(.66, .5, .4), fract(r * 7.)), fract(r * 3.));
        vec3 c = k == t.y ? (d.y > 0. ? vec3(.75) : vec3(.3, .19, .11)) : wall * (k == t.x ? .8 : 1.);
        if (k == t.z) { // möbler och tavlor mot bortre väggen
          vec2 q = h.xy / sz; float f = step(.12 + .3 * fract(r * 11.), q.x) * step(q.x, .5 + .45 * fract(r * 17.)) * step(q.y, .26 + .3 * fract(r * 5.));
          c = mix(c, vec3(.18, .13, .1) * (.5 + 1.5 * fract(r * 23.)), f);
          c = mix(c, vec3(.35, .3, .4) * fract(r * vec3(31., 37., 41.)) * 1.6, step(.6, q.x) * step(q.x, .82) * step(.5, q.y) * step(q.y, .74) * step(.45, fract(r * 13.)));
        }
        float fall = exp(-h.z * .5);
        return c * mix(.03 + .2 * fall, .5 + .6 * smoothstep(3.5, .0, distance(h, vec3(sz.x * .5, sz.y * .92, 2.1))), lamp);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float lay = floor(vI.x / 10. + .01), st = vI.x < 0. ? floor(vI.x + .5) : floor(vI.x - lay * 10. + .5), px = max(fwidth(vW.z), fwidth(vW.w)), g1 = texture2D(uNoise, vP.xz * .21 + vP.y * .17).r;
        vec3 N = normalize(vNw), Tn = abs(N.y) > .98 ? vec3(1., 0., 0.) : normalize(vec3(N.z, 0., -N.x)), Up = cross(N, Tn);
        vec2 mm = vW.zw, uvM = vec2(dot(vP, Tn), -dot(vP, Up)); if (st > .5) uvM = vec2(mm.x + vI.y * .37, -mm.y);
        float mat = st == -1. ? L_tiles : st == -2. ? L_path : st == -3. ? L_plaster : st < .5 ? L_concrete : lay;
        if (st == 2. || st == 3.) uvM.y += .4 * vI.y;
        if (st == -2.) uvM *= .8;
        bool brick = mat >= L_brick_red && mat <= L_brick_yellow;
        vec2 gx = dFdx(uvM), gy = dFdy(uvM);
        vec3 photo = matC(mat, uvM, gx, gy), nr = matN(mat, uvM, gx, gy);
        lean = nr.xy * (mat == L_plaster ? .5 : 1.); rough = clamp(nr.z, .35, 1.);
        diffuseColor.rgb *= photo * (brick ? 1. : 2.5);
        gN = Tn * lean.x + Up * lean.y;
        if (st < .5) {
          diffuseColor.rgb *= .72 + .5 * g1;
          if (st == -1.) { // lav och mossa på tegelpannor
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .1, .05), smoothstep(.6, .8, texture2D(uNoise, vP.xz * .06).a) * .45); rough = .8;
          } else if (st == -3.) { // bandtäckt plåt
            float q = abs(fract(uvM.x / .6) - .5) * .6; relief = smoothstep(.29, .3, q) * .025; diffuseColor.rgb *= 1. - .35 * smoothstep(.275, .29, q); rough = .42;
          }
        } else {
          float fl = abs(vI.w), near = 1. - smoothstep(.012, .05, px);
          vec4 stain = texture2D(uNoise, vec2(mm.x * .035, mm.y * .012) + vI.y * .13);
          diffuseColor.rgb *= .8 + .34 * stain.r;
          vec2 c = fract(vW.xy), id = floor(vW.xy), e = fwidth(vW.xy) * .7 + .002;
          if (st == 6. && vW.y > 0.) { // plåtkassetter: stående veck, fogar mellan skivorna och en mörk sockel
            float rib = abs(fract(mm.x / .28) - .5), seam = step(abs(fract(mm.x / 2.4) - .5), .006 + px * .2), lap = step(abs(fract(mm.y / 1.4) - .5), .008 + px * .3);
            float tone = bh(vec3(floor(mm.x / 2.4 + .5), floor(mm.y / 1.4 + .5), vI.y));
            diffuseColor.rgb *= (.9 + .2 * tone) * (1. - .45 * max(seam, lap)) * mix(1., .82 + .36 * smoothstep(.15, .35, rib), near);
            gN += Tn * sign(fract(mm.x / .28) - .5) * step(.15, rib) * step(rib, .35) * .5 * near; rough = .55;
            if (mm.y - fract(vI.y * .1) < -1e4 || vW.y < .12) diffuseColor.rgb *= .6; }
          if (vW.y < .45 && fl > 0.) /* smuts närmast marken */ diffuseColor.rgb *= .72 + .62 * max(vW.y, 0.);
          if (vW.y < .0 && fl > 0. && st > 1.5) { // sockel i betong
            diffuseColor.rgb = matC(L_concrete, uvM, gx, gy) * vec3(.62, .61, .59) * (.7 + .5 * stain.a); relief = 0.; diffuseColor.rgb *= 1. - .5 * smoothstep(-.03, -.005, vW.y); }
          if ((st == 3. || st == 4.) && vW.y > 0. && vW.x >= 0.) { // stuprör
            float q = (mm.x - .22) / .055; if (abs(q) < 1.) { diffuseColor.rgb = vec3(.30, .31, .32) * (1. - .5 * q * q); gN = Tn * q * .9; rough = .45; }
            else if (q > 1. && q < 2.4) diffuseColor.rgb *= .7; }
          if (vW.y > 0. && vW.y < fl && vW.x >= 0. && st > 1.5) {
            bool stair = st == 4. && vI.z >= 0. && mod(id.x - vI.z + 60., 6.) == 0., door = id.y == 0. && (id.x == vI.z || stair);
            stair = stair && !door;
            float cw = vW.z / max(vW.x, .02), ch = 2.8; bool panel = mat == L_planks;
            vec2 a = vec2(.27, .34), b = vec2(.73, .82);
            if (st == 5.) { a = vec2(.12, .25); b = vec2(.88, .85); }
            if (st == 6.) { a = vec2(.15, .66); b = vec2(.85, .86); }
            if (st == 4. && mod(id.x + floor(vI.y), 4.) == 1. && id.y > 0.) { a = vec2(.14, .05); b = vec2(.86, .82); }
            if (stair) { a = vec2(.32, .1); b = vec2(.68, .5); } // trapphusfönster på halvplan
            vec3 V = normalize(vP - cameraPosition), d = vec3(dot(V, Tn), V.y, max(-dot(V, N), .02));
            if (door) {
              float o = bx(c, vec2(.28, -.2), vec2(.72, .8), e), i = bx(c, vec2(.32, -.2), vec2(.68, .76), e), pane = bx(c, vec2(.4, .45), vec2(.6, .7), e);
              vec3 dc = mix(vec3(.1, .14, .1), vec3(.22, .1, .05), bh(vec3(vI.y)));
              flatN = o; diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.5), o), dc, i); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.04), pane);
              rough = mix(rough, .45, i); glassy = pane; relief *= 1. - o;
              lit = vec3(1., .75, .45) * pane * uNight * .8;
            } else {
              float o = bx(c, a - .03, b + .03, e), i = bx(c, a, b, e), r = bh(vec3(id, vI.y));
              float bar = st == 6. || stair ? 0. : (1. - smoothstep(.013, .013 + e.x, abs(c.x - .5)));
              vec3 frame = st == 4. && brick ? vec3(.42, .39, .34) : vec3(.62, .61, .58);
              float sill = bx(c, vec2(a.x - .05, a.y - .055), vec2(b.x + .05, a.y - .028), e);
              float on = step(.52, r) * smoothstep(.2, .6, uNight), gl = i * (1. - bar);
              vec2 p = c * vec2(cw, ch);
              vec3 in3 = vec3(.06, .068, .075);
              if (gl > 0. && px < .6) {
                in3 = room(p, d, vec2(cw, ch), r, on);
                vec2 q = (p + d.xy * .16 / d.z) / vec2(cw, ch), wn = (q - a) / (b - a); // gardin eller persienn strax innanför
                float side = .1 + .2 * fract(r * 19.), cur = step(fract(r * 29.), .62) * (step(wn.x, side) + step(1. - side, wn.x));
                float blind = step(.8, fract(r * 43.)) * step(1. - fract(r * 53.) * .9, wn.y);
                vec3 cc = mix(vec3(.6, .58, .52), vec3(.55, .35, .28) * (.5 + fract(r * vec3(61., 67., 71.))), fract(r * 73.));
                in3 = mix(in3, cc * (.8 + .2 * sin(wn.x * 90.)) * mix(.3, .75, on), min(cur, 1.)); in3 = mix(in3, vec3(.6) * (.7 + .3 * step(.4, fract(wn.y * 24.))) * mix(.35, .8, on), blind);
              }
              // karmens skugga på rutan, efter solens läge
              vec3 L = vec3(dot(uSunDir, Tn), uSunDir.y, dot(uSunDir, N)); vec2 sh = c + L.xy / max(L.z, .15) * .11 / vec2(cw, ch);
              float shade = L.z > 0. ? bx(sh, a, b, e + .01) : 1.;
              diffuseColor.rgb *= 1. - .3 * sill * step(c.y, a.y - .045);
              diffuseColor.rgb = mix(diffuseColor.rgb, frame * mix(.45, 1., mix(1., shade, i)), max(o, sill));
              diffuseColor.rgb = mix(diffuseColor.rgb, in3 * mix(.6, 1., shade) * (1. - on), gl);
              lit = in3 * vec3(1., .74, .42) * gl * on * 1.7; glassy = gl; relief = mix(relief, (o - i) * .015 * near, o);
              rough = mix(rough, .5, o); flatN = max(o, sill);
              if (brick && st > 2.5) { // stående tegelskift över fönstren
                float sold = bx(c, vec2(a.x - .04, b.y + .03), vec2(b.x + .04, b.y + .105), e) * (1. - o), joint = step(.14, fract(c.x * cw / .068));
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(1.15, .66, joint), sold * near); }
              if (panel) { float fo = bx(c, a - vec2(.075, .05), b + vec2(.075, .05), e) * (1. - o); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .61, .57), fo * (1. - sill)); flatN = max(flatN, fo); relief += fo * .02 * near; } // foder
              // rinnmärken under fönstren
              if (st > 3.5) diffuseColor.rgb *= 1. - .16 * bx(c, vec2(a.x, .0), vec2(b.x, a.y - .05), vec2(.02, .2)) * stain.a;
            }
          }
        }
        if (brick && st > 2.5) { // ljus list mellan bottenvåningen och våningen ovanför, och mörkare sockelskift
          float band = bx(vec2(vW.y, 0.), vec2(.965, -1.), vec2(1.02, 1.), vec2(px / 2.8, .1)) * step(1.5, vI.w), foot = 1. - smoothstep(0., .09, vW.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46, .43, .37) * (.8 + .35 * g1), band); diffuseColor.rgb *= 1. - .3 * foot; flatN = max(flatN, band); }
        rough = mix(rough, .04, glassy);
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', `
        normal = normalize(normal + mat3(viewMatrix) * gN * (1. - max(flatN, glassy)));
        normal = bumpNormal(normal, -vViewPosition, relief * (1. - glassy));
        if (glassy > .5) normal = normalize(normal + (texture2D(uNoise, vW.zw * .04).rar - .5) * vec3(.03, .03, 0.)); // glas är aldrig helt plant`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lit;');
  });
}

class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.w = []; this.i = []; }
  tri(a, b, c, col, wa, wb, wc, info) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = 1 / (Math.hypot(nx, ny, nz) || 1);
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx * q, ny * q, nz * q); this.c.push(col.r, col.g, col.b); this.i.push(...info); }
    this.w.push(...wa, ...wb, ...wc);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    for (const [k, d, n] of [['position', this.p, 3], ['aW', this.w, 4], ['aI', this.i, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(d, n));
    const byte = (d, T, f) => { const n = d.length / 3, o = new T(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) o[i * 4 + j] = Math.round(d[i * 3 + j] * f); if (T === Uint8Array) for (let i = 0; i < n; i++) o[i * 4 + 3] = 255; return new THREE.BufferAttribute(o, 4, true); };
    g.setAttribute('normal', byte(this.n, Int8Array, 127)); g.setAttribute('color', byte(this.c.map(v => Math.sqrt(Math.max(0, v))), Uint8Array, 255));
    this.p = this.n = this.c = this.w = this.i = null;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

const NIL = [0, 0, 0, 0];
const quad = (B, p, q, r, s, col, info = NIL) => { B.tri(p, q, r, col, NIL, NIL, NIL, info); B.tri(p, r, s, col, NIL, NIL, NIL, info); };

/** Vågrät platta med fyra hörn (moturs sedd uppifrån), y meter över hörnen och h tjock. */
function slab(B, p, y, h, col) {
  const at = (i, e) => [p[i % 4][0], p[i % 4][1] + y + e, p[i % 4][2]];
  quad(B, at(0, h), at(1, h), at(2, h), at(3, h), col); quad(B, at(3, 0), at(2, 0), at(1, 0), at(0, 0), col);
  for (let i = 0; i < 4; i++) quad(B, at(i, 0), at(i + 1, 0), at(i + 1, h), at(i, h), col);
}

/** Låda med vågräta fyrhörningar: p är hörnen (moturs sedda uppifrån), lo och hi höjder över dem. Ingen botten under marken syns, men balkonger ses underifrån. */
function cuboid(B, p, lo, hi, col) {
  const at = (i, h) => [p[i % 4][0], p[i % 4][1] + h, p[i % 4][2]];
  quad(B, at(0, hi), at(1, hi), at(2, hi), at(3, hi), col); quad(B, at(3, lo), at(2, lo), at(1, lo), at(0, lo), col);
  for (let i = 0; i < 4; i++) quad(B, at(i, lo), at(i + 1, lo), at(i + 1, hi), at(i, hi), col);
}

/** Flyttar ut en ring d meter. Ringen går moturs (y mot norr). */
function grow(ring, d) {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2], k = d / Math.max(.4, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

/** Takfot: överhäng med fotbräda och undersida. */
function eaves(B, ring, y, slope, col, info, trim) {
  const D = slope ? .45 : .22, H = slope ? .16 : .28, out = grow(ring, D), top = slope ? y - slope * D : y + .06, V = (p, h) => [p[0], h, -p[1]];
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length, b = ring[j], A = out[i], C = out[j];
    quad(B, V(A, top), V(C, top), V(b, y + (slope ? 0 : .06)), V(a, y + (slope ? 0 : .06)), slope ? col : trim, slope ? info : NIL);
    quad(B, V(A, top - H), V(C, top - H), V(C, top), V(A, top), trim);
    quad(B, V(a, top - H), V(b, top - H), V(C, top - H), V(A, top - H), trim);
  });
}

/** Husets färg när det är i småbitar. */
export function colorOf(b) {
  if (b.k === 1 || (b.s === 'public' && b.c % 2 === 0)) return ['#8e4a34', '#7d4232', '#6e4230', '#a5805c', '#c39a58', '#94503a'][(b.c >> 3) % 6];
  const pal = b.s === 'apt' || b.s === 'public' ? PLASTER : b.s === 'industry' ? ['#a3a5a3', '#b5ada0', '#7f8a92'] : WOOD; return b.fc || pal[b.c % pal.length];
}

const unpack = r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i] / 10, r[i + 1] / 10]); return o; };
const within = (ring, [x, y]) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > y) !== (ring[j][1] > y) && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c;
  return c;
};

/** Takfall från alla ytterväggar: band mellan husets kontur och allt mindre konturer, t = [3, lutning, [[avstånd, delar]]]. */
function slopes(B, rings, t, eave, col, info, flat) {
  let from = [rings], h0 = 0;
  for (const [d, parts] of t[2]) {
    const to = parts.map(p => p.map(unpack)), h = d * t[1];
    for (const [outer, ...holes] of from) {
      const kids = to.filter(p => within(outer, p[0][0])), used = new Set();
      const band = (ring, inner) => {
        const pts = [ring, ...inner.map(q => q[0])], hs = [], all = pts.flat().map(p => new THREE.Vector2(...p));
        pts.forEach((r, i) => r.forEach(() => hs.push(eave + (i ? inner[i - 1][1] : inner.own))));
        for (const f of THREE.ShapeUtils.triangulateShape(all.slice(0, ring.length), inner.map(q => q[0].map(p => new THREE.Vector2(...p))))) {
          const [P, Q, R] = f.map(j => [all[j].x, hs[j], -all[j].y]);
          (Q[0] - P[0]) * (R[2] - P[2]) - (Q[2] - P[2]) * (R[0] - P[0]) > 0 ? B.tri(P, R, Q, col, NIL, NIL, NIL, info) : B.tri(P, Q, R, col, NIL, NIL, NIL, info);
        }
      };
      for (const k of kids) for (const hole of k.slice(1)) { // runt en innergård
        const inner = holes.filter(q => within(hole, q[0])); inner.forEach(q => used.add(q));
        band(hole, Object.assign(inner.map(q => [q, h0]), { own: h }));
      }
      band(outer, Object.assign([...kids.map(k => [k[0], h]), ...holes.filter(q => !used.has(q)).map(q => [q, h0])], { own: h0 }));
    }
    from = to; h0 = h;
  }
  for (const [outer, ...holes] of from) flat(outer, holes, () => eave + h0, col, true, info);
}

/** Takets höjd över takfoten i punkten (x, y). */
function rise(t, x, y) {
  if (t[0] === 3) { let h = 0; for (const [d, parts] of t[2]) if (parts.some(p => p.reduce((c, r) => c !== within(r.u ??= unpack(r), [x, y]), false))) h = d * t[1]; return h; }
  if (t[0] !== 1 && t[0] !== 2) return 0;
  const dx = x - t[1], dy = y - t[2], c = Math.cos(t[3]), s = Math.sin(t[3]);
  const across = 1 - Math.abs(dy * c - dx * s) / t[4], along = (t[5] - Math.abs(dx * c + dy * s)) / t[4];
  return t[6] * Math.min(1, Math.max(0, t[0] === 2 ? Math.min(across, along) : across));
}

/** Klipper en polygon mot nocklinjens ena sida. */
function half(pts, t, sign) {
  const side = p => sign * ((p[1] - t[2]) * Math.cos(t[3]) - (p[0] - t[1]) * Math.sin(t[3])), out = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], da = side(a), db = side(b);
    if (da >= 0) out.push(a);
    if (da * db < 0) { const u = da / (da - db); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  });
  return out;
}

/** Husen byggs ruta för ruta runt spelaren: full detalj nära, bara väggar och tak längre bort, inget långt borta.
 *  Kollisionsdata (solids) är billig och finns för alla hus hela tiden. */
export function buildBuildings(list) {
  const group = new THREE.Group(), mat = material(), tiles = new Map(), solids = [], queue = [];
  const ringsOf = b => b.r.map(unpack), liteOf = b => b.m && b.m !== 3.1;
  for (const b of list) {
    const rings = ringsOf(b), key = Math.floor(rings[0][0][0] / CHUNK) + ',' + Math.floor(rings[0][0][1] / CHUNK);
    if (!tiles.has(key)) tiles.set(key, { list: [], mesh: [null, null], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
    const T = tiles.get(key); T.list.push(b);
    for (const [x, y] of rings[0]) { T.x0 = Math.min(T.x0, x); T.x1 = Math.max(T.x1, x); T.z0 = Math.min(T.z0, -y); T.z1 = Math.max(T.z1, -y); }
    solids.push({ b, rings, z: b.z, eave: b.z + b.h, foot: b.m ? b.z + b.m : -1e9, t: b.t, low: b.t[0] === 9, open: liteOf(b) });
  }
  const STEEL = new THREE.Color('#5d646a'), DRIP = new THREE.Color('#6e6b65'), PLANTER = new THREE.Color('#3a3330'), DISH = new THREE.Color('#e4e2da'), BLOOM = ['#b3202c', '#d9679a', '#3f7a35'].map(c => new THREE.Color(c));
  const inPoly = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > y) !== (ring[j][1] > y) && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };
  const INNER = new THREE.Color('#b3a48c'), FLOORS = new THREE.Color('#d0c9bc'), STUFF = ['#7a2f3a', '#5a3d28', '#2f5a6a', '#3f6a3a', '#35456e', '#c9c2b0', '#2b2b2e'].map(c => new THREE.Color(c));
  const VENT = new THREE.Color('#8e9396'), HATCH = new THREE.Color('#44474a');
  const DARK = new THREE.Color('#3b3f42'), SLAB = new THREE.Color('#a8a49c'), RAILS = ['#8d9499', '#b9b4a8', '#5c6a66', '#a9785c', '#d0ccc2'].map(c => new THREE.Color(c));
  const NONE = [0, 0, 0, 0], Z4 = [0, 0, 0, 0];
  /** holes: Map väggnummer -> Set med 'kolumn,rad' för kuber som slagits bort. */
  function house(B, b, full, F, holes) {
    const rings = ringsOf(b), t = b.t, seed = b.c, eave = b.z + b.h, foot = b.m ? b.z + b.m : b.b;
    const brick = b.k === 1 || (b.s === 'public' && seed % 2 === 0);
    const skin = brick && BRICK[(seed >> 3) % BRICK.length];
    const pal = b.s === 'apt' || b.s === 'public' ? PLASTER : b.s === 'industry' ? ['#a3a5a3', '#b5ada0', '#7f8a92'] : WOOD;
    const wall = new THREE.Color(skin ? skin[1] : b.fc || pal[seed % pal.length]);
    if (!skin && b.fc) { // kartans färgkoder är renodlade; målade hus är dovare
      const q = wall.getHSL({}); wall.setHSL(q.h, Math.min(q.s, .42), Math.min(.78, Math.max(.2, q.l)) * (q.s > .5 ? .85 : 1));
    }
    const layer = LAYER[skin ? skin[0] : b.s === 'apt' || b.s === 'public' ? 'plaster' : b.s === 'industry' ? 'concrete' : 'planks'];
    // takets färg kommer ur satellitbilden: 0 rött tegel, 1 mörkt, 2 ljust, 3 klarrött
    const pitched = t[0] > 0 && t[0] < 9, metal = b.rc === 1 && pitched && seed % 5 === 0, small = b.s === 'shed' || b.s === 'cottage';
    const COVER = !pitched || (small && t[6] / t[4] < .3) ? [-2, 0, 0, 0] : metal ? [-3, 0, 0, 0] : [-1, 0, 0, 0];
    const roofCol = new THREE.Color(COVER[0] === -2 ? ['#6a4a42', '#55565a', '#a9a8a2', '#8a3a2e'][b.rc] : metal ? '#43474a' : b.rc === 3 ? '#b04a34' : b.rc === 0 ? TILE_ROOF[(seed >> 2) % 4] : DARK_ROOF[(seed >> 2) % 4]);
    const rail = RAILS[seed % RAILS.length];
    const chip = new THREE.Color(colorOf(b)), shade = [1, .86, 1.12, .74, .95].map(k => chip.clone().multiplyScalar(k));
    const floors = b.f, fh = b.h / floors, first = b.m && b.m === 3.1 ? 1 : 0, open = b.m && !first;
    const lens = rings[0].map((a, i) => { const c = rings[0][(i + 1) % rings[0].length]; return Math.hypot(c[0] - a[0], c[1] - a[1]); });
    const longest = lens.indexOf(Math.max(...lens));
    let wi = -1;
    rings.forEach((ring, ri) => ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      wi++; if (L < 0.05) return;
      const gone = holes?.get(wi), inne = holes?.size && foot <= b.z + .5, tak = Math.min(eave, b.z + .03 + Math.max(fh, 2.6)), torn = (e, y, w = 1.2) => { let n = 0; if (gone) for (let q = -2; q <= 2; q++) for (let p = -1; p <= 1; p++) if (gone.has(Math.floor((e + q * w / 4) / CUBE) + ',' + Math.floor((y - foot + p * .5) / CUBE))) n++; return n > 1; };
      const n = L < 1.7 ? -1 : Math.max(1, Math.round(L / CELL[b.s])), door = !first && ri === 0 && i === longest ? n >> 1 : -9;
      const info = [open ? 0 : STYLE[b.s] + 10 * layer, seed, door, floors];
      const stops = [0, 1];
      if (t[0] === 1) {
        const sd = p => (p[1] - t[2]) * Math.cos(t[3]) - (p[0] - t[1]) * Math.sin(t[3]), da = sd(a), dc = sd(c);
        if (da * dc < 0) stops.splice(1, 0, da / (da - dc));
      }
      for (let k = 0; k + 1 < stops.length; k++) {
        const pt = u => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u];
        const [u, v] = [stops[k], stops[k + 1]], p = pt(u), q = pt(v);
        const tp = eave + (t[0] === 1 ? rise(t, ...p) : 0), tq = eave + (t[0] === 1 ? rise(t, ...q) : 0);
        const V = (e, y) => [n < 0 ? -1 : e * n, first ? (y - b.z) / fh : (y - b.z - (b.t[0] === 9 ? 0 : 0.25)) / fh, e * L, y];
        const P = [p[0], foot, -p[1]], Q = [q[0], foot, -q[1]], P1 = [p[0], tp, -p[1]], Q1 = [q[0], tq, -q[1]];
        if (!gone && !inne) {
          B.tri(P, Q, Q1, wall, V(u, foot), V(v, foot), V(v, tq), info);
          B.tri(P, Q1, P1, wall, V(u, foot), V(v, tq), V(u, tp), info);
          continue;
        }
        // trasig vägg: hela bitar rad för rad, och tjocka kuber runt hålen
        const cut = gone || new Set();
        const top = Math.min(tp, tq), rows = Math.ceil((top - foot) / CUBE), cols = Math.ceil(L / CUBE), dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L;
        const at = (e, y) => [a[0] + dx * e, y, -(a[1] + dy * e)], piece = (e0, e1, y0, y1) => { const u0 = e0 / L, u1 = e1 / L; B.tri(at(e0, y0), at(e1, y0), at(e1, y1), wall, V(u0, y0), V(u1, y0), V(u1, y1), info); B.tri(at(e0, y0), at(e1, y1), at(e0, y1), wall, V(u0, y0), V(u1, y1), V(u0, y1), info); };
        for (let r = 0; r < rows; r++) {
          const y0 = foot + r * CUBE, y1 = Math.min(top, y0 + CUBE); let from = -1;
          for (let k2 = 0; k2 <= cols; k2++) {
            const whole = k2 < cols && !cut.has(k2 + ',' + r) && k2 * CUBE >= u * L - .01 && k2 * CUBE < v * L;
            if (whole && from < 0) from = k2; else if (!whole && from >= 0) { piece(from * CUBE, Math.min(v * L, k2 * CUBE), y0, y1); from = -1; }
            if (whole && (cut.has((k2 - 1) + ',' + r) || cut.has((k2 + 1) + ',' + r) || cut.has(k2 + ',' + (r - 1)) || cut.has(k2 + ',' + (r + 1)))) {
              const e0 = k2 * CUBE, e1 = Math.min(L, e0 + CUBE), n = (seed + k2 * 13 + r * 7) % 5, d0 = .015, d1 = .28 + n * .04;
              const P4 = [[e0, d1], [e1, d1], [e1, d0], [e0, d0]].map(([e, d]) => { const p = at(e, y0); return [p[0] - dy * d, p[1], p[2] - dx * d]; });
              cuboid(B, P4, .01, y1 - y0 - .01, shade[n]);
            }
          }
        }
        if (inne) { // innerväggen i bottenvåningen, med samma hål, synlig inifrån
          let nx = -dy, ny = dx; if (!inPoly(rings[0], a[0] + dx * L / 2 + nx * .3, a[1] + dy * L / 2 + ny * .3)) { nx = -nx; ny = -ny; }
          const back = (e, y) => [a[0] + dx * e + nx * .03, y, -(a[1] + dy * e + ny * .03)], flip = nx * dy - ny * dx > 0;
          for (let r = 0; foot + r * CUBE < tak; r++) {
            const y0 = foot + r * CUBE, y1 = Math.min(tak, y0 + CUBE); let from = -1;
            for (let k2 = 0; k2 <= cols; k2++) {
              const whole = k2 < cols && !cut.has(k2 + ',' + r);
              if (whole && from < 0) from = k2; else if (!whole && from >= 0) { const A = back(from * CUBE, y0), C = back(Math.min(L, k2 * CUBE), y0), D = back(Math.min(L, k2 * CUBE), y1), E = back(from * CUBE, y1); flip ? quad(B, A, C, D, E, INNER, NIL) : quad(B, C, A, E, D, INNER, NIL); from = -1; }
            }
          }
        }
        if (Math.max(tp, tq) > top + .05) B.tri(at(u * L, top), at(v * L, top), at((tp > tq ? u : v) * L, Math.max(tp, tq)), wall, NIL, NIL, NIL, NONE);
      }
      if (full && b.s === 'apt' && t[0] !== 9 && door >= 0) for (let e = door % 6; e < n; e += 6) { // skärmtak över portarna
        if (torn((e + .5) / n * L, b.z + 2.8, 2)) continue;
        const u = (e + .5) / n * L, dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L, A = (s, d, y) => [a[0] + dx * (u + s) + dy * d, b.z + y, -(a[1] + dy * (u + s) - dx * d)];
        slab(B, [A(-1, 1.1, 0), A(1, 1.1, 0), A(1, 0, 0), A(-1, 0, 0)], 2.75, .12, DARK);
      }
      if (full && b.s === 'apt' && t[0] !== 9) for (let e = 1; e < n - 1; e++) if ((e + seed) % 4 === 1) { // balkonger
        const dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L, w = L / n, x0 = a[0] + dx * w * (e + .04), y0 = a[1] + dy * w * (e + .04), W = w * .92, D = 1.25;
        for (let f = 1; f < floors; f++) {
          if (torn((e + .5) * w, b.z + .25 + f * fh + .5, w)) continue;
          const y = b.z + .25 + f * fh, A = (u, d, h) => [x0 + dx * u + dy * d, y + h, -(y0 + dy * u - dx * d)], r = (seed * 31 + e * 17 + f * 7) % 23;
          const box = (u0, u1, d0, d1, h0, h1, col) => cuboid(F(x0, y0), [A(u0, d1, 0), A(u1, d1, 0), A(u1, d0, 0), A(u0, d0, 0)], h0, h1, col);
          const Q = (p, q, col, lo, hi) => { const a = A(...p, lo), b2 = A(...q, lo), c2 = A(...q, hi), d2 = A(...p, hi); quad(B, a, b2, c2, d2, col); quad(B, b2, a, d2, c2, col); };
          cuboid(B, [A(0, D, 0), A(W, D, 0), A(W, 0, 0), A(0, 0, 0)], -.16, -.02, SLAB); box(-.02, W + .02, D - .02, D + .03, -.05, .02, DRIP); // platta med droppkant
          Q([.05, D - .04], [W - .05, D - .04], rail, .14, .9); Q([.03, .02], [.03, D - .05], rail, .14, .9); Q([W - .03, D - .05], [W - .03, .02], rail, .14, .9); // skärmar
          box(0, W, D - .07, D, 1.02, 1.08, STEEL); box(0, .06, 0, D, 1.02, 1.08, STEEL); box(W - .06, W, 0, D, 1.02, 1.08, STEEL); // ledstång
          for (const u of [0, W / 2 - .02, W - .045]) box(u, u + .045, D - .05, D - .005, -.02, 1.02, STEEL); // stolpar
          if (r < 7) { const u = .2 + (r % 3) * .5; box(u, u + .7, D, D + .14, .9, 1.04, PLANTER); for (let k = 0; k < 2; k++) box(u + .08 + k * .3, u + .32 + k * .3, D + .01, D + .13, 1.04, 1.15 + (k + r) % 3 * .05, BLOOM[(r + k) % 3]); } // blomlåda
          else if (r < 11) { box(W * .2, W * .2 + .45, .25, .7, .38, .44, PLANTER); box(W * .2, W * .2 + .45, .25, .29, .44, .9, PLANTER); box(W * .2 + .2, W * .2 + .25, .45, .5, -.02, .38, STEEL); } // stol
          else if (r === 11) { box(W - .25, W - .15, D - .3, D - .25, .9, 1.5, STEEL); box(W - .5, W - .02, D - .25, D - .2, 1.25, 1.65, DISH); } // parabol
        }
      }
      if (full && b.s === 'apt' && t[0] !== 9 && door >= 0) for (let e = door % 6; e < n; e += 6) { // trappsten och portlampa
        const u = (e + .5) / n * L, dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L, A = (s, d) => [a[0] + dx * (u + s) + dy * d, b.z, -(a[1] + dy * (u + s) - dx * d)];
        cuboid(B, [A(-.85, .7), A(.85, .7), A(.85, 0), A(-.85, 0)], -.3, .14, SLAB); cuboid(B, [A(.62, .14), A(.8, .14), A(.8, 0), A(.62, 0)], 2.05, 2.3, DISH);
      }
    }));
    if (holes?.size) { // bakom hålen: bjälklag i varje våning och en mörk innervägg
      const core = grow(rings[0], -Math.min(1.5, Math.sqrt(Math.abs(rings[0].reduce((s, p, i) => { const q = rings[0][(i + 1) % rings[0].length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0))) * .2));
      const low = foot <= b.z + .5 ? Math.min(eave, b.z + .03 + Math.max(fh, 2.6)) : b.z - .2; // bottenvåningen går att gå in i
      core.forEach((p, i) => { const q = core[(i + 1) % core.length]; quad(B, [p[0], low, -p[1]], [q[0], low, -q[1]], [q[0], eave, -q[1]], [p[0], eave, -p[1]], INNER, NIL); });
      const tris = THREE.ShapeUtils.triangulateShape(rings[0].map(p => new THREE.Vector2(...p)), []), inset = grow(rings[0], -.05);
      for (let f = 0; f < floors; f++) for (const h of [0, -.22]) for (const tri of tris) {
        const [A, C, D] = tri.map(j => [inset[j][0], b.z + .25 + f * fh + h, -inset[j][1]]), up = (C[0] - A[0]) * (D[2] - A[2]) - (C[2] - A[2]) * (D[0] - A[0]) < 0;
        up === (h === 0) ? B.tri(A, C, D, FLOORS, NIL, NIL, NIL, NONE) : B.tri(A, D, C, FLOORS, NIL, NIL, NIL, NONE);
      }
      for (let f = 0; f < floors; f++) { // bjälklagens kanter, och lite bohag längs väggarna
        const y = b.z + .25 + f * fh; if (y < foot - .1) continue;
        inset.forEach((p, i) => {
          const q = inset[(i + 1) % inset.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .3) return;
          quad(B, [p[0], y - .22, -p[1]], [q[0], y - .22, -q[1]], [q[0], y, -q[1]], [p[0], y, -p[1]], FLOORS, NIL);
          const dx = (q[0] - p[0]) / L, dy = (q[1] - p[1]) / L;
          for (let e = 1.2, k = 0; e < L - 1.5; e += 2.6, k++) {
            const r = (seed + f * 7 + i * 3 + k * 11) % 9; if (r > 6) continue;
            if (!f && [...holes.get(i) || []].some(c => { const [cx, cy] = c.split(','); return cy < 6 && cx * CUBE > e - 1 && cx * CUBE < e + 3; })) continue; // inga möbler i öppningen
            const [w, h, d] = [[1.6, .5, .8], [.7, 1.6, .45], [1.1, .75, .7], [.5, .9, .5], [2, .45, 1], [.9, 1.1, .4], [.4, 1.4, .4]][r];
            const P = (u, v) => [p[0] + dx * (e + u) - dy * v, y, -(p[1] + dy * (e + u) + dx * v)];
            cuboid(B, [P(0, .5 + d), P(w, .5 + d), P(w, .5), P(0, .5)], 0, h, STUFF[r]);
          }
        });
      }
    }
    const flat = (pts, holes, yf, col, up, info) => {
      const all = [...pts, ...holes.flat()].map(p => new THREE.Vector2(...p));
      const nOuter = pts.length;
      for (const f of THREE.ShapeUtils.triangulateShape(all.slice(0, nOuter), holes.map(h => h.map(p => new THREE.Vector2(...p))))) {
        const [A, C, D] = f.map(j => [all[j].x, yf(all[j].x, all[j].y), -all[j].y]);
        const cw = (C[0] - A[0]) * (D[2] - A[2]) - (C[2] - A[2]) * (D[0] - A[0]) > 0;
        cw === up ? B.tri(A, D, C, col, Z4, Z4, Z4, info) : B.tri(A, C, D, col, Z4, Z4, Z4, info);
      }
    };
    if (t[0] === 0) flat(rings[0], rings.slice(1), () => eave, roofCol, true, COVER);
    else if (t[0] === 3) slopes(B, rings, t, eave, roofCol, COVER, flat);
    else if (t[0] === 1 && !t[7]) for (const s of [1, -1]) {
      const h = half(rings[0], t, s);
      if (h.length > 2) flat(h, [], (x, y) => eave + rise(t, x, y), roofCol, true, COVER);
    } else if (t[0] === 1 || t[0] === 2) {
      // rektangulärt tak med överhäng
      const o = 0.4, c = Math.cos(t[3]), s = Math.sin(t[3]), hw = t[4] + o, hl = t[5] + o, lo = eave - t[6] * o / t[4] + 0.05, hi = eave + t[6] + 0.05;
      const P = (u, v, y) => [t[1] + u * c - v * s, y, -(t[2] + u * s + v * c)], r = t[0] === 2 ? Math.max(0, hl - hw) : hl;
      const w = p => [0, 0, 0, (p[1] - eave) * 1.6];
      const T = (a, b2, c2, col = roofCol, inf = COVER) => B.tri(a, b2, c2, col, w(a), w(b2), w(c2), inf);
      const A = P(-hl, -hw, lo), C = P(hl, -hw, lo), D = P(hl, hw, lo), E = P(-hl, hw, lo), F = P(-r, 0, hi), G = P(r, 0, hi);
      T(A, C, G); T(A, G, F); T(D, E, F); T(D, F, G);
      T(C, A, F, wall, NONE); T(C, F, G, wall, NONE); T(E, D, G, wall, NONE); T(E, G, F, wall, NONE);
      if (t[0] === 2) { T(C, D, G); T(E, A, F); }
    }
    if (full && ((t[0] === 0 && ['apt', 'public'].includes(b.s)) || t[0] === 3)) eaves(B, rings[0], eave, t[0] === 3 ? t[1] : 0, roofCol, COVER, brick ? DARK : new THREE.Color('#c9c5ba'));
    if (full && COVER[0] !== -2 && (t[0] === 1 || t[0] === 2) && (b.s === 'house' || b.s === 'apt')) { // skorsten
      const u = t[5] * (((seed % 7) / 7 - .5) * .9), cx = t[1] + Math.cos(t[3]) * u, cy = t[2] + Math.sin(t[3]) * u, top = eave + t[6] + .8, S = .35, q = [[-S, -S], [S, -S], [S, S], [-S, S]].map(p => [cx + p[0], -(cy + p[1])]);
      const col = new THREE.Color('#8a5a4a');
      for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4], lo = eave + t[6] * .4; B.tri([p[0], lo, p[1]], [r[0], lo, r[1]], [r[0], top, r[1]], col, Z4, Z4, Z4, NONE); B.tri([p[0], lo, p[1]], [r[0], top, r[1]], [p[0], top, p[1]], col, Z4, Z4, Z4, NONE); }
      const lid = new THREE.Color('#2b2b2b'); B.tri([q[0][0], top, q[0][1]], [q[1][0], top, q[1][1]], [q[2][0], top, q[2][1]], lid, Z4, Z4, Z4, NONE); B.tri([q[0][0], top, q[0][1]], [q[2][0], top, q[2][1]], [q[3][0], top, q[3][1]], lid, Z4, Z4, Z4, NONE);
    }
    if (full && t[0] === 0 && ['apt', 'public', 'industry'].includes(b.s) && rings.length === 1) { // hisstoppar, ventilation och luckor på platta tak
      const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      for (let k = 0, made = 0; k < 24 && made < Math.min(5, 1 + (w * h) / 220); k++) {
        const u = x0 + w * (((seed + k * 37) % 89) / 89), v = y0 + h * (((seed + k * 53) % 97) / 97), kind = (seed + k) % 3, S = kind === 0 ? 1.1 : .45;
        if (![[-S - .8, -S - .8], [S + .8, -S - .8], [S + .8, S + .8], [-S - .8, S + .8]].every(([p, q]) => within(rings[0], [u + p, v + q]))) continue; made++;
        const at = (p, q) => [u + p, eave, -(v + q)], q = [at(-S, -S), at(S, -S), at(S, S), at(-S, S)];
        cuboid(B, q, 0, kind === 0 ? 1.3 : kind === 1 ? .8 : .28, kind === 2 ? HATCH : VENT);
        if (kind === 1) cuboid(B, [at(-.6, -.6), at(.6, -.6), at(.6, .6), at(-.6, .6)], .8, .9, HATCH);
      }
    }
    if (b.m) flat(rings[0], rings.slice(1), () => foot, new THREE.Color('#8b8680'), false, NONE);
    if (open) for (const p of rings[0].slice(0, 8)) for (const [dx, dz] of [[.08, 0], [0, .08]])
      for (const s of [1, -1]) {
        const X = [p[0] - dx * s, b.b, -p[1] - dz * s], Y = [p[0] + dx * s, b.b, -p[1] + dz * s];
        B.tri(X, Y, [Y[0], foot, Y[2]], wall, Z4, Z4, Z4, NONE); B.tri(X, [Y[0], foot, Y[2]], [X[0], foot, X[2]], wall, Z4, Z4, Z4, NONE);
      }
  }
  const dist = (T, x, z) => Math.hypot(Math.max(T.x0 - x, 0, x - T.x1), Math.max(T.z0 - z, 0, z - T.z1));
  const drop = (T, k) => { if (k === 1 && T.bits) { for (const f of T.bits) { group.remove(f); f.geometry.dispose(); } T.bits = null; } const m = T.mesh[k]; if (!m) return; group.remove(m); m.geometry.dispose(); T.mesh[k] = null; };
  const gone = new Set(), release = m => { for (const [k, a] of Object.entries(m.geometry.attributes)) if (k !== 'position') a.onUpload(function () { this.array = null; }); }; // släpps ur datorns minne
  function finish(j) {
    const m = j.B.mesh(mat); m.geometry.computeBoundingSphere(); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.renderOrder = 0;
    release(m); drop(j.T, j.full);
    m.ranges = j.ranges; j.T.mesh[j.full] = m; group.add(m);
    if (!j.full) return; // finliret i små stycken, som bara visas nära
    j.T.bits = [...j.bits].map(([k, B]) => { const ranges = j.fine.get(B), f = B.mesh(mat), [a, c] = k.split(',').map(Number); f.geometry.computeBoundingSphere(); f.updateMatrixWorld(); f.matrixAutoUpdate = false; f.castShadow = false; f.visible = false; f.at = [(a + .5) * BIT, -(c + .5) * BIT]; release(f); f.ranges = ranges || new Map(); group.add(f); return f; });
  }
  let job = null, last = null;
  /** Kallas varje bildruta. budget: högsta tid i millisekunder; near: avstånd för full detalj, far: längre bort byggs inget. */
  function update(x, z, near = 320, far = 1500, budget = 2.5) {
    if (!last || Math.hypot(x - last[0], z - last[1]) > 12 || last[2] !== near) {
      last = [x, z, near]; queue.length = 0;
      for (const T of tiles.values()) {
        const d = dist(T, x, z), want = d < near ? 1 : d < far ? 0 : -1;
        if (T.stale && want >= 0) { T.stale = false; queue.push({ T, full: want, d, again: true }); } else
        if (want === -1) { if (d > far + 150) { drop(T, 0); drop(T, 1); } } else if (want === 0 && T.mesh[1] && d < near + 90) { /* kvar en bit till */ } else if (!T.mesh[want]) queue.push({ T, full: want, d });
        else drop(T, 1 - want);
      }
      queue.sort((a, b) => b.d - a.d);
    }
    for (const T of tiles.values()) for (const f of T.bits || []) f.visible = Math.hypot(f.at[0] - x, f.at[1] - z) < NEAR_BITS;
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      if (!job) { const q = queue.pop(); if (!q) return true; if (q.T.mesh[q.full] && !q.again) continue; const bits = new Map(); job = { ...q, B: new Batch(), i: 0, ranges: new Map(), fine: new Map(), bits, F: (x, y) => { const k = Math.floor(x / BIT) + ',' + Math.floor(y / BIT); let b = bits.get(k); if (!b) bits.set(k, b = new Batch()); return b; } }; }
      if (job.i < job.T.list.length) {
        const b = job.T.list[job.i++]; if (gone.has(b)) continue;
        const at = job.B.p.length / 3, was = new Map([...job.bits.values()].map(B => [B, B.p.length / 3]));
        house(job.B, b, !!job.full, job.F); job.ranges.set(b, [at, job.B.p.length / 3 - at]);
        for (const B of job.bits.values()) { const s = was.get(B) || 0, n = B.p.length / 3 - s; if (!n) continue; if (!job.fine.has(B)) job.fine.set(B, new Map()); job.fine.get(B).set(b, [s, n]); }
      }
      else { finish(job); drop(job.T, 1 - job.full); job = null; }
    }
    return !job && !queue.length;
  }
  const stats = () => { let n = [0, 0]; for (const T of tiles.values()) for (const k of [0, 1]) if (T.mesh[k]) n[k]++; return { rutor: tiles.size, förenklade: n[0], fulla: n[1], kö: queue.length }; };
  // ---- förstörelse: ett skadat hus lyfts ur rutans nät och byggs för sig
  const tileOf = new Map(); for (const T of tiles.values()) for (const b of T.list) tileOf.set(b, T);
  const meshes = T => [...T.mesh, ...(T.bits || [])].filter(Boolean);
  function patch(m, b, values) { // values null: göm (och kom ihåg), annars: lägg tillbaka
    const r = m.ranges.get(b), a = m.geometry.attributes.position; if (!r || !a.array) return null;
    const [s, n] = r, was = values ? null : a.array.slice(s * 3, (s + n) * 3);
    values ? a.array.set(values, s * 3) : a.array.fill(0, s * 3, (s + n) * 3); a.addUpdateRange(s * 3, n * 3); a.needsUpdate = true; return was;
  }
  const hidden = new Map();
  function hide(b) { if (gone.has(b)) return; gone.add(b); const T = tileOf.get(b); hidden.set(b, meshes(T).map(m => [m, patch(m, b, null)])); }
  function show(b) { if (!gone.delete(b)) return; const T = tileOf.get(b); for (const [m, was] of hidden.get(b) || []) if (was && meshes(T).includes(m)) patch(m, b, was); hidden.delete(b); if (!meshes(T).some(m => !m.ranges.has(b))) return false; T.stale = true; last = null; return true; }
  /** Ett eget nät för ett skadat hus. */
  function own(b, holes) { const B = new Batch(); house(B, b, true, () => B, holes); const m = B.mesh(mat); m.geometry.computeBoundingSphere(); group.add(m); return m; }
  const scrap = m => { if (!m) return; group.remove(m); m.geometry.dispose(); };
  return { group, solids, update, stats, hide, show, own, scrap };
}

export const roofHeight = (s, x, y) => s.eave + rise(s.t, x, y);
