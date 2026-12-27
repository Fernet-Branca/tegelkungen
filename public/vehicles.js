// Bilar och bussar: formade karosser med glas, lyktor och hjul som snurrar.
import * as THREE from 'three';
import { atmos } from './shaders.js';
import { eye, seen, flush, shadowOnly } from './cull.js';

const PAINT = 0, GLASS = 1, BLACK = 2, HEAD = 3, TAIL = 4, TYRE = 5, RIM = 6, WHITE = 7, COP = 8, BLUE = 9;
const LOOK = { [GLASS]: '#0c1114', [BLACK]: '#17181a', [HEAD]: '#dfe6ea', [TAIL]: '#7a0f0c', [TYRE]: '#141414', [RIM]: '#8f9498', [WHITE]: '#e9e9e6', [COP]: '#eceeed', [BLUE]: '#0f3f9e' };

/** Trianglar med ytslag. Mjuka normaler där vinkeln är liten. */
export class Shape {
  constructor(low) { this.p = []; this.a = []; this.w = []; this.low = low; }
  tri(a, b, c, k, wheel = [0, 0]) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.a.push(k); this.w.push(...wheel); } }
  quad(a, b, c, d, k, w) { this.tri(a, b, c, k, w); this.tri(a, c, d, k, w); }
  box(x0, x1, y0, y1, z0, z1, k) {
    const v = (i, j, l) => [i ? x1 : x0, j ? y1 : y0, l ? z1 : z0], q = (a, b, c, d) => this.quad(v(...a), v(...b), v(...c), v(...d), k);
    q([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]); q([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]); q([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]);
    q([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]); q([0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]); q([0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]);
  }
  wheel(x, y, z, r, side) {
    if (this.low) { for (let i = 0; i < 7; i++) { const P = j => [x + Math.cos(j * .8976) * r, y + Math.sin(j * .8976) * r, z]; side > 0 ? this.tri([x, y, z], P(i), P(i + 1), TYRE) : this.tri([x, y, z], P(i + 1), P(i), TYRE); } return; }
    const n = 16, at = (i, q, d) => [x + Math.cos(i / n * 6.2832) * q, y + Math.sin(i / n * 6.2832) * q, z + d * side], T = (a, b, c, k) => (side > 0 ? this.tri(a, b, c, k, [x, y]) : this.tri(a, c, b, k, [x, y]));
    for (let i = 0; i < n; i++) {
      T(at(i, r, -.2), at(i + 1, r, -.2), at(i + 1, r, 0), TYRE); T(at(i, r, -.2), at(i + 1, r, 0), at(i, r, 0), TYRE);
      T(at(i, r * .68, .012), at(i, r, 0), at(i + 1, r, 0), TYRE); T(at(i, r * .68, .012), at(i + 1, r, 0), at(i + 1, r * .68, .012), TYRE);
      T(at(0, 0, -.02), at(i, r * .68, .012), at(i + 1, r * .68, .012), i % 3 === 2 ? BLACK : RIM);
    }
  }
  geometry(crease = .72) {
    const n = this.p.length / 9, F = [], at = new Map(), N = new Float32Array(this.p.length), C = new Float32Array(this.p.length), key = i => `${this.p[i * 3].toFixed(3)},${this.p[i * 3 + 1].toFixed(3)},${this.p[i * 3 + 2].toFixed(3)}`;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      a.fromArray(this.p, i * 9); b.fromArray(this.p, i * 9 + 3).sub(a); c.fromArray(this.p, i * 9 + 6).sub(a);
      F.push(b.cross(c).clone());
      for (let j = 0; j < 3; j++) { const k = key(i * 3 + j); at.has(k) ? at.get(k).push(i) : at.set(k, [i]); }
    }
    const U = F.map(f => f.clone().normalize()), col = new THREE.Color();
    for (let v = 0; v < n * 3; v++) {
      const f = v / 3 | 0; a.set(0, 0, 0);
      for (const o of at.get(key(v))) if (U[o].dot(U[f]) > crease) a.add(F[o]);
      a.normalize().toArray(N, v * 3); col.set(LOOK[this.a[v]] || '#fff').toArray(C, v * 3);
    }
    const g = new THREE.BufferGeometry();
    for (const [k, d, s] of [['position', this.p, 3], ['normal', N, 3], ['color', C, 3], ['aK', this.a, 1], ['aW', this.w, 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(d), s));
    return g;
  }
}

/** Kaross av tvärsnitt längs bilen: [x, halv bredd, midjehöjd, takhöjd, halv takbredd, stolpe]. */
function car(S, wheels, r, low, cop) {
  const PAINT = cop ? COP : 0;
  if (low) S = S.filter((q, i) => !q[5] || i === S.length - 1);
  const s = new Shape(low), n = S.length, bot = .2, J = low ? 3 : 6;
  const ring = ([x, w, belt, roof, rw]) => low ? [[x, bot, w], [x, belt, w * .98], [x, roof, rw], [x, roof + .03, 0]] : [[x, bot, w * .9], [x, bot + .16, w], [x, (belt + bot) * .55, w * 1.015], [x, belt, w * .965], [x, roof, rw], [x, roof + .025, rw * .55], [x, roof + .035, 0]];
  const R = S.map(ring), m = p => [p[0], p[1], -p[2]];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < J; j++) {
    const A = R[i][j], B = R[i][j + 1], C = R[i + 1][j + 1], D = R[i + 1][j]; // framifrån och bakåt
    const cab = S[i][3] - S[i][2] > .12 || S[i + 1][3] - S[i + 1][2] > .12, screen = Math.abs(S[i][3] - S[i + 1][3]) > .22;
    const k = low ? (j === 1 && cab || j > 1 && screen ? GLASS : PAINT) : j === 0 ? BLACK : j === 3 && cab ? (S[i][5] ? PAINT : GLASS) : j > 3 && screen ? GLASS : PAINT;
    s.quad(A, B, C, D, k); s.quad(m(D), m(C), m(B), m(A), k);
  }
  for (const [e, f] of [[0, 1], [n - 1, -1]]) for (let j = 0; j < J; j++) { // front och bak
    const A = R[e][j], B = R[e][j + 1], k = j < 1 && !low ? BLACK : PAINT, c0 = [A[0], A[1], 0], c1 = [B[0], B[1], 0];
    if (f > 0) { s.quad(c0, c1, B, A, k); s.quad(m(A), m(B), c1, c0, k); } else { s.quad(A, B, c1, c0, k); s.quad(c0, c1, m(B), m(A), k); }
  }
  const [fx, fw, fb] = S[0], [bx, bw, bb] = S[n - 1];
  for (const q of [-1, 1]) {
    const L = (x, w, y0, y1, k, d) => s.box(Math.min(x, x + d), Math.max(x, x + d), y0, y1, Math.min(q * w * .56, q * w * .98), Math.max(q * w * .56, q * w * .98), k);
    L(fx - .1, fw, fb - .17, fb - .03, HEAD, .125); L(bx + .08, bw, bb - .24, bb - .04, TAIL, -.105);
    if (!low) s.box(S[3][0] - .28, S[3][0] - .12, S[3][2] + .02, S[3][2] + .16, Math.min(q * S[3][1], q * (S[3][1] + .19)), Math.max(q * S[3][1], q * (S[3][1] + .19)), PAINT); // backspegel
    for (const x of wheels) {
      const w = .91 * 1.015, c = low ? 0 : 14; // hjulhus
      for (let i = 0; i < c; i++) { const a = i / c * 3.4 - .13, b = (i + 1) / c * 3.4 - .13, P = t => [x + Math.cos(t) * r * 1.2, r + Math.sin(t) * r * 1.2, q * (w + .004)], O = [x, r, q * (w + .004)]; q > 0 ? s.tri(O, P(a), P(b), BLACK) : s.tri(O, P(b), P(a), BLACK); }
      s.wheel(x, r, q * (w + .012), r, q);
    }
  }
  if (!low) s.box(fx - .02, fx + .012, .3, .44, -fw * .55, fw * .55, BLACK); // grill
  s.box(fx, fx + .02, .47, .57, -.26, .26, WHITE); s.box(bx - .02, bx, .62, .73, -.26, .26, WHITE);
  if (cop) { const y = 1.48; s.box(-.5, -.25, y, y + .12, -.52, .52, BLUE); }
  return s.geometry();
}

