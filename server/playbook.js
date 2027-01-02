'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的打法資料
 *
 * 這個檔案只有「知識」，沒有這一場的任何資訊：共用的角色、武器資料（shared/）加上怎麼用它們。每一場看到了什麼在 server/senses.js，
 * 怎麼決定在 server/mind.js。分成兩部分：
 *
 *   KINDS   每一種技能（kind）是什麼形狀、多痛、多遠、多久會到。夢魘靠它估自己放不放得中，也靠它估對手身上還藏著什麼威脅。
 *           沒寫在這裡的新 kind 會照技能的欄位猜一個（guess），不會壞掉，但不會用得很聰明。
 *   BOOK    每個角色一份打法：吸血鬼、溫迪戈、杜拉罕在這裡，另外八個在 server/playbook-more.js（格式一樣，由這個檔案最後呼叫進來）。
 *           沒有寫的角色用 BASIC（通用打法：照 KINDS 和武器資料自己算距離和時機）。
 *   測試用角色（比正式角色強很多）：怎麼躲、什麼時候才能打，寫在 server/playbook-rivals.js（分級、距離、十個正式角色對他的優劣）。
 *
 * ---- 新增角色時怎麼補一份打法資料 ----
 *   1. 角色用了新的技能 kind：在 KINDS 加一行。欄位見下面 KINDS 的說明；最重要的是 shape、dmg、max、delay。
 *      要特別的時機才放的招（強化、回血、佈置…），再到 USE 加一個函式。
 *   2. 在 BOOK 加一筆 BOOK.角色id = { … }：
 *        style     一句話的打法（給人看）
 *        band      適合的距離：(M, f) => [近, 遠]（px）；回傳 null = 照雙方的數字自己算（近戰貼上去、槍站在打得準的地方）
 *        combos    連段：[{ id, steps: [技能 kind、'hit' 普攻、'w:武器id' 換武器…], need(M, f) 什麼時候才算（可省略）}]。
 *                  第一招打中（或放出來就算成功的招）才會接下一招，沒中就停手。下一招在另一套技能組也可以，會自己先按 X
 *        strong    強勢時機：(v) => 0 ~ 1。看自己 = 該上了；看別人用這個角色 = 先避開（超過 0.5 會拉開等它過去）
 *        weak      弱點：(v) => 0 ~ 1。看自己 = 小心；看別人用這個角色 = 趁虛而入
 *                  v 是「那個人現在的樣子」（mind-link.js 的 viewMe、viewOf）：c 角色、bits 角色狀態、fl 旗標、act 動作、lx 狀態、hpf 生命幾成、
 *                  armless 武器不在手上、mounted 騎著馬、w 武器 id、cd(kind) 那一招還要幾秒（別人的是照看過的推算）
 *        vs        對每個角色的優劣和做法：{ 角色id: { edge −1 ~ 1 誰占便宜, note 怎麼打（給人看）, way 'close' 貼上去／'far' 保持距離／'raid' 打一輪就走,
 *                  band 站多遠, key 等他先交出來的招, idle 等的時候站多遠, cover 沿著看不到的路線靠近, … } }。
 *                  edge 照夢魘互打的勝率填（0 = 五五波、1 = 穩贏），way、band、cover 也是量過哪一種贏比較多才寫的；沒寫的對手由程式照雙方數值估
 *        以下要更細的時候才寫：
 *        dart      true = 近戰打完就退、好了再進（手短、出手快的角色；只在武器長度和他差不多的時候用）
 *        stance    有兩套技能組的角色想待在哪一套：(M, f, now) => 0、1，或 null（哪一套有划算的招就換哪一套）
 *        hold      這一刻普攻先不要出手：(M, f, now) => true（留給技能收、還沒走到背後…）
 *        prefer    挑目標時的加分：(M, f) => 分數（一般在 −1 ~ 1 之間）
 *        plan      每次想計畫的時候改計畫：(M, f, pl, now)。pl 的欄位見 mind-act.js 的 makePlan
 *        step      每次決定動作的時候都會先叫的特殊操作（上下馬…）：(M, f, now) => true 表示這一刻的動作已經決定好了
 *        use       個別技能的用法：{ kind: (M, k, f, s, now) => 同下面 USE 的說明 }，沒寫就照 USE、KINDS 自動判斷
 *   3. 量勝率：同角色單挑「夢魘對困難」，node tools/bots.js duel nightmare hard 角色id 400（用法寫在那個檔案開頭）。
 *      低於 80% 就回來調 band、combos、use、vs，不要去調傷害、冷卻或血量。比較兩種寫法要用同一組種子、至少 400 場。
 *   4. 別的角色的 vs 也補上這個新角色；大廳那一句「哪些角色有專屬打法」（public/js/solo.js 的 PLAYBOOK_NOTE）跟著改。
 *   test/v32-bots.js 會檢查已經有的資料寫得完整（每個正式角色都有 vs），並列出還沒有打法資料的正式角色。
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const { ACT, WEAPONS } = require('../shared/weapons.js');
const STATUS = require('../shared/status.js');

const HR = CFG.HIT_R, IN = CFG.IN, FL = CFG.FL;

/*
 * KINDS[kind](k) → 這一招長什麼樣子：
 *   shape   line 沿著準心直直出去（子彈、衝刺、光束）、spot 落在準心指的地方、self 以自己為中心一圈、cone 身前扇形、
 *           lock 指定一個人（放出來就躲不掉）、buff 強化自己、heal 回血、move 位移、set 佈置東西、util 其他
 *   dmg     大概會造成多少傷害（連持續傷害算進去）；cc 讓對方不能動幾秒；slow 減速比例
 *   min max 打得到的距離；r 命中的半徑（line = 離那條線多近算中、spot / self = 圈多大）；arc 扇形幾度
 *   delay   按下去之後幾秒才會打到（不含飛行）；speed 飛多快（沒有 = 瞬間）；lock 放的時候自己有幾秒不能做別的事
 *   rush    自己會跟著衝過去；wall 牆擋得住（預設擋得住）；wind 先蓄力、時間到自己放出去；safe 放的時候自己是無敵的
 *   splash  停下來的地方還會炸開多大；time 持續幾秒；group 至少要打到幾個人才值得放；sure 放出來就算成功（連段不用等有沒有打中）
 */
