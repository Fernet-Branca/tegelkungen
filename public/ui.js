// Mätare, texter, dialoger och menyer. Allt ligger i vanlig HTML ovanpå världen.
import * as THREE from 'three';

const el = (tag, cls, html = '', parent) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; parent?.append(e); return e; };
export const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export const kr = n => Math.round(n).toLocaleString('sv-SE') + ' kr';

export class Ui {
  constructor(g) {
    this.g = g; const H = this.hud = document.getElementById('hud');
    this.box = el('div', 'stat', '<div class="stars"></div><div class="money"></div><div class="weapon"></div><div class="bar hp"><i></i></div><div class="bar armor"><i></i></div><div class="effects"></div>', H); [this.eStars, this.eMoney, this.eWeapon, this.eHp, this.eArmor, this.eFx] = this.box.children;
    this.speed = el('div', 'speed', '', H); this.cross = el('div', 'cross', '', H); this.pr = el('div', 'prompt', '', H); this.goal = el('div', 'goal', '', H); this.sub = el('div', 'sub', '', H); this.clock = el('div', 'clock', '', H);
    this.hurtE = el('div', 'hurt', '', document.body); this.fadeE = el('div', 'fade', '', document.body); this.menuE = el('div', 'menu', '', document.body); this.menuE.hidden = true; this.talkE = el('div', 'talk', '', document.body); this.talkE.hidden = true;
    this.bubbles = Array.from({ length: 6 }, () => ({ e: el('div', 'bubble', '', H), t: 0, p: null })); this.last = {}; this.v = new THREE.Vector3(); this.red = 0; this.sel = 0;
    addEventListener('keydown', e => { if (!this.menuE.hidden) this.menuKey(e); else if (!this.talkE.hidden) this.talkKey(e); }, true);
    this.talkE.onclick = e => { const b = e.target.closest('button'); if (b) this.pick?.(+b.dataset.i); else if (!this.choices) this.pick?.(0); };
  }
  put(k, e, v) { if (this.last[k] !== v) { this.last[k] = v; e.innerHTML = v; } }
  pain(k) { this.red = Math.min(1, this.red + k); }
  prompt(s) { this.put('pr', this.pr, s ? `<b>E</b> ${esc(s)}` : ''); }
  objective(s) { this.goalText = s; this.put('goal', this.goal, s ? s.split('\n').map((t, i) => (i ? `<small>${esc(t)}</small>` : esc(t))).join('') : ''); }
  /** Undertext en stund. */
  say(who, text, sec = 2 + text.length * .055) { this.sub.innerHTML = `${who ? `<b>${esc(who)}</b> ` : ''}${esc(text)}`; this.subT = sec; }
  bubble(p, text, sec = 2.6) { if (this.bubbles.some(b => b.p === p && b.t > 0)) return; const b = this.bubbles.find(q => q.t <= 0); if (!b) return; b.p = p; b.t = sec; b.e.textContent = text; }
  update(dt, w, h) {
    const g = this.g, P = g.P, W = g.fight.w, a = P.guns[P.weapon], s = Math.ceil(g.police.stars);
    this.put('st', this.eStars, s ? '<span>' + '★'.repeat(s) + '</span>' + '☆'.repeat(5 - s) : ''); this.eStars.classList.toggle('blink', g.police.hiding);
    this.put('m', this.eMoney, kr(P.money)); this.put('w', this.eWeapon, W.name + (W.mag && a ? ` <b>${g.fight.reloadT > 0 ? '…' : a.mag}</b> / ${a.ammo}` : ''));
    const hp = Math.max(0, P.hp / P.maxHp).toFixed(2), ar = (P.armor / 100).toFixed(2); if (this.last.hp !== hp) { this.last.hp = hp; this.eHp.firstChild.style.transform = `scaleX(${hp})`; } if (this.last.ar !== ar) { this.last.ar = ar; this.eArmor.firstChild.style.transform = `scaleX(${ar})`; this.eArmor.style.visibility = +ar ? '' : 'hidden'; }
    this.put('fx', this.eFx, g.effectText?.() || ''); this.put('sp', this.speed, g.car ? `${Math.abs(g.car.v * 3.6) | 0}<small> km/h</small>${g.car.hp < 40 ? '<em>Bilen är illa skadad</em>' : ''}` : ''); this.put('ck', this.clock, g.clockText());
    this.cross.hidden = !(g.aiming || g.faceAim > 0 && !W.melee) || !!g.car; if (!this.cross.hidden) this.cross.style.setProperty('--g', 5 + g.fight.kick * 9 + (g.aiming ? 0 : 7) + 'px');
    this.red = Math.max(0, this.red - dt * 1.3); const low = P.hp < 25 && P.hp > 0 ? .3 + .1 * Math.sin(g.time * 5) : 0, o = Math.max(this.red * .75, low).toFixed(2); if (this.last.o !== o) { this.last.o = o; this.hurtE.style.opacity = o; }
    const X = g.story.cur; if (X?.end) { const l = Math.max(0, X.end - g.time); this.put('tm', this.timer ||= el('div', 'timer', '', this.hud), `${l / 60 | 0}.${String(l % 60 | 0).padStart(2, '0')}`); } else if (this.timer) this.put('tm', this.timer, '');
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.sub.innerHTML = '';
    for (const b of this.bubbles) { if (b.t > 0) { b.t -= dt; const v = this.v.set(b.p.x, b.p.y + 2.05, b.p.z), d = v.distanceTo(g.camera.position); v.project(g.camera); const on = b.t > 0 && v.z < 1 && d < 28; b.e.style.opacity = on ? 1 : 0; if (on) b.e.style.transform = `translate(${(v.x * .5 + .5) * w}px, ${(.5 - v.y * .5) * h}px) translate(-50%, -100%) scale(${Math.min(1, 7 / d + .45)})`; } else if (b.e.style.opacity !== '0') b.e.style.opacity = 0; }
  }
  /** Tonar till svart, kör fn och tonar tillbaka. */
  async fade(text, fn, hold = 1400) { this.fadeE.innerHTML = text ? `<p>${esc(text)}</p>` : ''; this.fadeE.classList.add('on'); this.g.frozen++; await this.g.wait(650); await fn?.(); await this.g.wait(hold); this.fadeE.classList.remove('on'); this.g.frozen--; }

