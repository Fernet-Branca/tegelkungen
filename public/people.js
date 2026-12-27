// Människor, hundar, cyklar och fåglar. Kropparna rör sig i vertexshadern.
import * as THREE from 'three';
import { atmos, BUMP } from './shaders.js';
import { eye, seen, flush, shadowOnly } from './cull.js';

// leder: 0 kropp, 1–2 vänster ben, 3–4 höger ben, 5–6 vänster arm, 7–8 höger arm, 9 huvud

class Body {
  constructor(low) { this.p = []; this.n = []; this.b = []; this.i = []; this.low = low; }
  /** Rör genom punkter [x, y, z, halv bredd i x, halv bredd i z], med rundade ändar. */
  tube(pts, bone, kind, sides = 10) {
    if (this.low) sides = Math.max(4, Math.ceil(sides * .45));
    const k = this.p.length / 3, L = pts.length;
    pts.forEach(([x, y, z, rx, rz], j) => {
      const a = pts[Math.max(0, j - 1)], b = pts[Math.min(L - 1, j + 1)], dy = b[1] - a[1] || 1e-3, sl = -((b[3] + b[4]) - (a[3] + a[4])) / 2 / dy;
      for (let i = 0; i < sides; i++) {
        const t = i / sides * 6.2832, c = Math.cos(t), s = Math.sin(t), q = new THREE.Vector3(c * rz, sl * Math.sign(dy) * Math.sign(dy) * Math.max(rx, rz), s * rx).normalize();
        this.p.push(x + c * rx, y, z + s * rz); this.n.push(q.x, q.y, q.z); this.b.push(bone, kind);
        if (j + 1 < L) { const o = k + j * sides, e = (i + 1) % sides; const up = pts[1][1] > pts[0][1]; up ? this.i.push(o + i, o + sides + i, o + e, o + e, o + sides + i, o + sides + e) : this.i.push(o + i, o + e, o + sides + i, o + e, o + sides + e, o + sides + i); }
      }
    });
    return this;
  }
  ball(x, y, z, rx, ry, rz, bone, kind, from = -1, to = 1, n = 7, sides = 12) {
    if (this.low) { if (rx < .03) return this; n = Math.ceil(n / 2); }
    const P = []; for (let j = 0; j <= n; j++) { const t = from + (to - from) * j / n, h = Math.sin(t * 1.5708), r = Math.max(.02, Math.cos(t * 1.5708)); P.push([x, y + h * ry, z, rx * r, rz * r]); }
    return this.tube(P, bone, kind, sides);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(this.b, 2)); g.setIndex(this.i);
    return g;
  }
}

/** Färdiga kroppar från MakeHuman (se tools/build_people.py): man och kvinna i tre detaljnivåer. */
export async function loadPeople() {
  const [meta, bin] = await Promise.all([fetch('data/people.json').then(r => r.json()), fetch('data/people.bin').then(r => r.arrayBuffer())]);
  for (const s of Object.values(meta)) s.geo = s.lods.map(L => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, L.pos, L.n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, L.nor, L.n * 4), 4, true));
    g.setAttribute('aB', new THREE.BufferAttribute(new Uint8Array(bin, L.att, L.n * 4), 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, L.idx, L.i), 1));
    return g;
  });
  return meta;
}

/** Ställningar: 0 går, 1 sitter, 2 cyklar, 3 siktar, 4 ligger, 5 händerna upp, 6 huk, 7 slår. */
export const POSE = { WALK: 0, SIT: 1, BIKE: 2, AIM: 3, DOWN: 4, HANDS: 5, CROUCH: 6, PUNCH: 7, TALK: 8, PHONE: 9 };

