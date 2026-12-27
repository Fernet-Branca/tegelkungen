// Vapnen sedda med egna ögon: modeller med händer som sitter fast vid kameran, med gung, rekyl, omladdning,
// vapenbyte, slag och kast. Byggda av enkla former, med rörliga delar (slutstycke, magasin, pump).
import * as THREE from 'three';
import { atmos } from './shaders.js';
import { WEAPONS } from './fight.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, p) => { const t = clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SCALE = .55; // modellen krymps och flyttas närmare, så att den inte sticker in i väggar

/** Slår ihop en grupps egna klossar till ett nät per färg, så att vapnet kostar få ritanrop. */
function bake(group) {
  const by = new Map();
  for (const m of [...group.children]) { if (!m.isMesh || m.userData.alone || m.material.blending === THREE.AdditiveBlending) continue; m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); (by.get(m.material) || by.set(m.material, []).get(m.material)).push(g); group.remove(m); m.geometry.dispose(); }
  for (const [mat, list] of by) {
    const out = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) { const all = new Float32Array(list.reduce((n, g) => n + g.attributes[k].array.length, 0)); let o = 0; for (const g of list) { all.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(all, 3)); }
    const m = new THREE.Mesh(out, mat); m.frustumCulled = false; group.add(m);
  }
}

const STEEL = '#2b2e33', BLACK = '#191a1d', GRIP = '#232327', WOOD = '#6b4426', BRASS = '#c99a45', SKIN = '#c99274', GREEN = '#3f4a30', RED = '#8e1f1c';

