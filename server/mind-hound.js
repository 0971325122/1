'use strict';
/*
 * PIXEL ARENA V0.64 - 夢魘的大腦：獵犬（方法裝到 Mind.prototype 上，總說明在 server/mind.js；怎麼站、什麼時候放招在 server/playbook-hound.js 的 BOOK.hound）
 *
 * 只看角色資料的 vehicle、武器的 spool / missile、技能的 kind，不看角色 id。別人的車頭朝哪裡、後門開了沒、載了幾個人，畫面上都看得到：
 * senses.js 把它放在 t.car = [車頭方向, 速度, 後門開幾成, 煙霧彈幾顆, 狀態位元, 乘客幾人]。自己的在 look.hud.car（格式在 server/hound.js 開頭）。
 * 開車本身不在這裡：大腦想的還是「往哪個方向走」，手（server/nightmare.js）按下去之前換成油門和轉向（server/hound.js 的 carDrive）。
 *
 *   自己是獵犬
 *     houndArm   拿哪一把、什麼時候開火：遠的、鎖得到的用飛彈，鎖定了才射；近了、打完了換回自動砲（BOOK.hound.hold）
 *     houndTick  有隊友的模式：算誰最快會倒、我多久到得了——來得及就開過去放下後門接他，載到沒有敵人的地方再放他下車
 *     houndBack  站在隊友後面：隊友都不在身邊就不往前
 *   隊友是獵犬
 *     boardHear  聽到車叫人上車：血少、離得近、上得去的人走到車尾上車（boardStep 接手走位）
 *   對手是獵犬
 *     carFlank   有正面裝甲的車（V0.64.6 起獵犬沒有了）：在它正面的近戰繞到車尾；它還沒加速的時候貼上去
 *     houndPick  看到車上有人（車尾亮著燈）：先打那一輛，喊隊友集火
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { WEAPONS, ACT } = require('../shared/weapons.js');
const { Mind, hyp, adiff, SLOT, DB } = require('./mind.js');

const IN = CFG.IN, P = Mind.prototype;
const HALF = 26, EDGE = 60 * Math.PI / 180;

const carOf = (M) => (M.look.me.c && M.look.me.c.vehicle ? M.look.hud.car || null : null);
// 這個人上不上得了車（畫面上看得出來的：角色、飢餓的等級）
const boards = (c, bits) => !!c && !c.vehicle && !c.stats.body && !c.wyrm && !c.phase && !c.npc && !(c.hunger && CH.hungerOfBits(c, bits || 0) >= 3);

// ---------------------------------------------------------------- 自己是獵犬
// 拿哪一把、什麼時候開火。回傳 true = 這一刻的普攻我處理了
P.houndArm = function (now, f) {
  const car = carOf(this); if (!car) return false;
  const L = this.look, m = L.me, h = L.hud, sl = h.sl || [], mi = sl.find((i) => WEAPONS[i].missile), ci = sl.find((i) => WEAPONS[i].spool);
  if (mi === undefined || ci === undefined) return false;
  // 飛彈四發打完比自動砲痛：鎖得到（80 px 以外）就先用它，打完、他貼到鎖不到的地方才換回自動砲；裝填好了、他又離得夠遠再換回來。
  // 換一次武器要一小段時間，所以兩邊的門檻錯開，不會在邊緣來回換
  const M0 = WEAPONS[mi].missile, reload = car[12] > 0, on = m.w === mi, soft = !!(f.t.c && f.t.c.supple);      // 柔體：砲彈打不到，只有飛彈的爆炸算
  const lockable = (f.seen || on) && f.d < WEAPONS[mi].range - 20 && f.d > M0.minLock + (on ? 4 : soft ? 10 : 30);
  const want = !reload && lockable && (!on || h.m > 0) ? mi : ci;
  if (want !== m.w) { if (now >= (this.hkSwap || 0) && !this.busy) { this.hand.weapon(want); this.hkSwap = now + 1.2; this.stats.swaps++; } if (!on) return false; }
  if (!on) return false;                                   // 自動砲：照一般的槍打
  this.look2(f.ang, f.d, 3);                               // 準心放在他身上，等鎖定
  if (car[10] === f.id && car[11] >= 1 && this.hittable(f) && this.podClear(f)) this.bits |= IN.FIRE;      // 鎖定了、飛得過去：按著，一發接一發
  return true;
};
// 飛彈飛不飛得過去：飛彈是照砲塔現在的方向射出去、再慢慢轉向他——所以看的是「砲塔現在指的那條線」前半段有沒有牆（鎖定只要準心在他附近就算，
// 砲塔還沒對正就射，擦著牆角的那幾發會撞在牆上）
P.podClear = function (f) {
  if (!f.los || !f.seen) return false;
  const m = this.look.me, map = this.look.map, off = Math.abs(adiff(this.aim, f.ang));
  if (off > 0.2) return false;
  const go = Math.min(f.d, 140);
  return !map.raycast(m.x, m.y, m.x + Math.cos(this.aim) * go, m.y + Math.sin(this.aim) * go);
};
// 站在隊友後面（BOOK.hound.plan）：身邊 220 px 內沒有隊友、對手又在 300 px 內——不單獨往前，退回去
P.houndBack = function (f, pl, now) {
  if (!this.tm.on || pl.id === 'last') return;
  let near = false, any = null, bd = 1e9; const m = this.look.me;
  for (const o of this.knownMates(now)) { if (!o.seen) continue; const d = hyp(o.x - m.x, o.y - m.y); if (d < 220) near = true; if (d < bd) { bd = d; any = o; } }
  if (near || !any) return;
  if (f.d < 320) { pl.id = 'gather'; pl.free = 0.6; pl.wG = 0.2; this.goTo(any.x, any.y, now); }
};
/*
 * 接人。st：0 沒事、1 開過去、2 門開著等他上來、3 載著走、4 門開著等他下去
 * 「誰最快會倒、我多久到得了」：隊友身邊 170 px 內每個敵人算每秒 22 傷害，他剩下的血 ÷ 這個數字 = 還能撐幾秒；我到他那裡 = 距離 ÷ 100。
 * 來得及（撐得比我到的時間久）、他血在一半以下，才去。同時有好幾個就挑最快會倒的那一個
 */