// Rörelserna är byggda som ledvinklar per ställning. Vid byte av ställning blandas den gamla och den nya (iB), så att
// ingen hoppar mellan dem. Gångcykeln följer en riktig gång: hälisättning, stödfas, frånskjut och sving.
const HUMAN_POSE = `
  attribute vec4 aB; attribute vec4 iA; attribute vec3 iT; attribute vec4 iK; attribute vec4 iB; uniform vec2 uJ[6]; uniform float uWoman;
  void turn(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xy = at + m * (p.xy - at); n.xy = m * n.xy; }
  void swing(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.zy = at + m * (p.zy - at); n.zy = m * n.zy; }
  void spin(inout vec3 p, inout vec3 n, vec2 at, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xz = at + m * (p.xz - at); n.xz = m * n.xz; }
  float env(float x) { return smoothstep(0., .18, x) * (1. - smoothstep(.75, 1., x)); }
  struct J { float hip, knee, foot, sh, el, out_, inw, lean, lift, twist, sway, hy, nod; };
  // iA: fas, gånghastighet 0–1,9, ställning, hur långt rörelsen kommit (vinka, falla, slå)
  J joints(float pose, float side, float R) {
    float f = iA.x, w = min(iA.y, 1.), run = clamp(iA.y - 1., 0., 1.), g = f + side, seed = fract(iK.y * 13.7 + iK.x * 7.3);
    float s2 = fract(seed * 3.17), s3 = fract(seed * 7.31), walking = smoothstep(.02, .25, w), still = 1. - walking;
    float amp = .34 + .1 * s2, sg = sin(g), cg = cos(g), stance = smoothstep(.25, -.25, cg);
    J j;
    j.hip = w * (.06 + amp * sg + .04 * sin(2. * g + .6)) + run * (.42 * sg + .12);
    float swingK = pow(max(0., sin(g + 1.3)), 2.), loadK = max(0., -sin(2. * g)) * step(cg, 0.) * step(0., sg);
    j.knee = -w * (.06 + 1.02 * swingK + .24 * loadK) - run * (.35 + .85 * max(0., cg));
    j.foot = w * (.24 * pow(max(0., cos(g - 1.7)), 4.) - .42 * pow(max(0., cos(g - 4.45)), 4.)) - (j.hip + j.knee) * stance * walking * (1. - .6 * run);
    j.sh = -.03 + w * (.22 + .24 * s3) * sg + run * .6 * sg;
    j.el = .14 + w * (.14 + .28 * max(0., sin(g - .55))) + run * 1.3;
    j.out_ = .02 + .05 * fract(seed * 11.); j.inw = 0.;
    j.lean = -w * (.02 + .05 * s3) - run * .17;
    j.lift = -w * .032 * (1. - abs(cos(f))) - run * .03 + run * .085 * abs(sin(f));
    j.twist = w * (.08 + .07 * s2) * sin(f); j.sway = w * (.018 + .014 * uWoman) * cos(f); j.hy = 0.; j.nod = 0.;
    if (pose < .5 || pose > 7.5) {
      // står man stilla lägger man tyngden på ett ben i taget, andas och ser sig omkring
      float shift = sin(uT * (.17 + .12 * s2) + f * 3. + seed * 6.28), mine = side < 1. ? max(0., shift) : max(0., -shift);
      j.sway += still * .034 * clamp(shift * 2., -1., 1.); j.knee -= still * .2 * smoothstep(.1, .8, mine); j.hip += still * .09 * smoothstep(.1, .8, mine);
      j.lean += still * .008 * sin(uT * 1.6 + f); j.sh += still * .025 * sin(uT * 1.3 + f * 2.);
      j.hy = still * .6 * sin(uT * .31 + f * 2.) * smoothstep(.1, .9, sin(uT * .19 + f));
    }
    if (pose < .5 && iA.w < .02) { // små vanor då och då
      float t = uT / (6. + 4. * s3) + f, h = fract(sin(floor(t) * 91.7 + seed * 311.) * 437.5), e = env(fract(t)) * still;
      if (h < .09 && R > 0.) { j.sh = mix(j.sh, 2.25, e); j.el = mix(j.el, 2.25 + .2 * sin(uT * 13.), e); j.inw = .25 * e; j.hy *= 1. - e; j.nod = -.12 * e; } // kliar sig i huvudet
      else if (h < .2) { j.sh = mix(j.sh, .42, e); j.el = mix(j.el, 1.75, e); j.inw = .95 * e; j.out_ = mix(j.out_, -.04, e); } // armarna i kors
      else if (h < .29) { j.sh = mix(j.sh, -.22, e); j.el = mix(j.el, 1.5, e); j.inw = .55 * e; j.out_ = mix(j.out_, .5, e); } // händerna i sidorna
      else if (h < .36 && R < 0.) { j.sh = mix(j.sh, .65, e); j.el = mix(j.el, 1.7, e); j.inw = .6 * e; j.nod = -.28 * e; } // tittar på klockan
    }
    if (pose > .5 && pose < 1.5) { j.hip = 1.5; j.knee = -1.45; j.foot = 0.; j.sh = .42 + .03 * sin(uT * .7 + f); j.el = .75; j.lift = -uJ[0].y + .5; j.lean = .05 - .05 * s3 + .03 * sin(uT * .4 + f); j.twist = 0.; j.sway = 0.; j.out_ = .03; j.hy = .45 * sin(uT * .37 + f * 2.); }
    if (pose > 1.5 && pose < 2.5) { j.hip = .95 + .42 * sg; j.knee = -1.15 + .5 * cos(g + .4); j.foot = .1 - .25 * sg; j.sh = 1.0; j.el = .25; j.lift = 1.03 - uJ[0].y; j.lean = -.32; j.twist = 0.; j.sway = 0.; j.out_ = .03; }
    if (pose > 2.5 && pose < 3.5) { j.sh = (R > 0. ? 1.5 : 1.36) + iA.w; j.el = R > 0. ? .06 : .3; j.out_ = 0.; j.inw = R > 0. ? .21 : .5; j.twist *= .3; j.hip += (side < 1. ? .16 : -.1) * still; j.knee -= .14 * still; }
    if (pose > 3.5 && pose < 4.5) { j.hip = R * .12 * iA.w + .1 * s2; j.knee = -(.25 + .5 * step(.5, s3) * step(side, 1.)) * iA.w; j.foot = -.4 * iA.w; j.sh = (.3 + R * .5 * (s2 - .5)) * iA.w; j.el = .3 + .7 * s3; j.out_ = (.45 + .6 * s2) * iA.w; j.lean = 0.; j.lift = 0.; j.sway = 0.; j.twist = 0.; j.hy = (s2 - .5) * 1.4; }
    if (pose > 4.5 && pose < 5.5) { j.sh = 2.5 + .05 * sin(uT * 3. + f); j.el = .75; j.out_ = .35; }
    if (pose > 5.5 && pose < 6.5) { j.hip = side < 1. ? 1.75 : .35; j.knee = side < 1. ? -1.7 : -1.95; j.foot = side < 1. ? -.05 : .7; j.lift = -.43; j.lean = -.22; j.sway = 0.; }
    if (pose > 6.5 && pose < 7.5) { float k = R > 0. ? iA.w : .15; j.sh = mix(.75, 1.5, k); j.el = mix(1.9, .1, k); j.out_ = -.12 * k; j.inw = R > 0. ? .3 * k : .25; j.lean -= .12 * k; j.twist = -.4 * k; j.hip += (side < 1. ? .3 : -.22) * still; j.knee -= .25 * still; }
    if (pose > 7.5 && pose < 8.5) { // pratar och gestikulerar
      float t = uT * (1.5 + s2) + f * 5. + (R > 0. ? 0. : 2.3), busy = smoothstep(-.3, .6, sin(uT * .8 + f * 3. + (R > 0. ? 0. : 3.1)));
      j.sh = mix(.05, .45 + .22 * sin(t * 1.7), busy); j.el = mix(.25, 1.45 + .4 * sin(t * 2.6 + 1.), busy); j.inw = (.3 + .25 * sin(t * 1.1)) * busy; j.out_ = .05 + .12 * busy;
      j.nod = .07 * sin(uT * 3.1 + f) * sin(uT * .9 + f * 2.); j.hy = .18 * sin(uT * .7 + f); }
    if (pose > 8.5) { // i telefonen
      if (R > 0.) { if (s3 < .5) { j.sh = .75; j.el = 2.55; j.out_ = .2; j.inw = .5; j.hy = -.1; } else { j.sh = .42; j.el = 1.5; j.inw = .45; j.out_ = 0.; j.nod = -.35; j.hy = 0.; } } }
    return j;
  }
  J blend(J a, J b, float k) { return J(mix(a.hip, b.hip, k), mix(a.knee, b.knee, k), mix(a.foot, b.foot, k), mix(a.sh, b.sh, k), mix(a.el, b.el, k), mix(a.out_, b.out_, k), mix(a.inw, b.inw, k), mix(a.lean, b.lean, k), mix(a.lift, b.lift, k), mix(a.twist, b.twist, k), mix(a.sway, b.sway, k), mix(a.hy, b.hy, k), mix(a.nod, b.nod, k)); }
  void bend(float b, inout vec3 p, inout vec3 n) {
    float side = b == 1. || b == 2. || b == 7. || b == 8. ? 0. : 3.14159, R = b == 7. || b == 8. ? 1. : -1.;
    float fallen = abs(iA.z - 4.) < .5 ? iA.w : 0., k = iB.y;
    J j = joints(iA.z, side, R); if (k < .999) j = blend(joints(iB.x, side, R), j, k * k * (3. - 2. * k));
    float wave = abs(iA.z) < .5 && R > 0. ? iA.w : 0.;
    if (wave > 0.) { j.sh = mix(j.sh, 2.7, wave); j.el = mix(j.el, .5 + .5 * sin(uT * 9.), wave); j.inw *= 1. - wave; j.out_ = mix(j.out_, .2, wave); }
    if ((b == 2. || b == 4.) && p.y < .17) turn(p, n, uJ[5], j.foot * smoothstep(.17, .08, p.y));
    if (b == 2. || b == 4.) turn(p, n, uJ[1], j.knee);
    if (b > 0. && b < 5.) { turn(p, n, uJ[0], j.hip); spin(p, n, vec2(0.), -j.twist * .5); }
    if (b == 6. || b == 8.) turn(p, n, uJ[3], j.el);
    if (b > 4. && b < 9.) { turn(p, n, uJ[2], j.sh); swing(p, n, vec2(uZ * R, uJ[2].y), j.out_ * R);
      float a = j.inw, c = cos(a), s = sin(a) * R; mat2 m = mat2(c, -s, s, c); vec2 at = vec2(uJ[2].x, uZ * R); p.xz = at + m * (p.xz - at); n.xz = m * n.xz; }
    if (b == 9.) { spin(p, n, vec2(uJ[4].x, 0.), clamp(j.hy + iB.z, -1.25, 1.25)); turn(p, n, uJ[4], j.nod); }
    if (b > 4. || b == 0.) {
      turn(p, n, uJ[0], j.lean); spin(p, n, vec2(0.), b == 0. ? j.twist * smoothstep(uJ[0].y, uJ[2].y, p.y) : b == 9. ? j.twist * .3 : j.twist);
    }
    if (b == 9.) turn(p, n, uJ[4], -j.lean * .8);
    p.y += j.lift; p.z += j.sway * smoothstep(0., uJ[0].y * .9, p.y);
    if (fallen > 0.) { turn(p, n, vec2(0., .1), fallen * fallen * 1.57); p.y += .06 * fallen; }
  }
  void pose(inout vec3 p, inout vec3 n) {
    if ((aB.x == 6. && iK.z < .5) || (aB.x == 5. && abs(iK.w - 1.) > .5)) { p = vec3(0.); return; }
    // kjol: sluter gapet mellan benen och vidgar fållen
    if (iK.w == 4. && uWoman > .5 && aB.x == 2. && p.y > uJ[0].y - .28) { float k = clamp((uJ[0].y - p.y) / .28, 0., 1.); if (abs(p.z) < .1) p.z *= 1. - .96 * smoothstep(0., .12, k); else { p.z *= 1. + .16 * k; p.x *= 1. + .1 * k; } }
    vec3 q = p, m = n; bend(aB.y, p, n);
    if (aB.w > 0.) { bend(aB.z, q, m); p = mix(p, q, aB.w / 255.); n = mix(n, m, aB.w / 255.); }
  }`;

