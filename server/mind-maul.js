'use strict';
/*
 * PIXEL ARENA V0.50 - 夢魘的大腦：對付「揮完要拔劍」的巨劍（歌利亞勇士；方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 看的是武器的 heft.bury、角色的 war，不看角色 id。打法資料（分級、大招）照舊在 server/playbook-rivals.js。
 * 他的節奏分三段，每一段的做法不一樣：
 *   舉劍（打不斷）  出得去的就走出去；出不去就躲到牆後、繞到他背後，或用位移。直直往後跑的話 150 px 跑不完（mind-move.js 的 judge 問 maulCover）
 *   拔劍           全部上去打，控制技能這時候才放（只有這時候暈得到他）；時間快到就先走
 *   劍在肩上       站在他剛好搆不到的地方騙他揮；搆得到他的遠程照打。血少的人站更遠（不讓他疊層）
 * 越戰越勇 3 層以上：全隊拉開，等時間過去；他拔劍而且這一輪打得死他才上。拿盾的不要擋（擋得住也會被推走）。
 *   mauls     這個對手是不是這一類        maulLeft  他還要幾秒才拔得出來（0 = 沒有在拔）      maulBack  現在回頭還來得及走出去嗎
 *   maulMood  要打、要耗、還是要躲（sizeUp 叫的）      maulPlan  這一次怎麼站（rival 叫的）      maulCast  招要不要放（stall 叫的）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff, clearLine } = require('./mind.js');

const P = Mind.prototype, about = Book.about, HR = CFG.HIT_R, D2R = Math.PI / 180;
const RAGE = 3;                         // 越戰越勇幾層以上就全隊拉開
const LATE = 0.3;                       // 看到的是一小段時間以前的他、想到要走也要時間：提早這麼久回頭
const LOW = 0.4;                        // 血剩不到四成：離他遠一點

// 兩種人不照這一套：自己也拿重武器的（歌利亞走不出他的範圍，換血比較划算）、要站著瞄準的（魔彈射手，躲起來比較活得久）
P.mauls = function (f) { const a = this.arm; return !!f && !!f.arm.w && !!f.arm.w.heft && !!f.arm.w.heft.bury && !(a.w && a.w.heft) && !a.circle; };
// 他揮出去（或正要揮）的那一刻
const strike = (f) => f.t.swT + f.arm.wu;
P.maulUp = function (f, now) { return f.t.act === ACT.HEFT || f.t.act === ACT.CLEAVE || (now > f.t.swT && now < strike(f) + f.arm.act + 0.03); };
P.maulLeft = function (f, now) { const end = strike(f) + f.arm.act + f.arm.bury - now; return f.t.act === ACT.BURY || (end > 0 && end < f.arm.bury + 0.05) ? clamp(end, f.t.act === ACT.BURY ? 0.05 : 0, 9) : 0; };
// 走出他的範圍要幾秒（他舉劍的時候還會慢慢往前走，一起算）
P.maulOut = function (f) { return Math.max(0, f.arm.R + 12 + f.sp * 0.3 * f.arm.wu - f.d) / Math.max(50, this.spd * (this.st > 25 ? CFG.SPRINT_MULT * 0.95 : 1)); };
// 他拔出來、再舉一次之前，我走得出去嗎（need = 我還要在這裡待幾秒）
P.maulBack = function (f, now, need) { return this.maulLeft(f, now) + f.arm.wu > this.maulOut(f) + need + LATE; };

/*
 * 他揮下來的那一刻我在 (x, y)：這一下還有幾成打得到我（0 ~ 1）。牆後面打不到；背後約 140° 砍不到，但是他舉劍的時候還能轉身，離揮下來越久越不可靠
 */
P.maulCover = function (f, x, y, left) {
  if (!clearLine(this.look.map, this.wk.G, f.x, f.y, x, y)) return 0.04;
  const off = Math.abs(adiff(Math.atan2(y - f.y, x - f.x), f.t.aim)) - f.arm.arc * D2R / 2; if (off < 0.05) return 1;
  return clamp(0.45 + left * 1.2, 0.45, 0.95);
};

P.maulMood = function (f, R, now) {
  const n = CH.warOfBits(f.t.c, f.t.bits), left = this.maulLeft(f, now), open = left > 0 && this.maulBack(f, now, 0.1);
  // 拔劍的時候：走過去打得到一下、又走得回來
  const reach = this.arm.gun ? this.arm.R * 0.95 : this.arm.R - 3, go = Math.max(0, f.d - reach) / Math.max(50, this.spd * 1.3) + this.arm.wu;
  f.mob = this.backing(f, now) >= 1;
  if (open && go < left + 0.25 && (n < RAGE || this.cinch(f))) return 'fight';
  if (this.cinch(f) && !this.maulUp(f, now) && f.d < reach + 6) return 'fight';                        // 手上現在有的就打得死他
  if (n >= RAGE) return 'away';
  if (this.famished() && left > 0) return 'fight';
  return 'poke';
};