  // ---- menyer
  menu(title, text, items, close) { this.token = {}; this.items = items; this.onClose = close; this.sel = Math.max(0, items.findIndex(i => !i.off)); this.head = [title, text]; this.g.setState('menu'); this.menuE.hidden = false; this.drawMenu(); }
  drawMenu() {
    const [t, x] = this.head; this.menuE.innerHTML = `<div><h2>${esc(t)}</h2>${x ? `<p>${esc(x).replace(/\n/g, '<br>')}</p>` : ''}<div class="items"></div><p class="tip">Kontanter: ${kr(this.g.P.money)} · Pilar och Enter, eller musen · Esc stänger</p></div>`;
    const box = this.menuE.querySelector('.items'); this.items.forEach((it, i) => { const b = el('button', i === this.sel ? 'sel' : '', `<span>${esc(it.label)}${it.info ? `<small>${esc(it.info)}</small>` : ''}</span><em>${it.price !== undefined ? kr(it.price) : esc(it.right || '')}</em>`, box); b.disabled = !!it.off || (it.price > this.g.P.money && !it.sell); b.onclick = () => this.use(i); if (i === this.sel) requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest' })); });
  }
  use(i) { const it = this.items[i]; if (!it || it.off || (it.price > this.g.P.money && !it.sell)) { this.g.sound.ui('no'); return; } if (it.price && !it.free) this.g.money(it.sell ? it.price : -it.price); else this.g.sound.click(1700); const n = this.token = {}; it.act?.(); if (this.token !== n) return; if (it.keep) { if (it.keep !== true) this.items = it.keep(); this.drawMenu(); } else this.closeMenu(); }
  /** Byter innehåll i en öppen meny. */
  swap(title, text, items, close = this.onClose) { if (this.menuE.hidden) return this.menu(title, text, items, close); this.token = {}; this.items = items; this.head = [title, text]; this.onClose = close; this.sel = 0; this.drawMenu(); }
  closeMenu() { if (this.menuE.hidden) return; this.token = {}; this.menuE.hidden = true; const f = this.onClose; this.onClose = null; this.g.resume(); f?.(); }
  menuKey(e) {
    const n = this.items.length; e.stopPropagation(); if (['ArrowDown', 'KeyS'].includes(e.code)) this.sel = (this.sel + 1) % n; else if (['ArrowUp', 'KeyW'].includes(e.code)) this.sel = (this.sel + n - 1) % n;
    else if (['Enter', 'KeyE', 'Space'].includes(e.code)) { e.preventDefault(); if (!e.repeat) this.use(this.sel); return; } else if (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'KeyI') { e.preventDefault(); this.closeMenu(); return; } else if (/^Digit[1-9]$/.test(e.code)) { this.sel = Math.min(n - 1, +e.code[5] - 1); } else return;
    e.preventDefault(); this.g.sound.click(2400); this.drawMenu();
  }

  // ---- samtal
  /** rader: [vem, text] eller { val: [[text, svar]] }. Ger det sista valet. */
  async talk(lines) {
    this.g.frozen++; this.g.safe++; let got = null; this.talkE.hidden = false; this.pr.hidden = true;
    for (const l of lines) {
      if (Array.isArray(l)) { this.show(l[0], l[1]); this.g.sound.voice('prat', null, l[2] || 1); await new Promise(r => { this.choices = null; this.pick = r; }); }
      else { this.show(l.who || '', l.text || '', l.val); got = await new Promise(r => { this.choices = l.val; this.pick = i => l.val[i] && r(l.val[i][1]); }); }
      this.g.sound.click(1900);
    }
    this.pick = null; this.choices = null; this.talkE.hidden = true; this.pr.hidden = false; this.g.frozen--; this.g.safe--; return got;
  }
  show(who, text, val) { const locked = !!document.pointerLockElement; this.talkE.innerHTML = `<div>${who ? `<b>${esc(who)}</b>` : ''}<p>${esc(text)}</p>${val ? '<ol>' + val.map((v, i) => `<li><button data-i="${i}">${esc(v[0])}</button></li>`).join('') + '</ol>' : `<small>${locked ? 'E eller klick' : 'E'} fortsätter</small>`}</div>`; this.shown = performance.now(); }
  talkKey(e) { if (e.repeat || performance.now() - this.shown < 180) { if (/^(Digit|KeyE|Space|Enter)/.test(e.code)) e.stopPropagation(); return; } if (this.choices) { if (/^(Digit|Numpad)[1-9]$/.test(e.code)) { e.stopPropagation(); this.pick?.(+e.code.at(-1) - 1); } } else if (['KeyE', 'Space', 'Enter'].includes(e.code)) { e.stopPropagation(); e.preventDefault(); this.pick?.(0); } }
}
