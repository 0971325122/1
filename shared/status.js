/*
 * PIXEL ARENA V0.27 - 狀態與場上東西的分類表
 *
 * 角色「巫女」的神樂（清除負面狀態）、清淨事祓（淨化）、三千大世界的絲線（不能做位移招式）都照這一份做，伺服器（server/miko.js）只負責執行。
 * **之後加新角色、新狀態，要在這裡補一筆**：不補的話，那個狀態就清不掉、那個東西就淨化不掉。
 *
 * key = 玩家身上的欄位（server/room.js 的 addPlayer）；off = 怎麼清掉：
 *   'null' 設成 null、'zero' 設成 0、'one' 設成 1、'now' 把 until 改成現在（下一個 tick 照「時間到」正常收掉）、其他 = server/miko.js 的 OFF 裡的函式名稱
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.STATUS = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- 負面狀態：神樂、清淨事祓（隊友和自己）會清掉
  var BAD = [
    { key: 'stunUntil', name: '暈眩', off: 'zero', time: true },
    { key: 'flinchUntil', name: '受擊硬直', off: 'zero', time: true },
    { key: 'flashUntil', name: '閃光致盲', off: 'zero', time: true },
    { key: 'topUntil', name: '被撲倒', off: 'zero', time: true },
    { key: 'kneel', name: '被壓得跪倒', off: 'zero', time: true },
    { key: 'gbUntil', name: '破防', off: 'zero', time: true },
    { key: 'chill', name: '寒氣、血霧的緩速', off: 'one' },
    { key: 'grip', name: '喪屍的撕咬', off: 'null' },
    { key: 'charm', name: '魅惑、恐懼', off: 'charm' },
    { key: 'mk', name: '咒印', off: 'null' },
    { key: 'dim', name: '視野變暗', off: 'null' },
    { key: 'fear', name: '混亂', off: 'null' },
    { key: 'link', name: '融合之線', off: 'link' },
    { key: 'mute', name: '震懾', off: 'null' },
    { key: 'bleeds', name: '流血', off: 'null' },
    { key: 'wt', name: '凋零', off: 'null' },
    { key: 'nl', name: '被金釘釘住', off: 'null' },
    { key: 'nmk', name: '釘的標記', off: 'null' },
    { key: 'bsl', name: '啟示的緩速', off: 'null' },
    { key: 'fsl', name: '神域的緩速', off: 'null' },
    { key: 'abj', name: '卑賤之物', off: 'null' },
    { key: 'bow', name: '俯首', off: 'null' },
    { key: 'envd', name: '被奪取', off: 'null' },
    { key: 'des', name: '慾望', off: 'null' },
    { key: 'pitS', name: '深淵的緩速', off: 'null' },
    { key: 'hxf', name: '魔彈的火', off: 'null' },
    { key: 'pan', name: '驚惶', off: 'null' },
    { key: 'ember', name: '煤炭的火', off: 'null' },
    { key: 'tangle', name: '被彩燈纏住', off: 'zero', time: true },
    { key: 'empt', name: '空盒子的緩速', off: 'null' },
    { key: 'bind', name: '赤紅絲線', off: 'null' },
    { key: 'scorch', name: '荒魂的火', off: 'null' },
    { key: 'dst', name: '命運目標', off: 'null' },
    { key: 'xn', name: '釘-Close（神父，V0.36）', off: 'null' },
    { key: 'xc', name: '被 Close 關閉的功能', off: 'null' },
    { key: 'xh', name: '被「受刑吧」固定在半空', off: 'null' },
    { key: 'vex', name: '鞭子、凝固的血的緩速（魅影，V0.43）', off: 'null' },
    { key: 'lag', name: '音波的攻速減緩（樂團指揮，V0.47）', off: 'null' },
    { key: 'mth', name: '停在身上的蝴蝶（女妖，V0.51）', off: 'moths', firm: true },      // firm：「不受動搖」清不掉（使用者指定：神父照樣會被停滿，只是改成受到的傷害增加）
    { key: 'grf', name: '哀傷：受到的傷害增加（女妖）', off: 'null', firm: true },
    { key: 'ebb', name: '不能回復、治療減半（女妖）', off: 'null' },
    { key: 'tinn', name: '耳鳴（女妖，V0.53）', off: 'zero', time: true },
    { key: 'bls', name: '快感（快樂玫瑰，V0.62）', off: 'null' },
    { key: 'rapt', name: '狂喜與戒斷（快樂玫瑰）：它帶來的混亂一起清掉', off: 'rapt' },
    { key: 'rroot', name: '被尾尖刺中的定身（快樂玫瑰）', off: 'zero', time: true },
    { key: 'vnm', name: '中毒（林德蠕龍的毒液吐息，V0.63）', off: 'null' },
    { key: 'tgt', name: '被標定（獵犬，V0.64）', off: 'null' },
    { key: 'sear', name: '砲彈的火（獵犬，V0.64.2）', off: 'null' },
    { key: 'cin', name: '國度的燃燒（利刃，V0.65）', off: 'null' },
    { key: 'ruin', name: '破滅：護甲和護盾崩解（利刃）', off: 'null' },
    { key: 'rot', name: '腐敗：治療變成傷害（利刃）', off: 'null' },
    { key: 'mire', name: '國度的強力緩速（利刃）', off: 'null' },
    { key: 'eqn', name: '寫在身上的算式（利刃）', off: 'null' },
    // V0.71（傷害控制）：斧頭的燃燒用 sear、匕首的流血用 bleeds，上面已經有了
    { key: 'lft', name: '被龍吼掀到半空（禁軍，V0.68.1）：清掉就直接落地，不受落地的傷害', off: 'null' }
    // V0.66（月面騎士）的「混濁」是他自己的資源用完的懲罰（和血渴、飢餓一樣），清不掉；強光的致盲用 flashUntil、沉默用 mute，上面已經有了；連擊的硬直用 stunUntil
  ];
  // 不在上面的（清不掉）：被抓住、被吞進盒子、血之冊封的釘住（處決演出）、站在別人的聖誕驚魂夜裡的視野、魔彈射手的契約、玩家自己的減益（血之歡喜的血渴、飢餓）

  // ---------------------------------------------------------------- 暫時的增益：清淨事祓會從敵人身上清掉（每一種算一項）
  var BUFF = [
    { key: 'buff', name: '強化（角色技能、開幕）', off: 'now' },
    { key: 'regen', name: '持續回復', off: 'now' },
    { key: 'emp', name: '強化武器（猩紅之爪）', off: 'now' },
    { key: 'frz', name: '飢餓狂暴', off: 'now' },
    { key: 'od', name: '超速進擊', off: 'now' },
    { key: 'eat', name: '進食中的回復', off: 'null' },
    { key: 'vow', name: '誓約', off: 'now' },
    { key: 'ride', name: '騎乘', off: 'ride' },
    { key: 'envy', name: '奪取的加成', off: 'null' },
    { key: 'hz', name: '粉紅慾望的香霧', off: 'haze' },
    { key: 'ov', name: '溢血護盾', off: 'zero' },
    { key: 'sled', name: '新雪橇', off: 'null' },
    { key: 'toy', name: '玩具劍', off: 'zero' },
    { key: 'wr', name: '穿著的皮（偽裝）', off: 'skin' },
    { key: 'focus', name: '瞄準眉心', off: 'focus' },
    { key: 'muga', name: '無我', off: 'muga' },
    { key: 'tied', name: '福爾圖娜的連結（盟約不算）', off: 'ties' },
    { key: 'blm', name: '擊殺獎勵的移速', off: 'zero', time: true },
    { key: 'bld', name: '擊殺獎勵的傷害', off: 'zero', time: true },
    { key: 'unb', name: '斬斷思維，解放肉體（魅影）', off: 'now' },
    { key: 'gol', name: '勇士歌利亞', off: 'now' },
    { key: 'bst', name: '被歌利亞擲出去、落地後的移速', off: 'now' },
    { key: 'hym', name: '「你們會活著」的正面效果（女妖，V0.53）', off: 'null' },
    { key: 'glee', name: '嬉皮笑臉的移速（快樂玫瑰，V0.62）', off: 'now' },
    { key: 'esc', name: '下車的護甲和移速（獵犬，V0.64）', off: 'now' },
    { key: 'blw', name: '牢不可破（禁軍，V0.67）', off: 'now' },
    { key: 'rag', name: '暴怒（禁軍，V0.67）', off: 'now' },
    { key: 'nsk', name: '逆鱗（禁軍，V0.68.1）', off: 'now' },
    { key: 'jd', name: '如意寶珠（如意，V0.68）', off: 'zero' },
    { key: 'srn', name: '高山流水：別人給的（如意；他自己的是被動，清不掉）', off: 'now' },
    { key: 'str', name: '伯牙絕弦的正面狀態（如意）', off: 'null' },
    { key: 'aid', name: '緊急醫療的持續回復（傷害控制，V0.71）', off: 'null' }
    // V0.66（月面騎士）：光澤是資源、精神穩定場是站在旁邊才有的，都不算可以清掉的增益
  ];
  // ---------------------------------------------------------------- 層數類：減半（無條件進位；真的少了才算一項）
  var STACK = [
    { key: 'bf', name: '血宴', off: 'feast' },
    { key: 'hv', name: '血稅', off: 'half' },
    { key: 'fu', name: '暴君的脈搏', off: 'halfN' },
    { key: 'gdb', name: '保存神域', off: 'domain' },
    { key: 'ob', name: '漆黑之神的加護', off: 'oath' },
    { key: 'pv', name: '保存', off: 'relic' },
    { key: 'ofr', name: '供奉', off: 'offering' },
    { key: 'war', name: '越戰越勇', off: 'halfN' }
  ];
  // ---------------------------------------------------------------- 永久成長與保命：完全不影響（列出來是為了寫清楚，程式不看）
  var KEEP = [
    '溫迪戈吃人的等級（無止境的飢餓）', '吸血鬼的「杯中滿溢」與硬血甲冑', '魅魔的階段與「高貴的品格」', '魔彈射手解除契約', '眷屬（血之冊封）',
    '護甲、巨獸鱗片', '魅影的面具、苦痛的傷痕、加護-赫爾墨斯', '不墜王座、熱身完畢、保存神域的宣告（保命被動）', '重生無敵', '背著的禮物、收著的皮、聖誕魔人的禮物',
    '正在施放的招式（永恆血夜、噴血流、升空、蓄力、瞄準、聖誕驚魂夜、三千大世界、神樂）', '樂團指揮的指揮台與正在演奏的樂章（全場的效果，不在個人身上）', '女妖的淚水', '女妖的「我不在此處」（這段時間本來就打不到她）', '快樂玫瑰正在蓄力的「小腦袋瓜要爆炸嘍」（清掉目標身上的快感就會中斷）', '月面騎士的光澤、混濁，正在瞄準的「貫穿」', '禁軍正在蓄力、衝鋒的「長驅直入」、蓄力的「百步穿楊」、「熱血沸騰」的鎖血（保命被動）', '傷害控制正在施放的「緊急醫療」、處決中的無敵'
  ];

  // ---------------------------------------------------------------- 召喚物：森羅的傷害 +30%；清淨事祓：small 直接消失、large 受 100 傷害
  // 角色（shared/characters.js 的 npc）
  var SUMMON = {
    scavenger: { size: 'small', name: '食腐者' },
    bloodling: { size: 'small', name: '血宴君王 Boss 的小怪' },
    nailsworn: { size: 'small', name: '品牌經理 Boss 的小怪' }
  };
  // 不是角色的：巫妖的陰影、聖誕魔人的煙囪
  var PROP = {
    shade: { size: 'small', name: '巫妖的陰影' },
    stack: { size: 'large', name: '聖誕魔人的煙囪' }
  };
  // 喪屍模式的喪屍、Boss、眷屬、劇本的演員不是召喚物：當作一般的敵人

  // ---------------------------------------------------------------- 地面的殘留效果：清淨事祓清掉（敵人留下的；中心在半徑內就整個清掉，line = 路徑經過半徑內就清掉）
  // list = 房間的清單；off = server/miko.js 的 GROUND_OFF 裡的函式名稱，沒寫就直接拿掉
  var GROUND = [
    { list: 'frosts', name: '毀滅之戟的寒氣', fx: true },
    { list: 'mists', name: '血液擴散的血霧', fx: true },
    { list: 'fogs', name: '死亡留下的霧（V0.65 起沒有角色用）', fx: true },
    { list: 'smokes', name: '煙霧彈的煙', fx: true, any: true },
    { list: 'zones', name: '燎原烈火的火、扭曲之火、窸窣的黑影、安息之臂、祭壇、死亡風暴、即死年的刻印', fx: true, off: 'zone' },
    { list: 'stains', name: '血稅的血跡', off: 'stain' },
    { list: 'pits', name: '魅惑的深淵', off: 'pit' },
    { list: 'trails', name: '第七發魔彈留下的火', line: true },
    { list: 'fields', name: '保存神域的宣告（不會引爆；被動觸發保命的那一次除外）', off: 'field' },
    { list: 'flames', name: '森羅炎象的火' },
    { list: 'scars', name: '無我的白痕' },
    { list: 'rings', name: '魅影留下的凝固的血' },
    { list: 'boxes', name: '聖誕魔人的陷阱盒、放在地上的壞孩子禮物', off: 'box' },
    { list: 'pools', name: '毒液吐息留在地上的毒液（林德蠕龍，V0.63）' }
  ];
  // 國度（this.realms，V0.65）不在清單裡：只清掉範圍內的部分，由 server/blade.js 的 realmCut 處理；空洞（voids）只留兩秒，不清
  // 不清的：正在落下或飛行中的攻擊（釘雨、巨尾、傾洩魔彈、坍縮、手榴彈、飛行中的長戟和血團）、別的巫女的結界（打得碎）、補給、要運送的禮物、好孩子禮物

  // ---------------------------------------------------------------- 位移招式：被赤紅絲線束縛的人按了不會發動（一般的 kind；飛行、空間巫術、鑽煙囪、開幕也算）
  var MOVES = {
    dash: 1, assault: 1, feed: 1, impale: 1, crusade: 1, sever: 1, wrath: 1, blink: 1, flue: 1, opening: 1, flight: 1, mount: 1, execute: 1, rush: 1, dragon: 1, slide: 1, orbit: 1, furioso: 1, nonlinear: 1, escalate: 1, onrush: 1, lean: 1, rectify: 1
  };

  // ---------------------------------------------------------------- 傷害是不是法術（V0.47.1）：被動「重甲」（角色的 plating）只減免不是法術的
  // 分法：拿在手上砍的、射的、炸的、撞的、咬的、流的血、普通的火 = 0；咒語、魔法火、血術、神力、絲線這種憑空變出來的 = 1。
  // **之後加新武器、新技能要在這裡補一筆**（test/v45-goliath.js 會檢查有沒有漏）。一招裡兩種都有的（品牌經理的金釘與巨錘），造成傷害的那一行另外寫 magic: true / false。
  var MAGIC = {
    // 武器代號（shared/weapons.js 的 id；代號共用的「角色技能」看下面的 skill）
    weapon: {
      scroll: 1, curse: 1, death_fog: 1, plague: 1, clotspear: 1, undying_drain: 1, flight_burst: 1, investiture: 1, nail_pursuit: 1, gluttony: 1,
      dirge: 1, moth_burst: 1, magicbullet: 1, hexfire: 1, recoil_bullet: 1, shide: 1, hellfire: 1, goldthread: 1, covenant: 1, lighthammer: 1, baton: 1,
      bloomtail: 0, bliss_burst: 1,
      wyrmclaw: 0, venombreath: 0, venom: 0,
      realm: 1, paradigm: 1, converge: 1,
      autocannon: 0, lightmissile: 0, hound_wreck: 0, shellfire: 0,
      moonblade: 0, moonfield: 1,
      dragonmace: 0,
      openhand: 0, jadeback: 1, heartrend: 1, redaxe: 0, secknife: 0, axefire: 0,
      heavymg: 0, mortar: 0, barbwire: 0,
      chandelier: 0, towerfall: 0, fallenbody: 0, lasttrain: 0, bat: 0, katana: 0, dagger: 0, machete: 0, shield: 0, pistol: 0, rifle: 0, sniper: 0, shotgun: 0, skull_crusher: 0, fists: 0, fireaxe: 0, hammer: 0, polearm: 0, smg: 0, lmg: 0, revolver: 0,
      knuckle_barrage: 0, ground_pound: 0, overdrive_rush: 0, frag: 0, flash: 0, smoke: 0, execution_dive: 0, dragon_fist: 0, flay: 0, headshot: 0,
      blade: 0, starvation: 0, claws: 0, nightfeast: 0, halberd: 0, bleed: 0, lance: 0, zbite: 0, zclaw: 0, scavclaw: 0, brawl: 0, kingsblade: 0, maul: 0, thornblade: 0, tailwhip: 0, boneclaw: 0, stomp: 0, worldtail: 0,
      birch: 0, gift_coal: 0, gift_prank: 0, gohei: 0, cane: 0, phaxe: 0, phawl: 0, phsword: 0, phgun: 0, phhammer: 0, phgreat: 0, phlance: 0, phwhip: 0, phscythe: 0, colossusblade: 0, titansword: 0, shield_crash: 0
    },
    // 角色技能的 kind（只列會造成傷害的）
    skill: {
      collapse: 1, bloodnight: 1, diffuse: 1, firewave: 1, whisper: 1, gravearms: 1, vortex: 1, dread: 1, tether: 1, rite: 1, blight: 1, doom: 1, cocoon: 1, torrent: 1, lash: 1, pikes: 1,
      verdict: 1, impale: 1, revelation: 1, proclaim: 1, kiss: 1, abyss: 1, haze: 1, pride: 1, envy: 1, seeker: 1, downpour: 1, seventh: 1, kekkai: 1, harae: 1, homura: 1, muga: 1, sanzen: 1,
      judgment: 1, torment: 1, erase: 1, condole: 1, lament: 1, keening: 1, stillsong: 1, giggle: 1, pop: 1, climax: 1, thrust: 0, smokeshot: 0, ramp: 0, designate: 0, decon: 0, escalate: 0, transfix: 0, bastion: 0, onrush: 0, rage: 0, javelin: 0, lean: 0, dragonroar: 1, pearl: 1, rend: 1, rectify: 0, purge: 0, medkit: 0,
      dash: 0, hurl: 0, gnaw: 0, onslaught: 0, opening: 0, assault: 0, feed: 0, crusade: 0, sever: 0, behead: 0, mount: 0, wrath: 0, maw: 0, yulenight: 0, orbit: 0, furioso: 0, sortie: 0
    }
  };

  return {
    MAGIC: MAGIC,
    BAD: BAD, BUFF: BUFF, STACK: STACK, KEEP: KEEP, SUMMON: SUMMON, PROP: PROP, GROUND: GROUND, MOVES: MOVES,
    summonOf: function (chr) { return chr && SUMMON.hasOwnProperty(chr.id) ? SUMMON[chr.id] : null; }
  };
});
