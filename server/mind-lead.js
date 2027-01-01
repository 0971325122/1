'use strict';
/*
 * PIXEL ARENA - 夢魘的大腦：指揮邏輯（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 給「指揮型角色」用的：角色資料寫 command: true 的夢魘，沒有真人隊長的時候替整隊想、對隊友下指令。
 * 現在還沒有這種角色；量測和測試的時候用外殼的 lead(true) 讓任何一個夢魘暫代（tools/bots.js 的 +cmd、思維顯示的「讓他暫代指揮」）。
 * 只在兩隊對抗的模式（團隊擊倒賽、偷禮物）指揮；合作打 Boss、喪屍的模式照原本的打。
 *
 * 沒有特權：用的只有自己的畫面（look）、看過的技能、隊友說的話（this.tm 裡聽來的那些）和記分板上的擊殺訊息。
 * 這個檔案和其他大腦的檔案一樣碰不到房間；下指令走 hand.order（和按鍵、說話一樣是送出去的操作），誰是指揮由外殼報給 server/orders.js。
 *
 * 策略層一秒想一次（EVERY；有人倒下、隊友回「做不到」的時候馬上再想一次），四步：
 *   一 leadBoard   局勢圖：每個敵人在哪裡、血量、哪幾招好了、最後出現的時間、可信度。自己看到的、隊友看到的、隊友猜的拼在一起；
 *                  兩邊說的不一樣就照「比較新、親眼看到的」（親眼的多算 EYE 秒）。少了要緊的人就問「誰看得到他」（shared/lines.js 的 where）。
 *      leadGuess   猜對方的打算：想換掉誰（dive）、要繞後（flank）、在等技能（wait）、正要壓上來（push）
 *   二 leadJudge   局勢：優勢 adv／均勢 even／劣勢 behind／敗勢 lost。比人數、血量、關鍵技能、位置（誰比較散）、模式目標（比分），不看擊殺數
 *   三 leadPlan    一個主計畫加一個備案（PLANS）。至少維持 KEEP 秒，除非發生大事；主計畫的條件不成立（build 回傳 null）就馬上換備案
 *                  追擊 chase：集火一個人，不追出 LEASH        找機會 setup：先靠攏，等有人落單、動不了、招交完再一起上
 *                  拖時間 stall：退到集合點等人、等招            保住人 save：這一波不打了，全員撤        照目標 goal：偷禮物模式各自顧禮物
 *   四 leadSend    下令：一個人身上最多一道，內容是「對象＋動作＋地點」（跟我／守這裡／集火他／撤退／照顧他），走位和技能隊友自己來。
 *                  隊友回「做不到」→ 記下原因、這一道 NOPE 秒內不再下、馬上重排。同一道快過期而且計畫沒變才續下。
 *                  指揮的指令比真人隊長的軟（server/mind-order.js 的 lead）：有效 4 秒；「集火他」只是優先打那個人，身邊有別的敵人照樣先顧眼前；
 *                  不打斷正在做的戰術、不取消答應過隊友的事；夢魘隊友照做就不回話（回一句要占掉 3 秒說話的空檔），做不到才說。
 *                  這幾條都是量出來的：照真人隊長那樣硬（8 秒一定照做、每一道都回話、蓋掉戰術）的時候，四對四的勝率比沒有指揮還低。
 *
 * this.cmd（大腦自己的資料，思維顯示的「指揮室」直接讀它；只有代號和數字，文字在 shared/lines.js 的 LEAD）：
 *   on 現在是不是我在指揮      force 測試用的暫代      mute 測試用：先不下哪幾種指令（{ all, strike, follow, hold, fall, care, self, ask }；tools/bots.js 的 +cmdmute、LEAD_MUTE）      state 局勢      score { n, hp, key, pos, goal, sum, ours, theirs … }
 *   board { 敵人編號: { id, x, y, t 最後出現, src 0 親眼 1 隊友看到 2 隊友猜的, conf 可信度 0 ~ 1, hp 百分比（-1 不知道）, up 好了幾招（-1 不知道）, big 一共幾招, alive, back 幾秒後回來 } }
 *   crew [ { id, me, man 真人, alive, x, y, hpf, age 這個位置是幾秒前的, cc 有沒有控制, key 好了幾招 } ]
 *   guess { id, who, n }      plan / alt { id, t, who, x, y, why: [代號], steps: [[代號, 數字…]], jobs: { 編號: { job, who, x, y } }, out: [代號, 數字] }
 *   orders { 隊友編號: { k, who, x, y, t, until 到幾秒為止有效, st 0 沒有異議 1 收到 2 晚幾秒 3 做不到 -1 不用回, why, num, all 是不是對全隊說的 } }      log [ { t, k, a: [...] } ]
 *
 *   deal { ask 正在問誰能斷後, rear { id, vol 自願的, self 是我自己, until, num 拖幾秒, gain 換到什麼, f 理由 }, save { who, yes 救不救, by 派誰, why, n [我們幾個, 他們幾個] }, last 上一次斷後的是誰 }
 *   learn { plans { 計畫: { n, ok, bad, streak 連續失敗幾次 } }, ban { 計畫: { until, alt 改用哪一種 } }, avoid { 敵人編號: 到幾秒為止先不打他 }, habits { 敵人編號: 殘血往哪邊跑 0 北 1 東 2 南 3 西 }, review 上一句檢討 }
 *
 * 第二批加的：五、取捨（leadDealRear 誰斷後、leadDealSave 要不要救）和 六、學習（leadLearn），說明在各段前面。
 * 第三批加的：七、權責（leadRole：隊長／參謀／情報／暫代；leadInherit 接手時計畫不中斷；leadMen 跟著真人隊友的行動調整），說明在那一段前面。
 *   role 我現在的身分（'' 都不是）      chief 主導的那一位指揮      cap 真人隊長      never 測試用：指揮型角色也不指揮（tools/bots.js 的 +nocmd）
 *   vice { on 我正在暫代, at 幾秒的時候要說「我暫代」 }      adv { key 上一句建議, at, state／guess 上一次說的局勢和對方的打算, wait 排隊等著說的那一句 }
 * 樂團指揮（shared/characters.js 的 command: true）：登台、換曲、從頭再奏、下台、拆台是 server/mind-band.js 的事，這裡不管；
 *   他站在台上不能走，所以不排他去打人或開場（leadStaged）、守台的人不另外派工作、叫脫隊的人回來用「守這裡」不用「跟我」。
 */
const CFG = require('../shared/config.js');
const LINES = require('../shared/lines.js');
const { Mind, hyp, clamp } = require('./mind.js');
const { big } = require('./mind-chain.js');
const { LEAD_HOLD: HOLD } = require('./mind-order.js');      // 指揮下的指令幾秒內一定照做

const P = Mind.prototype, CODE = LINES.CODE, KINDS = LINES.KINDS, WHY_ID = LINES.WHY_ID;
const EVERY = 1;                // 策略層幾秒想一次
const KEEP = 3;                 // 一個計畫至少維持幾秒（大事例外）
const EYE = 1;                  // 親眼看到的消息多算幾秒（比隊友說的優先）
const STALE = 4;                // 位置的消息：幾秒可信度剩三成七
const BASE = [1, 0.8, 0.45];    // 各種來源一開始多可信：親眼、隊友看到、隊友猜的
const LOST = 0.25;              // 可信度低於這個 = 不知道他在哪裡
const ASK = 6;                  // 幾秒問一次「誰看得到他」
const REACH = 300;              // 多近算「搆得到、可以一起打」
const LEASH = 330;              // 追擊：目標離我們這一群多遠就不追了
const DEN = 230;                // 追擊：離對方的家多近就不追了
const LOOSE = 250;              // 離大家多遠算「脫隊」，叫他回來
const WEAK = 0.3;               // 血少於幾成的人不派去打
const NOPE = 10;                // 被回「做不到」的那一道，幾秒內不再下
const HANDY = 70;               // 派去集火：要比他身邊最近的敵人多走幾 px 以上就不派了（硬拉過去會轉身挨打，V0.35 量過）
const BUSY = 170;               // 敵人在幾 px 以內算「正在打」：不叫他歸隊、也不派他去保護別人
const GAP = 0.55;               // 兩道指令之間隔幾秒（server/orders.js 也會擋）
const RENEW = HOLD - 0.5;       // 一道指令下了幾秒之後、計畫沒變就續下
const AGAIN = 2.5;              // 同一個人身上的指令，幾秒內不換（撤退、剛換成拖時間的那一刻例外）：一直改口他會亂
const LOG = 14;
const W = { n: 0.4, hp: 0.27, key: 0.13, pos: 0.1, goal: 0.1 };      // 判斷局勢時各項占幾成
const CUT = { adv: 0.18, behind: -0.18, lost: -0.5 }, SLACK = 0.05; // 幾分算優勢、劣勢、敗勢；已經在那個局勢裡就放寬一點，不來回跳
const BACKUP = { chase: 'setup', setup: 'stall', stall: 'save', save: 'stall', goal: 'stall' };
const ORDER_OF = { open: 'strike', hit: 'strike', join: 'follow', hold: 'hold', out: 'fall', guard: 'care', cut: 'hold' };      // 工作 → 哪一種指令（沒列的 = 不下指令，他自己判斷）
const ASKREAR = 1.2;            // 「誰能斷後」說出口之後等幾秒，沒有人自願才指定
const REARGAP = 12;             // 幾秒內不再問第二次
const PRESSED = 260;            // 敵人在幾 px 內算「被追著」
const SELF = 0.5;               // 挑誰斷後的時候，指揮自己多扣幾分（他倒下的這幾秒沒有人下令）
const JUDGE = 1.5;              // 一個計畫至少做了幾秒才算成績（中間有人倒下的不管多短都算）
const BAN = 25;                 // 同一種計畫連續失敗兩次：幾秒內改用別的打法
const AVOID = 25;               // 打同一個人失敗兩次：幾秒內先換別人
const LOWHP = 35;               // 敵人血掉到幾 % 以下開始看他往哪裡跑
const SAYREVIEW = 12;           // 一句話檢討最多幾秒說一次
const STYLE = { chase: 'setup', setup: 'stall', stall: 'setup', save: 'stall', goal: 'setup' };      // 連續失敗兩次之後換成哪一種打法
const DIRV = [[0, -1], [1, 0], [0, 1], [-1, 0]];      // 北、東、南、西
const r2 = (v) => Math.round(v * 100) / 100;

P.startLead = function (fresh) {
  let D = this.cmd;
  if (!D) D = this.cmd = { on: false, force: false, mute: null, asked: undefined, at: 0, sendAt: 0, dirty: false, board: {}, crew: [], guess: { id: '', who: 0, n: 0 }, state: 'even', stateAt: 0, score: null, plan: null, alt: null, planAt: -9, orders: {}, no: {}, pend: [], log: [], askAt: -9, askWho: 0, mine: null, round: -1, big: false, keep: 0, once: [], deal: null, learn: null, role: '', chief: 0, cap: 0, never: false, inherit: false, vice: { on: false, at: 0, t: 0 }, adv: null };
  if (fresh || D.round !== this.look.round) { D.round = this.look.round; D.board = {}; D.orders = {}; D.no = {}; D.pend.length = 0; D.plan = null; D.alt = null; D.planAt = -9; D.state = 'even'; D.guess = { id: '', who: 0, n: 0 }; D.asked = undefined; D.mine = null; D.once.length = 0;
    D.deal = { ask: null, askAt: -99, rear: null, save: null, last: 0, skip: {}, told: 0 };      // 五、取捨
    const L = D.learn; D.learn = { key: L ? L.key : '', plans: L ? L.plans : {}, tfail: {}, ban: {}, avoid: {}, foes: {}, all: { dirs: [0, 0, 0, 0], n: 0 }, habits: {}, cur: null, review: 0, reviewAt: -99, reviewTry: -99, falls: { us: 0, them: 0 } }; }      // 六、學習：換地圖的時候成績留著，其他重來
  if (fresh || !D.adv) D.adv = { key: '', at: -99, state: 'even', stateAt: -99, guess: '', guessAt: -99, intelAt: -99, wait: null };      // 七、權責：參謀和情報說過什麼
  D.at = 0; D.dirty = false; D.on = false; D.role = ''; D.vice.on = false; D.vice.at = 0; D.must = null; D.firm = 0; if (this.tm) this.tm.standTo = -1;
};