const HUMAN_COLOR = `{ float k = aB.x; vec3 sk = iK.x < .55 ? mix(vec3(.66, .42, .32), vec3(.47, .28, .19), iK.x) : mix(vec3(.3, .16, .1), vec3(.1, .055, .038), iK.x);
  vec3 hr = iK.y < .3 ? vec3(.36, .24, .11) : iK.y < .7 ? vec3(.085, .045, .025) : iK.y < .88 ? vec3(.015) : vec3(.33);
  vTone = k < .5 ? sk : k < 1.5 ? iS : k < 2.5 ? iT : k < 3.5 ? mix(vec3(.025), vec3(.62), step(.6, fract(iK.y * 7.))) : k > 4.5 && k < 5.5 ? iT * .6 + vec3(.02, .03, .05) : k > 6.5 ? vec3(.75) : hr;
  vHair = hr; vSk = sk; vTop = iS; vP = position; vKind = k; vSet = iK; }`;
const HUMAN_FRAG = `{
  vec3 c = vTone; float n1 = texture2D(uNoise, vP.zy * 1.3).r, n2 = texture2D(uNoise, vP.xy * 1.7 + .3).r, z = abs(vP.z);
  if (vKind < .5) { // hud: ögonbryn, läppar, rodnad, skäggstubb
    float face = smoothstep(uFace.x - .06, uFace.x - .02, vP.x);
    c *= .9 + .2 * n1; c = mix(c, c * vec3(1.08, .86, .82), face * smoothstep(.045, .0, length(vec2(z - .04, vP.y - uFace.y + .035))) * .4);
    c = mix(c, c * vec3(.95, .5, .5), face * smoothstep(.0085, .005, abs(vP.y - uFace.z + .002)) * smoothstep(.026, .018, z));
    float brow = face * smoothstep(.0065, .003, abs(vP.y - uFace.y - .021 + z * .06)) * smoothstep(.012, .017, z) * smoothstep(.054, .046, z); c = mix(c, vHair * .7, brow * .8);
    if (uMan > .5) c = mix(c, vHair * .8 + .05, face * smoothstep(uFace.z + .018, uFace.z - .01, vP.y) * smoothstep(uFace.z - .075, uFace.z - .04, vP.y) * (.12 + .6 * step(.62, fract(vSet.y * 13.))) * (.7 + .5 * texture2D(uNoise, vP.zy * 22.).g) * smoothstep(.004, .012, abs(vP.y - uFace.z)));
  } else if (vKind > 6.5) { vec2 e = vec2(z - uFace.w, vP.y - uFace.y); float r = length(e); c = mix(c, vec3(.12, .2, .26) * (.5 + vSet.y), smoothstep(.0068, .0058, r)); c = mix(c, vec3(.004), smoothstep(.0032, .0026, r)); }
  else if (vKind < 1.5) {
    if (abs(vSet.w - 2.) < .5) { // polis: mörkblått med gul varselväst och reflexband
      float v = step(uBody.x, vP.y) * step(z, uBody.y); c = vec3(.012, .018, .045); c = mix(c, vec3(.62, .75, .03), v);
      float b = max(step(abs(vP.y - uBody.x - .1), .025), step(abs(vP.y - uBody.x - .22), .025)); c = mix(c, vec3(.75), b * v); c = mix(c, vec3(.01, .02, .1), v * step(abs(vP.y - uBody.x - .32), .035) * step(z, .1));
    } else { float st = vSet.w > 1.5 ? .25 : fract(vSet.y * 37.);
      c *= .82 + .3 * n1; if (st > .55) c = mix(c, c * .25, step(z, .004) * step(0., vP.x)); // dragkedja
      else if (st > .4) c = mix(c, vec3(.55), step(abs(vP.y - uBody.x - .27), .035) * step(z, uBody.y));
      else if (st < .12) c = mix(c, c * 1.8 + .05, step(.5, fract(vP.y * 14.)) * .5); }
  } else if (vKind < 2.5) { c *= .78 + .38 * texture2D(uNoise, vP.zy * vec2(9., 2.)).r; c *= 1. - .35 * smoothstep(.004, .001, abs(vP.x - .01)) * step(.1, z); }
  else if (vKind < 3.5) c = mix(c, vec3(.5), step(vP.y, .018) * .6);
  else if (vKind < 4.5 || vKind > 5.5) c *= .55 + .9 * texture2D(uNoise, vec2(atan(vP.z, vP.x + .02) * 1.6, vP.y * .7)).r;
  // stilar så att man ser vem som är vem. 2 polis, 3 gäng, 4 sällskap, 5 skum, 6 bus, 7 svensson
  float S = floor(vSet.w + .5), H = vP.y - uFace.y, front = smoothstep(uFace.x - .06, uFace.x - .02, vP.x), legT = uBody.x - .08;
  bool head = vKind < .5 && vP.y > uFace.z - .09 || vKind > 3.5 && vKind < 4.5 || vKind > 5.5 && vKind < 6.5;
  if (S == 2.) { if (head && H > .058) c = H < .072 ? vec3(.6, .72, .03) : vec3(.008, .012, .04); if (vKind > 1.5 && vKind < 2.5) c = vec3(.01, .014, .035); if (vKind > 2.5 && vKind < 3.5) c = vec3(.008); }
  else if (S == 3.) { // träningsoverall i gängets färg, luva och vita skor
    if (head && (H > .04 && vP.x > uFace.x - .06 || vP.x < uFace.x - .075 && H > -.09)) c = H > .04 && H < .055 ? vec3(.7) : vTop * .35;
    if (vKind > .5 && vKind < 1.5 && z > uBody.y + .02) c = mix(c, vec3(.75), step(abs(vP.y - uBody.x - .36), .014) + step(abs(vP.y - uBody.x - .31), .008));
    if (vKind > 1.5 && vKind < 2.5) c = mix(vTop * .45, vec3(.75), step(.155, z)); if (vKind > 2.5 && vKind < 3.5) c = vec3(.75); }
  else if (S == 4.) { // utekläder för klubben: kort klänning eller skjorta, höga stövlar
    float hem = legT - .2, boot = .46;
    if (uMan < .5) { if (vKind > 1.5 && vKind < 2.5) c = vP.y > hem ? vTop : vP.y > boot ? vSk : vec3(.02, .008, .012); if (vKind > .5 && vKind < 1.5 && z > uBody.y - .01 && (vP.y > uBody.x + .12 || z > uBody.y + .02)) c = vSk; if (vKind > 2.5 && vKind < 3.5) c = vec3(.02, .008, .012); }
    else { if (vKind > 1.5 && vKind < 2.5) c = vec3(.012) + vec3(.03) * n1; if (vKind > .5 && vKind < 1.5 && z < .035 * smoothstep(uBody.x, uBody.x + .4, vP.y) && vP.x > 0.) c = vSk; } }
  else if (S == 5.) { // lång rock, nerdragen mössa, mörka glasögon
    if (vKind > 1.5 && vKind < 2.5 && vP.y > .52) c = vTop * (.7 + .3 * n1); if (head && H > .025) c = vec3(.012, .012, .016);
    if ((vKind < .5 || vKind > 6.5) && abs(H) < .017 && vP.x > uFace.x - .07) c = vec3(.004); }
  else if (S == 6.) { // skinnjacka, snusnäsduk för munnen
    if (vKind > .5 && vKind < 1.5) c = vec3(.016, .011, .009) * (.7 + .9 * n2) + step(z, .005) * step(0., vP.x) * .25;
    if (vKind < .5 && vP.y < uFace.y - .025 && vP.y > uFace.z - .075 && vP.x > uFace.x - .09) c = fract(vSet.y * 11.) < .5 ? vec3(.3, .01, .01) : vec3(.015);
    if (head && H > .05) c = vec3(.01); }
  else if (S == 7.) { // fleeceväst, beige byxor, keps, strumpor i sandalerna
    if (vKind > .5 && vKind < 1.5 && z < uBody.y) c = vec3(.04, .07, .12) * (.7 + .6 * n2); if (vKind > 1.5 && vKind < 2.5) c = vec3(.34, .26, .15) * (.85 + .3 * n1);
    if (vKind > 2.5 && vKind < 3.5) c = vP.y < .028 || abs(vP.x - .04) < .02 ? vec3(.09, .04, .015) : vec3(.72); if (head && H > .06) c = vTop; }
  diffuseColor.rgb = c; }`;