/** Mjuk kurva genom punkter [x, y] sorterade på x. */
function curve(P) {
  const m = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; if (i && i < P.length - 1) { const s = (p[1] - a[1]) / (p[0] - a[0]), t = (b[1] - p[1]) / (b[0] - p[0]); if (s * t <= 0) return 0; const k = (b[1] - a[1]) / (b[0] - a[0]); return Math.sign(k) * Math.min(Math.abs(k), 3 * Math.abs(s), 3 * Math.abs(t)); } return (b[1] - a[1]) / (b[0] - a[0]); });
  return x => { if (x <= P[0][0]) return P[0][1]; let i = 0; while (i < P.length - 2 && P[i + 1][0] < x) i++; const [x0, y0] = P[i], [x1, y1] = P[i + 1], h = x1 - x0, t = Math.min(1, (x - x0) / h), a = t * t, b = a * t; return (2 * b - 3 * a + 1) * y0 + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * y1 + (b - a) * h * m[i + 1]; };
}
/** Detaljerad kaross: tätt mellan tvärsnitten, utskurna hjulhus, lister, springor, lyktor och riktiga fälgar.
 *  T: taklinje, B: midjelinje, P: stolpar, D: dörrspringor, rw: halva takets bredd. */
function auto(o, cop) {
  const s = new Shape(false), PNT = cop ? COP : 0, T = curve(o.T), B = curve(o.B), { f, b, W, rw, r, wheels } = o, RA = r * 1.17, sm = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  const X = new Set(); for (let x = b; x < f; x += .13) X.add(+x.toFixed(3)); for (const q of [f, f - .015, f - .05, f - .1, f - .17, f - .26, b, b + .015, b + .05, b + .1, b + .17, b + .26]) X.add(+q.toFixed(3)); for (const w of wheels) for (let i = 0; i <= 10; i++) X.add(+(w - Math.cos(i / 10 * Math.PI) * RA).toFixed(3)); for (const p of o.P) { X.add(p - .035); X.add(p + .035); }
  let xs = [...X].filter(x => x >= b && x <= f).sort((p, q) => p - q); xs = xs.filter((x, i) => !i || x - xs[i - 1] > .011);
  const width = x => W * (1 - .16 * (1 - sm(0, .42, f - x)) ** 2 - .13 * (1 - sm(0, .36, x - b)) ** 2) * (1 - .025 * sm(.5, 1.4, Math.abs(x) - .6)), low = x => .19 + .09 * (1 - sm(0, .3, f - x)) + .1 * (1 - sm(0, .35, x - b));
  const ring = x => {
    const w = width(x), be = B(x), t = Math.max(T(x), be + .012), h = t - be, k = sm(.02, .34, h), y0 = low(x), z8 = (.8 * w) * (1 - k) + (rw + .055) * k;
    const P = [[y0, w * .84], [y0 + .035, w * .955], [y0 + .15, w * .995], [(be + y0) * .5 + .03, w * 1.008], [be - .17, w * 1.004], [be - .09, w * .985], [be - .02, w * .952], [be + .008, w * .905], [be + .008 + (t - be - .008) * (.0 + .83 * k), z8], [be + (t - be) * (.6 + .36 * k), z8 - .045], [t + .012, z8 * .62], [t + .022, z8 * .3], [t + .026, 0]];
    for (const c of wheels) { const d = Math.abs(x - c); if (d < RA) { const y = r + Math.sqrt(RA * RA - d * d); for (let j = 0; j < 7; j++) if (P[j][0] < y) { P[j][0] = Math.min(y, be - .03) - (6 - j) * .0006; P[j][1] = Math.max(P[j][1], w * 1.012); } } }
    return P.map(([y, z]) => [x, y, z]);
  };
  const S = xs.map(ring), N = S.length, J = S[0].length - 1, m = p => [p[0], p[1], -p[2]], both = (a, c, d, e, k) => { s.quad(a, c, d, e, k); s.quad(m(e), m(d), m(c), m(a), k); };
  for (let i = N - 1; i > 0; i--) for (let j = 0; j < J; j++) {
    const x = (xs[i] + xs[i - 1]) / 2, h = T(x) - B(x), slope = Math.abs(T(xs[i]) - T(xs[i - 1])) / (xs[i] - xs[i - 1]), post = o.P.some(p => Math.abs(x - p) < .04); let k = PNT;
    if (j === 0) k = BLACK; if (j === 7 && h > .11) k = post || h < .16 ? BLACK : o.van && x < o.van ? PNT : GLASS; if (j >= 9 && slope > .28 && h > .05 && x < o.D[0] + .16 && !(o.van && x < 0)) k = GLASS;
    if (j >= 2 && j < 4 && Math.abs(S[i][j + 1][1] - S[i][j][1]) < .002) continue;
    if (x > f - .3 && j === 4) k = HEAD; if (x < b + .26 && (j === 4 || j === 5)) k = TAIL; if (o.trim && j === 1) k = BLACK;
    both(S[i][j], S[i][j + 1], S[i - 1][j + 1], S[i - 1][j], k);
  }
  for (const [e, d] of [[N - 1, 1], [0, -1]]) { // front och bak, med galler, lyktor och skylt
    const R = S[e], x = R[0][0], U = [0, .3, .62, .84, 1];
    for (let j = 0; j < 8; j++) for (let q = 0; q < 4; q++) { const at = (jj, u) => { const p = R[Math.min(jj, 7)], bulge = d * .05 * (1 - u * u) * Math.sin(Math.min(1, (p[1] - .15) / .7) * 3); return jj > 7 ? [x + d * .05 * (1 - u * u) * .2, R[12][1] - (R[12][1] - R[7][1]) * u * u, R[7][2] * u] : [x + bulge, p[1], p[2] * u]; }, a = at(j, U[q]), c = at(j, U[q + 1]), D = at(j + 1, U[q + 1]), E = at(j + 1, U[q]); let k = PNT; if (j < 1) k = BLACK; if (d > 0) { if (q > 1 && j === 4) k = HEAD; else if (q < 2 && j === 4) k = BLACK; else if (j === 2 && q < 3) k = BLACK; } else { if (q > 1 && (j === 4 || j === 5)) k = TAIL; if (j === 1) k = BLACK; } d > 0 ? both(a, E, D, c, k) : both(a, c, D, E, k); }
    const y = d > 0 ? .46 : B(b) - .22, xx = x + d * .052; d > 0 ? s.box(x - .02, xx + .012, y - .055, y + .055, -.26, .26, WHITE) : s.box(xx - .012, x + .02, y - .055, y + .055, -.26, .26, WHITE);
    if (d > 0 && !o.van) for (const g of [-.012, .012]) s.box(x + .03, xx + .012, B(f) - .13 + g * 3 - .006, B(f) - .13 + g * 3 + .006, -.42, .42, RIM); // galler
  }
  for (const x of o.D) for (let j = 1; j < 7; j++) { const A = ring(x - .007), C = ring(x + .007), n = .004, L = p => [p[0], p[1] + (j > 5 ? .002 : 0), p[2] + n]; both(L(C[j]), L(C[j + 1]), L(A[j + 1]), L(A[j]), BLACK); } // dörrspringor
  for (let i = N - 1; i > 0; i--) { const x = xs[i], y = xs[i - 1]; if (T(x) - B(x) > .12 && T(y) - B(y) > .12) { const a = S[i][7], c = S[i - 1][7]; both([a[0], a[1] - .012, a[2] + .008], [a[0], a[1] + .01, a[2] + .002], [c[0], c[1] + .01, c[2] + .002], [c[0], c[1] - .012, c[2] + .008], RIM); } } // list under rutorna
  for (const x of o.H) { const w = width(x) * 1.006; for (const q of [-1, 1]) s.box(x - .1, x + .1, B(x) - .125, B(x) - .095, Math.min(q * w * .985, q * (w + .022)), Math.max(q * w * .985, q * (w + .022)), o.van ? BLACK : PNT); }
  for (const q of [-1, 1]) { // speglar
    const x = o.M, w = width(x) * .92, y = B(x) + .1, n = 8, P = (a, c) => [x + Math.cos(a) * Math.cos(c) * .085 - .02 * Math.sin(c), y + Math.sin(c) * .07, q * (w + .13 + Math.sin(a) * Math.cos(c) * .11)]; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i / n * 6.2832, c = (i + 1) / n * 6.2832, d = (j / 4 - .5) * 3.1416, e = ((j + 1) / 4 - .5) * 3.1416, k = Math.cos((a + c) / 2) < -.5 && j > 0 && j < 3 ? GLASS : PNT; q > 0 ? s.quad(P(a, d), P(a, e), P(c, e), P(c, d), k) : s.quad(P(a, d), P(c, d), P(c, e), P(a, e), k); } s.box(x - .03, x + .03, y - .06, y - .02, Math.min(q * (w - .03), q * (w + .09)), Math.max(q * (w - .03), q * (w + .09)), BLACK);
    for (const c of wheels) { // hjulhusets insida och hjulet
      const n = 12, z0 = W * .99, z1 = W * .62; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, e = (i + 1) / n * Math.PI, V = (t, z) => [c + Math.cos(t) * RA, r + Math.sin(t) * RA, q * z]; q > 0 ? s.quad(V(a, z0), V(e, z0), V(e, z1), V(a, z1), BLACK) : s.quad(V(a, z0), V(a, z1), V(e, z1), V(e, z0), BLACK); const O = [c, r, q * z1]; q > 0 ? s.tri(O, V(a, z1), V(e, z1), BLACK) : s.tri(O, V(e, z1), V(a, z1), BLACK); }
      rim(s, c, r, q * (W * .975), r, q, o.spokes || 5);
    }
  }
  s.box(b + .3, f - .3, .17, .2, -W * .6, W * .6, BLACK);
  if (cop) { s.box(-.42, -.2, T(-.3) + .03, T(-.3) + .13, -.56, .56, BLUE); }
  return s.geometry(.78);
}
/** Däck med rundad sida, fälg med ekrar och bromsskiva. */
function rim(s, x, y, z, r, q, spokes) {
  const n = 22, w = [x, y], V = (i, R, d) => [x + Math.cos(i / n * 6.2832) * R, y + Math.sin(i / n * 6.2832) * R, z + d * q], Q = (a, b, c, d, k) => (q > 0 ? s.quad(a, b, c, d, k, w) : s.quad(d, c, b, a, k, w));
  const prof = [[r * .97, -.2, TYRE], [r, -.17, TYRE], [r, -.03, TYRE], [r * .965, 0, TYRE], [r * .74, .004, TYRE], [r * .72, -.002, RIM], [r * .66, -.012, RIM], [r * .64, -.07, RIM]];
  for (let i = 0; i < n; i++) { for (let j = 0; j + 1 < prof.length; j++) Q(V(i, prof[j][0], prof[j][1]), V(i + 1, prof[j][0], prof[j][1]), V(i + 1, prof[j + 1][0], prof[j + 1][1]), V(i, prof[j + 1][0], prof[j + 1][1]), prof[j + 1][2]); q > 0 ? s.tri([x, y, z - .07], V(i, r * .64, -.07), V(i + 1, r * .64, -.07), BLACK, w) : s.tri([x, y, z + .07], V(i + 1, r * .64, -.07), V(i, r * .64, -.07), BLACK, w); }
  for (let i = 0; i < spokes; i++) { const a = i / spokes * 6.2832, P = (R, t, d) => [x + Math.cos(a) * R - Math.sin(a) * t, y + Math.sin(a) * R + Math.cos(a) * t, z + d * q], h = r * .115, g = r * .085; Q(P(0, -h, -.012), P(r * .67, -g, -.014), P(r * .67, g, -.014), P(0, h, -.012), RIM); Q(P(0, h, -.012), P(r * .67, g, -.014), P(r * .67, g, -.06), P(0, h, -.06), RIM); Q(P(0, -h, -.06), P(r * .67, -g, -.06), P(r * .67, -g, -.014), P(0, -h, -.012), RIM); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, c = (i + 1) / 10 * 6.2832, P = (t, R) => [x + Math.cos(t) * R, y + Math.sin(t) * R, z - .004 * q]; q > 0 ? s.tri([x, y, z], P(a, r * .13), P(c, r * .13), BLACK, w) : s.tri([x, y, z], P(c, r * .13), P(a, r * .13), BLACK, w); }
}
// mått för varje modell
const NEAR = {
  kombi: { f: 2.33, b: -2.36, W: .915, rw: .575, r: .335, wheels: [1.42, -1.36], T: [[-2.36, .92], [-2.28, .98], [-1.95, 1.33], [-1.7, 1.415], [-1, 1.46], [-.2, 1.465], [.1, 1.43], [.95, 1.0], [1.3, .955], [2.05, .87], [2.33, .755]], B: [[-2.36, .9], [-1.8, .95], [-.5, .925], [.9, .9], [1.5, .87], [2.1, .82], [2.33, .735]], P: [.0, -.98, -1.72], D: [.98, -.02, -.98], H: [.16, -.82], M: .72 },
  halvkombi: { f: 2.08, b: -2.1, W: .9, rw: .57, r: .325, wheels: [1.28, -1.26], T: [[-2.1, .9], [-2.02, .97], [-1.72, 1.3], [-1.45, 1.4], [-.8, 1.475], [-.1, 1.485], [.15, 1.45], [.95, 1.03], [1.25, .985], [1.82, .9], [2.08, .775]], B: [[-2.1, .89], [-1.5, .98], [-.5, .945], [.8, .92], [1.4, .89], [1.9, .84], [2.08, .755]], P: [-.03, -.95], D: [.9, -.05, -.92], H: [.12, -.76], M: .7, spokes: 7 },
  suv: { f: 2.28, b: -2.32, W: .94, rw: .615, r: .375, wheels: [1.42, -1.34], T: [[-2.32, 1.05], [-2.24, 1.12], [-1.98, 1.5], [-1.75, 1.6], [-1, 1.665], [0, 1.675], [.3, 1.64], [1.02, 1.17], [1.35, 1.125], [2.0, 1.04], [2.28, .92]], B: [[-2.32, 1.03], [-1.6, 1.09], [-.4, 1.065], [.9, 1.05], [1.5, 1.02], [2.05, .97], [2.28, .9]], P: [.15, -.86, -1.66], D: [1.0, .1, -.88], H: [.28, -.7], M: .82, trim: true },
  skåpbil: { f: 2.55, b: -2.56, W: .98, rw: .84, r: .345, wheels: [1.7, -1.5], T: [[-2.56, 1.86], [-2.5, 1.93], [-1.5, 1.975], [.4, 1.975], [.95, 1.9], [1.72, 1.26], [2.05, 1.18], [2.4, 1.02], [2.55, .88]], B: [[-2.56, 1.14], [0, 1.16], [1.6, 1.12], [2.1, 1.06], [2.45, .95], [2.55, .86]], P: [.62], D: [1.5, .58, -.62], H: [.74, -.5], M: 1.3, van: .6, trim: true },
  sport: { f: 2.22, b: -2.2, W: .95, rw: .525, r: .345, wheels: [1.36, -1.3], T: [[-2.2, .86], [-2.05, .93], [-1.6, .985], [-1.1, 1.12], [-.6, 1.215], [-.15, 1.232], [.1, 1.2], [.92, .85], [1.3, .81], [1.9, .68], [2.22, .53]], B: [[-2.2, .845], [-1.5, .89], [-.5, .83], [.8, .79], [1.4, .765], [1.95, .64], [2.22, .515]], P: [-.45], D: [.86, -.5], H: [-.3], M: .62, spokes: 10 },
};
NEAR.sedan = { f: 2.35, b: -2.38, W: .915, rw: .565, r: .335, wheels: [1.44, -1.38], T: [[-2.38, .9], [-2.25, 1.0], [-1.6, 1.03], [-1.1, 1.3], [-.75, 1.42], [-.15, 1.465], [.15, 1.43], [1.0, .99], [1.35, .945], [2.1, .86], [2.35, .75]], B: [[-2.38, .88], [-1.6, .97], [-.5, .93], [.9, .9], [1.5, .87], [2.1, .815], [2.35, .73]], P: [-.02, -.95], D: [.98, -.02, -1.0], H: [.16, -.82], M: .74 };
NEAR.muskel = { f: 2.45, b: -2.3, W: .97, rw: .55, r: .355, wheels: [1.5, -1.32], T: [[-2.3, .92], [-2.15, 1.0], [-1.6, 1.04], [-1.0, 1.25], [-.6, 1.31], [-.2, 1.325], [.05, 1.29], [.62, .97], [1.0, .95], [1.9, .92], [2.45, .8]], B: [[-2.3, .9], [-1.5, .98], [-.5, .92], [.6, .9], [1.5, .89], [2.1, .86], [2.45, .78]], P: [-.72], D: [.64, -.7], H: [-.48], M: .5, spokes: 5 };
NEAR.cab = { f: 2.15, b: -2.12, W: .92, rw: .55, r: .335, wheels: [1.32, -1.26], T: [[-2.12, .86], [-2.0, .95], [-1.5, .99], [-1.1, .93], [-.2, .84], [.45, .86], [.56, 1.24], [.68, 1.26], [1.05, .93], [1.45, .86], [2.15, .66]], B: [[-2.12, .84], [-1.5, .92], [-.5, .83], [.8, .84], [1.45, .83], [2.15, .64]], P: [], D: [.8, -.55], H: [-.3], M: .66, spokes: 9 };
NEAR.smabil = { f: 1.72, b: -1.75, W: .84, rw: .56, r: .3, wheels: [1.1, -1.12], T: [[-1.75, .95], [-1.66, 1.1], [-1.45, 1.42], [-1.15, 1.52], [-.4, 1.56], [.15, 1.52], [.9, 1.07], [1.2, 1.0], [1.52, .9], [1.72, .74]], B: [[-1.75, .92], [-1.1, 1.0], [0, .96], [.9, .95], [1.4, .88], [1.72, .72]], P: [-.1, -.98], D: [.82, -.1], H: [.1], M: .68 };
NEAR.limousin = { f: 3.4, b: -3.4, W: .93, rw: .575, r: .345, wheels: [2.45, -2.4], T: [[-3.4, .9], [-3.25, 1.02], [-2.6, 1.06], [-2.1, 1.34], [-1.75, 1.46], [1.0, 1.485], [1.3, 1.45], [2.05, 1.0], [2.4, .955], [3.15, .86], [3.4, .75]], B: [[-3.4, .88], [-2.5, .97], [0, .93], [1.9, .9], [2.5, .87], [3.15, .815], [3.4, .73]], P: [1.02, .1, -1.0, -1.9], D: [2.0, 1.0, -1.0, -1.95], H: [1.2, -.8], M: 1.78 };
NEAR.jeep = { f: 2.05, b: -2.1, W: .93, rw: .69, r: .41, wheels: [1.32, -1.3], T: [[-2.1, 1.7], [-2.04, 1.82], [-1.0, 1.86], [.35, 1.85], [.62, 1.76], [.92, 1.24], [1.3, 1.2], [1.92, 1.14], [2.05, .98]], B: [[-2.1, 1.14], [-.5, 1.16], [.9, 1.15], [1.5, 1.12], [2.05, .96]], P: [-.12, -1.1], D: [.86, -.12, -1.1], H: [.06, -.92], M: .72, trim: true };
NEAR.polis = NEAR.kombi;