// 每次想的時候（mind-talk.js 的 talk 叫）。身分見「七、權責」：隊長和暫代的下令；參謀只給建議；負責情報的只維持局勢圖
P.leadTick = function (now) {
  const D = this.cmd, was = D.on, old = D.role, role = this.leadRole(now), me = this.look.me; D.role = role; D.on = role === 'lead' || role === 'vice'; if (D.must && D.must.length) this.leadMustTick(now);
  if (!D.on && was) { D.pend.length = 0; D.once.length = 0; D.mine = null; if (this.tm.order && this.tm.order.by === me.id) this.tm.order = null; }
  if (D.on && !was) { D.inherit = true; D.at = 0; D.sendAt = Math.max(D.sendAt, now + GAP); }      // 剛接手（第一句等 GAP 秒：伺服器的間隔是整隊共用的，前一位剛下過令的話會被擋掉）（暫代、輪到我、或我回來了）：先接著大家剛才聽到的指令做
  if (role === 'lead' && old !== 'lead' && D.chief !== me.id) { const S = this.leadStats().duty; S.vice++; D.once.unshift({ line: 'deputy', w: { k: 'deputy', who: D.chief, x: me.x, y: me.y } }); this.leadLog(now, 'act', [D.chief]); }      // 後到的指揮接手
  if (role === 'intel' && old === 'lead' && !D.cap) { this.leadStats().duty.back++; this.leadMust('handback', { who: D.chief, x: me.x, y: me.y }, now, 4); this.leadLog(now, 'handback', [D.chief]); }
  if (!role) return;
  if (now >= D.at || (D.dirty && now >= D.at - EVERY + 0.3)) {
    D.at = now + EVERY; D.dirty = false; const S = this.leadStats(); S.ticks++; S.duty.roles[role] = (S.duty.roles[role] || 0) + 1;
    this.leadBoard(now); this.leadCrew(now); this.leadGuess(now);
    if (role === 'intel') this.leadIntel(now);
    else {
      this.leadJudge(now); if (D.inherit) { D.inherit = false; this.leadInherit(now); } this.leadPlan(now); this.leadLearn(now); if (D.on) this.leadDealRear(now, D.crew.filter(fresh)); this.leadJobs(now);
      if (role === 'staff') { D.pend.length = 0; D.once.length = 0; D.mine = null; this.leadAdvise(now); }      // 參謀：不下指令
      S.states[D.state] = (S.states[D.state] || 0) + 1; if (D.plan) S.plans[D.plan.id] = (S.plans[D.plan.id] || 0) + 1;
    }
  }
  if (!D.on) return;
  this.leadSelf(now); if ((D.once.length || D.pend.length) && now >= D.sendAt) this.leadSend(now);
};
P.leadStats = function () {
  return this.stats.lead || (this.stats.lead = { ticks: 0, sent: 0, aye: 0, late: 0, cant: 0, why: {}, kind: {}, plans: {}, states: {}, swaps: 0, asks: 0,
    deal: { ask: 0, vol: 0, pick: 0, self: 0, no: 0, died: 0, save: 0, leave: 0, late: 0, why: {} }, learn: { ok: 0, bad: 0, ban: 0, avoid: 0, habit: 0, fled: 0, review: 0 },
    duty: { roles: {}, vice: 0, back: 0, inherit: 0, advise: 0, sit: 0, intent: 0, intel: 0, man: 0 } });
};
P.leadLog = function (now, k, a) { const L = this.cmd.log; L.push({ t: r2(now), k, a }); if (L.length > LOG) L.shift(); };
const areaOf = (map, x, y) => { const b = map.tokyo && map.tokyo.floors[map.floorOf(x, y)]; return b ? nine(x - b.x, y - b.y, b.w, b.h) : nine(x, y, map.PW, map.PH); };      // V0.60：分樓層的地圖照自己這一層切
const nine = (x, y, W, H) => (y < H / 3 ? 0 : y < H * 2 / 3 ? 3 : 6) + (x < W / 3 ? 0 : x < W * 2 / 3 ? 1 : 2);      // 地圖切九格：0 西北 … 8 東南

// ------------------------------------------------------------------ 一、局勢圖
P.leadBoard = function (now) {
  const D = this.cmd, L = this.look, m = L.me, T = this.tm, B = D.board, back = L.mode.respawn || CFG.RESPAWN_TIME, seen = {};
  for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || !(r.team >= 0) || r.team === m.team) continue; seen[id] = 1;
    const e = B[id] || (B[id] = { id: r.id, x: 0, y: 0, t: -1e9, src: -1, conf: 0, hp: -1, hpT: -1e9, up: -1, big: -1, alive: true, back: 0, area: 4 });
    const t = L.tracks.get(r.id), q = T.intel[id], f = this.foes.get(r.id); let bt = e.t + (e.src === 0 ? EYE : e.src === 2 ? -EYE : 0);
    if (t && t.c && t.t > -1e8 && t.alive) { if (t.t + EYE >= bt) {      // 只算看到他站著的時候（倒在地上的那個不是他現在的位置）
      bt = t.t + EYE; e.x = t.x; e.y = t.y; e.t = t.t; e.src = 0; } if (t.t >= e.hpT) { e.hp = Math.round(100 * Math.max(0, t.hp) / t.max); e.hpT = t.t; } }
    if (q && !q.own && q.t > -1e8) { const s = q.sure ? 1 : 2, v = q.t + (s === 2 ? -EYE : 0); if (v > bt) { bt = v; e.x = q.x; e.y = q.y; e.t = q.t; e.src = s; } }      // 隊友說的：比我自己最後看到的新才算
    // 倒下的：擊殺訊息大家都看得到。重生的時間照模式的規則算；之後又看到他站著就是回來了
    const fell = T.fell[id]; e.alive = !(fell !== undefined && now - fell < back + 0.4 && !(t && t.alive && t.t > fell + 0.5) && !(q && !q.own && q.t > fell + 0.5)); e.back = e.alive ? 0 : Math.max(0, r2(fell + back - now));
    if (!e.alive) { e.conf = 1; e.hp = 0; e.up = 0; continue; }
    if (fell !== undefined && fell > e.hpT) { e.hp = 100; e.hpT = fell; if (fell > e.t) { e.src = -1; e.t = -1e9; } }      // 重生了：滿血，人在他們家，位置等看到再說
    e.conf = e.src < 0 ? 0 : r2(BASE[e.src] * Math.exp(-Math.max(0, now - e.t) / STALE)); e.area = areaOf(L.map, e.x, e.y);
    // 哪幾招好了：照看過的、隊友說交掉的推算（mind.js 的 foeCd）。還沒看過他長什麼樣子就是不知道
    e.up = -1; e.big = -1; if (f && t && t.c) { let n = 0, all = 0; for (const k of t.c.allSkills || []) if (k && !k.evolved && k.cooldown >= 5 && big(k) && Mind.usable(t.c, k, t.bits, t.lx, t.skin)) { all++; if (this.foeCd(f, k, now) < 0.5) n++; } e.up = n; e.big = all; }
  }
  for (const id in B) if (!seen[id]) delete B[id];
  // 少了要緊的人：其他人都在眼前，就他不知道在哪裡——問一聲
  // 站在台上的時候少問一半：中板本來就會報位置，而且這一句會占掉 3 秒說話的空檔（「各就各位」「從頭來過」要緊得多）
  if (D.on && now - D.askAt > (this.leadStaged(now) ? ASK * 2 : ASK)) { let known = 0, miss = null; for (const id in B) { const e = B[id]; if (!e.alive) continue; if (e.conf >= 0.5) known++; else if (e.conf < LOST && now - e.t > 3 && (!miss || e.t < miss.t)) miss = e; }
    if (miss && known && !(D.mute && D.mute.ask) && this.say('where', { who: miss.id }, now, ASK)) { D.askAt = now; D.askWho = miss.id; this.stats.lead.asks++; this.leadLog(now, 'ask', [miss.id]); } }
};
// 還要不要問（排隊等著說的時候可能已經有人看到了）；隊友聽到的時候：我看得到就報位置
P.leadMissing = function (who) { const e = this.cmd.on ? this.cmd.board[who] : null; return !!e && e.alive && e.conf < 0.5; };
P.leadAsked = function (m, now, alive) {
  if (!alive || !m.who || m.from === this.look.me.id) return null; const f = this.foes.get(m.who); if (!f || !f.on || !f.seen) return null;
  this.tm.intel[f.id] = { who: f.id, x: f.x, y: f.y, t: now, own: true, sure: true }; delete this.tm.said['spot' + f.id]; this.say('spot', { who: f.id, x: f.x, y: f.y }, now, 0); return { yes: true, news: false };
};

// 自己這一隊：畫面上看得到的、剛說過話的（他自己報的位置和血量），再久就用最後知道的
P.leadCrew = function (now) {
  const D = this.cmd, L = this.look, m = L.me, T = this.tm, back = L.mode.respawn || CFG.RESPAWN_TIME, men = this.crewNow(now).men, old = {}, out = []; for (const o of D.crew) old[o.id] = o;
  let key = 0; for (const k of this.ready) if (big(k)) key++;
  out.push({ id: m.id, me: true, man: false, alive: true, x: m.x, y: m.y, hpf: this.hpf, max: m.max, age: 0, cc: this.ccOf({ me: true }, now) > 0, key, c: m.c ? m.c.id : '', back: 0 });
  const known = {}; for (const o of this.knownMates(now)) known[o.id] = o;
  for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || r.team !== m.team) continue; const o = known[id], was = old[id], t = L.tracks.get(r.id), fell = T.fell[id];
    const alive = !(fell !== undefined && now - fell < back + 0.4 && !(t && t.alive && t.t > fell + 0.5) && !(o && o.t > fell + 0.5)), q = { id: r.id, me: false, man: men.indexOf(r.id) >= 0, alive, x: 0, y: 0, hpf: 1, max: 100, age: 99, cc: false, key: -1, c: r.c ? r.c.id : '', back: alive ? 0 : Math.max(0, r2(fell + back - now)) };
    if (o) { q.x = o.x; q.y = o.y; q.hpf = o.hpf; q.age = r2(Math.max(0, now - o.t)); q.max = o.k ? o.k.max : o.c ? o.c.stats.hp : 100; q.cc = this.ccOf(o, now) > 0; if (o.c) { let n = 0; for (const k of o.c.allSkills || []) if (k && !k.evolved && k.cooldown >= 5 && big(k)) { const at = o.k ? o.k.casts[k.cdUid] : undefined; if (at === undefined || at + k.cooldown <= now + 0.5) n++; } q.key = n; } }
    else if (was && was.age < 90 && alive) { q.x = was.x; q.y = was.y; q.hpf = was.hpf; q.max = was.max; q.age = r2(was.age + EVERY); q.key = was.key; q.cc = was.cc; }
    if (!alive) { q.hpf = 0; q.age = 99; } out.push(q);
  }
  D.crew = out;
};
const fresh = (o) => o.alive && o.age < 6;      // 知道他大概在哪裡的隊友
const centre = (list) => { let x = 0, y = 0, n = 0; for (const o of list) { x += o.x; y += o.y; n++; } return n ? { x: x / n, y: y / n, n } : null; };
const spread = (list, c) => { let s = 0; for (const o of list) s += hyp(o.x - c.x, o.y - c.y); return list.length ? s / list.length : 0; };

