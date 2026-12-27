// Målar kartans vektordata: ytmasker till marken och den färgade översiktskartan. Används både i spelet och i målartråden.
const VEHICLE = new Set(['motorway', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const RANK = ['path', 'track', 'footway', 'steps', 'unknown', 'cycleway', 'pedestrian', 'service', 'living_street',
  'residential', 'unclassified', 'tertiary', 'secondary', 'motorway'];
const AREA = {
  lot: '#6f8a4c', industrial: '#8b8a80', school: '#8f8d7a', cemetery: '#6c8f4c', allotment: '#76904a', grass: '#7a9a4e',
  meadow: '#92a055', forest: '#4b6033', wetland: '#67784a', rock: '#8d8b86', playground: '#c4ab7c', pitch: '#6f9150',
  flower: '#a9718a', plaza: '#a89c90', parking: '#63656a',
};
const BASE = '#68824a';

/** Kartans ytor och vägar som färdiga ritbanor. */
export class Painter {
  constructor(world) {
    this.w = world;
    const path = (flat, close, p = new Path2D(), b = [1e9, 1e9, -1e9, -1e9]) => {
      for (let i = 0; i < flat.length; i += 2) {
        const x = flat[i] / 10, z = -flat[i + 1] / 10;
        i ? p.lineTo(x, z) : p.moveTo(x, z);
        b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z);
      }
      if (close) p.closePath();
      return { p, b };
    };
    const poly = r => { let o = path(r[0], true); for (const h of r.slice(1)) path(h, true, o.p, o.b); return o; };
    this.areas = this.w.areas.map(a => ({ ...a, b8: a.b, ...poly(a.r) })); // b8: planens fyra hörn
    this.waters = this.w.water.map(a => poly(a.r));
    this.streams = this.w.streams.map(s => path(s.p));
    this.roads = this.w.roads.map(r => ({ ...r, ...path(r.p), p_: r.p.map((v, i) => (i % 2 ? -v : v) / 10), width: this.w.widths[r.k] }))
      .sort((a, b) => RANK.indexOf(a.k) - RANK.indexOf(b.k));
    // rutor på parkeringarna, efter bilarnas lägen
    const t = new OffscreenCanvas(1, 1).getContext('2d'), lots = this.areas.filter(a => a.k === 'parking'), cars = this.w.cars;
    this.bays = [];
    for (let i = 0; i < cars.length; i += 3) {
      const x = cars[i], z = -cars[i + 1];
      if (lots.some(a => x > a.b[0] && x < a.b[2] && z > a.b[1] && z < a.b[3] && t.isPointInPath(a.p, x, z, 'evenodd'))) this.bays.push([x, z, cars[i + 2]]);
    }
    // övergångsställen vänds efter närmaste bilväg
    this.zebras = (this.w.props.crossing || []).map(([x, y]) => {
      let best = [6];
      for (const r of this.roads) if (VEHICLE.has(r.k)) for (let i = 0; i + 3 < r.p_.length; i += 2) {
        const [d, , , dx, dz] = segDist(x, -y, r.p_, i);
        if (d < best[0]) best = [d, dx, dz, r.width];
      }
      return best.length > 1 && { x, z: -y, dx: best[1], dz: best[2], w: best[3] };
    }).filter(Boolean);
  }

  /** Ytskikt: rött asfalt, grönt grus, blått plattor, rött+grönt sand, rött+blått kantsten, grönt+blått kulbana, vitt linjer. Svart är växtlighet. */
  mask(canvas, x0, z0, k, fine = false) {
    const c = canvas.getContext('2d'), x1 = x0 + canvas.width / k, z1 = z0 + canvas.height / k;
    const ASPH = '#f00', GRUS = '#0f0', PAVE = '#00f', SAND = '#ff0', KERB = '#f0f', COURT = '#0ff', LINE = '#fff';
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    c.lineJoin = 'round'; c.setLineDash([]);
    const vis = o => o.b[0] < x1 + 10 && o.b[2] > x0 - 10 && o.b[1] < z1 + 10 && o.b[3] > z0 - 10;
    const FILL = { industrial: ASPH, school: '#070', playground: SAND, flower: '#0b0', plaza: PAVE, parking: ASPH };
    for (const a of this.areas) if (vis(a)) {
      const hard = a.k === 'pitch' && /basket|tennis|skate|multi/.test(a.s), col = hard ? COURT : FILL[a.k] || '#000';
      c.fillStyle = col; c.fill(a.p, 'evenodd');
      if (a.k === 'pitch' && a.b8) this.pitch(c, a, hard, LINE, SAND);
      if (fine && ['parking', 'playground', 'plaza'].includes(a.k)) { c.strokeStyle = KERB; c.lineWidth = .16; c.stroke(a.p); }
    }
    c.fillStyle = SAND; c.strokeStyle = SAND;
    c.lineWidth = 1.2; for (const s of this.streams) if (vis(s)) c.stroke(s.p);
    c.lineWidth = 2; for (const s of this.waters) if (vis(s)) { c.fill(s.p, 'evenodd'); c.stroke(s.p); }
    const roads = this.roads.filter(vis), line = (r, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.stroke(r.p); };
    c.lineCap = 'butt';
    for (const r of roads) if (r.g || r.k === 'path' || r.k === 'track') { line(r, '#070', r.width + .5); line(r, r.k === 'path' ? '#0c0' : GRUS, r.width * .8); }
    for (const r of roads) if (VEHICLE.has(r.k) && !r.g) line(r, r.k === 'motorway' ? '#0a0' : KERB, r.width + (r.k === 'motorway' ? 2 : .3));
    c.lineCap = 'round';
    for (const r of roads) if (!r.g && r.k !== 'path' && r.k !== 'track') line(r, r.k === 'steps' ? KERB : r.k === 'pedestrian' ? PAVE : ASPH, r.width);
    if (!fine) return;
    c.lineCap = 'butt';
    for (const r of roads) {
      if (r.k === 'steps') { c.setLineDash([.04, .32]); line(r, ASPH, r.width); }
      if (r.k === 'motorway') { c.setLineDash([3, 9]); line(r, LINE, .15); }
      if (r.k === 'tertiary' || r.k === 'secondary') { c.setLineDash([3, 3]); line(r, LINE, .12); }
      if (r.k === 'cycleway' && r.width > 2.4) { c.setLineDash([1, 2]); line(r, LINE, .08); }
    }
    c.setLineDash([]);
    c.strokeStyle = LINE; c.lineWidth = .1; c.beginPath();
    for (const [x, z, a] of this.bays) if (x > x0 - 9 && x < x1 + 9 && z > z0 - 9 && z < z1 + 9) for (const s of [-1.27, 1.27]) for (const e of [-2.5, 2.5])
      c[e < 0 ? 'moveTo' : 'lineTo'](x + Math.cos(a) * e + Math.sin(a) * s, z - Math.sin(a) * e + Math.cos(a) * s);
    c.stroke();
    c.fillStyle = LINE;
    for (const q of this.zebras) {
      if (q.x < x0 - 9 || q.x > x1 + 9 || q.z < z0 - 9 || q.z > z1 + 9) continue;
      c.save(); c.translate(q.x, q.z); c.rotate(Math.atan2(q.dz, q.dx));
      for (let v = -q.w / 2 + .3; v < q.w / 2 - .3; v += 1) c.fillRect(-1.5, v, 3, .5);
      c.restore();
    }
  }

  /** Växtlighet i grov upplösning: rött skog, grönt högt gräs, blått berg i dagen. */
  cover(canvas, x0, z0, k) {
    const c = canvas.getContext('2d'), COL = { forest: '#f00', meadow: '#0f0', wetland: '#0f0', rock: '#00f' };
    c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    for (const a of this.areas) { c.fillStyle = COL[a.k] || '#000'; if (a.k !== 'lot') c.fill(a.p, 'evenodd'); }
  }

  /** Ljuskarta: hur starkt gatlyktorna lyser i varje punkt. */
  lamps(height, W = 2048) {
    const world = this.w;
    const H = Math.round(W * world.hy / world.hx), k = W / (2 * world.hx), d = new Uint8Array(W * H * 2), R = 15;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) d[(j * W + i) * 2 + 1] = height((i + .5) / k - world.hx, (j + .5) / k - world.hy) / 80 * 255;
    for (const [x, y] of world.props.lamp) for (let j = Math.floor((-y + world.hy - R) * k); j < (-y + world.hy + R) * k; j++) for (let i = Math.floor((x + world.hx - R) * k); i < (x + world.hx + R) * k; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const q = Math.hypot((i + .5) / k - world.hx - x, (j + .5) / k - world.hy + y), o = (j * W + i) * 2;
      if (q < R) d[o] = Math.min(255, d[o] + 210 / (1 + (q / 4.5) ** 2) * (1 - q / R));
    }
    return { d, W, H };
  }

  /** Enkla färger till kartan. */
  paint(canvas, x0, z0, k) {
    const c = canvas.getContext('2d'), x1 = x0 + canvas.width / k, z1 = z0 + canvas.height / k;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = BASE;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    c.lineJoin = 'round';
    const vis = o => o.b[0] < x1 + 10 && o.b[2] > x0 - 10 && o.b[1] < z1 + 10 && o.b[3] > z0 - 10;
    for (const a of this.areas) if (vis(a)) {
      const hard = a.k === 'pitch' && /basket|tennis|skate|multi/.test(a.s);
      c.fillStyle = hard ? '#9a5f4c' : AREA[a.k];
      c.fill(a.p, 'evenodd');
      if (a.k === 'playground') { c.strokeStyle = '#7d6a4c'; c.lineWidth = 0.4; c.stroke(a.p); }
    }
    c.strokeStyle = '#4d6b70'; c.lineWidth = 1.6;
    for (const s of this.streams) if (vis(s)) c.stroke(s.p);
    c.fillStyle = '#4a5140';
    for (const s of this.waters) if (vis(s)) { c.fill(s.p, 'evenodd'); c.strokeStyle = '#8d8460'; c.lineWidth = 2; c.stroke(s.p); }
    const roads = this.roads.filter(vis);
    c.lineCap = 'butt';
    for (const r of roads) {
      if (r.g || r.k === 'path') continue;
      c.strokeStyle = VEHICLE.has(r.k) ? '#a09d96' : '#8a8a74';
      c.lineWidth = r.width + (VEHICLE.has(r.k) ? 0.6 : 0.3);
      c.stroke(r.p);
    }
    c.lineCap = 'round';
    for (const r of roads) {
      c.strokeStyle = r.k === 'path' ? '#8a7551' : r.g ? '#a0906f' : r.k === 'steps' ? '#9b958c' : r.k === 'pedestrian' ? '#a3968a'
        : VEHICLE.has(r.k) ? (r.k === 'service' ? '#66686b' : '#595b5f') : '#77777a';
      c.lineWidth = r.width;
      c.stroke(r.p);
    }
  }

  pitch(c, a, hard, line, sand) {
    const q = [0, 1, 2, 3].map(i => [a.b8[i * 2] / 10, -a.b8[i * 2 + 1] / 10]);
    let [A, B, , D] = q, L = Math.hypot(B[0] - A[0], B[1] - A[1]), W = Math.hypot(D[0] - A[0], D[1] - A[1]);
    if (/base|soft/.test(a.s)) {
      c.save(); c.clip(a.p, 'evenodd'); c.fillStyle = sand;
      c.beginPath(); c.arc((A[0] + q[2][0]) / 2, (A[1] + q[2][1]) / 2, Math.min(L, W) * 0.28, 0, 7); c.fill();
      c.restore(); return;
    }
    c.save();
    c.translate(A[0], A[1]);
    let ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
    const flip = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) < 0 ? -1 : 1;
    c.rotate(ang); c.scale(1, flip);
    if (W > L) { c.translate(L / 2, W / 2); c.rotate(Math.PI / 2); c.translate(-W / 2, -L / 2); [L, W] = [W, L]; }
    c.strokeStyle = line; c.lineWidth = hard ? 0.08 : 0.14;
    const m = Math.min(1.5, W * 0.05);
    c.strokeRect(m, m, L - 2 * m, W - 2 * m);
    c.beginPath(); c.moveTo(L / 2, m); c.lineTo(L / 2, W - m); c.stroke();
    c.beginPath(); c.arc(L / 2, W / 2, W * 0.13, 0, 7); c.stroke();
    c.strokeRect(m, W * 0.25, L * 0.15, W * 0.5); c.strokeRect(L - m - L * 0.15, W * 0.25, L * 0.15, W * 0.5);
    c.restore();
  }

  setHouses(list) {
    this.houses = list.map(b0 => {
      const p = new Path2D(), b = [1e9, 1e9, -1e9, -1e9];
      for (const q of b0.r) { q.forEach((_, j) => { if (j % 2) return; const i = j, x = q[j] / 10, y = q[j + 1] / 10; i ? p.lineTo(x, -y) : p.moveTo(x, -y); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], -y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], -y); }); p.closePath(); }
      return { p, b };
    });
  }
}

/** Avstånd från (x,z) till segment i i en platt [x,z,...]-lista: [avstånd, px, pz, riktning x, riktning z, t]. */
export function segDist(x, z, p, i) {
  const ax = p[i], az = p[i + 1], bx = p[i + 2] - ax, bz = p[i + 3] - az, L2 = bx * bx + bz * bz || 1e-9;
  const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / L2)), px = ax + bx * t, pz = az + bz * t, L = Math.sqrt(L2);
  return [Math.hypot(x - px, z - pz), px, pz, bx / L, bz / L, t];
}