function bus(low) {
  const s = new Shape(low), L = 6, W = 1.27, H = 3.0;
  s.box(-L, L, .32, .95, -W, W, PAINT); s.box(-L, L, 2.42, H, -W, W, PAINT); s.box(-L + .06, L - .04, .95, 2.42, -W + .03, W - .03, GLASS);
  s.box(-L + .5, L - .8, H, H + .22, -.9, .9, WHITE); s.box(-L + .1, L - .1, .2, .34, -W + .08, W - .08, BLACK);
  if (!low) for (let x = -L + .1; x < L; x += 1.45) for (const q of [-1, 1]) s.box(x - .05, x + .05, .95, 2.42, q * W - .02, q * W + .02, BLACK);
  for (const x of [3.9, -.6]) s.box(x - .62, x + .62, .4, 2.35, W - .02, W + .012, GLASS); // dörrar på höger sida
  s.box(L - .02, L + .02, 2.5, 2.85, -.95, .95, BLACK);
  for (const q of [-1, 1]) {
    s.box(L - .02, L + .025, .55, .78, Math.min(q * .75, q * 1.15), Math.max(q * .75, q * 1.15), HEAD); s.box(-L - .02, -L + .02, .6, 1.1, Math.min(q * .95, q * 1.15), Math.max(q * .95, q * 1.15), TAIL);
    for (const x of [3.05, -3.1]) s.wheel(x, .48, q * (W + .012), .48, q);
    s.box(L + .05, L + .2, 1.9, 2.4, Math.min(q * 1.3, q * 1.5), Math.max(q * 1.3, q * 1.5), BLACK);
  }
  return s.geometry(.9);
}