// 猜對方的打算（只是猜的：指揮室會寫出來，計畫只拿它來決定保護誰、要不要先等）
P.leadGuess = function (now) {
  const D = this.cmd, G = D.guess, us = D.crew.filter(fresh), them = [], gone = []; for (const id in D.board) { const e = D.board[id]; if (!e.alive) continue; if (e.conf >= 0.5) them.push(e); else if (now - e.t > 4) gone.push(e); }
  const set = (id, who, n) => { if (G.id !== id || G.who !== who) this.leadLog(now, 'guess', [id, who, n]); G.id = id; G.who = who; G.n = n; };
  if (!them.length || !us.length) { set('', 0, 0); return; }
  // 想換掉誰：兩個以上的敵人圍著我們同一個人
  let dv = null, dn = 0; for (const o of us) { let n = 0; for (const e of them) if (hyp(e.x - o.x, e.y - o.y) < 190) n++; if (n >= 2 && (n > dn || (n === dn && dv && o.hpf < dv.hpf))) { dn = n; dv = o; } }
  if (dv) { set('dive', dv.id, dn); return; }
  // 要繞後：有人跑到我們背後（跟他們大多數人相反的那一邊），或是大家都在眼前、就少一個
  const c = centre(us), ec = centre(them);
  for (const e of them) { const ax = ec.x - c.x, ay = ec.y - c.y, bx = e.x - c.x, by = e.y - c.y, d = hyp(bx, by); if (them.length >= 2 && d < 360 && d > 60 && (ax * bx + ay * by) / ((hyp(ax, ay) || 1) * d) < -0.35) { set('flank', e.id, 1); return; } }
  if (gone.length && them.length >= 2) { set('flank', gone[0].id, 0); return; }
  // 正要壓上來／在等技能：看得到的人是往我們這邊走，還是保持距離而且有招快回來了
  let come = 0, wait = 0, far = 0; for (const e of them) { const f = this.foes.get(e.id); if (f && f.on && f.seen) { if (f.chase || (f.d < 150 && !f.away)) come++; else if (f.d > 170) far++; } if (e.big > 0 && e.up < e.big) wait++; }
  if (come * 2 > them.length) set('push', 0, come); else if (far && wait && far + come === them.length) set('wait', 0, wait); else set('', 0, 0);
};

// ------------------------------------------------------------------ 二、判斷局勢
P.leadJudge = function (now) {
  const D = this.cmd, L = this.look, m = L.me, us = D.crew.filter((o) => o.alive), them = []; for (const id in D.board) if (D.board[id].alive) them.push(D.board[id]);
  const nO = us.length, nT = them.length, S = { n: 0, hp: 0, key: 0, pos: 0, goal: 0, sum: 0, ours: nO, theirs: nT, hpO: 0, hpT: 0, keyO: 0, keyT: 0, mine: 0, his: 0 };
  S.n = clamp((nO - nT) / Math.max(nO, nT, 1) * 1.6, -1, 1);
  let a = 0, b = 0, am = 0, bm = 0; for (const o of us) { a += o.hpf * o.max; am += o.max; } for (const e of them) { const t = L.tracks.get(e.id), mx = t && t.max ? t.max : 110; b += (e.hp >= 0 ? e.hp / 100 : 0.8) * mx; bm += mx; }
  S.hpO = am ? Math.round(100 * a / am) : 0; S.hpT = bm ? Math.round(100 * b / bm) : 0; S.hp = a + b > 0 ? clamp((a - b) / (a + b) * 2, -1, 1) : 0;
  for (const o of us) S.keyO += o.key < 0 ? 1 : o.key; for (const e of them) S.keyT += e.up < 0 ? 1 : e.up; S.key = clamp((S.keyO - S.keyT) / Math.max(2, S.keyO + S.keyT), -1, 1);
  { const ko = us.filter(fresh), kt = them.filter((e) => e.conf >= LOST), c = centre(ko), ec = centre(kt); if (c && ec && ko.length > 1) S.pos = clamp((spread(kt, ec) - spread(ko, c)) / 200, -1, 1) * (kt.length > 1 ? 1 : 0.3); }
  if (L.score && m.team >= 0) { S.mine = L.score[m.team] || 0; S.his = L.score[1 - m.team] || 0; S.goal = clamp((S.mine - S.his) / Math.max(3, (L.score[3] || 12) * 0.25), -1, 1); }
  S.sum = r2(W.n * S.n + W.hp * S.hp + W.key * S.key + W.pos * S.pos + W.goal * S.goal); for (const k of ['n', 'hp', 'key', 'pos', 'goal']) S[k] = r2(S[k]);
  const was = D.state, e = (k) => (was === k ? SLACK : 0), gone = nT >= 2 && nO * 2 <= nT;      // 人數不到對方的一半：這一波已經輸了
  const st = !nT ? 'adv' : S.sum <= CUT.lost + e('lost') || gone ? 'lost' : S.sum <= CUT.behind + (was === 'behind' || was === 'lost' ? SLACK : 0) ? 'behind' : S.sum >= CUT.adv - e('adv') ? 'adv' : 'even';
  D.score = S; if (st !== was) { D.state = st; D.stateAt = now; this.leadLog(now, 'state', [was, st]); }
};

// ------------------------------------------------------------------ 三、做計畫
// 先打誰：位置還算新、我們至少兩個人搆得到的敵人裡，血少、落單、動不了、招交完的優先（和 mind-talk.js 的 teamWorth 同一個想法）
P.leadTarget = function (now, c, need) {
  const D = this.cmd, us = D.crew.filter(fresh), den = this.leadDen(), men = D.mute && D.mute.men ? {} : this.leadMen(); let b = null, bs = -9;
  for (const id in D.board) {
    const e = D.board[id]; if (!e.alive || (e.conf < 0.5 && !(e.id === D.keep && now < (D.firm || 0) && e.conf >= LOST))) continue; const f = this.foes.get(e.id); if (f && f.on && !this.hittable(f)) continue;      // 剛接手的目標：我自己還沒看到他（剛回來），位置是聽來的也先照打
    let near = 0, d = 0, pals = 0, alone = 1e9; for (const o of us) { const q = hyp(o.x - e.x, o.y - e.y); if (q < REACH && o.hpf >= WEAK) { near++; d += q; } }
    for (const k in D.board) { const g = D.board[k]; if (g !== e && g.alive && g.conf >= LOST) { const q = hyp(g.x - e.x, g.y - e.y); if (q < 200) pals++; if (q < alone) alone = q; } }
    if (near < need || hyp(e.x - c.x, e.y - c.y) > LEASH || (den && hyp(e.x - den.x, e.y - den.y) < DEN)) continue;
    const still = f && f.on && f.still > 0.3, lone = alone > 170, spent = e.up === 0 && e.big > 0;
    if (e.id === D.keep) return { e, near, pals, lone, still, spent, gap: true, man: men[e.id] || 0 };      // 剛定的目標還打得到：這幾秒不換人（一直改口隊友會亂）
    const s = (1 - (e.hp >= 0 ? e.hp : 80) / 100) * 0.9 + (lone ? 0.35 : 0) + (still ? 0.35 : 0) + (spent ? 0.2 : 0) - d / near / 420 + (this.look.bags.has(e.id) ? 0.4 : 0) + (D.plan && D.plan.who === e.id ? 0.3 : 0) + (near - pals - 1) * 0.25 - (D.learn.avoid[e.id] > now && !(D.mute && D.mute.learn) ? 0.8 : 0) + (men[e.id] ? 0.7 : 0);      // 打他失敗過兩次：先換別人（六、學習）；真人隊友正在打他：跟他打同一個（七、權責）
    if (s > bs) { bs = s; b = { e, near, pals, lone, still, spent, gap: lone || still || spent || near >= pals + 2, man: men[e.id] || 0 }; }
  }
  return b;
};
// 對方的家、我們的集合點（兩隊各有一個家的地圖才有；沒有就用離敵人遠的出生點、補給箱）
P.leadDen = function () { const L = this.look, H = L.map.heist, m = L.me; return L.mode.teams && H && m.team >= 0 ? H.stacks[1 - m.team] : null; };
P.leadRally = function (now) {
  const h = this.home(); if (h) return { x: h.x, y: h.y }; const D = this.cmd, us = D.crew.filter(fresh), c = centre(us) || this.look.me; let fx = c.x, fy = c.y, n = 0;
  for (const id in D.board) { const e = D.board[id]; if (e.alive && e.conf >= LOST) { if (!n) { fx = 0; fy = 0; } fx += e.x; fy += e.y; n++; } } if (n) { fx /= n; fy /= n; }
  return this.rally(this.knownMates(now), { x: fx, y: fy });
};
/*
 * 每一種計畫：條件成立就回傳計畫的內容，不成立回傳 null（主計畫不成立就換備案）。
 * steps 最多三步；out = 什麼時候放棄這個計畫；jobs 在 leadJobs 才分。
 */