const KINDS = {
  // ---- 吸血鬼 ----
  bloodnight: (k) => ({ shape: 'self', dmg: k.dps * k.duration * 0.5, max: k.radius, r: k.radius, delay: 0.1, lock: 0, dps: k.dps, time: k.duration }),
  empower: (k) => ({ shape: 'buff', melee: true, time: k.duration, dmg: 0 }),
  transfuse: (k) => ({ shape: 'heal', heal: k.heal + k.healPer * 10 }),
  frenzy: (k) => ({ shape: 'buff', gun: true, time: k.duration, dmg: 0 }),
  diffuse: (k) => ({ shape: 'line', dmg: k.damage + k.bleedDps * 2 + k.mistDps, max: k.range, min: 0, r: k.hitRadius + HR, splash: k.radius, speed: k.speed, slow: k.mistSlow, lock: k.recover }),
  opening: (k) => ({ shape: 'lock', dmg: k.slashes * k.slashDamage + k.finishDamage + 25, max: k.range, cc: k.finishAt, lock: k.finishAt }),
  // ---- 溫迪戈 ----
  hurl: (k) => ({ shape: 'line', dmg: k.damage + k.blastDamage * 0.6, max: k.range, min: 0, r: k.hitRadius, splash: k.blastRadius, delay: k.charge, speed: k.speed, cc: k.blastStun, wind: true, lock: k.charge + k.recover }),
  gnaw: (k) => ({ shape: 'lock', dmg: 80, max: k.range + HR, cc: k.duration, lock: k.duration }),
  onslaught: (k) => ({ shape: 'buff', time: k.duration, dmg: 0 }),
  // ---- 杜拉罕 ----
  dash: (k) => ({ shape: 'line', dmg: k.damage, max: k.distance, r: k.hitRadius, speed: k.speed, cc: k.stun, rush: true, lock: k.distance / k.speed + (k.recover || 0) }),
  behead: (k) => ({ shape: 'cone', dmg: (k.hits - 1) * k.damage + k.finishDamage, max: k.range + HR, arc: k.arc, delay: k.first, lock: k.total + k.recover, time: k.total }),
  mount: (k) => ({ shape: 'buff', time: k.duration, dmg: k.ramDamage }),
  // ---- 巫妖 ----
  firewave: (k) => ({ shape: 'cone', dmg: k.damage + k.burnDps * 1.2, max: k.range, arc: k.arc, speed: k.speed, lock: k.recover }),
  whisper: (k) => ({ shape: 'self', dmg: k.damage + 14, max: k.radius, r: k.radius, delay: k.spread * 0.5, slow: k.slow }),
  gravearms: (k) => ({ shape: 'spot', dmg: k.damage * 3, max: k.range, r: k.radius, delay: k.delay + k.warn }),
  vortex: (k) => ({ shape: 'spot', dmg: k.dps * k.duration * 0.6, max: k.range, r: k.radius, delay: k.delay }),
  dread: (k) => ({ shape: 'self', dmg: k.damage + 24, max: k.radius, r: k.radius, delay: 0.05 }),
  tether: (k) => ({ shape: 'spot', dmg: k.damage, max: k.range, r: k.radius, delay: 0.05, group: 2 }),
  blink: (k) => ({ shape: 'move', max: k.range }),
  // ---- 魅魔 ----
  kiss: (k) => ({ shape: 'line', dmg: k.damage, max: k.range, r: k.hitRadius + HR, speed: k.speed, cc: k.charm, lock: k.recover }),
  abyss: (k) => ({ shape: 'spot', dmg: k.dps * 2.4, max: k.range, r: k.radius, delay: k.delay, cc: k.charm * 0.5, slow: k.slow }),
  haze: (k) => ({ shape: 'self', dmg: k.drain, max: k.radius, r: k.radius, delay: k.charge, cc: k.charm * 0.5, lock: k.charge, wind: true }),
  pride: (k) => ({ shape: 'lock', dmg: k.damage + 8, max: k.range }),
  wrath: (k) => ({ shape: 'spot', dmg: k.damage, max: k.range, r: k.radius, delay: k.leapTime, cc: k.stun, rush: true, lock: k.leapTime + k.recover }),
  envy: (k) => ({ shape: 'lock', dmg: k.damage + 20, max: k.range }),
  // ---- 魔彈射手 ----
  seeker: (k) => ({ shape: 'lock', dmg: k.damage, max: 230, delay: k.cast, lock: k.cast, wall: false }),
  downpour: (k) => ({ shape: 'spot', dmg: k.damage * 0.25, max: 230, r: k.radius, delay: k.delay, lock: k.recover, wall: false }),
  seventh: (k) => ({ shape: 'line', dmg: k.damage, max: 260, r: k.hitRadius, delay: k.cast, speed: k.speed, lock: k.cast + k.recover, wall: false }),
  // ---- 皮行者 ----
  mimic: () => ({ shape: 'util' }),
  shed: (k) => ({ shape: 'self', dmg: 0, max: k.radius, r: k.radius, delay: 0.05, cc: k.fear, heal: k.heal }),
  guise: () => ({ shape: 'util' }),
  // ---- 聖誕魔人 ----
  chimney: () => ({ shape: 'set' }),
  maw: (k) => ({ shape: 'set', dmg: k.damage, r: k.radius, cc: k.duration }),
  yulenight: (k) => ({ shape: 'self', dmg: 30, max: 200, r: 200, delay: 0.3, sure: true }),
  flue: () => ({ shape: 'util' }),
  // ---- 巫女 ----
  kagura: () => ({ shape: 'util' }),
  kekkai: (k) => ({ shape: 'spot', dmg: k.damage, max: k.range, r: k.radius, delay: k.fly }),
  harae: (k) => ({ shape: 'self', dmg: k.damage, max: k.radius, r: k.radius, delay: k.charge, lock: k.charge, wind: true }),
  homura: (k) => ({ shape: 'cone', dmg: k.damage + k.burnDps, max: k.range, arc: k.arc, delay: k.windup, lock: k.windup + k.recover }),
  muga: (k) => ({ shape: 'buff', melee: true, time: k.duration, dmg: 0 }),
  sanzen: (k) => ({ shape: 'self', dmg: k.slash1 + k.slash2 + k.slash3, max: k.radius, r: k.radius, delay: k.warn, cc: 3, lock: k.total, safe: !!k.invuln }),
  // ---- 福爾圖娜 ----
  guide: (k) => ({ shape: 'lock', dmg: 12, max: k.range }),                       // 本身不會痛；標記的 8 秒裡自己人的傷害 +20%
  utter: (k) => ({ shape: 'lock', dmg: 15, max: k.range }),                       // 封一招、混亂兩秒（放不出技能、受傷 ×1.3）
  amend: () => ({ shape: 'util' }),
  covenant: (k) => ({ shape: 'line', dmg: 0, max: k.range, r: 13, speed: 560 }),
  // ---- 魅影（V0.43）----
  unbind: (k) => ({ shape: 'buff', time: k.duration, dmg: 0 }),
  orbit: (k) => ({ shape: 'lock', dmg: k.hits * k.damage + k.bleed, max: k.range, lock: k.duration }),
  furioso: (k) => ({ shape: 'line', dmg: 8 * k.damage + k.finish, max: k.range, r: k.hitRadius, speed: k.speed, rush: true, lock: 0.25 }),      // 第一下打中，剩下的就跟著他打完
  // ---- 歌利亞（V0.45）----
  sortie: () => ({ shape: 'util' }),                                             // 把隊友擲出去：什麼時候用在 mind-heft.js
  champion: (k) => ({ shape: 'buff', melee: true, time: k.duration, dmg: 0 }),
  // ---- 樂團指揮（V0.47）：三個樂章、從頭再奏都是全場的效果，不是拿來打人的；什麼時候放在 server/mind-band.js ----
  // ---- 獵犬（V0.64）：三招都不是直接打人的；什麼時候放在 server/playbook-hound.js，後門的開關在 server/mind-hound.js ----
  smokeshot: () => ({ shape: 'util' }), ramp: () => ({ shape: 'util' }), designate: () => ({ shape: 'util' }),
  // ---- 如意（V0.68）：什麼時候放在 server/mind-ruyi.js ----
  pearl: () => ({ shape: 'util' }), rend: () => ({ shape: 'util' }),
  // ---- 傷害控制（V0.71）：什麼時候放在 server/mind-minilove.js ----
  rectify: (k) => ({ shape: 'lock', dmg: 0, max: k.range, cc: k.stun, lock: k.recover }),
  purge: (k) => ({ shape: 'lock', dmg: k.damage, max: k.range + HR, cc: k.duration, lock: k.duration, safe: true }),
  medkit: () => ({ shape: 'util' }),
  // ---- 禁軍（V0.67）：什麼時候放在 server/playbook-imperial.js、server/mind-imperial.js ----
  bastion: (k) => ({ shape: 'buff', time: k.duration, dmg: 0 }), rage: (k) => ({ shape: 'buff', time: k.duration, dmg: 0 }),
  onrush: (k) => ({ shape: 'util', dmg: k.damage + k.blastDamage, max: k.range, r: k.reach + HR, speed: k.range / k.rushTime, delay: k.charge, cc: k.stun }),      // 要先蓄力：看到路徑才當成威脅（mind-imperial.js 的 impLanes）
  javelin: (k) => ({ shape: 'util', dmg: (k.damage + k.farDamage) / 2, max: k.range, r: k.hitRadius + HR, speed: k.speed, delay: k.charge, cc: k.blastStun, wall: false }),      // V0.68.1：看到他舉起來才當成威脅（impLanes）
  lean: (k) => ({ shape: 'line', dmg: k.damage, max: k.range + k.reach - 4, r: k.reach, speed: k.speed, delay: k.windup, cc: 0.3, rush: true, lock: k.windup + k.range / k.speed + k.recover }),
  dragonroar: (k) => ({ shape: 'cone', dmg: k.damage, max: k.range, arc: k.arc, delay: k.windup, cc: k.lift, lock: k.windup + k.recover, safe: true }),
  // ---- 月面騎士（V0.66）：什麼時候放在 server/playbook-lunar.js、server/mind-lunar.js ----
  decon: (k) => ({ shape: 'cone', dmg: 0, max: k.range, arc: k.arc, delay: 0.02, lock: k.recover, sure: true }),      // 致盲、震懾，沒有傷害；對手那邊不當成貼身的威脅
  escalate: (k) => ({ shape: 'spot', dmg: k.damage * (k.hits.length - 1) + k.lastDamage, max: k.range, r: k.lock - 10, delay: k.leapTime, cc: k.total, rush: true, lock: k.leapTime + k.total + k.recover }),      // 跳到準心、鎖定落點旁邊的人打一套（每一下都有硬直）
  transfix: (k) => ({ shape: 'util', dmg: k.damage, max: k.range, r: k.width + HR, speed: k.speed, delay: k.draw, wall: false }),      // 要先舉槍：看到姿勢才當成威脅（mind-lunar.js 的 lunarBeams）
  // ---- 快樂玫瑰（V0.62）：什麼時候放在 server/playbook-rose.js ----
  thrust: (k) => ({ shape: 'line', dmg: k.damage + 6, max: k.range, r: k.width + HR, cc: k.root * 0.5, lock: k.recover }),
  giggle: (k) => ({ shape: 'self', dmg: k.damage + 4, max: k.radius, r: k.radius, delay: 0.02, slow: k.slow, lock: k.recover, wall: false }),
  pop: (k) => ({ shape: 'lock', dmg: 150, max: k.range, delay: k.charge, lock: k.charge, wind: true, wall: false }),      // 時間到直接死：當成很痛的一招
  climax: (k) => ({ shape: 'self', dmg: k.damage, max: k.radius, r: k.radius, delay: 0.02, cc: 0, lock: 0, wall: false }),
  condole: (k) => ({ shape: 'spot', dmg: k.damage, max: k.range, r: k.radius, delay: k.delay, lock: k.recover }),      // 女妖（V0.51）
  lament: (k) => ({ shape: 'cone', dmg: k.damage, max: k.range, arc: k.arc, slow: k.slow, lock: k.recover }),
  keening: (k) => ({ shape: 'self', dmg: k.damage + k.perDeath, max: k.radius, r: k.radius, delay: k.charge, lock: k.charge, wind: true, wall: false }),
  resound: (k) => ({ shape: 'self', dmg: 0, max: k.radius, r: k.radius, delay: 0.02, cc: k.stun, lock: 0, wall: false }),      // V0.53：女妖的第二組
  rewrite: () => ({ shape: 'util' }),
  stillsong: (k) => ({ shape: 'self', dmg: 36, max: k.radius, r: k.radius, delay: k.charge, lock: k.charge, wind: true, wall: false }),      // 最大生命的三成，每個人不一樣：抓一個大概
  adagio: () => ({ shape: 'util' }), moderato: () => ({ shape: 'util' }), presto: () => ({ shape: 'util' }), podium: () => ({ shape: 'util' }), dacapo: () => ({ shape: 'util' }),
  // ---- 測試用角色 ----
  collapse: (k) => ({ shape: 'spot', dmg: 100, max: k.range, r: k.radius, delay: k.delay || 0.45, hold: true, wall: false }),
  intimidate: (k) => ({ shape: 'self', dmg: 15, max: k.radius, r: k.radius, delay: 0.1 }),
  assault: (k) => ({ shape: 'lock', dmg: k.hits * k.damage + k.finishDamage, max: k.range, cc: 1, lock: 1 }),
  verdict: (k) => ({ shape: 'spot', dmg: k.damage || 60, max: k.range, r: k.radius, delay: 0.7 }),
  impale: (k) => ({ shape: 'lock', dmg: 80, max: k.range, cc: 1 }),
  crusade: (k) => ({ shape: 'line', dmg: 90, max: k.distance, r: 26, speed: k.speed || 260, delay: 0.4, rush: true }),
  judgment: (k) => ({ shape: 'spot', dmg: k.damage * k.nails, max: k.range, r: k.radius, delay: k.warn, wall: false }),
  torment: (k) => ({ shape: 'lock', dmg: k.damage * 2, max: k.range, cc: k.hold, lock: k.hold, wall: false }),
  erase: (k) => ({ shape: 'lock', dmg: 200, max: k.range, delay: k.time, wall: false }),
  sever: (k) => ({ shape: 'line', dmg: 140, max: k.distance, r: 30, speed: k.speed || 260, delay: 0.6, rush: true }),
  revelation: (k) => ({ shape: 'self', dmg: 30, max: k.radius, r: k.radius, delay: 0.4 }),
  vow: () => ({ shape: 'buff', time: 8, dmg: 0 }),
  proclaim: (k) => ({ shape: 'self', dmg: 80, max: k.radius, r: k.radius, delay: 0.5 }),
  feed: (k) => ({ shape: 'lock', dmg: k.damage, max: k.range, cc: 1.5, lock: 1.5 }),
  cocoon: (k) => ({ shape: 'line', dmg: 200, max: k.range, r: 12, speed: 900, cc: 4, lock: 4 }),
  torrent: (k) => ({ shape: 'line', dmg: 90, max: k.range, r: 20, delay: 3, wind: true, lock: 3 }),
  lash: (k) => ({ shape: 'self', dmg: 90, max: k.radius, r: k.radius, delay: 3, wind: true }),
  pikes: (k) => ({ shape: 'self', dmg: 60, max: k.range, r: k.range, delay: 3, wind: true }),
  rite: () => ({ shape: 'set', wind: true, delay: 3, lock: 3 }),                     // 祭壇、即死年都走得開：在 zonesNow 裡避開
  blight: (k) => ({ shape: 'spot', dmg: k.damage / k.tick * k.duration * 0.4, max: k.range, r: k.radius, delay: 0.2 }),
  doom: (k) => ({ shape: 'spot', dmg: 50, max: k.range, r: k.radius, delay: k.delay }),
  heal: (k) => ({ shape: 'heal', heal: k.heal || 40 }),
  buff: (k) => ({ shape: 'buff', time: k.duration || 5, dmg: 0 }),
  blast: (k) => ({ shape: 'self', dmg: k.damage || 40, max: k.radius, r: k.radius, delay: 0.1 })
};

