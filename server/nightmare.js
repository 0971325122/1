'use strict';
/*
 * PIXEL ARENA V0.32 - 電腦難度「夢魘」的外殼
 *
 * 夢魘和真人一樣坐在螢幕前面：這個外殼幫它開一個「螢幕」（server/senses.js）和一副「鍵盤滑鼠」（下面的 hand），
 * 大腦（server/mind.js）只拿得到這兩樣，碰不到房間，也碰不到任何玩家物件。整個夢魘只有這個檔案認得房間。
 *
 *   螢幕：把自己接在 room.broadcast() 上，收到的封包和真人的瀏覽器一模一樣（該藏的伺服器已經藏好），再由 senses.js 裁成畫面看得到的部分。
 *   鍵盤滑鼠：onInput / onSwitch / onReload / onUse / onPick，和真人送來的訊息走同一條路，伺服器照一般規則檢查。
 *
 * 思考怎麼錯開（一刻 = 1/30 秒）：
 *   - 每個夢魘一秒想 15 次，一半的人排在單數刻、一半排在雙數刻（照進房間的先後輪流排）；中間那一刻只把原來的決定繼續按下去。
 *   - 旁邊沒有人、也沒有任何危險的時候減半（一秒 7 次多），看到人、聽到聲音馬上恢復。
 *   - 選目標 0.15 秒一次、計畫大約 0.25 秒一次，每個人的間隔差一點點，不會一直撞在同一刻。
 *   - 比較重的工作（尋路）整個房間共用一個輪流表（Turns），每一刻最多做一件，其他的排隊。
 *   - 單機：畫完一幀、下一幀還沒開始的空檔就先把下一刻想好（early；瀏覽器空閒的時候由 public/js/solo.js 一次叫一個人想，
 *     沒有空檔就由 server/local.js 攤在沒有模擬的那一幀），手指等到那一刻才動。看到的還是上一個畫面，所以做的決定一模一樣。
 *   - 單機的裝置真的跟不上（畫面一直掉格）：每個夢魘改成一秒想 7.5 次，中間那一次只看出手的時機（ease）。工作少掉將近四成，對困難的勝率只少一點點。
 */
const Edge = require('./edge.js');
const Senses = require('./senses.js');
const { Radio } = require('./radio.js');
const { Mind } = require('./mind.js');
const CFG = require('../shared/config.js');
const LINES = require('../shared/lines.js');

