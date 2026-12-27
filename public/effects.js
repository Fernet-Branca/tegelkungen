// Efterbehandling: skuggning i hörn och springor, solstrålar, överstrålning, tonmappning och färg.
import * as THREE from 'three';
import { common } from './shaders.js';

const VERT = 'varying vec2 uv_; void main(){ uv_ = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

const AO = { format: THREE.RGBAFormat, type: THREE.HalfFloatType };

export class Effects {
  constructor(renderer) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    this.quad.frustumCulled = false;
    this.cam = new THREE.Camera();
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: 'varying vec2 uv_;\n' + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])),
    });
    this.ao = pass(`uniform sampler2D tD; uniform mat4 uInv; uniform vec4 uP; uniform vec2 uPx; uniform float uN;
      vec3 at(vec2 u) { vec4 p = uInv * vec4(u * 2. - 1., texture2D(tD, u).r * 2. - 1., 1.); return p.xyz / p.w; }
      void main(){
        if (texture2D(tD, uv_).r >= 1.) { gl_FragColor = vec4(1., 0., 0., 1.); return; }
        vec3 p = at(uv_), l = at(uv_ - vec2(uPx.x, 0.)), r = at(uv_ + vec2(uPx.x, 0.)), d = at(uv_ - vec2(0., uPx.y)), u = at(uv_ + vec2(0., uPx.y));
        vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p;
        vec3 n = normalize(cross(dx, dy));
        float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, occ = 0.;
        const float R = 1.3;
        float rad = min(R * uP.x / -p.z, .22);
        for (int i = 0; i < 14; i++) {
          if (float(i) >= uN) break;
          float k = (float(i) + .5) / uN, t = a + float(i) * 2.39996;
          vec2 o = vec2(cos(t) * uP.y, sin(t)) * rad * k;
          vec3 v = at(uv_ + o) - p; float dd = dot(v, v);
          occ += max(0., dot(v, n) / sqrt(dd + 1e-4) - .12) * smoothstep(R * R * 2.2, 0., dd);
        }
        float ao = clamp(1. - occ / uN * 2.6, 0., 1.);
        gl_FragColor = vec4(mix(ao, 1., smoothstep(90., 220., -p.z)), -p.z, 0., 1.);
      }`, { tD: null, uInv: new THREE.Matrix4(), uP: new THREE.Vector4(), uPx: new THREE.Vector2(), uN: 14 });
    this.blur = pass(`uniform sampler2D tA; uniform vec2 uDir;
      void main(){ vec2 c = texture2D(tA, uv_).rg; float s = c.r, w = 1.;
        for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = texture2D(tA, uv_ + uDir * float(i)).rg;
          float k = exp(-abs(q.g - c.g) / (.04 * c.g + .05)); s += q.r * k; w += k; }
        gl_FragColor = vec4(s / w, c.g, 0., 1.); }`, { tA: null, uDir: new THREE.Vector2() });
    this.down = pass(`uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst;
      vec3 g(vec2 o) { vec3 c = min(texture2D(tC, uv_ + o * uPx).rgb, vec3(30.)); if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1., 2.4, l) / (1. + l * .12); } return c; }
      void main(){ gl_FragColor = vec4(g(vec2(0)) * .25 + (g(vec2(-1)) + g(vec2(1)) + g(vec2(1, -1)) + g(vec2(-1, 1))) * .1875, 1.); }`, { tC: null, uPx: new THREE.Vector2(), uFirst: 0 });
    this.up = pass(`uniform sampler2D tC, tB; uniform vec2 uPx;
      void main(){ vec3 s = vec3(0.);
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture2D(tC, uv_ + vec2(i, j) * uPx).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.);
        gl_FragColor = vec4(texture2D(tB, uv_).rgb + s / 16. * .85, 1.); }`, { tC: null, tB: null, uPx: new THREE.Vector2() });
    this.rays = pass(`uniform sampler2D tD, tC; uniform vec2 uSun; uniform float uAsp;
      void main(){ vec2 d = (uSun - uv_) / 28.; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        vec2 u = uv_ + d * j; float s = 0., w = 1.;
        for (int i = 0; i < 28; i++) { vec2 q = clamp(u, 0., 1.);
          float near = smoothstep(.65, .0, length((q - uSun) * vec2(uAsp, 1.)));
          s += step(1., texture2D(tD, q).r) * near * w; w *= .965; u += d; }
        gl_FragColor = vec4(s / 28.); }`, { tD: null, tC: null, uSun: new THREE.Vector2(), uAsp: 1 });
    this.final = pass(`uniform sampler2D tC, tA, tB, tR; uniform float uExp, uAo, uRay, uSeed, uBloom, uSharp; uniform vec2 uPx; uniform vec3 uRayCol;
      vec3 aces(vec3 x) {
        x = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * x;
        x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081);
        return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * x, 0., 1.);
      }
      uniform vec4 uTrip; uniform float uT, uDead;
      void main(){
        vec2 uv_ = vUv0; if (uTrip.x > 0.) { vec2 k = vUv0 - .5; uv_ = clamp(vUv0 + uTrip.x * vec2(sin(vUv0.y * 9. + uT * 1.7), cos(vUv0.x * 8. + uT * 1.3)) * .009 * (1. + dot(k, k)), .001, .999); }
        vec3 c = texture2D(tC, uv_).rgb;
        if (uTrip.w > .01) { vec2 k = uv_ - vec2(.5, .47); float l = dot(k, k); k *= uTrip.w * .055 * smoothstep(.03, .3, l); for (int i = 1; i < 5; i++) c += texture2D(tC, uv_ - k * float(i)).rgb; c /= 5.; } // fartoskärpa mot kanterna
        if (uTrip.y > 0.) { vec2 k = (uv_ - .5) * uTrip.y * .02; for (int i = 1; i < 5; i++) c += texture2D(tC, uv_ - k * float(i)).rgb + texture2D(tC, uv_ + vec2(k.y, k.x) * float(i) * .6).rgb; c /= 9.; }
        if (uSharp > 0.) { // skärper upp när världen ritas i lägre upplösning
          vec3 s = texture2D(tC, uv_ + vec2(uPx.x, 0.)).rgb + texture2D(tC, uv_ - vec2(uPx.x, 0.)).rgb + texture2D(tC, uv_ + vec2(0., uPx.y)).rgb + texture2D(tC, uv_ - vec2(0., uPx.y)).rgb;
          c = max(c + clamp((c - s * .25) * uSharp, -c * .3, c * .3), 0.);
        }
        if (uAo > .5) { float a = texture2D(tA, uv_).r; c *= mix(vec3(a), vec3(1.), .12 + .1 * c / (c + .5)); }
        c += texture2D(tB, uv_).rgb * uBloom;
        c += uRayCol * texture2D(tR, uv_).r * uRay;
        c = aces(c * uExp * 1.15);
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(vec3(l), c, .93);
        c = mix(c * vec3(.97, 1., 1.045), c * vec3(1.02, 1.005, .975), smoothstep(.1, .75, l));
        if (uTrip.z != 0. || uDead > 0.) { float g = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(g), c, 1. + uTrip.z - uDead * .9), 0.); if (uTrip.z > 0.) c *= 1. + uTrip.z * .25 * vec3(sin(uT * .8), sin(uT * .8 + 2.), sin(uT * .8 + 4.)); }
        vec2 q = uv_ - .5; c *= 1. - dot(q, q) * .34;
        c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
        c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
        gl_FragColor = vec4(c, 1.);
      }`, { tC: null, tA: null, tB: null, tR: null, uExp: 1, uAo: 0, uRay: 0, uSeed: 0, uBloom: .16, uSharp: 0, uPx: new THREE.Vector2(), uRayCol: new THREE.Color(), uTrip: new THREE.Vector4(), uT: 0, uDead: 0 });
    this.final.fragmentShader = this.final.fragmentShader.replace('varying vec2 uv_;', 'varying vec2 vUv0;'); this.final.vertexShader = VERT.replaceAll('uv_', 'vUv0');
    this.targets = [];
    this.exposure = 1;
    this.sunP = new THREE.Vector4();
  }

  /** Byter bara storlek på det som ändrats, w och h är den upplösning världen ritas i. */
  setSize(w, h, q) {
    if (this.q === q && this.w === w && this.h === h) return;
    this.q = q; this.w = w; this.h = h;
    for (const t of this.targets) { t.depthTexture?.dispose(); t.dispose(); }
    // 11+11+10 bitar räcker till ljus utan genomskinlighet och är hälften så tungt som 16 bitar per kanal
    const make = (k, o = {}) => {
      const t = new THREE.WebGLRenderTarget(Math.max(1, w * k | 0), Math.max(1, h * k | 0), { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, depthBuffer: false, ...o });
      this.targets.push(t);
      return t;
    }, R8 = { format: THREE.RedFormat, type: THREE.UnsignedByteType };
    this.targets = [];
    this.main = make(1, { depthBuffer: true, samples: q.msaa });
    this.main.depthTexture = new THREE.DepthTexture(this.main.width, this.main.height, THREE.UnsignedIntType);
    this.a = make(.5, AO); this.b = make(.5, AO);
    this.ray = make(.25, R8);
    this.mips = [.5, .25, .125, .0625, .03125].map(k => make(k));
    this.ups = [.5, .25, .125, .0625].map(k => make(k));
  }

  /** Rus och bakrus: svaj, suddighet, färger. */
  trip(b, t, dead, speed = 0) { const u = this.final.uniforms; u.uTrip.value.set(b.wobble || 0, b.blur || 0, b.color || 0, speed); u.uT.value = t; u.uDead.value += ((dead || 0) - u.uDead.value) * .04; if (u.uDead.value < .01) u.uDead.value = 0; }

  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.quad, this.cam);
  }

  render(scene, camera) {
    const { r, main, q } = this, px = (m, t) => m.uniforms.uPx.value.set(1 / t.width, 1 / t.height);
    this.perf?.gpuStart('världen');
    r.setRenderTarget(main);
    r.render(scene, camera);
    this.perf?.gpuEnd(); this.perf?.gpuStart('efterbehandling');
    this.stats = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    if (q.ao) {
      const u = this.ao.uniforms, f = .5 / Math.tan(camera.fov * Math.PI / 360);
      u.uN.value = q.ao; u.tD.value = main.depthTexture; u.uInv.value.copy(camera.projectionMatrixInverse); u.uP.value.set(f, 1 / camera.aspect, 0, 0);
      px(this.ao, main);
      this.pass(this.ao, this.a);
      this.blur.uniforms.tA.value = this.a.texture; this.blur.uniforms.uDir.value.set(1 / this.a.width, 0); this.pass(this.blur, this.b);
      this.blur.uniforms.tA.value = this.b.texture; this.blur.uniforms.uDir.value.set(0, 1 / this.a.height); this.pass(this.blur, this.a);
    }
    let src = main;
    this.mips.forEach((t, i) => { this.down.uniforms.tC.value = src.texture; this.down.uniforms.uFirst.value = i ? 0 : 1; px(this.down, src); this.pass(this.down, t); src = t; });
    for (let i = this.ups.length - 1; i >= 0; i--) { this.up.uniforms.tC.value = src.texture; this.up.uniforms.tB.value = this.mips[i].texture; px(this.up, src); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    const s = this.sunP.set(...common.uSunDir.value.toArray(), 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    const F = this.final.uniforms, x = s.x / s.w * .5 + .5, y = s.y / s.w * .5 + .5;
    const vis = q.rays && s.w > 0 ? Math.max(0, 1 - Math.max(0, Math.abs(x - .5) - .5, Math.abs(y - .5) - .5) / .5) * Math.min(1, s.w * 2) : 0;
    if (vis > 0) {
      const u = this.rays.uniforms;
      u.tD.value = main.depthTexture; u.uSun.value.set(x, y); u.uAsp.value = camera.aspect;
      this.pass(this.rays, this.ray);
    }
    F.tC.value = main.texture; F.tA.value = this.a.texture; F.tB.value = src.texture; F.tR.value = this.ray.texture;
    F.uAo.value = q.ao ? 1 : 0; F.uRay.value = vis * .75; F.uRayCol.value.copy(common.uGlow.value); F.uExp.value = this.exposure; F.uSharp.value = this.sharp || 0; F.uPx.value.set(1 / main.width, 1 / main.height); F.uSeed.value = performance.now() % 97;
    this.pass(this.final, null);
    this.perf?.gpuEnd();
  }
}