// 沒寫在 KINDS 裡的 kind：照欄位猜
function guess(k) {
  const dmg = k.damage || (k.dps ? k.dps * (k.duration || 2) * 0.5 : 0);
  if (k.distance) return { shape: 'line', dmg, max: k.distance, r: k.hitRadius || 12, speed: k.speed || 400, rush: true };
  if (k.range && k.radius) return { shape: 'spot', dmg, max: k.range, r: k.radius, delay: k.delay || 0.4 };
  if (k.radius) return { shape: 'self', dmg, max: k.radius, r: k.radius, delay: k.delay || 0.1 };
  if (k.range) return { shape: k.speed ? 'line' : 'lock', dmg, max: k.range, r: k.hitRadius || HR, speed: k.speed || 0 };
  return { shape: k.heal ? 'heal' : 'util', dmg, heal: k.heal || 0 };
}
const shapes = new WeakMap(), grown = new WeakMap();
// 這一招的樣子（同一個技能物件只算一次）。hun = 無止境的飢餓現在的效果（V0.44）：毀滅之戟第 3 級起飛得更遠、炸得更大
function about(k, hun) {
  if (hun && k.kind === 'hurl' && hun.level > 0) {
    let L = grown.get(k); if (!L) grown.set(k, L = []);
    if (!L[hun.level]) { const v = CHARS.hurlStats(k, hun); L[hun.level] = Object.assign({}, about(k), { dmg: v.hit + (v.blastDamage + hun.damageAdd) * 0.6, max: v.range, splash: v.blastRadius, sd: v.blastDamage + hun.damageAdd, hit: v.hit, ruin: v.ruin }); }
    return L[hun.level];
  }
  let a = shapes.get(k); if (a) return a;
  a = Object.assign({ shape: 'util', dmg: 0, min: 0, max: 0, r: 0, delay: 0, speed: 0, cc: 0, slow: 0, lock: 0, arc: 0, wall: true, rush: false, safe: false, time: 0, splash: 0, wind: false, heal: 0, group: 0, dps: 0, melee: false, gun: false, hold: false, k }, (KINDS[k.kind] || guess)(k));
  shapes.set(k, a);
  return a;
}

