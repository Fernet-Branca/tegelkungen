// Klotter på några väggar och skräp kring bänkarna. Två sammanslagna nät, alltså två ritanrop.
import * as THREE from 'three';
import { atmos } from './shaders.js';

const WORDS = ['SKPN', 'BAGIS', 'VINGAR', 'KIM', '128', 'FLATEN', 'NORR', 'ZEKE', 'MOLN', 'RUT'], COL = ['#d8d4c8', '#c23a2e', '#2d62b8', '#e2b426', '#23252a', '#3f9a5b', '#d56aa0'];

export function buildGraffiti(world, ground, benches) {
  let seed = 41; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  WORDS.forEach((w, i) => { // fem rader med två ord var, bokstäverna för hand lutade och skuggade
    g.save(); g.translate(256 + i % 2 * 512, 64 + (i >> 1) * 128); const n = w.length, s = Math.min(100, 440 / n), a = COL[i % COL.length], b = COL[(i * 3 + 4) % COL.length], fat = i % 3 !== 1;
    for (const pass of fat ? [0, 1, 2] : [2]) [...w].forEach((l, k) => { g.save(); g.translate((k - (n - 1) / 2) * s * .82, Math.sin(k * 2.1 + i) * 9); g.rotate(Math.sin(k * 3.7 + i) * .16); g.transform(1, 0, -.18, 1, 0, 0); g.font = `900 ${fat ? 104 : 84}px "Arial Black", Impact, sans-serif`; if (pass === 0) { g.strokeStyle = b; g.lineWidth = 24; g.strokeText(l, 5, 5); } else if (pass === 1) { g.strokeStyle = '#111'; g.lineWidth = 12; g.strokeText(l, 0, 0); } else if (fat) { g.fillStyle = a; g.fillText(l, 0, 0); } else { g.strokeStyle = a; g.lineWidth = 5; g.strokeText(l, 0, 0); } g.restore(); });
    g.restore(); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const pos = [], nor = [], uv = [], push = (P, N, U) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P[i]); nor.push(...N); uv.push(...U[i]); } };
  for (const b of world.buildings) {
    if (b.m || b.h < 2.4 || R() > (b.f > 2 ? .13 : .035)) continue; const q = b.r[0], n = q.length / 2; let A = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1]; }
    const i = R() * n | 0, j = (i + 1) % n, x0 = q[i * 2] / 10, z0 = -q[i * 2 + 1] / 10, x1 = q[j * 2] / 10, z1 = -q[j * 2 + 1] / 10, L = Math.hypot(x1 - x0, z1 - z0); if (L < 5) continue;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, s = A > 0 ? 1 : -1, nx = -uz * s, nz = ux * s, w = 1.5 + R() * 1.1, at = 1 + w / 2 + R() * (L - 2 - w), h = w / 4, cx = x0 + ux * at + nx * .03, cz = z0 + uz * at + nz * .03, y = Math.max(ground.height(cx + nx, cz + nz), b.b ?? -99) + .22, k = R() * 10 | 0, u = k % 2 / 2, v = 1 - ((k >> 1) + 1) / 5;
    const rx = nz * w / 2, rz = -nx * w / 2; push([[cx - rx, y, cz - rz], [cx + rx, y, cz + rz], [cx + rx, y + h, cz + rz], [cx - rx, y + h, cz - rz]], [nx, 0, nz], [[u, v], [u + .5, v], [u + .5, v + .2], [u, v + .2]]);
  }
  const mesh = (p, n, extra, mat) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); for (const [k, a, s] of extra) q.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); return new THREE.Mesh(q, mat); };
  const group = new THREE.Group(); group.add(mesh(pos, nor, [['uv', uv, 2]], atmos(new THREE.MeshStandardMaterial({ map, transparent: true, opacity: .86, depthWrite: false, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'klotter')));
  const lp = [], ln = [], lc = [], C = new THREE.Color(); for (const [bx, bz] of benches) for (let k = R() * 4 | 0; k-- > 0;) { const x = bx + (R() - .5) * 5, z = bz + (R() - .5) * 5, a = R() * 6.3, w = .03 + R() * .06, d = .04 + R() * .05, y = ground.height(x, z) + .025, X = Math.cos(a), Z = Math.sin(a), P = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q], i) => [x + p * X - q * Z, y + (i === 2 ? .03 : 0), z + p * Z + q * X]); C.set(['#dcd8cc', '#b9392e', '#c9b27a', '#4d7fb5', '#8d8d88'][R() * 5 | 0]); for (const i of [0, 2, 1, 0, 3, 2]) { lp.push(...P[i]); ln.push(0, 1, 0); lc.push(C.r, C.g, C.b); } }
  if (lp.length) group.add(mesh(lp, ln, [['color', lc, 3]], atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), 'std')));
  group.tags = Array.from({ length: pos.length / 18 }, (_, i) => [pos[i * 18], pos[i * 18 + 1], pos[i * 18 + 2], nor[i * 18], nor[i * 18 + 2]]); return group;
}
