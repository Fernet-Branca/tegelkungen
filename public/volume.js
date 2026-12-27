// Ljus som syns i luften (käglor under gatlyktorna och från strålkastare) och småpartiklar: avgaser, ånga ur
// brunnar, vattenstänk, löv och nattfjärilar.
import * as THREE from 'three';
import { common } from './shaders.js';
import { SPEC } from './drive.js';

const R = Math.random, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Kägla med spetsen i origo, riktad längs -y. aT går från 0 vid ljuskällan till 1 längst bort. */
function cone(len, r0, r1, sides = 18) {
  const g = new THREE.CylinderGeometry(r0, r1, len, sides, 6, true).translate(0, -len / 2, 0);
  const p = g.attributes.position, t = new Float32Array(p.count); for (let i = 0; i < p.count; i++) t[i] = -p.getY(i) / len;
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1)); g.deleteAttribute('uv'); return g;
}
function join(list) {
  const P = [], N = [], T = [];
  for (const g of list) { const q = g.toNonIndexed(); P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); T.push(...q.attributes.aT.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); return g;
}
function glowing(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uC: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute float aT; varying float vT, vF, vD; void main() { vT = aT; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vec3 n = normalize(mat3(modelViewMatrix * instanceMatrix) * normal);
      vF = abs(dot(n, normalize(-p.xyz))); vD = -p.z; gl_Position = projectionMatrix * p; }`,
    // mjuk i kanterna, avtar bort från källan, och tonas ut när man står inne i den
    fragmentShader: `uniform float uK; uniform vec3 uC; varying float vT, vF, vD; void main() { float a = uK * vF * vF * pow(clamp(1. - vT, 0., 1.), 1.5) * smoothstep(1., 7., vD) * (1. - smoothstep(70., 130., vD)); gl_FragColor = vec4(uC * a, 1.); }`,
  });
}

export class Volume {
  constructor(g) {
    this.g = g; this.group = new THREE.Group(); this.M = new THREE.Matrix4(); this.L = new THREE.Matrix4(); this.V = new THREE.Vector3(); this.t = 0; this.near = []; this.vents = new Map(); this.list = [];
    this.lamp = new THREE.InstancedMesh(cone(5.3, .16, 2.5), glowing('#ffcf8a'), 48);
    const beam = z => cone(9, .08, 1.7, 14).rotateZ(Math.PI / 2 - .09).translate(0, 0, z);
    this.head = new THREE.InstancedMesh(join([beam(-.62), beam(.62)]), glowing('#dfe8ff'), 48);
    for (const m of [this.lamp, this.head]) { m.count = 0; m.frustumCulled = false; m.renderOrder = 8; this.group.add(m); }
  }

  /** Lyktorna närmast spelaren. */
  lamps() {
    const g = this.g, out = [], me = g.pos;
    // armen pekar åt stolpens +z, lampan sitter 0,9 m ut
    this.heads ||= (g.props.lampAt || []).map(([x, z, a]) => [x + Math.sin(a) * .9, g.ground.height(x, z) + 5.28, z + Math.cos(a) * .9]);
    for (const h of this.heads) { const d = Math.abs(h[0] - me.x) + Math.abs(h[2] - me.z); if (d < 130) out.push([d, h]); }
    return out.sort((a, b) => a[0] - b[0]).slice(0, 48).map(q => q[1]);
  }

  update(dt) {
    const g = this.g, me = g.pos, rain = g.city.weather.rain, night = common.uNight.value, fx = g.fx, inside = g.indoors || g.rooms.cur;
    // ljuskäglorna syns mer när det regnar
    const k = inside ? 0 : night * (.16 + rain * .22);
    this.lamp.material.uniforms.uK.value = k; this.head.material.uniforms.uK.value = inside ? 0 : g.life.lights ? k * .8 + .02 : rain * .05;
    this.lamp.visible = k > .005; this.head.visible = this.head.material.uniforms.uK.value > .005;
    if ((this.t -= dt) < 0) { this.t = .5; if (this.lamp.visible) { this.list = this.lamps(); this.list.forEach((h, i) => this.lamp.setMatrixAt(i, this.M.makeTranslation(h[0], h[1], h[2]))); this.lamp.count = this.list.length; this.lamp.instanceMatrix.needsUpdate = true; } }
    const cars = g.life.near(me.x, me.z, 70, this.near);
    let n = 0;
    for (const c of cars) {
      if (c.dead || c.boomed || !SPEC[c.k]) continue;
      const half = SPEC[c.k].half, fxd = Math.cos(c.yaw), fzd = -Math.sin(c.yaw), driven = g.life.cars.includes(c) || c === g.car;
      if (!driven) continue;
      if (this.head.visible && n < 48) { this.M.makeRotationY(c.yaw).setPosition(c.x + fxd * half, c.y + .68, c.z + fzd * half); this.head.setMatrixAt(n++, this.M); }
      // avgaser: tydligast när bilen står stilla eller drar på
      if (!inside && R() < dt * (Math.abs(c.v) < 1.5 ? 7 : 3) * (night > .3 || rain > .2 ? 1.5 : .8) && !SPEC[c.k].two) fx.add(c.x - fxd * (half + .1), c.y + .36, c.z - fzd * (half + .1), { vx: -fxd * .8, vy: .25, vz: -fzd * .8, size: .16, grow: .55, life: 1.3, a: .2 + rain * .1, c: [.5, .52, .55], drag: 1.2 });
    }
    this.head.count = n; this.head.instanceMatrix.needsUpdate = true;
    if (inside) return;
    const around = r => { const a = R() * 6.283, d = Math.sqrt(R()) * r; return [me.x + Math.cos(a) * d, me.z + Math.sin(a) * d]; };
    // ånga ur brunnar: samma brunnar varje gång, syns i kyla och regn
    const cold = night > .05 || rain > .1;
    if (cold) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const cx = Math.floor(me.x / 45) + i, cz = Math.floor(me.z / 45) + j, key = cx * 4096 + cz; let v = this.vents.get(key);
      if (v === undefined) { const x = (cx + ((Math.sin(key * 12.9898) * 43758.5453) % 1 + 1) % 1) * 45, z = (cz + ((Math.sin(key * 78.233) * 43758.5453) % 1 + 1) % 1) * 45; v = g.surface(x, z) === 'hard' && !g.indoor(x, z) ? [x, g.ground.height(x, z), z] : null; this.vents.set(key, v); }
      if (v && R() < dt * 9) fx.add(v[0] + (R() - .5) * .5, v[1] + .05, v[2] + (R() - .5) * .5, { vx: (R() - .5) * .3, vy: .7 + R() * .5, vz: (R() - .5) * .3, size: .35, grow: .7, life: 2.6, a: .17, c: [.55, .56, .6] });
    }
    // regnet studsar mot marken
    if (rain > .15) for (let n = rain * 90 * dt + R(); n >= 1; n--) { const [x, z] = around(14); if (!g.indoor(x, z)) fx.add(x, g.ground.height(x, z) + .03, z, { vy: .9, size: .05, grow: .25, life: .22, a: .35, c: [.6, .68, .8], g: 7 }); }
    // löv som blåser om dagen
    if (night < .5 && R() < dt * 2.5) { const [x, z] = around(22); if (g.trees.count(x, z) > 6) fx.add(x, g.ground.height(x, z) + 3 + R() * 3, z, { vx: 1 + R(), vy: -.5 - R() * .4, vz: (R() - .5) * 1.2, size: .07, life: 6, a: .95, c: R() < .5 ? [.16, .25, .05] : [.35, .2, .04] }); }
    // nattfjärilar kring lyktorna
    if (night > .5 && rain < .1) for (const h of this.list.slice(0, 5)) if (R() < dt * 8) fx.add(h[0] + (R() - .5) * .7, h[1] - .2 - R() * .5, h[2] + (R() - .5) * .7, { vx: (R() - .5) * 1.8, vy: (R() - .5) * 1.4, vz: (R() - .5) * 1.8, size: .03, life: .5, a: .9, c: [1.6, 1.3, .8], glow: .7 });
  }
}
