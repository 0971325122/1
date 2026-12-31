'use strict';
/*
 * PIXEL ARENA V0.64 - 角色「獵犬」（正子腦步兵戰車 A-01）用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料、武器資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js（vehicle、frontArmor、positronic、三個技能）
 * 和 shared/weapons.js（武器的 spool、missile）。這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，
 * room.js 在固定的幾個地方呼叫它們（找「V0.64」就看得到每一個接點）。
 *
 * ── 車輛 ────────────────────────────────────────────────────
 *   移動的算法在 shared/map.js 的 stepCar（伺服器和瀏覽器的移動預測共用）。玩家身上：p.ch 車頭方向、p.cvx / p.cvy 速度。
 *   p.car = 有 vehicle 的角色才有：
 *     { boost 全速到什麼時候, boostAt 全速的冷卻, door 後門 0 關著／1 正在開／2 開著／3 正在關, doorT 開關到什麼時候做完, riders [乘客的編號…],
 *       smk 煙霧彈剩幾顆, smkAt 下一顆最快什麼時候, lock 飛彈的鎖定 { q, qsid, t0, on 最後一次指著他, got }, mAt 飛彈裝填到什麼時候（0 = 沒在裝填）,
 *       fix 自動維修 { t0, until, healed, k, slot, uid }, front 最後一下是不是打在正面, exit 誰按了 F 等著下車 }
 *   受擊的形狀（server/body.js 的 car）：沿著車身的長條。撞牆：直徑 26 的圓（stats.body.walk）。
 *   不會被擊退；不能被歌利亞擲出去。撞到人只會把人擠開（不動的目標——歌利亞、站在指揮台上的人——反過來把車擋住）。
 *   「全速」（空白鍵，vehicle.boost）：time 秒內最高速度 × boost.cap、加速 × boost.accel。門開著的時候最高速度照門的（比較慢的那一個）。
 * ── 被動 ────────────────────────────────────────────────────
 *   正面裝甲（frontArmor）：攻擊「飛過來的方向」和車頭的夾角在 arc / 2 以內，傷害 × (1 − taken)。持續傷害的每一跳（nocombo）、固定傷害（pure）、
 *     直接處決、真實傷害都不算正面。看 p.ch，不看砲塔（p.aim）。
 *   正子腦（positronic）：免疫魅惑、恐懼（逃跑、驚惶）、混亂、流血、中毒——擋在每一種效果進來的地方（applyCharm、applyFlee、panic、applyFear、applyBleed），
 *     另外每一刻把 IMMUNE 裡的欄位清一遍（之後加新的同類狀態，把欄位名加進 IMMUNE 就好）。緩速、暈眩、定身、震懾、釘住照樣有效。
 * ── 武器 ────────────────────────────────────────────────────
 *   自動砲（武器的 spool）：p.spl = { from 這一輪連射從什麼時候開始, last 上一發, heat 連射了幾秒, hot 過熱到什麼時候, fast 現在是不是快的那一檔 }。
 *     按著就算連射：heat 每秒 +1，放開每秒 −cool；到 heat 就過熱 lock 秒（這段時間打不出去，熱歸零）。連射滿 after 秒換成 spool.cooldown 的間隔。
 *     砲彈會爆炸（武器的 shell，V0.64.2）：打中人、陰影、東西或撞到牆就炸，blast 內、圓心看得到的敵人各受 damage（直接打中的那一位不再算一次）；飛滿射程不炸。
 *     造成傷害就點著他：q.sear = { until, next, dps, tick, acc, by, bysid }，固定傷害、不疊加只重新計時。遠程普攻完全無效的角色（柔體）連波及也不算。
 *   飛彈（武器的 missile）：拿在手上的時候每一刻找「準心指著的敵人」（離「自己到準心那一段」不超過 pick）：指著同一個人滿 lock 秒 = 鎖定。
 *     太近（minLock）、看不到（被煙擋住、畫面外）的人鎖不到；被標定的人不看這兩項，鎖定時間 × lockMult。準心離開 lose 秒鎖定就掉。
 *     發射：有鎖定就追著他轉（每秒最多 turn 度），沒有就直直飛。碰到敵人、牆、掩體、飛滿射程就炸：blast 內、圓心看得到的敵人各受 damage。
 *     飛行中目標躲進煙裡（沒被標定）、倒下、升空：不再追，照原本的方向飛。打完（彈匣 0）開始裝填 reload 秒，拿著哪一把都照樣裝填。
 *     this.missiles = [{ id, o, osid, w, x, y, ang, sp, dist, max, q, qsid }]
 * ── 技能 ────────────────────────────────────────────────────
 *   smokeshot  煙霧彈：this.cans = [{ id, o, osid, x0, y0, x1, y1, t0, dur, k }]，落地變成 this.smokes 的一筆（多了 o / osid：主人和他的隊友看得穿）。
 *              剩幾顆在 p.car.smk；射完最後一顆才開始算冷卻（p.ccd），冷卻好了一次補滿。
 *   ramp       有隊友的模式：開關後門。門開著（door 2）的時候，隊友從車尾走進來就上車（canBoard）；乘客按方向鍵就下車。
 *              乘客 q.air = { cab: 車的編號, sid }：位置跟著車，不會被任何東西選中、不會受傷（damage() 直接擋掉），不能攻擊。
 *              乘客按 F：門關著就先開門，門一開好他就下車。門開著時，從車尾 REAR 度內打進來、真的打到車的攻擊，乘客也各受一次（cabHit）。
 *              下車：放在車尾外面；armor 點護甲（到期時還剩多少就收回多少）、移速 +haste，hasteTime 秒，同一個人 hasteLock 秒一次。
 *              車被打爆：乘客彈出來，各受 eject 固定傷害（算打爆車的人的）。開車的人斷線、離開：乘客直接下車，不受傷。乘客斷線：下車，位子空出來。
 *              沒有隊友的模式（!hasMates()）：自動維修——repairTime 秒內車動不了（砲塔照常），慢慢回復 repairHeal；受到傷害就中斷（已經回的留著）。
 *   designate  標定：q.tgt = { o, osid, until }。標定他的那一隊隔著煙也看得到他（smoked() 直接放行）、飛彈不用看得到他就能鎖。
 *
 * ── 事件（都只給畫面和聲音用）──────────────────────────────────
 *   ['Abo', 車, 1 開始 / 0 結束]                                   全速
 *   ['Aoh', 車]                                                    自動砲過熱
 *   ['Adr', 車, 1 正在開 / 2 開好了 / 3 正在關 / 0 關好了]
 *   ['Ain', 乘客, 車]                                               上車
 *   ['Aot', 乘客, 車, x, y, 怎麼下的（0 走出來 / 1 按 F / 2 車毀彈出 / 3 車不在了）, 1 = 拿到護甲和移速]
 *   ['Alk', 車, 目標, 1 開始鎖 / 2 鎖定 / 0 掉了]                    只給開車的人和目標
 *   ['Aml', 車, 飛彈編號, x, y, 方向, 目標（0 = 沒有）]
 *   ['Amx', 主人（0 = 不在了）, 飛彈編號, x, y, 0 飛滿射程 / 1 撞牆 / 2 打到人]
 *   ['Asb', 車, x, y]                                               自動砲的砲彈炸開（V0.64.2）
 *   ['Asm', 主人, x, y, 半徑]                                        煙霧彈落地散開
 *   ['Atg', 目標, 標定他的人, 幾秒]                                   只給那一隊和目標
 *   ['Aar', 車, x, y, 攻擊的方向, 1 正面 / 0 側面和車尾, 傷害]        中彈的火花和金屬聲
 *   ['Abp', 車, x, y, 撞掉多少速度]                                   撞牆
 *   ['Awk', 車, x, y, 車頭方向, 彈出幾個人]                           車毀
 *   ['Asy', 車, 哪一句（1 = 倒下的那兩句）]                           死掉的人不能用線路說話，這一句另外送：同隊和附近的人看得到
 *   ['cs', 車, 階段, 數字, 格, uid, …]
 *     smokeshot 1 射出一顆（數字 = 還剩幾顆；第 7 ~ 11 個：落點 x, y, 飛幾秒, 哪一側 0 左 / 1 右, 幾秒後補滿（0 = 還有））、0 還不能射
 *     ramp      1 開門、2 關門、3 門還在動；5 開始維修（數字 = 幾秒）、2 維修做完（數字 = 一共回了多少）、4 維修中斷、0 不能維修（滿血）
 *     designate 1 標定（數字 = 目標；第 7 個：幾秒）、0 準心沒有指著人
 * 快照：
 *   msg.hdc [[車, 車頭方向, 前進的速度（倒車是負的）, 後門開了幾成 0 ~ 1, 煙霧彈剩幾顆, 狀態位元（1 全速、2 過熱、4 維修中、8 連射加速了、16 有鎖定）, 乘客幾人], …]
 *   msg.hdm  [[飛彈編號, x, y, 方向, 目標, 主人], …]
 *   msg.hdt  [[被標定的人, 還剩幾秒, 標定他的人], …]            只有那一隊和被標定的人自己
 *   msg.sm  第 5 欄：1 = 自己人的煙（看得穿，畫成半透明）
 *   me.car  [車頭方向, vx, vy, 最高速度倍率, 加速倍率, 全速還剩幾秒, 全速冷卻, 連射的熱 0 ~ 1, 過熱還剩幾秒, 煙霧彈幾顆, 鎖定誰, 鎖定進度 0 ~ 1, 飛彈裝填還剩幾秒,
 *            後門（0 ~ 3）, 維修還剩幾秒, 1 = 這個模式是自動維修, 乘客的編號（清單）]
 *   me.cab  [坐在誰的車裡, 後門（0 ~ 3）]                       乘客
 *   me.esc  [下車的護甲和移速還剩幾秒, 還要幾秒才能再拿一次]
 *   me.lkd  [1 有人正在鎖我 / 2 已經鎖定, 幾發飛彈正在追我]
 *   me.tg   自己被標定還剩幾秒
 *   me.brn  自己被砲彈點著，還要燒幾秒（V0.64.2）
 *
 * 測試指令（PA_TEST_HOOKS）：hound { ch 車頭方向, v 沿著車頭的速度, door 0 / 2, smk 幾顆, heat 幾秒, hot 過熱幾秒, mag 飛彈幾發, board 上誰的車, out 1 下車,
 *   tag 被誰標定, t 幾秒, lock 鎖定誰, escl 幾秒內不能再拿, clear 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');
const LINES = require('../shared/lines.js');
const Sight = require('./sight.js');
const { Nav } = require('./bots.js');      // 只用地圖的路線（車開不開得出去）

const PR = CFG.PLAYER_R, DT = CFG.DT, D2R = Math.PI / 180, IN = CFG.IN;
const HOUND_KINDS = { smokeshot: 1, ramp: 1, designate: 1 };
const IMMUNE = ['charm', 'fear', 'rapt', 'pan', 'bleeds', 'vnm'];      // 正子腦清掉的欄位（shared/status.js 的 BAD 裡的 key）；vnm = 林德蠕龍的中毒
const REAR = 100;               // 門開著時，車尾幾度以內打進來的攻擊會打到乘客
const REBOARD = 0.8;            // 下車之後幾秒內不會又被算成走進來
const MOVE_BITS = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW, angDiff } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };
  const BADS = {}; for (const b of STATUS.BAD) if (b.key) BADS[b.key] = b;
  const say = (room, p, id, m) => { const k = LINES.CODE[id]; if (k && room.radio) room.radio.post(p, Object.assign({ k, sure: 1, mx: p.x, my: p.y }, m)); };

  // ------------------------------------------------------------------ 身上的狀態
  const newCar = () => ({ boost: 0, boostAt: 0, door: 0, doorT: 0, riders: [], smk: 0, smkAt: 0, lock: null, mAt: 0, fix: null, front: 0, exit: null });
  P.houndInit = function (p) { Object.assign(p, { ch: 0, cvx: 0, cvy: 0, bump: 0, car: null, spl: null, tgt: null, esc: null, escL: 0, cabOut: 0, sear: null }); };
  // equip()：換了角色、換了配置
  P.houndSetup = function (p) {
    const V = p.chr.vehicle;
    if (V) { this.anyCar = true; if (!p.car) { p.car = newCar(); p.ch = p.aim || 0; p.cvx = p.cvy = 0; } const k = CHARS.skillOfKind(p.chr, 'smokeshot'); if (k && p.car.smk > k.charges) p.car.smk = k.charges; }
    else if (p.car) { this.carEmpty(p, 3); p.car = null; p.cvx = p.cvy = 0; }
    if (!WEAPONS.some((w, i) => w.spool && p.slots && p.slots.indexOf(i) >= 0)) p.spl = null;
  };
  // spawn()：新的一條命
  P.houndSpawn = function (p) {
    p.tgt = null; p.esc = null; p.escL = 0; p.cabOut = 0; p.spl = null; p.bump = 0; p.sear = null;
    if (!p.chr.vehicle) return;
    const k = CHARS.skillOfKind(p.chr, 'smokeshot'), map = this.map;
    p.car = newCar(); p.car.smk = k ? k.charges : 0;
    this.carPlace(p);
    p.ch = Math.atan2(map.PH / 2 - p.y, map.PW / 2 - p.x); p.aim = p.ch; p.cvx = p.cvy = 0;      // 車頭朝著地圖中間
  };
  // 車現在的位置可能在開不出來的小角落（一格寬的縫後面的出生點）、或卡在牆裡：挪到最近、出得去的地方。量測工具直接把人擺到某個點之後也叫這個
  P.carPlace = function (p) {
    if (!p.chr.vehicle) return;
    const map = this.map, R = this.walkR(p), s = Nav.of(map, R).spotFor(p.x, p.y);
    if (s.x !== p.x || s.y !== p.y || map.circleBlocked(p.x, p.y, R)) { const f = map.circleBlocked(s.x, s.y, R) ? this.freeSpot(s.x, s.y, R) : s; p.x = f.x; p.y = f.y; p.hFrom = this.tick; }
  };
  // 死亡、離開、斷線：車上的人下車；自己坐在別人車上就下車
  P.houndClear = function (p, how) {
    if (p.car) { this.carEmpty(p, how === undefined ? 3 : how); p.car.lock = null; p.car.fix = null; p.car.door = 0; p.car.boost = 0; }
    if (p.air && p.air.cab) this.cabLeave(p, 3);
    p.tgt = null; this.escEnd(p); p.spl = null; p.sear = null;
  };
  P.houndOn = function (p) { return !!(p.car || p.tgt || p.esc || p.spl || p.sear || (p.air && p.air.cab)); };
  // kill() 裡：v 倒下了。a = 打倒他的人
  P.houndDeath = function (v, a) {
    if (v.car) {
      const n = v.car.riders.length;
      this.events.push(['Awk', v.id, Math.round(v.x), Math.round(v.y), r2(v.ch), n], ['Asy', v.id, 1]);
      this.carEmpty(v, 2, a || null);
    }
    if (v.air && v.air.cab) this.cabLeave(v, -1);
    v.tgt = null; v.sear = null; this.escEnd(v); v.spl = null; v.cvx = v.cvy = 0;
    if (v.car) { v.car.lock = null; v.car.fix = null; v.car.boost = 0; }
    // 隊友陣亡：同一隊的獵犬說一句
    if (this.anyCar && this.radio && this.radio.on && !v.zb) for (const q of this.players.values()) if (q.car && q.alive && !q.gone && q !== v && this.ally(q, v)) say(this, q, 'onedown', { who: v.id, x: v.x, y: v.y });
  };

  // ------------------------------------------------------------------ 車身的幾個位置
  const half = (p) => p.chr.vehicle.len / 2;
  // 車尾門口的位置（車身最後面再往外 out）
  P.carRear = function (p, out) { const d = half(p) + (out || 0); return { x: p.x - Math.cos(p.ch) * d, y: p.y - Math.sin(p.ch) * d }; };
  // 這一下是不是從正面來的（o.dir = 攻擊飛過來的方向）
  const fromFront = (v, o, arc) => typeof o.dir === 'number' && Number.isFinite(o.dir) && Math.abs(angDiff(o.dir + Math.PI, v.ch)) <= arc * D2R / 2;

  // damage() 裡：傷害的倍率（正面裝甲）。順便記下這一下是不是正面
  P.carArmor = function (v, a, o) {
    const F = v.chr.frontArmor, c = v.car; c.front = 0;
    if (!F || o.nocombo || o.pure || o.slay || o.raw || !a || a === v) return 1;
    if (!fromFront(v, o, F.arc)) return 1;
    c.front = 1; return 1 - F.taken;
  };
  // damage() 的最後：車真的中彈了（dealt = 扣掉的生命 + 護甲吸收的）。amount = 這一下原本的傷害
  P.carHurt = function (v, a, dealt, amount, o) {
    const c = v.car; if (!c) return;
    if (dealt > 0 && !o.nocombo) this.events.push(['Aar', v.id, Math.round(o.x), Math.round(o.y), r2(o.dir || 0), c.front, dealt]);
    if (dealt > 0 && c.fix) this.fixEnd(v, this.time, 4);
    // 門開著：從車尾打進來的，乘客也各受一次
    if (dealt > 0 && c.door === 2 && c.riders.length && a && a !== v && !o.nocombo && !o.cab && typeof o.dir === 'number' && Math.abs(angDiff(o.dir, v.ch)) <= REAR * D2R / 2) {
      for (const id of c.riders.slice()) {
        const q = this.byId.get(id); if (!q || !q.alive || !q.air || q.air.cab !== v.id) continue;
        this.damage(q, a, amount, Object.assign({}, o, { cab: true, x: q.x, y: q.y, kb: 0, stun: 0, stagger: 0, chase: undefined, shot: 0, nobonus: true, mark: false }));
      }
    }
  };

  // ------------------------------------------------------------------ 每一刻（updatePlayer 的開頭）
  P.tickHound = function (p, now) {
    if (p.sear) { this.tickSear(p, now); if (!p.alive) return; }
    if (p.tgt && now >= p.tgt.until - EPS) p.tgt = null;
    if (p.esc && now >= p.esc.until - EPS) this.escEnd(p);
    if (p.spl && !p.car && !(WEAPONS[p.w] && WEAPONS[p.w].spool)) this.spoolIdle(p, now);
    const c = p.car; if (!c) return;
    const V = p.chr.vehicle, stunned = now < p.stunUntil || !!p.charm;
    if (p.chr.positronic) this.houndCalm(p, now);
    // 全速
    if (c.boost && now >= c.boost - EPS) { c.boost = 0; this.events.push(['Abo', p.id, 0]); }
    if (p.fPressT >= 0 && V.boost && this.mode.skills !== false) {
      if (now - p.fPressT > CFG.SKILL_BUFFER || p.mute || p.nl) p.fPressT = -1;
      else if (!stunned && !c.boost && now >= c.boostAt && !c.fix && !p.grabbedBy && !p.pin) {
        p.fPressT = -1; c.boost = now + V.boost.time; c.boostAt = now + V.boost.cooldown;
        if (p.invulnUntil > now) p.invulnUntil = now;
        this.events.push(['Abo', p.id, 1]);
      }
    }
    // 後門
    if ((c.door === 1 || c.door === 3) && now >= c.doorT - EPS) {
      c.door = c.door === 1 ? 2 : 0; this.events.push(['Adr', p.id, c.door]);
      if (c.door === 2 && c.exit) { for (const id of c.exit) { const q = this.byId.get(id); if (q && q.air && q.air.cab === p.id) this.cabLeave(q, 1); } }
      c.exit = null;
    }
    // 乘客：不在了的拿掉，在的跟著車走
    for (let i = c.riders.length - 1; i >= 0; i--) {
      const q = this.byId.get(c.riders[i]);
      if (!q || !q.alive || q.gone || !q.air || q.air.cab !== p.id) { c.riders.splice(i, 1); if (q && q.air && q.air.cab === p.id) q.air = null; continue; }
      q.x = p.x; q.y = p.y; q.kvx = q.kvy = 0; q.moving = false;
    }
    if (c.door === 2 && c.riders.length < this.seatsOf(p)) this.carBoard(p, now);
    this.carShove(p, now);
    // 自動砲沒拿在手上：照樣散熱
    if (p.spl && !(WEAPONS[p.w] && WEAPONS[p.w].spool)) this.spoolIdle(p, now);
    // 飛彈：裝填、鎖定
    const mi = weaponConfig.missileW, ma = p.ammo[mi];
    if (ma && p.slots && p.slots.indexOf(mi) >= 0) {
      if (ma.mag <= 0 && !c.mAt) c.mAt = now + WEAPONS[mi].reload;
      if (c.mAt && now >= c.mAt - EPS) { ma.mag = WEAPONS[mi].mag; c.mAt = 0; this.events.push(['rl', p.id, mi, 1]); }
      if (p.w === mi && !stunned) this.lockTick(p, WEAPONS[mi], now); else this.lockDrop(p);
    } else this.lockDrop(p);
    // 煙霧彈：冷卻好了一次補滿
    const sk = CHARS.skillOfKind(p.chr, 'smokeshot');
    if (sk && c.smk <= 0 && now >= p.ccd[sk.cdUid] - EPS) c.smk = sk.charges;
    if (c.fix) this.fixTick(p, now);
    if (p.bump > 55 && now >= (c.bumpAt || 0)) { this.events.push(['Abp', p.id, Math.round(p.x), Math.round(p.y), Math.round(p.bump)]); c.bumpAt = now + 0.35; }      // 繞過箱子、擦著牆走的那幾刻每一刻都在碰：0.35 秒內只響一次
    p.bump = 0;
  };
  P.seatsOf = function (p) { const k = CHARS.skillOfKind(p.chr, 'ramp'); return k ? k.seats : 0; };
  // 正子腦：這一刻新中的同類狀態清掉
  P.houndCalm = function (p, now) {
    for (const key of IMMUNE) {
      const v = p[key]; if (!v) continue; const b = BADS[key];
      if (key === 'charm' && this.endCharm) this.endCharm(p, now);
      else if (b && b.off === 'zero') p[key] = 0;
      else p[key] = null;
    }
  };

  // ------------------------------------------------------------------ 擠開人
  P.carShove = function (p, now) {
    const V = p.chr.vehicle, hl = V.len / 2 - V.wid / 2, hr = V.wid / 2, c = Math.cos(p.ch), s = Math.sin(p.ch), map = this.map;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || q.grabbedBy || q.pin || q.fs || (q.eq && q.eq.phase) || q.xh) continue;
      const dx = q.x - p.x, dy = q.y - p.y; if (dx * dx + dy * dy > (V.len + 20) * (V.len + 20)) continue;
      const u = Math.max(-hl, Math.min(hl, dx * c + dy * s)), cx = p.x + c * u, cy = p.y + s * u, qr = this.walkR(q), need = hr + qr;
      let ex = q.x - cx, ey = q.y - cy, d = Math.hypot(ex, ey); if (d >= need) continue;
      if (d < 0.01) { ex = -s; ey = c; d = 1; }
      const push = need - d, ux = ex / d, uy = ey / d;
      if (this.unmovable(q) || q.pod || q.nl || q.car) {      // 不動的目標、另一輛車：換成自己退開（另一輛車也會退它的那一半）
        const k = q.car ? 0.5 : 1, o = map.moveCircle(p.x, p.y, -ux * push * k, -uy * push * k, this.walkR(p)); p.x = o.x; p.y = o.y;
        if (!q.car) { const vn = p.cvx * ux + p.cvy * uy; if (vn > 0) { p.cvx -= ux * vn; p.cvy -= uy * vn; } }
        continue;
      }
      // 隊友不會被擠下塔（firm）；敵人被擠下去算這輛車的（tkMark，V0.60 的規矩）
      const mate = this.ally(p, q); if (!mate) this.tkMark(q, p);
      const o = mate ? this.firm(() => map.moveCircle(q.x, q.y, ux * push, uy * push, qr)) : map.moveCircle(q.x, q.y, ux * push, uy * push, qr);
      const got = (o.x - q.x) * ux + (o.y - q.y) * uy, rest = push - got; q.x = o.x; q.y = o.y;
      if (rest > 0.5) {                                    // 他後面是牆（或塔邊）、擠不動了：車不壓過去，退開剩下的那一段
        const b = map.moveCircle(p.x, p.y, -ux * rest, -uy * rest, this.walkR(p)); p.x = b.x; p.y = b.y;
        const vn = p.cvx * ux + p.cvy * uy; if (vn > 0) { p.cvx -= ux * vn; p.cvy -= uy * vn; }
      }
    }
  };

  // ------------------------------------------------------------------ 上車、下車
  // q 上不上得了 p 的車（不看門開了沒、有沒有位子）
  P.canBoard = function (p, q) {
    if (!p.car || q === p || !q.alive || q.gone || q.zb || q.bo || q.car || q.air || q.grabbedBy || q.fs || q.pin || q.ride || q.pod || q.xh || q.nl || !this.ally(p, q)) return false;
    const c = q.chr; if (c.stats.body || c.wyrm || c.vehicle || (c.hunger && q.hl >= 3) || c.phase) return false;      // 太大：歌利亞、林德蠕龍、第 3 級以上的溫迪戈
    return !this.busy(q);
  };
  // 門開著：站在車尾門口、正在往車裡走的隊友上車
  P.carBoard = function (p, now) {
    const k = CHARS.skillOfKind(p.chr, 'ramp'); if (!k) return;
    const c = p.car, d = this.carRear(p, 2), ux = Math.cos(p.ch), uy = Math.sin(p.ch);
    for (const q of this.players.values()) {
      if (c.riders.length >= k.seats) break;
      if (q === p || now < q.cabOut || Math.hypot(q.x - d.x, q.y - d.y) > k.door + this.walkR(q) || !this.canBoard(p, q)) continue;
      const mx = ((q.bits & IN.RIGHT) ? 1 : 0) - ((q.bits & IN.LEFT) ? 1 : 0), my = ((q.bits & IN.DOWN) ? 1 : 0) - ((q.bits & IN.UP) ? 1 : 0);
      if (!(mx || my) || mx * ux + my * uy <= 0.2 * Math.hypot(mx, my)) continue;      // 要往車頭的方向走（走進來），站在門口不算
      this.cabEnter(p, q, now);
    }
  };
  P.cabEnter = function (p, q, now) {
    const c = p.car; if (!c || c.riders.indexOf(q.id) >= 0) return false;
    this.interrupt(q, now); q.swing = null; q.blocking = false; q.reloadEnd = 0; q.kvx = q.kvy = 0; q.firePressT = -1;
    q.air = { cab: p.id, sid: p.sid, t0: now }; q.x = p.x; q.y = p.y; q.moving = false; q.sprinting = false; q.hFrom = this.tick;
    c.riders.push(q.id);
    this.events.push(['Ain', q.id, p.id]);
    return true;
  };
  // q 下車。how：0 走出來、1 按 F、2 車毀彈出、3 車不在了；-1 = 只是從名單拿掉（他自己倒下了）
  P.cabLeave = function (q, how, by) {
    const a = q.air; if (!a || !a.cab) return;
    const p = this.byId.get(a.cab), c = p && p.sid === a.sid ? p.car : null, now = this.time;
    q.air = null;
    if (c) { const i = c.riders.indexOf(q.id); if (i >= 0) c.riders.splice(i, 1); }
    if (how < 0) return;
    const R = this.walkR(q); let x = q.x, y = q.y;
    if (p && p.car) {
      const n = c ? c.riders.length : 0, side = (n % 2 ? 1 : -1) * (how >= 2 ? 9 : 0), d = this.carRear(p, R + 4);
      x = d.x - Math.sin(p.ch) * side; y = d.y + Math.cos(p.ch) * side;
    }
    const s = this.map.circleBlocked(x, y, R) || !this.map.lineOfSight(q.x, q.y, x, y) ? this.freeSpot(q.x, q.y, R) : { x, y };
    q.x = s.x; q.y = s.y; q.hFrom = this.tick; q.cabOut = now + REBOARD; q.kvx = q.kvy = 0;
    let buff = 0;
    const k = p ? CHARS.skillOfKind(p.chr, 'ramp') : null;
    if (k && how <= 1 && q.alive && now >= q.escL) {
      this.escEnd(q);
      q.esc = { until: now + k.hasteTime, add: k.haste, armor: k.armor, base: q.armor }; q.armor += k.armor; q.escL = now + k.hasteLock; buff = 1;
    }
    this.events.push(['Aot', q.id, a.cab, Math.round(q.x), Math.round(q.y), how, buff]);
    if (how === 2 && k && k.eject > 0 && q.alive) this.damage(q, by && by !== q && !this.ally(by, q) ? by : null, k.eject, { kind: 'explosion', w: weaponConfig.wreckW, dir: Math.atan2(q.y - (p ? p.y : q.y), q.x - (p ? p.x : q.x)) || 0, kb: 0, stun: 0, x: q.x, y: q.y, pure: true, nocrit: true, cab: true });
  };
  // 車上的人全部下車
  P.carEmpty = function (p, how, by) {
    const c = p.car; if (!c) return;
    let said = false;
    for (const id of c.riders.slice()) { const q = this.byId.get(id); if (q && q.air && q.air.cab === p.id) { this.cabLeave(q, how, by); said = true; } }
    c.riders.length = 0; c.exit = null;
    return said;
  };
  P.escEnd = function (p) {
    const e = p.esc; if (!e) return; p.esc = null;
    const extra = Math.max(0, Math.min(e.armor, p.armor - e.base)); if (extra > 0) p.armor -= extra;      // 還沒被打掉的那一部分收回去
  };
  // 乘客的每一刻（updatePlayer 裡：坐在車上的人不做別的事）
  P.tickCab = function (q, now) {
    const a = q.air, p = this.byId.get(a.cab);
    if (!p || p.sid !== a.sid || !p.alive || p.gone || !p.car) { this.cabLeave(q, 3); return; }
    q.x = p.x; q.y = p.y; q.kvx = q.kvy = 0; q.swing = null; q.blocking = false; q.firePressT = -1; q.thrPressT = -1; q.kPressT[0] = q.kPressT[1] = q.kPressT[2] = -1; q.vPressT = q.xPressT = q.rPressT = q.fPressT = -1;
    if (!(q.bits & MOVE_BITS)) a.free = true;             // 上車時按著的方向鍵要先放開過，再按才算往外走
    if (p.car.door === 2 && a.free && (q.bits & MOVE_BITS)) { this.cabLeave(q, 0); say(this, p, 'arrived', { who: q.id, x: p.x, y: p.y }); }
  };
  // 乘客按 F：門開著就下車；關著就先開門，開好了下車
  P.cabUse = function (q) {
    const a = q.air; if (!a || !a.cab) return false;
    const p = this.byId.get(a.cab), c = p && p.car, now = this.time; if (!c) return true;
    if (c.door === 2) { this.cabLeave(q, 1); say(this, p, 'arrived', { who: q.id, x: p.x, y: p.y }); return true; }
    (c.exit || (c.exit = [])).push(q.id);
    if (c.door === 0 || c.door === 3) this.doorSet(p, 1, now);
    return true;
  };
  P.doorSet = function (p, to, now) {
    const k = CHARS.skillOfKind(p.chr, 'ramp'), c = p.car, T0 = k ? k.openTime : 0.5;
    // 開到一半反過來：已經走掉的那一段不用重走
    const left = (c.door === 1 || c.door === 3) ? Math.max(0, c.doorT - now) : 0;
    c.door = to; c.doorT = now + T0 - left;
    this.events.push(['Adr', p.id, to]);
  };
  // 後門開了幾成
  P.doorOpen = function (p, now) {
    const c = p.car, k = CHARS.skillOfKind(p.chr, 'ramp'), T0 = k ? k.openTime : 0.5;
    if (c.door === 2) return 1; if (c.door === 0) return 0;
    const f = Math.max(0, Math.min(1, 1 - (c.doorT - now) / T0)); return c.door === 1 ? f : 1 - f;
  };

  // ------------------------------------------------------------------ 自動維修
  P.fixTick = function (p, now) {
    const f = p.car.fix, k = f.k, want = Math.round(k.repairHeal * Math.min(1, (now - f.t0) / k.repairTime));
    if (now < p.stunUntil || p.grabbedBy || p.pin) { this.fixEnd(p, now, 4); return; }
    if (want > f.healed && this.canHeal(p)) { const h = this.heal(p, want - f.healed); f.healed = want; f.got += h ? h.hp + h.ov : 0; }
    if (now >= f.until - EPS) this.fixEnd(p, now, 2);
  };
  P.fixEnd = function (p, now, ph) { const f = p.car.fix; if (!f) return; p.car.fix = null; this.events.push(['cs', p.id, ph, f.got, f.slot, f.uid]); };

  // ------------------------------------------------------------------ 自動砲
  const splOf = (p, now) => p.spl || (p.spl = { from: -1, last: -1e9, heat: 0, hot: 0, fast: false });
  // 沒有在打：散熱；停火夠久，連射從頭算
  P.spoolIdle = function (p, now) {
    const s = p.spl, w = WEAPONS.find((x) => x.spool); if (!s || !w) return; const S = w.spool;
    s.heat = Math.max(0, s.heat - S.cool * DT);
    if (now - s.last > S.rest) { s.from = -1; s.fast = false; }
    if (s.heat <= 0 && s.from < 0 && now >= s.hot && !p.car) p.spl = null;
  };
  // updatePlayer 的攻擊那一段：手上是有 spool 的槍。want = 按著攻擊鍵（或剛按過）
  P.spoolFire = function (p, w, now, want) {
    const S = w.spool, s = splOf(p, now);
    if (now < s.hot - EPS) { p.firePressT = -1; if (want && now - p.lastDry > 0.3) { p.lastDry = now; this.events.push(['dry', p.id]); } return; }
    if (!want) { this.spoolIdle(p, now); return; }
    if (s.from < 0 || now - s.last > S.rest) { s.from = now; s.fast = false; }
    s.heat += DT;
    if (s.heat >= S.heat - EPS) {                          // 過熱：停火
      s.heat = 0; s.hot = now + S.lock; s.from = -1; s.fast = false; p.firePressT = -1;
      this.events.push(['Aoh', p.id]);
      return;
    }
    s.fast = now - s.from >= S.after - EPS;
    if (now < p.nextFire[p.w] || p.reloadEnd) return;
    s.last = now; p.firePressT = -1;
    this.fire(p, w, null, now);
  };

  // 砲彈炸開（V0.64.2；room.js 的 updateBullets 呼叫）。direct = 直接打中的人（已經算過傷害）；shade = 打中的是陰影（已經扣過它的血）
  P.shellPop = function (b, w, x, y, now, direct, shade) {
    const a = who(this, b.o, b.osid), S = w.shell; if (!a) return;
    x -= Math.cos(b.ang) * 3; y -= Math.sin(b.ang) * 3;    // 退回來一點：貼著牆的那一點看不到旁邊的人
    this.events.push(['Asb', a.id, Math.round(x), Math.round(y)]);
    for (const q of [...this.players.values()]) {
      if (q === a || q === direct || !q.alive || q.gone || q.air || q.chr.supple || this.ally(a, q) || this.distTo(q, x, y) > S.blast || !this.losTo(x, y, q)) continue;
      this.damage(q, a, w.damage, { kind: 'explosion', w: b.w, dir: Math.atan2(q.y - y, q.x - x) || b.ang, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true });
      if (this.lastDealt > 0) this.applySear(q, a, S.burn, now);
    }
    if (!shade) this.aoeShades(a, x, y, S.blast, w.damage, true);
  };
  P.applySear = function (q, a, B, now) {
    if (!B || !q.alive) return;
    const f = q.sear;
    q.sear = { until: now + B.time, next: f ? f.next : now + B.tick, dps: B.damage / B.time, tick: B.tick, acc: f ? f.acc : 0, by: a.id, bysid: a.sid };
  };
  P.tickSear = function (p, now) {
    const f = p.sear;
    if (now >= f.next - EPS) {
      f.next += f.tick; f.acc += f.dps * f.tick;
      const n = Math.floor(f.acc + EPS); f.acc -= n;
      if (n > 0) this.damage(p, who(this, f.by, f.bysid), n, { kind: 'skill', w: weaponConfig.shellW, dir: p.aim, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true, noburn: true });
    }
    if (p.sear === f && now >= f.until - EPS) p.sear = null;
  };

  // ------------------------------------------------------------------ 飛彈
  // 被 p 這一隊標定的人
  P.tagged = function (p, q) { const t = q.tgt; return !!t && this.time < t.until && (t.o === p.id && t.osid === p.sid || this.allyOwner(t.o, t.osid, p)); };
  // 準心指著的敵人：離「自己到準心那一段」不超過 pick，分數 = 離那一段多遠 + 離準心多遠 × 0.25。ok(q, 多遠) = 這個人能不能選
  // whole(q) = 這個人不看準心放在多遠，整條射線都算（被標定的人可能在畫面外，準心點不到他身上）
  P.aimedFoe = function (p, range, pick, ok, whole) {
    const ad = p.aimD > 0 ? Math.min(p.aimD, range) : range, ux = Math.cos(p.aim), uy = Math.sin(p.aim), ax = p.x + ux * ad, ay = p.y + uy * ad;
    let best = null, bs = 1e9;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || (this.story && !this.story.canHurt(q, p))) continue;
      const d = this.distTo(q, p.x, p.y); if (d > range + PR || !ok(q, d)) continue;
      const far = whole && whole(q), L = far ? range : ad;
      const qn = this.nearLine(q, p.x, p.y, ux, uy, L), dx = qn.x - p.x, dy = qn.y - p.y, along = Math.max(0, Math.min(L, dx * ux + dy * uy)), sd = Math.hypot(dx - ux * along, dy - uy * along);
      if (sd > pick + PR) continue;
      const sc = sd + (far ? 0 : this.distTo(q, ax, ay) * 0.25); if (sc < bs) { bs = sc; best = q; }
    }
    return best;
  };
  // 這個人現在鎖不鎖得到
  P.lockable = function (p, q, d, M) {
    if (d < M.minLock || (this.tk && this.tkSafe(q))) return false;
    if (this.tagged(p, q)) return true;
    return Sight.rowSeen(this, p, q) && Sight.onScreen(this, p, q.x, q.y);
  };
  P.lockTick = function (p, w, now) {
    const M = w.missile, c = p.car, L = c.lock;
    const best = this.aimedFoe(p, w.range, M.pick, (q, d) => this.lockable(p, q, d, M), (q) => this.tagged(p, q));
    if (L) {
      const q = who(this, L.q, L.qsid), d = q && q.alive && !q.air ? this.distTo(q, p.x, p.y) : -1;
      if (d < 0 || d > w.range * 1.1 || !this.lockable(p, q, d, M)) { this.lockDrop(p); }
      else if (best === q) { L.on = now; if (!L.got && now - L.t0 >= M.lock * this.lockMult(p, q) - EPS) { L.got = true; this.events.push(['Alk', p.id, q.id, 2]); } }
      else if (now - L.on > M.lose) this.lockDrop(p);
    }
    if (!c.lock && best) { c.lock = { q: best.id, qsid: best.sid, t0: now, on: now, got: false }; this.events.push(['Alk', p.id, best.id, 1]); }
  };
  P.lockMult = function (p, q) { const k = CHARS.skillOfKind(p.chr, 'designate'); return k && this.tagged(p, q) ? k.lockMult : 1; };
  P.lockDrop = function (p) { const c = p.car; if (!c || !c.lock) return; this.events.push(['Alk', p.id, c.lock.q, 0]); c.lock = null; };
  // updatePlayer 的攻擊那一段：手上是飛彈。want = 按著攻擊鍵（或剛按過）
  P.missileFire = function (p, w, now, want) {
    const a = p.ammo[p.w], M = w.missile;
    if (!want || now < p.nextFire[p.w] || !a) return;
    p.firePressT = -1;
    if (a.mag <= 0) { if (now - p.lastDry > 0.3) { p.lastDry = now; this.events.push(['dry', p.id]); } return; }
    a.mag--; p.nextFire[p.w] = now + Math.max(M.gap, this.attackCd(p, w));
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.wr) this.exposeSkin(p, 1);
    const L = p.car && p.car.lock, q = L && L.got ? who(this, L.q, L.qsid) : null, id = this.nextBulletId++;
    if (this.nextBulletId > 60000) this.nextBulletId = 1;
    this.missiles.push({ id, o: p.id, osid: p.sid, w: p.w, x: p.x, y: p.y, ang: p.aim, sp: M.speed, dist: 0, max: w.range, q: q ? q.id : 0, qsid: q ? q.sid : 0 });
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    this.events.push(['Aml', p.id, id, r1(p.x), r1(p.y), r2(p.aim), q ? q.id : 0]);
  };
  P.updateMissiles = function (now) {
    const ms = this.missiles; if (!ms.length) return;
    const map = this.map; let keep = 0;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i], w = WEAPONS[m.w], M = w.missile, owner = who(this, m.o, m.osid);
      // 追蹤：目標還在、沒有躲進煙裡（被標定的照追）
      const q = m.q ? who(this, m.q, m.qsid) : null;
      if (m.q && (!q || !q.alive || q.air || (this.hazy && owner && !this.tagged(owner, q) && this.smoked(m.x, m.y, q.x, q.y, owner)))) m.q = 0;
      if (m.q) { const want = Math.atan2(q.y - m.y, q.x - m.x), d = angDiff(want, m.ang), lim = M.turn * D2R * DT; m.ang += Math.max(-lim, Math.min(lim, d)); }
      m.sp = Math.min(M.top, m.sp + M.accel * DT);
      let len = m.sp * DT, done = 0;
      if (m.dist + len >= m.max) { len = m.max - m.dist; done = 1; }
      const ux = Math.cos(m.ang), uy = Math.sin(m.ang), x1 = m.x + ux * len, y1 = m.y + uy * len;
      const wall = map.raycast(m.x, m.y, x1, y1); let tHit = wall ? wall.t : 2, hitP = null;
      const segT = (cx, cy, r) => { const fx = m.x - cx, fy = m.y - cy, cc = fx * fx + fy * fy - r * r; if (cc <= 0) return 0; const bb = fx * ux + fy * uy; if (bb >= 0) return -1; const disc = bb * bb - cc; if (disc < 0) return -1; const t = (-bb - Math.sqrt(disc)) / (len || 1e-6); return t > 1 ? -1 : t; };
      for (const v of this.players.values()) {
        if (!v.alive || v.gone || v.air || v.id === m.o || this.allyOwner(m.o, m.osid, v)) continue;
        const t = this.sweep(v, this.hitROf(v) + 2, segT); if (t >= 0 && t < tHit) { tHit = t; hitP = v; }
      }
      if (hitP || (wall && tHit <= 1) || done) {
        const k = hitP || wall ? Math.min(1, tHit) : 1, x = m.x + ux * len * k, y = m.y + uy * len * k;
        this.missileBlast(m, w, owner, x - ux * 1.5, y - uy * 1.5, hitP, now);
        continue;
      }
      m.x = x1; m.y = y1; m.dist += len; ms[keep++] = m;
    }
    ms.length = keep;
  };
  P.missileBlast = function (m, w, owner, x, y, direct, now) {
    const M = w.missile;
    this.events.push(['Amx', owner ? owner.id : 0, m.id, Math.round(x), Math.round(y), direct ? 2 : m.dist + 1 >= m.max ? 0 : 1]);
    for (const q of this.players.values()) {
      if (!q.alive || q.gone || q.air || q.id === m.o || this.allyOwner(m.o, m.osid, q)) continue;
      if (q !== direct && (this.distTo(q, x, y) > M.blast || !this.losTo(x, y, q))) continue;
      const dir = q === direct ? m.ang : (Math.atan2(q.y - y, q.x - x) || m.ang);
      this.damage(q, owner, w.damage, { kind: 'explosion', w: m.w, dir, kb: w.knockback || 0, stun: 0, x: q.x, y: q.y, nocrit: true });
    }
    this.aoeShades(owner, x, y, M.blast, w.damage, true);
  };

  // ------------------------------------------------------------------ 技能
  P.startHound = function (p, slot, k, now, ev) {
    const c = p.car, u = uidOf(k, slot), key = cdKey(k, slot);
    if (!c) { ev(0, 0); return true; }
    if (k.kind === 'smokeshot') {
      if (c.smk <= 0 || now < c.smkAt - EPS) { p.kPressT[slot] = now < c.smkAt && c.smk > 0 ? now : -1; return c.smk <= 0; }      // 兩顆之間的那一小段：按鍵留著，時間到就射
      const map = this.map, want = Math.max(k.minRange, Math.min(k.range, p.aimD > 0 ? p.aimD : k.range)), ux = Math.cos(p.aim), uy = Math.sin(p.aim);
      let len = want; const wall = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
      if (wall) len = Math.max(0, Math.hypot(wall.x - p.x, wall.y - p.y) - 5);
      const side = c.smk % 2, x1 = p.x + ux * len, y1 = p.y + uy * len, dur = Math.max(0.12, k.flight * Math.max(0.35, len / k.range));
      c.smk--; c.smkAt = now + k.gap;
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      if (c.smk <= 0) p.ccd[key] = now + k.cooldown;       // 全部射完才開始冷卻
      this.cans.push({ id: this.nextBulletId++, o: p.id, osid: p.sid, x0: p.x, y0: p.y, x1, y1, t0: now, dur, k });
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      ev(1, c.smk).push(Math.round(x1), Math.round(y1), r2(dur), side, c.smk <= 0 ? r1(k.cooldown) : 0);
      return true;
    }
    if (k.kind === 'designate') {
      const q = this.aimedFoe(p, k.range, k.pick, (v) => Sight.rowSeen(this, p, v) && !(this.tk && this.tkSafe(v)));
      if (!q) { ev(0, 0); return true; }                    // 準心沒有指著人：不進冷卻
      p.ccd[key] = now + k.cooldown; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      q.tgt = { o: p.id, osid: p.sid, until: now + k.duration };
      ev(1, q.id).push(r1(k.duration));
      this.events.push(['Atg', q.id, p.id, r1(k.duration)]);
      say(this, p, 'tagged', { who: q.id, x: q.x, y: q.y });
      return true;
    }
    // ramp
    if (!this.hasMates()) {                                 // 沒有隊友的模式：自動維修
      if (c.fix) return true;
      if (now < p.ccd[key]) return false;
      if (p.hp >= p.maxHp) { ev(0, 0); return true; }
      p.ccd[key] = now + k.repairCooldown; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      c.fix = { t0: now, until: now + k.repairTime, healed: 0, got: 0, k, slot, uid: u };
      c.boost = 0;
      ev(5, r1(k.repairTime));
      return true;
    }
    if (c.door === 1 || c.door === 3) { ev(3, 0); return true; }
    const open = c.door === 0;
    this.doorSet(p, open ? 1 : 3, now);
    ev(open ? 1 : 2, 0);
    if (open) { let near = false; for (const q of this.players.values()) if (q !== p && this.canBoard(p, q) && Math.hypot(q.x - p.x, q.y - p.y) < 260) { near = true; break; } if (near) say(this, p, 'aboard', { x: p.x, y: p.y }); }
    return true;
  };
  P.updateCans = function (now) {
    const cs = this.cans; if (!cs.length) return;
    let keep = 0;
    for (let i = 0; i < cs.length; i++) {
      const g = cs[i]; if (now < g.t0 + g.dur - EPS) { cs[keep++] = g; continue; }
      const k = g.k;
      this.smokes.push({ x: Math.round(g.x1), y: Math.round(g.y1), r: k.radius, until: now + k.duration, reveal: k.reveal, o: g.o, osid: g.osid });
      this.fxVer++; this.ownSmoke = true;
      this.events.push(['Asm', g.o, Math.round(g.x1), Math.round(g.y1), k.radius]);
    }
    cs.length = keep;
  };
  // 這一團煙對這個人來說看不看得穿（自己和隊友放的）
  P.smokeOurs = function (p, s) { return !!s.o && !!p && ((s.o === p.id && s.osid === p.sid) || this.allyOwner(s.o, s.osid, p)); };

  /*
   * 電腦開車（一般電腦的 server/bots.js 和最高難度那一級的外殼，送出按鍵之前都叫這個）：電腦想的是「往哪個方向走」，這裡換成 W／S／A／D。
   *   bits 原本要送的按鍵；want = 確切想去的方向（弧度；沒有就照方向鍵的八個方向）；face = 沒有要走的時候車頭轉向哪裡（沒有就不轉）。
   * 要去的方向在正後方就直接倒車——車頭照樣對著原本的方向（正面有裝甲）。
   * 坐在別人車上的電腦：平常不亂按（按方向鍵會下車）；門開著、車停下來、坐了一會兒，才按一下方向鍵下車。
   */
  P.carDrive = function (p, bits, want, face) {
    const mb = bits & MOVE_BITS, now = this.time;
    if (p.air && p.air.cab) {
      const car = this.byId.get(p.air.cab), ok = car && car.car && car.car.door === 2 && Math.hypot(car.cvx, car.cvy) < 25 && now - p.air.t0 > 1.2;
      return ok && !(p.bits & MOVE_BITS) ? (bits & ~MOVE_BITS) | IN.LEFT : bits & ~MOVE_BITS;
    }
    if (!p.car) return bits;
    bits &= ~(MOVE_BITS | IN.SPRINT);
    if (p.car.fix) return bits;
    if (mb) {
      if (typeof want !== 'number') { const mx = ((mb & IN.RIGHT) ? 1 : 0) - ((mb & IN.LEFT) ? 1 : 0), my = ((mb & IN.DOWN) ? 1 : 0) - ((mb & IN.UP) ? 1 : 0); want = Math.atan2(my, mx); }
      return bits | this.map.carSteer(p.ch, want, Math.max(0, p.cvx * Math.cos(p.ch) + p.cvy * Math.sin(p.ch)), true);
    }
    if (typeof face === 'number') { const d = angDiff(face, p.ch); if (Math.abs(d) > 0.1) bits |= d > 0 ? IN.RIGHT : IN.LEFT; }
    return bits;
  };

  // ------------------------------------------------------------------ 快照、事件、測試
  P.houndSnap = function (p, msg, now) {
    const left = (t) => Math.max(0, r2(t - now));
    let hc = null, ht = null, lk = 0, inc = 0;
    for (const q of this.players.values()) {
      if (q.tgt && now < q.tgt.until && (q === p || this.tagged(p, q))) (ht || (ht = [])).push([q.id, left(q.tgt.until), q.tgt.o]);
      const c = q.car; if (!c || q.gone || !q.alive) continue;
      const f = q.cvx * Math.cos(q.ch) + q.cvy * Math.sin(q.ch);
      (hc || (hc = [])).push([q.id, r2(q.ch), Math.round(f), r2(this.doorOpen(q, now)), c.smk, (c.boost ? 1 : 0) | (q.spl && now < q.spl.hot ? 2 : 0) | (c.fix ? 4 : 0) | (q.spl && q.spl.fast ? 8 : 0) | (c.lock && c.lock.got ? 16 : 0), c.riders.length]);
      if (c.lock && c.lock.q === p.id && c.lock.qsid === p.sid) lk = Math.max(lk, c.lock.got ? 2 : 1);
    }
    if (hc) msg.hdc = hc;
    if (ht) msg.hdt = ht;
    if (this.missiles.length) { msg.hdm = this.missiles.map((m) => [m.id, r1(m.x), r1(m.y), r2(m.ang), m.q, m.o]); for (const m of this.missiles) if (m.q === p.id && m.qsid === p.sid) inc++; }
    if (lk || inc) msg.me.lkd = [lk, inc];
    if (p.tgt && now < p.tgt.until) msg.me.tg = left(p.tgt.until);
    if (p.sear) msg.me.brn = left(p.sear.until);
    if (p.esc || now < p.escL) msg.me.esc = [p.esc ? left(p.esc.until) : 0, r1(Math.max(0, p.escL - now))];
    if (p.air && p.air.cab) { const d = this.byId.get(p.air.cab); msg.me.cab = [p.air.cab, d && d.car ? d.car.door : 0]; }
    const c = p.car;
    if (c) {
      const e = this.stepEq(p), V = p.chr.vehicle, s = p.spl, w = WEAPONS.find((x) => x.spool), L = c.lock, lq = L ? this.byId.get(L.q) : null, mw = WEAPONS[weaponConfig.missileW];
      msg.me.car = [r2(p.ch), r2(p.cvx), r2(p.cvy), r2(e.cap || 1), r2(e.acc || 1), c.boost ? left(c.boost) : 0, left(c.boostAt), s && w ? r2(Math.min(1, s.heat / w.spool.heat)) : 0, s ? left(s.hot) : 0, c.smk,
        L ? L.q : 0, L ? (L.got ? 1 : r2(Math.min(0.99, (now - L.t0) / (mw.missile.lock * (lq ? this.lockMult(p, lq) : 1))))) : 0, c.mAt ? left(c.mAt) : 0, c.door, c.fix ? left(c.fix.until) : 0, this.hasMates() ? 0 : 1, c.riders.slice()];
    }
    // 自己人的煙看得穿：這一欄每個人不一樣，所以另外做一份（只在場上有這種煙的時候）
    if (msg.sm && this.ownSmoke) msg.sm = this.smokes.map((s) => [s.x, s.y, s.r, r1(s.until - now), this.smokeOurs(p, s) ? 1 : 0]);
  };
  P.houndSees = function (p, e) {
    const R = CFG.EVENT_RANGE, near = (id) => { const q = this.byId.get(id); return !q || q === p || this.near(p, q.x, q.y, R); };
    switch (e[0]) {
      case 'Alk': return e[1] === p.id || e[2] === p.id;
      case 'Atg': { if (e[1] === p.id || e[2] === p.id) return true; const o = this.byId.get(e[2]); return !!o && this.ally(o, p); }
      case 'Asy': { if (e[1] === p.id) return true; const o = this.byId.get(e[1]); return !!o && (this.ally(o, p) || this.near(p, o.x, o.y, R * 0.6)); }
      case 'Aml': return e[1] === p.id || e[6] === p.id || this.near(p, e[3], e[4], 900);
      case 'Amx': return this.near(p, e[3], e[4], 900);
      case 'Asb': case 'Asm': return this.near(p, e[2], e[3], 900);
      case 'Aar': case 'Abp': case 'Awk': return e[1] === p.id || this.near(p, e[2], e[3], R);
      case 'Aot': return e[1] === p.id || e[2] === p.id || this.near(p, e[3], e[4], R);
      case 'Abo': case 'Aoh': case 'Adr': return near(e[1]);
      case 'Ain': return e[1] === p.id || near(e[2]);
      default: return undefined;
    }
  };
  P.debugHound = function (p, d) {
    const now = this.time, c = p.car;
    if (d.clear) { if (c) { this.carEmpty(p, 3); Object.assign(c, newCar(), { smk: (CHARS.skillOfKind(p.chr, 'smokeshot') || { charges: 0 }).charges }); } if (p.air && p.air.cab) this.cabLeave(p, 3); p.tgt = null; p.sear = null; this.escEnd(p); p.escL = 0; p.spl = null; p.cabOut = 0; this.missiles.length = 0; this.cans.length = 0; }
    if (Number.isFinite(d.ch)) p.ch = d.ch;
    if (Number.isFinite(d.v)) { p.cvx = Math.cos(p.ch) * d.v; p.cvy = Math.sin(p.ch) * d.v; }
    if (c && Number.isInteger(d.door)) { c.door = d.door ? 2 : 0; c.doorT = 0; }
    if (c && Number.isInteger(d.smk)) c.smk = d.smk;
    if (Number.isFinite(d.heat)) { const s = splOf(p, now); s.heat = d.heat; s.from = now - d.heat; s.last = now; }
    if (Number.isFinite(d.hot)) splOf(p, now).hot = now + d.hot;
    if (Number.isInteger(d.mag) && p.ammo[weaponConfig.missileW]) { p.ammo[weaponConfig.missileW].mag = d.mag; if (c) c.mAt = 0; }
    if (Number.isInteger(d.board)) { const car = this.byId.get(d.board); if (car && car.car) return { ok: this.canBoard(car, p) && car.car.riders.length < this.seatsOf(car) && this.cabEnter(car, p, now) }; return { ok: false }; }
    if (d.out && p.air && p.air.cab) this.cabLeave(p, 0);
    if (Number.isInteger(d.tag)) { const o = this.byId.get(d.tag); p.tgt = o ? { o: o.id, osid: o.sid, until: now + (d.t || 8) } : null; }
    if (c && Number.isInteger(d.lock)) { const q = this.byId.get(d.lock); c.lock = q ? { q: q.id, qsid: q.sid, t0: now - 9, on: now, got: true } : null; }
    if (Number.isFinite(d.escl)) p.escL = now + d.escl;
  };
  P.debugHoundState = function (p) {
    const now = this.time, c = p.car, s = p.spl;
    return {
      car: c ? { ch: p.ch, vx: p.cvx, vy: p.cvy, speed: Math.hypot(p.cvx, p.cvy), fwd: p.cvx * Math.cos(p.ch) + p.cvy * Math.sin(p.ch), boost: c.boost ? c.boost - now : 0, boostCd: Math.max(0, c.boostAt - now), door: c.door, open: this.doorOpen(p, now), riders: c.riders.slice(), smk: c.smk,
        lock: c.lock ? { q: c.lock.q, got: c.lock.got } : null, reload: c.mAt ? c.mAt - now : 0, mag: p.ammo[weaponConfig.missileW] ? p.ammo[weaponConfig.missileW].mag : -1, fix: c.fix ? c.fix.until - now : 0, front: c.front } : null,
      spool: s ? { heat: s.heat, hot: Math.max(0, s.hot - now), fast: s.fast } : null,
      cab: p.air && p.air.cab ? p.air.cab : 0, tag: p.tgt ? { o: p.tgt.o, left: p.tgt.until - now } : null, esc: p.esc ? { left: p.esc.until - now, armor: p.esc.armor, add: p.esc.add } : null, escLock: Math.max(0, p.escL - now),
      missiles: this.missiles.length, cans: this.cans.length
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  // 最高速度、加速的倍率（shared/map.js 的 stepCar 看 eq.cap / eq.acc；瀏覽器的移動預測照 me.car 的第 4、5 個）
  const stepEq = P.stepEq;
  P.stepEq = function (p) {
    const e = stepEq.call(this, p), c = p.car; if (!c || !e.car) return e;
    const V = p.chr.vehicle, k = c.door ? CHARS.skillOfKind(p.chr, 'ramp') : null, on = c.boost && V.boost;
    const cap = k ? Math.min(k.openCap, 1) : on ? V.boost.cap : 1, acc = on ? V.boost.accel : 1;
    return cap === 1 && acc === 1 ? e : Object.assign({}, e, { cap, acc });
  };
  // 下車的移速（伺服器和瀏覽器的移動預測都看 me.cm，接在 lureMove 裡）
  const lureMove = P.lureMove;
  P.lureMove = function (p) { const m = lureMove.call(this, p); return p.esc && this.time < p.esc.until ? m * (1 + p.esc.add) : m; };
  // 連射加速了的那一檔
  const attackCd = P.attackCd;
  P.attackCd = function (p, w) { const c = attackCd.call(this, p, w); return w.spool && p.spl && p.spl.fast ? c * w.spool.cooldown / w.cooldown : c; };
  // 正子腦：混亂、魅惑、恐懼（逃跑、驚惶）、流血
  const applyFear = P.applyFear, applyCharm = P.applyCharm, applyFlee = P.applyFlee, applyBleed = P.applyBleed, panic = P.panic;
  P.applyFear = function (v) { if (v.chr.positronic) return false; return applyFear.apply(this, arguments); };
  if (applyCharm) P.applyCharm = function (v) { if (v.chr.positronic) return false; return applyCharm.apply(this, arguments); };
  if (applyFlee) P.applyFlee = function (v) { if (v.chr.positronic) return false; return applyFlee.apply(this, arguments); };
  if (panic) P.panic = function (q) { if (q.chr.positronic) return false; return panic.apply(this, arguments); };
  P.applyBleed = function (v) { if (v.chr.positronic) return; return applyBleed.apply(this, arguments); };
}

module.exports = { install, HOUND_KINDS, IMMUNE };