const PLANS = {
  // 追擊（優勢）：集火一個人，打倒換下一個；不追出 LEASH、不追進對方的家
  chase(M, now, c) { const t = M.leadTarget(now, c, 2); if (!t) return null; return { id: 'chase', who: t.e.id, x: t.e.x, y: t.e.y, why: [t.still ? 'still' : t.lone ? 'lone' : t.spent ? 'spent' : 'low', 'more'], steps: [['focus', t.e.id], ['next'], ['leash', LEASH]], out: ['lose1'] }; },
  // 找機會（均勢）：先靠攏，等對方有人落單、動不了、招交完，而且那裡我們人比較多，才一起上
  setup(M, now, c) {
    const t = M.leadTarget(now, c, 2); if (t && t.gap) return { id: 'setup', go: true, who: t.e.id, x: t.e.x, y: t.e.y, why: [t.still ? 'still' : t.lone ? 'lone' : t.spent ? 'spent' : 'local'], steps: [['strike', t.e.id], ['next'], ['regroup']], out: ['outnum'] };
    return { id: 'setup', go: false, who: 0, x: c.x, y: c.y, why: [M.cmd.guess.id === 'wait' ? 'theywait' : 'nogap'], steps: [['close'], ['waitgap'], ['strikeall']], out: ['outnum'] };
  },
  // 拖時間（劣勢）：退到集合點守著，等倒下的人回來、等招好；人到齊再打
  stall(M, now) { const r = M.leadRally(now), D = M.cmd; let back = 0; for (const o of D.crew) if (!o.alive && o.back < 30) back++; return { id: 'stall', who: 0, x: r.x, y: r.y, why: [back ? 'waitmate' : D.score.key < -0.2 ? 'waitcd' : 'less'], steps: [['fallto'], ['holdfor', back], ['regroup']], out: ['even'] }; },
  // 保住人（敗勢）：這一波不打了，全員退開；偷禮物模式改成各自顧禮物
  save(M, now) { if (M.heist()) return { id: 'goal', who: 0, x: 0, y: 0, why: ['lostwave'], steps: [['goal'], ['nofight'], ['regroup']], out: ['even'] }; const r = M.leadRally(now); return { id: 'save', who: 0, x: r.x, y: r.y, why: ['lostwave'], steps: [['allout'], ['nofight'], ['regroup']], out: ['even'] }; },
  // 照模式的目標（偷禮物模式的均勢）：各自撿禮物，只攔背著禮物的人
  goal(M, now, c) { const t = M.leadTarget(now, c, 1); if (t && M.look.bags.has(t.e.id)) return { id: 'goal', go: true, who: t.e.id, x: t.e.x, y: t.e.y, why: ['carrier'], steps: [['strike', t.e.id], ['goal']], out: ['outnum'] }; return { id: 'goal', who: 0, x: 0, y: 0, why: ['gifts'], steps: [['goal'], ['cutcarrier']], out: ['outnum'] }; }
};
const MAIN = { adv: 'chase', even: 'setup', behind: 'stall', lost: 'save' };
P.leadPlan = function (now) {
  const D = this.cmd, us = D.crew.filter(fresh), c = centre(us) || this.look.me, gifts = !!this.heist();
  let id = MAIN[D.state]; if (gifts && D.state === 'even') id = 'goal';
  if (!this.leadCanWait() && (id === 'stall' || id === 'save')) id = D.state === 'lost' ? 'chase' : 'setup';      // 倒下就不會回來的規則：退了也等不到人，靠攏、挑最好打的那一個換掉
  { const L = D.learn; for (const k in L.ban) if (now > L.ban[k].until) { delete L.ban[k]; this.leadLog(now, 'unban', [k]); }      // 六、學習：這一種連續失敗兩次，先用別的打法（改用的那一種也剛失敗兩次，就再往下換）
    if (D.state !== 'lost' && !(D.mute && D.mute.learn)) { let k = id; for (let i = 0; i < 2 && L.ban[k]; i++) k = L.ban[k].alt;
      if (D.state === 'adv' && (k === 'stall' || k === 'save')) { for (const q of ['chase', 'setup']) if (L.ban[q]) { delete L.ban[q]; this.leadLog(now, 'unban', [q]); } k = id; }      // 優勢的時候不退回去拖時間：能用的打法都失敗過，就從頭再來
      id = k; } }
  // 七、權責：真人隊友不必服從。該拖時間的時候他已經打起來了、那裡我們的人數不輸：不丟下他，改成跟他一起打那個人
  let withMan = null; if (id === 'stall' && !(D.mute && D.mute.men)) { const men = this.leadMen(); for (const eid in men) { const e = D.board[eid]; let ours = 0, theirs = 0; for (const o of us) if (o.hpf >= WEAK && hyp(o.x - e.x, o.y - e.y) < REACH) ours++; for (const k in D.board) { const g = D.board[k]; if (g.alive && g.conf >= LOST && hyp(g.x - e.x, g.y - e.y) < 200) theirs++; } if (ours >= 2 && ours >= theirs) { withMan = { e, man: men[eid] }; id = 'setup'; break; } } }
  const was = D.plan, held = was && now - D.planAt < KEEP && (!D.big || now < (D.firm || 0)) && D.state !== 'lost';      // 至少維持 KEEP 秒，除非有大事（有人倒下、隊友做不到、變成敗勢）；剛接手的那幾秒只有敗勢才換
  if (held && was.id !== id && !withMan) id = was.id; D.big = false; const kept = withMan ? withMan.e.id : held && was.who ? was.who : 0; D.keep = kept;      // 維持的不只是哪一種計畫，還有目標是誰
  let p = PLANS[id](this, now, c), swap = false; const alt = BACKUP[id];
  if (!p) { p = PLANS[this.leadCanWait() || (alt !== 'stall' && alt !== 'save') ? alt : 'setup'](this, now, c); swap = true; }      // 主計畫的條件不成立：馬上換備案
  if (!p) p = PLANS.setup(this, now, c);
  D.keep = 0; if (kept && p.who !== kept && !withMan) this.leadLog(now, 'drop', [kept]);
  { const t = p.who && (p.id === 'chase' || p.go) ? (withMan && withMan.e.id === p.who ? withMan.man : (D.mute && D.mute.men ? 0 : this.leadMen()[p.who] || 0)) : 0; if (t) { p.man = t; if (withMan && withMan.e.id === p.who) p.why = ['man']; if (!was || was.who !== p.who || !was.man) { this.leadStats().duty.man++; this.leadLog(now, 'withman', [t, p.who]); } } }      // 目標是真人隊友正在打的人      // 剛定的目標打不到了（太遠、進了他們家、我們人不夠）：說明為什麼換
  { const h = p.who && (p.id === 'chase' || p.go) && !(D.mute && D.mute.learn) ? (D.learn.habits[p.who] !== undefined ? D.learn.habits[p.who] : D.learn.habits[0]) : undefined; if (h !== undefined) { p.habit = h; p.steps[1] = ['cutoff', p.who, h]; } }      // 六、學習：他殘血往哪裡跑，寫進計畫（還是三步以內）
  if (was && was.id === p.id && !p.who && (p.id === 'stall' || p.id === 'save') && this.leadNearFoe(was) > 200) { p.x = was.x; p.y = was.y; }      // 集合點定了就不換，除非敵人已經到那裡了
  p.t = was && was.id === p.id && was.who === p.who && !!was.go === !!p.go ? was.t : r2(now); p.area = areaOf(this.look.map, p.x, p.y); p.swap = swap;
  if (!was || was.id !== p.id || was.who !== p.who || !!was.go !== !!p.go) { D.planAt = now; this.leadLog(now, swap ? 'swap' : 'plan', [p.id, p.who, was ? was.id : '']); if (swap) this.stats.lead.swaps++; }
  D.plan = p; let b = BACKUP[p.id]; if (!this.leadCanWait() && (b === 'stall' || b === 'save')) b = 'setup'; if (b === p.id) b = 'chase'; D.alt = { id: b, when: p.out };
};

// 倒下的人等一下會不會回來（淘汰賽那種規則等不到）
P.leadCanWait = function () { return (this.look.mode.respawn || CFG.RESPAWN_TIME) <= 20; };
// 每個人的工作。不要求做不到的事：血太少的讓他自己顧（rest）；剛回過「做不到」的那一道不再下
P.leadJobs = function (now) {
  const D = this.cmd, p = D.plan, jobs = p.jobs = {}, me = this.look.me.id, X = D.deal; for (const k in D.no) if (now > D.no[k]) delete D.no[k];
  const can = (o, k, who) => !(D.no[o.id + ':' + k + ':' + (who || 0)] > now), live = D.crew.filter((o) => o.alive), c = centre(live.filter(fresh)) || this.look.me;
  const play = this.tm.play, busy = (id) => !!play && (play.a === id || play.b === id || play.c === id || play.by === id);      // 正在做戰術的人（戰術是喊出來的，我也聽得到）：先讓他做完
  const staged = this.leadStaged(now), G = staged && this.tm.posts ? this.tm.posts[me] : null, post = G && G.by && G.by !== me && now - G.t < 45 ? G.by : 0, mx = this.look.me.x, my = this.look.me.y;      // 樂團指揮在台上：自己不能走；守台的人（他回過「我守指揮台」）留在台子旁邊
  for (const o of live) {
    let j = { job: 'free', who: 0, x: 0, y: 0 }; const known = o.age < 6;
    if (o.me && staged) j = { job: 'stage', who: 0, x: mx, y: my };
    else if (X.rear && X.rear.id === o.id) j = { job: 'rear', who: X.rear.foe || 0, x: X.rear.x, y: X.rear.y };      // 斷後的人：留下來拖住（五、取捨）
    else if (post === o.id && p.id !== 'save') j = { job: 'post', who: 0, x: mx, y: my };
    else if (busy(o.id) && p.id !== 'save') j = { job: 'play', who: 0, x: 0, y: 0 };
    else if (p.id === 'save') j = { job: 'out', who: 0, x: p.x, y: p.y };
    else if (p.id === 'stall') j = known && hyp(o.x - p.x, o.y - p.y) < 90 && o.hpf < 0.6 ? { job: 'rest', who: 0, x: 0, y: 0 } : known && this.leadNearFoe(o) <= BUSY ? { job: 'fight', who: 0, x: 0, y: 0 } : { job: 'hold', who: 0, x: p.x, y: p.y };      // 正在打的人不硬拉回來（轉身走會挨打）：他打完自己會退
    else if (p.who && (p.id === 'chase' || p.go)) {
      const d = known ? hyp(o.x - p.x, o.y - p.y) : 1e9;
      const dn = known ? this.leadNearFoe(o, p.who) : 1e9;
      if (o.hpf < WEAK) j = { job: 'rest', who: 0, x: 0, y: 0 }; else if (d < REACH && d <= dn + HANDY) j = { job: 'hit', who: p.who, x: p.x, y: p.y }; else if (known && dn > BUSY && d > BUSY && hyp(o.x - c.x, o.y - c.y) > LOOSE) j = { job: 'join', who: 0, x: c.x, y: c.y };
    } else if (p.id === 'setup') { if (o.hpf < WEAK) j = { job: 'rest', who: 0, x: 0, y: 0 }; else if (known && this.leadNearFoe(o) > BUSY && hyp(o.x - c.x, o.y - c.y) > LOOSE * 0.7) j = { job: 'join', who: 0, x: c.x, y: c.y }; }
    jobs[o.id] = j;
  }
  // 誰開場：去打的人裡有控制的、離他最近的先上；沒有人有控制就血最厚的
  const hit = live.filter((o) => jobs[o.id].job === 'hit'), bots1 = hit.filter((o) => !o.man); if (hit.length > 1 && bots1.length) { let b = null, bs = -9; for (const o of bots1) { const s = (this.tm.job && this.tm.job.open === o.id ? 1.5 : 0) + (o.cc ? 2 : 0) + o.hpf * o.max / 150 - hyp(o.x - p.x, o.y - p.y) / 400; if (s > bs) { bs = s; b = o; } } jobs[b.id].job = 'open'; p.open = b.id; } else p.open = bots1.length ? bots1[0].id : 0;      // 真人不排開場（他不一定照做）
  // 堵退路（六、學習）：知道他殘血往哪裡跑、而且去打的人有三個以上，就讓本來就在那一邊的一個人站過去
  p.cut = 0; if (p.habit !== undefined && p.who && hit.length >= 3) { const t = D.board[p.who], v = DIRV[p.habit]; if (t && t.hp >= 0 && t.hp < 55) { let b = null, bs = 20; for (const o of hit) if (jobs[o.id].job === 'hit' && !o.me && !o.man) { const q = (o.x - t.x) * v[0] + (o.y - t.y) * v[1]; if (q > bs) { bs = q; b = o; } } if (b) { jobs[b.id] = { job: 'cut', who: p.who, x: clamp(t.x + v[0] * 130, 20, this.look.map.PW - 20), y: clamp(t.y + v[1] * 130, 20, this.look.map.PH - 20) }; p.cut = b.id; } } }
  // 誰保護、要不要救（五、取捨）：照 leadDealSave 的決定。救 → 派那個人守著他；不救 → 不派人，他照自己的判斷，其他人照原計畫
  p.guard = 0; p.ward = 0; { const q = D.on ? this.leadDealSave(now, live, jobs, hit, can) : null; if (q && q.g) { jobs[q.g.id] = { job: 'guard', who: q.v.id, x: q.v.x, y: q.v.y }; p.guard = q.g.id; p.ward = q.v.id; } }
  if (p.open && jobs[p.open] && jobs[p.open].job !== 'open' && jobs[p.open].job !== 'hit') p.open = 0;
  // 被回過「做不到」的：這一道先不下
  for (const o of live) { const j = jobs[o.id], k = ORDER_OF[j.job]; if (k && !can(o, k, k === 'strike' || k === 'care' ? j.who : 0)) jobs[o.id] = { job: 'free', who: 0, x: 0, y: 0, no: true }; }
  // 排成要送出去的指令。大家都一樣就對全隊說一次；不一樣就一個一個說（真人只收得到對全隊的）
  const want = {}, bots = live.filter((o) => !o.me); for (const o of bots) { const j = jobs[o.id]; let k = ORDER_OF[j.job]; if (k === 'follow' && (staged || hyp(mx - j.x, my - j.y) > 130)) k = 'hold'; if (k && D.mute && (D.mute.all || D.mute[k])) k = '';      // 我不在大家那裡、或站在台上不能走：「跟我」會把人叫到我這裡，改成「守這裡」
    want[o.id] = k ? { k, who: k === 'strike' || k === 'care' ? j.who : 0, x: j.x, y: j.y } : null; }
  D.pend.length = 0; const urgent = p.id === 'save' || (D.planAt === now && p.id === 'stall'); const same = (a, b) => !!a && !!b && a.k === b.k && a.who === b.who && (a.k === 'strike' || a.k === 'care' || a.k === 'follow' || hyp(a.x - b.x, a.y - b.y) < 120);
  const stale = (o, w) => { const q = D.orders[o.id]; if (q && now - q.t < AGAIN && w.k !== 'fall' && !urgent) return false; return !q || !same(q, w) || q.st === 3 || now - q.t > RENEW; }, todo = bots.filter((o) => want[o.id] && !o.man && stale(o, want[o.id]));
  const first = bots.length ? want[bots[0].id] : null, all = bots.length > 1 && !!first && first.k !== 'care' && bots.every((o) => same(want[o.id], first));
  if (all) { if (todo.length) D.pend.push({ to: 0, w: first, ids: bots.map((o) => o.id) }); }
  else for (const o of todo) D.pend.push({ to: o.id, w: want[o.id], ids: [o.id] });
  { const held = bots.filter((o) => { const q = D.orders[o.id]; return q && !want[o.id] && q.st !== 3 && (q.k === 'hold' || q.k === 'fall') && now - q.t < HOLD + 2; }); if (held.length && !D.pend.length && p.id !== 'stall' && p.id !== 'save') { D.pend.push({ to: 0, w: { k: 'free', who: 0, x: c.x, y: c.y }, ids: bots.map((o) => o.id) }); } }      // 不用守、不用退了：說一聲自由行動（其他的指令幾秒就過期，不用特地取消）
  // 自己也照自己的計畫做
  const mine = jobs[me]; let mk = mine ? ORDER_OF[mine.job] : ''; if (D.mute && (D.mute.all || D.mute.self)) mk = ''; D.mine = mk && mk !== 'follow' && mk !== 'care' ? { k: mk, who: mine.who, x: mine.x, y: mine.y } : null;      // 自己斷後的時候沒有指令（rear 不在 ORDER_OF 裡）
};
P.leadNearFoe = function (o, but) { let b = 1e9; const B = this.cmd.board; for (const id in B) { const e = B[id]; if (e.alive && e.conf >= LOST && e.id !== but) b = Math.min(b, hyp(e.x - o.x, e.y - o.y)); } return b; };

