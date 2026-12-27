// Förarnas omdöme: väjningsplikt, plats för utryckningsfordon, omkörning av hinder och olika körstilar.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Traffic {
  constructor(life) { this.L = life; this.nodes = new Map(); this.sirens = []; this.stats = { yield: 0, pull: 0, pass: 0 }; }

  /** En gång per bildruta, före bilarna: vilka som närmar sig en korsning och vilka som har blåljus. */
  begin(still) {
    const L = this.L; this.nodes.clear(); this.sirens = still.filter(o => o.siren);
    for (const c of L.cars) {
      const left = c.e.len - c.s; if (left > 16) continue;
      const node = c.dir > 0 ? c.e.b : c.e.a; if (L.roads.at[node].length < 3) continue;
      (this.nodes.get(node) || this.nodes.set(node, []).get(node)).push(c);
    }
  }

  /** Högsta fart med hänsyn till korsningen framför: större väg går först, annars högerregeln. */
  junction(c, want, left) {
    if (left > 15 || left < 5 || c.e.k === 'motorway' || c.panic > this.L.t) return want;
    const node = c.dir > 0 ? c.e.b : c.e.a, others = this.nodes.get(node); if (!others || others.length < 2) return want;
    if (this.L.lit.has(c.e.a + '/' + c.e.b + '/' + c.dir)) return want; // ljusen bestämmer
    for (const o of others) {
      if (o === c || o.e === c.e) continue;
      const turn = wrap(o.yaw - c.yaw); if (Math.abs(turn) < .6 || Math.abs(turn) > 2.6) continue; // samma håll eller möte
      const bigger = o.e.w - c.e.w, fromRight = turn > 0; // den som kommer från höger kör åt mitt vänster
      if (!(bigger > 1 || bigger > -1 && fromRight)) continue;
      if (o.v < 1.5 || c.stuck > 4) continue; // bara den som faktiskt rullar har företräde, så att ingen väntar för evigt
      if (!c.yielding) this.stats.yield++; c.yielding = this.L.t + .5;
      return Math.min(want, Math.max(0, (left - 5) * .7));
    }
    return want;
  }

  /** Kör åt sidan för blåljus. Ger den nya farten och sätter hur långt bilen ska hålla ut. */
  emergency(c, want, fx, fz) {
    for (const o of this.sirens) {
      const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz); if (d > 50 || d < 2) continue;
      const along = dx * fx + dz * fz, same = Math.cos(o.yaw - c.yaw);
      if (same > .5 && along < 8 || same < -.5 && along > 0) { if (!(c.pulled > this.L.t)) this.stats.pull++; c.pulled = this.L.t + 2.5; break; }
    }
    return c.pulled > this.L.t ? Math.min(want, Math.max(0, c.v - 1.5) < .8 ? 0 : 2.5) : want;
  }

  /** Står det något stilla i vägen och mötande körfält är fritt kör man runt. */
  overtake(c, block, gap) {
    const L = this.L;
    if (c.around) {
      const o = c.around, dx = o.x - c.x, dz = o.z - c.z;
      if (dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw) < -7 || L.t > c.until || Math.hypot(dx, dz) > 30) c.around = null;
      return;
    }
    if (c.bus || !block || c.stuck < 3.5 || gap > 6 || c.e.k === 'motorway' || c.e.w < 5) return;
    // bara parkerade bilar och vrak, aldrig köer eller människor, och aldrig nära en korsning
    if (L.cars.includes(block) || block.k === undefined || Math.hypot(block.vx || 0, block.vz || 0) > .5) return;
    const end = c.dir > 0 ? c.e.b : c.e.a; if (c.e.len - c.s < 20 && L.roads.at[end].length > 2) return;
    const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw);
    for (const o of L.cars) { if (o === c || o === block) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz; if (Math.cos(o.yaw - c.yaw) < -.3 && f > -3 && f < 40 && Math.abs(dx * fz - dz * fx) < 8) return; }
    const side = this.width(c), mx = c.x + fx * 7 + fz * side, mz = c.z + fz * 7 - fx * side; if (L.indoors(mx, mz)) return;
    c.around = block; c.until = L.t + 9; this.stats.pass++;
  }
  width(c) { return Math.max(3, (c.e.one ? 0 : Math.min(c.e.w / 4, 1.9)) * 2); }

  /** Sidoläget glider mjukt mot det önskade: ut i mötande för omkörning, ut mot kanten för blåljus. */
  drift(c, dt) { const want = c.around ? this.width(c) : c.pulled > this.L.t ? -Math.min(1.3, c.e.w / 5) : 0; c.pass = (c.pass || 0) + clamp(want - (c.pass || 0), -dt * 2.5, dt * 2.5); }

  /** Avstånd till framförvarande: håll dess fart och en lucka som beror på förarens lynne. */
  follow(c, want, gap, block) {
    if (gap >= 1e8) return want;
    want = Math.min(want, Math.max(0, (gap - 1.6) * .75));
    if (block?.e && gap > 1.6) want = Math.min(want, block.v + (gap - 1.6 - c.v * .7 / c.temper) * .6);
    return Math.max(0, want);
  }
}
