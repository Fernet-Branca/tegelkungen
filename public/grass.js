// Gräs: tuvor runt spelaren som placeras helt i shadern. Var det växer läses ur marktexturen.
import * as THREE from 'three';
import { atmos, common } from './shaders.js';

export class Grass {
  constructor(ground, max = 70000) {
    this.ground = ground; const w = ground.w;
    const h = new THREE.DataTexture(Float32Array.from(ground.H, v => v / 100), w.nx + 1, w.ny + 1, THREE.RedFormat, THREE.FloatType); h.needsUpdate = true;
    this.u = { tMask: ground.u.tNear, tCover: ground.u.tCover, uO: ground.u.uO, tH: { value: h }, uC: { value: new THREE.Vector3() }, uW: { value: new THREE.Vector4(w.hx, w.hy, w.cell, 0) }, uR: { value: 34 }, uDir: { value: new THREE.Vector2() }, uFeet: { value: new THREE.Vector3() } };
    const g = new THREE.InstancedBufferGeometry(), p = [], nn = [], idx = [];
    for (let b = 0; b < 3; b++) { // tre strån per tuva
      const a = b * 2.1, o = p.length / 3, c = Math.cos(a), s = Math.sin(a), lean = .25 + b * .14, ht = [1, .8, .62][b];
      for (const [t, wd] of [[0, 1], [.5, .75], [1, 0]]) for (const e of t === 1 ? [0] : [-1, 1]) { p.push(c * e * wd * .011 - s * lean * t * t * .5 + s * .03 * b, t * ht, s * e * wd * .011 + c * lean * t * t * .5 + c * .03 * b); nn.push(0, 1, 0); }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setIndex(idx);
    let sd = 99; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(Float32Array.from({ length: max * 4 }, r), 4));
    this.g = g;
    const mat = atmos(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .75 }), 'grass', s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aO; uniform sampler2D tMask, tCover; uniform highp sampler2D tH; uniform vec3 uO, uC, uFeet; uniform vec4 uW; uniform float uR, uTime; uniform vec2 uDir; uniform sampler2D uNoise; varying vec3 vCol;
        float hAt(vec2 p) { vec2 f = vec2((p.x + uW.x) / uW.z, (uW.y - p.y) / uW.z); ivec2 i = ivec2(floor(f)); f -= vec2(i);
          float a = texelFetch(tH, i, 0).r, b = texelFetch(tH, i + ivec2(1, 0), 0).r, c = texelFetch(tH, i + ivec2(0, 1), 0).r, d = texelFetch(tH, i + ivec2(1), 0).r;
          return f.x > f.y ? a + (b - a) * f.x + (d - b) * f.y : a + (d - c) * f.x + (c - a) * f.y; }`)
        .replace('#include <begin_vertex>', `
        float H = uR * .8, S = H * 2.; vec2 o = uC.xz + uDir * uR * .55, w = mod(aO.xy * S - o, S) - H; float edge = max(abs(w.x), abs(w.y)) / H; w += o; float dist = length(w - uC.xz);
        vec3 m = textureLod(tMask, (w - uO.xy) / uO.z, 0.).rgb, cv = textureLod(tCover, (w + uW.xy) / (2. * uW.xy), 0.).rgb;
        float green = 1. - max(m.r, max(m.g, m.b)), forest = cv.r, tall = max(cv.g, 0.) * (1. - forest); green *= step(cv.b, .5);
        float clump = textureLod(uNoise, w * .03, 0.).r;
        float h = mix(.2, .5, tall) * (.6 + .8 * aO.z) * (.5 + clump) * (1. - .25 * forest);
        h *= step(.5, green) * step(aO.w, 1. - .7 * forest) * smoothstep(1., .72, edge);
        float ca = cos(aO.w * 40.), sa = sin(aO.w * 40.); vec3 q = position; q.xz = mat2(ca, sa, -sa, ca) * q.xz * vec2(1.);
        q.xz *= mix(1.1, 1.5, tall) * (1. + dist * .045) * step(.001, h); q.y *= h;
        float gust = textureLod(uNoise, w * .012 + uTime * vec2(.035, .02), 0.).a - .3;
        q.xz += vec2(.8, .5) * gust * position.y * position.y * h * .9 + sin(uTime * 2.7 + aO.z * 20.) * .03 * position.y * h;
        vec2 away = w - uFeet.xz; float push = smoothstep(.7, .1, length(away)) * position.y; q.xz += normalize(away + .001) * push * .22; q.y *= 1. - push * .7;
        vec3 transformed = vec3(w.x, hAt(w) - .01, w.y) + q;
        vCol = mix(mix(vec3(.082, .118, .03), vec3(.15, .15, .06), tall), vec3(.07, .1, .028), forest) * mix(.55, 1.45, position.y) * (.75 + .5 * aO.z) * mix(vec3(1.), vec3(1.25, 1.12, .8), clump * position.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * pow(max(dot(normalize(vFogW), uSunDir), 0.), 4.) * .12;');
    }, this.u);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  set(count, radius) { this.g.instanceCount = count; this.u.uR.value = radius; this.mesh.visible = count > 0; }
  update(cam, feet, yaw = 0) {
    this.mesh.visible = this.g.instanceCount > 0 && cam.y - feet.y < 12 && cam.y - this.ground.height(cam.x, cam.z) < 12;
    if (!this.mesh.visible) return;
    this.u.uDir.value.set(-Math.sin(yaw), -Math.cos(yaw)); this.u.uC.value.copy(cam); this.u.uFeet.value.copy(feet);
  }
}
