// Fotoskannade material (Poly Haven, CC0) i två texturlager: färg, och normal + ojämnhet.
import * as THREE from 'three';
import { common } from './shaders.js';

// namn: bredd i meter som bilden täcker
const SIZE = {
  asphalt: 3, path: 4, grass: 2, forest: 3, needles: 1.5, gravel: 3, pavers: 1.8, rock: 3, brick_red: 1.4, brick_brown: 1, brick_tan: 1.5,
  brick_yellow: 2, plaster: 3.2, planks: 1.8, concrete: 2.7, tiles: 2.6, bark_pine: 1.4, bark: 1,
};
const NAMES = Object.keys(SIZE);
export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i]));

/** GLSL: lagernummer som konstanter och uppslag med färdiga derivator (fungerar inne i villkor). */
export const MAT = `
  ${NAMES.map((n, i) => `const float L_${n} = ${i}.;`).join(' ')}
  uniform mediump sampler2DArray tMat, tNor;
  const float SZ[${NAMES.length}] = float[](${NAMES.map(n => SIZE[n].toFixed(2)).join()});
  vec3 matC(float l, vec2 p, vec2 gx, vec2 gy) { float s = 1. / SZ[int(l + .5)]; return textureGrad(tMat, vec3(p * s, l), gx * s, gy * s).rgb; }
  /** xy: lutning, z: ojämnhet. */
  vec3 matN(float l, vec2 p, vec2 gx, vec2 gy) { float s = 1. / SZ[int(l + .5)]; vec3 n = textureGrad(tNor, vec3(p * s, l), gx * s, gy * s).rgb; return vec3(n.xy * 2. - 1., n.z); }
`;

export async function image(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

const bin = async (url, tick) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = new Uint8Array(await r.arrayBuffer()); tick?.(); return b; };
const drop = function () { this.onUpdate = null; for (const m of this.mipmaps) m.data = null; }; // frigör kopian i datorns minne

/** Färdigkomprimerade nivåer (tools/pack_textures.py): laddas direkt till grafikkortet utan avkodning. */
function packed(parts, px, layers, bytes, format, colorSpace) {
  const mipmaps = []; let o = 0, part = 0;
  for (let s = px; s >= 4; s >>= 1) {
    const n = (s / 4) ** 2 * bytes * layers;
    if (o >= parts[part].length) { part++; o = 0; }
    mipmaps.push({ data: parts[part].subarray(o, o + n), width: s, height: s }); o += n;
  }
  const t = layers > 1 ? new THREE.CompressedArrayTexture(mipmaps, px, px, layers, format, THREE.UnsignedByteType) : new THREE.CompressedTexture(mipmaps, px, px, format, THREE.UnsignedByteType);
  t.colorSpace = colorSpace; t.wrapS = t.wrapT = layers > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = drop;
  return t;
}

/** Laddar alla ytmaterial och lövatlasen. small: halva upplösningen. */
export async function loadMaterials(renderer, small, progress) {
  let done = 0; const E = renderer.extensions, n = NAMES.length;
  if (E.has('WEBGL_compressed_texture_s3tc') && E.has('WEBGL_compressed_texture_s3tc_srgb') && E.has('EXT_texture_compression_bptc')) {
    const total = small ? 3 : 5, tick = () => progress?.(++done / total), F = (u, big = true) => big && bin('textures/' + u, tick);
    const [d0, d1, n0, n1, f] = await Promise.all([F('mat_d_0.bin', !small), F('mat_d_1.bin'), F('mat_n_0.bin', !small), F('mat_n_1.bin'), F('foliage.bin')]), px = small ? 512 : 1024;
    common.tMat.value = packed([d0, d1].filter(Boolean), px, n, 8, THREE.RGB_S3TC_DXT1_Format, THREE.SRGBColorSpace);
    common.tNor.value = packed([n0, n1].filter(Boolean), px, n, 16, THREE.RGBA_BPTC_Format, THREE.NoColorSpace);
    return packed([f], 2048, 1, 16, THREE.RGBA_BPTC_Format, THREE.SRGBColorSpace);
  }
  // äldre grafikkort: vanliga bilder i halv upplösning
  const px = 512, stack = async (suffix, colorSpace) => {
    const data = new Uint8Array(px * px * 4 * n);
    await Promise.all(NAMES.map(async (name, i) => {
      const img = await image(`textures/${name}_${suffix}.webp`), c = document.createElement('canvas');
      c.width = c.height = px;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, px, px); img.close();
      data.set(g.getImageData(0, 0, px, px).data, i * px * px * 4);
      progress?.(++done / (2 * n));
    }));
    const t = new THREE.DataArrayTexture(data, px, px, n);
    t.colorSpace = colorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  let f;
  [common.tMat.value, common.tNor.value, f] = await Promise.all([stack('d', THREE.SRGBColorSpace), stack('n', THREE.NoColorSpace), loadTexture('textures/foliage.webp', { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 })]);
  return f;
}

/** Vanlig bild som textur, med övre vänstra hörnet i (0, 0). */
export async function loadTexture(url, o) {
  const t = new THREE.Texture(await image(url));
  t.flipY = false; Object.assign(t, o); t.needsUpdate = true;
  return t;
}