/** Lägger ihop två modeller. */
function join(a, b) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color', 'aK', 'aW']) { const A = a.attributes[k], B = b.attributes[k], d = new Float32Array(A.array.length + B.array.length); d.set(A.array); d.set(B.array, A.array.length); g.setAttribute(k, new THREE.BufferAttribute(d, A.itemSize)); }
  return g;
}
const extra = (low, fn) => { const s = new Shape(low); fn(s); return s.geometry(.9); };
const sign = low => extra(low, s => { s.box(-.55, -.25, 1.47, 1.66, -.28, .28, WHITE); s.box(-.56, -.24, 1.45, 1.48, -.34, .34, BLACK); });
const beacon = low => extra(low, s => { s.box(.45, .75, 1.95, 2.09, -.6, .6, BLUE); for (const q of [-1, 1]) { s.box(-1.0, -.5, 1.35, 1.5, q * .985 - .012, q * .985 + .012, TAIL); s.box(-.83, -.67, 1.18, 1.68, q * .985 - .014, q * .985 + .014, TAIL); } });

function truck(low) {
  const s = new Shape(low);
  s.box(2.0, 3.85, .55, 1.55, -1.18, 1.18, PAINT); s.box(2.0, 3.6, 1.55, 2.45, -1.16, 1.16, GLASS); s.box(2.0, 3.7, 2.45, 2.75, -1.18, 1.18, PAINT); // hytt
  s.box(1.98, 2.1, 1.55, 2.45, -1.18, 1.18, PAINT);
  s.box(-3.85, 1.8, 1.0, 3.25, -1.24, 1.24, WHITE); s.box(-3.8, 3.7, .55, 1.0, -.7, .7, BLACK); // skåpet och ramen
  for (const q of [-1, 1]) {
    s.box(3.83, 3.87, .75, .95, Math.min(q * .7, q * 1.05), Math.max(q * .7, q * 1.05), HEAD); s.box(-3.88, -3.84, .7, .95, Math.min(q * .85, q * 1.1), Math.max(q * .85, q * 1.1), TAIL);
    for (const x of [2.8, -1.8, -3.0]) s.wheel(x, .5, q * 1.2, .5, q);
  }
  return s.geometry(.9);
}
function fireTruck(low) {
  const s = new Shape(low);
  s.box(2.0, 3.85, .55, 1.55, -1.18, 1.18, PAINT); s.box(2.0, 3.6, 1.55, 2.45, -1.16, 1.16, GLASS); s.box(2.0, 3.7, 2.45, 2.8, -1.18, 1.18, PAINT); s.box(1.98, 2.1, 1.55, 2.45, -1.18, 1.18, PAINT); // hytt
  s.box(-3.85, 1.9, .85, 2.55, -1.22, 1.22, PAINT); s.box(-3.8, 3.7, .55, .9, -.7, .7, BLACK); // skåp och ram
  for (const q of [-1, 1]) {
    for (let x = -3.6; x < 1.3; x += 1.25) s.box(x, x + 1.1, 1.05, 2.3, q * 1.235 - .012, q * 1.235 + .012, WHITE); // jalusiluckor
    s.box(-3.7, 1.7, 2.86, 2.96, Math.min(q * .42, q * .52), Math.max(q * .42, q * .52), WHITE); // stege
    s.box(3.83, 3.87, .75, .95, Math.min(q * .7, q * 1.05), Math.max(q * .7, q * 1.05), HEAD); s.box(-3.88, -3.84, .9, 1.15, Math.min(q * .85, q * 1.1), Math.max(q * .85, q * 1.1), TAIL);
    s.box(3.3, 3.55, 2.8, 2.98, Math.min(q * .55, q * 1.0), Math.max(q * .55, q * 1.0), BLUE);
    for (const x of [2.8, -1.8, -3.0]) s.wheel(x, .5, q * 1.2, .5, q);
  }
  for (let x = -3.6; x < 1.7; x += .42) s.box(x, x + .07, 2.88, 2.94, -.46, .46, WHITE);
  for (const x of [-3.5, 1.4]) s.box(x, x + .12, 2.55, 2.9, -.5, .5, BLACK);
  return s.geometry(.9);
}
function twoWheeler(big) {
  return low => {
    const s = new Shape(low), b = big ? .72 : .62, r = big ? .32 : .26;
    for (const x of [b, -b]) for (const q of [-1, 1]) s.wheel(x, r, q * .07, r, q);
    s.box(-b + .05, b - .25, r + (big ? .1 : .02), big ? .78 : .5, -.16, .16, PAINT); // kropp
    s.box(-b - .12, -.05, big ? .72 : .66, big ? .82 : .76, -.14, .14, BLACK); // sadel
    s.box(b - .32, b - .1, .45, big ? .98 : .92, -.13, .13, PAINT); // framskärm och gaffel
    s.box(b - .26, b - .18, .95, 1.02, -.34, .34, BLACK); // styre
    s.box(b - .1, b - .05, .8, .92, -.09, .09, HEAD); s.box(-b - .16, -b - .12, .66, .74, -.08, .08, TAIL);
    return s.geometry(.9);
  };
}

