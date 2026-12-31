'use strict';
/*
 * PIXEL ARENA V0.64 - 夢魘的打法資料：獵犬
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。這個檔案除了它自己的一份（BOOK.hound），也把「別的角色遇到它怎麼打」補進每一份的 vs。
 * edge 是照機制估的；用 tools/bots.js 量出來的勝率寫在 CHANGELOG.md 的 V0.64。
 */
const CHARS = require('../shared/characters.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');

module.exports = function install(BOOK, T) {
  const car = (M) => M.look.hud.car || [];
  BOOK.hound = {
    style: '射程和射速是優勢，血只有 50：待在隊友後面打，車頭永遠對著敵人（正面裝甲減半），被貼上來就倒車。遠的用飛彈（鎖定了才射），近的用自動砲。挨打就在中間放一道煙；隊友血少就開過去接',
    // 越遠越好：自動砲 520、飛彈 650。對近戰多留一點距離
    band: (M, f) => (f.arm.gun ? [170, 330] : [Math.max(150, f.arm.R + 110), 340]),
    combos: [{ id: '標了再射', steps: ['designate', 'hit'] }, { id: '放煙再標', steps: ['smokeshot', 'designate'], need: (M, f) => f.d > 200 }],
    strong: (v) => 0,
    weak: (v) => 0.3,                                      // 側面和車尾永遠是弱點
    prefer: (M, f) => (f.hpe < 40 ? 0.25 : 0) + (f.arm.gun ? 0.05 : 0),
    plan(M, f, pl, now) {
      if (pl.id === 'last') return;
      M.houndBack(f, pl, now);
      if (pl.id === 'press' && !f.arm.gun && f.d < f.arm.R + 90) { pl.id = 'kite'; pl.wB = 0.5; }      // 近戰貼上來：邊退邊打
    },
    step(M, f, now) { if (!M.houndHalt(now)) return false; if (f) M.look2(f.ang, f.d, 2); return true; },
    hold: (M, f, now) => M.houndArm(now, f),
    use: {
      // 煙霧彈：剛挨打、血掉到七成以下——往自己和他中間打一顆。還有彈才打；連著幾顆就是一道牆
      smokeshot(M, k, f, s, now) {
        const c = car(M); if (!(c[9] > 0) || f.d < 80 || !f.seen) return null;
        // 剛射出一顆（彈數少了）之後隔一下再看；這裡只是評分，不能在這裡記「射過了」——評完還要轉砲塔，下一次想的時候才真的按下去
        if (M.hkSmk !== c[9]) { if (c[9] < M.hkSmk) M.hkSmoke = now + 0.7; M.hkSmk = c[9]; }
        if (now < (M.hkSmoke || 0)) return null;
        const hurt = now - M.hurtAt < 1.4, lk = M.look.hud.lkd;
        if (!(hurt && M.hpf < 0.75) && !(lk && (lk[1] > 0 || lk[0] === 2))) return null;      // 挨打了、有飛彈在追我、被鎖定了
        return { v: 0.45 + (1 - M.hpf) * 0.3, a: f.ang, d: Math.max(k.minRange, Math.min(k.range, f.d * 0.45)), tol: 0.5 };
      },
      // 標定：看得到、在射程裡、還沒被標的人。有隊友的時候更值得（大家都看得到他）
      designate(M, k, f, s, now) {
        if (!f.seen || f.d > k.range - 25 || f.d < 110 || !M.hittable(f)) return null;
        for (const q of M.look.tags || []) if (q[0] === f.id) return null;
        return { v: 0.22 + (M.tm.on ? 0.15 : 0) + (f.hpe > 60 ? 0.06 : 0), a: f.ang, d: f.d, tol: 0.28 };
      },
      // 後門：有隊友的模式由 mind-hound.js 的 houndTick 決定什麼時候開關；沒有隊友的模式是自動維修——他離得遠、暫時打不到我才修
      ramp(M, k, f, s, now) {
        const c = car(M); if (!c[15] || c[14] > 0) return null;
        const me = M.look.me; if (me.hp > me.max - 12 || f.d < 270 || now - M.hurtAt < 2) return null;
        return { v: 0.5, tol: 9 };
      }
    },
    vs: {
      vampire: { edge: -0.1, note: '他會飛過來貼臉：別讓他疊到飛得起來，倒車拉開，車頭對著他' },
      wendigo: { edge: -0.4, note: '盾擋得住砲彈，毀滅之戟一下就要我的命：看到他蓄力就橫著開走，飛彈打他的側面' },
      lich: { edge: -0.4, note: '他的技能都是範圍，車又大又慢，很難躲：保持 300 px 以上，看到法陣就全速離開' },
      dullahan: { edge: -0.35, note: '馬比我快，撞上來擠不開：放煙讓他找不到，退到隊友後面' },
      succubus: { edge: 0.05, note: '魅惑對我沒用；尾鞭是近戰，別讓她貼上來' },
      marksman: { edge: -0.6, note: '魔彈無視防禦，射程比我遠：待在煙裡、牆後面，不要跟他對射' },
      skinwalker: { edge: -0.15, note: '恐懼對我沒用；他撲過來就倒車，車頭對著他' },
      yulefiend: { edge: -0.2, note: '驚惶對我沒用，盒子照樣會炸：不要開過盒子；他鑽煙囪到我後面就馬上轉車頭' },
      miko: { edge: -0.3, note: '結界擋得住砲彈和飛彈；三千大世界裡不要進去' },
      fortuna: { edge: 0, note: '絲線的射程比我短：拉開到 300 px 以上打她' },
      phantom: { edge: -0.4, note: '他滑步就到我車尾：隊友不在旁邊不要跟他打' },
      conductor: { edge: 0.5, note: '他站在台上不會動：標定之後飛彈一發一發打，音波的射程搆不到我' },
      goliath: { edge: 0.3, way: 'kite', note: '他走得比我倒車還慢：一路退著打，別讓他的隊友把我擲到他面前' },
      banshee: { edge: -0.25, note: '混亂對我沒用，蝴蝶的傷害照樣算：她的咒言射程比我短，拉開打' },
      happyrose: { edge: -0.3, note: '自動砲打不到她（柔體），只有飛彈的爆炸算：對她一律用飛彈；混亂對我沒用' },
      hound: { edge: 0, note: '一樣的車：先繞到對方車尾、先鎖定的贏；被鎖定就放煙' },
      lindworm: { edge: 0.15, way: 'kite', note: '牠走得慢、最遠只噴得到 160 px：保持 250 px 以上打牠；倒車比牠走路還慢，要退就掉頭開。標定對牠沒用（類龍種），打在身體上一樣算打中' }
    }
  };

  // 別的角色遇到它：正面有裝甲、側面和車尾沒有；它起步慢，倒車更慢
  const VS = {
    vampire: { edge: 0.1, way: 'close', note: '正面打只有一半：飛到它車尾再抓；它倒車很慢，貼上去就甩不掉' },
    wendigo: { edge: 0.4, way: 'close', note: '舉盾走過去，砲彈打不進來；毀滅之戟打中就結束了' },
    lich: { edge: 0.4, note: '車又大又慢：火浪、安息之臂都躲不掉；它在煙裡看不到就用範圍蓋過去' },
    dullahan: { edge: 0.35, way: 'close', note: '騎馬繞到車尾撞；它還沒加速的時候最好打' },
    succubus: { edge: -0.05, note: '魅惑、恐懼對它沒用：只能靠傷害，繞到側面抽' },
    marksman: { edge: 0.6, note: '魔彈無視它的裝甲：隔著牆慢慢射，別走進它 520 px 的射程' },
    skinwalker: { edge: 0.15, way: 'close', note: '恐懼對它沒用：四足奔行直接撲到車尾' },
    yulefiend: { edge: 0.2, way: 'close', note: '驚惶對它沒用：鑽煙囪到它後面打；盒子放在它倒車的路上' },
    miko: { edge: 0.3, note: '結界擋得住砲彈和飛彈；神樂清得掉被標定' },
    fortuna: { edge: 0, note: '它的射程比絲線長：靠牆接近；它載著隊友的時候道破封不住車' },
    phantom: { edge: 0.4, way: 'close', note: '滑步到車尾，它轉不過來' },
    conductor: { edge: -0.5, note: '它的射程比我遠得多：沒有隊友擋著就不要升台' },
    goliath: { edge: -0.3, note: '追不上它：讓隊友把我擲過去，或守在它一定要經過的門口' },
    banshee: { edge: 0.25, note: '混亂對它沒用，死蝶的引爆照樣痛：黑蝶打在它身上很難躲' },
    happyrose: { edge: 0.3, way: 'close', note: '砲彈打不到我，只要躲飛彈的爆炸：貼到 80 px 以內它連鎖定都不行；混亂對它沒用，C 照樣殺得掉' },
    lindworm: { edge: -0.15, note: '追不上它：把身體橫在它一定要過的門口，等它自己開進吐息的距離；它標定不了我，車身擠不動我的身體' }
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.hound = VS[id];
};

// 測試用角色（比正式角色強很多）遇到它：[誰占便宜, 怎麼打]
module.exports.RIVALS = {
  dflt: [-0.6, '他兩三下就能打爆我：只在最遠的地方用飛彈，被看到就放煙、全速離開']
};