/*
 * USE[kind](M, k, f, s, now) → 個別技能的用法（不照形狀判斷的那幾種）。回傳：
 *   undefined = 照形狀自動判斷；null = 現在不放；{ v 分數, a 準心角度, d 準心距離, tol 角度可以差多少 } = 放（分數最高的那一招先放）
 */
const USE = {
  bloodnight: (M, k, f) => (f.los && f.d < k.radius * 0.7 ? { v: 0.3 + 0.5 * (1 - M.hpf) + (f.hpe > 40 ? 0.3 : 0), tol: 9 } : null),
  empower: (M, k, f) => (M.arm.w.id === k.weapon && f.los && f.d < M.arm.R + 34 && f.hpe > 20 ? { v: 0.45, tol: 9 } : null),
  transfuse(M, k, f) {
    const h = M.look.hud, m = M.look.me, heal = (k.heal + k.healPer * Math.max(k.minCost, h.bl * k.costFrac)) / m.max, hurt = (m.bits >> 4) & 15;
    const v = Math.min(heal, 1 - M.hpf) + (hurt ? 0.25 : 0) - (h.bl > 78 && M.hpf > 0.5 ? 0.3 : 0) - 0.1; return v > 0 ? { v, tol: 9 } : null;
  },
  frenzy(M, k, f) {
    if (!M.arm.gun || !f.los || f.d > M.arm.R * 0.8) return null;
    const p = M.pLine(f, M.arm.speed, HR, 0) * Math.min(1, Math.atan2(HR, f.d) / Math.max(0.01, M.arm.spread)); return p > 0.35 && f.hpe > 25 ? { v: 0.25 + p * 0.4, tol: 0.4 } : null;
  },
  onslaught(M, k, f) {
    if (!f.los || f.d > 130) return null;
    if (M.unarmed) return { v: 0.5, tol: 9 };
    return f.arm.gun && f.d > 30 ? { v: 0.35, tol: 9 } : f.hpe < 40 && f.d < 60 ? { v: 0.3, tol: 9 } : null;
  },
  // 香霧跟著自己走六秒：他正要貼過來、或動不了的時候開，開了就黏著他（走位看 auraR）
  haze: (M, k, f, s) => (f.los && (f.still > 0.9 && f.d < s.r + 40 || (f.arm.gun ? f.d < 60 : f.d < 130 && f.d > 46 && f.chase)) ? { v: 0.32 + Math.min(0.3, f.still * 0.2), tol: 9 } : null),
  // 無我：貼得到人才開；期間不能放別的招，所以等別的招都用掉了再說
  muga: (M, k, f) => (f.los && f.d < M.arm.R + 20 && f.hpe > 25 && M.mineCd('homura') > 3 ? { v: 0.3, tol: 9 } : null),
  // 結界：把人關在圈裡，自己站在外面打（自己進出不受影響）。圓心放遠一點；貼在身邊的人就放在他後面一點，落下來之後自己走兩步就出去了
  kekkai(M, k, f, s, now) {
    if (!f.los || f.ring || f.cage || f.d > 215 || M.rings.length) return null;
    const near = f.d < 48; M.leadTo(f, near ? 0 : s.delay); const p = near ? 0.8 : M.pSpot(f, s.r, s.delay), d = near ? f.d + 45 : Math.min(s.max, Math.max(M.ld + 25, s.r + 16)); if (Math.abs(d - M.ld) > s.r - 14) return null;
    const v = (f.arm.gun ? 0.12 : 0.3) * p + (M.mineCd('harae') < 1.5 ? 0.12 : 0) - 0.08; return v > 0 ? { v, a: M.la, d, tol: 0.2 } : null;
  },
  // 神樂：身上的麻煩夠多才跳；供奉滿了也可以拿來回血。跳的時候不能打人
  kagura(M, k, f) { const h = M.look.hud, v = M.ailing() + (h.of >= 10 && M.hpf < 0.6 ? 0.35 : 0) - 0.3 - (f.d < 50 && f.los ? 0.1 : 0); return v > 0 ? { v, tol: 9 } : null; },
  // 陷阱放在腳邊：他正追過來才有用（一秒之後才會咬人，所以要有一點距離）
  maw: (M, k, f) => (f.chase && f.los && f.d > 44 && f.d < 135 && !f.arm.gun && M.look.myTraps.length < (k.max || 2) ? { v: 0.34, tol: 9 } : null),
  // 修正：連著的人（盟約的對方也算）大招剛放完、還要等很久，而且旁邊正在打
  amend(M) { const s = M.tiedWaiting(); return s >= 26 ? { v: 0.6 + Math.min(0.5, s / 160), tol: 9 } : null; },
  // 道破：他有大招好了就封掉（自己的預見看得到會封哪一格）；正在蓄力的、衝過來的人先打斷
  utter(M, k, f, s, now) {
    if (!f.los || !M.hittable(f) || f.d > s.max - 8 || (f.t.fl & FL.FEAR)) return null;
    const v = M.sealWorth(f, now) + (f.wind ? 0.3 : 0) + (f.chase && f.d < 130 ? 0.12 : 0) + (M.mates(now).length ? 0.08 : 0) - 0.12; return v > 0 ? { v, a: f.ang, d: f.d, tol: 0.2 } : null;
  },
  // 指引：有人一起打、或他快死了（拿得到獎勵）；自己一個人的話放著也是放著，只是排在道破後面
  guide(M, k, f, s, now) {
    if (!f.los || !M.hittable(f) || f.d > s.max - 8) return null;
    let n = 0; for (const o of M.mates(now)) if (Math.hypot(o.x - f.x, o.y - f.y) < 230) n++;
    const v = 0.06 + Math.min(2, n) * 0.16 + (f.hpe < 60 ? 0.2 : 0); return { v, a: f.ang, d: f.d, tol: 0.2 };
  },
  // 盟約：一次來了兩個人就先拉一個過來；只剩一個人的時候留到撐不住才用（結盟的時候對方會回血）。合作模式只剩自己：有危險就繞在自己身上
  covenant(M, k, f, s) {
    const h = M.look.hud; if (h.fn && h.fn[4] === 2) return f.d < 260 ? { v: 0.6, tol: 9 } : null;
    if (!f.los || !f.clear || f.ring || M.shunned(f.id) || f.d > s.max * 0.8) return null;
    let n = 0; for (const g of M.near) if (g.los && g.d < 230) n++; const p = M.pLine(f, s.speed, s.r, 0); if (p < 0.4 || (n < 2 && M.hpf > 0.45)) return null;
    M.leadTo(f, f.d / s.speed); return { v: 0.55 * p + (n > 1 ? 0.2 : 0), a: M.la, d: M.ld, tol: Math.max(0.05, Math.atan2(8, f.d)) };
  },
  // 斬斷思維：貼得到人才開；Furioso 好了、又衝得到就先放那一招
  unbind: (M, k, f) => (f.los && f.d < M.arm.R + 58 && f.hpe > 25 && !(M.has('furioso') && f.d < 90) ? { v: 0.36 + (M.hpf < 0.4 ? 0.1 : 0), tol: 9 } : null),
  // 環繞：一定打得中，期間只吃一半的傷害。他有很痛的招正要放、或我需要進場的時候更值得
  orbit(M, k, f, s, now) {
    if (!f.los || !M.hittable(f) || f.ring || f.d > s.max - 8 || M.heftDodge(f, now, s.lock) || f.arm.w.heft && CHARS.lureOf(f.t.lx).champ) return null; const last = M.plan.id === 'last', wind = f.wind && f.wind.at - now < 1.1 ? 0.2 : 0;
    const v = M.worth(f, s.dmg, 0.92, 0, 0.3) + wind + (f.d > M.arm.R + 20 ? 0.12 : 0) - M.price(k) * 0.8 - (last ? 0 : M.risk(s, f, 0.9) * 0.4); return v > 0 ? { v, a: f.ang, d: f.d, tol: 0.35 } : null;
  },
  // 勇士歌利亞：一條命大概只有一次。等到有人被控住（或隊友回報按住了）、團戰打起來才開；沒有隊友的時候，他已經貼到身邊、跑不掉了再開
  champion(M, k, f, s, now) {
    if (!f.los || !f.clear || f.ring || !M.hittable(f)) return null; const last = M.plan.id === 'last', late = M.atkAt - now > 0.8 ? 0.1 : 0, reach = M.arm.R + 20; let foes = 0; for (const g of M.near) if (g.los && g.d < 200) foes++;
    const mates = M.tm.on ? M.knownMates(now).filter((o) => o.seen && Math.hypot(o.x - f.x, o.y - f.y) < 220).length : 0, pin = M.tm.pin && M.tm.pin.who === f.id && now < M.tm.pin.until;
    if ((M.heldNow(f) || pin) && f.d < M.arm.R + 80 * (Math.max(f.still, 0.3) + 0.5) && f.hpe > 40) return { v: 0.7 + late, tol: 9 };
    if (mates && foes >= 2 && f.d < reach + 60) return { v: 0.5 + late, tol: 9 };
    if (last && f.d < reach) return { v: 0.8, tol: 9 };
    if (!mates && f.arm.w.heft && f.d < reach + 6) return { v: 0.75, tol: 9 };      // V0.49.1：對手也是大劍——變身沒有後搖，先開的人佔便宜
    return !mates && f.d < reach && (f.chase || f.d < M.arm.R - 14) && f.hpe > 60 ? { v: 0.4 + late, tol: 9 } : null;
  },
  sortie: () => null,
  chimney: () => null, mimic: () => null, guise: () => null, flue: () => null
};

