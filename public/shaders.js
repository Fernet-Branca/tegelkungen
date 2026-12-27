// Gemensamt för alla shaders: brustextur, himmelsfunktion och dis som får sin färg av himlen bakom.
import * as THREE from 'three';

/** Sömlös brustextur. R: mjukt fraktalbrus, G: fint korn, B: cellmönster, A: annat fraktalbrus. */
function noiseTexture(n = 512) {
  let seed = 1234;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const fbm = (first, octaves) => {
    const out = new Float32Array(n * n);
    let amp = 1, sum = 0;
    for (let o = 0, f = first; o < octaves; o++, f *= 2, amp *= .55) {
      sum += amp;
      const g = Float32Array.from({ length: f * f }, rnd);
      for (let y = 0; y < n; y++) {
        const v = y / n * f, j = v | 0, ty = (v - j) ** 2 * (3 - 2 * (v - j)), a = j * f, b = ((j + 1) % f) * f;
        for (let x = 0; x < n; x++) {
          const u = x / n * f, i = u | 0, tx = (u - i) ** 2 * (3 - 2 * (u - i)), k = (i + 1) % f;
          out[y * n + x] += amp * ((g[a + i] * (1 - tx) + g[a + k] * tx) * (1 - ty) + (g[b + i] * (1 - tx) + g[b + k] * tx) * ty);
        }
      }
    }
    return out.map(v => Math.min(1, Math.max(0, (v / sum - .5) * 1.7 + .5)));
  };
  const A = fbm(4, 7), B = fbm(8, 6), C = 24, cells = Array.from({ length: C * C }, () => [rnd(), rnd()]), data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n * C, v = y / n * C, ci = u | 0, cj = v | 0;
    let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = cells[((cj + j + C) % C) * C + (ci + i + C) % C], d = Math.hypot(ci + i + c[0] - u, cj + j + c[1] - v);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const o = (y * n + x) * 4;
    data[o] = A[y * n + x] * 255; data[o + 1] = rnd() * 255; data[o + 2] = Math.min(1, d2 - d1) * 255; data[o + 3] = B[y * n + x] * 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Uniforms som delas av alla material. */
export const common = {
  uNoise: { value: noiseTexture() },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  tSky: { value: null },         // fotograferad himmel
  uSky: { value: new THREE.Vector2(0, 1) }, // vridning och ljusstyrka
  tMat: { value: null }, tNor: { value: null },
  tLamp: { value: null }, uLampBox: { value: new THREE.Vector2(1, 1) }, // gatlyktornas ljus sett uppifrån
  uWet: { value: 0 }, uOver: { value: 0 }, // blöt mark och mulen himmel
  uHaze: { value: .0011 },
  uNear: { value: 90 },          // så långt räcker detaljerade träd
};

export const SKY = `
  uniform vec3 uSunDir, uSunCol, uGlow; uniform float uTime, uNight, uOver; uniform sampler2D uNoise, tSky; uniform vec2 uSky;
  vec3 skyPhoto(vec3 v, float lod) {
    vec2 q = vec2(atan(v.x, -v.z) / 6.2831853 + .5 + uSky.x, (.5 - asin(clamp(v.y, -.05, 1.)) / 3.14159265) / .52);
    vec3 c = textureLod(tSky, q, lod).rgb; c = c * c * 6. * uSky.y;
    if (uOver > 0.) { vec3 g = textureLod(tSky, vec2(q.x, .55), 6.).rgb; g = g * g * 6. * uSky.y; float l = dot(g, vec3(.3, .5, .2)), n = texture2D(uNoise, v.xz / (abs(v.y) + .25) * .06 + uTime * .0006).r; c = mix(c, l * vec3(.8, .86, .95) * (.95 + .7 * n) * (2.1 - uNight), uOver); }
    return c;
  }
  /** Mjuk himmelsfärg, för disen. */
  vec3 skyColor(vec3 v) { return min(skyPhoto(normalize(vec3(v.x, max(v.y, .035), v.z)), 5.5), vec3(.8, .74, .72)); }`;

/** Ljus från gatlyktorna i en punkt i världen. Texturen har ljus i r och markhöjd (m) i g. */
const LAMPS = `
  uniform sampler2D tLamp; uniform vec2 uLampBox;
  vec3 lampGlow(vec3 p) {
    if (uNight < .3) return vec3(0.);
    vec2 l = texture2D(tLamp, (p.xz + uLampBox) / (2. * uLampBox)).rg; float h = max(0., p.y - l.g * 80.);
    return vec3(1., .72, .4) * l.r * exp(-h * .16) * 1.5 * uNight;
  }`;

const FOG_VERT = 'varying vec3 vFogW;';
const FOG_FRAG = `varying vec3 vFogW; uniform float uHaze, uWet; ${SKY} ${LAMPS}`;

/** Ger ett inbyggt material gemensam dis och uniforms, och låter patch(shader) ändra resten. */
export function atmos(mat, key, patch, uniforms) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, common, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <fog_pars_vertex>', FOG_VERT)
      .replace('#include <fog_vertex>', 'vFogW = transpose(mat3(viewMatrix)) * mvPosition.xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', FOG_FRAG)
      .replace('#include <fog_fragment>', `{
        float d = length(vFogW); vec3 v = vFogW / d;
        // disen ligger tätast nära marken
        float f = 1. - exp(-pow(d * uHaze, 1.35) * mix(1., .45, smoothstep(0., .35, abs(v.y))));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(vec3(v.x, max(v.y, .0), v.z)), f);
      }`);
    patch?.(s);
    if (mat.isMeshStandardMaterial && !['grass', 'träd', 'manniska'].includes(key)) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `if (uWet > .01) { // blött: mörkare, blankare och med pölar
      vec3 wn = transpose(mat3(viewMatrix)) * normal, wp = vFogW + cameraPosition; float up = smoothstep(.35, .9, wn.y)${key === 'mark' ? ' * (1. - .85 * green)' : ''}, pud = ${key === 'mark' ? "smoothstep(.55, .62, texture2D(uNoise, wp.xz * .045).r) * smoothstep(.95, .985, wn.y) * (1. - smoothstep(.2, .6, green))" : '0.'};
      diffuseColor.rgb *= 1. - uWet * (.28 * up + .22 * pud + .08); roughnessFactor = mix(roughnessFactor, mix(roughnessFactor * .55, .04, pud), uWet * ${key === 'mark' ? 'up' : 'max(up, .35)'}); if (pud > .01) normal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, pud * uWet)); }
      #include <lights_physical_fragment>`);
    if (mat.isMeshStandardMaterial) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += lampGlow(vFogW + cameraPosition) * diffuseColor.rgb;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Ytnormal ur en höjdfunktion, i skärmrymd. */
export const BUMP = `
  vec3 bumpNormal(vec3 n, vec3 p, float h) {
    vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g + 1e-9 * n);
  }`;

export const DITHER = `
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(.06711056, .00583715)))); }`;

/** Vanligt fysikaliskt material med gemensam dis. */
export const std = o => atmos(new THREE.MeshStandardMaterial({ roughness: .85, ...o }), 'std');