const K = 1; // stolpe
export const MODELS = [
  { name: 'kombi', len: 4.7, make: low => car([[2.33, .72, .64, .64, .6], [2.18, .86, .74, .76, .72], [1.35, .91, .9, .94, .74], [.92, .91, .95, .99, .72], [.12, .91, .97, 1.42, .6], [.0, .91, .97, 1.45, .6, K], [-.1, .91, .97, 1.46, .6], [-.95, .91, .98, 1.46, .59, K], [-1.05, .91, .98, 1.455, .59], [-1.8, .9, 1, 1.42, .57], [-2.2, .88, 1, 1.04, .7], [-2.35, .8, .9, .92, .66]], [1.42, -1.36], .33, low) },
  { name: 'halvkombi', len: 4.2, make: low => car([[2.08, .72, .64, .64, .6], [1.95, .86, .76, .78, .7], [1.2, .9, .92, .97, .72], [.86, .9, .97, 1.01, .72], [.1, .9, .98, 1.46, .6], [.0, .9, .98, 1.48, .6, K], [-.1, .9, .98, 1.49, .6], [-.85, .9, 1, 1.47, .58, K], [-1.0, .9, 1, 1.46, .58], [-1.55, .89, 1.02, 1.38, .55], [-1.98, .86, 1, 1.03, .68], [-2.1, .8, .86, .88, .66]], [1.28, -1.26], .32, low) },
  { name: 'suv', len: 4.6, make: low => car([[2.28, .74, .8, .8, .62], [2.14, .88, .92, .95, .74], [1.35, .93, 1.07, 1.11, .76], [.98, .93, 1.1, 1.15, .75], [.3, .93, 1.12, 1.62, .64], [.18, .93, 1.12, 1.65, .64, K], [.06, .93, 1.12, 1.67, .64], [-.85, .93, 1.13, 1.67, .63, K], [-.98, .93, 1.13, 1.665, .63], [-1.85, .92, 1.15, 1.6, .6], [-2.18, .9, 1.13, 1.16, .74], [-2.32, .82, .95, .97, .7]], [1.42, -1.34], .37, low) },
  { name: 'skåpbil', len: 5.1, make: low => car([[2.55, .78, .86, .86, .66], [2.42, .92, 1.0, 1.03, .78], [2.0, .96, 1.12, 1.17, .8], [1.75, .96, 1.18, 1.22, .8], [1.0, .97, 1.22, 1.9, .8], [.8, .97, 1.22, 1.96, .82, K], [.7, .97, 1.22, 1.97, .82], [.1, .97, 1.22, 1.98, .82, K], [-.6, .97, 1.22, 1.98, .82, K], [-1.6, .97, 1.22, 1.98, .82, K], [-2.48, .97, 1.22, 1.96, .82, K], [-2.55, .94, 1.2, 1.9, .8, K]], [1.7, -1.5], .35, low) },
  { name: 'buss', len: 12, make: bus },
  { name: 'polis', len: 4.7, make: low => car([[2.33, .72, .64, .64, .6], [2.18, .86, .74, .76, .72], [1.35, .91, .9, .94, .74], [.92, .91, .95, .99, .72], [.12, .91, .97, 1.42, .6], [.0, .91, .97, 1.45, .6, K], [-.1, .91, .97, 1.46, .6], [-.95, .91, .98, 1.46, .59, K], [-1.05, .91, .98, 1.455, .59], [-1.8, .9, 1, 1.42, .57], [-2.2, .88, 1, 1.04, .7], [-2.35, .8, .9, .92, .66]], [1.42, -1.36], .33, low, true) },
  { name: 'sport', len: 4.4, make: low => car([[2.22, .7, .5, .5, .5], [2.08, .88, .6, .62, .66], [1.35, .94, .78, .82, .72], [.75, .94, .84, .88, .72], [-.05, .94, .87, 1.2, .56], [-.18, .94, .88, 1.225, .56, K], [-.28, .94, .88, 1.23, .56], [-.8, .95, .9, 1.215, .55], [-1.5, .95, .93, 1.0, .6], [-2.05, .92, .9, .92, .7], [-2.2, .82, .78, .8, .66]], [1.38, -1.3], .335, low) },
];
const base = n => MODELS.find(m => m.name === n);
const simple = (S, w, r) => low => car(S, w, r, low);
MODELS.push(
  { name: 'taxi', like: 'kombi', add: sign, len: 4.7, make: base('kombi').make },
  { name: 'pickup', len: 5.2, make: simple([[2.55, .76, .8, .8, .64], [2.4, .9, .95, .98, .76], [1.5, .95, 1.1, 1.13, .8], [1.15, .95, 1.14, 1.18, .8], [.6, .95, 1.15, 1.8, .7], [.5, .95, 1.15, 1.83, .7, K], [.4, .95, 1.15, 1.84, .7], [-.4, .95, 1.15, 1.8, .7, K], [-.55, .95, 1.12, 1.14, .9], [-2.45, .95, 1.1, 1.12, .9], [-2.55, .9, 1.0, 1.02, .85]], [1.65, -1.55], .4) },
  { name: 'lastbil', len: 7.8, make: truck },
  { name: 'minibuss', like: 'skåpbil', len: 5.1, make: base('skåpbil').make },
  { name: 'ambulans', like: 'skåpbil', add: beacon, len: 5.1, make: base('skåpbil').make },
  { name: 'mopedbil', len: 2.9, make: simple([[1.45, .55, .65, .65, .5], [1.3, .7, .8, .82, .6], [.8, .72, .95, .98, .6], [.55, .72, .98, 1.02, .6], [.05, .72, 1.0, 1.55, .55], [-.05, .72, 1.0, 1.58, .55, K], [-.15, .72, 1.0, 1.59, .55], [-1.0, .72, 1.0, 1.55, .55, K], [-1.3, .7, 1.0, 1.3, .6], [-1.45, .62, .9, .92, .55]], [.92, -.95], .27) },
  { name: 'moped', len: 1.9, make: twoWheeler(false) },
  { name: 'motorcykel', len: 2.1, make: twoWheeler(true) },
  { name: 'brandbil', len: 7.8, make: fireTruck },
  { name: 'sedan', len: 4.75, make: simple([[2.35, .72, .64, .64, .6], [2.18, .86, .74, .76, .72], [1.35, .91, .9, .94, .74], [1.0, .91, .95, .99, .72], [.15, .91, .97, 1.42, .6], [-.02, .91, .97, 1.46, .6, K], [-.2, .91, .97, 1.465, .6], [-.95, .91, .98, 1.42, .58, K], [-1.6, .9, 1.0, 1.04, .6], [-2.25, .88, .95, .98, .65], [-2.38, .8, .86, .88, .62]], [1.44, -1.38], .335) },
  { name: 'muskel', len: 4.75, make: simple([[2.45, .75, .78, .78, .66], [2.2, .95, .88, .9, .78], [1.0, .97, .9, .95, .78], [.62, .97, .91, .98, .74], [-.05, .96, .92, 1.3, .55], [-.6, .96, .93, 1.31, .55, K], [-1.0, .96, .96, 1.25, .56], [-1.6, .97, .99, 1.04, .7], [-2.15, .94, .95, 1.0, .72], [-2.3, .85, .86, .9, .68]], [1.5, -1.32], .355) },
  { name: 'cab', len: 4.3, make: simple([[2.15, .7, .64, .66, .6], [1.95, .86, .72, .74, .7], [1.05, .92, .85, .93, .74], [.68, .92, .84, 1.26, .55], [.56, .92, .84, 1.24, .55, K], [.45, .92, .84, .86, .7], [-1.1, .92, .9, .93, .72, K], [-1.5, .92, .93, .99, .75], [-2.0, .9, .9, .95, .7], [-2.12, .82, .82, .86, .65]], [1.32, -1.26], .335) },
  { name: 'småbil', len: 3.5, make: simple([[1.72, .66, .7, .72, .56], [1.52, .82, .86, .9, .66], [.9, .84, .95, 1.07, .66], [.15, .84, .96, 1.52, .56], [-.1, .84, .97, 1.56, .56, K], [-.4, .84, .98, 1.56, .56], [-1.15, .84, 1.0, 1.52, .55, K], [-1.45, .83, 1.0, 1.42, .55], [-1.66, .8, .98, 1.1, .7], [-1.75, .74, .9, .95, .65]], [1.1, -1.12], .3) },
  { name: 'limousin', len: 6.8, make: simple([[3.4, .72, .64, .64, .6], [3.15, .9, .8, .86, .74], [2.05, .93, .92, 1.0, .72], [1.3, .93, .93, 1.45, .58], [1.0, .93, .93, 1.485, .58, K], [.1, .93, .93, 1.485, .58, K], [-1.0, .93, .94, 1.475, .58, K], [-1.75, .93, .96, 1.46, .58, K], [-2.6, .92, .98, 1.06, .68], [-3.25, .9, .96, 1.0, .68], [-3.4, .8, .86, .9, .62]], [2.45, -2.4], .345) },
  { name: 'jeep', len: 4.15, make: simple([[2.05, .8, .9, .98, .72], [1.92, .93, 1.1, 1.14, .8], [.92, .93, 1.15, 1.24, .8], [.62, .93, 1.15, 1.76, .72], [.35, .93, 1.15, 1.85, .7, K], [-.12, .93, 1.16, 1.86, .7, K], [-1.1, .93, 1.15, 1.86, .7, K], [-2.04, .93, 1.14, 1.82, .7], [-2.1, .86, 1.05, 1.7, .66]], [1.32, -1.3], .41) },
);