// ------------------------------------------------------------------ 五、取捨
/*
 * 算的是整隊划不划算，不是保住每一個人。兩件事，結果記在 this.cmd.deal（指揮室的「取捨」直接讀）：
 *   rear  斷後：正在撤（全員撤退、退回去等人）而且被追著，或隊友背著禮物被追。先問「誰能斷後」，說出口之後 ASKREAR 秒內有人回「我斷後」就用他；
 *         沒有才指定損失最小的人（招都交了、血最少、離目標最遠、本來就離敵人最近），說清楚拖幾秒、換到什麼（「拖5秒，我們先走」）。
 *         指揮自己也算在裡面：選到自己就自己留下，其他人照樣撤（自己倒下的這幾秒沒有人下令，所以算的時候多扣 SELF 分）。真人不指定（那一聲問話就是建議）。同一個人不連續兩次，除非沒有別人。
 *         這個遊戲每個人復活都一樣快，規格裡的「復活最快」比不出來，沒有算。
 *   save  要不要救：有人被圍、或血很少還在敵人旁邊。比救得回來的價值（他還有沒有招、還剩多少血）、要賠上幾個人（去了之後那裡是幾對幾）、
 *         會不會錯過更要緊的事（正要收掉另一個人、背著禮物要送回家）。救 → 派離他最近、沒在打的人「照顧他」；不救 → 不派人，他照自己的判斷打或退，其他人照原計畫。
 * 問話、指定、檢討這三句是指揮才能說的（shared/lines.js 帶 lead 的那幾句），和指令走同一條路送出去（hand.order），不用排隊等說話的空檔。
 */
const GAIN = ['', 'gain_go', 'gain_goal', 'gain_wait'];      // 斷後換到什麼：其他人先走、拿下模式的目標、等倒下的隊友回來（shared/lines.js 的 WHY）
P.leadNeedRear = function (now, live) {
  const D = this.cmd, p = D.plan; if (!p || live.length < 2) return null;
  if (this.heist()) { const h = this.home(); for (const o of live) if (this.look.bags.has(o.id) && this.leadNearFoe(o) < PRESSED - 20) return { gain: 2, num: 5, x: h ? h.x : o.x, y: h ? h.y : o.y, but: o.id }; }      // 隊友背著禮物被追：拖住，讓他送回家
  let chased = 0; for (const o of live) if (this.leadNearFoe(o) < PRESSED) chased++; if (!chased) return null;
  if (p.id === 'save') { const c = centre(live); return { gain: 1, num: clamp(Math.ceil(hyp(c.x - p.x, c.y - p.y) / 140), 3, 8), x: p.x, y: p.y, but: 0 }; }
  if (p.id === 'stall' && chased >= 2) { let back = 99; for (const o of D.crew) if (!o.alive && o.back > 1) back = Math.min(back, o.back); if (back < 30) return { gain: 3, num: clamp(Math.ceil(back), 3, 8), x: p.x, y: p.y, but: 0 }; }
  return null;
};
// 指定誰：損失最小的。回傳 { o 那個人, f 理由 [招都交了, 血最少, 離目標最遠, 離敵人最近, 沒有別人可以選], man 照算本來該是哪個真人 }
P.leadPickRear = function (now, live, need) {
  const D = this.cmd, X = D.deal, all = live.filter((o) => !(X.skip[o.id] > now) && o.id !== need.but && o.hpf > 0.1), gd = (o) => hyp(o.x - need.x, o.y - need.y); let low = null, far = null, near = null, fd = -1, nd = 1e9;
  for (const o of all) { if (!low || o.hpf < low.hpf) low = o; const d = gd(o), e = this.leadNearFoe(o); if (d > fd) { fd = d; far = o; } if (e < nd) { nd = e; near = o; } }
  const score = (o) => (o.key === 0 ? 1 : o.key < 0 ? 0.5 : 0) - (o.me ? SELF : 0) + (1 - o.hpf) + Math.min(1, gd(o) / 400) * 0.6 + Math.max(0, (PRESSED - this.leadNearFoe(o)) / PRESSED) * 0.6;
  const rank = all.slice().sort((a, b) => score(b) - score(a)), bots = rank.filter((o) => !o.man), other = bots.filter((o) => o.id !== X.last), o = other[0] || bots[0] || null;
  return { o, f: o ? [o.key === 0 ? 1 : 0, o === low ? 1 : 0, o === far ? 1 : 0, o === near ? 1 : 0, !other.length ? 1 : 0] : [], man: rank.length && rank[0].man ? rank[0].id : 0 };
};
// 追著他的是誰（離他最近、還知道在哪裡的敵人）
P.leadChaser = function (o) { let b = null, bd = 1e9; const B = this.cmd.board; for (const id in B) { const e = B[id]; if (e.alive && e.conf >= LOST) { const d = hyp(e.x - o.x, e.y - o.y); if (d < bd) { bd = d; b = e; } } } return b; };
P.leadDealRear = function (now, live) {
  const D = this.cmd, X = D.deal, T = this.tm, me = this.look.me.id, S = this.stats.lead.deal; for (const k in X.skip) if (now > X.skip[k]) delete X.skip[k];
  if (X.rear) { const o = D.crew.find((q) => q.id === X.rear.id), dead = !o || !o.alive; if (dead || now > X.rear.until) { if (dead) S.died++; this.leadLog(now, 'rearend', [X.rear.id, dead ? 1 : 0]); X.last = X.rear.id; X.rear = null; X.ask = null; D.dirty = true; } }
  if (X.rear) return;
  const need = D.mute && (D.mute.all || D.mute.deal) ? null : this.leadNeedRear(now, live);
  if (!need) { X.ask = null; return; }
  if (!X.ask) {      // 先問：誰能斷後
    if (now - X.askAt > REARGAP) { X.ask = { t: now, sent: 0, vol: 0, need }; X.askAt = now; X.told = 0; S.ask++; D.once.push({ line: 'whorear', w: { k: 'whorear', who: 0, x: need.x, y: need.y, num: need.num, why: LINES.WHY_CODE[GAIN[need.gain]] } }); this.leadLog(now, 'askrear', [need.num, need.gain]); }
    return;
  }
  const A = X.ask; A.need = need;
  if (A.vol) { const o = live.find((q) => q.id === A.vol); if (o) { X.rear = { id: A.vol, vol: true, self: false, t: r2(now), until: now + need.num + 0.5, num: need.num, gain: need.gain, f: [], foe: 0, x: o.x, y: o.y }; S.vol++; this.leadLog(now, 'vol', [A.vol]); return; } A.vol = 0; }      // 有人自願：用他
  if (!A.sent) { if (now - A.t > 3) X.ask = null; return; }      // 那一聲還沒說出口
  if (now - A.sent < ASKREAR) return;
  const q = this.leadPickRear(now, live, need), o = q.o; if (q.man && X.told !== q.man) { X.told = q.man; this.leadLog(now, 'rearman', [q.man]); }
  if (!o) return;
  const self = o.id === me, foe = this.leadChaser(o);
  X.rear = { id: o.id, vol: false, self, t: r2(now), until: now + need.num + 0.5, num: need.num, gain: need.gain, f: q.f, foe: foe ? foe.id : 0, x: o.x, y: o.y };
  if (self) { S.self++; this.leadLog(now, 'selfrear', [need.gain]); T.cover = { who: 0, until: now + need.num }; T.peel = foe ? foe.id : 0; T.standTo = now + need.num; T.leaveTo = -1; T.safeTo = -1; this.say('rear', { who: 0, x: this.look.me.x, y: this.look.me.y }, now, 5); }      // 放棄自己對隊伍比較好：自己留下，其他人走
  else { S.pick++; D.once.push({ to: o.id, ids: [o.id], w: { k: 'cover', who: foe ? foe.id : 0, x: o.x, y: o.y, num: need.num, why: LINES.WHY_CODE[GAIN[need.gain]] } }); this.leadLog(now, 'pick', [o.id, need.num, need.gain].concat(q.f)); }
};
// 聽到「我斷後」：是回我那一聲問話的就記下來（mind-talk.js 的 hear 叫）
P.leadRear = function (m, now) { const D = this.cmd; if (!D || !D.on) return; const A = D.deal.ask; if (A && !A.vol && !D.deal.rear && m.who === this.look.me.id && m.from !== this.look.me.id && now - A.t < 4) { A.vol = m.from; D.dirty = true; } };
// 要不要救（leadJobs 分完工作之後叫：要知道誰是開場的、誰正在打）。回傳 { v 那個人, g 派誰去（null = 不救） }，沒有人要救回傳 null
P.leadDealSave = function (now, live, jobs, hit, can) {
  const D = this.cmd, X = D.deal, p = D.plan, S = this.stats.lead.deal, G = D.guess, gifts = !!this.heist();
  let v = null; if (p.id !== 'save' && p.id !== 'stall') { v = G.id === 'dive' ? live.find((o) => o.id === G.who) : null; if (!v) for (const o of live) if (o.hpf < WEAK && fresh(o) && (!v || o.hpf < v.hpf) && this.leadNearFoe(o) < 220) v = o; if (v && X.rear && X.rear.id === v.id) v = null; }
  if (!v) { X.save = null; return null; }
  let nF = 0, nP = 0; for (const id in D.board) { const e = D.board[id]; if (e.alive && e.conf >= LOST && hyp(e.x - v.x, e.y - v.y) < 200) nF++; } for (const o of live) if (o !== v && fresh(o) && o.hpf >= WEAK && hyp(o.x - v.x, o.y - v.y) < 150) nP++;
  const ok = (o) => o !== v && !o.me && !o.man && o.hpf >= 0.5 && fresh(o) && jobs[o.id].job !== 'open' && jobs[o.id].job !== 'rear' && !(hit.length === 1 && jobs[o.id].job === 'hit') && can(o, 'care', v.id) && this.leadNearFoe(o) > BUSY;
  let g = null, gd = 260, laden = false; for (const o of live) if (ok(o)) { const d = hyp(o.x - v.x, o.y - v.y); if (d < gd) { if (gifts && this.look.bags.has(o.id)) { laden = true; continue; } gd = d; g = o; } }
  const plain = !!D.mute && !!D.mute.deal, t = p.who ? D.board[p.who] : null, closing = !!t && t.alive && t.hp >= 0 && t.hp < LOWHP && (p.id === 'chase' || !!p.go), was = X.save && X.save.who === v.id ? X.save : null;
  let yes = false, why = '';
  if (plain) { if (!g) { X.save = null; return null; } yes = true; why = 'worth'; }      // 量測用：關掉取捨 = 第一批的做法（有人能去就派）
  else if (v.hpf < 0.15 && nF >= 2) why = 'gone';
  else if (!g) { if (laden) why = 'goal'; else if (nF && nP + 1 >= nF) { X.save = null; return null; } else why = 'late'; }      // 他身邊的人夠：不用另外派
  else if (nP + 2 < nF) why = 'cost';
  else if (closing && jobs[g.id].job === 'hit') why = 'busy';
  else { yes = true; why = v.key !== 0 ? 'worth' : 'even'; }
  if (was && !plain && now - was.t < KEEP && was.yes !== yes && (was.yes ? !!g : true)) { yes = was.yes; why = was.why; }      // 剛決定的事這幾秒不改口
  X.save = { who: v.id, yes, by: yes ? g.id : 0, why, t: was && was.yes === yes ? was.t : r2(now), n: [nP + 1, nF] };
  if (why === 'late') { if (!was || was.why !== 'late') S.late++; }      // 沒有人趕得到：不是選擇，指揮室看得到，但不寫進紀錄
  else if (!was || was.yes !== yes || was.why === 'late') { if (yes) S.save++; else S.leave++; S.why[why] = (S.why[why] || 0) + 1; this.leadLog(now, yes ? 'save' : 'leave', yes ? [v.id, g.id, why] : [v.id, why]); }
  return { v, g: yes ? g : null };
};
/*
 * 隊友這一邊：聽到指揮的「誰能斷後」「拖幾秒，換到什麼」「下次……」（mind-talk.js 的 hear 把帶 lead 的短句交到這裡）。
 * 斷後沿用 V0.35 掩護隊友的做法（T.cover、T.peel），另外記 T.standTo：這幾秒不因為打不贏就走（mind-chain.js 的 weigh）。
 * 走位、怎麼打還是他自己的事；被纏住、血太少、背著禮物就回「做不到」加原因。
 */