// 沒有打法資料的角色：照武器和技能的數字自己找距離和時機
const BASIC = {
  style: '照武器和技能的數字自己找距離：打得到對方、對方不好打到自己的地方',
  // 開著限時的強化、舉著放不下來的盾、正在放持續的大招
  strong: (v) => ((v.fl & (FL.ONSLAUGHT | FL.EMPOWER | FL.FRENZY)) || v.act === ACT.MUGA || v.act === ACT.CHAR_CAST ? 1 : 0),
  weak: () => 0, use: {}, vs: {}
};
const BOOK = {};
const book = (c) => (c && BOOK[c.id]) || BASIC;
const strong = (v) => (book(v.c).strong || BASIC.strong)(v), weak = (v) => (book(v.c).weak || BASIC.weak)(v);
const level = (v) => CHARS.hungerOfBits(v.c, v.bits);

// ------------------------------------------------------------------ 吸血鬼
BOOK.vampire = {
  style: '先遠遠地疊血宴，到「杯中滿溢」才主動開戰，開幕留給殘血',
  // 還沒滿溢：拿夜宴在他搆不到、又打得準的地方慢慢磨；滿溢之後拿硬血長矛，站在他剛好搆不到的地方
  band(M, f) {
    const reach = f.arm.gun ? 0 : f.arm.R;
    if (!M.full()) return f.arm.gun ? [90, 150] : [Math.max(84, reach + 38), 150];
    return M.arm.w.id === 'lance' ? [Math.max(24, Math.min(M.arm.R - 14, reach + 2)), M.arm.R - 3] : null;
  },
  combos: [
    { id: '血霧掃射', steps: ['diffuse', 'frenzy'] },                                                   // 被血霧拖慢的人閃不掉狂暴的血流
    { id: '猩紅連爪', steps: ['empower', 'hit', 'hit', 'hit'] },
    { id: '開幕收尾', steps: ['opening', 'hit'] }
  ],
  strong: (v) => (v.act === ACT.CHAR_CAST || ((v.fl & FL.EMPOWER) && v.w === 'claws') ? 1 : (v.fl & FL.FRENZY) ? 0.6 : CHARS.ultUnlocked(v.c, v.bits) ? 0.35 : 0),
  weak: (v) => { const thirst = (v.bits >> 4) & 15; return thirst & 6 ? 0.9 : thirst ? 0.5 : CHARS.ultUnlocked(v.c, v.bits) ? 0 : 0.2; },      // 血渴、飢餓：移速和生命上限都被扣，還會一直掉血
  // 還在疊血宴的時候挑好打、又搆不到我的人；滿溢之後挑殘血的（開幕打得死）
  prefer: (M, f) => (M.full() ? (f.hpe < 75 ? 0.5 : 0) : (f.arm.gun ? -0.15 : 0.15)),
  plan(M, f, pl) {
    const full = M.full(), kill = f.hpe < 32, h = M.look.hud;
    if (pl.id === 'retreat' || pl.id === 'kite') return;
    if (!full && !kill) {                                                    // 還沒滿：不靠近換血；他動不了的時候才上去抓
      pl.id = 'farm'; pl.wB = 0.3;
      if (f.still > 0.5 || (M.arm.w.id === 'claws' && f.d < 40 && M.adv > 1.6)) { pl.band = null; pl.id = 'press'; }
    }
    // 快要掉階了（很久沒造成傷害）：貼近一點，先打到人再說
    if (h.bl > 12 && M.look.now - (M.lastGive || 0) > 7 && f.los) { pl.band = [60, 110]; pl.wB = 0.35; }
  },
  use: {
    // 開幕：一次很痛、整段時間別人也打得到我。打得死、或把他打到快死才放
    opening: (M, k, f, s) => (M.hittable(f) && f.los && f.d < s.max - 8 && (f.hpe <= s.dmg * 0.95 || (f.hp / f.t.max < 0.5 && M.adv < 1.2)) ? { v: f.hpe <= s.dmg * 0.95 ? 1.2 : 0.35, tol: 0.4 } : null),
    // 永恆血夜要花 80 層：還沒滿溢之前捨不得，除非快死了、或身邊圍了一群人
    bloodnight(M, k, f) {
      const n = M.near.filter((g) => g.los && g.d < k.radius * 0.9).length; if (!n || f.d > k.radius * 0.75) return null;
      if (!M.full() && n < 2 && M.hpf > 0.45) return null;
      return { v: 0.3 + 0.35 * (n - 1) + 0.5 * (1 - M.hpf), tol: 9 };
    },
    // 對方也開著飢餓狂暴的話，等他的先結束（結束後他會馬上血渴）
    frenzy(M, k, f, s, now) { return (f.t.fl & FL.FRENZY) && f.d < 200 ? null : USE.frenzy(M, k, f, s, now); }
  },
  vs: {
    banshee: { edge: -0.85, note: '咒言飛得慢、橫著走就閃得掉：血流一樣搆得到她；她開始哭就往外飛' },
    vampire: { edge: 0, note: '一樣的東西：先疊到滿溢的人贏。他開飢餓狂暴就拉開，等他血渴' },
    wendigo: { edge: 0.2, note: '他走得慢、只有近戰：在戟搆不到的地方用血流磨，不要站在他正前方（盾、飛戟）' },
    dullahan: { edge: -0.25, note: '他一定要衝過來才打得到我：保持橫著走，衝空的那一刻是還手的時間' },
    lich: { edge: -0.75, way: 'far', band: [150, 200], cover: 1, note: '他打得比我遠、範圍又大：沿著牆走，站到血流剛好搆得到的邊緣，不要讓咒印疊滿' },
    succubus: { edge: 0, way: 'far', band: [150, 200], note: '香霧和深淵都要靠近才有用：站遠一點磨，飛吻看得到、橫著走就閃得掉' },
    marksman: { edge: 0.95, note: '他瞄準的時候身體不能動：找到人就贏了' },
    skinwalker: { edge: 0.95, note: '搆不到我：看到走路沒有聲音的人先打再說' },
    yulefiend: { edge: -0.25, note: '不要追進他的煙囪和禮物盒中間，讓他自己走出來' },
    miko: { edge: -0.25, note: '結界擋得住血流：被隔開就等它消失；三千大世界展開的時候馬上往外飛' },
    fortuna: { edge: 0.4, note: '她的線每下 12 左右、一秒多才一條：直接壓上去。開幕、狂暴等她用掉道破再放；被結盟就等三秒、站到她旁邊再剪斷' },
    conductor: { edge: 0.95, note: '他自己幾乎沒有傷害：沒登台就直接收掉；站在台上要先拆 500 生命的台子，血流剛好拿來疊血宴' },
    phantom: { edge: -0.95, note: '他只有槍打得到 220 px：在遠處用血流磨掉面具，碎了先退開四秒；疊到開幕再收' },
    goliath: { edge: 0.35, way: 'far', band: [105, 170], note: '他追不上我：血流在劍搆不到的地方一直磨；開大劍的五秒半退到畫面邊緣，開幕留到最後' }
  }
};