P.houndTick = function (now) {
  const car = carOf(this); if (!car) return;
  const L = this.look, m = L.me, K = this.hk || (this.hk = { st: 0, id: 0, t: 0 }), k = CH.skillOfKind(m.c, 'ramp'); if (!k || car[15]) return;
  const door = car[13], riders = car[16] || [], E = SLOT[k.slot];
  const foeNear = (x, y, r) => { let n = 0; for (const f of this.foes.values()) if (f.on && now - f.t.t < 1.5 && hyp(f.t.x - x, f.t.y - y) < r) n++; return n; };
  const tap = () => { if (now >= (K.tapAt || 0) && this.press(E)) K.tapAt = now + 0.75; };
  if (K.st === 0) {
    if (door === 2) { if (!riders.length) tap(); else { K.st = 3; K.t = now; } return; }      // 門不該開著
    if (riders.length) { K.st = 3; K.t = now; return; }
    if (this.hpf < 0.35 || now < (K.next || 0)) return;
    let best = null, bv = 1e9;
    for (const o of this.knownMates(now)) {
      if (!o.seen || !boards(o.c, o.k && o.k.bits) || o.hpf > 0.5) continue;
      const d = hyp(o.x - m.x, o.y - m.y), eta = d / 100, ttd = (o.hpf * (o.k ? o.k.max || 100 : 100)) / Math.max(8, foeNear(o.x, o.y, 170) * 22);
      if (eta > ttd + 0.5 || d > 420) continue;
      if (ttd < bv) { bv = ttd; best = o; K.eta = eta; K.ttd = ttd; }
    }
    if (best) { K.st = 1; K.id = best.id; K.t = now; this.stats.pickups = (this.stats.pickups || 0) + 1; }
    return;
  }
  const mate = this.knownMates(now).find((o) => o.id === K.id);
  if (K.st === 1) {
    if (!mate || !mate.seen || mate.hpf > 0.7 || now - K.t > 7) { K.st = 0; K.next = now + 2; return; }
    const d = hyp(mate.x - m.x, mate.y - m.y);
    if (d > 70) { this.plan.id = 'aid'; this.plan.free = 0.7; this.goTo(mate.x, mate.y, now); return; }
    K.st = 2; K.t = now; tap();
    return;
  }
  if (K.st === 2) {                                        // 停著等他從車尾走進來
    this.hkStill = now + 0.3;
    if (door === 0) tap();
    if (riders.length) { if (door === 2) tap(); K.st = 3; K.t = now; return; }
    if (now - K.t > 4 || !mate || mate.hpf > 0.8) { if (door === 2) tap(); K.st = 0; K.next = now + 3; }
    return;
  }
  if (K.st === 3) {                                        // 載著走：門關好，離開敵人
    if (door === 2) tap();
    if (!riders.length) { K.st = 0; K.next = now + 2; return; }
    const hot = foeNear(m.x, m.y, 260);
    if (hot) { const f = this.T; if (f) this.flee(f, now, 0.8); this.plan.id = 'retreat'; }
    if ((!hot && now - K.t > 1.5) || now - K.t > 9) { K.st = 4; K.t = now; }
    return;
  }
  if (K.st === 4) {                                        // 到了：停車開門
    this.hkStill = now + 0.3;
    if (door === 0) tap();
    if (!riders.length || now - K.t > 5) { if (door === 2) tap(); K.st = 0; K.next = now + 4; }
  }
};
// 這一刻要不要停在原地（等人上下車）
P.houndHalt = function (now) { return !!this.hkStill && now < this.hkStill; };