P.leadLine = function (K, m, now, at, alive) {
  const T = this.tm, me = this.look.me; if (K.id === 'review' || K.id === 'deputy') return { news: false }; if (m.from === me.id || this.crewNow(now).lead !== m.from) return null;
  const secs = clamp(Math.round(m.num || 5), 3, 8), f = (m.who && this.foes.get(m.who)) || this.T || this.near.find((q) => q.seen) || null;
  const stand = () => { T.cover = { who: m.from, until: now + secs }; T.peel = f && f.on ? f.id : 0; T.standTo = now + secs; T.leaveTo = -1; T.safeTo = -1; if (T.order && T.order.k === 'fall') T.order = null; this.planAt = 0; };
  if (K.id === 'whorear') {      // 自願：血夠、沒有背著禮物、眼前有敵人、估計站得住，而且現在開得了口
    if (!alive || this.helpless || this.muted || this.hpf <= 0.5 || this.load().n || !f || !f.on || !f.seen || f.d > 340 || T.sayAt - now > 0.5) return { news: false };
    const s = this.ch.s, r = this.ch.r1; if (!(s && r / Math.pow(Math.max(1, s.theirs), 1.7) > 0.55)) return { news: false };
    stand(); this.say('rear', { who: m.from, x: me.x, y: me.y }, now, 5); return { yes: true, news: true };
  }
  if (K.id === 'cover') {        // 被指定：做不到要說原因，指揮會換人
    if ((m.to && m.to !== me.id) || !alive) return null;
    const why = this.helpless ? 'busy' : this.hpf < 0.2 ? 'hp' : this.load().n ? 'gift' : ''; if (why) { this.reply('cant', m, now, { why: LINES.WHY_CODE[why] }); return { no: why, news: true }; }
    stand(); return { yes: true, news: true };
  }
  return null;
};

// ------------------------------------------------------------------ 六、學習
/*
 * 對這一隊敵人記三件事，都在 this.cmd.learn（指揮室的「學到的」直接讀）。換地圖的時候成績留著（還是同一隊敵人的話），習慣和禁用重來：
 *   plans   每一種計畫做完算一次成績：這段時間對方倒的比我們多 = 有效，我們倒的比較多 = 失敗（拖時間、撤退：沒有再賠人 = 有效）。
 *           同一種連續失敗兩次 → BAN 秒內改用 STYLE 寫的另一種打法；打同一個人失敗兩次 → AVOID 秒內先換別人。
 *   habits  敵人的習慣：親眼看到他血掉到 LOWHP% 以下之後那一秒往哪個方向離開；同一個方向兩次以上、而且占三分之二，就寫進計畫（leadPlan 的 cutoff、leadJobs 的 cut）。
 *   review  失敗之後一句話檢討（shared/lines.js 的 REVIEW），只說下次怎麼做，不說是誰的錯。
 */
P.leadLearn = function (now) {
  const D = this.cmd, L = D.learn, p = D.plan, S = D.score, st = this.stats.lead.learn, us = D.crew.filter(fresh), c0 = centre(us) || this.look.me;
  { const ids = Object.keys(D.board), key = ids.sort().join(','); if (key !== L.key) { if (L.key && key && !ids.some((id) => (',' + L.key + ',').indexOf(',' + id + ',') >= 0)) { L.plans = {}; L.tfail = {}; L.ban = {}; L.avoid = {}; L.habits = {}; L.foes = {}; L.all = { dirs: [0, 0, 0, 0], n: 0 }; } L.key = key; } }      // 換了一隊敵人：之前學的不算
  for (const k in L.avoid) if (now > L.avoid[k]) delete L.avoid[k];
  // ---- 敵人的習慣 ----
  for (const id in D.board) {
    const e = D.board[id], h = L.foes[id] || (L.foes[id] = { hp: 100, at: -1, x: 0, y: 0, dirs: [0, 0, 0, 0], n: 0 });
    if (!e.alive) { h.hp = 100; h.at = -1; continue; } if (h.at >= 0 && now - h.at > 2.6) h.at = -1; if (e.src !== 0 || now - e.t > 0.6 || e.hp < 0) continue;      // 只算親眼看到的
    if (h.at < 0) { if (e.hp < LOWHP && h.hp >= LOWHP) { h.at = now; h.x = e.x; h.y = e.y; } }
    else if (now - h.at >= 0.9) {
      const dx = e.x - h.x, dy = e.y - h.y; h.at = -1;
      if (hyp(dx, dy) > 55 && dx * (h.x - c0.x) + dy * (h.y - c0.y) > 0) {      // 是離開我們、不是衝過來
        const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0), A = L.all; h.dirs[d]++; h.n++; A.dirs[d]++; A.n++; st.fled++;
        if (h.dirs[d] >= 2 && h.dirs[d] * 3 >= h.n * 2 && L.habits[id] !== d) { L.habits[id] = d; st.habit++; this.leadLog(now, 'habit', [e.id, d]); }
        if (A.dirs[d] >= 3 && A.dirs[d] * 3 >= A.n * 2 && L.habits[0] !== d) { L.habits[0] = d; st.habit++; this.leadLog(now, 'habit', [0, d]); }      // 他們整隊都往同一邊跑（通常是他們的集合點）
      }
    }
    h.hp = e.hp;
  }
  // ---- 剛結束的計畫算成績（我下令的時候才算；當參謀的時候隊伍不是照我的計畫打的）----
  if (!D.on) L.cur = null; const c = L.cur;
  if (c && (!p || c.t !== p.t || now - c.seen > 2.6)) {
    L.cur = null; const du = L.falls.us - c.us, dt = L.falls.them - c.them, cut = now - c.seen > 2.6, secs = c.seen - c.at, active = c.id === 'chase' || c.go, dh = S && !cut ? S.hp - c.hp : 0;
    let v = 'even'; if (active) v = dt > du ? 'ok' : du > dt || (secs >= 3 && dh < -0.25) ? 'bad' : 'even'; else if (c.id === 'stall' || c.id === 'save') v = du > dt ? 'bad' : secs >= 2 ? 'ok' : 'even'; else v = du > dt ? 'bad' : 'even';
    if (v !== 'even' && (secs >= JUDGE || du || dt)) {
      const R = L.plans[c.id] || (L.plans[c.id] = { n: 0, ok: 0, bad: 0, streak: 0 }); R.n++; R[v]++; R.streak = v === 'bad' ? R.streak + 1 : 0; st[v]++; this.leadLog(now, 'judge', [c.id, v, c.who]);
      if (c.who) { const tb = D.board[c.who], dead = !tb || !tb.alive; if (v === 'bad' && !dead) { L.tfail[c.who] = (L.tfail[c.who] || 0) + 1; if (L.tfail[c.who] >= 2) { L.tfail[c.who] = 0; L.avoid[c.who] = now + AVOID; st.avoid++; this.leadLog(now, 'avoid', [c.who]); } } else delete L.tfail[c.who]; }
      if (R.streak >= 2 && !L.ban[c.id]) {      // 失敗兩次就換打法
        let alt = STYLE[c.id] || 'setup'; if (!this.leadCanWait() && (alt === 'stall' || alt === 'save')) alt = 'chase';
        if (alt !== c.id) { R.streak = 0; delete L.ban[alt]; L.ban[c.id] = { until: now + BAN, alt }; st.ban++; this.leadLog(now, 'ban', [c.id, alt]); D.dirty = true; D.big = true; }
      }
      if (v === 'bad' && now - Math.max(L.reviewAt, L.reviewTry) > SAYREVIEW && !(D.mute && (D.mute.all || D.mute.learn))) {      // 一句話檢討：只說下次怎麼做
        const k = c.id === 'chase' ? (c.far ? 'deep' : c.pals >= 2 ? 'lone' : 'other') : active ? (c.pos < -0.2 ? 'close' : c.key < -0.2 ? 'cd' : c.pals >= 2 ? 'lone' : 'other') : c.id === 'setup' ? 'close' : c.id === 'stall' || c.id === 'save' ? 'early' : 'other', n = LINES.REVIEW_ID.indexOf(k);
        L.reviewTry = now; D.once.push({ line: 'review', t: now, w: { k: 'review', who: 0, x: c0.x, y: c0.y, num: n } });      // 等要緊的話說完才說（leadSend）；說出口才記
      }
    }
  }
  if (p && !L.cur && D.on) {
    let pals = 0; if (p.who) { const t = D.board[p.who]; if (t) for (const id in D.board) { const g = D.board[id]; if (g !== t && g.alive && g.conf >= LOST && hyp(g.x - t.x, g.y - t.y) < 200) pals++; } }
    L.cur = { id: p.id, who: p.who || 0, go: !!p.go, t: p.t, at: now, seen: now, us: L.falls.us, them: L.falls.them, hp: S ? S.hp : 0, pos: S ? S.pos : 0, key: S ? S.key : 0, pals, x: c0.x, y: c0.y, far: false };
  }
  if (L.cur) { L.cur.seen = now; if (hyp(c0.x - L.cur.x, c0.y - L.cur.y) > LEASH * 0.75) L.cur.far = true; }
};