// ------------------------------------------------------------------ 溫迪戈
BOOK.wendigo = {
  style: '先挑弱的吃，第 2 級以前避開硬仗，用盾貼近再擲戟，擲完接超速進擊',
  // 超速進擊只有 6 秒：貼上去一直撞；戟好了、他又自己過來：站著等他進到好擲的距離；其他時候站在戟搆得到的地方
  band: (M, f) => (M.arm.bash ? [6, M.arm.R - 3] : M.mineCd('hurl') < 0.3 && f.d > 70 && f.d < 260 && !f.arm.gun && f.chase ? [40, 110] : null),
  combos: [
    { id: '擲戟連撞', steps: ['hurl', 'onslaught', 'hit', 'hit'] },                                      // 戟把人釘暈一秒：開超速進擊衝上去撞，等戟飛回來
    { id: '超速進擊', steps: ['onslaught', 'hit', 'hit'] }
  ],
  strong: (v) => ((v.fl & FL.ONSLAUGHT) ? 1 : level(v) >= 2 ? 0.3 : 0),
  weak: (v) => (v.armless && !(v.fl & FL.ONSLAUGHT) ? 1 : level(v) < 2 ? 0.15 : 0),                       // 戟擲出去的三秒多，手上只有盾
  // 吃到第 2 級以前：挑血少的、脆的、落單的；硬的（別的溫迪戈、血還很多的）先放著
  prefer(M, f) {
    const lv = CHARS.hungerOfBits(M.look.me.c, M.look.me.bits); if (lv >= 2) return 0;
    let n = 0; for (const g of M.foes.values()) if (g !== f && g.on && Math.hypot(g.x - f.x, g.y - f.y) < 120) n++;
    return (1 - f.hpe / 130) * 0.9 - n * 0.2 - (f.t.c.id === 'wendigo' ? 0.3 + 0.25 * CHARS.hungerOfBits(f.t.c, f.t.bits) : 0);
  },
  plan(M, f, pl, now) {
    const lv = CHARS.hungerOfBits(M.look.me.c, M.look.me.bits), hurl = M.mineCd('hurl'), rush = M.mineCd('onslaught'), kill = f.hpe < 32;
    // 對方拿槍、或正朝我揮：走過去的路上把盾舉著（放技能、揮戟的時候會自己放下來）
    if (f.los && !kill && f.d > M.arm.R + 6 && f.arm.gun && f.d < f.arm.R + 20) M.brace = now + 0.35;
    // 戟擲出去了、超速進擊也還沒好：手上只有盾，退開等戟飛回來
    if (M.unarmed && !M.arm.bash && rush > 0.4 && !kill) { M.brace = now + 0.35; pl.id = 'kite'; pl.band = [f.arm.gun ? 170 : f.arm.R + 50, 300]; pl.wB = 0.35; pl.wG = 0.2; pl.sprint = 1; return; }
    if (lv < 2 && !kill) {
      let n = 0; for (const g of M.near) if (g !== f && g.los && g.d < 190) n++;
      if (n >= 1 && M.hpf < 0.6 || n >= 2) { pl.id = 'poke'; pl.band = [120, 210]; pl.wB = 0.3; }      // 圍過來的人太多：先拉開，遠遠擲戟
    }
    if (M.arm.bash) { pl.wB = 0.4; pl.sprint = 1; } else if (hurl < 0.3 && f.chase && !f.arm.gun && f.d > 70 && f.d < 260) pl.wB = 0.2;
  },
  // V0.61：第 4 級的毀滅之戟打的是一整條線和一大圈，照能打到幾個人估；其他級照一般的算（server/mind-ruin.js）
  use: { hurl: (M, k, f, s, now) => (s.ruin ? M.ruinUse(k, f, s, now) : undefined) },
  vs: {
    banshee: { edge: -0.8, note: '舉盾擋得住咒言，蝴蝶就停不上來；她的技能擋不住，看到黑蝶聚過來先走開' },
    vampire: { edge: -0.2, way: 'far', note: '他會在遠處磨：不要追著跑，站在戟搆得到、爪子搆不到的地方，用飛戟等他靠近' },
    wendigo: { edge: 0, key: ['hurl'], idle: [90, 170], note: '誰的飛戟先中誰贏：站在橫著走就閃得掉的距離等他先擲，他擲出去之後手上沒有戟，那時候上' },
    dullahan: { edge: 0.2, way: 'close', note: '他的衝撞撞不動第 2 級以上的我；第 2 級以前，他衝完那一下停在我旁邊的時候打' },
    lich: { edge: -0.75, way: 'far', note: '走得慢、又沒有遠程可以還手，被放風箏放到死：不要單獨跟他打，等他沒有瞬移、或被別人纏住的時候再上' },
    succubus: { edge: 0.25, way: 'far', note: '我的戟比她的尾巴長：站在她剛好搆不到的地方打；香霧開了就退' },
    marksman: { edge: 0.85, note: '一戟就死，趕在契約解除之前找到他' },
    skinwalker: { edge: 0.6, note: '好吃，先吃他' },
    yulefiend: { edge: 0.45, way: 'far', note: '戟比樺樹枝長：站在盒子外面打，不要踩進去' },
    miko: { edge: -0.05, way: 'far', note: '第 2 級以前會被結界關住；飛戟可以一下打碎結界' },
    fortuna: { edge: 0, way: 'close', note: '她跑得比我快、線又長，追不上就會被慢慢磨：舉著盾往牆角逼，用飛戟和超速進擊貼上去' },
    conductor: { edge: 0.9, note: '飛戟、長戟拆台最快；他一登台就不會動，超速進擊過去站在旁邊砸' },
    phantom: { edge: -0.15, note: '他的長槍、鞭子搆得到我，其他的搆不到：站在戟的距離打，飛戟等他環繞結束、落地的那一刻' },
    goliath: { edge: -0.35, note: '盾擋得住那一刀，但會被推 140 px：不要背對牆擋；他揮完會站一秒，那時候進去戳、丟飛戟、超速進擊' }
  }
};