// ---------------------------------------------------------------- 隊友是獵犬
// 聽到車叫人上車：m = 那一句話。血少、離得近、上得去才去
P.boardHear = function (m, now) {
  const me = this.look.me; if (!boards(me.c, me.bits) || this.hpf > 0.5 || this.look.cab) return false;
  const t = this.look.tracks.get(m.from); if (!t || !t.car || hyp(t.x - me.x, t.y - me.y) > 240) return false;
  this.boardTo = { id: m.from, until: now + 5 }; return true;
};
// 走到車尾、再往車裡走。回傳 true = 這一刻的走位我決定了（mind-move.js 的 walk 一開始問）
P.boardStep = function (now) {
  const B = this.boardTo; if (!B) return false;
  const L = this.look, me = L.me, t = L.tracks.get(B.id);
  if (now > B.until || L.cab || !t || !t.alive || !t.car || now - t.t > 1 || t.car[2] < 0.05 && now > B.until - 3.5) { this.boardTo = null; return false; }
  const h = t.car[0], rx = t.x - Math.cos(h) * (HALF + 12), ry = t.y - Math.sin(h) * (HALF + 12), d = hyp(rx - me.x, ry - me.y);
  // 還沒到車尾正後方：先走過去；到了就朝車頭的方向走進去
  const lat = Math.abs(-(me.x - t.x) * Math.sin(h) + (me.y - t.y) * Math.cos(h)), behind = -((me.x - t.x) * Math.cos(h) + (me.y - t.y) * Math.sin(h));
  const ang = behind > HALF - 2 && lat < 7 ? h : Math.atan2(ry - me.y, rx - me.x);
  if (!(behind > HALF - 2 && lat < 7) && d > 90) { this.goTo(rx, ry, now); return false; }
  const di = 1 + ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  this.di = di; this.run = 0; this.moveBits = DB[di]; this.stats.boards = (this.stats.boards || 0) + 1;
  return true;
};

// ---------------------------------------------------------------- 對手是獵犬
// 我在它正面（車頭 120° 裡）、又是近戰：繞到車尾。它還沒加速（速度不到 40）就直接貼上去
P.carFlank = function (f, pl, now) {
  const t = f.t; if (!t.car || !(t.c && t.c.frontArmor) || this.arm.gun || pl.id === 'retreat' || pl.id === 'last' || f.d > 300 || f.d < 34) return;
  const h = t.car[0], front = Math.abs(adiff(f.ang + Math.PI, h)) < EDGE;
  if (!front) return;
  if (Math.abs(t.car[1]) < 40 && f.d < 120) { pl.sprint = 1; return; }      // 還沒動起來：衝上去
  pl.free = 0.5; pl.sprint = 1; this.goTo(t.x - Math.cos(h) * (HALF + 14), t.y - Math.sin(h) * (HALF + 14), now);
  this.stats.flanks = (this.stats.flanks || 0) + 1;
};
// 挑對手的時候：車上有人的那一輛加分（打爆了裡面的人一起受傷），喊隊友集火
P.houndPick = function (f, now) {
  const t = f.t; if (!t.car || !(t.car[5] > 0)) return 0;
  if (this.tm.on && f.seen && f.d < 420) this.callOut('focus', f.id, { x: t.x, y: t.y }, now, 6);
  return 0.3;
};
// 它的煙霧彈擋不擋得住我的招：躲在煙裡的人看不到，不用另外處理（眼睛本來就收不到那一列）

module.exports = { boards };