P.maulPlan = function (f, R, pl, now, S, was) {
  const a = this.arm, reach = f.arm.R, up = this.maulUp(f, now), left = this.maulLeft(f, now), low = this.hpf < LOW, mine = a.gun ? a.R * 0.96 : 0;
  this.planAt = Math.min(this.planAt, now + 0.1);         // 他的節奏很快：每 0.1 秒重新看一次
  if (S !== 'fight') this.combo = null;
  this.itch = 0; this.brace = 0; pl.cover = 0; pl.ambush = 0; pl.free = 0; pl.sprint = 1;
  this.note1(S === 'fight' ? 'wedged' : S === 'away' ? 'rage' : up ? 'far' : 'empty', S === 'fight' ? 'strike' : up || S === 'away' ? 'evade' : mine > reach + 14 ? 'poke' : left > 0 ? 'retreat' : 'bait');
  if (S === 'fight') {                                   // 全部上去打：近戰貼到背後那一側，遠程走近一點比較打得中
    pl.id = 'strike'; pl.wG = 1.6; pl.wR = 0.9; pl.wB = 0.95; pl.band = a.gun ? [Math.min(60, a.R * 0.3), Math.max(90, a.R * 0.72)] : [a.R * 0.3, a.R - 5];
    return true;
  }
  if (S === 'away') {
    if (mine > reach + 60 && f.d > reach + 40) { pl.id = 'poke'; pl.band = [reach + 50, mine]; pl.wB = 0.55; pl.wG = 0.8; pl.wR = 1.3; return true; }      // 遠程照樣在遠處磨
    return this.steer(f, R, pl, now, reach + 60);
  }
  if (up) { pl.id = 'evade'; pl.wG = 0; pl.wR = 1.5; pl.wB = 0.1; pl.band = [reach + 6, reach + 80]; return true; }      // 舉起來了：先出去，怎麼出去交給走位（牆後、背後都算）
  pl.id = mine > reach + 14 ? 'poke' : 'bait'; pl.wR = 1.2;
  const keep = low ? 60 : 0;
  if (mine > reach + 14) { pl.band = [reach + 8 + keep * 0.5, Math.max(reach + 30, mine)]; pl.wB = 0.6; pl.wG = 0.9; return true; }
  if (left > 0) { pl.id = 'retreat'; pl.band = [reach + 6, reach + 60]; pl.wB = 0.9; pl.wG = 0.15; return true; }      // 時間到了：退
  // 騙他揮空：在範圍邊上進進出出（每 0.7 秒換一次；血少、體力不夠就只站在外面）
  const tease = !low && this.st > 35 && f.los && Math.floor((now + this.look.id * 0.37) / 0.7) % 2 === 0;
  pl.band = tease ? [reach - 26, reach - 8] : [reach + 8 + keep, reach + 46 + keep]; pl.wB = 0.75; pl.wG = 0.1; if (tease) pl.wR = 0.9;
  return true;
};

// 躲、耗的時候手上的招：控制留到他拔劍才放，位移留著逃；拔劍的時候控制加分
P.maulCast = function (k, u, f, now) {
  if (k.kind === 'onslaught') return null;               // 六秒都放不下盾：下一刀會被他推走
  const s = about(k), left = this.maulLeft(f, now), cc = s.cc >= 0.3;
  if (this.stance === 'fight') { if (!u) return u; const t = (s.delay || 0) + (s.speed ? f.d / s.speed : 0); if ((s.lock || 0) > left + f.arm.wu - this.maulOut(f) * 0.6) return null; if (cc && t < left) u.v += 0.25; return u; }
  if (s.rush || k.kind === 'wrath' || k.kind === 'mount') return null;
  if (!u) return u;
  if (cc && s.shape !== 'set') return null;
  return (s.lock || 0) > 0.3 && f.d < f.arm.R + 20 ? null : u;
};

// 他舉起來了、走的來不及出去、牆後也躲不到：用位移（一次舉劍只用一個）
P.maulSlip = function (now) {
  for (const f of this.near) {
    if (!this.mauls(f) || !f.los || !this.maulUp(f, now)) continue; const at = strike(f), left = at - now; if (left < 0.05 || left > 0.75 || f.d > f.arm.R || f.t.swT === this.maulT) continue;
    if (this.maulOut(f) < left - 0.03) continue;
    const m = this.look.me; const v = this.spd * (this.run ? CFG.SPRINT_MULT : 1) * left; if (this.di && this.maulCover(f, m.x + Mind.DX[this.di] * v, m.y + Mind.DY[this.di] * v, left) < 0.3) continue;
    const z = { x: f.x, y: f.y, r: f.arm.R - HR, at, dmg: f.arm.dmg, touch: 1 }; if (this.dive(now, z)) { this.maulT = f.t.swT; return true; }
  }
  return false;
};
