// Egen tråd som målar marken, så att bilden aldrig stannar medan det görs.
import { Painter } from './paint.js';

const get = (u, as) => fetch(u).then(r => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r[as](); });
let P, H, canvas;
const ready = Promise.all([get('data/world.json', 'json'), get('data/height.bin', 'arrayBuffer')]).then(([w, h]) => { P = new Painter(w); P.setHouses(w.buildings); H = new Uint16Array(h); });

const height = (x, z) => {
  const { hx, hy, nx, ny, cell } = P.w, S = nx + 1, fx = Math.min(Math.max((x + hx) / cell, 0), nx - 1e-6), fy = Math.min(Math.max((hy - z) / cell, 0), ny - 1e-6);
  const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * S + i;
  return ((H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + S] * (1 - u) + H[o + S + 1] * u) * v) / 100;
};

onmessage = async ({ data: { id, kind, x0, z0, w, h, k } }) => {
  try {
    await ready;
    if (kind === 'lamps') { const r = P.lamps(height); postMessage({ id, w: r.W, h: r.H, data: r.d }, [r.d.buffer]); return; }
    if (!canvas || canvas.width !== w || canvas.height !== h) canvas = new OffscreenCanvas(w, h);
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (kind === 'cover') P.cover(canvas, x0, z0, k); else P.mask(canvas, x0, z0, k, kind !== 'far');
    if (kind === 'near') { // inget gräs i husen
      const x1 = x0 + w / k, z1 = z0 + h / k;
      c.fillStyle = '#f00';
      for (const q of P.houses) if (q.b[0] < x1 && q.b[2] > x0 && q.b[1] < z1 && q.b[3] > z0) c.fill(q.p, 'evenodd');
    }
    const d = c.getImageData(0, 0, w, h).data;
    postMessage({ id, w, h, data: d }, [d.buffer]);
  } catch (e) { postMessage({ id, error: String(e) }); }
};