// ------------------------------------------------------------------ 杜拉罕
BOOK.dullahan = {
  style: '騎馬破防 → 狂野狩獵 → 斬首 → 上馬離開',
  // 狂野狩獵好了：站在衝得中的距離；用掉了照數字算（貼身用大劍）
  band: (M) => (M.mineCd('dash') < 0.3 ? [56, 125] : null),
  combos: [
    { id: '狩獵斬首', steps: ['dash', 'behead', 'hit'] },
    { id: '破防狩獵', steps: ['mount', 'dash', 'behead', 'hit'] }
  ],
  strong: (v) => (v.cd('dash') < 0.3 && v.cd('behead') < 0.3 ? 0.45 : v.mounted && v.cd('dash') < 0.3 ? 0.45 : 0),
  weak: (v) => (v.cd('dash') > 1 && v.cd('behead') > 1 && !v.mounted ? 0.7 : 0),                          // 兩招都放掉了：接下來幾秒只剩一把劍
  // 挑脆的、落單的；撞不動的溫迪戈先放著
  prefer: (M, f) => (1 - f.hpe / 130) * 0.5 - (CHARS.anchored(f.t.c, CHARS.hungerOfBits(f.t.c, f.t.bits)) && f.hpe > 45 ? 0.9 : 0),
  vs: {
    banshee: { edge: -0.65, note: '她只有 90 生命、又逃不快：吟唱的那一秒衝過去就打斷了' },
    vampire: { edge: 0.25, way: 'far', note: '貼著打會被爪子吸回來：只在衝得中的時候進去，打完一輪就走' },
    wendigo: { edge: -0.2, note: '他還沒到第 2 級：蓄力擲戟的那一秒衝他；到了第 2 級撞不動，不正面打，繞著他等別人來' },
    dullahan: { edge: 0, foot: true, note: '誰先衝空誰輸：站在橫著走就閃得掉的距離等他先衝；馬留著打完一輪之後離開用' },
    lich: { edge: -0.2, cover: 1, note: '沿著牆靠近，騎馬兩三步就到他身邊；瞬移用掉之後他就跑不掉了' },
    succubus: { edge: -0.7, way: 'far', note: '她的尾巴比劍長、又有魅惑：不要跟她互砍，抓她放完飛吻的空檔衝一輪就走' },
    marksman: { edge: 0.95, note: '他瞄準的時候站著不動，衝過去就結束了' },
    skinwalker: { edge: 0.95, note: '搆不到我' },
    yulefiend: { edge: -0.65, foot: true, note: '他的盒子會吃掉衝撞：先看清楚地上有沒有盒子，等他追出來再衝；馬留著離開用' },
    miko: { edge: -0.6, note: '結界會把我關住：看到符咒落下來先騎出去；她跳神樂的時候可以上' },
    fortuna: { edge: 0.9, note: '她逃不掉：衝一輪就結束。有隊友被她連著的話先衝她，線就全斷了' },
    conductor: { edge: 0.95, note: '台子推不動，衝撞只算傷害：下馬在旁邊連斬；沒登台的話一輪衝撞就倒' },
    phantom: { edge: -0.9, note: '他血不多、一直滑：等他滑完那 0.4 秒再衝；斬首的扇形他滑得出去，留到他被撞暈' },
    goliath: { edge: -0.75, note: '撞不動他，衝過去只會停在劍下：在劍外面騙他揮空，他揮完站著的那一秒進去砍兩下就走' }
  },
  /*
   * 一輪的節奏：
   *   狂野狩獵、斬首都好了、馬也好了 → 先上馬（衝刺每秒 248 px），舉盾的人先撞一下破防，抓一個他跑不掉的時機衝
   *   衝中了 → 還騎在馬上，馬上折回去接斬首（斬首會自己下馬），再補一劍
   *   衝空了、招都用掉了 → 騎著馬（或走路，他本來就跑得快）離開，等冷卻
   *   他也有會把人打暈的招還沒放 → 站在橫著走就閃得掉的距離等他先出手；等太久就自己上
   */
  plan(M, f, pl, now) {
    const q = M.mineCd('dash'), e = M.mineCd('behead'), left = M.look.hud.mt ? M.look.hud.mt[0] : 0, stun = M.stunner(f), kill = f.hpe < 32, horse = M.has('mount');
    const danger = stun < 0.6 && f.still < 0.3 && M.itch < 0.6, mine = q < 0.3, anchored = CHARS.anchored(f.t.c, CHARS.hungerOfBits(f.t.c, f.t.bits));
    if (pl.id === 'deny' || pl.id === 'last') return;
    // 第 2 級以上的溫迪戈（撞不動）：不正面打，繞在他搆不到的地方，等他血少了、或別人纏住他
    if (anchored && !kill && f.still < 0.3 && M.itch < 0.6) { pl.id = 'kite'; pl.band = [f.arm.R + 52, 260]; pl.wB = 0.4; pl.wG = M.mounted ? 0 : 0.5; pl.sprint = 1; if (f.d < f.arm.R + 44) M.flee(f, now, 0.5); return; }
    if (M.mounted) {
      pl.sprint = 1; pl.wG = 0;
      if (f.still > 0.2 && e < 0.25) { pl.id = 'finish'; pl.band = [4, 26]; pl.wB = 0.9; return; }                      // 他倒了：折回去接斬首
      if (q < 0.25) { const shield = f.arm.shield && f.t.brokenTo < now && !anchored; pl.id = 'ride'; pl.band = shield ? [0, 8] : [46, 112]; pl.wB = 0.5; return; }
      if (e < 0.1 && f.hpe < 70 && left > 0.4 && !anchored) { pl.id = 'finish'; pl.band = [4, 26]; pl.wB = 0.6; return; }
      pl.id = 'kite'; pl.band = [170, 320]; pl.wB = 0.3; M.flee(f, now, 0.5); return;
    }
    if (f.still > 0.3 || (kill && !danger)) return;
    // 要開一輪了：上馬（撞不動的對手不騎，騎了也撞不倒）
    if (horse && mine && !M.vs.foot && e < 1 && !anchored && f.d < 280 && f.d > 40 && f.los && !M.busy) { M.wantRide = now + 0.3; pl.band = [90, 170]; pl.wB = 0.3; return; }
    if (danger && !mine) {
      if (horse && f.d < 230 && !M.busy && e > 1) M.wantRide = now + 0.3;
      pl.id = 'bait'; pl.band = [110, 190]; pl.wB = 0.55; pl.sprint = 1; if (f.d < 90) M.flee(f, now, 0.35);
    } else if (danger) { pl.id = 'bait'; pl.band = [100, 175]; pl.wB = 0.45; pl.sprint = 1; }
    else if (mine) { pl.band = [56, 125]; pl.wB = 0.25; }
    else if (Math.min(q, e) > 0.5 && horse && f.hpe > 34 && M.adv < 1.1) M.wantRide = now + 0.3;                         // 招都用掉了又占不到便宜：上馬離開
  },
  step(M, f, now) {
    if (!M.mounted) { if (M.wantRide > now && !M.busy && M.has('mount')) M.press(IN.SWAP); return false; }
    if (!f || !f.on) return false;
    const q = M.mineCd('dash'), e = M.mineCd('behead');
    if (q > 0.3 && e > 0.2 && f.d < 62 && f.still > 0.3) M.press(IN.SWAP);                       // 他動不了，斬首還沒好：下馬用劍砍（斬首會自己下馬）
    else if (q > 1 && e < 0.1 && f.d < 70 && M.stunner(f) > 2 && f.chase) M.press(IN.SWAP);      // 他沒有衝撞了、自己追過來：下馬等他
    return false;
  },
  use: {
    mount: () => null,
    // 斬首會把自己定在原地 0.8 秒：留給他動不了、或他這一下剛揮完的時候。不然換不到便宜，兩下普攻比較划算
    behead(M, k, f, s, now) {
      return f.still < 0.12 && f.hpe > 34 && !(f.d < 30 && f.ready > 0.34 && M.stunner(f) > 0.5) ? null : undefined;
    },
    // 狂野狩獵一輪只有一次，打中就接得上斬首。中的機會是實際量出來的：他動不了、揮到一半最高，直直衝過來次之，橫著走最難中
    dash(M, k, f, s, now) {
      if (!M.hittable(f) || !f.los || !f.clear || (f.hpe > s.dmg && CHARS.anchored(f.t.c, CHARS.hungerOfBits(f.t.c, f.t.bits)))) return null;      // 撞不動的人只會把自己停在他面前
      let p, d = f.d;
      if (f.rush) {                                                          // 他先衝過來了：不要跟他對撞，等他衝空、停下來的那一刻再衝
        d = f.rush.d; if (d > s.max - 6 || d / s.speed < f.rush.t - 0.02) return null; p = 0.9;
      } else {
        const far = s.max + (f.chase ? f.v : f.away ? -f.v : 0) * (s.max / s.speed) * 0.8 - 6; if (f.d > far) return null;
        const t = f.d / s.speed, sit = f.still > t * 0.7, lat = Math.abs(f.vx * Math.sin(f.ang) - f.vy * Math.cos(f.ang)), n = f.d < 60 ? 0 : f.d < 112 ? 1 : 2;
        p = sit ? 0.94 : f.wind && f.wind.at - now > t ? 0.86 : M.cantCast(f, now) > t * 0.6 ? 0.82 : f.chase ? [0.94, 0.6, 0.42][n] : lat > 40 ? [0.62, 0.24, 0.17][n] : [0.82, 0.44, 0.24][n];
        if (!sit && M.itch < 0.6 && !M.mounted && M.stunner(f) < 0.35 && M.cantCast(f, now) < t) return null;      // 他的衝撞也好了：不跟他賭誰先撞到誰，等他衝空、或等他揮到一半
      }
      M.memo.p = p; M.leadTo(f, d / s.speed);
      const v = M.worth(f, s.dmg, p, M.followUp(k, s, f), 0) + M.stops(f, now + d / s.speed) * p - M.price(k) - (1 - p) * 0.25;
      return v > 0 ? { v, a: M.la, d: M.ld, tol: Math.max(0.06, Math.atan2(s.r * 0.6, d)) } : null;
    }
  }
};