const VERT = `varying vec3 vO; attribute float aK; attribute vec2 aW; attribute vec4 aS; attribute float aD; varying float vK, vD; varying vec3 vS;`;

/** Alla bilar i närheten, parkerade och i rörelse. Fylls om varje bildruta. */
export class Fleet {
  constructor(max = [260, 260, 220, 90, 14, 16, 16, 40, 30, 20, 30, 10, 20, 30, 20, 6, 60, 30, 30, 60, 8, 30]) {
    this.group = new THREE.Group(); this.M = new THREE.Matrix4(); this.E = new THREE.Euler(0, 0, 0, 'YZX'); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.ONE = new THREE.Vector3(1, 1, 1);
    const pc = document.createElement('canvas'); pc.width = 512; pc.height = 160; const g = pc.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#fff'; g.font = '900 140px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLIS', 256, 86, 490);
    const polis = new THREE.CanvasTexture(pc); polis.anisotropy = 4;
    const mat = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3 }), 'bil', s => {
      s.uniforms.uPolis = { value: polis };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
        .replace('#include <color_vertex>', 'vO = position; vK = aK; vD = aD; vS = aS.xyz; vColor = vec4(aK < .5 ? instanceColor : color, 1.).rgb;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (aW.y > 0.) { float a = -aS.w / aW.y, c = cos(a), n = sin(a); vec2 q = position.xy - aW; transformed.xy = aW + vec2(c * q.x - n * q.y, n * q.x + c * q.y); if (aW.x > 0. && abs(aS.z) < 1.) { float A = -aS.z * .6, C = cos(A), N = sin(A), zz = sign(position.z) * .82; vec2 r = transformed.xz - vec2(aW.x, zz); transformed.xz = vec2(aW.x, zz) + vec2(C * r.x + N * r.y, -N * r.x + C * r.y); } }
          if (aD > .08 && aW.y <= 0.) { // bucklor: mest i fronten och bak, lite i sidorna
            float e = smoothstep(1.2, 2.2, abs(position.x)), n1 = fract(sin(dot(floor(position * 3.), vec3(12.9, 78.2, 37.7))) * 4375.8), n2 = fract(n1 * 17.3);
            transformed.x -= sign(position.x) * e * aD * aD * (.1 + .3 * n1); transformed.y -= e * step(.6, position.y) * aD * .18 * n2; transformed.z *= 1. - aD * (.02 + .09 * n2) * step(.3, position.y); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK, vD; varying vec3 vS, vO; uniform sampler2D uPolis;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vK > 7.5 && vK < 8.5) { // svensk polis: ljusblå och självlysande gula rutor, POLIS på dörrar, huv och baklucka
            vec3 bla = vec3(.0, .2, .55), gul = vec3(.72, .86, .0); float side = step(.7, abs(vO.z)) * step(abs(vO.x), 2.2);
            if (side > .5 && vO.y > .46 && vO.y < .84) { float i = floor((vO.x + 2.2) / .55), rad = step(.65, vO.y); diffuseColor.rgb = mod(i + rad, 2.) < .5 ? bla : gul; }
            vec2 q = vec2(-1.);
            if (side > .5 && vO.x > -.02 && vO.x < .96 && vO.y > .5 && vO.y < .8) { diffuseColor.rgb = bla; q = vec2((vO.z > 0. ? vO.x - .02 : .92 - vO.x) / .9, (vO.y - .52) / .26); }
            float ink = 0.;
            if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) ink = texture2D(uPolis, q).r; if (ink > .5) diffuseColor.rgb = vec3(.92);
            vec2 h = abs(vO.z) < .48 && vO.x > 1.3 && vO.x < 1.85 && vO.y > .7 ? vec2((.48 - vO.z) / .96, (1.85 - vO.x) / .55) : abs(vO.z) < .42 && vO.x < -2.15 && vO.y > .74 && vO.y < .93 ? vec2((vO.z + .42) / .84, (vO.y - .74) / .19) : vec2(-1.);
            if (h.x > 0. && texture2D(uPolis, h).r > .5) diffuseColor.rgb = bla;
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vD > .2) {
            vec2 sq = vec2(vO.x + vO.z, vO.y * 2.3); float n = texture2D(uNoise, sq * .7).r, s = texture2D(uNoise, vec2(sq.x * .25, sq.y * 3.)).g;
            if (vK < .5 || vK > 7.5 && vK < 8.5) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .075, .065), smoothstep(.95 - vD * .55, 1.05 - vD * .4, n)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.45), step(.86 - vD * .2, s) * .6); }
            if (vD > .4 && vK > .5 && vK < 1.5) { vec2 c = vec2(vO.x * 1.15 + vO.y * .4, vO.z * 1.15 + vO.y * .9); float one = step(.45, texture2D(uNoise, floor(c) * .137 + .21).r), a = atan(fract(c.y) - .5, fract(c.x) - .5), r = length(fract(c) - .5);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.7), max(step(.965, abs(sin(a * 3.5 + n * 4.))) * step(r, .48), step(abs(r - .2 - n * .1), .01)) * one * .6); } }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vK < .5 || vK > 7.5 ? .2 : vK < 1.5 ? .04 : vK > 4.5 && vK < 5.5 || vK > 1.5 && vK < 2.5 ? .8 : .3;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vK < .5 ? .32 : vK > 5.5 && vK < 6.5 ? .8 : 0.;')
        .replace('#include <emissivemap_fragment>', `
          // vS: tända lyktor, bromsar, innerbelysning
          if (vK > 2.5 && vK < 3.5) totalEmissiveRadiance += vec3(1., .95, .82) * (vD > .45 && vO.z > 0. ? 0. : 1.) * min(vS.x, 1.) * (.8 + 9. * uNight);
          if (vK > 3.5 && vK < 4.5) totalEmissiveRadiance += vec3(1., .03, .02) * (min(vS.x, 1.) * (.12 + .7 * uNight) + vS.y * 2.5);
          if (vK > 8.5 && vS.x > 2.) totalEmissiveRadiance += vec3(.04, .2, 1.) * 14. * step(.5, fract(uTime * 2.6 + (vO.z > 0. ? .5 : 0.))) * step(.35, fract(uTime * 13.));
          if (vK > .5 && vK < 1.5) totalEmissiveRadiance += vec3(1., .85, .6) * step(1.5, vS.z) * uNight;`);
    });
    const set = (low, max) => MODELS.map((m, i) => {
      const like = NEAR[m.like || m.name], own = !low && like ? auto(m.like === 'skåpbil' ? { ...like, van: false } : like, m.name === 'polis') : m.make(low), g = m.add ? join(own, m.add(low)) : own, I = new THREE.InstancedMesh(g, mat, max[i]);
      I.setColorAt(0, new THREE.Color()); I.state = new THREE.InstancedBufferAttribute(new Float32Array(max[i] * 4), 4); g.setAttribute('aS', I.state); I.dmg = new THREE.InstancedBufferAttribute(new Float32Array(max[i]), 1); g.setAttribute('aD', I.dmg);
      I.receiveShadow = !low; I.frustumCulled = false; I.count = 0; this.group.add(I);
      return I;
    });
    this.far = set(true, max); this.mesh = set(false, [70, 70, 60, 40, 8, 12, 12, 20, 16, 10, 16, 6, 12, 16, 10, 4, 16, 8, 8, 16, 4, 10]); this.R = 45; this.reach = 420;
    this.shade = this.far.map((m, i) => { const q = shadowOnly(m.geometry, 120); this.group.add(q); return q; });
    // ljuskäglor på vägen
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 2.7, 0, 0);
    for (const q of [23, 41]) { const r = x.createRadialGradient(q, 34, 1, q, 24, 22); r.addColorStop(0, 'rgba(255,240,210,.75)'); r.addColorStop(.5, 'rgba(255,235,200,.2)'); r.addColorStop(1, 'rgba(255,235,200,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 48); }
    const plane = new THREE.PlaneGeometry(11, 22).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(12, .07, 0);
    this.beam = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 90);
    this.beam.frustumCulled = false; this.beam.count = 0; this.group.add(this.beam);
  }
  // ---- tillbehör från verkstaden: spoiler, ränder, frontbåge och neonljus
  addon(k, name) {
    const key = name + k; this.extras ||= new Map(); let m = this.extras.get(key); if (m !== undefined) return m;
    const o = NEAR[MODELS[k].name]; if (!o) { this.extras.set(key, null); return null; }
    const s = new Shape(false), T = curve(o.T), B = curve(o.B), top = x => Math.max(T(x), B(x)) + .045;
    if (name === 'spoiler') { const x = o.b + .12, y = top(o.b + .3) + .16; s.box(x - .1, x + .22, y, y + .05, -o.W * .9, o.W * .9, BLACK); for (const q of [-1, 1]) s.box(x + .02, x + .1, y - .22, y, q * .5 - .025, q * .5 + .025, BLACK); }
    if (name === 'stripes') for (const z of [-.2, .2]) for (let x = o.b + .15; x < o.f - .1; x += .14) { const a = top(x), c = top(x + .14); s.quad([x, a, z - .09], [x, a, z + .09], [x + .14, c, z + .09], [x + .14, c, z - .09], WHITE); s.quad([x, a, z + .09], [x, a, z - .09], [x + .14, c, z - .09], [x + .14, c, z + .09], WHITE); }
    if (name === 'bar') { const x = o.f + .06; for (const y of [.36, .66]) s.box(x, x + .09, y, y + .07, -o.W * .8, o.W * .8, RIM); for (const z of [-.45, .45]) s.box(x + .01, x + .08, .28, .78, z - .035, z + .035, RIM); }
    if (name === 'neon') { if (!this.neonMat) this.neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(.15, 1.4, 2.4), transparent: true, opacity: .45, blending: THREE.AdditiveBlending, depthWrite: false }); const g = new THREE.PlaneGeometry(o.f - o.b + .5, o.W * 2 + .5).rotateX(-Math.PI / 2).translate((o.f + o.b) / 2, .06, 0); m = new THREE.InstancedMesh(g, this.neonMat, 24); }
    else { this.addonMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .3 }); m = new THREE.InstancedMesh(s.geometry(.9), this.addonMat, 24); m.castShadow = true; }
    m.count = 0; m.frustumCulled = false; this.group.add(m); this.extras.set(key, m); return m;
  }
  /** Ritar bilens tillbehör. */
  mods(c) {
    if (Math.hypot(c.x - eye.x, c.z - eye.z) > 150) return;
    this.M.compose(this.P.set(c.x, c.y + .01, c.z), this.Q.setFromEuler(this.E.set(c.tilt || 0, c.yaw, c.pitch || 0)), this.ONE);
    for (const name of ['spoiler', 'stripes', 'bar', 'neon']) if (c.mods[name]) { const m = this.addon(c.k, name); if (m && m.count < 24) m.setMatrixAt(m.count++, this.M); }
  }
  beginAddons() { for (const m of this.extras?.values() || []) if (m) m.count = 0; }
  endAddons() { for (const m of this.extras?.values() || []) if (m) m.instanceMatrix.needsUpdate = true; }
  begin() { this.beginAddons(); for (const m of this.mesh) m.count = 0; for (const m of this.far) m.count = 0; for (const m of this.shade) m.n = 0; this.beam.count = 0; }
  add(k, x, y, z, yaw, pitch, color, on = 0, brake = 0, roll = 0, beam = false, tilt = 0, steer = 0, dmg = 0) {
    const d = Math.hypot(x - eye.x, z - eye.z), r = k === 4 ? 6.5 : k === 9 || k === 15 ? 4.6 : 2.8, vis = d < this.reach && seen(x, y + 1, z, r), cast = d < 80 && this.shade[k].n < 120;
    if (!vis && !cast && !beam) return;
    this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E.set(tilt, yaw, pitch)), this.ONE);
    if (cast) this.shade[k].setMatrixAt(this.shade[k].n++, this.M);
    if (vis) {
      let m = d < this.R * (k === 4 ? 1.5 : 1) ? this.mesh[k] : this.far[k]; if (m.count >= m.instanceMatrix.count) m = this.far[k];
      const i = m.count; if (i >= m.instanceMatrix.count) return;
      m.setMatrixAt(i, this.M); m.setColorAt(i, color); m.state.setXYZW(i, on, brake, k === 4 ? on * 2 : steer, roll); m.dmg.array[i] = dmg; m.count++;
    }
    if (beam && d < 220 && this.beam.count < 90 && seen(x, y, z, 24)) this.beam.setMatrixAt(this.beam.count++, this.M);
  }
  end() {
    this.endAddons();
    for (const L of [this.mesh, this.far]) for (const m of L) for (const a of [m.instanceMatrix, m.instanceColor, m.state, m.dmg]) flush(a, m.count);
    for (const m of this.shade) flush(m.instanceMatrix, m.n);
    flush(this.beam.instanceMatrix, this.beam.count);
  }
}
