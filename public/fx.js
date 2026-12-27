// Rök, eld, gnistor, regn, spårljus, bromsspår och vapen i händerna. Allt återanvänds, inget skapas under spelet.
import * as THREE from 'three';
import { atmos, common } from './shaders.js';
import { seen, flush } from './cull.js';

const MAX = 900, R = Math.random;
export class Fx {
  constructor(ground) {
    this.ground = ground; this.group = new THREE.Group(); this.n = 0; this.next = 0;
    this.p = Array.from({ length: MAX }, () => ({ t: 1, life: 0 }));
    const g = this.g = new THREE.BufferGeometry(), A = (k, n) => { const a = new THREE.BufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.aP = A('position', 3); this.aC = A('aC', 4); this.aS = A('aS', 3); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uNoise: common.uNoise, uH: { value: 900 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aC; attribute vec3 aS; uniform float uH; varying vec4 vC; varying vec2 vS; void main() { vC = aC; vS = aS.yz; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(uH * aS.x / max(-p.z, .3), 700.); vC.a *= smoothstep(.3, 1.4, -p.z); }',
      // aS: storlek, tillsats (1 lyser, 0 täcker), slump
      fragmentShader: 'varying vec4 vC; varying vec2 vS; uniform sampler2D uNoise; void main() { vec2 q = gl_PointCoord - .5; float d = length(q) * 2., n = texture2D(uNoise, gl_PointCoord * .35 + vS.y).a; float a = vS.x > 1.5 ? smoothstep(.12, 0., abs(q.x)) * smoothstep(.5, .3, abs(q.y)) : smoothstep(1., .15, d + (n - .5) * .9 * (1. - vS.x * .4)); a *= vC.a; if (a < .004) discard; gl_FragColor = vec4(vC.rgb * a, a * (vS.x > 1.5 ? .4 : 1. - vS.x)); }',
    });
    const m = new THREE.Points(g, this.mat); m.frustumCulled = false; m.renderOrder = 9; this.group.add(m);
    // spårljus
    this.shots = Array.from({ length: 24 }, () => ({ t: 0, a: [0, 0, 0], b: [0, 0, 0] })); this.sn = 0;
    this.sg = new THREE.BufferGeometry(); this.sp = new THREE.BufferAttribute(new Float32Array(24 * 6), 3); this.sg.setAttribute('position', this.sp);
    const sl = new THREE.LineSegments(this.sg, new THREE.LineBasicMaterial({ color: new THREE.Color(5, 3.6, 1.8), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); sl.frustumCulled = false; this.group.add(sl);
    // bromsspår
    const K = this.K = 700, T = this.T = new THREE.BufferGeometry(), idx = []; this.tp = new THREE.BufferAttribute(new Float32Array(K * 12), 3); this.ta = new THREE.BufferAttribute(new Float32Array(K * 4), 1);
    for (let i = 0; i < K; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    T.setAttribute('position', this.tp); T.setAttribute('aA', this.ta); T.setIndex(idx); this.tn = 0;
    const tm = new THREE.Mesh(T, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(.008, .008, .009, vA); }' })); tm.frustumCulled = false; tm.renderOrder = 6; this.group.add(tm);
    // vapen
    const parts = o => { const p = [], n = [], c = [], C = new THREE.Color(); for (const [w, h, d, x, y, z, col, r = 0] of o) { const b = new THREE.BoxGeometry(w, h, d).rotateZ(r).translate(x, y, z).toNonIndexed(); p.push(...b.attributes.position.array); n.push(...b.attributes.normal.array); C.set(col); for (let i = 0; i < 36; i++) c.push(C.r, C.g, C.b); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return q; };
    const S = '#1b1c1e', M = '#33363a', W = '#5d3b20', gm = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .5 }), 'std');
    this.guns = Object.fromEntries(Object.entries({
      pistol: [[.19, .032, .026, .06, .035, 0, M], [.15, .02, .022, .05, .012, 0, S], [.036, .1, .026, -.02, -.035, 0, S, -.25], [.05, .006, .012, .035, -.012, 0, S], [.012, .01, .004, .14, .055, 0, S]],
      smg: [[.3, .06, .045, .08, .03, 0, S], [.14, .024, .024, .29, .035, 0, M], [.036, .1, .03, -.01, -.05, 0, S, -.2], [.032, .17, .025, .1, -.08, 0, M, .08], [.16, .03, .02, -.14, .03, 0, S], [.02, .1, .03, -.22, .01, 0, S]],
      shotgun: [[.62, .026, .026, .42, .04, 0, M], [.5, .024, .024, .36, .01, 0, S], [.16, .04, .04, .34, .01, 0, W], [.2, .055, .04, .04, .025, 0, S], [.28, .06, .036, -.19, -.01, 0, W, .18]],
      rifle: [[.34, .065, .045, .06, .03, 0, S], [.36, .02, .02, .4, .035, 0, M], [.2, .045, .045, .32, .032, 0, S], [.034, .1, .03, -.03, -.05, 0, S, -.25], [.045, .18, .025, .13, -.08, 0, M, .2], [.24, .05, .03, -.21, .015, 0, S], [.02, .12, .035, -.33, 0, 0, S], [.14, .03, .03, .06, .085, 0, M]],
      raket: [[.8, .09, .09, .1, .06, 0, '#3f4a30'], [.1, .12, .12, .52, .06, 0, '#8e1f1c'], [.03, .08, .03, -.02, -.03, 0, S]],
      bat: [[.7, .05, .05, .36, 0, 0, '#a77a45'], [.2, .034, .034, -.05, 0, 0, '#3a2a1c']],
      knife: [[.16, .024, .006, .12, 0, 0, '#b9bec2'], [.1, .028, .02, 0, 0, 0, S]], bag: [[.42, .26, .2, 0, -.2, 0, '#2a3026'], [.2, .06, .02, 0, -.05, 0, '#1b1f18']], radio: [[.03, .13, .05, 0, .02, 0, S], [.008, .1, .008, 0, .12, .015, S]],
    }).map(([k, o]) => { const q = new THREE.InstancedMesh(parts(o), gm, 24); q.count = 0; q.frustumCulled = false; this.group.add(q); return [k, q]; }));
    this.Mx = new THREE.Matrix4(); this.E = new THREE.Euler(0, 0, 0, 'YZX'); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.O = new THREE.Vector3(1, 1, 1);
  }
  /** o: { v, size, grow, life, color, a, glow, g (tyngdkraft), drag } */
  add(x, y, z, o) { const q = this.p[this.next = (this.next + 1) % MAX]; Object.assign(q, { x, y, z, vx: 0, vy: 0, vz: 0, size: .3, grow: 0, life: 1, a: 1, glow: 0, g: 0, drag: 0, c: [1, 1, 1], r: R(), floor: null }, o); q.t = 0; return q; }
  burst(n, x, y, z, sp, o) { for (let i = 0; i < n; i++) { const a = R() * 6.283, u = R() * 2 - .6, s = sp * (.3 + R()); this.add(x, y, z, { vx: Math.cos(a) * s, vy: u * s, vz: Math.sin(a) * s, ...o, size: (o.size || .1) * (.6 + R() * .8), life: (o.life || 1) * (.6 + R() * .8) }); } }
  muzzle(x, y, z, dx, dy, dz, s = 1) { this.add(x + dx * .1, y + dy * .1, z + dz * .1, { size: .34 * s, life: .05, c: [9, 6, 2.4], glow: 1 }); this.add(x + dx * .3, y + dy * .3, z + dz * .3, { vx: dx, vy: .4, vz: dz, size: .15 * s, grow: .6 * s, life: .5, a: .25, c: [.4, .4, .4] }); }
  tracer(a, b) { const s = this.shots[this.sn = (this.sn + 1) % 24]; s.a = a; s.b = b; s.t = .06; }
  dust(x, y, z, kind) { if (kind === 'car') this.burst(7, x, y, z, 3.5, { size: .035, life: .35, c: [8, 5, 2], glow: 1, g: 9 }); else if (kind === 'folk') this.burst(6, x, y, z, 1.3, { size: .09, life: .4, c: [.13, .008, .008], a: .8, g: 5 }); else { this.burst(5, x, y, z, .7, { size: .2, grow: .5, life: .7, a: .45, c: kind === 'mark' ? [.2, .16, .11] : [.36, .32, .29] }); this.burst(3, x, y, z, 3, { size: .025, life: .3, c: [.3, .27, .25], g: 9 }); } }
  smoke(x, y, z, dark = .25, size = .6, up = 1.4) { this.add(x, y, z, { vx: R() - .5, vy: up, vz: R() - .5, size, grow: size * 1.3, life: 1.4 + R(), a: .4, c: [dark, dark, dark] }); }
  fire(x, y, z, s = 1) { this.add(x + (R() - .5) * s, y, z + (R() - .5) * s, { vy: 1.6 + R(), size: .7 * s, grow: -.3, life: .5, a: .7, c: [5, 1.9, .4], glow: .9 }); }
  blast(x, y, z) {
    this.add(x, y + 1, z, { size: 11, life: .12, c: [9, 6, 3], glow: 1 }); this.burst(26, x, y + .8, z, 5, { size: 2.4, grow: 2, life: .65, a: .8, c: [6, 2.1, .45], glow: .8, drag: 3 });
    this.burst(20, x, y + 1.2, z, 3.4, { size: 2.6, grow: 2.2, life: 2.8, a: .55, c: [.06, .055, .05], drag: 1.4 }); this.burst(24, x, y + .6, z, 13, { size: .1, life: 1.1, c: [8, 4, 1], glow: 1, g: 11 });
  }
  /** Ett stycke bromsspår mellan två punkter. */
  skid(a, b, w, k) { const i = this.tn = (this.tn + 1) % this.K, dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, nx = -dz / L * w, nz = dx / L * w, A = this.tp.array, o = i * 12; [[a, 1], [a, -1], [b, -1], [b, 1]].forEach(([p, s], j) => { A[o + j * 3] = p[0] + nx * s; A[o + j * 3 + 1] = p[1] + .025; A[o + j * 3 + 2] = p[2] + nz * s; }); this.ta.array.fill(Math.min(.55, k), i * 4, i * 4 + 4); this.dirty = true; }
  begin() { for (const k in this.guns) this.guns[k].count = 0; }
  gun(k, x, y, z, yaw, pitch) { const m = this.guns[k]; if (!m || m.count >= 24 || !seen(x, y, z, 1)) return; m.setMatrixAt(m.count++, this.Mx.compose(this.V.set(x, y, z), this.Q.setFromEuler(this.E.set(0, yaw, pitch)), this.O)); }
  end() { for (const k in this.guns) flush(this.guns[k].instanceMatrix, this.guns[k].count); }
  update(dt, cam, h) {
    const P = this.aP.array, C = this.aC.array, S = this.aS.array; let n = 0; this.mat.uniforms.uH.value = h;
    for (const q of this.p) {
      if (q.t >= q.life) continue; q.t += dt; if (q.t >= q.life) continue;
      const d = Math.max(0, 1 - q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const u = q.t / q.life;
      P[n * 3] = q.x; P[n * 3 + 1] = q.y; P[n * 3 + 2] = q.z; C[n * 4] = q.c[0]; C[n * 4 + 1] = q.c[1]; C[n * 4 + 2] = q.c[2]; C[n * 4 + 3] = q.a * Math.min(1, (1 - u) * 2) * Math.min(1, u * 12 + .3); S[n * 3] = Math.max(.01, q.size + q.grow * q.t); S[n * 3 + 1] = q.glow; S[n * 3 + 2] = q.r; n++;
    }
    this.g.setDrawRange(0, n); for (const a of [this.aP, this.aC, this.aS]) flush(a, n);
    this.shots.forEach((s, i) => { s.t -= dt; this.sp.array.set(s.t > 0 ? [...s.a, ...s.b] : [0, -99, 0, 0, -99, 0], i * 6); }); this.sp.needsUpdate = true;
    if (this.dirty) { this.tp.needsUpdate = this.ta.needsUpdate = true; this.dirty = false; }
  }
}