// ------------------------------------------------------------------ 福爾圖娜
BOOK.fortuna = {
  style: '有隊友：跟在隊友後面，金線留給殘血的，修正留到隊友大招剛放完；沒有隊友：拉開距離用絲線磨，道破封他的大招，撐不住就結盟',
  // 絲線 260 px，比誰都遠：近戰的對手一律不讓他靠近；對方也是遠程就站在自己打得到、他打不太準的地方
  // 兩個人都拿絲線：靠近一點線才來得及飛到，誰閃得好誰贏
  band: (M, f) => (f.arm.w.thread ? [95, 150] : f.arm.gun ? [Math.min(200, Math.max(150, f.arm.R - 10)), 246] : [Math.max(130, f.arm.R + 80), 240]),
  combos: [
    { id: '封招標記', steps: ['utter', 'guide'] },                              // 混亂的人受傷 ×1.3，標記再 ×1.2
    { id: '標記收頭', steps: ['guide', 'hit', 'hit'] }
  ],
  // 自己沒有強勢期；看別人用她：剛放完修正，隊友的大招全都回來了——那幾秒先不要衝
  strong: () => 0,
  weak: (v) => (v.cd('utter') > 2 ? 0.7 : 0.35),                                // 道破用掉了：接下來二十秒封不了招
  prefer: (M, f) => (1 - f.hpe / 130) * 0.4 + (M.helped(f) ? 0.5 : 0),          // 打隊友正在打的那一個
  plan(M, f, pl, now) {
    if (pl.id === 'last') return;
    if (M.heist() && f.d > 60) { pl.wR *= 1.2; return; }                         // 偷禮物：分數是禮物給的，照樣去撿、去送，線是順路連的（要去哪裡由 mind-mode.js 決定）
    if (M.behind(f, pl, now)) { pl.wG *= 0.8; pl.wR *= 1.2; if (!f.arm.gun && f.d < f.arm.R + 60) { pl.id = 'kite'; M.flee(f, now, 0.5); pl.sprint = 1; } return; }
    if (!f.arm.gun && f.d < f.arm.R + 70 && f.still < 0.3) { pl.id = 'kite'; pl.sprint = 1; pl.wR *= 1.2; M.flee(f, now, 0.45); }
  },
  step: (M, f, now) => M.weave(now),
  // edge 照夢魘互打的勝率填（單挑；她本來就不是拿來單挑的）
  vs: {
    banshee: { edge: -0.7, note: '道破留給她的輓歌：吟唱的時候封下去就斷了；離剛死過人的地方遠一點' },
    vampire: { edge: -0.4, note: '血流只有 210 px：站在 220 ~ 245 磨，道破留給他的飢餓狂暴；開幕好了就不要讓他靠近' },
    wendigo: { edge: 0, note: '他追不上我：一直退、線一直打，盾舉著就繞到旁邊；飛戟橫著走閃掉' },
    lich: { edge: -0.35, note: '打得比我遠：靠牆走，道破先封他的瞬移或安息之臂；被圍上就結盟' },
    dullahan: { edge: -0.9, note: '跑不贏他：道破一定留給狂野狩獵；衝過來就結盟，趁那幾秒走遠' },
    succubus: { edge: -0.95, note: '每一招都會魅惑：橫著走閃飛吻，香霧開了就跑，道破封她最大的那一招' },
    marksman: { edge: 0.55, note: '他瞄準的時候站著不動：線一直打，契約解除之前就磨死他' },
    skinwalker: { edge: -0.05, note: '看不出身分的人不要結盟；趴下來衝就橫著閃' },
    yulefiend: { edge: -0.65, note: '靠近他絲線會被驚惶扣掉一大半：離他 100 px 以上，不要踩盒子' },
    miko: { edge: -0.9, note: '結界擋得住絲線：被關住就等它消失；三千大世界一定要先封掉' },
    fortuna: { edge: 0, note: '一樣的東西：靠近到線飛得到、又閃得掉的距離對射；結盟只會讓對方回血，不要先用' },
    conductor: { edge: 0.6, note: '站在台上的人道破封不到、也結不了盟：絲線一直打台子，封他要在他登台之前' },
    phantom: { edge: -0.95, note: '道破留給 Furioso 或環繞；他貼上來只要一秒，面具碎了就先結盟' },
    goliath: { edge: 0, way: 'far', band: [150, 230], note: '他永遠追不到我：一直退、線一直打；道破先封他的勇士歌利亞' }
  }
};

require('./playbook-more.js')(BOOK, { about, USE });      // 另外八個角色
require('./playbook-rose.js')(BOOK, { about, USE });      // V0.62：快樂玫瑰（也把「遇到她怎麼打」補進每個角色的 vs）
require('./playbook-wyrm.js')(BOOK, { about, USE });      // V0.63：林德蠕龍（一樣把「遇到牠怎麼打」補進每個角色的 vs）
require('./playbook-hound.js')(BOOK, { about, USE });      // V0.64：獵犬（也把「遇到它怎麼打」補進每個角色的 vs）
require('./playbook-lunar.js')(BOOK, { about, USE });      // V0.66：月面騎士（也把「遇到他怎麼打」補進每個角色的 vs）
require('./playbook-imperial.js')(BOOK, { about, USE });      // V0.67：禁軍（也把「遇到他怎麼打」補進每個角色的 vs）
require('./playbook-ruyi.js')(BOOK);      // V0.68：如意（也把「遇到他怎麼打」補進每個角色的 vs）
require('./playbook-minilove.js')(BOOK);      // V0.71：傷害控制（同上）

// V0.47.1：他手上的武器是不是法術（重甲擋不擋得住）
const magicArm = (t) => { const w = WEAPONS[t.w]; return !!w && STATUS.MAGIC.weapon[w.id] === 1; };

module.exports = { magicArm, KINDS, USE, BOOK, BASIC, about, guess, strong, weak, of: book };      // 每個角色在隊伍裡的定位在 shared/roles.js
