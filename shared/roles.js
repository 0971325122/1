/*
 * PIXEL ARENA V0.49 - 角色定位：每個角色的主標籤和副詞條
 *
 * 主標籤（MAIN，九種）決定站哪裡、先打誰（夢魘怎麼照著做在 server/mind-role.js）。副詞條大多只是說明，給大廳的角色卡和思維顯示用；
 * 寫在 TRAIT 裡的七種會改變自己、隊友、對手的打法（server/mind-trait.js）。
 * 伺服器和瀏覽器都載入。只看「畫面上看得到的樣子」（角色、狀態位元、正在做的動作）就算得出來，所以夢魘判斷敵人的定位也用同一套。
 *
 * ---- 新增一個角色要補什麼 ----
 *   DATA 加一筆：[{ main 主標籤, tags 副詞條 }]。會變型態、變了之後定位不一樣的，後面再加一筆，寫 name（這個型態叫什麼）和 on(c, bits, lx, x)（看不看得出來已經變了）；
 *   只有一小段時間的型態加 brief: true（隊友那段時間圍著他打、結束就掩護他；對手拉開等它過去）。x = { act 現在的動作, fan 看過他打中幾種武器 }，可能沒有。
 *   沒有寫的角色（測試用角色）用 guess 照數值猜一個，角色卡上不顯示。
 *   show、note（V0.71）：畫面上寫的定位名稱和說明（不寫 = 用 MAIN 的）；站哪裡、先打誰照樣看 main。
 *   flex（V0.63）：這個角色的定位看隊伍缺什麼——隊上另外有 main 那一種、又沒有 flex 那一種的時候，分工照 flex 算（角色卡上兩個都寫：坦克／控場）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./characters.js'), require('./weapons.js'));
  else { root.PA = root.PA || {}; root.PA.ROLES = factory(root.PA.CHARACTERS, root.PA); }
})(typeof window !== 'undefined' ? window : this, function (CH, W) {
  'use strict';
  const ACT = W.ACT;
  const MAIN = {
    tank: { name: '坦克', note: '最前面，擋在敵人和隊友之間' },
    raid: { name: '突擊', note: '等坦克接戰，從側面或背後進場，打完就退' },
    carry: { name: '主攻手', note: '坦克後方，打隊友正在打的人' },
    control: { name: '控場', note: '中間，限制最危險或落單的人' },
    support: { name: '輔助', note: '最後面有掩體的地方，保關鍵隊友' },
    scout: { name: '滲透', note: '離隊行動，開戰的瞬間才動手，被發現就撤' },
    chief: { name: '指揮', note: '後方視野最好的位置，判斷局勢、分工、下令，自己不接戰' },
    special: { name: '特種', note: '先去佈置，再把敵人引進自己的地盤，隊友配合他開戰' },
    man: { name: '玩家', note: '真人：隊友觀察他實際的打法再補位，只給建議' }
  };
  const LIST = Object.keys(MAIN);
  // 會改變打法的副詞條
  const TRAIT = {
    caster: { name: '術士', note: '技能好了才往前，用完就退' },
    super: { name: '超級戰士', note: '強勢的時候全隊圍著他打，結束就掩護他後退' },
    helper: { name: '調度者', note: '改變隊友的位置、技能或時機' },
    vip: { name: '保護單位', note: '身邊至少留一名隊友，被貼近就回防' },
    sniper: { name: '狙擊', note: '先找射擊位置和退路，開過槍就換地方' },
    breaker: { name: '破陣者', note: '等敵人站在一起再衝，隊友跟著打落單的' },
    awe: { name: '威懾者', note: '守走道、守目標，關鍵招捏著不放' }
  };
  const KEY = {}; for (const k in TRAIT) KEY[TRAIT[k].name] = k;

  const level = (n) => (c, bits) => CH.hungerOfBits(c, bits) >= n, stage = (n) => (c, bits, lx) => CH.lureOf(lx).stage >= n;
  const NINE = 9;                 // 魅影的九種武器都打中過，才放得出 Furioso
  const DATA = {
    wendigo: [{ main: 'tank', tags: ['盾衛', '成長', '近身戰'] }, { main: 'tank', name: '第 2 級起', tags: ['戰爭巨獸', '破陣者', '殲滅者'], on: level(2) }],
    goliath: [{ main: 'tank', tags: ['重甲', '投擲者', '威懾者'] }, { main: 'carry', name: '勇士歌利亞', tags: ['超級戰士', '一擊必殺'], brief: true, on: (c, bits, lx) => !!CH.lureOf(lx).champ }],
    // 測試用角色裡只有他寫了定位（V0.50，使用者指定）：越戰越勇 3 層起一刀 195，改當主攻手
    paragon: [{ main: 'tank', tags: ['武神', '殲滅者', '威懾者'] }, { main: 'carry', name: '越戰越勇 3 層起', tags: ['武神', '殲滅者', '威懾者'], on: (c, bits) => CH.warOfBits(c, bits) >= 3 }],
    // 杯中滿溢（狀態位元 8）之後，正在放永恆血夜
    vampire: [{ main: 'carry', tags: ['疊層成長', '持續作戰', '飛行脫身'] }, { main: 'carry', name: '杯中滿溢＋永恆血夜', tags: ['超級戰士', '威懾者'], brief: true, on: (c, bits, lx, x) => !!(bits & 8) && !!x && x.act === ACT.CHAR_CAST }],
    marksman: [{ main: 'carry', tags: ['狙擊', '保護單位', '無視防禦', '先殺愛人'] }],
    dullahan: [{ main: 'raid', tags: ['破陣者', '騎馬開戰', '擊飛', '快進快出'] }],
    phantom: [{ main: 'raid', tags: ['高機動', '鎖定目標', '滾雪球'] }, { main: 'raid', name: 'Furioso 可用', tags: ['超級戰士'], on: (c, bits, lx, x) => !!x && (x.act === ACT.FURIOSO || x.fan >= NINE) }],
    lich: [{ main: 'control', tags: ['術士', '聚人', '禁用技能', '瞬移保命'] }],
    succubus: [{ main: 'control', tags: ['魅惑拉人', '需要收頭', '階段成長'] }, { main: 'carry', name: '第三階段', tags: ['超級戰士'], on: stage(3) }],
    miko: [{ main: 'control', name: '和魂', tags: ['封路', '淨化', '剋召喚物'] }, { main: 'raid', name: '荒魂', tags: ['術士', '範圍壓制'], on: (c, bits) => CH.setOfBits(c, bits) === 1 }],
    fortuna: [{ main: 'support', tags: ['調度者', '保護單位', '免死', '標記目標'] }],
    conductor: [{ main: 'chief', tags: ['調度者', '保護單位', '全圖情報', '干擾'] }],
    // 射程和射速、煙牆、載隊友；血很薄，沒有裝甲（V0.64）
    // 舉盾擋普攻、吸收法術；強光讓前面的人不能放技能；長槍穿牆一發 150（V0.66）
    lunarknight: [{ main: 'tank', tags: ['盾衛', '禁用技能', '一擊必殺'] }],
    // 每一下最多 15、舉盾替大家擋投射物；蓄力衝鋒掃開一整排（V0.67，使用者指定）
    imperial: [{ main: 'tank', tags: ['重甲', '盾衛', '破陣者'] }],
    // 沒有攻擊能力；全隊的寶珠和免疫控制都靠他（V0.68，使用者指定）
    // 貼身控一個、處決一個；輪到隊友殘血就用醫療包（V0.71，使用者指定「戰士｜處決、輔助」）。分工照突擊算，畫面上寫戰士
    damagecontrol: [{ main: 'raid', show: '戰士', note: '自己貼上去控住一個、當場處決；隊友殘血就靠過去治療', tags: ['處決', '輔助'] }],
    ruyi: [{ main: 'support', tags: ['保護單位', '戰略斬首目標', '淨化'] }],
    hound: [{ main: 'support', tags: ['主攻手', '高價值遠程火力', '狙擊', '保護單位', '戰略斬首目標'] }],
    // 技能疊快感，滿三層之後 C 殺一個或 R 亂一群（V0.62）
    happyrose: [{ main: 'control', tags: ['禁用技能', '範圍壓制', '需要收頭'] }],
    // 沒有技能，靠手長和硬；身體橫在路上就是一道牆（V0.63）
    // flex：隊上另外有坦克、又沒有控場的時候改當控場（「隊伍缺哪個就當哪個」；怎麼算在 server/mind-role.js 的 squad；夢魘挑角色的時候還是照坦克算）
    lindworm: [{ main: 'tank', flex: 'control', tags: ['重甲', '長距離', '擋路', '威懾者'] }],
    // 普攻掛蝶、技能引爆；十層淚水看得出來（蝴蝶、裙襬、飄起來的面紗）
    banshee: [{ main: 'carry', tags: ['術士', '階段成長', '範圍壓制', '戰術斬首目標'] }, { main: 'carry', name: '十層淚水', tags: ['術士', '階段成長', '範圍壓制', '戰術斬首目標', '超級戰士'], on: (c, bits) => !!c.tears && CH.tearsOfBits(c, bits) >= c.tears.max }],
    yulefiend: [{ main: 'special', tags: ['陷阱', '伏擊', '煙囪轉移'] }],
    skinwalker: [{ main: 'scout', tags: ['偽裝', '假情報', '背後偷襲', '恐懼'] }]
  };
  // 副詞條裡會改變打法的那幾種：{ caster: true, … }
  const NONE = Object.freeze({});
  const traits = (tags) => { let o = null; for (const t of tags) if (KEY[t]) (o || (o = {}))[KEY[t]] = true; return o ? Object.freeze(o) : NONE; };
  for (const id in DATA) for (const f of DATA[id]) f.is = traits(f.tags);
  // 沒有寫定位的角色（測試用角色）：血厚的當坦克，其他當主攻手
  const TANK = { main: 'tank', tags: [], is: NONE }, CARRY = { main: 'carry', tags: [], is: NONE };
  const guess = (c) => (c && c.stats && c.stats.hp >= 300 ? TANK : CARRY);

  // 這個角色現在的樣子是哪一種定位：{ main, tags, is, name, brief }
  function of(c, bits, lx, x) {
    const l = c && DATA[c.id]; if (!l) return guess(c);
    for (let i = l.length - 1; i > 0; i--) if (l[i].on(c, bits || 0, lx || 0, x)) return l[i];
    return l[0];
  }
  const has = (c) => !!(c && DATA[c.id]);
  const forms = (c) => (c && DATA[c.id]) || [];
  // 顯示用的名稱；真人前面固定加「玩家」：玩家・坦克
  const label = (main, man) => (man ? MAIN.man.name + '・' : '') + MAIN[main].name;
  // 這個型態的定位叫什麼、說明（V0.71：show、note = 畫面上用另外的名字，分工照 main）
  const nameOf = (f) => f.show || MAIN[f.main].name, noteOf = (f) => f.note || MAIN[f.main].note;
  // V0.72：隊伍最少要有的定位，照人數算（兩個人先要坦克和主攻手，四個人以上四種都要）。need = 還缺哪幾種；mains = 隊上每個人的主標籤，n = 一隊幾個人
  const CORE = ['tank', 'carry', 'control', 'support'];
  const need = (mains, n) => (n < 2 ? [] : CORE.slice(0, n).filter((m) => mains.indexOf(m) < 0));
  return { CORE, need, nameOf, noteOf, MAIN, LIST, TRAIT, DATA, NINE, of, has, forms, guess, label };
});
