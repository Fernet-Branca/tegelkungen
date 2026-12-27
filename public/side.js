// Sidouppdragen. De utspelas helt eller delvis inomhus. Texten finns i text/sv.json under "side".
import * as THREE from 'three';

const arr = c => new THREE.Color(c).toArray(), R = Math.random;
// Var i rummet uppdragsgivaren tas emot (meter från rummets mitt), och vem som i så fall får ställas dit.
export const GIVERS = {
  bokskulden: { at: [3, 2.4] }, ringen: { at: [-.6, -.2] }, nattskiftet: { at: [-2.6, -1.4] }, beskyddet: { at: [0, -1.9] },
  kortspelet: { at: [2.4, 2.4], npc: [3.3, 1.9, { sex: 0, top: '#17191c' }] }, mappen: { at: [-1, -1] },
};

export const SIDE = {
  async bokskulden(X, T) {
    const at = [[-3.6, -1.5], [3.6, -1.5], [0, -3]], found = 1 + (R() * 2 | 0); let left = at.map(p => ['bibliotek', p[0], p[1], 'Leta i hyllan']);
    for (let i = 0; i < 3; i++) { this.goal(0, 3 - i); const hit = await this.act(left); left = left.filter((_, j) => j !== hit); if (i >= found) break; this.g.ui.say('Kim', T.mid.tomt[i % T.mid.tomt.length], 3); }
    const v = await this.say(T.mid.fynd); this.live(X); if (v === 'behåll') X.pay = 2; return v;
  },
  async ringen(X, T) {
    const g = this.g; this.goal(0); await this.act([['salong', -1.4, -1.4, 'Fråga frisören']]); await this.say(T.mid.frisör); this.live(X);
    this.goal(1); await this.outside();
    const p = g.city.snap([g.pos.x + 24, g.pos.z + 10]), t = this.man(p, { weapon: 'fist', hp: 90, foe: null, top: arr('#3b3b3f'), sex: 0, cash: 0 }); this.runner(t, 4.6); X.quiet = ['misshandel']; t.onDeath = () => this.fail('Han skulle leva');
    await this.until(() => { g.dest = { x: t.x, z: t.z }; return t.hp < 60 || (!g.car && this.close([t.x, t.z], 1.5) && (X.near = (X.near || 0) + 1) > 20); });
    t.caught = t.immortal = true; g.setGoal(null); const v = await this.say(T.mid.fast); this.live(X); t.caught = false; this.goal(2); await this.act([['pantbank', -.6, -.2, 'Lämna ringen']]); return v;
  },
  async nattskiftet(X, T) {
    this.goal(0); await this.act([['mat:pizza1', 0, -1.9, 'Fråga om kvällens gäster']]); await this.say(T.mid.pizza); this.live(X);
    this.timer(240, 'Medicinen hann bli förstörd'); this.goal(1); await this.act([['gym', 0, -3, 'Öppna skåpet']]); this.g.ui.say(...T.mid.väska[0]);
    this.goal(2); await this.act([['vard', -2.6, -1.4, 'Lämna väskan']]); X.end = null;
  },
  async beskyddet(X, T) {
    const g = this.g; this.goal(0); await this.inside('mat:pizza1'); await this.secs(2); await this.say(T.mid.in); this.live(X);
    this.goal(1); await this.brawl('mat:pizza1', [[-1.2, 3.2, { weapon: 'bat', sex: 0 }], [1.2, 3.2, { weapon: 'fist', sex: 0 }]]);
    g.ui.say(...T.mid.ute[0]);
  },
  async kortspelet(X, T) {
    const g = this.g; let left = [['kallare', -2, .8, 'Titta på tjugoettbordet'], ['kallare', 2, .8, 'Titta på tärningsbordet']];
    while (left.length) { this.goal(0, left.length); const i = await this.act(left), was = left[i][1]; left = left.filter((_, j) => j !== i); g.ui.say(...T.mid[was < 0 ? 'kort' : 'tärning'][0]); }
    this.goal(1); await this.act([['kallare', -.8, .6, 'Konfrontera spelaren']]); await this.say(T.mid.fusk); this.live(X);
    this.goal(2); await this.outside(); const p = g.city.snap([g.pos.x + 14, g.pos.z - 8]), t = this.man(p, { weapon: 'fist', hp: 100, foe: null, top: arr('#6b6355'), sex: 1, cash: 0 }); this.runner(t, 4.9); X.quiet = ['misshandel']; t.onDeath = () => this.fail('Kalle ville ha pengarna, inte en död');
    await this.until(() => { g.dest = { x: t.x, z: t.z }; return t.hp < 70 || (!g.car && this.close([t.x, t.z], 1.5) && (X.near = (X.near || 0) + 1) > 20); });
    t.caught = t.immortal = true; g.setGoal(null); const v = await this.say(T.mid.fast); this.live(X); t.caught = false; if (v === 'dela') X.pay = 1.6; this.goal(3); await this.act([['kallare', 2.4, 2.4, 'Rapportera till Kalle']]); return v;
  },
  async mappen(X, T) {
    this.goal(0); await this.act([['livs', 3, 2, 'Köp kaffe och bulle']]); this.g.sound.ui('money'); this.goal(1); await this.act([['polis', -1, -1, 'Bjud på fika']]); await this.say(T.mid.fika); this.live(X);
    this.timer(45, 'Fikan tog slut och du blev upptäckt'); this.goal(2); await this.act([['polis', 3.4, -3, 'Ta mappen ur arkivet']]); X.end = null;
    this.goal(3); await this.act([['bibliotek', 3, 2.4, 'Lämna mappen']]); await this.say(T.mid.arkiv); this.live(X);
  }
};
