'use strict';
/*
 * PIXEL ARENA V0.62 - 夢魘的打法資料：快樂玫瑰
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。這個檔案除了她自己的一份（BOOK.happyrose），也把「別的角色遇到她怎麼打」補進每一份的 vs。
 * edge 是照機制估的，還沒有用 tools/bots.js 量過勝率（量過之後再回來改）。
 */
const CHARS = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');

module.exports = function install(BOOK, T) {
  const bl = (f) => f.t.bl || 0;
  const moon = (f, now) => f.t.lu >= 0 && !(f.t.murk > now);      // V0.66：月長石亮著的月面騎士——C 選不到他，狂喜也亂不了他
  const need = (M) => M.look.me.c.thrill.need;
  // 蓄力的 1.5 秒會不會被打斷：他貼在身邊又有會暈的招、或他的大招正要出來
  const stopped = (M, f, now) => (M.stunner(f) < 0.6 && f.d < 70) || (f.wind && f.wind.s.cc > 0 && f.wind.at - now < 1.6);

  BOOK.happyrose = {
    style: '先用 Q、E 把快感疊到三層，再選一個：只有一個人滿了、他血還多就用 C 直接收掉；兩個人以上滿了就按 R 讓他們一起混亂。花尾比大部分近戰長，站在 64 px 的邊緣抽',
    // 笑聲好了、他身上還沒有快感：走進 110 px 的圈裡；不然就站在花尾的邊緣
    band: (M, f) => (!bl(f) && M.mineCd('giggle') < 0.6 ? [40, 92] : f.arm.gun ? [30, 58] : [Math.max(40, Math.min(58, f.arm.R + 12)), 62]),
    combos: [
      { id: '笑了再刺', steps: ['giggle', 'thrust', 'pop'] },           // 先笑（1 層）再刺（已經有快感：+2 層）= 剛好三層，接著就能放 C
      { id: '刺了再笑', steps: ['thrust', 'giggle', 'hit'] }            // 他站得遠、笑不到的時候：定身的 0.6 秒走進去笑
    ],
    strong: (v) => (v.act === ACT.SWELL ? 0.9 : v.cd('pop') < 0.5 && v.cd('thrust') < 0.5 ? 0.4 : 0),
    weak: (v) => (v.cd('thrust') > 2 && v.cd('giggle') > 2 ? 0.6 : 0),      // 兩招都放掉了：接下來只有三成機率的花尾
    // 快滿的人優先；已經在混亂的人晚一點再打
    prefer: (M, f) => Math.min(0.45, bl(f) * 0.15) + (f.hpe < 40 ? 0.2 : 0),
    plan(M, f, pl, now) {
      if (M.look.me.act === ACT.SWELL) { pl.id = 'kite'; pl.wB = 0.4; return; }      // 蓄力中：只能慢慢走，離其他人遠一點
      if (pl.id === 'last' || pl.id === 'retreat') return;
      if (bl(f) > 0) pl.wG *= 1.15;                          // 快感八秒就散：疊上去了就繼續打
    },
    step(M, f, now) { if (M.look.me.act !== ACT.SWELL) return false; if (f) M.look2(f.ang, f.d, 8); return true; },
    use: {
      // 直刺：他身上已經有快感的時候一次兩層
      thrust(M, k, f, s, now) {
        if (!f.los || f.d > s.max - 6) return null;
        if (!bl(f) && M.mineCd('giggle') < 0.6 && f.d < 150 && f.hpe > k.damage) return null;      // 他身上還沒有快感、笑聲好了：先笑再刺，一次三層
        const u = M.rateShape(k, s, f, now); if (!u) return null;
        const after = bl(f) + (bl(f) > 0 ? k.stacksMore : k.stacks); u.v += (after >= need(M) && bl(f) < need(M) ? 0.25 : 0.06) + M.roseBreak(f, { cc: 0 }); return u;
      },
      // 笑聲：穿牆、一圈；幾個人就幾層
      giggle(M, k, f, s, now) {
        let n = 0, ripe = 0; for (const g of M.near) if (g.d < k.radius - 8 && M.hittable(g)) { n++; if (bl(g) + k.stacks >= need(M) && bl(g) < need(M)) ripe++; }
        if (!n) return null; return { v: 0.16 + n * 0.14 + ripe * 0.22 + (f.chase && !f.arm.gun ? 0.08 : 0) + (!bl(f) && f.d < k.radius - 8 && M.mineCd('thrust') < 0.8 ? 0.3 : 0), tol: 9 };
      },
      // 處決：只有一個人滿了、他還很多血的時候最划算；會被打斷就不放；兩個人以上滿了留給 R
      pop(M, k, f, s, now) {
        if (bl(f) < need(M) || f.d > k.range - 12 || !M.hittable(f) || moon(f, now) || stopped(M, f, now)) return null; const c = M.roseCount(180);
        if (c[0] >= 2 && M.look.hud.uc < 0.3 && f.hpe < 90) return null;
        return { v: 0.55 + Math.min(0.4, f.hpe / 300), a: f.ang, d: f.d, tol: 0.3 };
      },
      // 引爆：兩個人以上滿了就按；只有一個人滿了，C 在冷卻、或他快要散掉了才按
      climax(M, k, f, s, now) {
        const c = M.roseCount(k.radius - 10); if (!c[0]) return null;
        if (c[0] >= 2) return { v: 0.6 + c[0] * 0.15, tol: 9 };
        let pop = 0; for (const g of M.near) if (g.d < k.radius - 10 && bl(g) >= need(M) && !moon(g, now)) pop++;      // V0.66：滿層的只有月面騎士——C 選不到他，不用替他留著，直接引爆
        return !pop || M.mineCd('pop') > 1.5 || M.hpf < 0.4 ? { v: 0.4, tol: 9 } : null;
      }
    },
    vs: {
      vampire: { edge: 0.1, note: '夜宴的血流打不到我：他只能換利爪貼上來，站在花尾的邊緣抽；永恆血夜開了就退出去' },
      wendigo: { edge: -0.15, note: '盾擋得住花尾，擋不住技能：Q、E 照放；他舉著盾走過來就繞到側面' },
      dullahan: { edge: -0.2, note: '他騎馬衝過來躲不掉：等他下馬再刺；定身留給連斬之前' },
      lich: { edge: 0.45, way: 'close', note: '卷軸的咒言對我沒用，刻不上咒印就引爆不了：直接貼上去，只要躲他的技能' },
      succubus: { edge: 0, note: '飛吻是技能，照樣會中：橫著走；她貼上來就先笑再刺' },
      marksman: { edge: 0.3, way: 'close', note: '普攻的魔彈打不到我，貫穿、傾洩、第七發是技能，照樣要躲：看到法陣就橫著走' },
      skinwalker: { edge: -0.1, note: '他是近戰，柔體沒有用：不要單獨走，被撲倒的時候 C 會中斷' },
      yulefiend: { edge: 0, note: '樺樹枝是近戰、禮物是爆炸，都會痛：不要踩盒子；他鑽煙囪之前先刺住' },
      miko: { edge: -0.3, note: '神樂、清淨事祓清得掉快感：等她揮完再疊；結界裡不要放 C' },
      fortuna: { edge: 0.25, way: 'close', note: '絲線是普攻，打不到我；道破會封我的招：C 留到她封完' },
      phantom: { edge: -0.35, note: '他九種武器大多是近戰，又快：刺住之後馬上笑，不要跟他站著對打' },
      conductor: { edge: 0.3, way: 'close', note: '音波打不到我；站在台上的人不吃控制、C 也只會打壞台子：等他下台，或先打別人' },
      goliath: { edge: -0.2, note: '重甲擋不住笑聲和引爆；他舉劍的時候刺他、退出去，不要站在劍掃得到的地方' },
      banshee: { edge: 0.4, way: 'close', note: '咒言對我沒用，蝴蝶停不上來：她只剩技能。吟唱的時候刺進去不會打斷，要用人擋' },
      happyrose: { edge: 0, note: '一樣的東西：先疊滿的人贏；身上兩層了就退出 130 px 等它散' }
    }
  };

  // 別的角色遇到她
  const VS = {
    vampire: { edge: -0.1, note: '夜宴的血流對她沒用：拿利爪貼上去；身上兩層快感就飛走，等它散' },
    wendigo: { edge: 0.15, note: '舉盾擋得住花尾，擋不住她的技能：兩層了就退；她蓄力的時候用毀滅之戟的暈眩打斷' },
    dullahan: { edge: 0.2, note: '騎馬衝撞是技能、會暈：她蓄力就撞過去；下了馬不要在她身邊站太久' },
    lich: { edge: -0.45, note: '卷軸打不到她：只用技能，安息之臂的暈眩留給她蓄力的時候；空間巫術用來跑出 260 px' },
    succubus: { edge: 0, note: '尾鞭是近戰，照打；她蓄力的時候用飛吻魅惑就斷了' },
    marksman: { edge: -0.3, note: '普攻的魔彈對她沒用：只靠貫穿、傾洩和第七發；不要讓她靠近到 130 px' },
    skinwalker: { edge: 0.1, note: '撲倒她：被撲倒的時候她的 C 會中斷；撕皮的恐懼也能讓她跑開' },
    yulefiend: { edge: 0, note: '樺樹枝和盒子都傷得到她；身上兩層了就鑽煙囪走' },
    miko: { edge: 0.3, note: '神樂、清淨事祓清得掉快感和狂喜：看到隊友頭上三片花瓣就揮；她蓄力的時候清掉目標身上的就斷了' },
    fortuna: { edge: -0.25, note: '絲線打不到她：金線留給頭在脹的隊友（擋得住），道破封她的 C' },
    phantom: { edge: 0.35, note: '近戰打得到她，比她快：貼著打；兩層了就滑出去' },
    conductor: { edge: -0.3, note: '音波打不到她：站在台上不吃她的控制；沒登台的時候離她 130 px 以上' },
    goliath: { edge: 0.2, note: '大劍一下就夠痛：她蓄力的時候揮過去；笑聲和引爆重甲擋不住，三層了先退' },
    banshee: { edge: -0.4, note: '咒言對她沒用、蝴蝶停不上去：只靠黑蝶、白蝶和哭聲；她貼上來就退' }
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.happyrose = VS[id];
};

// 測試用角色（比正式角色強很多）遇到她：[誰占便宜, 怎麼打]
module.exports.RIVALS = {
  dflt: [-0.4, '他一下就能打死我：只在他放完大招之後刺一下、笑一下，疊滿了用 C']
};
