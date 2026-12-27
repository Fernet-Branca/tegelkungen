// Himmel: fotograferade himlar (Poly Haven, CC0) som även lyser upp världen och speglas i fönster, lack och vatten.
import * as THREE from 'three';
import { common, SKY } from './shaders.js';
import { loadTexture } from './materials.js';

// sunU: solens läge i bilden. el/az: solens höjd och väderstreck i spelet.
export const TIMES = [
  { name: 'Dag', img: 'day', sunU: .595, el: 47.9, az: 200, sun: '#fff1dc', si: 4.6, sky: 1, gnd: '#8d8a6e', env: 1.15, exp: .92, night: 0 },
  { name: 'Kväll', img: 'evening', sunU: .5999, el: 6.2, az: 300, sun: '#ff9d58', si: 3.4, sky: .55, gnd: '#7a6a58', env: 2, exp: 1.3, night: .5 },
  { name: 'Natt', img: 'night', sunU: .6245, el: 35, az: 160, sun: '#93abdc', si: 1.15, sky: .6, gnd: '#1a1f2a', env: 4.4, exp: 2.3, night: 1 },
  { name: 'Morgon', img: 'morning', sunU: .6001, el: 20.2, az: 95, sun: '#ffd2a0', si: 3.9, sky: 1, gnd: '#7d7460', env: 1.15, exp: 1, night: .1 },
];

export class Sky {
  constructor(renderer, scene) {
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { ...common, uDisc: { value: 1 }, uGnd: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 d; uniform float uDisc; uniform vec3 uGnd; ${SKY}
        void main(){
          vec3 v = normalize(d), c = skyPhoto(v, 0.);
          float s = max(dot(v, uSunDir), 0.), clear = 1. - .8 * smoothstep(.0, .2, uNight * .2);
          c += uGlow * (smoothstep(.99985, .99993, s) * 40. + pow(s, 1800.) * 4. * clear) * uDisc * step(0., v.y);
          c = mix(c, uGnd, smoothstep(0., -.06, v.y) * (1. - uDisc));
          c *= 1. + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .05; // brus döljer band i mjuka övergångar
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 24), this.mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = 9; // sist, så att bara synlig himmel räknas ut
    scene.add(this.dome);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(this.dome.geometry, this.mat));
    this.photos = {};
  }

  /** Hämtar himlen till en tid på dygnet. */
  async load(t) {
    this.photos[t.img] ??= loadTexture(`textures/sky_${t.img}.webp`, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    return this.photos[t.img];
  }

  /** Hämtar och avkodar de andra himlarna i bakgrunden, en i taget. */
  async preload(list, renderer, rest) { for (const t of list) { await rest(); renderer.initTexture(await this.load(t)); } }

  async set(t) {
    this.want = t;
    const photo = await this.load(t);
    if (this.want !== t) return false; // bytt igen under tiden
    const e = t.el * Math.PI / 180, a = t.az * Math.PI / 180;
    common.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    common.tSky.value = photo; common.uSky.value.set(t.sunU - t.az / 360 - .5, t.sky); common.uNight.value = t.night;
    common.uSunCol.value.set(t.sun).multiplyScalar(t.si);
    common.uGlow.value.set(t.sun).multiplyScalar(t.night === 1 ? .12 : 1);
    this.mat.uniforms.uGnd.value.set(t.gnd).multiplyScalar(.45);
    this.mat.uniforms.uDisc.value = 0;
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0, 1, 3000);
    old?.dispose();
    this.mat.uniforms.uDisc.value = 1;
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = t.env;
    return true;
  }
}
