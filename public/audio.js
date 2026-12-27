// Ljud, helt syntetiskt: natur, motorer, däck, vapen, sirener, röster och gränssnitt. Inga ljudfiler.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), R = Math.random;
export class Sound {
  constructor() { this.on = true; this.vol = { fx: .8, env: .7, voice: .8 }; this.ear = { x: 0, y: 0, z: 0, yaw: 0, inside: 0 }; this.step = 0; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    const c = this.c = new A(), n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { b = b * .97 + (R() * 2 - 1) * .03; d[i] = b * 6; }
    this.brown = n; this.white = c.createBuffer(1, c.sampleRate, c.sampleRate); this.white.getChannelData(0).forEach((_, i, a) => { a[i] = R() * 2 - 1; });
    // motor: en arbetscykel med fyra ojämna tändningar, spelas snabbare ju högre varvtal
    const cyc = c.createBuffer(1, 2205, 44100), e = cyc.getChannelData(0); for (let i = 0; i < 2205; i++) { let v = 0; for (let k = 0; k < 4; k++) { const t = ((i / 2205 - k / 4 + 1) % 1) * 4; v += Math.exp(-t * 5) * Math.sin(t * 19) * (1 - k * .09) + Math.exp(-t * 14) * Math.sin(t * 61) * .4; } e[i] = v * .5; }
    this.out = c.createGain(); this.out.gain.value = this.on ? 1 : 0;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; this.out.connect(lim).connect(c.destination);
    // allt utifrån går genom ett filter som dämpar när man sitter i bilen eller är inomhus
    this.damp = c.createBiquadFilter(); this.damp.type = 'lowpass'; this.damp.frequency.value = 18000; this.damp.connect(this.out);
    this.bus = {}; for (const k of ['fx', 'env', 'voice']) { this.bus[k] = c.createGain(); this.bus[k].gain.value = this.vol[k]; this.bus[k].connect(k === 'env' ? this.damp : this.out); }
    const loop = (buf, freq, type, bus, q = 0) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(bus); s.start(0, R() * .04); return { s, f, g, p }; }, E = this.bus.env, F = this.bus.fx;
    this.wind = loop(n, 420, 'lowpass', E); this.leaves = loop(n, 2600, 'highpass', E); this.tyres = loop(n, 900, 'lowpass', E); this.engine = loop(cyc, 260, 'lowpass', E); this.engine.s.playbackRate.value = .55; this.rain = loop(this.white, 5200, 'bandpass', E, .4); this.hum = loop(n, 160, 'lowpass', E);
    this.motor = loop(cyc, 900, 'lowpass', F); this.motor2 = loop(cyc, 2400, 'bandpass', F, .6); this.skid = loop(this.white, 1150, 'bandpass', F, 5); this.road = loop(n, 700, 'lowpass', F); this.fire = loop(n, 700, 'bandpass', F, .5);
    const s1 = c.createOscillator(), sf = c.createBiquadFilter(), sg = c.createGain(), sp = c.createStereoPanner(); s1.type = 'sawtooth'; s1.frequency.value = 700; sf.type = 'bandpass'; sf.frequency.value = 1100; sf.Q.value = 1; sg.gain.value = 0; s1.connect(sf).connect(sg).connect(sp).connect(this.damp); s1.start(); this.siren = { o: s1, g: sg, p: sp };
    this.next = 0;
  }
  set(k, v) { this.vol[k] = v; if (this.c) this.bus[k].gain.setTargetAtTime(v, this.c.currentTime, .05); }
  toggle() { this.on = !this.on; if (this.c) this.out.gain.setTargetAtTime(this.on ? 1 : 0, this.c.currentTime, .05); return this.on; }
  /** Styrka och sida för något som hörs på en plats. */
  at(p, range = 12) { if (!p) return [1, 0]; if (!isFinite(p.x + p.z)) return [0, 0]; const e = this.ear, dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz, (p.y ?? e.y) - e.y); return [1 / (1 + (d / range) ** 2), clamp((dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)) / (d + 1.5), -.85, .85), d]; }
  to(bus, pan) { const p = this.c.createStereoPanner(); p.pan.value = pan; p.connect(this.bus[bus]); return p; }
  tone(f0, f1, at, len, vol, pan, type = 'sine', bus = 'env') {
    const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + len * .2); g.gain.linearRampToValueAtTime(0, at + len);
    o.connect(g).connect(this.to(bus, pan)); o.start(at); o.stop(at + len + .02);
  }
  noise(at, len, vol, pan, freq, end = freq, type = 'lowpass', q = .7, bus = 'fx') {
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, at); f.frequency.exponentialRampToValueAtTime(Math.max(30, end), at + len);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.0008, at + len); s.connect(f).connect(g).connect(this.to(bus, pan)); s.start(at, R() * .8); s.stop(at + len + .02);
  }
  get ok() { return this.c && this.c.state === 'running'; }
  beat(p) { if (!this.ok) return; const [v, pan] = this.at(p, 14), t = this.c.currentTime; this.tone(120, 45, t, .16, .55 * v, pan); this.noise(t + .235, .05, .12 * v, pan, 6000, 6000, 'highpass'); }
  honk(p, y = 0) { if (!this.ok) return; const [v, pan] = this.at(p, 14); for (const f of [415, 520]) this.tone(f * (1 - y * .05), f * (1 - y * .05), this.c.currentTime, .4, .16 * v, pan, 'sawtooth', 'fx'); }
  shot(kind, p) {
    if (!this.ok) return; const t = this.c.currentTime, [v, pan, d = 0] = this.at(p, 38), far = clamp(d / 120, 0, 1), k = { pistol: [.6, .16, 3800], smg: [.45, .1, 4600], shotgun: [.95, .3, 2400], rifle: [.8, .2, 3400] }[kind] || [.6, .16, 3800];
    this.noise(t + d / 340, k[1], k[0] * v, pan, k[2] * (1 - far * .8), 300); this.noise(t + d / 340, .5 + far * .6, .12 * v, pan, 900, 120); this.tone(170, 45, t + d / 340, .12, .5 * v, pan, 'sine', 'fx');
  }
  click(f = 2200) { if (this.ok) this.noise(this.c.currentTime, .03, .16, 0, f, f, 'bandpass', 4); }
  reload() { if (!this.ok) return; const t = this.c.currentTime; for (const [a, f] of [[0, 1500], [.35, 900], [.9, 2100], [1.02, 1600]]) this.noise(t + a, .05, .22, 0, f, f * .7, 'bandpass', 3); }
  punch(p, hit) { if (!this.ok) return; const t = this.c.currentTime, [v, pan] = this.at(p, 10); if (hit) { this.noise(t, .1, .6 * v, pan, 700, 120); this.tone(130, 50, t, .1, .5 * v, pan, 'sine', 'fx'); } else this.noise(t, .16, .12 * v, pan, 700, 2200, 'bandpass', 1.2); }
  crash(v, p) { if (!this.ok) return; const t = this.c.currentTime, [a, pan] = this.at(p, 20), k = clamp(v / 14, .1, 1.2) * a; this.noise(t, .25 + k * .3, .9 * k, pan, 1600, 140); this.noise(t + .02, .5, .35 * k, pan, 3400, 1800, 'bandpass', 5); this.tone(95, 38, t, .22, .8 * k, pan, 'sine', 'fx'); if (v > 9) for (let i = 0; i < 7; i++) this.tone(2600 + R() * 3500, 2400 + R() * 2500, t + .06 + R() * .5, .05, .05 * k, pan, 'triangle', 'fx'); }
  blast(p) { if (!this.ok) return; const t = this.c.currentTime, [v, pan, d = 0] = this.at(p, 60), s = t + d / 340; this.noise(s, 2.4, 1.4 * v, pan, 1500, 45); this.tone(80, 22, s, 1.1, 1.2 * v, pan, 'sine', 'fx'); this.noise(s + .1, 3, .3 * v, pan, 400, 80); }
  door(p) { if (!this.ok) return; const t = this.c.currentTime, [v, pan] = this.at(p, 10); this.noise(t, .05, .25 * v, pan, 1900, 900, 'bandpass', 2); this.noise(t + .28, .12, .5 * v, pan, 420, 90); this.tone(110, 60, t + .28, .1, .4 * v, pan, 'sine', 'fx'); }
  alarm(p) { if (!this.ok) return; const [v, pan] = this.at(p, 18), t = this.c.currentTime; for (let i = 0; i < 8; i++) this.tone(i % 2 ? 1150 : 860, i % 2 ? 1150 : 860, t + i * .3, .27, .09 * v, pan, 'square', 'fx'); }
  ui(kind) { if (!this.ok) return; const t = this.c.currentTime, n = { ok: [[660, 0], [880, .09]], money: [[1320, 0], [1760, .07], [2093, .14]], fail: [[330, 0], [247, .16], [185, .32]], start: [[392, 0], [523, .12], [659, .24]], win: [[523, 0], [659, .12], [784, .24], [1047, .36]], tick: [[1500, 0]], star: [[740, 0], [740, .14]], no: [[200, 0]] }[kind] || []; for (const [f, a] of n) this.tone(f, f, t + a, .22, .07, 0, 'triangle', 'fx'); }
  /** Korta läten med vokalfilter. pitch: 1 man, 1.6 kvinna. */
  voice(kind, p, pitch = 1) {
    if (!this.ok) return; const c = this.c, [v, pan] = this.at(p, 11); if (v < .02) return;
    const say = (at, len, f0, f1, vol, F) => { const o = c.createOscillator(), g = c.createGain(), out = this.to('voice', pan); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * pitch, at); o.frequency.linearRampToValueAtTime(f1 * pitch, at + len); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * v, at + .03); g.gain.linearRampToValueAtTime(0, at + len); for (const [k, f] of F.entries()) { const q = c.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = f * (pitch > 1.3 ? 1.15 : 1); q.Q.value = 7; o.connect(q); const a = c.createGain(); a.gain.value = [1, .6, .25][k]; q.connect(a).connect(g); } g.connect(out); o.start(at); o.stop(at + len + .02); };
    const t = c.currentTime + R() * .15, V = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240]];
    if (kind === 'skrik') say(t, .7 + R() * .4, 330, 260, .9, V[0]); else if (kind === 'ont') say(t, .22, 170, 110, .8, V[0]);
    else for (let i = 0, a = t, n = kind === 'kort' ? 2 : 3 + R() * 4 | 0; i < n; i++) { const L = .09 + R() * .09; say(a, L, 118 + R() * 25, 108 + R() * 20, .5, V[R() * 5 | 0]); a += L + .02 + R() * .04; }
  }
  radio() { if (!this.ok) return; const t = this.c.currentTime; this.noise(t, .1, .08, 0, 2200, 2200, 'bandpass', 2, 'voice'); for (let i = 0; i < 7; i++) this.tone(150 + R() * 60, 140 + R() * 50, t + .12 + i * .13, .1, .06, 0, 'square', 'voice'); this.noise(t + 1.1, .08, .08, 0, 2200, 2200, 'bandpass', 2, 'voice'); }
  foot(kind) { const f = { hard: 1500, grass: 520, gravel: 2600, wet: 1100 }[kind] || 900, t = this.c.currentTime; this.noise(t, kind === 'hard' ? .07 : .13, kind === 'hard' ? .13 : .09, 0, f * (.85 + R() * .3), f * .7, 'bandpass', .8); if (kind === 'wet') this.noise(t, .12, .05, 0, 4200, 2500, 'bandpass', .7); }
  /** e: { cars, forest, night, high, walked, ground, car, gas, siren, rain, fire, city } */
  update(e) {
    if (!this.ok) return; const c = this.c, E = this.ear, S = (p, v, k = .08) => p.setTargetAtTime(v, t, k), t = c.currentTime, gust = .6 + .4 * Math.sin(t * .23) * Math.sin(t * .11 + 1);
    S(this.damp.frequency, E.inside ? 1100 : 18000, .15);
    S(this.wind.g.gain, (.05 + Math.min(.25, e.high * .004) + e.rain * .04) * gust, .4); S(this.leaves.g.gain, .012 + .035 * e.forest * gust, .4); S(this.rain.g.gain, e.rain * .05, .5); S(this.hum.g.gain, .1 * e.city * (1 - e.night * .5), 1);
    let loud = 0, idle = 0, pan = 0;
    for (const k of e.cars) { const dx = k.x - E.x, dz = k.z - E.z, q = 1 / (1 + (dx * dx + dz * dz) / 60), v = q * Math.min(1, Math.abs(k.v) / 12); loud += v; idle += q * (k.k === 4 ? 1.6 : 1); pan += q * (dx * Math.cos(E.yaw) - dz * Math.sin(E.yaw)) / (Math.hypot(dx, dz) + 1); }
    S(this.tyres.g.gain, Math.min(.35, loud * .4)); S(this.tyres.f.frequency, 600 + 1200 * Math.min(1, loud) + e.rain * 900); S(this.engine.g.gain, Math.min(.4, idle * .35)); S(this.engine.s.playbackRate, .5 + Math.min(1, loud) * .7, .2);
    for (const l of [this.tyres, this.engine]) S(l.p.pan, clamp(pan / (idle + .01), -.8, .8));
    // spelarens bil
    const m = e.car, on = m && !m.dead && m.hp > 0, r = m ? m.rpm * (m.k === 4 ? .55 : 1) : 0, sp = m ? Math.abs(m.v) : 0;
    S(this.motor.g.gain, on ? .16 + Math.abs(e.gas) * .16 : 0, .05); S(this.motor.s.playbackRate, .35 + r * 2.1, .05); S(this.motor.f.frequency, 350 + r * 1500 + Math.abs(e.gas) * 900, .05);
    S(this.motor2.g.gain, on ? .03 + r * .1 * (.3 + Math.abs(e.gas)) : 0, .05); S(this.motor2.s.playbackRate, .7 + r * 4.2, .05);
    S(this.skid.g.gain, m && !m.air ? clamp(m.slip * 1.1, 0, .32) * (e.ground === 'hard' ? 1 : .25) : 0, .05); S(this.skid.f.frequency, 900 + sp * 14); S(this.road.g.gain, m ? Math.min(.35, sp * .011) * (e.ground === 'hard' ? 1 : 1.8) : 0); S(this.road.f.frequency, 300 + sp * 26);
    S(this.fire.g.gain, e.fire, .2);
    const q = e.siren; S(this.siren.g.gain, q ? q[0] * .16 : 0, .1); if (q) { S(this.siren.p.pan, q[1]); S(this.siren.o.frequency, 640 + 560 * Math.abs(((t * (q[2] < 40 ? 1.4 : .32)) % 1) * 2 - 1), .02); }
    if (Math.floor(e.walked / .78) !== this.step) { this.step = Math.floor(e.walked / .78); if (!m) this.foot(e.ground); }
    if (t > this.next && e.night < .9 && e.rain < .3) { // fågelsång: korta drillar
      const f = 2300 + R() * 2600, n = 2 + R() * 6 | 0, p = R() * 1.6 - .8, v = (.012 + .02 * e.forest) * (.4 + R());
      const style = R(); for (let i = 0; i < n; i++) { const a = f * (style < .5 ? 1 + .12 * (i % 2) : 1 - i * .04); this.tone(a, a * (style < .3 ? 1.25 : .82), t + i * (.09 + style * .09), .07 + style * .05, v, p); }
      this.next = t + (1.4 + R() * 5) * (1.6 - e.forest);
    }
  }
}
