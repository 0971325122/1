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
    { key: 'wry', name: '急板結束後的疲倦（樂團指揮）', off: 'null' }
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
    { key: 'bst', name: '被歌利亞擲出去、落地後的移速', off: 'now' }
  ];
  // ---------------------------------------------------------------- 層數類：減半（無條件進位；真的少了才算一項）
  var STACK = [
    { key: 'bf', name: '血宴', off: 'feast' },
    { key: 'hv', name: '血稅', off: 'half' },
    { key: 'fu', name: '暴君的脈搏', off: 'halfN' },
    { key: 'gdb', name: '保存神域', off: 'domain' },
    { key: 'ob', name: '漆黑之神的加護', off: 'oath' },
    { key: 'pv', name: '保存', off: 'relic' },
    { key: 'ofr', name: '供奉', off: 'offering' }
  ];
  // ---------------------------------------------------------------- 永久成長與保命：完全不影響（列出來是為了寫清楚，程式不看）
  var KEEP = [
    '溫迪戈吃人的等級（無止境的飢餓）', '吸血鬼的「杯中滿溢」與硬血甲冑', '魅魔的階段與「高貴的品格」', '魔彈射手解除契約', '眷屬（血之冊封）',
    '護甲、巨獸鱗片', '魅影的面具、苦痛的傷痕、加護-赫爾墨斯', '不墜王座、熱身完畢、保存神域的宣告（保命被動）', '重生無敵', '背著的禮物、收著的皮、聖誕魔人的禮物',
    '正在施放的招式（永恆血夜、噴血流、升空、蓄力、瞄準、聖誕驚魂夜、三千大世界、神樂）', '樂團指揮的指揮台與正在演奏的樂章（全場的效果，不在個人身上）'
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
    { list: 'fogs', name: '利刃死亡的黑霧', fx: true },
    { list: 'smokes', name: '煙霧彈的煙', fx: true, any: true },
    { list: 'zones', name: '燎原烈火的火、扭曲之火、窸窣的黑影、安息之臂、祭壇、死亡風暴、即死年的刻印', fx: true, off: 'zone' },
    { list: 'stains', name: '血稅的血跡', off: 'stain' },
    { list: 'pits', name: '魅惑的深淵', off: 'pit' },
    { list: 'trails', name: '第七發魔彈留下的火', line: true },
    { list: 'fields', name: '保存神域的宣告（不會引爆；被動觸發保命的那一次除外）', off: 'field' },
    { list: 'flames', name: '森羅炎象的火' },
    { list: 'scars', name: '無我的白痕' },
    { list: 'rings', name: '魅影留下的凝固的血' },
    { list: 'boxes', name: '聖誕魔人的陷阱盒、放在地上的壞孩子禮物', off: 'box' }
  ];
  // 不清的：正在落下或飛行中的攻擊（釘雨、巨尾、傾洩魔彈、坍縮、手榴彈、飛行中的長戟和血團）、別的巫女的結界（打得碎）、補給、要運送的禮物、好孩子禮物

  // ---------------------------------------------------------------- 位移招式：被赤紅絲線束縛的人按了不會發動（一般的 kind；飛行、空間巫術、鑽煙囪、開幕也算）
  var MOVES = {
    dash: 1, assault: 1, feed: 1, impale: 1, crusade: 1, sever: 1, wrath: 1, blink: 1, flue: 1, opening: 1, flight: 1, mount: 1, execute: 1, rush: 1, dragon: 1, slide: 1, orbit: 1, furioso: 1
  };

  return {
    BAD: BAD, BUFF: BUFF, STACK: STACK, KEEP: KEEP, SUMMON: SUMMON, PROP: PROP, GROUND: GROUND, MOVES: MOVES,
    summonOf: function (chr) { return chr && SUMMON.hasOwnProperty(chr.id) ? SUMMON[chr.id] : null; }
  };
});