// ------------------------------------------------------------------ 四、下令
// 一次送一道，兩道之間隔 GAP。內容是自己知道的：對象（敵人或隊友的編號）、地點、只對誰說
P.leadSend = function (now) {
  // once：只說一次的。問誰能斷後、指定斷後排在最前面；檢討等別的都說完才說，等超過 6 秒就不說了
  const D = this.cmd, X = D.deal, i = D.once.findIndex((e) => e.line !== 'review'), q = i >= 0 ? D.once.splice(i, 1)[0] : D.pend.length ? D.pend.shift() : D.once.shift(), m = this.look.me, w = q.w, S = this.stats.lead; if (!this.hand.order) return;
  if (q.line === 'review' && now - q.t > 6) return; if (!q.line && q.to && w.k !== 'cover' && ((X.rear && X.rear.id === q.to) || (X.ask && X.ask.vol === q.to))) return;      // 他正在斷後（或剛說要留下）：排在前面的舊指令不送了
  const o = { k: CODE[w.k], sure: 1, who: w.who || 0, x: Math.round(w.x), y: Math.round(w.y), mx: m.x, my: m.y, hp: Math.round(this.hpf * 100) }; if (q.to) o.to = q.to; if (w.num) o.num = w.num; if (w.why) o.why = w.why; let n = 0; for (const f of this.near) if (f.seen && f.d < 260) n++; o.n = n;
  this.hand.order(o); D.sendAt = now + GAP;
  if (q.line) {      // 問話和檢討不是指令：不記在誰身上
    if (q.line === 'whorear' && X.ask) { X.ask.sent = now; D.at = Math.min(D.at, now + ASKREAR + 0.02); }
    if (q.line === 'review') { const L = D.learn; L.review = w.num; L.reviewAt = now; S.learn.review++; this.leadLog(now, 'review', [w.num]); }
    this.note('out', Object.assign({ from: m.id }, o), now); return;
  }
  S.sent += q.ids.length; S.kind[w.k] = (S.kind[w.k] || 0) + q.ids.length;
  for (const id of q.ids) D.orders[id] = { k: w.k, who: w.who || 0, x: o.x, y: o.y, t: r2(now), until: r2(now + (w.k === 'cover' ? w.num : HOLD)), st: w.k === 'care' ? -1 : 0, why: 0, num: 0, secs: w.k === 'cover' ? w.num : 0, gain: w.k === 'cover' ? w.why : 0, all: !q.to };      // 照顧他是情報、不是指令：聽到的人不用回（st -1）
  this.note('out', Object.assign({ from: m.id }, o), now); this.leadLog(now, 'order', [w.k, q.to, w.who || 0, areaOf(this.look.map, w.x, w.y)]);
};
// 隊友的回覆（收到／差幾秒／做不到）：記在那個人身上。做不到 → 這一道先不再下，馬上重排
P.leadHear = function (K, m, now) {
  const D = this.cmd, me = this.look.me.id; if (!D.on || m.who !== me) return null; const q = D.orders[m.from], k = KINDS[m.re]; if (!q || !k || k.id !== q.k || q.st === 3) return null; const S = this.stats.lead;
  if (K.id === 'cant') { q.st = 3; q.why = m.why || 0; S.cant++; const w = WHY_ID[m.why] || 'other'; S.why[w] = (S.why[w] || 0) + 1; D.no[m.from + ':' + q.k + ':' + (q.who || 0)] = now + NOPE; D.dirty = true; D.big = true; if (q.k === 'cover') { const X = D.deal; X.skip[m.from] = now + NOPE; if (X.rear && X.rear.id === m.from) X.rear = null; S.deal.no++; this.leadLog(now, 'rearno', [m.from, m.why || 0]); } else this.leadLog(now, 'cant', [m.from, q.k, m.why || 0]); return { news: false }; }
  if (q.st > 0) return null; if (K.id === 'late') { q.st = 2; q.num = m.num || 1; S.late++; } else { q.st = 1; S.aye++; } return { news: false };
};
// 有人倒下：大事，馬上重想（mind-talk.js 的 teamFallen 叫）
P.leadFallen = function (e, now) {
  const D = this.cmd; if (!D) return; const r = this.look.roster[e[1]], m = this.look.me; if (D.learn && r && !r.npc && !r.owner && r.team >= 0) { if (r.team === m.team) D.learn.falls.us++; else D.learn.falls.them++; }      // 六、學習：這段時間誰倒得多
  if (!D.role) return; D.dirty = true; D.big = true; delete D.orders[e[1]]; if (D.learn && D.learn.cur && e[1] === D.chief && e[1] !== m.id) D.learn.cur.us++;      // 我代理的時候：主導的指揮倒下不算在我這個計畫的成績上
};
// ------------------------------------------------------------------ 七、權責
/*
 * 誰說了算（server/orders.js 的 chair() 管「能不能下指令」，這裡管「我現在是什麼身分、該做什麼」）。this.cmd.role：
 *   lead   隊長：沒有真人隊長的時候由指揮下令（前面六段）。真人隊友不必照做，也不會被點名；他已經打起來、那裡人數不輸，計畫就改成跟他一起打（leadMen）
 *   staff  參謀：隊上有真人隊長。局勢、計畫照樣一秒想一次，但是一道指令都不下，只說建議（建議集火他／先靠攏／退到這裡／這波先撤）和情報（局勢變了、對方的打算）；
 *          夢魘隊友聽到建議不會照做（他們聽真人隊長的），真人看得到那句話和地圖上的記號
 *   intel  情報：同隊另一位指揮先到，由他主導。我只維持局勢圖：看出對方的打算就說、定時報一個大家最久沒聽到的敵人位置（有人問「誰看得到他」，和其他隊友一樣看得到就答）。主導的倒下時由我接手
 *   vice   暫代：主導的指揮倒下了、隊上沒有別的指揮。每個夢魘照自己的利害判斷有多完整（leadGrasp：敵人裡知道幾個的位置、隊友裡知道幾個的狀況、自己還撐不撐得住）等一小段時間，
 *          越完整等越短，所以最完整的那個先說「我暫代」；伺服器只認第一個。指揮一回來就交還（說「指揮交還」）
 * 計畫不中斷（leadInherit）：接手的人（暫代的、回來的指揮）沒辦法讀別人的腦，接的是「大家都聽到的最後幾道指令」：集火誰、守哪裡、是不是在撤。
 *   接手後先照那個計畫和目標做滿 KEEP 秒，已經下過的指令不重下（不改口）；之後才照自己的判斷。
 */
const VICE_WAIT = 0.4, VICE_SPAN = 1.4;      // 指揮倒下之後等多久才說「我暫代」：0.4 秒 +（1 − 完整度）× 1.4 秒
const ADVISE = 6;               // 參謀：兩句建議之間至少隔幾秒
const TELL = 8;                 // 情報（局勢、對方的打算）：同一種幾秒說一次
const INTEL = 5;                // 負責情報的指揮：幾秒主動報一個敵人的位置
const ADV_OF = { hit: 'adv_hit', join: 'adv_join', hold: 'adv_hold', out: 'adv_out' };
const SIT = ['', 'adv', 'even', 'behind', 'lost'], INTENT = ['', 'dive', 'flank', 'wait', 'push'];
const MANNEAR = 170;            // 真人離敵人多近算「他在打那個人」