export class Viewmodel {
  constructor(g) {
    this.g = g; this.root = new THREE.Group(); this.root.scale.setScalar(SCALE); this.root.visible = false; g.group.add(this.root);
    this.mats = new Map(); this.built = {}; this.cur = null; this.raise = 1; this.sway = [0, 0]; this.was = null; this.bob = 0; this.throwT = 0; this.flashT = 0; this.shots = 0;
    const flash = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.2, 1.4), transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flash = new THREE.Group(); for (const r of [0, Math.PI / 2]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(.16, .07), flash); q.rotation.set(0, Math.PI / 2, r); this.flash.add(q); } this.flash.add(new THREE.Mesh(new THREE.CircleGeometry(.05, 7), flash)); this.flash.visible = false;
  }
  mat(color, metal = .2) {
    const key = color + metal; let m = this.mats.get(key);
    if (!m) this.mats.set(key, m = atmos(new THREE.MeshStandardMaterial({ color, roughness: metal > .4 ? .34 : .75, metalness: metal, emissive: color, emissiveIntensity: .12 }), 'std'));
    return m;
  }
  mesh(parent, geo, color, x, y, z, metal) { const m = new THREE.Mesh(geo, this.mat(color, metal)); m.position.set(x, y, z); m.frustumCulled = false; parent.add(m); return m; }
  box(p, w, h, d, c, x, y, z, rx = 0, metal = .2) { const m = this.mesh(p, new THREE.BoxGeometry(w, h, d), c, x, y, z, metal); m.rotation.x = rx; return m; }
  /** Rör längs skottriktningen. */
  tube(p, r, len, c, x, y, z, metal = .7) { const m = this.mesh(p, new THREE.CylinderGeometry(r, r, len, 12), c, x, y, z, metal); m.rotation.x = Math.PI / 2; return m; }
  /** Stav mellan två punkter, rundad i ändarna. */
  limb(p, a, b, r, c) {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), m = this.mesh(p, new THREE.CapsuleGeometry(r, v.length(), 4, 9), c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return m;
  }
  /** En hand med underarm. side: 1 höger, -1 vänster. fist: knuten runt ett grepp. */
  hand(side, sleeve, fist) {
    const h = new THREE.Group(), s = side;
    this.limb(h, [s * .13, -.29, .42], [s * .012, -.035, .06], .036, sleeve);
    this.limb(h, [s * .014, -.038, .065], [s * .004, -.012, .025], .026, SKIN);
    this.box(h, .05, .055, .07, SKIN, s * .006, -.006, -.004);
    for (let i = 0; i < 4; i++) { const y = .014 - i * .017; this.limb(h, [s * .03, y, -.012], [s * .012, y - .004, -.05], .0085, SKIN); if (fist) this.limb(h, [s * .012, y - .004, -.05], [s * -.02, y - .004, -.045], .008, SKIN); }
    this.limb(h, [-s * .018, .018, .016], [-s * .012, .032, -.022], .0105, SKIN);
    return h;
  }
  make(k) {
    const top = '#' + new THREE.Color(...(this.g.me.top || [.02, .03, .05])).getHexString(), root = new THREE.Group(), body = new THREE.Group();
    const W = { root, body, right: this.hand(1, top, true), left: this.hand(-1, top, false), slide: null, mag: null, pump: null, muzzle: null, sight: 0, hip: [.15, -.16, -.43], adsZ: -.5, leftAt: [-.02, -.04, -.02] };
    root.add(body);
    const part = () => { const g = new THREE.Group(); body.add(g); return g; }, box = (p, ...a) => this.box(p, ...a), tube = (p, ...a) => this.tube(p, ...a);
    const grip = (z = .02) => { box(body, .032, .1, .045, GRIP, 0, -.045, z, .28); box(body, .008, .008, .05, BLACK, 0, -.028, z - .045); box(body, .006, .022, .006, STEEL, 0, -.012, z - .04, -.25, .7); };
    if (k === 'pistol') {
      grip(.02); box(body, .03, .028, .17, STEEL, 0, .006, -.045, 0, .6);
      W.slide = part(); box(W.slide, .034, .038, .2, BLACK, 0, .038, -.05, 0, .75); for (let i = 0; i < 6; i++) box(W.slide, .036, .03, .004, STEEL, 0, .038, .012 + i * .007, 0, .7);
      box(W.slide, .006, .012, .006, BLACK, 0, .063, -.142); for (const s of [-1, 1]) box(W.slide, .006, .012, .008, BLACK, s * .01, .063, .038);
      tube(body, .008, .02, STEEL, 0, .036, -.155);
      W.mag = part(); box(W.mag, .024, .1, .034, STEEL, 0, -.05, .022, .28, .6); box(W.mag, .03, .012, .044, BLACK, 0, -.1, .036, .28);
      W.muzzle = [0, .036, -.17]; W.sight = .068; W.leftAt = [-.015, -.052, .035];
    } else if (k === 'smg') {
      grip(.03); box(body, .048, .068, .26, BLACK, 0, .03, -.06, 0, .6); tube(body, .019, .08, STEEL, 0, .034, -.23); tube(body, .01, .05, BLACK, 0, .034, -.29);
      box(body, .02, .016, .2, STEEL, 0, .07, -.05, 0, .6); box(body, .006, .022, .006, BLACK, 0, .086, -.14); for (const s of [-1, 1]) box(body, .006, .02, .008, BLACK, s * .012, .085, .04);
      for (const s of [-1, 1]) box(body, .006, .006, .16, STEEL, s * .018, .03, .15, 0, .6); box(body, .046, .06, .012, BLACK, 0, .018, .23);
      W.slide = part(); box(W.slide, .014, .012, .03, STEEL, .03, .05, -.02, 0, .7);
      W.mag = part(); box(W.mag, .028, .17, .04, BLACK, 0, -.085, -.09, .1, .5);
      W.muzzle = [0, .034, -.32]; W.sight = .09; W.leftAt = [-.012, -.035, -.13]; W.hip = [.15, -.17, -.48]; W.adsZ = -.52;
    } else if (k === 'shotgun') {
      grip(.05); box(body, .048, .064, .2, STEEL, 0, .025, -.04, 0, .7); box(body, .04, .075, .22, WOOD, 0, -.008, .18, -.16); box(body, .046, .085, .02, BLACK, 0, -.028, .29, -.16);
      tube(body, .014, .5, BLACK, 0, .045, -.38); tube(body, .013, .42, STEEL, 0, .014, -.34); box(body, .006, .012, .006, BRASS, 0, .066, -.62, 0, .8);
      W.pump = part(); tube(W.pump, .027, .15, WOOD, 0, .012, -.3, 0); for (let i = 0; i < 5; i++) box(W.pump, .058, .006, .006, BLACK, 0, .012, -.355 + i * .026);
      W.shell = new THREE.Group(); tube(W.shell, .012, .055, RED, 0, 0, 0, 0); tube(W.shell, .0125, .012, BRASS, 0, 0, .033); W.left.add(W.shell); W.shell.position.set(.012, .02, -.035); W.shell.visible = false;
      W.muzzle = [0, .045, -.65]; W.sight = .072; W.leftAt = [-.012, -.022, -.3]; W.hip = [.15, -.16, -.55]; W.adsZ = -.55;
    } else if (k === 'rifle') {
      grip(.05); box(body, .046, .072, .25, BLACK, 0, .028, -.04, 0, .55); box(body, .052, .056, .2, GREEN, 0, .032, -.26); for (let i = 0; i < 6; i++) box(body, .056, .012, .014, BLACK, 0, .032, -.34 + i * .032);
      tube(body, .011, .2, STEEL, 0, .038, -.45); tube(body, .017, .045, BLACK, 0, .038, -.56); box(body, .012, .05, .012, BLACK, 0, .072, -.34);
      box(body, .024, .018, .2, STEEL, 0, .073, -.02, 0, .6); box(body, .016, .014, .03, BLACK, 0, .085, -.02); this.mesh(body, new THREE.TorusGeometry(.022, .004, 8, 22), BLACK, 0, .11, -.02, .6); this.mesh(body, new THREE.SphereGeometry(.0022, 6, 4), '#ff3020', 0, .11, -.02).userData.alone = true;
      box(body, .036, .05, .12, BLACK, 0, .012, .14); box(body, .04, .09, .09, BLACK, 0, -.004, .23); box(body, .046, .1, .018, GRIP, 0, -.004, .285);
      W.slide = part(); box(W.slide, .014, .01, .04, STEEL, .03, .055, .02, 0, .7);
      W.mag = part(); box(W.mag, .03, .1, .055, STEEL, 0, -.055, -.1, .14, .5); box(W.mag, .03, .09, .055, STEEL, 0, -.14, -.12, .36, .5);
      W.muzzle = [0, .038, -.59]; W.sight = .11; W.leftAt = [-.012, -.012, -.26]; W.hip = [.15, -.175, -.54]; W.adsZ = -.55;
    } else if (k === 'raket') {
      grip(.02); tube(body, .048, .66, GREEN, 0, .06, -.08, .3); tube(body, .056, .06, BLACK, 0, .06, -.42, .3); tube(body, .052, .05, GREEN, 0, .06, .26, .3); box(body, .03, .07, .04, GRIP, 0, -.02, -.2, .1); box(body, .014, .05, .05, BLACK, -.055, .1, -.1);
      W.mag = part(); tube(W.mag, .034, .1, STEEL, 0, .06, -.46); const tip = this.mesh(W.mag, new THREE.ConeGeometry(.042, .11, 12), RED, 0, .06, -.56, .3); tip.rotation.x = -Math.PI / 2;
      W.muzzle = [0, .06, -.62]; W.sight = .12; W.leftAt = [-.012, -.022, -.2]; W.hip = [.19, -.2, -.66]; W.adsZ = -.7;
    } else if (k === 'bat') {
      const b = new THREE.Group(); b.rotation.set(-.55, 0, .65); body.add(b); this.limb(b, [0, -.04, .02], [0, .12, -.04], .018, '#3a2a1c'); this.limb(b, [0, .12, -.04], [0, .3, -.11], .026, '#b88a52'); this.limb(b, [0, .3, -.11], [0, .52, -.19], .038, '#b88a52');
      W.leftAt = [.02, -.045, .03]; W.hip = [.19, -.2, -.46];
    } else { W.left = this.hand(-1, top, true); W.hip = [0, -.2, -.36]; W.right.position.set(.14, 0, 0); W.leftAt = [-.14, 0, 0]; }
    W.left.position.set(...W.leftAt); root.add(W.left); body.add(W.right); if (W.muzzle) body.add(this.flash);
    for (const p of [body, W.right, W.slide, W.mag, W.pump]) if (p) bake(p);
    const shell = W.shell; if (shell) W.left.remove(shell); bake(W.left); if (shell) W.left.add(shell);
    return W;
  }
  use(k) { if (this.cur?.k === k) return; if (this.cur) this.root.remove(this.cur.root); const W = this.built[k] ||= Object.assign(this.make(k), { k }); this.cur = W; this.root.add(W.root); if (W.muzzle) W.body.add(this.flash); this.raise = 0; }
  toss() { this.throwT = .45; }
  /** En tom hylsa flyger ut till höger. */
  eject(cam, W) {
    const e = cam.matrixWorld.elements, at = new THREE.Vector3(.04, .05, -.02); W.root.localToWorld(at);
    this.g.fx.add(at.x, at.y, at.z, { vx: e[0] * 1.6 + this.g.vel.x, vy: 1.4, vz: e[2] * 1.6 + this.g.vel.z, size: .018, life: .55, g: 9, c: [1.4, .95, .35], a: 1 });
  }
  /** Anropas sist, när kameran står rätt. */
  update(dt, cam) {
    const g = this.g, F = g.fight, P = g.P, k = P.weapon, m = g.me, swinging = m.swing > 0;
    this.lastKick ??= 0; this.rp ??= 0;
    const show = (g.first || g.rooms.cur) && !g.car && P.hp > 0 && !g.flying() && !g.frozen && (!g.rooms.cur || g.story.cur?.armed || this.throwT > 0) && (k !== 'fist' || swinging || this.throwT > 0 || (this.fistT > 0));
    this.fistT = swinging ? 1.6 : Math.max(0, (this.fistT || 0) - dt);
    this.root.visible = !!show; if (!show) { this.was = null; this.raise = 0; return; }
    this.use(k); const W = this.cur, def = WEAPONS[k];
    // gung och eftersläpning
    const look = [g.aim.yaw, g.aim.pitch], d = this.was ? [Math.atan2(Math.sin(look[0] - this.was[0]), Math.cos(look[0] - this.was[0])), look[1] - this.was[1]] : [0, 0]; this.was = look;
    for (let i = 0; i < 2; i++) this.sway[i] = clamp(this.sway[i] * Math.exp(-dt * 10) + d[i] * .5, -.12, .12);
    const speed = Math.hypot(g.vel.x, g.vel.z), run = ease(4.2, 6, speed), aim = g.aiming ? 1 : 0; this.aimT = lerp(this.aimT || 0, aim, Math.min(1, dt * 14));
    this.bob += dt * speed * 2.1; const amp = Math.min(1, speed / 3) * (1 - .85 * this.aimT), bx = Math.sin(this.bob) * .012 * amp, by = -Math.abs(Math.cos(this.bob)) * .014 * amp + Math.sin(g.time * 1.6) * .0025;
    this.raise = Math.min(1, this.raise + dt * 4);
    const kick = F.kick, A = this.aimT, pos = [lerp(W.hip[0], 0, A), lerp(W.hip[1], -W.sight - .002, A), lerp(W.hip[2], W.adsZ, A)];
    let px = pos[0] + bx + this.sway[0] * .25, py = pos[1] + by - this.sway[1] * .2 - (1 - ease(0, 1, this.raise)) * .28 - run * .05, pz = pos[2] + kick * (k === 'shotgun' || k === 'raket' ? .11 : .045);
    let rx = kick * (k === 'shotgun' || k === 'raket' ? .28 : k === 'pistol' ? .2 : .09) * (1 - .4 * A) - (1 - this.raise) * .7 - run * .25, ry = this.sway[0] * .9 + run * .6 + (1 - A) * .05, rz = this.sway[0] * .6;
    // delarna i vila
    if (W.slide) W.slide.position.set(0, 0, k === 'pistol' ? Math.min(.04, kick * .05) : kick * .025);
    if (W.mag) { W.mag.position.set(0, 0, 0); W.mag.visible = k !== 'raket' || (P.guns[k]?.mag || 0) > 0; }
    if (W.pump) { const since = def.rate - F.cool, pump = F.cool > 0 ? ease(.18, .42, since) - ease(.45, .7, since) : 0; W.pump.position.set(0, 0, pump * .09); }
    if (W.shell) W.shell.visible = false;
    let left = [...W.leftAt], lr = 0;
    const rp = F.reloadT > 0 && def.reload ? 1 - F.reloadT / def.reload : 0; // klicken i takt med händerna
    for (const [at, f] of k === 'shotgun' ? [[.24, 700], [.44, 700], [.64, 700], [.78, 400], [.88, 900]] : k === 'raket' ? [[.45, 500], [.72, 900]] : [[.16, 600], [.63, 850], [.77, 1200], [.86, 1500]]) if (rp >= at && this.rp < at) g.sound.click(f);
    this.rp = rp;
    if (def.mag && !def.rocket && kick > this.lastKick + .3 && k !== 'shotgun') this.eject(cam, W);
    if (k === 'shotgun' && F.cool > 0 && def.rate - F.cool > .45 && !this.pumped) { this.pumped = true; this.eject(cam, W); } if (F.cool > def.rate - .1) this.pumped = false;
    if (F.reloadT > 0 && def.reload) { // omladdningen, p går från 0 till 1
      const p = 1 - F.reloadT / def.reload, tilt = ease(0, .14, p) - ease(.86, 1, p);
      if (k === 'shotgun') { // ett skott i taget, sedan ett pumptag
        rz += tilt * .55; rx += tilt * .18; py -= tilt * .015;
        const q = clamp((p - .12) / .6, 0, .999) * 3, c = q % 1, going = p > .12 && p < .72;
        const up = going ? ease(0, .55, c) - ease(.75, 1, c) : 0;
        left = [lerp(-.09, -.012, up), lerp(-.2, -.045, up), lerp(.02, -.075, up)]; if (p > .72) left = [...W.leftAt]; W.shell.visible = going && c < .65;
        const pump = ease(.74, .82, p) - ease(.84, .92, p); W.pump.position.z = pump * .09; if (p > .72) left[2] += pump * .09;
      } else if (k === 'raket') { // ny raket i mynningen
        rx -= tilt * .2; ry += tilt * .5; px -= tilt * .05;
        const get = ease(.15, .42, p), put = ease(.45, .72, p); left = [lerp(W.leftAt[0], -.2, get - put), lerp(W.leftAt[1], -.22, get - put) + put * (1 - ease(.75, .9, p)) * .08, lerp(W.leftAt[2], -.46, put - ease(.75, .9, p))];
        W.mag.visible = p > .45; if (p > .45) W.mag.position.set(-(1 - put) * .2, -(1 - put) * .26, -(1 - ease(.6, .75, p)) * .06);
      } else { // magasin ut, nytt i, mantelrörelse
        rz += tilt * .5; rx += tilt * .22; ry += tilt * .2; px -= tilt * .03;
        const out = ease(.14, .32, p), back = ease(.4, .62, p), slap = ease(.62, .66, p) - ease(.66, .74, p), rack = ease(.74, .82, p) - ease(.83, .9, p), away = out - back;
        W.mag.position.set(-away * .07, -away * .34 + slap * .012, away * .03); W.mag.visible = !(p > .3 && p < .4);
        const at = [W.mag.position.x - .012, W.mag.position.y - (k === 'rifle' ? .17 : .12), W.mag.position.z + (k === 'pistol' ? .045 : -.1)], to = ease(.06, .16, p) - ease(.68, .74, p);
        left = W.leftAt.map((v, i) => lerp(v, at[i], to));
        if (p > .72) { const grab = [-.02, k === 'pistol' ? .035 : .055, k === 'pistol' ? .03 : .02], t = ease(.72, .76, p) - ease(.9, .98, p); left = W.leftAt.map((v, i) => lerp(v, grab[i], t)); left[2] += rack * .045; if (W.slide) W.slide.position.z = rack * .045; }
        py += slap * .02;
      }
    }
    if (def.melee) { // slag och sving
      const s = swinging ? Math.sin(m.swing * 3.1) : 0;
      if (k === 'bat') { rz += s * 1.5 - .12; rx -= s * 1.2 - .1; px -= s * .24; py += s * .08; left = [...W.leftAt]; }
      else { if (this.lastSwing !== swinging && swinging) this.side = -(this.side || -1); this.lastSwing = swinging; const jab = s * .22; W.right.position.set(.14 - (this.side > 0 ? s * .1 : 0), this.side > 0 ? s * .07 : 0, this.side > 0 ? -jab : 0); left = [-.14 + (this.side < 0 ? s * .1 : 0), this.side < 0 ? s * .07 : 0, this.side < 0 ? -jab : 0]; }
    }
    if (this.throwT > 0) { this.throwT -= dt; const t = 1 - this.throwT / .45, arc = Math.sin(t * Math.PI); left = [-.16 + arc * .1, -.05 + arc * .14, .1 - t * .4]; lr = -arc * .8; py -= arc * .06; }
    W.left.position.set(...left); W.left.rotation.x = lr; W.root.position.set(0, 0, 0);
    W.body.position.set(0, 0, 0); W.root.position.set(px, py, pz); W.root.rotation.set(rx, ry, rz, 'YXZ');
    // mynningsflamman
    if (kick > this.lastKick + .3 && !def.melee) { this.flashT = .05; this.shots++; } this.lastKick = kick; this.flashT -= dt;
    this.flash.visible = this.flashT > 0 && !!W.muzzle; if (this.flash.visible) { this.flash.position.set(...W.muzzle); this.flash.rotation.z = this.shots * 2.4; this.flash.scale.setScalar(k === 'shotgun' ? 1.8 : k === 'raket' ? 2.4 : 1 + (this.shots % 3) * .2); }
    // fäst vid kameran
    cam.updateMatrixWorld(); this.root.position.copy(cam.position); this.root.quaternion.copy(cam.quaternion); this.root.updateMatrixWorld(true);
  }
}
