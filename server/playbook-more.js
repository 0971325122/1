'use strict';
/*
 * PIXEL ARENA V0.34 - 夢魘的打法資料（第二批：巫妖、巫女、聖誕魔人、魅魔、魔彈射手、皮行者；V0.43 魅影、V0.47 樂團指揮）
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭；這裡只是把另外八個角色分開放，檔案才不會太長。最後由 playbook.js 呼叫 install()。
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');

const HR = CFG.HIT_R, IN = CFG.IN, FL = CFG.FL;
const adiff = (a, b) => { let d = (a - b) % 6.283185307; if (d > 3.141592654) d -= 6.283185307; else if (d < -3.141592654) d += 6.283185307; return d; };

module.exports = function install(BOOK, T) {
  const { about, USE } = T;

  // ================================================================== 巫妖
  // 他身上有幾層咒印（頭上的標記，大家都看得到）
  const marks = (f) => ((f.t.fl & FL.CURSE1) ? 1 : 0) + ((f.t.fl & FL.CURSE2) ? 2 : 0);
  const full3 = new WeakMap();
  // 引爆三層的時候這一招實際多痛（每層 12）
  const blown = (M, k, s) => { let a = full3.get(k); if (!a) { const C = M.look.me.c.curse; a = Object.assign({}, s, { dmg: s.dmg + (C ? C.damage * C.max : 0) }); full3.set(k, a); } return a; };
  // 咒印還沒刻滿先不引爆。例外：這一下就打得死他、自己快死了、上一招才剛引爆完正要接下一招（他身上沒有東西可以浪費）、
  // 或僵持太久（咒言一直被閃掉，刻不上去）：先用技能打開局面
  const ripe = (M, k, f, s, now) => {
    const C = M.combo, next = C && C.hit && C.f === f && C.steps[C.i] === k.kind;
    const n = marks(f), kill = f.hpe <= s.dmg * (s.shape === 'spot' ? 0.5 : 0.85) + n * 12;                      // 地上的圈他走得開，通常吃不滿
    if (n < 3 && !kill && !(next && n < 2) && M.itch < 0.7 && M.plan.id !== 'last' && !(M.hpf < 0.35 && f.d < 90)) return null;
    return M.rateShape(k, n >= 3 ? blown(M, k, s) : s, f, now);
  };
  BOOK.lich = {
    style: '卷軸先刻滿三層咒印，再用技能引爆；空間巫術留著保命',
    // 卷軸打得到、技能放得到、他又搆不到我的地方
    band: (M, f) => (f.arm.gun ? [120, 190] : [Math.max(120, f.arm.R + 70), 205]),
    combos: [
      { id: '低語安息', steps: ['whisper', 'gravearms', 'firewave'] },                                    // 被拖慢的人走不出巨手的圈，每一下又會暈
      { id: '漩渦安息', steps: ['vortex', 'gravearms'] },                                                // 漩渦把人往中間吸，巨手剛好捶在那裡
      { id: '恐懼安息', steps: ['dread', 'gravearms', 'vortex'] },                                        // 混亂四秒：不能放技能，多痛三成
      { id: '火浪低語', steps: ['firewave', 'whisper', 'gravearms'] },
      { id: '安息火浪', steps: ['gravearms', 'firewave'] }                                               // 巨手每一下都會暈：火浪一定吃得滿
    ],
    strong: (v) => (v.cd('gravearms') < 0.3 && v.cd('firewave') < 0.3 ? 0.4 : 0),
    weak: (v) => (v.cd('gravearms') > 2 && v.cd('firewave') > 2 ? 0.6 : 0) + (v.cd('blink') > 1 ? 0.3 : 0),      // 兩招都放掉了、又沒有瞬移：接下來十秒只剩卷軸
    prefer: (M, f) => marks(f) * 0.15 + (f.hpe < 60 ? 0.3 : 0) - (f.t.c.id === 'lich' ? 0 : 0.1),
    use: {
      firewave: ripe, gravearms: ripe, vortex: ripe, tether: ripe,
      // 窸窣（拖慢、變暗）、恐懼（不能放技能）也會引爆；但他已經貼上來的時候，先保命
      whisper(M, k, f, s, now) { return marks(f) < 3 && f.d < f.arm.R + 34 && f.chase && !f.arm.gun ? M.rateShape(k, s, f, now) : ripe(M, k, f, s, now); },
      dread(M, k, f, s, now) { return marks(f) < 3 && f.d < f.arm.R + 34 && f.chase && !f.arm.gun ? M.rateShape(k, s, f, now) : ripe(M, k, f, s, now); }
    },
    vs: {
      banshee: { edge: -0.45, note: '卷軸比咒言遠：在 230 px 外面刻印；她三層淚水之後就一樣遠了，先收掉她' },
      vampire: { edge: 0.75, way: 'far', band: [195, 240], note: '夜宴打不到 210 px 以外：站在卷軸搆得到、血流搆不到的那一圈刻咒印；他飛過來就用窸窣拖住他' },
      wendigo: { edge: 0.75, way: 'far', band: [150, 210], note: '走得慢又沒有遠程：一直退著刻咒印，滿三層再引爆；他蓄力擲戟的那一秒橫著走' },
      lich: { edge: 0, note: '誰先刻滿三層誰先引爆：自己頭上疊到兩層就先躲到牆後，等咒印過期' },
      dullahan: { edge: 0.2, note: '騎馬兩三步就到身邊：恐懼和窸窣留給他衝過來的時候，瞬移留到他衝空之後' },
      succubus: { edge: 0.15, note: '飛吻看得到，橫著走就閃得掉；她要靠近才有香霧，走過來的路上剛好刻滿三層' },
      marksman: { edge: 0.95, note: '他瞄準的時候站著不動：走到看得到他的地方，刻滿直接引爆' },
      skinwalker: { edge: 0.9, note: '他撲過來只有 150 px：保持距離就碰不到我。走路沒有腳步聲的人先刻一層試試' },
      yulefiend: { edge: -0.05, way: 'far', band: [195, 240], cover: 0.6, note: '不要走進他的禮物盒和煙囪；他走得慢，在外圍刻印，等他追出來再引爆' },
      miko: { edge: 0.15, note: '結界擋得住咒言，又會把人連瞬移一起關住：符咒落下來先往外走；她身後有鳥居（供奉滿了）就離遠一點' },
      fortuna: { edge: 0.35, note: '卷軸和絲線互相都閃得掉：先用窸窣或巨手逼她走位再刻印。道破會封掉一招，不要只靠安息之臂；被結盟就等三秒、站到她旁邊再剪斷' },
      conductor: { edge: 0.8, note: '台上不會動：巨手、火全部丟在台子上；台上的人刻不了咒印、恐懼也沒用，只算傷害' },
      phantom: { edge: -0.9, note: '他的面具先吃 50：卷軸慢慢刻，滿三層才引爆；恐懼對他沒有用（斬斷思維解得掉）' },
      goliath: { edge: 0.65, way: 'far', band: [150, 215], note: '走得最慢的靶子：火、巨手、漩渦全部放得中，離他遠一點就好' }
    }
  };

  // ================================================================== 巫女
  const offers = (M) => M.look.hud.of || 0;
  // 看得出來、清得掉的增益有幾種（清淨事祓每清掉一種多 10 傷害）
  const boons = (f) => { const t = f.t, x = CHARS.lureOf(t.lx); return (CHARS.mountedOfBits(t.bits) && t.c.mount ? 1 : 0) + ((t.fl & (FL.ONSLAUGHT | FL.EMPOWER)) ? 1 : 0) + ((t.fl & FL.FRENZY) ? 1 : 0) + (t.act === ACT.MUGA ? 1 : 0) + (x.haze ? 1 : 0) + (x.envy ? 1 : 0) + (x.sled ? 1 : 0) + (x.toy ? 1 : 0); };
  const both = (M, s) => M.mineCd('kekkai') < s && M.mineCd('harae') < s;
  /*
   * 供奉滿了要走哪一套：
   *   結界和清淨事祓都好了 → 用結界關住他，自己走出來，再用清淨事祓
   *   結界還在冷卻（剛開過無我，兩招共用冷卻）、關不住的人（撞得碎）、一次圍上來三個、或對這個角色划不來（vs.seal 寫 0）→ 三千大世界
   */
  const sealing = (M, f, s) => both(M, s || 0.3) && M.vs.seal !== 0 && !f.t.c.boss && !CHARS.anchored(f.t.c, CHARS.hungerOfBits(f.t.c, f.t.bits)) && M.crowd(M.selfFoe, 110) < 3;
  const since = (M, kind, now) => { const k = CHARS.skillOfKind(M.look.me.c, kind); return k ? now - (M.castAt[k.uid] || -99) : 99; };
  BOOK.miko = {
    style: '普攻疊供奉，滿了才放關鍵技能；結界關住人之後接清淨事祓',
    band: () => null,
    combos: [
      { id: '封鎖淨化', steps: ['kekkai', 'harae'] },
      { id: '炎象無我', steps: ['homura', 'muga', 'hit', 'hit'] }
    ],
    strong: (v) => (v.act === ACT.MUGA || v.act === ACT.SANZEN ? 1 : CHARS.lureOf(v.lx).torii ? 0.6 : 0),      // 身後浮現鳥居 = 供奉滿了
    weak: (v) => (v.cd('muga') > 3 && v.cd('homura') > 3 && v.act !== ACT.MUGA ? 0.4 : 0),
    // 平常待在荒魂（普攻帶火）；供奉滿了、又放得了結界和清淨事祓就換和魂
    stance: (M, f, now) => (M.mineCd('harae') < 0.3 && (f.cage || since(M, 'kekkai', now) < 1.5) || (offers(M) >= 10 && sealing(M, f)) ? 0 : 1),
    // 結界落下來了：走到清淨事祓蓋得住整個圈的地方（自己進出結界不受影響）
    plan(M, f, pl, now) {
      if (M.mineCd('harae') > 0.3 || !(f.cage || since(M, 'kekkai', now) < 1.2) || pl.id === 'retreat') return;
      pl.id = 'combo'; pl.band = f.arm.gun ? [10, 60] : [f.arm.R + 8, 84]; pl.wB = 0.6; pl.sprint = 1;
    },
    use: {
      // 供奉滿了才放；結界快好了就留給結界那一套（兩招共用冷卻），快打死的人也不浪費在他身上。快死的時候例外：展開的時候打不到我
      sanzen(M, k, f, s, now) { return M.hpf < 0.3 || (offers(M) >= 10 && !sealing(M, f, 4) && (f.hpe > 45 || M.hpf < 0.5 || M.crowd(M.selfFoe, 110) > 1)) ? M.rateShape(k, s, f, now) : null; },
      kekkai(M, k, f, s, now) { return offers(M) >= 10 && sealing(M, f) ? USE.kekkai(M, k, f, s, now) : null; },
      // 關住了就接著淨化；沒關住的話，要他身上有兩種以上清得掉的東西才值得用滿的供奉
      harae(M, k, f, s, now) {
        if (f.cage) { const p = M.pSelf(f, k.radius, k.charge), late = f.cage.until - now < k.charge + 0.8; return p > (late ? 0.35 : 0.7) ? { v: 0.45 * p + boons(f) * 0.1, tol: 9 } : null; }
        return offers(M) >= 10 && boons(f) > 1 ? M.rateShape(k, Object.assign({}, s, { max: k.ansRadius, r: k.ansRadius }), f, now) : null;
      },
      homura(M, k, f, s, now) { return offers(M) >= 10 && (M.mineCd('kekkai') < 5 || M.mineCd('harae') < 5) ? null : undefined; },
      // 無我和結界共用冷卻：供奉快滿了、清淨事祓也還在，就留著給結界（快撐不住了例外）
      muga(M, k, f, s, now) { return offers(M) >= 5 && M.mineCd('harae') < 6 && M.hpf > 0.45 ? null : f.los && f.d < M.arm.R + 20 && f.hpe > 25 ? { v: 0.35, tol: 9 } : null; }
    },
    vs: {
      banshee: { edge: 0.55, note: '結界擋得住咒言；清淨事祓清得掉隊友身上的蝴蝶，看到快滿了就揮' },
      vampire: { edge: 0.25, note: '他要站在 90 ~ 150 px 磨：結界落在中間血流就過不來；他換成爪子貼上來就開無我' },
      wendigo: { edge: 0.05, note: '第 2 級以前關得住他：結界之後接清淨事祓。第 2 級以後他會直接撞碎，留著無我換血' },
      lich: { edge: -0.15, note: '他怕被關住（瞬移也出不去）：供奉滿了用結界關住再接清淨事祓' },
      dullahan: { edge: 0.6, seal: 0, note: '衝撞進不了結界，清淨事祓會讓他下馬：等他衝空再放三千大世界' },
      succubus: { edge: 0.65, note: '看到飛吻就跳神樂：跳的時候新中的也馬上清掉。她撲上來就用無我換血' },
      marksman: { edge: 0.95, note: '他站著瞄準的時候走過去；法陣的線看得到，橫著走開就好' },
      skinwalker: { edge: 0.95, note: '160 px 內看得穿他的偽裝，爪子又比御幣短：先打再說' },
      yulefiend: { edge: 0.25, note: '160 px 內看得出哪個盒子是陷阱：繞過去打他；清淨事祓可以把地上的陷阱清掉' },
      miko: { edge: 0, note: '誰先疊滿供奉誰先開大：看到她身後浮現鳥居就拉開，不要站進她的神龕' },
      fortuna: { edge: 0.9, note: '絲線過不了結界，她又跑不贏：直接走過去打，供奉很快就滿；三千大世界等她用掉道破再放' },
      conductor: { edge: 0.85, note: '結界把他和隊友隔開；三千大世界綁不住台上的人，只拿來砍台子' },
      phantom: { edge: -0.25, note: '結界關住他，他的滑步也出不去；他開斬斷思維的六秒退到結界另一邊' },
      goliath: { edge: -0.45, note: '結界關得住他：圈外打一輪、等他揮空；三千大世界等他收劍再展開，淨化清得掉他的勇士' }
    }
  };

  // ================================================================== 皮行者
  const worn = (M) => { const w = M.look.hud.wr; return w && w[0] === 2 ? w[1] : 0; };                       // 穿著皮，還剩幾秒
  const behind = (f) => Math.abs(adiff(f.t.aim, f.ang + Math.PI)) > 1.45;                                     // 我在他背後那一半
  // 可以動手了：貼到背後、或他正好動不了、或我已經露餡
  const striking = (M, f, now) => { if (now < (M.memo.strike || 0)) return true; if (f.los && f.d < M.arm.R - 2 && (behind(f) || f.still > 0.3)) { M.memo.strike = now + 1; return true; } return now - M.hurtAt < 0.6; };
  BOOK.skinwalker = {
    style: '穿皮混到落單的人背後才動手；正面只打一下就退，好了再進去',
    dart: true,
    band: () => null,
    combos: [
      { id: '撲倒撕抓', steps: ['dash', 'hit', 'hit', 'hit'] },
      { id: '恐懼撲倒', steps: ['shed', 'dash', 'hit', 'hit'] }
    ],
    strong: (v) => (v.cd('dash') < 0.3 ? 0.3 : 0),
    weak: (v) => (v.cd('dash') > 1.5 ? 0.5 : 0),
    // 落單的、背對著我的先下手
    prefer(M, f) { let n = 0; for (const g of M.foes.values()) if (g !== f && g.on && Math.hypot(g.x - f.x, g.y - f.y) < 150) n++; return (worn(M) ? 0.35 : 0.12) * (1 - n) + (f.blind ? 0.2 : 0); },
    // 穿著皮：走到他背後才動手。快穿不住了、或已經被看穿（被打）就不等了
    plan(M, f, pl, now) {
      const left = worn(M); if (!left) return;
      if (striking(M, f, now) || left < 0.8) { pl.id = 'press'; pl.wG = 1.6; pl.wR = 0.6; pl.sprint = 1; return; }
      const back = f.t.aim + Math.PI, near = f.d < 64 && !behind(f), side = Math.sin(f.ang + Math.PI - f.t.aim) > 0 ? 1 : -1, a = near ? f.t.aim + side * 1.9 : back, r = near ? 44 : 22;
      pl.id = 'sneak'; pl.wG = 0; pl.wR = 0.4; pl.band = null; pl.free = 1; pl.sprint = f.d > 120 ? 1 : 0.2; M.goTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, now);
    },
    hold: (M, f, now) => worn(M) > 0.8 && !striking(M, f, now),
    use: {
      dash(M, k, f, s, now) { if (!worn(M)) return undefined; return Math.abs(adiff(f.t.aim, f.ang + Math.PI)) > 1.7 && f.los && f.clear && f.d > 18 && f.d < 105 && f.v < 130 ? (M.leadTo(f, f.d / s.speed), { v: 0.9, a: M.la, d: M.ld, tol: 0.12 }) : null; },
      shed(M, k, f, s, now) { return !worn(M) && f.los && f.d < k.radius - 6 && M.look.me.hp <= M.look.me.max - k.heal * 0.7 && (M.hpf < 0.5 || M.crowd(M.selfFoe, k.radius) > 1) ? { v: 0.45 + (M.hpf < 0.4 ? 0.2 : 0), tol: 9 } : null; }
    },
    vs: {
      banshee: { edge: -0.95, note: '她走路也沒有聲音，沒辦法靠腳步聲找她：看蝴蝶在哪裡；撲倒她正在吟唱的那一秒' },
      vampire: { edge: -0.95, note: '爪子一樣短：打一下就退，等他換成夜宴、站著射的時候撲' },
      wendigo: { edge: -0.6, way: 'raid', stay: 0.7, note: '戟比爪子長一倍：只在撲得中的時候衝進去打一輪就走，他舉盾的時候繞到背後' },
      lich: { edge: -0.9, cover: 0.8, note: '他看得到我就搆不到他：沿著牆靠近，等他瞬移用掉再撲' },
      dullahan: { edge: -0.95, note: '他的劍比爪子長、又跑得比我快：正面不要打，等他衝空、或他在打別人的時候從背後上' },
      succubus: { edge: -0.95, note: '尾巴比爪子長，又會被魅惑：穿著皮才靠近她' },
      marksman: { edge: 0.95, note: '他瞄準的時候站著不動：走到他身邊撲倒就結束了' },
      skinwalker: { edge: 0, note: '不要黏在一起互抓：打一下就退、好了再進；誰先撲空誰輸' },
      yulefiend: { edge: -0.65, note: '在他身邊每一下都少 5 傷害：等他離開煙囪和盒子，撲一輪就走' },
      miko: { edge: -0.95, way: 'raid', stay: 0.7, note: '她 160 px 內看得穿偽裝：不要穿著皮靠近她，找別人' },
      fortuna: { edge: 0.05, cover: 0.7, note: '結了盟她就看得到真身：沿著牆走到她身邊再撲，不要讓她先連上線' },
      conductor: { edge: 0.7, note: '敵方中板的時候腳步聲本來就不準，正好穿著皮摸到台子後面拆' },
      phantom: { edge: -0.95, note: '他的手比我長：等他抽到錐或槍、剛打完的時候撲一輪就走' },
      goliath: { edge: -0.95, note: '爪子刮不動 300 生命：騙他揮空抓一下就走，不要留在劍的範圍裡' }
    }
  };

  // ================================================================== 聖誕魔人
  // 身邊有幾樣自己佈置好的東西（陷阱、煙囪）
  const traps = (M, r) => M.look.myTraps.filter((t) => Math.hypot(t.x - M.look.me.x, t.y - M.look.me.y) < r).length;
  const flues = (M, r) => M.look.flues.filter((t) => Math.hypot(t.x - M.look.me.x, t.y - M.look.me.y) < r).length;
  BOOK.yulefiend = {
    style: '先佈好煙囪和陷阱，站在陷阱後面把人引進去；被逼到就鑽煙囪',
    band: () => null,
    combos: [
      { id: '驚魂抽打', steps: ['yulenight', 'hit', 'hit'] },
      { id: '驚魂陷阱', steps: ['yulenight', 'maw', 'hit'] }                                              // 驚魂夜裡他只看得到身邊一圈：這時候放的盒子最容易踩
    ],
    strong: (v) => (v.act === ACT.CHAR_CAST ? 0.4 : 0),
    weak: (v) => (v.cd('maw') > 3 && v.cd('flue') > 3 ? 0.4 : 0),
    // 佈置好了就不要追出去：站在陷阱的另一邊等他過來。對面是槍就不等（他站在遠處打就好）
    plan(M, f, pl, now) {
      if (pl.id !== 'press' && pl.id !== 'poke') return;
      if (f.arm.gun || f.hpe < 45 || f.still > 0.3 || f.d < M.arm.R + 12 || M.itch > 0.5) return;
      if (traps(M, 150)) { pl.id = 'bait'; pl.band = [Math.max(80, f.arm.R + 34), 190]; pl.wB = 0.35; pl.wG *= 0.7; pl.sprint = 0.3; }
      else if (M.mineCd('maw') < 1.5 && f.d > 80) { pl.band = [100, 200]; pl.wB = 0.3; pl.sprint = 0.3; }      // 陷阱快好了：先站遠一點等它
    },
    // 鑽煙囪過去打他：他就站在我的某一座煙囪旁邊，而且是拿槍的、一直不肯過來的、或只剩一口氣的
    step(M, f, now) { if (f && f.on && f.seen && f.d > 110 && M.hpf > 0.6 && (f.arm.gun || M.itch > 0.4 || f.hpe < 45)) M.flueTo(f.x, f.y, 70, now); return false; },
    use: {
      // 有人往這裡來、還有一點距離：先放在腳邊（一秒之後才會咬人）
      maw(M, k, f, s, now) { return f.los && !f.arm.gun && traps(M, 260) < (k.max || 2) && f.d > 50 && f.d < (f.chase ? 190 : 150) && !traps(M, 34) ? { v: 0.36, tol: 9 } : null; },
      chimney(M, k, f, s, now) { return f.d > 60 && f.d < 220 && !flues(M, 150) && M.look.flues.length < (k.max || 3) ? { v: 0.3, tol: 9 } : null; },
      // 驚魂夜：煙囪會伸出長爪——附近有煙囪、又有人在的時候
      yulenight(M, k, f, s, now) { const n = M.near.filter((g) => g.los && g.d < 200).length; return f.los && f.d < 170 && (flues(M, 130) || n > 1) ? { v: 0.32 + 0.12 * (n - 1), tol: 9 } : null; }
    },
    vs: {
      banshee: { edge: -0.5, note: '驚惶讓她每一發只剩一半：煙囪放近一點，不要跟她在空地上對射' },
      vampire: { edge: 0.25, note: '夜宴會在遠處磨我：不要在空地追他，鑽煙囪到他身邊再打' },
      wendigo: { edge: -0.45, note: '戟比樺樹枝長：躲在陷阱後面，讓他踩進來再打' },
      lich: { edge: 0.05, cover: 0.6, note: '他在遠處刻印：用牆擋著靠近，或鑽煙囪到他旁邊' },
      dullahan: { edge: 0.65, note: '他一定會衝過來：陷阱放在自己前面，讓他衝進盒子裡' },
      succubus: { edge: -0.05, note: '尾巴比樺樹枝短一點：站在她剛好搆不到的地方打，香霧開了就退到陷阱後面' },
      marksman: { edge: 0.95, note: '找到他就贏了：瞄準的時候他聽得到鈴鐺，也來不及走' },
      skinwalker: { edge: 0.65, note: '驚惶讓他每一下少 5 傷害，爪子又短：站著跟他換就好' },
      yulefiend: { edge: 0, note: '誰先追進對方佈置的地方誰輸：站在自己的陷阱後面等' },
      miko: { edge: -0.25, note: '她看得出哪個盒子是陷阱，不要指望她踩：靠樺樹枝的距離打，她供奉滿了就鑽煙囪離開' },
      fortuna: { edge: 0.65, note: '絲線每下才 12，在驚惶裡又少 5：直接走過去；她一直退就把煙囪往前放' },
      conductor: { edge: 0.7, note: '台上的人不會驚惶：煙囪放在台子旁邊，鑽過去用樺樹枝拆' },
      phantom: { edge: 0.5, note: '他要貼上來才有傷害：驚惶裡每一下少 5，九種武器都虧；陷阱放在腳邊' },
      goliath: { edge: -0.05, way: 'far', note: '驚惶讓那一刀少 5，不夠：把他引進煙囪和盒子中間慢慢磨，樺樹枝只在他收劍的時候抽' }
    }
  };

  // ================================================================== 魔彈射手（瞄準、畫法陣在 mind-scope.js）
  BOOK.marksman = {
    style: '數著發數，前六發優先處理愛人；對面也是射手就等他先射，射完馬上離開瞄準',
    band: () => null,
    combos: [
      { id: '傾洩第七', steps: ['downpour', 'seventh'] },
      { id: '貫穿第七', steps: ['seeker', 'seventh'] }
    ],
    strong: () => 0,
    weak: (v) => (v.act === ACT.HEXAIM || v.act === ACT.HEXCAST ? 0.9 : 0),      // 瞄準的時候本體站著不動
    vs: {
      banshee: { edge: -0.95, note: '離她 330 px 以上再瞄準：她搆不到；身上停了四隻黑蝶會被炸 45' },
      vampire: { edge: -0.95, note: '他找得到我就結束了：離遠一點，射完就換地方；他站著開永恆血夜的時候射' },
      wendigo: { edge: -0.85, note: '走得最慢，是最好射的：隔著整張地圖射他，不要讓他走到擲得到戟的距離' },
      lich: { edge: -0.95, note: '他只有 70 生命，一發就倒：在他看不到的地方射，被他看到就先離開瞄準' },
      dullahan: { edge: -0.95, note: '騎馬的時候不要射；等他衝空、站著斬首的那一秒' },
      succubus: { edge: -0.95, note: '她放香霧、蓄力的時候走得慢：那時候射；人到了身邊就丟手榴彈' },
      marksman: { edge: 0, note: '一起站定對射只是比運氣：先在外面走動、閃掉他那一發，趁他裝填的兩秒進去射' },
      skinwalker: { edge: -0.95, note: '他會走到背後：聽到腳步聲、或看到走路沒有聲音的人就離開瞄準' },
      yulefiend: { edge: -0.95, note: '聽到鈴鐺聲就離開瞄準；他走得慢，拉開之後再射' },
      miko: { edge: -0.95, note: '子彈過不了結界：等結界消失再射；她詠唱、展開神龕的時候站著不動' },
      fortuna: { edge: -0.55, note: '站著瞄準就會被線一直磨：離她 260 px 以上再瞄準，射完就換地方' },
      conductor: { edge: 0.95, note: '台上的人站著不動，小地圖還標出他在哪裡：隔著整張地圖一直射' },
      phantom: { edge: -0.95, note: '他只要半秒就滑到身邊：離他一個畫面以上再瞄準' },
      goliath: { edge: -0.95, note: '他走不快，但是一刀就沒命：離他一個畫面瞄準，走近了就換地方' }
    }
  };

  // ================================================================== 魅魔
  const stage = (M) => CHARS.lureOf(M.look.me.lx).stage;
  // 魅惑得了嗎：正在魅惑中、剛結束三秒內都不行
  const charmable = (f, t) => f.t.lureFree <= t && !f.t.c.boss;
  // 不用再揮鞭、技能自己就會收掉他：人在我的深淵裡只剩幾跳、香霧快滿了、或有一招打得死他、馬上就好
  const REAP = 1.7;
  const reap = (M, f, now) => {
    const m = M.look.me, hz = CHARS.skillOfKind(m.c, 'haze'), ab = CHARS.skillOfKind(m.c, 'abyss');
    if (ab) for (const z of M.look.haz) if (z.k === 'pit' && z.o === m.id && now >= z.from && Math.hypot(z.x - f.x, z.y - f.y) < z.r && f.hpe <= ab.dps * Math.min(REAP, z.until - now)) return true;
    if (hz && CHARS.lureOf(m.lx).haze && CHARS.lureOf(f.t.lx).desire >= hz.stacks - 2 && f.hpe <= hz.drain && f.d < hz.radius - 8) return true;
    for (const k of CHARS.skillsFor(m.c, M.arm.w.id, M.set)) { const s = k && about(k); if (s && s.dmg >= f.hpe && !s.wind && k.kind !== 'abyss' && f.d < s.max - 10 && M.mineCd(k.kind) < 1.2) return true; }
    return false;
  };
  BOOK.succubus = {
    style: '用技能收人頭來升階；飛吻魅惑到人就貼上去連鞭，第二階段起兩組技能銜接著放',
    band: () => null,
    combos: [
      { id: '飛吻連鞭', steps: ['kiss', 'hit', 'haze', 'hit', 'hit'] },
      { id: '深淵飛吻', steps: ['abyss', 'kiss', 'hit', 'haze'] },
      { id: '俯首粉碎', steps: ['pride', 'wrath', 'hit', 'envy'] },
      { id: '飛吻粉碎', steps: ['kiss', 'pride', 'wrath', 'hit'] }
    ],
    strong: (v) => (CHARS.lureOf(v.lx).haze ? 0.8 : v.cd('kiss') < 0.3 && v.cd('haze') < 0.3 ? 0.4 : 0),
    weak: (v) => (v.cd('kiss') > 1.5 && v.cd('haze') > 1.5 && !CHARS.lureOf(v.lx).haze ? 0.6 : 0),
    // 還沒升到最高階：挑技能收得掉的人
    prefer: (M, f) => (stage(M) < 3 && !f.t.npc && f.hpe < 45 ? 0.6 : 0) + (f.still > 0.4 ? 0.2 : 0),
    // 還沒升到最高階、再一鞭就會打死他、技能又快收得掉他：普攻先停一下，留給技能
    hold(M, f, now) {
      if (stage(M) >= 3 || f.t.npc || f.hpe > M.arm.dmg * 1.15 || !reap(M, f, now)) { M.memo.hold = 0; return false; }
      if (!M.memo.hold) M.memo.hold = now; return now - M.memo.hold < REAP;
    },
    // 等技能收掉他的時候不用站在他搆得到的地方
    plan(M, f, pl, now) { if (M.memo.hold && now - M.memo.hold < REAP && !f.arm.gun && f.still < 0.2) { pl.id = 'poke'; pl.band = [f.arm.R + 12, 84]; pl.wB = 0.5; pl.wG = 0.4; } },
    use: {
      haze(M, k, f, s, now) { return M.stunner(f) < 1.1 && f.still < 0.9 ? null : USE.haze(M, k, f, s, now); },
      abyss(M, k, f, s, now) { return f.still > 0.3 || f.d < 95 || f.hpe < 25 ? undefined : null; },
      kiss(M, k, f, s, now) {
        if (!M.hittable(f) || !f.los || f.ring || f.d > s.max - 8) return null;
        const t = f.d / s.speed, on = charmable(f, now + t), kill = f.hpe <= s.dmg; if (!on && !kill) return null;      // 免疫的時候只剩 25 傷害：留著
        if (!kill && stage(M) < 3 && !f.t.npc && f.hpe < s.dmg + M.arm.dmg * 2 && f.d < M.arm.R + 12 && M.hpf > 0.4 && M.adv > 0.8) return null;      // 再兩鞭就剩一個吻：留著收人頭
        const lat = Math.abs(f.vx * Math.sin(f.ang) - f.vy * Math.cos(f.ang));
        let p = f.still > t * 0.8 ? 0.95 : f.wind && f.wind.at - now > t * 0.7 ? 0.92 : M.cantCast(f, now) > t ? 0.85 : f.d < 30 ? 0.92 : f.d < 60 ? 0.86 : M.pLine(f, s.speed, s.r, 0) * (lat > 40 ? 0.75 : 0.95);
        if (p < 0.55 && M.itch < 0.6 && !kill) return null;
        M.leadTo(f, t); const v = M.worth(f, s.dmg, p, on ? M.followUp(k, s, f) : 0, 0) + M.stops(f, now + t) * p - (M.plan.id === 'last' ? 0 : 0.3) - (1 - p) * 0.2 + (kill && stage(M) < 3 ? 0.3 * p : 0);
        return v > 0 ? { v, a: M.la, d: M.ld, tol: Math.max(0.05, Math.atan2(s.r * 0.6, f.d)) } : null;
      }
    },
    vs: {
      banshee: { edge: -0.05, note: '飛吻和香霧都打得斷她的哭聲：等她吟唱再出手' },
      vampire: { edge: 0, note: '他站在 90 ~ 150 px 磨，剛好是飛吻的距離：他橫著走的時候不要送，等他停下來或貼上來' },
      wendigo: { edge: -0.25, way: 'close', note: '站在戟的距離只會一直被打：貼到他身邊抽，他一下 0.75 秒、我一下 0.4 秒；魅惑在他身上只有一半的時間' },
      lich: { edge: -0.15, cover: 0.8, note: '他打得比我遠：沿著牆靠近，飛吻送中一次就能連到底' },
      dullahan: { edge: 0.7, note: '尾巴比他的劍長：站在他剛好搆不到的地方抽；他直直衝過來的時候送飛吻' },
      succubus: { edge: 0, key: ['kiss'], idle: [150, 215], note: '誰的飛吻先中誰贏：站在看得到、來得及橫著走開的距離，等她先送出來' },
      marksman: { edge: 0.95, note: '他瞄準的時候站著不動：飛吻一定中，抽到底' },
      skinwalker: { edge: 0.95, note: '尾巴比爪子長：他撲空的那一下就是飛吻的時間' },
      yulefiend: { edge: 0.05, note: '樺樹枝比尾巴長，又有驚惶：飛吻中了才貼上去，地上的盒子不要踩' },
      miko: { edge: -0.65, way: 'far', note: '不要跟她互砍：站遠一點等她先出手，跳神樂會把魅惑、慾望全部清掉，等她跳完再送飛吻' },
      fortuna: { edge: 0.95, note: '一個飛吻就換到一輪：走進 200 px 橫著靠近再送，魅惑到就貼上去抽到底' },
      conductor: { edge: 0.8, note: '台上魅惑不到他，深淵也拉不動：躍起砸台子；他沒登台的時候一個飛吻就結束' },
      phantom: { edge: -0.95, note: '魅惑會被斬斷思維解掉：等他開完那六秒再送飛吻' },
      goliath: { edge: -0.9, note: '魅惑對他有用，但是劍舉起來就停不了：等他揮完再送飛吻，抽兩下就退出去' }
    }
  };

  // ================================================================== 歌利亞（V0.45）
  const champ = (v) => CHARS.lureOf(v.lx).champ;
  BOOK.goliath = {
    style: '走在隊伍前面吸引火力，不追跑得掉的人。大劍留給被控住、逼到牆角、正在放招的人；勇士歌利亞等有人被控住或團戰打起來才開；先把突擊和坦克丟出去',
    band: (M) => [M.arm.R * 0.3, M.arm.R - 14],
    combos: [{ id: '勇士連斬', steps: ['champion', 'hit', 'hit', 'hit'] }, { id: '勇士一刀', steps: ['champion', 'hit'] }],
    strong: (v) => (champ(v) ? 1 : 0),
    weak: (v) => (v.act === ACT.SPENT ? 0.7 : !champ(v) && v.act !== ACT.HEFT && v.cd('champion') > 2 ? 0.35 : 0),      // 慢就是代價：揮完那一刀，一秒站著不能動，再兩秒才舉得起下一刀
    hold: (M, f, now) => M.heftHold(f, now),
    // 挑打得到的：動不了的、逼到牆角的、正在放招的、隊友說按住了的先；離得遠又跑得掉的不要
    prefer(M, f) { const now = M.look.now, p = M.tm.pin; return (f.d < M.arm.R + 60 && M.trapped(f, now) ? 0.8 : 0) + (p && p.who === f.id && now < p.until ? 0.8 : 0) - Math.max(0, f.d - (champ({ lx: M.look.me.lx }) ? 200 : 110)) / 150 + (f.arm.gun ? 0 : 0.15); },
    plan(M, f, pl, now) {
      const up = champ({ lx: M.look.me.lx }), R = M.arm.R;
      if (pl.id === 'retreat' && !up && f.sp > M.spd * 1.1 && f.d < R + 90) { pl.id = 'press'; pl.wG = 1.2; pl.wR = 0.9; }      // 跑不掉：轉身走只是把背給他打
      if (pl.id === 'cut' && !up) pl.id = 'press';                                                               // 不追跑得掉的人
      if (pl.id === 'last') { pl.band = [R * 0.3, R - 8]; return; }
      if (up) { pl.id = 'press'; pl.band = [R * 0.25, R - 14]; pl.wB = 0.75; pl.wG = 1.4; pl.wR = 0.6; pl.sprint = 1; pl.cover = 0; return; }
      if (pl.id === 'retreat') return;
      if (M.heftWait(f, now) && f.d < R + 90) { pl.id = 'bait'; pl.band = [R + 6, R + 30]; pl.wB = 0.9; pl.sprint = 0.6; return; }                 // V0.49.1：他的大劍也好了，先出手的會被抓後搖
      if (M.trapped(f, now) && f.d < R + 50) { pl.id = 'press'; pl.band = [R * 0.25, R - 16]; pl.wB = 0.7; pl.sprint = 1; return; }
      pl.band = [R * 0.3, R - 14]; pl.wB = 0.45; pl.sprint = f.d < R + 60 ? 1 : 0.4; pl.wR *= 0.8;
      if (f.arm.gun && f.d > R + 20) { pl.cover = M.tm.on && M.knownMates(now).length ? 0 : 0.7; pl.wB = 0.35; }                  // 只有自己一個：躲在牆後面等他走近；有隊友就走在前面擋著
    },
    vs: {
      banshee: { edge: -0.4, note: '她的東西全是法術，重甲擋不住：不要追，舉劍逼她退；她吟唱的時候走過去，一刀就倒' },
      vampire: { edge: -0.35, cover: 0.9, note: '他會一直退著射：躲在牆後面等他走近，有隊友就等隊友把他按住' },
      wendigo: { edge: 0.35, note: '他舉盾就照砍：推到牆上再痛一次；飛戟躲不掉，趁戟不在他手上的三秒貼過去' },
      dullahan: { edge: 0.75, note: '他撞不動我：停在我面前就是一刀' },
      lich: { edge: -0.65, cover: 0.9, note: '走不到他身邊：沿著牆走，等隊友先抓住他' },
      succubus: { edge: 0.9, note: '舉劍的時候魅惑不到我：她送飛吻的那一刻舉劍' },
      marksman: { edge: 0.95, cover: 0.6, note: '他瞄準的時候站著不動：沿著牆走到他旁邊，一刀就結束' },
      skinwalker: { edge: 0.95, note: '他一定要貼上來，等他撲過來就舉劍' },
      yulefiend: { edge: 0.05, note: '不要追進盒子中間；他站在煙囪旁邊不動的時候開勇士' },
      miko: { edge: 0.45, note: '她的結界會關住我：關住就站著等，她進來的時候舉劍' },
      fortuna: { edge: 0, cover: 0.8, note: '追不到她：躲在牆後面，等她走近、或被隊友抓住' },
      phantom: { edge: 0.9, note: '他血不多：滑進來的那一下舉劍，他環繞在我身上的時候照砍' },
      goliath: { edge: 0, note: '誰先揮空誰輸：站在劍剛好搆不到的地方，等他收劍再上' },
      conductor: { edge: 0.6, note: '台子不會躲：走到旁邊一刀一刀砍，四刀就碎；他沒登台的時候追不上他，留給別人' }
    }
  };

  // ================================================================== 魅影（V0.43）
  // 下一把（自己的準心旁看得到；斬斷思維期間 -1）、還有哪幾種沒命中過
  const GUN = 3, GREAT = 5, LANCE = 6, SCYTHE = 8, HAMMER = 4;
  const need = (M, no) => { const vf = M.look.hud.vf; return !!vf && !(vf[1] & (1 << no)); };
  BOOK.phantom = {
    style: '看下一把決定站多遠：長的打他搆不到的地方，短的滑進去打完就滑走；先把九種都打中一次再開 Furioso，加護目標優先',
    // 抽到槍就站遠一點；手比他長就站在他搆不到、我搆得到的地方；其他照數字算
    band(M, f) {
      if (M.arm.gun) return f.arm.gun ? [40, 130] : [f.arm.R + 16, 165];
      return !f.arm.gun && M.arm.R > f.arm.R + 7 && f.still < 0.2 ? [f.arm.R + 1, M.arm.R - 4] : null;
    },
    combos: [
      { id: 'Furioso', steps: ['furioso', 'hit', 'orbit'] },
      { id: '解放環繞', steps: ['unbind', 'hit', 'hit', 'orbit'] },
      { id: '環繞收尾', steps: ['orbit', 'hit', 'hit'] }
    ],
    strong: (v) => (CHARS.lureOf(v.lx).unbind ? 0.9 : CHARS.lureOf(v.lx).scar ? 0.35 : 0),                    // 斬斷思維那六秒先避開；傷痕是一直都快一點
    weak: (v) => (v.cd('orbit') > 2 && v.cd('unbind') > 2 && !CHARS.lureOf(v.lx).unbind ? 0.5 : 0),          // 兩招都放掉了：只剩手上那一把
    // 神明指定的人：親手殺掉才有加護
    prefer(M, f) { const vf = M.look.hud.vf; return (vf && vf[4] === f.id ? 0.9 : 0) + (1 - f.hpe / 130) * 0.4; },
    // 打一下就滑開，不站著互砍（量過：積極程度打六折贏比較多）。九種只差一兩種的時候積極一點，早點換到 Furioso
    plan(M, f, pl) { if (pl.id === 'last') return; if (f.d > 90) { pl.wG *= 1.8; pl.wB += 0.3; } else if (pl.wG >= 1) pl.wG *= M.nineLeft() > 0 && M.nineLeft() < 3 ? 0.8 : 0.6; },
    use: {
      // 對近戰：環繞留著取消慢的那幾把的收尾、撐過他的斬斷思維、或血少的時候用；對遠程直接拿來貼近
      orbit(M, k, f, s, now) {
        const late = f.d < 70 && (M.atkAt - now > 0.35 || CHARS.lureOf(f.t.lx).unbind); if (!f.arm.gun && !late && !(f.d > 80 && M.look.now - M.metAt > 1.5) && !f.wind && M.hpf >= 0.45 && f.hpe > s.dmg && M.plan.id !== 'last') return null;
        return USE.orbit(M, k, f, s, now);
      },
      unbind(M, k, f, s, now) {
        return M.hittable(f) && M.atkAt - now < 0.2 && f.d < M.arm.R + 20 ? USE.unbind(M, k, f, s, now) : null;      // 貼到身邊、馬上要出手的那一刻才開：六秒很短
      }
    },
    step(M, f, now) {
      const m = M.look.me;
      // 環繞快結束了：從準心那一側出來。打得贏就繞到他背後，不然就出在離其他人遠的那一邊
      if (m.act === ACT.ORBIT) { let a = f ? f.t.aim + Math.PI : M.aim; if (f && (M.hpf < 0.35 || M.near.length > 2)) { let x = 0, y = 0; for (const g of M.near) if (g !== f) { x += m.x - g.x; y += m.y - g.y; } if (x || y) a = Math.atan2(y, x); } M.look2(a, 60, 12); return true; }
      if (m.act === ACT.FURIOSO) { if (f) M.look2(f.ang, f.d, 12); return true; }
      // 還沒碰到人：揮空也會換下一把。不想要的就先揮掉，換到缺的那一種、或手長的那幾種
      const vf = M.look.hud.vf, no = vf ? vf[0] : -1; if (no < 0 || (m.fl & FL.INVULN) || !f || !f.on || M.busy || M.intent || f.d < 85 || f.d > 330 || (f.chase && f.d < 120) || now < M.atkAt - 0.02 || (no === GUN && f.los && f.d < 215)) return false;
      const like = M.nineLeft() > 0 ? need(M, no) : no === GREAT || no === LANCE || no === SCYTHE || no === HAMMER; if (!like) M.bits |= IN.FIRE;
      return false;
    },
    vs: {
      banshee: { edge: 0.95, note: '滑過去就贏：她手短的時候沒有東西擋；混亂用斬斷思維解掉' },
      vampire: { edge: 0.95, note: '血流磨得掉面具：不要在空地上走直線，滑到牆邊再切進去；他開永恆血夜就用環繞撐過' },
      wendigo: { edge: 0.15, note: '只有長槍、鞭子和槍打得到戟外面：短的武器滑進去打一下就滑走；第 2 級以後 Furioso 的最後一下擊不飛他' },
      lich: { edge: 0.9, cover: 0.6, note: '他只有 70 生命：沿著牆靠近，環繞接兩下就倒；恐懼用斬斷思維解掉' },
      dullahan: { edge: 0.9, note: '他衝過來的時候橫著滑；衝空、站著斬首的那一秒是環繞的時間' },
      succubus: { edge: 0.95, note: '斬斷思維留著解魅惑；香霧開了先滑出去' },
      marksman: { edge: 0.95, note: '他瞄準的時候站著不動：滑過去錐他的背' },
      skinwalker: { edge: 0.95, note: '他的手短：站在爪子搆不到的地方打，他趴下來衝就橫著滑' },
      yulefiend: { edge: -0.5, note: '九種武器每一下都會被驚惶扣掉 5：不要追進煙囪和盒子中間，用環繞和 Furioso 打' },
      miko: { edge: 0.25, note: '結界落下來先滑出去；三千大世界站在圈外等，收招的那一秒 Furioso' },
      fortuna: { edge: 0.95, note: '貼上去就贏：絲線橫著滑得掉，道破用掉之後再開 Furioso' },
      conductor: { edge: 0.95, note: '他逃不掉：滑過去打，台子不會還手，正好把九種武器都打中一次' },
      phantom: { edge: 0, note: '看他剛打完哪一把：慢的那幾把（大劍、錘子）打完就是我的時間；他的面具碎了先退三秒' },
      goliath: { edge: -0.9, note: '一刀就是半條命：看到他舉劍馬上滑出去，揮空了再滑進去打；環繞不要在他舉劍的時候用' }
    }
  };

  // ================================================================== 樂團指揮（V0.47）：登台、換曲、從頭再奏都在 server/mind-band.js；這裡是沒登台的時候怎麼站、對上每個角色要注意什麼
  BOOK.conductor = {
    style: '在隊伍後方有掩體的地方登台，照順序演奏，三首盡量演完，從頭再奏留到救得回最多人的時候；台子快碎了先下台，不等到被打碎；自己不拿來換人',
    band: (M, f) => (f.arm.gun ? [120, 172] : [Math.max(110, f.arm.R + 70), 172]),
    combos: [                                                                    // 只給人看：順序是固定的，什麼時候換在 server/mind-songs.js 的 decide
      { id: '一輪', steps: ['adagio', 'moderato', 'presto', 'dacapo'] },
      { id: '返始', steps: ['dacapo', 'adagio'] }                               // 中間短按 V 演奏返始詠嘆調
    ],
    strong: () => 0,
    weak: () => 0.8,                                                             // 沒登台的他隨時都好打；登了台要先拆台（podHp）
    prefer: (M, f) => (1 - f.hpe / 130) * 0.4 + (M.helped(f) ? 0.4 : 0),
    plan(M, f, pl, now) {
      if (pl.id === 'last') return; pl.wG *= 0.6; pl.wR *= 1.3; if (M.heist() && f.d > 60) return;
      if (M.behind(f, pl, now)) { if (f.d < (f.arm.gun ? 90 : f.arm.R + 60)) { pl.id = 'kite'; pl.sprint = 1; M.flee(f, now, 0.5); } return; }
      if (f.d < (f.arm.gun ? 110 : f.arm.R + 70) && f.still < 0.3) { pl.id = 'kite'; pl.sprint = 1; M.flee(f, now, 0.5); }
    },
    step: (M, f, now) => M.bandLead(now, f),
    vs: {
      banshee: { edge: -0.1, note: '台上每一刻都會清掉蝴蝶，她只剩一發 10 的咒言；沒登台的時候離她遠一點' },
      vampire: { edge: -0.95, note: '血流一直打台子，他的血宴反而越疊越高：離他一個掩體再登台' },
      wendigo: { edge: -0.6, note: '長戟、飛戟拆台很快：看他往這裡走就先下台，隊友擋住他再上' },
      lich: { edge: -0.7, note: '巨手和火都丟在台子上：開始掉血就下台換位置' },
      dullahan: { edge: -0.95, note: '跑不贏他：一定要有人守著才登台' },
      succubus: { edge: -0.8, note: '沒登台的時候一個飛吻就結束：在她看不到的地方登台，台上魅惑不到我' },
      marksman: { edge: -0.6, note: '他打得到全地圖，小地圖又標出我在哪裡：挑兩邊都有牆的地方' },
      skinwalker: { edge: -0.7, note: '走過來的「隊友」沒有腳步聲就喊人；慢板看得到每個人的生命，對不上的就是他' },
      yulefiend: { edge: -0.6, note: '他會把煙囪放在台子旁邊：煙囪先請隊友拆掉' },
      miko: { edge: -0.7, note: '被結界隔開就靠自己了：台子還夠厚就繼續演奏，結界八秒就消失' },
      fortuna: { edge: -0.5, note: '在台上她封不到我；沒登台的時候離她 260 px 以上' },
      phantom: { edge: -0.95, note: '滑一下就到台子旁邊：看到他的加護目標是我就先下台' },
      goliath: { edge: -0.45, note: '他走得最慢、慢板又拖不慢他：離他一個畫面登台，看他走近就先下台；一刀 130，台子撐不過四刀' },
      conductor: { edge: 0, note: '誰的台子先碎誰輸：叫最能打的人繞過去拆，自己先放慢板撐著' }
    }
  };

  // ================================================================== 女妖（V0.51）：先掛蝶再放技能；讀誰快滿了、誰會被傳染、下一個死的人在哪裡都在 server/mind-moth.js
  const T4 = (M, f) => M.mothsOf(f.t);
  // 盲點：身上快滿的人，太想等那一隻蝴蝶停上去，錯過了現在就能收掉的那一下（一個人 8 秒一次，等 0.8 秒）
  const greedy = (M, f, now) => {
    const q = T4(M, f), b = M.memo.greed || (M.memo.greed = {}); if (Math.max(q[0], q[1]) < 2 || Math.max(q[0], q[1]) > 3 || M.plan.id === 'last') return false;
    const o = b[f.id]; if (!o || now - o > 8) { b[f.id] = now; M.stats.greedy = (M.stats.greedy || 0) + 1; M.ch.said = { id: M.plan.id, why: 'moths' }; return true; } return now - o < 0.8;
  };
  // 圈裡的人各會吃到多少：[有蝴蝶的幾個, 一共多少傷害, 打得死幾個]
  const crowd = (M, k, r) => {
    let n = 0, sum = 0, kill = 0; for (const g of M.near) { if (!M.hittable(g) || g.d > r) continue; const q = T4(M, g), dmg = k.damage + q[1] * k.perDeath + (q[1] ? M.mothNear(g, 70) * 12 : 0); if (q[0] + q[1] > 0) n++; sum += Math.min(1, dmg / g.val); if (dmg >= g.hpe) kill++; } return [n, sum, kill];
  };
  // ---- V0.53：手稿背面（十層才換得過去）。兩組同一格共用冷卻，所以先想好這一格要留給哪一招
  const tearsNow = (M) => CHARS.tearsOfBits(M.look.me.c, M.look.me.bits), verso = (M) => CHARS.setOpen(M.look.me.c, 0, tearsNow(M));
  const held = (g) => g.still > 0.5 || (g.t.fl & CFG.FL.FEAR) !== 0, stiff = (g) => !!g.t.c.unshaken || !!g.t.c.boss;
  const inside = (M, r, ok) => { let n = 0; for (const g of M.near) if (g.seen && g.d < r && M.hittable(g) && (!ok || ok(g))) n++; return n; };
  // 圈裡有人正要放大招、或是我血少又被貼上來：迴響沒有前搖，馬上打斷
  const perilous = (M, now) => M.near.some((g) => g.seen && g.d < 174 && !stiff(g) && M.hittable(g) && ((g.wind && g.wind.at - now < 1.6 && (g.wind.s.dmg >= 35 || g.wind.s.cc > 0.2)) || g.t.act === ACT.WAIL || (!g.arm.gun && g.d < g.arm.R + 26 && M.hpf < 0.6)));
  const echoNow = (M, now) => M.mineCd('resound') < 0.08 && (inside(M, 172, (g) => !stiff(g)) >= 2 || perilous(M, now));
  // 沉默的旋律：控住兩個人以上，或三成的血就收得掉
  const songNow = (M) => { const k = CHARS.skillOfKind(M.look.me.c, 'stillsong'); if (M.mineCd('stillsong') > 0.08) return 0; const r = k.radius - 10; let n = 0, kill = 0; for (const g of M.near) { if (!g.seen || !M.hittable(g) || g.d > (held(g) ? r : r - g.sp * k.charge)) continue; if (held(g)) n++; if (g.hpe <= g.t.max * k.percent) kill++; } return kill ? 1 + kill * 0.2 : n >= 2 ? 0.7 + n * 0.1 : 0; };
  // 扭曲現實：被集火、招都在冷卻、或隊友聚在身邊的時候
  const tuneNow = (M, f) => {
    if (M.mineCd('rewrite') > 0.08 || !f || !f.on || f.d > 330) return 0; const mob = inside(M, 230), hot = M.hpf < 0.55 && f.d < f.arm.R + 60, dry = M.mineCd('condole') > 2 && M.mineCd('keening') > 2; let mates = 0;
    if (M.tm.on) for (const o of M.knownMates(M.look.now)) if (o.seen && Math.hypot(o.x - M.look.me.x, o.y - M.look.me.y) < 190) mates++;
    return (mob >= 2 && M.hpf < 0.8) || hot ? 0.6 : dry ? 0.4 : mates ? 0.3 + mates * 0.1 : 0;
  };
  // 被困住的人：正面的無盡悲嘆哭得完，蝴蝶也掛得滿
  const trapped = (f, now) => (!!f.cage && f.cage.until > now) || f.still > 1.3;
  const wantVerso = (M, f, now) => verso(M) && !(trapped(f, now) && f.d < 200 && M.mineCd('keening') < 0.08 && inside(M, 172) < 2) && (echoNow(M, now) || songNow(M) > 0 || (tuneNow(M, f) >= 0.6));
  BOOK.banshee = {
    style: '站在咒言搆得到、他搆不到的地方先掛蝶，兩三層了再用技能引爆；敵人站在一起先疊死蝶讓它傳過去，輓歌留給兩個人以上身上有蝴蝶、或能直接收掉人的時候。十層之後翻到背面：迴響打斷大招、救自己或控住一群人，控住兩個人就接沉默的旋律；有人被困住就翻回正面哭',
    stance: (M, f, now) => (verso(M) ? (wantVerso(M, f, now) || tuneNow(M, f) >= 0.3 && M.set ? 1 : 0) : null),
    band(M, f) {
      if (M.look.me.act === ACT.WAIL) return [10, 100];                          // 無盡悲嘆：往人堆裡走
      const R = M.arm.R; return f.arm.gun ? [Math.min(110, R - 60), R - 25] : [Math.min(Math.max(120, f.arm.R + 70), R - 45), R - 18];
    },
    combos: [
      { id: '白蝶黑蝶', steps: ['lament', 'hit', 'condole', 'hit'] },
      { id: '輓歌', steps: ['condole', 'hit', 'keening'] },
      { id: '迴響沉默', steps: ['resound', 'stillsong'], need: (M) => inside(M, 180, held) >= 2 || songNow(M) > 0 }
    ],
    strong: (v) => (v.act === ACT.WAIL ? 1 : CHARS.tearsOfBits(v.c, v.bits) >= 10 && (v.cd('keening') < 0.5 || v.cd('resound') < 0.5) ? 0.6 : CHARS.tearsOfBits(v.c, v.bits) >= 6 ? 0.2 : 0),
    weak: (v) => (v.act === ACT.KEEN ? 0.8 : v.cd('condole') > 2 && v.cd('lament') > 2 && v.act !== ACT.WAIL ? 0.5 : 0),      // 吟唱中、兩招都放掉了
    // 快滿的、旁邊有人可以傳染的、快死的優先
    prefer(M, f) { const q = T4(M, f); return (q[1] >= 2 ? 0.15 * q[1] : 0) + (q[0] >= 2 ? 0.08 * q[0] : 0) + Math.min(0.4, M.mothNear(f, 70) * 0.2) + (1 - f.hpe / 130) * 0.5; },
    plan(M, f, pl, now) {
      M.mothRipe(f, now); if (M.look.me.act === ACT.WAIL) { pl.id = 'press'; pl.wB = 0.7; pl.wR *= 0.6; pl.cover = 0; return; }
      const bx = M.look.hud.bx, open = verso(M);
      // 曲調的結果：打不到我就壓上去；變強了就打；都不是、血又少就先走
      if (bx && bx[2] > 0.3) { pl.id = 'press'; pl.wR *= 0.2; pl.cover = 0; pl.sprint = 1; pl.band = [30, open && M.mineCd('resound') < 0.5 ? 140 : M.arm.R - 40]; M.ch.said = { id: 'press', why: 'absent' }; return; }
      if (bx && bx[0] && bx[1] > 1 && M.hpf > 0.35 && pl.id !== 'last') { pl.id = 'press'; pl.wG *= 1.25; pl.wR *= 0.8; M.ch.said = { id: 'press', why: 'boon' }; }
      if (pl.id === 'last' || pl.id === 'retreat') return;
      if (open && M.hpf < 0.35 && M.mineCd('rewrite') > 11 && M.mineCd('resound') > 1 && f.hpe > 30) { pl.id = 'retreat'; pl.band = [240, 400]; pl.wR *= 1.3; pl.sprint = 1; return; }
      // 迴響好了、敵人擠在一起：走進去開戰
      if (open && M.hpf > 0.45 && M.mineCd('resound') < 0.3 && inside(M, 290, (g) => !stiff(g)) >= 2 && !trapped(f, now)) { pl.id = 'press'; pl.band = [40, 140]; pl.wB = 0.9; pl.wR *= 0.6; pl.cover = 0; pl.sprint = 1; M.ch.said = { id: 'press', why: 'echo' }; return; }
      // 她血薄：近戰貼過來就一直退，邊退邊掛蝶
      if (!f.arm.gun && f.d < f.arm.R + 46 && f.still < 0.3 && f.hpe > 30) { pl.id = 'kite'; pl.sprint = 1; pl.wB = 0.6; M.flee(f, now, 0.45); }
      // 兩個人以上身上有蝴蝶、輓歌好了：走近到哭聲罩得住他們的地方；十層就直接走進人堆
      const k = M.has('keening'); if (k && M.hpf > 0.35 && !(f.wind && f.wind.at - now < 1.2)) {
        const t = CHARS.tearMods(M.look.me.c, CHARS.tearsOfBits(M.look.me.c, M.look.me.bits)), r = k.radius * (1 + t.wide); if (t.endless ? f.d < 260 : crowd(M, k, 235)[0] >= 2) { pl.id = 'press'; pl.band = [36, r - 58]; pl.wB = 0.95; pl.wR *= 0.55; pl.cover = 0; pl.sprint = 1; M.ch.said = { id: 'press', why: 'moth' }; }
      }
      const q = T4(M, f); if (q[0] + q[1] > 0) pl.wG *= 1.15;                    // 蝴蝶六秒就散：掛上去了就繼續打
    },
    step(M, f, now) { const m = M.look.me; if (m.act !== ACT.KEEN && m.act !== ACT.WAIL) return false; if (f) M.look2(f.ang, f.d, 8); return true; },
    use: {
      // 黑蝶：打得死、會引爆、有人死在旁邊（小白花只有自己看得到）、會傳給別人的時候分數高
      condole(M, k, f, s, now) {
        if (f.d > s.max + s.r * 0.4 || (k.damage < f.hpe && verso(M) && (echoNow(M, now) || (M.mineCd('stillsong') < 1 && inside(M, 230, (g) => !stiff(g)) >= 2)))) return null; const q = T4(M, f), wide = 1 + (CHARS.tearMods(M.look.me.c, CHARS.tearsOfBits(M.look.me.c, M.look.me.bits)) || { wide: 0 }).wide; let grave = 0; for (const g of M.look.hud.gv || []) if (g[2] > 0.4 && Math.hypot(g[0] - f.x, g[1] - f.y) < k.radius * wide - 8) grave = 1;
        const stacks = k.stacks + (grave ? k.graveStacks : 0), pop = q[1] + stacks >= 4, dmg = k.damage + (grave ? k.graveDamage : 0) + (pop ? 45 + M.mothNear(f, 70) * 25 : 6);
        if (k.damage >= f.hpe && greedy(M, f, now)) return null;
        const u = M.rateShape(k, Object.assign({}, s, { dmg, r: k.radius * wide }), f, now); if (!u) return null; if (!pop && !grave && q[1] === 0 && f.hpe > dmg && M.metAt > now - 1.2) return null;      // 先掛一兩隻再放
        return u;
      },
      // 白蝶：貼過來的人拖慢；生蝶已經兩層的人馬上會暈；血少的人四秒不能回血
      lament(M, k, f, s, now) {
        if (verso(M) && k.damage < f.hpe && tuneNow(M, f) >= 0.6) return null;      // 這一格留給曲調
        if (!f.los || f.d > s.max - 8) return null; const q = T4(M, f), low = f.hp / f.t.max < k.low + 0.1, pop = q[0] + (low ? k.lowStacks : k.stacks) >= 4; if (k.damage >= f.hpe && greedy(M, f, now)) return null;
        const u = M.rateShape(k, Object.assign({}, s, { dmg: k.damage + (pop ? 30 : 4) }), f, now); if (!u) return null; u.v += (pop ? 0.25 : 0) + (f.chase && !f.arm.gun ? 0.12 : 0) + (low ? 0.1 : 0) + M.mothBreak(f, { cc: pop ? 0.6 : 0 }, k); return u;
      },
      // 輓歌：兩個人以上身上有蝴蝶、或能直接收掉人才放；他有打斷的招又貼在身邊的時候不放。十層的無盡悲嘆：一直往人堆走，圈裡有人就值得
      keening(M, k, f, s, now) {
        const me = M.look.me, t = CHARS.tearMods(me.c, CHARS.tearsOfBits(me.c, me.bits)), r = k.radius * (1 + t.wide), c = crowd(M, k, r - 14 - (t.endless ? 30 : f.sp * 0.18)), stop = f.still < 0.6 && ((M.stunner(f) < 0.6 && f.d < 58) || (f.wind && f.wind.s.cc > 0 && f.wind.at - now < 1.1));
        if (t.endless && wantVerso(M, f, now) && (echoNow(M, now) || songNow(M) > 0)) return null;      // 翻到背面放沉默的旋律
        if (t.endless) return f.d < r - 40 && !stop && (c[0] >= 1 || M.near.length > 1 || f.hpe < 110) ? { v: 0.7 + c[1] * 0.2, tol: 9 } : null;
        if (stop || (c[0] < 2 && !c[2])) return null; return { v: 0.3 + c[1] * 0.5 + c[2] * 0.4, tol: 9 };
      },
      resound(M, k, f, s, now) { if (!echoNow(M, now)) return null; const n = inside(M, k.radius - 8, (g) => !stiff(g)); return { v: 0.55 + n * 0.2 + (perilous(M, now) ? 0.4 : 0), tol: 9 }; },
      stillsong(M, k, f, s, now) { const v = songNow(M); if (!v || M.near.some((g) => g.seen && !held(g) && g.d < 62 && M.stunner(g) < 0.5)) return null; return { v, tol: 9 }; },
      rewrite(M, k, f, s, now) { const v = tuneNow(M, f); return v ? { v, tol: 9 } : null; }
    },
    vs: {
      vampire: { edge: 0.85, note: '血流的射程比我短：站在 220 px 上掛蝶；他開永恆血夜就往外退' },
      wendigo: { edge: 0.8, note: '他舉盾的時候咒言沒有用：用黑蝶、白蝶打，盾擋不住；飛戟橫著走閃掉' },
      lich: { edge: 0.45, cover: 0.5, note: '他打得比我遠、血比我少：沿著牆靠近，兩招連著放，陰影擋得掉咒言' },
      dullahan: { edge: 0.65, note: '他一衝過來就到了：白蝶留著拖慢他，衝空的那一秒疊死蝶' },
      succubus: { edge: 0.05, note: '飛吻橫著走閃掉；她貼上來就先放白蝶再退' },
      marksman: { edge: 0.95, note: '他瞄準的時候站著不動：走進 230 px 一直打，黑蝶一定中' },
      skinwalker: { edge: 0.95, note: '手短：保持 150 px 以上；走過來的隊友沒有腳步聲也不一定是我這一種' },
      yulefiend: { edge: 0.5, note: '驚惶裡每一發只剩一半：不要走進煙囪旁邊，用黑蝶炸他的盒子' },
      miko: { edge: -0.55, note: '結界擋得住咒言，她又清得掉蝴蝶：等她揮完清淨事祓再疊' },
      fortuna: { edge: 0.7, note: '一樣遠：橫著走對射；輓歌等她用掉道破' },
      phantom: { edge: -0.95, note: '面具先吃 50：不要讓他貼上來，白蝶拖慢他，生蝶滿了他要用斬斷思維解' },
      goliath: { edge: 0.4, note: '他追不上我，重甲又擋不住法術：在劍搆不到的地方一直掛蝶，他開大劍就退出畫面' },
      conductor: { edge: 0.1, note: '台上的人身上停不住蝴蝶：趁他沒登台收掉；登台了就打他的隊友' },
      banshee: { edge: 0, note: '一樣的東西：先疊到淚水的人贏；她吟唱的時候用白蝶滿層打斷她' }
    }
  };
};