P.leadRole = function (now) {
  const D = this.cmd, T = this.tm, m = this.look.me; if (!T.on || !T.deal || !this.hand.lead || !this.look.mode.teams || this.look.mode.ctf) return '';      // 奪旗（V0.69）：分工照旗子在哪裡自己算，指揮邏輯不下令
  const want = !D.never && (D.force || !!(m.c && m.c.command));
  if (want !== D.asked) { D.asked = want; this.hand.lead(want); T.crewAt = -9; }
  const crew = this.crewNow(now); D.chief = crew.chief || 0; D.cap = crew.cap || 0;
  if (!want) return this.leadVice(now, crew);
  if (!crew.chief) return '';                                   // 還沒報到
  if (crew.cap) return crew.chief === m.id ? 'staff' : 'intel';
  return crew.lead === m.id ? 'lead' : 'intel';                 // 主導的倒下、輪到我這個後到的指揮：一樣是 lead（D.chief 不是我 = 代理）
};
// 我的利害判斷有多完整（0 ~ 1）：敵人裡知道幾個現在的狀況占六成（親眼看到的、已經倒下的算一個；只是聽隊友說位置的算半個——不知道他的血量和招），隊友裡知道幾個的狀況占三成，自己還撐得住占一成
P.leadGrasp = function (now) {
  const L = this.look, m = L.me, T = this.tm, back = L.mode.respawn || CFG.RESPAWN_TIME; let foes = 0, known = 0, mates = 0, up = 0;
  for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || !(r.team >= 0)) continue; const fell = T.fell[id], down = fell !== undefined && now - fell < back, t = L.tracks.get(r.id);
    if (r.team !== m.team) { foes++; const q = T.intel[id]; if (down || (t && t.alive && now - t.t < 4)) known++; else if (q && now - q.t < 4) known += 0.5; }
    else if (!down) { mates++; const h = T.heard[id]; if ((t && t.alive && now - t.t < 4) || (h && now - h.t < 6)) up++; }
  }
  return clamp(0.6 * (foes ? known / foes : 1) + 0.3 * (mates ? up / mates : 1) + (this.hpf > 0.3 ? 0.1 : 0), 0, 1);
};
// 一般的夢魘：指揮倒下了要不要暫代
P.leadVice = function (now, crew) {
  const D = this.cmd, T = this.tm, L = this.look, m = L.me, V = D.vice, chief = crew.chief;
  if (!chief || crew.cap) { V.at = 0; V.on = false; return ''; }
  if (crew.lead === m.id) { if (!V.on) { V.on = true; V.t = now; this.leadStats().duty.vice++; D.once.unshift({ line: 'deputy', w: { k: 'deputy', who: chief, x: m.x, y: m.y } }); this.leadLog(now, 'vice', [chief, Math.round(this.leadGrasp(now) * 100)]); } V.at = 0; return 'vice'; }
  if (V.on) { V.on = false; if (crew.lead === chief && m.alive) { this.leadStats().duty.back++; this.leadMust('handback', { who: chief, x: m.x, y: m.y }, now, 4); this.leadLog(now, 'handback', [chief]); } }      // 指揮回來了
  if (crew.lead !== chief) { V.at = 0; return ''; }             // 已經有人代了
  const back = L.mode.respawn || CFG.RESPAWN_TIME, fell = T.fell[chief], t = L.tracks.get(chief), h = T.heard[chief];
  const down = fell !== undefined && now - fell < back + 0.4 && !(t && t.alive && t.t > fell + 0.5) && !(h && h.t > fell + 0.5);
  if (!down || !m.alive) { V.at = 0; return ''; }
  if (!V.at) V.at = now + VICE_WAIT + (1 - this.leadGrasp(now)) * VICE_SPAN + (m.id % 7) * 0.02;
  else if (now >= V.at) { this.hand.lead(true, true); T.crewAt = -9; V.at = now + 0.8; }      // 報上去：伺服器只認第一個，下一次看 crew.lead 是不是我
  return '';
};
// 一定要讓隊友聽到的話（我暫代、指揮交還）：說話要排隊，排了 1.2 秒沒輪到就會被丟掉，所以沒說出口就再排一次，到期限為止
P.leadMust = function (id, o, now, secs) { const D = this.cmd; (D.must || (D.must = [])).push({ id, o, until: now + secs, n: (this.stats.say || {})[id] || 0, at: -9 }); };
P.leadMustTick = function (now) {
  const D = this.cmd, M = D.must; if (!M || !M.length) return; const said = this.stats.say || {};
  for (let i = M.length - 1; i >= 0; i--) { const q = M[i]; if ((said[q.id] || 0) > q.n || now > q.until) { M.splice(i, 1); continue; } if (now - q.at >= 1.25) { q.at = now; delete this.tm.said[q.id + (q.o.who || 0)]; this.say(q.id, Object.assign({}, q.o), now, 0); } }
};
// 接手：接著大家都聽到的最後幾道指令做（T.said1，mind-order.js 的 hearOrder 記的）。回傳有沒有接到
P.leadInherit = function (now) {
  const D = this.cmd, H = this.tm.said1 || {}, me = this.look.me.id, S = this.leadStats().duty; let last = null, hit = null, fall = null, hold = null, fol = null;
  for (const k in H) { const q = H[k]; if (q.by === me || now - q.t >= HOLD + 3) continue; if (!last || q.t > last.t) last = q; if (q.k === 'strike' && (!hit || q.t > hit.t)) hit = q; else if (q.k === 'fall' && (!fall || q.t > fall.t)) fall = q; else if (q.k === 'hold' && (!hold || q.t > hold.t)) hold = q; else if (q.k === 'follow' && (!fol || q.t > fol.t)) fol = q; }
  if (!last) return false; const c = centre(D.crew.filter(fresh)) || this.look.me, e = hit ? D.board[hit.who] : null; let p = null;
  if (fall && (!hit || fall.t >= hit.t)) p = { id: this.heist() ? 'goal' : 'save', who: 0, x: fall.x, y: fall.y, steps: [['allout'], ['nofight'], ['regroup']], out: ['even'] };
  else if (hit && e && e.alive) { const id = D.state === 'adv' ? 'chase' : 'setup'; p = { id, go: id === 'setup', who: hit.who, x: e.conf >= LOST ? e.x : hit.x, y: e.conf >= LOST ? e.y : hit.y, steps: id === 'chase' ? [['focus', hit.who], ['next'], ['leash', LEASH]] : [['strike', hit.who], ['next'], ['regroup']], out: [id === 'chase' ? 'lose1' : 'outnum'] }; }
  else if (hold) p = { id: 'stall', who: 0, x: hold.x, y: hold.y, steps: [['fallto'], ['holdfor', 0], ['regroup']], out: ['even'] };
  else if (fol) p = { id: 'setup', go: false, who: 0, x: c.x, y: c.y, steps: [['close'], ['waitgap'], ['strikeall']], out: ['outnum'] };
  if (!p) return false;
  p.why = ['inherit']; p.t = r2(now); p.jobs = {}; p.area = areaOf(this.look.map, p.x, p.y); p.swap = false; D.plan = p; D.planAt = now; D.big = false; D.firm = now + KEEP; D.learn.cur = null; D.alt = { id: BACKUP[p.id], when: p.out };      // firm：接手後這幾秒，指揮倒下這件事不算「大事」（計畫不中斷）；變成敗勢還是會馬上撤
  for (const k in H) { const q = H[k]; if (q.by === me || now - q.t >= HOLD) continue; const put = (id) => { const cur = D.orders[id]; if (id !== me && (!cur || cur.t < q.t)) D.orders[id] = { k: q.k, who: q.who || 0, x: q.x, y: q.y, t: r2(q.t), until: r2(q.t + HOLD), st: 0, why: 0, num: 0, secs: 0, gain: 0, all: !q.to, from: q.by }; }; if (q.to) put(q.to); else for (const o of D.crew) if (!o.me && o.alive) put(o.id); }      // 已經下過的不重下
  S.inherit++; this.leadLog(now, 'inherit', [last.by, p.id, p.who || 0]); return true;
};
// 真人隊友在做什麼（不必服從，所以看他的行動）：他正在打誰。回傳 { 敵人編號: 真人編號 }
P.leadMen = function () {
  const D = this.cmd, out = {}; for (const o of D.crew) { if (!o.man || !o.alive || o.age > 2.5) continue; let b = null, bd = MANNEAR; for (const id in D.board) { const e = D.board[id]; if (!e.alive || e.conf < 0.5) continue; const d = hyp(e.x - o.x, e.y - o.y); if (d < bd) { bd = d; b = e; } } if (b) out[b.id] = o.id; }
  return out;
};
// 參謀：計畫變了才說一句建議；局勢變成不利、看出對方的打算，說一聲
P.leadAdvise = function (now) {
  const D = this.cmd, p = D.plan, A = D.adv, S = this.leadStats().duty, said = this.stats.say || {}; if (!p || (D.mute && D.mute.all)) return;
  if (A.wait) { const w = A.wait; if ((said[w.id] || 0) > w.n) { A.wait = null; if (w.kind === 'adv') { A.key = w.key; A.at = now; S.advise++; this.leadLog(now, 'advise', [w.job, w.who]); } else if (w.kind === 'sit') { A.state = w.key; A.stateAt = now; S.sit++; } else { A.guess = w.key; A.guessAt = now; S.intent++; } } else if (now - w.t > 1.6) A.wait = null; else return; }      // 排隊的話要說出口才算（過 1.2 秒沒輪到就不說了）
  const job = p.who && (p.id === 'chase' || p.go) ? 'hit' : p.id === 'save' ? 'out' : p.id === 'stall' ? 'hold' : p.id === 'setup' ? 'join' : '', key = job + ':' + (p.who || 0), ask = (id, o, w) => { delete this.tm.said[id + (o.who || 0)]; if (this.say(id, o, now, 0)) A.wait = Object.assign({ id, n: said[id] || 0, t: now }, w); };
  if (job && key !== A.key && now - A.at >= ADVISE && now - D.planAt >= 0.9) return ask(ADV_OF[job], { who: job === 'hit' ? p.who : 0, x: Math.round(p.x), y: Math.round(p.y) }, { kind: 'adv', key, job, who: p.who || 0 });
  if (D.state !== A.state && D.state !== 'even' && now - A.stateAt >= TELL) return ask('sit', { num: SIT.indexOf(D.state), x: Math.round(this.look.me.x), y: Math.round(this.look.me.y) }, { kind: 'sit', key: D.state });
  this.leadTell(now, ask);
};
// 情報：對方的打算（參謀和負責情報的指揮都會說）
P.leadTell = function (now, ask) {
  const D = this.cmd, A = D.adv, g = D.guess, key = g.id + ':' + (g.who || 0); if (!g.id || key === A.guess || now - A.guessAt < TELL) return false;
  const e = g.who ? D.board[g.who] : null; ask('intent', { num: INTENT.indexOf(g.id), who: g.id === 'flank' ? g.who : 0, x: Math.round(e ? e.x : this.look.me.x), y: Math.round(e ? e.y : this.look.me.y) }, { kind: 'intent', key }); return true;
};
// 負責情報的指揮：對方的打算、大家最久沒聽到位置的敵人（我自己看得到的才報）
P.leadIntel = function (now) {
  const D = this.cmd, A = D.adv, S = this.leadStats().duty, said = this.stats.say || {}, T = this.tm; if (D.mute && D.mute.all) return;
  if (A.wait) { const w = A.wait; if ((said[w.id] || 0) > w.n) { A.wait = null; A.guess = w.key; A.guessAt = now; S.intent++; } else if (now - w.t > 1.6) A.wait = null; else return; }
  if (this.leadTell(now, (id, o, w) => { delete T.said[id + (o.who || 0)]; if (this.say(id, o, now, 0)) A.wait = Object.assign({ id, n: said[id] || 0, t: now }, w); })) return;
  if (now - A.intelAt < INTEL) return; let b = null;
  for (const id in D.board) { const e = D.board[id], f = this.foes.get(e.id); if (!e.alive || e.src !== 0 || now - e.t > 0.8 || !f || !f.on || !f.seen) continue; const q = T.intel[id], at = Math.max(T.said['spot' + e.id] || -99, q && !q.own ? q.t : -99); if (now - at > INTEL && (!b || at < b.at)) b = { e, at }; }
  if (b && this.say('spot', { who: b.e.id, x: b.e.x, y: b.e.y }, now, INTEL)) { A.intelAt = now; S.intel++; }
};
// 樂團指揮這一類：站在台上（或正要走去登台）的時候不能走，不排他去打人、開場
P.leadStaged = function (now) { if (!this.isLead || !this.isLead()) return false; const mp = this.look.hud.mp; return !!mp && (mp[0] >= 0 || (!!this.stagePt && now < (this.stageGo || 0))); };

// 自己照自己的計畫做：和隊友收到指令走同一條路（mind-order.js 的 obey），只是不用說出口。會白白送死就照自己的判斷
P.leadSelf = function (now) {
  const D = this.cmd, T = this.tm, w = D.mine, O = T.order, me = this.look.me.id;
  if (this.leadStaged(now)) { if (O && O.by === me) T.order = null; return; }      // 站在台上（或正要去登台）：演奏的事歸 mind-band.js
  if (!w) { if (O && O.by === me) T.order = null; return; }
  if (O && O.by === me && O.k === w.k && O.who === w.who && hyp(O.x - w.x, O.y - w.y) < 120 && now < O.until - 0.5) return;
  const N = { id: 0, k: w.k, by: me, who: w.who, x: w.x, y: w.y, mx: this.look.me.x, my: this.look.me.y, t: now, until: now + HOLD, soft: now + HOLD, one: true, said: true, force: false, lead: true };
  if (this.doomed(N, now)) { if (O && O.by === me) T.order = null; return; }
  if (w.k === 'fall') T.safeTo = now + 6; T.order = N; this.planAt = 0;
};

module.exports = { EVERY, KEEP, PLANS, BACKUP, MAIN, CUT, LEASH, REACH, ASKREAR, REARGAP, BAN, AVOID, STYLE, LOWHP, VICE_WAIT, VICE_SPAN, ADVISE, TELL, INTEL };