/** Detaljnivåer av samma figur, och en som bara ger skugga. */
function posed(geos, max, key, pose, extra, color, sizes, o = {}) {
  const u = { uT: { value: 0 }, ...o.uniforms }, patch = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT;\n${o.head || ''}\n${pose}\n${extra}`);
  };
  const mat = atmos(new THREE.MeshStandardMaterial({ roughness: .85 }), key, s => {
    patch(s);
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 pp = position, objectNormal = normal; pose(pp, objectNormal);').replace('#include <begin_vertex>', `vec3 transformed = pp; ${color}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vTone;${o.frag || ''}`).replace('#include <color_fragment>', o.color || 'diffuseColor.rgb = vTone * (.88 + .2 * texture2D(uNoise, gl_FragCoord.xy * .001).r);');
    if (o.after) s.fragmentShader = o.after(s.fragmentShader);
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = s => { patch(s); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nn = vec3(0., 1., 0.); pose(transformed, nn);'); };
  depth.customProgramCacheKey = () => key + 'djup';
  const make = (g, mesh) => {
    mesh.attrs = {}; mesh.frustumCulled = false; mesh.count = 0;
    for (const [k, n] of Object.entries(sizes)) { mesh.attrs[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); g.setAttribute(k, mesh.attrs[k]); }
    return mesh;
  };
  const lods = geos.map(g => make(g, new THREE.InstancedMesh(g, mat, max))), sg = geos.at(-1).clone(), shade = make(sg, shadowOnly(sg, max, depth));
  lods[0].receiveShadow = true;
  return { all: [...lods, shade], lods, shade, u, max };
}

function dog() {
  const b = new Body();
  b.tube([[-.3, .5, 0, .03, .05], [-.28, .47, 0, .09, .09]], 0, 0); b.ball(0, .47, 0, .34, .115, .1, 0, 0, -1, 1, 7, 12);
  b.ball(.36, .64, 0, .1, .085, .075, 0, 0, -1, 1, 6, 10); b.ball(.47, .61, 0, .075, .04, .038, 0, 0, -1, 1, 5, 8); b.ball(.27, .56, 0, .09, .13, .07, 0, 0, -1, 1, 5, 8);
  for (const z of [-.06, .06]) b.tube([[.32, .68, z, .03, .012], [.3, .78, z, .008, .006]], 0, 0, 6);
  b.tube([[-.33, .5, 0, .025, .025], [-.42, .68, 0, .012, .012]], 5, 0, 6);
  [[.22, -1, 1], [.22, 1, 2], [-.24, -1, 2], [-.24, 1, 1]].forEach(([x, s, k]) => b.tube([[x, 0, s * .06, .03, .024], [x, .2, s * .06, .025, .022], [x, .46, s * .06, .065, .045]], k, 0, 7));
  return b.geometry();
}
const DOG_POSE = `attribute vec2 aB; attribute vec4 iA; attribute vec3 iT;
  void pose(inout vec3 p, inout vec3 n) { float b = aB.x; vec2 at = vec2(p.x > 0. ? .22 : -.24, .45);
    if (b > .5 && b < 3.) { float a = .36 * min(iA.y, 1.) * sin(iA.x + b * 3.14159), c = cos(a), s = sin(a); p.xy = at + mat2(c, s, -s, c) * (p.xy - at); }
    if (b > 4.) p.z += (p.y - .5) * .7 * sin(uT * 11. + iA.x); }`;

function bike() {
  const parts = [], bar = (a, b, r = .017) => { const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)); parts.push(new THREE.CylinderGeometry(r, r, v.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize())).translate(...v.multiplyScalar(.5).add(new THREE.Vector3(...a)).toArray())); };
  for (const x of [-.52, .54]) { parts.push(new THREE.TorusGeometry(.33, .02, 6, 24).translate(x, .35, 0)); for (let i = 0; i < 6; i++) bar([x + Math.cos(i * .5236) * .32, .35 + Math.sin(i * .5236) * .32, 0], [x - Math.cos(i * .5236) * .32, .35 - Math.sin(i * .5236) * .32, 0], .003); }
  bar([-.52, .35, 0], [-.08, .3, 0]); bar([-.08, .3, 0], [-.2, .9, 0]); bar([-.52, .35, 0], [-.18, .78, 0]); bar([-.08, .3, 0], [.4, .8, 0]); bar([-.18, .78, 0], [.38, .86, 0]); bar([.54, .35, 0], [.36, 1.02, 0]); bar([.36, 1.02, -.27], [.36, 1.02, .27]); bar([-.08, .3, -.12], [-.08, .3, .12]);
  parts.push(new THREE.SphereGeometry(.12, 8, 6).scale(1.1, .4, .8).translate(-.21, .95, 0));
  const p = [], n = []; for (const g of parts) { const q = g.toNonIndexed(); p.push(...q.attributes.position.array); n.push(...q.attributes.normal.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return g;
}

function bird() { // vingar i xz-planet, flaxar i shadern
  const p = [.28, 0, 0, -.22, .02, .07, -.22, .02, -.07, .1, .02, .03, -.1, .02, .03, -.12, 0, .62, .1, .02, -.03, -.12, 0, -.62, -.1, .02, -.03, -.18, .02, 0, -.36, .02, .07, -.36, .02, -.07];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
function duck() {
  const b = new Body();
  b.ball(0, .06, 0, .2, .1, .1, 0, 0, -1, 1, 6, 10); b.tube([[-.2, .1, 0, .04, .05], [-.27, .16, 0, .01, .02]], 0, 0, 6); b.tube([[.13, .1, 0, .045, .04], [.15, .22, 0, .035, .03]], 0, 2, 8); b.ball(.17, .25, 0, .055, .045, .04, 0, 2, -1, 1, 5, 8); b.ball(.24, .24, 0, .04, .012, .02, 0, 3, -1, 1, 4, 6);
  const g = b.geometry(), c = [], K = new THREE.Color();
  for (let i = 0; i < b.b.length; i += 2) c.push(...K.set(b.b[i + 1] === 2 ? '#1f5a3c' : b.b[i + 1] === 3 ? '#d2a02c' : b.p[i / 2 * 3] > .05 ? '#5a3a28' : '#8b8478').toArray());
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

export class Crowd {
  constructor(bodies, max = 230) {
    this.group = new THREE.Group();
    this.sexes = ['male', 'female'].map((sex, i) => {
      const { joints: j, geo } = bodies[sex], V = k => new THREE.Vector2(j[k][0], j[k][1]);
      return posed(geo, max, 'manniska', HUMAN_POSE, 'attribute vec3 iS; varying vec3 vTone, vHair, vP, vSk, vTop; varying float vKind; varying vec4 vSet;', HUMAN_COLOR, { iA: 4, iS: 3, iT: 3, iK: 4, iB: 4 }, {
        head: 'uniform float uZ;', frag: `varying vec3 vHair, vP, vSk, vTop; varying float vKind; varying vec4 vSet; uniform vec4 uFace; uniform vec2 uBody; uniform float uMan; ${BUMP}`, color: HUMAN_FRAG,
        uniforms: { uJ: { value: ['hip', 'knee', 'shoulder', 'elbow', 'neck', 'ankle'].map(V) }, uZ: { value: j.shoulder[2] }, uFace: { value: new THREE.Vector4(j.eye[0], j.eye[1], j.mouth[1], Math.abs(j.eye[2])) }, uBody: { value: new THREE.Vector2(j.hip[1] + .08, j.shoulder[2] - .015) }, uMan: { value: 1 - i }, uWoman: { value: i } },
        after: f => f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind < .5 ? .52 : vKind > 6.5 ? .08 : vKind > 2.5 && vKind < 3.5 ? .45 : vKind > 3.5 && vKind < 4.5 || vKind > 5.5 ? .5 : .88;')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            { float h = vKind > .5 && vKind < 2.5 ? texture2D(uNoise, vP.zy * vec2(2.2, 1.1) + vP.x * .7).a * .012 : vKind > 3.5 && vKind < 4.5 || vKind > 5.5 && vKind < 6.5 ? texture2D(uNoise, vec2(atan(vP.z, vP.x + .02) * 1.6, vP.y * .5)).r * .01 : 0.;
              if (vFogW.x * vFogW.x + vFogW.z * vFogW.z < 500.) normal = bumpNormal(normal, -vViewPosition, h); }`),
      });
    });
    this.dog = posed([dog()], 24, 'hund', DOG_POSE, 'varying vec3 vTone;', 'vTone = iT * (.7 + .6 * smoothstep(.3, .6, position.y));', { iA: 4, iT: 3 });
    this.bike = new THREE.InstancedMesh(bike(), atmos(new THREE.MeshStandardMaterial({ roughness: .45, metalness: .3 }), 'std'), 30);
    this.bike.setColorAt(0, new THREE.Color()); this.bike.castShadow = false;
    this.birds = new THREE.InstancedMesh(bird(), atmos(new THREE.MeshStandardMaterial({ color: '#d9dcde', side: THREE.DoubleSide }), 'fagel', s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', 'vec3 transformed = position; float fl = sin(uTime * 7. + float(gl_InstanceID) * 1.7) * smoothstep(-.2, .5, sin(uTime * .5 + float(gl_InstanceID))); transformed.y += abs(position.z) * (.18 + .75 * fl);');
    }), 16);
    this.ducks = new THREE.InstancedMesh(duck(), atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), 'std'), 14);
    for (const m of [this.bike, this.birds, this.ducks]) { m.frustumCulled = false; m.count = 0; }
    this.group.add(...this.sexes.flatMap(q => q.all), ...this.dog.all, this.bike, this.birds, this.ducks);
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.U = new THREE.Vector3(0, 1, 0); this.P = new THREE.Vector3(); this.S = new THREE.Vector3();
  }
  at(x, y, z, yaw, s = 1) { return this.M.compose(this.P.set(x, y, z), this.Q.setFromAxisAngle(this.U, yaw), this.S.set(s, s, s)); }
  begin(t) { this.dt = Math.max(0, Math.min(.1, t - (this.t ?? t))); this.t = t; for (const q of [...this.sexes, this.dog]) { for (const m of q.all) m.count = 0; q.shade.n = 0; q.u.uT.value = t; } this.bike.count = 0; }
  /** Lägger figuren i rätt grupper: put(mesh, index) fyller i dess egna värden. */
  place(q, x, y, z, yaw, size, put) {
    const d = Math.hypot(x - eye.x, z - eye.z), vis = seen(x, y + .9, z, 1.4), cast = d < 45 && q.shade.n < q.max;
    if (!vis && !cast) return false;
    this.at(x, y, z, yaw, size);
    if (cast) { q.shade.setMatrixAt(q.shade.n, this.M); put(q.shade, q.shade.n++); }
    if (vis) { const m = q.lods[Math.min(q.lods.length - 1, d < 20 ? 0 : d < 55 ? 1 : 2)]; if (m.count < q.max) { m.setMatrixAt(m.count, this.M); put(m, m.count++); } }
    return vis;
  }
  /** Håller reda på förra ställningen, så att bytet blandas, och vänder huvudet mot den som står nära. */
  state(p, x, z, yaw) {
    const a = p.anim ||= { pose: p.pose, prev: p.pose, k: 1, head: 0, t: this.t };
    const dt = Math.min(.1, Math.max(0, this.t - a.t)); a.t = this.t;
    if (a.pose !== p.pose) { a.prev = a.pose; a.pose = p.pose; a.k = 0; }
    a.k = Math.min(1, a.k + dt * (p.pose === 3 || p.pose === 7 ? 9 : 4));
    let want = 0; const dx = eye.x - x, dz = eye.z - z, d = dx * dx + dz * dz;
    if (d < 36 && d > .3 && (p.pose === 0 || p.pose === 1 || p.pose === 8) && !(p.hp <= 0)) { let r = Math.atan2(-dz, dx) - yaw; r = Math.atan2(Math.sin(r), Math.cos(r)); if (Math.abs(r) < 1.7) want = -r; }
    a.head += (want - a.head) * Math.min(1, dt * 4);
    return a;
  }
  person(p, x, y, z, yaw) {
    const s = this.state(p, x, z, yaw);
    const vis = this.place(this.sexes[p.sex || 0], x, y, z, yaw, p.size, ({ attrs: a }, i) => { a.iA.setXYZW(i, p.phase, p.gait, p.pose, p.wave); a.iS.setXYZ(i, ...p.top); a.iT.setXYZ(i, ...p.legs); a.iK.setXYZW(i, ...p.look); a.iB.setXYZW(i, s.prev, s.k, s.head, 0); });
    if (vis && p.pose === 2 && this.bike.count < 30) { this.bike.setMatrixAt(this.bike.count, this.at(x, y, z, yaw)); this.bike.setColorAt(this.bike.count++, p.paint); }
  }
  pet(x, y, z, yaw, phase, gait, color, size) { this.place(this.dog, x, y, z, yaw, size, ({ attrs: a }, i) => { a.iA.setXYZW(i, phase, gait, 0, 0); a.iT.setXYZ(i, ...color); }); }
  end() {
    for (const q of [...this.sexes, this.dog]) for (const m of q.all) { const n = m === q.shade ? m.n : m.count; flush(m.instanceMatrix, n); for (const k in m.attrs) flush(m.attrs[k], n); }
    flush(this.bike.instanceMatrix, this.bike.count); flush(this.bike.instanceColor, this.bike.count);
  }
}