// 重的工作輪流做：每一刻只有排在最前面的那一個可以做。只記得幾號在排隊，沒有任何遊戲資訊（也不留著別人的大腦）
class Turns {
  constructor() { this.tick = -1; this.q = []; this.seats = 0; this.mTick = -1; this.mq = []; }
  seat() { return this.seats++; }                                             // 進房間的先後：決定排在單數刻還是雙數刻
  take(who, tick) {
    let e = this.q.find((o) => o.who === who); if (!e) { e = { who, at: tick }; this.q.push(e); } else e.at = tick;
    if (this.tick === tick) return false;
    while (this.q.length && this.q[0].at < tick - 2) this.q.shift();           // 排到一半死了、離開了
    if (this.q[0] !== e) return false;
    this.q.shift(); this.tick = tick; return true;
  }
  // 推理模式（server/mind-reason.js）：整個房間同一刻只有一名夢魘在推理。和上面的重工作分開排，一樣是排隊輪流、每一刻一小段
  muse(who, tick) {
    let e = this.mq.find((o) => o.who === who); if (!e) { e = { who, at: tick }; this.mq.push(e); } else e.at = tick;
    if (this.mTick === tick) return false;
    while (this.mq.length && this.mq[0].at < tick - 2) this.mq.shift();
    if (this.mq[0] !== e) return false;
    this.mq.shift(); this.mTick = tick; return true;
  }
}
const turnsOf = new WeakMap();
// 一條自己的亂數。大腦、眼睛各用各的，也和房間的分開：眼睛一收到開槍聲就會抽（聲音的位置聽不準），大腦要晚一點才聽得到——
// 共用一條的話，還沒聽到的事會先推動大腦之後抽到的數字
const stream = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function makeNightmare(room, p, rnd) {
  const own = () => stream((rnd || Math.random)() * 4294967296);
  let turns = turnsOf.get(room); if (!turns) { turns = new Turns(); turnsOf.set(room, turns); }
  const eye = Senses.open(p.id, { map: room.map.id, mapOf: () => room.map, mode: room.mode, rnd: own(), beat: turns.seat() });
  const radio = room.radio || (room.radio = new Radio(room)); radio.join(p);      // V0.35：跟隊友說話的線路（server/radio.js；沒有隊友的模式什麼都不會送）
  let seq = p.ack || 0, fresh = false, ready = false;
  const todo = [];                                                 // 想好了、還沒按下去的
  const TAU = Math.PI * 2, hand = {
    send(bits, aim, d) {
      let a = aim % TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
      eye.look.aim = a; eye.look.aimD = d || 0;                    // 鏡頭會往準心的方向偏
      const msg = [++seq, bits & CFG.IN_MAX, Math.round(a * 1000) / 1000, Math.max(0, Math.min(2000, Math.round(d || 0)))];
      todo.push(() => { if (room.tk) msg[1] = Edge.wary(room, p, msg[1], msg[2], msg[3]); if ((p.car || (p.air && p.air.cab)) && room.carDrive) msg[1] = room.carDrive(p, msg[1], undefined, msg[2]); room.onInput(p, msg); });      // carDrive（V0.64）：開車的時候，要走的方向換成油門和轉向；沒有要走就把車頭轉向準心      // Edge（V0.60）：手指按下去之前看一眼，不自己衝下塔
    },
    weapon(i) { todo.push(() => room.onSwitch(p, i)); }, reload() { todo.push(() => room.onReload(p)); },
    use(i) { todo.push(() => room.onUse(p, i)); }, cut() { todo.push(() => room.onUse(p)); }, pick(i) { todo.push(() => { if (room.onPick) room.onPick(p, i); }); },
    say(m) { todo.push(() => radio.post(p, m)); },                // 說一句話：和按鍵一樣，等輪到的那一刻才說出去
    // V0.42：隊上誰是真人、隊長是誰（記分板和 HUD 上看得到的）；把現在做得出來的戰術報上去（變成隊長輪盤上的選項、給真人的建議）
    team() { return room.orders ? room.orders.crewOf(p) : { men: [], cap: 0 }; },
    // V0.49：看出一個真人隊友實際的打法（server/mind-man.js）：房間記著，下一局補電腦的時候照這個算他
    style(id, main) { todo.push(() => { for (const q of room.players.values()) if (q.id === id) (room.manStyle || (room.manStyle = new Map())).set(q.sid, main); }); },
    offer(list) { if (room.orders) todo.push(() => room.orders.offer(p, list)); },
    // 指揮型角色：報上「我是指揮」（先到的主導；有真人隊長的時候不算數），以及對隊友下指令——和說話一樣，等輪到的那一刻才送出去（server/mind-lead.js）
    lead(on, vice) { if (room.orders) todo.push(() => room.orders.claim(p, on, vice)); },      // vice：指揮倒下，我這個一般的夢魘先暫代（權責）
    order(m) { if (room.orders) todo.push(() => room.orders.bid(p, m)); }
  };
  // 接上螢幕。中途換成夢魘的電腦（單機換難度）要把「有變才送」的清單整份重送一次
  p.socket = { id: p.sid, emit(name, data) { if (name === 's') { try { eye.feed(data, radio.take(p, data.t)); fresh = true; } catch (e) { bot.stats.errors = (bot.stats.errors || 0) + 1; bot.lastError = e; } } } };      // 眼睛出錯也一樣，不能讓整個房間停下來
  p.itVer = 0; p.fxVer = 0; p.stVer = 0; if ('hgSig' in p) p.hgSig = null; room.rosterDirty = true;
  const mind = new Mind({ look: eye.look, hand, rnd: own(), turns, lo: p.lo });
  const think = () => {
    try { mind.tick(); } catch (e) {
      // 大腦出錯不能拖垮整個房間：放開按鍵、記下來（自動測試會檢查 errors 是 0）
      mind.stats.errors = (mind.stats.errors || 0) + 1; bot.lastError = e;
      try { mind.reset(); } catch (e2) { /* 連重設都不行就先站著 */ }
      hand.send(0, eye.look.aim || 0, 100);
    }
  };
  const bot = {
    p, level: 'nightmare', L: { id: 'nightmare' }, stats: mind.stats, mind,
    get ready() { return ready || !fresh; },           // 下一刻已經想好了（或是還沒看到畫面，沒有東西可以想）
    early() { if (fresh && !ready) { ready = true; think(); } },
    tick() {
      if (!fresh) return;                              // 還沒看到第一個畫面
      if (!ready) think();
      ready = false;
      for (let i = 0; i < todo.length; i++) todo[i]();      // 指令聽到的那一刻就回答、就動，沒有另外的等待（V0.42：0.2 秒傳到＋最多兩刻）
      todo.length = 0;
    },
    mute(on) { radio.mute(p, on); mind.tm.deal = !on; },      // 不說、不聽、也沒有事先講好的分工（量「有沒有交流」差多少的時候用，tools/bots.js 的 team）
    /*
     * 關掉一部分（量每一樣各有多少用，tools/bots.js 的 team）：talk = 只有第一批的交流；nocall = 沒有特殊呼叫；no = 不用這幾套戰術（代號陣列）；only = 只用這幾套；
     * deaf = 照樣喊，但是聽到、看到這幾種的時候不照做（shared/lines.js 的 id）
     */
    limit(o) {
      if (o.reason) { const skip = {}; for (const k of o.reason.slice(1)) skip[k] = true; bot.reason(o.reason[0] !== 'off', o.reason[0] === 'shadow', skip); }      // reason:off = 關掉推理模式；reason:shadow = 照樣推理、但是結論不拿來用；reason:on/trap/hunt = 開著，但是這幾個地方不照結論改（量測用，名字見 mind-reason.js 的 skip）
      const T = mind.tm, all = LINES.PLAYS.slice(1).map((q) => q.id); T.noCall = !!(o.talk || o.nocall); T.deaf = o.deaf ? new Set(o.deaf) : o.talk ? new Set(['regroup']) : null; T.noRole = !!(o.talk || o.norole); if (T.noRole) { T.job = null; T.post = null; T.crewL = []; } if (o.rk) for (const q of o.rk) { const [k, v] = q.split('='); T.rk[k] = +v; }
      T.tryOff = o.only ? new Set(o.only) : null; T.noPlay = new Set(o.talk ? all : o.only ? all.filter((id) => o.only.indexOf(id) < 0) : o.no || []);
    },
    lead(on, mute, never) { mind.cmd.force = !!on; mind.cmd.mute = on && mute ? mute : null; mind.cmd.never = !!never; },      // never：指揮型角色也不指揮（量「只會放技能、不會下令」的版本，tools/bots.js 的 +nocmd）             // 讓這個夢魘暫代指揮（現在還沒有指揮型角色：量測用 tools/bots.js 的 +cmd，試看用思維顯示的「指揮室」）
    reason(on, shadow, skip) { mind.rs.on = !!on; mind.rs.shadow = !!shadow; mind.rs.skip = skip || {}; if (!on) { mind.rs.cur = null; mind.rs.wait = null; mind.rs.hold = {}; } },      // 推理模式的開關（量「有沒有推理」差多少的時候用，tools/bots-reason.js）
    ease(on) { mind.slack = !!on; },                 // 裝置跟不上：少想一點（server/local.js 決定；只看裝置快慢，每個夢魘都一樣）
    hurt() { /* 被誰打到由畫面上的 hit 事件知道 */ }
  };
  return bot;
}

module.exports = { makeNightmare, Turns };
